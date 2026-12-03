# Staging backend integration (PRs #7–#16 and #24)

On 2026-12-03 the owner asked for all open PRs to be merged, fixed and improved. This document covers the stacked staging chain and records three things:
- what reached `main`;
- what stays switched off in production;
- the gates that still apply before any of it handles real people or data.

The per-phase documents (`P0_P2_HARDENING_20261124.md` through `ADVANCED_WORKFORCE_STAGING.md`) and the handover in `docs/codex/` describe each phase as it was written. Their "HOLD" wording is about the state before this merge.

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
| #14 | Server-managed invitations, membership lifecycle and shift eligibility |
| #15 | Recurring shifts, versioned edits, leave, holidays, transfers and historical reporting |
| #16 | Leave requests and approvals, future transfers, regional calendar, and the offline NForce attendance contract |
| #24 | Codex handover documents (`docs/codex/`, `AGENTS.md`), unchanged |

PRs #18–#23 needed no merge: everything in them was already on `main`.

## Off in production, by design
- **API.** Every `/api/staging/*` endpoint goes through `stagingConfiguration` (`lib/staging/security.js`), which refuses to run unless all of these hold:
  - `VERCEL_ENV === 'preview'`;
  - `QSWIPE_STAGING_ENABLED=true`;
  - distinct, valid staging and production project refs.

  Production answers `503 STAGING_DISABLED` even if staging secrets were copied.
- **Phase flags.** Each phase also needs its own preview flag (`QSWIPE_STAGING_P3_ENABLED` … `QSWIPE_STAGING_ADVANCED_ENABLED`) and its database gate. All of them default to off.
- **App links.** Entry links from the app (sign-in screen, welcome, sidebar, top bar) are built only when `VITE_QSWIPE_STAGING_ENTRY=true`. Set that for preview builds only. Production users never see a link to a disabled page. `test/browser/game-a11y.mjs` checks that a default build has none.
- **Database.** No database changes run automatically:
  - The new SQL lives in `supabase/staging/` and is outside automatic migration discovery.
  - The one file in `supabase/migrations/` is unchanged from its first publication.
  - Nothing was applied to any remote database.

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

## Evidence
- **Local.**
  - `npm run check`: 103 Vitest tests and 83 node tests, of which 40 are staging.
  - All 11 game and room browser suites.
  - The staging browser suite in all 6 configurations (P5 through Advanced).
  - The full `postgres-authorization` job on a disposable local PostgreSQL 16, every suite passing from P0 through the advanced workforce assertions (CI runs PostgreSQL 17).
- **CI and review.** Exact-head CI and the independent review are recorded on the integration PR.

## Still required before real use
These are carried over from the phase documents and remain owner decisions:
- independent security and database review of the SQL lock order, scope, idempotency and retention;
- a dedicated staging Supabase project, provisioned and approved;
- MFA enrolment, recovery and abuse controls tested with real providers;
- real-device camera, IME and offline-vault verification;
- legal and privacy review for leave, holidays and the NForce attendance contract. The NForce contract is offline only: no connection, credentials or payroll computation exist;
- a production adapter, which is deliberately absent. `stagingConfiguration` must never be widened to production just to ship.
