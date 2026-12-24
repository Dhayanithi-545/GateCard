# AI gateway (Supabase Edge Functions)

One Supabase project (`npphpdhfkizrosvpwobm`, the GateCard one) serves all three apps on
`https://dhayanithi-545.github.io/`: `/SugarSpoon/`, `/GateCard/` and `/tellaboutthis/`.
The AI keys live only in Supabase secrets. The browser never sees them.

| Function | App | Purpose | AI? |
|---|---|---|---|
| `sugar-label` | SugarSpoon | Reads sugar figures from a nutrition-label photo | yes (vision) |
| `gatecard-ai` | GateCard | Drafting and teaching helpers (5 tasks) | yes (text) |
| `tat-identify` | Tell About This | Identifies a product from text, a photo or a barcode | yes (vision or text) |
| `tat-facts` | Tell About This | Facts with sources, each one re-checked on the live page | search + AI + check |
| `tat-price` | Tell About This | Live Indian shopping prices | no (listings) |

Base URL: `https://npphpdhfkizrosvpwobm.supabase.co/functions/v1/<function-name>`

Contents:

1. [Owner guide (click by click)](#1-owner-guide-click-by-click)
2. [How apps call the gateway](#2-how-apps-call-the-gateway)
3. [Endpoint contracts](#3-endpoint-contracts)
4. [Bring your own Groq key (browser fallback)](#4-bring-your-own-groq-key-browser-fallback)
5. [Security and abuse controls](#5-security-and-abuse-controls)
6. [Providers, models and free-tier limits (verified 24 Dec 2026)](#6-providers-models-and-free-tier-limits-verified-24-dec-2026)
7. [Developer notes](#7-developer-notes)

---

## 1. Owner guide (click by click)

Deploy order:

1. **sugar-label** (SugarSpoon already calls it)
2. **gatecard-ai**
3. **tat-identify**, **tat-facts** and **tat-price**

### 1.1 Run the SQL (once; already done)

`supabase/ai_gateway.sql` creates the `ai_rate_limits` and `ai_cache` tables, with RLS on and no public access, plus helper functions.

If you ever need to run it again:

1. Open https://supabase.com/dashboard/project/npphpdhfkizrosvpwobm
2. In the left sidebar, click **SQL Editor**, then **New query**.
3. Paste the whole file and click **Run**.

It is safe to run more than once. Optional hourly cleanup: go to **Database → Extensions**, enable **pg_cron**, then run the file again. The functions also clean up by themselves, so this step is optional.

### 1.2 Add secrets (Edge Functions → Secrets)

1. Click **Edge Functions** in the left sidebar, then **Secrets**.
2. For each row below, type the **Key** exactly as shown, paste the **Value**, and click **Save**.

A secret takes effect immediately; you don't need to redeploy. Never add names starting with `SUPABASE_`: Supabase provides those to every function automatically.

**Rule for every provider key: add as many as you like, `_2` to `_9`.**
For example: `GROQ_API_KEY`, `GROQ_API_KEY_2`, `GROQ_API_KEY_3`, `GROQ_API_KEY_4` … up to `GROQ_API_KEY_9`.
The functions take turns using the keys (round-robin). When a key hits its limit (429) or is rejected (401), the next key is tried before moving on to another provider.

| Key | Used by | Required? | Where to get it |
|---|---|---|---|
| `GROQ_API_KEY` (+ `_2` … `_9`) | sugar-label, gatecard-ai, tat-facts; fallback for tat-identify | **Yes** (at least one AI key) | https://console.groq.com/keys |
| `RATE_LIMIT_SALT` | all | Recommended | Any long random text (40+ characters). Used to hash visitor IPs. If it is missing, the project URL is used instead |
| `GEMINI_API_KEY` (+ `_2` … `_9`) | tat-identify (first choice); fallback for the others | Optional | https://aistudio.google.com/apikey (free tier, no card) |
| `CF_ACCOUNT_ID` | Cloudflare Workers AI fallback | Optional (only together with `CF_AI_TOKEN`) | Cloudflare dashboard → Workers AI → "Use REST API" → Account ID |
| `CF_AI_TOKEN` (+ `_2` … `_9`) | Cloudflare Workers AI fallback | Optional | Cloudflare → My Profile → API Tokens → "Workers AI" template |
| `TAVILY_API_KEY` (+ `_2` … `_9`) | tat-facts search (first choice) | One of Tavily or Serper is needed for tat-facts | https://app.tavily.com (1,000 credits/month free) |
| `SERPER_API_KEY` (+ `_2` … `_9`) | tat-facts search fallback; tat-price (first choice) | Needed for tat-price, unless SerpApi is set | https://serper.dev (2,500 free queries, one time) |
| `SERPAPI_KEY` (+ `_2` … `_9`) | tat-price fallback | Optional | https://serpapi.com (250 searches/month free) |
| `TURNSTILE_SECRET_KEY` | all | Optional, **off when not set** | Cloudflare → Turnstile → Add widget for `dhayanithi-545.github.io`. Only set it once the apps send the token (see 5.3) |

Advanced, optional overrides (leave unset unless a model is retired):

| Key | Default |
|---|---|
| `GROQ_MODEL_FAST` | `openai/gpt-oss-20b` |
| `GROQ_MODEL_STRONG` | `openai/gpt-oss-120b` |
| `GROQ_MODEL_VISION` | `qwen/qwen3.8-27b` |
| `GEMINI_MODEL` (or `GEMINI_MODEL_VISION` etc.) | `gemini-3.1-flash-lite` |
| `CF_AI_MODEL` | `@cf/meta/llama-4-scout-17b-16e-instruct` |
| `SUGAR_LABEL_CHAIN` | `groq,gemini,cloudflare` (provider order; any missing provider is skipped) |
| `GATECARD_AI_CHAIN` | `groq,gemini,cloudflare` |
| `TAT_IDENTIFY_CHAIN` | `gemini,cloudflare,groq` |
| `TAT_FACTS_CHAIN` | `groq,gemini,cloudflare` |
| `<FN>_PER_MIN` / `<FN>_BURST` | per-IP limit, e.g. `SUGAR_LABEL_PER_MIN=6` |
| `<FN>_DAILY_BUDGET` | daily call cap per function, e.g. `TAT_PRICE_DAILY_BUDGET=60` |
| `ALLOWED_ORIGINS` | extra exact origins, comma separated |
| `GROQ_STRICT_JSON` | `true` (strict JSON-schema mode) |

### 1.3 Deploy a function (repeat for each name, in the order above)

1. Click **Edge Functions** in the left sidebar, then **Functions**.
2. Click **Deploy a new function**, then **Via Editor**.
3. Name it **exactly** one of: `sugar-label`, `gatecard-ai`, `tat-identify`, `tat-facts`, `tat-price`.
4. Delete everything in the editor's `index.ts`.
5. In GitHub, open `supabase/functions/<same-name>/dashboard-paste.ts` and click **Raw**. Select all, copy, and paste it into `index.ts`.
   That one file contains everything (it is a generated bundle of the function plus `_shared/`). Do not add other files.
6. Click **Deploy function** and wait for the success message (10–30 s).

**To update a function later:** open it, click **Code**, replace everything with the new `dashboard-paste.ts`, and click **Deploy updates**.

### 1.4 JWT verification: turn it OFF for all five

1. Open the function (**Edge Functions → Functions → name**), then click **Details** (or **Settings**).
2. Switch **"Verify JWT with legacy secret"** (older dashboards say "Enforce JWT verification") to **OFF**, then click **Save**.

Why: the apps send the project's **publishable key** (`sb_publishable_...`). Supabase documents publishable keys as short strings, not JWTs, so the platform's JWT check would reject them with 401.

Each function therefore does its own check. It accepts a POST only when the `apikey` header (or `Authorization: Bearer`) equals one of this project's publishable keys, which Supabase injects as `SUPABASE_PUBLISHABLE_KEYS`; the legacy anon key also works. On top of that, it checks the CORS allow-list, applies a per-IP rate limit, enforces a daily budget per function, and verifies Turnstile if that is enabled.

The publishable key is public by design, so treat it as an app identifier, not a password. The real protections are the limits.

### 1.5 Test

**1. Health check in a browser tab.** No key is needed:
`https://npphpdhfkizrosvpwobm.supabase.co/functions/v1/sugar-label`
You should see `{"ok":true,"function":"sugar-label","providers":{"groq":true,...}}`.
If a provider you set shows `false`, the secret name is misspelled.
`tat-facts` and `tat-price` also list `services` (tavily, serper, serpapi).

**2. curl.** Put your publishable key in place of `PUBLISHABLE_KEY` (from **Project Settings → API Keys**):

```bash
# expect 400 bad_request: proves the key check, routing and validation all work
curl -i https://npphpdhfkizrosvpwobm.supabase.co/functions/v1/sugar-label \
  -H "apikey: PUBLISHABLE_KEY" -H "Content-Type: application/json" \
  -d '{"image":"data:image/jpeg;base64,AAAA"}'

# a real AI call (uses quota): expect 200
curl -s https://npphpdhfkizrosvpwobm.supabase.co/functions/v1/gatecard-ai \
  -H "apikey: PUBLISHABLE_KEY" -H "Content-Type: application/json" \
  -d '{"task":"explain-like-10","input":{"title":"Dew Jar","text":"A jar that pulls water out of dry desert air at night using a crystal sponge and releases it in the sun."}}'

curl -s https://npphpdhfkizrosvpwobm.supabase.co/functions/v1/tat-identify \
  -H "apikey: PUBLISHABLE_KEY" -H "Content-Type: application/json" \
  -d '{"query":"Sintex 1000 litre water tank"}'

curl -s https://npphpdhfkizrosvpwobm.supabase.co/functions/v1/tat-price \
  -H "apikey: PUBLISHABLE_KEY" -H "Content-Type: application/json" \
  -d '{"query":"Sintex 1000 litre water tank"}'

curl -s https://npphpdhfkizrosvpwobm.supabase.co/functions/v1/tat-facts \
  -H "apikey: PUBLISHABLE_KEY" -H "Content-Type: application/json" \
  -d '{"product":"Sintex 1000 litre water tank","category":"water storage tank"}'
```

**3. Dashboard "Test" button.** Open the function and click **Test**. Set the method to POST, add the header `Content-Type: application/json`, put the publishable key under Authorization, paste one of the bodies above, and click **Send Request**.

**4. From each app.** Open the live site and use the AI feature once. In the browser DevTools Network tab, the call to `/functions/v1/...` should return 200 with `"ok":true`.

Then check **Edge Functions → name → Logs**. You'll see one JSON line per request, such as `{"evt":"ok","fn":"sugar-label","provider":"groq",...}`. Keys, images and prompts are never logged.

| App | What to try | Function |
|---|---|---|
| SugarSpoon | Scan a nutrition label | `sugar-label` |
| GateCard | Use "draft with AI", "explain like I'm 10", the quiz, the gate pre-check or relatives on a card | `gatecard-ai` |
| Tell About This | Type or photograph a product | `tat-identify`, then `tat-facts` and `tat-price` |

### 1.6 Optional: CLI deploy (not needed)

`supabase/config.toml` already sets `verify_jwt = false` for all five functions. With a personal access token, you can deploy instead with:

```bash
npx supabase secrets set GROQ_API_KEY=... --project-ref npphpdhfkizrosvpwobm
npx supabase functions deploy sugar-label gatecard-ai tat-identify tat-facts tat-price --project-ref npphpdhfkizrosvpwobm
```

---

## 2. How apps call the gateway

```js
const FN = 'https://npphpdhfkizrosvpwobm.supabase.co/functions/v1/';
const PUBLISHABLE_KEY = 'sb_publishable_...'; // public, safe in client code

async function callGateway(name, body, { turnstileToken, timeoutMs = 45000 } = {}) {
  const headers = { 'Content-Type': 'application/json', apikey: PUBLISHABLE_KEY };
  if (turnstileToken) headers['x-turnstile-token'] = turnstileToken;
  let res;
  try {
    res = await fetch(FN + name, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    return { ok: false, unavailable: true, error: { code: 'network', message: 'Gateway unreachable' } };
  }
  let json = null;
  try { json = await res.json(); } catch { /* non-JSON = platform error page */ }
  if (json?.ok) return json;
  const code = json?.error?.code ?? `http_${res.status}`;
  const unavailable = res.status === 404 || res.status >= 500 || code === 'not_configured' || code === 'upstream_unavailable';
  return { ok: false, unavailable, retryAfter: json?.error?.retry_after_s, error: json?.error ?? { code, message: 'Unavailable' } };
}
```

**Detecting that the gateway is unavailable**: treat it as unavailable when `fetch` throws (offline, CORS, DNS), on HTTP 404 (function not deployed), on any 5xx, or when the error code is `not_configured` or `upstream_unavailable`.
Then fall back to: (1) bring-your-own-key, if the user saved one (section 4); otherwise (2) manual entry. For a lightweight pre-check, `GET` the function URL; it returns `providers` without spending quota.

You don't need `Authorization: Bearer`, because JWT verification is off. Sending `Authorization: Bearer <publishable key>` as well is harmless; the function accepts the key from either header.
Images: resize on the client with a canvas (longest side ≤ 1600 px) and send `canvas.toDataURL('image/jpeg', 0.85)`. Remove EXIF by re-encoding through the canvas.

**UI labelling rule:** whenever `meta.ai_generated` is `true`, show `meta.label` ("AI suggestion") and `meta.disclaimer`. Show URLs from `gatecard-ai` or `tat-identify` as **unverified**. In `tat-facts`, only facts with `verified: true` may be labelled "Verified data", together with their `source_url` and `fetched_at`.

### Common envelope

Success:

```json
{ "ok": true, "data": { "...": "function-specific" },
  "meta": { "function": "sugar-label", "ai_generated": true, "label": "AI suggestion",
            "disclaimer": "AI-generated suggestion. It can be wrong: verify before relying on it.",
            "provider": "groq", "model": "qwen/qwen3.8-27b", "cached": false, "request_id": "uuid" } }
```

Error (always JSON; provider error text is never passed through):

```json
{ "ok": false, "error": { "code": "rate_limited", "message": "Too many requests. Please wait and try again.", "retry_after_s": 12 }, "request_id": "uuid" }
```

| HTTP | code | Meaning / client action |
|---|---|---|
| 400 | `bad_request` | Fix the input (`error.details` lists the fields) |
| 401 | `unauthorized` | Missing or wrong `apikey` header |
| 403 | `forbidden_origin` | The page's origin is not allowed |
| 403 | `turnstile_failed` | Re-run the Turnstile widget |
| 405 | `method_not_allowed` | Use POST |
| 413 | `payload_too_large` | Body or image too big |
| 415 | `unsupported_media_type` | Not JSON, or the image is not JPEG/WebP |
| 429 | `rate_limited` | This visitor is over the limit. Wait `retry_after_s` (also sent as the `retry-after` header) |
| 502 | `upstream_invalid_output` | The model's answer failed schema validation. Retry once |
| 503 | `not_configured` | Secret missing: use the fallback |
| 503 | `upstream_unavailable` | Provider quotas or the daily budget are used up, or the providers are down: use the fallback; `retry_after_s` is a hint |
| 504 | `timeout` | Retry later |
| 500 | `internal` | Bug: report the `request_id` |

---

## 3. Endpoint contracts

All endpoints: `POST`, with the headers `apikey: <publishable key>` and `Content-Type: application/json`, and optionally `x-turnstile-token` (or `"turnstile_token"` in the body).
Unknown request fields are rejected with 400. `GET` on any endpoint returns a health object.

### 3.1 `sugar-label` (SugarSpoon)

Limits: body ≤ about 2 MB, image ≤ 1.5 MB decoded (JPEG/WebP, checked by magic bytes), 6 requests/min per IP, 250/day overall. Results are cached for 30 days by image hash.

Request:

```json
{ "image": "data:image/jpeg;base64,/9j/4AAQ...", "hint": "chocolate bar" }
```

`hint` is optional (≤ 200 characters).

`data`:

```json
{
  "sugars_per_100": 48.5,
  "added_sugars_per_100": 45.0,
  "unit": "g",
  "serving_size": 25,
  "pack_size": 100,
  "product_name": "Example Milk Chocolate",
  "confidence": "high",
  "notes": ""
}
```

Types: `sugars_per_100` and `added_sugars_per_100` are `number|null` (0–100); `unit` is `'g'|'ml'|null`; `serving_size` and `pack_size` are `number|null`; `product_name` is `string|null`; `confidence` is `'low'|'medium'|'high'`; `notes` is a string, possibly empty.

The model is told to return null rather than guess. The server also discards impossible combinations: added sugars greater than total sugars, or a serving larger than the pack.

### 3.2 `gatecard-ai` (GateCard)

Limits: body ≤ 32 KB, 8 requests/min per IP, 300/day overall. Results are cached for 7 days by task and input.

Request: `{ "task": <task>, "input": { ... } }`. Response `data`: `{ "task": <task>, "result": { ... } }`.

All results are AI suggestions. The prompts forbid fabricated citations, so the model returns `search_terms` instead of references.

| task | `input` | `result` |
|---|---|---|
| `draft-invention` | `{ idea: string 10–1500, audience?: string ≤120 }` | `{ title, tagline, problem, users: string[], principle, components: [{name, material, role}], steps: [{title, text}], claims: [{text, status: "unverified-hypothesis", confidence: "low"\|"medium"\|"high", search_terms: string[]}], open_questions: string[] }` |
| `gate-precheck` | `{ title: string ≤160, summary: string 20–4000, claims?: string[] ≤20 }` | `{ gates: { physics\|materials\|energy\|safety\|cost\|ethics: { state: "open"\|"ajar"\|"closed"\|"unassessed", reason, search_terms: string[] } }, feasibility_class_guess: "established-science"\|"plausible-unproven"\|"speculative"\|"violates-known-constraints", key_constraints: string[], confidence }` |
| `explain-like-10` | `{ title, text: string 20–4000 }` | `{ explanation, analogy, key_words: [{word, meaning}] }` |
| `quiz` | `{ title, text: string 20–6000, count?: 3–8 (default 5) }` | `{ questions: [{ question, choices: [4 distinct strings], answer_index: 0–3, explanation }] }` |
| `suggest-relatives` | `{ title, summary: string 20–3000 }` | `{ relatives: [{ name, kind: "product"\|"prototype"\|"research"\|"historical"\|"fiction", why_related, search_terms: string[], url: string\|null, url_confidence: "sure"\|"unsure" }] }` |

`url` is kept only when the model says it is `sure` and the URL is https; otherwise it is `null`. **Clients must still label every URL "unverified".**

Example:

```json
{ "task": "explain-like-10", "input": { "title": "Dew Jar", "text": "A jar that pulls water out of dry desert air..." } }
```

→

```json
{ "ok": true, "data": { "task": "explain-like-10", "result": { "explanation": "...", "analogy": "...", "key_words": [{ "word": "MOF", "meaning": "..." }] } }, "meta": { "...": "..." } }
```

### 3.3 `tat-identify` (Tell About This)

Provider order: Gemini → Cloudflare Workers AI → Groq; any provider without a secret is skipped.
Limits: body ≤ about 2 MB, 6 requests/min per IP, 300/day overall. Results are cached for 30 days by normalised query, barcode and image hash.

Request (at least one field):

```json
{ "query": "Sintex 1000 litre water tank", "image": "data:image/jpeg;base64,...", "barcode": "8901234567890" }
```

`query` is 2–300 characters, `image` follows the same rules as sugar-label, and `barcode` is 8–14 digits.

`data`:

```json
{
  "product_name": "Sintex 1000 L triple-layer water tank",
  "brand": "Sintex",
  "category_guess": "plastic water storage tank",
  "industry_keywords": ["plastics", "rotomoulding", "water storage"],
  "key_specs": [{ "name": "capacity", "value": "1000", "unit": "L" }],
  "materials_guess": [{ "material": "LLDPE", "share_pct_guess": 95 }],
  "typical_price_inr_guess": { "low": 6000, "high": 9000 },
  "confidence": "medium",
  "search_queries": ["sintex 1000 litre tank price", "sintex triple layer tank specifications"],
  "is_ai_guess": true,
  "barcode": null
}
```

Types: `brand` is `string|null`; `key_specs[].unit` is `string|null`; `share_pct_guess` is `number|null` (all shares are set to null if they add up to more than 100); `typical_price_inr_guess` is `{low, high}|null` with low ≤ high.

Everything here is an **AI guess**. Check prices with `tat-price` and facts with `tat-facts`.

### 3.4 `tat-facts` (Tell About This)

Pipeline:

1. Web search: Tavily, falling back to Serper (gl=in).
2. An LLM extracts facts. Each must cite one of the returned URLs and quote it verbatim; facts citing any other URL are dropped.
3. The server **re-fetches each source page** and checks that the quote and the value appear on it.

The re-fetch is SSRF-safe: http/https only, default ports, no private or loopback IPs (literal or resolved via DNS), redirects re-checked (at most 3), an 8 s timeout and a 1.5 MB cap.

Gemini Search grounding is deliberately **not** used: it is not on the free tier for Gemini 3.x models, its source links are redirect URLs, and its terms require showing Google's search-suggestion widget.

Limits: body ≤ 8 KB, 4 requests/min per IP, 30/day overall, which protects the Tavily and Serper free quotas. Results are cached for 30 days.

Request:

```json
{ "product": "Sintex 1000 litre water tank", "category": "water storage tank",
  "specs": [{ "name": "capacity", "value": "1000", "unit": "L" }] }
```

`category` and `specs` (at most 12) are optional.

`data`:

```json
{
  "product": "Sintex 1000 litre water tank",
  "facts": [
    { "fact": "weight", "value": "18", "unit": "kg",
      "source_url": "https://example-retailer.in/sintex-1000l", "source_domain": "example-retailer.in",
      "quote": "Weight: 18 kg", "verified": true, "check": "matched-on-page" }
  ],
  "sources": [{ "url": "https://example-retailer.in/sintex-1000l", "title": "Sintex 1000 L ..." }],
  "search_provider": "tavily",
  "fetched_at": "2026-12-24T14:00:00.000Z"
}
```

`check` is one of `matched-on-page`, `not-found-on-page`, `fetch-failed`, `blocked-url`, `unsupported-content` (for example a PDF) or `too-large`.

`verified` is `true` only for `matched-on-page`. Show unverified facts as "Illustrative" or "Unverified", never as "Verified data".

### 3.5 `tat-price` (Tell About This)

Source: Google Shopping India via Serper `/shopping` (gl=in), falling back to SerpApi (`engine=google_shopping`, gl=in).

Not AI: `meta.ai_generated` is `false`, and `meta.label` is "Live listings".

Outliers are dropped in two steps. First, any price outside median ÷ 5 to median × 5 is removed (this catches accessories and bulk lots). Then, when there are at least 8 prices, Tukey 3×IQR fences are applied. Non-INR prices are ignored.

Only the summarised result (at most 10 offers) is cached, for **24 h**; raw provider responses are never stored.

Limits: body ≤ 4 KB, 6 requests/min per IP, 60/day overall.

Request:

```json
{ "query": "Sintex 1000 litre water tank" }
```

`data`:

```json
{
  "query": "Sintex 1000 litre water tank",
  "low": 6499, "median": 6975, "high": 7200, "currency": "INR",
  "offers": [{ "title": "Sintex Tank 1000 L", "price": 6499, "source": "Shop", "link": "https://..." }],
  "offers_considered": 5, "outliers_dropped": 1,
  "source": "serper",
  "fetched_at": "2026-12-24T14:00:00.000Z"
}
```

`low`, `median` and `high` are `number|null` (all null when there are no usable offers). Show `fetched_at` and link every offer to its merchant.

---

## 4. Bring your own Groq key (browser fallback)

Off by default. Use it only when the user pastes their own key and the gateway is unavailable, or when the user turns it on.

- **Storage:** `localStorage['byok.groq']`, in the user's browser only. Never send it to our servers, never put it in URLs or logs, and give the user a "Forget key" button.
  Show the notice: "Your key is stored in this browser and used to call Groq directly."
- **Endpoint:** `POST https://api.groq.com/openai/v1/chat/completions` with `Authorization: Bearer <user key>`.
  Groq answers browser preflights with `access-control-allow-origin: *` (checked 24 Dec 2026), so a direct browser call works.
- **Body:** the same prompts and schemas the gateway uses. Copy the system prompt for the function from its `mod.ts` / `tasks.ts`.

```json
{
  "model": "qwen/qwen3.8-27b",
  "temperature": 0,
  "max_completion_tokens": 800,
  "response_format": { "type": "json_schema", "json_schema": { "name": "sugar_label", "strict": true, "schema": { "...": "same JSON Schema" } } },
  "messages": [
    { "role": "system", "content": "<same system prompt>" },
    { "role": "user", "content": [ { "type": "text", "text": "Read this nutrition label." },
                                   { "type": "image_url", "image_url": { "url": "data:image/jpeg;base64,..." } } ] }
  ]
}
```

  Use `openai/gpt-oss-20b` for fast text tasks and `openai/gpt-oss-120b` for draft-invention and gate-precheck. For those two gpt-oss models, add `"reasoning_effort": "low"`.
- **Parse:** `JSON.parse(choices[0].message.content)`, then validate it client-side against the same shape as section 3, and label the result "AI suggestion (your key)".
- **Errors:** 401 means the key is invalid (ask the user for a new one); 429 means the user's own free-tier limit was hit (show `retry-after`).
- BYO-key mode does not cover `tat-facts` or `tat-price`, because they need server-side search keys and the safe re-fetch.

---

## 5. Security and abuse controls

### 5.1 Request checks, in order

1. **CORS allow-list.** Allowed origins are `https://dhayanithi-545.github.io` (covers all three Pages paths), `http://localhost:<port>`, `http://127.0.0.1:<port>`, and anything in `ALLOWED_ORIGINS`.
   A browser request from any other origin gets 403. Requests without an `Origin` header (curl, the dashboard tester) are allowed but rate-limited. Set `ALLOW_NO_ORIGIN=false` to block them.
2. **Method.** POST for work, GET for health, OPTIONS for preflight.
3. **Publishable-key check** (see 1.4).
4. **Content-Type and size.** `application/json` is required, and the body size is capped per function. The body is streamed and aborted once it passes the cap.
5. **Strict input schema.** Unknown fields and over-long strings are rejected. Images must be JPEG/WebP (checked by magic bytes) and at most 1.5 MB.
6. **Per-IP token bucket** (see 5.2).
7. **Turnstile**, only when `TURNSTILE_SECRET_KEY` is set.
8. **Daily budget per function.** A global token bucket that refills over 24 h, protecting shared free quotas.
9. **Deadline.** 45–60 s per request, and 25 s per provider attempt. Supabase's own idle timeout is 150 s.
10. **Output schema validation** before anything is returned. Model text is parsed, validated and normalised; invalid output moves on to the next provider, and if every provider fails the response is 502.

### 5.2 Rate limiting

**Primary store: Postgres.** The `ai_rate_limit_take()` SQL function does an atomic token-bucket step on `ai_rate_limits`, row-locked with `SELECT ... FOR UPDATE`. The Edge Function calls it through PostgREST with the injected secret (service-role) key.

Bucket keys are `<function>:ip:<sha256(salt|ip) first 32 hex>` and `<function>:global`. Raw IPs are never stored.

**Fallback: in-memory, per isolate.** This is used automatically if the database call fails or takes more than 2.5 s. It is weaker, because each isolate counts separately.

Expired cache rows and idle buckets are removed by `ai_gateway_cleanup()`, which runs on about 1% of requests and, optionally, hourly via pg_cron.

### 5.3 Turnstile (optional, off by default)

To turn it on:

1. Create a widget in Cloudflare Turnstile for the domain `dhayanithi-545.github.io`.
2. Have the app render it and send the token as `x-turnstile-token` (or `turnstile_token` in the body). Tokens are single-use and valid for 5 minutes.
3. **Only then** add the `TURNSTILE_SECRET_KEY` secret.

From that moment, every POST without a valid token gets `403 turnstile_failed`. Optionally, set `TURNSTILE_EXPECTED_HOSTNAME=dhayanithi-545.github.io` as well.

### 5.4 Secrets and logging

- Keys are read only from Supabase secrets. They are never logged and never returned to clients.
- The health check reports only true/false per provider.
- Logs contain the event, function, provider, model, timing and error kind. They never contain prompts, images, keys or provider error bodies.
- Provider errors are mapped to generic messages.

### 5.5 Data notes

- **Groq** doesn't keep inference inputs or outputs by default. It may log them for up to 30 days only for reliability or abuse investigations. Zero Data Retention can be enabled in Groq Console → Data Controls. Data is stored in GCP, US.
- **Gemini free tier:** prompts and images may be used to improve Google products and may be seen by human reviewers. Tell users that "photos may be sent to Google for recognition". Prefer Groq for anything sensitive.

---

## 6. Providers, models and free-tier limits (verified 24 Dec 2026)

### Groq

Sources: console.groq.com/docs/models, /rate-limits, /vision, /structured-outputs and /your-data.

The OpenAI-compatible endpoint is `https://api.groq.com/openai/v1/chat/completions`.

| Role | Model id | Free plan limits (RPM / RPD / TPM / TPD) | Notes |
|---|---|---|---|
| fast text | `openai/gpt-oss-20b` | 10 / 100 / 8K / 200K | strict JSON schema |
| strong text | `openai/gpt-oss-120b` | 10 / 100 / 8K / 200K | strict JSON schema |
| vision | `qwen/qwen3.8-27b` | 10 / 100 / 8K / 200K | text + image, up to 3 images, each image counts as 2,048 input tokens, 20 MB request cap, JSON mode, strict JSON schema |

- `llama-3.1-8b-instant` and `llama-3.3-70b-versatile` are now listed as Enterprise ("Contact Sales"), so they are not used.
- Limits apply per **organisation**, not per key. Several keys only add capacity if they come from **different Groq accounts or organisations**.
- On a 429, Groq sends `retry-after`.
- Structured Outputs: `strict: true` uses constrained decoding and is supported on the three models above. JSON Object mode is the fallback. Streaming and tool use cannot be combined with structured outputs.

### Gemini (optional)

ai.google.dev is blocked on this office network. Model id and limits come from Google AI Developers Forum staff replies:

- `gemini-3.1-flash-lite` is on the free tier, reported at 15 RPM and 500 RPD.
- Grounding with Google Search is **not** free for Gemini 3+ models.

Treat this as "re-check in AI Studio → Rate limits". The model id can be overridden with `GEMINI_MODEL`.

### Cloudflare Workers AI (optional)

- Endpoint: OpenAI-compatible `https://api.cloudflare.com/client/v4/accounts/<CF_ACCOUNT_ID>/ai/v1/chat/completions`.
- Default model: `@cf/meta/llama-4-scout-17b-16e-instruct`, which supports vision.
- Free allowance: 10,000 neurons/day.
- The token needs Workers AI Read and Edit permissions.

### Search and prices (optional)

| Service | Free allowance |
|---|---|
| Tavily | 1,000 credits/month; a basic search costs 1 credit |
| Serper | 2,500 queries, one time |
| SerpApi | 250 searches/month |

### Supabase free plan (shared by all three apps)

| Limit | Value |
|---|---|
| Database | 500 MB |
| File storage | 1 GB |
| Edge Function invocations | 500,000/month |
| Egress | 5 GB |
| Active projects | 2 |

Per function: 256 MB memory, 2 s CPU (waiting on I/O doesn't count), 150 s wall clock, and 150 s request idle timeout. A function bundle can be at most 5 MB when deployed via the dashboard. A project can have up to 100 secrets.

**A free project is paused after 7 days of inactivity.** Any API or function traffic counts as activity. Restore it from the dashboard if that happens.

### What happens when limits are hit

| Limit hit | What users see |
|---|---|
| Per-IP bucket | 429 `rate_limited` with `retry_after_s` |
| One Groq key's limit | Automatically moves to the next key (`_2` … `_9`), then the next provider |
| All AI providers limited | 503 `upstream_unavailable` with a retry hint. Apps fall back to BYO key or manual entry |
| Daily budget per function | 503 `upstream_unavailable` until the bucket refills. Raise it with `<FN>_DAILY_BUDGET` |
| Search or shopping credits used up | tat-facts / tat-price return 503 `upstream_unavailable`. Cached answers keep working |
| Supabase 500k invocations/month | Supabase stops serving functions until the next cycle; the apps' "unavailable" path takes over |
| Project paused | Every call fails (network error or 5xx), so the apps show the fallback |

---

## 7. Developer notes

### Layout

```
supabase/
  ai_gateway.sql              paste into the SQL Editor (tables, RLS, RPCs)
  config.toml                 verify_jwt = false for the five functions (CLI only)
  functions/
    _shared/                  validate (schema + JSON Schema), handler (pipeline), llm (chain + key rotation),
                              ratelimit, cache, db (PostgREST), cors, image, search, safefetch (SSRF), verify, stats, turnstile
    <name>/mod.ts             function logic (exports handler; imported by tests)
    <name>/index.ts           Deno.serve(handler)  (CLI entrypoint)
    <name>/dashboard-paste.ts GENERATED single-file bundle for the dashboard editor
    _tools/bundle.ts          generates the dashboard-paste.ts files
    tests/                    Deno tests (fetch is mocked; no real API calls)
```

### Commands

Run from the repo root:

```bash
npx deno test -A supabase/functions/tests/            # unit tests
npx deno check supabase/functions/*/index.ts          # type-check
npx deno run -A supabase/functions/_tools/bundle.ts   # regenerate dashboard-paste.ts (commit the result)
```

After changing anything under `functions/`, re-run the bundle and redeploy the affected functions in the dashboard.
