import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { smallBodyState } from './small-body.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = path.resolve(root, 'data/phase2');
const horizonsDir = path.join(outDir, 'horizons');
const manifestPath = path.join(outDir, 'snapshot-v1.json');
const reportPath = path.join(outDir, 'horizons-validation-v1.json');
const offline = process.argv.includes('--offline');
const refresh = process.argv.includes('--refresh');
const checkOnly = process.argv.includes('--check');
const writeV2Evidence = process.argv.includes('--write-v2-evidence');
if (checkOnly && !offline) throw new Error('--check exige --offline y no permite descargas ni escrituras');
if (writeV2Evidence && (!offline || checkOnly || refresh)) throw new Error('--write-v2-evidence exige --offline sin --check ni --refresh');
const API = 'https://ssd.jpl.nasa.gov/api/horizons.api';
const THRESHOLDS = Object.freeze({ epochPositionAU: 1e-6, epochVelocityAUDay: 1e-8, finiteAtEpochPlus30Days: true });
const json = value => JSON.stringify(value, null, 2) + '\n';
const sha256 = value => createHash('sha256').update(value).digest('hex');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const special = JSON.parse(await readFile(path.join(outDir, 'derived/special-objects-v1.json'), 'utf8'));
const apiOnly = JSON.parse(await readFile(path.join(outDir, 'derived/reconciliation-unmatched-api.json'), 'utf8'));
const apiOnlyIDs = new Set(apiOnly.map(record => Number(record.spkid)));
const strata = Object.fromEntries(['an', 'au', 'cn', 'cu', 'TNO', 'NEO', 'elliptic', 'parabolic', 'hyperbolic', 'api_only'].map(key => [key, new Map()]));
const strataCounts = Object.fromEntries(Object.keys(strata).map(key => [key, 0]));

function offer(stratum, record) {
  strataCounts[stratum]++;
  const spkid = Number(record.spkid);
  const score = sha256(`${stratum}:${spkid}`).slice(0, 16);
  const candidates = strata[stratum];
  candidates.set(spkid, { spkid, score, record });
  if (candidates.size > 4) {
    const worst = [...candidates.values()].sort((a, b) => b.score.localeCompare(a.score))[0];
    candidates.delete(worst.spkid);
  }
}

for (const pageRecord of Object.values(manifest.pages).sort((a, b) => a.offset - b.offset)) {
  const page = JSON.parse(await readFile(path.join(outDir, pageRecord.file), 'utf8'));
  for (const row of page.data) {
    const record = Object.fromEntries(page.fields.map((field, index) => [field, row[index]]));
    const kind = record.kind;
    offer(kind, record);
    if (record.class === 'TNO') offer('TNO', record);
    if (record.neo === true || record.neo === 'Y') offer('NEO', record);
    const e = Number(record.e);
    offer(e < 1 ? 'elliptic' : e === 1 ? 'parabolic' : 'hyperbolic', record);
    if (apiOnlyIDs.has(Number(record.spkid))) offer('api_only', record);
  }
}

const selected = new Map();
const selectionLabels = new Map();
function include(record, label) {
  const spkid = Number(record.spkid);
  selected.set(spkid, record);
  if (!selectionLabels.has(spkid)) selectionLabels.set(spkid, new Set());
  selectionLabels.get(spkid).add(label);
}
for (const collection of [special.interstellar, special.dwarfPlanets]) {
  for (const [name, record] of Object.entries(collection)) include(record, `special:${name}`);
}
for (const [stratum, candidates] of Object.entries(strata)) {
  for (const { record } of [...candidates.values()].sort((a, b) => a.score.localeCompare(b.score))) include(record, `stratum:${stratum}`);
}

