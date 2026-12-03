/**
 * Original SVG art for Typing Fighter and Typing Racer: bean-shaped brawlers with a visor and a signature trim, and
 * side-view cars in four body shapes. Flat colours only (no gradients); animation is done in CSS on the named parts.
 */
import { STYLES } from '../core/typing-fighter';
import type { CarModel } from '../core/typing-racer';
import { esc } from './kit';

const TRIMS: Record<string, string> = {
  // A small signature detail per fighter, drawn in the trim colour.
  blaze: '<path class="fx-trim" d="M34 10c2-6 6-8 6-8s1 5 4 7c2-3 1-6 1-6s6 4 4 11H33c-1-2 0-3 1-4Z"/>',
  volt: '<path class="fx-trim" d="M42 44l-6 9h5l-3 9 9-12h-5l4-6Z"/>',
  frost: '<path class="fx-trim" d="M30 14l3-8 3 8 4-9 3 9 3-8 3 8Z"/>',
  jade: '<path class="fx-trim" d="M48 12c6-6 12-4 12-4s-1 7-8 9c-2 0-3-2-4-5Z"/>',
  shade: '<path class="fx-trim" d="M27 20l2-12 7 8ZM53 20l-2-12-7 8Z"/>',
  rook: '<path class="fx-trim" d="M34 12h12v-6h-3v3h-2v-3h-2v3h-2v-3h-3Z"/>',
  nova: '<path class="fx-trim" d="M40 45l2.4 5 5.4.6-4 3.7 1.1 5.3-4.9-2.7-4.9 2.7 1.1-5.3-4-3.7 5.4-.6Z"/>',
  kite: '<path class="fx-trim" d="M24 52l-12 6 10 2-6 7 12-6Z"/>',
};

/** A fighter by style id. `flip` faces it left (for the opponents' side). */
export function fighterSvg(style: string, o: { flip?: boolean; label?: string } = {}): string {
  const s = STYLES.find(x => x.id === style) ?? STYLES[0]!;
  return `<svg class="fx-svg" viewBox="0 0 80 96" ${o.label ? `role="img" aria-label="${esc(o.label)}"` : 'aria-hidden="true"'} style="--fx:${s.color};--fx-trim:${s.trim}">
    <g ${o.flip ? 'transform="translate(80 0) scale(-1 1)"' : ''}>
    <ellipse class="fx-shadow" cx="40" cy="91" rx="20" ry="3.5"/>
    <g class="fx-legs"><rect x="29" y="70" width="8" height="18" rx="4"/><rect x="43" y="70" width="8" height="18" rx="4"/></g>
    <g class="fx-body">
      <rect class="fx-bean" x="22" y="14" width="36" height="62" rx="18"/>
      <rect class="fx-belt" x="22" y="62" width="36" height="5"/>
      <rect class="fx-visor" x="26" y="26" width="30" height="11" rx="5.5"/>
      <circle class="fx-eye" cx="40" cy="31.5" r="2.2"/><circle class="fx-eye" cx="50" cy="31.5" r="2.2"/>
      ${TRIMS[s.id] ?? ''}
    </g>
    <g class="fx-arm back"><circle cx="20" cy="48" r="6.5"/></g>
    <g class="fx-arm front"><circle cx="60" cy="46" r="7"/></g>
    </g></svg>`;
}

const BODIES: Record<CarModel, string> = {
  coupe: 'M6 26c0-5 3-7 8-8l10-7c3-2 6-3 10-3h14c4 0 7 1 10 4l6 6c6 0 10 2 10 6v6H6Z',
  formula: 'M2 27l4-6h18l6-7h8l3 7h22l9 2v6H2Z',
  buggy: 'M8 25v-6l8-1 6-10h22l8 10 10 1v6Z',
  truck: 'M4 27V12h36v6h14l10 6v3Z',
};
const WINDOWS: Record<CarModel, string> = {
  coupe: 'M27 13h9v6H20Zm12 0h8c2 0 4 1 5 2l3 4H39Z',
  formula: 'M31 15h6l2 5h-9Z',
  buggy: 'M24 11h9v7h-14Zm12 0h7l5 7H36Z',
  truck: 'M42 19h10l7 5H42Z',
};

/** A side-view car facing right. */
export function carSvg(model: CarModel, color: string): string {
  return `<svg class="car-svg" viewBox="0 0 72 36" aria-hidden="true" style="--car:${color}">
    <ellipse class="car-shadow" cx="36" cy="34" rx="30" ry="2"/>
    <path class="car-body" d="${BODIES[model]}"/>
    <path class="car-window" d="${WINDOWS[model]}"/>
    <rect class="car-light" x="${model === 'truck' ? 61 : 64}" y="22" width="4" height="2.5" rx="1"/>
    <g class="car-wheel"><circle cx="${model === 'formula' ? 14 : 17}" cy="28" r="${model === 'truck' ? 6.5 : 6}"/><circle class="car-hub" cx="${model === 'formula' ? 14 : 17}" cy="28" r="2.2"/></g>
    <g class="car-wheel"><circle cx="${model === 'formula' ? 58 : 55}" cy="28" r="${model === 'truck' ? 6.5 : 6}"/><circle class="car-hub" cx="${model === 'formula' ? 58 : 55}" cy="28" r="2.2"/></g>
    <g class="car-flame"><path d="M2 22l-8 2 8 2Z"/></g>
  </svg>`;
}
