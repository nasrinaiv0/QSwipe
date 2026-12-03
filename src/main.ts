import '@fontsource-variable/inter/wght.css';
import './styles.css';
import { installRipple } from './ui/ripple';
import { recentlyTyped } from './ui/typing-guard';
import { bus } from './bus';
import { isoDate } from './core/model';
import { handleCode } from './qr/flows';
import { actions as shellActions, applyAppearance, commandPalette, PAGES, renderShell, shortcutsDialog } from './shell';
import * as S from './state/store';
import { $, animateMeters, closeDialog, countUp, hideTooltip, icon, slideFrom, toast, withTransition } from './ui/kit';
import { attendance } from './views/attendance';
import { commitments } from './views/commitments';
import { previewBanner, type Handler, type View } from './views/common';
import { challengeActions } from './views/engagement';
import { reports } from './views/reports';
import { settingsView } from './views/settings';
import { team } from './views/team';
import { today } from './views/today';
import { updates } from './views/updates';
import { welcome } from './views/welcome';
import { signin } from './views/signin';

/*
 * Play (all 15 games, the typing engine, question banks and game art) is its own chunk: it loads on first visit to
 * Play, or in idle time after start-up, so the pages people open first parse less script on low-end phones. The team
 * challenge actions stay eager because Today's team-games card uses them.
 */
let playView: View | null = null, playLoad: Promise<void> | null = null, playFailed = false, playTries = 0;
/** `shown` is true when someone is looking at Play; a failed background prefetch stays silent and is retried on visit. */
function loadPlay(shown: boolean): Promise<void> {
  return playLoad ??= import('./views/play').then(m => {
    playView = m.play; playFailed = false;
    Object.assign(ACTIONS, m.play.actions); Object.assign(INPUTS, m.play.inputs);
    if (current === play) refresh();
  }, () => {
    playLoad = null;
    if (!shown && current !== play) return;
    playFailed = true; playTries++;
    if (current === play) refresh();
  });
}
const play: View = {
  render(sub) {
    if (playView) return playView.render(sub);
    if (!playFailed) void loadPlay(true);
    // After a second failure the chunk itself is likely gone (a new deploy renamed it), so offer a full reload.
    const reload = playTries > 1;
    return `<header class="page-head"><div><h1>Play</h1></div></header><section class="card lazy-view" aria-busy="${!playFailed}">${playFailed
      ? `<p>Games could not load. ${reload ? 'Reload to get the latest version.' : 'Check your connection.'}</p><button class="btn" type="button" data-action="play-retry">${icon('refresh')}${reload ? 'Reload' : 'Try again'}</button>`
      : '<span class="spinner" aria-label="Loading games"></span>'}</section>`;
  },
  mount(root, o) { playView?.mount?.(root, o); },
  unmount() { playView?.unmount?.(); },
  onKey(e) { return playView?.onKey?.(e) ?? false; },
  actions: { ...challengeActions, 'play-retry': () => { if (playTries > 1) { location.reload(); return; } playFailed = false; refresh(); } },
};

const VIEWS: Record<string, View> = { today, attendance, commitments, reports, team, updates, play, settings: settingsView, welcome, signin };
const ACTIONS: Record<string, Handler> = { ...shellActions };
const INPUTS: Record<string, Handler> = {};
for (const v of Object.values(VIEWS)) { Object.assign(ACTIONS, v.actions); Object.assign(INPUTS, v.inputs); }

let current: View | null = null;
const main = $('#main')!, app = $('#app')!, onboard = $('#onboard')!;

/* ------------------------------------------------------------------ */
/* Routing                                                             */
/* ------------------------------------------------------------------ */

function parseHash(): { page: string; sub: string } {
  const [page = '', ...rest] = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
  return { page, sub: rest.join('/') };
}

/** A code opened from a phone camera before sign-in waits here until the person signs in (never applied to the demo). */
let pendingCode = '';

function runCode(code: string) {
  void handleCode(code).then(out => { if (out.result === 'retry') toast(out.message, { icon: 'alert', duration: 5000 }); });
}

function onRoute() {
  const { page, sub } = parseHash();
  if (page === 'qr' && sub) {
    // Opened from a phone camera: route the code, then land on a normal page.
    history.replaceState(null, '', S.hasWorkspace() ? '#/today' : '#/welcome');
    if (!S.isSignedIn()) pendingCode = sub;
    render(true);
    if (S.isSignedIn()) runCode(sub);
    return;
  }
  const known = page === 'welcome' || PAGES.some(p => p.id === page);
  S.session.route = { page: known ? page : 'today', sub: known ? sub : '' };
  render(true);
}

