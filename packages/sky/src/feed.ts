import { isSkyFile, isStarsFile, type SkyFile, type StarsFile } from './origen.ts';

/** Where a site serves its copies of origen's answers. */
export interface SkyFeedUrls {
  sky: string;
  stars: string;
}

async function readJson(url: string, fetcher: typeof fetch): Promise<unknown> {
  try {
    const res = await fetcher(url, { cache: 'no-cache' } as RequestInit);
    return res.ok ? ((await res.json()) as unknown) : null;
  } catch {
    return null;
  }
}

/**
 * Reads a site's copies of origen's sky and stars (the browser never calls origen, origen's
 * spec §5.5). The sky file covers 48 hours, so it is read again every `minutes`; the stars
 * once. A missing or broken file hands over null: the site then shows no bodies, and says
 * nothing alarming.
 */
export function startSkyFeed(
  urls: SkyFeedUrls,
  minutes: number,
  onSky: (sky: SkyFile | null) => void,
  onStars: (stars: StarsFile | null) => void,
  fetcher: typeof fetch = fetch,
): () => void {
  let stopped = false;
  const readSky = async () => {
    const v = await readJson(urls.sky, fetcher);
    if (!stopped) onSky(isSkyFile(v) ? v : null);
  };
  void readSky();
  void readJson(urls.stars, fetcher).then((v) => {
    if (!stopped) onStars(isStarsFile(v) ? v : null);
  });
  const id = setInterval(() => void readSky(), minutes * 60_000);
  return () => {
    stopped = true;
    clearInterval(id);
  };
}
