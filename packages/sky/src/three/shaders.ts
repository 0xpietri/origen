/**
 * The sky's shaders, the same on every site: the stars from origen's catalogue and rotation, the
 * painted spheres of the Sun, the Moon and the planets (in the sky and on their cards), the
 * Sun's halo, Saturn's rings, and deep space with faint nebulae (the ship's windows). Colours
 * come in linear and leave through `colorspace_fragment` with no tone mapping.
 */

/** A full-screen triangle; the fragment shader turns its NDC back into a view direction. */
export const screenVertex = /* glsl */ `
varying vec2 vNdc;
void main() {
  vNdc = position.xy;
  gl_Position = vec4(position.xy, 0.9999, 1.0);
}
`;

/**
 * Space as the ship sees it (marcos, 2026-11-30): deep violet with faint nebulae fixed to the
 * sky's directions, like the reference picture's window. Drawn on `screenVertex`.
 */
export const spaceFragment = /* glsl */ `
uniform mat4 uInvViewProj;
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uNeb[3];
uniform float uNebK;
varying vec2 vNdc;

float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float n3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm3(vec3 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * n3(p); p *= 2.07; a *= 0.5; }
  return v;
}

void main() {
  vec4 p = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(p.xyz / p.w);
  float n = fbm3(dir * 2.2);
  float m = fbm3(dir * 4.5 + 7.0);
  vec3 col = mix(uDeep, uMid, smoothstep(0.35, 0.75, fbm3(dir * 1.3 + 3.0)));
  col += uNeb[0] * smoothstep(0.48, 0.85, n) * uNebK;
  col += uNeb[1] * smoothstep(0.52, 0.9, m) * uNebK * 0.8;
  col += uNeb[2] * smoothstep(0.3, 0.7, n * m * 1.6) * uNebK * 0.5;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor.rgb += (g - 0.5) / 255.0;
}
`;

/** Stars: ICRS unit vectors turned into this place's sky by origen's matrix, as points. */
export const starsVertex = /* glsl */ `
uniform mat3 uRot;
uniform mat4 uViewProj;
uniform float uPx;
uniform vec2 uSize;
uniform float uMaxMag;
uniform float uTime;
uniform float uTwinkle;
uniform float uSizeK;
uniform float uGlow;
attribute float aMag;
attribute vec3 aTint;
varying vec3 vTint;
varying float vAlpha;

void main() {
  vec3 enu = uRot * position;
  vec3 dir = vec3(enu.x, enu.z, -enu.y);
  gl_Position = uViewProj * vec4(dir * 5.0, 1.0);
  float k = clamp((uMaxMag - aMag) / (uMaxMag + 1.5), 0.0, 1.0);
  gl_PointSize = mix(uSize.x, uSize.y, k * k) * uPx * uSizeK;
  float tw = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (1.3 + fract(aMag * 7.31) * 2.2) + aMag * 41.0));
  // More glow lifts the faint stars more than the bright ones.
  float base = pow((0.35 + 0.65 * k) * tw, 1.0 / max(uGlow, 0.3));
  // All round, under the horizon too: the island floats in space (marcos, 2026-11-28).
  vAlpha = base;
  vTint = aTint;
}
`;

export const starsFragment = /* glsl */ `
uniform float uStars;
uniform float uGlow;
varying vec3 vTint;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  // A sharp core and, with more glow, a soft halo around it.
  float core = 1.0 - smoothstep(0.3, 0.8, d);
  float halo = pow(max(1.0 - d, 0.0), 2.5) * max(uGlow - 0.6, 0.0);
  float a = (core + halo) * vAlpha * uStars;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vTint, 1.0);
  #include <colorspace_fragment>
  // Premultiplied; past 1 the light adds up, so a bright star burns brighter than its dot.
  gl_FragColor = vec4(gl_FragColor.rgb * a * (0.7 + 0.3 * uGlow), min(a, 1.0));
}
`;

/**
 * One sky body: a camera-facing card drawn as a big, painted, cartoon sphere (2.5D). The
 * light comes from origen's `light_dir`, turned into the card's own frame, so the Moon and the
 * planets show their real phase and the right tilt of the lit side.
 */
/** Shared by the sky card and the 3D sphere of the body's card. */
export const paintedSphere = /* glsl */ `
uniform vec3 uLit;
uniform vec3 uShade;
uniform vec3 uAccent;
uniform float uLook;
uniform float uSeed;
uniform sampler2D uMap;
uniform float uHasMap;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed * 17.0) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

// Surface colour at a point of the sphere: s = (longitude-ish, latitude) coordinates.
vec3 surface(vec2 s, float lat) {
  vec3 base = uLit;
  if (uLook < 0.5) {                  // sun
    float g = fbm(s * 3.0);
    base = mix(uLit, uShade, 0.25 + 0.35 * g);
  } else if (uLook < 1.5) {           // moon: grey seas
    float m = smoothstep(0.52, 0.66, fbm(s * 2.2 + 3.1));
    base = mix(uLit, uAccent, m * 0.8);
  } else if (uLook < 2.5) {           // rocky
    float m = fbm(s * 3.4);
    base = mix(uLit, uAccent, smoothstep(0.35, 0.75, m));
  } else if (uLook < 3.5) {           // cloudy (Venus)
    float m = fbm(vec2(s.x * 1.4 + lat * 2.0, lat * 5.0));
    base = mix(uLit, uAccent, m * 0.7);
  } else if (uLook < 5.5) {           // banded and ringed
    float w = fbm(vec2(s.x * 2.0, lat * 3.0)) * 0.35;
    float b = sin((lat + w * 0.25) * 15.0);
    base = mix(uLit, uAccent, smoothstep(-0.2, 0.6, b) * 0.75);
  } else {                            // icy
    float b = sin(lat * 6.0 + fbm(s * 2.0) * 1.5);
    base = mix(uLit, uAccent, 0.25 + 0.2 * b);
  }
  // Brush grain: colours barely mixed, never flat.
  base *= 0.93 + 0.12 * fbm(s * 9.0 + 7.0);
  return base;
}

// The painted map (fal.ai, 2026-11-16) where it has loaded; the code-painted surface before.
vec3 paint(vec2 uv, vec2 s, float lat) {
  return uHasMap > 0.5 ? texture2D(uMap, uv).rgb : surface(s, lat);
}

// Lit and shaded tone for a normal and a light direction, in bands like painted cel shading.
vec3 shadeSphere(vec3 base, vec3 n, vec3 l, float isSun) {
  if (isSun > 0.5) return base * (1.05 - 0.25 * (1.0 - n.z));
  float d = dot(n, l);
  float lit = smoothstep(-0.06, 0.1, d);
  float soft = 0.78 + 0.22 * smoothstep(0.1, 0.8, d);
  vec3 dark = mix(uShade, base, 0.12) * 0.42;
  return mix(dark, base * soft, lit);
}
`;

