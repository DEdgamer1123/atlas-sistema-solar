import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AtlasCatalogView } from './catalog-binary.js';
import { BODIES } from './data.js';
import { EPHEMERIS_IDS } from './ephemeris.js';
import {
  PHYSICAL_PARENT_BODY, canonicalForBody, canonicalForNaturalSatellite, canonicalForSBDB,
  canonicalForShower, canonicalForSmallBodySatellite, normalizeAlias, showerIdentity,
  smallBodySatelliteSubstituteKey,
} from './identity-crosswalk.js';
import { hashFile, hasValue, parseSatelliteMeanElements, readJSON } from './phase2-evidence-lib.mjs';
import { buildContainer, writeClassicPackage } from './modular-container-writer.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b-modular');
const phase2 = path.join(root, 'data/phase2');
const snapshot = await readJSON(path.join(phase2, 'snapshot-v1.json'));
const snapshotSHA256 = await hashFile(path.join(phase2, 'snapshot-v1.json'));
const oldContainerBytes = await readFile(path.join(root, 'research/phase2b1-prototype/generated/catalog.atlasbin'));
const oldContainerManifest = await readJSON(path.join(root, 'research/phase2b1-prototype/generated/catalog-container-manifest.json'));
const oldView = new AtlasCatalogView(oldContainerBytes, oldContainerManifest.schemaSHA256);
const metadata = await readJSON(path.join(root, 'ephemeris/generated/ephemeris-metadata.json'));
const natural = parseSatelliteMeanElements(await readFile(path.join(phase2, 'raw/satellite-mean-elements.html'), 'utf8'), { recoverGroupFrames: true }).rows;
const small = await readJSON(path.join(phase2, 'raw/small-body-satellites.json'));
const full = await readJSON(path.join(phase2, 'raw/iau-mdc-streamfulldata.json'));
const established = await readJSON(path.join(phase2, 'raw/iau-mdc-streamestablisheddata.json'));
const working = await readJSON(path.join(phase2, 'raw/iau-mdc-streamworkingdata.json'));

