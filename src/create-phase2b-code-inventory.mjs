import { createHash } from 'node:crypto';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile } from './phase2-evidence-lib.mjs';
import { codeInventoryPaths } from './phase2b-code-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'data/phase2b/code-inventory-v1.json');
const files = [];
for (const relative of await codeInventoryPaths(root)) {
  const file = path.join(root, relative);
  const info = await stat(file);
  files.push({ path: relative, bytes: info.size, sha256: await hashFile(file) });
}
const inventory = {
  schema: 'atlas-phase2b-code-inventory/v1',
  generatedAt: new Date().toISOString(),
  policy: 'Inventario regenerable: separado de la evidencia inmutable 2A. Incluye el código 2A antes mezclado en SHA256SUMS y los módulos nuevos 2B; no congela el desarrollo.',
  fileCount: files.length,
  files,
};
const serialized = `${JSON.stringify(inventory, null, 2)}\n`;
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, serialized);
console.log(JSON.stringify({ schema: inventory.schema, fileCount: files.length, sha256: createHash('sha256').update(serialized).digest('hex') }, null, 2));
