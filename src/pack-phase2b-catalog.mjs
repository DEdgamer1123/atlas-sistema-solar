import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalForSBDB } from './identity-crosswalk.js';
import { cometAliases, hashFile, hasValue, normalizeIdentity, orderedPages, readJSON, rowRecord } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const phase2 = path.join(root, 'data/phase2');
const outputDir = path.join(root, 'research/phase2b1-prototype/generated');
const output = path.join(outputDir, 'catalog.atlasbin');
const manifestOutput = path.join(outputDir, 'catalog-container-manifest.json');
const started = performance.now();
const schemaBytes = await readFile(path.join(root, 'src/catalog-binary-schema.json'));
const schema = JSON.parse(schemaBytes.toString('utf8'));
const schemaSHA256 = createHash('sha256').update(schemaBytes).digest('hex');
const manifest = await readJSON(path.join(phase2, 'snapshot-v1.json'));
const reconciliation = await readJSON(path.join(phase2, 'reconciliation-v1.json'));
const snapshotSHA256 = await hashFile(path.join(phase2, 'snapshot-v1.json'));
const apiOnly = new Set((await readJSON(path.join(phase2, 'derived/reconciliation-unmatched-api.json'))).map(record => Number(record.spkid)));
const rows = manifest.control.initial.queryCount;
assert.equal(rows, 1593317);
assert.equal(schema.fields.length, 43);
assert.equal(schema.numericFields.length, 23);
assert.equal(schema.rawNumericStringFields.length, 21);
assert.equal(schema.textFields.length, 20);
assert.equal(schema.denseNumericFields.length, 15);

const dictionary = [''];
const dictionaryMap = new Map([['', 0]]);
function intern(value) {
  const string = String(value);
  const prior = dictionaryMap.get(string);
  if (prior !== undefined) return prior;
  const index = dictionary.length;
  dictionary.push(string);
  dictionaryMap.set(string, index);
  return index;
}
const atlasSun = intern('atlas:sun');
const presenceLo = new Uint32Array(rows);
const presenceHi = new Uint32Array(rows);
const numericPresence = new Uint32Array(rows);
const canonicalIds = new Uint32Array(rows);
const parentIds = new Uint32Array(rows);
const kinds = new Uint8Array(rows);
const levels = new Uint8Array(rows);
const categories = new Uint16Array(rows);
const sourcePages = new Uint16Array(rows);
const numericColumns = Object.fromEntries(schema.denseNumericFields.map(field => [field, new Float64Array(rows)]));
const rawColumns = Object.fromEntries(schema.rawNumericStringFields.map(field => [field, {
  offsets: new Uint32Array(rows), lengths: new Uint8Array(rows), bytes: Buffer.allocUnsafe(rows * 24), used: 0,
}]));
const textColumns = Object.fromEntries(schema.textFields.map(field => [field, new Uint32Array(rows)]));
const sparse = Object.fromEntries(schema.physicalSparseFields.map(field => [field, { rows: [], values: [], dict: [] }]));
const aliasRow = [], aliasDict = [], aliasKind = [], aliasSource = [];
const coverage = {
  kind: { an: 0, au: 0, cn: 0, cu: 0 }, level: { A: 0, B: 0, C: 0, D: 0 },
  category: { TNO: 0, NEO: 0, PHA: 0, INTERSTELLAR: 0, API_ONLY: 0 },
};
const fieldIndex = Object.fromEntries(schema.fields.map((field, index) => [field, index]));
const numericIndex = Object.fromEntries(schema.numericFields.map((field, index) => [field, index]));
const identityHash = createHash('sha256');
const canonicalHash = createHash('sha256');
const interstellar = new Set([50788063, 1003639, 1004083]);
let rowIndex = 0;
let maxRSS = 0, maxHeapUsed = 0;
function memorySample() {
  const memory = process.memoryUsage();
  maxRSS = Math.max(maxRSS, memory.rss);
  maxHeapUsed = Math.max(maxHeapUsed, memory.heapUsed);
}
function addAlias(row, value, kind, source, seen) {
  const string = String(value);
  if (!string) return;
  const key = `${kind}\0${source}\0${string}`;
  if (seen.has(key)) return;
  seen.add(key);
  aliasRow.push(row);
  aliasDict.push(intern(string));
  aliasKind.push(schema.aliasKinds.indexOf(kind));
  aliasSource.push(schema.aliasSources.indexOf(source));
}
function appendLexeme(column, row, value) {
  const text = String(value);
  const length = Buffer.byteLength(text, 'utf8');
  assert(length <= 255, `Lexema demasiado largo en fila ${row}`);
  if (column.used + length > column.bytes.length) {
    const expanded = Buffer.allocUnsafe(Math.max(column.bytes.length * 2, column.used + length));
    column.bytes.copy(expanded, 0, 0, column.used);
    column.bytes = expanded;
  }
  column.offsets[row] = column.used;
  column.lengths[row] = length;
  column.bytes.write(text, column.used, length, 'utf8');
  column.used += length;
}

