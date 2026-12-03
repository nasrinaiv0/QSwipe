/**
 * Typing Fighter rules: pure, deterministic given a random source, with no DOM access. The view feeds it typed words
 * (from the shared typing engine) and a clock; CPU opponents are simulated here so every fighter follows the same rules.
 *
 * - A correct word strikes the opponent. Damage grows with typing speed and with the combo of correct words in a row.
 * - A wrong word breaks the combo and wastes the strike.
 * - Correct words typed without a single wrong keystroke charge the special; a full charge is spent on a heavy hit.
 * - Opponents wind up heavy attacks. A short block word appears; typing it before the deadline blocks the hit.
 * - A fighter at 0 HP is knocked out. A round ends when one side is out or time runs out (more HP left wins it).
 * - Rounds are best-of; teams share the result (individual fights put every fighter on their own side).
 */

export type FightMode = 'solo' | 'teams';
export type Arena = 'dojo' | 'neon' | 'rooftop' | 'volcano';
export const ARENAS: [Arena, string][] = [['dojo', 'Dojo'], ['neon', 'Neon'], ['rooftop', 'Rooftop'], ['volcano', 'Volcano']];

export interface FighterStyle { id: string; name: string; color: string; trim: string }
/** Original fighter designs (drawn in ui/fighters.ts). */
export const STYLES: readonly FighterStyle[] = [
  { id: 'blaze', name: 'Blaze', color: '#e5484d', trim: '#ffd166' },
  { id: 'volt', name: 'Volt', color: '#f5b400', trim: '#1b1b1f' },
  { id: 'frost', name: 'Frost', color: '#3aa0ff', trim: '#e6f4ff' },
  { id: 'jade', name: 'Jade', color: '#1baf7a', trim: '#0b3d2c' },
  { id: 'shade', name: 'Shade', color: '#5b4bd6', trim: '#c9c2ff' },
  { id: 'rook', name: 'Rook', color: '#8a6d4b', trim: '#f2e3cf' },
  { id: 'nova', name: 'Nova', color: '#e8559c', trim: '#ffe0ef' },
  { id: 'kite', name: 'Kite', color: '#0e7470', trim: '#b8f0ea' },
];

export const MAX_FIGHTERS = 8;
export const SPECIAL_COST = 100;
/** Charge gained per clean word: five clean words in a row fill the special. */
export const CHARGE_PER_CLEAN = 20;
export const BLOCK_WINDOW_MS = 3200;

export interface Fighter {
  id: string;
  name: string;
  style: string;
  /** Side: fighters with the same team fight together. */
  team: number;
  /** 0 for the person at the keyboard; otherwise the CPU's typing speed in WPM. */
  cpu: number;
  hp: number;
  combo: number;
  charge: number;
  ko: boolean;
  /** Totals over the whole match. */
  dealt: number;
  words: number;
  misses: number;
  blocks: number;
  specials: number;
  /** CPU only: milliseconds of typing banked toward the next word. */
  bank: number;
  /** Opponent this fighter is attacking. */
  target: string | null;
}

export interface Threat { from: string; to: string; word: string; deadline: number; damage: number }
export interface Hit { at: number; from: string; to: string; amount: number; special: boolean; blocked: boolean; ko: boolean }

export interface Fight {
  mode: FightMode;
  hp: number;
  rounds: number;
  roundMs: number;
  round: number;
  /** Rounds won per team. */
  wins: Record<number, number>;
  fighters: Fighter[];
  threat: Threat | null;
  /** Clock time (ms since the round began) when the next CPU heavy attack winds up. */
  nextThreat: number;
  log: Hit[];
  /** Team that won each finished round, or -1 for a drawn round. */
  results: number[];
  over: boolean;
}

export interface FighterSpec { name: string; style: string; cpu: number; team?: number }

const BLOCK_WORDS = ['block', 'guard', 'dodge', 'parry', 'duck', 'shield', 'brace', 'evade', 'cover', 'stand'];

/** Damage for a correct word: a base hit, a speed bonus and a combo bonus; specials hit far harder. */
export function damage(wpm: number, combo: number, special = false): number {
  const speed = Math.min(10, Math.max(0, Math.floor(wpm / 10)));
  const chain = Math.min(8, Math.floor(Math.max(0, combo - 1) / 3) * 2);
  const base = 4 + speed + chain;
  return special ? Math.round(base * 2.5) + 6 : base;
}

