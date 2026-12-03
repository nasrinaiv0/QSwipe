/**
 * Typing Racer: drive a car by typing, against up to 11 CPU drivers (2–12 cars). Speed builds with correct words,
 * a wrong word stalls the car, clean words charge nitro (Enter), and the one-time dash (Shift+Enter) skips a word.
 * Live positions, a countdown, a finish line and a podium. Rules live in core/typing-racer.ts.
 */
import { bus } from '../bus';
import { cfg } from '../core/catalog';
import { rollIndex, shuffled } from '../core/games';
import * as T from '../core/typing';
import * as R from '../core/typing-racer';
import * as S from '../state/store';
import { carSvg } from '../ui/game-art';
import { trackSpans, type TrackSpans } from '../ui/track-span';
import { $, confetti, esc, haptic, icon, reducedMotion, sound } from '../ui/kit';
import { countdown, createPad, fmtClock } from '../ui/typing-pad';

type Phase = 'setup' | 'run' | 'results';
const LENGTHS: [number, string][] = [[20, 'Short'], [30, 'Medium'], [50, 'Long']];
/** After the last rival crosses the line you get this long to finish before the race closes as a DNF. */
const OTHERS_GRACE_MS = 20_000;
const CPU_NAMES = ['Ace', 'Blitz', 'Comet', 'Dash', 'Echo', 'Flash', 'Gus', 'Hex', 'Iris', 'Jet', 'Koda', 'Lux'];
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
const fmtTime = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

