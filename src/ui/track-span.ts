/**
 * How far each runner (car, critter) can travel along its road: the road's width minus the runner's width and a
 * margin. Measured once on mount and again only when a road resizes, so animation frames write transforms without
 * reading layout (a per-frame read forces a synchronous layout on every car, every frame).
 */
export interface TrackSpans { get(i: number): number; disconnect(): void }

export function trackSpans(roads: readonly HTMLElement[], runners: readonly HTMLElement[], margin: number): TrackSpans {
  const spans: number[] = [];
  const measure = () => roads.forEach((road, i) => { const r = runners[i]; spans[i] = r ? Math.max(0, road.clientWidth - r.offsetWidth - margin) : 0; });
  measure();
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
  for (const road of roads) ro?.observe(road);
  return { get: i => spans[i] ?? 0, disconnect: () => ro?.disconnect() };
}
