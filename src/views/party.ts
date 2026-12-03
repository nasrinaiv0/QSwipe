/**
 * Memory Match and Charades on one device (pass and play). Rules live in core/party.ts; live-room versions with
 * synced boards and guessing are linked from the game header.
 */
import { bus } from '../bus';
import { cfg, gameById } from '../core/catalog';
import * as P from '../core/party';
import * as S from '../state/store';
import { $, confetti, esc, firstName, haptic, icon, reducedMotion, sound } from '../ui/kit';
import { fmtClock } from '../ui/typing-pad';

const seg = (action: string, items: readonly (readonly [string | number, string])[], cur: string | number, label: string) =>
  `<div class="seg" role="group" aria-label="${label}">${items.map(([v, l]) => `<button type="button" data-action="${action}" data-v="${v}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;

/* ------------------------------------------------------------------ */
/* Memory Match                                                        */
/* ------------------------------------------------------------------ */

const SYMBOLS: [string, string][] = [['sun', '#eda100'], ['moon', '#5856d6'], ['star', '#e8559c'], ['flame', '#e5484d'], ['bulb', '#1baf7a'], ['crown', '#b45400'], ['bell', '#0a7aff'], ['palette', '#0e7470']];

export function createMemoryGame(h: { scope(): string; entries(): string[]; onFinish(text: string): void }) {
  const st = { players: 1, game: null as P.Memory | null, endsAt: 0, raf: 0, timer: 0, scope: '', winners: [] as number[], timeUp: false, startedAt: 0 };
  const secs = () => cfg<number>('memory', 'seconds', 60);
  const stop = () => { cancelAnimationFrame(st.raf); st.raf = 0; clearTimeout(st.timer); };
  const busy = () => !!st.game && !st.game.done;
  const names = () => {
    const team = [firstName(S.me().name), ...h.entries().map(firstName)];
    return [...new Set(team)].concat(['Player 2', 'Player 3', 'Player 4']).slice(0, st.players).map((n, i) => (st.players === 1 && i === 0 ? 'You' : n));
  };

  /** Turns a card face down again, including what a screen reader announces for it. */
  function hide(i: number): void {
    const c = document.querySelector(`.mm-card[data-i="${i}"]`);
    if (!c || st.game?.matched.includes(i)) return;
    c.classList.remove('up');
    c.setAttribute('aria-label', `Card ${i + 1}, face down`);
  }

  function board(g: P.Memory): string {
    return `<div class="mm-board" role="group" aria-label="Memory cards">${g.deck.map((v, i) => {
      const up = P.faceUp(g, i), done = g.matched.includes(i), [sym, color] = SYMBOLS[v]!;
      return `<button class="mm-card ${up ? 'up' : ''} ${done ? 'matched' : ''}" type="button" data-action="mm-flip" data-i="${i}" style="--i:${i};--sym:${color}" aria-label="${up ? sym : `Card ${i + 1}, face down`}" ${done || g.done ? 'disabled' : ''}>
        <span class="mm-inner"><span class="mm-face mm-back"><img src="./brand.svg" alt=""></span><span class="mm-face mm-front">${icon(sym)}</span></span></button>`;
    }).join('')}</div>`;
  }

  function render(): string {
    const scope = h.scope();
    if (st.scope !== scope) { stop(); st.scope = scope; st.game = null; }
    const g = st.game;
    if (!g) {
      const best = S.gameBest('memory-best');
      return `<div class="mm-setup">
        <div class="mm-preview" aria-hidden="true">${Array.from({ length: 4 }, (_, i) => `<span class="mm-card mini" style="--i:${i}"><span class="mm-face mm-back"><img src="./brand.svg" alt=""></span></span>`).join('')}</div>
        <div class="quiz-row"><span class="label">Players</span>${seg('mm-players', [[1, 'Solo'], [2, '2'], [3, '3'], [4, '4']], st.players, 'Players')}</div>
        <button class="btn primary lg" type="button" data-action="mm-start">${icon('layout')}Start</button>
        <p class="hint">${cfg<number>('memory', 'pairs', 8)} pairs · ${secs()} seconds${best ? ` · best ${(best / 1000).toFixed(1)}s` : ''}</p></div>`;
    }
    const left = Math.max(0, st.endsAt - Date.now());
    const head = `<div class="mm-head"><b class="num mm-clock ${left < 10000 ? 'low' : ''}" id="mm-clock">${fmtClock(left)}</b>
      <div class="mm-players">${g.players.map((p, i) => `<span class="mm-player ${i === g.turn && !g.done ? 'turn' : ''} ${st.winners.includes(i) ? 'win' : ''}"><span class="truncate">${esc(p.name)}</span><b class="num">${p.pairs}</b></span>`).join('')}</div>
      <span class="pill num">${g.moves} moves</span></div>`;
    const result = g.done ? `<div class="stage-result" role="status"><span class="eyebrow">${st.timeUp ? "Time's up" : 'All pairs found'}</span>
      <span class="winner">${g.players.length === 1 ? (st.timeUp ? `${g.players[0]!.pairs} of ${g.deck.length / 2} pairs` : `${((Date.now() - st.startedAt) / 1000).toFixed(1)}s`) : st.winners.length ? esc(st.winners.map(i => g.players[i]!.name).join(' & ')) + ' wins' : 'No pairs'}</span>
      <div class="cluster" style="justify-content:center"><button class="btn primary" type="button" data-action="mm-start">${icon('refresh')}Play again</button><button class="btn" type="button" data-action="mm-setup">Change</button></div></div>` : '';
    return `<div class="mm">${head}${board(g)}${result}</div>`;
  }

  function end(timeUp: boolean) {
    const g = st.game!;
    stop();
    st.timeUp = timeUp;
    st.winners = P.memoryWinners(g);
    const ms = Date.now() - st.startedAt;
    if (g.players.length === 1 && !timeUp) S.setGameBest('memory-best', Math.round(ms), true);
    h.onFinish(g.players.length === 1 ? `🧠 ${g.players[0]!.pairs} pairs${timeUp ? '' : ` in ${(ms / 1000).toFixed(1)}s`}` : `🧠 ${st.winners.map(i => g.players[i]!.name).join(' & ') || 'Nobody'} won Memory`);
    if (!timeUp || st.winners.length) { sound.win(); confetti(); } else sound.wrong();
    bus.refresh();
  }

  function tick() {
    const el = $('#mm-clock');
    if (!st.game || st.game.done) return;
    const left = st.endsAt - Date.now();
    if (left <= 0) return end(true);
    if (el) { const label = fmtClock(left); if (el.textContent !== label) el.textContent = label; el.classList.toggle('low', left < 10000); }
    st.raf = requestAnimationFrame(tick);
  }

  function mount() { if (busy()) { cancelAnimationFrame(st.raf); st.raf = requestAnimationFrame(tick); } }

  const actions: Record<string, (el: HTMLElement) => void> = {
    'mm-players': el => { const v = Number(el.dataset.v); if (v >= 1 && v <= (gameById('memory')?.players.max ?? 4)) { st.players = v; bus.refresh(); } },
    'mm-start': () => {
      stop();
      st.game = P.createMemory(names(), cfg<number>('memory', 'pairs', 8));
      st.endsAt = Date.now() + secs() * 1000; st.startedAt = Date.now(); st.winners = []; st.timeUp = false;
      bus.refresh();
    },
    'mm-setup': () => { stop(); st.game = null; bus.refresh(); },
    'mm-flip': el => {
      const g = st.game;
      if (!g || g.done) return;
      const before = g.open.length === 2 ? [...g.open] : [], res = P.flip(g, Number(el.dataset.i), Date.now());
      if (!res) return;
      // Patch the cards in place so the flip animation runs instead of a full re-render.
      for (const i of before) hide(i);
      el.classList.add('up');
      el.setAttribute('aria-label', SYMBOLS[g.deck[Number(el.dataset.i)]!]![0]);
      if (res === 'open') { sound.tick(); return; }
      if (res === 'match') {
        sound.pop(); haptic(12);
        for (const i of g.matched.slice(-2)) { const c = document.querySelector<HTMLButtonElement>(`.mm-card[data-i="${i}"]`); c?.classList.add('matched'); if (c) c.disabled = true; }
      } else { sound.wrong(); haptic([20, 30, 20]); }
      if (g.done) return end(false);
      const players = $('.mm-players'), moves = $('.mm-head .pill');
      if (players) players.innerHTML = g.players.map((p, i) => `<span class="mm-player ${i === g.turn ? 'turn' : ''}"><span class="truncate">${esc(p.name)}</span><b class="num">${p.pairs}</b></span>`).join('');
      if (moves) moves.textContent = `${g.moves} moves`;
      if (res === 'miss') st.timer = window.setTimeout(() => {
        if (st.game !== g || g.open.length !== 2 || Date.now() < g.hideAt) return;
        for (const i of g.open) hide(i);
        g.open = []; g.hideAt = 0;
      }, P.MEMORY_REVEAL_MS + (reducedMotion() ? 0 : 20));
    },
  };

  return { render, mount, stop, busy, actions };
}

