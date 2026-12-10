import MODELS from './rotation-models.json' with { type: 'json' };

export const J2000 = 2451545.0;
export const DEG = Math.PI / 180;
export const OBLIQUITY_J2000 = 84381.448 / 3600 * DEG;

const identity = () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const transpose = a => a[0].map((_, i) => a.map(row => row[i]));
const multiply = (a, b) => a.map(row => b[0].map((_, j) => row.reduce((sum, value, k) => sum + value * b[k][j], 0)));
const rotX = angle => {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [[1, 0, 0], [0, c, -s], [0, s, c]];
};
const rotZ = angle => {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
};
const polynomial = (coefficients, x) => coefficients.reduceRight((result, coefficient) => coefficient + x * result, 0);
const TWO_PI = 2 * Math.PI;
// f2c d_mod usado por CSPICE: cociente truncado antes de multiplicar.
const signedSpiceRemainder = value => value - Math.trunc(value / TWO_PI) * TWO_PI;
const positiveSpiceRemainder = value => {
  const result = signedSpiceRemainder(value);
  return result < 0 ? result + TWO_PI : result;
};
const phaseAngles = (system, T) => {
  if (!system) return [];
  return system.angles.map(coefficients => polynomial(coefficients, T) * DEG);
};

/** RA/DEC/W del PCK oficial; T y d se miden desde J2000 TDB. */
export function rotationElements(bodyId, jdTDB) {
  const model = MODELS.bodies[bodyId];
  if (!model) throw new RangeError(`Sin modelo NAIF/PCK para ${bodyId}`);
  const d = jdTDB - J2000;
  const T = d / 36525;
  const angles = phaseAngles(MODELS.systems[String(model.system)], T);
  const periodic = (coefficients = [], cosine = false) => coefficients.reduce((sum, coefficient, index) => {
    const angle = angles[index];
    if (angle === undefined) throw new Error(`Falta ángulo ${index} para ${bodyId}`);
    return sum + coefficient * (cosine ? Math.cos(angle) : Math.sin(angle));
  }, 0);
  const wDegrees = polynomial(model.pm, d) + periodic(model.nutPM);
  return {
    ra: positiveSpiceRemainder((polynomial(model.poleRA, T) + periodic(model.nutRA)) * DEG),
    dec: signedSpiceRemainder((polynomial(model.poleDec, T) + periodic(model.nutDec, true)) * DEG),
    // CSPICE evalúa en grados, convierte a radianes y aplica d_mod.
    w: positiveSpiceRemainder(wDegrees * DEG),
    model,
  };
}

/** Matriz activa J2000 ecuatorial → cuerpo IAU, equivalente a CSPICE pxform. */
export function bodyFromJ2000Matrix(bodyId, jdTDB) {
  const { ra, dec, w } = rotationElements(bodyId, jdTDB);
  return multiply(multiply(rotZ(-w), rotX(-(Math.PI / 2 - dec))), rotZ(-(Math.PI / 2 + ra)));
}

const EQUATORIAL_FROM_ECLIPTIC = rotX(OBLIQUITY_J2000);
const ECLIPTIC_FROM_EQUATORIAL = transpose(EQUATORIAL_FROM_ECLIPTIC);
const THREE_FROM_ECLIPTIC = [[1, 0, 0], [0, 0, 1], [0, -1, 0]];
const ECLIPTIC_FROM_THREE = transpose(THREE_FROM_ECLIPTIC);

/** Orientación completa cuerpo IAU → coordenadas Three del atlas (Y arriba). */
export function threeFromBodyMatrix(bodyId, jdTDB) {
  const bodyFromEcliptic = multiply(bodyFromJ2000Matrix(bodyId, jdTDB), EQUATORIAL_FROM_ECLIPTIC);
  const eclipticFromBody = transpose(bodyFromEcliptic);
  return multiply(multiply(THREE_FROM_ECLIPTIC, eclipticFromBody), ECLIPTIC_FROM_THREE);
}

export function threeQuaternionElements(bodyId, jdTDB) {
  return { matrix: threeFromBodyMatrix(bodyId, jdTDB), elements: rotationElements(bodyId, jdTDB) };
}

export const ROTATION_SOURCE = MODELS.source;
export const ROTATION_MODELS = MODELS;
export const ROTATION_MATH = Object.freeze({ multiply, transpose, rotX, rotZ, identity });
