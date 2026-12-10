import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';
import { verifyInteriorSourceManifest } from './interiors-source-manifest.mjs';
import { validateCoverage, validateInteriorsData, validateOracle } from './interiors-contract.mjs';
import { evaluateOracleChecks, oracleCoverageFailures } from './interiors-oracle.mjs';
import { assertCurrentBuildInputs } from './phase2b-bundle-lib.mjs';
import { absencePolicyFailures, exactInteractiveModelFailures, ABSENCE_DECISION_PATH, ABSENCE_REVIEW_PATH, COVERAGE_ROUTE_PATH } from './assert-phase6-build-ready.mjs';

export const ORIGINAL_SHA256 = '168fcab1d1addef1373e4901611f66a0129460de281af5402171d71b3b060c31';
export const PHASE7_CORE_PATHS = Object.freeze({
  application: 'research/phase2b-modular/atlas-light.html',
  worker: 'research/phase2b-modular/position-worker.js',
  runtime: 'research/phase2b-modular/modular-runtime.iife.js',
  manifest: 'research/phase2b-modular/manifest.json',
  manifestJS: 'research/phase2b-modular/manifest.js',
  buildInputs: 'research/phase2b-modular/build-inputs.json',
  buildSession: 'research/phase2b-modular/build-session.json',
  publicApplication: 'public/atlas/index.html',
  publication: 'public/atlas/PUBLICATION.json',
  interiorsData: 'src/interiors-data.json',
  coverage: 'data/phase6/interior-coverage-v1.json',
  oracle: 'data/phase6/interiors-scientific-oracles-v1.json',
  sourceManifest: 'data/phase6/interiors-source-manifest-v1.json',
  original: '../sistema_solar.html',
});
export const PHASE7_QA_PATHS = Object.freeze({
  phase2b4: 'research/phase2b4/phase2b4-qa.json',
  phase3: 'research/phase3/phase3-qa.json',
  phase4: 'research/phase4/phase4-qa.json',
  phase5: 'research/phase5/phase5-qa.json',
  phase6Pure: 'research/phase6/phase6-pure-qa.json',
  phase6Gate: 'research/phase6/phase6-build-gate-mutations.json',
  phase6Browser: 'research/phase6/phase6-browser-qa-v3.json',
  phase7: 'research/phase7/phase7-final-qa.json',
});
export const PHASE7_REVIEW_PATHS = Object.freeze({
  scientificR2: 'research/phase6/INDEPENDENT_SCIENTIFIC_AUDIT_R2.md',
  absencePolicy: ABSENCE_DECISION_PATH,
  absenceReview: ABSENCE_REVIEW_PATH,
  coverageRoute: 'research/phase6/COVERAGE_ROUTE.json',
  geometryUI: 'research/phase6/GEOMETRY_UI_REVIEW.json',
  independent: 'research/phase7/INDEPENDENT_REVIEW.json',
  scientific: 'research/phase7/SCIENTIFIC_REVIEW.json',
  scientificLog: 'logs/phase6-independent-scientific-review/session.log',
  captures: 'research/phase7/CAPTURE_REVIEW.json',
  finalReport: 'research/phase7/INFORME_FINAL_V3.md',
  buildReadyLog: 'logs/phase6-build-ready/cli.log',
});

export function absolute(root, relative) { return path.resolve(root, relative); }
export function relative(root, file) { return path.relative(root, file).replace(/\\/g, '/'); }

export async function artifact(root, relativePath) {
  const file = absolute(root, relativePath);
  try {
    const [info, sha256] = await Promise.all([stat(file), hashFile(file)]);
    return { path: relativePath, exists: true, bytes: info.size, sha256, mtime: info.mtime.toISOString() };
  } catch (error) {
    return { path: relativePath, exists: false, bytes: null, sha256: null, mtime: null, error: error.code ?? error.message };
  }
}

