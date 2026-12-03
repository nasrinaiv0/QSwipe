# Games audit and revised requirements (0.11.0)

Date: 2026-12-03. Branch `claude/great-meitner-tsob0k`; base `main` 55ae05e. This branch also carries 0.10.0 (c5b2164, not yet on `main`) and the mascot removal (0bb9efc).
Scope: the revised game requirements. Attendance is unchanged, and no HR or payroll features were added. Nothing is merged, deployed or provisioned. The live-room service stays staging-only.

## What was audited

- **Repository and open PRs.** The open PRs are #7–#16 (HOLD) and #18–#24 (STAGING ONLY). They are stacked on staging branches, and none targets this branch. They were not modified. This work goes to `main` as a separate PR.
- **Local games** (`src/core`, `src/views`). Wheel, duck race, pick a card, trivia, Color Rush, team challenge and typing.
- **Live rooms.** Server in `lib/rooms`, client in `public/rooms`.
- **Browser suites** (`test/browser`) and the CI workflow.

### Broken or redundant things found, and fixed here

| Finding | Fix |
| --- | --- |
| Two typing engines: `core/typing.ts` and a separate fight engine in `core/typing-fight.ts`, each with its own tests | Removed the fight engine. Classic, Ghost, Fighter and Racer all run on `core/typing.ts` through one input surface, `ui/typing-pad.ts`. Game rules live in `core/typing-fighter.ts` and `core/typing-racer.ts`. |
| Game list, player limits and timers hard-coded per view; Play used tab strips | `core/catalog.ts` is the one list of the 15 games, with groups, player ranges, defaults (`cfg()`) and live-room links. Play opens on a catalog. |
| `data-count` reused for layout, so the page's count-up animation overwrote the fighter arena and race track | Layout uses `data-size`; `data-count` is reserved for counters. |
| The racer's `.rc` class collided with Color Rush's `.rc` card style (grey overlay) | Racer root renamed to `racer-game`. |
| Backspacing and retyping a letter moved a racer car again | Only new ground counts (a `reach` guard). |
| A race never ended if the player stopped typing (15-minute cap) | Closes as a DNF 20 s after the last rival finishes. |
| Keys typed right after time-up or the finish line hit the app's single-key shortcuts (`g`+key navigated away, `q` opened the scanner) | Shortcuts are ignored while a typing game runs and for 1.5 s after the last keystroke (`ui/typing-guard.ts`). |
| Changing a setting inside a collapsible panel re-rendered the page and closed the panel | Panels marked `data-keep` stay open across re-renders. Focus also returns to the control that was used. |
| Ghost lanes truncated "Pacer 40" | Lanes read "40 wpm". |
| Live memory card backs showed "?"; the live wheel hub was a plain disc | QSwipe logo on both. Memory updates its cards in place, so the existing node-identity test still holds. |
| "Play live" opened the room lobby with no hint of the game picked in the app | `?game=` highlights that game in the lobby ("Suggested"). |
| No cross-device typing at all | A server-authoritative **live typing race** in rooms (see below). |
| Main bundle grew past Vite's 300 kB warning (358 kB) | Play is its own chunk, loaded on demand and pre-warmed in idle time. Main is now 207 kB (70 kB gzip), smaller than `main`'s 279 kB. |
| `team-play` browser suite drove tabs that no longer exist; `typing-fights` tested the removed engine | `team-play` was updated. `typing-fights` was replaced by `typing-games`, and a `live-typing` suite was added. |

## Requirement status

Legend: ✅ done · ◐ partial (see the notes) · ✗ not done (listed under blockers).

### 1. Mascot system — ✅
Removed in 0bb9efc:
- the collectible characters (five originals plus twelve zodiac);
- accessories and wardrobe;
- cosmetic unlocks, collections and mascot rewards.

Old saved profiles load with those fields dropped (`createProfiles`). Kept:
- fighters, cars and racing ducks (including duck skins and outfits);
- profiles, achievements, trophies, tournaments and leaderboards.

**For approval:** the small "Q" duck illustration in empty states and on results is UI art, not collectible, and was kept. Removing it is a small follow-up.

### 2. Fifteen games — ✅
All 15 are in `core/catalog.ts`:
- Spin the Wheel, Duck Race, Pick a Card
- Classic Typing, Typing Fighter, Typing Racer, Ghost Race
- Trivia, Math Trivia
- Color Rush, Memory Match, Bingo
- Charades, Drawing & Guessing
- Team Challenges

