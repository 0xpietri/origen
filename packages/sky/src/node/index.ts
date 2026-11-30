import {
  isSeasonsFile,
  isSkyFile,
  isStarsFile,
  seasonsUrl,
  skyUrl,
  starsUrl,
  type SeasonsFile,
  type SkyFile,
  type StarsFile,
} from '../origen.ts';

/**
 * @origen/sky/node: a site's server reading origen (origen's spec §5.5): the sky for the next
 * hours, the stars, and a year's equinoxes and solstices. Everything is copied as origen sent
 * it; nothing is computed here. The browser never calls origen.
 */

/** The bit of `fetch` the reads need, so tests hand in recorded answers. */
export type FetchLike = (
  url: string,
  init: { signal: AbortSignal; headers: Record<string, string> },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class HttpError extends Error {}
export class OrigenReadError extends Error {}

/** GETs JSON; throws on a network error, a timeout or an HTTP error. */
export async function getJson(
  fetch: FetchLike,
  url: string,
  timeoutMs: number,
  userAgent: string,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'user-agent': userAgent, accept: 'application/json' },
    });
    if (!res.ok) throw new HttpError(`HTTP ${res.status} from ${new URL(url).pathname}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Who is asking origen, and how long to wait. */
export interface OrigenClient {
  fetch: FetchLike;
  base: string;
  userAgent: string;
  timeoutMs?: number;
}

/** The origen to ask: `ORIGEN_URL` (for a local origen at 127.0.0.1:8800) or the site's own. */
export function origenBase(baseUrl: string, env: Record<string, string | undefined>): string {
  return env.ORIGEN_URL?.trim() || baseUrl;
}

export async function readSky(
  c: OrigenClient,
  place: { lat: number; lon: number; elevation_m: number },
  hours: number,
  stepMin: number,
): Promise<SkyFile> {
  const url = skyUrl(c.base, place, hours, stepMin);
  const body = await getJson(c.fetch, url, c.timeoutMs ?? 15_000, c.userAgent);
  if (!isSkyFile(body)) throw new OrigenReadError('the sky answer is not origen.sky.v1');
  return body;
}

export async function readStars(c: OrigenClient): Promise<StarsFile> {
  const body = await getJson(c.fetch, starsUrl(c.base), c.timeoutMs ?? 15_000, c.userAgent);
  if (!isStarsFile(body)) throw new OrigenReadError('the stars answer is not origen.stars.v1');
  return body;
}

export async function readSeasons(c: OrigenClient, year: number): Promise<SeasonsFile> {
  const body = await getJson(c.fetch, seasonsUrl(c.base, year), c.timeoutMs ?? 15_000, c.userAgent);
  if (!isSeasonsFile(body) || body.year !== year)
    throw new OrigenReadError(`the seasons answer for ${year} is not origen.seasons.v1`);
  return body;
}
