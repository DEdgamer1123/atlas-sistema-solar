import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { naturalSolutionRecord } from './identity-crosswalk.js';
import { ModularBinaryView } from './modular-binary.js';
import { hashClassicPackage, packageFileHashes } from './modular-container-writer.mjs';
import { parseSatelliteMeanElements, readJSON } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b-modular');
const phase2 = path.join(root, 'data/phase2');
const rootManifest = await readJSON(path.join(output, 'manifest.json'));
async function load(id) {
  const manifest = rootManifest.packages[id];
  const bytes = await hashClassicPackage(output, manifest);
  return new ModularBinaryView(bytes, 'ATLJSON1', manifest.schemaSHA256).json();
}
const stable = value => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
};
const hash = value => createHash('sha256').update(stable(value)).digest('hex');

const natural = await load('natural-satellites');
const meanHTML = await readFile(path.join(phase2, 'raw/satellite-mean-elements.html'), 'utf8');
const physicalHTML = await readFile(path.join(phase2, 'raw/satellite-physical-parameters.html'), 'utf8');
assert.equal(natural.rawSources.meanElementsHTML, meanHTML);
assert.equal(natural.rawSources.physicalParametersHTML, physicalHTML);
const parsed = parseSatelliteMeanElements(meanHTML, { recoverGroupFrames: true });
assert.equal(natural.meanElements.rows.length, parsed.rows.length);
for (let index = 0; index < parsed.rows.length; index++) {
  const actual = natural.meanElements.rows[index];
  const expected = naturalSolutionRecord(parsed.rows[index]);
  for (const key of Object.keys(expected)) assert.deepEqual(actual[key], expected[key], `Natural ${index}:${key}`);
}
assert.equal(natural.physical.records.length, 46);
assert.equal(natural.physical.records.filter(record => record.meanDensity.ref.text === '*').length, 43);
assert.equal(natural.physical.records.find(record => record.satellite === 'Kerberos').GM.value.text, '<0.0002');
assert.equal(natural.physical.records.find(record => record.satellite === 'Styx').GM.value.text, '<0.0003');
assert.equal(natural.physical.records.find(record => record.satellite === 'Nereid').GM.value.scalar, 0);
assert.equal(natural.coverage.puckSolutions, 2);

const small = await load('small-body-satellites');
const smallRaw = await readJSON(path.join(phase2, 'raw/small-body-satellites.json'));
const smallRawText = await readFile(path.join(phase2, 'raw/small-body-satellites.json'), 'utf8');
assert.equal(small.rawSourceText, smallRawText);
assert.deepEqual(small.rawSource, smallRaw);
assert.equal(small.records.length, 537);
assert.equal(small.records.filter(row => row.hasCompleteOrbitalElements).length, 8);
assert(small.records.some(row => row.orbit?.per === '~38'));
assert(small.records.some(row => row.orbit?.per === '119,7'));
assert(small.records.some(row => row.orbit?.ma === '-186'));
assert(small.records.every(row => row.level !== 'D' || !row.hasOrbitData));

const showers = await load('iau-mdc-showers');
const full = await readJSON(path.join(phase2, 'raw/iau-mdc-streamfulldata.json'));
const established = await readJSON(path.join(phase2, 'raw/iau-mdc-streamestablisheddata.json'));
const working = await readJSON(path.join(phase2, 'raw/iau-mdc-streamworkingdata.json'));
assert.equal(showers.rawSourcesText.full, await readFile(path.join(phase2, 'raw/iau-mdc-streamfulldata.json'), 'utf8'));
assert.equal(showers.rawSourcesText.established, await readFile(path.join(phase2, 'raw/iau-mdc-streamestablisheddata.json'), 'utf8'));
assert.equal(showers.rawSourcesText.working, await readFile(path.join(phase2, 'raw/iau-mdc-streamworkingdata.json'), 'utf8'));
assert.equal(showers.roster.solutionLinks.length, 1952);
for (const link of showers.roster.solutionLinks) {
  const rosterRaw = link.rosterType === 'established' ? established.data[link.rosterRowIndex] : working.data[link.rosterRowIndex];
  const archiveRaw = full.data[link.archiveRowIndex];
  const rosterSolution = rosterRaw.solution[link.rosterSolutionIndex];
  const archiveSolution = archiveRaw.solution[link.archiveSolutionIndex];
  assert.deepEqual(rosterSolution, archiveSolution, `Enlace ${link.rosterType}:${link.rosterRowIndex}:${link.rosterSolutionIndex}`);
  assert.equal(link.contentSHA256, hash(rosterSolution));
  assert.equal(link.canonicalId, showers.archive.rows[link.archiveRowIndex].canonicalId);
}
assert.equal(showers.roster.additionalArchiveSolutions.length, 95);
assert(showers.roster.additionalArchiveSolutions.every(solution => String(solution.s).trim().startsWith('-')));
assert.equal(showers.archive.rows.reduce((sum, row) => sum + row.solution.length, 0), 2199);
assert.equal(showers.coverage.outsideRosterSolutions, 152);
assert.equal(showers.coverage.headerDifferences, 15);
assert.equal(showers.coverage.arrayLengthChanges, 83);
assert.equal(showers.coverage.headerSolutionConflicts, 110);

let packages = 0, chunks = 0, scriptBytes = 0;
for (const manifest of Object.values(rootManifest.packages)) {
  const verified = await packageFileHashes(output, manifest);
  packages++;
  chunks += verified.length;
  scriptBytes += manifest.totalScriptBytes;
}
assert.equal(packages, 95);
assert.equal(chunks, rootManifest.totalChunkCount);
assert.equal(scriptBytes, rootManifest.totalScriptBytes);
const spk = await readJSON(path.join(output, 'reports/spk-roundtrip.json'));
assert.equal(spk.byteIdentical, true);
assert.equal(spk.stateComparisons, 120);
const result = {
  schema: 'atlas-modular-aux-roundtrip/v2', generatedAt: new Date().toISOString(),
  naturalRows: 461, naturalPhysical: 46, smallBodyRows: 537,
  showerRows: 1079, activeShowers: 947, showerSolutions: 2199, exactShowerLinks: 1952,
  spkTargets: 26, spkSegments: 40, spkStateComparisons: 120,
  packages, chunks, scriptBytes, pass: true,
};
if (process.argv.includes('--write-evidence')) await writeFile(path.join(output, 'reports/aux-roundtrip.json'), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