Bingo and Drawing & Guessing need everyone's own screen, so they run in live rooms and the app links to them.

### 3. Typing

All four modes share `core/typing.ts`: word lists, three difficulties, punctuation, scoring and stats. History is kept (last 30 runs) along with per-length personal bests.

**Classic.**
- Solo, or 2–4 players taking turns on one device. ✅
- Live cross-device racing via the live typing race. ✅
- 1, 3, 5 and 10-minute tests, with live wpm, accuracy, errors and combo. ✅
- Difficulty and punctuation; personal bests; a history list with recent average. ✅
- Live multiplayer standings in rooms. ✅

**Fighter** (✅ on one device; ◐ online). Against CPU opponents, 2–8 fighters, free-for-all or two teams.
- Each correct word strikes. Damage grows with wpm and combo.
- Clean words charge a special (Enter).
- A wrong word breaks the combo.
- CPU wind-ups put a red block word in your stream; type it in time to block.
- HP, KO, best of 1/3/5 rounds, a round clock, and targeting in free-for-all.
- 8 original fighters and 4 arenas. "Premium" is read as polished visuals with no purchases; see the blockers.

**Cross-device fighter PvP is not built** (see the blockers).

**Racer** (✅ on one device and online).
- Against CPU cars, 2–12 cars.
- Clean words build momentum; a wrong word stalls the car.
- Clean words fill nitro (Enter), plus a one-time dash (Shift+Enter).
- Live positions, a countdown, finish line and podium.
- 4 car models, 12 paints and 4 tracks.

Online, the live typing race puts cars in lanes for 2–12 players. Nitro and dash are local-only.

**Ghost Race.** ✅
- Race your personal-best ghost and 40/60/80 wpm pacers.
- Results compare you with your recent average.
- Solo; difficulty; a one-time dash.

### 4. Other games
| Game | Status | Notes |
| --- | --- | --- |
| Wheel | ✅ | Free-text entries (24 max, from the catalog); hide or show the list; keep or remove the winner; QSwipe logo hub (local and live); synchronized live wheel; eased spin and confetti. |
| Duck Race | ✅ | Names, live race worlds (pond, space, garden), synchronized live race, podium, duck skins and outfits. |
| Trivia / Math | ◐ | 122 original questions in 10 categories and 3 difficulties, plus team custom questions. Math is generated at graded levels. Category, difficulty, length and timer settings; points for speed and streaks; review and per-device bests. Live team trivia (math) and custom trivia rooms have shared questions, timers and live boards. **The bank needs to grow** before it is "extensive". |
| Memory | ✅ | 4×4 board, 8 pairs, 60 s, 1–4 players on one device, QSwipe-branded backs. The live version keeps a separate board per player with server-checked flips. |
| Bingo | ✅ (live) | 5×5 boards, synchronized calls, one board per player, server-validated lines. |
| Charades | ✅ | Custom prompts plus 75 built-in, 2–4 teams, round timer, per-round scoring. Live charades has a private actor prompt and server-checked guesses. |
| Drawing & Guessing | ✅ (live) | Shared canvas (pointer and keyboard), assigned drawer, validated guesses and scoring, timer. |
| Color Rush | ◐ | 108 cards, 1–3 CPU opponents, action and wild cards, legal-move checks, draw/pass, last-card call and catch. **No human multiplayer yet.** |
| Pick a Card | ✅ | Custom entries, cryptographically fair pick, shuffle animation, keep or remove, branded backs, reveal all. |
| Team Challenges | ✅ | 2–8 players. Today, 7-day, quarterly-season and all-time boards. Achievements and trophies. |

### 5. Live multiplayer
- **Done:**
  - private rooms;
  - QR and invite codes;
  - host configuration;
  - one-second synchronization;
  - reconnect and seat resume;
  - persistent player profiles;
  - tournaments;
  - live individual and team boards.
- **Done, server-authoritative scoring and anti-cheat:**
  - a strict command field whitelist;
  - version and turn fences;
  - idempotent retries.
- **Not done:** public rooms, spectators, CPU seats in rooms, and production hosting (see the blockers).

