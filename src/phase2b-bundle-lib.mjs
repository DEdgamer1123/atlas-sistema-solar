import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const relativePath = (root, file) => path.relative(root, file).replace(/\\/g, '/');

export async function compileModularBundles(root) {
  const common = {
    absWorkingDir: root,
    bundle: true,
    write: false,
    metafile: true,
    format: 'iife',
    target: ['chrome110', 'firefox110', 'safari16'],
    minify: true,
  };
  const [runtime, positionWorker, app] = await Promise.all([
    build({ ...common, entryPoints: [path.join(root, 'research/phase2b-modular-browser-entry.js')] }),
    build({ ...common, entryPoints: [path.join(root, 'src/catalog-position-worker.js')] }),
    build({
      ...common,
      entryPoints: [path.join(root, 'src/main.js')],
      loader: { '.jpg': 'dataurl', '.png': 'dataurl', '.jplbin': 'binary' },
      legalComments: 'inline',
    }),
  ]);
  return { runtime, positionWorker, app };
}

export function esbuildInputFiles(root, bundles) {
  const files = new Set();
  const byBundle = {};
  for (const [name, result] of Object.entries(bundles)) {
    const inputs = Object.keys(result.metafile?.inputs ?? {});
    assert(inputs.length > 0, `esbuild no devolvió metafile.inputs para ${name}`);
    byBundle[name] = inputs.map(input => relativePath(root, path.resolve(root, input))).sort();
    for (const input of inputs) files.add(path.resolve(root, input));
  }
  return { files: [...files].sort(), byBundle };
}

export async function renderModularArtifacts(root, bundles, frozenShell = null) {
  const runtimeBytes = Buffer.from(bundles.runtime.outputFiles[0].text, 'utf8');
  const positionWorkerSource = bundles.positionWorker.outputFiles[0].text;
  const positionWorkerBytes = Buffer.from(`globalThis.__ATLAS_POSITION_WORKER_SOURCE__=${JSON.stringify(positionWorkerSource)};\n`, 'utf8');
  const [template, styles] = frozenShell ?? await Promise.all([
    readFile(path.join(root, 'src/template.html'), 'utf8'),
    readFile(path.join(root, 'src/styles.css'), 'utf8'),
  ]);
  const script = bundles.app.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const modularScripts = '<script>globalThis.__ATLAS_MODULAR_AUTO_SPK__=true;</script><script src="manifest.js"></script><script src="modular-runtime.iife.js"></script><script src="position-worker.js"></script>';
  const html = template
    .replace('/*__STYLES__*/', () => styles)
    .replace('/*__JPL_PAYLOAD__*/', () => '')
    .replace('<script>/*__SCRIPT__*/</script>', () => `${modularScripts}<script>${script}</script>`);
  const applicationBytes = Buffer.from(html, 'utf8');
  return { runtimeBytes, positionWorkerBytes, applicationBytes, html };
}

export function artifactHashes(artifacts) {
  return {
    application: sha256(artifacts.applicationBytes),
    positionWorker: sha256(artifacts.positionWorkerBytes),
    runtime: sha256(artifacts.runtimeBytes),
  };
}

export async function fingerprintBuildInputs(root, files) {
  const records = [];
  for (const file of [...files].sort()) {
    const [info, sha] = await Promise.all([stat(file), hashFile(file)]);
    records.push({ path: relativePath(root, file), bytes: info.size, sha256: sha });
  }
  return records;
}

export async function assertCurrentBuildInputs(root, snapshot) {
  const failures = [];
  for (const input of snapshot.inputs) {
    const file = path.resolve(root, input.path);
    try {
      const [info, sha] = await Promise.all([stat(file), hashFile(file)]);
      if (info.size !== input.bytes || sha !== input.sha256) {
        failures.push({ path: input.path, expectedBytes: input.bytes, actualBytes: info.size, expectedSHA256: input.sha256, actualSHA256: sha });
      }
    } catch (error) {
      failures.push({ path: input.path, error: error.message });
    }
  }
  assert.equal(failures.length, 0, `Inputs del build modificados tras la build: ${JSON.stringify(failures)}`);
  return failures;
}

