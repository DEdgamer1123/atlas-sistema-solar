import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';

export function assertHardwareLimits(value, label) {
  assert.equal(value.realMobileValidated, false, `${label}: realMobileValidated`);
  assert.equal(value.physicalMemoryCertified, false, `${label}: physicalMemoryCertified`);
}

export async function assertPhase2b4Closure({ root, qa, publication }) {
  const publicDir = path.join(root, 'public/atlas');
  const [applicationSHA256, positionWorkerSHA256, runtimeSHA256, manifestSHA256, publicationSHA256, originalSHA256] = await Promise.all([
    hashFile(path.join(publicDir, 'index.html')), hashFile(path.join(publicDir, 'position-worker.js')),
    hashFile(path.join(publicDir, 'modular-runtime.iife.js')), hashFile(path.join(publicDir, 'manifest.json')),
    hashFile(path.join(publicDir, 'PUBLICATION.json')), hashFile(path.resolve(root, '..', 'sistema_solar.html')),
  ]);
  assert.equal(qa.schema, 'atlas-phase2b4-product-qa/v1');
  assert.equal(qa.pass, true, 'QA 2B.4 sin pass=true');
  assert.equal(qa.applicationSHA256, applicationSHA256);
  assert.equal(qa.positionWorkerSHA256, positionWorkerSHA256);
  assert.equal(qa.runtimeSHA256, runtimeSHA256);
  assert.equal(qa.manifestSHA256, manifestSHA256);
  assert.equal(qa.publication.sha256, publicationSHA256);
  assert.equal(qa.originalSHA256, originalSHA256);
  assert.equal(originalSHA256, '168fcab1d1addef1373e4901611f66a0129460de281af5402171d71b3b060c31');
  assert.equal(publication.status, 'materialized-offline-publication');
  assert.equal(publication.artifacts.length, 415);
  for (const artifact of publication.artifacts) {
    const file = path.join(publicDir, artifact.path);
    assert.equal((await stat(file)).size, artifact.bytes, `Publicación obsoleta: ${artifact.path}`);
    assert.equal(await hashFile(file), artifact.sha256, `Hash de publicación distinto: ${artifact.path}`);
  }
  for (const key of ['profiles', 'filterTypes', 'levelDSourceRows', 'levelDSourceLinkedEntities', 'levelDCanonicalEntities', 'levelDExhaustiveRuntimeChecks', 'curatedCanonicalEntities', 'dwarfsWithoutInventedMaps', 'interstellarVisitors', 'naturalRows', 'naturalEntities', 'smallBodySatelliteRows', 'showerArchiveRows', 'showerSolutions', 'captures', 'axeViolations', 'touchTargetFailures', 'zeroFramesOver500ms']) {
    const expected = { profiles: 4, filterTypes: 8, levelDSourceRows: 449, levelDSourceLinkedEntities: 449, levelDCanonicalEntities: 444, levelDExhaustiveRuntimeChecks: 449, curatedCanonicalEntities: 8, dwarfsWithoutInventedMaps: 4, interstellarVisitors: 3, naturalRows: 461, naturalEntities: 460, smallBodySatelliteRows: 537, showerArchiveRows: 1079, showerSolutions: 2199, captures: 16, axeViolations: 0, touchTargetFailures: 0, zeroFramesOver500ms: true }[key];
    assert.equal(qa.summary[key], expected, `Resumen 2B.4: ${key}`);
  }
  assert.equal(qa.summary.filterChecks, 32);
  assert.equal(qa.summary.captureFramingValidated, true);
  assert.equal(qa.summary.zeroErrorsAndNetwork, true);
  assert(qa.summary.maxReadyMs < 120000);
  assertHardwareLimits(qa, 'QA 2B.4'); assertHardwareLimits(qa.summary, 'QA 2B.4/resumen');
  assert.deepEqual(new Set(qa.results.map(result => result.profile.name)), new Set(['desktop-1440x900', 'desktop-1920x1080', 'mobile-390x844', 'mobile-320x568']));
  const captures = [];
  for (const result of qa.results) {
    assertHardwareLimits(result, result.profile.name);
    assert(result.readyMs < 120000);
    assert(result.performance.fps >= (result.profile.touch ? 24 : 30));
    assert.equal(result.performance.over500ms, 0);
    assert.equal(result.axe.violations.length, 0);
    assert.equal(result.touchTargets.length, 0);
    assert.equal(result.captures.length, 4);
    for (const key of ['consoleErrors', 'pageErrors', 'workerErrors', 'network', 'failures', 'badResponses']) assert.deepEqual(result[key], []);
    for (const capture of result.captures) {
      const file = path.join(root, 'research/phase2b4', path.basename(capture.file));
      assert.equal(capture.sha256, await hashFile(file));
      assert.equal(capture.framing.scrollX, 0); assert.equal(capture.framing.scrollY, 0);
      assert.equal(capture.framing.documentScrollTop, 0); assert.equal(capture.framing.documentWidth <= capture.framing.viewportWidth, true);
      captures.push({ basename: path.basename(file), profile: result.profile.name, case: capture.case, sha256: capture.sha256 });
    }
  }
  captures.sort((a, b) => a.basename.localeCompare(b.basename));
  return { pass: true, applicationSHA256, positionWorkerSHA256, runtimeSHA256, manifestSHA256, publicationSHA256, originalSHA256, captures, captureCount: captures.length };
}