**Live typing race.** The server is `lib/rooms/typing.mjs`; the client lives in `public/rooms`.
- The server chooses one passage for everyone and runs a 3 s countdown.
- Players send finished words in order, in batches of up to 12, about once a second. The server marks each word right or wrong and measures wpm on its own clock.
- Only correct words score.
  - Placings go to those with at least one correct word.
  - A finish ranks by time and earns its bonus only with at least 90% of the passage correct, so junk words that reach the end win nothing.
  - Points: 30/20/10, +5 for an accurate finish, +5 at 95% accuracy. Wins are decided on the server too.
- A retried batch counts once. Out-of-order, late, empty or whitespace words are refused.
- Progress faster than 250 wpm is refused (`TOO_FAST`), measured on the longer of the typed and the expected word; the client waits 1.2 s and re-sends.
- A racer costs about one request a second: words are batched and a fresh response stands in for the next poll (measured 0.96/s, down from 3.21/s).
- Paste and drop are blocked in the input.
- The race ends when every seated typist finishes, or at 2 minutes. Players who left are not waited for.

### 6. Architecture — ✅

- One typing engine and one input pad.
- One catalog for games and settings.
- Rules live in pure modules; views draw:
  - `core/typing-fighter.ts`
  - `core/typing-racer.ts`
  - `core/quiz.ts`
  - `core/party.ts`
  - `core/rush.ts`
  - `core/engagement.ts`
- The live server has its own rule modules per game and does not trust client scores.
- **One known duplicate:** the server keeps its own typing word list, because the Node room service does not import the TypeScript app. It is small and tested.

### 7. UI and UX
- Catalog tiles grouped by kind, with a "Live" badge.
- Game headers have a back link, players and "Play live".
- Settings panels are collapsible and keep their state.
- 320 px to desktop; light and dark; iOS and Material styling.
- Reduced motion is respected:
  - countdowns shorten;
  - motion stops;
  - live cars and ducks move without gliding.
- Keyboard shortcuts in games: Enter, Shift+Enter, 1–4 and Space.
- Large touch targets.
- No gradients; the race flag uses a dotted rule.
- On-demand loading of Play for low-end devices. A failed background prefetch stays silent; a second failed retry offers a full reload (a new deploy renames the chunk).
- Keyboard: Enter and Space on a focused control always reach it; arrow keys move through radio groups; a finished run moves focus to its results.
- Live rooms: a tap made while a background poll is in flight is queued and sent when the poll returns, instead of being dropped by controls disabled for the poll.

## Test evidence (this branch, local, Chromium 1243 headless)
| Check | Result |
| --- | --- |
| `npm run typecheck` | pass |
| Vitest | 14 files, 102 tests pass. New: catalog, typing-fighter, typing-racer, quiz, party and the seasonal leaderboard. |
| `node --test test/*.test.js` | 41 pass, 2 intentional skips (database-gated). New: `live-typing.test.js` (5). |
| `npm run build` | pass. Main 207 kB / 70 kB gzip; play chunk 153 kB / 53 kB gzip. |
| `test/browser/typing-games.mjs` (new) | pass at 1280 light and 320 dark, 3 of 3 consecutive runs. Covers Classic solo and pass-and-play, Ghost, Fighter (teams, special, KO or timeout), Racer (nitro, dash, finish), history and bests, and stray keys after the finish. |
| `test/browser/live-typing.mjs` (new) | pass. Two independent sessions (1280 light, 360 dark); shared passage, countdown lock, cross-session progress, reload resume, server placings and points. |
| `team-play`, `live-rooms`, `creative-games`, `seasonal-games`, `consolidation`, `shared-attendance`, `player-collection` | all pass |
| Manual drive of all 15 games at 390, 1280 and 390 dark | no page errors and no horizontal overflow. CI uploads the suite screenshots as `qswipe-typing-games-previews`, `qswipe-live-typing-previews` and the existing preview artifacts. |
| Play chunk blocked, then retried | "Games could not load" with a working Try again |

### After the first exact-head CI run and the independent review

