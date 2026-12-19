# TokenTrim — LLM Cost Optimizer

**Live URL:** _TODO before submit — deploy to Vercel/Netlify/GitHub Pages and paste the URL here._
**Demo video:** _TODO before submit._

TokenTrim is a free web app for engineers and founders who pay for LLM APIs. You describe your workload in plain English (or fill a short form), and it instantly shows what you spend today, which cheaper models meet your quality bar, and what prompt caching, batch pricing, routing and committed capacity would each save — with the maths shown and no double-counting. No login; email is asked only after results. It is built as a lead-generation asset for Meterline (fictional): teams with large, inefficient workloads are exactly who Meterline sells committed capacity and routing to.

**Name:** "TokenTrim" — tokens are the unit you are billed in, trimming is the promise. Short, sayable on a podcast, and it does not sound like an enterprise dashboard.

## Screenshots
_TODO before submit: add 3+ screenshots of the deployed app here (landing, workload form, results report). Localhost screenshots do not count._

## Quick start
```bash
npm test          # 12 tests, node --test, zero dependencies
npm run lint      # syntax check
npx serve .       # or any static server; open the printed URL
```
Deploy: push to GitHub, import into Vercel (or Netlify / GitHub Pages). The static app works with no env vars. Optional backend env vars (see ARCHITECTURE.md): `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `RESEND_API_KEY`, `LEAD_FROM_EMAIL`.

## Decisions (5 trade-offs)
1. **Vanilla JS + JSDoc types, zero build step** over React/TypeScript: the app is one form and one report; a framework would add bundle weight and build failure modes for no user benefit, and zero-build deploys anywhere (GitHub Pages included) and keeps Lighthouse mobile high. Cost: no compile-time type checking — mitigated with JSDoc typedefs, schema validation at every boundary, and tests. This is the trade-off I would revisit first at team scale.
2. **Deterministic local parser by default, LLM optional** over LLM-first intake: the tool must work with AI off, cost $0 to run for most visitors, and never block on a provider outage. The LLM endpoint exists for messy descriptions, behind rate limits and a daily cap.
3. **Levers applied in a fixed order on the remaining cost** over independent lever estimates: independent estimates double-count (e.g. caching savings on a model you are replacing). Sequential deltas sum exactly to the total saving, which a test proves.
4. **Shareable report encoded in the URL hash** over server-stored reports: zero backend needed for the growth loop, works on static hosting, and email/company can never leak because they are never in the payload. Cost: very long URLs for many lines, and the OG image is static rather than per-report (documented limitation; a serverless OG endpoint is the fix).
5. **Honest small-savings message** over always pushing Meterline: under $50/month we say "your setup is already efficient" and offer price-drop alerts. Trust is the conversion asset; invented savings would destroy it.