const sourceKinds = { SBDB: 0, LEVEL_A: 1, NATURAL: 2, SMALL_BODY: 3, SHOWER: 4 };
const sourceMasks = { SBDB: 1, LEVEL_A: 2, NATURAL: 4, SMALL_BODY: 8, SHOWER: 16 };
const levelCodes = { NONE: 0, A: 1, B: 2, C: 3, D: 4 };
const aliasKinds = { CANONICAL: 1, NAME: 2, FULL_NAME: 4, DESIGNATION: 8, NAIF: 16, SBDB: 32, JPL_CODE: 64, IAU: 128, SUBSTITUTE: 256, SEARCH_ALIAS: 512 };
const flags = { TNO: 1, NEO: 2, PHA: 4, INTERSTELLAR: 8, API_ONLY: 16, CONFIRMED: 32, UNCONFIRMED: 64, HAS_ORBIT_DATA: 128, HAS_PHYSICAL: 256, ACTIVE_ESTABLISHED: 512, ACTIVE_WORKING: 1024, ARCHIVE: 2048, LEVEL_A: 4096, NUMBERED: 8192 };
const schema = {
  schema: 'atlas-modular-identity/v2', fixedHeaderBytes: 128, endianness: 'little',
  sourceKinds, sourceMasks, levelCodes, aliasKinds, flags,
  identityPolicy: 'Una entidad canónica; todos los registros fuente enlazados. Aliases normalizados con postings: unique/ambiguous/not-found, nunca se escoge una colisión en silencio.',
  numericLocatorNull: 0xffffffff,
};
const expectedEntities = 1595397;
const expectedSources = 1595411;
const entityCanonical = new Uint32Array(expectedEntities);
const entityParent = new Uint32Array(expectedEntities);
const entityLevel = new Uint8Array(expectedEntities);
const entityPrimarySource = new Uint8Array(expectedEntities);
const sourceEntity = new Uint32Array(expectedSources);
const sourceKind = new Uint8Array(expectedSources);
const sourceRow = new Uint32Array(expectedSources);
const sourceLocator = new Uint32Array(expectedSources);
const sourceFlags = new Uint16Array(expectedSources);
const entityMap = new Map();
const sbdbPrimaryEntities = new Map();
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
let entityCount = 0, sourceCount = 0;
const unionHash = createHash('sha256');
function addEntity(canonicalId, parentId, level, primarySource) {
  const prior = entityMap.get(canonicalId);
  if (prior !== undefined) {
    entityLevel[prior] = Math.min(entityLevel[prior], level);
    return prior;
  }
  const index = entityCount++;
  entityMap.set(canonicalId, index);
  entityCanonical[index] = intern(canonicalId);
  entityParent[index] = parentId ? intern(parentId) : 0;
  entityLevel[index] = level;
  entityPrimarySource[index] = primarySource;
  unionHash.update(`${canonicalId}\n`);
  return index;
}
function addSource(entity, kind, row, locator, sourceFlagValue) {
  const index = sourceCount++;
  sourceEntity[index] = entity;
  sourceKind[index] = kind;
  sourceRow[index] = row;
  sourceLocator[index] = locator ?? 0xffffffff;
  sourceFlags[index] = sourceFlagValue;
  return index;
}
const aliasEntity = [], aliasDict = [], aliasKindMask = [], aliasSourceMask = [];
const aliasMap = new Map();
function addAlias(entity, value, kind, sourceKindName) {
  if (!hasValue(value)) return;
  const normalized = normalizeAlias(value);
  if (!normalized || normalized === '-') return;
  const dict = intern(normalized);
  const key = `${entity}\0${dict}`;
  const prior = aliasMap.get(key);
  if (prior !== undefined) {
    aliasKindMask[prior] |= kind;
    aliasSourceMask[prior] |= sourceMasks[sourceKindName];
    return;
  }
  const index = aliasEntity.length;
  aliasMap.set(key, index);
  aliasEntity.push(entity);
  aliasDict.push(dict);
  aliasKindMask.push(kind);
  aliasSourceMask.push(sourceMasks[sourceKindName]);
}
function addEntityAndSources(canonicalId, parentId, level, primarySource, sourceDetails) {
  const entity = addEntity(canonicalId, parentId, level, primarySource);
  addAlias(entity, canonicalId, aliasKinds.CANONICAL, primarySource === sourceKinds.SBDB ? 'SBDB' : primarySource === sourceKinds.LEVEL_A ? 'LEVEL_A' : primarySource === sourceKinds.NATURAL ? 'NATURAL' : primarySource === sourceKinds.SMALL_BODY ? 'SMALL_BODY' : 'SHOWER');
  for (const detail of sourceDetails) addSource(entity, detail.kind, detail.row, detail.locator, detail.flags);
  return entity;
}

const sbdbKindAlias = {
  'primary-normalized': aliasKinds.DESIGNATION, 'daily-alias': aliasKinds.SEARCH_ALIAS,
  'full-name': aliasKinds.FULL_NAME, name: aliasKinds.NAME, 'curated-level-a': aliasKinds.NAME,
  'naif-target': aliasKinds.NAIF, 'sbdb-spkid': aliasKinds.SBDB,
};
for (let row = 0; row < oldView.rowCount; row++) {
  const spkid = oldView.numeric('spkid')[row];
  const canonicalId = oldView.canonicalId(row);
  const categoryFlags = oldView.categoryFlags(row);
  const entity = addEntityAndSources(canonicalId, oldView.parentId(row), oldView.level(row), sourceKinds.SBDB, [
    { kind: sourceKinds.SBDB, row, locator: spkid, flags: categoryFlags },
  ]);
  const raw = oldView.rawRow(row);
  sbdbPrimaryEntities.set(`${raw.kind}:${normalizeAlias(raw.pdes)}`, entity);
  if (raw.kind === 'an' || raw.kind === 'cn') sourceFlags[row] |= flags.NUMBERED;
  for (const alias of oldView.aliases(row)) addAlias(entity, alias.value, sbdbKindAlias[alias.kind], 'SBDB');
}
assert.equal(entityCount, 1593317);

