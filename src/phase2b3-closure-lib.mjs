import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';

export const PHASE2B3_CAPTURE_CASES = Object.freeze(['level-d', 'parabolic', 'hyperbolic', 'interstellar', 'search-ambiguous']);
export const PHASE2B3_CAPTURE_PROFILES = Object.freeze(['desktop-1440x900', 'mobile-390x844']);
const EXPECTED_PROFILES = ['desktop-1440x900', 'desktop-1920x1080', 'mobile-390x844', 'mobile-320x568'];
const ORIGINAL_HTML_SHA256 = '168fcab1d1addef1373e4901611f66a0129460de281af5402171d71b3b060c31';
export const PHASE2B3_REGRESSION_COMMANDS = Object.freeze([
  ['01-test-phase1', 'npm run test:phase1'],
  ['02-test-phase2', 'npm run test:phase2'],
  ['03-npm-test', 'npm test'],
  ['04-massive', 'node --max-old-space-size=4096 src/test-phase2-massive.mjs'],
  ['05-mpmath', 'python verify_near_parabolic_mpmath.py'],
  ['06-horizons-check', 'node src/validate-phase2-horizons.mjs --offline --check'],
  ['07-evidence', 'node --max-old-space-size=8192 src/verify-phase2-evidence.mjs'],
  ['08-identity', 'node src/test-phase2b-identity.mjs'],
  ['09-sbdb', 'node --max-old-space-size=8192 src/test-phase2b-sbdb.mjs'],
  ['10-aux', 'node src/test-phase2b-aux.mjs'],
  ['11-modular-runs', 'node --max-old-space-size=4096 research/run-phase2b-modular.mjs --runs=3'],
  ['12-emulated', 'node research/run-phase2b-emulated-qa.mjs'],
  ['13-phase2b2', 'node --max-old-space-size=4096 research/run-phase2b2-qa.mjs'],
  ['14-phase2b2-log', 'node research/capture-phase2b2-log.mjs'],
  ['15-picking-pure', 'node src/test-catalog-picking.mjs'],
  ['16-phase2b3', 'node --max-old-space-size=4096 research/run-phase2b3-qa.mjs'],
  ['17-modular-verify', 'node --max-old-space-size=8192 src/verify-phase2b-modular.mjs'],
].map(([id, command]) => Object.freeze({ id, command })));

function validDate(value, label) {
  const milliseconds = Date.parse(value);
  assert(Number.isFinite(milliseconds), `${label} no tiene una fecha ISO válida`);
  return milliseconds;
}

function confinedPath(base, relative, label) {
  assert(typeof relative === 'string' && relative.length > 0 && relative === relative.replaceAll('\\', '/'), `${label}: ruta no POSIX`);
  assert(!path.isAbsolute(relative) && !relative.split('/').includes('..'), `${label}: ruta fuera del árbol permitido`);
  const resolved = path.resolve(base, relative);
  assert(resolved.startsWith(`${path.resolve(base)}${path.sep}`), `${label}: ruta no confinada`);
  return resolved;
}

function assertHardwareFlags(value, label) {
  assert(value && typeof value === 'object', `${label}: falta el nodo de límites`);
  assert.equal(value.realMobileValidated, false, `${label}: realMobileValidated debe ser exactamente false`);
  assert.equal(value.physicalMemoryCertified, false, `${label}: physicalMemoryCertified debe ser exactamente false`);
}

