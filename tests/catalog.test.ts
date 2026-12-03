import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cfg, gameById, GAMES, GROUPS, LIVE_MAX_PLAYERS, liveHref, playersLabel } from '../src/core/catalog';
import { CHALLENGE_QUESTIONS_EACH } from '../src/core/engagement';
import { createMemory } from '../src/core/party';
import { HAND_SIZE, MAX_PLAYERS as RUSH_MAX } from '../src/core/rush';
import { DURATIONS } from '../src/core/typing';
import { MAX_FIGHTERS } from '../src/core/typing-fighter';
import { MAX_CARS } from '../src/core/typing-racer';

describe('game catalog', () => {
  it('lists the 15 games once each, in known groups', () => {
    expect(GAMES).toHaveLength(15);
    expect(new Set(GAMES.map(g => g.id)).size).toBe(15);
    const groups = new Set(GROUPS.map(([g]) => g));
    for (const g of GAMES) {
      expect(groups.has(g.group)).toBe(true);
      expect(g.players.min).toBeLessThanOrEqual(g.players.max);
      expect(g.local || g.live).toBeTruthy();
    }
  });

  it('only links to games the live-room server can start', () => {
    const service = readFileSync('lib/rooms/service.mjs', 'utf8');
    const startable = /\[([^\]]+)\]\.includes\(body\.game\)\)error\(409,'CANNOT_START'\)/.exec(service)![1]!.split(',').map(s => s.trim().replace(/'/g, ''));
    for (const g of GAMES.filter(x => x.live)) expect(startable).toContain(g.live);
    expect(liveHref(GAMES.find(g => g.id === 'racer')!)).toBe('./rooms/?game=typing');
    expect(liveHref(GAMES.find(g => g.id === 'cards')!)).toBeNull();
  });

  it('reads typed settings with a fallback', () => {
    expect(cfg<number>('wheel', 'maxEntries', 0)).toBe(24);
    expect(cfg<number>('wheel', 'missing', 7)).toBe(7);
    expect(cfg<boolean>('wheel', 'maxEntries', false)).toBe(false);
    expect(playersLabel(GAMES.find(g => g.id === 'fighter')!)).toBe('2–8 players');
    expect(playersLabel(gameById('trivia')!)).toBe('1 player · 12 live');
    expect(playersLabel(gameById('racer')!)).toBe('2–12 players');
  });

  it('agrees with the limits each engine enforces', () => {
    expect(gameById('fighter')!.players.max).toBe(MAX_FIGHTERS);
    expect(gameById('racer')!.players.max).toBe(MAX_CARS);
    expect(gameById('rush')!.players.max).toBe(RUSH_MAX);
    expect(cfg<number>('rush', 'hand', 0)).toBe(HAND_SIZE);
    expect(cfg<number>('challenge', 'questionsEach', 0)).toBe(CHALLENGE_QUESTIONS_EACH);
    expect(createMemory(['a'], cfg<number>('memory', 'pairs', 0)).deck).toHaveLength(16);
    for (const id of ['type', 'ghost'] as const) expect(DURATIONS).toContain(cfg<number>(id, 'seconds', 0));
    expect(new Set(['wheel', 'race', 'cards'].map(id => cfg<number>(id as 'wheel', 'maxEntries', 0)))).toEqual(new Set([24]));
    const service = readFileSync('lib/rooms/service.mjs', 'utf8');
    expect(service).toContain(`r.players.length>=${LIVE_MAX_PLAYERS}`);
    for (const g of GAMES) expect(g.players.max).toBeLessThanOrEqual(Math.max(LIVE_MAX_PLAYERS, 24));
  });
});