| Check | Result |
| --- | --- |
| Exact-head CI on 344a551 | `check` and `room-postgres` passed. `team-play-browser` failed at `player-collection`: the host's "Close room" tap landed during a poll and was dropped. |
| `test/browser/room-taps.mjs` (new) | Holds each poll on the server for 450 ms and taps mid-poll. It fails on the old client (the tap never reaches the server) and passes with the queue, 3 of 3 runs. |
| `test/browser/game-a11y.mjs` (new) | Covers Enter on a focused answer and on the back link, radio arrow keys, focus on results after a run, and memory labels after a miss. It fails on the old code (the back link ignores Enter) and passes now. |
| `node --test test/live-typing.test.js` | 7 pass. New: junk words reach the end but cannot rank, score or win; empty and whitespace words are refused; a finish counts only at 90% correct. |
| Vitest | 14 files, 103 tests. The catalog now has to agree with the engine limits: fighters, cars, Color Rush players and hand, challenge questions, memory pairs and typing durations. |
| Racer frame cost at 320 px, 12 cars (CDP) | 159 layouts/s before, 60 after (one per frame). Track widths are measured on mount and on resize, not every frame. |
| Live race request rate | 3.21 to 0.96 requests per second per player |
| All 11 browser suites, `npm run check` | pass |

### Independent review findings and what happened to them

| Finding | Severity | Outcome |
| --- | --- | --- |
| Empty or wrong words finish and win the live typing race | blocker | **Fixed.** Correct-only scoring, a 90% finish threshold, empty and whitespace words refused, speed measured on the expected length. Covered by tests. |
| Per-word store writes, and the per-IP limit for 12 players behind one NAT, in online staging | important | **Reduced.** About one request a second per racer, so 12 racers make about 720 a minute against the 1,500 limit. Per-room storage rows are still blocker 4. |
| Lone "Player wins" when nobody typed | minor | **Fixed.** "nobody typed a correct word", and no empty podium. |
| Catalog not the source of player limits; unused keys; Trivia "1–12 players" | minor | **Fixed.** Typing and memory read their limits from the catalog, and a test checks the other engines agree. Unused keys are removed. Labels read "1 player · 12 live". |
| Per-frame layout reads (racer, critters); fighter meters rewritten every frame | minor | **Fixed.** Cached track spans with a ResizeObserver; the fighter writes only on change. |
| Lazy-load error latched by the idle prefetch; retry of a renamed chunk | minor | **Fixed.** |
| Memory cards keep their symbol label; `role="grid"` without cells | minor | **Fixed.** |
| Enter on a focused answer or link swallowed by the quiz shortcut | minor | **Fixed** for every view. |
| Focus lost to `<body>` after a run; the block prompt is not announced | minor | **Fixed.** Results take focus; the block banner is `role="alert"`. |
| Records written while using "Preview as…" | nit | **Fixed.** |
| Nitro/speed bar transition restarts every frame; bold block word reflows | nit | **Fixed.** |
| 30 px paint swatches; no arrow keys in radio groups | nit | **Fixed.** 36 px with a 44 px touch pad; arrow keys everywhere. |
| Unescaped label in the fighter art | nit | **Fixed.** No caller passed a label. |
| `seg()` and other small helpers duplicated across views | nit | Not changed; behaviour is identical and the helpers are tiny. |
| Typing pad keeps every word span during a 10-minute test | nit | Not changed; about 1,100 spans at 100 wpm. Recorded as a follow-up. |
| Typing word lists bundled in the main chunk | nit | Not changed; they are needed for history sanitising at start-up. |

Exact-head CI for the fix commit is recorded in the PR.

## Remaining blockers and decisions
1. **Typing Fighter cross-device PvP.** Not built; fights are against CPU opponents on one device. Building it needs a server fight model (HP, blocks and specials ticking on the server) plus a latency budget. The live typing race is the cross-device typing mode for now.
2. **Color Rush human multiplayer and live Pick a Card.** Not built (roadmap Phase 4).
3. **Public rooms, matchmaking, spectators and CPU seats in rooms.** Not built. Public discovery needs moderation and abuse review first.
4. **Production hosting for live rooms.** The service is staging-only: a single process, a file or in-memory store, and per-IP rate limits. Durable storage, distributed rate limits and hosting need separate approval (roadmap Phase 2).
5. **Trivia content.** 122 original questions. An "extensive" bank needs more content with a provenance review.
6. **"Premium" fighters and arenas.** Read as quality visuals. Adding purchases would need payments, legal review and approval.
7. **Real devices.** Only Chromium emulation was used. Real iOS Safari and Android Chrome, low-end frame-rate profiling, and VoiceOver/TalkBack are still to do.
8. **Live typing anti-cheat is plausibility-based.** Order, correct-only scoring, a 250 wpm cap, no paste, and server timing. A script typing correct words at human speed cannot be told apart from a person.
9. **The Q duck illustration** was kept as UI art; confirm, or remove it.
