# QSwipe canonical consolidation and release roadmap
Date: 2026-11-26. STAGING ONLY — release HOLD.
Exact sources: PR #24 cded8a252bbd27b9e8b8a24704c0ec5c179729b8; PR #25 0370863b26234b1bfc0fc818673a364a1cc3fb44; common ancestor e51f84b590eae9cab9a478d041571b2980aa9925; main 7aadaaa2518d12e75275b27eef44953fba426b83. Preserve #24/#25 and earlier branches. One new draft PR, single-parent integration, no merges, paid resources, remote migrations, hosting activation, production changes or real data.
## Mandatory contributor protocol
Before every commit document author, intended changes, affected files, risks, planned checks and remaining blockers in this roadmap or linked progress log. After checks append evidence, exact head/run, failures and remedies; do not report unexecuted tests as passing. Every contributor including AI agents must follow this protocol. Independent Claude review is a handoff, not a sign-off. Keep all online/attendance flags default-off.
## Phase 1 — P0 consolidation (authorized)
Carry over PR25's Color Rush, original duck mascot, canvas pond/outfits, navigation/glass settings, typography, responsive fixes, accessibility and source tests; retain PR24's local team play, scoped scores, historical roster/schedule eligibility, unified navigation, standalone live rooms and shared attendance. Reconcile package.json, data/types/store, styles, play, reports, today, welcome; preserve both changelog histories. Prefer new local race engine rather than duplicate retired engine; guard race and Rush by workspace lifecycle; preserve server-authoritative independent multiplayer engine. Preserve existing CI, test fixtures and SQL. Test all inherited suites, actual browser snapshots including new games/light/dark/mobile/desktop, stale timers and scope changes. No merge of originals.
## Phase 2 — P0 hosted identity and persistence (planned; separate approval for activation)
Verify existing Vercel/Supabase isolation, backup and schema; recoverable accounts, guest recovery and authenticated team roles; durable shared hosting, cross-device sync, distributed rate limits, load/CAS contention, retention and monitoring. Existing backend explicitly preview-only; no live hosting or migration authorized.
## Phase 3 — P1 attendance (planned)
Preserve portrait left/right swipe, manager queue, four-level hierarchy, commitments, projections, reports/CSV, announcements and QR. Complete shared team closure, ownership transfer, scoped manager hierarchy, verified identity, local-to-cloud consent/import, offline outbox and conflict recovery, cross-device attendance, longer historical retention and capacity (current 12 teams/32 members/30 sessions/90 days inactivity). No payroll expansion; no claim of physical presence. Test frozen roster, removal, duplicate marks, access boundaries and history.
## Phase 4 — P1 multiplayer (planned)
Preserve wheel, duck, trivia, memory, bingo, charades, drawing, tournaments, QR and existing reconnect. Add multiplayer Color Rush and Pick, host migration, idle eviction, cross-device guest recovery, configurable tournament rounds and larger rooms (currently 12 players and 3 rounds), private matchmaking; public matchmaking/spectators optional pending review; expand curated trivia with provenance, localization, deduplication, custom bank and practice/competitive integrity (currently 5 custom practice questions; no million-question claim). Voice/video optional, not core. Validate hidden cards, authoritative scores, reconnect and simultaneous actions.
## Phase 5 — P2 gamification (planned)
> Superseded in part (2026-12-03): the collectible mascots, zodiac set, wardrobe and mascot rewards listed here were removed by the revised game requirements; trophies, rewards, tournament history, passport and standings remain. See GAMES_AUDIT.md.
Preserve 5 originals plus 12 zodiac, Q mascot, wardrobe, high-five, trophies, daily and seasonal rewards, tournament history, player passport and team standings. Cross-device recovery and cosmetic sync, optional global leaderboard with opt-in pseudonyms, richer challenges, mascot interactions and seasonal competitions; custom creator optional. No cash or pay-linked rewards.
## Phase 6 — P1 premium UI and performance (planned beyond consolidation)
Unify tokens, typography, padding, controls, layouts, glass navigation, mobile scroll/disclosures, gestures, light/dark, touch targets, keyboard/focus, contrast, reduced motion and accessibility. Profile actual low-end phone FPS, frame cost and battery; preserve animation lifecycle and avoid per-frame layout reads. Test 320/390/1280 and real iOS/Android, VoiceOver/TalkBack. No unsupported performance claims.
## Phase 7 — P0 release acceptance (planned)
Exact-head GitHub checks and Vercel status, actual artifact inspection, dependency advisory review, isolated hosted multiuser and device/camera tests, independent architecture/frontend review, retention/privacy/legal review appropriate to audience/regions, backups/restore, release decision. Separate explicit approval for any production configuration, migration, resource provisioning or merge. Private hosted site source parity remains unverified.
## Progress before first commit
2026-11-26 — ChatGPT: inspected both PR heads, common ancestor and nine overlapping paths. Container cannot resolve github.com; use authenticated GitHub connector for read-only source and staged changes; isolated CI for executable tests. Initial documentation-only commit; no tests executed for this change. Next: three-way reconciliation, source-level regression safeguards and actual CI evidence.
## Claude independent review handoff
Review exact consolidation head against both parent SHAs; inspect UI padding, button sizes, fonts, layouts, mobile/desktop responsive behavior, contrast and focus, reduced-motion, animations and transitions; verify scope fencing, local vs live game engine boundaries, data migration/backward compatibility, score and attendance isolation, QR, test integrity, hosting fail-closed and dependency security. Identify reproducible issues and proposed remedies with evidence; do not modify originals, merge, activate hosting or provision. Review pending.

