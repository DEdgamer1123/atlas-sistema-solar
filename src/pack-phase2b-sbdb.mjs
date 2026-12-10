import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AtlasCatalogView } from './catalog-binary.js';
import { buildContainer, writeClassicPackage, writeJSONPackage } from './modular-container-writer.mjs';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b-modular');
const phase2 = path.join(root, 'data/phase2');
const snapshot = await readJSON(path.join(phase2, 'snapshot-v1.json'));
const snapshotSHA256 = await hashFile(path.join(phase2, 'snapshot-v1.json'));
const sourceBytes = await readFile(path.join(root, 'research/phase2b1-prototype/generated/catalog.atlasbin'));
const sourceManifest = await readJSON(path.join(root, 'research/phase2b1-prototype/generated/catalog-container-manifest.json'));
const view = new AtlasCatalogView(sourceBytes, sourceManifest.schemaSHA256);
const fields = ['spkid', 'epoch', 'e', 'a', 'q', 'i', 'om', 'w', 'ma', 'tp', 'n'];
const schema = {
  schema: 'atlas-modular-orbit-block/v2', fixedHeaderBytes: 128, endianness: 'little', fields,
  units: { spkid: 'NAIF-like SBDB identifier', epoch: 'JD TDB', e: 'dimensionless', a: 'AU', q: 'AU', i: 'degree', om: 'degree', w: 'degree', ma: 'degree', tp: 'JD TDB', n: 'degree/day' },
  model: 'Elementos osculadores SBDB; propagación cónica de dos cuerpos. Posición calculada por modelo, no efeméride exacta ni predicción garantizada.',
  presence: 'uint32: un bit por campo; valor cero bajo máscara cero no es dato.',
};
const blockRows = 50000;
const blocks = [];
const identityHash = createHash('sha256');
for (let rowStart = 0, block = 0; rowStart < view.rowCount; rowStart += blockRows, block++) {
  const rowCount = Math.min(blockRows, view.rowCount - rowStart);
  const presence = new Uint32Array(rowCount);
  const numbers = Object.fromEntries(fields.map(field => [field, new Float64Array(rowCount)]));
  const kinds = new Uint8Array(rowCount);
  const categoryFlags = new Uint16Array(rowCount);
  const rawRows = new Array(rowCount);
  for (let local = 0; local < rowCount; local++) {
    const global = rowStart + local;
    const raw = view.rawRow(global);
    rawRows[local] = view.header.fields.map(field => raw[field]);
    if (raw.equinox !== 'J2000') throw new Error(`Equinoccio no soportado en ${global}`);
    kinds[local] = view.kind(global);
    categoryFlags[local] = view.categoryFlags(global);
    for (let index = 0; index < fields.length; index++) {
      const field = fields[index];
      if (!view.scalarPresent(global, field)) continue;
      presence[local] |= 2 ** index;
      numbers[field][local] = view.numeric(field)[global];
    }
    const fullName = String(raw.full_name).trim();
    identityHash.update(`${raw.spkid}\0${raw.kind}\0${raw.pdes}\0${fullName}\n`);
  }
  const container = await buildContainer({
    magic: 'ATLSORB1', schema, snapshotSHA256,
    header: {
      recordCount: rowCount, rowStart, rowCount, block, fields, equinox: 'J2000',
      snapshotDateUTC: snapshot.snapshotDateUTC,
      quality: 'Modelo cónico dos cuerpos; época y fuente obligatorias; revisar condition_code, data_arc y advertencias antes de interpretar.',
    },
    sections: [
      { name: 'presence', type: 'uint32', count: rowCount, typed: presence },
      { name: 'kind', type: 'uint8', count: rowCount, typed: kinds },
      { name: 'category-flags', type: 'uint16', count: rowCount, typed: categoryFlags },
      ...fields.map(field => ({ name: `number:${field}`, type: 'float64', count: rowCount, typed: numbers[field] })),
    ],
  });
  const orbitPackage = await writeClassicPackage({
    root: output, id: `orbit-${String(block).padStart(3, '0')}`, kind: 'sbdb-orbit-float64', container,
    metadata: { block, rowStart, rowCount, fields, model: schema.model },
  });
  const fichaPackage = await writeJSONPackage({
    root: output, id: `ficha-${String(block).padStart(3, '0')}`, kind: 'sbdb-ficha-raw43',
    schema: { schema: 'atlas-sbdb-ficha-block/v2', fixedHeaderBytes: 128, encoding: 'array-of-43-cell-arrays' },
    value: { rowStart, rowCount, fields: view.header.fields, rows: rawRows },
    metadata: { block, rowStart, rowCount, fields: view.header.fields, model: schema.model },
    snapshotSHA256,
  });
  blocks.push({ block, rowStart, rowCount, orbit: orbitPackage, ficha: fichaPackage });
  console.log(JSON.stringify({ block, rowStart, rowCount, orbitBytes: orbitPackage.bytes, orbitScripts: orbitPackage.totalScriptBytes, fichaBytes: fichaPackage.bytes, fichaScripts: fichaPackage.totalScriptBytes }));
}
assert.equal(identityHash.digest('hex'), sourceManifest.sourceIdentitySHA256);
await mkdir(path.join(output, 'reports'), { recursive: true });
await writeFile(path.join(output, 'reports/sbdb-packages.json'), `${JSON.stringify({ schema: 'atlas-modular-sbdb-packages/v2', generatedAt: new Date().toISOString(), blockRows, blocks, sourceIdentitySHA256: sourceManifest.sourceIdentitySHA256 }, null, 2)}\n`);
console.log(JSON.stringify({ schema: schema.schema, blocks: blocks.length, rows: view.rowCount, orbitBytes: blocks.reduce((sum, block) => sum + block.orbit.bytes, 0), orbitScripts: blocks.reduce((sum, block) => sum + block.orbit.totalScriptBytes, 0), fichaBytes: blocks.reduce((sum, block) => sum + block.ficha.bytes, 0), fichaScripts: blocks.reduce((sum, block) => sum + block.ficha.totalScriptBytes, 0), pass: true }, null, 2));