export function assertSupportingEvidence({ browser = null, gpuQA = null, emulationQA = null, applicationSHA256, positionWorkerSHA256, originalSHA256 }) {
  for (const [label, evidence] of [['A/B modular', browser], ['2B.2', gpuQA], ['emulación', emulationQA]]) {
    if (!evidence) continue;
    assert.equal(evidence.pass, true, `${label}: QA sin pass=true`);
    assert.equal(evidence.applicationSHA256, applicationSHA256, `${label}: aplicación distinta`);
    assert.equal(evidence.positionWorkerSHA256, positionWorkerSHA256, `${label}: Worker distinto`);
    assertHardwareFlags(evidence, `${label}/raíz`);
    assertHardwareFlags(evidence.summary ?? evidence, `${label}/resumen`);
    for (const [index, result] of (evidence.results ?? []).entries()) {
      assert.equal(result.realMobileValidated, false, `${label}/resultado ${index}: realMobileValidated`);
      assert.equal(result.physicalMemoryCertified, false, `${label}/resultado ${index}: physicalMemoryCertified`);
    }
  }
  if (browser) {
    assert.equal(browser.originalHTML?.unchanged, true);
    assert.equal(browser.originalHTML?.sha256Before, originalSHA256);
    assert.equal(browser.originalHTML?.sha256After, originalSHA256);
  }
  for (const [label, evidence] of [['2B.2', gpuQA], ['emulación', emulationQA]]) {
    if (evidence) assert.equal(evidence.originalSHA256, originalSHA256, `${label}: producción distinta`);
  }
  return { pass: true };
}

