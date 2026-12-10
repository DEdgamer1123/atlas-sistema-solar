import assert from 'node:assert/strict';
import { SUN_GALACTIC_PC, heliocentricToGalactocentric, toThreeKpc, toThreePc } from './galaxy-layer.js';

const orbit = toThreeKpc([8, 0, 0.02]);
const local = toThreePc([8, 0, 0.02]);
assert(Math.abs(orbit.length() - 320.001) < 1e-6, `Radio orbital en unidades incorrecto: ${orbit.length()}`);
assert(Math.abs(orbit.length() / local.length() - 1000) < 1e-6);
assert.deepEqual(orbit.toArray(), toThreePc(SUN_GALACTIC_PC).toArray());
assert.deepEqual(heliocentricToGalactocentric([0, 0, 0]), SUN_GALACTIC_PC);
assert.deepEqual(heliocentricToGalactocentric([50, -10, 2]), [8050, -10, 22]);
assert.equal(toThreeKpc([8, 0, 0.02], 0.04, 20).y, 16, 'La exageración vertical de presentación debe ser exactamente ×20');
console.log(JSON.stringify({ galacticUnitConversion: true, frameOffset: true, orbitRadiusUnits: orbit.length(), localRadiusUnits: local.length() }));
