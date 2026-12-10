import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import DATA from './interiors-data.json' with { type: 'json' };
import COVERAGE from '../data/phase6/interior-coverage-v1.json' with { type: 'json' };
import {
  ABSENCE_DECISION_PATH, ABSENCE_REVIEW_LOG_PATH, ABSENCE_REVIEW_PATH,
  absencePolicyFailures, assertPhase6BuildReady, exactInteractiveModelFailures, giantPressureFailures, saturnPressureFailures,
} from './assert-phase6-build-ready.mjs';
import { assertPublicationBuildCurrent } from './publication-build-guard.mjs';
import { validateCoverage } from './interiors-contract.mjs';
import { hashFile } from './phase2-evidence-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const applicationSHA256 = await hashFile(path.join(root, 'research/phase2b-modular/atlas-light.html'));
const originalSHA256 = await hashFile(path.resolve(root, '..', 'sistema_solar.html'));
const temporaryRoot = path.resolve(process.env.TEMP ?? root, 'opencode/atlas-phase6-gate-mutations');
const results = {};

function record(name, pass, details) { results[name] = { pass: pass === true, details }; }
function expectErrors(name, failures, needles) {
  const text = failures.join('\n'), missing = needles.filter(needle => !text.includes(needle));
  record(name, failures.length > 0 && missing.length === 0, { failures, missingNeedles: missing });
}
async function expectThrow(name, needles, action) {
  try {
    await action();
    record(name, false, 'La mutación inválida fue aceptada');
  } catch (error) {
    const missing = needles.filter(needle => !error.message.includes(needle));
    record(name, missing.length === 0, { message: error.message, missingNeedles: missing });
  }
}
async function writeJSON(rootPath, relative, value) {
  const target = path.join(rootPath, relative);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, `${JSON.stringify(value, null, 2)}\n`);
  return target;
}

const currentSaturn = saturnPressureFailures(DATA, COVERAGE);
expectErrors('saturn-current-requires-interface-pressure', currentSaturn, ['pressurePa', 'pressureEvidence', 'Saturno sigue bloqueado']);

const approvedSaturn = structuredClone(COVERAGE);
approvedSaturn.records.find(record => record.id === 'saturn').conformityStatus = 'local-evidence-complete';
expectErrors('saturn-approval-without-pressure-rejected', saturnPressureFailures(DATA, approvedSaturn), ['pressurePa', 'pressureEvidence']);

const numericWithoutEvidence = structuredClone(DATA), numericCoverage = structuredClone(COVERAGE);
numericCoverage.records.find(record => record.id === 'saturn').conformityStatus = 'local-evidence-complete';
for (const layer of numericWithoutEvidence.models.saturn.layers.filter(layer => layer.render)) {
  layer.pressurePa = 100000;
  layer.pressure = '100000 Pa (fixture mutacional; no es un dato científico)';
}
expectErrors('saturn-numeric-without-evidence-rejected', saturnPressureFailures(numericWithoutEvidence, numericCoverage), ['pressureEvidence', 'sourceId', 'locator']);
expectErrors('all-giants-require-pressure-evidence', giantPressureFailures(DATA, COVERAGE), ['Júpiter', 'Saturno', 'Urano', 'Neptuno', 'pressureEvidence']);

const structuredSaturn = structuredClone(DATA), structuredCoverage = structuredClone(COVERAGE);
structuredCoverage.records.find(record => record.id === 'saturn').conformityStatus = 'local-evidence-complete';
for (const layer of structuredSaturn.models.saturn.layers.filter(layer => layer.render)) {
  layer.pressurePa = 100000;
  layer.pressure = '100000 Pa (fixture estructurado; no es un dato científico)';
  layer.pressureEvidence = [{ sourceId: 'saturn-mankovich-2021', locator: 'Locator sintético de control, no evidencia científica real', pressurePa: 100000 }];
}
const structuredSaturnFailures = saturnPressureFailures(structuredSaturn, structuredCoverage);
record('saturn-structured-fixture-valid', structuredSaturnFailures.length === 0, structuredSaturnFailures);

const substitutedData = structuredClone(DATA), substitutedCoverage = structuredClone(COVERAGE);
for (const id of ['ceres', 'haumea', 'makemake', 'eris']) {
  substitutedData.models[id] = structuredClone(substitutedData.models.earth);
  const record = substitutedCoverage.records.find(item => item.id === id);
  record.interactiveModel = true;
  record.publishedAbsence = false;
  record.conformityStatus = 'local-evidence-complete';
  record.layersButton = { show: true, action: 'open-model' };
  record.noModelText = null;
}
for (const [expectedId, substitute] of [['europa', 'enceladus'], ['pluto', 'rhea']]) {
  const record = substitutedCoverage.records.find(item => item.id === expectedId);
  record.id = substitute;
  record.canonicalId = `atlas:${substitute}`;
  record.interactiveModel = true;
  record.publishedAbsence = false;
  record.conformityStatus = 'local-evidence-complete';
  record.layersButton = { show: true, action: 'open-model' };
  record.noModelText = null;
  substitutedData.models[substitute] = structuredClone(substitutedData.models.earth);
  delete substitutedData.models[expectedId];
}
expectErrors('interactive-id-substitution-rejected', exactInteractiveModelFailures(substitutedData, substitutedCoverage), ['europa', 'pluto', 'enceladus', 'rhea', 'IDs interactivos incorrectos']);
expectErrors('current-exact-id-list-rejected', exactInteractiveModelFailures(DATA, COVERAGE), ['europa', 'pluto']);
const meshlessCoverage = structuredClone(COVERAGE);
meshlessCoverage.records.find(record => record.id === 'sun').representation.mesh = false;
expectErrors('interactive-without-mesh-rejected', validateCoverage(meshlessCoverage, DATA), ['malla 3D']);

