import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const result = await build({
  entryPoints: [path.join(here, 'main.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome110', 'firefox110', 'safari16'],
  write: false,
  loader: { '.jpg': 'dataurl', '.png': 'dataurl', '.jplbin': 'binary' },
  legalComments: 'inline'
});
const template = await readFile(path.join(here, 'template.html'), 'utf8');
const styles = await readFile(path.join(here, 'styles.css'), 'utf8');
const script = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const ephemerisPayload = await readFile(path.join(root, 'ephemeris/generated/jpl-1800-2050.jplbin'));
const html = template
  .replace('/*__STYLES__*/', () => styles)
  .replace('/*__JPL_PAYLOAD__*/', () => ephemerisPayload.toString('base64'))
  .replace('/*__SCRIPT__*/', () => script);
await writeFile(path.resolve(root, '..', 'sistema_solar.html'), html);
console.log(`sistema_solar.html: ${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MiB`);