export function createFight(specs: readonly FighterSpec[], o: { mode?: FightMode; hp?: number; rounds?: number; roundMs?: number } = {}): Fight {
  if (specs.length < 2 || specs.length > MAX_FIGHTERS) throw new Error('A fight needs 2–8 fighters.');
  const mode = o.mode ?? 'solo', hp = o.hp ?? 100;
  const fighters = specs.map((s, i): Fighter => ({
    id: `f${i}`, name: s.name.slice(0, 20), style: STYLES.some(x => x.id === s.style) ? s.style : STYLES[i % STYLES.length]!.id,
    team: mode === 'teams' ? (s.team ?? (i % 2)) : i, cpu: Math.max(0, Math.min(200, Math.round(s.cpu))),
    hp, combo: 0, charge: 0, ko: false, dealt: 0, words: 0, misses: 0, blocks: 0, specials: 0, bank: 0, target: null,
  }));
  if (new Set(fighters.map(f => f.team)).size < 2) throw new Error('A fight needs two sides.');
  const fight: Fight = { mode, hp, rounds: o.rounds ?? 3, roundMs: o.roundMs ?? 60000, round: 1, wins: {}, fighters, threat: null, nextThreat: 6000, log: [], results: [], over: false };
  retarget(fight);
  return fight;
}

const alive = (f: Fight) => f.fighters.filter(x => !x.ko);
export const teams = (f: Fight) => [...new Set(f.fighters.map(x => x.team))];
export const teamHp = (f: Fight, team: number) => f.fighters.filter(x => x.team === team).reduce((n, x) => n + x.hp, 0);
export const byId = (f: Fight, id: string) => f.fighters.find(x => x.id === id);
/** Teams with at least one fighter standing. */
export const standing = (f: Fight) => [...new Set(alive(f).map(x => x.team))];

/** Points every fighter at the weakest standing opponent (focus fire), keeping a valid current target. */
export function retarget(f: Fight) {
  for (const x of f.fighters) {
    const cur = x.target ? byId(f, x.target) : undefined;
    if (cur && !cur.ko && cur.team !== x.team) continue;
    const foes = alive(f).filter(y => y.team !== x.team).sort((a, b) => a.hp - b.hp || a.id.localeCompare(b.id));
    x.target = foes[0]?.id ?? null;
  }
}

/** Chooses who a fighter attacks (people can switch targets in free-for-all fights). */
export function setTarget(f: Fight, id: string, target: string): boolean {
  const x = byId(f, id), y = byId(f, target);
  if (!x || !y || y.ko || y.team === x.team || x.ko) return false;
  x.target = y.id;
  return true;
}

function land(f: Fight, from: Fighter, amount: number, special: boolean, at: number): Hit | null {
  const to = from.target ? byId(f, from.target) : undefined;
  if (!to || to.ko || from.ko) return null;
  const dealt = Math.min(to.hp, amount);
  to.hp -= dealt;
  from.dealt += dealt;
  const ko = to.hp <= 0;
  if (ko) { to.ko = true; to.hp = 0; if (f.threat && (f.threat.from === to.id || f.threat.to === to.id)) f.threat = null; retarget(f); }
  const hit: Hit = { at, from: from.id, to: to.id, amount: dealt, special, blocked: false, ko };
  f.log.push(hit);
  if (f.log.length > 60) f.log.shift();
  return hit;
}

/**
 * A fighter finished a word. Correct words strike (and clean ones charge the special); a wrong word breaks the combo.
 * Returns the hit, or null when nothing landed.
 */
export function strike(f: Fight, id: string, o: { ok: boolean; clean: boolean; wpm: number; at: number }): Hit | null {
  const x = byId(f, id);
  if (!x || x.ko || f.over) return null;
  if (!o.ok) { x.combo = 0; x.misses++; return null; }
  x.combo++; x.words++;
  if (o.clean) x.charge = Math.min(SPECIAL_COST, x.charge + CHARGE_PER_CLEAN);
  return land(f, x, damage(o.wpm, x.combo), false, o.at);
}

/** Spends a full charge on a heavy hit. */
export function special(f: Fight, id: string, o: { wpm: number; at: number }): Hit | null {
  const x = byId(f, id);
  if (!x || x.ko || f.over || x.charge < SPECIAL_COST) return null;
  x.charge = 0; x.specials++;
  return land(f, x, damage(o.wpm, x.combo, true), true, o.at);
}

/** Starts a CPU wind-up aimed at a person; they block by typing the block word before the deadline. */
export function windUp(f: Fight, at: number, rand: (n: number) => number): Threat | null {
  if (f.threat || f.over) return null;
  const people = alive(f).filter(x => !x.cpu);
  const attackers = alive(f).filter(x => x.cpu && people.some(p => p.team !== x.team));
  if (!people.length || !attackers.length) return null;
  const from = attackers[rand(attackers.length)]!, foes = people.filter(p => p.team !== from.team), to = foes[rand(foes.length)]!;
  f.threat = { from: from.id, to: to.id, word: BLOCK_WORDS[rand(BLOCK_WORDS.length)]!, deadline: at + BLOCK_WINDOW_MS, damage: damage(from.cpu, 6, true) };
  return f.threat;
}

