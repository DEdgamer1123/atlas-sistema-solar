import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHASE7_REGRESSION_COMMANDS } from './phase7-regression.mjs';
import { createPhase7Manifest, writePhase7Manifest } from './phase7-final-lib.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = await createPhase7Manifest(root, PHASE7_REGRESSION_COMMANDS);
await writePhase7Manifest(root, manifest);
console.log(JSON.stringify({
  schema: manifest.schema, status: manifest.status, atlas100: manifest.atlas100,
  applicationSHA256: manifest.applicationSHA256, originalSHA256: manifest.originalSHA256,
  failures: manifest.failures, captures: manifest.captures.length, logs: manifest.logs.length,
  realMobileValidated: false, physicalMemoryCertified: false,
}, null, 2));
if (manifest.failures.length > 0 || manifest.atlas100 !== true) process.exitCode = 1;