export function navigate(page: string, sub = '') {
  const hash = `#/${page}${sub ? `/${sub}` : ''}`;
  if (location.hash === hash) render(true); else location.hash = hash;
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function paint(animate: boolean) {
  if (!S.isSignedIn()) {
    // Sign in (or try the demo) before anything else opens.
    current?.unmount?.();
    current = signin;
    app.hidden = true;
    onboard.hidden = false;
    main.replaceChildren();
    onboard.innerHTML = signin.render(pendingCode ? 'join' : '');
    signin.mount?.(onboard, { initial: true });
    document.title = 'Sign in · QSwipe';
    return;
  }
  if (pendingCode) {
    const code = pendingCode;
    pendingCode = '';
    if (!S.isDemo()) queueMicrotask(() => runCode(code));
  }
  const onboarding = !S.hasWorkspace() || S.session.route.page === 'welcome';
  const view = onboarding ? welcome : VIEWS[S.session.route.page] ?? today;
  if (current !== view) current?.unmount?.();
  current = view;
  app.hidden = onboarding;
  onboard.hidden = !onboarding;
  hideTooltip();
  if (onboarding) {
    main.replaceChildren();
    onboard.innerHTML = welcome.render('');
    welcome.mount?.(onboard, { initial: true });
    document.title = 'Welcome · QSwipe';
    return;
  }
  onboard.replaceChildren();
  renderShell();
  main.classList.toggle('static', !animate);
  main.innerHTML = `${S.isDemo() ? `<div class="demo-banner" role="status">${icon('play')}<span>Demo · sample data</span><button class="btn sm" type="button" data-action="demo-exit">Exit demo</button></div>` : ''}${previewBanner()}<div class="${animate ? 'page-enter' : ''}">${view.render(S.session.route.sub)}</div>`;
  view.mount?.(main, { initial: animate });
  countUp(main, animate);
  animateMeters(main);
}

function render(animate: boolean) {
  closeDialog(true);
  if (animate && 'startViewTransition' in document && document.documentElement.dataset.motion !== 'reduce') withTransition(() => paint(false));
  else paint(animate);
  if (animate) {
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (!S.hasWorkspace()) return;
    main.focus({ preventScroll: true });
  }
}

/** A selector for a focused control identified only by its action (and value), when that is unique on the page. */
function actionKey(el: HTMLElement | null): string | null {
  const a = el?.dataset.action;
  if (!a) return null;
  const k = `[data-action="${CSS.escape(a)}"]${el!.dataset.v !== undefined ? `[data-v="${CSS.escape(el!.dataset.v)}"]` : ''}`;
  return document.querySelectorAll(k).length === 1 ? k : null;
}

/** Re-render the current page in place, keeping scroll position and focus. */
function refresh(o: { shell?: boolean; animate?: boolean } = {}) {
  if (o.animate) return render(true);
  const active = document.activeElement as HTMLElement | null;
  const key = active?.id ? `#${CSS.escape(active.id)}` : active?.dataset.focus ? `[data-focus="${CSS.escape(active.dataset.focus)}"]` : actionKey(active);
  const sel = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? [active.selectionStart, active.selectionEnd] : null;
  const y = window.scrollY;
  // Collapsible panels marked data-keep stay open across re-renders (e.g. changing a setting inside one).
  const open = [...main.querySelectorAll<HTMLDetailsElement>('details[data-keep][open]')].map(d => d.dataset.keep!);
  const hadAutofocus = !!main.querySelector('[data-autofocus]');
  paint(false);
  for (const k of open) main.querySelector(`details[data-keep="${CSS.escape(k)}"]`)?.setAttribute('open', '');
  window.scrollTo({ top: y, behavior: 'instant' });
  if (key) {
    const el = document.querySelector<HTMLElement>(key);
    el?.focus({ preventScroll: true });
    if (sel && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) try { el.setSelectionRange(sel[0], sel[1]); } catch { /* not a text field */ }
  } else if (!hadAutofocus && (!document.activeElement || document.activeElement === document.body)) {
    // A newly shown results panel takes focus when nothing else holds it (e.g. the typing pad was just blurred), so
    // keyboard and screen-reader users land on the outcome instead of the top of the page.
    main.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
  }
}

bus.refresh = refresh;
bus.navigate = navigate;

/* ------------------------------------------------------------------ */
/* Events                                                              */
/* ------------------------------------------------------------------ */

document.addEventListener('click', e => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
  if (!el || (el as HTMLButtonElement).disabled) return;
  const fn = ACTIONS[el.dataset.action!];
  if (!fn) return;
  if (el.tagName === 'A' && !el.getAttribute('href')?.startsWith('#/')) e.preventDefault();
  fn(el, e);
});
document.addEventListener('submit', e => {
  const form = (e.target as HTMLElement).closest<HTMLElement>('[data-submit]');
  if (!form) return;
  e.preventDefault();
  ACTIONS[form.dataset.submit!]?.(form, e);
});
for (const type of ['input', 'change'] as const) {
  document.addEventListener(type, e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>(`[data-${type}]`);
    if (el) INPUTS[el.dataset[type]!]?.(el, e);
  });
}

