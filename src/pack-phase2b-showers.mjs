import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalForShower, showerIdentity } from './identity-crosswalk.js';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';
import { writeJSONPackage } from './modular-container-writer.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b-modular');
const phase2 = path.join(root, 'data/phase2');
const snapshot = await readJSON(path.join(phase2, 'snapshot-v1.json'));
const snapshotSHA256 = await hashFile(path.join(phase2, 'snapshot-v1.json'));
const full = await readJSON(path.join(phase2, 'raw/iau-mdc-streamfulldata.json'));
const established = await readJSON(path.join(phase2, 'raw/iau-mdc-streamestablisheddata.json'));
const working = await readJSON(path.join(phase2, 'raw/iau-mdc-streamworkingdata.json'));
const [fullText, establishedText, workingText] = await Promise.all([
  readFile(path.join(phase2, 'raw/iau-mdc-streamfulldata.json'), 'utf8'),
  readFile(path.join(phase2, 'raw/iau-mdc-streamestablisheddata.json'), 'utf8'),
  readFile(path.join(phase2, 'raw/iau-mdc-streamworkingdata.json'), 'utf8'),
]);
const sourceHashes = Object.fromEntries(await Promise.all([
  ['full', 'iau-mdc-streamfulldata.json'], ['established', 'iau-mdc-streamestablisheddata.json'], ['working', 'iau-mdc-streamworkingdata.json'],
].map(async ([key, file]) => [key, await hashFile(path.join(phase2, 'raw', file))])));
const stable = value => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
};
const contentSHA256 = value => createHash('sha256').update(stable(value)).digest('hex');
const fullByIdentity = new Map(full.data.map((row, index) => [showerIdentity(row), { row, index }]));
const activeEstablished = new Set(established.data.map(showerIdentity));
const activeWorking = new Set(working.data.map(showerIdentity));
const archiveRows = full.data.map((row, archiveRowIndex) => ({
  ...row, canonicalId: canonicalForShower(row), archiveRowIndex,
  archiveMembership: activeEstablished.has(showerIdentity(row)) ? 'established' : activeWorking.has(showerIdentity(row)) ? 'working' : 'outside-active-roster',
  solution: row.solution.map((solution, archiveSolutionIndex) => ({ ...solution, sourceRecordId: `${archiveRowIndex}:${archiveSolutionIndex}`, archiveSolutionIndex })),
}));
const rosterRows = [];
for (const [rosterType, dataset] of [['established', established], ['working', working]]) {
  dataset.data.forEach((row, rosterRowIndex) => rosterRows.push({
    ...row, rosterType, rosterRowIndex, canonicalId: canonicalForShower(row),
    solution: row.solution.map((solution, rosterSolutionIndex) => ({ ...solution, rosterSolutionIndex })),
  }));
}
assert.equal(rosterRows.length, 947);
const links = [];
let headerDifferences = 0, arrayLengthChanges = 0;
for (const roster of rosterRows) {
  const target = fullByIdentity.get(showerIdentity(roster));
  assert(target, `Roster ausente ${showerIdentity(roster)}`);
  if (target.row.s !== roster.s) headerDifferences++;
  if (target.row.solution.length !== roster.solution.length) arrayLengthChanges++;
  const available = new Map();
  target.row.solution.forEach((solution, archiveSolutionIndex) => {
    const hash = contentSHA256(solution);
    if (!available.has(hash)) available.set(hash, []);
    available.get(hash).push(archiveSolutionIndex);
  });
  roster.solution.forEach((solution, rosterSolutionIndex) => {
    const { rosterSolutionIndex: ignored, ...rawSolution } = solution;
    const hash = contentSHA256(rawSolution);
    const candidates = available.get(hash);
    assert(candidates?.length, `Solución roster sin match ${showerIdentity(roster)}:${rosterSolutionIndex}`);
    const archiveSolutionIndex = candidates.shift();
    links.push({
      canonicalId: roster.canonicalId, rosterType: roster.rosterType,
      rosterRowIndex: roster.rosterRowIndex, rosterSolutionIndex, archiveRowIndex: target.index, archiveSolutionIndex,
      rosterS: solution.s ?? null, archiveS: target.row.solution[archiveSolutionIndex].s ?? null, contentSHA256: hash,
    });
  });
}
assert.equal(links.length, 1952);
assert.equal(headerDifferences, 15);
assert.equal(arrayLengthChanges, 83);
const matchedArchive = new Set(links.map(link => `${link.archiveRowIndex}:${link.archiveSolutionIndex}`));
const additional = [];
for (const row of archiveRows) {
  if (row.archiveMembership === 'outside-active-roster') continue;
  for (const solution of row.solution) if (!matchedArchive.has(solution.sourceRecordId)) additional.push({ canonicalId: row.canonicalId, ...solution });
}
assert.equal(additional.length, 95);
assert(additional.every(solution => String(solution.s).trim().startsWith('-')));
const outsideRows = archiveRows.filter(row => row.archiveMembership === 'outside-active-roster');
assert.equal(outsideRows.length, 132);
assert.equal(outsideRows.reduce((sum, row) => sum + row.solution.length, 0), 152);
assert.equal(archiveRows.reduce((sum, row) => sum + row.solution.length, 0), 2199);
assert.equal(archiveRows.filter(row => row.archiveMembership !== 'outside-active-roster').reduce((sum, row) => sum + row.solution.length, 0), 2047);
const headerSolutionConflicts = archiveRows.reduce((sum, row) => sum + row.solution.filter(solution => solution.s !== row.s).length, 0);
assert.equal(headerSolutionConflicts, 110);
for (const row of archiveRows) for (const solution of row.solution) assert.equal(solution.Flags.length, 7);
const duplicatedAdNo = archiveRows.find(row => String(row.ProvName).includes('M2025-S2') || String(row.Name).includes('M2025-S2'));
assert(duplicatedAdNo, 'Falta M2025-S2');
assert.equal(new Set(duplicatedAdNo.solution.map(solution => solution.AdNo)).size < duplicatedAdNo.solution.length, true);
const value = {
  schema: 'atlas-iau-mdc-module/v2', version: full.version, snapshotDateUTC: snapshot.snapshotDateUTC,
  archive: { rows: archiveRows }, roster: { rows: rosterRows, solutionLinks: links, additionalArchiveSolutions: additional },
  rawSources: { full, established, working },
  rawSourcesText: { full: fullText, established: establishedText, working: workingText },
  sources: {
    full: { url: snapshot.staticSources['meteor-showers-full'].url, sha256: sourceHashes.full },
    established: { url: snapshot.staticSources['meteor-showers-established'].url, sha256: sourceHashes.established },
    working: { url: snapshot.staticSources['meteor-showers-working'].url, sha256: sourceHashes.working },
  },
  solutionPolicy: 'Una entidad por lluvia; selector explícito de soluciones con época/referencia. Nunca elegir una órbita en silencio. Roster y archivo se conservan como registros independientes.',
  coverage: {
    establishedRows: 172, workingRows: 775, activeRows: 947, rosterSolutions: 1952,
    archiveRows: 1079, archiveSolutions: 2199, activeArchiveSolutions: 2047,
    exactSolutionLinks: 1952, additionalNegativeArchiveSolutions: 95,
    outsideRosterRows: 132, outsideRosterSolutions: 152,
    headerDifferences, arrayLengthChanges, headerSolutionConflicts,
  },
};
const manifest = await writeJSONPackage({
  root: output, id: 'iau-mdc-showers', kind: 'iau-mdc-roster-archive-solutions',
  schema: { schema: value.schema, fixedHeaderBytes: 128, losslessRosterArchiveLinks: true }, value,
  metadata: { recordCount: 1079, activeRows: 947, solutions: 2199, sources: value.sources, coverage: value.coverage }, snapshotSHA256,
});
console.log(JSON.stringify({ schema: value.schema, coverage: value.coverage, bytes: manifest.bytes, scripts: manifest.totalScriptBytes, sha256: manifest.sha256, pass: true }, null, 2));