for (const body of [...BODIES].sort((a, b) => a.id.localeCompare(b.id))) {
  const bodyIndex = BODIES.indexOf(body);
  const canonicalId = canonicalForBody(body.id);
  const entity = addEntityAndSources(canonicalId, body.parent ? canonicalForBody(body.parent) : null, levelCodes.A, sourceKinds.LEVEL_A, [
    { kind: sourceKinds.LEVEL_A, row: bodyIndex, locator: EPHEMERIS_IDS[body.id], flags: flags.LEVEL_A },
  ]);
  addAlias(entity, body.id, aliasKinds.DESIGNATION, 'LEVEL_A');
  addAlias(entity, body.name, aliasKinds.NAME, 'LEVEL_A');
  addAlias(entity, metadata.header.naifNames[EPHEMERIS_IDS[body.id]], aliasKinds.NAME, 'LEVEL_A');
  addAlias(entity, EPHEMERIS_IDS[body.id], aliasKinds.NAIF, 'LEVEL_A');
  if (body.id === 'pluto') addAlias(entity, 20134340, aliasKinds.SBDB, 'LEVEL_A');
}

for (const row of natural) {
  const canonicalId = canonicalForNaturalSatellite(row);
  const parentId = canonicalForBody(PHYSICAL_PARENT_BODY[row.planet]);
  const entity = addEntityAndSources(canonicalId, parentId, levelCodes.C, sourceKinds.NATURAL, [
    { kind: sourceKinds.NATURAL, row: row.rowIndex, locator: Number(row.code), flags: 0 },
  ]);
  addAlias(entity, row.satellite, aliasKinds.NAME, 'NATURAL');
  addAlias(entity, row.code, aliasKinds.JPL_CODE, 'NATURAL');
  addAlias(entity, `${row.planet}:${row.code}`, aliasKinds.JPL_CODE, 'NATURAL');
}

let resolvedSmallParents = 0;
for (const [rowIndex, row] of small.data.entries()) {
  const canonicalId = canonicalForSmallBodySatellite(row, rowIndex);
  const primaryKey = `${row.sat.kind}:${normalizeAlias(row.sat.pdes)}`;
  const parent = sbdbPrimaryEntities.get(primaryKey);
  assert(parent !== undefined, `Primario sb_sat ausente ${primaryKey}`);
  resolvedSmallParents++;
  const parentCanonical = entityCanonical[parent] ? dictionary[entityCanonical[parent]] : null;
  const hasOrbit = row.orbit && Object.values(row.orbit).some(value => value !== null);
  const hasPhysical = row.phys_par && Object.values(row.phys_par).some(value => value !== null);
  const entity = addEntityAndSources(canonicalId, parentCanonical, hasOrbit ? levelCodes.C : levelCodes.D, sourceKinds.SMALL_BODY, [
    { kind: sourceKinds.SMALL_BODY, row: rowIndex, locator: row.sat.iau_num ?? 0xffffffff,
      flags: (row.sat.confirmed === 'Y' ? flags.CONFIRMED : flags.UNCONFIRMED) | (hasOrbit ? flags.HAS_ORBIT_DATA : 0) | (hasPhysical ? flags.HAS_PHYSICAL : 0) },
  ]);
  addAlias(entity, row.sat.iau_name, aliasKinds.NAME, 'SMALL_BODY');
  addAlias(entity, row.sat.sat_fullname, aliasKinds.FULL_NAME, 'SMALL_BODY');
  addAlias(entity, smallBodySatelliteSubstituteKey(row.sat), aliasKinds.SUBSTITUTE, 'SMALL_BODY');
  if (!row.sat.iau_name && !row.sat.sat_fullname) addAlias(entity, `source-row-${rowIndex}`, aliasKinds.SUBSTITUTE, 'SMALL_BODY');
}
assert.equal(resolvedSmallParents, 537);

