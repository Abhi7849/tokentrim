# Security

TokenTrim is a free, no-login calculator. The static app (HTML/CSS/JS in
`index.html`, `js/`, `styles.css`) runs entirely in the visitor's browser
and needs no secrets. The two optional serverless endpoints in `api/` are
the only server-side surface, and both are **not deployed yet** — this file
describes the code as written, including its known limitations, so the
deployer knows exactly what they are switching on.

## Public / private separation

- **Public by design:** the model catalogue and prices (`js/models.js`),
  the cost engine (`js/engine.js`), and shareable report links. A share
  link encodes only the workload lines (models, volumes, shares) as
  base64 JSON in the URL hash (`js/app.js`, `#report=...`). Email, company,
  and role are never put in that payload, so they cannot leak through a
  shared link.
- **Private:** lead details (email/company/role/spend band) and all API
  keys. Keys exist only as server-side environment variables read via
  `process.env` in `api/*.js`; no key is referenced anywhere in client
  code. The Supabase key used is the **service key**, which bypasses
  row-level security — it must never be shipped to the browser.
- **Base64 is encoding, not encryption.** Anyone who receives a share link
  can decode the workload in it. Treat a share link as public. (The hash
  fragment is not sent to the server in normal HTTP requests, but it is
  visible to anyone the link is pasted to.)
- **Workload data stays local by default.** Lines persist in
  `localStorage` (`tokentrim-state-v1`); leads are also kept in
  `localStorage` (`tokentrim-leads`) as a fallback. That means lead PII
  sits on the visitor's own device until they clear site data — acceptable
  for a demo fallback, not a storage strategy.

## Input validation

- **Workload schema (`js/intake.js`, `validateLines`)** — shared by the
  local parser, the optional LLM output, restored `localStorage` state,
  and decoded share links: max 10 lines; `modelId`/`task`/`quality` must
  be known enums; `requests`/`inputTokens`/`outputTokens` must be finite
  numbers in `[0, 1e10]`; `repeatedPrefixShare`/`delayableShare` must be
  in `[0, 1]`. Invalid fields are replaced with safe defaults and reported
  as errors; extracted lines are always shown for human review (inferred
  fields badged) before any calculation.
- **LLM intake (`api/intake.js`)** — POST only; `text` required, max
  2,000 characters; temperature 0; `max_tokens: 600`; JSON response format;
  8-second timeout (`AbortSignal.timeout(8000)`). The LLM only extracts
  fields — it never does cost maths. Note: the endpoint returns the parsed
  LLM JSON **without server-side schema validation**; validation happens
  client-side in `validateLines()` before use. A non-browser caller could
  receive unvalidated model output, but it cannot affect other users.
- **Lead capture (`api/lead.js`)** — POST only; email must match a simple
  format regex and be ≤254 chars; `company`/`role`/`spendBand` each
  ≤100 chars. The `report` field is **not** size- or schema-validated
  before being inserted as JSON — see limitations.
- **Rendering** — result HTML is built with `innerHTML` in `js/app.js`,
  but interpolated values are numbers, static labels, and catalogue model
  names; user-typed free text (description, email, company) is never
  rendered back as HTML. Share-link payloads pass through `validateLines`
  before use, and malformed hashes are ignored.

## Rate limits and cost caps (abuse protection)

Both endpoints limit per IP (first entry of `x-forwarded-for`) and enforce
a hard daily cap, so a visitor cannot run up an unbounded bill:

| Endpoint | Per-IP limit | Daily cap | On limit |
|---|---|---|---|
| `POST /api/intake` | 10 requests/hour | `INTAKE_DAILY_CAP` env var, default 500 calls/day | `429`; UI falls back to the local parser |
| `POST /api/lead` | 5 requests/hour | 1,000 leads/day (hard-coded) | `429` |

- **Daily LLM spend bound:** 500 calls/day × ~2.6k tokens/call on a small
  model (≈$0.15/$0.60 per 1M tokens) ≈ **$0.38/day worst case**, far under
  a $5/day ceiling — provided a small/cheap model is configured via
  `LLM_MODEL`. Configuring an expensive model raises this bound; the cap
  counts calls, not dollars.
