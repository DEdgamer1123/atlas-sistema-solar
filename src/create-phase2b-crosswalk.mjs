import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BODIES, BODY_BY_ID } from './data.js';
import { EPHEMERIS_IDS } from './ephemeris.js';
import {
  LEVEL_A_NAIF, PHYSICAL_PARENT_BODY, canonicalForBody, canonicalForNaturalSatellite,
  canonicalForSBDB, canonicalForShower, canonicalForSmallBodySatellite, naturalSolutionRecord, normalizeAlias,
  smallBodySatelliteSubstituteKey,
} from './identity-crosswalk.js';
import { hashFile, orderedPages, parseSatelliteMeanElements, readJSON, rowRecord } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const phase2 = path.join(root, 'data/phase2');
const output = path.join(root, 'data/phase2b/identity-crosswalk-v1.json');
const manifest = await readJSON(path.join(phase2, 'snapshot-v1.json'));
const reconciliation = await readJSON(path.join(phase2, 'reconciliation-v1.json'));
const metadata = await readJSON(path.join(root, 'ephemeris/generated/ephemeris-metadata.json'));
const satellites = parseSatelliteMeanElements(await readFile(path.join(phase2, 'raw/satellite-mean-elements.html'), 'utf8'), { recoverGroupFrames: true });
const smallSatellites = await readJSON(path.join(phase2, 'raw/small-body-satellites.json'));
const showers = await readJSON(path.join(phase2, 'raw/iau-mdc-streamfulldata.json'));
const established = await readJSON(path.join(phase2, 'raw/iau-mdc-streamestablisheddata.json'));
const working = await readJSON(path.join(phase2, 'raw/iau-mdc-streamworkingdata.json'));
assert.equal(BODIES.length, 17);

const seen = new Set();
const unionHash = createHash('sha256');
const sbdbIdentityHash = createHash('sha256');
const sourceRows = { sbdb: 0, levelA: BODIES.length, naturalSatelliteSolutions: satellites.rows.length, smallBodySatellites: smallSatellites.data.length, showerArchiveRows: showers.data.length };
const duplicateCounts = { sbdbLevelA: 0, duplicateNaturalSolutionRows: 0, naturalLevelA: 0, smallBodyNatural: 0, duplicateShowerRows: 0 };
const duplicateEntities = [];
let plutoRecord = null;
function add(canonicalId, source, duplicateKind = null) {
  if (seen.has(canonicalId)) {
    if (duplicateKind) {
      duplicateCounts[duplicateKind]++;
      duplicateEntities.push({ canonicalId, source, kind: duplicateKind });
    } else throw new Error(`Entidad canónica duplicada no declarada: ${canonicalId} (${source})`);
    return false;
  }
  seen.add(canonicalId);
  unionHash.update(`${canonicalId}\n`);
  return true;
}

for (const pageRecord of orderedPages(manifest)) {
  const page = await readJSON(path.join(phase2, pageRecord.file));
  for (const row of page.data) {
    const record = rowRecord(page.fields, row);
    const spkid = Number(record.spkid);
    const fullName = String(record.full_name).trim();
    sbdbIdentityHash.update(`${spkid}\0${record.kind}\0${record.pdes}\0${fullName}\n`);
    const canonicalId = canonicalForSBDB(spkid);
    add(canonicalId, `SBDB:${spkid}`, spkid === 20134340 ? null : null);
    if (spkid === 20134340) {
      assert.equal(plutoRecord, null);
      plutoRecord = record;
    }
    sourceRows.sbdb++;
  }
}
assert(plutoRecord, 'Falta Plutón SBDB');
assert.equal(sbdbIdentityHash.digest('hex'), reconciliation.snapshotSHA256Basis.identityHash);

