import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile } from './phase2-evidence-lib.mjs';
import { assertPhase6BuildReady } from './assert-phase6-build-ready.mjs';
import {
  artifactHashes,
  assertCurrentBuildInputs,
  compileModularBundles,
  esbuildInputFiles,
  fingerprintBuildInputs,
  renderModularArtifacts,
} from './phase2b-bundle-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b-modular');
const staging = path.join(output, '.build-staging');
const lock = path.join(output, '.build-lock');
const inputManifestPaths = [
  'research/phase2b-modular/packages/identity/manifest.json',
  'research/phase2b-modular/reports/sbdb-packages.json',
  'research/phase2b-modular/packages/natural-satellites/manifest.json',
  'research/phase2b-modular/packages/small-body-satellites/manifest.json',
  'research/phase2b-modular/packages/iau-mdc-showers/manifest.json',
  'research/phase2b-modular/packages/spk/manifest.json',
  'research/phase4/packages/gaia-dr3/manifest.json',
  'data/phase6/interior-coverage-v1.json',
  'data/phase6/interiors-scientific-oracles-v1.json',
  'data/phase6/interiors-source-manifest-v1.json',
  'research/phase6/ABSENCE_POLICY_DECISION.json',
  'research/phase6/ABSENCE_POLICY_REVIEW.json',
  'research/phase6/COVERAGE_ROUTE.json',
];
const toolchainPaths = [
  'src/build-phase2b-modular.mjs',
  'src/phase2b-bundle-lib.mjs',
  'src/phase2-evidence-lib.mjs',
  'src/assert-phase6-build-ready.mjs',
  'src/interiors-contract.mjs',
  'src/interiors-oracle.mjs',
  'src/interiors-source-manifest.mjs',
  'src/publication-build-guard.mjs',
  'package.json',
  'package-lock.json',
  'node_modules/esbuild/package.json',
  'node_modules/esbuild/lib/main.js',
  'node_modules/@esbuild/win32-x64/package.json',
  'node_modules/@esbuild/win32-x64/esbuild.exe',
  'node_modules/three/package.json',
];
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8');
const relativePath = file => path.relative(root, file).replace(/\\/g, '/');

function fullBuildHash(artifacts) {
  const hash = createHash('sha256');
  for (const name of [...artifacts.keys()].sort()) {
    hash.update(name, 'utf8');
    hash.update('\0', 'utf8');
    hash.update(artifacts.get(name));
    hash.update('\0', 'utf8');
  }
  return hash.digest('hex');
}

