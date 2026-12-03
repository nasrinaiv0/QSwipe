import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cfg, GAMES, GROUPS, liveHref, playersLabel } from '../src/core/catalog';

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
  });
});