const activeEstablished = new Set(established.data.map(showerIdentity));
const activeWorking = new Set(working.data.map(showerIdentity));
for (const [rowIndex, row] of full.data.entries()) {
  const canonicalId = canonicalForShower(row);
  const identity = showerIdentity(row);
  const sourceFlagValue = flags.ARCHIVE | (activeEstablished.has(identity) ? flags.ACTIVE_ESTABLISHED : 0) | (activeWorking.has(identity) ? flags.ACTIVE_WORKING : 0);
  const entity = addEntityAndSources(canonicalId, null, levelCodes.NONE, sourceKinds.SHOWER, [
    { kind: sourceKinds.SHOWER, row: rowIndex, locator: 0xffffffff, flags: sourceFlagValue },
  ]);
  addAlias(entity, row.Name, aliasKinds.NAME, 'SHOWER');
  if (row.ProvName !== '-') addAlias(entity, row.ProvName, aliasKinds.NAME, 'SHOWER');
  addAlias(entity, row.IAUNo, aliasKinds.IAU, 'SHOWER');
  addAlias(entity, row.Code, aliasKinds.IAU, 'SHOWER');
  addAlias(entity, identity, aliasKinds.FULL_NAME, 'SHOWER');
}
assert.equal(entityCount, expectedEntities);
assert.equal(sourceCount, expectedSources);
assert.equal(unionHash.digest('hex'), '3e334f6676c7550eace149045a938bced1b5831ab17a6d83f5b729f56aca88ef');

const sourceCounts = {};
for (let index = 0; index < sourceCount; index++) sourceCounts[sourceKind[index]] = (sourceCounts[sourceKind[index]] ?? 0) + 1;
assert.deepEqual(sourceCounts, { 0: 1593317, 1: 17, 2: 461, 3: 537, 4: 1079 });
const entitySourceOffset = new Uint32Array(expectedEntities + 1);
for (let index = 0; index < sourceCount; index++) entitySourceOffset[sourceEntity[index] + 1]++;
for (let index = 0; index < expectedEntities; index++) entitySourceOffset[index + 1] += entitySourceOffset[index];
const entitySourceLink = new Uint32Array(sourceCount);
const cursors = entitySourceOffset.slice(0, expectedEntities);
for (let index = 0; index < sourceCount; index++) entitySourceLink[cursors[sourceEntity[index]]++] = index;

