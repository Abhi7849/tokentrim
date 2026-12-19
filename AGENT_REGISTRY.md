# Agent Registry

Honest record of who actually worked on TokenTrim. Development is human-directed
(Abhishek Pradhan) and AI-assisted (Muse multi-agent). No other agents exist;
roles below are the real specialist assignments used, not aspirational titles.

| # | Role | Who | Scope | Status |
|---|------|-----|-------|--------|
| 1 | Human owner / product direction | Abhishek Pradhan | Assignment decisions, repo creation, approvals, customer conversations | Active — human gates open (below) |
| 2 | Coordinator / integration lead | Muse (parent agent) | Task decomposition, file ownership, integration, final verification, submission plan | Active |
| 3 | Day-1 builder | Muse subagent (19 Dec) | Full MVP: cost engine, intake parser, UI, API endpoints, 12 tests, 14 docs | Completed, verified (12/12 tests) |
| 4 | Frontend auditor | Muse subagent (19 Dec) | index.html, styles.css, js/app.js — flows, validation, a11y, mobile | Completed, integrated |
| 5 | QA / test engineer | Muse subagent (19 Dec) | tests/, TESTS.md — expand to 20+ tests | Completed, integrated |
| 6 | Documentation & pricing auditor | Muse subagent (19 Dec) | SKILLS_AND_TOOLS, SECURITY, DEPLOYMENT, WALKTHROUGH, CHANGELOG, .env.example, pricing-source audit | Completed, integrated |

## Human gates (cannot be done by agents)

1. **Repo access selection** — github.com/Abhi7849/tokentrim exists but is empty;
   the GitHub App cannot push until Abhishek selects the repo in the installation.
2. **Customer conversations** — 3 real 10–15 min conversations with people who pay
   for LLM APIs. Invented interviews = instant rejection, so agents will not write them.
3. **Deployment approval / secrets** — hosting account, Supabase/Resend/LLM keys are
   Abhishek's; agents prepare config (DEPLOYMENT.md, .env.example) only.
4. **Screenshots / demo video** — taken from the deployed app after gate 1+3.
5. **Final submission** — Google Form by 24 Dec 2026 23:59 IST, after Abhishek's go-ahead.

## Rules every agent follows

- Never invent pricing, benchmarks, interviews, deployment status, or test results.
- Never backdate commits or fabricate build-log days.
- File ownership: an agent edits only its assigned files; shared files go through
  the coordinator (see FILE_OWNERSHIP.md).
- A task is VERIFIED only after independent checks (tests run, page served).