async function main() {
  await assertPhase6BuildReady(root);
  await mkdir(lock);
  try {
    await cp(path.join(root, 'research/phase4/packages/gaia-dr3'), path.join(output, 'packages/gaia-dr3'), { recursive: true });
    // Leer y parsear exactamente los mismos bytes congelados que se usarán en ambas salidas.
    const frozenManifests = await Promise.all(inputManifestPaths.map(async relative => {
      const bytes = await readFile(path.join(root, relative));
      return { relative, bytes, value: JSON.parse(bytes.toString('utf8')) };
    }));
    const [identity, sbdb, natural, small, showers, spk, gaia] = frozenManifests.map(item => item.value);
    const packages = Object.fromEntries([
      identity, natural, small, showers, gaia,
      ...sbdb.blocks.flatMap(block => [block.orbit, block.ficha]),
      ...spk.packages,
    ].map(manifest => [manifest.id, manifest]));
    const originalHTMLPath = path.resolve(root, '..', 'sistema_solar.html');
    const originalSHA256 = await hashFile(originalHTMLPath);
    const originalBytes = (await stat(originalHTMLPath)).size;
    const frozenShell = await Promise.all([
      readFile(path.join(here, 'template.html'), 'utf8'),
      readFile(path.join(here, 'styles.css'), 'utf8'),
    ]);
    const explicitInputs = [
      ...inputManifestPaths.map(relative => path.join(root, relative)),
      ...toolchainPaths.map(relative => path.join(root, relative)),
      path.join(here, 'template.html'),
      path.join(here, 'styles.css'),
      path.join(root, 'logs/phase6-absence-policy/review.log'),
      originalHTMLPath,
    ];

    const createBaseArtifacts = (bundles, artifacts, inputs) => {
      const hashes = artifactHashes(artifacts);
      const manifest = {
        schema: 'atlas-modular-distribution/v2',
        reproducibleBuild: true,
        buildSessionFile: 'build-session.json',
        sbdbBlockRows: 50000, packages, spk,
        application: {
          file: 'atlas-light.html', originalFile: '../sistema_solar.html', originalBytes, originalSHA256,
          bytes: artifacts.applicationBytes.length, sha256: hashes.application,
          shellReductionBytes: originalBytes - artifacts.applicationBytes.length,
        },
        coverage: {
          sbdbRecords: 1593317, identityEntities: identity.entityCount, sourceRecords: identity.sourceRecordCount,
          aliases: identity.aliasCount, aliasCollisionGroups: identity.collisionGroupCount,
          naturalSatelliteRows: 461, naturalSatelliteEntities: 460, naturalPhysicalRecords: 46,
          smallBodySatellites: 537, activeShowers: 947, showerArchiveRows: 1079, showerSolutions: 2199,
          spkTargets: 26, spkSegments: 40, gaiaStars: gaia.recordCount,
        },
        runtime: { file: 'modular-runtime.iife.js', bytes: artifacts.runtimeBytes.length, sha256: hashes.runtime },
        positionWorker: { file: 'position-worker.js', bytes: artifacts.positionWorkerBytes.length, sha256: hashes.positionWorker },
        buildReproducibility: { file: 'build-inputs.json', consecutiveBuilds: 2, identical: true },
      };
      manifest.totalPackageBytes = Object.values(packages).reduce((sum, item) => sum + item.bytes, 0);
      manifest.totalScriptBytes = Object.values(packages).reduce((sum, item) => sum + item.totalScriptBytes, 0);
      manifest.totalChunkCount = Object.values(packages).reduce((sum, item) => sum + item.chunkCount, 0);
      const distribution = {
        schema: 'atlas-modular-distribution-size/v2',
        reproducibleBuild: true,
        buildSessionFile: 'build-session.json',
        application: manifest.application,
        totalPackageBytes: manifest.totalPackageBytes,
        totalScriptBytes: manifest.totalScriptBytes,
        totalChunkCount: manifest.totalChunkCount,
        runtime: manifest.runtime,
        positionWorker: manifest.positionWorker,
        coverage: manifest.coverage,
        buildReproducibility: manifest.buildReproducibility,
      };
      const metafiles = {
        schema: 'atlas-phase2b-esbuild-metafiles/v1',
        absWorkingDir: root,
        inputs: inputs.byBundle,
        metafiles: Object.fromEntries(Object.entries(bundles).map(([name, result]) => [name, result.metafile])),
      };
      return new Map([
        ['atlas-light.html', artifacts.applicationBytes],
        ['modular-runtime.iife.js', artifacts.runtimeBytes],
        ['position-worker.js', artifacts.positionWorkerBytes],
        ['manifest.json', jsonBytes(manifest)],
        ['manifest.js', Buffer.from(`globalThis.__ATLAS_MODULAR_MANIFEST__=${JSON.stringify(manifest)};\n`, 'utf8')],
        ['reports/distribution.json', jsonBytes(distribution)],
        ['reports/esbuild-metafile.json', jsonBytes(metafiles)],
      ]);
    };

    const firstBundles = await compileModularBundles(root);
    const firstArtifacts = await renderModularArtifacts(root, firstBundles, frozenShell);
    const firstHashes = artifactHashes(firstArtifacts);
    const firstInputs = esbuildInputFiles(root, firstBundles);
    const allInputFiles = [...new Set([...firstInputs.files, ...explicitInputs])].sort();
    // Snapshot entre las dos compilaciones, antes de crear la segunda salida completa.
    const inputs = await fingerprintBuildInputs(root, allInputFiles);
    const firstBase = createBaseArtifacts(firstBundles, firstArtifacts, firstInputs);
    const firstFullBuildSHA256 = fullBuildHash(firstBase);

    const secondBundles = await compileModularBundles(root);
    const secondArtifacts = await renderModularArtifacts(root, secondBundles, frozenShell);
    const secondHashes = artifactHashes(secondArtifacts);
    const secondInputs = esbuildInputFiles(root, secondBundles);
    assert.deepEqual(secondInputs.byBundle, firstInputs.byBundle, 'esbuild cambió la lista de inputs entre dos builds consecutivos');
    assert.deepEqual(secondHashes, firstHashes, 'Dos builds consecutivos no reproducen app/Worker/runtime');
    const secondBase = createBaseArtifacts(secondBundles, secondArtifacts, secondInputs);
    const secondFullBuildSHA256 = fullBuildHash(secondBase);
    assert.equal(secondFullBuildSHA256, firstFullBuildSHA256, 'Dos builds completos consecutivos no producen el mismo SHA-256');
    assert.deepEqual([...secondBase.keys()].sort(), [...firstBase.keys()].sort());
    for (const [name, bytes] of firstBase) assert(secondBase.get(name).equals(bytes), `Salida no reproducible: ${name}`);
    const inputsAfterSecondBuild = await fingerprintBuildInputs(root, allInputFiles);
    assert.deepEqual(inputsAfterSecondBuild, inputs, 'Un input cambió entre las dos builds consecutivos');

    const createBuildInputs = (base, fullSHA256) => ({
      schema: 'atlas-phase2b-build-inputs/v1',
      policy: 'Snapshot de inputs reales esbuild metafile:true, shell, toolchain y manifiestos. Toda la regresión debe conservar estos bytes. Este archivo no se incluye en su propio hash.',
      reproducibleBuild: true,
      buildSessionFile: 'build-session.json',
      esbuildMetafile: true,
      esbuildInputs: firstInputs.byBundle,
      explicitInputs: explicitInputs.map(relativePath).sort(),
      inputs,
      inputHashesAfterSecondBuildUnchanged: true,
      environment: { node: process.version, platform: process.platform, arch: process.arch },
      reproducibility: {
        consecutiveBuilds: 2,
        identical: true,
        fullBuildSHA256: fullSHA256,
        first: firstHashes,
        second: secondHashes,
      },
      generatedArtifacts: [...base.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, bytes]) => ({ path: name, bytes: bytes.length, sha256: sha256(bytes) })),
      originalHTML: { bytes: originalBytes, sha256: originalSHA256 },
      realMobileValidated: false,
      physicalMemoryCertified: false,
    });
    const firstBuildInputs = jsonBytes(createBuildInputs(firstBase, firstFullBuildSHA256));
    const secondBuildInputs = jsonBytes(createBuildInputs(secondBase, secondFullBuildSHA256));
    assert(firstBuildInputs.equals(secondBuildInputs), 'El snapshot de reproducibilidad no es byte-idéntico entre builds');

    await rm(staging, { recursive: true, force: true });
    await mkdir(path.join(staging, 'reports'), { recursive: true });
    for (const [name, bytes] of secondBase) {
      const file = path.join(staging, name);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, bytes);
    }
    await writeFile(path.join(staging, 'build-inputs.json'), secondBuildInputs);
    for (const [name, bytes] of secondBase) assert((await readFile(path.join(staging, name))).equals(bytes), `Error de escritura en staging: ${name}`);
    assert((await readFile(path.join(staging, 'build-inputs.json'))).equals(secondBuildInputs));
    const buildInputs = createBuildInputs(secondBase, secondFullBuildSHA256);
    await assertCurrentBuildInputs(root, buildInputs);

    // Publicar solo después de verificar la salida completa y todos los inputs.
    for (const name of [...secondBase.keys(), 'build-inputs.json']) {
      const source = path.join(staging, name);
      const destination = path.join(output, name);
      await mkdir(path.dirname(destination), { recursive: true });
      await rename(source, destination);
    }
    const generatedAt = new Date().toISOString();
    const completeBuildSHA256 = fullBuildHash(new Map([...secondBase, ['build-inputs.json', secondBuildInputs]]));
    const buildSession = {
      schema: 'atlas-phase2b-build-session/v1',
      generatedAt,
      buildInputsSHA256: sha256(secondBuildInputs),
      fullBuildSHA256: secondFullBuildSHA256,
      completeBuildSHA256,
      consecutiveBuildsIdentical: true,
      generatedArtifactsCompared: secondBase.size,
      applicationSHA256: secondHashes.application,
      positionWorkerSHA256: secondHashes.positionWorker,
      runtimeSHA256: secondHashes.runtime,
      originalHTML: { bytes: originalBytes, sha256: originalSHA256 },
      environment: buildInputs.environment,
      realMobileValidated: false,
      physicalMemoryCertified: false,
    };
    await writeFile(path.join(output, 'build-session.json'), jsonBytes(buildSession));
    await rm(staging, { recursive: true, force: true });
    console.log(JSON.stringify({
      schema: 'atlas-modular-distribution/v2', generatedAt,
      packages: Object.keys(packages).length, chunks: secondBase.size && JSON.parse(secondBase.get('manifest.json').toString('utf8')).totalChunkCount,
      applicationBytes: secondArtifacts.applicationBytes.length,
      applicationSHA256: secondHashes.application,
      positionWorkerSHA256: secondHashes.positionWorker,
      runtimeSHA256: secondHashes.runtime,
      fullBuildSHA256: secondFullBuildSHA256,
      completeBuildSHA256,
      buildInputs: inputs.length,
      generatedArtifactsCompared: secondBase.size,
      consecutiveBuildsIdentical: true,
      originalSHA256,
      pass: true,
    }, null, 2));
  } finally {
    await rm(staging, { recursive: true, force: true });
    await rm(lock, { recursive: true, force: true });
  }
}

await main();
