/**
 * Typing Fighter: real-time fights against CPU opponents (2–8 fighters, free-for-all or two teams), driven by the shared
 * typing engine. Correct words strike, combos and speed hit harder, clean words charge a special (Enter), opponents wind
 * up heavy attacks you block by typing the highlighted block word, and rounds end on a knockout or the bell.
 * Rules live in core/typing-fighter.ts; this file draws the arena and runs the clock.
 */
import { bus } from '../bus';
import { cfg } from '../core/catalog';
import * as T from '../core/typing';
import * as F from '../core/typing-fighter';
import { rollIndex, shuffled } from '../core/games';
import * as S from '../state/store';
import { fighterSvg } from '../ui/game-art';
import { $, confetti, esc, haptic, icon, reducedMotion, sound } from '../ui/kit';
import { countdown, createPad, fmtClock } from '../ui/typing-pad';

type Phase = 'setup' | 'run' | 'break' | 'results';
const ROUND_CHOICES = [1, 3, 5] as const;
const LENGTHS: [number, string][] = [[30, '30s'], [60, '60s'], [90, '90s']];
const CPU_NAMES = ['Rex', 'Mika', 'Juno', 'Taro', 'Pip', 'Ivy', 'Ozzy', 'Lumi', 'Bo', 'Zed'];