// Plutón ya existe como entidad SBDB canónica atlas:pluto. Se contabiliza el solape,
// no se añade una segunda entidad al incorporar los 17 cuerpos curados.
for (const body of [...BODIES].sort((a, b) => a.id.localeCompare(b.id))) {
  const id = canonicalForBody(body.id);
  if (seen.has(id)) {
    assert.equal(body.id, 'pluto');
    duplicateCounts.sbdbLevelA++;
    duplicateEntities.push({ canonicalId: id, source: 'BODIES:pluto', kind: 'sbdbLevelA' });
  } else add(id, `BODIES:${body.id}`);
}
for (const row of satellites.rows) {
  const canonicalId = canonicalForNaturalSatellite(row);
  if (seen.has(canonicalId)) {
    const kind = canonicalId.startsWith('atlas:') ? 'naturalLevelA' : 'duplicateNaturalSolutionRows';
    duplicateCounts[kind]++;
    duplicateEntities.push({ canonicalId, source: `JPL-mean:${row.planet}:${row.code}:${row.ephemeris}`, kind });
  } else add(canonicalId, `JPL-mean:${row.planet}:${row.code}:${row.ephemeris}`);
}
const physicalEntityCount = seen.size;
for (const [sourceRowIndex, row] of smallSatellites.data.entries()) {
  const canonicalId = canonicalForSmallBodySatellite(row, sourceRowIndex);
  if (seen.has(canonicalId)) {
    duplicateCounts.smallBodyNatural++;
    duplicateEntities.push({ canonicalId, source: `sb_sat:${row.sat.sat_fullname}`, kind: 'smallBodyNatural' });
  } else add(canonicalId, `sb_sat:${row.sat.sat_fullname}`);
}
const physicalEntityCountWithSmallSatellites = seen.size;
const activeShowerKeys = new Set([...established.data, ...working.data].map(row => `${row.IAUNo}|${row.Name}|${row.ProvName}`));
for (const row of showers.data) {
  const canonicalId = canonicalForShower(row);
  if (seen.has(canonicalId)) {
    duplicateCounts.duplicateShowerRows++;
    duplicateEntities.push({ canonicalId, source: 'IAU-MDC-full', kind: 'duplicateShowerRows' });
  } else add(canonicalId, 'IAU-MDC-full');
}
assert.deepEqual(duplicateCounts, { sbdbLevelA: 1, duplicateNaturalSolutionRows: 1, naturalLevelA: 7, smallBodyNatural: 5, duplicateShowerRows: 0 });
assert.equal(sourceRows.sbdb, 1593317);
assert.equal(seen.size, Object.values(sourceRows).reduce((sum, count) => sum + count, 0) - Object.values(duplicateCounts).reduce((sum, count) => sum + count, 0));

const naturalByCanonical = new Map();
for (const row of satellites.rows) {
  const id = canonicalForNaturalSatellite(row);
  if (!naturalByCanonical.has(id)) naturalByCanonical.set(id, []);
  naturalByCanonical.get(id).push(row);
}
const smallByCanonical = new Map();
for (const [sourceRowIndex, row] of smallSatellites.data.entries()) {
  const id = canonicalForSmallBodySatellite(row, sourceRowIndex);
  if (!smallByCanonical.has(id)) smallByCanonical.set(id, []);
  smallByCanonical.get(id).push(row);
}

const aliasesById = new Map();
function addAliases(canonicalId, aliases) {
  const target = aliasesById.get(canonicalId) ?? [];
  const existing = new Set(target.map(alias => `${alias.kind}\0${alias.value}`));
  for (const alias of aliases) {
    const key = `${alias.kind}\0${alias.value}`;
    if (!existing.has(key)) { target.push(alias); existing.add(key); }
  }
  aliasesById.set(canonicalId, target);
}
function fieldProvenance(body) {
  return Object.fromEntries(Object.keys(body).map(field => [`curated.${field}`, {
    value: body[field] ?? null,
    source: 'BODIES Nivel A', locator: `src/data.js#${body.id}.${field}`,
    precedence: 'curated-level-a; no sobrescritura silenciosa por catálogo',
  }]));
}
function spkRoutes(id) {
  const target = EPHEMERIS_IDS[id];
  return metadata.header.segments.filter(segment => segment.target === target).map(segment => ({
    segmentID: segment.id, kernel: segment.kernel, source: segment.source, target: segment.target,
    centerSPK: segment.center, startJDTDB: segment.startJDTDB, endJDTDB: segment.endJDTDB,
    frame: metadata.header.sourceFrame, outputFrame: metadata.header.outputFrame,
    note: 'centerSPK es el centro real del segmento; no se sustituye por el padre físico de conveniencia.',
  }));
}

