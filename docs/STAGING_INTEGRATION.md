# Staging backend integration (PRs #7–#16 and #24)

On 2026-12-03 the owner asked for all open PRs to be merged, fixed and improved. This document covers the stacked staging chain and records three things:
- what reached `main`;
- what stays switched off in production;
- the gates that still apply before any of it handles real people or data.

The per-phase documents (`P0_P2_HARDENING_20261124.md` through `R01_BACKEND_ADAPTER.md`) and the handover in `docs/codex/` describe each phase as it was written. Their "HOLD" wording is about the state before this merge.

## What is on main
| PR | Content |
| --- | --- |
| #7 | P0–P2 staging hardening:<br>• distinct staging and production project refs<br>• exact HTTPS host, no redirects, no caching<br>• AAL2 (MFA) for manager grants<br>• active-unit scope<br>• a private roster predicate |
| #8 | P3 atomic attendance, QR validation and audit ledger |
| #9 | P4 scoped maker-checker attendance corrections |
| #10 | P5 attendance workspace and correction synchronisation |
| #11 | P6 encrypted offline draft vault, scoped approval inbox and MFA |
| #12 | P7 release readiness, reconciliation and the migration/rollback runbook |
| #13 | R01 authenticated attendance adapter and verified workspace entry |
| #14 | Server-managed invitations, membership lifecycle and shift scheduling. **Removed afterwards** (see below). |
| #15 | Recurring shifts, versioned edits, leave, holidays, transfers and historical reporting. **Removed afterwards.** |
| #16 | Leave requests and approvals, future transfers, a regional calendar and an offline NForce export contract. **Removed afterwards.** |
| #24 | Codex handover documents (`docs/codex/`, `AGENTS.md`), unchanged |

PRs #18–#23 needed no merge: everything in them was already on `main`.