export async function assertIndependentReview({ root, review, closure, qa }) {
  assert(review && typeof review === 'object', 'Falta la revisión independiente 2B.3');
  assert.equal(review.schema, 'atlas-phase2b3-independent-review/v1');
  assert.equal(review.independent, true);
  assert(typeof review.reviewer === 'string' && review.reviewer.length > 0, 'Falta identidad del revisor independiente');
  assert.equal(review.pass, true, 'La revisión independiente no está aprobada');
  assert.equal(review.applicationSHA256, closure.applicationSHA256);
  assert.equal(review.positionWorkerSHA256, closure.positionWorkerSHA256);
  assert.equal(review.originalSHA256, closure.originalSHA256);
  assert.equal(review.phase2b3QASHA256, await hashFile(path.join(root, 'research/phase2b-modular/phase2b3-qa.json')), 'La revisión independiente enlaza otra QA 2B.3');
  assert.equal(review.battery?.commands, PHASE2B3_REGRESSION_COMMANDS.length);
  assert(Array.isArray(review.battery?.entries) && review.battery.entries.length === PHASE2B3_REGRESSION_COMMANDS.length, 'La revisión no contiene los 17 resultados de comandos');
  let latestCommandEnd = 0;
  for (const [index, expected] of PHASE2B3_REGRESSION_COMMANDS.entries()) {
    const entry = review.battery.entries[index];
    assert.equal(entry?.id, expected.id, `Comando independiente ${index + 1}: id distinto`);
    assert.equal(entry?.command, expected.command, `Comando independiente ${index + 1}: línea de comandos distinta`);
    assert.equal(entry?.exitCode, 0, `${expected.id}: exitCode distinto de cero`);
    const startedAt = validDate(entry?.startedAt, `${expected.id}.startedAt`);
    const endedAt = validDate(entry?.endedAt, `${expected.id}.endedAt`);
    assert(startedAt >= latestCommandEnd, `${expected.id}: comandos solapados o fuera de orden`);
    assert(endedAt >= startedAt, `${expected.id}: cronología inválida`);
    latestCommandEnd = Math.max(latestCommandEnd, endedAt);
    assert(typeof entry.log === 'string' && entry.log === entry.log.replaceAll('\\', '/'), `${expected.id}: log debe usar ruta POSIX`);
    assert(!path.isAbsolute(entry.log) && !entry.log.split('/').includes('..'), `${expected.id}: log fuera del árbol permitido`);
    const logPath = path.join(root, entry.log);
    const logInfo = await stat(logPath);
    assert(logInfo.isFile() && logInfo.size > 0, `${expected.id}: log ausente o vacío`);
    assert.equal(entry.logBytes, logInfo.size, `${expected.id}: tamaño del log distinto`);
    assert.equal(entry.logSHA256, await hashFile(logPath), `${expected.id}: hash del log distinto`);
  }
  assert.equal(review.battery?.passed, review.battery.entries.filter(entry => entry.exitCode === 0).length);
  assert.deepEqual(review.battery?.failures, []);
  assert.equal(review.buildReproducibility?.pass, true, 'La revisión no reproduce el build en memoria');
  assert.equal(review.buildReproducibility?.inputHashesUnchangedAfterRegression, true, 'La revisión detectó deriva de inputs');
  assert.equal(review.buildReproducibility?.consecutiveBuildsIdentical, true);
  assert.equal(review.buildReproducibility?.independentInMemoryBuildIdentical, true);
  assert.equal(review.buildReproducibility?.independentConsecutiveBuilds, 2);
  assert.deepEqual(review.buildReproducibility?.hashes?.application, closure.applicationSHA256);
  assert.deepEqual(review.buildReproducibility?.hashes?.positionWorker, closure.positionWorkerSHA256);
  const captureReview = review.captureReview;
  assert.equal(captureReview?.schema, 'atlas-phase2b3-capture-review/v1', 'Falta revisión visual independiente de capturas');
  assert.equal(captureReview?.reviewer, review.reviewer, 'La revisión visual pertenece a otro revisor');
  assert.equal(captureReview?.pass, true, 'La revisión visual independiente no está aprobada');
  assert.equal(captureReview?.phase2b3QASHA256, review.phase2b3QASHA256);
  assert(Array.isArray(captureReview?.captures) && captureReview.captures.length === closure.captureCount, 'La revisión visual no cubre las diez capturas');
  const expectedVisual = new Map(closure.captures.map(capture => [capture.basename, capture.sha256]));
  const seenVisual = new Set();
  for (const capture of captureReview.captures) {
    assert(expectedVisual.has(capture.basename), `Revisión visual de captura inesperada: ${capture.basename}`);
    assert(!seenVisual.has(capture.basename), `Revisión visual duplicada: ${capture.basename}`);
    seenVisual.add(capture.basename);
    assert.equal(capture.sha256, expectedVisual.get(capture.basename), `La revisión visual enlaza otro PNG: ${capture.basename}`);
    for (const key of ['reviewed', 'pass', 'headerVisible', 'viewportComplete', 'noOverflow', 'noResidualToastOrFocus', 'caseContentVisible']) assert.equal(capture[key], true, `${capture.basename}: revisión visual incompleta (${key})`);
    assert(typeof capture.notes === 'string' && capture.notes.trim().length > 0, `${capture.basename}: faltan notas visuales`);
  }
  assert.deepEqual(seenVisual, new Set(expectedVisual.keys()), 'Faltan capturas en la revisión visual independiente');
  const visualTime = validDate(captureReview.reviewedAt, 'captureReview.reviewedAt');
  assert(visualTime >= latestCommandEnd, 'Las capturas se revisaron antes de terminar la batería independiente');
  assertHardwareFlags(review, 'revisión independiente');
  const reviewTime = validDate(review.generatedAt, 'review.generatedAt');
  assert(reviewTime >= validDate(qa.generatedAt, 'qa.generatedAt'), 'La revisión independiente es anterior a la QA');
  assert(reviewTime >= latestCommandEnd, 'La revisión independiente es anterior a su último comando');
  assert(reviewTime >= visualTime, 'La revisión independiente es anterior a la revisión visual');
  return { pass: true };
}

/**
 * Candado de cierre 2B.3. No contiene hashes de app/Worker fijados en código:
 * siempre los recalcula desde los archivos que se van a publicar.
 */
