import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  Matrix3,
  Matrix4,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
} from 'three';
import { starTint } from '../look.ts';
import type { StarsFile } from '../origen.ts';
import { raDecToVector } from '../sky.ts';
import { starsFragment, starsVertex } from './shaders.ts';
import type { SkyLook } from '../tuning.ts';

/** The stars' uniforms: write `uRot` (origen's matrix), `uViewProj`, `uTime` and `uStars`. */
export function starUniforms() {
  return {
    uRot: { value: new Matrix3() },
    uViewProj: { value: new Matrix4() },
    uPx: { value: 1 },
    uSize: { value: [1, 4] as readonly number[] },
    uMaxMag: { value: 5 },
    uTime: { value: 0 },
    uTwinkle: { value: 0.25 },
    uStars: { value: 0 },
    uSizeK: { value: 1 },
    uGlow: { value: 1 },
  };
}
export type StarUniforms = ReturnType<typeof starUniforms>;

/** Sets the look's star size, magnitude limit, twinkle and the visitor's two sliders. */
export function tuneStars(
  u: StarUniforms,
  stars: SkyLook['stars'],
  sizeK: number,
  glowK: number,
): void {
  u.uSize.value = stars.size_px;
  u.uMaxMag.value = stars.max_vmag;
  u.uTwinkle.value = stars.twinkle;
  u.uSizeK.value = sizeK;
  u.uGlow.value = stars.glow * glowK;
}

/** The stars as additive points drawn before everything else (no depth). */
export function starMaterial(u: StarUniforms): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: starsVertex,
    fragmentShader: starsFragment,
    uniforms: u,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
}

/** origen's stars down to `maxMag`, as points with their magnitude and tint. */
export function starGeometry(stars: StarsFile, maxMag: number): BufferGeometry {
  const s = stars.stars;
  const keep: number[] = [];
  for (let i = 0; i < s.vmag.length; i++) if (s.vmag[i]! <= maxMag) keep.push(i);
  const pos = new Float32Array(keep.length * 3);
  const mag = new Float32Array(keep.length);
  const tint = new Float32Array(keep.length * 3);
  keep.forEach((i, k) => {
    pos.set(raDecToVector(s.ra_deg[i]!, s.dec_deg[i]!), k * 3);
    mag[k] = s.vmag[i]!;
    const c = new Color().setRGB(...starTint(s.bv[i] ?? null));
    tint.set([c.r, c.g, c.b], k * 3);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aMag', new BufferAttribute(mag, 1));
  g.setAttribute('aTint', new BufferAttribute(tint, 3));
  return g;
}

/** Writes origen's row-major ICRS-to-ENU matrix into the stars' `uRot`. */
export function setStarRotation(u: StarUniforms, rotation: readonly number[]): void {
  u.uRot.value.set(
    ...(rotation as [number, number, number, number, number, number, number, number, number]),
  );
}
