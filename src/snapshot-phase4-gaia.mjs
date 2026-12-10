import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'data/phase4');
const rawDir = path.join(output, 'raw');
await mkdir(rawDir, { recursive: true });
const endpoint = 'https://gaia.ari.uni-heidelberg.de/tap/sync';
const query = 'SELECT source_id, ra, dec, parallax, parallax_error, pmra, pmdec, radial_velocity, phot_g_mean_mag, ruwe, random_index FROM gaiadr3.gaia_source WHERE parallax > 20 ORDER BY random_index';
const manifestPath = path.join(output, 'gaia-dr3-snapshot-v1.json');
const csvPath = path.join(rawDir, 'gaia-dr3-parallax-gt20.csv');
if (process.argv.includes('--verify')) {
  const manifest = await readJSON(manifestPath);
  const bytes = await readFile(csvPath);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.responseSHA256);
  assert.equal(bytes.length, manifest.bytes);
  assert.equal(manifest.rowCount, manifest.acceptedRows);
  assert.equal(manifest.query, query);
  assert.equal(manifest.limitUsed, false);
  console.log(JSON.stringify({ schema: manifest.schema, rowCount: manifest.rowCount, bytes: manifest.bytes, sha256: manifest.responseSHA256, pass: true }, null, 2));
} else {
  const body = new URLSearchParams({ REQUEST: 'doQuery', LANG: 'ADQL', FORMAT: 'csv', QUERY: query });
  const response = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded; charset=utf-8', accept: 'text/csv' }, body, signal: AbortSignal.timeout(900000) });
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!response.ok) throw new Error(`Gaia TAP ${response.status}: ${bytes.toString('utf8').slice(0, 2000)}`);
  const text = bytes.toString('utf8');
  if (text.startsWith('<?xml') || text.startsWith('<VOTABLE')) throw new Error(`Gaia devolvió XML/error en vez de CSV: ${text.slice(0, 1000)}`);
  const lines = text.trimEnd().split('\n');
  const header = lines[0].split(',');
  for (const field of ['source_id', 'ra', 'dec', 'parallax', 'pmra', 'pmdec', 'radial_velocity', 'random_index']) assert(header.includes(field), `Falta ${field}: ${JSON.stringify(header)}`);
  const rowCount = lines.length - 1;
  assert(rowCount > 1000, 'Consulta Gaia incompleta');
  const parallaxIndex = header.indexOf('parallax'), randomIndex = header.indexOf('random_index');
  let previous = -1;
  for (let index = 1; index < lines.length; index++) {
    const cells = lines[index].split(',');
    assert(Number(cells[parallaxIndex]) > 20, `Fila no aceptada ${index}`);
    const current = BigInt(cells[randomIndex]);
    assert(current >= previous, `random_index desordenado en ${index}`);
    previous = current;
  }
  await writeFile(csvPath, bytes);
  const manifest = {
    schema: 'atlas-phase4-gaia-dr3-snapshot/v1', generatedAt: new Date().toISOString(),
    endpoint, method: 'POST', request: { REQUEST: 'doQuery', LANG: 'ADQL', FORMAT: 'csv', QUERY: query }, query,
    status: response.status, headers: Object.fromEntries(response.headers.entries()),
    bytes: bytes.length, responseSHA256: createHash('sha256').update(bytes).digest('hex'), rowCount, acceptedRows: rowCount,
    predicate: 'parallax > 20 mas', limitUsed: false, ordering: 'random_index ascending', randomIndexBlocksVerified: true,
    columns: header, nullPolicy: 'CSV empty cells remain null; never zero-inferred', realMobileValidated: false, physicalMemoryCertified: false,
  };
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(JSON.stringify({ schema: manifest.schema, rowCount, bytes: manifest.bytes, sha256: manifest.responseSHA256, file: 'data/phase4/raw/gaia-dr3-parallax-gt20.csv' }, null, 2));
}
