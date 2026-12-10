import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const snapshot = await readJSON(path.join(root, 'data/phase2/snapshot-v1.json'));
const records = [];
let rows = 0, unknownGM = 0;
for (const page of Object.values(snapshot.pages).sort((a, b) => a.offset - b.offset)) {
  const file = path.join(root, 'data/phase2', page.file);
  assert.equal(await hashFile(file), page.sha256, `Página alterada: ${page.file}`);
  const raw = await readJSON(file);
  const gmIndex = raw.fields.indexOf('GM'), spkidIndex = raw.fields.indexOf('spkid');
  for (const cells of raw.data) {
    rows++;
    if (cells[gmIndex] === null || cells[gmIndex] === undefined || cells[gmIndex] === '') { unknownGM++; continue; }
    const record = Object.fromEntries(raw.fields.map((field, index) => [field, cells[index]]));
    records.push({ canonicalId: Number(record.spkid) === 20134340 ? 'atlas:pluto' : `sbdb:${record.spkid}`, sourcePage: page.file, sourcePageSHA256: page.sha256, record });
  }
}
assert.equal(rows, 1593317);
assert.equal(records.length, 18);
assert.equal(unknownGM, 1593299);
assert.equal(new Set(records.map(item => item.canonicalId)).size, 18);
const KM_PER_AU = 149597870.7;
for (const item of records) {
  const gm = Number(item.record.GM);
  assert(Number.isFinite(gm) && gm > 0);
  item.gmKm3s2 = gm;
  item.gmAU = gm * 86400 * 86400 / (KM_PER_AU ** 3);
  item.gmStatus = 'measured';
}
const output = {
  schema: 'atlas-phase3-published-masses/v1', generatedAt: new Date().toISOString(),
  snapshotDateUTC: snapshot.snapshotDateUTC,
  source: { url: snapshot.api.url, version: snapshot.api.version, fullPrecision: true, snapshotSHA256: await hashFile(path.join(root, 'data/phase2/snapshot-v1.json')) },
  policy: 'Solo GM publicado; no se estima ni se infiere masa. Los desconocidos no se contabilizan como cero físico ni contribuyen al campo.',
  counts: { sbdbRows: rows, measured: records.length, estimated: 0, unknown: unknownGM },
  records,
};
await writeFile(path.join(here, 'gravity-masses.json'), `${JSON.stringify(output, null, 2)}\n`);
console.log(JSON.stringify({ schema: output.schema, counts: output.counts, sha256: await hashFile(path.join(here, 'gravity-masses.json')) }, null, 2));
