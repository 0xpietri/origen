/**
 * The parts of origen's answers (https://origen.pietri.dev) that the sites read. origen owns every
 * number about the sky: its JSON Schemas (`/schemas/sky.v1.json`, `stars.v1.json`,
 * `seasons.v1.json`) are the contract, and these types only name what is used. A site's server
 * copies the answers into static files unchanged; the browser only interpolates between samples
 * and multiplies by the star matrices.
 */

export const BODY_IDS = [
  'sun',
  'moon',
  'mercury',
  'venus',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
] as const;
export type BodyId = (typeof BODY_IDS)[number];

export type Vec3 = [number, number, number];

export interface OrigenBody {
  alt_deg: number[];
  az_deg: number[];
  distance_km: number[];
  magnitude: (number | null)[];
  ecl_lon_deg: number[];
  ecl_lat_deg: number[];
  ecl_lon_rate_deg_day: number[];
  /** Moon and planets. */
  illuminated_fraction?: number[];
  /** Moon and planets: ENU unit vector from the body towards the Sun. */
  light_dir?: Vec3[];
  /** Saturn only. */
  ring_tilt_deg?: number[];
  ring_pole?: Vec3[];
}

export type SkyEventKind =
  | 'rise'
  | 'set'
  | 'transit'
  | 'civil_dawn'
  | 'civil_dusk'
  | 'nautical_dawn'
  | 'nautical_dusk'
  | 'astronomical_dawn'
  | 'astronomical_dusk';

export interface SkyEvent {
  body: 'sun' | 'moon';
  kind: SkyEventKind;
  at: string;
  az_deg?: number;
  alt_deg?: number;
}

export type MoonQuarter = 'new' | 'first_quarter' | 'full' | 'last_quarter';

/** `GET /v1/sky` (schema `origen.sky.v1`), as the tick publishes it at `/world/sky.json`. */
export interface SkyFile {
  schema: 'origen.sky.v1';
  engine: Record<string, string>;
  observer: { lat_deg: number; lon_deg: number; elev_m: number };
  from: string;
  step_min: number;
  count: number;
  times: string[];
  bodies: Record<BodyId, OrigenBody>;
  moon_phase: { phase_deg: number[]; next: { phase: MoonQuarter; at: string }[] };
  events: SkyEvent[];
  /** Per sample, row-major 3x3: ICRS (J2000) unit vector to this place's ENU frame. */
  stars_rotation: number[][];
}

/** `GET /v1/stars` (schema `origen.stars.v1`), published at `/world/stars.json`. */
export interface StarsFile {
  schema: 'origen.stars.v1';
  engine: Record<string, string>;
  count: number;
  stars: {
    hip: number[];
    ra_deg: number[];
    dec_deg: number[];
    vmag: number[];
    bv: (number | null)[];
    name: (string | null)[];
  };
}

/** `GET /v1/seasons?year=` (schema `origen.seasons.v1`). */
export interface SeasonsFile {
  schema: 'origen.seasons.v1';
  year: number;
  march_equinox: string;
  june_solstice: string;
  september_equinox: string;
  december_solstice: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const isNumArr = (v: unknown, n: number): boolean =>
  Array.isArray(v) && v.length === n && (n === 0 || typeof v[0] === 'number');

/**
 * Shallow check of a sky answer: the schema id, the sample count and the arrays the world reads
 * all of the same length. Enough to trust indexing; origen's own tests validate the rest.
 */
export function isSkyFile(v: unknown): v is SkyFile {
  if (!isObj(v) || v.schema !== 'origen.sky.v1') return false;
  const n = v.count;
  if (typeof n !== 'number' || n < 2 || typeof v.from !== 'string') return false;
  if (typeof v.step_min !== 'number' || v.step_min <= 0) return false;
  if (!Array.isArray(v.times) || v.times.length !== n) return false;
  if (!Array.isArray(v.stars_rotation) || v.stars_rotation.length !== n) return false;
  if (!Array.isArray(v.events) || !isObj(v.moon_phase)) return false;
  if (!isNumArr(v.moon_phase.phase_deg, n)) return false;
  const bodies = v.bodies;
  if (!isObj(bodies)) return false;
  return BODY_IDS.every((id) => {
    const b = bodies[id];
    return (
      isObj(b) &&
      isNumArr(b.alt_deg, n) &&
      isNumArr(b.az_deg, n) &&
      isNumArr(b.ecl_lon_deg, n) &&
      isNumArr(b.ecl_lon_rate_deg_day, n)
    );
  });
}

export function isStarsFile(v: unknown): v is StarsFile {
  if (!isObj(v) || v.schema !== 'origen.stars.v1' || !isObj(v.stars)) return false;
  const s = v.stars;
  const n = Array.isArray(s.ra_deg) ? s.ra_deg.length : -1;
  return n >= 0 && isNumArr(s.dec_deg, n) && isNumArr(s.vmag, n) && Array.isArray(s.bv);
}

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

export function isSeasonsFile(v: unknown): v is SeasonsFile {
  return (
    isObj(v) &&
    v.schema === 'origen.seasons.v1' &&
    typeof v.year === 'number' &&
    ['march_equinox', 'june_solstice', 'september_equinox', 'december_solstice'].every(
      (k) => typeof v[k] === 'string' && INSTANT.test(v[k]),
    )
  );
}

/** The query for one place's sky, as origen's spec §5.1 names it. */
export function skyUrl(
  base: string,
  loc: { lat: number; lon: number; elevation_m: number },
  hours: number,
  stepMin: number,
): string {
  const u = new URL('/v1/sky', base);
  u.searchParams.set('lat', String(loc.lat));
  u.searchParams.set('lon', String(loc.lon));
  u.searchParams.set('elev_m', String(loc.elevation_m));
  u.searchParams.set('hours', String(hours));
  u.searchParams.set('step_min', String(stepMin));
  return u.toString();
}

export const starsUrl = (base: string): string => new URL('/v1/stars', base).toString();

export const seasonsUrl = (base: string, year: number): string => {
  const u = new URL('/v1/seasons', base);
  u.searchParams.set('year', String(year));
  return u.toString();
};
