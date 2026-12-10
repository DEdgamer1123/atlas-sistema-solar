import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = path.resolve(root, 'data/phase2');
const rawDir = path.join(outDir, 'raw');
const pagesDir = path.join(rawDir, 'sbdb-pages');
const manifestPath = path.join(outDir, 'snapshot-v1.json');
const API_ROOT = 'https://ssd-api.jpl.nasa.gov/sbdb_query.api';
const PAGE_SIZE = 10000;
const CONCURRENCY = 1; // Política SSD: una sola solicitud API simultánea.
const FIELDS = [
  'spkid', 'full_name', 'pdes', 'name', 'kind', 'prefix', 'class', 'neo', 'pha',
  'orbit_id', 'epoch', 'equinox', 'e', 'a', 'q', 'i', 'om', 'w', 'ma', 'tp',
  'n', 'per', 'ad', 'condition_code', 'soln_date', 'source', 'producer', 'data_arc',
  'first_obs', 'last_obs', 'n_obs_used', 'diameter', 'diameter_sigma', 'extent', 'GM',
  'density', 'rot_per', 'pole', 'albedo', 'H', 'G', 'spec_B', 'spec_T',
];

const STATIC_SOURCES = [
  { id: 'elements-numbered', url: 'https://ssd.jpl.nasa.gov/dat/ELEMENTS.NUMBR.gz', file: 'ELEMENTS.NUMBR.gz', publisher: 'NASA/JPL Solar System Dynamics', role: 'daily-numbered-asteroids' },
  { id: 'elements-unnumbered', url: 'https://ssd.jpl.nasa.gov/dat/ELEMENTS.UNNUM.gz', file: 'ELEMENTS.UNNUM.gz', publisher: 'NASA/JPL Solar System Dynamics', role: 'daily-unnumbered-asteroids' },
  { id: 'elements-comets', url: 'https://ssd.jpl.nasa.gov/dat/ELEMENTS.COMET', file: 'ELEMENTS.COMET', publisher: 'NASA/JPL Solar System Dynamics', role: 'daily-comets' },
  { id: 'satellite-mean-elements', url: 'https://ssd.jpl.nasa.gov/sats/elem/sep.html', file: 'satellite-mean-elements.html', publisher: 'NASA/JPL Solar System Dynamics', role: 'natural-satellite-mean-elements' },
  { id: 'satellite-physical-parameters', url: 'https://ssd.jpl.nasa.gov/sats/phys_par/', file: 'satellite-physical-parameters.html', publisher: 'NASA/JPL Solar System Dynamics', role: 'natural-satellite-physical-parameters' },
  { id: 'elements-manifest', url: 'https://ssd.jpl.nasa.gov/dat/elem_files.json', file: 'elem_files.json', publisher: 'NASA/JPL Solar System Dynamics', role: 'daily-elements-count-manifest' },
  { id: 'small-body-satellites', url: 'https://ssd-api.jpl.nasa.gov/sb_sat.api?orb=1&sigma=1&phys-par=1&fullname=1&class=1', file: 'small-body-satellites.json', publisher: 'NASA/JPL Solar System Dynamics', role: 'small-body-satellites-all-confirmation-states' },
  { id: 'meteor-showers-full', url: 'https://iaumdc.astro.sk/downloads/lists_shw_data/streamfulldata.json', file: 'iau-mdc-streamfulldata.json', publisher: 'IAU Meteor Data Center', role: 'meteor-showers-full-solution-archive' },
  { id: 'meteor-showers-established', url: 'https://iaumdc.astro.sk/downloads/lists_shw_data/streamestablisheddata.json', file: 'iau-mdc-streamestablisheddata.json', publisher: 'IAU Meteor Data Center', role: 'meteor-showers-established' },
  { id: 'meteor-showers-working', url: 'https://iaumdc.astro.sk/downloads/lists_shw_data/streamworkingdata.json', file: 'iau-mdc-streamworkingdata.json', publisher: 'IAU Meteor Data Center', role: 'meteor-showers-working' },
  { id: 'interstellar-1i', url: 'https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=1I&alt-des=1&alt-spk=1&full-prec=1&cd-epoch=1&cd-tp=1&phys-par=1&orbit-defs=1', file: 'sbdb-1i.json', publisher: 'NASA/JPL Solar System Dynamics', role: 'interstellar-object-full-record' },
  { id: 'interstellar-2i', url: 'https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=2I&alt-des=1&alt-spk=1&full-prec=1&cd-epoch=1&cd-tp=1&phys-par=1&orbit-defs=1', file: 'sbdb-2i.json', publisher: 'NASA/JPL Solar System Dynamics', role: 'interstellar-object-full-record' },
  { id: 'interstellar-3i', url: 'https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=3I&alt-des=1&alt-spk=1&full-prec=1&cd-epoch=1&cd-tp=1&phys-par=1&orbit-defs=1', file: 'sbdb-3i.json', publisher: 'NASA/JPL Solar System Dynamics', role: 'interstellar-object-full-record' },
];

