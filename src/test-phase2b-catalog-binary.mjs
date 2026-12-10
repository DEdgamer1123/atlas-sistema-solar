import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AtlasCatalogView } from './catalog-binary.js';
import { canonicalForSBDB } from './identity-crosswalk.js';
import { cometAliases, hashFile, hasValue, normalizeIdentity, orderedPages, readJSON, rowRecord } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const generated = path.join(root, 'research/phase2b1-prototype/generated');
const containerPath = path.join(generated, 'catalog.atlasbin');
const manifest = await readJSON(path.join(generated, 'catalog-container-manifest.json'));
const bytes = await readFile(containerPath);
const started = performance.now();
assert.equal(bytes.length, manifest.bytes);
assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.sha256);
const view = new AtlasCatalogView(bytes, manifest.schemaSHA256);
const dataOffset = 128 + view.headerBytes;
assert.equal(createHash('sha256').update(bytes.subarray(dataOffset)).digest('hex'), manifest.payloadSHA256);
assert.equal(view.snapshotSHA256, manifest.snapshotSHA256);
assert.equal(view.rowCount, 1593317);
assert.equal(view.header.aliasCount, 3232236);
const schema = view.header;
const sparseCursors = Object.fromEntries(schema.physicalSparseFields.map(field => [field, 0]));
const sparseRows = Object.fromEntries(schema.physicalSparseFields.map(field => [field, view.uint32(`sparse:${field}:rows`)]));
const missingFields = Object.fromEntries(schema.fields.map(field => [field, 0]));
const branchCounts = { elliptic: 0, parabolic: 0, hyperbolic: 0, invalidEccentricity: 0 };
const canonicalHash = createHash('sha256');
const decodedIdentityHash = createHash('sha256');
const aliasRow = view.uint32('alias-row');
const interstellar = new Set([50788063, 1003639, 1004083]);
const apiOnly = new Set((await readJSON(path.join(root, 'data/phase2/derived/reconciliation-unmatched-api.json'))).map(record => Number(record.spkid)));
const snapshot = await readJSON(path.join(root, 'data/phase2/snapshot-v1.json'));
let rowIndex = 0;
let aliasesChecked = 0;
let psychePass = false;
let maxRSS = 0, maxHeapUsed = 0;
function memorySample() { const memory = process.memoryUsage(); maxRSS = Math.max(maxRSS, memory.rss); maxHeapUsed = Math.max(maxHeapUsed, memory.heapUsed); }
function expectedAliases(record) {
  const spkid = Number(record.spkid), fullName = String(record.full_name).trim(), aliases = [];
  const seen = new Set();
  const add = (value, kind, source) => { const key = `${kind}\0${source}\0${value}`; if (value && !seen.has(key)) { seen.add(key); aliases.push({ value: String(value), kind, source }); } };
  if (record.kind === 'an' || record.kind === 'au') {
    const primary = normalizeIdentity(record.pdes);
    add(primary, 'primary-normalized', 'pdes');
    if (record.kind === 'au' && (record.prefix === 'A' || fullName.includes('A/'))) add(`A/${primary}`, 'daily-alias', 'derived-daily-reconciliation');
  } else {
    add(normalizeIdentity(record.full_name), 'primary-normalized', 'full_name');
    for (const alias of cometAliases(fullName, record.pdes, record.name)) add(alias, 'daily-alias', 'derived-daily-reconciliation');
  }
  add(fullName, 'full-name', 'full_name');
  if (hasValue(record.name)) add(String(record.name).trim(), 'name', 'name');
  if (spkid === 20134340) {
    add('Plutón', 'curated-level-a', 'BODIES'); add('Pluto', 'curated-level-a', 'BODIES');
    add('999', 'naif-target', 'EPHEMERIS_IDS'); add(String(spkid), 'sbdb-spkid', 'pdes'); add('1930 BM', 'curated-level-a', 'BODIES');
  }
  return aliases;
}

