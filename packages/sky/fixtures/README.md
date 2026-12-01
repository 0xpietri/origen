# origen fixtures (step 6)

Recorded once by hand with `node scripts/record-origen.mjs` (this package) from https://origen.pietri.dev
(origen 0.1.0, DE440s) on 2026-11-16. Each request fixes `from`, so origen gives the same
bytes again for the same build. They are kept exactly as origen sent them (prettier ignores
them).

- `origen-sky-2026-11-15.json`: Unquillo, 6 hours from 2026-11-15T20:00Z, 10-minute samples.
- `origen-sky-2026-12-21.json`: 3 hours around the December solstice noon.
- `origen-sky-2026-06-21.json`: 13 hours across the June solstice night and noon.
- `origen-stars.json`: `/v1/stars` (1,625 Hipparcos stars to magnitude 5).
- `origen-seasons-2025.json`, `-2026`, `-2027`: `/v1/seasons`.

Tests never call origen live (CLAUDE.md).