async function filesBelow(root, directory, suffix) {
  const start = absolute(root, directory);
  const output = [];
  async function visit(current) {
    let entries;
    try { entries = await readdir(current, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (entry.name === 'archive' || entry.name.startsWith('.')) continue;
      const file = path.join(current, entry.name);
      if (entry.isDirectory()) await visit(file);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith(suffix)) output.push(relative(root, file));
    }
  }
  await visit(start);
  return output.sort();
}

export async function phase7CapturePaths(root) {
  const groups = await Promise.all(['research/phase3', 'research/phase4', 'research/phase5', 'research/phase6', 'research/phase7', 'research/phase2b4'].map(directory => filesBelow(root, directory, '.png')));
  return [...new Set(groups.flat())].sort();
}

export async function phase7LogPaths(root) { return filesBelow(root, 'logs/phase7-independent-review', '.log'); }

export async function pngArtifact(root, relativePath) {
  const record = await artifact(root, relativePath);
  if (!record.exists) return { ...record, pngValid: false, width: null, height: null };
  const bytes = await readFile(absolute(root, relativePath));
  const valid = bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && bytes.subarray(12, 16).toString('ascii') === 'IHDR';
  return { ...record, pngValid: valid, width: valid ? bytes.readUInt32BE(16) : null, height: valid ? bytes.readUInt32BE(20) : null };
}

function checkQA(report, applicationSHA256) {
  const failures = [];
  if (!report || typeof report !== 'object') return ['QA ausente o inválida'];
  if (report.pass !== true) failures.push('pass no es true');
  if (report.applicationSHA256 !== applicationSHA256) failures.push('applicationSHA256 no enlaza el build candidato');
  if (report.originalSHA256 && report.originalSHA256 !== ORIGINAL_SHA256) failures.push('HTML original distinto');
  const resultList = (Array.isArray(report.results) ? report.results : Object.values(report.results ?? {}))
    .filter(result => result && typeof result === 'object' && (result.profile || result.consoleErrors || result.pageErrors || result.workerErrors || result.network || result.badResponses));
  for (const result of resultList) {
    for (const key of ['consoleErrors', 'pageErrors', 'workerErrors', 'network', 'failures', 'badResponses']) if ((result[key]?.length ?? 0) !== 0) failures.push(`${key} no vacío`);
    if (result.realMobileValidated !== false) failures.push('realMobileValidated debe ser false');
    if (result.physicalMemoryCertified !== false) failures.push('physicalMemoryCertified debe ser false');
  }
  return failures;
}

function independentReviewFailures(review, commands, logs) {
  const failures = [];
  if (!review) return ['Revisión independiente ausente'];
  if (review.independent !== true || typeof review.reviewer !== 'string' || !review.reviewer.trim()) failures.push('Revisor independiente/ID inválido');
  if (review.battery?.commands !== 28 || review.battery?.entries?.length !== 28) failures.push('La batería no contiene 28 comandos');
  if ((review.battery?.failures?.length ?? 1) !== 0) failures.push('La batería contiene fallos');
  const byId = new Map((review.battery?.entries ?? []).map(entry => [entry.id, entry]));
  for (const command of commands) {
    const entry = byId.get(command.id);
    if (!entry) { failures.push(`Falta ${command.id}`); continue; }
    if (entry.command !== command.command || entry.exitCode !== 0) failures.push(`${command.id}: comando/exit inválido`);
    const log = logs.get(entry.log);
    if (!log?.exists) failures.push(`${command.id}: log ausente ${entry.log}`);
    else if (log.sha256 !== entry.logSHA256 || log.bytes !== entry.logBytes) failures.push(`${command.id}: hash/bytes del log no coincide`);
    if (!entry.endedAt || !review.generatedAt || Date.parse(entry.endedAt) > Date.parse(review.generatedAt)) failures.push(`${command.id}: revisión anterior al test`);
  }
  if (review.buildReproducibility?.pass !== true) failures.push('buildReproducibility.pass no es true');
  if (review.applicationSHA256 && review.publicApplicationSHA256 && review.applicationSHA256 !== review.publicApplicationSHA256) failures.push('Build y publicación difieren en la revisión');
  if (review.originalSHA256 && review.originalSHA256 !== ORIGINAL_SHA256) failures.push('HTML original cambió en la revisión');
  if (review.realMobileValidated !== false || review.physicalMemoryCertified !== false) failures.push('Flags de validación real incorrectos');
  return failures;
}