const sha256 = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value, null, 2) + '\n';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function fileHash(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function exists(file) {
  try { return (await stat(file)).isFile(); } catch { return false; }
}

async function readManifest() {
  if (await exists(manifestPath)) return JSON.parse(await readFile(manifestPath, 'utf8'));
  return {
    schema: 'atlas-phase2-snapshot/v1',
    status: 'acquiring',
    createdAt: new Date().toISOString(),
    snapshotDateUTC: new Date().toISOString().slice(0, 10),
    deterministicOrdering: 'spkid ascending; zero-based limit-from pages of 10000',
    inclusion: 'Every record returned by the unfiltered SBDB Query API; all rows in the three JPL daily element tables.',
    exclusion: 'No object filter. Fragments are included. No meteorite is treated as an orbiting body.',
    api: { url: API_ROOT, version: null, fields: FIELDS, pageSize: PAGE_SIZE, fullPrecision: true },
    staticSources: {},
    pages: {},
    control: {},
    coverage: {
      sbdbAndDailyElements: 'pending',
      naturalSatellites: 'raw-source-acquisition-only',
      smallBodySatellites: 'raw-source-acquired; semantic-reconciliation-pending',
      meteorShowersIAUMDC: 'raw-source-acquired; roster-and-solution-reconciliation-pending',
      interstellarObjects: '1I/2I/3I included in unfiltered SBDB and individual full records; explicit-reconciliation-pending',
    },
    limitations: [
      'SBDB Query API has no server-side transaction token. Counts and strictly increasing SPK-ID order are checked before and after acquisition; a same-count mutation cannot be ruled out by the API alone.',
      'Raw source acquisition does not by itself prove ephemeris accuracy or complete the Phase 2 rendering matrix.',
    ],
  };
}

let manifestSaveChain = Promise.resolve();
function saveManifest(manifest) {
  manifest.updatedAt = new Date().toISOString();
  const serialized = json(manifest);
  manifestSaveChain = manifestSaveChain.then(async () => {
    const temporary = manifestPath + '.tmp';
    await writeFile(temporary, serialized);
    await rename(temporary, manifestPath);
  });
  return manifestSaveChain;
}

async function fetchChecked(url, options = {}, attempts = 5) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 120000);
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          accept: options.accept ?? '*/*',
          'accept-encoding': 'identity',
          'user-agent': 'Atlas-Solar-Scientific-Snapshot/1.0',
        },
      });
      if (!response.ok) {
        const body = (await response.text()).slice(0, 500);
        const error = new Error(`HTTP ${response.status} para ${url}: ${body}`);
        error.retryable = response.status === 429 || response.status >= 500;
        if (!error.retryable) throw error;
        throw error;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt === attempts || error.retryable === false) break;
      await sleep(Math.min(15000, 1000 * 2 ** (attempt - 1)));
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError;
}

function headersJSON(response) {
  return Object.fromEntries(['date', 'last-modified', 'etag', 'content-type', 'content-length']
    .map(key => [key, response.headers.get(key)]).filter(([, value]) => value != null));
}

