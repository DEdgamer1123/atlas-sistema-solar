const finitePositive = value => Number.isFinite(value) && value > 0;

function profileLayers(data, check) {
  const model = data.models?.[check.bodyId];
  if (!model) return null;
  if (check.solutionId !== null) {
    const solution = model.solutions?.find(item => item.id === check.solutionId);
    return solution?.layers ?? null;
  }
  return model.layers ?? null;
}

function actualValue(data, check) {
  const model = data.models?.[check.bodyId];
  const layers = profileLayers(data, check);
  const layer = layers?.[check.layerIndex];
  if (!model || !layer) return { exists: false, value: undefined, layer: null };
  if (check.field === 'resolvedOuterRadiusKm') {
    if (finitePositive(layer.outerRadiusKm)) return { exists: true, value: layer.outerRadiusKm, layer };
    if (finitePositive(layer.outerRadiusFraction) && finitePositive(model.referenceRadiusKm)) {
      return { exists: true, value: layer.outerRadiusFraction * model.referenceRadiusKm, layer };
    }
    return { exists: true, value: null, layer };
  }
  return { exists: Object.prototype.hasOwnProperty.call(layer, check.field), value: layer[check.field], layer };
}

/** Compara datos con transcripciones externas; nunca llama a interiorModel(). */
export function evaluateOracleChecks(data, oracle) {
  const failures = [];
  for (const check of oracle.checks ?? []) {
    const actual = actualValue(data, check);
    const at = `${check.id} (${check.bodyId}${check.solutionId ? `/${check.solutionId}` : ''}/layers[${check.layerIndex}].${check.field})`;
    if (!actual.exists) { failures.push(`${at}: campo ausente`); continue; }
    if (!actual.layer.sourceIds?.includes(check.sourceId)) failures.push(`${at}: la capa no enlaza la fuente del oráculo ${check.sourceId}`);
    if (typeof check.expected === 'number') {
      if (typeof actual.value !== 'number' || !Number.isFinite(actual.value)) { failures.push(`${at}: esperado número ${check.expected}, obtenido ${actual.value}`); continue; }
      const absolute = check.tolerance?.absolute ?? 0;
      const relative = check.tolerance?.relative ?? 0;
      const difference = Math.abs(actual.value - check.expected);
      if (difference > Math.max(absolute, relative * Math.abs(check.expected))) failures.push(`${at}: esperado ${check.expected} ± max(${absolute}, ${relative}·|valor|), obtenido ${actual.value}`);
    } else if (actual.value !== check.expected) failures.push(`${at}: esperado ${JSON.stringify(check.expected)}, obtenido ${JSON.stringify(actual.value)}`);
  }
  return failures;
}

export function oracleFieldKey(bodyId, solutionId, layerIndex, field) {
  return `${bodyId}\0${solutionId ?? ''}\0${layerIndex}\0${field}`;
}

/** Exige contraste externo de todas las fronteras y de cada valor científico no nulo. */
export function oracleCoverageFailures(data, oracle) {
  const fields = ['outerRadiusKm', 'outerRadiusFraction', 'densityKgM3', 'pressurePa'];
  const keys = new Set((oracle.checks ?? []).map(check => oracleFieldKey(check.bodyId, check.solutionId, check.layerIndex, check.field)));
  const failures = [];
  for (const [bodyId, model] of Object.entries(data.models ?? {})) {
    const profiles = model.solutions?.length
      ? model.solutions.map(solution => ({ solutionId: solution.id, layers: solution.layers }))
      : [{ solutionId: null, layers: model.layers }];
    for (const profile of profiles) for (const [layerIndex, layer] of profile.layers.entries()) {
      for (const field of fields) {
        if (!Object.prototype.hasOwnProperty.call(layer, field) || layer[field] === null) continue;
        const key = oracleFieldKey(bodyId, profile.solutionId, layerIndex, field);
        if (!keys.has(key)) failures.push(`Oráculo incompleto: ${bodyId}${profile.solutionId ? `/${profile.solutionId}` : ''}/layers[${layerIndex}].${field}`);
      }
      const resolvedKey = oracleFieldKey(bodyId, profile.solutionId, layerIndex, 'resolvedOuterRadiusKm');
      if (!keys.has(resolvedKey)) failures.push(`Oráculo incompleto: ${bodyId}${profile.solutionId ? `/${profile.solutionId}` : ''}/layers[${layerIndex}].resolvedOuterRadiusKm`);
    }
  }
  return failures;
}