## Progress before consolidation commit
2026-11-26 — ChatGPT: prepared single-parent candidate tree. Imported 27 non-overlapping PR25 blobs; reconciled nine overlaps: package scripts + font dependency, duck and historical/score sanitization, types/store, both CSS additions, original local challenge/score and scoped game lifecycle with Color Rush and canvas race, historical report disclaimer, tappable Today and engagement, mascot onboarding. New Rush/race lifecycle scope fences, visible-roster avatar lookup, outfit dialog stale-scope rejection, and actual browser scenarios for outfit save, pond, Rush screenshots and new-workspace isolation. Existing backend, SQL, multiplayer protocols and inherited CI unchanged. No local executable build: network DNS blocks repository fetch, and registry access not established. Exact-head CI and screenshot artifacts required before release acceptance. Review risks: changed global CSS may affect existing UI; browser assertions and actual visual inspection required; no production activation. All further contributors must document fixes before commits.

## Progress before score-persistence correction commit
2026-11-26 — ChatGPT: exact head bd59e153, run 45697579999: 58 Vitest pass, 36 Node pass/2 intentional skips, typecheck/build and disposable PostgreSQL pass; all six inherited live-room/collection/seasonal/creative/consolidation/shared-attendance browser steps passed. Local team browser step failed at test/browser/team-play.mjs:32 after reload (0 leaderboard rows instead of 2); earlier in-memory score/achievement assertions passed. Source reconciliation identified missing dirty marker before immediate flush in recordPlayScores, introduced by the PR25 dirty-state optimization. Mark dirty with existing persist() then synchronously flush(); retain prior reload and duplicate-score checks, add direct localStorage assertion before reload. No scoring, storage schema, backend, hosting or production changes. Initial exact-head 19 screenshots from three checksum-verified archives inspected, including actual Color Rush, canvas race, team and shared attendance. Vercel GitHub status success contradicted by direct CANCELED deployment (ignored-build-step); no hosted acceptance or config change. New exact-head checks and screenshot evidence required; independent review pending.

## Progress: revised game requirements (0.11.0)
2026-12-03 — Claude (Claude Code), branch claude/great-meitner-tsob0k, separate PR to main.

**Intended changes.**
- Remove the collectible mascots.
- A catalog of 15 games, with one typing engine for Classic, Fighter, Racer and Ghost.
- Trivia, Math, Memory and Charades on one device.
- A server-authoritative live typing race in rooms.
- Lobby suggestion and QSwipe branding in live rooms.
- Bundle split.
- Attendance untouched; no HR or payroll.

**Affected files.**
- `src/core`: catalog, typing, typing-fighter, typing-racer, quiz, party and engagement.
- `src/views`: play, typing, fighter, racer, quiz, party and engagement.
- `src/ui`: typing-pad, typing-guard and game-art.
- `src/main.ts`.
- `lib/rooms`: service and typing.
- `public/rooms`.
- Tests and CI.

**Risks.**
- The live-room service stays staging-only.
- Typing anti-cheat is plausibility-based.
- Not tested on real devices.

**Checks run.**
- typecheck, Vitest (102), Node (41 pass, 2 skipped) and build;
- nine browser suites;
- manual runs of all 15 games at 390 px, 1280 px and in dark mode.

Evidence and blockers are in GAMES_AUDIT.md. Exact-head CI and the independent Claude review are recorded on the PR. Not merged, deployed or provisioned.
