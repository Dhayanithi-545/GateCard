-- =====================================================================
-- AI gateway tables (shared by SugarSpoon, GateCard and Tell About This)
-- Paste the whole file into Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Safe to run more than once (idempotent).
--
-- What it creates (all prefixed ai_):
--   ai_rate_limits        token buckets for per-IP and per-function limits
--   ai_cache              cached AI / search / price answers with expiry
--   ai_rate_limit_take()  atomic token-bucket step (called by the Edge Functions)
--   ai_cache_get()        read a non-expired cache row
--   ai_cache_put()        upsert a cache row with a TTL
--   ai_gateway_cleanup()  delete expired cache rows and stale buckets
--
-- Security model: RLS is enabled on both tables with NO policies, table
-- privileges are revoked from anon/authenticated, and the functions are
-- executable only by service_role. Only the Edge Functions (which hold the
-- service role / secret key server-side) can read or write these tables.
-- Raw IP addresses are never stored: buckets are keyed by a salted SHA-256.
-- =====================================================================

-- ---------------------------------------------------------------- tables

create table if not exists public.ai_rate_limits (
  bucket      text primary key check (char_length(bucket) <= 200),
  tokens      double precision not null,
  updated_at  timestamptz not null default now()
);

create table if not exists public.ai_cache (
  kind        text not null check (kind in ('ss_label', 'gc_ai', 'tat_identify', 'tat_facts', 'tat_price')),
  key         text not null check (char_length(key) <= 512),
  value       jsonb not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  primary key (kind, key)
);

create index if not exists ai_cache_expires_at_idx on public.ai_cache (expires_at);
create index if not exists ai_rate_limits_updated_at_idx on public.ai_rate_limits (updated_at);

comment on table public.ai_rate_limits is 'AI gateway token buckets. Service role only. Keys are salted hashes, never raw IPs.';
comment on table public.ai_cache is 'AI gateway response cache (labels 30 d, identify 30 d, facts 30 d, gatecard 7 d, prices 24 h). Service role only.';

-- ---------------------------------------------------------------- lock down

alter table public.ai_rate_limits enable row level security;
alter table public.ai_cache       enable row level security;
-- No policies on purpose: anon and authenticated get nothing.

revoke all on table public.ai_rate_limits from anon, authenticated;
revoke all on table public.ai_cache       from anon, authenticated;
grant select, insert, update, delete on table public.ai_rate_limits to service_role;
grant select, insert, update, delete on table public.ai_cache       to service_role;

-- ---------------------------------------------------------------- functions

create or replace function public.ai_rate_limit_take(
  p_bucket          text,
  p_capacity        integer,
  p_refill_per_sec  double precision,
  p_cost            integer default 1
)
returns table (allowed boolean, remaining integer, retry_after_s integer)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_tokens  double precision;
  v_updated timestamptz;
  v_now     timestamptz := clock_timestamp();
begin
  if p_capacity < 1 or p_capacity > 100000 or p_refill_per_sec < 0 or p_cost < 1 then
    raise exception 'invalid bucket parameters';
  end if;

  insert into public.ai_rate_limits as r (bucket, tokens, updated_at)
  values (p_bucket, p_capacity, v_now)
  on conflict (bucket) do nothing;

  select r.tokens, r.updated_at into v_tokens, v_updated
  from public.ai_rate_limits r
  where r.bucket = p_bucket
  for update;

  v_tokens := least(p_capacity::double precision,
                    v_tokens + greatest(0, extract(epoch from (v_now - v_updated))) * p_refill_per_sec);

  if v_tokens >= p_cost then
    v_tokens := v_tokens - p_cost;
    allowed := true;
    retry_after_s := 0;
  else
    allowed := false;
    retry_after_s := case when p_refill_per_sec > 0
                          then ceil((p_cost - v_tokens) / p_refill_per_sec)::integer
                          else 3600 end;
  end if;

  update public.ai_rate_limits set tokens = v_tokens, updated_at = v_now where bucket = p_bucket;
  remaining := floor(v_tokens)::integer;
  return next;
end;
$$;

create or replace function public.ai_cache_get(p_kind text, p_key text)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select c.value from public.ai_cache c
  where c.kind = p_kind and c.key = p_key and c.expires_at > now()
$$;

create or replace function public.ai_cache_put(p_kind text, p_key text, p_value jsonb, p_ttl_seconds integer)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if p_ttl_seconds < 1 or p_ttl_seconds > 60 * 60 * 24 * 31 then
    raise exception 'ttl out of range';
  end if;
  -- Keep rows small: the free plan has a 500 MB database.
  if pg_column_size(p_value) > 200000 then
    return;
  end if;
  insert into public.ai_cache (kind, key, value, created_at, expires_at)
  values (p_kind, p_key, p_value, now(), now() + make_interval(secs => p_ttl_seconds))
  on conflict (kind, key) do update
    set value = excluded.value, created_at = excluded.created_at, expires_at = excluded.expires_at;
end;
$$;

create or replace function public.ai_gateway_cleanup()
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  n1 integer;
  n2 integer;
begin
  delete from public.ai_cache where expires_at < now();
  get diagnostics n1 = row_count;
  -- A bucket untouched for 2 days has fully refilled; dropping it changes nothing.
  delete from public.ai_rate_limits where updated_at < now() - interval '2 days';
  get diagnostics n2 = row_count;
  return n1 + n2;
end;
$$;

-- Only service_role may execute (Supabase grants EXECUTE to anon/authenticated by default).
revoke all on function public.ai_rate_limit_take(text, integer, double precision, integer) from public, anon, authenticated;
revoke all on function public.ai_cache_get(text, text)                                   from public, anon, authenticated;
revoke all on function public.ai_cache_put(text, text, jsonb, integer)                   from public, anon, authenticated;
revoke all on function public.ai_gateway_cleanup()                                       from public, anon, authenticated;
grant execute on function public.ai_rate_limit_take(text, integer, double precision, integer) to service_role;
grant execute on function public.ai_cache_get(text, text)                                   to service_role;
grant execute on function public.ai_cache_put(text, text, jsonb, integer)                   to service_role;
grant execute on function public.ai_gateway_cleanup()                                       to service_role;

-- ---------------------------------------------------------------- optional: hourly cleanup with pg_cron
-- The Edge Functions already run ai_gateway_cleanup() on about 1% of successful
-- requests, so this schedule is optional. pg_cron is available on the free plan
-- but must be enabled first: Dashboard -> Database -> Extensions -> search
-- "pg_cron" -> enable. If it is not enabled, this block does nothing.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'ai_gateway_cleanup') then
      perform cron.unschedule('ai_gateway_cleanup');
    end if;
    perform cron.schedule('ai_gateway_cleanup', '17 * * * *', 'select public.ai_gateway_cleanup();');
    raise notice 'pg_cron: scheduled ai_gateway_cleanup hourly';
  else
    raise notice 'pg_cron not enabled: skipping schedule (optional)';
  end if;
end;
$$;
