/** Sign-in screen shown before the app: create a local account, sign in, or try the demo (sample data, kept apart). */
import { bus } from '../bus';
import { MIN_PASSWORD } from '../core/account';
import { STAGING_ENTRY } from '../core/flags';
import * as S from '../state/store';
import { $, confirmDialog, esc, icon } from '../ui/kit';
import { mascot } from '../ui/mascot';
import type { View } from './common';

let busy = false;
let lockTimer = 0;

/** Password input with a show/hide button and a caps-lock hint. Shared with Settings → Account. */
export function passwordField(id: string, label: string, autocomplete: string): string {
  return `<div class="field"><label for="${id}">${esc(label)}</label>
    <div class="pw-field"><input class="input" id="${id}" type="password" minlength="${MIN_PASSWORD}" autocomplete="${autocomplete}" autocapitalize="none" spellcheck="false" required>
    <button class="icon-btn plain pw-toggle" type="button" data-action="pw-toggle" data-for="${id}" aria-label="Show password" aria-pressed="false">${icon('eye')}</button></div>
    <small class="caps-hint" data-caps-for="${id}" hidden>${icon('alert')}Caps Lock is on</small></div>`;
}

/** Wires caps-lock hints for every password field inside `root`. */
export function watchCapsLock(root: ParentNode) {
  root.querySelectorAll<HTMLInputElement>('.pw-field input').forEach(input => {
    const hint = root.querySelector<HTMLElement>(`[data-caps-for="${input.id}"]`);
    const check = (e: KeyboardEvent) => { if (hint && typeof e.getModifierState === 'function') hint.hidden = !e.getModifierState('CapsLock'); };
    input.addEventListener('keydown', check);
    input.addEventListener('keyup', check);
    input.addEventListener('blur', () => { if (hint) hint.hidden = true; });
  });
}

