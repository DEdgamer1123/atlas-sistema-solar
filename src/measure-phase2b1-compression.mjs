import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { stat, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createBrotliCompress, createGzip, constants } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const generated = path.join(root, 'research/phase2b1-prototype/generated');
const manifest = await readJSON(path.join(generated, 'chunk-manifest.json'));
const results = [];
async function compress(name, inputs, algorithm) {
  const output = path.join(generated, name);
  const started = performance.now();
  const source = Readable.from((async function* () { for (const input of inputs) yield* createReadStream(input); })());
  const compressor = algorithm === 'gzip'
    ? createGzip({ level: 9 })
    : createBrotliCompress({ params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 22 } });
  await pipeline(source, compressor, createWriteStream(output));
  const info = await stat(output);
  const result = { file: name, algorithm, level: algorithm === 'gzip' ? 9 : 11, brotliWindow: algorithm === 'brotli' ? 22 : null, bytes: info.size, sha256: await hashFile(output), elapsedMs: performance.now() - started };
  results.push(result);
  console.log(JSON.stringify(result));
}
const container = path.join(generated, 'catalog.atlasbin');
await compress('catalog.atlasbin.gz', [container], 'gzip');
await compress('catalog.atlasbin.br', [container], 'brotli');
const chunkFiles = manifest.chunks.map(chunk => path.join(generated, chunk.file));
await compress('classic-chunks-concatenated.js.gz', chunkFiles, 'gzip');
await compress('classic-chunks-concatenated.js.br', chunkFiles, 'brotli');
const report = {
  schema: 'atlas-phase2b1-compression/v1', generatedAt: new Date().toISOString(),
  inputs: {
    container: { bytes: manifest.totalBinaryBytes, sha256: manifest.container.sha256 },
    classicChunks: { bytes: manifest.totalScriptBytes, count: manifest.chunkCount, encoding: manifest.chunkEncoding, note: 'Concatenación solo para medir compresión; no es un archivo runtime.' },
  },
  results,
  ratios: Object.fromEntries(results.map(result => [result.file, {
    ofContainer: result.file.startsWith('catalog.') ? result.bytes / manifest.totalBinaryBytes : null,
    ofClassicScripts: result.file.startsWith('classic-') ? result.bytes / manifest.totalScriptBytes : null,
  }])),
  runtimeNote: 'Los chunks gzip-base64 ya contienen su propio gzip y se descomprimen con DecompressionStream. Los archivos .gz/.br de este informe son comparativas de almacenamiento; file:// no negocia Content-Encoding ni descomprime scripts automáticamente.',
};
await writeFile(path.join(root, 'research/phase2b1-prototype/compression-measurements.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({ schema: report.schema, results: report.results.map(result => ({ file: result.file, bytes: result.bytes, elapsedMs: result.elapsedMs })) }, null, 2));
