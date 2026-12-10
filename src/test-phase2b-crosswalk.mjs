import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeAlias } from './identity-crosswalk.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const file = path.join(root, 'data/phase2b/identity-crosswalk-v1.json');
const bytes = await readFile(file);
const hash = createHash('sha256').update(bytes).digest('hex');
const sidecar = await readFile(path.join(root, 'data/phase2b/identity-crosswalk-v1.sha256'), 'utf8');
assert(sidecar.startsWith(hash));
const crosswalk = JSON.parse(bytes.toString('utf8'));
assert.equal(crosswalk.schema, 'atlas-phase2b-identity-crosswalk/v1');
assert.equal(crosswalk.validation.pass, true);
assert.equal(new Set(crosswalk.entities.map(entity => entity.canonicalId)).size, crosswalk.entities.length);
assert(crosswalk.entities.every(entity => entity.selectableCount === 1 && entity.labelCount === 1));
const byId = new Map(crosswalk.entities.map(entity => [entity.canonicalId, entity]));
const required = {
  pluto: { naif: 999, sbdb: 20134340, aliases: ['Plutón', 'Pluto', '999', '20134340', '134340'] },
  moon: { naif: 301, sbdb: null, aliases: ['Luna', 'Moon', '301'] },
  io: { naif: 501, sbdb: null, aliases: ['Io', '501'] },
  europa: { naif: 502, sbdb: null, aliases: ['Europa', '502'] },
  ganymede: { naif: 503, sbdb: null, aliases: ['Ganimedes', 'Ganymede', '503'] },
  callisto: { naif: 504, sbdb: null, aliases: ['Calisto', 'Callisto', '504'] },
  titan: { naif: 606, sbdb: null, aliases: ['Titán', 'Titan', '606'] },
  triton: { naif: 801, sbdb: null, aliases: ['Tritón', 'Triton', '801'] },
};
for (const [id, expected] of Object.entries(required)) {
  const canonicalId = `atlas:${id}`;
  const entity = byId.get(canonicalId);
  assert(entity, `Falta ${canonicalId}`);
  assert.equal(entity.level, 'A');
  assert.equal(entity.ids.naifTarget, expected.naif);
  assert.equal(entity.ids.sbdbSpkid, expected.sbdb);
  assert(entity.spkRoutes.length > 0 && entity.spkRoutes.every(route => route.target === expected.naif));
  assert(Object.keys(entity.fieldProvenance).length > 0);
  for (const alias of expected.aliases) assert.equal(crosswalk.aliasIndex[normalizeAlias(alias)], canonicalId, `Alias ${alias}`);
  assert.equal(byId.get(crosswalk.aliasIndex[normalizeAlias(expected.aliases[0])]), entity);
}
const pluto = byId.get('atlas:pluto');
assert.equal(pluto.sbdbOrbitSolutions.length, 1);
assert.equal(pluto.sbdbOrbitSolutions[0].record.spkid, 20134340);
assert.equal(pluto.sbdbOrbitSolutions[0].record.orbit_id, 'JPL 1');
assert.equal(pluto.meanOrbitSolutions.length, 0);
assert.equal(pluto.catalogDeduplication.coverageRowsRetained, 1);
assert.equal(pluto.renderedPointOwner, 'level-a:pluto');
for (const id of ['moon', 'io', 'europa', 'ganymede', 'callisto', 'titan', 'triton']) {
  const entity = byId.get(`atlas:${id}`);
  assert.equal(entity.sbdbOrbitSolutions.length, 0);
  assert.equal(entity.meanOrbitSolutions.length, 1);
  assert(entity.meanOrbitSolutions[0].frame);
  assert(entity.spkRoutes.every(route => route.centerSPK !== entity.ids.naifTarget));
}
const puck = crosswalk.entities.filter(entity => entity.canonicalId === 'natural-satellite:Uranus:715');
assert.equal(puck.length, 1);
assert.equal(puck[0].meanOrbitSolutions.length, 2);
assert.deepEqual(puck[0].meanOrbitSolutions.map(solution => solution.ephemeris).sort(), ['URA182', 'URA184']);
assert(puck[0].meanOrbitSolutions.every(solution => solution.frame !== null));
assert.equal(crosswalk.aliasIndex.PUCK, puck[0].canonicalId);
const plutoSatellites = crosswalk.entities.filter(entity => entity.parentCanonicalId === 'atlas:pluto' && entity.canonicalId.startsWith('natural-satellite:Pluto:'));
assert.equal(plutoSatellites.length, 5);
assert(plutoSatellites.every(entity => entity.smallBodySatelliteRecords.length === 1 && entity.meanOrbitSolutions.length === 1));
assert.deepEqual(crosswalk.duplicateCounts, { sbdbLevelA: 1, duplicateNaturalSolutionRows: 1, naturalLevelA: 7, smallBodyNatural: 5, duplicateShowerRows: 0 });
assert.deepEqual(crosswalk.coverage, {
  sbdbRecords: 1593317, levelABodies: 17, naturalSatelliteSolutionRows: 461, naturalSatelliteEntities: 460,
  puckEntities: 1, puckSolutions: 2, smallBodySatelliteRows: 537, smallBodySatelliteNewEntities: 532,
  plutoSmallSatelliteOverlaps: 5, activeShowers: 947, showerArchiveEntities: 1079, showerSolutions: 2199,
  physicalCanonicalEntities: 1594318, canonicalEntitiesIncludingShowerFlows: 1595397,
  totalSourceRows: 1595411, duplicateOrOverlapRows: 14,
});
assert.equal(crosswalk.identityDisambiguation.collisionGroups.length, 5);
assert(crosswalk.identityDisambiguation.collisionGroups.every(group => group.sourceRowIndices.length === 2 && new Set(group.sourceRowIndices).size === 2));
assert.match(crosswalk.unionSHA256, /^[0-9a-f]{64}$/);
console.log(JSON.stringify({ schema: 'atlas-phase2b-identity-crosswalk-tests/v1', requiredLevelAEntities: 8, puckEntities: 1, puckSolutions: 2, plutoSatelliteEntities: 5, aliasCollisions: 0, canonicalEntitiesIncludingShowerFlows: crosswalk.coverage.canonicalEntitiesIncludingShowerFlows, duplicateOrOverlapRows: crosswalk.coverage.duplicateOrOverlapRows, crosswalkSHA256: hash, pass: true }, null, 2));
