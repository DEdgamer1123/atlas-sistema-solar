import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const evidenceRoot = path.join(root, 'data/phase2');
const outputRoot = path.join(root, 'data/phase2b');
const outputPath = path.join(outputRoot, 'evidence-inventory-v1.json');
const hashPath = path.join(outputRoot, 'evidence-inventory-v1.sha256');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const posix = value => value.split(path.sep).join('/');

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(target));
    else if (entry.isFile()) files.push(target);
  }
  return files;
}

async function hashFile(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function classification(relative) {
  if (relative.startsWith('data/phase2/raw/sbdb-pages/')) return 'sbdb-page';
  if (relative.startsWith('data/phase2/raw/')) return 'raw-source';
  if (relative.startsWith('data/phase2/horizons/')) return 'horizons-response';
  if (relative.startsWith('data/phase2/derived/')) return 'derived-evidence';
  if (relative.endsWith('SHA256SUMS.json')) return 'legacy-mixed-manifest';
  return 'scientific-report';
}

const files = (await walk(evidenceRoot)).sort((a, b) => posix(a).localeCompare(posix(b)));
const records = [];
for (const file of files) {
  const relative = posix(path.relative(root, file));
  if (relative.includes('..') || path.isAbsolute(relative)) throw new Error(`Ruta no normalizada: ${relative}`);
  const info = await stat(file);
  const record = {
    path: relative,
    bytes: info.size,
    sha256: await hashFile(file),
    class: classification(relative),
  };
  if (relative === 'data/phase2/horizons/20134340.json') {
    record.role = 'diagnostic-only';
    record.diagnostic = 'Respuesta Horizons PLU060; no es la referencia final de Plutón. La referencia validada es derived/pluto-cspice-reference.json (CSPICE_N0067 conics desde SBDB).';
  }
  records.push(record);
}
if (records.length !== 233) throw new Error(`Inventario 2A inesperado: ${records.length} archivos; se exigen 233`);
if (new Set(records.map(record => record.path)).size !== records.length) throw new Error('Rutas duplicadas en el inventario');
for (const required of [
  'data/phase2/derived/pluto-cspice-reference.json',
  'data/phase2/derived/reconciliation-missing-daily.json',
  'data/phase2/derived/reconciliation-unmatched-api.json',
  'data/phase2/derived/special-objects-v1.json',
  'data/phase2/raw/sbdb-info-count-final.json',
  'data/phase2/raw/sbdb-info-count-initial.json',
  'data/phase2/raw/sbdb-info-fields.json',
  'data/phase2/SHA256SUMS.json',
]) if (!records.some(record => record.path === required)) throw new Error(`Falta ${required}`);
if (records.filter(record => record.class === 'horizons-response').length !== 48) throw new Error('Se exigen 48 respuestas Horizons');
if (records.filter(record => record.class === 'sbdb-page').length !== 160) throw new Error('Se exigen 160 páginas SBDB');

const associatedReports = [];
for (const name of ['INFORME_FASE_2A.md', 'report.json', 'desktop-1440x900.png', 'mobile-390x844.png']) {
  const file = path.join(root, 'research/phase2', name);
  const info = await stat(file);
  associatedReports.push({ path: `research/phase2/${name}`, bytes: info.size, sha256: await hashFile(file), class: 'phase2a-associated-report' });
}

const inventory = {
  schema: 'atlas-phase2b-evidence-inventory/v1',
  generatedAt: new Date().toISOString(),
  pathBase: '.build; rutas relativas POSIX, únicas y sin autorreferencia',
  immutablePolicy: 'Los 233 artefactos data/phase2 se verifican por bytes y SHA-256. Los informes asociados se inventarían aparte; su QA puede regenerarse sin alterar los datos científicos.',
  fileCount: records.length,
  files: records,
  associatedReportCount: associatedReports.length,
  associatedReports,
  coverage: {
    rawStaticSources: 13,
    sbdbInfoResponses: 3,
    sbdbPages: 160,
    horizonsResponsesIncludingPlutoDiagnostic: 48,
    derivedFiles: 4,
    topLevelReportsAndLegacyManifest: 5,
  },
  plutoDiagnostic: {
    file: 'data/phase2/horizons/20134340.json',
    role: 'diagnostic-only',
    finalReference: 'data/phase2/derived/pluto-cspice-reference.json',
    reason: 'PLU060 no sustituye la solución SBDB usada en la validación final.',
  },
};
const serialized = json(inventory);
const inventorySHA256 = createHash('sha256').update(serialized).digest('hex');
await mkdir(outputRoot, { recursive: true });
await writeFile(outputPath, serialized, { flag: 'wx' });
await writeFile(hashPath, `${inventorySHA256}  evidence-inventory-v1.json\n`, { flag: 'wx' });
console.log(JSON.stringify({ schema: inventory.schema, fileCount: records.length, associatedReportCount: associatedReports.length, inventorySHA256, output: posix(path.relative(root, outputPath)) }, null, 2));