for (const [pageIndex, pageRecord] of orderedPages(manifest).entries()) {
  const page = await readJSON(path.join(phase2, pageRecord.file));
  assert.deepEqual(page.fields, schema.fields);
  for (const rawRow of page.data) {
    const record = rowRecord(page.fields, rawRow);
    const row = rowIndex++;
    const spkid = Number(record.spkid);
    const fullName = String(record.full_name).trim();
    identityHash.update(`${spkid}\0${record.kind}\0${record.pdes}\0${fullName}\n`);
    const canonicalId = canonicalForSBDB(spkid);
    canonicalHash.update(`${canonicalId}\n`);
    canonicalIds[row] = intern(canonicalId);
    parentIds[row] = atlasSun;
    kinds[row] = schema.kindCodes[record.kind];
    const level = spkid === 20134340 ? 'A' : 'C';
    levels[row] = schema.levelCodes[level];
    coverage.kind[record.kind]++;
    coverage.level[level]++;
    sourcePages[row] = pageIndex;
    let flags = 0;
    if (record.class === 'TNO') { flags |= schema.categoryFlags.TNO; coverage.category.TNO++; }
    if (record.neo === 'Y' || record.neo === true) { flags |= schema.categoryFlags.NEO; coverage.category.NEO++; }
    if (record.pha === 'Y' || record.pha === true) { flags |= schema.categoryFlags.PHA; coverage.category.PHA++; }
    if (interstellar.has(spkid)) { flags |= schema.categoryFlags.INTERSTELLAR; coverage.category.INTERSTELLAR++; }
    if (apiOnly.has(spkid)) { flags |= schema.categoryFlags.API_ONLY; coverage.category.API_ONLY++; }
    categories[row] = flags;

    for (const field of schema.fields) {
      const value = record[field];
      if (!hasValue(value)) continue;
      const index = fieldIndex[field];
      if (index < 32) presenceLo[row] |= 2 ** index; else presenceHi[row] |= 2 ** (index - 32);
      if (schema.jsonNumberFields.includes(field)) assert.equal(typeof value, 'number', `Tipo crudo ${field} fila ${row}`);
      else assert.equal(typeof value, 'string', `Tipo crudo ${field} fila ${row}`);
    }
    for (const field of schema.numericFields) {
      const value = record[field];
      if (!hasValue(value)) continue;
      let numeric = Number(value);
      if (!Number.isFinite(numeric)) {
        if (field === 'diameter_sigma' && typeof value === 'string' && /^[+-]?\d+(?:\.\d+)?\/[+-]?\d+(?:\.\d+)?$/.test(value)) numeric = null;
        else throw new TypeError(`Valor numérico inválido ${field}=${value} fila ${row}`);
      }
      if (numeric !== null) numericPresence[row] |= 2 ** numericIndex[field];
      if (schema.denseNumericFields.includes(field)) numericColumns[field][row] = numeric ?? 0;
      if (schema.rawNumericStringFields.includes(field)) appendLexeme(rawColumns[field], row, value);
    }
    for (const field of schema.textFields) if (hasValue(record[field])) textColumns[field][row] = intern(record[field]);
    for (const field of schema.physicalSparseFields) {
      if (!hasValue(record[field])) continue;
      const target = sparse[field];
      target.rows.push(row);
      if (schema.rawNumericStringFields.includes(field)) target.values.push(numericPresence[row] & (2 ** numericIndex[field]) ? Number(record[field]) : 0);
      else target.dict.push(textColumns[field][row]);
    }
    const aliases = new Set();
    if (record.kind === 'an' || record.kind === 'au') {
      const primary = normalizeIdentity(record.pdes);
      addAlias(row, primary, 'primary-normalized', 'pdes', aliases);
      if (record.kind === 'au' && (record.prefix === 'A' || fullName.includes('A/'))) addAlias(row, `A/${primary}`, 'daily-alias', 'derived-daily-reconciliation', aliases);
    } else {
      const primary = normalizeIdentity(record.full_name);
      addAlias(row, primary, 'primary-normalized', 'full_name', aliases);
      for (const alias of cometAliases(fullName, record.pdes, record.name)) addAlias(row, alias, 'daily-alias', 'derived-daily-reconciliation', aliases);
    }
    addAlias(row, fullName, 'full-name', 'full_name', aliases);
    if (hasValue(record.name)) addAlias(row, String(record.name).trim(), 'name', 'name', aliases);
    if (spkid === 20134340) {
      addAlias(row, 'Plutón', 'curated-level-a', 'BODIES', aliases);
      addAlias(row, 'Pluto', 'curated-level-a', 'BODIES', aliases);
      addAlias(row, '999', 'naif-target', 'EPHEMERIS_IDS', aliases);
      addAlias(row, String(spkid), 'sbdb-spkid', 'pdes', aliases);
      addAlias(row, '1930 BM', 'curated-level-a', 'BODIES', aliases);
    }
  }
  memorySample();
}
assert.equal(rowIndex, rows);
assert.equal(identityHash.digest('hex'), reconciliation.snapshotSHA256Basis.identityHash);
assert.equal(aliasRow.length, aliasDict.length);
assert.equal(aliasRow.length, aliasKind.length);
assert.equal(aliasRow.length, aliasSource.length);
assert(aliasKind.every(index => index >= 0));
assert(aliasSource.every(index => index >= 0));
assert.deepEqual(coverage.kind, reconciliation.apiCounts);
assert.deepEqual(coverage.level, { A: 1, B: 0, C: rows - 1, D: 0 });
assert.equal(coverage.category.TNO, 8391);
assert.equal(coverage.category.NEO, 43375);
assert.equal(coverage.category.PHA, 2554);
assert.equal(coverage.category.INTERSTELLAR, 3);
assert.equal(coverage.category.API_ONLY, 254);

