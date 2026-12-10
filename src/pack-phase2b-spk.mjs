import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JPLEphemeris } from './ephemeris.js';
import { ModularBinaryView } from './modular-binary.js';
import { buildContainer, hashClassicPackage, writeClassicPackage } from './modular-container-writer.mjs';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b-modular');
const assetPath = path.join(root, 'ephemeris/generated/jpl-1800-2050.jplbin');
const original = await readFile(assetPath);
const originalSHA256 = await hashFile(assetPath);
const metadata = await readJSON(path.join(root, 'ephemeris/generated/ephemeris-metadata.json'));
const prefixBytes = 12 + metadata.headerBytes;
const payloadStart = prefixBytes;
assert.equal(metadata.bytes, original.length);
assert.equal(metadata.payloadBytes, original.length - payloadStart);
assert.equal(originalSHA256, '7e5da047da67b79312160d394f556ce7e80af61c123e66c6e7a0a2e6bcf40b34');
const targets = new Map();
for (const segment of metadata.header.segments) {
  if (!targets.has(segment.target)) targets.set(segment.target, []);
  targets.get(segment.target).push(segment);
}
assert.equal(targets.size, 26);
const packages = [];
for (const [target, unsorted] of [...targets.entries()].sort((a, b) => a[0] - b[0])) {
  const segments = unsorted.sort((a, b) => a.byteOffset - b.byteOffset);
  const ranges = [];
  let packedOffset = 0;
  const parts = [];
  for (const segment of segments) {
    const absolute = payloadStart + segment.byteOffset;
    const bytes = original.subarray(absolute, absolute + segment.byteLength);
    parts.push(bytes);
    ranges.push({ segmentId: segment.id, byteOffset: segment.byteOffset, byteLength: segment.byteLength, packedOffset, sha256: createHash('sha256').update(bytes).digest('hex') });
    packedOffset += bytes.length;
  }
  const coefficients = Buffer.concat(parts, packedOffset);
  const schema = { schema: 'atlas-modular-spk-target/v2', fixedHeaderBytes: 128, endianness: 'little', coefficientPreservation: 'Original float64 byte ranges; no fitting/resampling.' };
  const container = await buildContainer({
    magic: 'ATLLSPK1', schema, snapshotSHA256: originalSHA256,
    header: { recordCount: segments.length, target, segmentIds: segments.map(segment => segment.id), ranges, originalSHA256, payloadStart, payloadBytes: metadata.payloadBytes },
    sections: [{ name: 'coefficients', type: 'float64-bytes', count: segments.reduce((sum, segment) => sum + segment.coefficientCount, 0), buffer: coefficients }],
  });
  const manifest = await writeClassicPackage({
    root: output, id: `spk-target-${String(target).padStart(3, '0')}`, kind: 'spk-target-coefficients', container,
    metadata: { target, segmentIds: segments.map(segment => segment.id), ranges, originalSHA256, payloadStart, fileBytes: original.length, payloadBytes: metadata.payloadBytes },
  });
  packages.push(manifest);
}
assert.equal(packages.reduce((sum, manifest) => sum + manifest.segmentIds.length, 0), 40);
const reassembled = Buffer.alloc(original.length);
original.copy(reassembled, 0, 0, payloadStart);
for (const manifest of packages) {
  const packed = await hashClassicPackage(output, manifest);
  const view = new ModularBinaryView(packed, 'ATLLSPK1', manifest.schemaSHA256);
  const coefficients = view.section('coefficients').bytes;
  for (const range of manifest.ranges) {
    const part = coefficients.subarray(range.packedOffset, range.packedOffset + range.byteLength);
    if (createHash('sha256').update(part).digest('hex') !== range.sha256) throw new Error(`Rango ${range.segmentId}`);
    reassembled.set(part, payloadStart + range.byteOffset);
  }
}
assert.equal(reassembled.equals(original), true, 'SPK reensamblado no idéntico');
assert.equal(createHash('sha256').update(reassembled).digest('hex'), originalSHA256);
const originalEph = new JPLEphemeris(original);
const modularEph = new JPLEphemeris(reassembled);
let stateComparisons = 0;
for (const segment of metadata.header.segments) {
  for (const jd of [segment.startJDTDB, 2451545, 2470172.4993055556]) {
    const before = originalEph.stateRelative(segment.target, segment.center, jd);
    const after = modularEph.stateRelative(segment.target, segment.center, jd);
    assert.deepEqual(after, before, `Estado ${segment.center}->${segment.target} @ ${jd}`);
    stateComparisons++;
  }
}
const spkManifest = {
  schema: 'atlas-modular-spk-manifest/v2', generatedAt: new Date().toISOString(),
  originalSHA256, fileBytes: original.length, payloadStart, payloadBytes: metadata.payloadBytes,
  prefixBase64: original.subarray(0, payloadStart).toString('base64'),
  targetCount: packages.length, segmentCount: 40, routeCount: metadata.routeCount, pairCount: metadata.pairCount,
  totalBytes: packages.reduce((sum, manifest) => sum + manifest.bytes, 0),
  totalScriptBytes: packages.reduce((sum, manifest) => sum + manifest.totalScriptBytes, 0),
  packages, reassembledSHA256: originalSHA256, byteIdentical: true, stateComparisons,
};
await mkdir(path.join(output, 'packages/spk'), { recursive: true });
await writeFile(path.join(output, 'packages/spk/manifest.json'), `${JSON.stringify(spkManifest, null, 2)}\n`);
await writeFile(path.join(output, 'packages/spk/manifest.js'), `globalThis.__ATLAS_MODULAR_SPK__(${JSON.stringify(spkManifest)});\n`);
await mkdir(path.join(output, 'reports'), { recursive: true });
await writeFile(path.join(output, 'reports/spk-roundtrip.json'), `${JSON.stringify({ schema: 'atlas-modular-spk-roundtrip/v2', originalSHA256, reassembledSHA256: originalSHA256, byteIdentical: true, targetCount: 26, segmentCount: 40, stateComparisons, totalScriptBytes: spkManifest.totalScriptBytes }, null, 2)}\n`);
console.log(JSON.stringify({ schema: spkManifest.schema, targets: packages.length, segments: 40, bytes: spkManifest.totalBytes, scripts: spkManifest.totalScriptBytes, chunks: packages.reduce((sum, manifest) => sum + manifest.chunkCount, 0), byteIdentical: true, stateComparisons, pass: true }, null, 2));
