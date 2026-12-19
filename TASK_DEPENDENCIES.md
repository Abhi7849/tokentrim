# Task Dependencies

```
Pricing research ──► model catalog (js/models.js) ──► cost engine ──► results UI
                                                          │
Intake parser + schema ──► review/edit UI ────────────────┤
                                                          ▼
                                              shareable report URL
Lead form ──► api/lead.js ──► (Supabase + Resend: HUMAN secrets gate)
AI intake ──► api/intake.js ──► (LLM key + daily cap: HUMAN secrets gate)
Tests ──► depend on engine/intake APIs being stable; run after every integration
Docs ──► depend on final code (WALKTHROUGH, SECURITY, DEPLOYMENT)
Push to GitHub ──► BLOCKED on Abhishek selecting tokentrim in GitHub App installation
Deploy (Pages/Vercel) ──► depends on push; screenshots/video depend on deploy
Customer conversations ──► HUMAN only; blocks CUSTOMER_CONVERSATIONS.md completion
Google Form submission ──► depends on push + deploy + docs; deadline 24 Dec 23:59 IST
Daily commits (≥5 distinct days) ──► depend on push access; no backdating
```

## Critical path to submission

Repo access (human) → push Day-1 code → enable Pages/deploy → screenshots →
daily improvement commits 20–23 Dec → final docs → submit form 23 Dec
(one day before deadline).

## Parallel-safe work (no shared files)

Frontend audit, test expansion, and documentation/pricing audit run concurrently
under file ownership (FILE_OWNERSHIP.md). Integration + full test run happens
after all three report.
