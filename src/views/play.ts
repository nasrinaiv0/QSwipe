/**
 * Play: one catalog of every QSwipe game (core/catalog.ts) and the on-device games. Each game page has a back link to
 * the catalog and, where a live version exists, a link that opens the live-room lobby with that game suggested.
 */
import { challengeView, challengeActions, clearChallenge } from './engagement';
import { bus } from '../bus';
import { cfg, gameById, GAMES, GROUPS, liveHref, playersLabel, type GameDef, type GameId } from '../core/catalog';
import { parseEntries, rollIndex, shuffled, sliceAtPointer, wheelTarget } from '../core/games';
import * as S from '../state/store';
import { $, confetti, emptyState, esc, haptic, icon, reducedMotion, sound, toast } from '../ui/kit';
import { toggleSound } from '../ui/typing-pad';
import { type View } from './common';
import { createFighter } from './fighter';
import { createCharadesGame, createMemoryGame } from './party';
import { createQuiz } from './quiz';
import { createRace } from './race';
import { createRacer } from './racer';
import { createRush } from './rush';
import { createTyping } from './typing';

const COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#6250d6', '#0e7470', '#c0504d'];
const MAX_ENTRIES = cfg<number>('wheel', 'maxEntries', 24);

const g = {
  running: false, rotation: 0, winner: null as string | null, raf: 0,
  order: [] as string[], revealed: -1, revealAll: false, hideList: false,
  history: [] as { game: string; text: string; at: number }[],
};

let contextKey = '', lastGame = '', deckKey = '';
const scopeKey = () => S.hasWorkspace() ? S.ws().id + ':' + S.me().id + ':' + (S.session.previewId ?? '') : '';
/** The open game, or null for the catalog. */
const current = (): GameDef | null => gameById(S.session.route.sub) ?? null;
const game = () => current()?.id ?? '';
const entries = () => parseEntries(S.ws().gameEntries, MAX_ENTRIES);
function stop() { cancelAnimationFrame(g.raf); g.running = false; }
function record(text: string) { g.history.unshift({ game: game(), text, at: Date.now() }); g.history.length = Math.min(g.history.length, 8); }
const activeGame = (id: GameId) => S.hasWorkspace() && S.session.route.page === 'play' && game() === id && scopeKey() === contextKey;
const busy = () => g.running || duckRace.busy();
function resetResult() { stop(); g.order = []; deckKey = ''; g.winner = null; g.revealed = -1; g.revealAll = false; duckRace.reset(); }

/* ------------------------------------------------------------------ */
/* Participants panel                                                  */
/* ------------------------------------------------------------------ */

