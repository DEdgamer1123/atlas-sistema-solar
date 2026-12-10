import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyBuildReproducibility } from './phase2b-bundle-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const result = await verifyBuildReproducibility(root);
console.log(JSON.stringify(result, null, 2));
