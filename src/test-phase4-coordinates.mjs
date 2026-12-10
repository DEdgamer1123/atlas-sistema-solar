import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { GALACTIC_TO_ICRS, ICRS_TO_GALACTIC, galacticToICRS, icrsToGalactic, eclipticToGalactic, galacticToEcliptic, equatorialPosition } from './galactic.js';

const norm = vector => Math.hypot(...vector);
const subtract = (a, b) => a.map((value, index) => value - b[index]);
const cases = [];
for (const vector of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.2, -0.4, 0.7]]) {
  const icrs = galacticToICRS(vector), roundtrip = icrsToGalactic(icrs);
  const error = norm(subtract(vector, roundtrip));
  assert(error < 1e-12);
  cases.push({ vector, icrs, roundtripError: error });
}
const north = galacticToICRS([0, 0, 1]);
assert(Math.abs(north[0] + 0.4838350155487132) < 1e-14);
assert(Math.abs(north[1] - 0.7469822444972189) < 1e-14);
assert(Math.abs(north[2] - 0.4559837761750669) < 1e-14);
for (const matrix of [GALACTIC_TO_ICRS, ICRS_TO_GALACTIC]) {
  for (const column of matrix[0].map((_, index) => matrix.map(row => row[index]))) assert(Math.abs(norm(column) - 1) < 1e-12);
}
const eclipticPole = eclipticToGalactic([0, 0, 1]);
const restoredPole = galacticToEcliptic(eclipticPole);
assert(norm(subtract(restoredPole, [0, 0, 1])) < 1e-12);
const siriusLike = equatorialPosition(101.287, -16.716, 379.21);
assert(Math.abs(norm(siriusLike) - 1000 / 379.21) < 1e-12);
const evidence = { schema: 'atlas-phase4-coordinate-validation/v1', generatedAt: new Date().toISOString(), convention: 'ECLIPJ2000→ICRS→galáctica; matriz publicada, no llamada IAU moderna exacta', obliquityArcsec: 84381.448, northICRS: north, eclipticPoleGalactic: eclipticPole, cases, tolerance: 1e-12, pass: true };
await writeFile(new URL('../data/phase4/coordinate-validation-v1.json', import.meta.url), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify(evidence, null, 2));
