import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { REQUIRED_SOURCE_FIELDS, SOURCE_MANIFEST_SCHEMA } from './interiors-contract.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const text = value => typeof value === 'string' && value.trim().length > 0;

function challengeFailures(relative, bytes) {
  const failures = [];
  const extension = path.extname(relative).toLowerCase();
  if (extension === '.pdf' && bytes.subarray(0, 5).toString('ascii') !== '%PDF-') failures.push(`${relative}: no es un PDF válido`);
  if (['.jpg', '.jpeg'].includes(extension) && !(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) failures.push(`${relative}: no es un JPEG válido`);
  if (extension === '.png' && !bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) failures.push(`${relative}: no es un PNG válido`);
  if (['.html', '.htm', '.txt'].includes(extension)) {
    const beginning = bytes.subarray(0, 131072).toString('utf8').toLowerCase();
    const forbidden = [
      ['preparing to download', 'página intermedia de descarga'],
      ['<title>just a moment', 'challenge Cloudflare'],
      ['cf-chl-', 'challenge Cloudflare'],
      ['<title>captcha', 'captcha'],
      ['<title>sign in', 'login'],
      ['<title>403 forbidden', 'error 403'],
      ['<title>access denied', 'error de acceso'],
    ];
    for (const [needle, reason] of forbidden) if (beginning.includes(needle)) failures.push(`${relative}: snapshot inválido (${reason})`);
    if (/ice-giants-sd0[1-7]\.txt$/i.test(relative)) failures.push(`${relative}: archivo “Preparing to download” prohibido como dataset`);
  }
  return failures;
}

export async function verifyInteriorSourceManifest(root, data, manifest) {
  const failures = [];
  if (manifest?.schema !== SOURCE_MANIFEST_SCHEMA) failures.push(`Manifest: schema debe ser ${SOURCE_MANIFEST_SCHEMA}`);
  if (!Array.isArray(manifest?.sources)) return [...failures, 'Manifest: sources debe ser un array'];
  const records = new Map();
  for (const record of manifest.sources) {
    if (!text(record?.sourceId)) { failures.push('Manifest: sourceId ausente'); continue; }
    if (records.has(record.sourceId)) failures.push(`Manifest: ${record.sourceId} duplicado`);
    records.set(record.sourceId, record);
  }
  for (const sourceId of Object.keys(data.sources ?? {})) if (!records.has(sourceId)) failures.push(`Manifest: falta ${sourceId}`);
  for (const sourceId of records.keys()) if (!Object.prototype.hasOwnProperty.call(data.sources ?? {}, sourceId)) failures.push(`Manifest: ${sourceId} no existe en DATA.sources`);
  const verified = [];
  for (const [sourceId, record] of records) {
    const source = data.sources?.[sourceId];
    if (!source) continue;
    for (const field of REQUIRED_SOURCE_FIELDS) {
      if (!Object.prototype.hasOwnProperty.call(record, field)) failures.push(`Manifest.${sourceId}: falta ${field}`);
      else if (JSON.stringify(record[field]) !== JSON.stringify(source[field])) failures.push(`Manifest.${sourceId}.${field}: difiere de DATA.sources`);
    }
    if (!Number.isInteger(record.bytes) || record.bytes < 0) failures.push(`Manifest.${sourceId}.bytes: entero no negativo obligatorio`);
    if (!['full-document', 'official-page'].includes(record.snapshotStatus)) continue;
    if (!text(record.snapshot) || path.isAbsolute(record.snapshot)) { failures.push(`Manifest.${sourceId}: snapshot debe ser ruta relativa local`); continue; }
    const absolute = path.resolve(root, record.snapshot);
    if (!absolute.startsWith(`${path.resolve(root)}${path.sep}`)) { failures.push(`Manifest.${sourceId}: snapshot fuera del proyecto`); continue; }
    if (/saturn-ni-2020\.pdf$/i.test(record.snapshot)) failures.push(`Manifest.${sourceId}: saturn-ni-2020.pdf falló con 403 y no es evidencia`);
    try {
      const [bytes, info] = await Promise.all([readFile(absolute), stat(absolute)]);
      if (info.size !== record.bytes) failures.push(`Manifest.${sourceId}: bytes declarados ${record.bytes}, reales ${info.size}`);
      const digest = sha256(bytes);
      if (digest !== record.snapshotSHA256) failures.push(`Manifest.${sourceId}: SHA-256 declarado ${record.snapshotSHA256}, real ${digest}`);
      failures.push(...challengeFailures(record.snapshot, bytes).map(failure => `${sourceId}: ${failure}`));
      verified.push({ sourceId, snapshot: record.snapshot, bytes: info.size, sha256: digest });
    } catch (error) {
      failures.push(`Manifest.${sourceId}: snapshot ilegible: ${error.message}`);
    }
  }
  return { failures, verified };
}