export async function assertPhase2b3Closure({ root, qa, manifest = null }) {
  assert(root, 'Falta root para el candado 2B.3');
  assert(qa && typeof qa === 'object', 'Falta phase2b3-qa.json');
  const output = path.join(root, 'research/phase2b-modular');
  const applicationPath = path.join(output, 'atlas-light.html');
  const workerPath = path.join(output, 'position-worker.js');
  const originalPath = path.resolve(root, '..', 'sistema_solar.html');
  const [applicationSHA256, positionWorkerSHA256, originalSHA256, runtimeSHA256, manifestSHA256, manifestJSSHA256, buildInputsSHA256, buildSessionSHA256] = await Promise.all([
    hashFile(applicationPath), hashFile(workerPath), hashFile(originalPath),
    hashFile(path.join(output, 'modular-runtime.iife.js')),
    hashFile(path.join(output, 'manifest.json')), hashFile(path.join(output, 'manifest.js')),
    hashFile(path.join(output, 'build-inputs.json')), hashFile(path.join(output, 'build-session.json')),
  ]);

  assert.equal(qa.pass, true, '2B.3 QA no tiene pass=true');
  assert.equal(qa.applicationSHA256, applicationSHA256, 'La aplicación actual no coincide con la QA 2B.3');
  assert.equal(qa.positionWorkerSHA256, positionWorkerSHA256, 'El Worker actual no coincide con la QA 2B.3');
  assert.equal(originalSHA256, ORIGINAL_HTML_SHA256, 'El HTML de producción cambió');
  assert.equal(qa.originalSHA256, originalSHA256, 'La QA 2B.3 enlaza otro HTML de producción');
  assert.equal(qa.runtimeSHA256, runtimeSHA256, 'La QA 2B.3 enlaza otro runtime');
  assert.equal(qa.manifestSHA256, manifestSHA256, 'La QA 2B.3 enlaza otro manifest.json');
  assert.equal(qa.manifestJSSHA256, manifestJSSHA256, 'La QA 2B.3 enlaza otro manifest.js');
  assert.equal(qa.buildInputsSHA256, buildInputsSHA256, 'La QA 2B.3 enlaza otro snapshot de inputs');
  assert.equal(qa.buildSessionSHA256, buildSessionSHA256, 'La QA 2B.3 enlaza otra sesión de build');
  assertHardwareFlags(qa, '2B.3/raíz');
  assertHardwareFlags(qa.summary, '2B.3/resumen');
  assert.equal(qa.summary?.profiles, 4);
  assert.equal(qa.summary?.captures, 10);
  assert(qa.summary?.captureSettleMs >= 300, 'El asentamiento resumido es menor que 300 ms');
  assert.equal(qa.summary?.captureFramingValidated, true, 'La QA no valida el encuadre de las diez capturas');
  assert.equal(qa.summary?.zeroErrorsAndNetwork, true);
  assert.equal(qa.summary?.zeroFramesOver500ms, true);
  assert.equal(qa.summary?.orbitResidencyMeasured, true, 'La QA no acredita la residencia real de state.orbit');
  assert(qa.summary?.maxReadyMs < 120000, 'La carga supera 120 s');
  assert.deepEqual(new Set(qa.results?.map(result => result.profile.name)), new Set(EXPECTED_PROFILES));
  assert.equal(qa.results?.length, EXPECTED_PROFILES.length);

  if (manifest) {
    assert.equal(manifest.application?.sha256, applicationSHA256, 'manifest.json enlaza otra aplicación');
    assert.equal(manifest.positionWorker?.sha256, positionWorkerSHA256, 'manifest.json enlaza otro Worker');
    assert.equal(manifest.reproducibleBuild, true, 'manifest.json no declara build reproducible');
    const buildSession = await readJSON(path.join(output, 'build-session.json'));
    assert.equal(buildSession?.schema, 'atlas-phase2b-build-session/v1');
    assert.equal(buildSession?.consecutiveBuildsIdentical, true);
    assert.equal(buildSession?.applicationSHA256, applicationSHA256);
    assert.equal(buildSession?.positionWorkerSHA256, positionWorkerSHA256);
    assert.equal(buildSession?.runtimeSHA256, manifest.runtime?.sha256);
    assert.equal(buildSession?.buildInputsSHA256, buildInputsSHA256);
    assert(
      validDate(buildSession.generatedAt, 'build-session.generatedAt') <= validDate(qa.generatedAt, 'qa.generatedAt'),
      'El build modular es posterior a la QA 2B.3; hay que repetir la QA',
    );
  }

  const expectedCaptures = new Set(PHASE2B3_CAPTURE_PROFILES.flatMap(profile =>
    PHASE2B3_CAPTURE_CASES.map(name => `phase2b3-${profile}-${name}.png`)));
  const captures = [];
  const seen = new Set();
  for (const result of qa.results) {
    const profile = result.profile;
    assert.equal(result.realMobileValidated, false, `${profile.name}: realMobileValidated debe ser false`);
    assert.equal(result.physicalMemoryCertified, false, `${profile.name}: physicalMemoryCertified debe ser false`);
    assert.equal(result.emulationOnly, profile.touch, `${profile.name}: emulación y perfil no coinciden`);
    assert(result.readyMs < 120000, `${profile.name}: carga superior a 120 s`);
    assert(result.performance?.fps >= (profile.touch ? 24 : 30), `${profile.name}: FPS por debajo del umbral`);
    assert.equal(result.performance?.over500ms, 0, `${profile.name}: hay frames >500 ms`);
    for (const key of ['consoleErrors', 'pageErrors', 'workerErrors', 'network', 'failures', 'badResponses']) {
      assert(Array.isArray(result[key]) && result[key].length === 0, `${profile.name}: ${key} no está vacío`);
    }
    assert.equal(result.picking?.background?.result, null);
    assert(result.picking?.background?.nearestPointCSSPx > 12);
    assert.equal(result.picking?.occlusion?.controlBefore, 'sbdb:1000566');
    assert.equal(result.picking?.occlusion?.occluded, null);
    assert.equal(result.picking?.occlusion?.controlAfter, 'sbdb:1000566');
    assert(result.picking?.orbitResidency?.runtimeCacheSize > 0, `${profile.name}: no se midió la caché orbital real`);
    assert.equal(result.picking?.orbitResidency?.diagnosticsMatchesRuntime, true);
    assert.equal(result.picking?.diagnostics?.orbitBlocksResident, result.picking?.orbitResidency?.runtimeCacheSize);
    for (const key of ['rendererInfoStable', 'stateRestored', 'normalRenderStable', 'normalPixelsStable']) {
      assert.equal(result.picking?.invariants?.[key], true, `${profile.name}: falla invariante ${key}`);
    }
    assert.equal(result.ui?.sources?.expectedMatches, true);
    assert.equal(result.ui?.sources?.domVisible, true);
    assert.equal(result.ui?.sources?.hashesValid, true);
    assert.equal(result.ui?.sourceLabels?.noNumericSource, true);

    const expectedForProfile = PHASE2B3_CAPTURE_PROFILES.includes(profile.name)
      ? PHASE2B3_CAPTURE_CASES.map(name => `phase2b3-${profile.name}-${name}.png`)
      : [];
    assert(Array.isArray(result.captures), `${profile.name}: captures no es un array`);
    assert.equal(result.captures.length, expectedForProfile.length, `${profile.name}: número de capturas incorrecto`);
    for (const capture of result.captures) {
      const basename = path.basename(capture.file);
      const expectedName = `phase2b3-${profile.name}-${capture.case}.png`;
      assert.equal(basename, expectedName, `${profile.name}: nombre de captura incoherente`);
      assert(expectedCaptures.has(basename), `Captura 2B.3 inesperada: ${basename}`);
      assert(!seen.has(basename), `Captura 2B.3 duplicada: ${basename}`);
      seen.add(basename);
      assert(Number.isFinite(capture.settleMs) && capture.settleMs >= 300, `${basename}: settleMs <300`);
      assert.equal(capture.framing?.scrollX, 0, `${basename}: scroll global X`);
      assert.equal(capture.framing?.scrollY, 0, `${basename}: scroll global Y`);
      assert.equal(capture.framing?.documentScrollTop, 0, `${basename}: documento desplazado`);
      assert(Math.abs(capture.framing?.appTop) < 0.5 && Math.abs(capture.framing?.appBottom - capture.framing?.viewportHeight) < 0.5, `${basename}: viewport incompleto o banda vacía`);
      if (capture.case === 'search-ambiguous') {
        assert(capture.searchLayout?.catalogScrollTop > 0, `${basename}: no se acredita scroll interno`);
        assert(Math.abs(capture.searchLayout?.sectionOffset) <= 1, `${basename}: sección ambigua desalineada`);
        for (const key of ['inputVisible', 'statusVisible', 'resultsVisible', 'paginationVisible']) assert.equal(capture.searchLayout?.[key], true, `${basename}: contenido fuera del scrollport (${key})`);
      }
      const file = path.join(output, basename);
      const info = await stat(file);
      assert(info.isFile() && info.size > 0, `${basename}: captura ausente o vacía`);
      const png = await readFile(file);
      assert(png.length >= 24 && png[0] === 0x89 && png.subarray(1, 4).toString('ascii') === 'PNG', `${basename}: no es PNG`);
      assert.equal(png.readUInt32BE(16), profile.width * profile.dpr, `${basename}: ancho incompatible con el perfil`);
      assert.equal(png.readUInt32BE(20), profile.height * profile.dpr, `${basename}: alto incompatible con el perfil`);
      captures.push({ case: capture.case, profile: profile.name, basename, bytes: info.size, sha256: await hashFile(file), settleMs: capture.settleMs });
    }
    assert.deepEqual(new Set(result.captures.map(capture => path.basename(capture.file))), new Set(expectedForProfile));
  }
  assert.deepEqual(seen, expectedCaptures, 'Faltan o sobran capturas 2B.3');
  captures.sort((a, b) => a.basename.localeCompare(b.basename));
  return {
    pass: true,
    applicationSHA256,
    positionWorkerSHA256,
    originalSHA256,
    runtimeSHA256,
    manifestSHA256,
    manifestJSSHA256,
    buildInputsSHA256,
    buildSessionSHA256,
    captures,
    captureCount: captures.length,
    minCaptureSettleMs: Math.min(...captures.map(capture => capture.settleMs)),
  };
}

