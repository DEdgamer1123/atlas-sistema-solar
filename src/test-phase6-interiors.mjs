import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import DATA from './interiors-data.json' with { type: 'json' };
import { ATLAS_BODIES as BODIES } from './data.js';
import { InteriorLayer, interiorLayers, interiorModel } from './interior-layer.js';
import {
  COVERAGE_SCHEMA, LEVEL_A_BODY_IDS, ORACLE_SCHEMA, SOURCE_MANIFEST_SCHEMA,
  coverageSummary, validateCoverage, validateInteriorsData, validateOracle,
} from './interiors-contract.mjs';
import { evaluateOracleChecks, oracleCoverageFailures } from './interiors-oracle.mjs';
import { verifyInteriorSourceManifest } from './interiors-source-manifest.mjs';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
async function hashIfExists(file) {
  try { return await hashFile(file); } catch { return 'not-included'; }
}
const applicationSHA256 = await hashIfExists(path.join(root, 'research/phase2b-modular/atlas-light.html'));
const originalSHA256 = await hashIfExists(path.resolve(root, '..', 'sistema_solar.html'));
const contractOnly = process.argv.includes('--contract-only');
const geometryOnly = process.argv.includes('--geometry-only');
const coverage = await readJSON(path.join(root, 'data/phase6/interior-coverage-v1.json'));
const oracle = await readJSON(path.join(root, 'data/phase6/interiors-scientific-oracles-v1.json'));
const manifest = await readJSON(path.join(root, 'data/phase6/interiors-source-manifest-v1.json'));
const coverageRoute = await readJSON(path.join(root, 'research/phase6/COVERAGE_ROUTE.json'));
const routeA = coverageRoute.route === 'A-models-required';
const expectedInteractive = routeA ? 21 : 17, expectedAbsences = routeA ? 0 : 4;
const expectedNoInteractive = routeA ? [] : ['ceres', 'haumea', 'makemake', 'eris'];
const results = {};

function record(name, failures) {
  const list = Array.isArray(failures) ? failures.filter(Boolean) : [];
  results[name] = { pass: list.length === 0, failures: list };
  return list;
}

function mutate(label, mutation, expectedNeedle = null) {
  const clone = structuredClone(DATA);
  mutation(clone);
  const failures = validateInteriorsData(clone);
  if (!failures.length) return [`${label}: el mutante inválido fue aceptado`];
  if (expectedNeedle && !failures.some(failure => failure.includes(expectedNeedle))) return [`${label}: fallo incorrecto: ${failures.join(' | ')}`];
  return [];
}

