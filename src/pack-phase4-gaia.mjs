import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';
import { writeJSONPackage, hashClassicPackage } from './modular-container-writer.mjs';
import { equatorialPosition, icrsToGalactic } from './galactic.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const snapshot = await readJSON(path.join(root, 'data/phase4/gaia-dr3-snapshot-v1.json'));
const text = await readFile(path.join(root, 'data/phase4/raw/gaia-dr3-parallax-gt20.csv'), 'utf8');
const lines = text.trimEnd().split('\n'), fields = lines[0].split(',');
const nullable = value => value === '' || value === undefined ? null : Number(value);
const records = [];
const nullCounts = { radialVelocity: 0, pmra: 0, pmdec: 0, photGMeanMag: 0 };
for (let index = 1; index < lines.length; index++) {
  const cells = lines[index].split(',');
  const get = field => nullable(cells[fields.indexOf(field)]);
  const ra = get('ra'), dec = get('dec'), parallax = get('parallax');
  assert(Number.isFinite(ra) && Number.isFinite(dec) && parallax > 20);
  const positionICRS = equatorialPosition(ra, dec, parallax);
  const record = {
    sourceId: cells[fields.indexOf('source_id')], randomIndex: Number(get('random_index')),
    ra, dec, parallax, parallaxError: get('parallax_error'), pmra: get('pmra'), pmdec: get('pmdec'),
    radialVelocity: get('radial_velocity'), photGMeanMag: get('phot_g_mean_mag'), ruwe: get('ruwe'),
    positionICRS, positionGalactic: icrsToGalactic(positionICRS),
  };
  if (record.radialVelocity === null) nullCounts.radialVelocity++;
  if (record.pmra === null) nullCounts.pmra++;
  if (record.pmdec === null) nullCounts.pmdec++;
  if (record.photGMeanMag === null) nullCounts.photGMeanMag++;
  records.push(record);
}
assert.equal(records.length, snapshot.rowCount);
assert.equal(new Set(records.map(record => record.sourceId)).size, records.length);
assert(records.every(record => record.positionICRS.every(Number.isFinite) && record.positionGalactic.every(Number.isFinite)));
const output = path.join(root, 'research/phase4');
const value = { schema: 'atlas-phase4-gaia-stars/v1', snapshotDateUTC: snapshot.generatedAt.slice(0, 10), source: { endpoint: snapshot.endpoint, query: snapshot.query, responseSHA256: snapshot.responseSHA256 }, records };
const manifest = await writeJSONPackage({
  root: output, id: 'gaia-dr3', kind: 'gaia-dr3-real-positions', value,
  schema: { schema: value.schema, version: 1, positions: 'pc ICRS and galactic', nulls: 'null, never zero-inferred' },
  metadata: { recordCount: records.length, nullCounts, query: snapshot.query, responseSHA256: snapshot.responseSHA256 },
  snapshotSHA256: snapshot.responseSHA256,
});
const verification = await hashClassicPackage(output, manifest);
assert.equal(verification.length, manifest.bytes);
await mkdir(path.join(output, 'reports'), { recursive: true });
await writeFile(path.join(output, 'reports/gaia-roundtrip.json'), `${JSON.stringify({ schema: 'atlas-phase4-gaia-roundtrip/v1', generatedAt: new Date().toISOString(), records: records.length, nullCounts, packageBytes: manifest.bytes, chunks: manifest.chunkCount, scriptBytes: manifest.totalScriptBytes, packageSHA256: manifest.sha256, pass: true }, null, 2)}\n`);
console.log(JSON.stringify({ schema: manifest.schema, records: records.length, nullCounts, bytes: manifest.bytes, chunks: manifest.chunkCount, scriptBytes: manifest.totalScriptBytes, sha256: manifest.sha256, pass: true }, null, 2));
