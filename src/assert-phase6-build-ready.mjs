import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, stat } from 'node:fs/promises';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';
import { EXPECTED_INTERACTIVE_BODY_IDS, LEVEL_A_BODY_IDS, coverageSummary, validateCoverage, validateInteriorsData, validateOracle } from './interiors-contract.mjs';
import { evaluateOracleChecks, oracleCoverageFailures } from './interiors-oracle.mjs';
import { verifyInteriorSourceManifest } from './interiors-source-manifest.mjs';

const ABSENCE_IDS = Object.freeze(['ceres', 'haumea', 'makemake', 'eris']);
export const ABSENCE_DECISION_PATH = 'research/phase6/ABSENCE_POLICY_DECISION.json';
export const ABSENCE_REVIEW_PATH = 'research/phase6/ABSENCE_POLICY_REVIEW.json';
export const ABSENCE_REVIEW_LOG_PATH = 'logs/phase6-absence-policy/review.log';
export const COVERAGE_ROUTE_PATH = 'research/phase6/COVERAGE_ROUTE.json';

const finitePositive = value => Number.isFinite(value) && value > 0;
const sorted = values => [...values].sort();

export function exactInteractiveModelFailures(data, coverage, route = 'A-models-required') {
  const failures = [];
  const expected = sorted(route === 'A-models-required' ? LEVEL_A_BODY_IDS : EXPECTED_INTERACTIVE_BODY_IDS);
  const interactive = sorted(coverage.records.filter(record => record.interactiveModel).map(record => record.id));
  const models = sorted(Object.keys(data.models));
  if (JSON.stringify(interactive) !== JSON.stringify(expected)) {
    const missing = expected.filter(id => !interactive.includes(id)), extra = interactive.filter(id => !expected.includes(id));
    failures.push(`IDs interactivos incorrectos; faltan=[${missing.join(',')}]; sobran=[${extra.join(',')}]`);
  }
  if (JSON.stringify(models) !== JSON.stringify(expected)) {
    const missing = expected.filter(id => !models.includes(id)), extra = models.filter(id => !expected.includes(id));
    failures.push(`IDs en DATA incorrectos; faltan=[${missing.join(',')}]; sobran=[${extra.join(',')}]`);
  }
  if (coverage.records.length !== 21) failures.push(`Cobertura Nivel A incompleta: ${coverage.records.length}/21`);
  return failures;
}

const PRESSURE_GIANTS = Object.freeze({ jupiter: 'Júpiter', saturn: 'Saturno', uranus: 'Urano', neptune: 'Neptuno' });

function pressureFailuresForGiant(data, coverage, bodyId) {
  const label = PRESSURE_GIANTS[bodyId], failures = [], model = data.models[bodyId], record = coverage.records.find(item => item.id === bodyId);
  if (!model || !record?.interactiveModel) return [`${label}: falta modelo interactivo real`];
  if (/blocked|pending|unresolved/i.test(record.conformityStatus)) failures.push(`${label} sigue bloqueado: ${record.reason}`);
  const profiles = model.solutions.length ? model.solutions : [{ id: null, layers: model.layers }];
  for (const profile of profiles) for (const layer of profile.layers.filter(layer => layer.render)) {
    const at = `${label}/${profile.id ?? 'base'}/${layer.name}`;
    if (!finitePositive(layer.pressurePa)) failures.push(`${at}: pressurePa debe ser numérico >0; texto/rango/null no es una presión de interfaz`);
    if (typeof layer.pressure !== 'string' || !layer.pressure.trim()) failures.push(`${at}: falta etiqueta de presión con unidad`);
    if (/(?:\d\s*(?:–|—|\.\.)\s*\d|\brango\b)/i.test(layer.pressure ?? '')) failures.push(`${at}: un rango no puede presentarse como isobara`);
    if (!Array.isArray(layer.pressureEvidence) || !layer.pressureEvidence.length) {
      failures.push(`${at}: falta pressureEvidence con sourceId y locator específicos de esta frontera`);
      continue;
    }
    for (const evidence of layer.pressureEvidence) {
      if (!evidence || typeof evidence.sourceId !== 'string' || !layer.sourceIds.includes(evidence.sourceId)) {
        failures.push(`${at}: pressureEvidence.sourceId no pertenece a la capa`);
        continue;
      }
      const source = data.sources[evidence.sourceId];
      if (!source) { failures.push(`${at}: fuente de presión inexistente ${evidence.sourceId}`); continue; }
      if (typeof evidence.locator !== 'string' || !evidence.locator.trim()) failures.push(`${at}/${evidence.sourceId}: locator de frontera ausente`);
      if (!finitePositive(evidence.pressurePa) || evidence.pressurePa !== layer.pressurePa) failures.push(`${at}/${evidence.sourceId}: pressurePa de evidencia no coincide con la frontera`);
      if (['metadata-only', 'unavailable'].includes(source.snapshotStatus)) failures.push(`${at}/${evidence.sourceId}: fuente no congelada`);
    }
  }
  return failures;
}