function participants(): string {
  const names = entries(), def = current();
  const recent = g.history.length ? `<section class="card"><div class="card-head"><h2>${icon('history')}Recent results</h2></div><div class="history">${g.history.map(h => `<div class="h-row"><span class="h-game">${icon(gameById(h.game)?.icon ?? 'play')}</span><span class="grow truncate"><b>${esc(h.text)}</b></span><small class="muted">${new Date(h.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></div>`).join('')}</div></section>` : '';
  if (g.hideList) return `<aside class="stack loose entries-collapsed"><button class="btn block" type="button" data-action="entries-toggle" aria-expanded="false">${icon('users')}Show list · ${names.length}</button>${recent}</aside>`;
  return `<aside class="stack loose"><section class="card entries-box"><div class="card-head"><h2>${icon('users')}${def?.id === 'wheel' || def?.id === 'cards' ? 'Entries' : 'Racers'}</h2><span class="cluster"><span class="pill">${names.length} / ${MAX_ENTRIES}</span><button class="icon-btn plain" type="button" data-action="entries-toggle" aria-expanded="true" aria-label="Hide list">${icon('collapse')}</button></span></div>
    <div class="field"><label class="sr-only" for="entries">One name or option per line</label><textarea class="input" id="entries" maxlength="2000" placeholder="One name or option per line" data-input="entries" ${busy() ? 'disabled' : ''}>${esc(S.ws().gameEntries)}</textarea></div>
    <div class="cluster" style="margin-top:8px"><button class="btn sm" type="button" data-action="use-team" ${busy() ? 'disabled' : ''}>${icon('users')}Use my team</button><button class="btn sm ghost" type="button" data-action="entries-shuffle" ${names.length < 2 || busy() ? 'disabled' : ''}>${icon('shuffle')}Shuffle</button><button class="btn sm ghost" type="button" data-action="entries-clear" ${!names.length || busy() ? 'disabled' : ''}>Clear</button></div>
    <div class="entry-chips" id="entry-chips" style="margin-top:10px">${names.map(n => `<span class="pill">${esc(n)}</span>`).join('')}</div></section>
    ${recent}</aside>`;
}

const needMore = (title: string, body: string) => emptyState({ icon: 'users', title, body, actions: `<button class="btn" type="button" data-action="use-team">${icon('users')}Use my team</button>` });

const resultActions = () => `<div class="cluster" style="justify-content:center"><button class="btn sm good" type="button" data-action="keep-entry">Keep for next round</button><button class="btn sm bad" type="button" data-action="remove-entry">Remove ${esc(g.winner ?? '')}</button></div>`;

const duckRace = createRace({
  entries,
  active: () => activeGame('race'),
  scope: scopeKey,
  needMore,
  resultActions,
  onFinish: name => { g.winner = name; record(`🏆 ${name}`); },
});

const rush = createRush({ entries, active: () => activeGame('rush'), onFinish: text => record(text) });
const classic = createTyping({ entries, scope: scopeKey, onFinish: text => record(text), preset: 'classic' });
const ghost = createTyping({ entries, scope: scopeKey, onFinish: text => record(text), preset: 'ghost' });
const fighter = createFighter({ scope: scopeKey, onFinish: text => record(text) });
const racer = createRacer({ scope: scopeKey, onFinish: text => record(text) });
const trivia = createQuiz('trivia', { scope: scopeKey, onFinish: text => record(text) });
const math = createQuiz('math', { scope: scopeKey, onFinish: text => record(text) });
const memory = createMemoryGame({ scope: scopeKey, entries, onFinish: text => record(text) });
const charades = createCharadesGame({ scope: scopeKey, onFinish: text => record(text) });

interface Module { render(): string; mount(root: ParentNode): void; stop(): void; actions: Record<string, (el: HTMLElement) => void>; onKey?(e: KeyboardEvent): boolean; focus?(): void; inputs?: Record<string, (el: HTMLElement) => void> }
/** On-device games that draw their own stage. */
const MODULES: Partial<Record<GameId, Module>> = { race: duckRace as unknown as Module, rush: rush as unknown as Module, type: classic, ghost, fighter, racer, trivia, math, memory, charades };
const module = () => MODULES[game() as GameId];
/** Classic and Ghost share the typing actions, so those are routed to whichever is open. */
const typingNow = () => (game() === 'ghost' ? ghost : game() === 'type' ? classic : null);
const routed = (name: string) => (el: HTMLElement) => (typingNow()?.actions[name] as ((el: HTMLElement) => void) | undefined)?.(el);

/* ------------------------------------------------------------------ */
/* Wheel                                                               */
/* ------------------------------------------------------------------ */

function slicePath(i: number, n: number) {
  const r = 240, rad = (a: number) => ((a - 90) * Math.PI) / 180, a0 = (i * 360) / n, a1 = ((i + 1) * 360) / n;
  const p = (a: number) => `${(250 + r * Math.cos(rad(a))).toFixed(2)} ${(250 + r * Math.sin(rad(a))).toFixed(2)}`;
  return `M250 250L${p(a0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}Z`;
}

function wheel(): string {
  const names = entries(), n = names.length;
  if (n < 2) return needMore('Add at least two names', 'Type participants or options in the panel, or use your team roster.');
  const winIndex = g.winner ? names.indexOf(g.winner) : -1;
  const fs = n > 16 ? 11 : n > 10 ? 13 : 15;
  return `<div class="wheel-wrap"><svg class="wheel-pointer" id="pointer" viewBox="0 0 34 44" aria-hidden="true"><path d="M17 44 2 8a15 15 0 1 1 30 0Z" fill="var(--ink)"/><circle cx="17" cy="14" r="5" fill="var(--surface)"/></svg>
    <svg class="wheel-svg ${winIndex >= 0 ? 'has-winner' : ''}" viewBox="0 0 500 500" role="img" aria-label="Wheel with ${n} entries"><g class="wheel-rotor" id="rotor" style="transform:rotate(${g.rotation}deg)">
      ${names.map((name, i) => {
        const mid = ((i + 0.5) * 360) / n;
        return `<g class="wheel-slice ${i === winIndex ? 'win' : ''}"><path d="${slicePath(i, n)}" fill="${COLORS[i % COLORS.length]}" stroke="#fff" stroke-width="2"/>
          <text class="wheel-slice-label" x="250" y="250" transform="rotate(${mid - 90} 250 250) translate(${n > 12 ? 150 : 140} 0)${mid > 180 ? ' rotate(180 250 250)' : ''}" fill="${i % COLORS.length === 3 ? '#1b1b1b' : '#fff'}" font-size="${fs}" text-anchor="middle" dominant-baseline="middle">${esc(name.length > 16 ? `${name.slice(0, 15)}…` : name)}</text></g>`;
      }).join('')}</g></svg>
    <button class="wheel-hub" type="button" data-action="spin" aria-label="Spin the wheel" ${g.running ? 'disabled' : ''}><img src="./brand.svg" alt=""></button></div>
    <div class="stage-result" role="status">${g.winner ? `<span class="eyebrow">Selected</span><span class="winner">${esc(g.winner)}</span>${resultActions()}` : `<button class="btn primary lg" type="button" data-action="spin" ${g.running ? 'disabled' : ''}>${icon('wheel')}${g.running ? 'Spinning…' : 'Spin'}</button><span class="hint">or press Space</span>`}</div>`;
}

function spin() {
  const names = entries();
  if (names.length < 2 || g.running) return;
  const selected = rollIndex(names.length), n = names.length;
  const from = g.rotation, to = wheelTarget(from, selected, n, { turns: cfg<number>('wheel', 'turns', 6), offset: (rollIndex(61) - 30) / 100 });
  g.winner = null; g.running = true;
  bus.refresh();
  const rotor = $('#rotor'), pointer = $('#pointer');
  const dur = reducedMotion() ? 1 : cfg<number>('wheel', 'spinMs', 4800), start = performance.now();
  let lastSlice = sliceAtPointer(from, n);
  const startedScope = scopeKey();
  const frame = (now: number) => {
    if (scopeKey() !== startedScope || game() !== 'wheel' || !rotor?.isConnected) { resetResult(); if(scopeKey()===startedScope && game()==='wheel') bus.refresh(); return; }
    const t = Math.min(1, (now - start) / dur), e = 1 - (1 - t) ** 4;
    g.rotation = from + (to - from) * e;
    if (rotor) rotor.style.transform = `rotate(${g.rotation}deg)`;
    const s = sliceAtPointer(g.rotation, n);
    if (s !== lastSlice) { lastSlice = s; sound.tick(); pointer?.classList.remove('tick'); void pointer?.getBoundingClientRect(); pointer?.classList.add('tick'); }
    if (t < 1) { g.raf = requestAnimationFrame(frame); return; }
    g.rotation = to % 360; g.running = false; g.winner = names[selected]!;
    record(g.winner);
    haptic([20, 40, 20]); sound.win(); confetti();
    bus.refresh();
  };
  g.raf = requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ */
/* Pick a card                                                         */
/* ------------------------------------------------------------------ */

function cards(): string {
  const names = entries();
  if (names.length < 2) return needMore('Add at least two names', 'Each name becomes a face-down card.');
  const key = JSON.stringify(names);
  if (deckKey !== key) { g.order = shuffled(names); deckKey = key; }
  const deck = g.order;
  return `<div class="card-table">${deck.slice(0, 24).map((n, i) => {
    const shown = g.revealed === i || g.revealAll;
    return `<button class="flip ${shown ? 'revealed' : ''} ${g.revealed >= 0 && !shown ? 'faded' : ''}" type="button" style="--i:${i}" data-action="flip" data-i="${i}" ${g.revealed >= 0 ? 'disabled' : ''} aria-label="${shown ? esc(n) : `Card ${i + 1}, face down`}">
      <span class="flip-inner"><span class="flip-face back"><img src="./brand.svg" alt=""><small>QSWIPE</small></span><span class="flip-face front"><strong>${esc(n)}</strong></span></span></button>`;
  }).join('')}</div>
  <div class="stage-result" role="status">${g.winner ? `<span class="eyebrow">You drew</span><span class="winner">${esc(g.winner)}</span>${resultActions()}<div class="cluster" style="justify-content:center"><button class="btn sm ghost" type="button" data-action="cards-reveal" ${g.revealAll ? 'disabled' : ''}>Reveal all</button></div>` : `<button class="btn primary" type="button" data-action="cards-shuffle">${icon('shuffle')}Shuffle</button><span class="hint">Then tap any card</span>`}</div>`;
}

/* ------------------------------------------------------------------ */
/* View                                                                */
/* ------------------------------------------------------------------ */

/** Catalog of every game, grouped; live-only games say so. */
function home(): string {
  const tile = (d: GameDef) => `<a class="game-tile" href="#/play/${d.id}" style="--tint:${d.tint}">
      <span class="game-icon">${icon(d.icon)}</span>
      <span class="game-text"><strong>${esc(d.name)}</strong><small>${esc(d.blurb)}${d.live ? `<span class="game-badge ${d.local ? '' : 'only'}" title="${d.local ? 'Also in live rooms' : 'Live rooms only'}">${d.local ? 'Live' : 'Live only'}</span>` : ''}</small></span></a>`;
  return `<header class="page-head"><div><h1>Play</h1></div><div class="head-actions"><a class="btn" href="./rooms/">${icon('users')}Live rooms</a><a class="btn ghost" href="./rooms/attendance.html">Attendance</a></div></header>
    <div class="game-catalog">${GROUPS.map(([group, label]) => {
      const items = GAMES.filter(d => d.group === group);
      return items.length ? `<section class="game-group" aria-label="${esc(label)}"><h2 class="eyebrow">${esc(label)}</h2><div class="game-grid">${items.map(tile).join('')}</div></section>` : '';
    }).join('')}</div>`;
}

/** Game page header: back to the catalog, the title, players, and the live version when there is one. */
function gameHead(d: GameDef): string {
  const live = liveHref(d);
  return `<header class="page-head game-head"><a class="back-link" href="#/play" aria-label="All games">${icon('chevronLeft')}<span>Games</span></a>
    <div class="game-title"><span class="game-icon sm" style="--tint:${d.tint}">${icon(d.icon)}</span><h1>${esc(d.name)}</h1><span class="pill">${playersLabel(d)}</span></div>
    ${live ? `<div class="head-actions"><a class="btn sm" href="${live}">${icon('users')}Play live</a></div>` : ''}</header>`;
}

/** Bingo and Drawing & Guessing need every player's own screen, so they run in live rooms. */
function liveOnly(d: GameDef): string {
  return `<section class="card"><div class="stage live-only">${emptyState({
    icon: d.icon, title: `${d.name} plays in live rooms`,
    body: d.id === 'bingo' ? 'Everyone gets their own 5×5 card, numbers are called for the whole room, and the first valid line wins.' : 'One player draws on a shared canvas while everyone else guesses; correct guesses score for both.',
    actions: `<a class="btn primary" href="${liveHref(d)}">${icon('users')}Open a live room</a>`,
  })}</div></section>`;
}

export const play: View = {
  render() {
    const d = current(), id = d?.id ?? '', key = scopeKey();
    if (key !== contextKey || id !== lastGame) {
      resetResult();
      for (const m of Object.values(MODULES)) if (m !== duckRace as unknown as Module) m.stop();
      clearChallenge();
      if (key !== contextKey) { g.history = []; g.rotation = 0; duckRace.reset(true); rush.reset(); }
      contextKey = key; lastGame = id;
    }
    if (!d) return home();
    if (!d.local) return `${gameHead(d)}${liveOnly(d)}`;
    if (id === 'challenge') return `${gameHead(d)}${challengeView()}`;
    const shared = id === 'wheel' || id === 'race' || id === 'cards';
    if (shared) {
      const stage = id === 'wheel' ? wheel() : id === 'race' ? duckRace.render() : cards();
      return `${gameHead(d)}<div class="play-layout ${g.hideList ? 'list-hidden' : ''}"><section class="card"><div class="stage">${stage}</div></section>${participants()}</div>`;
    }
    return `${gameHead(d)}<section class="card"><div class="stage ${id}-stage">${module()!.render()}</div></section>`;
  },
  mount(root) {
    const id = game() as GameId;
    for (const [k, m] of Object.entries(MODULES)) if (k !== id) m.stop();
    module()?.mount(root);
  },
  unmount() { resetResult(); for (const m of Object.values(MODULES)) m.stop(); clearChallenge(); lastGame = ''; },
  onKey(e) {
    const id = game(), m = module();
    if (id === 'type' || id === 'ghost' || id === 'fighter' || id === 'racer') return false;
    if (m?.onKey && id !== 'race') return m.onKey(e);
    if (e.key === ' ' && !e.repeat) { if (id === 'wheel') spin(); else if (id === 'race') duckRace.start(); else return false; return true; }
    return false;
  },
  actions: {
    ...challengeActions,
    spin,
    ...duckRace.actions,
    ...rush.actions,
    ...Object.fromEntries(Object.keys(classic.actions).map(k => [k, routed(k)])),
    'tr-sound': el => { toggleSound(el); module()?.focus?.(); },
    'tr-focus': () => module()?.focus?.(),
    ...fighter.actions,
    ...racer.actions,
    ...Object.fromEntries(Object.keys(trivia.actions).map(k => [k, (el: HTMLElement) => (game() === 'math' ? math : trivia).actions[k]?.(el)])),
    ...memory.actions,
    ...charades.actions,
    'entries-toggle': () => { g.hideList = !g.hideList; bus.refresh(); },
    'use-team': () => {
      const people = [S.me(), ...S.visiblePeople()];
      if (people.length < 2) return void toast('Your team has fewer than two people. Type names instead.');
      S.setGameEntries(people.map(p => p.name).join('\n'));
      resetResult(); bus.refresh();
    },
    'entries-shuffle': () => { S.setGameEntries(shuffled(entries()).join('\n')); resetResult(); bus.refresh(); },
    'entries-clear': () => { S.setGameEntries(''); resetResult(); bus.refresh(); },
    'keep-entry': () => { resetResult(); bus.refresh(); },
    'remove-entry': () => { const w = g.winner; S.setGameEntries(entries().filter(n => n !== w).join('\n')); resetResult(); bus.refresh(); },
    'cards-shuffle': () => {
      g.order = shuffled(entries()); deckKey = JSON.stringify(entries()); g.revealed = -1; g.revealAll = false; g.winner = null;
      bus.refresh();
      $('#main')?.classList.toggle('static', false); // let the deal animation replay
    },
    'cards-reveal': () => { g.revealAll = true; bus.refresh(); },
    flip: el => {
      const names = entries(), deck = deckKey === JSON.stringify(names) ? g.order : [], i = Number(el.dataset.i);
      if (g.revealed >= 0 || !Number.isInteger(i) || i < 0 || i >= deck.length) return;
      g.revealed = i; g.winner = deck[i] ?? null;
      if (g.winner) record(g.winner);
      haptic(15); sound.pop();
      el.classList.add('revealed');
      const scope = scopeKey(), winner = g.winner;
      setTimeout(() => { if (scopeKey() === scope && S.session.route.page === 'play' && game() === 'cards' && g.winner === winner) { bus.refresh(); confetti({ count: 60 }); } }, reducedMotion() ? 0 : 650);
    },
  },
  inputs: {
    ...charades.inputs,
    entries: el => {
      S.setGameEntries((el as HTMLTextAreaElement).value);
      resetResult();
      const chips = $('#entry-chips');
      if (chips) chips.innerHTML = entries().map(n => `<span class="pill">${esc(n)}</span>`).join('');
      clearTimeout((el as HTMLElement & { _t?: number })._t);
      (el as HTMLElement & { _t?: number })._t = window.setTimeout(() => {
        const stage = $('.stage');
        if (stage && el.isConnected && S.session.route.page === 'play' && scopeKey() === contextKey && ['wheel', 'race', 'cards'].includes(game()) && !busy()) {
          stage.innerHTML = game() === 'wheel' ? wheel() : game() === 'race' ? duckRace.render() : cards();
          if (game() === 'race') duckRace.mount(stage);
        }
        if (!el.isConnected || scopeKey() !== contextKey) return;
        const pill = $('.entries-box .pill');
        if (pill) pill.textContent = `${entries().length} / ${MAX_ENTRIES}`;
      }, 160);
    },
  },
};