/** Comprueba que FINAL_MANIFEST sella exactamente la QA, app, Worker y capturas actuales. */
export async function assertModularFinalManifest({ root, finalManifest, qa, gpuQA, closure, distribution, manifestJSBytes }) {
  assert(finalManifest && typeof finalManifest === 'object', 'Falta FINAL_MANIFEST.json');
  assert(closure?.pass === true, 'El candado 2B.3 no está verde');
  assert.equal(finalManifest.originalHTMLSHA256, closure.originalSHA256);
  assertHardwareFlags(finalManifest, 'FINAL_MANIFEST/raíz');
  assertHardwareFlags(finalManifest.phase2b2, 'FINAL_MANIFEST/2B.2');
  assertHardwareFlags(finalManifest.phase2b3, 'FINAL_MANIFEST/2B.3');
  assert.deepEqual(finalManifest.phase2b2, gpuQA?.summary, 'FINAL_MANIFEST 2B.2 no coincide con su QA');
  assert.deepEqual(finalManifest.phase2b3, {
    ...qa.summary,
    applicationSHA256: closure.applicationSHA256,
    positionWorkerSHA256: closure.positionWorkerSHA256,
  }, 'FINAL_MANIFEST 2B.3 no coincide con su QA');
  assert.equal(finalManifest.phase2b3?.applicationSHA256, closure.applicationSHA256);
  assert.equal(finalManifest.phase2b3?.positionWorkerSHA256, closure.positionWorkerSHA256);
  assert.equal(finalManifest.phase2b3?.captures, closure.captureCount);
  assert.equal(finalManifest.phase2b3?.captureSettleMs, closure.minCaptureSettleMs);
  assert.equal(finalManifest.buildReproducibility?.pass, true, 'FINAL_MANIFEST no sella la reproducibilidad del build');
  assert.equal(finalManifest.buildReproducibility?.inputHashesUnchangedAfterRegression, true);
  assert.equal(finalManifest.buildReproducibility?.independentInMemoryBuildIdentical, true);
  assert(validDate(finalManifest.generatedAt, 'FINAL_MANIFEST.generatedAt') >= validDate(qa.generatedAt, 'qa.generatedAt'), 'FINAL_MANIFEST es anterior a la QA');
  assert.equal(finalManifest.packages, 94);
  assert.equal(finalManifest.chunks, distribution.totalChunkCount);
  const expectedDistributionBytes = distribution.totalScriptBytes + distribution.application.bytes
    + distribution.runtime.bytes + distribution.positionWorker.bytes + manifestJSBytes;
  assert.equal(finalManifest.totalDistributionBytes, expectedDistributionBytes, 'El total de distribución no fue recalculado');

  const output = path.join(root, 'research/phase2b-modular');
  const [independentReview, buildSession] = await Promise.all([
    readJSON(path.join(output, 'INDEPENDENT_REVIEW_2B3.json')),
    readJSON(path.join(output, 'build-session.json')),
  ]);
  assert.equal(finalManifest.buildReproducibility?.completeBuildSHA256, buildSession.completeBuildSHA256);
  await assertIndependentReview({ root, review: independentReview, closure, qa });
  assert(validDate(finalManifest.generatedAt, 'FINAL_MANIFEST.generatedAt') >= validDate(independentReview.generatedAt, 'review.generatedAt'), 'FINAL_MANIFEST es anterior a la revisión independiente');
  const required = new Set([
    'atlas-light.html', 'position-worker.js', 'modular-runtime.iife.js',
    'manifest.json', 'manifest.js', 'build-inputs.json', 'build-session.json',
    'reports/distribution.json', 'reports/esbuild-metafile.json',
    'phase2b3-qa.json', 'INDEPENDENT_REVIEW_2B3.json',
    ...closure.captures.map(capture => capture.basename),
  ]);
  const paths = new Set();
  for (const artifact of finalManifest.artifacts ?? []) {
    assert(!paths.has(artifact.path), `Artefacto duplicado en FINAL_MANIFEST: ${artifact.path}`);
    paths.add(artifact.path);
    assert.notEqual(artifact.path, 'FINAL_MANIFEST.json', 'FINAL_MANIFEST no puede incluirse en su propio hash');
    const file = confinedPath(output, artifact.path, 'FINAL_MANIFEST');
    const info = await stat(file);
    assert.equal(artifact.bytes, info.size, `Tamaño obsoleto: ${artifact.path}`);
    assert.equal(artifact.sha256, await hashFile(file), `Hash obsoleto: ${artifact.path}`);
  }
  for (const relative of required) assert(paths.has(relative), `FINAL_MANIFEST no sella ${relative}`);

  const scientificPaths = new Set();
  for (const evidence of finalManifest.scientificEvidence ?? []) {
    assert(!scientificPaths.has(evidence.path), `Evidencia científica duplicada: ${evidence.path}`);
    scientificPaths.add(evidence.path);
    const file = confinedPath(root, evidence.path, 'scientificEvidence');
    const info = await stat(file);
    assert.equal(evidence.bytes, info.size, `Tamaño científico obsoleto: ${evidence.path}`);
    assert.equal(evidence.sha256, await hashFile(file), `Hash científico obsoleto: ${evidence.path}`);
  }
  for (const required of [
    'data/phase2b/catalog-propagation-v2.json', 'data/phase2b/horizons-validation-v2.json',
    'data/phase2b/near-parabolic-mpmath-v1.json', 'data/phase2b/code-inventory-v1.json',
  ]) assert(scientificPaths.has(required), `FINAL_MANIFEST no sella evidencia científica ${required}`);
  return { pass: true, totalDistributionBytes: expectedDistributionBytes, artifacts: paths.size, independentReview: true, independentReviewGeneratedAt: independentReview.generatedAt };
}