/** The body card's sphere: the same painting on a real sphere that turns. */
export const cardSphereVertex = /* glsl */ `
varying vec3 vObj;
varying vec3 vView;
varying vec2 vUv;
void main() {
  vObj = normalize(position);
  vUv = uv;
  vView = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const cardSphereFragment = /* glsl */ `
uniform vec3 uLight;
varying vec3 vObj;
varying vec3 vView;
varying vec2 vUv;
${paintedSphere}
void main() {
  vec3 n = normalize(vView);
  float lat = vObj.y;
  vec2 sp = vec2(atan(vObj.x, vObj.z), asin(clamp(lat, -1.0, 1.0)));
  float isSun = uLook < 0.5 ? 1.0 : 0.0;
  vec3 col = shadeSphere(paint(vUv, sp, lat), n, uLight, isSun);
  col = mix(col, uShade * 0.5, smoothstep(0.25, 0.0, n.z) * 0.4 * (1.0 - isSun));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

/**
 * A body as a painted sphere hanging around the island (2026-11-16): its map, lit from where
 * the Sun really is for it (origen's light_dir, in world axes), with a soft ink rim. Faded
 * in front of the island and dimmed below the horizon by the caller.
 */
export const orbVertex = /* glsl */ `
varying vec3 vObj;
varying vec3 vNormalView;
varying vec2 vUv;
void main() {
  vObj = normalize(position);
  vUv = uv;
  vNormalView = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const orbFragment = /* glsl */ `
uniform vec3 uLight;
uniform float uAlpha;
uniform float uDim;
uniform vec3 uHaze;
uniform float uHazeK;
varying vec3 vObj;
varying vec3 vNormalView;
varying vec2 vUv;
${paintedSphere}
void main() {
  vec3 n = normalize(vNormalView);
  vec3 l = normalize((viewMatrix * vec4(uLight, 0.0)).xyz);
  float lat = vObj.y;
  vec2 sp = vec2(atan(vObj.x, vObj.z), asin(clamp(lat, -1.0, 1.0)));
  float isSun = uLook < 0.5 ? 1.0 : 0.0;
  vec3 col = shadeSphere(paint(vUv, sp, lat), n, l, isSun);
  // An ink rim on the planets; a hot, bright rim on the Sun.
  float rim = smoothstep(0.32, 0.0, n.z);
  col = mix(col, uShade * 0.5, rim * 0.4 * (1.0 - isSun));
  col += uLit * rim * 0.35 * isSun;
  col *= 1.0 - 0.3 * uDim;
  // Far bodies sink a little into the sky, so depth reads in the orthographic view.
  col = mix(col, uHaze, uHazeK);
  gl_FragColor = vec4(col, uAlpha);
  #include <colorspace_fragment>
}
`;

/** The Sun's soft glow, on a card that always faces the camera. */
export const haloVertex = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy * 2.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const haloFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vP;
void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  float a = pow(1.0 - r, 2.4) * 0.7 * uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}
`;

/** Saturn's rings: painted bands with the Cassini gap, lit a little by the Sun. */
export const ringVertex = /* glsl */ `
varying float vR;
void main() {
  vR = length(position.xy);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const ringFragment = /* glsl */ `
uniform vec3 uLit;
uniform vec3 uAccent;
uniform float uAlpha;
uniform float uDim;
uniform float uInner;
uniform float uOuter;
varying float vR;
void main() {
  float t = (vR - uInner) / (uOuter - uInner);
  float edge = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.95, 1.0, t));
  float gap = 1.0 - 0.75 * smoothstep(0.55, 0.58, t) * (1.0 - smoothstep(0.63, 0.66, t));
  vec3 c = mix(uAccent, uLit, 0.5 + 0.5 * sin(t * 40.0));
  c *= 0.85 + 0.15 * sin(t * 133.0);
  c *= 1.0 - 0.3 * uDim;
  float a = edge * gap * (0.55 + 0.35 * sin(t * 9.0 + 1.0) * 0.5 + 0.2) * uAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}
`;

export const LOOK_INDEX = {
  sun: 0,
  moon: 1,
  rocky: 2,
  cloudy: 3,
  banded: 4,
  ringed: 5,
  icy: 6,
} as const;
