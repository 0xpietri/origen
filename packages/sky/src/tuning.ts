import type { BodyId } from './origen.ts';
import lookJson from './look.json' with { type: 'json' };

/** A pair of numbers, [min, max]. */
export type Range = readonly [number, number];
/** A colour as `#rrggbb`. */
export type Color = string;

/** How a body's sphere is painted (the shaders' looks). */
export type BodyLook = 'sun' | 'moon' | 'rocky' | 'cloudy' | 'banded' | 'ringed' | 'icy';

export interface BodyStyle {
  id: BodyId;
  look: BodyLook;
  /** Radius of the painted sphere, metres: √(real radius), Jupiter 12 m (Sun capped, Moon enlarged). */
  radius_m: number;
  /** Lit, shade, accent. */
  colors: [Color, Color, Color];
}

/** A visitor's slider: from `min` to `max`, starting at `default`. */
export interface Slider {
  min: number;
  max: number;
  default: number;
}

/** How origen's sky is drawn on every site (`look.json`, checked by `look.schema.json`). */
export interface SkyLook {
  version: number;
  note?: string;
  orbit: {
    /** Real distance (km) to metres from the viewer: km^exponent mapped km → m, clamped. */
    distance: { km: Range; m: Range; exponent: number };
    /** Bodies closer than this many times their radii are nudged apart along the sky. */
    gap: number;
    spin_rad_s: number;
    /** Saturn's rings, inner and outer radius as multiples of the planet's radius. */
    ring_m: Range;
    /** The visitor's size slider: from `min` to 1 of `radius_m`, starting at `default`. */
    size_scale: { min: number; default: number };
  };
  stars: {
    max_vmag: number;
    size_px: Range;
    /** How bright the stars shine before the visitor's slider (1: a plain dot). */
    glow: number;
    /** The visitor's sliders: multiples of size_px and glow. */
    size_scale: Slider;
    glow_scale: Slider;
    appear_sun_deg: number;
    full_sun_deg: number;
    twinkle: number;
  };
  bodies: BodyStyle[];
}

/** The one look every site draws the sky with. */
export const skyLook = lookJson as unknown as SkyLook;

/** The slider's value to use: the visitor's, kept within its range, or its default. */
export function sliderValue(chosen: number | null, slider: Slider): number {
  if (chosen === null || !Number.isFinite(chosen)) return slider.default;
  return Math.max(slider.min, Math.min(slider.max, chosen));
}

/** The body size share to draw: the visitor's, kept within the slider's range, or the default. */
export function bodyScaleOf(
  chosen: number | null,
  tune: SkyLook['orbit']['size_scale'] = skyLook.orbit.size_scale,
): number {
  if (chosen === null || !Number.isFinite(chosen)) return tune.default;
  return Math.max(tune.min, Math.min(1, chosen));
}
