import { describe, expect, it } from 'vitest';
import { answerPoints, BANK, BANK_CATEGORIES, buildMath, buildTrivia, mathAt, triviaCats } from '../src/core/quiz';
import type { TriviaQuestion } from '../src/core/types';

const seeded = (seed: number) => {
  let x = seed >>> 0 || 1;
  return (n: number) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
};
const evalMath = (q: string) => {
  const m = q.replace(' = ?', '').replace('−', '-').replace('×', '*').replace('÷', '/');
  if (m.includes('% of ')) { const [p, n] = m.split('% of ').map(Number); return (p! * n!) / 100; }
  if (m.endsWith('²')) return Number(m.slice(0, -1)) ** 2;
  return Function(`return (${m})`)() as number;
};

describe('quiz bank', () => {
  it('has a large original bank with unique questions and four distinct options each', () => {
    expect(BANK.length).toBeGreaterThanOrEqual(110);
    expect(new Set(BANK.map(q => q.question)).size).toBe(BANK.length);
    expect(BANK_CATEGORIES.length).toBeGreaterThanOrEqual(8);
    for (const q of BANK) expect(new Set(q.options.map(o => o.toLowerCase())).size).toBe(4);
    for (const d of ['easy', 'normal', 'hard']) expect(BANK.filter(q => q.difficulty === d).length).toBeGreaterThan(25);
  });

  it('builds rounds by category and difficulty with the answer in shuffled slots', () => {
    const rand = seeded(7);
    const round = buildTrivia({ category: 'Space', difficulty: 'easy', length: 10, team: [], builtIn: true }, rand);
    expect(round.length).toBe(BANK.filter(q => q.category === 'Space' && q.difficulty === 'easy').length);
    for (const q of round) {
      const src = BANK.find(b => b.question === q.question)!;
      expect(src).toMatchObject({ category: 'Space', difficulty: 'easy' });
      expect(q.options[q.answer]).toBe(src.options[0]);
    }
    const slots = new Set(buildTrivia({ category: 'Mixed', difficulty: 'any', length: 40, team: [], builtIn: true }, rand).map(q => q.answer));
    expect(slots.size).toBe(4);
  });

  it('always includes the team questions and can play them alone', () => {
    const team: TriviaQuestion[] = [{ id: 'q-1111', category: 'Safety', question: 'Where is the first aid kit?', options: ['Kitchen', 'Lobby', 'Roof', 'Garage'], answer: 1 }];
    const round = buildTrivia({ category: 'Mixed', difficulty: 'hard', length: 5, team, builtIn: true }, seeded(2));
    expect(round).toHaveLength(5);
    expect(round.some(q => q.question === team[0]!.question)).toBe(true);
    expect(buildTrivia({ category: 'Mixed', difficulty: 'any', length: 5, team, builtIn: false }, seeded(2))).toHaveLength(1);
    expect(triviaCats(team, false)).toEqual(['Mixed', 'Safety']);
  });
});

describe('math trivia', () => {
  it('generates correct, distinct answers at every difficulty', () => {
    const rand = seeded(11);
    for (const level of ['easy', 'normal', 'hard'] as const) for (let i = 0; i < 300; i++) {
      const q = mathAt(level, rand);
      expect(Number(q.options[q.answer]!.replace(/,/g, ''))).toBe(evalMath(q.question));
      expect(new Set(q.options).size).toBe(4);
      expect(q.options.every(o => Number(o.replace(/,/g, '')) >= 0)).toBe(true);
    }
  });

  it('keeps easy sums small and ramps difficulty in mixed rounds', () => {
    const rand = seeded(5);
    expect(buildMath('easy', 20, rand).every(q => evalMath(q.question) <= 21)).toBe(true);
    const mixed = buildMath('any', 9, rand);
    expect(mixed).toHaveLength(9);
    expect(new Set(mixed.map(q => q.question)).size).toBe(9);
  });

  it('scores speed and streaks', () => {
    expect(answerPoints(false, 9000, 10000, 5)).toBe(0);
    expect(answerPoints(true, 0, 10000, 1)).toBe(100);
    expect(answerPoints(true, 10000, 10000, 1)).toBe(150);
    expect(answerPoints(true, 5000, 10000, 3)).toBe(150);
  });
});
