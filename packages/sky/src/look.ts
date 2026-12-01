import type { Vec3 } from './origen.ts';

/**
 * How origen's sky is drawn, the same on every site (pietri.dev's ship, unquillo.ar's island):
 * the stars' tint and how visible they are, where the painted bodies hang and how they are
 * nudged apart, and the frame each one is lit in on its card. Pure functions, tested without a
 * browser. No astronomy: origen's numbers in.
 */

const hex = (c: string): Vec3 => [
  parseInt(c.slice(1, 3), 16) / 255,
  parseInt(c.slice(3, 5), 16) / 255,
  parseInt(c.slice(5, 7), 16) / 255,
];
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const toHex = (c: Vec3): string =>
  `#${c
    .map((v) =>
      Math.round(Math.max(0, Math.min(1, v)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function unit(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/**
 * A vector in a painted body's own card frame: x right on screen, y up, z towards the viewer.
 * `bodyDir` is the world direction to the body, `right` the camera's right vector.
 */
export function toCardFrame(v: Vec3, bodyDir: Vec3, right: Vec3): Vec3 {
  const towards: Vec3 = [-bodyDir[0], -bodyDir[1], -bodyDir[2]];
  const r = unit([
    right[0] - dot(right, towards) * towards[0],
    right[1] - dot(right, towards) * towards[1],
    right[2] - dot(right, towards) * towards[2],
  ]);
  const u = cross(towards, r);
  return [dot(v, r), dot(v, u), dot(v, towards)];
}

/**
 * Saturn's rings on its card: the apparent opening (signed: positive when the north face is
 * towards us) and the angle of the rings' long axis, from origen's `ring_pole` in card frame.
 */
export function ringOnCard(poleCard: Vec3): { open: number; angle: number } {
  const phi = Math.atan2(poleCard[1], poleCard[0]);
  return { open: poleCard[2], angle: phi - Math.PI / 2 };
}

/** A star's tint from its B-V colour index: blue-white to orange, gently (painted, not exact). */
export function starTint(bv: number | null): Vec3 {
  const x = Math.max(-0.3, Math.min(1.8, bv ?? 0.6));
  const t = (x + 0.3) / 2.1;
  return t < 0.4
    ? mix(hex('#bcd2ff'), hex('#fff8ee'), t / 0.4)
    : mix(hex('#fff8ee'), hex('#ffc48a'), (t - 0.4) / 0.6);
}

/** How visible the stars are: 0 until the Sun is `appear` degrees down, 1 from `full`. */
export function starsAmount(sunAlt: number, appear: number, full: number): number {
  const t = Math.max(0, Math.min(1, (appear - sunAlt) / (appear - full)));
  return t * t * (3 - 2 * t);
}

/**
 * Cartoon placement: the bodies hang around the island at their real direction, all at the
 * same distance (`orbit`), so they look big and near. Bodies whose spheres would touch are
 * nudged apart along the sky, a few gentle passes, so each stays clickable; the Sun and the
 * Moon move least (they are the biggest). Directions are world unit vectors.
 */
export function spreadBodies(
  dirs: readonly Vec3[],
  radii: readonly number[],
  orbit: number | readonly number[],
  gap: number,
  passes = 6,
): Vec3[] {
  const at = (i: number) => (typeof orbit === 'number' ? orbit : orbit[i]!);
  const out = dirs.map((d) => unit(d));
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]!;
        const b = out[j]!;
        const want = ((radii[i]! + radii[j]!) * gap) / Math.min(at(i), at(j));
        const cos = Math.max(-1, Math.min(1, dot(a, b)));
        const angle = Math.acos(cos);
        if (angle >= want) continue;
        // Push along the great circle through both, shared by size (the bigger moves less).
        let away: Vec3 = [b[0] - a[0] * cos, b[1] - a[1] * cos, b[2] - a[2] * cos];
        if (Math.hypot(...away) < 1e-9)
          away = unit(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
        away = unit(away);
        const push = want - angle;
        const wi = radii[j]! / (radii[i]! + radii[j]!);
        const turn = (v: Vec3, along: Vec3, by: number): Vec3 =>
          unit([
            v[0] * Math.cos(by) + along[0] * Math.sin(by),
            v[1] * Math.cos(by) + along[1] * Math.sin(by),
            v[2] * Math.cos(by) + along[2] * Math.sin(by),
          ]);
        // a moves away from b (towards -away), b moves away from a.
        const fromB: Vec3 = unit([a[0] * cos - b[0], a[1] * cos - b[1], a[2] * cos - b[2]]);
        out[i] = Math.hypot(...fromB) > 1e-9 ? turn(a, fromB, push * wi) : a;
        out[j] = turn(b, away, push * (1 - wi));
      }
    }
  }
  return out;
}

/**
 * How far from the island a body hangs, in metres, from its real distance: a gentle power of the
 * kilometres mapped onto the island's range, so the Moon is nearest and Pluto farthest, Uranus
 * clearly behind Saturn, without the real ratios (the Moon would be a hand's breadth away).
 */
export function orbitDistance(
  km: number,
  tune: { km: readonly [number, number]; m: readonly [number, number]; exponent: number },
): number {
  const p = (x: number) => Math.pow(Math.max(x, 1), tune.exponent);
  const t = Math.max(0, Math.min(1, (p(km) - p(tune.km[0])) / (p(tune.km[1]) - p(tune.km[0]))));
  return tune.m[0] + (tune.m[1] - tune.m[0]) * t;
}
