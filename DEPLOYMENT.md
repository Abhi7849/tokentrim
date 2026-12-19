# Deployment

> **Current status (2026-12-19): NOT DEPLOYED.** There is no live URL.
> The GitHub repo `github.com/Abhi7849/tokentrim` exists but is **empty** —
> the first push is blocked pending the owner's repo-access selection.
> Everything below is the plan to execute, not a record of a deployment.
> No Lighthouse score, screenshot, or uptime claim exists yet.

TokenTrim is a zero-build static app (`index.html`, `styles.css`, `js/`,
`og.svg`) plus two optional Vercel-style serverless functions (`api/`).
That gives two deployment shapes:

| Option | Static app | `/api/intake` + `/api/lead` | Env vars |
|---|---|---|---|
| **Vercel** (recommended) | ✅ | ✅ serverless functions | Set in project settings |
| **GitHub Pages** | ✅ | ❌ no serverless runtime — endpoints 404 | None (static only) |

On GitHub Pages the app still fully works: intake falls back to the local
parser and leads are kept in the visitor's `localStorage` (the UI says so).
Choose Vercel if lead capture / LLM intake must actually function.

## Before either option

1. **Add a `.gitignore`** — the repo does not have one yet. Minimum:
   ```
   .env
   .env.*
   !.env.example
   node_modules/
   ```
2. **Run the checks locally** (Node 20+, zero dependencies to install):
   ```bash
   npm test        # unit tests via node --test (12 on Day 1; suite may grow)
   npm run lint    # node --check syntax check
   npx serve .     # local preview; open the printed URL
   ```
3. **First commit + push** to `github.com/Abhi7849/tokentrim` once repo
   access is sorted. CI (`.github/workflows/ci.yml`) then runs lint +
   tests on push to `main` — confirm the first CI run is green; it has
   never run yet.

## Option A — Vercel (static app + serverless endpoints)

1. In Vercel: **Add New → Project → Import** `Abhi7849/tokentrim`.
2. Framework preset: **Other**. No build command, no output directory
   override — the repo root is served as-is, and `api/*.js` are picked up
   as serverless functions automatically.
3. (Optional, for backend features) Set environment variables from
   `.env.example` in **Project → Settings → Environment Variables**:
   `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL`, `INTAKE_DAILY_CAP`,
   `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `RESEND_API_KEY`,
   `LEAD_FROM_EMAIL`. Use real values only there — never in the repo.
   - For lead storage, first create the Supabase table the code expects:
     `leads` with columns `email`, `company`, `role`, `spend_band`,
     `report` (jsonb), `created_at`. This table does not exist yet and no
     migration is in the repo — creating it is a manual step. Keep it
     private (the service key bypasses RLS; see `SECURITY.md`).
   - For report email, verify the sending domain with Resend and set
     `LEAD_FROM_EMAIL` to an address on it.
   - If the LLM endpoint is enabled, update the privacy copy in
     `index.html` first (descriptions are then sent to the LLM provider —
     see `SECURITY.md`, limitation 8).
4. Deploy, then run the smoke-test checklist below against the live URL.
5. Paste the live URL into `README.md` (replacing the TODO) and take the
   3+ screenshots from the **deployed** app, not localhost.

## Option B — GitHub Pages (static only)

1. Push the repo (see "Before either option").
2. Repo **Settings → Pages → Build and deployment**: source
   **Deploy from a branch**, branch `main`, folder `/ (root)`.
3. Wait for the Pages build, open the published URL, and run the static
   parts of the smoke checklist. Expect `/api/*` calls to fail and the
   local fallbacks to engage — that is correct behaviour for this option,
   and the UI messages say so.
4. Note the Open Graph limitation either way: `og:image` points at the
   relative `og.svg`. Many social scrapers require an absolute URL and a
   raster image, so link previews may not render the image until that is
   fixed (documented trade-off in README).

## Smoke-test checklist (run on the live URL, then record results)

Static app (both options):

- [ ] Landing page loads over HTTPS; hero, form, FAQ visible; no console errors.
- [ ] Default workload line is present; **Show my savings** renders current
      vs. optimised spend, annual saving, lever chart, line-by-line table.
- [ ] Plain-English box: the example description (support bot + nightly
      tagging job) parses into workload lines with `inferred` badges.
- [ ] Gibberish description → "couldn't extract… fill the form manually"
      message, no crash.
- [ ] Add/remove workload lines; edit numbers; results update on re-analyse.
- [ ] **Copy shareable report link** → open it in a private/incognito
      window → same report renders; link contains no email/company.
- [ ] Reload the page → workload lines restored from `localStorage`.
- [ ] Mobile viewport: layout usable, no horizontal scroll.
- [ ] Lighthouse (mobile) run against the live URL; record the actual
      scores and date — do not quote scores before this is done.

Backend (Vercel option only, if env vars configured):

- [ ] `POST /api/intake` with a sample description returns structured
      lines; the UI shows them for review. (Unconfigured → `501` and the
      local-parser fallback message; that is also a pass for static mode.)
- [ ] Intake with >2,000 chars → `400`. Rapid repeat calls → `429` after
      10/hour from one IP.
- [ ] Lead form with a real test email → success message, a row appears
      in Supabase `leads`, and the Resend report email arrives.
      (Unconfigured → "Saved on this device" message; no row/email.)
- [ ] Lead form with an invalid email → rejected, nothing stored.
- [ ] Confirm no secret values appear in page source, client JS, or the
      GitHub repo (search the repo for key prefixes).

## Rollback / redeploy

- Vercel: redeploy a previous deployment from the dashboard, or push a
  revert commit — zero-build means every deploy is just the repo contents.
- GitHub Pages: revert the commit on `main`; Pages republishes.
- Rotating a leaked key: change it in the provider + Vercel env settings
  and redeploy; never commit the new value.