async function downloadStatic(manifest, source) {
  const target = path.join(rawDir, source.file);
  const prior = manifest.staticSources[source.id];
  if (prior?.sha256 && await exists(target)) {
    const actual = await fileHash(target);
    if (actual !== prior.sha256) throw new Error(`Hash distinto al congelado para ${source.file}: ${actual} != ${prior.sha256}`);
    console.log(`verificado ${source.file} ${actual}`);
    return;
  }
  if (await exists(target) && !prior) throw new Error(`Existe un archivo no registrado; no se sobrescribe: ${target}`);
  const response = await fetchChecked(source.url, { timeoutMs: 180000 });
  const headers = headersJSON(response);
  if (!response.body) throw new Error(`Respuesta sin cuerpo: ${source.url}`);
  const temporary = target + '.tmp';
  const hash = createHash('sha256');
  let bytes = 0;
  await pipeline(Readable.fromWeb(response.body), async function* (sourceStream) {
    for await (const chunk of sourceStream) { hash.update(chunk); bytes += chunk.length; yield chunk; }
  }, createWriteStream(temporary, { flags: 'wx' }));
  await rename(temporary, target);
  manifest.staticSources[source.id] = {
    ...source, retrievedAt: new Date().toISOString(), bytes, sha256: hash.digest('hex'), headers,
  };
  await saveManifest(manifest);
  console.log(`descargado ${source.file} ${bytes} ${manifest.staticSources[source.id].sha256}`);
}

async function getJSON(url) {
  const response = await fetchChecked(url, { accept: 'application/json' });
  const headers = headersJSON(response);
  const text = await response.text();
  const data = JSON.parse(text);
  if (data.code || data.error) throw new Error(`SBDB devolvió un error para ${url}: ${text.slice(0, 500)}`);
  return { data, headers, text };
}

function pageURL(offset) {
  const query = new URLSearchParams({
    fields: FIELDS.join(','), sort: 'spkid', limit: String(PAGE_SIZE),
    'limit-from': String(offset), 'full-prec': '1',
  });
  return `${API_ROOT}?${query}`;
}

function validatePage(payload, offset, expectedCount) {
  if (payload.signature?.version !== '1.0') throw new Error(`Versión SBDB inesperada en página ${offset}`);
  if (JSON.stringify(payload.fields) !== JSON.stringify(FIELDS)) throw new Error(`Campos distintos en página ${offset}`);
  if (payload.count !== expectedCount) throw new Error(`El total cambió durante la descarga: página ${offset}, ${payload.count} != ${expectedCount}`);
  if (!Array.isArray(payload.data) || payload.data.length > PAGE_SIZE) throw new Error(`Página inválida ${offset}`);
  let previous = null;
  for (const row of payload.data) {
    if (row.length !== FIELDS.length) throw new Error(`Fila incompleta en página ${offset}`);
    const id = Number(row[0]);
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error(`SPK-ID inválido en página ${offset}: ${row[0]}`);
    if (previous !== null && id <= previous) throw new Error(`Orden/duplicado SPK-ID en página ${offset}: ${previous} -> ${id}`);
    previous = id;
  }
  if (payload.data.length !== PAGE_SIZE && offset + payload.data.length !== expectedCount) {
    throw new Error(`Página corta prematura ${offset}: ${payload.data.length}`);
  }
  return { firstSPKID: payload.data[0]?.[0] ?? null, lastSPKID: payload.data.at(-1)?.[0] ?? null };
}

async function downloadPage(manifest, offset, expectedCount) {
  const file = `${String(offset / PAGE_SIZE).padStart(6, '0')}.json`;
  const target = path.join(pagesDir, file);
  const key = String(offset);
  const prior = manifest.pages[key];
  if (prior?.sha256 && await exists(target)) {
    if (await fileHash(target) !== prior.sha256) throw new Error(`Hash distinto al congelado: ${file}`);
    return { ...prior, resumed: true };
  }
  if (await exists(target) && !prior) throw new Error(`Existe una página no registrada; no se sobrescribe: ${target}`);
  const url = pageURL(offset);
  const { data, headers, text } = await getJSON(url);
  const range = validatePage(data, offset, expectedCount);
  const temporary = target + '.tmp';
  await writeFile(temporary, text, { flag: 'wx' });
  await rename(temporary, target);
  const record = {
    offset, file: `raw/sbdb-pages/${file}`, url, retrievedAt: new Date().toISOString(),
    bytes: Buffer.byteLength(text), sha256: sha256(text), rows: data.data.length, ...range, headers,
  };
  manifest.pages[key] = record;
  await saveManifest(manifest);
  console.log(`SBDB ${offset + data.data.length}/${expectedCount} · ${record.rows} filas · ${record.sha256.slice(0, 12)}`);
  return record;
}

