/**
 * Rules for the pass-and-play party games on one device: Memory Match (4×4, eight pairs, against the clock) and
 * Charades (teams take timed turns acting out prompts). Pure logic with no DOM access.
 */
import { rollIndex, shuffled } from './games';

/* ------------------------------------------------------------------ */
/* Memory Match                                                        */
/* ------------------------------------------------------------------ */

export interface MemoryPlayer { name: string; pairs: number }
export interface Memory {
  /** Symbol index for each card. */
  deck: number[];
  /** Face-up cards that are not matched yet (zero, one or two). */
  open: number[];
  matched: number[];
  players: MemoryPlayer[];
  turn: number;
  moves: number;
  /** Two unmatched cards stay visible until this time; the next flip hides them first. */
  hideAt: number;
  done: boolean;
}
export type FlipResult = 'open' | 'match' | 'miss' | null;
export const MEMORY_REVEAL_MS = 800;

export function createMemory(names: readonly string[], pairs = 8, rand: (n: number) => number = rollIndex): Memory {
  if (names.length < 1 || names.length > 4) throw new Error('Memory Match takes 1–4 players.');
  const ids = Array.from({ length: pairs }, (_, i) => i);
  return { deck: shuffled([...ids, ...ids], rand), open: [], matched: [], players: names.map(name => ({ name: name.slice(0, 20), pairs: 0 })), turn: 0, moves: 0, hideAt: 0, done: false };
}

/** Flips card `i` at time `now`. A pair keeps the turn; a miss shows both cards briefly and passes the turn. */
export function flip(g: Memory, i: number, now: number): FlipResult {
  if (g.done || !Number.isInteger(i) || i < 0 || i >= g.deck.length || g.matched.includes(i) || now < g.hideAt) return null;
  if (g.open.length === 2) { g.open = []; g.hideAt = 0; }
  if (g.open.includes(i)) return null;
  g.open.push(i);
  if (g.open.length < 2) return 'open';
  g.moves++;
  const [a, b] = g.open as [number, number];
  if (g.deck[a] === g.deck[b]) {
    g.matched.push(a, b);
    g.open = [];
    g.players[g.turn]!.pairs++;
    if (g.matched.length === g.deck.length) g.done = true;
    return 'match';
  }
  g.hideAt = now + MEMORY_REVEAL_MS;
  g.turn = (g.turn + 1) % g.players.length;
  return 'miss';
}

/** Card `i` is face up (matched, or open and still visible). */
export const faceUp = (g: Memory, i: number) => g.matched.includes(i) || g.open.includes(i);

/** Ends the game (time is up) and returns the winners' indexes (ties share the win). */
export function memoryWinners(g: Memory): number[] {
  g.done = true;
  const best = Math.max(...g.players.map(p => p.pairs));
  return best > 0 ? g.players.flatMap((p, i) => (p.pairs === best ? [i] : [])) : [];
}

/* ------------------------------------------------------------------ */
/* Charades                                                            */
/* ------------------------------------------------------------------ */

/** Original prompts: everyday things anyone can act out without words. */
export const CHARADES_PROMPTS: Readonly<Record<string, readonly string[]>> = {
  Actions: ['Brushing teeth', 'Riding a bike', 'Making pancakes', 'Walking a dog', 'Building a snowman', 'Flying a kite', 'Washing a car', 'Taking a selfie', 'Planting a tree', 'Climbing a ladder', 'Juggling', 'Ironing a shirt', 'Changing a tyre', 'Blowing up a balloon', 'Wrapping a present'],
  Animals: ['Penguin', 'Kangaroo', 'Elephant', 'Flamingo', 'Snake', 'Crab', 'Monkey', 'Owl', 'Giraffe', 'Octopus', 'Butterfly', 'Turtle', 'Frog', 'Horse', 'Shark'],
  Jobs: ['Chef', 'Pilot', 'Dentist', 'Firefighter', 'Photographer', 'Lifeguard', 'Magician', 'Painter', 'Mail carrier', 'Barber', 'Conductor', 'Gardener', 'Astronaut', 'Waiter', 'Referee'],
  Sports: ['Bowling', 'Surfing', 'Archery', 'Skiing', 'Boxing', 'Golf', 'Rowing', 'Fencing', 'Swimming', 'Weightlifting', 'Ice skating', 'Basketball', 'Yoga', 'Table tennis', 'Diving'],
  Objects: ['Umbrella', 'Toaster', 'Vacuum cleaner', 'Telescope', 'Hairdryer', 'Stapler', 'Hammock', 'Typewriter', 'Lawn mower', 'Microwave', 'Scissors', 'Trampoline', 'Camera', 'Ceiling fan', 'Alarm clock'],
};
export const CHARADES_CATEGORIES = Object.keys(CHARADES_PROMPTS);

/** Custom prompts, one per line: trimmed, deduplicated, 2–40 characters, at most 200. */
export function parsePrompts(text: string): string[] {
  const seen = new Set<string>(), out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const p = line.replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/\s+/g, ' ');
    if (p.length < 2 || p.length > 40 || seen.has(p.toLowerCase())) continue;
    seen.add(p.toLowerCase());
    out.push(p);
    if (out.length === 200) break;
  }
  return out;
}

export interface CharadesTeam { name: string; score: number }
export interface Charades {
  teams: CharadesTeam[];
  deck: string[];
  /** Turns played so far; the team acting is turns % teams. */
  turn: number;
  turns: number;
  seconds: number;
  /** Prompts shown in the current turn, with whether each was guessed. */
  current: { prompt: string; got: boolean | null }[];
  done: boolean;
}

export function createCharades(o: { teams: readonly string[]; prompts: readonly string[]; rounds: number; seconds: number }, rand: (n: number) => number = rollIndex): Charades {
  const teams = o.teams.map(t => t.trim().slice(0, 20)).filter(Boolean);
  if (teams.length < 2 || teams.length > 4) throw new Error('Charades takes 2–4 teams.');
  if (o.prompts.length < 1) throw new Error('Add at least one prompt.');
  return { teams: teams.map(name => ({ name, score: 0 })), deck: shuffled(o.prompts, rand), turn: 0, turns: Math.max(1, o.rounds) * teams.length, seconds: o.seconds, current: [], done: false };
}

export const actingTeam = (c: Charades) => c.turn % c.teams.length;
export const roundOf = (c: Charades) => Math.floor(c.turn / c.teams.length) + 1;

/** Deals the next prompt into the turn (the deck reshuffles itself by cycling when it runs out). */
export function dealPrompt(c: Charades): string {
  const prompt = c.deck.shift()!;
  c.deck.push(prompt);
  c.current.push({ prompt, got: null });
  return prompt;
}

/** Marks the prompt being acted: guessed scores a point for the acting team; skipped scores nothing. */
export function markPrompt(c: Charades, got: boolean): boolean {
  const last = c.current.at(-1);
  if (!last || last.got !== null || c.done) return false;
  last.got = got;
  if (got) c.teams[actingTeam(c)]!.score++;
  return true;
}

/** Ends the turn (time is up); the prompt still showing counts as skipped. Returns true when the game is over. */
export function endTurn(c: Charades): boolean {
  const last = c.current.at(-1);
  if (last && last.got === null) last.got = false;
  c.turn++;
  c.current = [];
  if (c.turn >= c.turns) c.done = true;
  return c.done;
}

export function charadesWinners(c: Charades): number[] {
  const best = Math.max(...c.teams.map(t => t.score));
  return best > 0 ? c.teams.flatMap((t, i) => (t.score === best ? [i] : [])) : [];
}