function queryFor(record) {
  const epoch = Number(record.epoch);
  if (Number(record.spkid) === 20134340) return 'https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=134340&full-prec=1';
  const apparition = record.kind === 'cn' || record.kind === 'cu' ? `CAP<${epoch + 0.0001}` : '';
  const params = new URLSearchParams({
    format: 'json', COMMAND: `'DES=${record.spkid};${apparition}'`, OBJ_DATA: 'NO', MAKE_EPHEM: 'YES',
    EPHEM_TYPE: 'VECTORS', CENTER: '@sun', REF_PLANE: 'ECLIPTIC', REF_SYSTEM: 'ICRF',
    OUT_UNITS: 'AU-D', VEC_TABLE: '2', VEC_CORR: 'NONE', TIME_TYPE: 'TDB', TLIST_TYPE: 'JD',
    TLIST: `'${epoch}' '${epoch + 30}'`,
  });
  return `${API}?${params}`;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function download(url) {
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await fetch(url, { headers: { 'user-agent': 'Atlas-Solar-Scientific-Validation/1.0', accept: 'application/json' }, signal: AbortSignal.timeout(120000) });
      const text = await response.text();
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${text.slice(0, 500)}`);
      const payload = JSON.parse(text);
      if (payload.error) throw new Error(`${payload.error} · ${url}`);
      if (!payload.result) throw new Error('Horizons no devolvió result');
      return { payload, text };
    } catch (error) {
      lastError = error;
      if (attempt < 4) await sleep(1000 * 2 ** (attempt - 1));
    }
  }
  throw lastError;
}

const number = '[+-]?(?:\\d+\\.\\d*|\\.\\d+)(?:E[+-]?\\d+)?';
function parseStates(result) {
  const table = result.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!table) throw new Error(`Horizons sin tabla SOE/EOE: ${result.slice(-1000)}`);
  const pattern = new RegExp(`(${number})\\s*=\\s*[^\\n]+\\n\\s*X\\s*=\\s*(${number})\\s+Y\\s*=\\s*(${number})\\s+Z\\s*=\\s*(${number})\\s*\\n\\s*VX\\s*=\\s*(${number})\\s+VY\\s*=\\s*(${number})\\s+VZ\\s*=\\s*(${number})`, 'g');
  return [...table.matchAll(pattern)].map(match => ({
    jd: Number(match[1]), position: match.slice(2, 5).map(Number), velocity: match.slice(5, 8).map(Number),
  }));
}
const distance = (a, b) => Math.hypot(...a.map((value, index) => value - b[index]));

if (!checkOnly) await mkdir(horizonsDir, { recursive: true });
let priorResults = new Map();
try {
  const prior = JSON.parse(await readFile(reportPath, 'utf8'));
  priorResults = new Map(prior.results.map(result => [result.spkid, result]));
} catch { /* Primera adquisición: no hay respuestas previas registradas. */ }
const results = [];
for (const [spkid, record] of [...selected.entries()].sort((a, b) => a[0] - b[0])) {
  const url = queryFor(record);
  const isPlutoReference = spkid === 20134340;
  const file = isPlutoReference ? path.join(outDir, 'derived/pluto-cspice-reference.json') : path.join(horizonsDir, `${spkid}.json`);
  let text, payload, retrievedAt = null;
  const prior = priorResults.get(spkid);
  if (isPlutoReference) {
    text = await readFile(file, 'utf8');
    payload = JSON.parse(text);
    retrievedAt = payload.generatedAt;
  } else if (offline || (!refresh && prior?.query === url)) {
    text = await readFile(file, 'utf8');
    payload = JSON.parse(text);
    retrievedAt = prior?.retrievedAt ?? null;
  } else {
    ({ payload, text } = await download(url));
    retrievedAt = new Date().toISOString();
    await writeFile(file, text);
    await sleep(150);
  }
  const states = isPlutoReference ? payload.states : parseStates(payload.result);
  if (states.length !== 2) throw new Error(`${spkid}: se esperaban dos estados de referencia, recibidos ${states.length}`);
  const epoch = Number(record.epoch);
  const ownEpoch = smallBodyState(record, epoch);
  const ownLater = smallBodyState(record, epoch + 30);
  const positionErrorAU = distance(ownEpoch.position, states[0].position);
  const velocityErrorAUDay = distance(ownEpoch.velocity, states[0].velocity);
  const plus30PositionDeltaAU = distance(ownLater.position, states[1].position);
  const plus30VelocityDeltaAUDay = distance(ownLater.velocity, states[1].velocity);
  const pass = Math.abs(states[0].jd - epoch) < 1e-7 && Math.abs(states[1].jd - epoch - 30) < 1e-7 &&
    positionErrorAU <= THRESHOLDS.epochPositionAU && velocityErrorAUDay <= THRESHOLDS.epochVelocityAUDay &&
    [...ownLater.position, ...ownLater.velocity, ...states[1].position, ...states[1].velocity].every(Number.isFinite);
  results.push({
    spkid, fullName: String(record.full_name).trim(), kind: record.kind, class: record.class,
    referenceMode: isPlutoReference ? 'CSPICE_N0067 conics from the SBDB solution; PLU060 is not substituted' : 'Horizons current catalog solution',
    orbitID: record.orbit_id, epochJDTDB: epoch, branch: ownEpoch.branch,
    strata: [...selectionLabels.get(spkid)], referenceVersion: payload.signature?.version ?? null,
    query: url, responseFile: isPlutoReference ? 'derived/pluto-cspice-reference.json' : `horizons/${spkid}.json`, responseSHA256: sha256(text), retrievedAt,
    sbdbElements: record, horizonsStates: states,
    epochErrors: { positionAU: positionErrorAU, velocityAUDay: velocityErrorAUDay },
    twoBodyMinusHorizonsAtEpochPlus30Days: { positionAU: plus30PositionDeltaAU, velocityAUDay: plus30VelocityDeltaAUDay },
    pass,
  });
  console.log(`${pass ? 'OK' : 'FALLO'} ${spkid} ${String(record.full_name).trim()} · ${ownEpoch.branch} · Δr(epoch)=${positionErrorAU.toExponential(3)} AU · Δr(+30d)=${plus30PositionDeltaAU.toExponential(3)} AU`);
}

const failures = results.filter(result => !result.pass);
const maxEpochPositionAU = Math.max(...results.map(result => result.epochErrors.positionAU));
const maxEpochVelocityAUDay = Math.max(...results.map(result => result.epochErrors.velocityAUDay));
const maxPlus30PositionDeltaAU = Math.max(...results.map(result => result.twoBodyMinusHorizonsAtEpochPlus30Days.positionAU));
const report = {
  schema: writeV2Evidence ? 'atlas-phase2b-horizons-validation/v2' : 'atlas-phase2-horizons-validation/v1', generatedAt: new Date().toISOString(), offlineReplay: offline,
  ...(writeV2Evidence ? {
    numericalCorrection: 'Solver v2 casi parabólico: serie sin cancelación, estabilización a precisión de máquina y formas estables para cosh(H)-1, x y r. No se reescribe la evidencia 2A v1.',
    basedOn: 'data/phase2/horizons-validation-v1.json',
    smallBodySHA256: sha256(await readFile(path.join(root, 'src/small-body.js'))),
  } : {}),
  horizonsEndpoint: API, thresholds: THRESHOLDS,
  sampling: {
    policy: 'Up to four lowest SHA-256(stratum:spkid) scores per declared stratum, plus Ceres/Pluto/Haumea/Makemake/Eris and 1I/2I/3I. No random state or post-error substitution.',
    strataCounts, selectedUniqueObjects: results.length,
  },
  summary: {
    total: results.length, passed: results.length - failures.length, failed: failures.length,
    maxEpochPositionAU, maxEpochVelocityAUDay, maxPlus30PositionDeltaAU,
    maxEpochPositionKM: maxEpochPositionAU * 149597870.7,
  },
  scientificWarning: 'At epoch, 47 objects are compared with their current Horizons catalog solution and Pluto with an independent CSPICE_N0067 conics evaluation of its SBDB solution. At +30 days, Horizons measures two-body versus full dynamics for those 47; Pluto is an independent analytic consistency check, not a PLU060 comparison. Differences are not uncertainty bounds.',
  failures, results, pass: failures.length === 0,
};
if (writeV2Evidence) {
  if (!report.pass) throw new Error('No se persiste evidencia v2 con fallos');
  const v2Path = path.join(root, 'data/phase2b/horizons-validation-v2.json');
  const serialized = json(report);
  await mkdir(path.dirname(v2Path), { recursive: true });
  await writeFile(v2Path, serialized);
  await writeFile(v2Path.replace(/\.json$/, '.sha256'), `${sha256(serialized)}  horizons-validation-v2.json\n`);
} else if (!checkOnly) {
  await writeFile(reportPath, json(report));
  if (report.pass) {
    manifest.control.horizonsValidation = {
      file: 'horizons-validation-v1.json', sha256: sha256(await readFile(reportPath)),
      samples: results.length, maxEpochPositionAU, maxEpochVelocityAUDay, maxPlus30PositionDeltaAU,
    };
    manifest.updatedAt = new Date().toISOString();
    await writeFile(manifestPath, json(manifest));
  }
}
console.log(JSON.stringify({ pass: report.pass, readOnly: checkOnly, summary: report.summary, thresholds: THRESHOLDS }, null, 2));
if (!report.pass) process.exitCode = 1;
