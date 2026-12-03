/**
 * Typing Racer rules: cars move by typing. Pure logic with no DOM access, shared by the person and CPU drivers.
 *
 * - Each correct character moves the car forward, multiplied by its momentum.
 * - Momentum builds with every correct word (acceleration) up to a cap; a wrong word stalls the car and resets it.
 * - Correct words typed without a wrong keystroke charge nitro; a full tank gives a short burst at double speed.
 * - The one-time dash skips a word and still moves the car.
 * - The first car across the line wins; everyone else is ranked by finish time, then distance.
 */

export type CarModel = 'coupe' | 'buggy' | 'truck' | 'formula';
export const CAR_MODELS: [CarModel, string][] = [['coupe', 'Coupe'], ['formula', 'Formula'], ['buggy', 'Buggy'], ['truck', 'Truck']];
export type Track = 'city' | 'desert' | 'snow' | 'night';
export const TRACKS: [Track, string][] = [['city', 'City'], ['desert', 'Desert'], ['snow', 'Snow'], ['night', 'Night']];
export const CAR_COLORS = ['#e5484d', '#0a7aff', '#f5b400', '#1baf7a', '#7a5af5', '#f08a00', '#e8559c', '#0e7470', '#3d3d45', '#8a6d4b', '#3aa0ff', '#c2410c'];

export const MAX_CARS = 12;
export const MOMENTUM_STEP = 0.05;
export const MOMENTUM_MAX = 1.6;
export const NITRO_PER_CLEAN = 25;
export const NITRO_MS = 2500;
export const STALL_MS = 700;

export interface Car {
  id: string;
  name: string;
  color: string;
  model: CarModel;
  /** 0 for the person at the keyboard; otherwise the CPU's typing speed in WPM. */
  cpu: number;
  /** Distance covered, in track characters. */
  distance: number;
  momentum: number;
  nitro: number;
  /** Clock time when the current nitro burst ends (0 when off). */
  boostUntil: number;
  /** Clock time when a stall from a wrong word ends. */
  stallUntil: number;
  dashUsed: boolean;
  finish: number | null;
  words: number;
  misses: number;
  /** CPU only: milliseconds of typing banked toward the next character. */
  bank: number;
  /** CPU only: characters left in the word it is "typing" (-1 before its first word). */
  left: number;
}

export interface Race { length: number; cars: Car[]; over: boolean }
export interface CarSpec { name: string; color: string; model: CarModel; cpu: number }

/** Track length for a race of `words` words: an average word plus its space is about six characters. */
export const raceLength = (words: number) => Math.max(30, Math.round(words * 6));

export function createRace(specs: readonly CarSpec[], words = 30): Race {
  if (specs.length < 1 || specs.length > MAX_CARS) throw new Error('A race has 1–12 cars.');
  return {
    length: raceLength(words), over: false,
    cars: specs.map((s, i): Car => ({
      id: `c${i}`, name: s.name.slice(0, 20), color: s.color, model: s.model, cpu: Math.max(0, Math.min(200, Math.round(s.cpu))),
      distance: 0, momentum: 1, nitro: 0, boostUntil: 0, stallUntil: 0, dashUsed: false, finish: null, words: 0, misses: 0, bank: 0, left: -1,
    })),
  };
}

const carById = (r: Race, id: string) => r.cars.find(c => c.id === id);
export const boosted = (c: Car, at: number) => c.boostUntil > at;
export const stalled = (c: Car, at: number) => c.stallUntil > at;

function move(r: Race, c: Car, chars: number, at: number) {
  if (c.finish !== null || r.over) return;
  const gain = chars * c.momentum * (boosted(c, at) ? 2 : 1) * (stalled(c, at) ? 0.4 : 1);
  c.distance = Math.min(r.length, c.distance + gain);
  if (c.distance >= r.length) c.finish = at;
  if (r.cars.every(x => x.finish !== null)) r.over = true;
}

/** A correctly typed character (the person) moves the car. */
export function typeChar(r: Race, id: string, at: number) {
  const c = carById(r, id);
  if (c) move(r, c, 1, at);
}

/** A finished word: a correct word adds its space and builds momentum (and nitro when clean); a wrong one stalls. */
export function finishWord(r: Race, id: string, o: { ok: boolean; clean: boolean; at: number }) {
  const c = carById(r, id);
  if (!c || c.finish !== null) return;
  if (!o.ok) { c.momentum = 1; c.misses++; c.stallUntil = o.at + STALL_MS; return; }
  c.words++;
  c.momentum = Math.min(MOMENTUM_MAX, +(c.momentum + MOMENTUM_STEP).toFixed(2));
  if (o.clean) c.nitro = Math.min(100, c.nitro + NITRO_PER_CLEAN);
  move(r, c, 1, o.at);
}

/** Fires a full nitro tank. */
export function useNitro(r: Race, id: string, at: number): boolean {
  const c = carById(r, id);
  if (!c || c.nitro < 100 || c.finish !== null || boosted(c, at)) return false;
  c.nitro = 0;
  c.boostUntil = at + NITRO_MS;
  return true;
}

/** The one-time dash: skips a word of `chars` characters (plus its space) and still moves the car. */
export function useDash(r: Race, id: string, chars: number, at: number): boolean {
  const c = carById(r, id);
  if (!c || c.dashUsed || c.finish !== null) return false;
  c.dashUsed = true;
  move(r, c, chars + 1, at);
  return true;
}

/** Advances CPU cars by `dt` ms at clock time `at`: steady typing at their speed with occasional wrong words. */
export function tickCpu(r: Race, at: number, dt: number, rand: (n: number) => number) {
  for (const c of r.cars) {
    if (!c.cpu || c.finish !== null || r.over) continue;
    c.bank += dt;
    const perChar = 60000 / (c.cpu * 5);
    while (c.bank >= perChar && c.finish === null) {
      c.bank -= perChar;
      if (c.left <= 0) {
        // Word done (left is -1 before the first word): decide whether it was typed correctly, then start the next.
        if (c.left === 0) finishWord(r, c.id, { ok: rand(100) >= 6, clean: rand(100) >= 25, at });
        if (c.nitro >= 100 && rand(3) === 0) useNitro(r, c.id, at);
        if (!c.dashUsed && rand(400) === 0) useDash(r, c.id, 4, at);
        c.left = 3 + rand(5);
        continue;
      }
      c.left--;
      move(r, c, 1, at);
    }
  }
}

/** Positions: finished cars by finish time, then the rest by distance. */
export function ranking(r: Race): Car[] {
  return [...r.cars].sort((a, b) => {
    if (a.finish !== null && b.finish !== null) return a.finish - b.finish || a.id.localeCompare(b.id);
    if (a.finish !== null) return -1;
    if (b.finish !== null) return 1;
    return b.distance - a.distance || a.id.localeCompare(b.id);
  });
}

export const place = (r: Race, id: string) => ranking(r).findIndex(c => c.id === id) + 1;

/** CPU speeds for each difficulty. */
export const CPU_WPM = { easy: [20, 34], normal: [34, 55], hard: [55, 85] } as const;
export function cpuSpeed(level: keyof typeof CPU_WPM, rand: (n: number) => number) {
  const [lo, hi] = CPU_WPM[level];
  return lo + rand(hi - lo + 1);
}