/* ------------------------------------------------------------------ */
/* Charades                                                            */
/* ------------------------------------------------------------------ */

type CPhase = 'setup' | 'ready' | 'act' | 'turn' | 'results';
const TEAM_NAMES = ['Amber', 'Jade', 'Coral', 'Indigo'];

export function createCharadesGame(h: { scope(): string; onFinish(text: string): void }) {
  const st = {
    phase: 'setup' as CPhase, teams: 2, rounds: Math.max(1, Math.round(cfg<number>('charades', 'rounds', 6) / 2)), seconds: cfg<number>('charades', 'seconds', 60),
    cats: new Set(P.CHARADES_CATEGORIES), custom: '', game: null as P.Charades | null, endsAt: 0, raf: 0, scope: '',
  };
  const stop = () => { cancelAnimationFrame(st.raf); st.raf = 0; if (st.phase === 'act') st.phase = 'ready'; };
  const busy = () => st.phase === 'act';
  const prompts = () => [...P.parsePrompts(st.custom), ...[...st.cats].flatMap(c => P.CHARADES_PROMPTS[c] ?? [])];

  function setup(): string {
    const n = prompts().length;
    return `<div class="ch-setup">
      <div class="quiz-row"><span class="label">Teams</span>${seg('ch-teams', [[2, '2'], [3, '3'], [4, '4']], st.teams, 'Teams')}</div>
      <div class="quiz-row"><span class="label">Rounds</span>${seg('ch-rounds', [[1, '1'], [2, '2'], [3, '3'], [5, '5']], st.rounds, 'Rounds')}</div>
      <div class="quiz-row"><span class="label">Timer</span>${seg('ch-secs', [[30, '30s'], [60, '60s'], [90, '90s']], st.seconds, 'Seconds per turn')}</div>
      <div class="cat-chips" role="group" aria-label="Prompt decks">${P.CHARADES_CATEGORIES.map(c => `<button class="chip" type="button" data-action="ch-cat" data-v="${c}" aria-pressed="${st.cats.has(c)}">${c}</button>`).join('')}</div>
      <details class="tf-more" data-keep="charades-prompts" ${st.custom ? 'open' : ''}><summary>${icon('edit')}Your prompts</summary>
        <div class="field"><label class="sr-only" for="ch-custom">Custom prompts, one per line</label><textarea class="input" id="ch-custom" maxlength="4000" rows="4" placeholder="One per line" data-input="ch-custom">${esc(st.custom)}</textarea></div></details>
      <button class="btn primary lg" type="button" data-action="ch-start" ${n ? '' : 'disabled'}>${icon('hand')}Start</button>
      <p class="hint" id="ch-count">${n} prompts · pass the phone to each team's actor</p></div>`;
  }

  function scoreboard(c: P.Charades, highlight = -1): string {
    return `<div class="ch-scores">${c.teams.map((t, i) => `<span class="ch-team ${i === highlight ? 'turn' : ''}"><span class="truncate">${esc(t.name)}</span><b class="num">${t.score}</b></span>`).join('')}</div>`;
  }

  function render(): string {
    const scope = h.scope();
    if (st.scope !== scope) { stop(); st.scope = scope; st.phase = 'setup'; st.game = null; }
    const c = st.game;
    if (st.phase === 'setup' || !c) return `<div class="ch">${setup()}</div>`;
    const team = c.teams[P.actingTeam(c)]!;
    if (st.phase === 'ready') return `<div class="ch">${scoreboard(c, P.actingTeam(c))}
      <div class="ch-ready"><span class="eyebrow">Round ${P.roundOf(c)} of ${c.turns / c.teams.length}</span><h2>${esc(team.name)}, your turn</h2><p class="muted">Pick an actor. Only they look at the screen.</p>
      <button class="btn primary lg" type="button" data-action="ch-go">${icon('play')}Start ${c.seconds}s</button></div></div>`;
    if (st.phase === 'act') {
      const cur = c.current.at(-1);
      return `<div class="ch">${scoreboard(c, P.actingTeam(c))}
        <div class="ch-act"><b class="num mm-clock" id="ch-clock">${fmtClock(st.endsAt - Date.now())}</b>
          <div class="ch-prompt" aria-live="polite"><span class="ch-prompt-text">${esc(cur?.prompt ?? '')}</span></div>
          <div class="ch-buttons"><button class="btn lg" type="button" data-action="ch-skip">${icon('skip')}Skip</button><button class="btn primary lg good" type="button" data-action="ch-got">${icon('check')}Got it</button></div>
          <p class="hint">${c.current.filter(x => x.got).length} guessed this turn</p></div></div>`;
    }
    if (st.phase === 'turn') {
      const last = c.current, idx = (c.turn - 1 + c.teams.length) % c.teams.length;
      return `<div class="ch">${scoreboard(c, idx)}<div class="ch-ready"><h2>Time!</h2>
        <ul class="ch-recap">${last.map(x => `<li class="${x.got ? 'ok' : 'miss'}">${icon(x.got ? 'check' : 'x')}${esc(x.prompt)}</li>`).join('') || '<li class="muted">No prompts</li>'}</ul>
        <button class="btn primary lg" type="button" data-action="ch-next">${c.done ? 'Results' : 'Next team'} ${icon('arrowRight')}</button></div></div>`;
    }
    const winners = P.charadesWinners(c);
    return `<div class="ch"><div class="ch-ready"><span class="eyebrow">Final score</span><h2>${winners.length ? esc(winners.map(i => c.teams[i]!.name).join(' & ')) + (winners.length > 1 ? ' tie' : ' wins') : 'No points'}</h2>
      ${scoreboard(c, winners[0] ?? -1)}
      <div class="cluster" style="justify-content:center"><button class="btn primary" type="button" data-action="ch-start">${icon('refresh')}Play again</button><button class="btn" type="button" data-action="ch-setup">Change</button></div></div></div>`;
  }

  function tick() {
    const c = st.game;
    if (!c || st.phase !== 'act') return;
    const left = st.endsAt - Date.now(), el = $('#ch-clock');
    if (left <= 0) {
      st.raf = 0;
      // The turn's results are kept until the next team starts; endTurn advances the turn counter now.
      const recap = c.current.map(x => ({ ...x, got: x.got ?? false }));
      const done = P.endTurn(c);
      c.current = recap;
      st.phase = 'turn';
      sound.win();
      if (done) h.onFinish(`🎭 ${P.charadesWinners(c).map(i => c.teams[i]!.name).join(' & ') || 'Nobody'} won Charades`);
      bus.refresh();
      return;
    }
    if (el) { const label = fmtClock(left); if (el.textContent !== label) { el.textContent = label; el.classList.toggle('low', left < 10000); if (left < 5500) sound.tick(); } }
    st.raf = requestAnimationFrame(tick);
  }

  function mount() { if (st.phase === 'act' && !st.raf) st.raf = requestAnimationFrame(tick); }

  const actions: Record<string, (el: HTMLElement) => void> = {
    'ch-teams': el => { const v = Number(el.dataset.v); if (v >= 2 && v <= 4) { st.teams = v; bus.refresh(); } },
    'ch-rounds': el => { const v = Number(el.dataset.v); if ([1, 2, 3, 5].includes(v)) { st.rounds = v; bus.refresh(); } },
    'ch-secs': el => { const v = Number(el.dataset.v); if ([30, 60, 90].includes(v)) { st.seconds = v; bus.refresh(); } },
    'ch-cat': el => { const v = el.dataset.v ?? ''; if (!P.CHARADES_CATEGORIES.includes(v)) return; if (st.cats.has(v)) st.cats.delete(v); else st.cats.add(v); bus.refresh(); },
    'ch-start': () => {
      const list = prompts();
      if (!list.length) return;
      st.game = P.createCharades({ teams: TEAM_NAMES.slice(0, st.teams), prompts: list, rounds: st.rounds, seconds: st.seconds });
      st.phase = 'ready';
      bus.refresh();
    },
    'ch-go': () => {
      const c = st.game;
      if (!c || c.done) return;
      c.current = [];
      P.dealPrompt(c);
      st.endsAt = Date.now() + c.seconds * 1000;
      st.phase = 'act';
      sound.go();
      bus.refresh();
    },
    'ch-got': () => { const c = st.game; if (!c || st.phase !== 'act' || !P.markPrompt(c, true)) return; sound.pop(); haptic(12); P.dealPrompt(c); bus.refresh(); },
    'ch-skip': () => { const c = st.game; if (!c || st.phase !== 'act' || !P.markPrompt(c, false)) return; sound.tick(); P.dealPrompt(c); bus.refresh(); },
    'ch-next': () => { const c = st.game; if (!c) return; c.current = []; st.phase = c.done ? 'results' : 'ready'; if (c.done && P.charadesWinners(c).length) confetti(); bus.refresh(); },
    'ch-setup': () => { stop(); st.phase = 'setup'; st.game = null; bus.refresh(); },
  };

  const inputs: Record<string, (el: HTMLElement) => void> = {
    'ch-custom': el => {
      st.custom = (el as HTMLTextAreaElement).value.slice(0, 4000);
      const n = prompts().length, count = $('#ch-count'), start = $<HTMLButtonElement>('[data-action="ch-start"]');
      if (count) count.textContent = `${n} prompts · pass the phone to each team's actor`;
      if (start) start.disabled = !n;
    },
  };

  return { render, mount, stop, busy, actions, inputs };
}
