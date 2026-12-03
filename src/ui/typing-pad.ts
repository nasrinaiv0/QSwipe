/**
 * The typing surface shared by Classic, Ghost Race, Typing Racer and Typing Fighter: the word stream with letters that
 * flip in as you type, a caret that glides between them, soft line scrolling and the hidden input that drives the
 * shared engine (core/typing.ts). Games react to the engine's events through `onEvents`; the pad only draws.
 */
import * as T from '../core/typing';
import * as S from '../state/store';
import { esc, haptic, sound } from './kit';
import { markTyped } from './typing-guard';

const letters = (w: string) => [...w].map(c => `<span class="tl">${esc(c)}</span>`).join('');
const marked = (w: string, typed: string) =>
  [...w].map((c, j) => `<span class="tl ${typed[j] === undefined ? '' : typed[j] === c ? 'ok' : 'bad'}">${esc(c)}</span>`).join('')
  + [...typed.slice(w.length)].map(c => `<span class="tl bad extra">${esc(c)}</span>`).join('');

export function wordsHtml(t: T.TypingTest): string {
  return t.words.map((w, i) => {
    if (i < t.typed.length) {
      const typed = t.typed[i];
      if (typed === null) return `<span class="tw done dashed">${letters(w)}</span>`;
      return `<span class="tw done ${typed === w ? 'good' : 'wrong'}">${marked(w, typed)}</span>`;
    }
    if (i === t.typed.length) return `<span class="tw cur">${marked(w, t.current)}</span>`;
    return `<span class="tw">${letters(w)}</span>`;
  }).join(' ');
}

export interface PadHooks {
  test(): T.TypingTest | null;
  /** False during the countdown or after time is up: input is ignored. */
  live(): boolean;
  /** Called after the pad has drawn the events (with the clock time in ms since the start). */
  onEvents(events: T.TypeEvent[]): void;
  /** Enter (and Shift+Enter) for game actions such as dash or nitro. */
  onEnter?(shift: boolean): void;
  /** Word source for refills, so seeded games keep identical text. */
  rand?: (n: number) => number;
  /** Blocks paste and drop (competitive modes). */
  strict?: boolean;
}

