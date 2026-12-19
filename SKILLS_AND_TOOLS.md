# Skills and Tools

> Honest status as of **2026-12-19 (Day 1)**: TokenTrim is built and tested
> locally. It is **not deployed**, the GitHub repo
> (`github.com/Abhi7849/tokentrim`) exists but is **empty** (push is blocked
> pending the owner's repo-access selection), and **no customer conversations
> have been done yet**. Nothing in this file should be read as claiming
> otherwise.

## AI assistance disclosure

This project was built with heavy AI assistance from **Muse** (Meta's
personal AI agent), using a multi-agent setup: a parent orchestrator
delegating bounded subtasks (e.g. pricing research, engine/UI build, test
writing, documentation) to specialist subagents, then integrating and
testing the result. This is also disclosed in `RETRO.md` ("How I used AI
coding tools").

What AI assistance was used for, per `BUILD_LOG.md` and `RETRO.md`:

- Researching and recording current pricing for 18 models across 6 providers
  (sources and caveats in `PRICING_SOURCES.md`).
- First drafts of the deterministic cost engine (`js/engine.js`), the local
  plain-English parser (`js/intake.js`), the UI (`index.html`, `js/app.js`,
  `styles.css`), and the optional serverless endpoints (`api/intake.js`,
  `api/lead.js`).
- Writing the automated tests (`tests/engine.test.js`,
  `tests/intake.test.js`; 12 tests at the time of this Day 1 draft) and
  the CI workflow (`.github/workflows/ci.yml`).
- Drafting the required Markdown documentation, including this file.

What AI was **not** trusted with (per `RETRO.md`):

- Final pricing numbers without a source check — every price in
  `js/models.js` is meant to trace to an official provider pricing page
  listed in `PRICING_SOURCES.md`.
- Customer conversations — these must be real; none have happened yet, and
  none are invented anywhere in this repo (`CUSTOMER_CONVERSATIONS.md` is
  still a TODO template).
- Claiming anything is "done" without running tests. On 2026-12-19,
  `node --test` was run locally on the then-current suite:
  **12 tests, 12 pass, 0 fail** (the suite may grow after Day 1; re-run
  before quoting a count).

An exact line-by-line authorship split (which lines a human typed vs. which
an agent drafted) cannot be reconstructed honestly after the fact, so it is
not claimed here. The accurate summary is: AI drafted most code and docs;
the human owner directed the work, owns the accounts and decisions, and is
responsible for verifying the result.

## Tools and technologies actually used

| Tool / technology | What it was used for |
|---|---|
| Vanilla HTML/CSS/JavaScript (ES modules) | The whole app. Zero dependencies, zero build step (`package.json` has no `dependencies`). |
| JSDoc typedefs (e.g. the `Model` typedef in `js/models.js`) | Type documentation in place of TypeScript — a deliberate trade-off, see README "Decisions". |
| Node.js built-in test runner (`node --test`) | Unit tests for the engine and intake parser (12 on Day 1). No test framework dependency. |
| `node --check` (via `npm run lint`) | Syntax checking of `js/*.js` and `api/*.js`. This is a syntax check only — it is not a linter or type checker. |
| GitHub Actions (`.github/workflows/ci.yml`) | CI definition: runs lint + tests on push to `main` and on pull requests. **Not yet exercised** — the remote repo is still empty, so CI has never run. |
| Vercel-style serverless function convention (`api/*.js`, default-exported `handler(req, res)`) | Optional LLM intake and lead-capture endpoints. Written to that convention but **never deployed or run on Vercel**. |
| Supabase REST API (`/rest/v1/leads`) | Intended lead storage in `api/lead.js`, via plain `fetch` — no SDK. **Not configured**; no Supabase project, table, or keys exist for this app yet. |
| Resend API (`https://api.resend.com/emails`) | Intended report email in `api/lead.js`, via plain `fetch`. **Not configured**; no API key or verified sender domain yet. |
| OpenAI-compatible chat-completions API shape | Optional LLM field extraction in `api/intake.js` (configurable base URL/model). **Not configured**; no LLM API key is set, and the app's default path uses no LLM at all. |
| `localStorage` + URL hash | Client-side persistence of workload lines/leads, and shareable report links with no backend. |
| Official provider pricing pages | Source for all 18 model prices (URLs in `PRICING_SOURCES.md`, checked 2026-12-19). |

## Manual vs. AI-assisted split

**Human (Abhishek, the owner):**

- Owning the assignment, the GitHub account/repo, and all account-level
  actions (repo-access selection, any future deployment, env-var entry).
- Directing priorities and approving the direction of work.
- Still to do personally: deployment, screenshots of the deployed app,
  the 3 real customer conversations, demo video, and final submission.
  None of these can be delegated to an AI without becoming fabrication.

**AI-assisted (Muse multi-agent):**

- Pricing research synthesis, code drafting, test writing, doc drafting,
  and local verification runs (tests/lint) as described above.

## Unavailable / not yet done — no guarantees claimed

- **No live deployment.** There is no live URL. Deployment steps are in
  `DEPLOYMENT.md`, but they have not been executed.
- **No Lighthouse guarantee.** Lighthouse mobile scores have **not** been
  measured. Zero-build vanilla JS should keep the payload small, but that
  is an expectation, not a measured score. Do not quote a Lighthouse number
  for this project until one is actually run against the deployed URL.
- **No backend accounts.** Supabase, Resend, and LLM provider keys are not
  set up. Both `api/` endpoints return `501` until configured, and the
  client falls back gracefully (local parser; lead kept in `localStorage`).
- **No TypeScript / framework tooling.** Deliberately not used (see README
  trade-offs); there is no compile-time type checking.
- **No analytics, error tracking, or monitoring** is wired up.
- **Customer validation: none yet.** `CUSTOMER_CONVERSATIONS.md` is an
  empty template awaiting 3 real conversations before submission.
