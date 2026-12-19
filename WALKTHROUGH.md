# Walkthrough — Interviewer Q&A

Answers grounded in the code as it exists on **2026-12-19 (Day 1)**.
Status honesty first: the app is built and unit-tested locally
(unit tests passing locally — 12/12 when run on 2026-12-19), **not deployed**, the GitHub repo
(`github.com/Abhi7849/tokentrim`) is still empty pending the owner's
repo-access selection, and **no customer conversations have been done**.
Where an answer describes intended behaviour of undeployed code, it says so.

## Architecture

**Q: Walk me through the system.**
Vanilla HTML/CSS/JS, ES modules, zero dependencies, zero build step.
Three pure modules do the work: `js/models.js` (catalogue of 18 models
across 6 providers, with tier + pricing), `js/intake.js` (deterministic
plain-English parser + schema validation), `js/engine.js` (deterministic
cost maths, no DOM access — which is why it is unit-testable with
`node --test`). `js/app.js` is the only DOM layer. Two optional
Vercel-style serverless functions (`api/intake.js`, `api/lead.js`) add LLM
field extraction and lead capture; the app works fully without them.
Diagram and data flow: `ARCHITECTURE.md`.

**Q: Why vanilla JS instead of React/TypeScript, when the brief prefers TS?**
The product is one form and one report. A framework adds bundle weight and
build failure modes for no user-visible benefit, and zero-build deploys
anywhere, including GitHub Pages. The cost — no compile-time type
checking — is mitigated with JSDoc typedefs, runtime schema validation at
every boundary (`validateLines`), and tests. It is the trade-off I would
revisit first at team scale. (README, "Decisions".)

**Q: Where does an LLM fit?**
Only field extraction, never maths. Default intake is a local regex/keyword
parser (`parseDescription` in `js/intake.js`): free, instant, offline. If a
deployer configures `LLM_API_KEY`, `api/intake.js` asks a small model
(temperature 0, 600 max output tokens, JSON mode, 8s timeout) to extract
the same fields. Either way the output passes `validateLines()` and is
shown to the user with inferred fields badged before any calculation.

## Cost formula

**Q: What is the core formula?**
Per workload line, monthly cost on a model is
`(requests × inputTokens / 1e6) × inputPrice + (requests × outputTokens / 1e6) × outputPrice`
(`baseCost` in `js/engine.js`), with prices in USD per 1M tokens from
`js/models.js`, each traced to an official provider page in
`PRICING_SOURCES.md` (checked 2026-12-19).

**Q: How are the levers priced, exactly?**
`stateCost(line, state)` re-prices the whole line from a lever state
`{model, routeModel, cacheShare, batchShare, routeShare}`. Requests are
partitioned, never overlapped: `batchShare` of requests run async at
`(1 − batchDiscount)` on the chosen model; of the live remainder,
`routeShare` goes to the small routing model and the rest stays. Inside
every bucket, `cacheShare` of input tokens (the repeated prefix) bills at
`cacheRead` plus amortised cache writes (`cacheWrite × 0.01`, assuming the
prefix is rewritten ~1% as often as it is read) instead of full input
price; providers with no cache discount (`cacheRead: null`, e.g. Llama on
Groq) get exactly zero caching saving. DeepSeek has `batchDiscount: 0`
(no published batch discount), so its batch lever is an honest zero.

**Q: How do you avoid double-counting?**
Levers apply in a fixed order, each measured on the already-discounted
remainder: **1.** model downgrade to the cheapest tier-meeting model,
**2.** prompt caching on the *recommended* model, **3.** batch pricing on
the delayable share, **4.** routing 60% of the live remainder to the
cheapest small model (skipped if quality must stay frontier or the chosen
model is already small), **5.** committed capacity, flat 20% off what
remains. Each saving is `cost before − cost after` from re-pricing the
state, so the deltas telescope: `sum(lever savings) === current −
optimised` exactly. A unit test asserts that equality
(`tests/engine.test.js`, "no double-counting…"). Independent per-lever
estimates would double-count — e.g. caching savings on a model you are
replacing anyway.

**Q: How do you decide a cheaper model is "good enough"?**
Each model has a tier (1 small / 2 mid / 3 frontier). `requiredTier(task,
quality)` sets the bar: `frontier` → tier 3; `cheapest` → tier 1;
`good-enough` → tier 1 for classification/summarisation, tier 2 otherwise
(chat, code, RAG, agentic). `rankedOptions` filters to models at or above
the bar and ranks by `baseCost` for that line; the cheapest wins, and a
downgrade is only recommended if it is actually cheaper than the current
model — otherwise the report says "keep your model" and savings come only
from pricing levers. The routing model is the cheapest tier-1 model for
that line's token shape (`cheapestSmall`), and routing assumes 60% of
live requests are easy (`ROUTING_EASY_SHARE = 0.6`, stated in the UI).
Known simplification: ranking uses base cost before levers, so in rare
cases a model with better cache/batch terms could win after levers while
ranking second on base cost.