const entities = [];
const specialIDs = ['pluto', 'moon', 'io', 'europa', 'ganymede', 'callisto', 'titan', 'triton'];
for (const id of specialIDs) {
  const body = BODY_BY_ID[id];
  const canonicalId = canonicalForBody(id);
  const naturalRows = naturalByCanonical.get(canonicalId) ?? [];
  const aliases = [
    { value: body.name, kind: 'curated-name-es', source: `BODIES:${id}` },
    { value: id === 'moon' ? 'Moon' : id === 'triton' ? 'Triton' : id === 'titan' ? 'Titan' : id === 'ganymede' ? 'Ganymede' : id === 'callisto' ? 'Callisto' : id[0].toUpperCase() + id.slice(1), kind: 'source-name', source: id === 'pluto' ? 'SBDB' : 'NAIF/JPL' },
    { value: String(EPHEMERIS_IDS[id]), kind: id === 'pluto' ? 'naif-target' : 'naif-code', source: 'EPHEMERIS_IDS/JPL' },
  ];
  if (id === 'pluto') aliases.push(
    { value: '20134340', kind: 'sbdb-spkid', source: 'SBDB' },
    { value: plutoRecord.full_name, kind: 'sbdb-full-name', source: 'SBDB' },
    { value: plutoRecord.pdes, kind: 'sbdb-primary-designation', source: 'SBDB' },
    { value: '1930 BM', kind: 'historical-designation', source: 'SBDB full_name' },
  );
  addAliases(canonicalId, aliases);
  entities.push({
    canonicalId, level: 'A', selectableCount: 1, labelCount: 1, renderedPointOwner: `level-a:${id}`,
    parentCanonicalId: body.parent ? canonicalForBody(body.parent) : null,
    ids: { atlas: id, naifTarget: EPHEMERIS_IDS[id], sbdbSpkid: id === 'pluto' ? 20134340 : null, naturalPlanetCodes: naturalRows.map(row => `${row.planet}:${row.code}`) },
    curatedFields: body,
    fieldProvenance: fieldProvenance(body),
    sbdbOrbitSolutions: id === 'pluto' ? [{ source: 'SBDB Query API 1.0, full-prec=1', snapshot: manifest.snapshotDateUTC, record: plutoRecord }] : [],
    meanOrbitSolutions: naturalRows.map(naturalSolutionRecord),
    spkRoutes: spkRoutes(id),
    catalogDeduplication: {
      coverageRowsRetained: id === 'pluto' ? 1 : naturalRows.length,
      duplicatePointSuppressed: true,
      policy: 'Una entidad/ficha/label/punto; los registros fuente permanecen en cobertura y procedencia.',
    },
  });
}

const puckRows = naturalByCanonical.get('natural-satellite:Uranus:715') ?? [];
assert.deepEqual(puckRows.map(row => row.ephemeris).sort(), ['URA182', 'URA184']);
assert(puckRows.every(row => row.frame !== null), 'El marco crudo de Puck debe conservarse, incluido URA184/Laplace');
addAliases('natural-satellite:Uranus:715', [
  { value: 'Puck', kind: 'source-name', source: 'JPL satellite mean elements' },
  { value: '715', kind: 'jpl-planet-satellite-code', source: 'Uranus:715' },
]);
entities.push({
  canonicalId: 'natural-satellite:Uranus:715', level: 'C', selectableCount: 1, labelCount: 1,
  renderedPointOwner: 'catalog:natural-satellite', parentCanonicalId: 'atlas:uranus',
  ids: { atlas: null, naifTarget: null, jplPlanetCode: 'Uranus:715', sbdbSpkid: null },
  curatedFields: null, fieldProvenance: {}, sbdbOrbitSolutions: [], meanOrbitSolutions: puckRows.map(naturalSolutionRecord), spkRoutes: [],
  solutionPolicy: 'Una entidad Puck con dos soluciones orbitales independientes; nunca dos objetos seleccionables ni elección silenciosa.',
  catalogDeduplication: { coverageRowsRetained: 2, duplicatePointSuppressed: true },
});

