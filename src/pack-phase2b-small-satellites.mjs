import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalForSmallBodySatellite } from './identity-crosswalk.js';
import { IdentityIndexView } from './modular-binary.js';
import { hashClassicPackage, writeJSONPackage } from './modular-container-writer.mjs';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b-modular');
const phase2 = path.join(root, 'data/phase2');
const snapshot = await readJSON(path.join(phase2, 'snapshot-v1.json'));
const snapshotSHA256 = await hashFile(path.join(phase2, 'snapshot-v1.json'));
const raw = await readJSON(path.join(phase2, 'raw/small-body-satellites.json'));
const rawText = await readFile(path.join(phase2, 'raw/small-body-satellites.json'), 'utf8');
const sourceSHA256 = await hashFile(path.join(phase2, 'raw/small-body-satellites.json'));
const identityManifest = await readJSON(path.join(output, 'packages/identity/manifest.json'));
const identityBytes = await hashClassicPackage(output, identityManifest);
const identity = new IdentityIndexView(identityBytes, identityManifest.schemaSHA256);
const completeFields = ['a', 'e', 'i', 'om', 'w', 'ma', 'epoch'];
const records = raw.data.map((row, sourceRowIndex) => {
  const canonicalId = canonicalForSmallBodySatellite(row, sourceRowIndex);
  const located = identity.sourceLocator(canonicalId);
  assert.equal(located.status, 'unique', canonicalId);
  const hasOrbitData = Boolean(row.orbit && Object.values(row.orbit).some(value => value !== null));
  const hasPhysical = Boolean(row.phys_par && Object.values(row.phys_par).some(value => value !== null));
  const hasCompleteOrbitalElements = Boolean(row.orbit && completeFields.every(field => row.orbit[field] !== null && row.orbit[field] !== undefined && row.orbit[field] !== ''));
  return {
    ...row, canonicalId, parentCanonicalId: located.entity.parentId,
    sourceRowIndex, level: hasOrbitData ? 'C' : 'D', hasOrbitData, hasPhysical, hasCompleteOrbitalElements,
    quality: hasCompleteOrbitalElements ? 'Conjunto orbital publicado completo; revisar unidades/modelo del API antes de propagar.' : hasOrbitData ? 'Metadatos/elementos orbitales incompletos; no se garantiza una posición propagable.' : 'Sin órbita publicada; Nivel D, sin posición artificial sobre el progenitor.',
  };
});
assert.equal(records.length, 537);
assert.equal(records.filter(row => row.sat.confirmed === 'Y').length, 499);
assert.equal(records.filter(row => row.sat.confirmed === 'N').length, 38);
assert.equal(records.filter(row => row.hasOrbitData).length, 88);
assert.equal(records.filter(row => !row.hasOrbitData).length, 449);
assert.equal(records.filter(row => row.hasPhysical).length, 8);
assert.equal(records.filter(row => row.hasCompleteOrbitalElements).length, 8);
assert.equal(records.filter(row => row.hasOrbitData && row.hasPhysical).length, 7);
assert.equal(records.filter(row => row.hasOrbitData && !row.hasPhysical).length, 81);
assert.equal(records.filter(row => !row.hasOrbitData && row.hasPhysical).length, 1);
assert.equal(records.filter(row => !row.hasOrbitData && !row.hasPhysical).length, 448);
assert.equal(new Set(records.map(row => `${row.sat.kind}:${row.sat.pdes}`)).size, 517);
assert.equal(records.filter(row => row.canonicalId.startsWith('natural-satellite:Pluto:')).length, 5);
assert(records.every(row => row.parentCanonicalId));
const value = {
  schema: 'atlas-small-body-satellites-module/v2', snapshotDateUTC: snapshot.snapshotDateUTC,
  records, rawSource: raw, rawSourceText: rawText,
  source: { url: snapshot.staticSources['small-body-satellites'].url, sha256: sourceSHA256, signature: raw.signature },
  policy: 'Satélites naturales de cuerpos menores; no satélites artificiales. Los 449 sin datos orbitales son Nivel D y no se colocan sobre el progenitor. Los 88 con datos no son automáticamente propagables.',
  coverage: {
    rows: 537, confirmed: 499, unconfirmed: 38, withOrbitData: 88, withoutOrbitData: 449,
    withPhysical: 8, withCompleteOrbitalElements: 8, distinctPrimaries: 517, newEntities: 532, plutoOverlaps: 5,
    orbitAndPhysical: 7, orbitOnly: 81, physicalOnly: 1, identityOnly: 448,
  },
};
const manifest = await writeJSONPackage({
  root: output, id: 'small-body-satellites', kind: 'small-body-satellites-all-flags',
  schema: { schema: value.schema, fixedHeaderBytes: 128, losslessRawPlusIdentity: true }, value,
  metadata: { recordCount: 537, source: value.source, coverage: value.coverage }, snapshotSHA256,
});
console.log(JSON.stringify({ schema: value.schema, coverage: value.coverage, bytes: manifest.bytes, scripts: manifest.totalScriptBytes, sha256: manifest.sha256, pass: true }, null, 2));
