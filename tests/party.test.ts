import { describe, expect, it } from 'vitest';
import { actingTeam, charadesWinners, createCharades, createMemory, dealPrompt, endTurn, faceUp, flip, markPrompt, MEMORY_REVEAL_MS, memoryWinners, parsePrompts, roundOf } from '../src/core/party';

const seeded = (seed: number) => {
  let x = seed >>> 0 || 1;
  return (n: number) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
};

describe('memory match', () => {
  it('deals eight pairs on a 4×4 board', () => {
    const g = createMemory(['A'], 8, seeded(1));
    expect(g.deck).toHaveLength(16);
    expect([...g.deck].sort((a, b) => a - b)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]);
    expect(() => createMemory([])).toThrow();
    expect(() => createMemory(['a', 'b', 'c', 'd', 'e'])).toThrow();
  });

  it('keeps the turn on a pair, passes it on a miss and hides misses before the next flip', () => {
    const g = createMemory(['A', 'B'], 8, seeded(2));
    const first = g.deck[0]!, mate = g.deck.indexOf(first, 1), other = g.deck.findIndex(v => v !== first);
    expect(flip(g, 0, 0)).toBe('open');
    expect(flip(g, 0, 0)).toBeNull();
    expect(flip(g, mate, 10)).toBe('match');
    expect(g.players[0]!.pairs).toBe(1);
    expect(g.turn).toBe(0);
    expect(flip(g, 0, 20)).toBeNull();
    const a = g.deck.findIndex((_, i) => !g.matched.includes(i));
    const b = g.deck.findIndex((v, i) => !g.matched.includes(i) && v !== g.deck[a]);
    flip(g, a, 30);
    expect(flip(g, b, 40)).toBe('miss');
    expect(g.turn).toBe(1);
    expect(faceUp(g, a) && faceUp(g, b)).toBe(true);
    expect(flip(g, other, 40 + MEMORY_REVEAL_MS - 1)).toBeNull();
    flip(g, a, 40 + MEMORY_REVEAL_MS);
    expect(faceUp(g, b)).toBe(false);
  });

  it('finishes when every pair is found and names the winners', () => {
    const g = createMemory(['A', 'B'], 8, seeded(3));
    let now = 0;
    for (let v = 0; v < 8; v++) { const [i, j] = g.deck.flatMap((x, k) => (x === v ? [k] : [])); flip(g, i!, now += 1000); flip(g, j!, now += 1000); }
    expect(g.done).toBe(true);
    expect(g.moves).toBe(8);
    expect(memoryWinners(g)).toEqual([0]);
    expect(memoryWinners(createMemory(['A', 'B']))).toEqual([]);
  });
});

describe('charades', () => {
  it('cleans custom prompts', () => {
    expect(parsePrompts(' Dance \n\nDANCE\nx\nSing  a   song\n' + 'y'.repeat(41))).toEqual(['Dance', 'Sing a song']);
  });

  it('rotates teams through timed turns and scores guessed prompts', () => {
    const c = createCharades({ teams: ['Red', 'Blue'], prompts: ['A', 'B', 'C'], rounds: 2, seconds: 60 }, seeded(4));
    expect(c.turns).toBe(4);
    expect(actingTeam(c)).toBe(0);
    dealPrompt(c);
    expect(markPrompt(c, true)).toBe(true);
    expect(markPrompt(c, true)).toBe(false);
    dealPrompt(c);
    markPrompt(c, false);
    dealPrompt(c);
    expect(endTurn(c)).toBe(false);
    expect(c.teams[0]!.score).toBe(1);
    expect(actingTeam(c)).toBe(1);
    expect(roundOf(c)).toBe(1);
    dealPrompt(c); markPrompt(c, true); dealPrompt(c); markPrompt(c, true); endTurn(c);
    expect(roundOf(c)).toBe(2);
    endTurn(c);
    expect(endTurn(c)).toBe(true);
    expect(charadesWinners(c)).toEqual([1]);
    expect(() => createCharades({ teams: ['Solo'], prompts: ['A'], rounds: 1, seconds: 30 })).toThrow();
    expect(() => createCharades({ teams: ['A', 'B'], prompts: [], rounds: 1, seconds: 30 })).toThrow();
  });
});