function visualReviewFailures(review, captures, label) {
  const failures = [];
  if (!review) return [`${label}: revisión visual ausente`];
  if (review.independent !== true || typeof review.reviewer !== 'string' || !review.reviewer.trim()) failures.push(`${label}: revisor inválido`);
  if (review.pass !== true) failures.push(`${label}: pass no es true`);
  if ((review.critical?.length ?? 0) !== 0) failures.push(`${label}: contiene hallazgos críticos`);
  const entries = new Map((review.captures ?? []).map(entry => [entry.path, entry]));
  for (const capture of captures.values()) {
    const entry = entries.get(capture.path);
    if (!entry) { failures.push(`${label}: sin revisión ${capture.path}`); continue; }
    if (entry.visualPass !== true) failures.push(`${label}: captura no aprobada ${capture.path}`);
    if (!entry.reviewedAt || Date.parse(entry.reviewedAt) < Date.parse(capture.mtime)) failures.push(`${label}: revisión anterior a captura ${capture.path}`);
  }
  return failures;
}

export async function createPhase7Manifest(root, regressionCommands) {
  const failures = [];
  const core = Object.fromEntries(await Promise.all(Object.entries(PHASE7_CORE_PATHS).map(async ([key, relativePath]) => [key, await artifact(root, relativePath)])));
  const requiredCore = ['application', 'worker', 'runtime', 'manifest', 'manifestJS', 'buildInputs', 'buildSession', 'publicApplication', 'publication', 'interiorsData', 'coverage', 'oracle', 'sourceManifest', 'original'];
  for (const key of requiredCore) if (!core[key].exists) failures.push(`Artefacto ausente: ${core[key].path}`);
  if (core.original.exists && core.original.sha256 !== ORIGINAL_SHA256) failures.push('El HTML histórico cambió');
  const applicationSHA256 = core.application.sha256;
  if (applicationSHA256 && core.publicApplication.sha256 !== applicationSHA256) failures.push('La publicación no contiene el applicationSHA256 probado');
  if (core.buildSession.exists) {
    const session = await readJSON(absolute(root, core.buildSession.path));
    if (session.applicationSHA256 !== applicationSHA256) failures.push('build-session enlaza otra aplicación');
  }
  if (core.manifest.exists) {
    const buildManifest = await readJSON(absolute(root, core.manifest.path));
    if (buildManifest.application?.sha256 !== applicationSHA256) failures.push('manifest enlaza otra aplicación');
  }
  if (core.buildInputs.exists) {
    const snapshot = await readJSON(absolute(root, core.buildInputs.path));
    try { await assertCurrentBuildInputs(root, snapshot); }
    catch (error) { failures.push(`Inputs del build desfasados: ${error.message}`); }
  }
  const qa = {};
  for (const [key, relativePath] of Object.entries(PHASE7_QA_PATHS)) {
    const fileArtifact = await artifact(root, relativePath);
    let report = null;
    if (fileArtifact.exists) {
      report = await readJSON(absolute(root, relativePath));
      const expectedHash = key === 'phase2b4' ? core.publicApplication.sha256 : applicationSHA256;
      failures.push(...checkQA(report, expectedHash).map(failure => `${key}: ${failure}`));
      if (key === 'phase6Browser' && report.visualReviewPending !== false) failures.push('phase6Browser: revisión visual pendiente');
    } else failures.push(`QA ausente: ${relativePath}`);
    qa[key] = { artifact: fileArtifact, applicationSHA256: report?.applicationSHA256 ?? null, pass: report?.pass ?? false };
  }
  const reviewArtifacts = Object.fromEntries(await Promise.all(Object.entries(PHASE7_REVIEW_PATHS).map(async ([key, relativePath]) => [key, await artifact(root, relativePath)])));
  const independent = reviewArtifacts.independent.exists ? await readJSON(absolute(root, reviewArtifacts.independent.path)) : null;
  const logPaths = await phase7LogPaths(root);
  const logs = new Map(await Promise.all(logPaths.map(async relativePath => [relativePath, await artifact(root, relativePath)])));
  failures.push(...independentReviewFailures(independent, regressionCommands, logs));

  const capturePaths = await phase7CapturePaths(root);
  const captures = new Map(await Promise.all(capturePaths.map(async relativePath => [relativePath, await pngArtifact(root, relativePath)])));
  for (const capture of captures.values()) {
    if (!capture.pngValid) failures.push(`PNG inválido: ${capture.path}`);
    const size = capture.path.match(/(1440x900|1920x1080|390x844|320x568)/)?.[1];
    if (size) {
      const [width, height] = size.split('x').map(Number), dpr = capture.path.includes('mobile-') ? 2 : 1;
      if (capture.width !== width * dpr || capture.height !== height * dpr) failures.push(`PNG con dimensiones incorrectas: ${capture.path}`);
    }
  }
  const coverageRoute = reviewArtifacts.coverageRoute.exists ? await readJSON(absolute(root, reviewArtifacts.coverageRoute.path)) : null;
  const routeA = coverageRoute?.route === 'A-models-required', requiredPhase6Captures = routeA ? 42 : 34;
  const phase6Captures = [...captures.keys()].filter(relativePath => relativePath.startsWith('research/phase6/'));
  if (phase6Captures.length < requiredPhase6Captures) failures.push(`Fase 6: faltan capturas base (${phase6Captures.length}/${requiredPhase6Captures} mínimo)`);
  const geometryReview = reviewArtifacts.geometryUI.exists ? await readJSON(absolute(root, reviewArtifacts.geometryUI.path)) : null;
  failures.push(...visualReviewFailures(geometryReview, new Map([...captures].filter(([relativePath]) => relativePath.startsWith('research/phase6/'))), 'GEOMETRY_UI_REVIEW'));
  const captureReview = reviewArtifacts.captures.exists ? await readJSON(absolute(root, reviewArtifacts.captures.path)) : null;
  failures.push(...visualReviewFailures(captureReview, captures, 'CAPTURE_REVIEW'));
  const scientificReview = reviewArtifacts.scientific.exists ? await readJSON(absolute(root, reviewArtifacts.scientific.path)) : null;
  if (!scientificReview) failures.push('SCIENTIFIC_REVIEW ausente');
  else {
    if (scientificReview.independent !== true || !scientificReview.reviewer || scientificReview.pass !== true) failures.push('SCIENTIFIC_REVIEW no aprobada/independiente');
    if (scientificReview.reviewerWroteArtifact !== true) failures.push('SCIENTIFIC_REVIEW no fue escrita por el revisor');
    if ((scientificReview.critical?.length ?? 0) !== 0) failures.push('SCIENTIFIC_REVIEW contiene Críticos');
    if (typeof scientificReview.referenceModelPolicy?.admissible !== 'boolean' || !scientificReview.referenceModelPolicy.rationale) failures.push('Falta decisión explícita sobre modelos de referencia');
    const scientificLog = reviewArtifacts.scientificLog;
    if (!scientificLog.exists) failures.push('Log de revisión científica ausente');
    else {
      const logText = await readFile(absolute(root, scientificLog.path), 'utf8');
      if (!logText.includes(scientificReview.reviewer)) failures.push('Log sin ID del revisor científico');
      if (!logText.includes(reviewArtifacts.scientificR2.sha256)) failures.push('Log sin hash de INDEPENDENT_SCIENTIFIC_AUDIT_R2.md');
      if (!logText.includes(reviewArtifacts.scientific.sha256)) failures.push('Log sin hash de SCIENTIFIC_REVIEW.json');
      if (!/procedural|procedural-not-cryptographic|no criptográfica/i.test(logText)) failures.push('Log sin declaración de independencia procedural no criptográfica');
    }
  }
  if (!reviewArtifacts.scientificR2.exists) failures.push('Auditoría científica R2 ausente');
  const absenceDecision = reviewArtifacts.absencePolicy.exists ? await readJSON(absolute(root, reviewArtifacts.absencePolicy.path)) : null;
  const absenceReview = reviewArtifacts.absenceReview.exists ? await readJSON(absolute(root, reviewArtifacts.absenceReview.path)) : null;
  failures.push(...await absencePolicyFailures(root, absenceDecision, absenceReview, coverageRoute?.route));

  let data = null, coverage = null, oracle = null, sourceManifest = null;
  if (core.interiorsData.exists && core.coverage.exists && core.oracle.exists && core.sourceManifest.exists) {
    [data, coverage, oracle, sourceManifest] = await Promise.all([
      readJSON(absolute(root, core.interiorsData.path)), readJSON(absolute(root, core.coverage.path)),
      readJSON(absolute(root, core.oracle.path)), readJSON(absolute(root, core.sourceManifest.path)),
    ]);
    failures.push(...validateInteriorsData(data).map(failure => `Datos: ${failure}`));
    failures.push(...validateCoverage(coverage, data).map(failure => `Cobertura: ${failure}`));
    failures.push(...validateOracle(oracle, data).map(failure => `Oráculo: ${failure}`));
    failures.push(...evaluateOracleChecks(data, oracle).map(failure => `Oráculo/app: ${failure}`));
    failures.push(...oracleCoverageFailures(data, oracle).map(failure => `Oráculo cobertura: ${failure}`));
    const sources = await verifyInteriorSourceManifest(root, data, sourceManifest);
    failures.push(...sources.failures.map(failure => `Fuentes: ${failure}`));
    failures.push(...exactInteractiveModelFailures(data, coverage, coverageRoute?.route).map(failure => `Cobertura: ${failure}`));
    const absences = coverage.records.filter(record => record.publishedAbsence).length, expectedAbsences = routeA ? 0 : 4;
    if (absences !== expectedAbsences) failures.push(`Cobertura: ${absences} ausencias; se exigen ${expectedAbsences}`);
    failures.push(...coverage.records.filter(record => /blocked|pending|unresolved/i.test(record.conformityStatus)).map(record => `Cobertura ${record.id}: ${record.conformityStatus}`));
  }
  const matrix = {
    coreArtifacts: !requiredCore.some(key => !core[key].exists),
    originalUnchanged: core.original.sha256 === ORIGINAL_SHA256,
    sameBuildAndPublication: Boolean(applicationSHA256 && applicationSHA256 === core.publicApplication.sha256),
    qa: Object.fromEntries(Object.entries(qa).map(([key, value]) => [key, value.artifact.exists && value.pass && value.applicationSHA256 === (key === 'phase2b4' ? core.publicApplication.sha256 : applicationSHA256)])),
    independentBattery: independent?.battery?.entries?.length === 28 && (independent.battery.failures?.length ?? 1) === 0,
    phase6CaptureCount: phase6Captures.length >= requiredPhase6Captures,
    reviewsPresent: Object.values(reviewArtifacts).every(record => record.exists),
    atlas100: failures.length === 0,
  };
  return {
    schema: 'atlas-phase7-final-manifest/v3', generatedAt: new Date().toISOString(),
    status: failures.length ? 'blocked' : 'verified', atlas100: failures.length === 0,
    applicationSHA256, originalSHA256: core.original.sha256, core, qa, reviewArtifacts,
    captures: [...captures.values()], logs: [...logs.values()], matrix, failures,
    realMobileValidated: false, physicalMemoryCertified: false,
  };
}

export async function writePhase7Manifest(root, manifest) {
  await mkdir(absolute(root, 'research/phase7'), { recursive: true });
  await writeFile(absolute(root, 'research/phase7/FINAL_MANIFEST.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}