const sections = [];
const bufferOf = typed => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
function addSection(name, type, count, buffer, field = null) {
  sections.push({ name, type, count, field, buffer });
}
addSection('presence-lo', 'uint32', rows, bufferOf(presenceLo));
addSection('presence-hi', 'uint32', rows, bufferOf(presenceHi));
addSection('numeric-presence', 'uint32', rows, bufferOf(numericPresence));
addSection('canonical-id', 'dict-index:uint32', rows, bufferOf(canonicalIds));
addSection('parent-id', 'dict-index:uint32', rows, bufferOf(parentIds));
addSection('kind', 'uint8', rows, bufferOf(kinds));
addSection('level', 'uint8', rows, bufferOf(levels));
addSection('category-flags', 'uint16', rows, bufferOf(categories));
addSection('source-page', 'uint16', rows, bufferOf(sourcePages));
for (const field of schema.denseNumericFields) addSection(`number:${field}`, 'float64', rows, bufferOf(numericColumns[field]), field);
for (const field of schema.rawNumericStringFields) {
  const column = rawColumns[field];
  addSection(`raw:${field}`, 'lexeme-offset:uint32', rows, bufferOf(column.offsets), field);
  addSection(`raw:${field}:length`, 'uint8', rows, bufferOf(column.lengths), field);
  addSection(`raw:${field}:bytes`, 'utf8', column.used, column.bytes.subarray(0, column.used), field);
}
for (const field of schema.textFields) addSection(`text:${field}`, 'dict-index:uint32', rows, bufferOf(textColumns[field]), field);
addSection('alias-row', 'uint32', aliasRow.length, bufferOf(Uint32Array.from(aliasRow)));
addSection('alias-dict', 'dict-index:uint32', aliasRow.length, bufferOf(Uint32Array.from(aliasDict)));
addSection('alias-kind', 'uint8', aliasRow.length, bufferOf(Uint8Array.from(aliasKind)));
addSection('alias-source', 'uint8', aliasRow.length, bufferOf(Uint8Array.from(aliasSource)));
for (const field of schema.physicalSparseFields) {
  const target = sparse[field];
  addSection(`sparse:${field}:rows`, 'uint32', target.rows.length, bufferOf(Uint32Array.from(target.rows)), field);
  if (schema.rawNumericStringFields.includes(field)) addSection(`sparse:${field}:values`, 'float64', target.rows.length, bufferOf(Float64Array.from(target.values)), field);
  else addSection(`sparse:${field}:dict`, 'dict-index:uint32', target.rows.length, bufferOf(Uint32Array.from(target.dict)), field);
}

let dictionaryByteLength = 0;
const dictionaryParts = new Array(dictionary.length);
for (let index = 0; index < dictionary.length; index++) {
  const bytes = Buffer.from(dictionary[index], 'utf8');
  dictionaryParts[index] = bytes;
  dictionaryByteLength += bytes.length;
  assert(dictionaryByteLength <= 0xffffffff, 'El diccionario supera uint32');
}
const dictionaryOffsets = new Uint32Array(dictionary.length + 1);
let dictionaryOffset = 0;
for (let index = 0; index < dictionary.length; index++) {
  dictionaryOffsets[index] = dictionaryOffset;
  dictionaryOffset += dictionaryParts[index].length;
}
dictionaryOffsets[dictionary.length] = dictionaryOffset;
addSection('dict-offsets', 'uint32', dictionaryOffsets.length, bufferOf(dictionaryOffsets));
addSection('dict-bytes', 'utf8', dictionaryOffset, Buffer.concat(dictionaryParts, dictionaryOffset));

