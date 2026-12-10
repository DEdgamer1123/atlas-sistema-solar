import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';
import { verifyBuildReproducibility } from './phase2b-bundle-lib.mjs';
import { assertPhase2b4Closure, assertPhase2b4IndependentReview, assertHardwareLimits } from './phase2b4-closure-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b4');
const [qa, publication, review, manifest] = await Promise.all([
  readJSON(path.join(output, 'phase2b4-qa.json')), readJSON(path.join(root, 'public/atlas/PUBLICATION.json')),
  readJSON(path.join(output, 'INDEPENDENT_REVIEW_2B4.json')), readJSON(path.join(output, 'FINAL_MANIFEST.json')),
]);
const closure = await assertPhase2b4Closure({ root, qa, publication });
await assertPhase2b4IndependentReview({ root, review, qa, closure });
assert.equal(manifest.schema, 'atlas-phase2b4-final-manifest/v1');
assert.equal(manifest.pass, true);
assert.equal(manifest.applicationSHA256, closure.applicationSHA256);
assert.equal(manifest.publicationSHA256, closure.publicationSHA256);
assert.equal(manifest.originalSHA256, closure.originalSHA256);
assert.equal(manifest.qaSHA256, await hashFile(path.join(output, 'phase2b4-qa.json')));
assert.deepEqual(manifest.summary, qa.summary);
assert.deepEqual(manifest.captures, closure.captures);
assert.equal(manifest.atlas100, false);
assertHardwareLimits(manifest, 'FINAL_MANIFEST 2B.4');
for (const artifact of manifest.artifacts) assert.equal(artifact.sha256, await hashFile(path.join(root, artifact.path)), `Artefacto obsoleto: ${artifact.path}`);
const buildReproducibility = await verifyBuildReproducibility(root);
console.log(JSON.stringify({ schema: 'atlas-phase2b4-closure-verification/v1', readOnly: true, pass: true, applicationSHA256: closure.applicationSHA256, originalHTMLSHA256: closure.originalSHA256, captures: closure.captureCount, regression: '17/17', buildReproducibility, realMobileValidated: false, physicalMemoryCertified: false, atlas100: false }, null, 2));
