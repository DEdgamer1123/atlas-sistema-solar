import assert from 'node:assert/strict';
import { BODIES, BODY_BY_ID, DYNAMIC_BODIES } from './data.js';
import { J2000, AU_KM, GM_SUN_AU, solveKepler, planetState, moonState, referenceBasis, makeNbodyState, verletStep, elementsFromState } from './astro.js';

for (let i = 0; i < 100; i++) {
  const M = (i / 100) * Math.PI * 2 - Math.PI;
  const e = i / 120;
  const E = solveKepler(M, e);
  const residual = Math.abs((E - e * Math.sin(E)) - M);
  assert(residual < 1e-10, `Kepler residual ${residual}`);
}

const earth0 = planetState(BODY_BY_ID.earth, J2000);
const earth1 = planetState(BODY_BY_ID.earth, J2000 + 365.25);
assert(Math.abs(Math.hypot(...earth0.position) - 0.983) < 0.002);
assert(Math.hypot(...earth1.position.map((v, k) => v - earth0.position[k])) < 0.02);
const earthElements = elementsFromState(earth0.position, earth0.velocity, GM_SUN_AU);
assert(Math.abs(earthElements.a - BODY_BY_ID.earth.elements[0]) < 1e-10);
assert(Math.abs(earthElements.e - BODY_BY_ID.earth.elements[1]) < 1e-10);

for (const body of BODIES.filter(b => b.kind === 'moon')) {
  const state = moonState(body, J2000, BODY_BY_ID[body.parent].gmAU);
  const ratio = Math.hypot(...state.position) / (body.orbit.aKm / AU_KM);
  assert(ratio > 0.90 && ratio < 1.10, `${body.id}: radio inesperado ${ratio}`);
  const osculating = elementsFromState(state.position, state.velocity, BODY_BY_ID[body.parent].gmAU);
  assert(Math.abs(osculating.a * AU_KM - body.orbit.aKm) < 1e-6, `${body.id}: semieje osculador inconsistente`);
  assert(Math.abs(osculating.e - body.orbit.e) < 1e-10, `${body.id}: excentricidad osculadora inconsistente`);
  const basis = referenceBasis(body.orbit);
  if (basis) {
    for (const [a, b] of [['u', 'v'], ['u', 'n'], ['v', 'n']]) {
      const dot = basis[a].reduce((sum, x, k) => sum + x * basis[b][k], 0);
      assert(Math.abs(dot) < 1e-12, `${body.id}: base no ortogonal`);
    }
  }
}

const states = makeNbodyState(DYNAMIC_BODIES, J2000);
function energy(s) {
  let e = 0;
  for (const body of DYNAMIC_BODIES) e += 0.5 * body.gmAU * s.get(body.id).v.reduce((sum, v) => sum + v * v, 0);
  for (let i = 0; i < DYNAMIC_BODIES.length; i++) for (let j = i + 1; j < DYNAMIC_BODIES.length; j++) {
    const a = DYNAMIC_BODIES[i], b = DYNAMIC_BODIES[j];
    const r = Math.hypot(...s.get(a.id).r.map((v, k) => s.get(b.id).r[k] - v));
    e -= a.gmAU * b.gmAU / r;
  }
  return e;
}
const initialEnergy = energy(states);
for (let i = 0; i < 365 * 4; i++) verletStep(DYNAMIC_BODIES, states, 0.25);
const drift = Math.abs((energy(states) - initialEnergy) / initialEnergy);
assert(drift < 1e-5, `Deriva energética ${drift}`);
assert(DYNAMIC_BODIES.every(b => states.get(b.id).r.every(Number.isFinite)));
console.log(JSON.stringify({ kepler: '100/100', osculatingElements: '8/8', earthJ2000_AU: Math.hypot(...earth0.position), earthAnnualReturn_AU: Math.hypot(...earth1.position.map((v, k) => v - earth0.position[k])), moons: 7, nbodyEnergyDrift1Year: drift }, null, 2));
