# QSwipe

Attendance, commitments, team hierarchy and QR team onboarding: a local-first web app written in strict TypeScript.

> **Scope.** This repository is an independent app and is **not** the source of the privately hosted QSwipe site. Merging here does not deploy or change that site. Data lives only in the browser that created it: there is no server or shared database.

## Features

| Area | What it does |
| --- | --- |
| **Sign-in & demo** | The app opens on a sign-in screen. The first visit creates a local account (name, password and confirmation, hashed with PBKDF2-SHA256 at 600,000 iterations through WebCrypto; older hashes are upgraded at the next sign-in). Later visits ask for the password, with an optional *Keep me signed in*. After 5 wrong passwords sign-in locks for 30 s, doubling up to 15 min. Without *Keep me signed in*, the app locks after 15 minutes in the background. **Settings → Account** changes the password or signs out. The app refuses to run inside another site's frame, and the QR camera turns off while the app is in the background. **Try the demo** opens a sample workspace kept in session storage, apart from real data, and **Exit demo** discards it. A join QR opened before sign-in waits until the person signs in. |
| **Workspaces** | Create one or more workspaces from a terminology template (business, school, government, custom). Every label, title, shift and session day is editable. Nothing is pre-filled: no sample people, records or questions. |
| **Hierarchy & access** | Four levels (e.g. Member → Team Leader → Manager → Director). People act only inside their own branch. A per-workspace access matrix sets the minimum level for each feature; the owner can do everything and can **preview the app as anyone**. |
| **QR onboarding** | **Join my team**: a leader shows an invite QR (expiry and use limits). **Join the team**: a new member scans it with the camera, enters their name, and shows a confirmation QR back. The leader scans it to add them. No server is involved. |
| **Check-in passes** | Members who joined by QR get a daily pass QR, signed with HMAC-SHA256 using a key exchanged only during the join handshake. Leaders scan passes back-to-back to mark people present. |
| **Attendance** | Swipe deck with drag physics, velocity flings, keyboard (←/→/S/Z), undo window, per-branch queue, self check-in, roster search/filters and reason-required corrections with an audit log. Unmarked is never counted as absent. |
| **Commitments** | Members confirm availability for upcoming sessions (with optional notes). Leaders see a conservative projection: confirmed replies only, against a coverage target, per branch. |
| **Reports** | Attendance rate with trend vs. previous period, completion, absences, perfect attendance, a daily stacked chart with tooltips, per-branch rates, audit log, sortable register and CSV export (formula-injection safe). |
| **Updates** | Announcements scoped to a branch or the whole workspace, importance flag, acknowledgements with read counts. |
| **Play** | A catalog of 15 games, with player ranges and settings from one place (`src/core/catalog.ts`): Spin the Wheel, Duck Race (animated canvas water, duck colours and costumes), Pick a Card, Classic Typing, Typing Fighter, Typing Racer, Ghost Race, Trivia, Math Trivia, Color Rush, Memory Match, Charades and Team Challenges on one device, with Bingo and Drawing & Guessing in live rooms. The four typing modes share one engine. Games with a live version link to the room lobby (`public/rooms`, staging service), which also hosts a server-scored live typing race. Scores, typing history and bests stay in this browser. See [docs/GAMES_AUDIT.md](docs/GAMES_AUDIT.md). |
| **Account vs Settings** | The avatar opens **Account**: *Profile* (my profile, check-in pass), *Workspace* (switch, preview as…) and *Session* (sign out or exit the demo). The gear opens **Settings**. On phones, **More** groups *Pages*, *Tools* and *Settings*. |
| **Settings** | Theme (system/light/dark), accent, compact/comfortable density, text size, motion, undo window, swipe sensitivity, haptics, sounds, workspace schedule and labels, access matrix, JSON backup export/import, clear/delete. |

Also: command palette (`Ctrl/⌘ K`), keyboard shortcuts (`?`), responsive layout from 320 px with an icon rail and mobile tab bar, view transitions, and reduced-motion support.

## Develop

Requires Node.js 22.12+.

```bash
npm ci
npm run dev        # http://localhost:4173
npm run check      # typecheck + unit tests + production build
npm run preview    # serve the production build (CSP enforced)
```

Camera scanning needs a secure context (`https://` or `localhost`). Without a camera you can scan a photo of a code or paste the link.

## Project layout

```
src/core/      pure domain logic: model (hierarchy, policy, attendance, reports), codes (QR payloads), the game catalog, games,
               typing (+ typing-fighter, typing-racer), quiz, party (memory, charades), rush, engagement, data (validation),
               account (local sign-in) and demo (the only sample data, used by Try the demo)
src/state/     store: persisted AppData, session state, permission-checked mutations
src/ui/        kit, icons, duck artwork (duck-art.ts), the canvas water engine (pond.ts), fighter and car art (game-art.ts)
               and the shared typing pad (typing-pad.ts)
src/qr/        QR rendering, camera scanner (BarcodeDetector, lazy jsQR fallback), join/check-in flows
src/views/     one module per page; src/shell.ts holds navigation, menus and the command palette
src/boot.ts    pre-paint theme script, inlined at build with a CSP hash (see vite.config.ts)
tests/         Vitest unit tests for everything in src/core
lib/rooms/     the staging live-room service (server-authoritative games, incl. the live typing race), tested in test/*.test.js
test/browser/  Playwright acceptance suites run in CI against the production build
```

Runtime dependencies: [`uqr`](https://github.com/unjs/uqr) (QR encoding, MIT) and [`jsqr`](https://github.com/cozmo/jsQR) (QR decoding fallback, Apache-2.0, loaded only when the browser lacks `BarcodeDetector`).

## Staging backend (separate, off by default)

The repository also contains a review-only staging identity and RBAC foundation merged in PR #4. It is independent of the app above:
one Vercel function, `api/staging/[endpoint].js`, that gates and dispatches every `/api/staging/*` endpoint to `lib/staging/endpoints/`; `lib/staging/security.js`; the standalone `/staging/` page in `public/staging/`; an **unapplied** Supabase migration in `supabase/migrations/`; and forward-only, unapplied SQL in `supabase/staging/` (see [docs/STAGING_INTEGRATION.md](docs/STAGING_INTEGRATION.md)).
Every endpoint returns `503 STAGING_DISABLED` unless it runs in a Vercel preview with `QSWIPE_STAGING_ENABLED=true`. See [docs/STAGING_AUTH_RBAC.md](docs/STAGING_AUTH_RBAC.md), the [acceptance checklist](docs/STAGING_ACCEPTANCE_CHECKLIST.md) and the [fixture & RBAC test plan](docs/STAGING_FIXTURE_AND_RBAC_TEST_PLAN.md). Its tests run with `node --test "test/*.test.js"` as part of `npm test`.

## Before real-world use

QSwipe stores personal data (names, attendance) in browser storage, unencrypted: the local sign-in keeps others on a shared device out of the app but does not protect the stored data, and its QR handshake has no central authority. Read [docs/RELEASE_GATES.md](docs/RELEASE_GATES.md) before using it for real people.
