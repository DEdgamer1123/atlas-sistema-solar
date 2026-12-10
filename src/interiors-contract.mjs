import { ATLAS_BODIES } from './data.js';

export const INTERIORS_SCHEMA = 'atlas-interiors-v2';
export const COVERAGE_SCHEMA = 'atlas-interior-coverage-v1';
export const ORACLE_SCHEMA = 'atlas-interiors-scientific-oracles-v1';
export const SOURCE_MANIFEST_SCHEMA = 'atlas-interiors-source-manifest-v1';

export const LEVEL_A_BODY_IDS = Object.freeze([
  'sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune',
  'ceres', 'pluto', 'haumea', 'makemake', 'eris', 'moon', 'io', 'europa', 'ganymede',
  'callisto', 'titan', 'triton',
]);

export const EXPECTED_INTERACTIVE_BODY_IDS = Object.freeze([
  'sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune',
  'pluto', 'moon', 'io', 'europa', 'ganymede', 'callisto', 'titan', 'triton',
]);

export const LEVEL_A_NAMES = Object.freeze({
  sun: 'Sol', mercury: 'Mercurio', venus: 'Venus', earth: 'Tierra', mars: 'Marte',
  jupiter: 'Júpiter', saturn: 'Saturno', uranus: 'Urano', neptune: 'Neptuno', ceres: 'Ceres',
  pluto: 'Plutón', haumea: 'Haumea', makemake: 'Makemake', eris: 'Eris', moon: 'Luna',
  io: 'Ío', europa: 'Europa', ganymede: 'Ganimedes', callisto: 'Calisto', titan: 'Titán', triton: 'Tritón',
});

const VISUAL_BODY_IDS = new Set(ATLAS_BODIES.map(body => body.id));

export const SOURCE_TYPES = new Set(['official', 'peer-reviewed', 'reference-model', 'preprint']);
export const SNAPSHOT_STATUSES = new Set(['full-document', 'official-page', 'metadata-only', 'unavailable']);
export const PROVENANCES = new Set(['published', 'measured', 'derived', 'approximate', 'upper-bound', 'lower-bound', 'range', 'range-endpoint']);
export const REQUIRED_SOURCE_FIELDS = Object.freeze([
  'title', 'authors', 'year', 'publisher', 'type', 'url', 'doi', 'locator', 'consultedAt',
  'version', 'license', 'licenseNote', 'snapshot', 'snapshotSHA256', 'snapshotStatus',
]);
export const REQUIRED_MODEL_FIELDS = Object.freeze([
  'status', 'warning', 'referenceRadiusKm', 'outerRadiusKm', 'globalMeanDensityKgM3', 'sourceIds', 'solutions', 'layers',
]);
export const REQUIRED_LAYER_FIELDS = Object.freeze([
  'name', 'outerRadiusKm', 'outerRadiusFraction', 'state', 'composition', 'density', 'densityKgM3',
  'pressure', 'pressurePa', 'temperature', 'uncertainty', 'provenance', 'formula', 'sourceIds', 'render',
]);

