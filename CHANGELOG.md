# Changelog

All notable changes to TokenTrim, newest first. Entries are added on the
day the work happens — no backfilled or invented entries.

## Unreleased — 2026-12-19 (Day 1)

Status: built and tested locally; **not deployed**. The GitHub repo
(`github.com/Abhi7849/tokentrim`) exists but is empty (push blocked
pending the owner's repo-access selection). No customer conversations yet.

### Added

- **Model catalogue** (`js/models.js`): 18 models across 6 providers
  (OpenAI, Anthropic, Google, Mistral, DeepSeek, Llama on Groq) with
  quality tiers and input/output/cache/batch pricing; sources and caveats
  recorded in `PRICING_SOURCES.md` (checked 2026-12-19).
- **Deterministic cost engine** (`js/engine.js`): current vs. optimised
  monthly/annual cost per workload line, five levers in fixed order
  (downgrade → caching → batch → routing → committed capacity), each
  saving measured on the remaining cost so levers cannot double-count.
- **Plain-English intake** (`js/intake.js`): local deterministic parser
  with inferred-field marking, plus shared schema validation
  (`validateLines`) for parser output, LLM output, saved state, and
  share links. Manual form always available as fallback.
- **UI** (`index.html`, `styles.css`, `js/app.js`, `og.svg`): workload
  form, results report with lever chart and line-by-line breakdown,
  honest small-savings messaging, shareable report link (workload only,
  no email/company), lead form shown after results, `localStorage`
  persistence. Vanilla JS, zero dependencies, zero build step.
- **Optional serverless endpoints** (`api/intake.js`, `api/lead.js`):
  LLM field extraction and Supabase/Resend lead capture, both with
  per-IP rate limits and hard daily caps, both degrading gracefully
  (`501` + client fallback) when unconfigured. Not deployed or configured.
- **Tests and CI**: unit tests (`tests/engine.test.js`,
  `tests/intake.test.js`; 12 tests at this Day 1 snapshot) via
  `node --test` — run locally 2026-12-19, 12 pass / 0 fail. GitHub Actions workflow (`.github/workflows/ci.yml`)
  defined but not yet run (remote repo empty).
- **Documentation**: first drafts of the required Markdown docs,
  including `README.md`, `ARCHITECTURE.md`, `BUILD_LOG.md`,
  `PRICING_SOURCES.md`, `SKILLS_AND_TOOLS.md`, `SECURITY.md`,
  `DEPLOYMENT.md`, `WALKTHROUGH.md`, this changelog, and
  `.env.example` (placeholder values only).

### Known gaps at end of Day 1

- Not deployed; no live URL, screenshots, demo video, or Lighthouse score.
- GitHub repo empty; first push and first CI run still pending.
- Backend (Supabase/Resend/LLM keys) not configured; `leads` table not created.
- No `.gitignore` or security headers yet (see `SECURITY.md`).
- 3 real customer conversations not done (`CUSTOMER_CONVERSATIONS.md`
  is still a TODO template) — required before submission.
