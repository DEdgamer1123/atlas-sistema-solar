import COVERAGE from '../data/phase6/interior-coverage-v1.json' with { type: 'json' };
import DATA from './interiors-data.json' with { type: 'json' };

export const INTERIOR_COVERAGE = COVERAGE;
export const GENERIC_NO_INTERIOR_TEXT = 'Sin modelo publicado en este snapshot; no se infiere estructura ni composición interna.';

export function interiorCoverageFor(idOrCanonical) {
  if (!idOrCanonical) return null;
  return COVERAGE.records.find(record => record.id === idOrCanonical || record.canonicalId === idOrCanonical) ?? null;
}

export function interiorSourcesFor(record) {
  return (record?.sourceIds ?? []).map(sourceId => {
    const source = DATA.sources[sourceId];
    if (!source) throw new Error(`Cobertura ${record?.id ?? 'desconocida'}: fuente desconocida ${sourceId}`);
    return { id: sourceId, ...source };
  });
}

export function noInteriorTextFor(idOrCanonical) {
  return interiorCoverageFor(idOrCanonical)?.noModelText ?? GENERIC_NO_INTERIOR_TEXT;
}
