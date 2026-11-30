import { describe, expect, it } from 'vitest';
import nov from '../fixtures/origen-sky-2026-11-15.json';
import dec from '../fixtures/origen-sky-2026-12-21.json';
import stars from '../fixtures/origen-stars.json';
import { isSeasonsFile, isSkyFile, isStarsFile, skyUrl, type SkyFile } from '../src/origen.ts';
import {
  altAzToEnu,
  byLongitude,
  covers,
  distanceText,
  enuToAltAz,
  enuToWorld,
  lerpAngle,
  moonPhase,
  neighbours,
  nextEvents,
  nightAmount,
  raDecToVector,
  rotate,
  sampleAt,
  skyAt,
  sunAltitude,
} from '../src/sky.ts';

const sky = nov as unknown as SkyFile;
const solstice = dec as unknown as SkyFile;
const t = (iso: string) => Date.parse(iso);

describe("origen's answers", () => {
  it('the recorded files pass the shape checks', () => {
    expect(isSkyFile(sky)).toBe(true);
    expect(isSkyFile(solstice)).toBe(true);
    expect(isStarsFile(stars)).toBe(true);
    expect(
      isSeasonsFile({
        schema: 'origen.seasons.v1',
        year: 2026,
        march_equinox: '2026-03-20T14:45:57Z',
        june_solstice: '2026-06-21T08:24:30Z',
        september_equinox: '2026-09-23T00:05:13Z',
        december_solstice: '2026-12-21T20:50:14Z',
      }),
    ).toBe(true);
  });

  it('refuses broken or foreign answers', () => {
    expect(isSkyFile(null)).toBe(false);
    expect(isSkyFile({ ...sky, schema: 'origen.sky.v2' })).toBe(false);
    expect(isSkyFile({ ...sky, count: sky.count + 1 })).toBe(false);
    const noMoon = { ...sky, bodies: { ...sky.bodies, moon: undefined } };
    expect(isSkyFile(noMoon)).toBe(false);
    expect(isStarsFile({ schema: 'origen.stars.v1' })).toBe(false);
    expect(isSeasonsFile({ schema: 'origen.seasons.v1', year: 2026 })).toBe(false);
  });

  it('builds the query of origen spec §5.1', () => {
    const u = new URL(
      skyUrl('https://origen.pietri.dev', { lat: -31.23, lon: -64.32, elevation_m: 700 }, 48, 10),
    );
    expect(u.pathname).toBe('/v1/sky');
    expect(u.search).toBe('?lat=-31.23&lon=-64.32&elev_m=700&hours=48&step_min=10');
  });
});

