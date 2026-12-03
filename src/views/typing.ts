/**
 * Classic Typing and Ghost Race, both on the shared engine (core/typing.ts) and typing pad (ui/typing-pad.ts).
 *
 * - Classic: 1, 3, 5 or 10-minute tests with live WPM, accuracy and errors; difficulty and punctuation; personal bests
 *   and recent history. Multiplayer is a same-device race where players take turns and are ranked live against the
 *   recorded runs (live rooms add cross-device play).
 * - Ghost Race: race your personal best for the chosen length, plus optional 40, 60 and 80 WPM pacers; results are
 *   compared with your best and your recent form. Enter dashes past one word.
 */
import { bus } from '../bus';
import { cfg, gameById } from '../core/catalog';
import * as T from '../core/typing';
import * as S from '../state/store';
import { CRITTERS, CRITTER_META, critterSvg, type Critter } from '../ui/critters';
import { $, $$, confetti, esc, firstName, hideTooltip, icon, reducedMotion, showTooltip, sound } from '../ui/kit';
import { mascot, type Mood } from '../ui/mascot';
import { trackSpans, type TrackSpans } from '../ui/track-span';
import { countdown, createPad, fmtClock as fmt, toggleSound } from '../ui/typing-pad';

export type TypingPreset = 'classic' | 'ghost';
export interface TypingHooks { entries(): string[]; scope(): string; onFinish(text: string): void; preset: TypingPreset }
type Phase = 'setup' | 'ready' | 'run' | 'results';
type Kind = 'you' | 'player' | 'ghost' | 'pacer';
interface Player { name: string; critter: Critter }
interface Racer extends Player { kind: Kind; samples: number[]; wpm: number; acc: number; errors: number; played: boolean }

const MINUTES: [T.Duration, string][] = [[60, '1 min'], [180, '3 min'], [300, '5 min'], [600, '10 min']];
const PACERS = [40, 60, 80] as const;
const PACER_CRITTERS: Critter[] = ['penguin', 'bear', 'bunny'];
const MAX_LOCAL_PLAYERS = gameById('type')?.players.max ?? 4;
/** The catalog's default test length, if it is one of the offered durations. */
const startSecs = (id: 'type' | 'ghost'): T.Duration => { const v = cfg<number>(id, 'seconds', 60); return (T.DURATIONS as readonly number[]).includes(v) ? (v as T.Duration) : 60; };
const ago = (at: number) => {
  const m = Math.round((Date.now() - at) / 60000);
  return m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};

