import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import path from 'node:path';

export const PHASE2_EXPECTED = Object.freeze({
  rows: 1593317,
  pages: 160,
  pageSize: 10000,
  finalPageRows: 3317,
  staticSources: 13,
  apiCounts: Object.freeze({ an: 895910, au: 693318, cn: 610, cu: 3479 }),
  branchCounts: Object.freeze({ elliptic: 1591028, parabolic: 1763, hyperbolic: 526, invalidEccentricity: 0 }),
  dailyRows: Object.freeze({ an: 895910, au: 693064, comets: 4089 }),
  unmatchedAPI: 254,
  TNO: 8391,
  NEO: 43375,
  PHA: 2554,
});

export const posix = value => value.split(path.sep).join('/');
export const normalizeIdentity = value => String(value).trim().replace(/\s+/g, ' ').toUpperCase();
export const hasValue = value => value !== null && value !== undefined && !(typeof value === 'string' && value.trim() === '');
export const sha256Text = value => createHash('sha256').update(value).digest('hex');

export async function hashFile(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

export async function readJSON(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

export function orderedPages(manifest) {
  return Object.values(manifest.pages).sort((a, b) => a.offset - b.offset);
}

export function rowRecord(fields, row) {
  return Object.fromEntries(fields.map((field, index) => [field, row[index]]));
}

async function* dailyLines(rawDir, file, compressed) {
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

export async function readDailyNumbered(rawDir) {
  const records = new Map();
  for await (const { line, header } of dailyLines(rawDir, 'ELEMENTS.NUMBR.gz', true)) {
    const split = header.indexOf('Epoch');
    const number = String(Number(line.slice(0, header.indexOf('Name')).trim()));
    const name = line.slice(header.indexOf('Name'), split).trim();
    if (!/^\d+$/.test(number) || !name || !Number.isFinite(Number(line.slice(split).trim().split(/\s+/)[0]))) throw new Error('Fila NUMBR inválida');
    const key = normalizeIdentity(number);
    if (records.has(key)) throw new Error(`Designación numerada duplicada: ${key}`);
    records.set(key, { key, designation: `${number} ${name}` });
  }
  return records;
}

export async function readDailyUnnumbered(rawDir) {
  const records = new Map();
  for await (const { line, header } of dailyLines(rawDir, 'ELEMENTS.UNNUM.gz', true)) {
    const split = header.indexOf('Epoch');
    const designation = line.slice(0, split).trim();
    if (!designation || !Number.isFinite(Number(line.slice(split).trim().split(/\s+/)[0]))) throw new Error('Fila UNNUM inválida');
    const key = normalizeIdentity(designation);
    if (records.has(key)) throw new Error(`Designación provisional duplicada: ${key}`);
    records.set(key, { key, designation });
  }
  return records;
}

export async function readDailyComets(rawDir) {
  const records = new Map();
  for await (const { line } of dailyLines(rawDir, 'ELEMENTS.COMET', false)) {
    const match = line.match(/^(.+?)\s+(-?\d+)\s+/);
    const designation = match?.[1]?.trim();
    if (!designation || !Number.isFinite(Number(match[2]))) throw new Error('Fila COMET inválida');
    const key = normalizeIdentity(designation);
    if (records.has(key)) throw new Error(`Designación cometaria duplicada: ${key}`);
    records.set(key, { key, designation });
  }
  return records;
}

export function cometAliases(fullName, primary, name) {
  const aliases = new Set();
  const full = normalizeIdentity(fullName);
  if (full) aliases.add(full);
  aliases.add(full.replace(/\s*\([^)]*\)\s*$/, ''));
  const provisional = normalizeIdentity(primary);
  if (provisional && name) {
    aliases.add(normalizeIdentity(`${primary}/${name}`));
    aliases.add(normalizeIdentity(`${primary} ${name}`));
  }
  return [...aliases].filter(Boolean);
}

export function satelliteText(html) {
  return html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&omega;/g, 'ω').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

export function parseSatelliteMeanElements(html, { recoverGroupFrames = false } = {}) {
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
      const ephemeris = ephemerisMatch ? satelliteText(ephemerisMatch[1]) : null;
      const paragraph = recoverGroupFrames
        ? prefix.match(/<p(?:\s+class="sat-elem-group")?>([\s\S]*?)<br\/><b>Epoch:/)
        : prefix.match(/<p>([\s\S]*?)<br\/><b>Epoch:/);
      const frame = paragraph ? satelliteText(paragraph[1]) : null;
      const headers = [...table.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(match => satelliteText(match[1]));
      const bodies = [...table.matchAll(/<tbody>([\s\S]*?)<\/tbody>/g)];
      let tableRows = 0;
      for (const body of bodies) {
        for (const row of body[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
          const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(match => satelliteText(match[1]));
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

const numberPattern = '[+-]?(?:\\d+\\.\\d*|\\.\\d+)(?:E[+-]?\\d+)?';
export function parseHorizonsStates(result) {
  const table = result.split('$$SOE')[1]?.split('$$EOE')[0];
  if (!table) throw new Error('Horizons sin tabla SOE/EOE');
  const pattern = new RegExp(`(${numberPattern})\\s*=\\s*[^\\n]+\\n\\s*X\\s*=\\s*(${numberPattern})\\s+Y\\s*=\\s*(${numberPattern})\\s+Z\\s*=\\s*(${numberPattern})\\s*\\n\\s*VX\\s*=\\s*(${numberPattern})\\s+VY\\s*=\\s*(${numberPattern})\\s+VZ\\s*=\\s*(${numberPattern})`, 'g');
  return [...table.matchAll(pattern)].map(match => ({
    jd: Number(match[1]), position: match.slice(2, 5).map(Number), velocity: match.slice(5, 8).map(Number),
  }));
}

export function distance(a, b) {
  return Math.hypot(...a.map((value, index) => value - b[index]));
}
