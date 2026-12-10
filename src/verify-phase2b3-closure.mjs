import path from 'node:path';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { readJSON } from './phase2-evidence-lib.mjs';
import {
  assertPhase2b3Closure,
  assertPhase2bParentManifest,
  assertSupportingEvidence,
} from './phase2b3-closure-lib.mjs';
import { verifyBuildReproducibility } from './phase2b-bundle-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const modularDir = path.join(root, 'research/phase2b-modular');
const parentDir = path.join(root, 'research/phase2b');
const [qa, manifest, finalManifest, distribution, parentManifest, browser, gpuQA, emulationQA, buildSession] = await Promise.all([
  readJSON(path.join(modularDir, 'phase2b3-qa.json')),
  readJSON(path.join(modularDir, 'manifest.json')),
  readJSON(path.join(modularDir, 'FINAL_MANIFEST.json')),
  readJSON(path.join(modularDir, 'reports/distribution.json')),
  readJSON(path.join(parentDir, 'manifest.json')),
  readJSON(path.join(modularDir, 'report.json')),
  readJSON(path.join(modularDir, 'phase2b2-qa.json')),
  readJSON(path.join(modularDir, 'qa-emulation.json')),
  readJSON(path.join(modularDir, 'build-session.json')),
]);
const manifestJSBytes = (await stat(path.join(modularDir, 'manifest.js'))).size;
const closure = await assertPhase2b3Closure({ root, qa, manifest });
assertSupportingEvidence({
  browser, gpuQA, emulationQA,
  applicationSHA256: closure.applicationSHA256,
  positionWorkerSHA256: closure.positionWorkerSHA256,
  originalSHA256: closure.originalSHA256,
});
const parentGate = await assertPhase2bParentManifest({
  root, parentManifest, finalManifest, qa, gpuQA, closure, distribution, manifestJSBytes,
});
const buildReproducibility = await verifyBuildReproducibility(root);
console.log(JSON.stringify({
  schema: 'atlas-phase2b3-closure-verification/v1',
  readOnly: true,
  pass: true,
  applicationSHA256: closure.applicationSHA256,
  positionWorkerSHA256: closure.positionWorkerSHA256,
  originalHTMLSHA256: closure.originalSHA256,
  captures: Object.fromEntries(closure.captures.map(capture => [capture.basename, capture.sha256])),
  captureCount: closure.captureCount,
  minCaptureSettleMs: closure.minCaptureSettleMs,
  totalDistributionBytes: parentGate.finalGate.totalDistributionBytes,
  modularArtifacts: parentGate.finalGate.artifacts,
  parentArtifacts: parentGate.parentArtifacts,
  independentReview: parentGate.finalGate.independentReview,
  buildReproducibility,
  timeline: {
    build: buildSession.generatedAt,
    qa: qa.generatedAt,
    independentReview: parentGate.finalGate.independentReviewGeneratedAt,
    finalManifest: finalManifest.generatedAt,
    parentManifest: parentManifest.generatedAt,
  },
  realMobileValidated: false,
  physicalMemoryCertified: false,
}, null, 2));
