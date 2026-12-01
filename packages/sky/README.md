# @origen/sky

origen's sky as every site draws it (marcos, 2026-11-30): unquillo.ar's floating island and
pietri.dev's ship show the same real sky, so the code lives here, once.

- `@origen/sky`: origen's answers (types and shape checks), the sky at any instant by
  interpolating them, how the bodies and stars look (`look.json`, checked by
  `look.schema.json`), where the bodies hang, picking a body on screen, the visitor's sliders,
  and the browser feed that reads a site's copies of the answers.
- `@origen/sky/three`: the shaders, the painted maps (`assets/bodies/`), the stars and the
  `Bodies` and `BodySphere` components for React Three Fiber. A site owns its camera and clock and
  decides how each body shows (`shade`); this draws them.
- `@origen/sky/node`: a site's server reading origen (`readSky`, `readStars`, `readSeasons`).
- `@origen/sky/fixtures/*`: origen's recorded answers, for the sites' tests too.

Nothing here computes astronomy: origen's numbers in, pictures out.

## Use it from a site

```
npm install ../origen/packages/sky
```

The site brings `three`, `react` and `@react-three/fiber`, dedupes them in Vite
(`resolve.dedupe`) and lets the dev server read this folder (`server.fs.allow`). Imports use
`.ts` extensions so Node can load the pure and server parts directly, so the site's tsconfig
needs `allowImportingTsExtensions`.

## Check it

```
npm install
npm run check        # prettier, types and tests
node scripts/record-origen.mjs   # record origen's answers again (by hand, rarely)
```