async function verifyPages(manifest, expectedCount) {
  let rows = 0;
  let previous = null;
  const ordered = Object.values(manifest.pages).sort((a, b) => a.offset - b.offset);
  for (let index = 0; index < Math.ceil(expectedCount / PAGE_SIZE); index++) {
    const offset = index * PAGE_SIZE;
    const record = manifest.pages[String(offset)];
    if (!record) throw new Error(`Falta la página ${offset}; snapshot incompleto`);
    if (record.offset !== offset || record.file !== ordered[index]?.file) throw new Error(`Índice de páginas inconsistente en ${offset}`);
    const text = await readFile(path.join(outDir, record.file), 'utf8');
    if (sha256(text) !== record.sha256) throw new Error(`SHA-256 distinto en ${record.file}`);
    const payload = JSON.parse(text);
    validatePage(payload, offset, expectedCount);
    if (payload.data.length !== record.rows) throw new Error(`Conteo distinto en ${record.file}`);
    const first = Number(payload.data[0]?.[0]);
    if (previous !== null && first <= previous) throw new Error(`Duplicado o solapamiento entre páginas en ${offset}`);
    previous = Number(payload.data.at(-1)?.[0]);
    rows += payload.data.length;
  }
  if (rows !== expectedCount) throw new Error(`Filas SBDB ${rows} != total ${expectedCount}`);
  return { rows, pages: ordered.length, firstSPKID: ordered[0]?.firstSPKID, lastSPKID: ordered.at(-1)?.lastSPKID };
}

