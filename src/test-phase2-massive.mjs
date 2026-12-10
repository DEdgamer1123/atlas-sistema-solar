import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { smallBodyElementsFromSBDB, smallBodyState } from './small-body.js';
import { PHASE2_EXPECTED, hashFile, hasValue, orderedPages, readJSON } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const phase2 = path.join(root, 'data/phase2');
const output = path.join(root, 'data/phase2b/catalog-propagation-v2.json');
const writeEvidence = process.argv.includes('--write-evidence');
const manifest = await readJSON(path.join(phase2, 'snapshot-v1.json'));
const reconciliation = await readJSON(path.join(phase2, 'reconciliation-v1.json'));
const nearParabolicMpmathPath = path.join(root, 'data/phase2b/near-parabolic-mpmath-v1.json');
const nearParabolicMpmath = await readJSON(nearParabolicMpmathPath);
const NEAR_PARABOLIC_FLOAT64_TOLERANCE_AU = 2e-12;
const dates = [
  { id: 'own-epoch', label: 'Época propia SBDB', jd: null, expectedRoundedMaxAU: null },
  { id: '1800-01-02', label: '1800-01-02 TDB', jd: 2378497.5, expectedRoundedMaxAU: null },
  { id: 'J2000', label: 'J2000 (JD 2451545.0 TDB)', jd: 2451545, expectedRoundedMaxAU: null },
  { id: '2050-end', label: 'Final de 2050 (JD 2470172.4993055556 TDB)', jd: 2470172.4993055556, expectedRoundedMaxAU: null },
];
const results = Object.fromEntries(dates.map(date => [date.id, {
  label: date.label, jd: date.jd, records: 0, finite: 0, nonFinite: 0, exceptions: 0,
  byBranch: { elliptic: 0, parabolic: 0, hyperbolic: 0 },
  maxDistanceAU: 0, maxDistanceRecord: null, maxStateRAU: 0,
}]));
const missingFields = Object.fromEntries(['epoch', 'e', 'a', 'q', 'i', 'om', 'w', 'ma', 'tp', 'n'].map(field => [field, 0]));
const branchCounts = { elliptic: 0, parabolic: 0, hyperbolic: 0, invalidEccentricity: 0 };
const exceptionExamples = [];
const started = performance.now();
let rows = 0;
let previousSPKID = null;
let maxRSS = 0;
let maxHeapUsed = 0;
let nearParabolicReference = null;

function memorySample() {
  const memory = process.memoryUsage();
  maxRSS = Math.max(maxRSS, memory.rss);
  maxHeapUsed = Math.max(maxHeapUsed, memory.heapUsed);
}

for (const pageRecord of orderedPages(manifest)) {
  const page = await readJSON(path.join(phase2, pageRecord.file));
  for (const row of page.data) {
    rows++;
    const record = smallBodyElementsFromSBDB(page.fields, row);
    const spkid = Number(record.spkid);
    if (previousSPKID !== null) assert(spkid > previousSPKID, `SPK-ID duplicado/desordenado ${spkid}`);
    previousSPKID = spkid;
    for (const field of Object.keys(missingFields)) if (!hasValue(row[page.fields.indexOf(field)])) missingFields[field]++;
    const e = Number(record.e);
    const expectedBranch = !Number.isFinite(e) || e < 0 ? 'invalidEccentricity' : e < 1 ? 'elliptic' : e === 1 ? 'parabolic' : 'hyperbolic';
    branchCounts[expectedBranch]++;
    for (const date of dates) {
      const jd = date.jd ?? Number(record.epoch);
      const target = results[date.id];
      target.records++;
      try {
        const state = smallBodyState(record, jd);
        assert.equal(state.branch, expectedBranch);
        const values = [...state.position, ...state.velocity, state.r, state.anomaly];
        const finite = values.every(Number.isFinite) && state.r > 0;
        if (finite) {
          target.finite++;
          target.byBranch[state.branch]++;
        } else target.nonFinite++;
        const distanceAU = Math.hypot(...state.position);
        if (spkid === 1000566 && date.id === 'own-epoch') nearParabolicReference = { spkid, jd, position: state.position, distanceAU, branch: state.branch };
        if (distanceAU > target.maxDistanceAU) {
          target.maxDistanceAU = distanceAU;
          target.maxDistanceRecord = { spkid, fullName: String(record.full_name).trim(), branch: state.branch, jd, positionAU: state.position };
        }
        target.maxStateRAU = Math.max(target.maxStateRAU, state.r);
      } catch (error) {
        target.exceptions++;
        if (exceptionExamples.length < 20) exceptionExamples.push({ date: date.id, spkid, message: error.message });
      }
    }
  }
  memorySample();
}

