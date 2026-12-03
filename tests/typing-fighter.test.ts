import { describe, expect, it } from 'vitest';
import {
  BLOCK_WINDOW_MS, createFight, damage, endRound, nextRound, resolveThreat, roundWinner, setTarget, special, standings, strike, teamHp, tickCpu, tryBlock, windUp,
} from '../src/core/typing-fighter';

const seeded = (seed: number) => {
  let x = seed >>> 0 || 1;
  return (n: number) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
};
const duel = (o = {}) => createFight([{ name: 'You', style: 'blaze', cpu: 0 }, { name: 'CPU', style: 'volt', cpu: 40 }], o);

describe('typing fighter', () => {
  it('hits harder with speed and combos, and specials hit hardest', () => {
    expect(damage(20, 1)).toBeLessThan(damage(80, 1));
    expect(damage(40, 1)).toBeLessThan(damage(40, 10));
    expect(damage(40, 10, true)).toBeGreaterThan(damage(40, 10) * 2);
    expect(damage(400, 400)).toBe(4 + 10 + 8);
  });

  it('strikes on correct words and breaks the combo on a wrong word', () => {
    const f = duel();
    const hit = strike(f, 'f0', { ok: true, clean: true, wpm: 60, at: 100 });
    expect(hit).toMatchObject({ from: 'f0', to: 'f1', amount: damage(60, 1), special: false });
    expect(f.fighters[1]!.hp).toBe(100 - damage(60, 1));
    strike(f, 'f0', { ok: true, clean: false, wpm: 60, at: 200 });
    expect(f.fighters[0]!.combo).toBe(2);
    expect(strike(f, 'f0', { ok: false, clean: false, wpm: 60, at: 300 })).toBeNull();
    expect(f.fighters[0]).toMatchObject({ combo: 0, misses: 1, words: 2 });
  });

  it('charges the special only from clean words and spends it on one heavy hit', () => {
    const f = duel();
    for (let i = 0; i < 4; i++) strike(f, 'f0', { ok: true, clean: true, wpm: 50, at: i });
    expect(special(f, 'f0', { wpm: 50, at: 5 })).toBeNull();
    strike(f, 'f0', { ok: true, clean: false, wpm: 50, at: 6 });
    expect(f.fighters[0]!.charge).toBe(80);
    strike(f, 'f0', { ok: true, clean: true, wpm: 50, at: 7 });
    const hit = special(f, 'f0', { wpm: 50, at: 8 });
    expect(hit?.special).toBe(true);
    expect(f.fighters[0]!.charge).toBe(0);
  });

  it('knocks out at zero HP, ends the round and starts the next one healed', () => {
    const f = duel({ hp: 20, rounds: 3 });
    while (!f.fighters[1]!.ko) strike(f, 'f0', { ok: true, clean: false, wpm: 100, at: 1 });
    expect(f.fighters[1]!.hp).toBe(0);
    expect(roundWinner(f, 1)).toBe(0);
    expect(endRound(f, 0)).toBeNull();
    nextRound(f);
    expect(f.round).toBe(2);
    expect(f.fighters.every(x => x.hp === 20 && !x.ko)).toBe(true);
    expect(endRound(f, 0)).toBe(0);
    expect(f.over).toBe(true);
  });

  it('awards a timed-out round to the side with more HP left, or a draw', () => {
    const f = duel();
    expect(roundWinner(f, f.roundMs)).toBe(-1);
    strike(f, 'f1', { ok: true, clean: false, wpm: 40, at: 1 });
    expect(roundWinner(f, f.roundMs - 1)).toBeNull();
    expect(roundWinner(f, f.roundMs)).toBe(1);
  });

  it('blocks a wound-up attack with the block word, and lands it after the deadline otherwise', () => {
    const f = duel(), rand = seeded(3);
    const t = windUp(f, 1000, rand)!;
    expect(t).toMatchObject({ from: 'f1', to: 'f0' });
    expect(tryBlock(f, 'f0', 'nope', 1500)).toBe(false);
    expect(tryBlock(f, 'f0', t.word, 1500)).toBe(true);
    expect(f.fighters[0]).toMatchObject({ hp: 100, blocks: 1 });
    const t2 = windUp(f, 2000, rand)!;
    expect(resolveThreat(f, 2000 + BLOCK_WINDOW_MS)).toBeNull();
    const hit = resolveThreat(f, 2001 + BLOCK_WINDOW_MS)!;
    expect(hit.amount).toBe(t2.damage);
    expect(f.fighters[0]!.hp).toBe(100 - t2.damage);
  });

  it('runs CPU opponents at their speed and supports teams of up to eight', () => {
    const specs = Array.from({ length: 8 }, (_, i) => ({ name: `P${i}`, style: 'kite', cpu: i ? 40 : 0 }));
    const f = createFight(specs, { mode: 'teams' });
    expect(new Set(f.fighters.map(x => x.team))).toEqual(new Set([0, 1]));
    const rand = seeded(9);
    for (let at = 0; at < 6000; at += 100) tickCpu(f, at, 100, rand);
    // Seven CPUs at 40 wpm type about four words each in six seconds.
    const cpuWords = f.fighters.filter(x => x.cpu).reduce((n, x) => n + x.words + x.misses, 0);
    expect(cpuWords).toBeGreaterThanOrEqual(7 * 3);
    expect(cpuWords).toBeLessThanOrEqual(7 * 4);
    expect(teamHp(f, 0)).toBeLessThan(4 * 100);
    expect(() => createFight([...specs, specs[0]!])).toThrow();
    expect(() => createFight([{ name: 'A', style: 'x', cpu: 0 }, { name: 'B', style: 'x', cpu: 0, team: 0 }], { mode: 'teams' })).toThrow();
  });

  it('lets people pick a target in a free-for-all and ranks winners first', () => {
    const f = createFight([{ name: 'You', style: 'blaze', cpu: 0 }, { name: 'A', style: 'volt', cpu: 30 }, { name: 'B', style: 'frost', cpu: 30 }]);
    expect(setTarget(f, 'f0', 'f2')).toBe(true);
    expect(setTarget(f, 'f0', 'f0')).toBe(false);
    strike(f, 'f0', { ok: true, clean: false, wpm: 50, at: 1 });
    expect(f.fighters[2]!.hp).toBeLessThan(100);
    expect(standings(f, 0)[0]!.id).toBe('f0');
  });
});