describe('interpolating the sky', () => {
  it("lands exactly on origen's samples", () => {
    const i = 7;
    const s = skyAt(sky, t(sky.times[i]!))!;
    for (const id of ['sun', 'moon', 'jupiter'] as const) {
      expect(s.bodies[id].alt_deg).toBeCloseTo(sky.bodies[id].alt_deg[i]!, 6);
      expect(s.bodies[id].az_deg).toBeCloseTo(sky.bodies[id].az_deg[i]!, 6);
    }
    expect(s.moon_phase_deg).toBeCloseTo(sky.moon_phase.phase_deg[i]!, 6);
    expect(s.stars_rotation).toEqual(sky.stars_rotation[i]);
  });

  it('blends between samples, and is null outside the window', () => {
    const a = sky.bodies.sun.alt_deg[3]!;
    const b = sky.bodies.sun.alt_deg[4]!;
    const mid = sunAltitude(sky, t(sky.times[3]!) + 5 * 60_000)!;
    expect(mid).toBeGreaterThan(Math.min(a, b) - 0.01);
    expect(mid).toBeLessThan(Math.max(a, b) + 0.01);
    expect(sampleAt(sky, t(sky.from) - 1)).toBeNull();
    expect(sampleAt(sky, t(sky.times.at(-1)!) + 1)).toBeNull();
    expect(sampleAt(sky, t(sky.times.at(-1)!))).toEqual({ i: sky.count - 2, f: 1 });
    expect(covers(sky, t('2026-11-15T23:00:00Z'))).toBe(true);
    expect(covers(null, t('2026-11-15T23:00:00Z'))).toBe(false);
  });

  it('goes through north the short way (azimuth 359° to 1°)', () => {
    expect(lerpAngle(359, 1, 0.5)).toBeCloseTo(0, 6);
    expect(lerpAngle(350, 10, 0.25)).toBeCloseTo(355, 6);
    const v = altAzToEnu(30, 120);
    const back = enuToAltAz(v);
    expect(back.alt).toBeCloseTo(30, 9);
    expect(back.az).toBeCloseTo(120, 9);
  });

  it('turns east, north and up into the world axes (x east, y up, z south)', () => {
    expect(enuToWorld([1, 0, 0])).toEqual([1, 0, -0]);
    expect(enuToWorld([0, 1, 0])).toEqual([0, 0, -1]);
    expect(enuToWorld([0, 0, 1])).toEqual([0, 1, -0]);
  });

  it('Sun high at the December solstice noon, almost overhead to the north', () => {
    const s = skyAt(solstice, t('2026-12-21T16:15:00Z'))!;
    expect(s.bodies.sun.alt_deg).toBeCloseTo(82.2, 0);
    // Almost due north: azimuth within a compass point of 0°.
    const az = s.bodies.sun.az_deg;
    expect(Math.min(az, 360 - az)).toBeLessThan(33.75);
  });

  it("a star through origen's matrix: Sirius is up at night in November", () => {
    // Index of Sirius (HIP 32349) in the catalogue.
    const k = stars.stars.hip.indexOf(32349);
    expect(stars.stars.name[k]).toBe('Sirius');
    const s = skyAt(sky, t('2026-11-16T02:00:00Z'))!;
    const enu = rotate(
      s.stars_rotation,
      raDecToVector(stars.stars.ra_deg[k]!, stars.stars.dec_deg[k]!),
    );
    const { alt, az } = enuToAltAz(enu);
    // 23:00 in Unquillo, mid November: Sirius is rising in the east-south-east.
    expect(alt).toBeGreaterThan(0);
    expect(alt).toBeLessThan(45);
    expect(az).toBeGreaterThan(80);
    expect(az).toBeLessThan(140);
    expect(Math.hypot(...enu)).toBeCloseTo(1, 5);
  });

  it("marks a planet retrograde when origen's longitude rate is negative", () => {
    const s = skyAt(sky, t(sky.from))!;
    for (const id of ['mercury', 'venus', 'mars', 'jupiter', 'saturn'] as const)
      expect(s.bodies[id].retrograde).toBe(sky.bodies[id].ecl_lon_rate_deg_day[0]! < 0);
  });
});

describe('what the cards read', () => {
  it("names the Moon's phases and says how dark it is", () => {
    expect(moonPhase(0)).toBe(moonPhase(355));
    expect(moonPhase(180)).not.toBe(moonPhase(0));
    expect(moonPhase(90)).not.toBe(moonPhase(270));
    expect(nightAmount(10)).toBe(0);
    expect(nightAmount(-10)).toBe(1);
    expect(nightAmount(-3)).toBeGreaterThan(0.3);
  });

  it("writes distances in km or astronomical units, in the visitor's language", () => {
    expect(distanceText(384_400, 'es-AR', 'UA')).toMatch(/^384\.400 km$/);
    expect(distanceText(149_597_870.7, 'es-AR', 'UA')).toBe('1,00 UA');
    expect(distanceText(384_400, 'en-GB', 'AU')).toBe('384,400 km');
    expect(distanceText(149_597_870.7, 'en-GB', 'AU')).toBe('1.00 AU');
  });

  it('orders the bodies by ecliptic longitude, and the neighbours wrap around', () => {
    const s = skyAt(sky, t(sky.from))!;
    const order = byLongitude(s);
    expect(order).toHaveLength(10);
    for (let i = 1; i < order.length; i++)
      expect(s.bodies[order[i]!].ecl_lon_deg).toBeGreaterThanOrEqual(
        s.bodies[order[i - 1]!].ecl_lon_deg,
      );
    const first = order[0]!;
    expect(neighbours(s, first).prev).toBe(order[9]);
    expect(neighbours(s, first).next).toBe(order[1]);
  });

  it("lists the next rise, transit and set from origen's events", () => {
    const ev = nextEvents(sky, 'sun', t('2026-11-15T20:00:00Z'));
    expect(ev.map((e) => e.kind)).toEqual(['set']); // only the sunset falls in this 6-hour file
    expect(ev[0]!.at).toMatch(/^2026-11-15T22:/);
  });
});