for (const [canonicalId, rows] of smallByCanonical) {
  if (!canonicalId.startsWith('natural-satellite:Pluto:')) continue;
  const naturalRows = naturalByCanonical.get(canonicalId) ?? [];
  assert.equal(naturalRows.length, 1);
  const natural = naturalRows[0];
  addAliases(canonicalId, [
    { value: natural.satellite, kind: 'source-name', source: 'JPL satellite mean elements' },
    { value: natural.code, kind: 'jpl-planet-satellite-code', source: `Pluto:${natural.code}` },
    ...rows.map(row => ({ value: row.sat.sat_fullname, kind: 'small-body-satellite-full-name', source: 'sb_sat.api' })),
  ]);
  entities.push({
    canonicalId, level: 'C', selectableCount: 1, labelCount: 1, renderedPointOwner: 'catalog:natural-satellite',
    parentCanonicalId: 'atlas:pluto', ids: { atlas: null, naifTarget: null, jplPlanetCode: `Pluto:${natural.code}`, sbdbSpkid: null },
    curatedFields: null, fieldProvenance: {}, sbdbOrbitSolutions: [], meanOrbitSolutions: naturalRows.map(naturalSolutionRecord),
    smallBodySatelliteRecords: rows.map(row => ({ source: 'sb_sat.api 1.0', sat: row.sat, orbit: row.orbit ?? null, phys_par: row.phys_par ?? null })),
    spkRoutes: [], catalogDeduplication: { coverageRowsRetained: 1 + rows.length, duplicatePointSuppressed: true },
  });
}
assert.equal(entities.length, 14);

const aliasIndex = new Map();
for (const [canonicalId, aliases] of aliasesById) {
  for (const alias of aliases) {
    const normalized = normalizeAlias(alias.value);
    if (!normalized) continue;
    if (aliasIndex.has(normalized) && aliasIndex.get(normalized) !== canonicalId) throw new Error(`Alias ambiguo ${normalized}: ${aliasIndex.get(normalized)} / ${canonicalId}`);
    aliasIndex.set(normalized, canonicalId);
  }
}
for (const query of ['Plutón', 'Pluto', '20134340', 'Luna', 'Moon', '301', 'Io', '501', 'Europa', '502', 'Ganimedes', '503', 'Calisto', '504', 'Titán', '606', 'Tritón', '801', 'Puck', '715']) {
  assert(aliasIndex.has(normalizeAlias(query)), `Alias no resoluble: ${query}`);
}

const substituteGroups = new Map();
for (const [sourceRowIndex, row] of smallSatellites.data.entries()) {
  const key = smallBodySatelliteSubstituteKey(row.sat);
  if (!substituteGroups.has(key)) substituteGroups.set(key, []);
  substituteGroups.get(key).push(sourceRowIndex);
}
const disambiguatedGroups = [...substituteGroups.entries()].filter(([, indices]) => indices.length > 1)
  .map(([baseKey, sourceRowIndices]) => ({ baseKey, sourceRowIndices, policy: 'Se conserva una entrada por fila fuente y se añade source-row-N; no se afirma que registros ambiguos sean el mismo satélite ni satélites distintos sin identificador oficial.' }));