const fmtWait = (ms: number) => { const s = Math.ceil(ms / 1000); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`; };

/** Disables the submit button and counts down while too many wrong passwords lock sign-in. */
function syncLock() {
  clearInterval(lockTimer);
  const btn = $<HTMLButtonElement>('#si-submit'), label = btn?.querySelector('.btn-label');
  if (!btn || !label) return;
  const tick = () => {
    const wait = S.signInLockedFor();
    btn.disabled = wait > 0 || busy;
    label.textContent = wait > 0 ? `Try again in ${fmtWait(wait)}` : 'Sign in';
    if (!wait) clearInterval(lockTimer);
  };
  tick();
  if (S.signInLockedFor() > 0) lockTimer = window.setInterval(tick, 1000);
}

function setBusy(on: boolean, text: string) {
  busy = on;
  const btn = $<HTMLButtonElement>('#si-submit');
  if (!btn) return;
  btn.disabled = on;
  btn.toggleAttribute('aria-busy', on);
  btn.querySelector('.btn-label')!.textContent = text;
}

function fail(form: HTMLElement, message: string, field = '#si-pass') {
  const err = $('#si-error');
  if (err) err.textContent = message;
  const card = form.closest<HTMLElement>('.signin-card');
  card?.classList.remove('shake');
  void card?.offsetWidth; // restart the animation
  card?.classList.add('shake');
  form.querySelector<HTMLInputElement>(field)?.select();
}

function enter() {
  busy = false;
  clearInterval(lockTimer);
  S.goHome();
  bus.refresh({ animate: true });
}

export const signin: View = {
  render(sub) {
    const joining = sub === 'join';
    const existing = S.hasAccount(), name = S.account()?.name;
    return `<div class="signin page-enter">
      <section class="card signin-card" aria-labelledby="si-title">
        ${mascot('hi', { size: 56 })}
        <h1 id="si-title">${existing ? `Welcome back${name ? `, ${esc(name.split(' ')[0])}` : ''}` : 'Welcome to QSwipe'}</h1>
        ${joining ? `<p class="muted small">${existing ? 'Sign in' : 'Create an account'} to accept your team invite.</p>` : ''}
        <form class="stack" data-submit="signin-submit" autocomplete="on" novalidate>
          ${existing ? '' : `<div class="field"><label for="si-name">Name</label><input class="input" id="si-name" maxlength="60" autocomplete="name" required></div>`}
          ${passwordField('si-pass', 'Password', existing ? 'current-password' : 'new-password')}
          ${existing ? '' : passwordField('si-pass2', 'Confirm password', 'new-password')}
          <div class="signin-remember"><span>Keep me signed in</span><label class="switch"><input type="checkbox" id="si-remember" aria-label="Keep me signed in"><span></span></label></div>
          <p class="form-error" id="si-error" role="alert"></p>
          <button class="btn primary lg block" id="si-submit" type="submit"><span class="btn-spinner" aria-hidden="true"></span><span class="btn-label">${existing ? 'Sign in' : 'Create account'}</span></button>
        </form>
        <button class="btn block" type="button" data-action="signin-demo">${icon('play')}Try the demo</button>
        ${STAGING_ENTRY ? `<a class="btn block ghost" href="/staging/">${icon('shield')}Sign in to staging</a>` : ''}
        ${existing ? '<button class="btn sm ghost" type="button" data-action="signin-forgot">Forgot password?</button>' : ''}
        <p class="hint">${existing ? `Without “Keep me signed in”, QSwipe locks after ${S.AUTO_LOCK_MINUTES} minutes away.` : 'Your account and data stay on this device. There is no recovery, so pick a password you will remember.'}</p>
      </section>
    </div>`;
  },
  mount(root) {
    root.querySelector<HTMLInputElement>('#si-name, #si-pass')?.focus({ preventScroll: true });
    watchCapsLock(root);
    if (S.hasAccount()) syncLock();
  },
  unmount() { clearInterval(lockTimer); busy = false; },
  actions: {
    'signin-submit': async form => {
      if (busy) return;
      const v = (id: string) => form.querySelector<HTMLInputElement>(id)?.value ?? '';
      const err = $('#si-error'), remember = form.querySelector<HTMLInputElement>('#si-remember')?.checked ?? false;
      if (err) err.textContent = '';
      try {
        if (S.hasAccount()) {
          setBusy(true, 'Signing in…');
          const res = await S.signIn(v('#si-pass'), remember);
          if (res === 'ok') return enter();
          setBusy(false, 'Sign in');
          const wait = S.signInLockedFor();
          fail(form, wait > 0 ? `Too many wrong passwords. Wait ${fmtWait(wait)} and try again.` : 'That password is not right.');
          syncLock();
        } else {
          if (v('#si-name').trim().length < 2) return fail(form, 'Enter your name.', '#si-name');
          if (v('#si-pass').length < MIN_PASSWORD) return fail(form, `Use at least ${MIN_PASSWORD} characters.`);
          if (v('#si-pass') !== v('#si-pass2')) return fail(form, 'The passwords do not match.', '#si-pass2');
          setBusy(true, 'Creating account…');
          await S.signUp(v('#si-name'), v('#si-pass'), remember);
          return enter();
        }
      } catch (e) {
        setBusy(false, S.hasAccount() ? 'Sign in' : 'Create account');
        fail(form, e instanceof Error ? e.message : 'Something went wrong.');
      }
    },
    'pw-toggle': el => {
      const input = document.getElementById(el.dataset.for ?? '') as HTMLInputElement | null;
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      el.setAttribute('aria-pressed', String(show));
      el.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      el.innerHTML = icon(show ? 'eye-off' : 'eye');
      input.focus({ preventScroll: true });
    },
    'signin-demo': () => { S.startDemo(); enter(); },
    'signin-forgot': async () => {
      const ok = await confirmDialog({
        title: 'Reset this device?', confirmLabel: 'Erase and start over', danger: true,
        body: 'Your account lives only on this device, so a forgotten password cannot be recovered. Erasing removes the account and all QSwipe data stored here.',
      });
      if (!ok) return;
      S.eraseDevice();
      bus.refresh({ animate: true });
    },
  },
};
