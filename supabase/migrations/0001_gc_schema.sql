-- GateCard schema for a SHARED Supabase project.
-- Every object is prefixed gc_ (bucket: gc-media). Nothing here touches ss_, tat_ or ai_ objects.
-- Idempotent: safe to run again. Run as the project owner in the SQL Editor.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- helpers
create or replace function public.gc_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- profiles
create table if not exists public.gc_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text unique not null check (handle ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  display_name text check (char_length(display_name) <= 80),
  bio text check (char_length(bio) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- admins (moderators)
-- Add a moderator by hand in the SQL Editor:
--   insert into public.gc_admins (user_id) select id from auth.users where email = 'you@example.org';
create table if not exists public.gc_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.gc_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.gc_admins where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------- inventions
create table if not exists public.gc_inventions (
  id uuid primary key default gen_random_uuid(),
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  owner_id uuid references public.gc_profiles (id) on delete cascade,
  is_editorial boolean not null default false,
  title text not null default '' check (char_length(title) <= 120),
  card jsonb not null check (pg_column_size(card) <= 262144),
  version integer not null default 1 check (version >= 1),
  parent_ref text check (parent_ref is null or parent_ref ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  parent_version integer,
  status text not null default 'draft' check (status in ('draft', 'pending', 'approved', 'rejected', 'removed')),
  moderation_note text check (char_length(moderation_note) <= 1000),
  submitted_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gc_inventions_owner_slug unique (owner_id, slug),
  constraint gc_inventions_editorial_owner check (is_editorial = (owner_id is null))
);
create unique index if not exists gc_inventions_editorial_slug on public.gc_inventions (slug) where is_editorial;
create index if not exists gc_inventions_status_idx on public.gc_inventions (status, published_at desc);
create index if not exists gc_inventions_parent_idx on public.gc_inventions (parent_ref);

create table if not exists public.gc_invention_versions (
  id bigint generated always as identity primary key,
  invention_id uuid not null references public.gc_inventions (id) on delete cascade,
  version integer not null,
  card jsonb not null,
  created_at timestamptz not null default now(),
  unique (invention_id, version)
);

create table if not exists public.gc_moderation_events (
  id bigint generated always as identity primary key,
  invention_id uuid not null references public.gc_inventions (id) on delete cascade,
  admin_id uuid references auth.users (id) on delete set null,
  action text not null check (action in ('approve', 'reject', 'remove')),
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);

-- Owners can never approve their own work or rewrite moderation fields.
create or replace function public.gc_inventions_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  -- Applies to API users only (anon/authenticated). The SQL Editor (postgres) and moderators bypass it.
  if current_user in ('anon', 'authenticated') and not public.gc_is_admin() then
    if tg_op = 'INSERT' then
      new.moderation_note := null;
      new.published_at := null;
      new.is_editorial := false;
      if new.status not in ('draft', 'pending') then new.status := 'draft'; end if;
    else
      new.moderation_note := old.moderation_note;
      new.published_at := old.published_at;
      new.is_editorial := old.is_editorial;
      new.owner_id := old.owner_id;
      if new.status not in ('draft', 'pending') then new.status := old.status; end if;
    end if;
    if new.status = 'pending' and (tg_op = 'INSERT' or old.status <> 'pending') then new.submitted_at := now(); end if;
  end if;
  return new;
end $$;

create or replace function public.gc_record_version()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.card is distinct from old.card then
    insert into public.gc_invention_versions (invention_id, version, card)
    values (new.id, new.version, new.card)
    on conflict (invention_id, version) do update set card = excluded.card, created_at = now();
  end if;
  return new;
end $$;

drop trigger if exists gc_inventions_guard on public.gc_inventions;
create trigger gc_inventions_guard before insert or update on public.gc_inventions
  for each row execute function public.gc_inventions_guard();
drop trigger if exists gc_inventions_touch on public.gc_inventions;
create trigger gc_inventions_touch before update on public.gc_inventions
  for each row execute function public.gc_touch_updated_at();
drop trigger if exists gc_inventions_version on public.gc_inventions;
create trigger gc_inventions_version after insert or update on public.gc_inventions
  for each row execute function public.gc_record_version();

create or replace function public.gc_moderate_invention(p_id uuid, p_action text, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.gc_is_admin() then
    raise exception 'Only GateCard moderators can do that' using errcode = '42501';
  end if;
  if p_action not in ('approve', 'reject', 'remove') then
    raise exception 'Unknown action %', p_action;
  end if;
  update public.gc_inventions
     set status = case p_action when 'approve' then 'approved' when 'reject' then 'rejected' else 'removed' end,
         moderation_note = left(coalesce(p_note, ''), 1000),
         published_at = case when p_action = 'approve' then now() else published_at end
   where id = p_id;
  insert into public.gc_moderation_events (invention_id, admin_id, action, note)
  values (p_id, auth.uid(), p_action, left(coalesce(p_note, ''), 1000));
end $$;

-- ---------------------------------------------------------------- collections
create table if not exists public.gc_collections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.gc_profiles (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 600),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, slug)
);
drop trigger if exists gc_collections_touch on public.gc_collections;
create trigger gc_collections_touch before update on public.gc_collections
  for each row execute function public.gc_touch_updated_at();

create table if not exists public.gc_collection_items (
  collection_id uuid not null references public.gc_collections (id) on delete cascade,
  item_ref text not null check (item_ref ~ '^(editorial|draft|community):[A-Za-z0-9-]{1,120}$'),
  title text not null default '' check (char_length(title) <= 160),
  added_at timestamptz not null default now(),
  primary key (collection_id, item_ref)
);

-- ---------------------------------------------------------------- follows
create table if not exists public.gc_follows (
  follower_id uuid not null references public.gc_profiles (id) on delete cascade,
  target_type text not null check (target_type in ('creator', 'collection', 'invention')),
  target_id text not null check (char_length(target_id) between 1 and 160),
  title text not null default '' check (char_length(title) <= 160),
  created_at timestamptz not null default now(),
  primary key (follower_id, target_type, target_id)
);

-- Real counts only; the UI hides zero.
create or replace function public.gc_follower_count(p_type text, p_id text)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.gc_follows where target_type = p_type and target_id = p_id;
$$;

-- ---------------------------------------------------------------- comments and reports
create table if not exists public.gc_comments (
  id uuid primary key default gen_random_uuid(),
  item_ref text not null check (item_ref ~ '^(editorial|community):[A-Za-z0-9-]{1,120}$'),
  author_id uuid not null references public.gc_profiles (id) on delete cascade,
  body text not null check (char_length(body) between 2 and 4000),
  status text not null default 'visible' check (status in ('visible', 'hidden')),
  created_at timestamptz not null default now()
);
create index if not exists gc_comments_item_idx on public.gc_comments (item_ref, created_at);

create table if not exists public.gc_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.gc_profiles (id) on delete cascade,
  target_type text not null check (target_type in ('invention', 'comment', 'collection', 'profile')),
  target_id text not null check (char_length(target_id) between 1 and 300),
  reason text not null check (char_length(reason) between 1 and 60),
  details text not null default '' check (char_length(details) <= 2000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- profile auto-create
-- Runs for every new auth user in this shared project and only writes gc_profiles.
create or replace function public.gc_handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  base text := lower(regexp_replace(coalesce(new.raw_user_meta_data ->> 'user_name', split_part(coalesce(new.email, ''), '@', 1), 'member'), '[^a-zA-Z0-9-]+', '-', 'g'));
  h text;
begin
  base := trim(both '-' from base);
  if char_length(base) < 2 then base := 'member'; end if;
  base := left(base, 30);
  h := base;
  if exists (select 1 from public.gc_profiles where handle = h) then
    h := base || '-' || substr(replace(new.id::text, '-', ''), 1, 6);
  end if;
  insert into public.gc_profiles (id, handle, display_name)
  values (new.id, h, left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', h), 80))
  on conflict (id) do nothing;
  return new;
exception when others then
  -- Never block sign-up for another app sharing this project.
  return new;
end $$;

drop trigger if exists gc_on_auth_user_created on auth.users;
create trigger gc_on_auth_user_created after insert on auth.users
  for each row execute function public.gc_handle_new_user();

-- Backfill profiles for users who signed up before this script ran.
insert into public.gc_profiles (id, handle, display_name)
select u.id, 'member-' || substr(replace(u.id::text, '-', ''), 1, 8), null
from auth.users u
where not exists (select 1 from public.gc_profiles p where p.id = u.id)
on conflict do nothing;

-- ---------------------------------------------------------------- row level security
alter table public.gc_profiles enable row level security;
alter table public.gc_admins enable row level security;
alter table public.gc_inventions enable row level security;
alter table public.gc_invention_versions enable row level security;
alter table public.gc_moderation_events enable row level security;
alter table public.gc_collections enable row level security;
alter table public.gc_collection_items enable row level security;
alter table public.gc_follows enable row level security;
alter table public.gc_comments enable row level security;
alter table public.gc_reports enable row level security;

-- profiles: public handles; you edit only yourself
drop policy if exists gc_profiles_read on public.gc_profiles;
create policy gc_profiles_read on public.gc_profiles for select using (true);
drop policy if exists gc_profiles_insert_self on public.gc_profiles;
create policy gc_profiles_insert_self on public.gc_profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists gc_profiles_update_self on public.gc_profiles;
create policy gc_profiles_update_self on public.gc_profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- admins: you can see whether you are one; changes only via the SQL Editor
drop policy if exists gc_admins_read_self on public.gc_admins;
create policy gc_admins_read_self on public.gc_admins for select to authenticated using (user_id = auth.uid() or public.gc_is_admin());

-- inventions: the public sees approved work only
drop policy if exists gc_inventions_read on public.gc_inventions;
create policy gc_inventions_read on public.gc_inventions for select
  using (status = 'approved' or owner_id = auth.uid() or public.gc_is_admin());
drop policy if exists gc_inventions_insert_own on public.gc_inventions;
create policy gc_inventions_insert_own on public.gc_inventions for insert to authenticated
  with check (owner_id = auth.uid() and is_editorial = false and status in ('draft', 'pending'));
drop policy if exists gc_inventions_update_own on public.gc_inventions;
create policy gc_inventions_update_own on public.gc_inventions for update to authenticated
  using (owner_id = auth.uid() and status in ('draft', 'pending', 'rejected'))
  with check (owner_id = auth.uid() and status in ('draft', 'pending'));
drop policy if exists gc_inventions_update_admin on public.gc_inventions;
create policy gc_inventions_update_admin on public.gc_inventions for update to authenticated
  using (public.gc_is_admin()) with check (public.gc_is_admin());
drop policy if exists gc_inventions_delete_own on public.gc_inventions;
create policy gc_inventions_delete_own on public.gc_inventions for delete to authenticated
  using ((owner_id = auth.uid() and status <> 'approved') or public.gc_is_admin());

drop policy if exists gc_versions_read on public.gc_invention_versions;
create policy gc_versions_read on public.gc_invention_versions for select using (
  exists (select 1 from public.gc_inventions i where i.id = invention_id and (i.status = 'approved' or i.owner_id = auth.uid() or public.gc_is_admin()))
);

drop policy if exists gc_moderation_read on public.gc_moderation_events;
create policy gc_moderation_read on public.gc_moderation_events for select to authenticated using (
  public.gc_is_admin() or exists (select 1 from public.gc_inventions i where i.id = invention_id and i.owner_id = auth.uid())
);

-- collections
drop policy if exists gc_collections_read on public.gc_collections;
create policy gc_collections_read on public.gc_collections for select using (is_public or owner_id = auth.uid());
drop policy if exists gc_collections_write_own on public.gc_collections;
create policy gc_collections_write_own on public.gc_collections for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists gc_collection_items_read on public.gc_collection_items;
create policy gc_collection_items_read on public.gc_collection_items for select using (
  exists (select 1 from public.gc_collections c where c.id = collection_id and (c.is_public or c.owner_id = auth.uid()))
);
drop policy if exists gc_collection_items_write_own on public.gc_collection_items;
create policy gc_collection_items_write_own on public.gc_collection_items for all to authenticated using (
  exists (select 1 from public.gc_collections c where c.id = collection_id and c.owner_id = auth.uid())
) with check (
  exists (select 1 from public.gc_collections c where c.id = collection_id and c.owner_id = auth.uid())
);

-- follows: private to the follower (counts come from gc_follower_count)
drop policy if exists gc_follows_own on public.gc_follows;
create policy gc_follows_own on public.gc_follows for all to authenticated
  using (follower_id = auth.uid()) with check (follower_id = auth.uid());

-- comments
drop policy if exists gc_comments_read on public.gc_comments;
create policy gc_comments_read on public.gc_comments for select using (status = 'visible' or author_id = auth.uid() or public.gc_is_admin());
drop policy if exists gc_comments_insert_own on public.gc_comments;
create policy gc_comments_insert_own on public.gc_comments for insert to authenticated with check (author_id = auth.uid() and status = 'visible');
drop policy if exists gc_comments_update_own on public.gc_comments;
create policy gc_comments_update_own on public.gc_comments for update to authenticated
  using (author_id = auth.uid() and status = 'visible') with check (author_id = auth.uid() and status = 'visible');
drop policy if exists gc_comments_moderate on public.gc_comments;
create policy gc_comments_moderate on public.gc_comments for update to authenticated using (public.gc_is_admin()) with check (public.gc_is_admin());
drop policy if exists gc_comments_delete on public.gc_comments;
create policy gc_comments_delete on public.gc_comments for delete to authenticated using (author_id = auth.uid() or public.gc_is_admin());

-- reports: insert-only for members; moderators read and resolve
drop policy if exists gc_reports_insert on public.gc_reports;
create policy gc_reports_insert on public.gc_reports for insert to authenticated with check (reporter_id = auth.uid() and status = 'open');
drop policy if exists gc_reports_read_admin on public.gc_reports;
create policy gc_reports_read_admin on public.gc_reports for select to authenticated using (public.gc_is_admin());
drop policy if exists gc_reports_update_admin on public.gc_reports;
create policy gc_reports_update_admin on public.gc_reports for update to authenticated using (public.gc_is_admin()) with check (public.gc_is_admin());

-- Function execution: only what the app calls.
revoke all on function public.gc_moderate_invention(uuid, text, text) from public, anon;
grant execute on function public.gc_moderate_invention(uuid, text, text) to authenticated;
grant execute on function public.gc_follower_count(text, text) to anon, authenticated;
grant execute on function public.gc_is_admin() to anon, authenticated;

-- ---------------------------------------------------------------- storage: gc-media
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gc-media', 'gc-media', true, 1572864, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists gc_media_read on storage.objects;
create policy gc_media_read on storage.objects for select using (bucket_id = 'gc-media');
drop policy if exists gc_media_upload_own_folder on storage.objects;
create policy gc_media_upload_own_folder on storage.objects for insert to authenticated
  with check (bucket_id = 'gc-media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists gc_media_delete_own on storage.objects;
create policy gc_media_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'gc-media' and (storage.foldername(name))[1] = auth.uid()::text);
