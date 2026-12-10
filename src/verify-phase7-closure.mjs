import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyBuildReproducibility } from './phase2b-bundle-lib.mjs';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';
import { verifyInteriorSourceManifest } from './interiors-source-manifest.mjs';
import { absolute, ORIGINAL_SHA256, PHASE7_CORE_PATHS, PHASE7_QA_PATHS, PHASE7_REVIEW_PATHS, artifact, pngArtifact } from './phase7-final-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = absolute(root, 'research/phase7/FINAL_MANIFEST.json');
const manifest = await readJSON(manifestPath);
const failures = [...(manifest.failures ?? [])];

async function verifyRecord(record) {
  if (!record?.path) { failures.push('Registro de artefacto sin ruta'); return; }
  const actual = await artifact(root, record.path);
  if (!actual.exists) { failures.push(`Artefacto sin hash/ausente: ${record.path}`); return; }
  if (record.exists !== true || !record.sha256 || record.sha256 !== actual.sha256 || record.bytes !== actual.bytes) failures.push(`Hash/bytes modificados: ${record.path}`);
}
for (const record of [...Object.values(manifest.core ?? {}), ...Object.values(manifest.reviewArtifacts ?? {}), ...(manifest.captures ?? []), ...(manifest.logs ?? [])]) await verifyRecord(record);
for (const [key, relativePath] of Object.entries(PHASE7_QA_PATHS)) {
  const linked = manifest.qa?.[key]?.artifact;
  if (linked) await verifyRecord(linked);
  if (manifest.qa?.[key]?.applicationSHA256 && manifest.qa[key].applicationSHA256 !== (key === 'phase2b4' ? manifest.core.publicApplication.sha256 : manifest.applicationSHA256)) failures.push(`${key}: QA enlaza otra aplicación`);
}
const original = await artifact(root, PHASE7_CORE_PATHS.original);
if (original.sha256 !== ORIGINAL_SHA256) failures.push('El HTML histórico cambió durante el cierre');

if (manifest.core?.publication?.exists) {
  const publication = await readJSON(absolute(root, manifest.core.publication.path));
  if (publication.sourceBuild?.applicationSHA256 !== manifest.applicationSHA256) failures.push('PUBLICATION enlaza otro build');
  for (const record of publication.artifacts ?? []) {
    const actual = await artifact(root, `public/atlas/${record.path}`);
    if (!actual.exists || actual.sha256 !== record.sha256 || actual.bytes !== record.bytes) failures.push(`Publicación modificada: ${record.path}`);
  }
}
if (manifest.core?.interiorsData?.exists && manifest.core?.sourceManifest?.exists) {
  const [data, sourceManifest] = await Promise.all([readJSON(absolute(root, manifest.core.interiorsData.path)), readJSON(absolute(root, manifest.core.sourceManifest.path))]);
  const sources = await verifyInteriorSourceManifest(root, data, sourceManifest);
  failures.push(...sources.failures.map(failure => `Snapshot: ${failure}`));
}
for (const capture of manifest.captures ?? []) {
  const actual = await pngArtifact(root, capture.path);
  if (!actual.pngValid || actual.sha256 !== capture.sha256) failures.push(`PNG modificado/inválido: ${capture.path}`);
  const size = capture.path.match(/(1440x900|1920x1080|390x844|320x568)/)?.[1];
  if (size) {
    const [width, height] = size.split('x').map(Number), dpr = capture.path.includes('mobile-') ? 2 : 1;
    if (actual.width !== width * dpr || actual.height !== height * dpr) failures.push(`Dimensiones PNG incorrectas: ${capture.path}`);
  }
}
if (manifest.core?.interiorsData?.exists) {
  const report = await readFile(absolute(root, PHASE7_REVIEW_PATHS.finalReport), 'utf8').catch(() => null);
  if (!report) failures.push('Informe final v3 ausente');
}
let reproducibility = { pass: false, skipped: 'Prerrequisitos de cierre no verdes' };
if (failures.length === 0) {
  try { reproducibility = await verifyBuildReproducibility(root); }
  catch (error) { reproducibility = { pass: false, error: error.message }; failures.push(`reproducibility: ${error.message}`); }
}
if (reproducibility.pass !== true) failures.push('reproducibility.pass no es true');

const matrix = {
  manifestPrerequisites: (manifest.failures ?? []).length === 0,
  artifactHashes: !failures.some(failure => /Hash\/bytes|sin hash|modificad/.test(failure)),
  originalUnchanged: original.sha256 === ORIGINAL_SHA256,
  sameBuild: manifest.applicationSHA256 === manifest.core?.publicApplication?.sha256,
  reproducibility: reproducibility.pass === true,
  noFailures: failures.length === 0,
};
const atlas100 = Object.values(matrix).every(Boolean);
const closure = {
  schema: 'atlas-phase7-closure-verification/v3', generatedAt: new Date().toISOString(),
  applicationSHA256: manifest.applicationSHA256, originalSHA256: original.sha256,
  matrix, reproducibility, failures, atlas100,
  realMobileValidated: false, physicalMemoryCertified: false,
};
await writeFile(absolute(root, 'research/phase7/CLOSURE_VERIFICATION.json'), `${JSON.stringify(closure, null, 2)}\n`);
manifest.closureVerification = { path: 'research/phase7/CLOSURE_VERIFICATION.json', sha256: await hashFile(absolute(root, 'research/phase7/CLOSURE_VERIFICATION.json')) };
manifest.atlas100 = atlas100;
manifest.status = atlas100 ? 'verified' : 'blocked';
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify(closure, null, 2));
if (!atlas100) process.exitCode = 1;