export function createFighter(h: { scope(): string; onFinish(text: string): void }) {
  const st = {
    phase: 'setup' as Phase, mode: 'solo' as F.FightMode, foes: 1, diff: 'normal' as T.Difficulty,
    rounds: cfg<number>('fighter', 'rounds', 3), secs: cfg<number>('fighter', 'roundSeconds', 60), style: 'blaze', arena: 'dojo' as F.Arena,
    fight: null as F.Fight | null, test: null as T.TypingTest | null, start: 0, last: 0, raf: 0, timers: [] as number[],
    counting: false, winner: -1, roundBanner: '', scope: '', final: null as T.TypingStats | null, elapsedTotal: 0,
  };
  const you = () => st.fight?.fighters[0];
  const stopLoop = () => { cancelAnimationFrame(st.raf); st.raf = 0; st.timers.forEach(clearTimeout); st.timers = []; };
  const stop = () => { stopLoop(); document.body.classList.remove('typing-focus'); if (st.phase === 'run' || st.phase === 'break') st.phase = 'setup'; };
  const busy = () => st.phase === 'run' || st.phase === 'break';
  const clock = () => (st.start ? performance.now() - st.start : 0);
  const wpmNow = () => (st.test ? T.stats(st.test, st.elapsedTotal + clock()).wpm : 0);

  const pad = createPad({
    test: () => st.test,
    live: () => st.phase === 'run' && !st.counting && !!st.start && !you()?.ko,
    strict: true,
    onEvents: events => {
      const f = st.fight, me = you();
      if (!f || !me) return;
      for (const e of events) {
        if (e.type !== 'word') continue;
        const at = clock();
        if (f.threat?.to === me.id && e.ok && e.word === f.threat.word && F.tryBlock(f, me.id, e.word, at)) {
          blockFx();
          continue;
        }
        const hit = F.strike(f, me.id, { ok: e.ok, clean: e.ok && e.clean > 0, wpm: wpmNow(), at });
        if (hit) hitFx(hit); else if (!e.ok) { comboBreak(); }
      }
      sync();
    },
    onEnter: () => useSpecial(),
  });

  /* ---------------------------------------------------------------- */
  /* Markup                                                            */
  /* ---------------------------------------------------------------- */

  const seg = (action: string, items: readonly (readonly [string | number, string])[], cur: string | number, label: string) =>
    `<div class="seg" role="group" aria-label="${label}">${items.map(([v, l]) => `<button type="button" data-action="${action}" data-v="${v}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;

  function setup(): string {
    const total = st.foes + 1, wins = S.gameBest('fighter-wins');
    return `<div class="tf-setup">
      <div class="tf-roster" role="radiogroup" aria-label="Your fighter">${F.STYLES.map(s => `<button class="tf-pick" type="button" role="radio" data-action="tf-style" data-v="${s.id}" aria-checked="${st.style === s.id}" aria-label="${s.name}">${fighterSvg(s.id)}<span>${s.name}</span></button>`).join('')}</div>
      ${seg('tf-mode', [['solo', 'Free-for-all'], ['teams', 'Teams']], st.mode, 'Fight mode')}
      <div class="tf-row"><span class="label">Fighters</span><div class="stepper" role="group" aria-label="Number of fighters">
        <button class="icon-btn" type="button" data-action="tf-foes" data-v="-1" aria-label="Fewer fighters" ${total <= 2 ? 'disabled' : ''}>${icon('minus')}</button>
        <b class="num" aria-live="polite">${total}</b>
        <button class="icon-btn" type="button" data-action="tf-foes" data-v="1" aria-label="More fighters" ${total >= F.MAX_FIGHTERS ? 'disabled' : ''}>${icon('plus')}</button></div></div>
      ${seg('tf-diff', T.DIFFICULTIES, st.diff, 'Difficulty')}
      <details class="tf-more" data-keep="fighter-more"><summary>${icon('settings')}Rounds & arena</summary>
        <div class="tf-row"><span class="label">Rounds</span>${seg('tf-rounds', ROUND_CHOICES.map(n => [n, `Best of ${n}`] as const), st.rounds, 'Rounds')}</div>
        <div class="tf-row"><span class="label">Round</span>${seg('tf-secs', LENGTHS, st.secs, 'Round length')}</div>
        <div class="tf-arenas" role="radiogroup" aria-label="Arena">${F.ARENAS.map(([a, l]) => `<button class="tf-arena-pick" type="button" role="radio" data-action="tf-arena" data-v="${a}" data-arena="${a}" aria-checked="${st.arena === a}"><span>${l}</span></button>`).join('')}</div>
      </details>
      <button class="btn primary lg" type="button" data-action="tf-start">${icon('flame')}Fight</button>
      <p class="hint">Words strike · clean streaks charge Enter · type the red word to block${wins ? ` · ${wins} wins` : ''}</p>
    </div>`;
  }

  function fighterCard(x: F.Fighter, side: 'left' | 'right'): string {
    const f = st.fight!, me = you()!, foe = x.team !== me.team, targeted = me.target === x.id;
    const hp = Math.round((100 * x.hp) / f.hp);
    return `<div class="tf-fighter ${x.ko ? 'ko' : ''} ${x.id === me.id ? 'me' : ''} ${targeted ? 'targeted' : ''}" id="tf-${x.id}" data-side="${side}">
      ${foe && f.mode === 'solo' && st.fight!.fighters.length > 2 ? `<button class="tf-target" type="button" data-action="tf-target" data-v="${x.id}" aria-pressed="${targeted}" aria-label="Attack ${esc(x.name)}"></button>` : ''}
      <span class="tf-art">${fighterSvg(x.style, { flip: side === 'right' })}</span>
      <span class="tf-name truncate">${esc(x.name)}</span>
      <span class="tf-hp" role="meter" aria-label="${esc(x.name)} health" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${hp}"><span style="transform:scaleX(${hp / 100})"></span></span>
    </div>`;
  }

  function arena(): string {
    const f = st.fight!, me = you()!, mine = f.fighters.filter(x => x.team === me.team), theirs = f.fighters.filter(x => x.team !== me.team);
    const wins = (team: number) => f.wins[team] ?? 0, other = Math.max(0, ...theirs.map(x => wins(x.team)));
    return `<section class="tf-stage" data-arena="${st.arena}" data-size="${f.fighters.length}" aria-label="Arena">
      <div class="tf-hud"><span class="pill" id="tf-round">Round ${f.round} of ${f.rounds}</span><b class="num tf-clock" id="tf-clock">${fmtClock(f.roundMs - (st.phase === 'run' ? clock() : 0))}</b><span class="pill"><span class="num">${wins(me.team)}–${other}</span></span></div>
      <div class="tf-sides"><div class="tf-side left">${mine.map(x => fighterCard(x, 'left')).join('')}</div><div class="tf-side right">${theirs.map(x => fighterCard(x, 'right')).join('')}</div></div>
      <div class="tf-banner" id="tf-banner" aria-live="assertive">${esc(st.roundBanner)}</div>
      <div class="tf-fx" id="tf-fx" aria-hidden="true"></div>
    </section>`;
  }

  function run(): string {
    const me = you()!;
    return `${arena()}
      <div class="tf-meters">
        <span class="tf-meter"><small>Combo</small><b class="num" id="tf-combo">${me.combo}</b></span>
        <span class="tf-charge" role="meter" aria-label="Special charge" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${me.charge}"><span id="tf-charge" style="transform:scaleX(${me.charge / 100})"></span></span>
        <button class="btn sm tf-special" type="button" data-action="tf-special" id="tf-special" ${me.charge < F.SPECIAL_COST ? 'disabled' : ''}>${icon('flame')}Special</button>
      </div>
      <div class="tf-block" id="tf-block" role="alert" hidden><b>Block!</b> Type <kbd id="tf-block-word"></kbd><span class="tf-block-bar"><span id="tf-block-bar"></span></span></div>
      ${pad.html('Type the words to attack. Enter fires your special.')}
      <div class="tr-tools"><button class="btn sm ghost" type="button" data-action="tr-sound" aria-pressed="${S.settings().sound}">${icon('volume')}${S.settings().sound ? 'Sound on' : 'Sound off'}</button><button class="btn sm ghost" type="button" data-action="tf-quit">Leave fight</button></div>`;
  }

  function results(): string {
    const f = st.fight!, me = you()!, won = st.winner === me.team, ranked = F.standings(f, st.winner), s = st.final;
    return `<div class="tf-results" tabindex="-1" data-autofocus aria-label="Results">
      <span class="tf-results-art ${won ? 'win' : 'lose'}">${fighterSvg(me.style)}</span>
      <h2>${st.winner < 0 ? 'Draw' : won ? 'Victory' : 'Defeat'}</h2>
      <p class="muted small">${f.results.map((w, i) => `R${i + 1} ${w < 0 ? 'draw' : w === me.team ? 'won' : 'lost'}`).join(' · ')}</p>
      ${s ? `<dl class="tr-facts"><div><dt>WPM</dt><dd>${s.wpm}</dd></div><div><dt>Accuracy</dt><dd>${s.accuracy}%</dd></div><div><dt>Damage</dt><dd>${me.dealt}</dd></div><div><dt>Blocks</dt><dd>${me.blocks}</dd></div><div><dt>Specials</dt><dd>${me.specials}</dd></div><div><dt>Best combo</dt><dd>${s.bestCombo}</dd></div></dl>` : ''}
      <div class="tr-table">${ranked.map((x, k) => `<div class="tr-trow ${x.id === me.id ? 'me' : ''}"><span class="tr-place">${k + 1}</span><span class="tf-mini">${fighterSvg(x.style)}</span><span class="grow truncate">${esc(x.name)}</span><b class="num">${x.dealt}</b><small>dmg</small><span class="muted num">${x.words} words</span></div>`).join('')}</div>
      <div class="tr-actions"><button class="btn primary" type="button" data-action="tf-start">${icon('refresh')}Rematch</button><button class="btn" type="button" data-action="tf-setup">Change</button></div>
    </div>`;
  }

  function render(): string {
    const scope = h.scope();
    if (st.scope !== scope) { stop(); st.scope = scope; st.phase = 'setup'; st.fight = null; }
    const body = st.phase === 'setup' || !st.fight ? setup() : st.phase === 'results' ? results() : run();
    return `<div class="tr tf ${st.phase}">${body}</div>`;
  }

  /* ---------------------------------------------------------------- */
  /* Match flow                                                        */
  /* ---------------------------------------------------------------- */

  function build() {
    const total = st.foes + 1, names = shuffled(CPU_NAMES);
    const others = F.STYLES.filter(s => s.id !== st.style);
    const specs: F.FighterSpec[] = [{ name: 'You', style: st.style, cpu: 0, team: 0 }];
    for (let i = 1; i < total; i++) specs.push({ name: names[i - 1]!, style: others[(i - 1) % others.length]!.id, cpu: F.cpuSpeed(st.diff, rollIndex), team: i < Math.ceil(total / 2) ? 0 : 1 });
    st.fight = F.createFight(specs, { mode: st.mode, hp: cfg('fighter', 'hp', 100), rounds: st.rounds, roundMs: st.secs * 1000 });
    st.test = T.createTest(60 * 60 * 1000, undefined, { difficulty: st.diff });
    st.elapsedTotal = 0; st.final = null; st.winner = -1;
  }

  function startRound(first: boolean) {
    stopLoop();
    st.phase = 'run'; st.counting = true; st.start = 0; st.roundBanner = first ? '' : `Round ${st.fight!.round}`;
    document.body.classList.add('typing-focus');
    bus.refresh();
    pad.focus();
    st.timers.push(...countdown(() => {
      st.counting = false; st.roundBanner = '';
      const b = $('#tf-banner'); if (b) b.textContent = '';
      st.start = performance.now(); st.last = st.start;
      pad.focus();
      loop(performance.now());
    }, reducedMotion()));
  }

  function endRound(winner: number) {
    const f = st.fight!;
    st.elapsedTotal += clock();
    stopLoop();
    const over = F.endRound(f, winner);
    const me = you()!, label = winner < 0 ? 'Draw round' : winner === me.team ? (f.fighters.some(x => x.team !== me.team && x.ko) ? 'K.O.!' : 'Round won') : 'Round lost';
    const b = $('#tf-banner');
    if (b) { b.textContent = label; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
    sound[winner === me.team ? 'combo' : 'wrong']();
    st.phase = 'break';
    $('#tf-block')?.setAttribute('hidden', '');
    st.timers.push(window.setTimeout(() => {
      if (over !== null) return finishMatch(over);
      F.nextRound(f);
      startRound(false);
    }, reducedMotion() ? 300 : 1800));
  }

  function finishMatch(winner: number) {
    const me = you()!;
    st.winner = winner;
    st.phase = 'results';
    st.final = st.test ? T.stats(st.test, Math.max(st.elapsedTotal, 1000)) : null;
    document.body.classList.remove('typing-focus');
    pad.blur();
    const won = winner === me.team, place = F.standings(st.fight!, winner).findIndex(x => x.id === me.id) + 1;
    if (st.final) S.recordTypingRun({ mode: 'fighter', secs: Math.round(st.elapsedTotal / 1000), wpm: st.final.wpm, accuracy: st.final.accuracy, errors: st.final.errors, at: Date.now(), place });
    if (won) { S.addGameStat('fighter-wins'); confetti(); sound.win(); } else sound.pop();
    h.onFinish(`🥊 ${won ? 'Won' : winner < 0 ? 'Drew' : 'Lost'} a typing fight`);
    bus.refresh();
  }

  function useSpecial() {
    const f = st.fight, me = you();
    if (!f || !me || st.phase !== 'run' || st.counting) return;
    const hit = F.special(f, me.id, { wpm: wpmNow(), at: clock() });
    if (!hit) return;
    hitFx(hit);
    sync();
    pad.focus();
  }

  /* ---------------------------------------------------------------- */
  /* Effects and live updates                                          */
  /* ---------------------------------------------------------------- */

  function pulse(el: Element | null, cls: string) { if (!el) return; el.classList.remove(cls); void (el as HTMLElement).offsetWidth; el.classList.add(cls); }

  function floatText(targetId: string, text: string, cls: string) {
    const fx = $('#tf-fx'), card = $(`#tf-${targetId}`), stage = $('.tf-stage');
    if (!fx || !card || !stage || reducedMotion()) return;
    const a = card.getBoundingClientRect(), b = stage.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = `tf-float ${cls}`;
    el.textContent = text;
    el.style.left = `${a.left - b.left + a.width / 2}px`;
    el.style.top = `${a.top - b.top + a.height * 0.25}px`;
    fx.append(el);
    setTimeout(() => el.remove(), 900);
  }

  function hitFx(hit: F.Hit) {
    const me = you()!;
    pulse($(`#tf-${hit.from} .tf-art`), hit.special ? 'special' : 'strike');
    pulse($(`#tf-${hit.to} .tf-art`), 'hurt');
    floatText(hit.to, hit.blocked ? 'Blocked' : `-${hit.amount}`, hit.special ? 'big' : '');
    if (hit.to === me.id) { haptic(hit.special ? [30, 30, 30] : 12); if (hit.special) pulse($('.tf-stage'), 'shake'); }
    if (hit.from === me.id) sound[hit.special ? 'combo' : 'pop']();
    if (hit.ko) { pulse($(`#tf-${hit.to}`), 'ko'); sound.win(); }
  }

  function blockFx() {
    const me = you()!;
    floatText(me.id, 'Blocked!', 'block');
    pulse($(`#tf-${me.id} .tf-art`), 'guard');
    sound.dash();
    $('#tf-block')?.setAttribute('hidden', '');
    clearBlockWord();
  }

  function comboBreak() { pulse($('#tf-combo'), 'broke'); }

  /** Shows the block word inline as the next word to type, and the banner with its countdown. */
  function showThreat() {
    const f = st.fight!, t = st.test, me = you()!, threat = f.threat;
    const box = $('#tf-block');
    if (!threat || threat.to !== me.id || !t) { if (box && !box.hidden) { box.hidden = true; clearBlockWord(); } return; }
    if (box?.hidden) {
      box.hidden = false;
      $('#tf-block-word')!.textContent = threat.word;
      const idx = t.typed.length + (t.current ? 1 : 0);
      t.words[idx] = threat.word;
      const span = document.querySelectorAll<HTMLElement>('#tr-words .tw')[idx];
      if (span) { span.innerHTML = [...threat.word].map(c => `<span class="tl">${esc(c)}</span>`).join(''); span.classList.add('block'); }
      pulse($(`#tf-${threat.from} .tf-art`), 'windup');
      sound.count();
    }
    const left = Math.max(0, threat.deadline - clock());
    const bar = $('#tf-block-bar');
    if (bar) bar.style.transform = `scaleX(${left / F.BLOCK_WINDOW_MS})`;
  }
  const clearBlockWord = () => document.querySelectorAll('#tr-words .tw.block').forEach(el => el.classList.remove('block'));

  /** What sync() last drew; it runs every frame but touches the DOM only when a meter, target or KO changed. */
  let synced = '';
  /** Updates HP bars, combo, charge and the clock without re-rendering. */
  function sync() {
    const f = st.fight, me = you();
    if (!f || !me) return;
    const key = `${f.fighters.map(x => `${x.hp},${+x.ko}`).join(';')}|${me.target}|${me.combo}|${me.charge}`;
    if (key === synced) return;
    synced = key;
    for (const x of f.fighters) {
      const card = $(`#tf-${x.id}`), bar = card?.querySelector<HTMLElement>('.tf-hp span'), hp = Math.round((100 * x.hp) / f.hp);
      if (bar) { bar.style.transform = `scaleX(${hp / 100})`; bar.parentElement!.setAttribute('aria-valuenow', String(hp)); bar.parentElement!.classList.toggle('low', hp <= 25); }
      card?.classList.toggle('ko', x.ko);
      card?.classList.toggle('targeted', me.target === x.id);
      card?.querySelector('.tf-target')?.setAttribute('aria-pressed', String(me.target === x.id));
    }
    const combo = $('#tf-combo'); if (combo) combo.textContent = String(me.combo);
    const charge = $('#tf-charge'); if (charge) { charge.style.transform = `scaleX(${me.charge / 100})`; charge.parentElement!.setAttribute('aria-valuenow', String(me.charge)); charge.parentElement!.classList.toggle('full', me.charge >= F.SPECIAL_COST); }
    const sp = $<HTMLButtonElement>('#tf-special'); if (sp) sp.disabled = me.charge < F.SPECIAL_COST;
  }

  function loop(now: number) {
    const f = st.fight;
    if (!f || st.phase !== 'run') return;
    const at = now - st.start, dt = Math.min(250, now - st.last);
    st.last = now;
    for (const hit of F.tickCpu(f, at, dt, rollIndex)) hitFx(hit);
    showThreat();
    sync();
    pad.tick(now);
    const c = $('#tf-clock'), label = fmtClock(f.roundMs - at);
    if (c && c.textContent !== label) { c.textContent = label; c.classList.toggle('low', f.roundMs - at <= 10000); }
    const winner = F.roundWinner(f, at);
    if (winner !== null) return endRound(winner);
    st.raf = requestAnimationFrame(loop);
  }

  function mount(root: ParentNode) {
    synced = '';
    if ((st.phase === 'run' || st.phase === 'break') && st.test) {
      document.body.classList.add('typing-focus');
      pad.mount(root);
      if (st.start) { $('#tr-count')?.classList.add('gone'); $('#tr-text')?.classList.add('live'); }
      if (st.phase === 'run' && st.start && !st.raf) requestAnimationFrame(() => { st.last = performance.now(); if (st.phase === 'run' && !st.raf) loop(performance.now()); });
    }
  }

  const actions: Record<string, (el: HTMLElement) => void> = {
    'tf-style': el => { if (F.STYLES.some(s => s.id === el.dataset.v)) { st.style = el.dataset.v!; bus.refresh(); } },
    'tf-mode': el => { st.mode = el.dataset.v === 'teams' ? 'teams' : 'solo'; if (st.mode === 'teams' && st.foes < 1) st.foes = 1; bus.refresh(); },
    'tf-foes': el => { st.foes = Math.max(1, Math.min(F.MAX_FIGHTERS - 1, st.foes + Number(el.dataset.v))); bus.refresh(); },
    'tf-diff': el => { const v = el.dataset.v as T.Difficulty; if (T.DIFFICULTIES.some(([d]) => d === v)) { st.diff = v; bus.refresh(); } },
    'tf-rounds': el => { const v = Number(el.dataset.v); if ((ROUND_CHOICES as readonly number[]).includes(v)) { st.rounds = v; bus.refresh(); } },
    'tf-secs': el => { const v = Number(el.dataset.v); if (LENGTHS.some(([n]) => n === v)) { st.secs = v; bus.refresh(); } },
    'tf-arena': el => { if (F.ARENAS.some(([a]) => a === el.dataset.v)) { st.arena = el.dataset.v as F.Arena; bus.refresh(); } },
    'tf-start': () => { build(); startRound(true); },
    'tf-setup': () => { stop(); st.phase = 'setup'; bus.refresh(); },
    'tf-quit': () => { stop(); st.phase = 'setup'; bus.refresh(); },
    'tf-special': () => useSpecial(),
    'tf-target': el => { const f = st.fight, me = you(); if (f && me && F.setTarget(f, me.id, el.dataset.v ?? '')) { sync(); pad.focus(); } },
  };

  return { render, mount, stop, busy, actions, focus: () => pad.focus() };
}
