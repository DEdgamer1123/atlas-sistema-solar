import assert from 'node:assert/strict';
import { GM_SUN_AU, J2000, elementsFromState } from './astro.js';
import { solveElliptic, solveHyperbolic, solveParabolic, smallBodyElementsFromSBDB, smallBodyState } from './small-body.js';

let solverCases = 0;
let maxEllipticResidual = 0;
for (const e of [0, 0.1, 0.8, 0.99, 0.999999, 0.999999999]) {
  for (const M of [-20, -Math.PI, -1e-8, 0, 1e-12, 1e-6, 0.1, 1, Math.PI, 20]) {
    const E = solveElliptic(M, e);
    const wrapped = ((M + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    const residual = Math.abs((E - e * Math.sin(E)) - wrapped);
    maxEllipticResidual = Math.max(maxEllipticResidual, residual);
    assert(residual <= 1e-12, `Elipse e=${e}, M=${M}: ${residual}`);
    solverCases++;
  }
}

let maxHyperbolicResidual = 0;
for (const e of [1.000000001, 1.000001, 1.001, 1.1, 1.5, 2, 10, 100]) {
  for (const M of [-1e6, -100, -1, -0.1, -1e-6, -1e-12, 0, 1e-12, 1e-6, 0.1, 1, 100, 1e6]) {
    const H = solveHyperbolic(M, e);
    const scale = Math.abs(e * Math.sinh(H)) + Math.abs(H) + Math.abs(M);
    const residual = Math.abs(e * Math.sinh(H) - H - M) / Math.max(scale, Number.MIN_VALUE);
    maxHyperbolicResidual = Math.max(maxHyperbolicResidual, residual);
    assert(residual <= 1e-11, `Hipérbola e=${e}, M=${M}: ${residual}`);
    solverCases++;
  }
}

let maxParabolicResidual = 0;
for (const B of [-1e12, -1e4, -1, -1e-9, 0, 1e-9, 1, 1e4, 1e12]) {
  const D = solveParabolic(B);
  const residual = Math.abs(D + D ** 3 / 3 - B) / Math.max(1, Math.abs(B));
  maxParabolicResidual = Math.max(maxParabolicResidual, residual);
  assert(residual <= 2e-15, `Barker B=${B}: ${residual}`);
  solverCases++;
}

const base = { epoch: J2000, tp: J2000, i: 0, om: 0, w: 0 };
const ellipse = smallBodyState({ ...base, q: 0.8, e: 0.2, a: 1 }, J2000);
assert.equal(ellipse.branch, 'elliptic');
assert(Math.abs(ellipse.r - 0.8) < 1e-14);
const ellipseLater = smallBodyState({ ...base, q: 0.8, e: 0.2, a: 1 }, J2000 + 100);
const osculating = elementsFromState(ellipseLater.position, ellipseLater.velocity, GM_SUN_AU);
assert(Math.abs(osculating.a - 1) < 1e-10);
assert(Math.abs(osculating.e - 0.2) < 1e-10);

const hyperbola = smallBodyState({ ...base, q: 1.25, e: 1.5 }, J2000);
assert.equal(hyperbola.branch, 'hyperbolic');
assert(Math.abs(hyperbola.r - 1.25) < 1e-13);
const hyperbolicSpeed = Math.hypot(...hyperbola.velocity);
const hyperbolicEnergy = hyperbolicSpeed ** 2 / 2 - GM_SUN_AU / hyperbola.r;
assert(hyperbolicEnergy > 0);
const hyperbolaLater = smallBodyState({ ...base, q: 1.25, e: 1.5 }, J2000 + 1000);
const energyLater = Math.hypot(...hyperbolaLater.velocity) ** 2 / 2 - GM_SUN_AU / hyperbolaLater.r;
assert(Math.abs((energyLater - hyperbolicEnergy) / hyperbolicEnergy) < 1e-10);

const parabola = smallBodyState({ ...base, q: 0.9, e: 1 }, J2000 + 10);
assert.equal(parabola.branch, 'parabolic');
const parabolicEnergy = Math.hypot(...parabola.velocity) ** 2 / 2 - GM_SUN_AU / parabola.r;
assert(Math.abs(parabolicEnergy) < 1e-14);
assert(Math.abs(Math.hypot(...smallBodyState({ ...base, q: 0.9, e: 1 }, J2000).position) - 0.9) < 1e-14);

for (const inclination of [0, 90, 180]) {
  const state = smallBodyState({ epoch: J2000, ma: 35, n: 0.2, a: 2.3, q: 1.5, e: 0.3, i: inclination, om: 120, w: 250 }, J2000 + 5);
  assert([...state.position, ...state.velocity].every(Number.isFinite));
  assert(state.r > 0);
}

assert.throws(() => smallBodyState({ ...base, q: 1, e: 1, tp: null }, J2000), /exige tp/);
assert.throws(() => smallBodyState({ ...base, q: -1, e: 0.5, a: 1 }, J2000), /q > 0/);
assert.throws(() => solveHyperbolic(1, 0.9), /e > 1/);
assert.throws(() => solveElliptic(1, 1), /e < 1/);

const numericFields = ['epoch', 'e', 'a', 'q', 'i', 'om', 'w', 'ma', 'tp', 'n'];
for (const missing of [null, undefined, '', '   ']) {
  const normalized = smallBodyElementsFromSBDB(numericFields, numericFields.map(() => missing));
  for (const field of numericFields) {
    assert.equal(normalized[field], null, `${field} debe conservar ausencia para ${String(missing)}`);
    assert.equal(normalized.presence[field], false, `Máscara ${field} para ${String(missing)}`);
    assert(!Number.isNaN(normalized[field]), `${field} no debe convertirse en NaN`);
  }
}
const presentZero = smallBodyElementsFromSBDB(['q'], ['0']);
assert.equal(presentZero.q, 0);
assert.equal(presentZero.presence.q, true, 'Un cero publicado es presente, no desconocido');
const presentNumeric = smallBodyElementsFromSBDB(['epoch', 'e'], ['2451545.0', '.5']);
assert.equal(presentNumeric.presence.epoch, true);
assert.equal(presentNumeric.presence.e, true);
assert.equal(presentNumeric.presence.q, false);
assert.equal(presentNumeric.epoch, 2451545);
assert.equal(presentNumeric.e, 0.5);
for (const invalid of ['no-numérico', 'Infinity', Number.NaN, Number.POSITIVE_INFINITY]) {
  assert.throws(() => smallBodyElementsFromSBDB(['q'], [invalid]), /presente pero no finito/);
}
assert.throws(() => smallBodyState({ ...base, q: '   ', e: 0.5, a: null }, J2000), /q > 0/);

console.log(JSON.stringify({
  schema: 'atlas-small-body-conic-tests/v1', solverCases,
  ellipticCases: 60, hyperbolicCases: 104, parabolicCases: 9,
  maxEllipticResidual, maxHyperbolicResidual, maxParabolicResidual,
  stateBranches: ['elliptic', 'parabolic', 'hyperbolic'],
  presenceCases: 47,
  checks: 'perihelio, energía, elementos osculadores, inclinaciones, presencia null/undefined/cadena vacía y errores explícitos', pass: true,
}, null, 2));