## Removed after integration: HR features and NForce
QSwipe keeps attendance and does no HR or payroll work, so two things were taken out after the merge:
- **NForce.** The QSwipe-to-NForce export contract from #16 is gone. QSwipe does not integrate with NForce.
- **HR phases.** The ONBOARDING, WORKFORCE and ADVANCED phases (#14–#16) are removed as a whole: code, endpoints, staging panels, SQL, tests and docs. That covers:
  - leave requests and approvals;
  - employee transfers;
  - holiday calendars;
  - shift scheduling and recurring shifts;
  - historical workforce reports;
  - server-managed invitations and member suspension.

  Invitations and suspension were in the same phase and SQL script as shift scheduling, so they went with it. All of this remains in git history if it is ever wanted back.

What stays is attendance:
- P0–P2: identity and role-based access;
- P3: atomic attendance with QR passes;
- P4: corrections with maker-checker approval;
- P5: the attendance workspace;
- P6: encrypted offline drafts, the approval inbox and MFA;
- the R01 QR attendance adapter.

None of the removed phases had been applied to any database. The phases were cumulative, so removing the last three leaves the earlier ones unchanged.

## Off in production, by design
- **API.** One Vercel function, `api/staging/[endpoint].js`, serves every `/api/staging/*` endpoint.
  - Before any endpoint code runs, it calls `stagingConfiguration` (`lib/staging/security.js`). That refuses to run unless all of these hold:
    - `VERCEL_ENV === 'preview'`;
    - `QSWIPE_STAGING_ENABLED=true`;
    - distinct, valid staging and production project refs.
  - It also refuses requests addressed to the project's production domain (`VERCEL_PROJECT_PRODUCTION_URL`).
  - Unknown endpoint names return 404.

  Production answers `503 STAGING_DISABLED` to every endpoint and method, even if staging secrets were copied; `test/staging-dispatch.test.js` checks this. The endpoints live in `lib/staging/endpoints/`, so a new endpoint is gated by construction. The deployment has 3 functions instead of 12, which matters because the Hobby plan caps a deployment at 12.
- **Phase flags.** Each phase also needs its own preview flag (`QSWIPE_STAGING_P3_ENABLED` … `QSWIPE_STAGING_ADAPTER_ENABLED`) and its database gate. All of them default to off. A phase is on only when it and every earlier phase are on (`phaseEnabled`).
- **App links.** Entry links from the app (sign-in screen, welcome, sidebar, top bar) are built only when `VITE_QSWIPE_STAGING_ENTRY=true`. Set that for preview builds only. A Vercel production build ignores the variable even if it is set for every environment, so production users never see a link to a disabled page. `test/browser/game-a11y.mjs` checks that a default build has none.
- **Database.** No database changes run automatically:
  - The new SQL lives in `supabase/staging/` and is outside automatic migration discovery.
  - The one file in `supabase/migrations/` is unchanged from its first publication.
  - Nothing was applied to any remote database.

## Fixed after integration: staging page headers
- **The rule missed `/staging/`.** `vercel.json` sends the staging page's security headers: frame blocking, a CSP, `no-store` and no referrer.
  - The earlier rule was `/staging/:path*`. Vercel compiles header sources in strict mode, where that pattern does not match a bare trailing slash.
  - `/staging/` is the URL the app links to, so the page itself was served without these headers. Its files and `/staging` had them.
  - The rule is now `/staging(/.*)?`, which covers `/staging`, `/staging/` and every file under it.
  - `test/staging-headers.test.js` checks the rule against every staging file and against main-app paths.
- **Frame check.** `staging.js` now refuses to run inside a frame, because a meta CSP cannot set `frame-ancestors`. The staging browser suite loads the page in a frame and checks that it shows nothing and makes no API calls.

## Fixed during integration
- **An applied migration had been edited in place.** PR #7 changed policies and added a function inside `supabase/migrations/20261123000000_qswipe_staging_identity_rbac.sql`. A database that had already applied the file would silently differ from it.
  - That file is restored byte for byte.
  - The hardening moves to `supabase/staging/p0_p2_hardening.sql`, which drops and recreates the two policies and adds the private predicate. It is applied right after the migration in CI and in step 1b of the runbook.
  - `test/staging-sql.test.js` pins the migration's SHA-256, so an in-place edit fails the build.
- **Conflicts with main** (the chain forked before the games and sign-in work):
  - CI keeps every main job and adds `postgres-authorization` and `staging-browser`.
  - The staging page keeps all new panels with main's compact header.
  - The app keeps main's shell, welcome screen and styles.
- **The staging entry moved to the sign-in screen.** It was on a welcome screen that is no longer the first screen. The `staging-browser` CI job builds with the flag on, as a preview would.

## Independent review
An independent Claude review covered architecture, frontend optimisation, animations, responsiveness, security and performance. Its full report is on PR #31.

**Confirmed:**
- **Production gate.** Every handler, method and non-preview environment was refused, with no upstream call.
- **Forward-only SQL.** The restored migration plus `p0_p2_hardening.sql` gives the same schema dump as PR #7's edited copy.
- **Database permissions.** All staging functions pin `search_path`. The `security definer` functions sit only in the private schema. RLS is on every table. No time-of-check/time-of-use gap was found in attendance or approvals.
- **Browser code.**
  - No `innerHTML` anywhere in `public/staging`.
  - The offline vault uses AES-GCM with a fresh IV per save and a non-extractable key.
  - The main app bundle has no staging code.

**Fixed:**
- **10 separate functions.** The handlers each repeated the gate, and the deployment sat at the Hobby plan's 12-function cap. Replaced by one gated dispatcher and a shared `phaseEnabled`.
- **Gate checked only `VERCEL_ENV`.** Added the production-domain refusal.
- **Flag builds, small screens.** The top-bar entry pushed the bar 9 px off a 320 px screen. The sidebar entry was cut down to a fragment in the icon rail, and the top-bar entry was 30 px tall. All three now fit, checked by `test/browser/staging-entry.mjs` in the `staging-browser` job.
- **Build flag.** `VITE_QSWIPE_STAGING_ENTRY` was not tied to the deployment; a production build now ignores it.
- **QR pass expiry.** A pass's expiry was checked against the phone's clock, so a phone more than 60 s fast could never show one. The server now sends the remaining time. The browser test runs with a clock 3 minutes apart.
- **Mobile spacing.** The staging page's mobile panel padding had reverted to the chain's values; main's compact values are restored.
- **Contrast.** Muted text was 4.39:1 on tinted panels; it is now 5.1:1. The gold focus ring is now the 7:1 accent.
- **Stale text and CSS.** The footer link still said "QSwipe demo"; dead header selectors are removed.

**Not changed (recorded):**
- **Code style.** The chain's long one-line modules are not type-checked.
- **Repeated SQL.** Some SQL functions are redefined across phase files, so their application order matters.
- **Eager loading.** The staging page loads all its modules before learning staging is off.
- **Entry animations.** Rows replay their entry animation on re-render; reduced motion is respected.
- **Handover instructions.** The root `AGENTS.md` and `docs/codex/START_HERE.md` from #24 still describe the pre-merge release hold. They are kept unchanged, as merged; the owner's request to merge all PRs is what this integration acts on. Whether `AGENTS.md` stays as standing agent instructions on `main` is an owner decision.

## Evidence
**Integration (PR #31).**
- **Local.**
  - `npm run check`, with 103 Vitest tests and 62 node staging tests.
  - All 11 game and room browser suites on a default build.
  - The staging browser suite in all 6 configurations at the time.
  - The full `postgres-authorization` job on a local PostgreSQL 16.
- **CI and review.** Exact-head CI and the independent review are recorded on PR #31.

**After the HR removal.**
- `npm run check`: typecheck, 103 Vitest tests, 83 node tests (81 pass, 2 skipped; 53 of them in `test/staging-*.test.js`), then the build.
- On a flag build:
  - `staging-entry`;
  - the staging browser suite in its 3 remaining configurations (P5, P6 and R01) at 1280, 390 and 320 px.
- The trimmed `postgres-authorization` job on a local PostgreSQL 16, with every suite passing from P0 through the P7 reconciliation.
- Exact-head CI is recorded on the removal PR.

## Still required before real use
These are carried over from the phase documents and remain owner decisions:
- independent security and database review of the SQL lock order, scope, idempotency and retention;
- a dedicated staging Supabase project, provisioned and approved, with the staging variables scoped in Vercel to one preview branch or a custom environment rather than to every preview;
- MFA enrolment, recovery and abuse controls tested with real providers;
- real-device camera, IME and offline-vault verification;
- legal and privacy review of the attendance records (retention, notices and access rights);
- a production adapter, which is deliberately absent. `stagingConfiguration` must never be widened to production just to ship.