let payloadBytes = 0;
const layout = [];
for (const section of sections) {
  const padding = (8 - (payloadBytes % 8)) % 8;
  payloadBytes += padding;
  layout.push({ name: section.name, type: section.type, count: section.count, field: section.field, relativeOffset: payloadBytes, length: section.buffer.length, paddingBytesBefore: padding });
  payloadBytes += section.buffer.length;
}
const header = {
  ...schema,
  rowCount: rows,
  sectionCount: layout.length,
  dictionaryCount: dictionary.length,
  dictionaryBytes: dictionaryOffset,
  aliasCount: aliasRow.length,
  snapshotDateUTC: manifest.snapshotDateUTC,
  snapshotManifestSHA256: snapshotSHA256,
  sourceIdentitySHA256: reconciliation.snapshotSHA256Basis.identityHash,
  canonicalIdentitySHA256: canonicalHash.digest('hex'),
  coverage,
  sources: {
    query: { url: manifest.api.url, version: manifest.api.version, fields: manifest.api.fields, pageSize: manifest.api.pageSize, fullPrecision: manifest.api.fullPrecision },
    pages: orderedPages(manifest),
    staticSources: manifest.staticSources,
  },
  sections: layout,
};
let headerBuffer = Buffer.from(JSON.stringify(header), 'utf8');
const headerPadding = (8 - ((128 + headerBuffer.length) % 8)) % 8;
if (headerPadding) headerBuffer = Buffer.concat([headerBuffer, Buffer.alloc(headerPadding, 0x20)]);
assert.equal((128 + headerBuffer.length) % 8, 0);
const payloadHash = createHash('sha256');
for (const section of layout) {
  if (section.paddingBytesBefore) payloadHash.update(Buffer.alloc(section.paddingBytesBefore));
  payloadHash.update(sections.find(candidate => candidate.name === section.name).buffer);
}
const payloadSHA256 = payloadHash.digest('hex');
const fixed = Buffer.alloc(128);
fixed.write('ATLSB2B1', 0, 'ascii');
fixed.writeUInt16LE(1, 8);
fixed.writeUInt16LE(0, 10);
fixed.writeUInt32LE(0x01020304, 12);
fixed.writeUInt32LE(headerBuffer.length, 16);
fixed.writeUInt32LE(rows, 20);
fixed.writeUInt32LE(layout.length, 24);
fixed.writeUInt32LE(0, 28);
fixed.write(schemaSHA256, 32, 32, 'hex');
fixed.write(snapshotSHA256, 64, 32, 'hex');
fixed.write(payloadSHA256, 96, 32, 'hex');

await mkdir(outputDir, { recursive: true });
const stream = createWriteStream(output);
const containerHash = createHash('sha256');
async function writePart(buffer) {
  containerHash.update(buffer);
  if (!stream.write(buffer)) await once(stream, 'drain');
}
await writePart(fixed);
await writePart(headerBuffer);
for (const section of layout) {
  if (section.paddingBytesBefore) await writePart(Buffer.alloc(section.paddingBytesBefore));
  await writePart(sections.find(candidate => candidate.name === section.name).buffer);
}
stream.end();
await once(stream, 'finish');
const containerSHA256 = containerHash.digest('hex');
const info = await stat(output);
assert.equal(info.size, 128 + headerBuffer.length + payloadBytes);
assert.equal(await hashFile(output), containerSHA256);
memorySample();
const containerManifest = {
  schema: 'atlas-phase2b1-container-manifest/v1',
  generatedAt: new Date().toISOString(),
  container: 'catalog.atlasbin', bytes: info.size, sha256: containerSHA256,
  payloadSHA256, schemaSHA256, snapshotSHA256, sourceIdentitySHA256: header.sourceIdentitySHA256, canonicalIdentitySHA256: header.canonicalIdentitySHA256,
  rowCount: rows, aliasCount: aliasRow.length, dictionaryCount: dictionary.length, dictionaryBytes: dictionaryOffset,
  headerBytes: headerBuffer.length, payloadBytes, sectionCount: layout.length,
  coverage,
  deterministic: 'Sin fecha de generación dentro del contenedor; mismo snapshot y esquema => mismos bytes.',
  elapsedMs: performance.now() - started,
  memory: { maxObservedRSSBytes: maxRSS, maxObservedHeapUsedBytes: maxHeapUsed },
};
await writeFile(manifestOutput, `${JSON.stringify(containerManifest, null, 2)}\n`);
console.log(JSON.stringify({ schema: containerManifest.schema, bytes: info.size, MiB: info.size / 1048576, sha256: containerSHA256, rows, aliases: aliasRow.length, dictionaryCount: dictionary.length, dictionaryBytes: dictionaryOffset, sections: layout.length, coverage, elapsedMs: containerManifest.elapsedMs, memory: containerManifest.memory }, null, 2));