async function acquire() {
  await mkdir(pagesDir, { recursive: true });
  const manifest = await readManifest();
  if (manifest.status === 'snapshot-frozen') { await verify(); return; }
  if (manifest.status.startsWith('failed-') && manifest.status !== 'failed-live-catalog-changed') throw new Error(`El snapshot está marcado ${manifest.status}; consérvalo como evidencia y usa un directorio nuevo para otra adquisición.`);
  await saveManifest(manifest);

  for (const source of STATIC_SOURCES) {
    await downloadStatic(manifest, source).catch(error => {
      error.message = `${source.id}: ${error.message}`;
      throw error;
    });
  }

  let expectedCount;
  if (manifest.control.initial?.queryCount) {
    expectedCount = Number(manifest.control.initial.queryCount);
    const initialText = await readFile(path.join(rawDir, 'sbdb-info-count-initial.json'), 'utf8');
    const fieldsText = await readFile(path.join(rawDir, 'sbdb-info-fields.json'), 'utf8');
    if (sha256(initialText) !== manifest.control.initial.countSHA256 || sha256(fieldsText) !== manifest.control.initial.fieldInfoSHA256) {
      throw new Error('Los metadatos iniciales congelados no coinciden con sus hashes');
    }
  } else {
    const countQuery = await getJSON(`${API_ROOT}?info=count`);
    const countGroups = countQuery.data.info?.count;
    if (!countGroups) throw new Error('SBDB info=count no devolvió grupos');
    const groupedTotal = Object.values(countGroups).reduce((sum, value) => sum + Number(value), 0);
    const initialQuery = await getJSON(`${API_ROOT}?fields=spkid&sort=spkid&limit=1&limit-from=0&full-prec=1`);
    expectedCount = Number(initialQuery.data.count);
    if (!Number.isSafeInteger(expectedCount) || expectedCount <= 0 || groupedTotal !== expectedCount) {
      throw new Error(`Conteos SBDB incompatibles: grupos ${groupedTotal}, consulta ${expectedCount}`);
    }
    const fieldInfo = await getJSON(`${API_ROOT}?info=field`);
    await writeFile(path.join(rawDir, 'sbdb-info-count-initial.json'), countQuery.text, { flag: 'wx' });
    await writeFile(path.join(rawDir, 'sbdb-info-fields.json'), fieldInfo.text, { flag: 'wx' });
    manifest.api.version = initialQuery.data.signature?.version ?? null;
    manifest.control.initial = {
      retrievedAt: new Date().toISOString(), queryCount: expectedCount, groupedCount: groupedTotal,
      groups: countGroups, countSHA256: sha256(countQuery.text), fieldInfoSHA256: sha256(fieldInfo.text),
    };
    await saveManifest(manifest);
  }

  const countGroups = manifest.control.initial.groups;
  let nextOffset = 0;
  while (nextOffset < expectedCount) {
    const batch = [];
    for (let index = 0; index < CONCURRENCY && nextOffset + index * PAGE_SIZE < expectedCount; index++) {
      batch.push(downloadPage(manifest, nextOffset + index * PAGE_SIZE, expectedCount));
    }
    await Promise.all(batch);
    nextOffset += batch.length * PAGE_SIZE;
  }

  const verification = await verifyPages(manifest, expectedCount);
  const finalQuery = await getJSON(`${API_ROOT}?fields=spkid&sort=spkid&limit=1&limit-from=0&full-prec=1`);
  const finalCountQuery = await getJSON(`${API_ROOT}?info=count`);
  const finalGroups = finalCountQuery.data.info?.count;
  const finalTotal = Object.values(finalGroups ?? {}).reduce((sum, value) => sum + Number(value), 0);
  await writeFile(path.join(rawDir, 'sbdb-info-count-final.json'), finalCountQuery.text);
  const sameGroups = Boolean(finalGroups) && [...new Set([...Object.keys(countGroups), ...Object.keys(finalGroups)])]
    .every(key => Number(finalGroups[key]) === Number(countGroups[key]));
  if (Number(finalQuery.data.count) !== expectedCount || finalTotal !== expectedCount || !sameGroups) {
    manifest.status = 'failed-live-catalog-changed';
    manifest.control.final = { retrievedAt: new Date().toISOString(), queryCount: finalQuery.data.count, groups: finalGroups };
    await saveManifest(manifest);
    throw new Error('SBDB cambió durante la adquisición; no se congela un catálogo mezclado');
  }
  manifest.control.final = {
    retrievedAt: new Date().toISOString(), queryCount: expectedCount, groupedCount: finalTotal,
    groups: finalGroups, countSHA256: sha256(finalCountQuery.text),
  };
  manifest.control.pageVerification = verification;
  manifest.coverage.sbdbAndDailyElements = 'raw-complete-counts-reconciled; semantic-row-reconciliation-pending';
  manifest.status = manifest.control.semanticReconciliation?.pass ? 'core-reconciled' : 'core-raw-complete';
  await saveManifest(manifest);
  console.log(JSON.stringify({ status: manifest.status, expectedCount, ...verification }, null, 2));
}

async function verify() {
  const manifest = await readManifest();
  for (const source of Object.values(manifest.staticSources)) {
    const actual = await fileHash(path.join(rawDir, source.file));
    if (actual !== source.sha256) throw new Error(`Hash distinto: ${source.file}`);
  }
  if (manifest.control.initial?.queryCount && Object.keys(manifest.pages).length) {
    const result = await verifyPages(manifest, manifest.control.initial.queryCount);
    console.log(JSON.stringify({ status: manifest.status, staticSources: Object.keys(manifest.staticSources).length, ...result }, null, 2));
  } else console.log(JSON.stringify({ status: manifest.status, staticSources: Object.keys(manifest.staticSources).length }, null, 2));
}

const command = process.argv[2] ?? 'acquire';
if (command === 'acquire') await acquire();
else if (command === 'verify') await verify();
else throw new Error(`Comando desconocido: ${command}; usar acquire o verify`);