export async function verifyBuildReproducibility(root) {
  const output = path.join(root, 'research/phase2b-modular');
  const snapshot = await readJSON(path.join(output, 'build-inputs.json'));
  assert.deepEqual({ node: process.version, platform: process.platform, arch: process.arch }, snapshot.environment, 'Toolchain Node/plataforma/arquitectura distinta');
  await assertCurrentBuildInputs(root, snapshot);
  const firstBundles = await compileModularBundles(root);
  const firstInputs = esbuildInputFiles(root, firstBundles);
  const firstHashes = artifactHashes(await renderModularArtifacts(root, firstBundles));
  const secondBundles = await compileModularBundles(root);
  const secondInputs = esbuildInputFiles(root, secondBundles);
  const secondHashes = artifactHashes(await renderModularArtifacts(root, secondBundles));
  assert.deepEqual(secondInputs.byBundle, firstInputs.byBundle, 'La revisión independiente obtuvo dos grafos esbuild distintos');
  assert.deepEqual(secondHashes, firstHashes, 'La revisión independiente obtuvo dos builds distintos');
  const sealedMetafiles = await readJSON(path.join(output, 'reports/esbuild-metafile.json'));
  for (const name of ['runtime', 'positionWorker', 'app']) {
    assert.deepEqual(firstInputs.byBundle[name], snapshot.esbuildInputs[name], `Lista de inputs esbuild distinta en ${name}`);
    assert.deepEqual(firstBundles[name].metafile, sealedMetafiles.metafiles[name], `Metafile independiente distinto en ${name} (primera)`);
    assert.deepEqual(secondBundles[name].metafile, sealedMetafiles.metafiles[name], `Metafile independiente distinto en ${name} (segunda)`);
  }
  assert.deepEqual(firstHashes, snapshot.reproducibility.first, 'La compilación independiente no reproduce los hashes de la primera build');
  assert.deepEqual(secondHashes, snapshot.reproducibility.second, 'La compilación independiente no reproduce los hashes de la segunda build');
  const completeFiles = new Map();
  for (const artifact of snapshot.generatedArtifacts ?? []) {
    const bytes = await readFile(path.join(output, artifact.path));
    assert.equal(bytes.length, artifact.bytes, `${artifact.path}: tamaño distinto al de la build sellada`);
    assert.equal(sha256(bytes), artifact.sha256, `${artifact.path} no coincide con la build sellada`);
    completeFiles.set(artifact.path, bytes);
  }
  const currentBuildInputs = await readFile(path.join(output, 'build-inputs.json'));
  const buildSession = await readJSON(path.join(output, 'build-session.json'));
  assert.equal(sha256(currentBuildInputs), buildSession.buildInputsSHA256, 'build-session enlaza otro snapshot de inputs');
  completeFiles.set('build-inputs.json', currentBuildInputs);
  const completeHash = createHash('sha256');
  for (const name of [...completeFiles.keys()].sort()) {
    completeHash.update(name, 'utf8');
    completeHash.update('\0', 'utf8');
    completeHash.update(completeFiles.get(name));
    completeHash.update('\0', 'utf8');
  }
  assert.equal(completeHash.digest('hex'), buildSession.completeBuildSHA256, 'La salida completa no reproduce build-session');
  for (const [artifact, key] of [['atlas-light.html', 'application'], ['position-worker.js', 'positionWorker'], ['modular-runtime.iife.js', 'runtime']]) {
    assert.equal(await hashFile(path.join(output, artifact)), firstHashes[key], `${artifact} no coincide con la build en memoria`);
  }
  return {
    schema: 'atlas-phase2b-build-reproducibility-verification/v1',
    readOnly: true,
    inputs: snapshot.inputs.length,
    generatedArtifacts: snapshot.generatedArtifacts?.length ?? 0,
    fullBuildSHA256: snapshot.reproducibility.fullBuildSHA256,
    completeBuildSHA256: buildSession.completeBuildSHA256,
    inputHashesUnchangedAfterRegression: true,
    consecutiveBuildsIdentical: true,
    independentInMemoryBuildIdentical: true,
    independentConsecutiveBuilds: 2,
    hashes: firstHashes,
    pass: true,
  };
}