export function createRacer(h: { scope(): string; onFinish(text: string): void }) {
  const st = {
    phase: 'setup' as Phase, foes: 5, diff: 'normal' as T.Difficulty, words: cfg<number>('racer', 'words', 30),
    model: 'coupe' as R.CarModel, color: R.CAR_COLORS[0]!, track: 'city' as R.Track,
    race: null as R.Race | null, test: null as T.TypingTest | null, start: 0, last: 0, raf: 0, timers: [] as number[],
    counting: false, scope: '', final: null as T.TypingStats | null, doneAt: 0, othersAt: 0, rank: 0, reach: 0,
  };
  const els = { cars: [] as HTMLElement[], lane: 0, spans: null as TrackSpans | null };
  const me = () => st.race?.cars[0];
  const clock = () => (st.start ? performance.now() - st.start : 0);
  const stopLoop = () => { cancelAnimationFrame(st.raf); st.raf = 0; st.timers.forEach(clearTimeout); st.timers = []; };
  const stop = () => { stopLoop(); els.spans?.disconnect(); els.spans = null; document.body.classList.remove('typing-focus'); if (st.phase === 'run') st.phase = 'setup'; };
  const busy = () => st.phase === 'run';

  const pad = createPad({
    test: () => st.test,
    live: () => st.phase === 'run' && !st.counting && !!st.start && me()?.finish === null,
    strict: true,
    onEvents: events => {
      const r = st.race, car = me();
      if (!r || !car) return;
      const at = clock();
      for (const e of events) {
        // Only new ground counts: backspacing and retyping a letter never moves the car twice.
        if (e.type === 'char' && e.ok && !e.extra && e.index >= st.reach) { R.typeChar(r, car.id, at); st.reach = e.index + 1; }
        else if (e.type === 'word') {
          st.reach = 0;
          R.finishWord(r, car.id, { ok: e.ok, clean: e.ok && e.clean > 0, at });
          if (!e.ok) { pulse(els.cars[0], 'skid'); haptic(20); }
        }
      }
      hud();
      if (car.finish !== null) crossLine();
    },
    onEnter: shift => (shift ? dash() : nitro()),
  });

  /* ---------------------------------------------------------------- */
  /* Markup                                                            */
  /* ---------------------------------------------------------------- */

  const seg = (action: string, items: readonly (readonly [string | number, string])[], cur: string | number, label: string) =>
    `<div class="seg" role="group" aria-label="${label}">${items.map(([v, l]) => `<button type="button" data-action="${action}" data-v="${v}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;

  function setup(): string {
    const total = st.foes + 1, wins = S.gameBest('racer-wins');
    return `<div class="rc-setup">
      <div class="rc-garage" data-track="${st.track}"><span class="rc-garage-car">${carSvg(st.model, st.color)}</span></div>
      <div class="rc-models" role="radiogroup" aria-label="Car">${R.CAR_MODELS.map(([m, l]) => `<button class="rc-model" type="button" role="radio" data-action="rc-model" data-v="${m}" aria-checked="${st.model === m}">${carSvg(m, st.color)}<span>${l}</span></button>`).join('')}</div>
      <div class="rc-colors" role="radiogroup" aria-label="Paint">${R.CAR_COLORS.map((c, i) => `<button class="rc-swatch" type="button" role="radio" data-action="rc-color" data-v="${i}" aria-checked="${st.color === c}" aria-label="Paint ${i + 1}" style="--sw:${c}"></button>`).join('')}</div>
      <div class="tf-row"><span class="label">Cars</span><div class="stepper" role="group" aria-label="Number of cars">
        <button class="icon-btn" type="button" data-action="rc-foes" data-v="-1" aria-label="Fewer cars" ${total <= 2 ? 'disabled' : ''}>${icon('minus')}</button>
        <b class="num" aria-live="polite">${total}</b>
        <button class="icon-btn" type="button" data-action="rc-foes" data-v="1" aria-label="More cars" ${total >= R.MAX_CARS ? 'disabled' : ''}>${icon('plus')}</button></div></div>
      ${seg('rc-diff', T.DIFFICULTIES, st.diff, 'Difficulty')}
      <details class="tf-more" data-keep="racer-more"><summary>${icon('settings')}Track & length</summary>
        <div class="tf-row"><span class="label">Length</span>${seg('rc-len', LENGTHS, st.words, 'Race length')}</div>
        <div class="tf-arenas" role="radiogroup" aria-label="Track">${R.TRACKS.map(([t, l]) => `<button class="tf-arena-pick" type="button" role="radio" data-action="rc-track" data-v="${t}" data-track="${t}" aria-checked="${st.track === t}"><span>${l}</span></button>`).join('')}</div>
      </details>
      <button class="btn primary lg" type="button" data-action="rc-start">${icon('flag')}Race</button>
      <p class="hint">Accuracy builds speed · clean words charge nitro (Enter) · Shift+Enter dashes once${wins ? ` · ${wins} wins` : ''}</p>
    </div>`;
  }

  function trackHtml(): string {
    const r = st.race!;
    return `<section class="rc-track" data-track="${st.track}" data-size="${r.cars.length}" aria-label="Race track">
      <div class="rc-lanes">${r.cars.map((c, i) => `<div class="rc-lane ${i === 0 ? 'me' : ''}"><span class="rc-lane-name truncate">${esc(c.name)}</span>
        <span class="rc-road"><span class="rc-car" id="rc-car-${i}">${carSvg(c.model, c.color)}</span><span class="rc-finish" aria-hidden="true"></span></span>
        <b class="rc-pos num" id="rc-pos-${i}"></b></div>`).join('')}</div>
    </section>`;
  }

  function run(): string {
    const car = me()!;
    return `${trackHtml()}
      <div class="rc-hud">
        <span class="tr-stat"><b class="num" id="rc-place">1/${st.race!.cars.length}</b><small>place</small></span>
        <span class="tr-stat"><b class="num" id="rc-wpm">0</b><small>wpm</small></span>
        <span class="tr-stat"><b class="num" id="rc-time">0:00</b><small>time</small></span>
        <span class="rc-gauge" title="Speed"><small>Speed</small><span class="rc-bar"><span id="rc-speed"></span></span></span>
        <span class="rc-gauge" title="Nitro"><small>Nitro</small><span class="rc-bar nitro"><span id="rc-nitro"></span></span></span>
      </div>
      ${pad.html('Type the words to drive. Enter fires nitro, Shift+Enter dashes past a word.')}
      <div class="tr-tools">
        <button class="btn sm" type="button" data-action="rc-nitro" id="rc-nitro-btn" ${car.nitro < 100 ? 'disabled' : ''}>${icon('flame')}Nitro</button>
        <button class="btn sm" type="button" data-action="rc-dash" id="rc-dash-btn" ${car.dashUsed ? 'disabled' : ''}>${icon('wind')}Dash</button>
        <button class="btn sm ghost" type="button" data-action="tr-sound" aria-pressed="${S.settings().sound}">${icon('volume')}${S.settings().sound ? 'Sound on' : 'Sound off'}</button>
        <button class="btn sm ghost" type="button" data-action="rc-quit">Leave</button>
      </div>`;
  }

  function results(): string {
    const r = st.race!, order = R.ranking(r), mine = order.findIndex(c => c.id === 'c0') + 1, s = st.final;
    return `<div class="rc-results" tabindex="-1" data-autofocus aria-label="Results">
      <div class="podium tr-podium">${order.slice(0, 3).map((c, k) => `<div class="step p${k + 1}"><span class="rc-podium-car">${carSvg(c.model, c.color)}</span><strong class="truncate">${esc(c.name)}</strong><div class="block">${k + 1}</div></div>`).join('')}</div>
      <h2>${mine === 1 ? 'You win!' : `You finished ${ordinal(mine)}`}</h2>
      ${s ? `<dl class="tr-facts"><div><dt>WPM</dt><dd>${s.wpm}</dd></div><div><dt>Accuracy</dt><dd>${s.accuracy}%</dd></div><div><dt>Time</dt><dd>${me()!.finish !== null ? fmtTime(me()!.finish!) : 'DNF'}</dd></div><div><dt>Errors</dt><dd>${s.errors}</dd></div><div><dt>Best combo</dt><dd>${s.bestCombo}</dd></div><div><dt>Words</dt><dd>${s.correctWords}</dd></div></dl>` : ''}
      <div class="tr-table">${order.map((c, k) => `<div class="tr-trow ${c.id === 'c0' ? 'me' : ''}"><span class="tr-place">${k + 1}</span><span class="rc-mini">${carSvg(c.model, c.color)}</span><span class="grow truncate">${esc(c.name)}</span><b class="num">${c.finish !== null ? fmtTime(c.finish) : `${Math.round((100 * c.distance) / r.length)}%`}</b></div>`).join('')}</div>
      <div class="tr-actions"><button class="btn primary" type="button" data-action="rc-start">${icon('refresh')}Race again</button><button class="btn" type="button" data-action="rc-setup">Garage</button></div>
    </div>`;
  }

  function render(): string {
    const scope = h.scope();
    if (st.scope !== scope) { stop(); st.scope = scope; st.phase = 'setup'; st.race = null; }
    const body = st.phase === 'setup' || !st.race ? setup() : st.phase === 'results' ? results() : run();
    return `<div class="tr racer-game ${st.phase}">${body}</div>`;
  }

  /* ---------------------------------------------------------------- */
  /* Race flow                                                         */
  /* ---------------------------------------------------------------- */

  function begin() {
    stopLoop();
    const names = shuffled(CPU_NAMES), colors = shuffled(R.CAR_COLORS.filter(c => c !== st.color)), models = R.CAR_MODELS.map(([m]) => m);
    const specs: R.CarSpec[] = [{ name: 'You', color: st.color, model: st.model, cpu: 0 }];
    for (let i = 0; i < st.foes; i++) specs.push({ name: names[i]!, color: colors[i % colors.length]!, model: models[rollIndex(models.length)]!, cpu: R.cpuSpeed(st.diff, rollIndex) });
    st.race = R.createRace(specs, st.words);
    st.test = T.createTest(30 * 60 * 1000, undefined, { difficulty: st.diff });
    st.phase = 'run'; st.counting = true; st.start = 0; st.final = null; st.doneAt = 0; st.othersAt = 0; st.rank = 0; st.reach = 0;
    document.body.classList.add('typing-focus');
    bus.refresh();
    pad.focus();
    st.timers.push(...countdown(() => {
      st.counting = false;
      st.start = performance.now(); st.last = st.start;
      pad.focus();
      loop(performance.now());
    }, reducedMotion()));
  }

  function crossLine() {
    if (st.doneAt) return;
    st.doneAt = performance.now();
    const place = R.place(st.race!, 'c0');
    pulse(els.cars[0], 'win');
    sound[place === 1 ? 'win' : 'combo']();
    if (place === 1) confetti();
    pad.blur();
  }

  function finish() {
    const r = st.race!, car = me()!;
    stopLoop();
    r.over = true;
    const elapsed = car.finish ?? clock();
    st.final = st.test ? T.stats(st.test, Math.max(1000, elapsed)) : null;
    st.phase = 'results';
    document.body.classList.remove('typing-focus');
    const place = R.place(r, 'c0');
    if (st.final) S.recordTypingRun({ mode: 'racer', secs: Math.round(elapsed / 1000), wpm: st.final.wpm, accuracy: st.final.accuracy, errors: st.final.errors, at: Date.now(), place });
    if (place === 1) S.addGameStat('racer-wins');
    h.onFinish(`🏁 ${place === 1 ? 'Won' : `Finished ${ordinal(place)} in`} a typing race`);
    bus.refresh();
  }

  function nitro() {
    const r = st.race, car = me();
    if (!r || !car || st.counting || !st.start || !R.useNitro(r, car.id, clock())) return;
    sound.dash(); haptic(20);
    pulse(els.cars[0], 'boost');
    hud();
    pad.focus();
  }

  function dash() {
    const r = st.race, car = me(), t = st.test;
    if (!r || !car || !t || st.counting || !st.start || car.dashUsed) return;
    const chars = T.target(t).length;
    if (!T.dash(t) || !R.useDash(r, car.id, chars, clock())) return;
    st.reach = 0;
    pad.markDash();
    sound.dash();
    pulse(els.cars[0], 'boost');
    hud();
    if (car.finish !== null) crossLine();
    pad.focus();
  }

  /* ---------------------------------------------------------------- */
  /* Animation                                                         */
  /* ---------------------------------------------------------------- */

  function pulse(el: Element | null | undefined, cls: string) { if (!el) return; el.classList.remove(cls); void (el as HTMLElement).offsetWidth; el.classList.add(cls); }

  function hud() {
    const r = st.race, car = me();
    if (!r || !car) return;
    const at = clock();
    const sp = $('#rc-speed'); if (sp) sp.style.transform = `scaleX(${(car.momentum - 1) / (R.MOMENTUM_MAX - 1) * 0.8 + (R.stalled(car, at) ? 0 : 0.2)})`;
    const ni = $('#rc-nitro'); if (ni) { ni.style.transform = `scaleX(${R.boosted(car, at) ? (car.boostUntil - at) / R.NITRO_MS : car.nitro / 100})`; ni.parentElement!.classList.toggle('full', car.nitro >= 100 || R.boosted(car, at)); }
    const nb = $<HTMLButtonElement>('#rc-nitro-btn'); if (nb) nb.disabled = car.nitro < 100 || car.finish !== null;
    const db = $<HTMLButtonElement>('#rc-dash-btn'); if (db) db.disabled = car.dashUsed || car.finish !== null;
  }

  function draw() {
    const r = st.race!, at = clock(), order = R.ranking(r);
    r.cars.forEach((c, i) => {
      const el = els.cars[i];
      if (!el) return;
      const span = els.spans?.get(i) ?? 0;
      el.style.transform = `translateX(${(Math.min(1, c.distance / r.length) * span).toFixed(1)}px)`;
      el.classList.toggle('moving', c.finish === null && c.distance > 0 && !R.stalled(c, at));
      el.classList.toggle('boosting', R.boosted(c, at));
      el.classList.toggle('stalled', R.stalled(c, at));
      const pos = document.getElementById(`rc-pos-${i}`), label = String(order.indexOf(c) + 1);
      if (pos && pos.textContent !== label) pos.textContent = label;
    });
    const place = R.place(r, 'c0'), p = $('#rc-place'), label = `${place}/${r.cars.length}`;
    if (p && p.textContent !== label) { p.textContent = label; if (place < st.rank) pulse(p, 'up'); st.rank = place; }
  }

  function loop(now: number) {
    const r = st.race, t = st.test;
    if (!r || !t || st.phase !== 'run') return;
    const at = now - st.start, dt = Math.min(250, now - st.last);
    st.last = now;
    R.tickCpu(r, at, dt, rollIndex);
    draw();
    hud();
    pad.tick(now);
    if (Math.floor(at / 250) !== Math.floor((at - dt) / 250)) {
      const w = $('#rc-wpm'); if (w && me()!.finish === null) w.textContent = String(T.stats(t, at).wpm);
      const c = $('#rc-time'); if (c && me()!.finish === null) c.textContent = fmtClock(at).replace(/^0:/, '0:');
    }
    // The race ends when everyone is across, a few seconds after you finish, or once every rival has finished and you
    // have had OTHERS_GRACE_MS more to reach the line (a DNF), so an abandoned race never runs forever.
    if (!st.othersAt && r.cars.every(c => c.id === 'c0' || c.finish !== null)) st.othersAt = now;
    if (r.over || (st.doneAt && now - st.doneAt > (reducedMotion() ? 600 : 2600)) || (st.othersAt && !st.doneAt && now - st.othersAt > OTHERS_GRACE_MS)) return finish();
    st.raf = requestAnimationFrame(loop);
  }

  function mount(root: ParentNode) {
    els.cars = [...root.querySelectorAll<HTMLElement>('.rc-car')];
    els.spans?.disconnect();
    els.spans = els.cars.length ? trackSpans(els.cars.map(c => c.parentElement!), els.cars, 6) : null;
    if (st.phase === 'run' && st.test) {
      document.body.classList.add('typing-focus');
      pad.mount(root);
      if (st.start) { $('#tr-count')?.classList.add('gone'); $('#tr-text')?.classList.add('live'); }
      requestAnimationFrame(() => { if (st.race) draw(); if (st.start && !st.raf && st.phase === 'run') { st.last = performance.now(); loop(performance.now()); } });
    }
  }

  const actions: Record<string, (el: HTMLElement) => void> = {
    'rc-model': el => { if (R.CAR_MODELS.some(([m]) => m === el.dataset.v)) { st.model = el.dataset.v as R.CarModel; bus.refresh(); } },
    'rc-color': el => { const c = R.CAR_COLORS[Number(el.dataset.v)]; if (c) { st.color = c; bus.refresh(); } },
    'rc-foes': el => { st.foes = Math.max(1, Math.min(R.MAX_CARS - 1, st.foes + Number(el.dataset.v))); bus.refresh(); },
    'rc-diff': el => { const v = el.dataset.v as T.Difficulty; if (T.DIFFICULTIES.some(([d]) => d === v)) { st.diff = v; bus.refresh(); } },
    'rc-len': el => { const v = Number(el.dataset.v); if (LENGTHS.some(([n]) => n === v)) { st.words = v; bus.refresh(); } },
    'rc-track': el => { if (R.TRACKS.some(([t]) => t === el.dataset.v)) { st.track = el.dataset.v as R.Track; bus.refresh(); } },
    'rc-start': () => begin(),
    'rc-setup': () => { stop(); st.phase = 'setup'; bus.refresh(); },
    'rc-quit': () => { stop(); st.phase = 'setup'; bus.refresh(); },
    'rc-nitro': () => nitro(),
    'rc-dash': () => dash(),
  };

  return { render, mount, stop, busy, actions, focus: () => pad.focus() };
}