assert.equal(disambiguatedGroups.length, 5);
const totalSourceRows = Object.values(sourceRows).reduce((sum, count) => sum + count, 0);
const crosswalk = {
  schema: 'atlas-phase2b-identity-crosswalk/v1',
  generatedAt: new Date().toISOString(),
  scope: 'Contrato canónico sin integración UI. La unión incluye cuerpos y flujos IAU MDC; no crea meteoroides individuales.',
  precedence: {
    curated: 'Los campos Nivel A conservan su valor y procedencia; no son sobrescritos por SBDB o tablas medias.',
    sbdb: 'Los elementos SBDB se conservan como solución cónica propia; SPK Nivel A sigue siendo la ruta de precisión cuando existe.',
    meanElements: 'Las órbitas medias JPL son una ruta aproximada separada, nunca una sustitución de SPK.',
    unknowns: 'null/undefined/cadena vacía significan ausencia; nunca se sustituyen por cero.',
  },
  inputHashes: {
    bodies: await hashFile(path.join(root, 'src/data.js')),
    ephemerisMetadata: await hashFile(path.join(root, 'ephemeris/generated/ephemeris-metadata.json')),
    snapshot: await hashFile(path.join(phase2, 'snapshot-v1.json')),
    satelliteMeanElements: await hashFile(path.join(phase2, 'raw/satellite-mean-elements.html')),
    smallBodySatellites: await hashFile(path.join(phase2, 'raw/small-body-satellites.json')),
    meteorShowers: await hashFile(path.join(phase2, 'raw/iau-mdc-streamfulldata.json')),
  },
  identityDisambiguation: {
    policy: 'Las claves sustitutas usan primario, designación/nombre, año y referencia. Si esos campos publicados no distinguen filas sin nombre, se conserva source-row-N como localizador determinista del snapshot y se declara la ambigüedad.',
    collisionGroups: disambiguatedGroups,
  },
  sourceRows,
  duplicateCounts,
  duplicateEntities,
  coverage: {
    sbdbRecords: sourceRows.sbdb,
    levelABodies: 17,
    naturalSatelliteSolutionRows: 461,
    naturalSatelliteEntities: 460,
    puckEntities: 1,
    puckSolutions: 2,
    smallBodySatelliteRows: 537,
    smallBodySatelliteNewEntities: physicalEntityCountWithSmallSatellites - physicalEntityCount,
    plutoSmallSatelliteOverlaps: 5,
    activeShowers: activeShowerKeys.size,
    showerArchiveEntities: showers.data.length,
    showerSolutions: showers.data.reduce((sum, row) => sum + row.solution.length, 0),
    physicalCanonicalEntities: physicalEntityCountWithSmallSatellites,
    canonicalEntitiesIncludingShowerFlows: seen.size,
    totalSourceRows,
    duplicateOrOverlapRows: totalSourceRows - seen.size,
  },
  unionHashAlgorithm: 'SHA-256 de canonicalId + LF, una vez por entidad: SBDB por spkid ascendente; nuevos BODIES por id; filas JPL y sb_sat en orden fuente; archivo IAU MDC en orden fuente.',
  unionSHA256: unionHash.digest('hex'),
  sbdbIdentitySHA256: reconciliation.snapshotSHA256Basis.identityHash,
  entities,
  aliases: Object.fromEntries([...aliasesById.entries()].map(([id, values]) => [id, values])),
  aliasIndex: Object.fromEntries([...aliasIndex.entries()].sort((a, b) => a[0].localeCompare(b[0]))),
  validation: { requiredLevelAEntities: 8, requiredAliasCollisions: 0, puckSelectableEntities: 1, puckSolutions: 2, plutoSatelliteEntities: 5, pass: true },
};
const serialized = `${JSON.stringify(crosswalk, null, 2)}\n`;
await writeFile(output, serialized);
const hash = createHash('sha256').update(serialized).digest('hex');
await writeFile(path.join(root, 'data/phase2b/identity-crosswalk-v1.sha256'), `${hash}  identity-crosswalk-v1.json\n`);
console.log(JSON.stringify({ schema: crosswalk.schema, specialEntities: entities.length, coverage: crosswalk.coverage, duplicateCounts, unionSHA256: crosswalk.unionSHA256, crosswalkSHA256: hash, pass: true }, null, 2));
