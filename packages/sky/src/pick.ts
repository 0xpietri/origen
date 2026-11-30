import type { BodyId } from './origen.ts';

/**
 * Where the bodies are this frame, written by `Bodies` and read by clicks, cards and tests.
 * Plain mutable objects (never React state): per-frame data.
 */

/** Where each visible body is on the canvas, in CSS pixels, for clicks and tests. */
export interface BodySpot {
  id: BodyId;
  x: number;
  y: number;
  r: number;
}
export const bodySpots: BodySpot[] = [];

/** Where each body is in the world this frame and its radius, metres ("look from here"). */
export const bodyPlaces = new Map<BodyId, { at: [number, number, number]; r: number }>();

/** The body under a point of the canvas (CSS pixels from its corner), nearest first. */
export function pickBody(
  x: number,
  y: number,
  spots: readonly BodySpot[] = bodySpots,
): BodyId | null {
  let best: BodySpot | null = null;
  let bestD = Infinity;
  for (const s of spots) {
    const d = Math.hypot(x - s.x, y - s.y);
    // A little slack so small planets are easy to tap.
    if (d <= Math.max(s.r * 1.15, 14) && d / Math.max(s.r, 1) < bestD) {
      best = s;
      bestD = d / Math.max(s.r, 1);
    }
  }
  return best?.id ?? null;
}
