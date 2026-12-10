import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalForNaturalSatellite, naturalSolutionRecord } from './identity-crosswalk.js';
import { hashFile, parseSatelliteMeanElements, readJSON } from './phase2-evidence-lib.mjs';
import { writeJSONPackage } from './modular-container-writer.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b-modular');
const phase2 = path.join(root, 'data/phase2');
const snapshot = await readJSON(path.join(phase2, 'snapshot-v1.json'));
const snapshotSHA256 = await hashFile(path.join(phase2, 'snapshot-v1.json'));
const meanHTML = await readFile(path.join(phase2, 'raw/satellite-mean-elements.html'), 'utf8');
const physicalHTML = await readFile(path.join(phase2, 'raw/satellite-physical-parameters.html'), 'utf8');
const mean = parseSatelliteMeanElements(meanHTML, { recoverGroupFrames: true });
const physical = await readJSON(path.join(root, 'data/phase2b/natural-physical-parsed-v2.json'));
const meanSHA256 = await hashFile(path.join(phase2, 'raw/satellite-mean-elements.html'));
const physicalSHA256 = await hashFile(path.join(phase2, 'raw/satellite-physical-parameters.html'));
const solutions = mean.rows.map(row => ({
  ...naturalSolutionRecord(row), canonicalId: canonicalForNaturalSatellite(row),
  solutionId: `${row.planet}|${row.code}|${row.ephemeris}|${row.epoch}`,
  sourceSHA256: meanSHA256,
}));
const entities = new Set(solutions.map(row => `${row.planet}:${row.code}`));
assert.equal(solutions.length, 461);
assert.equal(entities.size, 460);
const puck = solutions.filter(row => row.canonicalId === 'natural-satellite:Uranus:715');
assert.deepEqual(puck.map(row => row.ephemeris).sort(), ['URA182', 'URA184']);
assert(puck.every(row => row.frame !== null));

function scalar(cell) {
  const text = cell.text;
  const match = text.match(/^([<>])?((?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?)$/);
  return { ...cell, operator: match?.[1] ?? null, scalar: match ? Number(match[2]) : null };
}
const canonicalMean = new Set(solutions.map(row => row.canonicalId));
const physicalRecords = physical.records.map(record => {
  const canonicalId = canonicalForNaturalSatellite(record);
  assert(canonicalMean.has(canonicalId), `Física sin elementos medios ${canonicalId}`);
  return {
    ...record, canonicalId,
    GM: { value: scalar(record.GM.value), sigma: scalar(record.GM.sigma), ref: record.GM.ref },
    meanRadius: { value: scalar(record.meanRadius.value), sigma: scalar(record.meanRadius.sigma), ref: record.meanRadius.ref },
    meanDensity: { value: scalar(record.meanDensity.value), sigma: scalar(record.meanDensity.sigma), ref: record.meanDensity.ref },
  };
});
assert.equal(physicalRecords.length, 46);
const kerberos = physicalRecords.find(record => record.satellite === 'Kerberos');
const styx = physicalRecords.find(record => record.satellite === 'Styx');
assert.equal(kerberos.GM.value.text, '<0.0002');
assert.equal(kerberos.GM.value.operator, '<');
assert.equal(styx.GM.value.text, '<0.0003');
assert.equal(physicalRecords.find(record => record.satellite === 'Nereid').GM.value.scalar, 0);
assert.equal(physicalRecords.filter(record => record.meanDensity.ref.text === '*').length, 43);
const value = {
  schema: 'atlas-natural-satellites-module/v2',
  snapshotDateUTC: snapshot.snapshotDateUTC,
  meanElements: {
    warning: 'Elementos medios JPL de elipses precesantes; no aptos para efemérides de precisión. Las soluciones múltiples se conservan y no se elige una en silencio.',
    tables: mean.tables, rows: solutions,
  },
  physical: { records: physicalRecords, auxiliaryTables: physical.auxiliaryTables },
  rawSources: { meanElementsHTML: meanHTML, physicalParametersHTML: physicalHTML },
  sources: {
    meanElements: { url: snapshot.staticSources['satellite-mean-elements'].url, sha256: meanSHA256 },
    physicalParameters: { url: snapshot.staticSources['satellite-physical-parameters'].url, sha256: physicalSHA256 },
  },
  coverage: { meanRows: 461, planetCodeEntities: 460, tables: mean.tables.length, physicalRecords: 46, physicalJoins: 46, puckEntities: 1, puckSolutions: 2 },
};
const manifest = await writeJSONPackage({
  root: output, id: 'natural-satellites', kind: 'natural-satellites-mean-physical',
  schema: { schema: value.schema, fixedHeaderBytes: 128, losslessParsedPlusRawHTML: true }, value,
  metadata: { recordCount: 461, physicalRecords: 46, sources: value.sources, coverage: value.coverage }, snapshotSHA256,
});
console.log(JSON.stringify({ schema: value.schema, coverage: value.coverage, bytes: manifest.bytes, scripts: manifest.totalScriptBytes, sha256: manifest.sha256, pass: true }, null, 2));