/** Checks a typed word against the open block challenge. A match blocks the hit (and builds charge). */
export function tryBlock(f: Fight, id: string, word: string, at: number): boolean {
  const t = f.threat;
  if (!t || t.to !== id || at > t.deadline || word.toLowerCase() !== t.word) return false;
  const x = byId(f, id)!;
  x.blocks++;
  x.charge = Math.min(SPECIAL_COST, x.charge + CHARGE_PER_CLEAN);
  f.log.push({ at, from: t.from, to: t.to, amount: 0, special: true, blocked: true, ko: false });
  f.threat = null;
  return true;
}

/** Lands an unblocked heavy attack once its deadline passes. */
export function resolveThreat(f: Fight, at: number): Hit | null {
  const t = f.threat;
  if (!t || at <= t.deadline) return null;
  f.threat = null;
  const from = byId(f, t.from), to = byId(f, t.to);
  if (!from || !to || from.ko || to.ko) return null;
  const prev = from.target;
  from.target = to.id;
  const hit = land(f, from, t.damage, true, at);
  if (prev && byId(f, prev) && !byId(f, prev)!.ko) from.target = prev;
  if (to.combo) to.combo = 0;
  return hit;
}

/**
 * Advances CPU fighters by `dt` ms of a round at clock time `at`: each types at its speed with occasional slips,
 * spends full charges, and sometimes winds up a blockable heavy attack. Returns the hits that landed.
 */
export function tickCpu(f: Fight, at: number, dt: number, rand: (n: number) => number): Hit[] {
  const hits: Hit[] = [];
  if (f.over) return hits;
  for (const x of alive(f)) {
    if (!x.cpu) continue;
    x.bank += dt;
    const perWord = 60000 / x.cpu;
    while (x.bank >= perWord && !x.ko && !f.over) {
      x.bank -= perWord;
      const ok = rand(100) >= 7, clean = ok && rand(100) >= 20;
      const hit = strike(f, x.id, { ok, clean, wpm: x.cpu, at });
      if (hit) hits.push(hit);
      if (x.charge >= SPECIAL_COST) { const s = special(f, x.id, { wpm: x.cpu, at }); if (s) hits.push(s); }
      if (standing(f).length < 2) break;
    }
  }
  if (at >= f.nextThreat && !f.threat) {
    windUp(f, at, rand);
    f.nextThreat = at + 7000 + rand(5000);
  }
  const landed = resolveThreat(f, at);
  if (landed) hits.push(landed);
  return hits;
}

/** The team that wins the round now (one side left standing, or most HP when time is up), -1 for a draw, null if it goes on. */
export function roundWinner(f: Fight, at: number): number | null {
  const up = standing(f);
  if (up.length === 1) return up[0]!;
  if (up.length === 0) return -1;
  if (at < f.roundMs) return null;
  const share = (team: number) => teamHp(f, team) / (f.fighters.filter(x => x.team === team).length * f.hp);
  const ranked = up.map(t => [t, share(t)] as const).sort((a, b) => b[1] - a[1]);
  return ranked[0]![1] === ranked[1]![1] ? -1 : ranked[0]![0];
}

const needed = (f: Fight) => Math.floor(f.rounds / 2) + 1;

/** Records a finished round. Returns the match winner's team once someone has won enough rounds (or the last round is played). */
export function endRound(f: Fight, winner: number): number | null {
  f.results.push(winner);
  if (winner >= 0) f.wins[winner] = (f.wins[winner] ?? 0) + 1;
  f.threat = null;
  const best = Math.max(0, ...Object.values(f.wins));
  if (best >= needed(f) || f.results.length >= f.rounds) {
    f.over = true;
    const leaders = Object.entries(f.wins).filter(([, w]) => w === best).map(([t]) => Number(t));
    return best > 0 && leaders.length === 1 ? leaders[0]! : -1;
  }
  return null;
}

/** Heals everyone and starts the next round. */
export function nextRound(f: Fight) {
  f.round++;
  f.threat = null;
  f.nextThreat = 6000;
  for (const x of f.fighters) Object.assign(x, { hp: f.hp, ko: false, combo: 0, charge: Math.min(x.charge, 60), bank: 0, target: null });
  retarget(f);
}

/** Final standings: winners first, then by damage dealt. */
export function standings(f: Fight, winner: number) {
  return [...f.fighters].sort((a, b) => Number(b.team === winner) - Number(a.team === winner) || b.dealt - a.dealt || a.id.localeCompare(b.id));
}

/** CPU speeds for each difficulty. */
export const CPU_WPM = { easy: [22, 34], normal: [36, 52], hard: [55, 80] } as const;
export function cpuSpeed(level: keyof typeof CPU_WPM, rand: (n: number) => number) {
  const [lo, hi] = CPU_WPM[level];
  return lo + rand(hi - lo + 1);
}