const own = (record, key) => Object.prototype.hasOwnProperty.call(record ?? {}, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length > 0;
const nullableText = value => value === null || typeof value === 'string';
const finitePositive = value => Number.isFinite(value) && value > 0;
const finiteNonNegative = value => Number.isFinite(value) && value >= 0;
const sha256 = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const uniqueStrings = value => Array.isArray(value) && value.length > 0 && value.every(text) && new Set(value).size === value.length;
const pathLabel = (bodyId, solutionId, index) => `${bodyId}${solutionId ? `/${solutionId}` : ''}/layers[${index}]`;

function validateSource(sourceId, source, failures) {
  const at = `sources.${sourceId}`;
  if (!object(source)) { failures.push(`${at}: debe ser un objeto`); return; }
  for (const field of REQUIRED_SOURCE_FIELDS) if (!own(source, field)) failures.push(`${at}: falta ${field}`);
  for (const field of ['title', 'authors', 'publisher', 'url', 'locator', 'consultedAt', 'licenseNote']) {
    if (own(source, field) && !text(source[field])) failures.push(`${at}.${field}: texto obligatorio`);
  }
  if (!Number.isInteger(source.year) || source.year < 1500 || source.year > 2100) failures.push(`${at}.year: año inválido`);
  if (!SOURCE_TYPES.has(source.type)) failures.push(`${at}.type: tipo inválido`);
  if (own(source, 'url') && !/^https?:\/\//.test(source.url)) failures.push(`${at}.url: debe ser HTTP(S)`);
  if (own(source, 'consultedAt') && !/^\d{4}-\d{2}-\d{2}$/.test(source.consultedAt)) failures.push(`${at}.consultedAt: usar YYYY-MM-DD`);
  for (const field of ['doi', 'version', 'license', 'snapshot']) if (own(source, field) && !nullableText(source[field])) failures.push(`${at}.${field}: string o null`);
  if (own(source, 'snapshotSHA256') && source.snapshotSHA256 !== null && !sha256(source.snapshotSHA256)) failures.push(`${at}.snapshotSHA256: SHA-256 inválido`);
  if (!SNAPSHOT_STATUSES.has(source.snapshotStatus)) failures.push(`${at}.snapshotStatus: estado inválido`);
  if (['full-document', 'official-page'].includes(source.snapshotStatus)) {
    if (!text(source.snapshot)) failures.push(`${at}: snapshot verificable sin ruta`);
    if (!sha256(source.snapshotSHA256)) failures.push(`${at}: snapshot verificable sin SHA-256`);
  }
}

function validateSourceIds(ids, modelIds, sources, at, failures) {
  if (!uniqueStrings(ids)) { failures.push(`${at}: se exige una lista no vacía de sourceIds únicos`); return; }
  for (const sourceId of ids) {
    if (!own(sources, sourceId)) failures.push(`${at}: fuente inexistente ${sourceId}`);
    if (!modelIds.includes(sourceId)) failures.push(`${at}: ${sourceId} no está declarado en model.sourceIds`);
  }
}

function layerHasPublishedValue(layer) {
  return ['outerRadiusKm', 'outerRadiusFraction', 'state', 'composition', 'density', 'densityKgM3', 'pressure', 'pressurePa', 'temperature']
    .some(field => layer[field] !== null && layer[field] !== undefined);
}

function validateLayer(layer, context, failures) {
  const { bodyId, solutionId = null, index, model, sources } = context;
  const at = pathLabel(bodyId, solutionId, index);
  if (!object(layer)) { failures.push(`${at}: debe ser un objeto`); return; }
  for (const field of REQUIRED_LAYER_FIELDS) if (!own(layer, field)) failures.push(`${at}: falta ${field}; null debe ser explícito`);
  if (!text(layer.name)) failures.push(`${at}.name: texto obligatorio`);
  for (const field of ['state', 'composition', 'density', 'pressure', 'temperature', 'uncertainty', 'formula']) {
    if (own(layer, field) && !nullableText(layer[field])) failures.push(`${at}.${field}: string o null`);
  }
  if (own(layer, 'uncertainty') && layer.uncertainty === '') failures.push(`${at}.uncertainty: no se admite vacío`);
  if (layer.outerRadiusKm !== null && !finitePositive(layer.outerRadiusKm)) failures.push(`${at}.outerRadiusKm: positivo o null`);
  if (layer.outerRadiusFraction !== null && !finitePositive(layer.outerRadiusFraction)) failures.push(`${at}.outerRadiusFraction: positiva o null`);
  if (layer.outerRadiusKm !== null && layer.outerRadiusFraction !== null) failures.push(`${at}: frontera ambigua; use km o fracción, no ambos`);
  if (layer.densityKgM3 !== null && !finitePositive(layer.densityKgM3)) failures.push(`${at}.densityKgM3: positivo o null; null no es cero`);
  if (layer.pressurePa !== null && !finiteNonNegative(layer.pressurePa)) failures.push(`${at}.pressurePa: no negativo o null`);
  if (layer.pressurePa !== null && !text(layer.pressure)) failures.push(`${at}: pressurePa exige pressure textual con unidad y locator`);
  if (text(layer.pressure) && /(?:\d\s*(?:–|—|\.\.)\s*\d|\brango\b)/i.test(layer.pressure) && layer.pressurePa !== null) {
    failures.push(`${at}: un rango de presión no puede convertirse en pressurePa único`);
  }
  if (!PROVENANCES.has(layer.provenance)) failures.push(`${at}.provenance: valor inválido`);
  if (typeof layer.render !== 'boolean') failures.push(`${at}.render: boolean obligatorio`);
  validateSourceIds(layer.sourceIds, model.sourceIds, sources, `${at}.sourceIds`, failures);
  if (layer.render) {
    if (layer.outerRadiusKm === null && layer.outerRadiusFraction === null) failures.push(`${at}: capa renderizable sin frontera publicada`);
    if (['upper-bound', 'lower-bound', 'range'].includes(layer.provenance)) failures.push(`${at}: una cota/rango no se dibuja como esfera medida`);
    if (layer.provenance === 'range-endpoint' && !solutionId) failures.push(`${at}: un extremo de rango solo puede pertenecer a una solución completa`);
  }
  if (layer.provenance === 'derived' && !text(layer.formula) && layer.outerRadiusFraction === null) failures.push(`${at}: valor derivado sin fórmula`);
  if (layerHasPublishedValue(layer)) {
    for (const sourceId of layer.sourceIds ?? []) {
      const source = sources[sourceId];
      if (source && ['metadata-only', 'unavailable'].includes(source.snapshotStatus)) failures.push(`${at}: valor científico depende de ${sourceId} (${source.snapshotStatus})`);
      if (source && !text(source.locator)) failures.push(`${at}: valor no nulo sin locator en ${sourceId}`);
    }
  }
}

function resolvedRadiusForValidation(layer, referenceRadiusKm) {
  if (finitePositive(layer.outerRadiusKm)) return layer.outerRadiusKm;
  if (finitePositive(layer.outerRadiusFraction)) return layer.outerRadiusFraction * referenceRadiusKm;
  return null;
}

function validateRadialProfile(layers, context, failures) {
  let previous = 0;
  let renderable = 0;
  for (let index = 0; index < layers.length; index++) {
    const layer = layers[index];
    if (!object(layer) || !layer.render) continue;
    renderable++;
    const radius = resolvedRadiusForValidation(layer, context.model.referenceRadiusKm);
    if (!finitePositive(radius)) continue;
    if (radius <= previous) failures.push(`${pathLabel(context.bodyId, context.solutionId, index)}: orden radial no estrictamente creciente`);
    if (radius > context.model.referenceRadiusKm * (1 + 1e-12)) failures.push(`${pathLabel(context.bodyId, context.solutionId, index)}: frontera superior al radio de referencia`);
    previous = radius;
  }
  if (!renderable) failures.push(`${context.bodyId}${context.solutionId ? `/${context.solutionId}` : ''}: ninguna capa renderizable; debe registrarse como modelo agrupado/cualitativo`);
}

function validateSolution(solution, model, bodyId, sources, failures) {
  const at = `${bodyId}/solutions`;
  if (!object(solution)) { failures.push(`${at}: solución inválida`); return; }
  if (!text(solution.id) || !text(solution.label)) failures.push(`${at}: id y label obligatorios`);
  validateSourceIds(solution.sourceIds, model.sourceIds, sources, `${bodyId}/${solution.id}.sourceIds`, failures);
  if (!Array.isArray(solution.layers) || solution.layers.length === 0) {
    failures.push(`${bodyId}/${solution.id}: una solución debe contener todas sus capas`);
    return;
  }
  for (const field of ['selected', 'default', 'preselected']) if (solution[field] === true) failures.push(`${bodyId}/${solution.id}: solución preseleccionada prohibida`);
  solution.layers.forEach((layer, index) => validateLayer(layer, { bodyId, solutionId: solution.id, index, model, sources }, failures));
  validateRadialProfile(solution.layers, { bodyId, solutionId: solution.id, model }, failures);
}

export function validateInteriorsData(data) {
  const failures = [];
  if (!object(data)) return ['El documento debe ser un objeto'];
  if (data.schema !== INTERIORS_SCHEMA) failures.push(`schema debe ser ${INTERIORS_SCHEMA}`);
  if (!object(data.sources)) failures.push('Falta el registro global sources');
  if (!object(data.models)) failures.push('Falta models');
  const sources = data.sources ?? {};
  for (const [sourceId, source] of Object.entries(sources)) validateSource(sourceId, source, failures);
  for (const [bodyId, model] of Object.entries(data.models ?? {})) {
    if (!object(model)) { failures.push(`${bodyId}: modelo inválido`); continue; }
    for (const field of REQUIRED_MODEL_FIELDS) if (!own(model, field)) failures.push(`${bodyId}: falta ${field}`);
    if (!text(model.status) || !text(model.warning)) failures.push(`${bodyId}: status/warning obligatorios`);
    if (!finitePositive(model.referenceRadiusKm)) failures.push(`${bodyId}: referenceRadiusKm positivo obligatorio`);
    if (model.outerRadiusKm !== null && !finitePositive(model.outerRadiusKm)) failures.push(`${bodyId}.outerRadiusKm: positivo o null`);
    if (model.globalMeanDensityKgM3 !== null && !finitePositive(model.globalMeanDensityKgM3)) failures.push(`${bodyId}.globalMeanDensityKgM3: positivo o null`);
    if (!uniqueStrings(model.sourceIds)) failures.push(`${bodyId}.sourceIds: lista no vacía de fuentes únicas`);
    for (const sourceId of model.sourceIds ?? []) if (!own(sources, sourceId)) failures.push(`${bodyId}: fuente inexistente ${sourceId}`);
    if (model.globalMeanDensityKgM3 !== null) {
      for (const sourceId of model.sourceIds ?? []) if (['metadata-only', 'unavailable'].includes(sources[sourceId]?.snapshotStatus)) failures.push(`${bodyId}: densidad global depende de fuente no verificable ${sourceId}`);
    }
    if (!Array.isArray(model.solutions)) failures.push(`${bodyId}.solutions: array obligatorio, vacío si no hay alternativas`);
    if (!Array.isArray(model.layers)) failures.push(`${bodyId}.layers: array obligatorio`);
    if (own(model, 'selectedSolution') || own(model, 'defaultSolution') || own(model, 'preselectedSolution')) failures.push(`${bodyId}: selección predefinida prohibida`);
    if (model.solutions?.length) {
      if (!Array.isArray(model.layers) || model.layers.length !== 0) failures.push(`${bodyId}: soluciones alternativas no pueden compartir model.layers fijas`);
      const ids = new Set();
      for (const solution of model.solutions) {
        if (ids.has(solution?.id)) failures.push(`${bodyId}/${solution?.id}: id duplicado`);
        ids.add(solution?.id);
        validateSolution(solution, model, bodyId, sources, failures);
      }
    } else if (Array.isArray(model.layers)) {
      if (!model.layers.length) failures.push(`${bodyId}: sin capas; la ausencia debe declararse en cobertura, no como modelo interactivo`);
      model.layers.forEach((layer, index) => validateLayer(layer, { bodyId, index, model, sources }, failures));
      validateRadialProfile(model.layers, { bodyId, model }, failures);
    }
  }
  return failures;
}

export function validateCoverage(coverage, data) {
  const failures = validateInteriorsData(data);
  if (!object(coverage) || coverage.schema !== COVERAGE_SCHEMA) failures.push(`Cobertura: schema debe ser ${COVERAGE_SCHEMA}`);
  const records = coverage?.records;
  if (!Array.isArray(records)) return [...failures, 'Cobertura: records debe ser array'];
  if (records.length !== LEVEL_A_BODY_IDS.length) failures.push(`Cobertura: deben existir exactamente ${LEVEL_A_BODY_IDS.length} registros`);
  const ids = records.map(record => record?.id);
  for (const id of LEVEL_A_BODY_IDS) if (!ids.includes(id)) failures.push(`Cobertura: falta ${id}`);
  if (new Set(ids).size !== ids.length) failures.push('Cobertura: ids duplicados');
  for (const [index, record] of records.entries()) {
    const at = `coverage.records[${index}]`;
    if (!object(record)) { failures.push(`${at}: inválido`); continue; }
    for (const field of ['id', 'name', 'canonicalId', 'interactiveModel', 'groupedModel', 'publishedAbsence', 'conformityStatus', 'sourceIds', 'reason', 'representation', 'layersButton', 'noModelText']) {
      if (!own(record, field)) failures.push(`${at}: falta ${field}`);
    }
    if (!LEVEL_A_BODY_IDS.includes(record.id)) failures.push(`${at}: id fuera de Nivel A`);
    if (record.name !== LEVEL_A_NAMES[record.id]) failures.push(`${at}: nombre Nivel A incorrecto`);
    if (!text(record.canonicalId) || !text(record.conformityStatus) || !text(record.reason)) failures.push(`${at}: canonicalId/conformityStatus/reason obligatorios`);
    for (const field of ['interactiveModel', 'groupedModel', 'publishedAbsence']) if (typeof record[field] !== 'boolean') failures.push(`${at}.${field}: boolean obligatorio`);
    if (!uniqueStrings(record.sourceIds)) failures.push(`${at}.sourceIds: lista no vacía obligatoria`);
    for (const sourceId of record.sourceIds ?? []) if (!own(data.sources ?? {}, sourceId)) failures.push(`${at}: fuente inexistente ${sourceId}`);
    if (!object(record.representation)) failures.push(`${at}.representation: objeto obligatorio`);
    for (const field of ['texture', 'mesh', 'catalogPoint']) if (typeof record.representation?.[field] !== 'boolean') failures.push(`${at}.representation.${field}: boolean obligatorio`);
    if (!object(record.layersButton) || typeof record.layersButton.show !== 'boolean' || !['open-model', 'explain-absence'].includes(record.layersButton.action)) failures.push(`${at}.layersButton: show/action inválidos`);
    if (record.layersButton?.show !== true) failures.push(`${at}: el botón Capas debe aparecer y explicar modelo o ausencia`);
    if (record.interactiveModel) {
      if (!VISUAL_BODY_IDS.has(record.id)) failures.push(`${at}: modelo interactivo sin visual 3D en ATLAS_BODIES`);
      if (record.representation.mesh !== true) failures.push(`${at}: modelo interactivo sin malla 3D declarada`);
      if (!own(data.models ?? {}, record.id)) failures.push(`${at}: modelo interactivo inexistente en datos`);
      if (record.publishedAbsence) failures.push(`${at}: no puede ser interactivo y ausencia publicada a la vez`);
      if (record.layersButton?.action !== 'open-model') failures.push(`${at}: acción debe abrir el modelo`);
      if (record.noModelText !== null) failures.push(`${at}: noModelText debe ser null cuando hay modelo interactivo`);
    } else {
      if (!text(record.noModelText)) failures.push(`${at}: texto exacto de ausencia/no interactividad obligatorio`);
      if (record.layersButton?.action !== 'explain-absence') failures.push(`${at}: el botón debe explicar la ausencia o falta de perfil completo`);
    }
  }
  return failures;
}

export function validateOracle(oracle, data) {
  const failures = [];
  if (!object(oracle) || oracle.schema !== ORACLE_SCHEMA) failures.push(`Oráculo: schema debe ser ${ORACLE_SCHEMA}`);
  if (!Array.isArray(oracle?.checks) || !oracle.checks.length) return [...failures, 'Oráculo: checks no vacío obligatorio'];
  const ids = new Set();
  for (const [index, check] of oracle.checks.entries()) {
    const at = `oracle.checks[${index}]`;
    if (!object(check)) { failures.push(`${at}: inválido`); continue; }
    for (const field of ['id', 'bodyId', 'solutionId', 'layerIndex', 'field', 'expected', 'sourceId', 'locator', 'tolerance']) if (!own(check, field)) failures.push(`${at}: falta ${field}`);
    if (!text(check.id) || ids.has(check.id)) failures.push(`${at}: id ausente/duplicado`);
    ids.add(check.id);
    if (!own(data.models ?? {}, check.bodyId)) failures.push(`${at}: cuerpo inexistente`);
    if (!Number.isInteger(check.layerIndex) || check.layerIndex < 0) failures.push(`${at}: layerIndex inválido`);
    if (!text(check.field)) failures.push(`${at}: field obligatorio`);
    if (!own(data.sources ?? {}, check.sourceId)) failures.push(`${at}: fuente inexistente ${check.sourceId}`);
    if (!text(check.locator)) failures.push(`${at}: locator obligatorio`);
    if (check.sourceId && check.locator && data.sources?.[check.sourceId] && check.locator !== data.sources[check.sourceId].locator) {
      // Un documento puede tener varios locators; el oráculo debe afinar, nunca quedar genérico.
      if (!text(data.sources[check.sourceId].locator)) failures.push(`${at}: locator de fuente vacío`);
    }
    if (!(check.tolerance === null || object(check.tolerance))) failures.push(`${at}: tolerance debe ser null u objeto`);
    for (const key of ['absolute', 'relative']) if (check.tolerance?.[key] !== undefined && !finiteNonNegative(check.tolerance[key])) failures.push(`${at}.tolerance.${key}: inválida`);
    if (['metadata-only', 'unavailable'].includes(data.sources?.[check.sourceId]?.snapshotStatus)) failures.push(`${at}: oráculo científico apoyado en fuente no verificable`);
  }
  return failures;
}

export function coverageSummary(coverage) {
  const records = coverage?.records ?? [];
  return {
    records: records.length,
    interactiveModels: records.filter(record => record.interactiveModel).length,
    groupedModels: records.filter(record => record.groupedModel).length,
    publishedAbsences: records.filter(record => record.publishedAbsence).length,
    noInteractiveModels: records.filter(record => !record.interactiveModel).map(record => record.id),
  };
}