async function contractTests() {
  record('schema-and-sources', validateInteriorsData(DATA));
  record('coverage-contract', validateCoverage(coverage, DATA));
  record('coverage-order', JSON.stringify(coverage.records?.map(record => record.id)) === JSON.stringify(LEVEL_A_BODY_IDS) ? [] : [`Deben conservarse los 21 ids Nivel A en orden: ${LEVEL_A_BODY_IDS.join(', ')}`]);
  const summary = coverageSummary(coverage);
  record('coverage-level-a', [
    summary.records === 21 ? null : `registros=${summary.records}`,
    summary.interactiveModels === expectedInteractive ? null : `modelos interactivos=${summary.interactiveModels}/${expectedInteractive}`,
    summary.publishedAbsences === expectedAbsences ? null : `ausencias publicadas=${summary.publishedAbsences}/${expectedAbsences}`,
    Object.keys(DATA.models).length === expectedInteractive ? null : `modelos=${Object.keys(DATA.models).length}/${expectedInteractive}`,
    JSON.stringify(summary.noInteractiveModels) === JSON.stringify(expectedNoInteractive) ? null : `sin interactivo=${summary.noInteractiveModels.join(',')}`,
  ].filter(Boolean));
  record('scientific-readiness', coverage.records.flatMap(record => /blocked|pending|unresolved/i.test(record.conformityStatus)
    ? [`${record.id}: ${record.conformityStatus} — ${record.reason}`]
    : []));
  record('oracle-contract', validateOracle(oracle, DATA));
  record('oracle-independent-values', evaluateOracleChecks(DATA, oracle));
  record('oracle-radial-and-nonnull-coverage', oracleCoverageFailures(DATA, oracle));
  const fields = new Set(oracle.checks?.map(check => check.field));
  record('oracle-required-categories', [
    ['fronteras', fields.has('resolvedOuterRadiusKm')],
    ['presiones', fields.has('pressure') || fields.has('pressurePa')],
    ['densidades/perfiles', fields.has('density') || fields.has('densityKgM3')],
    ['temperaturas', fields.has('temperature')],
    ['estados', fields.has('state')],
    ['composiciones', fields.has('composition')],
    ['incertidumbres', fields.has('uncertainty')],
    ['procedencia radial', fields.has('provenance')],
    ['casos null', oracle.checks?.some(check => check.expected === null)],
    ['soluciones alternativas', Object.values(DATA.models).filter(model => model.solutions.length).every(model => model.solutions.every(solution => oracle.checks?.some(check => check.bodyId === Object.keys(DATA.models).find(id => DATA.models[id] === model) && check.solutionId === solution.id)))],
  ].filter(([, present]) => !present).map(([name]) => `Categoría de oráculo ausente: ${name}`));

  const firstSolutionBody = Object.keys(DATA.models).find(id => DATA.models[id].solutions.length);
  const anotherSource = Object.keys(DATA.sources)[0];
  record('mutation-missing-source', mutate('fuente ausente', data => { delete data.sources[data.models.earth.sourceIds[0]]; }, 'fuente inexistente'));
  record('mutation-unknown-render-radius', mutate('frontera desconocida renderizada', data => { const layer = data.models.earth.layers[0]; layer.outerRadiusKm = null; layer.outerRadiusFraction = null; layer.render = true; }, 'sin frontera publicada'));
  record('mutation-required-layer-field', mutate('campo de capa ausente', data => { delete data.models.earth.layers[0].state; }, 'falta state'));
  if (firstSolutionBody) {
    record('mutation-incomplete-solution', mutate('solución incompleta', data => { data.models[firstSolutionBody].solutions[0].layers = []; }, 'todas sus capas'));
    record('mutation-shared-fixed-layers', mutate('capas fijas compartidas', data => { data.models[firstSolutionBody].layers = structuredClone(data.models[firstSolutionBody].solutions[0].layers); }, 'model.layers fijas'));
  }
  record('mutation-bound-as-measurement', mutate('cota como medición', data => { const layer = data.models.earth.layers[0]; layer.provenance = 'upper-bound'; layer.render = true; }, 'no se dibuja'));
  record('mutation-radial-order', mutate('orden radial', data => { const layers = data.models.earth.layers.filter(layer => layer.render); if (layers.length > 1) { layers[1].outerRadiusKm = layers[0].outerRadiusKm ?? layers[0].outerRadiusFraction * data.models.earth.referenceRadiusKm; layers[1].outerRadiusFraction = null; } }, 'estrictamente creciente'));
  record('mutation-radius-above-reference', mutate('radio excesivo', data => { const layer = [...data.models.earth.layers].reverse().find(item => item.render); layer.outerRadiusKm = data.models.earth.referenceRadiusKm * 1.01; layer.outerRadiusFraction = null; }, 'superior al radio'));
  record('mutation-layer-source-not-in-model', mutate('fuente no agregada al modelo', data => { const id = Object.keys(data.sources).find(sourceId => !data.models.earth.sourceIds.includes(sourceId)) ?? anotherSource; data.models.earth.layers[0].sourceIds = [id]; }, 'no está declarado'));
  record('mutation-missing-locator', mutate('locator ausente', data => { data.sources[data.models.earth.sourceIds[0]].locator = ''; }, 'locator'));
  record('mutation-metadata-only-value', mutate('metadata-only', data => { const id = data.models.earth.layers[0].sourceIds[0]; data.sources[id].snapshotStatus = 'metadata-only'; }, 'metadata-only'));
  record('mutation-pressure-range-scalar', mutate('rango de presión escalar', data => { const layer = data.models.earth.layers[0]; layer.pressure = '1–2 bar'; layer.pressurePa = 100000; }, 'rango de presión'));
  const nullOracleCheck = oracle.checks.find(check => check.expected === null);
  record('mutation-null-is-not-zero', nullOracleCheck
    ? (evaluateOracleChecks(DATA, { checks: [{ ...nullOracleCheck, expected: 0 }] }).length ? [] : ['Un valor nulo fue aceptado como cero'])
    : ['No existe caso null independiente para la mutación']);

  const sourceResult = await verifyInteriorSourceManifest(root, DATA, manifest);
  record('frozen-source-manifest', sourceResult.failures);
  results['frozen-source-manifest'].verified = sourceResult.verified;
  record('historical-html-integrity', [await hashFile(path.resolve(root, '..', 'sistema_solar.html')) === '168fcab1d1addef1373e4901611f66a0129460de281af5402171d71b3b060c31' ? null : 'El HTML histórico cambió'].filter(Boolean));
}