export function createTyping(h: TypingHooks) {
  const ghostMode = h.preset === 'ghost';
  const st = {
    phase: 'setup' as Phase, mode: 'solo' as 'solo' | 'multi', secs: startSecs(ghostMode ? 'ghost' : 'type'), punct: false, diff: 'normal' as T.Difficulty,
    pacers: [] as number[], ghost: true, me: 'chick' as Critter, players: [] as Player[],
    racers: [] as Racer[], turn: 0, test: null as T.TypingTest | null,
    start: 0, raf: 0, timers: [] as number[], counting: false, lastSec: -1, lastStat: 0,
    prog: [] as number[], moved: [] as number[], final: null as T.TypingStats | null, pb: false, scope: '',
  };
  const els = { roads: [] as HTMLElement[], critters: [] as HTMLElement[], rank: null as HTMLElement | null, spans: null as TrackSpans | null };
  const pad = createPad({
    test: () => st.test,
    live: () => st.phase === 'run' && !st.counting && !!st.start && performance.now() - st.start < (st.test?.durationMs ?? 0),
    onEvents: events => {
      for (const e of events) if (e.type === 'word') comboFx(e.ok ? e.combo : 0);
      if (st.test && performance.now() - st.start >= st.test.durationMs) finish();
    },
    onEnter: () => { if (ghostMode) useDash(); },
  });
  const stopLoop = () => { cancelAnimationFrame(st.raf); st.raf = 0; st.timers.forEach(clearTimeout); st.timers = []; };
  const stop = () => {
    stopLoop();
    els.spans?.disconnect();
    els.spans = null;
    document.body.classList.remove('typing-focus');
    // Leaving mid-test abandons it; the next visit starts cleanly instead of resuming a clock that kept running.
    if (st.phase === 'run') st.phase = st.mode === 'multi' ? 'ready' : 'setup';
  };
  const busy = () => st.phase === 'run';
  const best = () => S.data.typing[`${st.secs}`];
  const goal = () => T.goalChars(st.secs * 1000);
  const typistIndex = () => (st.mode === 'solo' ? 0 : st.turn);
  const multi = () => !ghostMode && st.mode === 'multi';
  const runMode = (): T.TypingMode => (ghostMode ? 'ghost' : 'classic');

  function defaultPlayers() {
    const mine = S.me().name.toLowerCase(), names = [firstName(S.me().name), ...h.entries().filter(n => n.toLowerCase() !== mine).map(firstName)];
    st.players = [...new Set(names)].slice(0, MAX_LOCAL_PLAYERS).map((name, i) => ({ name, critter: CRITTERS[i % CRITTERS.length]! }));
  }

  /* ---------------------------------------------------------------- */
  /* Markup                                                            */
  /* ---------------------------------------------------------------- */

  const seg = (action: string, items: readonly (readonly [string | number, string])[], cur: string | number, label: string) =>
    `<div class="seg" role="group" aria-label="${label}">${items.map(([v, l]) => `<button type="button" data-action="${action}" data-v="${v}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;

  function playerPicker(p: Player, i: number, removable: boolean): string {
    return `<div class="tr-player tr-character">
      <span class="critter idle">${critterSvg(p.critter)}</span>
      <strong class="truncate">${esc(p.name)}</strong>
      <select class="input" data-tr-character="${i}" aria-label="Character for ${esc(p.name)}">
        ${CRITTERS.map(c => `<option value="${c}" ${c === p.critter ? 'selected' : ''}>${CRITTER_META[c].label}</option>`).join('')}
      </select>
      ${removable ? `<button class="icon-btn plain" type="button" data-action="tr-remove" data-i="${i}" aria-label="Remove ${esc(p.name)}">${icon('x')}</button>` : ''}
    </div>`;
  }

  function historyList(): string {
    const runs = S.typingHistory().filter(r => r.mode === runMode()).slice(0, 5);
    if (!runs.length) return '';
    return `<details class="tr-history" data-keep="typing-history"><summary>${icon('history')}Recent · avg ${T.recentAverage(S.typingHistory(), runMode())} wpm</summary>
      <ol>${runs.map(r => `<li><b class="num">${r.wpm}</b><small>wpm</small><span class="muted num">${r.accuracy}%</span><span class="muted">${r.secs / 60} min</span><span class="muted grow">${ago(r.at)}</span></li>`).join('')}</ol></details>`;
  }

  function setup(): string {
    if (!st.players.length) defaultPlayers();
    const b = best(), full = st.players.length >= MAX_LOCAL_PLAYERS;
    const me = `<button class="tr-pick" type="button" data-action="tr-critter" aria-label="You: ${CRITTER_META[st.me].label}. Change character"><span class="critter idle">${critterSvg(st.me)}</span><span class="truncate">You</span></button>`;
    const lineup = multi()
      ? st.players.map((p, i) => playerPicker(p, i, st.players.length > 2)).join('')
      : `${me}${ghostMode && b && st.ghost ? `<span class="tr-ghost-chip"><span class="critter idle ghosty">${critterSvg(st.me)}</span><span>Best ${b.wpm}</span></span>` : ''}${ghostMode ? st.pacers.map(p => `<span class="tr-ghost-chip"><span class="critter idle">${critterSvg(PACER_CRITTERS[PACERS.indexOf(p as 40)] ?? 'penguin')}</span><span>Pacer ${p}</span></span>`).join('') : ''}`;
    const canStart = multi() ? st.players.length >= 2 : !ghostMode || (b && st.ghost) || st.pacers.length > 0;
    return `<div class="tr-setup">
      ${ghostMode ? '' : seg('tr-mode', [['solo', 'Solo'], ['multi', 'Multiplayer']], st.mode, 'Typing test mode')}
      ${seg('tr-time', MINUTES, st.secs, 'Test length')}
      ${seg('tr-diff', T.DIFFICULTIES, st.diff, 'Difficulty')}
      ${ghostMode ? `<div class="tr-chips" role="group" aria-label="Opponents">
          <button class="chip" type="button" data-action="tr-ghost" aria-pressed="${!!b && st.ghost}" ${b ? '' : 'disabled'}>${b ? `My best · ${b.wpm}` : 'No best yet'}</button>
          ${PACERS.map(p => `<button class="chip" type="button" data-action="tr-pacer" data-v="${p}" aria-pressed="${st.pacers.includes(p)}">${p} wpm</button>`).join('')}</div>` : ''}
      ${multi() ? `<form class="tr-add" data-submit="tr-add"><input class="input" id="tr-name" maxlength="20" placeholder="Add a player" aria-label="Player name" ${full ? 'disabled' : ''}><button class="btn" type="submit" ${full ? 'disabled' : ''}>${icon('plus')}Add</button></form>` : ''}
      <div class="tr-lineup">${lineup}</div>
      <div class="tr-chips">
        <button class="chip" type="button" data-action="tr-punct" aria-pressed="${st.punct}">Punctuation</button>
        <button class="chip" type="button" data-action="tr-sound" aria-pressed="${S.settings().sound}">${icon('volume')}Sound</button>
      </div>
      <button class="btn primary lg" type="button" data-action="tr-start" ${canStart ? '' : 'disabled'}>${icon('keyboard')}${multi() ? 'Start the race' : ghostMode ? 'Race' : 'Start'}</button>
      <p class="hint">${multi() ? `Same device · 2–${MAX_LOCAL_PLAYERS} players take turns` : ghostMode ? (canStart ? 'Enter skips one word' : 'Pick a pacer or set a best in Classic') : b ? `Best for ${st.secs / 60} min: ${b.wpm} wpm` : 'Type the words; Space moves on'}</p>
      ${multi() ? '' : historyList()}
    </div>`;
  }

  function ready(): string {
    const r = st.racers[st.turn]!, prev = st.turn > 0 ? st.racers[st.turn - 1]! : null;
    return `<div class="tr-ready">
      ${prev ? `<p class="tr-prev"><b>${esc(prev.name)}</b> ${prev.wpm} wpm · ${prev.acc}%</p>` : ''}
      <span class="critter idle tr-ready-character">${critterSvg(r.critter)}</span>
      <h2>Pass to ${esc(r.name)}</h2>
      <p class="muted">${st.secs / 60} min · player ${st.turn + 1} of ${st.racers.length}</p>
      <div class="tr-actions">
      <button class="btn primary lg" type="button" data-action="tr-go">${icon('keyboard')}Start</button>
      <button class="btn" type="button" data-action="tr-setup">Setup</button></div>
    </div>`;
  }

  function track(): string {
    return `<div class="tr-track" id="tr-track">${st.racers.map((r, i) => `<div class="tr-lane ${r.kind} ${multi() && i > st.turn && !r.played ? 'waiting' : ''}">
      <span class="tr-name truncate" title="${esc(r.name)}">${esc(r.kind === 'pacer' ? `${r.wpm} wpm` : r.name)}</span>
      <span class="tr-road"><span class="critter ${r.kind === 'ghost' ? 'ghosty' : ''}" id="tr-cr-${i}">${critterSvg(r.critter)}</span><span class="tr-flag" aria-hidden="true"></span></span></div>`).join('')}</div>`;
  }

  function run(): string {
    const t = st.test!, typist = st.racers[typistIndex()]!, racing = st.racers.length > 1;
    return `${racing ? track() : ''}
      <div class="tr-stats">
        <span class="tr-stat"><b class="num" id="tr-time">${fmt(st.secs * 1000)}</b><small>left</small></span>
        <span class="tr-stat"><b class="num" id="tr-wpm">0</b><small>wpm</small></span>
        <span class="tr-stat"><b class="num" id="tr-acc">100</b><small>% acc</small></span>
        <span class="tr-stat"><b class="num" id="tr-err">0</b><small>errors</small></span>
        ${racing ? '<span class="tr-stat"><b class="num" id="tr-rank">1</b><small>place</small></span>' : `<span class="tr-stat tr-combo" id="tr-combo-box"><b class="num" id="tr-combo">0</b><small>combo</small></span>`}
      </div>
      ${pad.html(`${typist.name}, type the words shown.${ghostMode ? ' Enter dashes past one word.' : ''}`)}
      <div class="tr-tools">
        ${ghostMode ? `<button class="btn sm" type="button" data-action="tr-dash" id="tr-dash" ${t.dashUsed ? 'disabled' : ''}>${icon('wind')}Dash</button>` : ''}
        <button class="btn sm ghost" type="button" data-action="tr-sound" aria-pressed="${S.settings().sound}">${icon('volume')}${S.settings().sound ? 'Sound on' : 'Sound off'}</button>
        <button class="btn sm ghost" type="button" data-action="tr-restart">${icon('refresh')}Restart</button>
      </div>`;
  }

  function chart(samples: number[]): string {
    const step = Math.max(5, Math.round(st.secs / 12)), series = T.wpmSeries(samples, step);
    if (!series.length) return '';
    const W = 300, H = 96, top = 18, gap = 2, bw = (W - gap * (series.length - 1)) / series.length, max = Math.max(10, ...series);
    const peak = series.indexOf(Math.max(...series));
    const bars = series.map((v, i) => {
      const hgt = Math.max(2, ((H - top) * v) / max), x = i * (bw + gap), y = H - hgt, r = Math.min(4, bw / 2, hgt);
      const label = `${fmt(i * step * 1000)}–${fmt((i + 1) * step * 1000)}: ${v} wpm`;
      return `<g class="tr-bar" data-tip="${esc(label)}"><rect x="${x.toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H}" fill="transparent"/><path d="M${x.toFixed(1)} ${H}V${(y + r).toFixed(1)}q0-${r} ${r}-${r}h${(bw - 2 * r).toFixed(1)}q${r} 0 ${r} ${r}V${H}Z" fill="var(--accent)"><title>${esc(label)}</title></path></g>`;
    }).join('');
    const px = peak * (bw + gap) + bw / 2, py = H - Math.max(2, ((H - top) * series[peak]!) / max) - 5;
    return `<figure class="tr-chart"><figcaption>Speed over time</figcaption>
      <svg viewBox="0 0 ${W} ${H + 16}" role="img" aria-label="Words per minute in ${step}-second windows">${bars}
        <line x1="0" x2="${W}" y1="${H + .25}" y2="${H + .25}" stroke="var(--viz-axis)" stroke-width=".5"/>
        <text x="${px.toFixed(1)}" y="${py.toFixed(1)}" text-anchor="middle" class="tr-peak">${series[peak]}</text>
        <text x="0" y="${H + 13}" class="tr-axis">0:00</text><text x="${W}" y="${H + 13}" text-anchor="end" class="tr-axis">${fmt(st.secs * 1000)}</text></svg>
      <ul class="sr-only">${series.map((v, i) => `<li>${fmt(i * step * 1000)} to ${fmt((i + 1) * step * 1000)}: ${v} words per minute</li>`).join('')}</ul></figure>`;
  }

  function results(): string {
    if (!multi()) {
      const f = st.final!, you = st.racers[0]!, b = best();
      const mood: Mood = f.accuracy < 80 ? 'oops' : f.wpm >= 60 ? 'cheer' : f.wpm >= 30 ? 'happy' : 'think';
      const place = [...st.racers].sort((a, c) => (c.samples.at(-1) ?? 0) - (a.samples.at(-1) ?? 0)).indexOf(you) + 1;
      const avg = T.recentAverage(S.typingHistory().slice(1), runMode());
      const beaten = st.racers.filter(r => r.kind !== 'you' && (r.samples.at(-1) ?? 0) < (you.samples.at(-1) ?? 0)).map(r => r.name);
      return `<div class="tr-results" tabindex="-1" data-autofocus aria-label="Results">${mascot(mood, { size: 72 })}
        <div class="tr-big"><b class="num">${f.wpm}</b><span>wpm</span></div>
        <div class="tr-badges">${st.pb ? '<span class="pill good">New personal best</span>' : b ? `<span class="pill">Best ${b.wpm} wpm</span>` : ''}
          ${avg !== null ? `<span class="pill ${f.wpm >= avg ? 'good' : ''}">${f.wpm >= avg ? '+' : ''}${f.wpm - avg} vs recent</span>` : ''}
          ${st.racers.length > 1 ? `<span class="pill ${place === 1 ? 'good' : ''}">${place === 1 ? 'You won the race' : `Finished #${place}`}</span>` : ''}</div>
        ${ghostMode && beaten.length ? `<p class="muted small">Beat ${esc(beaten.join(', '))}</p>` : ''}
        <dl class="tr-facts"><div><dt>Accuracy</dt><dd>${f.accuracy}%</dd></div><div><dt>Raw</dt><dd>${f.raw}</dd></div><div><dt>Words</dt><dd>${f.correctWords}</dd></div><div><dt>Errors</dt><dd>${f.errors}</dd></div><div><dt>Best combo</dt><dd>${f.bestCombo}</dd></div><div><dt>Characters</dt><dd>${f.chars}</dd></div></dl>
        ${chart(you.samples)}
        <div class="tr-actions"><button class="btn primary" type="button" data-action="tr-start">${icon('refresh')}Again</button><button class="btn" type="button" data-action="tr-setup">Change</button></div>
        ${historyList()}</div>`;
    }
    const ranked = [...st.racers].sort((a, b) => b.wpm - a.wpm || b.acc - a.acc);
    return `<div class="tr-results" tabindex="-1" data-autofocus aria-label="Results">
      <div class="podium tr-podium">${ranked.slice(0, 3).map((r, k) => `<div class="step p${k + 1}"><span class="critter ${k === 0 ? 'cheer' : 'idle'}">${critterSvg(r.critter)}</span><strong>${esc(r.name)}</strong><div class="block">${k + 1}</div></div>`).join('')}</div>
      <div class="tr-table">${ranked.map((r, k) => `<div class="tr-trow"><span class="tr-place">${k + 1}</span><span class="critter idle sm">${critterSvg(r.critter)}</span><span class="grow truncate">${esc(r.name)}</span><b class="num">${r.wpm}</b><small>wpm</small><span class="muted num">${r.acc}%</span><span class="muted num">${r.errors} err</span></div>`).join('')}</div>
      ${track()}
      <div class="tr-actions"><button class="btn primary" type="button" data-action="tr-replay">${icon('play')}Replay race</button><button class="btn" type="button" data-action="tr-again">${icon('refresh')}Again</button><button class="btn" type="button" data-action="tr-setup">Players</button></div></div>`;
  }

  function render(): string {
    const scope = h.scope();
    if (st.scope !== scope) {
      stop();
      st.scope = scope;
      st.phase = 'setup';
      st.players = [];
    }
    const body = st.phase === 'setup' ? setup() : st.phase === 'ready' ? ready() : st.phase === 'run' && st.test ? run() : st.phase === 'results' && (st.final || multi()) ? results() : setup();
    return `<div class="tr ${st.phase}">${body}</div>`;
  }

  /* ---------------------------------------------------------------- */
  /* Race flow                                                         */
  /* ---------------------------------------------------------------- */

  function buildRacers() {
    if (multi()) { st.racers = st.players.map(p => ({ ...p, kind: 'player', samples: [], wpm: 0, acc: 100, errors: 0, played: false })); return; }
    const b = best();
    st.racers = [{ name: 'You', critter: st.me, kind: 'you', samples: [], wpm: 0, acc: 100, errors: 0, played: false }];
    if (!ghostMode) return;
    if (b && st.ghost) st.racers.push({ name: 'Best', critter: st.me, kind: 'ghost', samples: b.samples, wpm: b.wpm, acc: b.accuracy, errors: 0, played: true });
    for (const p of [...st.pacers].sort((a, c) => a - c)) st.racers.push({ name: `Pacer ${p}`, critter: PACER_CRITTERS[PACERS.indexOf(p as 40)] ?? 'penguin', kind: 'pacer', samples: T.pacerSamples(p, st.secs), wpm: p, acc: 100, errors: 0, played: true });
  }

  function begin() {
    stopLoop();
    st.test = T.createTest(st.secs * 1000, undefined, { punctuation: st.punct, difficulty: st.diff });
    st.phase = 'run'; st.start = 0; st.counting = true; st.lastSec = -1; st.final = null; st.pb = false;
    st.prog = st.racers.map(() => 0); st.moved = st.racers.map(() => 0);
    document.body.classList.add('typing-focus');
    bus.refresh();
    pad.focus();
    st.timers.push(...countdown(() => {
      st.counting = false;
      st.start = performance.now();
      pad.focus();
      loop(performance.now());
    }, reducedMotion()));
  }

  function finish() {
    if (st.phase !== 'run' || !st.test) return;
    const t = st.test, i = typistIndex(), r = st.racers[i]!;
    stopLoop();
    T.sample(t, t.durationMs);
    const f = T.stats(t, t.durationMs);
    Object.assign(r, { samples: t.samples, wpm: f.wpm, acc: f.accuracy, errors: f.errors, played: true });
    pad.blur();
    document.body.classList.remove('typing-focus');
    if (!multi()) {
      st.final = f;
      const place = st.racers.length > 1 ? [...st.racers].sort((a, c) => (c.samples.at(-1) ?? 0) - (a.samples.at(-1) ?? 0)).indexOf(r) + 1 : undefined;
      S.recordTypingRun({ mode: runMode(), secs: st.secs, wpm: f.wpm, accuracy: f.accuracy, errors: f.errors, at: Date.now(), ...(place ? { place } : {}) });
      st.pb = f.wpm > 0 && S.setTypingBest(st.secs, { wpm: f.wpm, accuracy: f.accuracy, samples: t.samples, at: Date.now() });
      h.onFinish(`⌨️ ${f.wpm} wpm · ${st.secs / 60} min${ghostMode ? ' ghost race' : ''}`);
      st.phase = 'results';
      sound.win();
      if (st.pb || place === 1) confetti();
    } else if (st.turn + 1 < st.racers.length) {
      st.turn++;
      st.phase = 'ready';
      sound.pop();
    } else {
      st.phase = 'results';
      const w = [...st.racers].sort((a, b) => b.wpm - a.wpm)[0]!;
      h.onFinish(`⌨️ ${w.name} won the typing race (${w.wpm} wpm)`);
      sound.win(); confetti();
    }
    bus.refresh();
  }

  function comboFx(combo: number) {
    const box = $('#tr-combo-box'), n = $('#tr-combo');
    if (n) n.textContent = String(combo);
    if (!box) return;
    box.classList.remove('hit', 'broke'); void box.offsetWidth;
    if (combo && combo % 10 === 0) { box.classList.add('hit'); sound.combo(); }
    else if (!combo) box.classList.add('broke');
  }

  function useDash() {
    const t = st.test;
    if (!t || st.counting || !st.start || !ghostMode || !T.dash(t)) return;
    pad.markDash();
    $('#tr-dash')?.setAttribute('disabled', '');
    sound.dash();
    const me = els.critters[typistIndex()];
    me?.classList.add('dash');
    st.timers.push(window.setTimeout(() => me?.classList.remove('dash'), 700));
    pad.focus();
  }

  /* ---------------------------------------------------------------- */
  /* Animation loop: timer, live stats, racers                         */
  /* ---------------------------------------------------------------- */

  function moveRacers(elapsed: number, live: number | null) {
    const g = goal();
    st.racers.forEach((r, i) => {
      const cr = els.critters[i], road = els.roads[i];
      const p = i === live ? T.progress(st.test!) : r.played || r.kind !== 'player' ? T.progressAt(r.samples, elapsed) : 0;
      const prev = st.prog[i] ?? 0;
      st.prog[i] = p;
      if (p > prev + 0.01) st.moved[i] = performance.now();
      if (!cr || !road) return;
      const span = els.spans?.get(i) ?? 0;
      cr.style.transform = `translateX(${Math.round(Math.min(1, p / g) * span)}px)`;
      cr.classList.toggle('run', performance.now() - st.moved[i]! < 450);
    });
    if (els.rank && live !== null) {
      const mine = st.prog[live]!, rank = 1 + st.racers.filter((r, i) => i !== live && (r.played || r.kind !== 'player') && st.prog[i]! > mine).length;
      if (els.rank.textContent !== String(rank)) els.rank.textContent = String(rank);
    }
  }

  function loop(now: number) {
    const t = st.test;
    if (!t || st.phase !== 'run') return;
    const elapsed = now - st.start;
    T.sample(t, elapsed);
    const sec = Math.floor(elapsed / 1000);
    if (sec !== st.lastSec) {
      st.lastSec = sec;
      const time = $('#tr-time');
      if (time) time.textContent = fmt(t.durationMs - elapsed);
      if (t.durationMs - elapsed <= 10000) $('#tr-text')?.closest('.tr')?.classList.add('final');
    }
    if (now - st.lastStat > 250) {
      st.lastStat = now;
      const f = T.stats(t, elapsed);
      const w = $('#tr-wpm'), a = $('#tr-acc'), e = $('#tr-err');
      if (w) w.textContent = String(f.wpm);
      if (a) a.textContent = String(f.accuracy);
      if (e) e.textContent = String(f.errors);
    }
    pad.tick(now);
    moveRacers(elapsed, typistIndex());
    if (elapsed >= t.durationMs) return finish();
    st.raf = requestAnimationFrame(loop);
  }

  function replay() {
    stopLoop();
    const dur = reducedMotion() ? 1 : 7000, total = st.secs * 1000, t0 = performance.now();
    st.prog = st.racers.map(() => 0); st.moved = st.racers.map(() => 0);
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      moveRacers(k * total, null);
      if (k < 1) st.raf = requestAnimationFrame(step);
      else { els.critters.forEach(c => c.classList.remove('run')); sound.win(); }
    };
    st.raf = requestAnimationFrame(step);
  }

  function mount(root: ParentNode) {
    els.roads = $$<HTMLElement>('.tr-road', root as HTMLElement);
    els.critters = $$<HTMLElement>('.tr-road .critter', root as HTMLElement);
    els.rank = root.querySelector<HTMLElement>('#tr-rank');
    els.spans?.disconnect();
    els.spans = els.roads.length ? trackSpans(els.roads, els.critters, 18) : null;
    $$<HTMLSelectElement>('[data-tr-character]', root as HTMLElement).forEach(select => {
      select.addEventListener('change', () => {
        const player = st.players[Number(select.dataset.trCharacter)], critter = select.value as Critter;
        if (!player || !CRITTERS.includes(critter)) return;
        player.critter = critter;
        const avatar = select.closest('.tr-player')?.querySelector('.critter');
        if (avatar) avatar.innerHTML = critterSvg(critter);
      });
    });
    if (st.phase === 'run' && st.test) {
      document.body.classList.add('typing-focus');
      pad.mount(root);
      if (st.start) { $('#tr-count')?.classList.add('gone'); $('#tr-text')?.classList.add('live'); }
      requestAnimationFrame(() => { if (st.start && !st.raf && st.phase === 'run') loop(performance.now()); });
    } else if (st.phase === 'results' && multi()) {
      moveRacers(st.secs * 1000, null);
      els.critters.forEach(c => c.classList.remove('run'));
    }
    root.querySelector('.tr-chart svg')?.addEventListener('pointermove', e => {
      const g = (e.target as Element).closest<SVGGElement>('.tr-bar');
      if (g) showTooltip(`<strong>${esc(g.dataset.tip ?? '')}</strong>`, (e as PointerEvent).clientX, (e as PointerEvent).clientY); else hideTooltip();
    });
    root.querySelector('.tr-chart svg')?.addEventListener('pointerleave', hideTooltip);
  }

  const actions: Record<string, (el: HTMLElement) => void> = {
    'tr-mode': el => { if (ghostMode) return; st.mode = el.dataset.v === 'multi' ? 'multi' : 'solo'; bus.refresh(); },
    'tr-time': el => { const v = Number(el.dataset.v); if ((T.DURATIONS as readonly number[]).includes(v)) { st.secs = v as T.Duration; bus.refresh(); } },
    'tr-diff': el => { const v = el.dataset.v as T.Difficulty; if (T.DIFFICULTIES.some(([d]) => d === v)) { st.diff = v; bus.refresh(); } },
    'tr-pacer': el => {
      const v = Number(el.dataset.v);
      if (!(PACERS as readonly number[]).includes(v)) return;
      st.pacers = st.pacers.includes(v) ? st.pacers.filter(p => p !== v) : [...st.pacers, v];
      bus.refresh();
    },
    'tr-punct': () => { st.punct = !st.punct; bus.refresh(); },
    'tr-ghost': () => { st.ghost = !st.ghost; bus.refresh(); },
    'tr-sound': el => { toggleSound(el); if (st.phase === 'run') pad.focus(); },
    'tr-critter': () => { st.me = CRITTERS[(CRITTERS.indexOf(st.me) + 1) % CRITTERS.length]!; bus.refresh(); },
    'tr-remove': el => { st.players.splice(Number(el.dataset.i), 1); bus.refresh(); },
    'tr-add': form => {
      const inp = form.querySelector<HTMLInputElement>('#tr-name')!, name = inp.value.trim().slice(0, 20);
      if (!name || st.players.length >= MAX_LOCAL_PLAYERS) return;
      const used = new Set(st.players.map(p => p.critter));
      st.players.push({ name, critter: CRITTERS.find(c => !used.has(c)) ?? 'chick' });
      bus.refresh();
      $<HTMLInputElement>('#tr-name')?.focus();
    },
    'tr-start': () => { buildRacers(); st.turn = 0; if (multi()) { st.phase = 'ready'; bus.refresh(); } else begin(); },
    'tr-again': () => { buildRacers(); st.turn = 0; st.phase = 'ready'; bus.refresh(); },
    'tr-go': () => begin(),
    'tr-setup': () => { stop(); st.phase = 'setup'; bus.refresh(); },
    'tr-restart': () => { if (!multi()) buildRacers(); begin(); },
    'tr-dash': () => useDash(),
    'tr-focus': () => pad.focus(),
    'tr-replay': () => replay(),
  };

  return { render, mount, stop, busy, actions, focus: () => pad.focus() };
}
