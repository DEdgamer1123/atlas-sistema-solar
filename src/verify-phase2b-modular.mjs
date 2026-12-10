import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';
import { assertPhase2b3Closure, assertSupportingEvidence } from './phase2b3-closure-lib.mjs';
import { verifyBuildReproducibility } from './phase2b-bundle-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b-modular');
const exec = promisify(execFile);
async function run(script, memory = 4096) {
  const { stdout } = await exec(process.execPath, [`--max-old-space-size=${memory}`, script], { cwd: root, maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(stdout);
}
const identity = await run('src/test-phase2b-identity.mjs');
const sbdb = await run('src/test-phase2b-sbdb.mjs', 8192);
const aux = await run('src/test-phase2b-aux.mjs');
const picking = await run('src/test-catalog-picking.mjs');
const browser = await readJSON(path.join(output, 'report.json'));
const qa = await readJSON(path.join(output, 'phase2b2-qa.json'));
const phase2b3QA = await readJSON(path.join(output, 'phase2b3-qa.json'));
const emulation = await readJSON(path.join(output, 'qa-emulation.json'));
const manifest = await readJSON(path.join(output, 'manifest.json'));
assert.equal(browser.pass, true);
assert.equal(browser.summary.modularRuns, 6);
assert.equal(browser.summary.monolithRuns, 6);
assert.equal(browser.summary.zeroErrorsAndNetwork, true);
assert.equal(browser.summary.realMobileValidated, false);
assert.equal(browser.summary.physicalMemoryCertified, false);
assert.equal(browser.summary.distributionApproval, 'approved-modular-offline-by-user');
assert.equal(qa.pass, true);
assert.equal(qa.results.length, 4);
assert.deepEqual(new Set(qa.results.map(result => result.profile.name)), new Set(['desktop-1440x900', 'desktop-1920x1080', 'mobile-390x844', 'mobile-320x568']));
assert.equal(qa.summary.visibleTarget, 100000);
assert.equal(qa.summary.zeroErrorsAndNetwork, true);
assert.equal(qa.summary.zeroFramesOver500ms, true);
assert.equal(qa.summary.realMobileValidated, false);
assert.equal(qa.summary.physicalMemoryCertified, false);
assert.equal(qa.summary.distributionApproval, 'approved-modular-offline-by-user');
assert(qa.summary.maxReadyMs < 120000);
for (const result of qa.results) {
  assert.equal(result.initial.visible, 100000);
  assert.equal(result.initial.loaded, 1593317);
  assert.equal(result.initial.packaged, 1593317);
  assert.equal(result.initial.pointsDrawCalls, 4);
  assert.equal(result.initial.orbitBlocksResident, 0);
  assert(result.performance.fps >= (result.profile.touch ? 24 : 30));
}
assert.equal(picking.pass, true);
assert.equal(phase2b3QA.pass, true);
assert.equal(phase2b3QA.results.length, 4);
assert.equal(phase2b3QA.summary.profiles, 4);
assert.equal(phase2b3QA.summary.captures, 10);
assert.deepEqual(new Set(phase2b3QA.results.map(result => result.profile.name)), new Set(['desktop-1440x900', 'desktop-1920x1080', 'mobile-390x844', 'mobile-320x568']));
assert.equal(phase2b3QA.summary.searchTypes, 10);
assert.equal(phase2b3QA.summary.curatedCanonicalEntities, 8);
assert.equal(phase2b3QA.summary.zeroErrorsAndNetwork, true);
assert.equal(phase2b3QA.summary.zeroFramesOver500ms, true);
assert.equal(phase2b3QA.summary.captureFramingValidated, true);
assert.equal(phase2b3QA.summary.orbitResidencyMeasured, true);
assert(phase2b3QA.summary.maxReadyMs < 120000);
assert.equal(phase2b3QA.summary.realMobileValidated, false);
assert.equal(phase2b3QA.summary.physicalMemoryCertified, false);
assert.equal(phase2b3QA.summary.distributionApproval, 'approved-modular-offline-by-user');
const phase2b3CaptureCases = ['level-d', 'parabolic', 'hyperbolic', 'interstellar', 'search-ambiguous'];
const phase2b3CaptureProfiles = new Set(['desktop-1440x900', 'mobile-390x844']);
const expectedPhase2b3Captures = new Set([...phase2b3CaptureProfiles].flatMap(profile => phase2b3CaptureCases.map(name => `phase2b3-${profile}-${name}.png`)));
const phase2b3CaptureSHA256 = {};
for (const result of phase2b3QA.results) {
  assert.equal(result.realMobileValidated, false);
  assert.equal(result.emulationOnly, result.profile.touch);
  assert(result.performance.fps >= (result.profile.touch ? 24 : 30));
  assert.equal(result.picking.background.result, null);
  assert(result.picking.background.nearestPointCSSPx > 12);
  assert.equal(result.picking.occlusion.controlBefore, 'sbdb:1000566');
  assert.equal(result.picking.occlusion.occluded, null);
  assert.equal(result.picking.occlusion.controlAfter, 'sbdb:1000566');
  assert(result.picking.occlusion.debug.meshViewZ > result.picking.occlusion.debug.targetViewZ);
  assert(Math.abs(result.picking.occlusion.debug.meshNDC[0]) < 1e-6 && Math.abs(result.picking.occlusion.debug.meshNDC[1]) < 1e-6);
  assert.equal(result.picking.invariants.rendererInfoStable, true);
  assert.equal(result.picking.invariants.normalRenderStable, true);
  assert.equal(result.picking.invariants.normalPixelsStable, true);
  assert.equal(result.picking.invariants.stateRestored, true);
  assert.equal(result.picking.dpr.expected, result.profile.dpr);
  assert.equal(result.picking.dpr.actual, result.profile.dpr);
  assert.equal(result.picking.dpr.targetMatchesDrawingBuffer, true);
  assert.equal(result.picking.dpr.pointScaleMatchesDPR, true);
  assert(result.picking.orbitResidency.runtimeCacheSize > 0);
  assert.equal(result.picking.orbitResidency.diagnosticsMatchesRuntime, true);
  assert.equal(result.picking.diagnostics.orbitBlocksResident, result.picking.orbitResidency.runtimeCacheSize);
  assert.equal(result.picking.secondDiagnostics.orbitBlocksResident, result.picking.orbitResidency.runtimeCacheSize);
  assert.equal(result.ui.sources.href, 'https://ssd-api.jpl.nasa.gov/sbdb_query.api');
  assert.equal(result.ui.sources.domHref, result.ui.sources.href);
  assert.equal(result.ui.sources.snapshotDateUTC, '2026-11-24');
  assert.match(result.ui.sources.snapshotSHA256, /^[0-9a-f]{64}$/);
  assert.match(result.ui.sources.packageSHA256, /^[0-9a-f]{64}$/);
  assert.equal(result.ui.sources.expectedMatches, true);
  assert.equal(result.ui.sources.domVisible, true);
  assert.equal(result.ui.sources.hashesValid, true);
  assert.equal(result.ui.sourceLabels.soho, true);
  assert.equal(result.ui.sourceLabels.levelD, true);
  assert.equal(result.ui.sourceLabels.shower, true);
  assert.equal(result.ui.sourceLabels.noNumericSource, true);
  assert.equal(result.ui.levelDOverflow.summary, false);
  assert.equal(result.ui.levelDOverflow.orbit, false);
  assert.equal(result.ui.levelDOverflow.sources, false);
  const expectedForProfile = phase2b3CaptureProfiles.has(result.profile.name)
    ? phase2b3CaptureCases.map(name => `phase2b3-${result.profile.name}-${name}.png`)
    : [];
  const declared = result.captures.map(capture => {
    const basename = path.basename(capture.file);
    assert.equal(basename, `phase2b3-${result.profile.name}-${capture.case}.png`);
    assert(expectedPhase2b3Captures.has(basename));
    assert(capture.settleMs >= 300);
    assert.equal(capture.framing?.scrollX, 0);
    assert.equal(capture.framing?.scrollY, 0);
    assert.equal(capture.framing?.documentScrollTop, 0);
    assert(Math.abs(capture.framing?.appTop) < 0.5);
    assert(Math.abs(capture.framing?.appBottom - capture.framing?.viewportHeight) < 0.5);
    if (capture.case === 'search-ambiguous') {
      assert(capture.searchLayout?.catalogScrollTop > 0);
      assert(Math.abs(capture.searchLayout?.sectionOffset) <= 1);
      for (const key of ['inputVisible', 'statusVisible', 'resultsVisible', 'paginationVisible']) assert.equal(capture.searchLayout?.[key], true);
    }
    return basename;
  });
  assert.equal(declared.length, expectedForProfile.length);
  assert.deepEqual(new Set(declared), new Set(expectedForProfile));
  for (const basename of declared) phase2b3CaptureSHA256[basename] = await hashFile(path.join(output, basename));
}
assert.deepEqual(new Set(Object.keys(phase2b3CaptureSHA256)), expectedPhase2b3Captures);
assert.equal(emulation.pass, true);
assert.equal(emulation.realMobileValidated, false);
assert.equal(emulation.physicalMemoryCertified, false);
assert.equal(emulation.distributionApproval, 'approved-modular-offline-by-user');
const applicationSHA256 = await hashFile(path.join(output, 'atlas-light.html'));
const positionWorkerSHA256 = await hashFile(path.join(output, 'position-worker.js'));
for (const evidence of [browser, qa, phase2b3QA, emulation]) {
  assert.equal(evidence.applicationSHA256, applicationSHA256, 'QA enlazada a otra aplicación');
  assert.equal(evidence.positionWorkerSHA256, positionWorkerSHA256, 'QA enlazada a otro Worker');
}
assert.equal(manifest.application.sha256, applicationSHA256);
assert.equal(manifest.positionWorker.sha256, positionWorkerSHA256);
assertSupportingEvidence({ browser, gpuQA: qa, emulationQA: emulation, applicationSHA256, positionWorkerSHA256, originalSHA256: await hashFile(path.resolve(root, '..', 'sistema_solar.html')) });
const captureSHA256 = {};
for (const name of [
  'phase2b2-mobile-390x844-dpr2.png', 'phase2b2-mobile-320x568-dpr2.png',
  'phase2b2-mobile-390x844-dpr2-log.png', 'phase2b2-mobile-320x568-dpr2-log.png',
]) captureSHA256[name] = await hashFile(path.join(output, name));
const originalSHA256 = await hashFile(path.resolve(root, '..', 'sistema_solar.html'));
assert.equal(originalSHA256, '168fcab1d1addef1373e4901611f66a0129460de281af5402171d71b3b060c31');
assert.equal(browser.originalHTML?.unchanged, true);
assert.equal(browser.originalHTML?.sha256Before, originalSHA256, 'QA A/B enlazada a otro HTML de producción inicial');
assert.equal(browser.originalHTML?.sha256After, originalSHA256, 'QA A/B enlazada a otro HTML de producción final');
for (const evidence of [qa, phase2b3QA, emulation]) assert.equal(evidence.originalSHA256, originalSHA256, 'QA enlazada a otro HTML de producción');
await assertPhase2b3Closure({ root, qa: phase2b3QA, manifest });
const buildReproducibility = await verifyBuildReproducibility(root);
console.log(JSON.stringify({
  schema: 'atlas-modular-independent-verification/v2', readOnly: true,
  identity, sbdb: { rows: sbdb.rows, cells: sbdb.cells, scalarChecks: sbdb.scalarChecks, pass: sbdb.pass }, aux, picking,
  browser: browser.summary,
  phase2b2: { ...qa.summary, applicationSHA256, positionWorkerSHA256, captureSHA256 },
  phase2b3: { ...phase2b3QA.summary, applicationSHA256, positionWorkerSHA256, captureSHA256: phase2b3CaptureSHA256 },
  emulation: { pass: emulation.pass, profiles: emulation.results.length },
  originalSHA256, distributionApproval: 'approved-modular-offline-by-user',
  buildReproducibility,
  realMobileValidated: false, physicalMemoryCertified: false, pass: true,
}, null, 2));
