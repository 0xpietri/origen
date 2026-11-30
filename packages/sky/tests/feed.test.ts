import { describe, expect, it, vi } from 'vitest';
import nov from '../fixtures/origen-sky-2026-11-15.json';
import stars from '../fixtures/origen-stars.json';
import { startSkyFeed, type SkyFile, type StarsFile } from '../src/index.ts';
import {
  OrigenReadError,
  origenBase,
  readSeasons,
  readSky,
  readStars,
  type FetchLike,
} from '../src/node/index.ts';
import s2026 from '../fixtures/origen-seasons-2026.json';

const answers: Record<string, unknown> = {
  '/v1/sky': nov,
  '/v1/stars': stars,
  '/v1/seasons': s2026,
};
const fake: FetchLike = async (url) => {
  const body = answers[new URL(url).pathname];
  return { ok: body !== undefined, status: body ? 200 : 404, json: async () => body };
};
const client = { fetch: fake, base: 'https://origen.example', userAgent: 'test/1' };

describe("a site's server reading origen", () => {
  it('asks for the sky, the stars and the seasons, and checks each answer', async () => {
    const sky = await readSky(client, { lat: -31.23, lon: -64.32, elevation_m: 700 }, 6, 10);
    expect(sky.schema).toBe('origen.sky.v1');
    expect((await readStars(client)).schema).toBe('origen.stars.v1');
    expect((await readSeasons(client, 2026)).year).toBe(2026);
    await expect(readSeasons(client, 2027)).rejects.toBeInstanceOf(OrigenReadError);
  });

  it('asks a local origen when ORIGEN_URL says so', () => {
    expect(origenBase('https://origen.pietri.dev', {})).toBe('https://origen.pietri.dev');
    expect(origenBase('https://origen.pietri.dev', { ORIGEN_URL: ' http://127.0.0.1:8800 ' })).toBe(
      'http://127.0.0.1:8800',
    );
  });
});

describe("the browser reading the site's copies", () => {
  it('hands over the sky and the stars, or null for a broken file, and stops', async () => {
    vi.useFakeTimers();
    const got: { sky: SkyFile | null; stars: StarsFile | null }[] = [];
    const last = { sky: null as SkyFile | null, stars: null as StarsFile | null };
    const files: Record<string, unknown> = { '/a/sky.json': nov, '/a/stars.json': { nope: 1 } };
    const fetcher = (async (url: string) => ({
      ok: true,
      json: async () => files[url],
    })) as unknown as typeof fetch;
    const stop = startSkyFeed(
      { sky: '/a/sky.json', stars: '/a/stars.json' },
      30,
      (s) => {
        last.sky = s;
        got.push({ ...last });
      },
      (s) => {
        last.stars = s;
      },
      fetcher,
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(last.sky?.schema).toBe('origen.sky.v1');
    expect(last.stars).toBeNull();
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(got.length).toBe(2);
    stop();
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(got.length).toBe(2);
    vi.useRealTimers();
  });
});
