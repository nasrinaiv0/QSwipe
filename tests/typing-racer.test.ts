import { describe, expect, it } from 'vitest';
import { createRace, finishWord, MOMENTUM_MAX, NITRO_MS, place, raceLength, ranking, tickCpu, typeChar, useDash, useNitro } from '../src/core/typing-racer';

const seeded = (seed: number) => {
  let x = seed >>> 0 || 1;
  return (n: number) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
};
const solo = (words = 30) => createRace([{ name: 'You', color: '#000', model: 'coupe', cpu: 0 }, { name: 'CPU', color: '#fff', model: 'truck', cpu: 50 }], words);

describe('typing racer', () => {
  it('moves the car per correct character and accelerates with correct words', () => {
    const r = solo();
    for (let i = 0; i < 5; i++) typeChar(r, 'c0', i);
    expect(r.cars[0]!.distance).toBe(5);
    finishWord(r, 'c0', { ok: true, clean: true, at: 10 });
    expect(r.cars[0]!.momentum).toBeCloseTo(1.05);
    for (let i = 0; i < 40; i++) finishWord(r, 'c0', { ok: true, clean: false, at: 20 + i });
    expect(r.cars[0]!.momentum).toBe(MOMENTUM_MAX);
  });

  it('stalls and resets momentum on a wrong word', () => {
    const r = solo();
    finishWord(r, 'c0', { ok: true, clean: true, at: 0 });
    finishWord(r, 'c0', { ok: false, clean: false, at: 100 });
    expect(r.cars[0]).toMatchObject({ momentum: 1, misses: 1 });
    const before = r.cars[0]!.distance;
    typeChar(r, 'c0', 200);
    expect(r.cars[0]!.distance - before).toBeCloseTo(0.4);
  });

  it('charges nitro from clean words and doubles speed while it burns', () => {
    const r = solo();
    expect(useNitro(r, 'c0', 0)).toBe(false);
    for (let i = 0; i < 4; i++) finishWord(r, 'c0', { ok: true, clean: true, at: i });
    expect(useNitro(r, 'c0', 10)).toBe(true);
    const d = r.cars[0]!.distance, m = r.cars[0]!.momentum;
    typeChar(r, 'c0', 11);
    expect(r.cars[0]!.distance - d).toBeCloseTo(2 * m);
    const d2 = r.cars[0]!.distance;
    typeChar(r, 'c0', 11 + NITRO_MS);
    expect(r.cars[0]!.distance - d2).toBeCloseTo(m);
  });

  it('allows one dash and finishes the race at the line', () => {
    const r = createRace([{ name: 'You', color: '#000', model: 'coupe', cpu: 0 }], 5);
    expect(useDash(r, 'c0', 5, 0)).toBe(true);
    expect(useDash(r, 'c0', 5, 1)).toBe(false);
    for (let i = 0; i < raceLength(5); i++) typeChar(r, 'c0', 100 + i);
    expect(r.cars[0]!.finish).not.toBeNull();
    expect(r.cars[0]!.distance).toBe(r.length);
    expect(r.over).toBe(true);
  });

  it('runs CPU cars near their speed and ranks finishers by time', () => {
    const r = createRace(Array.from({ length: 12 }, (_, i) => ({ name: `C${i}`, color: '#000', model: 'buggy' as const, cpu: 30 + i * 5 })), 30);
    const rand = seeded(5);
    let at = 0;
    while (!r.over && at < 600000) { at += 50; tickCpu(r, at, 50, rand); }
    expect(r.over).toBe(true);
    const order = ranking(r);
    expect(order.every((c, i) => i === 0 || c.finish! >= order[i - 1]!.finish!)).toBe(true);
    expect(order[0]!.cpu).toBeGreaterThanOrEqual(70);
    expect(place(r, order[0]!.id)).toBe(1);
    expect(() => createRace([...r.cars, r.cars[0]!].map(c => ({ ...c })))).toThrow();
  });
});
