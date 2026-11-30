import {
  BODY_IDS,
  type BodyId,
  type MoonQuarter,
  type SkyEvent,
  type SkyFile,
  type Vec3,
} from './origen.ts';

/**
 * The sky at any instant inside origen's window, by interpolating between its samples (ten
 * minutes apart). Nothing astronomical is computed here (CLAUDE.md, origen's spec §5.5): only
 * linear blends of origen's own numbers, done on unit vectors so the zenith and north are safe.
 */

const RAD = Math.PI / 180;

export interface BodyNow {
  id: BodyId;
  alt_deg: number;
  az_deg: number;
  /** ENU unit vector towards the body. */
  dir: Vec3;
  distance_km: number;
  magnitude: number | null;
  ecl_lon_deg: number;
  ecl_lat_deg: number;
  ecl_lon_rate_deg_day: number;
  retrograde: boolean;
  illuminated_fraction: number | null;
  /** ENU unit vector from the body towards the Sun (Moon and planets). */
  light_dir: Vec3 | null;
  ring_tilt_deg: number | null;
  ring_pole: Vec3 | null;
}

export interface SkyNow {
  at: number;
  bodies: Record<BodyId, BodyNow>;
  moon_phase_deg: number;
  /** Row-major 3x3, ICRS to ENU, blended between the two samples. */
  stars_rotation: number[];
}

/** ENU unit vector of an altitude and azimuth (from north through east), degrees. */
export function altAzToEnu(alt: number, az: number): Vec3 {
  const ca = Math.cos(alt * RAD);
  return [ca * Math.sin(az * RAD), ca * Math.cos(az * RAD), Math.sin(alt * RAD)];
}

export function enuToAltAz([e, n, u]: Vec3): { alt: number; az: number } {
  const alt = Math.asin(Math.max(-1, Math.min(1, u))) / RAD;
  let az = Math.atan2(e, n) / RAD;
  if (az < 0) az += 360;
  if (az >= 360) az -= 360;
  return { alt, az };
}

/** The world's axes are x east, y up, z south (world.json): ENU to three.js. */
export function enuToWorld([e, n, u]: Vec3): Vec3 {
  return [e, u, -n];
}

function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpVec = (a: Vec3, b: Vec3, t: number): Vec3 =>
  normalize([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
/** Blend two angles in degrees the short way round, result in [0, 360). */
export function lerpAngle(a: number, b: number, t: number): number {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  const v = (a + d * t) % 360;
  return v < 0 ? v + 360 : v;
}

/** Where an instant falls in the file: sample `i` and the fraction towards `i + 1`. */
export function sampleAt(file: SkyFile, at: number): { i: number; f: number } | null {
  const t0 = Date.parse(file.from);
  const step = file.step_min * 60_000;
  const x = (at - t0) / step;
  if (!Number.isFinite(x) || x < 0 || x > file.count - 1) return null;
  const i = Math.min(file.count - 2, Math.floor(x));
  return { i, f: x - i };
}

/** True when the file still covers `at` (the tick asks for 48 hours, so this is two days). */
export const covers = (file: SkyFile | null, at: number): file is SkyFile =>
  !!file && sampleAt(file, at) !== null;

function bodyAt(file: SkyFile, id: BodyId, i: number, f: number): BodyNow {
  const b = file.bodies[id];
  const j = i + 1;
  const dir = lerpVec(
    altAzToEnu(b.alt_deg[i]!, b.az_deg[i]!),
    altAzToEnu(b.alt_deg[j]!, b.az_deg[j]!),
    f,
  );
  const { alt, az } = enuToAltAz(dir);
  const m0 = b.magnitude[i];
  const m1 = b.magnitude[j];
  const rate = lerp(b.ecl_lon_rate_deg_day[i]!, b.ecl_lon_rate_deg_day[j]!, f);
  return {
    id,
    alt_deg: alt,
    az_deg: az,
    dir,
    distance_km: lerp(b.distance_km[i]!, b.distance_km[j]!, f),
    magnitude: m0 == null ? (m1 ?? null) : m1 == null ? m0 : lerp(m0, m1, f),
    ecl_lon_deg: lerpAngle(b.ecl_lon_deg[i]!, b.ecl_lon_deg[j]!, f),
    ecl_lat_deg: lerp(b.ecl_lat_deg[i]!, b.ecl_lat_deg[j]!, f),
    ecl_lon_rate_deg_day: rate,
    retrograde: rate < 0,
    illuminated_fraction: b.illuminated_fraction
      ? lerp(b.illuminated_fraction[i]!, b.illuminated_fraction[j]!, f)
      : null,
    light_dir: b.light_dir ? lerpVec(b.light_dir[i]!, b.light_dir[j]!, f) : null,
    ring_tilt_deg: b.ring_tilt_deg ? lerp(b.ring_tilt_deg[i]!, b.ring_tilt_deg[j]!, f) : null,
    ring_pole: b.ring_pole ? lerpVec(b.ring_pole[i]!, b.ring_pole[j]!, f) : null,
  };
}

/** The whole sky at `at`, or null outside the file's window. */
export function skyAt(file: SkyFile, at: number): SkyNow | null {
  const s = sampleAt(file, at);
  if (!s) return null;
  const { i, f } = s;
  const bodies = {} as Record<BodyId, BodyNow>;
  for (const id of BODY_IDS) bodies[id] = bodyAt(file, id, i, f);
  const r0 = file.stars_rotation[i]!;
  const r1 = file.stars_rotation[i + 1]!;
  return {
    at,
    bodies,
    moon_phase_deg: lerpAngle(file.moon_phase.phase_deg[i]!, file.moon_phase.phase_deg[i + 1]!, f),
    stars_rotation: r0.map((v, k) => lerp(v, r1[k]!, f)),
  };
}

/** The Sun's altitude at `at` from the file, or null outside its window. */
export function sunAltitude(file: SkyFile, at: number): number | null {
  const s = sampleAt(file, at);
  if (!s) return null;
  return bodyAt(file, 'sun', s.i, s.f).alt_deg;
}

/** Multiplies an ICRS unit vector by a row-major 3x3 matrix: ENU. */
export function rotate(m: readonly number[], v: Vec3): Vec3 {
  return [
    m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2],
    m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2],
    m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2],
  ];
}

