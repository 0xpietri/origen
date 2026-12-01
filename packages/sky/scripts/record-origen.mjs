// Records origen's answers used as test fixtures (by hand, once; tests never call origen).
//   node scripts/record-origen.mjs [base url]
// Writes fixtures/origen-*.json. Each request is fixed in time, so origen answers the
// same bytes again for the same build.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const base = process.argv[2] ?? process.env.ORIGEN_URL ?? 'https://origen.pietri.dev';
const dir = join(import.meta.dirname, '..', 'fixtures');
const place = 'lat=-31.23&lon=-64.32&elev_m=700';
const wanted = {
  'origen-sky-2026-11-15.json': `/v1/sky?${place}&from=2026-11-15T20:00:00Z&hours=6&step_min=10`,
  'origen-sky-2026-12-21.json': `/v1/sky?${place}&from=2026-12-21T15:00:00Z&hours=3&step_min=10`,
  'origen-sky-2026-06-21.json': `/v1/sky?${place}&from=2026-06-21T04:00:00Z&hours=13&step_min=10`,
  'origen-stars.json': '/v1/stars',
  'origen-seasons-2025.json': '/v1/seasons?year=2025',
  'origen-seasons-2026.json': '/v1/seasons?year=2026',
  'origen-seasons-2027.json': '/v1/seasons?year=2027',
};
for (const [file, path] of Object.entries(wanted)) {
  const res = await fetch(new URL(path, base), { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  await writeFile(join(dir, file), await res.text());
  console.log(`${file} <- ${path}`);
}