export function createPad(h: PadHooks) {
  const els = { words: null as HTMLElement | null, caret: null as HTMLElement | null, input: null as HTMLInputElement | null };
  let scroll = 0, lastKey = 0;

  /** The text block. `label` is read to screen readers as the input's name. */
  const html = (label: string) => {
    const t = h.test();
    return `<div class="tr-text" id="tr-text" data-action="tr-focus">
      <div class="tr-count" id="tr-count" aria-hidden="true"></div>
      <div class="tr-words" id="tr-words">${t ? wordsHtml(t) : ''}<span class="tr-caret" id="tr-caret"></span></div>
      <input class="tr-input" id="tr-input" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="${esc(label)}">
    </div><p class="sr-only" aria-live="polite" id="tr-live"></p>`;
  };

  const curWord = () => els.words?.querySelector<HTMLElement>('.tw.cur') ?? null;

  function placeCaret() {
    const t = h.test(), cw = curWord(), caret = els.caret, words = els.words;
    if (!t || !cw || !caret || !words) return;
    const ls = cw.querySelectorAll<HTMLElement>('.tl'), i = t.current.length;
    const ref = ls[Math.min(i, ls.length - 1)];
    const x = ref ? (i < ls.length ? ref.offsetLeft : ref.offsetLeft + ref.offsetWidth) : cw.offsetLeft, y = cw.offsetTop;
    caret.style.transform = `translate(${x}px, ${y}px)`;
    caret.style.height = `${cw.offsetHeight}px`;
    const line = cw.offsetHeight;
    if (y - scroll >= line * 2 - 2 || y < scroll) {
      scroll = Math.max(0, y - line);
      words.style.transform = `translateY(${-scroll}px)`;
    }
  }

  function onInput() {
    const t = h.test(), inp = els.input, words = els.words;
    if (!t || !inp || !words) return;
    markTyped();
    if (!h.live()) { inp.value = t.current; return; }
    const events = T.input(t, inp.value);
    let cw = curWord();
    for (const e of events) {
      if (!cw) break;
      if (e.type === 'char') {
        if (e.extra) cw.insertAdjacentHTML('beforeend', `<span class="tl bad extra fx">${esc(t.current[e.index] ?? '')}</span>`);
        else { const l = cw.querySelectorAll<HTMLElement>('.tl')[e.index]; l?.classList.remove('ok', 'bad', 'fx'); void l?.offsetWidth; l?.classList.add(e.ok ? 'ok' : 'bad', 'fx'); }
        if (e.ok) sound.key(); else { sound.miss(); haptic(15); }
      } else if (e.type === 'back') {
        const l = cw.querySelectorAll('.tl')[e.index];
        if (l?.classList.contains('extra')) l.remove(); else l?.classList.remove('ok', 'bad', 'fx');
      } else if (e.type === 'reset') {
        cw.innerHTML = marked(T.target(t), t.current);
      } else if (e.type === 'word') {
        cw.classList.remove('cur');
        cw.classList.add('done', e.ok ? 'good' : 'wrong');
        const next = cw.nextElementSibling as HTMLElement | null;
        next?.classList.add('cur');
        cw = next;
        sound.word();
        const live = document.getElementById('tr-live');
        if (live) live.textContent = T.target(t);
      }
    }
    refill();
    if (inp.value !== t.current) inp.value = t.current;
    lastKey = performance.now();
    els.caret?.classList.remove('idle');
    placeCaret();
    if (events.length) h.onEvents(events);
  }

  /** Appends more words once the typist nears the end of the stream. */
  function refill() {
    const t = h.test();
    if (!t || !els.words) return;
    const added = T.ensureWords(t, h.rand);
    if (added) els.words.querySelector('.tr-caret')?.insertAdjacentHTML('beforebegin', ' ' + t.words.slice(-added).map(w => `<span class="tw">${letters(w)}</span>`).join(' '));
  }

  /** Draws a dashed (skipped) word after core `dash()` ran. */
  function markDash() {
    const cw = curWord();
    cw?.classList.remove('cur'); cw?.classList.add('done', 'dashed');
    (cw?.nextElementSibling as HTMLElement | null)?.classList.add('cur');
    if (els.input) els.input.value = '';
    refill();
    placeCaret();
  }

  function mount(root: ParentNode) {
    els.words = root.querySelector<HTMLElement>('#tr-words');
    els.caret = root.querySelector<HTMLElement>('#tr-caret');
    els.input = root.querySelector<HTMLInputElement>('#tr-input');
    scroll = 0;
    const inp = els.input;
    if (!inp) return;
    inp.addEventListener('input', onInput);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); h.onEnter?.(e.shiftKey); } });
    if (h.strict) { inp.addEventListener('paste', e => e.preventDefault()); inp.addEventListener('drop', e => e.preventDefault()); }
    const t = h.test();
    if (t) inp.value = t.current;
    requestAnimationFrame(placeCaret);
  }

  /** Dims the caret after a pause (call from the game loop). */
  const tick = (now: number) => { if (now - lastKey > 700) els.caret?.classList.add('idle'); };
  const focus = () => els.input?.focus({ preventScroll: true });
  const blur = () => els.input?.blur();

  return { html, mount, placeCaret, markDash, tick, focus, blur, input: () => els.input };
}

/** Runs the 3-2-1-Go countdown in `#tr-count`, then calls `go`. Returns timer ids so the caller can cancel them. */
export function countdown(go: () => void, reduced: boolean): number[] {
  const count = document.getElementById('tr-count'), steps = ['3', '2', '1', 'Go'], gap = reduced ? 200 : 650, ids: number[] = [];
  steps.forEach((n, i) => ids.push(window.setTimeout(() => {
    if (!count) return;
    count.textContent = n;
    count.classList.remove('pop'); void count.offsetWidth; count.classList.add('pop');
    if (n === 'Go') sound.go(); else sound.count();
  }, i * gap)));
  ids.push(window.setTimeout(() => {
    count?.classList.add('gone');
    document.getElementById('tr-text')?.classList.add('live');
    go();
  }, steps.length * gap - (reduced ? 0 : 250)));
  return ids;
}

export const fmtClock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** The shared Sound on/off toggle used by every typing game (keeps its label in step while a test runs). */
export function toggleSound(el: HTMLElement) {
  const on = !S.settings().sound;
  S.updateSettings({ sound: on });
  el.setAttribute('aria-pressed', String(on));
  const label = [...el.childNodes].find(n => n.nodeType === 3 && n.textContent?.trim());
  if (label && /Sound (on|off)/.test(label.textContent ?? '')) label.textContent = on ? 'Sound on' : 'Sound off';
  if (on) sound.pop();
}