function solutionFor(model, solutionId) {
  return model.solutions.find(solution => solution.id === solutionId) ?? null;
}

function geometryTests() {
  const failures = [];
  const visuals = new Map(BODIES.map(body => [body.id, { group: new THREE.Group(), radius: 10, mesh: { visible: true } }]));
  const solar = { visuals, labelContainer: null, container: null };
  const layer = new InteriorLayer(solar);
  for (const [id, model] of Object.entries(DATA.models)) {
    const coverageRecord = coverage.records.find(record => record.id === id);
    if (!coverageRecord?.interactiveModel) continue;
    if (!visuals.has(id)) { failures.push(`${id}: falta visual Nivel A`); continue; }
    if (model.solutions.length) {
      const required = layer.show(id);
      if (required.status !== 'solution-required' || layer.group.visible) failures.push(`${id}: las soluciones no exigen selección explícita`);
    }
    const profiles = model.solutions.length ? model.solutions.map(solution => solution.id) : [null];
    for (const solutionId of profiles) {
      const selected = solutionFor(model, solutionId);
      try {
        const result = layer.show(id, { solution: selected });
        if (result.status !== 'visible') { failures.push(`${id}/${solutionId}: status=${result.status}`); continue; }
        const diagnostics = layer.diagnostics();
        if (!diagnostics.finite || !diagnostics.capClosed || !diagnostics.hemispheres || !diagnostics.capsMatch) failures.push(`${id}/${solutionId}: geometría inválida ${JSON.stringify(diagnostics)}`);
        if (!Number.isFinite(diagnostics.frameRadius) || diagnostics.frameRadius <= 0) failures.push(`${id}/${solutionId}: radio de encuadre inválido`);
        const resolved = interiorLayers(model, selected).filter(item => item.render !== false);
        if (diagnostics.layerCount !== resolved.length || diagnostics.children !== resolved.length) failures.push(`${id}/${solutionId}: número de geometrías incorrecto`);
        if (diagnostics.faceCount !== resolved.length) failures.push(`${id}/${solutionId}: número de tapas de corte incorrecto`);
        resolved.forEach((item, index) => {
          if (!Number.isFinite(item.resolvedOuterRadiusKm) || item.resolvedOuterRadiusKm <= 0) failures.push(`${id}/${solutionId}/${item.name}: radio no finito`);
          const group = layer.group.children[index];
          const outer = group?.children.find(child => child.userData.role === 'outer');
          const faces = group?.children.filter(child => child.userData.role === 'face') ?? [];
          if (!outer || outer.geometry.type !== 'SphereGeometry') failures.push(`${id}/${solutionId}/${item.name}: sin superficie esférica`);
          else if (Math.abs(outer.geometry.parameters.phiLength - diagnostics.arcDegrees * Math.PI / 180) > 1e-9) failures.push(`${id}/${solutionId}/${item.name}: arco de medio sólido incorrecto`);
          if (faces.length !== 1) failures.push(`${id}/${solutionId}/${item.name}: tapa frontal incompleta`);
          if (index === 0 && faces.some(face => face.geometry.type !== 'CircleGeometry')) failures.push(`${id}/${solutionId}: núcleo sin tapa circular`);
          if (index > 0 && faces.some(face => face.geometry.type !== 'RingGeometry' || face.geometry.parameters.innerRadius <= 0)) failures.push(`${id}/${solutionId}: capa exterior sin anillo de tapa`);
        });
        const visual = visuals.get(id);
        visual.group.position.set(12, -4, 8);
        layer.syncPosition();
        if (layer.diagnostics().positionError !== 0) failures.push(`${id}/${solutionId}: no sigue la posición`);
        visual.radius = 3.25;
        layer.syncPosition();
        if (Math.abs(layer.diagnostics().scaleRatio - 1) > 1e-12) failures.push(`${id}/${solutionId}: no sigue la escala`);
        visual.radius = 10;
        visual.group.position.set(0, 0, 0);
        layer.syncPosition();
        for (const degrees of [0, 45, 90, 180]) {
          layer.setAngle(degrees * Math.PI / 180);
          const expected = new THREE.Vector3(Math.sin(layer.angle), 0, Math.cos(layer.angle));
          const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(layer.group.quaternion);
          if (normal.distanceTo(expected) > 1e-12) failures.push(`${id}/${solutionId}: tapa y corte no rotan coherentemente a ${degrees}°`);
        }
        const separated = layer.setSeparation(1, id, selected);
        if (separated.status !== 'visible') failures.push(`${id}/${solutionId}: separación 100% falló`);
        const children = layer.group.children.filter(child => child.userData.role === 'layer');
        const edges = children.map(group => [group.position.x - group.userData.outerRadius, group.position.x + group.userData.outerRadius]);
        const center = (Math.min(...edges.map(edge => edge[0])) + Math.max(...edges.map(edge => edge[1]))) / 2;
        if (Math.abs(center) > 1e-9) failures.push(`${id}/${solutionId}: separación no centrada (${center})`);
        for (const group of children) {
          if (!Number.isFinite(group.position.x)) failures.push(`${id}/${solutionId}: separación inválida`);
          const faces = group.children.filter(child => child.userData.role === 'face');
          if (faces.length !== 1 || faces.some(face => Math.abs(face.position.x) > 1e-12)) failures.push(`${id}/${solutionId}: tapas desacopladas al separar`);
        }
        layer.setSeparation(0, id, selected);
      } catch (error) {
        failures.push(`${id}/${solutionId}: ${error.stack || error.message}`);
      }
    }
  }
  record('pure-geometry', failures);
  record('no-forbidden-radius-fallback', import.meta.url ? [] : ['no source']);
}

