import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { BODIES } from './data.js';
import { planetState, moonState, J2000 } from './astro.js';
import { smallBodyState } from './small-body.js';
import MASSES from './gravity-masses.json' with { type: 'json' };
import { buildBarnesHutTree, validateBarnesHut, BARNES_HUT_THETA } from './gravity-field.js';

const bodies = BODIES.map(body => {
  const state = body.id === 'sun' ? { position: [0, 0, 0] } : body.kind === 'moon' ? moonState(body, J2000, 0) : planetState(body, J2000, true);
  return { id: `atlas:${body.id}`, position: state.position, gm: body.gmAU, softening: Math.max(body.radiusKm / 149597870.7, 1e-9), gmStatus: 'measured' };
});
for (const item of MASSES.records) bodies.push({ id: item.canonicalId, position: smallBodyState(item.record, J2000).position, gm: item.gmAU, softening: 1e-9, gmStatus: item.gmStatus });
assert.equal(bodies.length, 35);
const tree = buildBarnesHutTree(bodies);
const validation = validateBarnesHut(tree, { theta: BARNES_HUT_THETA, count: 10000 });
const evidence = {
  ...validation,
  generatedAt: new Date().toISOString(),
  predeclared: { theta: 0.5, samples: 10000, potentialP99Max: 0.01, potentialMaxMax: 0.05, forceP99Max: 0.01 },
  massCounts: { levelA: 17, sbdbPublished: MASSES.records.length, measured: bodies.length, estimated: 0, unknown: MASSES.counts.unknown },
  nodes: tree.nodes.length,
  note: 'Validación numérica contra suma directa con posiciones J2000 derivadas de fuentes congeladas; no es una medida de exactitud física del modelo N-cuerpos.',
};
await writeFile(new URL('../data/phase2b/phase3-barnes-hut-v1.json', import.meta.url), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify(evidence, null, 2));
assert.equal(validation.pass, true, JSON.stringify(validation));
