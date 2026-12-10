import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertPhase6BuildReady } from './assert-phase6-build-ready.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const candidates = {};
for (const argument of process.argv.slice(2)) {
  const match = argument.match(/^--(data|coverage|oracle|sourceManifest|route|absenceDecision|absenceReview)=(.+)$/);
  if (match) candidates[match[1]] = path.resolve(match[2]);
}
try {
  const result = await assertPhase6BuildReady(root, candidates);
  console.log(JSON.stringify({ schema: 'atlas-phase6-candidate-verification/v1', candidates, ...result, atlas100: false }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ schema: 'atlas-phase6-candidate-verification/v1', ready: false, candidates, error: error.message, atlas100: false }, null, 2));
  process.exitCode = 1;
}
