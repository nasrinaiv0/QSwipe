/**
 * Trivia and Math Trivia on this device: category and difficulty, question count, a per-question timer, points for speed
 * and streaks, a results review and per-device bests. Trivia mixes the built-in bank with the team's own questions,
 * which leads can edit here. Shared rounds with live leaderboards run in live rooms (linked from the game header).
 */
import { bus } from '../bus';
import { cfg } from '../core/catalog';
import { triviaCategories, type RoundQuestion } from '../core/games';
import * as Q from '../core/quiz';
import * as S from '../state/store';
import { $, $$, confetti, dialogShell, esc, haptic, icon, openDialog, ring, sound, toast } from '../ui/kit';

type Kind = 'trivia' | 'math';
interface Round { questions: RoundQuestion[]; index: number; picked: (number | null)[]; points: number[]; streak: number; best: number; done: boolean; deadline: number }
const LENGTHS = [5, 10, 15] as const;
const TIMERS = [0, 10, 20, 30] as const;

export function createQuiz(kind: Kind, h: { scope(): string; onFinish(text: string): void }) {
  const st = {
    cat: 'Mixed', diff: 'any' as Q.Difficulty | 'any', len: cfg<number>(kind, 'questions', 10), secs: cfg<number>(kind, 'seconds', kind === 'math' ? 15 : 20),
    builtIn: true, round: null as Round | null, raf: 0, scope: '',
  };
  const bestKey = () => `${kind}-${st.diff}`;
  const stop = () => { cancelAnimationFrame(st.raf); st.raf = 0; };
  const canEditBank = () => kind === 'trivia' && S.can('updates.post');
  const total = (r: Round) => r.points.reduce((n, p) => n + p, 0);
  const correct = (r: Round) => r.questions.filter((q, i) => r.picked[i] === q.answer).length;

  const seg = (action: string, items: readonly (readonly [string | number, string])[], cur: string | number, label: string) =>
    `<div class="seg" role="group" aria-label="${label}">${items.map(([v, l]) => `<button type="button" data-action="${action}" data-v="${v}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div>`;

  function setup(): string {
    const team = S.ws().trivia, cats = Q.triviaCats(team, st.builtIn), best = S.gameBest(bestKey());
    if (!cats.includes(st.cat)) st.cat = 'Mixed';
    return `<div class="quiz-setup">
      ${kind === 'trivia' ? `<div class="cat-chips" role="group" aria-label="Category">${cats.map(c => `<button class="chip" type="button" data-action="qz-cat" data-v="${esc(c)}" aria-pressed="${st.cat === c}">${esc(c)}</button>`).join('')}</div>` : ''}
      ${seg('qz-diff', Q.QUIZ_DIFFICULTIES, st.diff, 'Difficulty')}
      <div class="quiz-row"><span class="label">Questions</span>${seg('qz-len', LENGTHS.map(n => [n, String(n)] as const), st.len, 'Questions')}</div>
      <div class="quiz-row"><span class="label">Timer</span>${seg('qz-secs', TIMERS.map(n => [n, n ? `${n}s` : 'Off'] as const), st.secs, 'Seconds per question')}</div>
      ${kind === 'trivia' ? `<div class="tr-chips">
        <button class="chip" type="button" data-action="qz-builtin" aria-pressed="${st.builtIn}" ${team.length ? '' : 'disabled'}>Built-in questions</button>
        ${canEditBank() ? `<button class="chip" type="button" data-action="bank-open">${icon('list')}Team questions · ${team.length}</button>` : team.length ? `<span class="pill">${team.length} team questions</span>` : ''}</div>` : ''}
      <button class="btn primary lg" type="button" data-action="qz-start">${icon(kind === 'math' ? 'target' : 'bulb')}Start</button>
      <p class="hint">${best ? `Best ${best} pts · ` : ''}Press 1–4 to answer · faster answers score more</p>
    </div>`;
  }

  function play(r: Round): string {
    const q = r.questions[r.index]!, picked = r.picked[r.index], answered = picked !== null && picked !== undefined;
    return `<div class="trivia-card">
      <div class="trivia-meta"><span class="eyebrow">${r.index + 1} of ${r.questions.length} · ${esc(q.category)}</span><span class="cluster">${r.streak > 1 ? `<span class="streak">${icon('flame')}${r.streak}</span>` : ''}<span class="pill good num">${total(r)} pts</span></span></div>
      <div class="progress-dots">${r.questions.map((x, i) => `<span class="${i === r.index ? 'current' : r.picked[i] === undefined || r.picked[i] === null ? '' : r.picked[i] === x.answer ? 'right' : 'wrong'}"></span>`).join('')}</div>
      ${st.secs && !answered ? '<div class="timer" id="timer"><span></span></div>' : ''}
      <h2 class="trivia-q ${kind === 'math' ? 'math' : ''}">${esc(q.question)}</h2>
      <div class="options">${q.options.map((o, i) => `<button class="option ${answered ? (i === q.answer ? 'correct' : i === picked ? 'wrong' : 'muted-opt') : ''}" type="button" style="--i:${i}" data-action="qz-answer" data-i="${i}" ${answered ? 'disabled' : ''}><span class="key">${i + 1}</span>${esc(o)}</button>`).join('')}</div>
      ${answered ? `<div class="between"><span class="${picked === q.answer ? 'pill good' : 'pill bad'}">${picked === q.answer ? `+${r.points[r.index]} pts` : picked === -1 ? `Time's up · ${esc(q.options[q.answer]!)}` : `Answer: ${esc(q.options[q.answer]!)}`}</span><button class="btn primary" type="button" data-action="qz-next">${r.index + 1 === r.questions.length ? 'Results' : 'Next'} ${icon('arrowRight')}</button></div>` : ''}
    </div>`;
  }

  function results(r: Round): string {
    const right = correct(r), pct = Math.round((100 * right) / r.questions.length), pts = total(r), best = S.gameBest(bestKey());
    return `<div class="results">${ring(pct, { size: 132, value: String(pts), sub: 'points' })}
      <h2>${pct === 100 ? 'Perfect round!' : pct >= 70 ? 'Great job!' : pct >= 40 ? 'Nice effort' : 'Keep practicing'}</h2>
      <p class="muted small">${right} of ${r.questions.length} correct · best streak ${r.best}${pts >= best && pts > 0 ? ' · new best' : best ? ` · best ${best}` : ''}</p>
      <details class="review-wrap" data-keep="quiz-review"><summary>Review answers</summary><div class="review">${r.questions.map((q, i) => { const ok = r.picked[i] === q.answer; return `<div class="review-item ${ok ? 'ok' : 'miss'}">${icon(ok ? 'check' : 'x')}<span><b>${esc(q.question)}</b><br><span class="muted">${ok ? '' : `You: ${esc(r.picked[i] === -1 || r.picked[i] === null ? 'no answer' : q.options[r.picked[i]!]!)} · `}Answer: ${esc(q.options[q.answer]!)}</span></span></div>`; }).join('')}</div></details>
      <div class="cluster" style="justify-content:center"><button class="btn primary" type="button" data-action="qz-start">${icon('refresh')}Play again</button><button class="btn" type="button" data-action="qz-quit">Change</button></div></div>`;
  }

  function render(): string {
    const scope = h.scope();
    if (st.scope !== scope) { stop(); st.scope = scope; st.round = null; }
    const r = st.round;
    return `<div class="quiz ${kind}">${!r ? setup() : r.done ? results(r) : play(r)}</div>`;
  }

  function answer(i: number) {
    const r = st.round;
    if (!r || r.done || !Number.isInteger(i) || i < -1 || i > 3 || (r.picked[r.index] !== null && r.picked[r.index] !== undefined)) return;
    r.picked[r.index] = i;
    const ok = i === r.questions[r.index]!.answer;
    if (ok) { r.streak++; r.best = Math.max(r.best, r.streak); sound.pop(); haptic(10); } else { r.streak = 0; sound.wrong(); haptic([30, 30, 30]); }
    r.points[r.index] = Q.answerPoints(ok, st.secs ? Math.max(0, r.deadline - Date.now()) : 0, st.secs * 1000, r.streak);
    stop();
    bus.refresh();
  }

  function next() {
    const r = st.round;
    if (!r || r.done || r.picked[r.index] === null || r.picked[r.index] === undefined) return;
    if (r.index + 1 >= r.questions.length) {
      r.done = true;
      const pts = total(r), right = correct(r);
      h.onFinish(`${kind === 'math' ? 'Math' : 'Trivia'} ${right}/${r.questions.length} · ${pts} pts`);
      if (S.setGameBest(bestKey(), pts)) toast('New best score', { icon: 'trophy' });
      if (kind === 'trivia') S.setTriviaBest(Math.round((100 * right) / r.questions.length));
      if (right / r.questions.length >= 0.7) confetti();
    } else { r.index++; r.deadline = Date.now() + st.secs * 1000; }
    bus.refresh();
  }

  function runTimer() {
    stop();
    const r = st.round, bar = $('#timer > span');
    if (!r || !bar || !st.secs) return;
    const frame = () => {
      const left = Math.max(0, r.deadline - Date.now());
      bar.style.transform = `scaleX(${left / (st.secs * 1000)})`;
      bar.parentElement!.classList.toggle('low', left < 4000);
      if (left <= 0) return answer(-1);
      st.raf = requestAnimationFrame(frame);
    };
    st.raf = requestAnimationFrame(frame);
  }

  function mount() { if (st.round && !st.round.done) runTimer(); }

  function bankDialog(editId?: string) {
    const bank = S.ws().trivia, q = bank.find(x => x.id === editId);
    openDialog({
      label: 'Team questions', className: 'wide',
      html: dialogShell({
        title: 'Team questions', sub: `${bank.length} questions · used in Mixed rounds and their own categories`,
        body: `<form class="stack" id="q-form"><div class="form-grid"><div class="field span-2"><label for="q-text">Question</label><input class="input" id="q-text" maxlength="200" value="${esc(q?.question ?? '')}" required></div>
          <div class="field"><label for="q-cat">Category</label><input class="input" id="q-cat" maxlength="30" list="q-cats" value="${esc(q?.category ?? '')}" placeholder="e.g. Safety"><datalist id="q-cats">${triviaCategories(bank).map(c => `<option value="${esc(c)}">`).join('')}</datalist></div></div>
          <div class="field"><span class="label">Options · select the correct one</span><div class="option-inputs">${[0, 1, 2, 3].map(i => `<label class="option-input"><input type="radio" name="q-ans" value="${i}" ${(q?.answer ?? 0) === i ? 'checked' : ''} aria-label="Option ${i + 1} is correct"><input class="input" id="q-o${i}" maxlength="80" value="${esc(q?.options[i] ?? '')}" placeholder="Option ${i + 1}"></label>`).join('')}</div></div>
          <p class="form-error" id="q-error" role="alert"></p>
          <div class="cluster">${q ? `<input type="hidden" id="q-id" value="${q.id}">` : ''}<button class="btn primary" type="submit">${q ? 'Save question' : `${icon('plus')}Add question`}</button>${q ? '<button class="btn ghost" type="button" id="q-new">New question</button>' : ''}</div></form>
          <div class="divider"></div>
          <div>${bank.map(x => `<div class="qbank-item"><span><strong>${esc(x.question)}</strong><small>${esc(x.category)} · ${esc(x.options[x.answer])}</small></span><span class="cluster"><button class="btn sm ghost icon-only" type="button" data-q-edit="${x.id}" aria-label="Edit">${icon('edit')}</button><button class="btn sm ghost icon-only" type="button" data-q-del="${x.id}" aria-label="Delete">${icon('trash')}</button></span></div>`).join('') || '<p class="muted small">No questions yet.</p>'}</div>`,
      }),
      onOpen: d => {
        $<HTMLInputElement>('#q-text', d)!.focus();
        $('#q-new', d)?.addEventListener('click', () => bankDialog());
        $$('[data-q-edit]', d).forEach(b => b.addEventListener('click', () => bankDialog(b.dataset.qEdit)));
        $$('[data-q-del]', d).forEach(b => b.addEventListener('click', () => { S.deleteQuestion(b.dataset.qDel!); bankDialog(); }));
        $('#q-form', d)!.addEventListener('submit', e => {
          e.preventDefault();
          const res = S.saveQuestion({ id: $<HTMLInputElement>('#q-id', d)?.value, question: $<HTMLInputElement>('#q-text', d)!.value, category: $<HTMLInputElement>('#q-cat', d)!.value, options: [0, 1, 2, 3].map(i => $<HTMLInputElement>(`#q-o${i}`, d)!.value), answer: Number($<HTMLInputElement>('input[name="q-ans"]:checked', d)?.value ?? 0) });
          if (!res.ok) { $('#q-error', d)!.textContent = res.error; return; }
          toast('Question saved', { icon: 'check' });
          bankDialog();
        });
      },
      onClose: () => bus.refresh(),
    });
  }

  function onKey(e: KeyboardEvent): boolean {
    const r = st.round;
    if (!r || r.done) return false;
    if (/^[1-4]$/.test(e.key)) { answer(Number(e.key) - 1); return true; }
    if (e.key === 'Enter') { next(); return true; }
    return false;
  }

  const actions: Record<string, (el: HTMLElement) => void> = {
    'qz-cat': el => { st.cat = el.dataset.v ?? 'Mixed'; bus.refresh(); },
    'qz-diff': el => { const v = el.dataset.v as Q.Difficulty | 'any'; if (Q.QUIZ_DIFFICULTIES.some(([d]) => d === v)) { st.diff = v; bus.refresh(); } },
    'qz-len': el => { const v = Number(el.dataset.v); if ((LENGTHS as readonly number[]).includes(v)) { st.len = v; bus.refresh(); } },
    'qz-secs': el => { const v = Number(el.dataset.v); if ((TIMERS as readonly number[]).includes(v)) { st.secs = v; bus.refresh(); } },
    'qz-builtin': () => { st.builtIn = !st.builtIn || !S.ws().trivia.length; bus.refresh(); },
    'qz-start': () => {
      const questions = kind === 'math' ? Q.buildMath(st.diff, st.len) : Q.buildTrivia({ category: st.cat, difficulty: st.diff, length: st.len, team: S.ws().trivia, builtIn: st.builtIn || !S.ws().trivia.length });
      if (!questions.length) return void toast('No questions match. Try another category or difficulty.');
      st.round = { questions, index: 0, picked: questions.map(() => null), points: questions.map(() => 0), streak: 0, best: 0, done: false, deadline: Date.now() + st.secs * 1000 };
      bus.refresh();
    },
    'qz-answer': el => answer(Number(el.dataset.i)),
    'qz-next': next,
    'qz-quit': () => { stop(); st.round = null; bus.refresh(); },
    'bank-open': () => bankDialog(),
  };

  return { render, mount, stop, busy: () => false, actions, onKey };
}
