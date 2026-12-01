import { SRGBColorSpace, TextureLoader, type Texture } from 'three';
import type { BodyId } from '../origen.ts';

/**
 * The painted maps of the Sun, the Moon and the planets (fal.ai, 2026-11-16, from marcos's
 * style references), shipped with this package in `assets/bodies/`; the site's bundler serves
 * them. Each map is loaded once and shared by the sphere in the sky and the one on the card.
 * Until it arrives, or if it never does, the shaders paint the body with code instead
 * (`uHasMap` stays 0).
 */

export const bodyMapUrl = (id: BodyId): string =>
  new URL(`../../assets/bodies/${id}.webp`, import.meta.url).href;
export const bodyThumbUrl = (id: BodyId): string =>
  new URL(`../../assets/bodies/${id}-thumb.webp`, import.meta.url).href;

export interface BodyMapUniforms {
  uMap: { value: Texture };
  uHasMap: { value: number };
}

const maps = new Map<BodyId, BodyMapUniforms>();
let loader: TextureLoader | null = null;

/** The uniforms that carry a body's map; the same objects for every material that draws it. */
export function bodyMapUniforms(id: BodyId): BodyMapUniforms {
  let u = maps.get(id);
  if (u) return u;
  loader ??= new TextureLoader();
  const has = { value: 0 };
  const texture = loader.load(
    bodyMapUrl(id),
    () => {
      has.value = 1;
    },
    undefined,
    () => {
      has.value = 0;
    },
  );
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  u = { uMap: { value: texture }, uHasMap: has };
  maps.set(id, u);
  return u;
}