export async function assertPhase2b4IndependentReview({ root, review, qa, closure }) {
  assert.equal(review.schema, 'atlas-phase2b4-independent-review/v1');
  assert.equal(review.independent, true);
  assert.equal(review.pass, true);
  assert(review.reviewer?.trim());
  assert.equal(review.phase2b4QASHA256, await hashFile(path.join(root, 'research/phase2b4/phase2b4-qa.json')));
  assert.equal(review.applicationSHA256, closure.applicationSHA256);
  assert.equal(review.originalSHA256, closure.originalSHA256);
  const regression = review.regressionReview;
  assert.equal(regression?.pass, true);
  assert.equal(regression?.captureReviewPending, false);
  assert.equal(regression?.battery?.commands, 17);
  assert.equal(regression?.battery?.passed, 17);
  assert.deepEqual(regression?.battery?.failures, []);
  assert.equal(regression?.applicationSHA256, closure.applicationSHA256);
  assert.equal(regression?.positionWorkerSHA256, closure.positionWorkerSHA256);
  assert.equal(regression?.buildReproducibility?.inputHashesUnchangedAfterRegression, true);
  assert.equal(regression?.buildReproducibility?.independentInMemoryBuildIdentical, true);
  const captures = review.captureReview?.captures;
  assert.equal(review.captureReview?.schema, 'atlas-phase2b4-capture-review/v1');
  assert.equal(review.captureReview?.reviewer, review.reviewer);
  assert.equal(review.captureReview?.pass, true);
  assert.equal(review.captureReview?.phase2b4QASHA256, review.phase2b4QASHA256);
  assert.equal(captures.length, closure.captureCount);
  const expected = new Map(closure.captures.map(capture => [capture.basename, capture.sha256]));
  const seen = new Set();
  for (const capture of captures) {
    assert(expected.has(capture.basename)); assert(!seen.has(capture.basename)); seen.add(capture.basename);
    assert.equal(capture.sha256, expected.get(capture.basename));
    for (const key of ['reviewed', 'pass', 'headerVisible', 'viewportComplete', 'noOverflow', 'noResidualToastOrFocus', 'caseContentVisible']) assert.equal(capture[key], true, `${capture.basename}: ${key}`);
    assert(capture.notes?.trim());
  }
  assert.deepEqual(seen, new Set(expected.keys()));
  assert(Date.parse(review.captureReview.reviewedAt) >= Date.parse(qa.generatedAt));
  assert(Date.parse(review.generatedAt) >= Date.parse(review.captureReview.reviewedAt));
  assertHardwareLimits(review, 'revisión 2B.4');
  return { pass: true };
}
