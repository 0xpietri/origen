import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import {
  BODY_IDS,
  bodyScaleOf,
  orbitDistance,
  pickBody,
  ringOnCard,
  skyLook,
  sliderValue,
  spreadBodies,
  starsAmount,
  starTint,
  toCardFrame,
  type Vec3,
} from '../src/index.ts';

const root = join(import.meta.dirname, '..');

describe('the look file', () => {
  it('passes its schema', () => {
    const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false });
    const schema = JSON.parse(readFileSync(join(root, 'src', 'look.schema.json'), 'utf8'));
    const validate = ajv.compile(schema as object);
    expect(validate(skyLook), JSON.stringify(validate.errors, null, 2)).toBe(true);
  });

  it('styles every body once, and ships its painted map and card thumbnail', () => {
    expect(skyLook.bodies.map((b) => b.id).sort()).toEqual([...BODY_IDS].sort());
    for (const id of BODY_IDS) {
      expect(existsSync(join(root, 'assets', 'bodies', `${id}.webp`)), id).toBe(true);
      expect(existsSync(join(root, 'assets', 'bodies', `${id}-thumb.webp`)), id).toBe(true);
    }
  });

  it('sizes the bodies by the square root of their real size: Jupiter dwarfs Pluto', () => {
    const size = (id: string) => skyLook.bodies.find((b) => b.id === id)!.radius_m;
    expect(size('jupiter')).toBeGreaterThan(size('mars') * 2);
    expect(size('pluto')).toBeLessThan(size('mercury'));
  });
});

describe('the painted cards', () => {
  it('puts a light from the right on the right of the card', () => {
    // Body due north, camera right is east (+x): light from the east lights the right side.
    const body: Vec3 = [0, 0, -1];
    const l = toCardFrame([1, 0, 0], body, [1, 0, 0]);
    expect(l[0]).toBeCloseTo(1, 6);
    // Light from behind the body (further north): its far side is lit, a new phase.
    expect(toCardFrame([0, 0, -1], body, [1, 0, 0])[2]).toBeCloseTo(-1, 6);
    // From the observer: full.
    expect(toCardFrame([0, 0, 1], body, [1, 0, 0])[2]).toBeCloseTo(1, 6);
  });

  it("opens Saturn's rings by the pole seen on the card", () => {
    const edge = ringOnCard([0, 1, 0]);
    expect(edge.open).toBe(0);
    expect(edge.angle).toBeCloseTo(0, 6); // pole up: rings lie flat across
    expect(ringOnCard([0, 0.9, 0.43]).open).toBeCloseTo(0.43, 6);
  });
});

describe('the stars', () => {
  it('tints stars by colour index and shows them only after dusk', () => {
    const blue = starTint(-0.2);
    const red = starTint(1.6);
    expect(blue[2]).toBeGreaterThan(blue[0]);
    expect(red[0]).toBeGreaterThan(red[2]);
    expect(starsAmount(5, -3, -11)).toBe(0);
    expect(starsAmount(-12, -3, -11)).toBe(1);
  });

  it('starts each star slider inside its range (marcos, 2026-11-27)', () => {
    const { size_scale, glow_scale, glow } = skyLook.stars;
    for (const s of [size_scale, glow_scale]) {
      expect(s.min).toBeLessThan(s.default);
      expect(s.default).toBeLessThan(s.max);
    }
    expect(glow).toBeGreaterThan(1);
    expect(sliderValue(null, size_scale)).toBe(size_scale.default);
    expect(sliderValue(99, size_scale)).toBe(size_scale.max);
    expect(sliderValue(Number.NaN, glow_scale)).toBe(glow_scale.default);
  });
});

describe('where the bodies hang', () => {
  it('nudges touching bodies apart and leaves far ones alone', () => {
    const up: Vec3 = [0, 1, 0];
    const near: Vec3 = [Math.sin(0.05), Math.cos(0.05), 0];
    const far: Vec3 = [1, 0, 0];
    const [a, b, c] = spreadBodies([up, near, far], [7, 3, 3], 60, 1.15);
    const angle = (p: Vec3, q: Vec3) => Math.acos(p[0] * q[0] + p[1] * q[1] + p[2] * q[2]);
    expect(angle(a!, b!)).toBeGreaterThanOrEqual(((7 + 3) * 1.15) / 60 - 1e-6);
    // The big one moved less than the small one.
    expect(angle(a!, up)).toBeLessThan(angle(b!, near));
    expect(c).toEqual(far);
  });

  it('keeps the real order of distances, nearest to farthest, inside the range', () => {
    const tune = skyLook.orbit.distance;
    // Typical distances, km: Moon, Venus, Sun, Jupiter, Saturn, Uranus, Neptune, Pluto.
    const km = [384_400, 4e7, 1.496e8, 7e8, 1.4e9, 2.9e9, 4.4e9, 5.1e9];
    const m = km.map((k) => orbitDistance(k, tune));
    for (let i = 1; i < m.length; i++) expect(m[i]!).toBeGreaterThan(m[i - 1]!);
    expect(m[0]).toBeCloseTo(tune.m[0], 1);
    expect(m.at(-1)!).toBeLessThanOrEqual(tune.m[1]);
    // Uranus sits clearly behind Saturn.
    expect(m[5]! - m[4]!).toBeGreaterThan(5);
  });

  it("keeps Saturn's rings close to the planet, roughly where the real ones are", () => {
    const [inner, outer] = skyLook.orbit.ring_m;
    expect(inner).toBeGreaterThan(1.1);
    expect(outer).toBeLessThan(2.4);
    expect(outer).toBeGreaterThan(inner);
  });

  it("keeps the visitor's size share inside the slider", () => {
    const s = skyLook.orbit.size_scale;
    expect(bodyScaleOf(null)).toBe(s.default);
    expect(bodyScaleOf(0.01)).toBe(s.min);
    expect(bodyScaleOf(5)).toBe(1);
  });
});

describe('picking a body on screen', () => {
  const spots = [
    { id: 'moon' as const, x: 100, y: 100, r: 40 },
    { id: 'venus' as const, x: 300, y: 120, r: 6 },
  ];
  it('finds the body under the pointer, with slack for small planets', () => {
    expect(pickBody(110, 90, spots)).toBe('moon');
    expect(pickBody(312, 120, spots)).toBe('venus');
    expect(pickBody(200, 300, spots)).toBeNull();
  });
});
