import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const sha = value => createHash('sha256').update(value).digest('hex');
const bufferOf = typed => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);

export async function buildContainer({ magic, schema, header: extraHeader, sections, snapshotSHA256 }) {
  if (Buffer.byteLength(magic, 'ascii') !== 8) throw new Error(`Magic debe tener 8 bytes: ${magic}`);
  const schemaBytes = Buffer.from(JSON.stringify(schema), 'utf8');
  const schemaSHA256 = sha(schemaBytes);
  const layout = [];
  let payloadBytes = 0;
  for (const section of sections) {
    const buffer = section.buffer ?? bufferOf(section.typed);
    const padding = (8 - (payloadBytes % 8)) % 8;
    payloadBytes += padding;
    layout.push({ name: section.name, type: section.type, count: section.count, relativeOffset: payloadBytes, length: buffer.length, paddingBytesBefore: padding });
    payloadBytes += buffer.length;
    section.buffer = buffer;
  }
  const header = { ...schema, ...extraHeader, sectionCount: layout.length, sections: layout };
  let headerBuffer = Buffer.from(JSON.stringify(header), 'utf8');
  const headerPadding = (8 - ((128 + headerBuffer.length) % 8)) % 8;
  if (headerPadding) headerBuffer = Buffer.concat([headerBuffer, Buffer.alloc(headerPadding, 0x20)]);
  const payloadHash = createHash('sha256');
  for (const section of layout) {
    if (section.paddingBytesBefore) payloadHash.update(Buffer.alloc(section.paddingBytesBefore));
    payloadHash.update(sections.find(candidate => candidate.name === section.name).buffer);
  }
  const payloadSHA256 = payloadHash.digest('hex');
  const fixed = Buffer.alloc(128);
  fixed.write(magic, 0, 'ascii');
  fixed.writeUInt16LE(1, 8);
  fixed.writeUInt16LE(0, 10);
  fixed.writeUInt32LE(0x01020304, 12);
  fixed.writeUInt32LE(headerBuffer.length, 16);
  fixed.writeUInt32LE(extraHeader.recordCount ?? extraHeader.entityCount ?? extraHeader.rowCount ?? 0, 20);
  fixed.writeUInt32LE(layout.length, 24);
  fixed.writeUInt32LE(0, 28);
  fixed.write(schemaSHA256, 32, 32, 'hex');
  fixed.write(snapshotSHA256, 64, 32, 'hex');
  fixed.write(payloadSHA256, 96, 32, 'hex');
  const containerHash = createHash('sha256');
  containerHash.update(fixed).update(headerBuffer);
  for (const section of layout) {
    if (section.paddingBytesBefore) containerHash.update(Buffer.alloc(section.paddingBytesBefore));
    containerHash.update(sections.find(candidate => candidate.name === section.name).buffer);
  }
  return {
    magic, schemaSHA256, snapshotSHA256, payloadSHA256, containerSHA256: containerHash.digest('hex'),
    bytes: 128 + headerBuffer.length + payloadBytes, headerBytes: headerBuffer.length,
    fixed, headerBuffer, layout, sections, sectionCount: layout.length,
  };
}