await rm(temporaryRoot, { recursive: true, force: true });
await mkdir(temporaryRoot, { recursive: true });
try {
  const reviewer = 'mutation-reviewer-fixture';
  const decision = {
    schema: 'atlas-phase6-absence-policy-decision/v1', status: 'approved', independent: true,
    reviewer, reviewedAt: '2026-12-04T00:00:00.000Z', atlas100: false,
    records: ['ceres', 'haumea', 'makemake', 'eris'].map(id => ({ id, decision: 'absence-accepted', rationale: `Justificación documental de ${id} dentro de un fixture mutacional` })),
  };
  await writeJSON(temporaryRoot, ABSENCE_DECISION_PATH, decision);
  const decisionHash = await hashFile(path.join(temporaryRoot, ABSENCE_DECISION_PATH));
  const log = `STATUS=approved\nINDEPENDENCE=procedural-not-cryptographic\nREVIEWER=${reviewer}\nDECISION_SHA256=${decisionHash}\n`;
  const logPath = path.join(temporaryRoot, ABSENCE_REVIEW_LOG_PATH);
  await mkdir(path.dirname(logPath), { recursive: true });
  await writeFile(logPath, log);
  const review = {
    schema: 'atlas-phase6-absence-policy-review/v1', status: 'approved', independent: true,
    reviewer, reviewedAt: '2026-12-04T00:01:00.000Z', atlas100: false,
    decision: { path: ABSENCE_DECISION_PATH, sha256: decisionHash },
    log: { path: ABSENCE_REVIEW_LOG_PATH, sha256: await hashFile(logPath), bytes: (await readFile(logPath)).length },
    proceduralIndependence: {
      codeEditedByReviewer: false, dataEditedByReviewer: false, testsEditedByReviewer: false,
      thresholdsChangedByReviewer: false, implementerApproved: false, reviewerWroteArtifact: true,
      declaration: 'La independencia es procedural, no criptográfica.',
    },
  };
  const validAbsenceFailures = await absencePolicyFailures(temporaryRoot, decision, review, 'B-absences-exempt');
  record('absence-procedural-fixture-valid', validAbsenceFailures.length === 0, validAbsenceFailures);
  expectErrors('absence-approved-without-real-review', await absencePolicyFailures(temporaryRoot, decision, null, 'B-absences-exempt'), ['revisión', 'ausente']);
  expectErrors('absence-json-approval-without-valid-log', await absencePolicyFailures(temporaryRoot, decision, { ...review, log: { ...review.log, sha256: '0'.repeat(64) } }, 'B-absences-exempt'), ['Hash/bytes del log']);
  expectErrors('absence-decision-hash-link-required', await absencePolicyFailures(temporaryRoot, decision, { ...review, decision: { ...review.decision, sha256: '0'.repeat(64) } }, 'B-absences-exempt'), ['Hash de decisión']);
  expectErrors('absence-route-mixing-rejected', await absencePolicyFailures(temporaryRoot, decision, review, 'A-models-required'), ['models-required']);

  const rootDecision = await import('../research/phase6/ABSENCE_POLICY_DECISION.json', { with: { type: 'json' } }).then(module => module.default);
  const rootReview = await import('../research/phase6/ABSENCE_POLICY_REVIEW.json', { with: { type: 'json' } }).then(module => module.default);
  const modelsRequiredFailures = await absencePolicyFailures(root, rootDecision, rootReview, 'A-models-required');
  record('absence-models-required-procedural-valid', modelsRequiredFailures.length === 0, modelsRequiredFailures);

  const fixtureRoot = path.join(temporaryRoot, 'publication');
  const application = 'fixture application', worker = 'fixture worker', runtime = 'fixture runtime';
  await writeFile(path.join(fixtureRoot, 'research/phase2b-modular/atlas-light.html').replace(/\\/g, '/'), '').catch(async () => {
    await mkdir(path.join(fixtureRoot, 'research/phase2b-modular'), { recursive: true });
    await writeFile(path.join(fixtureRoot, 'research/phase2b-modular/atlas-light.html'), application);
  });
  await writeFile(path.join(fixtureRoot, 'research/phase2b-modular/position-worker.js'), worker);
  await writeFile(path.join(fixtureRoot, 'research/phase2b-modular/modular-runtime.iife.js'), runtime);
  const requiredGateInputs = [
    'src/assert-phase6-build-ready.mjs', 'data/phase6/interior-coverage-v1.json',
    'data/phase6/interiors-scientific-oracles-v1.json', 'data/phase6/interiors-source-manifest-v1.json',
    'research/phase6/ABSENCE_POLICY_DECISION.json', 'research/phase6/ABSENCE_POLICY_REVIEW.json',
    'research/phase6/COVERAGE_ROUTE.json', 'logs/phase6-absence-policy/review.log',
  ];
  for (const relative of requiredGateInputs) await writeJSON(fixtureRoot, relative, { fixture: true }).catch(async () => { await writeFile(path.join(fixtureRoot, relative), 'fixture'); });
  await writeFile(path.join(fixtureRoot, 'src/current.txt'), 'current input').catch(async () => { await mkdir(path.join(fixtureRoot, 'src'), { recursive: true }); await writeFile(path.join(fixtureRoot, 'src/current.txt'), 'current input'); });
  const inputPaths = [...requiredGateInputs, 'src/current.txt'];
  const inputs = [];
  for (const relative of inputPaths) {
    const file = path.join(fixtureRoot, relative), bytes = await readFile(file);
    inputs.push({ path: relative, bytes: bytes.length, sha256: await hashFile(file) });
  }
  const applicationSHA256 = await hashFile(path.join(fixtureRoot, 'research/phase2b-modular/atlas-light.html'));
  const buildInputs = {
    schema: 'atlas-phase2b-build-inputs/v1', reproducibleBuild: true, inputs,
    reproducibility: { consecutiveBuilds: 2, identical: true, fullBuildSHA256: 'fixture-full-build', first: { application: applicationSHA256 }, second: { application: applicationSHA256 } },
  };
  await writeJSON(fixtureRoot, 'research/phase2b-modular/build-inputs.json', buildInputs);
  const buildInputsSHA256 = await hashFile(path.join(fixtureRoot, 'research/phase2b-modular/build-inputs.json'));
  await writeJSON(fixtureRoot, 'research/phase2b-modular/build-session.json', {
    fullBuildSHA256: 'fixture-full-build', buildInputsSHA256, consecutiveBuildsIdentical: true,
    applicationSHA256, positionWorkerSHA256: await hashFile(path.join(fixtureRoot, 'research/phase2b-modular/position-worker.js')),
    runtimeSHA256: await hashFile(path.join(fixtureRoot, 'research/phase2b-modular/modular-runtime.iife.js')),
  });
  await writeJSON(fixtureRoot, 'research/phase2b-modular/manifest.json', {
    schema: 'atlas-modular-distribution/v2', reproducibleBuild: true, buildSessionFile: 'build-session.json',
    buildReproducibility: { consecutiveBuilds: 2, identical: true }, application: { sha256: applicationSHA256 },
    positionWorker: { sha256: await hashFile(path.join(fixtureRoot, 'research/phase2b-modular/position-worker.js')) },
    runtime: { sha256: await hashFile(path.join(fixtureRoot, 'research/phase2b-modular/modular-runtime.iife.js')) },
  });
  try {
    const valid = await assertPublicationBuildCurrent(fixtureRoot);
    record('publication-current-fixture-valid', valid.current === true, valid);
  } catch (error) { record('publication-current-fixture-valid', false, error.message); }

  await writeFile(path.join(fixtureRoot, 'src/current.txt'), 'new input after old build');
  await expectThrow('publication-old-build-new-inputs-rejected', ['Inputs del build modificados'], () => assertPublicationBuildCurrent(fixtureRoot));
  await expectThrow('publication-current-project-stale-rejected', ['Inputs del build modificados'], () => assertPublicationBuildCurrent(root));
  await expectThrow('build-gate-current-project-rejected', ['IDs interactivos incorrectos', 'pressureEvidence', 'Ruta A exige cero ausencias'], () => assertPhase6BuildReady(root));
} finally {
  await rm(temporaryRoot, { recursive: true, force: true });
}

const matrix = Object.fromEntries(Object.entries(results).map(([key, value]) => [key, value.pass]));
const pass = Object.values(matrix).every(Boolean) && Object.keys(matrix).length >= 10;
const report = {
  schema: 'atlas-phase6-build-gate-mutations/v1', generatedAt: new Date().toISOString(),
  meaning: 'Los casos verdes demuestran rechazo de mutaciones inválidas; no significan preparación científica ni independencia criptográfica.',
  matrix, results, pass, applicationSHA256, originalSHA256, atlas100: false, realMobileValidated: false, physicalMemoryCertified: false,
};
await writeFile(path.join(root, 'research/phase6/phase6-build-gate-mutations.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!pass) process.exitCode = 1;
