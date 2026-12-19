# File Ownership

One owner per file at a time; the coordinator integrates. This prevents parallel
agents from overwriting each other.

| Files | Owner | Notes |
|-------|-------|-------|
| index.html, styles.css, js/app.js | Frontend auditor | UI, validation, a11y |
| js/engine.js, js/intake.js, js/models.js | Coordinator (Day-1 builder originally) | Deterministic core; changes need test updates |
| api/intake.js, api/lead.js | Coordinator | Serverless endpoints, env vars in .env.example |
| tests/, TESTS.md | QA / test engineer | Must stay green via `node --test` |
| SKILLS_AND_TOOLS.md, SECURITY.md, DEPLOYMENT.md, WALKTHROUGH.md, CHANGELOG.md, .env.example | Documentation auditor | Grounded in actual code |
| PRICING_SOURCES.md | Documentation auditor (audit) + coordinator | Every price needs official URL + date |
| README.md, ARCHITECTURE.md, BUILD_LOG.md, RETRO.md, DEVLOG.md, GTM.md, UNIT_ECONOMICS.md, LANDING_COPY.md, METRICS.md, MODEL_TIERS.md, PROMPTS.md, CUSTOMER_CONVERSATIONS.md | Coordinator | Required assignment docs; CUSTOMER_CONVERSATIONS stays a template until real interviews |
| AGENT_REGISTRY.md, TASK_MASTER_PLAN.md, TASK_DEPENDENCIES.md, FILE_OWNERSHIP.md, INTEGRATION_LOG.md | Coordinator | Process docs, updated at each integration |
| .github/workflows/ci.yml, package.json, og.svg | Coordinator | CI must pass on latest commit once pushed |