for (const [pageIndex, pageRecord] of orderedPages(snapshot).entries()) {
  const page = await readJSON(path.join(root, 'data/phase2', pageRecord.file));
  for (const inputRow of page.data) {
    const row = rowIndex++;
    const input = rowRecord(page.fields, inputRow);
    const raw = view.rawRow(row);
    assert.deepEqual(raw, input, `Round-trip crudo fila ${row}`);
    for (const field of schema.fields) {
      if (!hasValue(input[field])) missingFields[field]++;
      assert.equal(view.present(row, field), hasValue(input[field]), `Máscara ${field} fila ${row}`);
    }
    const computational = view.computationalRow(row);
    for (const field of schema.numericFields) {
      const scalar = hasValue(input[field]) && Number.isFinite(Number(input[field]));
      assert.equal(view.scalarPresent(row, field), scalar, `Máscara numérica ${field} fila ${row}`);
      if (scalar) assert.equal(computational[field], Number(input[field]), `Float64 ${field} fila ${row}`);
      else assert.equal(computational[field], null);
    }
    for (const field of schema.physicalSparseFields) {
      if (!hasValue(input[field])) continue;
      const cursor = sparseCursors[field]++;
      assert.equal(sparseRows[field][cursor], row, `Sparse ${field} fila ${row}`);
      const physical = view.physicalValue(field, row);
      if (schema.rawNumericStringFields.includes(field)) {
        if (view.scalarPresent(row, field)) assert.equal(physical, Number(input[field]));
        else assert.equal(physical, 0);
      } else assert.equal(physical, input[field]);
    }
    const spkid = Number(input.spkid);
    const canonical = canonicalForSBDB(spkid);
    assert.equal(view.canonicalId(row), canonical);
    canonicalHash.update(`${canonical}\n`);
    decodedIdentityHash.update(`${spkid}\0${input.kind}\0${input.pdes}\0${String(input.full_name).trim()}\n`);
    assert.equal(view.parentId(row), 'atlas:sun');
    assert.equal(view.kind(row), schema.kindCodes[input.kind]);
    assert.equal(view.level(row), spkid === 20134340 ? schema.levelCodes.A : schema.levelCodes.C);
    assert.equal(view.sourcePage(row), pageIndex);
    let flags = 0;
    if (input.class === 'TNO') flags |= schema.categoryFlags.TNO;
    if (input.neo === 'Y' || input.neo === true) flags |= schema.categoryFlags.NEO;
    if (input.pha === 'Y' || input.pha === true) flags |= schema.categoryFlags.PHA;
    if (interstellar.has(spkid)) flags |= schema.categoryFlags.INTERSTELLAR;
    if (apiOnly.has(spkid)) flags |= schema.categoryFlags.API_ONLY;
    assert.equal(view.categoryFlags(row), flags);
    const actualAliases = view.aliases(row);
    assert.deepEqual(actualAliases, expectedAliases(input), `Aliases fila ${row}`);
    aliasesChecked += actualAliases.length;
    const e = Number(input.e);
    const branch = !Number.isFinite(e) || e < 0 ? 'invalidEccentricity' : e < 1 ? 'elliptic' : e === 1 ? 'parabolic' : 'hyperbolic';
    branchCounts[branch]++;
    if (spkid === 20000016) {
      psychePass = true;
      assert.equal(raw.diameter_sigma, '-1/+4');
      assert.equal(view.present(row, 'diameter_sigma'), true);
      assert.equal(view.scalarPresent(row, 'diameter_sigma'), false);
      assert.equal(computational.diameter_sigma, null);
    }
  }
  memorySample();
}
assert.equal(rowIndex, 1593317);
assert.equal(aliasesChecked, view.header.aliasCount);
for (let index = 1; index < aliasRow.length; index++) assert(aliasRow[index] >= aliasRow[index - 1], 'Alias fuera de orden');
assert.equal(decodedIdentityHash.digest('hex'), manifest.sourceIdentitySHA256);
assert.equal(canonicalHash.digest('hex'), manifest.canonicalIdentitySHA256);
assert.deepEqual(branchCounts, { elliptic: 1591028, parabolic: 1763, hyperbolic: 526, invalidEccentricity: 0 });
assert.equal(psychePass, true);
for (const field of schema.physicalSparseFields) assert.equal(sparseCursors[field], sparseRows[field].length, `Cobertura sparse ${field}`);
for (const field of ['epoch', 'e', 'q', 'i', 'om', 'w', 'tp']) assert.equal(missingFields[field], 0);
for (const field of ['a', 'n']) assert.equal(missingFields[field], 1763);
assert.equal(missingFields.ma, 1764);
assert.equal(missingFields.diameter, 1453629);
assert.equal(missingFields.GM, 1593299);
assert.equal(missingFields.albedo, 1454836);
assert.equal(missingFields.H, 4596);
memorySample();
const evidence = {
  schema: 'atlas-phase2b1-roundtrip/v1', generatedAt: new Date().toISOString(),
  container: 'catalog.atlasbin', containerSHA256: manifest.sha256, payloadSHA256: manifest.payloadSHA256,
  rows: rowIndex, cellsChecked: rowIndex * schema.fields.length, aliasesChecked: view.header.aliasCount,
  dictionaryCount: view.header.dictionaryCount, branchCounts, missingFields,
  sourceIdentitySHA256: manifest.sourceIdentitySHA256, canonicalIdentitySHA256: manifest.canonicalIdentitySHA256,
  sparsePresence: Object.fromEntries(schema.physicalSparseFields.map(field => [field, sparseCursors[field]])),
  asymmetricSigma: { spkid: 20000016, raw: '-1/+4', scalar: null, rawPresence: true, scalarPresence: false },
  elapsedMs: performance.now() - started,
  memory: { maxObservedRSSBytes: maxRSS, maxObservedHeapUsedBytes: maxHeapUsed },
  byteForBytePageSerialization: false,
  rawValueAndTypeRoundTrip: true,
  pass: true,
};
if (process.argv.includes('--write-evidence')) {
  const serialized = `${JSON.stringify(evidence, null, 2)}\n`;
  const output = path.join(root, 'data/phase2b/catalog-roundtrip-v1.json');
  await writeFile(output, serialized);
  await writeFile(path.join(root, 'data/phase2b/catalog-roundtrip-v1.sha256'), `${createHash('sha256').update(serialized).digest('hex')}  catalog-roundtrip-v1.json\n`);
} else {
  const persisted = await readJSON(path.join(root, 'data/phase2b/catalog-roundtrip-v1.json'));
  for (const key of ['containerSHA256', 'payloadSHA256', 'rows', 'cellsChecked', 'aliasesChecked', 'dictionaryCount', 'branchCounts', 'missingFields', 'sourceIdentitySHA256', 'canonicalIdentitySHA256', 'sparsePresence', 'asymmetricSigma', 'pass']) assert.deepEqual(evidence[key], persisted[key], `Evidencia round-trip ${key}`);
}
console.log(JSON.stringify({ schema: evidence.schema, rows: evidence.rows, cellsChecked: evidence.cellsChecked, aliasesChecked: evidence.aliasesChecked, branchCounts, sparsePresence: evidence.sparsePresence, elapsedMs: evidence.elapsedMs, memory: evidence.memory, rawValueAndTypeRoundTrip: true, pass: true }, null, 2));
