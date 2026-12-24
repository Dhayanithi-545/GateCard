# AI gateway (Supabase Edge Functions)

One Supabase project (`npphpdhfkizrosvpwobm`, the GateCard one) serves all three apps on
`https://dhayanithi-545.github.io/` (`/SugarSpoon/`, `/GateCard/`, `/tellaboutthis/`).

| Function | App | Purpose |
|---|---|---|
| `sugar-label` | SugarSpoon | Reads sugar figures from a nutrition-label photo |
| `gatecard-ai` | GateCard | Drafting/teaching helpers (5 tasks) |
| `tat-identify` | Tell About This | Identifies a product from text, a photo or a barcode |
| `tat-facts` | Tell About This | Sourced facts, each re-checked on the live page |
| `tat-price` | Tell About This | Live Indian shopping prices |

Base URL: `https://npphpdhfkizrosvpwobm.supabase.co/functions/v1/<function-name>`

---

## Deploy order

1. **sugar-label** (SugarSpoon already calls it)
2. **gatecard-ai**
3. **tat-identify**, **tat-facts**, **tat-price**

The SQL (`supabase/ai_gateway.sql`) is already run. If you ever need to run it again, it is safe to re-run.

---

## Owner guide: deploy `sugar-label` (click by click)

### 1. Secrets (once, shared by all functions)

1. Open https://supabase.com/dashboard/project/npphpdhfkizrosvpwobm
2. In the left sidebar, click **Edge Functions**, then **Secrets**.
3. Add each secret: type the **Key** and **Value**, then click **Save**.

| Key | Needed for | Value |
|---|---|---|
| `GROQ_API_KEY` | required for sugar-label and gatecard-ai | a key from https://console.groq.com/keys |
| `GROQ_API_KEY_2` … `GROQ_API_KEY_9` | optional extra keys | add as many as you like, `_2` to `_9`. The functions rotate through them and skip to the next key when one hits its limit |
| `RATE_LIMIT_SALT` | recommended | any long random text, for example 40 random letters. It is used to hash visitor IPs before they are stored. If it is missing, the project URL is used instead, which still works but is less private |

Don't add anything starting with `SUPABASE_`. Supabase provides those automatically.

### 2. Create the function

1. Click **Edge Functions** in the left sidebar, then **Functions**.
2. Click **Deploy a new function**, then **Via Editor**.
3. Set the function name to exactly **`sugar-label`**.
4. Delete everything in the editor's `index.ts`.
5. In GitHub, open `supabase/functions/sugar-label/dashboard-paste.ts` and click **Raw**. Select all, copy it, and paste it into `index.ts`.
   This one file contains everything; no other files are needed.
6. Click **Deploy function** and wait for the success message (10–30 s).

### 3. JWT setting: turn it OFF

1. Open the function (**Edge Functions → Functions → sugar-label**), then click **Details** (or **Settings**).
2. Find **"Verify JWT with legacy secret"** (older dashboards call it "Enforce JWT verification"). Switch it **OFF** and click **Save**.

Why: the apps call the function with the project's **publishable key** (`sb_publishable_...`), which is not a JWT, so the platform's JWT check would reject every call with 401.
The function does its own check instead: it only accepts requests whose `apikey` header matches one of this project's publishable keys, which Supabase provides to it automatically.
It also only allows browser calls from `https://dhayanithi-545.github.io` and `http://localhost:*`, and it rate-limits each IP.

### 4. Test it

**Quick health check.** This works from any browser tab:
`https://npphpdhfkizrosvpwobm.supabase.co/functions/v1/sugar-label` returns
`{"ok":true,"function":"sugar-label","providers":{"groq":true,...}}`. If `groq` is `false`, the secret name is wrong.

**curl test.** Put your publishable key in place of `PUBLISHABLE_KEY`. You can find it under **Project Settings → API Keys**.

```bash
curl -i https://npphpdhfkizrosvpwobm.supabase.co/functions/v1/sugar-label \
  -H "apikey: PUBLISHABLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"image":"data:image/jpeg;base64,AAAA"}'
```

Expected: `400` with `{"ok":false,"error":{"code":"bad_request",...}}`. This proves auth, routing and validation work.
With a real photo, the response is `200` with `data.sugars_per_100` and the other fields.

**Dashboard "Test" button.** Open the function and click **Test**. Set:

- Method: POST
- Header: `Content-Type: application/json`
- Authorization: the publishable key
- Body: `{"image":"data:image/jpeg;base64,AAAA"}`

You should get the same 400.

---

## `sugar-label` contract

`POST /functions/v1/sugar-label`

Headers: `apikey: <publishable key>`, `Content-Type: application/json`, optional `x-turnstile-token`.

Request:

```json
{ "image": "data:image/jpeg;base64,/9j/4AAQ...", "hint": "chocolate bar" }
```

- `image`: JPEG or WebP data URL, at most 1.5 MB decoded. Resize on the client to at most 1600 px, for example with `canvas.toDataURL('image/jpeg', 0.85)`.
- `hint`: optional, up to 200 characters.

Response 200:

```json
{
  "ok": true,
  "data": {
    "sugars_per_100": 48.5,
    "added_sugars_per_100": 45.0,
    "unit": "g",
    "serving_size": 25,
    "pack_size": 100,
    "product_name": "Example Milk Chocolate",
    "confidence": "high",
    "notes": ""
  },
  "meta": {
    "function": "sugar-label", "ai_generated": true, "label": "AI suggestion",
    "disclaimer": "AI-generated suggestion. It can be wrong: verify before relying on it.",
    "provider": "groq", "model": "qwen/qwen3.8-27b", "cached": false, "request_id": "..."
  }
}
```

Any of the numbers can be `null`; the model is told to return null rather than guess.

Errors always look like `{ "ok": false, "error": { "code", "message", "retry_after_s"? }, "request_id" }`:

| HTTP | code | Meaning / client action |
|---|---|---|
| 400 | `bad_request` | Fix the input |
| 401 | `unauthorized` | Missing/wrong `apikey` header |
| 403 | `forbidden_origin` / `turnstile_failed` | Wrong site, or the human check failed |
| 413 | `payload_too_large` | Image too big: resize more |
| 415 | `unsupported_media_type` | Not JPEG/WebP |
| 429 | `rate_limited` | Too many requests from this visitor. Wait `retry_after_s` |
| 502 | `upstream_invalid_output` | Model answer failed validation. Retry once |
| 503 | `not_configured` / `upstream_unavailable` | Gateway unavailable (no key, or free quota used up). Use the fallback |
| 504 | `timeout` | Retry later |

*(The full guide for the other functions follows below as they are pushed.)*