- **Graceful degradation is the security posture for availability:** cap
  hit, provider error (`502`), endpoint unconfigured (`501`), or no
  backend at all (static hosting) all fall back to the free local parser /
  local lead storage. The calculator itself has no server dependency.

## Secrets handling

- All secrets are environment variables (see `.env.example` for the exact
  list): `LLM_API_KEY`, `SUPABASE_SERVICE_KEY`, `RESEND_API_KEY`, plus
  non-secret config (`LLM_MODEL`, `LLM_BASE_URL`, `INTAKE_DAILY_CAP`,
  `SUPABASE_URL`, `LEAD_FROM_EMAIL`).
- `.env.example` contains **placeholder values only**. Real values belong
  in the hosting provider's env-var settings (e.g. Vercel project
  settings), never in the repo, never in client code, never in chat/logs.
- ⚠️ **There is currently no `.gitignore` in this repo.** Before the first
  push, add one covering at least `.env*` (except `.env.example`) so a
  local env file can never be committed by accident. If a key is ever
  committed or shared, rotate it — deleting the commit is not enough.

## Known limitations (honest list)

1. **In-memory rate limiting.** Counters live in a module-level `Map` and
   day counter per serverless instance. They reset on cold start, are not
   shared across instances/regions, and the `hits` map is never pruned.
   Good enough to bound demo costs; at real scale move counters to
   Redis/KV (see `ARCHITECTURE.md`, "Handling 10,000 reports/day").
2. **`x-forwarded-for` trust.** The client IP is taken from the first
   `x-forwarded-for` entry. Behind a platform that sets this header
   (e.g. Vercel) that is the real client; anywhere the header can be
   spoofed, per-IP limits can be evaded (the daily cap still holds).
   Requests with no header share one `'unknown'` bucket.
3. **Daily cap counts successes.** `dayCount` increments only after a
   successful LLM response / lead insert, so failed attempts are bounded
   by the per-IP limit but not the daily cap.
4. **No auth, CAPTCHA, or CSRF token.** Endpoints are anonymous by design
   (no-login product). There is no CORS configuration, so browser calls
   are effectively same-origin; non-browser abuse is bounded only by the
   rate limits/caps above. Lead emails are not verified (no double
   opt-in), so a third party's email could be submitted — the report email
   is a single plain-text message, and Resend failures are swallowed so a
   bad address never loses the lead row.
5. **Unbounded `report` payload** in `api/lead.js` (no size/schema check)
   and no explicit request-body size limit in either endpoint — the
   platform's default body limit is the only bound. Validate/cap before
   production use.
6. **No database schema/RLS in the repo.** The `leads` table
   (`email, company, role, spend_band, report jsonb, created_at`) must be
   created manually in Supabase; with the service key bypassing RLS, the
   endpoint code is the only gatekeeper. Keep the table private; never
   expose it with a public/anon key without restrictive policies.
7. **No security headers configured.** There is no `vercel.json`,
   `_headers`, or CSP in the repo yet. Add CSP / `X-Content-Type-Options`
   / `Referrer-Policy` at deploy time. (The page loads no third-party
   scripts, fonts, or trackers, which keeps the CSP simple.)
8. **Privacy wording vs. behaviour:** `index.html` says parsing "runs
   locally… nothing is sent anywhere", and `js/app.js` does try
   `POST /api/intake` first. With no backend configured that call fails
   and parsing is indeed local. **If the LLM endpoint is configured, the
   description text is sent to the server and on to the LLM provider** —
   update the page copy to say so before enabling it.
9. **Prompt injection surface is contained, not eliminated.** User text
   goes to the LLM as a user message; a crafted description could make the
   model return odd field values, but enum/range validation plus the
   mandatory review step mean the worst case is a wrong-but-visible
   workload line in the attacker's own browser.
10. **Zero dependencies** means no third-party supply-chain surface in the
    app itself — but also no framework security updates; the code above is
    the whole story.
