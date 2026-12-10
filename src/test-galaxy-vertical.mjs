import assert from 'node:assert/strict';
import VERTICAL from '../data/phase4/mwpotential2014-vertical-validation-v1.json' with { type: 'json' };

assert.equal(VERTICAL.pass, true);
assert.equal(VERTICAL.initialConditions.vZ_kms, 7.25);
assert.equal(VERTICAL.orbitSamples.length, 1001);
assert(VERTICAL.verticalRangeKpc > 0.1 && VERTICAL.verticalRangeKpc < 1.0);
assert(VERTICAL.energyMaxRelativeDrift <= VERTICAL.energyTolerancePredeclared);
assert.equal(VERTICAL.verticalVelocitySource.url, 'https://arxiv.org/abs/0912.3693');
const zValues = VERTICAL.orbitSamples.map(sample => sample.positionGalactic[2]);
assert(Math.max(...zValues) - Math.min(...zValues) > 0.1);
console.log(JSON.stringify({ verticalOrbit: true, samples: VERTICAL.orbitSamples.length, zMinKpc: VERTICAL.zMinKpc, zMaxKpc: VERTICAL.zMaxKpc, verticalRangeKpc: VERTICAL.verticalRangeKpc, energyMaxRelativeDrift: VERTICAL.energyMaxRelativeDrift }));
