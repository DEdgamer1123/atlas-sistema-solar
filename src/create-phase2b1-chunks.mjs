import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { canonicalForSBDB } from './identity-crosswalk.js';
import { orderedPages, readJSON, rowRecord } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const generated = path.join(root, 'research/phase2b1-prototype/generated');
const chunksDir = path.join(generated, 'chunks');
const containerPath = path.join(generated, 'catalog.atlasbin');
const containerManifest = await readJSON(path.join(generated, 'catalog-container-manifest.json'));
const bytes = await readFile(containerPath);
assert.equal(createHash('sha256').update(bytes).digest('hex'), containerManifest.sha256);
const chunkMiB = Number(process.argv.find(arg => arg.startsWith('--chunk-mib='))?.split('=')[1] ?? 8);
if (!Number.isInteger(chunkMiB) || chunkMiB < 1 || chunkMiB > 64) throw new Error('--chunk-mib debe ser un entero entre 1 y 64');
const chunkBytes = chunkMiB * 1024 * 1024;
const gzip = process.argv.includes('--gzip');
const chunks = [];
await mkdir(chunksDir, { recursive: true });
for (let offset = 0, index = 0; offset < bytes.length; offset += chunkBytes, index++) {
  const payload = bytes.subarray(offset, Math.min(offset + chunkBytes, bytes.length));
  const storedPayload = gzip ? gzipSync(payload, { level: 9 }) : payload;
  const base64 = storedPayload.toString('base64');
  const file = `chunk-${String(index).padStart(5, '0')}.js`;
  const script = `globalThis.__ATLAS_CATALOG_CHUNK__(${index},"${base64}");\n`;
  const scriptBuffer = Buffer.from(script, 'utf8');
  const record = {
    index, file: `chunks/${file}`, offset, bytes: payload.length, storedBytes: storedPayload.length,
    encoding: gzip ? 'gzip-base64' : 'base64', base64Length: base64.length,
    binarySHA256: createHash('sha256').update(payload).digest('hex'),
    storedSHA256: createHash('sha256').update(storedPayload).digest('hex'),
    scriptBytes: scriptBuffer.length, scriptSHA256: createHash('sha256').update(scriptBuffer).digest('hex'),
  };
  await writeFile(path.join(chunksDir, file), scriptBuffer);
  chunks.push(record);
}

const samples = [];
const wanted = new Map([[1000001, 'first'], [20000016, 'psyche-asymmetric-sigma'], [20134340, 'pluto'], [54679355, 'last']]);
for (const pageRecord of orderedPages(await readJSON(path.join(root, 'data/phase2/snapshot-v1.json')))) {
  const page = await readJSON(path.join(root, 'data/phase2', pageRecord.file));
  for (let rowIndex = 0; rowIndex < page.data.length; rowIndex++) {
    const spkid = Number(page.data[rowIndex][0]);
    if (!wanted.has(spkid)) continue;
    const raw = rowRecord(page.fields, page.data[rowIndex]);
    samples.push({ id: wanted.get(spkid), spkid, globalRow: pageRecord.offset + rowIndex, raw, canonicalId: canonicalForSBDB(spkid) });
  }
}
assert.equal(samples.length, 4);
samples.sort((a, b) => a.globalRow - b.globalRow);
const manifest = {
  schema: 'atlas-phase2b1-classic-chunks/v1',
  generatedAt: new Date().toISOString(),
  container: { ...containerManifest, container: '../catalog.atlasbin' },
  schemaSHA256: containerManifest.schemaSHA256,
  rowCount: containerManifest.rowCount,
  aliasCount: containerManifest.aliasCount,
  chunkPayloadBytes: chunkBytes,
  chunkEncoding: gzip ? 'gzip-base64' : 'base64',
  gzipLevel: gzip ? 9 : null,
  chunkCount: chunks.length,
  totalBinaryBytes: bytes.length,
  totalStoredBytes: chunks.reduce((sum, chunk) => sum + chunk.storedBytes, 0),
  totalBase64Characters: chunks.reduce((sum, chunk) => sum + chunk.base64Length, 0),
  totalScriptBytes: chunks.reduce((sum, chunk) => sum + chunk.scriptBytes, 0),
  countPolicy: 'Los chunks son rangos binarios SoA, no grupos de objetos: se verifica offset+bytes+hash de cada uno y rowCount=1593317 al completar el contenedor. No se atribuye un recuento de objetos engañoso a una sección parcial.',
  chunks,
  samples,
  transport: 'Scripts clásicos file:// cargados secuencialmente; Worker Blob inline; sin fetch/XHR/importScripts.',
};
const serialized = `${JSON.stringify(manifest, null, 2)}\n`;
await writeFile(path.join(generated, 'chunk-manifest.json'), serialized);
await writeFile(path.join(chunksDir, 'manifest.js'), `globalThis.__ATLAS_CATALOG_MANIFEST__=${JSON.stringify(manifest)};\n`);
console.log(JSON.stringify({ schema: manifest.schema, chunkCount: chunks.length, chunkPayloadBytes: chunkBytes, chunkEncoding: manifest.chunkEncoding, totalBinaryBytes: manifest.totalBinaryBytes, totalStoredBytes: manifest.totalStoredBytes, totalBase64Characters: manifest.totalBase64Characters, totalScriptBytes: manifest.totalScriptBytes, samples: samples.map(sample => ({ id: sample.id, globalRow: sample.globalRow, spkid: sample.spkid })), pass: true }, null, 2));
