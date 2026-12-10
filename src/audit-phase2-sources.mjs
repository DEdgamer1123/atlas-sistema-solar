import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = path.resolve(root, 'data/phase2');
const rawDir = path.join(outDir, 'raw');
const manifestPath = path.join(outDir, 'snapshot-v1.json');
const reportPath = path.join(outDir, 'source-audit-v1.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const json = value => JSON.stringify(value, null, 2) + '\n';
const sha256 = value => createHash('sha256').update(value).digest('hex');
const readRaw = async file => readFile(path.join(rawDir, file), 'utf8');
const readJSON = async file => JSON.parse(await readRaw(file));
const text = html => html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&omega;/g, 'ω').replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/\s+/g, ' ').trim();

function parseSatelliteMeanElements(html) {
  const headings = [...html.matchAll(/<h3 class="panel-title">Satellites of ([^<]+)<\/h3>/g)];
  const rows = [];
  const tables = [];
  for (let index = 0; index < headings.length; index++) {
    const start = headings[index].index;
    const end = headings[index + 1]?.index ?? html.indexOf('<a name="legend"', start);
    const section = html.slice(start, end > start ? end : undefined);
    const planet = headings[index][1];
    let cursor = 0;
    for (const tableMatch of section.matchAll(/<table class="sat-elem[\s\S]*?<\/table>/g)) {
      const prefix = section.slice(cursor, tableMatch.index);
      const table = tableMatch[0];
      cursor = tableMatch.index + table.length;
      const epoch = prefix.match(/<b>Epoch:<\/b>\s*([^<]+)/)?.[1]?.trim() ?? null;
      const ephemerisMatch = prefix.match(/<b>Ephemeris:<\/b>([\s\S]*?)(?:<span class="pull-right"|<\/p>)/);
      const ephemeris = ephemerisMatch ? text(ephemerisMatch[1]) : null;
      const paragraph = prefix.match(/<p>([\s\S]*?)<br\/><b>Epoch:/);
      const frame = paragraph ? text(paragraph[1]) : null;
      const headers = [...table.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(match => text(match[1]));
      const bodies = [...table.matchAll(/<tbody>([\s\S]*?)<\/tbody>/g)];
      let tableRows = 0;
      for (const body of bodies) {
        for (const row of body[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
          const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(match => text(match[1]));
          if (!cells.length) continue;
          if (cells.length !== headers.length) throw new Error(`Fila con ${cells.length}/${headers.length} celdas: ${planet} ${cells[0]}`);
          rows.push({ rowIndex: rows.length, planet, satellite: cells[0], code: cells[1], epoch, ephemeris, frame, headers, cells });
          tableRows++;
        }
      }
      tables.push({ planet, epoch, ephemeris, frame, rows: tableRows, headers });
    }
  }
  return { rows, tables };
}

const satelliteHTML = await readRaw('satellite-mean-elements.html');
const satellites = parseSatelliteMeanElements(satelliteHTML);
const byPlanet = satellites.rows.reduce((counts, row) => ({ ...counts, [row.planet]: (counts[row.planet] ?? 0) + 1 }), {});
const codeCounts = satellites.rows.reduce((counts, row) => ({ ...counts, [`${row.planet}:${row.code}`]: (counts[`${row.planet}:${row.code}`] ?? 0) + 1 }), {});
const duplicateCodes = Object.entries(codeCounts).filter(([, count]) => count > 1);
const compositeKeys = new Set(satellites.rows.map(row => `${row.planet}|${row.code}|${row.ephemeris}|${row.epoch}`));
const satellitePass = satellites.rows.length === 461 && new Set(satellites.rows.map(row => `${row.planet}:${row.code}`)).size === 460 &&
  compositeKeys.size === 461 && duplicateCodes.length === 1 && duplicateCodes[0][0] === 'Uranus:715';

const smallSats = await readJSON('small-body-satellites.json');
const smallConfirmed = smallSats.data.reduce((counts, row) => ({ ...counts, [row.sat.confirmed]: (counts[row.sat.confirmed] ?? 0) + 1 }), {});
const smallWithOrbit = smallSats.data.filter(row => row.orbit && Object.values(row.orbit).some(value => value !== null));
const smallWithPhys = smallSats.data.filter(row => row.phys_par && Object.values(row.phys_par).some(value => value !== null));
const smallPrimaryDesignations = new Set(smallSats.data.map(row => `${row.sat.kind}:${row.sat.pdes}`));
const smallSatPass = smallSats.signature?.version === '1.0' && Number(smallSats.count) === 537 && smallSats.data.length === 537 &&
  smallConfirmed.Y === 499 && smallConfirmed.N === 38 && smallWithOrbit.length === 88 && smallWithPhys.length === 8;

const full = await readJSON('iau-mdc-streamfulldata.json');
const established = await readJSON('iau-mdc-streamestablisheddata.json');
const working = await readJSON('iau-mdc-streamworkingdata.json');
for (const dataset of [full, established, working]) {
  if (dataset.source !== 'IAU Meteor Data Center' || dataset.version !== '2026-11-23' || dataset.count !== dataset.data.length) {
    throw new Error(`Metadatos IAU MDC inválidos: ${dataset.source} ${dataset.version} ${dataset.count}/${dataset.data.length}`);
  }
}
const showerKey = row => `${row.IAUNo}|${row.Name}|${row.ProvName}`;
const activeRoster = [...established.data, ...working.data];
const rosterKeys = activeRoster.map(showerKey);
if (new Set(rosterKeys).size !== 947) throw new Error(`Claves de roster IAU MDC no únicas: ${new Set(rosterKeys).size}/947`);
const fullByKey = new Map(full.data.map(row => [showerKey(row), row]));
const missingRosterInFull = activeRoster.filter(row => !fullByKey.has(showerKey(row))).map(showerKey);
const activeKeySet = new Set(rosterKeys);
const fullActive = full.data.filter(row => activeKeySet.has(showerKey(row)));
const solutionCount = rows => rows.reduce((sum, row) => sum + (row.solution?.length ?? 0), 0);
const activeSolutions = fullActive.flatMap(row => row.solution.map(solution => ({ shower: showerKey(row), ...solution })));
const orbitalSolutions = activeSolutions.filter(solution => ['a', 'q', 'e', 'peri', 'node', 'inc'].every(field => solution[field] !== null));
const meteor = {
  roster: { established: established.data.length, working: working.data.length, total: activeRoster.length },
  fullArchiveRows: full.data.length,
  fullRowsOutsideActiveRoster: full.data.length - fullActive.length,
  solutions: {
    establishedPlusWorking: solutionCount(activeRoster), fullArchive: solutionCount(full.data),
    activeRosterInFullArchive: activeSolutions.length, withPublishedOrbitalElements: orbitalSolutions.length,
  },
  missingRosterInFull,
  version: full.version,
  note: 'Working y established no son equivalentes. Se conserva el archivo completo y sus flags; no se inventa época ni se elige una única órbita por lluvia.',
};
const meteorPass = activeRoster.length === 947 && established.data.length === 172 && working.data.length === 775 &&
  missingRosterInFull.length === 0 && full.data.length === 1079 && meteor.fullRowsOutsideActiveRoster === 132 &&
  meteor.solutions.establishedPlusWorking === 1952 && meteor.solutions.activeRosterInFullArchive === 2047 && meteor.solutions.fullArchive === 2199;

const interstellar = {};
const expectedInterstellar = { '1i': '50788063', '2i': '1003639', '3i': '1004083' };
for (const [id, spkid] of Object.entries(expectedInterstellar)) {
  const record = await readJSON(`sbdb-${id}.json`);
  const elements = Object.fromEntries(record.orbit.elements.map(element => [element.name, element.value]));
  const pass = record.signature?.version === '1.3' && record.object.spkid === spkid && Number(elements.e) > 1 && record.orbit.model_pars.length > 0;
  interstellar[id.toUpperCase()] = {
    spkid, fullname: record.object.fullname, orbitID: record.orbit.orbit_id, epochJDTDB: record.orbit.epoch,
    eccentricity: elements.e, semimajorAxisAU: elements.a, perihelionAU: elements.q,
    modelParameterNames: record.orbit.model_pars.map(parameter => parameter.name),
    nonGravitationalWarning: 'La solución JPL incluye parámetros no gravitacionales. Un propagador kepleriano de dos cuerpos no reproduce esa solución completa.',
    pass,
  };
}
const interstellarPass = Object.values(interstellar).every(record => record.pass);

const dailyManifest = await readJSON('elem_files.json');
const dailyCounts = Object.fromEntries(dailyManifest.list.map(item => [item.name, Number(item.count)]));
const reconciliation = JSON.parse(await readFile(path.join(outDir, 'reconciliation-v1.json'), 'utf8'));
const dailyPass = dailyCounts['Numbered Asteroids'] === reconciliation.dailyRows.an &&
  dailyCounts['Unnumbered Asteroids'] === reconciliation.dailyRows.au && dailyCounts.Comets === reconciliation.dailyRows.comets;

const checks = {
  naturalSatelliteMeanElements: satellitePass,
  smallBodySatellites: smallSatPass,
  meteorShowers: meteorPass,
  interstellarFullRecords: interstellarPass,
  dailyManifestCounts: dailyPass,
  sbdbDailyReconciliation: reconciliation.pass,
};
const report = {
  schema: 'atlas-phase2-source-audit/v1', generatedAt: new Date().toISOString(),
  checks, pass: Object.values(checks).every(Boolean),
  naturalSatellites: {
    rows: satellites.rows.length, uniquePlanetCodes: Object.keys(codeCounts).length, byPlanet,
    duplicateCodes: duplicateCodes.map(([key]) => key),
    duplicatePolicy: 'No se deduplica Puck: las soluciones URA182 y URA184 tienen épocas distintas y se conservan ambas.',
    compositeUniqueKeys: compositeKeys.size,
    ephemerisWarning: 'JPL: elementos medios de elipses precesantes; no destinados al cálculo de efemérides de precisión.',
    tables: satellites.tables.map(({ headers, ...table }) => table),
  },
  smallBodySatellites: {
    rows: smallSats.data.length, confirmed: smallConfirmed, withOrbitData: smallWithOrbit.length,
    withoutOrbitData: smallSats.data.length - smallWithOrbit.length, withPhysicalParameters: smallWithPhys.length,
    distinctPrimaryDesignations: smallPrimaryDesignations.size,
    warning: 'Los registros sin órbita permanecen en Nivel D; a/q están en km y per en horas en sb_sat.api.',
  },
  meteorShowers: meteor,
  interstellar,
  dailyManifest: { updated: dailyManifest.updated, counts: dailyCounts },
  limitations: [
    'Esta auditoría congela y reconcilia fuentes; no constituye validación Horizons de posiciones propagadas.',
    'La cobertura del catálogo es la de los productos consultados en esta fecha, no una afirmación sobre todos los objetos existentes.',
    'Las diferencias streamfulldata=1079 frente al roster activo 947 se conservan y no se reinterpretan localmente.',
  ],
};
await writeFile(reportPath, json(report));
if (report.pass) {
  manifest.status = 'snapshot-frozen';
  manifest.snapshotCompletedAt = new Date().toISOString();
  manifest.coverage.naturalSatellites = '461 mean-element rows; 460 planet/code identifiers; dual Puck solutions preserved';
  manifest.coverage.smallBodySatellites = '537 records: 499 confirmed + 38 unconfirmed; 88 with orbit data; 449 without orbit retained at Level D';
  manifest.coverage.meteorShowersIAUMDC = '947 active roster (172 established + 775 working); full 1079-row archive and all solution flags preserved';
  manifest.coverage.interstellarObjects = '1I/2I/3I reconciled in bulk SBDB and individual SBDB 1.3 records; non-gravitational parameters documented';
  manifest.control.sourceAudit = { file: 'source-audit-v1.json', sha256: sha256(await readFile(reportPath)), pass: true };
  manifest.updatedAt = new Date().toISOString();
  await writeFile(manifestPath, json(manifest));
} else {
  manifest.status = 'failed-source-audit';
  manifest.updatedAt = new Date().toISOString();
  await writeFile(manifestPath, json(manifest));
}
console.log(JSON.stringify({ pass: report.pass, checks, naturalSatellites: { rows: satellites.rows.length, uniqueCodes: Object.keys(codeCounts).length, byPlanet }, smallBodySatellites: report.smallBodySatellites, meteorShowers: meteor, interstellar: Object.fromEntries(Object.entries(interstellar).map(([key, value]) => [key, { spkid: value.spkid, e: value.eccentricity }])) }, null, 2));
if (!report.pass) process.exitCode = 1;
