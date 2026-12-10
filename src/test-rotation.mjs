import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  rotationElements, bodyFromJ2000Matrix, threeFromBodyMatrix,
  ROTATION_MODELS, ROTATION_MATH,
} from './rotation.js';

const reference = JSON.parse(await readFile(new URL('../research/rotation-cspice-reference.json', import.meta.url), 'utf8'));
const TOLERANCES = Object.freeze({ eulerRad: 1e-10, matrix: 2e-12, orthonormal: 2e-14 });
let maxEuler = 0, maxMatrix = 0, maxOrthonormal = 0;
let worstMatrix = null;
for (const expected of reference.references) {
  const actual = rotationElements(expected.body, expected.jdTDB);
  const angularResidual = value => Math.abs(Math.atan2(Math.sin(value), Math.cos(value)));
  const angleError = Math.max(
    angularResidual(actual.ra - expected.raRad),
    Math.abs(actual.dec - expected.decRad),
    angularResidual(actual.w - expected.wRad),
  );
  maxEuler = Math.max(maxEuler, angleError);
  const matrix = bodyFromJ2000Matrix(expected.body, expected.jdTDB);
  const matrixError = Math.max(...matrix.flatMap((row, i) => row.map((value, j) => Math.abs(value - expected.bodyFromJ2000[i][j]))));
  if (matrixError > maxMatrix) { maxMatrix = matrixError; worstMatrix = { body: expected.body, jdTDB: expected.jdTDB }; }
  const three = threeFromBodyMatrix(expected.body, expected.jdTDB);
  assert.ok(three.flat().every(Number.isFinite), `${expected.body}: matriz no finita`);
  const shouldBeIdentity = ROTATION_MATH.multiply(three, ROTATION_MATH.transpose(three));
  const orthonormalError = Math.max(...shouldBeIdentity.flatMap((row, i) => row.map((value, j) => Math.abs(value - Number(i === j)))));
  maxOrthonormal = Math.max(maxOrthonormal, orthonormalError);
}
assert.ok(maxEuler <= TOLERANCES.eulerRad, `Error Euler ${maxEuler}`);
assert.ok(maxMatrix <= TOLERANCES.matrix, `Error matriz ${maxMatrix} en ${JSON.stringify(worstMatrix)}`);
assert.ok(maxOrthonormal <= TOLERANCES.orthonormal, `No ortonormal ${maxOrthonormal}`);
assert.equal(Object.keys(ROTATION_MODELS.bodies).length, 17);
console.log(JSON.stringify({
  rotation: 'CSPICE/NAIF PCK superado', references: reference.references.length,
  bodies: 17, dates: reference.datesJDTDB.length,
  cspice: reference.cspiceVersion, tolerances: TOLERANCES,
  maxEulerRad: maxEuler, maxMatrixAbs: maxMatrix, maxOrthonormalAbs: maxOrthonormal,
  worstMatrix,
}, null, 2));
