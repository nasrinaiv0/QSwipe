/**
 * The one list of QSwipe games. Navigation, player limits, timers and other defaults come from here
 * instead of being hard-coded in each view. `players` is what one device supports; `live` names the game in the
 * live-room service (public/rooms), whose server enforces its own limits (lib/rooms, LIVE_MAX_PLAYERS per room).
 * Where an engine keeps its own constant, tests/catalog.test.ts checks the two agree.
 */

export type GameId =
  | 'wheel' | 'race' | 'cards'
  | 'trivia' | 'math'
  | 'type' | 'fighter' | 'racer' | 'ghost'
  | 'rush' | 'memory' | 'bingo'
  | 'charades' | 'drawing'
  | 'challenge';

export type GameGroup = 'party' | 'quiz' | 'typing' | 'board' | 'social' | 'team';

export interface GameDef {
  id: GameId;
  name: string;
  /** Two or three words for the catalog card. */
  blurb: string;
  icon: string;
  /** Tile colour for the catalog icon. */
  tint: string;
  group: GameGroup;
  /** Playable on this device. */
  local: boolean;
  /** Live-room game id, or null when the game has no live version yet. */
  live: string | null;
  /** Players on one device. */
  players: { min: number; max: number };
  /** Defaults the game's view reads with cfg(); only keys some view actually reads. */
  config: Readonly<Record<string, number | boolean | string>>;
}

export const GROUPS: [GameGroup, string][] = [
  ['party', 'Quick picks'], ['typing', 'Typing'], ['quiz', 'Quiz'], ['board', 'Cards & boards'], ['social', 'Act & draw'], ['team', 'Team'],
];

export const GAMES: readonly GameDef[] = [
  { id: 'wheel', name: 'Spin the Wheel', blurb: 'Random pick', icon: 'wheel', tint: '#0a7aff', group: 'party', local: true, live: 'wheel', players: { min: 2, max: 24 }, config: { maxEntries: 24, turns: 6, spinMs: 4800 } },
  { id: 'race', name: 'Duck Race', blurb: 'Race on water', icon: 'flag', tint: '#1f9bd6', group: 'party', local: true, live: 'race', players: { min: 2, max: 24 }, config: { maxEntries: 24 } },
  { id: 'cards', name: 'Pick a Card', blurb: 'Shuffle & flip', icon: 'cards', tint: '#5856d6', group: 'party', local: true, live: null, players: { min: 2, max: 24 }, config: { maxEntries: 24 } },
  { id: 'type', name: 'Classic Typing', blurb: '1–10 min tests', icon: 'keyboard', tint: '#28b04f', group: 'typing', local: true, live: 'typing', players: { min: 1, max: 4 }, config: { seconds: 60 } },
  { id: 'fighter', name: 'Typing Fighter', blurb: 'Type to strike', icon: 'flame', tint: '#e5484d', group: 'typing', local: true, live: null, players: { min: 2, max: 8 }, config: { rounds: 3, roundSeconds: 60, hp: 100 } },
  { id: 'racer', name: 'Typing Racer', blurb: 'Type to drive', icon: 'wind', tint: '#f08a00', group: 'typing', local: true, live: 'typing', players: { min: 2, max: 12 }, config: { words: 30 } },
  { id: 'ghost', name: 'Ghost Race', blurb: 'Beat your best', icon: 'history', tint: '#8e8e93', group: 'typing', local: true, live: null, players: { min: 1, max: 1 }, config: { seconds: 60 } },
  { id: 'trivia', name: 'Trivia', blurb: 'General knowledge', icon: 'bulb', tint: '#eda100', group: 'quiz', local: true, live: 'custom_trivia', players: { min: 1, max: 1 }, config: { questions: 10, seconds: 20 } },
  { id: 'math', name: 'Math Trivia', blurb: 'Quick sums', icon: 'target', tint: '#0e7470', group: 'quiz', local: true, live: 'trivia', players: { min: 1, max: 1 }, config: { questions: 10, seconds: 15 } },
  { id: 'rush', name: 'Color Rush', blurb: 'Match colours', icon: 'sparkles', tint: '#d1264f', group: 'board', local: true, live: null, players: { min: 2, max: 4 }, config: { hand: 7 } },
  { id: 'memory', name: 'Memory Match', blurb: 'Find the pairs', icon: 'layout', tint: '#7a5af5', group: 'board', local: true, live: 'memory', players: { min: 1, max: 4 }, config: { pairs: 8, seconds: 60 } },
  { id: 'bingo', name: 'Bingo', blurb: 'Live rooms', icon: 'grid', tint: '#b45400', group: 'board', local: false, live: 'bingo', players: { min: 2, max: 12 }, config: {} },
  { id: 'charades', name: 'Charades', blurb: 'Act it out', icon: 'hand', tint: '#c2410c', group: 'social', local: true, live: 'charades', players: { min: 2, max: 12 }, config: { seconds: 60, rounds: 6 } },
  { id: 'drawing', name: 'Drawing & Guessing', blurb: 'Live rooms', icon: 'edit', tint: '#be185d', group: 'social', local: false, live: 'drawing', players: { min: 2, max: 12 }, config: {} },
  { id: 'challenge', name: 'Team Challenges', blurb: 'Daily points', icon: 'trophy', tint: '#1a7f37', group: 'team', local: true, live: null, players: { min: 2, max: 8 }, config: { questionsEach: 5 } },
];

export const gameById = (id: string): GameDef | undefined => GAMES.find(g => g.id === id);

/** Typed default for a game setting, so views never hard-code limits. */
export function cfg<T extends number | boolean | string>(id: GameId, key: string, fallback: T): T {
  const v = gameById(id)?.config[key];
  return (typeof v === typeof fallback ? v : fallback) as T;
}

/** Most players in one live room (lib/rooms/service.mjs refuses a 13th join). */
export const LIVE_MAX_PLAYERS = 12;

/** "2–8 players", plus the live-room size when a live version holds more than one device does. */
export function playersLabel(g: GameDef): string {
  const here = g.players.min === g.players.max ? `${g.players.min} player${g.players.min === 1 ? '' : 's'}` : `${g.players.min}–${g.players.max} players`;
  return g.live && g.players.max < LIVE_MAX_PLAYERS ? `${here} · ${LIVE_MAX_PLAYERS} live` : here;
}

/** Link to a game in the live-room app, which highlights it in the lobby. */
export const liveHref = (g: GameDef) => (g.live ? `./rooms/?game=${encodeURIComponent(g.live)}` : null);
