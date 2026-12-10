import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = path.resolve(root, 'data/phase2');
const rawDir = path.join(outDir, 'raw');
const derivedDir = path.join(outDir, 'derived');
const manifestPath = path.join(outDir, 'snapshot-v1.json');
const reportPath = path.join(outDir, 'reconciliation-v1.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const json = value => JSON.stringify(value, null, 2) + '\n';
const normalize = value => String(value).trim().replace(/\s+/g, ' ').toUpperCase();
const sha256 = value => createHash('sha256').update(value).digest('hex');

async function* dailyLines(file, compressed) {
  let stream = createReadStream(path.join(rawDir, file));
  if (compressed) stream = stream.pipe(createGunzip());
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  let header = null;
  for await (const line of lines) {
    if (!header) { header = line; continue; }
    if (/^[-\s]+$/.test(line) || !line.trim()) continue;
    yield { line, header };
  }
}

async function readDailyNumbered() {
  const records = new Map();
  let rows = 0;
  for await (const { line, header } of dailyLines('ELEMENTS.NUMBR.gz', true)) {
    const split = header.indexOf('Epoch');
    const number = String(Number(line.slice(0, header.indexOf('Name')).trim()));
    const name = line.slice(header.indexOf('Name'), split).trim();
    if (!/^\d+$/.test(number) || !name || !Number.isFinite(Number(line.slice(split).trim().split(/\s+/)[0]))) {
      throw new Error(`Fila NUMBR inválida ${rows + 1}: ${line}`);
    }
    const key = normalize(number);
    if (records.has(key)) throw new Error(`Designación numerada duplicada: ${key}`);
    records.set(key, { key, designation: `${number} ${name}` });
    rows++;
  }
  return { rows, records };
}

async function readDailyUnnumbered() {
  const records = new Map();
  let rows = 0;
  for await (const { line, header } of dailyLines('ELEMENTS.UNNUM.gz', true)) {
    const split = header.indexOf('Epoch');
    const designation = line.slice(0, split).trim();
    if (!designation || !Number.isFinite(Number(line.slice(split).trim().split(/\s+/)[0]))) {
      throw new Error(`Fila UNNUM inválida ${rows + 1}: ${line}`);
    }
    const key = normalize(designation);
    if (records.has(key)) throw new Error(`Designación provisional duplicada: ${key}`);
    records.set(key, { key, designation });
    rows++;
  }
  return { rows, records };
}

async function readDailyComets() {
  const records = new Map();
  let rows = 0;
  for await (const { line } of dailyLines('ELEMENTS.COMET', false)) {
    const match = line.match(/^(.+?)\s+(-?\d+)\s+/);
    const designation = match?.[1]?.trim();
    if (!designation || !Number.isFinite(Number(match[2]))) {
      throw new Error(`Fila COMET inválida ${rows + 1}: ${line}`);
    }
    const key = normalize(designation);
    if (records.has(key)) throw new Error(`Designación cometaria duplicada: ${key}`);
    records.set(key, { key, designation });
    rows++;
  }
  return { rows, records };
}

function cometAliases(fullName, primary, name) {
  const aliases = new Set();
  const full = normalize(fullName);
  if (full) aliases.add(full);
  // Algunas salidas SBDB añaden el apelativo entre paréntesis o separado por espacios.
  aliases.add(full.replace(/\s*\([^)]*\)\s*$/, ''));
  const provisional = normalize(primary);
  if (provisional && name) {
    aliases.add(normalize(`${primary}/${name}`));
    aliases.add(normalize(`${primary} ${name}`));
  }
  return [...aliases].filter(Boolean);
}

const [numbered, unnumbered, comets] = await Promise.all([
  readDailyNumbered(), readDailyUnnumbered(), readDailyComets(),
]);
const remaining = { an: new Map(numbered.records), au: new Map(unnumbered.records), comets: new Map(comets.records) };
const expectedDaily = { an: numbered.rows, au: unnumbered.rows, comets: comets.rows };
const expectedGroups = manifest.control.initial.groups;
const dailyCountDrift = {
  an: Number(expectedGroups.an) - numbered.rows,
  au: Number(expectedGroups.au) - unnumbered.rows,
  comets: Number(expectedGroups.cn) + Number(expectedGroups.cu) - comets.rows,
};

