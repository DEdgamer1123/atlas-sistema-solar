import assert from 'node:assert/strict';
import path from 'node:path';
import { assertCurrentBuildInputs } from './phase2b-bundle-lib.mjs';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';

const REQUIRED_GATE_INPUTS = Object.freeze([
  'src/assert-phase6-build-ready.mjs',
  'data/phase6/interior-coverage-v1.json',
  'data/phase6/interiors-scientific-oracles-v1.json',
  'data/phase6/interiors-source-manifest-v1.json',
  'research/phase6/ABSENCE_POLICY_DECISION.json',
  'research/phase6/ABSENCE_POLICY_REVIEW.json',
  'research/phase6/COVERAGE_ROUTE.json',
  'logs/phase6-absence-policy/review.log',
]);

/** Comprueba inputs actuales y coherencia session/manifest/artefactos antes de copiar. */
export async function assertPublicationBuildCurrent(root, { verifyInputs = true } = {}) {
  const output = path.join(root, 'research/phase2b-modular');
  const buildInputs = await readJSON(path.join(output, 'build-inputs.json'));
  if (verifyInputs) await assertCurrentBuildInputs(root, buildInputs);
  const inputPaths = new Set(buildInputs.inputs.map(record => record.path));
  for (const required of REQUIRED_GATE_INPUTS) assert(inputPaths.has(required), `El build no incluye la puerta/evidencia obligatoria: ${required}`);

  const [buildSession, manifest, inputsHash, applicationHash, workerHash, runtimeHash] = await Promise.all([
    readJSON(path.join(output, 'build-session.json')),
    readJSON(path.join(output, 'manifest.json')),
    hashFile(path.join(output, 'build-inputs.json')),
    hashFile(path.join(output, 'atlas-light.html')),
    hashFile(path.join(output, 'position-worker.js')),
    hashFile(path.join(output, 'modular-runtime.iife.js')),
  ]);
  assert.equal(buildInputs.reproducibleBuild, true, 'build-inputs no declara build reproducible');
  assert.equal(buildInputs.reproducibility?.consecutiveBuilds, 2, 'Se exigen dos compilaciones consecutivas');
  assert.equal(buildInputs.reproducibility?.identical, true, 'Las dos compilaciones no son idénticas');
  assert.equal(buildInputs.reproducibility?.fullBuildSHA256, buildSession.fullBuildSHA256, 'build-session.fullBuildSHA256 no coincide con build-inputs');
  assert.equal(buildSession.buildInputsSHA256, inputsHash, 'build-session enlaza otro build-inputs.json');
  assert.equal(buildSession.consecutiveBuildsIdentical, true, 'build-session no confirma dos builds idénticos');
  assert.equal(buildSession.applicationSHA256, applicationHash, 'build-session enlaza otra aplicación');
  assert.equal(buildSession.positionWorkerSHA256, workerHash, 'build-session enlaza otro Worker');
  assert.equal(buildSession.runtimeSHA256, runtimeHash, 'build-session enlaza otro runtime');
  assert.equal(buildInputs.reproducibility?.first?.application, applicationHash, 'Primera compilación enlaza otra aplicación');
  assert.equal(buildInputs.reproducibility?.second?.application, applicationHash, 'Segunda compilación enlaza otra aplicación');

  assert.equal(manifest.schema, 'atlas-modular-distribution/v2', 'Manifest de distribución inesperado');
  assert.equal(manifest.reproducibleBuild, true, 'manifest.reproducibleBuild no es true');
  assert.equal(manifest.buildSessionFile, 'build-session.json', 'manifest enlaza otra build-session');
  assert.equal(manifest.buildReproducibility?.consecutiveBuilds, 2, 'manifest no declara dos builds');
  assert.equal(manifest.buildReproducibility?.identical, true, 'manifest no confirma builds idénticos');
  assert.equal(manifest.application?.sha256, applicationHash, 'manifest enlaza otra aplicación');
  assert.equal(manifest.positionWorker?.sha256, workerHash, 'manifest enlaza otro Worker');
  assert.equal(manifest.runtime?.sha256, runtimeHash, 'manifest enlaza otro runtime');
  assert.equal(manifest.application?.sha256, buildSession.applicationSHA256, 'manifest y build-session difieren en la aplicación');
  return { current: true, applicationSHA256: applicationHash, buildInputsSHA256: inputsHash, requiredGateInputs: REQUIRED_GATE_INPUTS.length };
}