/** Cada gigante exige isobara numérica y evidencia específica por frontera renderizada. */
export function giantPressureFailures(data, coverage) {
  return Object.keys(PRESSURE_GIANTS).flatMap(bodyId => pressureFailuresForGiant(data, coverage, bodyId));
}

export function saturnPressureFailures(data, coverage) {
  return pressureFailuresForGiant(data, coverage, 'saturn');
}

/**
 * La independencia es procedural, no criptográfica. Hashes y logs enlazan evidencia;
 * no prueban por sí solos la identidad ni la independencia del revisor.
 */
export async function absencePolicyFailures(root, decision, review, route = 'A-models-required') {
  const failures = [];
  if (!decision) return ['Decisión de ausencias ausente'];
  const modelsRequired = route === 'A-models-required';
  const expectedStatus = modelsRequired ? 'models-required' : 'approved';
  const expectedDecision = modelsRequired ? 'model-required' : 'absence-accepted';
  if (decision.status !== expectedStatus || decision.independent !== true || !decision.reviewer || !decision.reviewedAt) failures.push(`Decisión de ausencias no tiene estado ${expectedStatus} ni revisión escrita`);
  if (decision.atlas100 !== false) failures.push('La decisión de ausencias no puede activar atlas100');
  const decisions = new Map((decision.records ?? []).map(record => [record.id, record]));
  if (decisions.size !== ABSENCE_IDS.length) failures.push('La política debe contener exactamente cuatro registros');
  for (const id of ABSENCE_IDS) {
    const record = decisions.get(id);
    if (record?.decision !== expectedDecision || typeof record.rationale !== 'string' || !record.rationale.trim()) failures.push(`${id}: falta ${expectedDecision} con justificación`);
  }
  if (!review) { failures.push('Artefacto independiente de revisión de ausencias ausente'); return failures; }
  if (review.status !== expectedStatus || review.independent !== true || !review.reviewer || !review.reviewedAt) failures.push(`Revisión de ausencias no tiene estado ${expectedStatus}`);
  if (review.reviewer !== decision.reviewer) failures.push('Revisor distinto entre decisión y revisión');
  if (review.atlas100 !== false) failures.push('La revisión de ausencias no puede activar atlas100');
  if (review.decision?.path !== ABSENCE_DECISION_PATH) failures.push('La revisión no enlaza la ruta exacta de decisión');
  if (review.log?.path !== ABSENCE_REVIEW_LOG_PATH) failures.push('La revisión no enlaza la ruta exacta de log');
  const procedural = review.proceduralIndependence ?? {};
  for (const key of ['codeEditedByReviewer', 'dataEditedByReviewer', 'testsEditedByReviewer', 'thresholdsChangedByReviewer', 'implementerApproved']) if (procedural[key] !== false) failures.push(`Independencia procedural no declarada: ${key}`);
  if (!modelsRequired && procedural.reviewerWroteArtifact !== true) failures.push('La aprobación debe ser escrita por el revisor, no transcrita por el implementador');
  if (procedural.declaration !== 'La independencia es procedural, no criptográfica.') failures.push('Falta declaración de independencia procedural no criptográfica');
  try {
    const decisionHash = await hashFile(path.join(root, ABSENCE_DECISION_PATH));
    if (review.decision?.sha256 !== decisionHash) failures.push('Hash de decisión no coincide con ABSENCE_POLICY_DECISION.json');
    const logPath = path.join(root, ABSENCE_REVIEW_LOG_PATH), logHash = await hashFile(logPath), info = await stat(logPath);
    if (review.log?.sha256 !== logHash || review.log?.bytes !== info.size) failures.push('Hash/bytes del log de revisión no coinciden');
    const logText = await readFile(logPath, 'utf8');
    if (!logText.includes(decisionHash)) failures.push('El log no contiene el hash de la decisión');
    if (!logText.includes(review.reviewer)) failures.push('El log no contiene el ATLAS_REVIEWER_ID de la revisión');
    if (!logText.includes('INDEPENDENCE=procedural-not-cryptographic')) failures.push('El log no declara independencia procedural no criptográfica');
  } catch (error) { failures.push(`No se puede verificar hash/log de revisión: ${error.message}`); }
  return failures;
}

