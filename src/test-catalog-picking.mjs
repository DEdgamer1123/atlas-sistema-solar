import assert from 'node:assert/strict';
import { encodeCatalogPickId, decodeCatalogPickId, canonicalForCatalogSPKID } from './catalog-layer.js';

assert.equal(decodeCatalogPickId([0, 0, 0]), 0, 'El fondo reserva el ID 0');
assert.deepEqual(encodeCatalogPickId(0), [0, 0, 1], 'globalRow + 1');
assert.equal(decodeCatalogPickId(0, 0, 1), 1);
for (const globalRow of [1, 255, 256, 65535, 65536, 138428, 1593316, 0xfffffe]) {
  const encoded = encodeCatalogPickId(globalRow);
  assert.equal(encoded.length, 3);
  assert(encoded.every(value => Number.isInteger(value) && value >= 0 && value <= 255));
  assert.equal(decodeCatalogPickId(encoded), globalRow + 1);
  assert.equal(decodeCatalogPickId(Uint8Array.from(encoded)), globalRow + 1);
}
assert.deepEqual(encodeCatalogPickId(0xfffffe), [255, 255, 255]);
for (const invalid of [-1, 0xffffff, 1.5, Number.MAX_SAFE_INTEGER]) {
  assert.throws(() => encodeCatalogPickId(invalid), RangeError);
}
assert.throws(() => decodeCatalogPickId([256, 0, 0]), RangeError);
assert.throws(() => decodeCatalogPickId([0, -1, 0]), RangeError);
assert.throws(() => decodeCatalogPickId(null), TypeError);

assert.equal(canonicalForCatalogSPKID(20134340), 'atlas:pluto');
assert.equal(canonicalForCatalogSPKID('20134340'), 'atlas:pluto');
assert.equal(canonicalForCatalogSPKID(20000001), 'sbdb:20000001');
assert.equal(canonicalForCatalogSPKID('50788063'), 'sbdb:50788063');
for (const invalid of [0, -1, 1.5, 'no-es-spkid']) {
  assert.throws(() => canonicalForCatalogSPKID(invalid), TypeError);
}

console.log(JSON.stringify({ schema: 'catalog-gpu-picking-pure/v1', backgroundId: 0, maxGlobalRow: 0xfffffe, canonicalPluto: 'atlas:pluto', pass: true }));