const order = Array.from({ length: aliasEntity.length }, (_, index) => index);
order.sort((a, b) => {
  const left = dictionary[aliasDict[a]], right = dictionary[aliasDict[b]];
  if (left < right) return -1;
  if (left > right) return 1;
  return aliasEntity[a] - aliasEntity[b];
});
const postEntity = new Uint32Array(aliasEntity.length);
const postKind = new Uint16Array(aliasEntity.length);
const postSource = new Uint16Array(aliasEntity.length);
const groupDict = new Uint32Array(aliasEntity.length);
const groupStart = new Uint32Array(aliasEntity.length);
const groupCount = new Uint32Array(aliasEntity.length);
const aliasHash = createHash('sha256');
let groups = 0, collisionGroupCount = 0, maxCollisionCandidates = 0;
const collisionExamples = [];
for (let sorted = 0; sorted < order.length;) {
  const dict = aliasDict[order[sorted]];
  const start = sorted;
  const candidates = [];
  while (sorted < order.length && aliasDict[order[sorted]] === dict) {
    const source = order[sorted];
    postEntity[sorted] = aliasEntity[source];
    postKind[sorted] = aliasKindMask[source];
    postSource[sorted] = aliasSourceMask[source];
    candidates.push({ entity: aliasEntity[source], kindMask: aliasKindMask[source], sourceMask: aliasSourceMask[source] });
    aliasHash.update(`${dictionary[dict]}\0${dictionary[entityCanonical[aliasEntity[source]]]}\0${aliasKindMask[source]}\0${aliasSourceMask[source]}\n`);
    sorted++;
  }
  groupDict[groups] = dict;
  groupStart[groups] = start;
  groupCount[groups] = sorted - start;
  if (sorted - start > 1) {
    collisionGroupCount++;
    maxCollisionCandidates = Math.max(maxCollisionCandidates, sorted - start);
    if (collisionExamples.length < 100) collisionExamples.push({ alias: dictionary[dict], candidates: candidates.map(candidate => ({ ...candidate, canonicalId: dictionary[entityCanonical[candidate.entity]] })) });
  }
  groups++;
}
const sections = [
  { name: 'canonical-id', type: 'dict-index:uint32', count: expectedEntities, typed: entityCanonical },
  { name: 'parent-id', type: 'dict-index:uint32', count: expectedEntities, typed: entityParent },
  { name: 'level', type: 'uint8', count: expectedEntities, typed: entityLevel },
  { name: 'primary-source', type: 'uint8', count: expectedEntities, typed: entityPrimarySource },
  { name: 'entity-source-offset', type: 'uint32', count: expectedEntities + 1, typed: entitySourceOffset },
  { name: 'entity-source-link', type: 'uint32', count: sourceCount, typed: entitySourceLink },
  { name: 'source-entity', type: 'uint32', count: sourceCount, typed: sourceEntity },
  { name: 'source-kind', type: 'uint8', count: sourceCount, typed: sourceKind },
  { name: 'source-row', type: 'uint32', count: sourceCount, typed: sourceRow },
  { name: 'source-locator', type: 'uint32', count: sourceCount, typed: sourceLocator },
  { name: 'source-flags', type: 'uint16', count: sourceCount, typed: sourceFlags },
  { name: 'alias-group-dict', type: 'dict-index:uint32', count: groups, typed: groupDict.slice(0, groups) },
  { name: 'alias-group-start', type: 'uint32', count: groups, typed: groupStart.slice(0, groups) },
  { name: 'alias-group-count', type: 'uint32', count: groups, typed: groupCount.slice(0, groups) },
  { name: 'alias-post-entity', type: 'uint32', count: aliasEntity.length, typed: postEntity },
  { name: 'alias-post-kind', type: 'uint16', count: aliasEntity.length, typed: postKind },
  { name: 'alias-post-source', type: 'uint16', count: aliasEntity.length, typed: postSource },
];
let dictionaryByteLength = 0;
const dictionaryParts = dictionary.map(value => { const bytes = Buffer.from(value, 'utf8'); dictionaryByteLength += bytes.length; return bytes; });
const dictionaryOffsets = new Uint32Array(dictionary.length + 1);
for (let index = 0, offset = 0; index < dictionary.length; index++) {
  dictionaryOffsets[index] = offset;
  offset += dictionaryParts[index].length;
}
dictionaryOffsets[dictionary.length] = dictionaryByteLength;
sections.push(
  { name: 'dict-offsets', type: 'uint32', count: dictionaryOffsets.length, typed: dictionaryOffsets },
  { name: 'dict-bytes', type: 'utf8', count: dictionaryByteLength, buffer: Buffer.concat(dictionaryParts, dictionaryByteLength) },
);
const container = await buildContainer({
  magic: 'ATLSIDX1', schema, snapshotSHA256,
  header: {
    recordCount: expectedEntities, entityCount: expectedEntities, sourceRecordCount: sourceCount,
    aliasCount: aliasEntity.length, aliasGroupCount: groups, dictionaryCount: dictionary.length,
    sbdbBlockRows: 50000, collisionGroupCount, maxCollisionCandidates,
    unionSHA256: '3e334f6676c7550eace149045a938bced1b5831ab17a6d83f5b729f56aca88ef',
    aliasSHA256: aliasHash.digest('hex'), sourceCounts,
  },
  sections,
});
const packageManifest = await writeClassicPackage({
  root: output, id: 'identity', kind: 'identity-search-index', container,
  metadata: { entityCount: expectedEntities, sourceRecordCount: sourceCount, aliasCount: aliasEntity.length, aliasGroupCount: groups, collisionGroupCount, maxCollisionCandidates, sbdbBlockRows: 50000 },
});
await mkdir(path.join(output, 'reports'), { recursive: true });
await writeFile(path.join(output, 'reports/identity-report.json'), `${JSON.stringify({ schema: 'atlas-modular-identity-report/v2', generatedAt: new Date().toISOString(), package: packageManifest, sourceCounts, collisionExamples }, null, 2)}\n`);
console.log(JSON.stringify({ schema: schema.schema, entities: entityCount, sourceRecords: sourceCount, aliases: aliasEntity.length, aliasGroups: groups, collisionGroupCount, maxCollisionCandidates, dictionaryCount: dictionary.length, bytes: container.bytes, sha256: container.containerSHA256, scripts: packageManifest.totalScriptBytes, chunks: packageManifest.chunkCount, collisionExamples: collisionExamples.slice(0, 8) }, null, 2));