export async function writeClassicPackage({ root, id, kind, container, metadata = {}, chunkBytes = 8 * 1024 * 1024 }) {
  const directory = path.join(root, 'packages', id);
  await mkdir(directory, { recursive: true });
  const chunks = [];
  const full = Buffer.concat([container.fixed, container.headerBuffer, ...container.layout.flatMap(section => [
    ...(section.paddingBytesBefore ? [Buffer.alloc(section.paddingBytesBefore)] : []),
    container.sections.find(candidate => candidate.name === section.name).buffer,
  ])]);
  if (full.length !== container.bytes) throw new Error(`Longitud interna ${id}`);
  if (sha(full) !== container.containerSHA256) throw new Error(`Hash interno ${id}`);
  for (let offset = 0, index = 0; offset < full.length; offset += chunkBytes, index++) {
    const binary = full.subarray(offset, Math.min(offset + chunkBytes, full.length));
    const stored = gzipSync(binary, { level: 9 });
    const base64 = stored.toString('base64');
    const file = `chunk-${String(index).padStart(3, '0')}.js`;
    const script = `globalThis.__ATLAS_MODULAR_CHUNK__(${JSON.stringify(id)},${index},${JSON.stringify(base64)});\n`;
    const scriptBytes = Buffer.from(script, 'utf8');
    await writeFile(path.join(directory, file), scriptBytes);
    chunks.push({
      index, file: `packages/${id}/${file}`, offset, bytes: binary.length, storedBytes: stored.length,
      encoding: 'gzip-base64', base64Length: base64.length,
      binarySHA256: sha(binary), storedSHA256: sha(stored), scriptBytes: scriptBytes.length, scriptSHA256: sha(scriptBytes),
    });
  }
  const manifest = {
    schema: 'atlas-modular-package/v2', id, kind, ...metadata,
    bytes: container.bytes, sha256: container.containerSHA256, payloadSHA256: container.payloadSHA256,
    schemaSHA256: container.schemaSHA256, snapshotSHA256: container.snapshotSHA256,
    headerBytes: container.headerBytes, sectionCount: container.sectionCount,
    chunkCount: chunks.length, totalStoredBytes: chunks.reduce((sum, chunk) => sum + chunk.storedBytes, 0),
    totalScriptBytes: chunks.reduce((sum, chunk) => sum + chunk.scriptBytes, 0), chunks,
  };
  await writeFile(path.join(directory, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await writeFile(path.join(directory, 'manifest.js'), `globalThis.__ATLAS_MODULAR_PACKAGE__(${JSON.stringify(manifest)});\n`);
  return manifest;
}

export async function writeJSONPackage({ root, id, kind, value, schema, metadata, snapshotSHA256 }) {
  const json = Buffer.from(JSON.stringify(value), 'utf8');
  const container = await buildContainer({
    magic: 'ATLJSON1', schema, snapshotSHA256,
    header: { ...metadata, recordCount: metadata.recordCount ?? 0, jsonBytes: json.length },
    sections: [{ name: 'json', type: 'utf8-json', count: metadata.recordCount ?? 0, buffer: json }],
  });
  return writeClassicPackage({ root, id, kind, container, metadata });
}

export async function hashClassicPackage(root, manifest) {
  const parts = [];
  for (const chunk of manifest.chunks) {
    const file = path.join(root, chunk.file);
    const script = await import('node:fs/promises').then(fs => fs.readFile(file));
    if (script.length !== chunk.scriptBytes || sha(script) !== chunk.scriptSHA256) throw new Error(`Script hash ${chunk.file}`);
    const text = script.toString('ascii');
    const start = text.lastIndexOf(',"') + 2;
    const end = text.lastIndexOf('");');
    if (start < 2 || end <= start || !text.startsWith('globalThis.__ATLAS_MODULAR_CHUNK__(')) throw new Error(`Script inválido ${chunk.file}`);
    const stored = Buffer.from(text.slice(start, end), 'base64');
    if (stored.length !== chunk.storedBytes || sha(stored) !== chunk.storedSHA256) throw new Error(`Stored hash ${chunk.file}`);
    const { gunzipSync } = await import('node:zlib');
    const binary = gunzipSync(stored);
    if (binary.length !== chunk.bytes || sha(binary) !== chunk.binarySHA256) throw new Error(`Binary hash ${chunk.file}`);
    parts.push(binary);
  }
  const full = Buffer.concat(parts);
  if (full.length !== manifest.bytes || sha(full) !== manifest.sha256) throw new Error(`Package hash ${manifest.id}`);
  return full;
}

export async function packageFileHashes(root, manifest) {
  const result = [];
  for (const chunk of manifest.chunks) {
    const file = path.join(root, chunk.file);
    const info = await stat(file);
    if (info.size !== chunk.scriptBytes) throw new Error(`Tamaño ${chunk.file}`);
    const hash = createHash('sha256');
    const { createReadStream } = await import('node:fs');
    for await (const chunkBytes of createReadStream(file)) hash.update(chunkBytes);
    if (hash.digest('hex') !== chunk.scriptSHA256) throw new Error(`Hash ${chunk.file}`);
    result.push(chunk.file);
  }
  return result;
}
