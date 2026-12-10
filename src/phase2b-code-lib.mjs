import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { posix, readJSON } from './phase2-evidence-lib.mjs';

export async function codeInventoryPaths(root) {
  const legacy = await readJSON(path.join(root, 'data/phase2/SHA256SUMS.json'));
  const paths = new Set(Object.keys(legacy.code));
  for (const extra of ['src/data.js', 'src/ephemeris.js', 'src/main.js', 'src/template.html', 'src/styles.css', 'src/catalog-layer.js', 'src/catalog-position-worker.js', 'src/catalog-ui.js', 'src/scene.js', 'src/test-catalog-picking.mjs', 'ephemeris/tests/horizons-compare.mjs', 'audit_textures.py', 'parse_satellite_physical.py', 'verify_near_parabolic_mpmath.py']) paths.add(extra);
  const scan = async (directory, prefix) => {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const relative = `${prefix}/${entry.name}`;
      if (/phase2b|phase[3-7]|identity-crosswalk|catalog-binary|phase2-evidence|phase2-massive|modular-|gravity|galaxy|galactic|gizmo|camera-safety|interior/.test(entry.name) && /\.(?:mjs|js|html|json)$/.test(entry.name)) paths.add(relative);
    }
  };
  await scan(path.join(root, 'src'), 'src');
  await scan(path.join(root, 'research'), 'research');
  return [...paths].sort((a, b) => a.localeCompare(b));
}

export function normalizeCodePath(value) {
  const normalized = posix(value);
  if (!normalized || normalized.startsWith('/') || normalized.includes('../') || normalized.endsWith('/..') || normalized.includes('\\')) throw new Error(`Ruta de código inválida: ${value}`);
  return normalized;
}