**Q: What are the parser's defaults and limits?**
Defaults (`DEFAULTS` in `js/intake.js`): 10,000 requests/month, 1,000
input / 500 output tokens, chat task, good-enough quality, 30% repeated
prefix, 0% delayable. The parser splits on "and"/`;`/newlines (max 6
segments), maps provider keywords to a representative model (e.g. any
GPT/OpenAI mention → GPT-6.2 Sol), task keywords to task types, parses
"40k"/"1.5 million" volumes, treats nightly/daily volumes as ×30/month,
and sets delayable share to 100% for nightly/batch wording. Anything not
found stays at the default and is badged `inferred`. Segments with no
signal at all are skipped; gibberish yields zero lines and the UI falls
back to the manual form. It is deliberately crude — the review step is
the safety net, and the optional LLM endpoint exists for messy text.

## Intake fallback

**Q: What happens when the LLM endpoint fails or is off?**
`js/app.js` tries `POST /api/intake` first; on any failure — network
error (static hosting), `501` (not configured), `429` (rate limit or
daily cap), `502` (provider error) — it runs the local parser and tells
the user ("Parsed locally in your browser… check the inferred fields").
If both produce nothing, the user fills the form manually. The calculator
never blocks on AI. Lead capture degrades the same way: the lead is kept
in `localStorage` and the UI says the backend is not deployed, rather
than silently losing the signup.

## Trade-offs

**Q: Biggest trade-offs?** (Full list: README "Decisions".)
Vanilla + JSDoc over TypeScript (above). Local parser by default over
LLM-first intake (works with AI off, $0 for most visitors, no provider
outage risk; weaker extraction). Sequential lever deltas over independent
estimates (provably no double-counting; order-dependence is documented
and shown in the UI). Shareable report in the URL hash over server-stored
reports (zero backend for the growth loop, email/company can never leak
because they are never in the payload; cost: long URLs and a static,
relative `og.svg` preview image that many scrapers will not render —
a serverless OG endpoint with an absolute raster image is the fix).
Honest small-savings message under $50/month ("your setup is already
efficient") over always pushing Meterline — trust is the conversion asset.

**Q: How would this handle 10,000 reports/day?**
Report generation is client-side, so it scales with the CDN. Server load
is only intake + leads: move rate-limit/cap counters from in-memory to
Redis/KV, index leads by email in Postgres, queue report emails, add a
cached serverless OG-image endpoint, and serve the pricing catalogue as a
versioned JSON updated by a scheduled diff of provider pricing pages.
The engine does not change. (`ARCHITECTURE.md`.)

## Security

**Q: How do you stop someone running up your LLM bill?**
Layered caps in `api/intake.js`: 2,000-char input cap, 600 max output
tokens, 10 requests/hour/IP, hard daily cap (`INTAKE_DAILY_CAP`, default
500 calls ≈ $0.38/day worst case on a small model, far under $5/day),
then `429` + local-parser fallback. Lead endpoint: validation, 5/hour/IP,
1,000/day cap. Secrets are server-side env vars only; the Supabase service
key never reaches the client. Honest limitations — in-memory counters
that reset on cold start, `x-forwarded-for` trust, unvalidated `report`
payload, no CAPTCHA/auth/CSRF token, no `.gitignore` or security headers
yet — are listed in `SECURITY.md` rather than hidden.

**Q: What data do you collect?**
By default, none leaves the browser: workload lines live in
`localStorage`, parsing is local, share links encode only the workload.
Email/company/role are asked only after results, only if the user submits
the lead form. Caveat, stated in `SECURITY.md`: if the LLM endpoint is
configured, description text is sent to the LLM provider, and the page
copy must be updated to say so before enabling it.

## Pricing and accuracy

**Q: Can I trust the prices?**
Every price in `js/models.js` appears in `PRICING_SOURCES.md` with the
provider's official pricing URL and a 2026-12-19 check date, including
caveats: DeepSeek figures are off-peak (peak is 2×), Gemini 3.8 Flash is
intro pricing that doubles 1 Jan 2027, Claude Haiku 5.5's rate is for
prompts up to 100K tokens. A consistency audit on 2026-12-19 confirmed
all 18 models match between code and doc; its gaps (provider-level rather
than per-model links, no live re-verification in that audit) are flagged
in `PRICING_SOURCES.md`. The estimate still will not match an invoice to
the cent — negotiated discounts, long-context surcharges, and tokenizer
differences move real bills; the lever ranking is the robust part.

**Q: How is it tested?**
Unit tests via `node --test`, zero dependencies (12 tests on Day 1): hand-calculation check,
no-double-counting equality, frontier bar respected, tier logic, caching
and batch lever behaviour, already-cheapest kept, aggregation, parser on
the brief's example, number parsing, gibberish fallback, and schema
validation of bad LLM output. Run locally on 2026-12-19: 12 pass, 0 fail (suite may have grown since; re-run before quoting).
CI is defined (`.github/workflows/ci.yml`) but has never run — the remote
repo is still empty. No Lighthouse score has been measured; none is claimed.

**Q: Was this built with AI?**
Yes — heavily, with Muse in a multi-agent setup (pricing research, code
and doc drafts, tests), disclosed in `SKILLS_AND_TOOLS.md` and
`RETRO.md`. Not delegated: customer conversations (none done yet, none
invented), deployment, screenshots, and final verification claims.
