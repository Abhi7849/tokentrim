# Tests

Run everything: `npm test` (Node 20+, `node --test`, zero dependencies — only
`node:test` + `node:assert`). Single file: `node --test tests/api.test.js`.
Lint: `npm run lint`. CI (`.github/workflows/ci.yml`) runs both on every push to `main`.

**63 tests: 59 passing, 0 failing, 4 `todo`** (known bugs, below) as of 2026-12-19.
`todo` tests assert the *correct* behaviour and currently fail without failing
the suite; when a bug is fixed, its test starts passing and the `todo` marker
should be removed.

| File | Tests | Covers |
|---|---|---|
| tests/engine.test.js | 8 | Hand-calculated current cost; no double-counting (lever savings sum to total); frontier never downgrades below tier 3 / never routes; classification can use a small model; cache lever on/off; batch lever on delayable share only; already-cheapest model kept; workload totals + annual aggregation |
| tests/engine-edges.test.js | 18 | Zero-volume and zero-token lines; boundary cache share 0%/100% (exact cache-read + amortised write maths); boundary batch share 0%/100%; batch lever zero when provider has no batch discount (DeepSeek); cache lever zero when model has no cache discount (Llama/Groq); out-of-range/NaN shares clamped; unknown model throws; frontier keeps tier 3 even for classification; annual = monthly × 12; committed-capacity lever is exactly 20% of the pre-committed remainder; routing 60/40 split priced exactly; routing applies only to the non-batch remainder (100% delayable ⇒ routing saving 0, 50% ⇒ half); multi-line aggregation edges (empty workload, duplicated lines, zero line, lever totals); `rankedOptions` sorted/tier-filtered/limit; linear volume scaling |
| tests/intake.test.js | 4 | Brief example parses to two lines with inferred fields marked; `parseCount` k/million/commas; gibberish ⇒ zero lines (manual-form fallback); schema validation rejects/repairs bad LLM output |
| tests/intake-edges.test.js | 16 | `validateLines`: non-array/empty/null rejection, 10-line cap + truncation, missing fields filled from defaults, missing `modelId` error + repair, null/garbage entries, numeric-string coercion, exact boundary values (0, 1e10, shares 0/1) vs just-outside, repaired output always prices safely in the engine; `parseCount` edges (units, Indian comma grouping, rounding, unit-only ⇒ null); empty/short/non-string input ⇒ zero lines without throwing; long gibberish ⇒ zero lines; inferred marking (stated vs guessed fields); nightly/batch ⇒ `delayableShare` 1 and nightly volume ×30; frontier/cheapest wording; model aliases + task keywords; long/short prompt estimates; 6-line parser cap |
| tests/api.test.js | 17 | `api/lead.js` + `api/intake.js` handlers invoked directly with mock req/res, stubbed `fetch`, toggled env vars (no pure validation helpers are exported, so handler-level tests are the unit level): 405 on non-POST; lead email validation (missing/malformed/>254 chars) and 100-char field limits; 501 when backend/AI unconfigured (never fake success); lead insert payload (`spend_band` mapping, defaults); storage failure ⇒ 502; report-email failure doesn't lose a stored lead; per-IP rate limits (lead 5/hour, intake 10/hour, 11th/6th ⇒ 429 without calling the provider) and window expiry after 1 hour (mocked `Date`); hard daily caps (lead 1000/day via fresh module instance + 1000 mocked inserts; intake via `INTAKE_DAILY_CAP` + fresh instance); intake text limits (empty/>2000 chars ⇒ 400, exactly 2000 accepted); LLM call shape (`max_tokens` 600, `temperature` 0, auth header); provider error / network failure / malformed LLM JSON / missing choices ⇒ 502 with local-parser fallback message |

## Bugs found by these tests and fixed 2026-12-19

1. **Routing can raise the optimised cost** (`tests/engine-edges.test.js`).
   When the recommended model has a cache discount but the cheapest small
   routing target has none (e.g. Mistral Small 4 at 100% repeated prefix,
   input-heavy line), routing to Llama 3.1 8B costs more than staying.
   `analyseLine` clamps the reported routing saving at 0 but still advances
   to the pricier state, so `optimisedCost` goes up (~$2.88 vs ~$1.20 in the
   test case) and lever savings no longer sum to the total saving.
2. **Engine doesn't guard negative volume** (`tests/engine-edges.test.js`).
   `analyseLine({requests: -1000})` returns negative costs. Both real entry
   points guard it (`validateLines` repairs negatives; the manual form clamps
   at 0), so this is defence-in-depth, not currently reachable from the UI.
3. **Nightly volume tied to a noun isn't scaled to monthly**
   (`tests/intake-edges.test.js`). "a nightly job that tags 10k tickets"
   parses as 10k/month, while "a nightly classification job processing 10k"
   parses as 300k/month. The LLM intake prompt specifies nightly X ⇒ X×30.
4. **Lead storage network failure throws** (`tests/api.test.js`). The
   Supabase insert `fetch` in `api/lead.js` has no try/catch, so a
   network-level failure rejects the handler (platform 500, no JSON error)
   instead of returning the documented 502. (`api/intake.js` handles this
   correctly.)

Minor, untested: `parseCount('-5k')` and `parseCount('.5k')` both return
5000 (sign/leading-dot ignored) — unreachable via `parseDescription`, whose
capture regex only passes digits to `parseCount`. Handlers also assume
`req.headers` exists (true on Vercel; a headerless mock req throws).

## Not covered

- Browser UI (`js/app.js`, `index.html`) — no DOM test harness; engine and
  intake logic it calls are covered above.
- Real provider/Supabase/Resend calls — `fetch` is stubbed; request shape and
  status handling are asserted, live integration is not.
- Rate-limit/daily-cap state is per-process in-memory (as documented in the
  handlers); tests use fresh IPs and fresh module instances to isolate it.
