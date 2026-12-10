import assert from 'node:assert/strict';
import { cp, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';
import { assertPhase6BuildReady } from './assert-phase6-build-ready.mjs';
import { assertCurrentBuildInputs } from './phase2b-bundle-lib.mjs';
import { assertPublicationBuildCurrent } from './publication-build-guard.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const source = path.join(root, 'research/phase2b-modular');
const output = path.join(root, 'public/atlas');
const production = path.resolve(root, '..', 'sistema_solar.html');
const originalSHA256 = await hashFile(production);
assert.equal(originalSHA256, '168fcab1d1addef1373e4901611f66a0129460de281af5402171d71b3b060c31');
const buildManifest = await readJSON(path.join(source, 'manifest.json'));
assert.equal(buildManifest.reproducibleBuild, true);
assert(Object.keys(buildManifest.packages).length >= 94);
assert(buildManifest.totalChunkCount >= 220);
await assertPhase6BuildReady(root);
const currentBuildInputs = await readJSON(path.join(source, 'build-inputs.json'));
await assertCurrentBuildInputs(root, currentBuildInputs);
await assertPublicationBuildCurrent(root, { verifyInputs: false });

await mkdir(output, { recursive: true });
await cp(path.join(source, 'atlas-light.html'), path.join(output, 'index.html'));
await cp(path.join(source, 'packages'), path.join(output, 'packages'), { recursive: true });
for (const name of ['manifest.json', 'manifest.js', 'modular-runtime.iife.js', 'position-worker.js']) {
  await cp(path.join(source, name), path.join(output, name));
}

async function filesBelow(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await filesBelow(path.join(directory, entry.name), relative));
    else if (entry.isFile()) files.push(relative);
  }
  return files;
}

const relativeFiles = (await filesBelow(output)).filter(file => file !== 'PUBLICATION.json').sort();
const artifacts = [];
for (const relative of relativeFiles) {
  const file = path.join(output, relative);
  artifacts.push({ path: relative.replaceAll('\\', '/'), bytes: (await stat(file)).size, sha256: await hashFile(file) });
}
const index = artifacts.find(artifact => artifact.path === 'index.html');
assert.equal(index.sha256, buildManifest.application.sha256);
assert.equal(artifacts.filter(artifact => /^packages\/[^/]+\/chunk-\d{3}\.js$/.test(artifact.path)).length, buildManifest.totalChunkCount);
assert.equal(await hashFile(production), originalSHA256);
const publication = {
  schema: 'atlas-offline-publication/v1',
  generatedAt: new Date().toISOString(),
  status: 'materialized-offline-publication',
  entry: 'index.html',
  distribution: `modular-offline-${Object.keys(buildManifest.packages).length}-packages-${buildManifest.totalChunkCount}-chunks`,
  sourceBuild: {
    applicationSHA256: buildManifest.application.sha256,
    positionWorkerSHA256: buildManifest.positionWorker.sha256,
    runtimeSHA256: buildManifest.runtime.sha256,
    buildInputsSHA256: await hashFile(path.join(source, 'build-inputs.json')),
    buildSessionSHA256: await hashFile(path.join(source, 'build-session.json')),
  },
  coverage: buildManifest.coverage,
  canonicalUnion: {
    entities: buildManifest.coverage.identityEntities,
    sourceRecords: buildManifest.coverage.sourceRecords,
    overlapsRetainedWithoutDuplicateEntities: buildManifest.coverage.sourceRecords - buildManifest.coverage.identityEntities,
    policy: 'Una entidad canónica seleccionable; los registros fuente y las soluciones se conservan.',
  },
  originalProduction: { bytes: (await stat(production)).size, sha256: originalSHA256, modified: false },
  realMobileValidated: false,
  physicalMemoryCertified: false,
  artifacts,
};
await writeFile(path.join(output, 'PUBLICATION.json'), `${JSON.stringify(publication, null, 2)}\n`);
console.log(JSON.stringify({
  schema: publication.schema,
  entry: 'public/atlas/index.html',
  artifacts: artifacts.length,
  packages: Object.keys(buildManifest.packages).length,
  chunks: buildManifest.totalChunkCount,
  applicationSHA256: index.sha256,
  publicationSHA256: await hashFile(path.join(output, 'PUBLICATION.json')),
  canonicalUnion: publication.canonicalUnion,
  originalSHA256,
  realMobileValidated: false,
  physicalMemoryCertified: false,
}, null, 2));