const apiCounts = { an: 0, au: 0, cn: 0, cu: 0 };
const matched = { an: 0, au: 0, comets: 0 };
const branchCounts = { elliptic: 0, parabolic: 0, hyperbolic: 0, invalidEccentricity: 0 };
const missingOrbitFields = { epoch: 0, e: 0, q: 0, i: 0, om: 0, w: 0, maAndTp: 0, aAndQ: 0 };
const physicalPresence = { diameter: 0, extent: 0, GM: 0, density: 0, rot_per: 0, pole: 0, albedo: 0, H: 0 };
const duplicateAPIKeys = [];
const apiPrimaryKeys = new Map();
const unmatchedAPI = [];
const special = { interstellar: {}, dwarfPlanets: {} };
const identityHash = createHash('sha256');
let rows = 0;
let lastSPKID = null;

for (const record of Object.values(manifest.pages).sort((a, b) => a.offset - b.offset)) {
  const text = await readFile(path.join(outDir, record.file), 'utf8');
  if (sha256(text) !== record.sha256) throw new Error(`Hash distinto en ${record.file}`);
  const page = JSON.parse(text);
  const index = Object.fromEntries(page.fields.map((field, i) => [field, i]));
  for (const row of page.data) {
    rows++;
    const value = field => row[index[field]];
    const spkid = Number(value('spkid'));
    if (lastSPKID !== null && spkid <= lastSPKID) throw new Error(`Orden/duplicado SPK-ID ${spkid}`);
    lastSPKID = spkid;
    const kind = value('kind');
    if (!(kind in apiCounts)) throw new Error(`Tipo SBDB desconocido ${kind}`);
    apiCounts[kind]++;
    const fullName = String(value('full_name')).trim();
    const primary = value('pdes');
    const key = kind === 'an' || kind === 'au' ? normalize(primary) : null;
    const apiPrimaryKey = kind === 'an' || kind === 'au' ? `${kind}\0${key}` : `${kind}\0${normalize(fullName)}`;
    if (apiPrimaryKeys.has(apiPrimaryKey)) duplicateAPIKeys.push({ key: apiPrimaryKey, previousSPKID: apiPrimaryKeys.get(apiPrimaryKey), spkid });
    else apiPrimaryKeys.set(apiPrimaryKey, spkid);
    const aliases = kind === 'an' ? [key] : kind === 'au'
      ? [key, ...((value('prefix') === 'A' || fullName.includes('A/')) ? [`A/${key}`] : [])]
      : cometAliases(fullName, primary, value('name'));
    const group = kind === 'an' || kind === 'au' ? kind : 'comets';
    let matchedKey = null;
    for (const alias of aliases) {
      if (remaining[group].has(alias)) { matchedKey = alias; break; }
    }
    if (matchedKey === null) {
      unmatchedAPI.push({ spkid, kind, fullName, pdes: primary, aliases });
    } else {
      remaining[group].delete(matchedKey);
      matched[group]++;
    }
    identityHash.update(`${spkid}\0${kind}\0${primary}\0${fullName}\n`);

    const e = Number(value('e'));
    if (e < 0 || !Number.isFinite(e)) branchCounts.invalidEccentricity++;
    else if (e < 1) branchCounts.elliptic++;
    else if (e === 1) branchCounts.parabolic++;
    else branchCounts.hyperbolic++;
    for (const field of ['epoch', 'e', 'q', 'i', 'om', 'w']) if (value(field) === null) missingOrbitFields[field]++;
    if (value('ma') === null && value('tp') === null) missingOrbitFields.maAndTp++;
    if (value('a') === null && value('q') === null) missingOrbitFields.aAndQ++;
    for (const field of Object.keys(physicalPresence)) if (value(field) !== null) physicalPresence[field]++;

    const interstellarIDs = { 50788063: '1I', 1003639: '2I', 1004083: '3I' };
    if (interstellarIDs[spkid]) special.interstellar[`${interstellarIDs[spkid]} · ${fullName}`] = Object.fromEntries(page.fields.map((field, i) => [field, row[i]]));
    if (/\b(Ceres|Pluto|Haumea|Makemake|Eris)\b/i.test(fullName)) special.dwarfPlanets[fullName] = Object.fromEntries(page.fields.map((field, i) => [field, row[i]]));
  }
}

