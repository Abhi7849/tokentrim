# Architecture

## Stack and rationale
Vanilla HTML/CSS/JS (ES modules), zero dependencies, zero build step. The product is a form, a deterministic calculator and a report — a framework buys nothing user-visible here, while zero-build means instant deploys to GitHub Pages/Vercel/Netlify, a tiny payload for Lighthouse mobile, and code a reviewer can read top to bottom. TypeScript was strongly preferred by the brief; I used JSDoc typedefs + runtime schema validation instead, and documented the trade-off in README Decisions. The cost engine (`js/engine.js`) and intake (`js/intake.js`) are pure modules with no DOM access, which is what makes them unit-testable with `node --test`.

## System diagram
```mermaid
flowchart LR
  U[Visitor] -->|plain English| P[Local parser js/intake.js]
  U -->|manual form| F[Workload lines]
  P -->|inferred fields marked| F
  U -.->|optional, rate-limited| API1[/api/intake.js LLM extraction/]
  API1 -.->|validated JSON| F
  F --> E[Deterministic cost engine js/engine.js]
  M[(Model catalogue js/models.js<br/>18 models, 6 providers)] --> E
  E --> R[Results report + lever chart]
  R -->|URL hash, no PII| S[Shareable public link]
  R -->|email after results| API2[/api/lead.js/]
  API2 --> DB[(Supabase leads table)]
  API2 --> EM[Resend report email]
```

## Data flow
Plain-English text → local parser (or optional LLM endpoint) → structured workload lines, schema-validated, inferred fields marked → user reviews/edits → deterministic engine prices current vs optimised → report. Form state persists in localStorage. Shared reports encode only the workload in the URL hash.

## Lever order (no double-counting)
1. Model downgrade to the cheapest tier-meeting model. 2. Prompt caching on the *recommended* model, repeated prefix only, real cache read/write pricing. 3. Batch pricing on the delayable share. 4. Routing: 60% of the live remainder to the cheapest small model (skipped if quality must stay frontier or already on a small model). 5. Committed capacity: flat 20% off what remains. Each saving = cost before − cost after, re-pricing the whole line from a state object, so lever savings sum exactly to the total (tested).

## LLM cost and latency bounding
The LLM is used only for field extraction, never for maths. Default path is a local parser ($0, instant, offline). The optional `/api/intake.js` endpoint enforces: 2,000-char input cap, 600 max output tokens, temperature 0, 8s timeout, 10 requests/hour/IP, and a hard daily cap (default 500 calls ≈ $0.38/day worst case on a small model — far under the $5/day limit). Cap hit or any failure → 429/502 → UI falls back to the local parser with a clear message. Lead endpoint: validation, 5/hour/IP, 1,000/day cap.

## Handling 10,000 reports/day
The calculator is client-side, so report generation scales with the CDN, not our servers. The only server costs are intake and lead capture: move rate-limit/cap counters from in-memory to Redis/KV, put leads in Postgres with an index on email, queue report emails, add a serverless OG-image endpoint (per-report savings figure, cached at the edge), and cache the pricing catalogue as a versioned JSON file updated by a scheduled job that diffs provider pricing pages. Nothing in the engine changes.