/** Unit vector of a catalogue position (right ascension and declination, degrees). */
export function raDecToVector(ra: number, dec: number): Vec3 {
  const cd = Math.cos(dec * RAD);
  return [cd * Math.cos(ra * RAD), cd * Math.sin(ra * RAD), Math.sin(dec * RAD)];
}

/**
 * How dark the sky is for the world's lights and stars, from the Sun's altitude: 0 in daylight
 * (sun 2° up or more), 1 in full night (sun 8° down or more), eased in between.
 */
export function nightAmount(sunAlt: number): number {
  const t = Math.max(0, Math.min(1, (2 - sunAlt) / 10));
  return t * t * (3 - 2 * t);
}

/* ---------- What the cards say (keys and numbers; the words are in /locales) ---------- */

/** The four quarters origen dates, and the four phases between them. */
export type MoonPhase =
  MoonQuarter | 'waxing_crescent' | 'waxing_gibbous' | 'waning_gibbous' | 'waning_crescent';

/** The Moon's phase for its elongation (0 new, 90 first quarter, 180 full). */
export function moonPhase(phaseDeg: number): MoonPhase {
  const p = ((phaseDeg % 360) + 360) % 360;
  if (p < 11.25 || p >= 348.75) return 'new';
  if (p < 78.75) return 'waxing_crescent';
  if (p < 101.25) return 'first_quarter';
  if (p < 168.75) return 'waxing_gibbous';
  if (p < 191.25) return 'full';
  if (p < 258.75) return 'waning_gibbous';
  if (p < 281.25) return 'last_quarter';
  return 'waning_crescent';
}

const AU_KM = 149_597_870.7;

/** "384.400 km" for the Moon, "1,02 UA" for the rest, in the visitor's number format. */
export function distanceText(km: number, intl: string, au: string): string {
  if (km < 3_000_000) return `${Math.round(km).toLocaleString(intl)} km`;
  const n = km / AU_KM;
  const digits = n < 10 ? 2 : 1;
  return `${n.toLocaleString(intl, { maximumFractionDigits: digits, minimumFractionDigits: digits })} ${au}`;
}

/**
 * The bodies in the order of their ecliptic longitude, so a card's two buttons jump to the
 * neighbours along the zodiac band as in the sketch (spec §9).
 */
export function byLongitude(sky: SkyNow): BodyId[] {
  return [...BODY_IDS].sort((a, b) => sky.bodies[a].ecl_lon_deg - sky.bodies[b].ecl_lon_deg);
}

export function neighbours(sky: SkyNow, id: BodyId): { prev: BodyId; next: BodyId } {
  const order = byLongitude(sky);
  const k = order.indexOf(id);
  return {
    prev: order[(k + order.length - 1) % order.length]!,
    next: order[(k + 1) % order.length]!,
  };
}

/** The Sun's or Moon's next events after `at` (rise, transit, set), as origen lists them. */
export function nextEvents(file: SkyFile, body: 'sun' | 'moon', at: number): SkyEvent[] {
  const wanted = new Set(['rise', 'transit', 'set']);
  const seen = new Set<string>();
  const out: SkyEvent[] = [];
  for (const e of file.events) {
    if (e.body !== body || !wanted.has(e.kind) || Date.parse(e.at) < at || seen.has(e.kind))
      continue;
    seen.add(e.kind);
    out.push(e);
  }
  return out;
}