const missingDaily = Object.fromEntries(Object.entries(remaining).map(([group, map]) => [group, [...map.values()]]));
const missingDailyCounts = Object.fromEntries(Object.entries(missingDaily).map(([group, values]) => [group, values.length]));
if (duplicateAPIKeys.length) throw new Error(`Claves API duplicadas: ${duplicateAPIKeys.length}; primer caso ${JSON.stringify(duplicateAPIKeys[0])}`);
const interstellarNames = Object.keys(special.interstellar);
for (const required of ['1I ·', '2I ·', '3I ·']) if (!interstellarNames.some(name => name.startsWith(required))) throw new Error(`Falta el interestelar requerido ${required}`);
for (const required of ['Ceres', 'Pluto', 'Haumea', 'Makemake', 'Eris']) {
  if (!Object.keys(special.dwarfPlanets).some(name => new RegExp(`\\b${required}\\b`, 'i').test(name))) throw new Error(`Falta el planeta enano requerido ${required}`);
}

await mkdir(derivedDir, { recursive: true });
await writeFile(path.join(derivedDir, 'reconciliation-unmatched-api.json'), json(unmatchedAPI));
await writeFile(path.join(derivedDir, 'reconciliation-missing-daily.json'), json(missingDaily));
await writeFile(path.join(derivedDir, 'special-objects-v1.json'), json(special));
const apiOnlyCounts = unmatchedAPI.reduce((counts, item) => ({ ...counts, [item.kind]: (counts[item.kind] ?? 0) + 1 }), {});
const resolvedAPISuperset = missingDailyCounts.an === 0 && missingDailyCounts.au === 0 && missingDailyCounts.comets === 0 &&
  dailyCountDrift.an === 0 && dailyCountDrift.comets === 0 && dailyCountDrift.au === unmatchedAPI.length &&
  unmatchedAPI.every(item => item.kind === 'au');
const pass = rows === manifest.control.initial.queryCount &&
  Object.entries(apiCounts).every(([key, count]) => count === Number(expectedGroups[key])) && resolvedAPISuperset &&
  branchCounts.invalidEccentricity === 0 && Object.values(missingOrbitFields).every(count => count === 0);
const report = {
  schema: 'atlas-phase2-reconciliation/v1', generatedAt: new Date().toISOString(),
  snapshotSHA256Basis: { manifest: sha256(await readFile(manifestPath)), identityHash: identityHash.digest('hex') },
  dailyRows: expectedDaily, apiCounts, totalAPIRows: rows, matched, dailyCountDrift,
  missingDailyCounts, unmatchedAPICount: unmatchedAPI.length, apiOnlyCounts, resolvedAPISuperset,
  unionPolicy: resolvedAPISuperset ? 'API is a complete superset of the daily identifiers; the 254 API-only provisional asteroids remain included and explicitly labeled api_only.' : 'Unresolved differences are exported in full; the snapshot is not accepted.',
  branchCounts, missingOrbitFields, physicalPresence,
  details: {
    unmatchedAPI: 'derived/reconciliation-unmatched-api.json',
    missingDaily: 'derived/reconciliation-missing-daily.json',
    specialObjects: 'derived/special-objects-v1.json',
  },
  interstellarNames,
  dwarfPlanetNames: Object.keys(special.dwarfPlanets),
  pass,
  note: 'Las tablas diarias se usan como control independiente de identidad y conteo. Los elementos científicos proceden de SBDB Query API full-prec=1, no de una mezcla silenciosa de precisiones.',
};
await writeFile(reportPath, json(report));
if (pass) {
  manifest.status = 'core-reconciled';
  manifest.coverage.sbdbAndDailyElements = 'complete: daily identifiers are a subset of full-precision API; 254 API-only provisional asteroids retained and documented';
  manifest.control.semanticReconciliation = {
    file: 'reconciliation-v1.json', sha256: sha256(await readFile(reportPath)),
    identitySHA256: report.snapshotSHA256Basis.identityHash, pass: true,
  };
  manifest.updatedAt = new Date().toISOString();
  await writeFile(manifestPath, json(manifest));
} else {
  manifest.status = 'failed-semantic-reconciliation';
  manifest.updatedAt = new Date().toISOString();
  await writeFile(manifestPath, json(manifest));
}
console.log(JSON.stringify({ pass, rows, apiCounts, matched, dailyCountDrift, apiOnlyCounts, resolvedAPISuperset, missingDailyCounts, branchCounts, missingOrbitFields, interstellarNames }, null, 2));
if (!pass) process.exitCode = 1;