/** Puerta previa al build y a la publicación. No crea artefactos ni relaja criterios. */
export async function assertPhase6BuildReady(root, candidates = {}) {
  const failures = [];
  const resolveCandidate = (fallback, override) => override ? path.resolve(override) : path.join(root, fallback);
  const [data, coverage, oracle, sourceManifest, absenceDecision, absenceReview, coverageRoute] = await Promise.all([
    readJSON(resolveCandidate('src/interiors-data.json', candidates.data)),
    readJSON(resolveCandidate('data/phase6/interior-coverage-v1.json', candidates.coverage)),
    readJSON(resolveCandidate('data/phase6/interiors-scientific-oracles-v1.json', candidates.oracle)),
    readJSON(resolveCandidate('data/phase6/interiors-source-manifest-v1.json', candidates.sourceManifest)),
    readJSON(resolveCandidate(ABSENCE_DECISION_PATH, candidates.absenceDecision)),
    readJSON(resolveCandidate(ABSENCE_REVIEW_PATH, candidates.absenceReview)),
    readJSON(resolveCandidate(COVERAGE_ROUTE_PATH, candidates.route)),
  ]);
  if (coverageRoute.route !== 'A-models-required' || coverageRoute.interactiveModels !== 21 || coverageRoute.acceptedAbsences !== 0 || coverageRoute.status !== 'selected') failures.push('La única ruta permitida es A-models-required: 21 interactivos y cero ausencias');
  failures.push(...validateInteriorsData(data));
  failures.push(...validateCoverage(coverage, data));
  failures.push(...validateOracle(oracle, data));
  failures.push(...evaluateOracleChecks(data, oracle));
  failures.push(...oracleCoverageFailures(data, oracle));
  failures.push(...(await verifyInteriorSourceManifest(root, data, sourceManifest)).failures);
  failures.push(...exactInteractiveModelFailures(data, coverage, coverageRoute.route));
  for (const record of coverage.records) if (/blocked|pending|unresolved/i.test(record.conformityStatus)) failures.push(`${record.id}: ${record.conformityStatus} — ${record.reason}`);
  failures.push(...giantPressureFailures(data, coverage));
  failures.push(...await absencePolicyFailures(root, absenceDecision, absenceReview, coverageRoute.route));
  const summary = coverageSummary(coverage);
  if (summary.publishedAbsences !== 0) failures.push(`Ruta A exige cero ausencias; hay ${summary.publishedAbsences}`);
  assert.equal(failures.length, 0, `Fase 6 no está lista para build/publicación:\n- ${failures.join('\n- ')}`);
  return { ready: true, route: coverageRoute.route, models: 21, acceptedAbsences: 0, ids: LEVEL_A_BODY_IDS, sources: Object.keys(data.sources).length, absencePolicyReviewedAt: absenceReview.reviewedAt };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  try {
    const result = await assertPhase6BuildReady(root);
    console.log(JSON.stringify({ schema: 'atlas-phase6-build-ready/v1', ...result, atlas100: false }, null, 2));
  } catch (error) {
    console.error(JSON.stringify({ schema: 'atlas-phase6-build-ready/v1', ready: false, error: error.message, atlas100: false }, null, 2));
    process.exitCode = 1;
  }
}