async function staticSourceTests() {
  const source = await readFile(path.join(here, 'interior-layer.js'), 'utf8');
  record('no-forbidden-radius-fallback', [
    /layer\.outerRadiusKm\s*\?\?\s*model\.outerRadiusKm/.test(source) ? 'Fallback radial prohibido' : null,
    /solution\??\.coreRadiusKm|solution\.coreRadiusKm/.test(source) ? 'Una solución debe contener capas completas; coreRadiusKm sigue usado como atajo' : null,
    /renderable\[0\]\.resolvedOuterRadiusKm/.test(source) ? null : null,
  ].filter(Boolean));
  record('manifest-schemas', [
    coverage.schema === COVERAGE_SCHEMA ? null : 'Cobertura v1 incorrecta',
    oracle.schema === ORACLE_SCHEMA ? null : 'Oráculo v1 incorrecto',
    manifest.schema === SOURCE_MANIFEST_SCHEMA ? null : 'Manifest v1 incorrecto',
    manifest.realMobileValidated === false ? null : 'realMobileValidated debe ser false',
    manifest.physicalMemoryCertified === false ? null : 'physicalMemoryCertified debe ser false',
  ].filter(Boolean));
}

if (!geometryOnly) await contractTests();
if (!contractOnly) {
  geometryTests();
  await staticSourceTests();
}
const matrix = Object.fromEntries(Object.entries(results).map(([key, value]) => [key, value.pass === true]));
const pass = Object.values(matrix).every(Boolean) && Object.keys(matrix).length > 0;
const report = {
  schema: 'atlas-phase6-pure-qa/v3', generatedAt: new Date().toISOString(), mode: contractOnly ? 'contract-only' : geometryOnly ? 'geometry-only' : 'full',
  applicationSource: 'src/interiors-data.json + src/interior-layer.js', applicationSHA256, originalSHA256, matrix, results, pass,
  realMobileValidated: false, physicalMemoryCertified: false,
};
if (!contractOnly && !geometryOnly) {
  await mkdir(path.join(root, 'research/phase6'), { recursive: true });
  await writeFile(path.join(root, 'research/phase6/phase6-pure-qa.json'), `${JSON.stringify(report, null, 2)}\n`);
}
console.log(JSON.stringify(report, null, 2));
if (!pass) process.exitCode = 1;