let chord = 0;
document.addEventListener('keydown', e => {
  const t = e.target as HTMLElement;
  const typing = t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
  const mod = e.metaKey || e.ctrlKey;
  // Arrow keys move through a radio group (segmented settings, car models, paints), selecting as they go.
  if (t.getAttribute('role') === 'radio' && !mod && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
    const radios = [...(t.closest('[role="radiogroup"]')?.querySelectorAll<HTMLElement>('[role="radio"]:not([disabled])') ?? [])];
    const i = radios.indexOf(t), next = radios[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1) + radios.length) % radios.length];
    if (i >= 0 && next && next !== t) { e.preventDefault(); next.focus(); next.click(); }
    return;
  }
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); if (S.hasWorkspace()) commandPalette(); return; }
  if (typing || mod || e.altKey || recentlyTyped() || document.body.classList.contains('typing-focus') || $<HTMLDialogElement>('#dialog')!.open || !S.hasWorkspace() || S.session.route.page === 'welcome') return;
  if (Date.now() - chord < 1200) {
    chord = 0;
    const p = PAGES.find(x => x.key === e.key.toLowerCase());
    if (p) { e.preventDefault(); navigate(p.id); }
    return;
  }
  if (e.key === 'g') { chord = Date.now(); return; }
  if (e.key === '/') { e.preventDefault(); commandPalette(); return; }
  if (e.key === '?') { e.preventDefault(); shortcutsDialog(); return; }
  if (e.key === 'q') { e.preventDefault(); ACTIONS.scan?.(document.body, e); return; }
  // Enter and Space belong to a focused control (answer button, back link, disclosure); page shortcuts must not steal them.
  if ((e.key === 'Enter' || e.key === ' ') && t.closest('a,button,summary,[role="button"],[role="radio"],[role="tab"],[role="option"]')) return;
  if (current?.onKey?.(e)) e.preventDefault();
});

// Segmented controls: remember where the thumb was, then slide it to the new choice once the view has updated
// (synchronously for in-place refreshes, a few frames later after a view transition).
document.addEventListener('click', e => {
  const btn = (e.target as Element | null)?.closest?.('.seg button');
  const seg = btn?.parentElement;
  const SEL = '[aria-pressed="true"], [aria-selected="true"]';
  const old = seg?.querySelector(SEL);
  if (!btn || !seg || !old || old === btn) return;
  const index = [...document.querySelectorAll('.seg')].indexOf(seg), prev = old.getBoundingClientRect();
  let tries = 0;
  const check = () => {
    const now = document.querySelectorAll('.seg')[index]?.querySelector(SEL);
    if (now && now !== old && now.isConnected) slideFrom(prev, now);
    else if (++tries < 12) requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}, true);

window.addEventListener('hashchange', onRoute);
window.addEventListener('scroll', () => $('#topbar')?.classList.toggle('scrolled', window.scrollY > 4), { passive: true });
window.addEventListener('storage', e => { if (e.key === 'qswipe-v3') { S.load(); applyAppearance(); refresh({ shell: true }); } });
window.addEventListener('pagehide', () => S.flush());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { S.flush(); S.noteHidden(); return; }
  if (S.lockIfIdle()) {
    closeDialog(true);
    render(true);
    toast(`Locked after ${S.AUTO_LOCK_MINUTES} minutes away`, { icon: 'lock' });
  } else if (S.session.today !== isoDate()) location.reload();
});
document.addEventListener('qswipe:storage-error', () => toast('This browser could not save. Storage may be full or disabled.', { icon: 'alert', duration: 6000 }));

/** Clickjacking guard: the sign-in and attendance screens never run inside another site's frame. */
function framedElsewhere() { try { return window.top !== window.self; } catch { return true; } }

if (framedElsewhere()) {
  const link = Object.assign(document.createElement('a'), { href: location.href, target: '_blank', rel: 'noopener noreferrer', className: 'btn primary', textContent: 'Open QSwipe in its own tab' });
  const note = Object.assign(document.createElement('main'), { className: 'framed-note' });
  note.append(link);
  document.body.replaceChildren(note);
} else {
  S.load();
  applyAppearance();
  installRipple();
  onRoute();
  // Warm the games chunk once the first page is up, so opening Play later is instant.
  const idle = (cb: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(cb, { timeout: 4000 }) : setTimeout(cb, 1500));
  idle(() => { void loadPlay(false); });
}
