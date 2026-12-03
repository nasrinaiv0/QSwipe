/**
 * Live typing race for rooms. The server picks one passage for everyone; each player submits finished words in order
 * and the server alone decides what counts: correctness, speed (from its own clock), placings and points. Clients only
 * draw. Submissions are idempotent (a retried batch is accepted once) and progress faster than TYPING_MAX_WPM is
 * rejected as implausible. Only correct words score: a finish ranks by time and earns its bonus only when at least
 * TYPING_FINISH_ACCURACY of the passage was typed correctly, so sending junk words to reach the end wins nothing.
 */
export const TYPING_WORDS = ('the be to of and a in that have it for not on with he as you do at this but his by from they we say her she or ' +
 'an will my one all would there their what so up out if about who get which go me when make can like time no just him know take ' +
 'people into year your good some could them see other than then now look only come its over think also back after use two how our ' +
 'work first well way even new want because any these give day most us great still small large world never under while home place ' +
 'right house point water light story found plan bring river music party team round quick smile happy share learn ready start')
 .split(' ');
export const TYPING_LENGTH = 25;
export const TYPING_COUNTDOWN_MS = 3000;
export const TYPING_LIMIT_MS = 120000;
export const TYPING_MAX_WPM = 250;
/** Most words a single command may carry (the request body limit is 2 KB). */
export const TYPING_BATCH = 12;
const WORD_MAX = 24;
/** The speed check never divides by less than this, so a quick first word is not mistaken for cheating. */
const MIN_ELAPSED_MS = 2000;
const POINTS = [30, 20, 10];
/** Share of the passage that must be typed correctly for a finish to count. */
export const TYPING_FINISH_ACCURACY = 0.9;
const qualified = (q, t) => !!t.finishAt && t.correct >= Math.ceil(q.words.length * TYPING_FINISH_ACCURACY);

export function makeTyping(participants, rand) {
 return {
  words: Array.from({ length: TYPING_LENGTH }, () => TYPING_WORDS[rand(TYPING_WORDS.length)]),
  typists: Object.fromEntries(participants.map(id => [id, { done: 0, correct: 0, chars: 0, typed: 0, finishAt: 0 }])),
 };
}

/**
 * Applies a batch of finished words starting at `from`. Returns 'ok', 'same' (an exact retry of words already
 * counted), 'fast' (implausible speed, nothing applied) or false (out of order, closed, or malformed).
 */
export function typeWords(q, id, from, words, at) {
 const t = q.typists?.[id];
 if (!t || at < q.startsAt || at >= q.endsAt || !Number.isInteger(from) || !Array.isArray(words) || words.length < 1 || words.length > TYPING_BATCH) return false;
 if (words.some(w => typeof w !== 'string' || !w || w.length > WORD_MAX || /[\s\u0000-\u001f\u007f]/.test(w))) return false;
 if (from < t.done) return from + words.length <= t.done ? 'same' : false;
 if (from !== t.done || t.finishAt || from + words.length > q.words.length) return false;
 // Speed is measured on the longer of what was sent and what was asked for, so short junk words are no faster.
 const typed = t.typed + words.reduce((n, w, k) => n + Math.max(w.length, q.words[from + k].length) + 1, 0);
 if (typed / 5 / (Math.max(MIN_ELAPSED_MS, at - q.startsAt) / 60000) > TYPING_MAX_WPM) return 'fast';
 for (const [k, w] of words.entries()) if (w === q.words[from + k]) { t.correct++; t.chars += w.length + 1; }
 t.done += words.length;
 t.typed = typed;
 if (t.done === q.words.length) t.finishAt = at;
 return 'ok';
}

/** Words per minute from correctly typed characters, measured on the server's clock. */
export const typingWpm = (q, t, at) => {
 const ms = (t.finishAt || Math.min(at, q.endsAt)) - q.startsAt;
 return ms > 0 ? Math.round(t.chars / 5 / (ms / 60000)) : 0;
};

/** Accurate finishers by time, then everyone else by correct words, then fewer mistakes. */
export function typingOrder(q) {
 return Object.entries(q.typists).sort(([a, x], [b, y]) => {
  const qx = qualified(q, x), qy = qualified(q, y);
  return (qy ? 1 : 0) - (qx ? 1 : 0) || (qx && qy ? x.finishAt - y.finishAt : 0) ||
   y.correct - x.correct || x.done - y.done || a.localeCompare(b);
 }).map(([id]) => id);
}

/** True once every seated typist has finished (departed players are not waited for) or time is up. */
export function typingOver(q, seated, at) {
 return at >= q.endsAt || Object.entries(q.typists).every(([id, t]) => t.finishAt || !seated.has(id));
}

/** Points: 30/20/10 for the podium among those who typed a correct word, +5 for an accurate finish, +5 for 95% accuracy. */
export function typingPoints(q) {
 const order = typingOrder(q).filter(id => q.typists[id].correct > 0), points = {};
 for (const [id, t] of Object.entries(q.typists)) {
  const place = order.indexOf(id);
  points[id] = (place >= 0 && place < POINTS.length ? POINTS[place] : 0) + (qualified(q, t) ? 5 : 0) + (t.correct && t.correct / t.done >= 0.95 ? 5 : 0);
 }
 return { order, points };
}

/** What every player sees: the passage, live standings and their own progress. */
export function typingView(q, me, at) {
 const order = typingOrder(q);
 return {
  words: q.words,
  racers: order.map(id => {
   const t = q.typists[id];
   return { id, done: t.done, wpm: typingWpm(q, t, at), accuracy: t.done ? Math.round((100 * t.correct) / t.done) : 100, finished: !!t.finishAt };
  }),
  mine: q.typists[me] ? { done: q.typists[me].done, correct: q.typists[me].correct } : null,
 };
}
