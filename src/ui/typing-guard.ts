/**
 * When any typing game last took a keystroke. Typists keep going for a beat after time runs out or they cross the line,
 * when the input has already gone; the app's single-key shortcuts check `recentlyTyped()` and ignore those keys instead
 * of navigating away. Kept tiny and separate so the shell can import it without loading the games.
 */
let last = -Infinity;

export const markTyped = () => { last = performance.now(); };
export const recentlyTyped = (ms = 1500) => performance.now() - last < ms;
