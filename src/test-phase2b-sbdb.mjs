import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AtlasCatalogView } from './catalog-binary.js';
import { ModularBinaryView, OrbitBlockView } from './modular-binary.js';
import { hashClassicPackage } from './modular-container-writer.mjs';
import { readJSON } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b-modular');
const sourceBytes = await readFile(path.join(root, 'research/phase2b1-prototype/generated/catalog.atlasbin'));
const sourceManifest = await readJSON(path.join(root, 'research/phase2b1-prototype/generated/catalog-container-manifest.json'));
const source = new AtlasCatalogView(sourceBytes, sourceManifest.schemaSHA256);
const report = await readJSON(path.join(output, 'reports/sbdb-packages.json'));
const started = performance.now();
let rows = 0, cells = 0, scalarChecks = 0;
for (const block of report.blocks) {
  const [orbitBytes, fichaBytes] = await Promise.all([
    hashClassicPackage(output, block.orbit), hashClassicPackage(output, block.ficha),
  ]);
  const orbit = new OrbitBlockView(orbitBytes, block.orbit.schemaSHA256);
  const fichaView = new ModularBinaryView(fichaBytes, 'ATLJSON1', block.ficha.schemaSHA256);
  const ficha = fichaView.json();
  assert.equal(orbit.rowStart, block.rowStart);
  assert.equal(orbit.rowCount, block.rowCount);
  assert.equal(ficha.rowStart, block.rowStart);
  assert.equal(ficha.rowCount, block.rowCount);
  assert.deepEqual(ficha.fields, source.header.fields);
  for (let local = 0; local < block.rowCount; local++) {
    const global = block.rowStart + local;
    const raw = source.rawRow(global);
    assert.deepEqual(ficha.rows[local], source.header.fields.map(field => raw[field]), `Ficha ${global}`);
    const record = orbit.record(local);
    assert.equal(record.equinox, 'J2000');
    assert.equal(orbit.kind(local), source.kind(global));
    assert.equal(orbit.categoryFlags(local), source.categoryFlags(global));
    for (const field of orbit.fields) {
      assert.equal(record[field] !== null, source.scalarPresent(global, field), `Presencia ${field} ${global}`);
      if (record[field] !== null) assert.equal(record[field], source.numeric(field)[global], `Órbita ${field} ${global}`);
      scalarChecks++;
    }
    rows++;
    cells += source.header.fields.length;
  }
}
assert.equal(rows, 1593317);
assert.equal(cells, 68512631);
const result = {
  schema: 'atlas-modular-sbdb-roundtrip/v2', generatedAt: new Date().toISOString(),
  blocks: report.blocks.length, rows, cells, scalarChecks,
  sourceIdentitySHA256: sourceManifest.sourceIdentitySHA256,
  elapsedMs: performance.now() - started,
  memory: process.memoryUsage(), pass: true,
};
if (process.argv.includes('--write-evidence')) await writeFile(path.join(output, 'reports/sbdb-roundtrip.json'), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