assert.equal(rows, PHASE2_EXPECTED.rows);
assert.deepEqual(branchCounts, PHASE2_EXPECTED.branchCounts);
for (const field of ['epoch', 'e', 'q', 'i', 'om', 'w', 'tp']) assert.equal(missingFields[field], 0, `Ausentes ${field}`);
for (const field of ['a', 'n']) assert.equal(missingFields[field], 1763, `Ausentes ${field}`);
assert.equal(missingFields.ma, 1764);
for (const date of dates) {
  const result = results[date.id];
  assert.equal(result.records, rows);
  assert.equal(result.finite, rows, `${date.id}: estados no finitos/excepciones`);
  assert.equal(result.nonFinite, 0);
  assert.equal(result.exceptions, 0);
  assert.deepEqual(result.byBranch, { elliptic: PHASE2_EXPECTED.branchCounts.elliptic, parabolic: PHASE2_EXPECTED.branchCounts.parabolic, hyperbolic: PHASE2_EXPECTED.branchCounts.hyperbolic });
  assert(Number.isFinite(result.maxDistanceAU) && result.maxDistanceAU > 0, `${date.id}: distancia máxima`);
}
assert(nearParabolicReference, 'Falta la referencia casi parabólica 1000566');
assert(Math.abs(nearParabolicReference.distanceAU - 4.308123445441176) <= NEAR_PARABOLIC_FLOAT64_TOLERANCE_AU);
const nearPositionReference = [-4.146757490691293, -0.6462539019433954, -0.9729778151522976];
for (let index = 0; index < 3; index++) assert(Math.abs(nearParabolicReference.position[index] - nearPositionReference[index]) <= NEAR_PARABOLIC_FLOAT64_TOLERANCE_AU);
assert.equal(nearParabolicMpmath.schema, 'atlas-near-parabolic-independent-mpmath/v1');
assert.equal(nearParabolicMpmath.source.spkid, 1000566);
assert.equal(nearParabolicMpmath.javascriptSolverUsed, false);
assert.equal(nearParabolicMpmath.pass, true);
const independentPositionErrors = nearParabolicReference.position.map((value, index) => Math.abs(value - nearParabolicMpmath.result.positionAU[index]));
const independentDistanceError = Math.abs(nearParabolicReference.distanceAU - nearParabolicMpmath.result.distanceAU);
const nearParabolicIndependentComparison = {
  spkid: 1000566,
  method: 'Estado JavaScript float64 frente a evidencia mpmath independiente de 90 dps; tolerancia predeclarada para redondeo/rotación en double, distinta de los umbrales científicos Horizons.',
  mpmathSHA256: await hashFile(nearParabolicMpmathPath),
  positionToleranceAU: NEAR_PARABOLIC_FLOAT64_TOLERANCE_AU,
  distanceToleranceAU: NEAR_PARABOLIC_FLOAT64_TOLERANCE_AU,
  positionComponentErrorsAU: independentPositionErrors,
  maxPositionComponentErrorAU: Math.max(...independentPositionErrors),
  distanceErrorAU: independentDistanceError,
  pass: Math.max(...independentPositionErrors) <= NEAR_PARABOLIC_FLOAT64_TOLERANCE_AU && independentDistanceError <= NEAR_PARABOLIC_FLOAT64_TOLERANCE_AU,
};
assert.equal(nearParabolicIndependentComparison.pass, true, 'Discrepancia JavaScript/mpmath casi parabólica');
memorySample();
const evidence = {
  schema: 'atlas-phase2b-catalog-propagation/v2',
  generatedAt: new Date().toISOString(),
  scope: 'Prueba de finitud y cobertura del propagador cónico float64; no prueba precisión fuera del arco observacional ni integración visual.',
  numericalCorrection: 'Rama e≈1 resuelta con serie sin cancelación, estabilización a precisión de máquina y coshm1 para el estado. La evidencia v1 con máximos artefactuales se conserva como diagnóstico, no como referencia.',
  nearParabolicReference,
  nearParabolicIndependentComparison,
  input: {
    snapshot: 'data/phase2/snapshot-v1.json', snapshotSHA256: await hashFile(path.join(phase2, 'snapshot-v1.json')),
    reconciliationSHA256: await hashFile(path.join(phase2, 'reconciliation-v1.json')),
    identitySHA256: reconciliation.snapshotSHA256Basis.identityHash,
    smallBodySHA256: await hashFile(path.join(root, 'src/small-body.js')),
  },
  rows,
  evaluations: rows * dates.length,
  branchCounts,
  missingFields,
  dates: results,
  exceptionExamples,
  environment: { node: process.version, platform: process.platform, arch: process.arch },
  elapsedMs: performance.now() - started,
  memory: { maxObservedRSSBytes: maxRSS, maxObservedHeapUsedBytes: maxHeapUsed },
  pass: true,
};

if (writeEvidence) {
  const serialized = `${JSON.stringify(evidence, null, 2)}\n`;
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, serialized);
  const hash = createHash('sha256').update(serialized).digest('hex');
  await writeFile(path.join(root, 'data/phase2b/catalog-propagation-v2.sha256'), `${hash}  catalog-propagation-v2.json\n`);
} else {
  const persisted = await readJSON(output);
  for (const key of ['schema', 'rows', 'evaluations', 'branchCounts', 'missingFields', 'dates', 'exceptionExamples', 'nearParabolicReference', 'nearParabolicIndependentComparison', 'pass']) assert.deepEqual(evidence[key], persisted[key], `Evidencia masiva ${key}`);
}

console.log(JSON.stringify({
  schema: evidence.schema, rows, evaluations: evidence.evaluations, branchCounts, missingFields,
  dates: Object.fromEntries(dates.map(date => [date.id, { finite: results[date.id].finite, exceptions: results[date.id].exceptions, nonFinite: results[date.id].nonFinite, maxDistanceAU: results[date.id].maxDistanceAU, maxDistanceSPKID: results[date.id].maxDistanceRecord.spkid }])),
  elapsedMs: evidence.elapsedMs, memory: evidence.memory, nearParabolicReference, nearParabolicIndependentComparison, persisted: writeEvidence, pass: true,
}, null, 2));