/** Candado posterior del informe general y su manifiesto superior. */
export async function assertPhase2bParentManifest({ root, parentManifest, finalManifest, qa, gpuQA, closure, distribution, manifestJSBytes }) {
  const finalGate = await assertModularFinalManifest({ root, finalManifest, qa, gpuQA, closure, distribution, manifestJSBytes });
  assert(parentManifest && typeof parentManifest === 'object', 'Falta research/phase2b/manifest.json');
  assertHardwareFlags(parentManifest, 'manifiesto superior/raíz');
  assertHardwareFlags(parentManifest.phase2b2, 'manifiesto superior/2B.2');
  assertHardwareFlags(parentManifest.phase2b3, 'manifiesto superior/2B.3');
  assertHardwareFlags(parentManifest.modularCandidate, 'manifiesto superior/modularCandidate');
  assert(validDate(parentManifest.generatedAt, 'parent.generatedAt') >= validDate(finalManifest.generatedAt, 'FINAL_MANIFEST.generatedAt'), 'El manifiesto superior es anterior a FINAL_MANIFEST');
  assert.equal(parentManifest.htmlSHA256, closure.originalSHA256);
  assert.deepEqual(parentManifest.phase2b2, gpuQA?.summary, 'El manifiesto superior 2B.2 no coincide con su QA');
  assert.deepEqual(parentManifest.phase2b3, qa.summary);
  assert.equal(parentManifest.modularCandidate.totalDistributionBytes, finalGate.totalDistributionBytes);
  assert.equal(parentManifest.modularCandidate.packages, 94);
  assert.equal(parentManifest.modularCandidate.chunks, distribution.totalChunkCount);

  const parentArtifacts = new Set();
  for (const artifact of parentManifest.artifacts ?? []) {
    assert(!parentArtifacts.has(artifact.path), `Artefacto superior duplicado: ${artifact.path}`);
    parentArtifacts.add(artifact.path);
    assert.notEqual(artifact.path, 'research/phase2b/manifest.json', 'El manifiesto superior no puede autorreferenciarse');
    const file = confinedPath(root, artifact.path, 'manifiesto');
    const info = await stat(file);
    assert.equal(artifact.bytes, info.size, `Tamaño superior obsoleto: ${artifact.path}`);
    assert.equal(artifact.sha256, await hashFile(file), `Hash superior obsoleto: ${artifact.path}`);
  }
  for (const required of [
    'research/phase2b-modular/FINAL_MANIFEST.json',
    'research/phase2b-modular/build-inputs.json',
    'research/phase2b-modular/build-session.json',
    'research/phase2b-modular/INFORME_DISTRIBUCION_MODULAR_2B.md',
    'research/phase2b-modular/phase2b3-qa.json',
    'research/phase2b-modular/INDEPENDENT_REVIEW_2B3.json',
    'research/phase2b/INFORME_FASE_2B.md',
  ]) assert(parentArtifacts.has(required), `El manifiesto superior no incluye ${required}`);

  const [modularReport, generalReport] = await Promise.all([
    readFile(path.join(root, 'research/phase2b-modular/INFORME_DISTRIBUCION_MODULAR_2B.md'), 'utf8'),
    readFile(path.join(root, 'research/phase2b/INFORME_FASE_2B.md'), 'utf8'),
  ]);
  assert(modularReport.includes('Fase 2B.3'), 'El informe modular no contiene 2B.3');
  assert(generalReport.includes('Fase 2B.3'), 'El informe general no contiene 2B.3');
  assert(modularReport.includes('__ATLAS_MODULAR__.state.orbit'), 'El informe modular no documenta la residencia real');
  assert(generalReport.includes('__ATLAS_MODULAR__.state.orbit.size'), 'El informe general no documenta la residencia real');
  return { pass: true, finalGate, parentArtifacts: parentArtifacts.size };
}
