import { createHash } from 'node:crypto';
import { readFile, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';
import { assertIndependentReview, assertModularFinalManifest, assertPhase2b3Closure, assertSupportingEvidence } from './phase2b3-closure-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b-modular');
const manifest = await readJSON(path.join(output, 'manifest.json'));
const identity = await readJSON(path.join(output, 'packages/identity/manifest.json'));
const sbdb = await readJSON(path.join(output, 'reports/sbdb-packages.json'));
const sbdbRoundtrip = await readJSON(path.join(output, 'reports/sbdb-roundtrip.json'));
const aux = await readJSON(path.join(output, 'reports/aux-roundtrip.json'));
const spkRoundtrip = await readJSON(path.join(output, 'reports/spk-roundtrip.json'));
const browser = await readJSON(path.join(output, 'report.json'));
const distribution = await readJSON(path.join(output, 'reports/distribution.json'));
const gpuQA = await readJSON(path.join(output, 'phase2b2-qa.json'));
const phase2b3QA = await readJSON(path.join(output, 'phase2b3-qa.json'));
const independentReview = await readJSON(path.join(output, 'INDEPENDENT_REVIEW_2B3.json'));
const emulationQA = await readJSON(path.join(output, 'qa-emulation.json'));
const propagation = await readJSON(path.join(root, 'data/phase2b/catalog-propagation-v2.json'));
const nearParabolic = await readJSON(path.join(root, 'data/phase2b/near-parabolic-mpmath-v1.json'));
const horizonsV2 = await readJSON(path.join(root, 'data/phase2b/horizons-validation-v2.json'));
const atlasHash = await hashFile(path.resolve(root, '..', 'sistema_solar.html'));
const phase2b3Closure = await assertPhase2b3Closure({ root, qa: phase2b3QA, manifest });
assertSupportingEvidence({
  browser, gpuQA, emulationQA,
  applicationSHA256: phase2b3Closure.applicationSHA256,
  positionWorkerSHA256: phase2b3Closure.positionWorkerSHA256,
  originalSHA256: phase2b3Closure.originalSHA256,
});
await assertIndependentReview({ root, review: independentReview, closure: phase2b3Closure, qa: phase2b3QA });
const sum = (items, field) => items.reduce((total, item) => total + item[field], 0);
const chunks = items => sum(items, 'chunkCount');
const orbit = sbdb.blocks.map(block => block.orbit);
const ficha = sbdb.blocks.map(block => block.ficha);
const modularRuns = browser.results.filter(result => result.type === 'modular');
const monolithRuns = browser.results.filter(result => result.type === 'monolith');
const min = values => Math.min(...values);
const max = values => Math.max(...values);
const median = values => { const sorted = [...values].sort((a, b) => a - b); return sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2; };
const phase2b3Captures = phase2b3QA.results.flatMap(result => result.captures.map(capture => ({ ...capture, profile: result.profile.name, basename: path.basename(capture.file) })));
const minPhase2b3BackgroundCSSPx = min(phase2b3QA.results.map(result => result.picking.background.nearestPointCSSPx));
const minPhase2b3CaptureSettleMs = min(phase2b3Captures.map(capture => capture.settleMs));
const integer = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const bytes = value => `${integer.format(value)} B (${decimal.format(value / 1048576)} MiB)`;
const seconds = value => `${decimal.format(value / 1000)} s`;
const gib = value => `${decimal.format(value / 1073741824)} GiB`;
const manifestBytes = (await stat(path.join(output, 'manifest.js'))).size;
const totalDistribution = distribution.totalScriptBytes + distribution.application.bytes + distribution.runtime.bytes + distribution.positionWorker.bytes + manifestBytes;
const rows = [
  ['Aplicación ligera', distribution.application.bytes, null, 1],
  ['Identidad/búsqueda', identity.bytes, identity.totalScriptBytes, identity.chunkCount],
  ['32 bloques orbitales', sum(orbit, 'bytes'), sum(orbit, 'totalScriptBytes'), chunks(orbit)],
  ['32 bloques de ficha', sum(ficha, 'bytes'), sum(ficha, 'totalScriptBytes'), chunks(ficha)],
  ['Satélites naturales + física', manifest.packages['natural-satellites'].bytes, manifest.packages['natural-satellites'].totalScriptBytes, 1],
  ['Satélites de cuerpos menores', manifest.packages['small-body-satellites'].bytes, manifest.packages['small-body-satellites'].totalScriptBytes, 1],
  ['IAU MDC roster + archivo', manifest.packages['iau-mdc-showers'].bytes, manifest.packages['iau-mdc-showers'].totalScriptBytes, 2],
  ['26 paquetes SPK', sum(manifest.spk.packages, 'bytes'), sum(manifest.spk.packages, 'totalScriptBytes'), chunks(manifest.spk.packages)],
];
const markdown = `# Distribución modular offline — Fase 2B

**Fecha:** 29 de noviembre de 2026  
**Estado:** distribución modular offline aprobada por el usuario como arquitectura oficial; Fases 2B.2 y 2B.3 cerradas en su ámbito de prototipo tras la verificación independiente.  
**Producción:** sin cambios; \`sistema_solar.html\` conserva SHA-256 \`${atlasHash}\`.  
**Límite:** la aprobación arquitectónica no certifica móvil físico, memoria real de teléfono ni validación final de hardware.

## 1. Precisión y alcance

SBDB aporta elementos osculadores y el runtime calcula posiciones con propagación cónica de dos cuerpos. La finitud no demuestra precisión ni trayectorias exactas hasta 2050. Los módulos orbitales contienen modelo, época, fuente y advertencia de calidad. El prototipo identifica la posición como calculada por modelo; encuadrar un objeto no valida la extrapolación física.

El solver v2 corrige la rama casi parabólica con serie sin cancelación, estabilización a precisión de máquina, \`cosh(H)−1\` por serie y formas estables para \`x\` y \`r\`. El antiguo máximo de ~434 AU en época era un artefacto numérico y solo se conserva como diagnóstico v1. La referencia vigente registra **${propagation.dates['own-epoch'].maxDistanceAU} AU** en época (spkid ${propagation.dates['own-epoch'].maxDistanceRecord.spkid}), ${propagation.dates['1800-01-02'].maxDistanceAU} AU en 1800, ${propagation.dates.J2000.maxDistanceAU} AU en J2000 y ${propagation.dates['2050-end'].maxDistanceAU} AU al final de 2050. El caso 1000566 queda en ${propagation.nearParabolicReference.distanceAU} AU; mpmath independiente a ${nearParabolic.decimalPrecision} dps obtiene ${nearParabolic.result.distanceAU} AU, con diferencia JavaScript↔mpmath máxima por componente de ${propagation.nearParabolicIndependentComparison.maxPositionComponentErrorAU} AU frente a la tolerancia float64 predeclarada de ${propagation.nearParabolicIndependentComparison.positionToleranceAU} AU. Horizons v2 conserva **${horizonsV2.summary.passed}/${horizonsV2.summary.total}**, máximo ${horizonsV2.summary.maxEpochPositionKM} km.

El prototipo ya integra nube GPU/LOD, selector de escala y foco/órbitas bajo demanda; 2B.3 cierra en este ámbito la búsqueda global, el picking y las fichas canónicas. Quedan fuera 2B.4 y las Fases 3–7, incluidas malla multiescala, galaxia, gizmo, interiores, colisiones y acercamientos. No se añadieron satélites artificiales, meteoroides individuales sin catálogo ni tapa de alcantarilla. Los 122 chunks anteriores permanecen como prototipo superado; no son esta distribución.

## 2. Cobertura materializada

- **${integer.format(identity.entityCount)} entidades canónicas** y **${integer.format(identity.sourceRecordCount)} registros fuente** enlazados.
- **${integer.format(manifest.coverage.sbdbRecords)} registros SBDB**, todos presentes en 32 bloques orbitales float64 y 32 bloques de ficha con 43 celdas crudas.
- **461 filas/460 identidades** de satélites naturales, 20 tablas, **46 registros físicos** y una entidad Puck con URA182+URA184.
- **537 satélites de cuerpos menores**: 499 confirmados, 38 no confirmados, 88 con datos orbitales, 449 Nivel D; solo 8 reúnen el conjunto orbital completo declarado.
- **947 lluvias activas**, 1.079 entradas de archivo, 2.199 soluciones y **1.952 enlaces exactos roster↔archivo**; 95 soluciones históricas adicionales y 132 entradas/152 soluciones fuera del roster se conservan.
- **26 targets/40 segmentos SPK**, con reensamblado binario idéntico y 120 comparaciones de estado exactas.

El índice contiene **${integer.format(identity.aliasCount)} postings** en ${integer.format(identity.aliasGroupCount)} grupos. Hay **${integer.format(identity.collisionGroupCount)} colisiones reales**; \`SOHO\` devuelve ${integer.format(identity.maxCollisionCandidates)} candidatos y \`301\` distingue Luna de \`sbdb:20000301\`. Formas calificadas \`SBDB:\`, \`NAIF:\`, \`JPL:\` y \`CANONICAL:\` resuelven por tipo; una colisión devuelve \`ambiguous\`, nunca una selección silenciosa. El marcador \`-\` se conserva en datos pero no genera alias.

## 3. Paquetes y tamaños

| Módulo | Bytes binarios/JSON | Scripts clásicos gzip-base64 | Chunks |
|---|---:|---:|---:|
${rows.map(([name, raw, scripts, count]) => `| ${name} | ${bytes(raw)} | ${scripts === null ? '—' : bytes(scripts)} | ${count} |`).join('\n')}

- Paquetes funcionales: **94**; chunks totales: **${distribution.totalChunkCount}**.
- Scripts de paquetes: **${bytes(distribution.totalScriptBytes)}**.
- Loader: ${bytes(distribution.runtime.bytes)}; Worker de posiciones: ${bytes(distribution.positionWorker.bytes)}; manifiesto clásico: ${bytes(manifestBytes)}.
- **Distribución oficial completa:** **${bytes(totalDistribution)}**, incluidos aplicación, loader, Worker y manifiesto clásico; sin contar artefactos históricos de desarrollo, QA/capturas ni el contenedor monolítico anterior.
- Shell de aplicación: **${bytes(distribution.application.bytes)}**, ${bytes(distribution.application.shellReductionBytes)} menos base64 SPK incrustado. Esto no es un ahorro total: SPK se carga aparte.

## 4. Round-trip y pruebas

- Identidad: IDs únicos, fuentes completas, 822 colisiones, \`SOHO=1465\`, \`301\`, \`Europa\`, Puck, Plutón y cinco satélites plutonianos verificados.
- SBDB: **${integer.format(sbdbRoundtrip.cells)} celdas** y ${integer.format(sbdbRoundtrip.scalarChecks)} comprobaciones escalares; identidad \`${sbdbRoundtrip.sourceIdentitySHA256}\`.
- Naturales: HTML original, 461 soluciones y 46 joins físicos; cotas Kerberos/Styx y cero de Nereid preservados.
- \`sb_sat\`: JSON original, flags, \`~38\`, \`119,7\`, \`-186\`, padres y Nivel D verificados.
- IAU MDC: textos JSON originales conservados para no perder \`-0\`; 1.952 enlaces recalculados, flags de siete caracteres, 15 diferencias de cabecera, 83 cambios de longitud y 110 conflictos cabecera/solución.
- SPK: \`Buffer.equals(original, reensamblado)=true\`, SHA-256 \`${spkRoundtrip.reassembledSHA256}\`, ${spkRoundtrip.stateComparisons} estados idénticos.
- Manifiesto: **94 paquetes y ${distribution.totalChunkCount} hashes de chunks** verificados.

## 5. Carga bajo demanda y memoria residente

El arranque carga los 26 targets SPK porque el Atlas evalúa los 17 cuerpos y todas sus órbitas. El índice se carga al primer \`catalogSearch\`. Cada consulta SBDB carga como máximo un bloque orbital y uno de ficha; caché limitada a **2 orbitales + 1 ficha**.

Después de cargar índice, Plutón, primer/último SBDB, naturales, pequeños satélites y lluvias:

- Catálogo residente antes de liberar bloques: **${integer.format(browser.summary.maxResidentCatalogBytes)} bytes (${decimal.format(browser.summary.maxResidentCatalogBytes / 1048576)} MiB)**.
- Tras liberar bloques: solo el índice, ${bytes(identity.bytes)}.
- **No se materializó el contenedor SBDB de 971,06 MiB**.
- SPK reensamblado estable: ${bytes(manifest.spk.fileBytes)}; es necesario para el Atlas completo y no se confunde con el catálogo SBDB bajo demanda.

## 6. Atlas real A/B — Chrome, offline y file://

Tres ejecuciones por perfil y arquitectura (12 arranques totales), con instrumentación de memoria cada 500 ms:

| Métrica | Modular | Monolito actual |
|---|---:|---:|
| Tiempo hasta listo, mediana | ${seconds(median(modularRuns.map(run => run.readyMs)))} | ${seconds(median(monolithRuns.map(run => run.readyMs)))} |
| Tiempo hasta listo, mínimo–máximo | ${seconds(min(modularRuns.map(run => run.readyMs)))}–${seconds(max(modularRuns.map(run => run.readyMs)))} | ${seconds(min(monolithRuns.map(run => run.readyMs)))}–${seconds(max(monolithRuns.map(run => run.readyMs)))} |
| FPS mínimo | ${decimal.format(min(modularRuns.map(run => run.performance.fps)))} | ${decimal.format(min(monolithRuns.map(run => run.performance.fps)))} |
| Frames >500 ms | ${max(modularRuns.map(run => run.performance.over500ms))} | ${max(monolithRuns.map(run => run.performance.over500ms))} |

Pico privado muestreado conjunto: **${gib(browser.summary.maxObservedPrivateBytes)}**; working set máximo: ${gib(browser.summary.maxObservedWorkingSetBytes)}. Es un máximo muestreado, no un pico absoluto. La memoria modular es mayor que la del monolito al cargar el índice y módulos auxiliares; el beneficio demostrado es no cargar todo SBDB, no una reducción universal de memoria o tiempo.

Regresiones en cada carga modular:

- Escritorio: Fase 2A 6/6, Fase 1 7/7, funcional 27/27, efemérides 12/12.
- Móvil emulado 390×844: Fase 2A 6/6, Fase 1 7/7, móvil 15/15.
- Cero HTTP, \`console.error\`, \`pageerror\`, recursos fallidos y errores de Worker.
- Capturas: \`desktop-1440x900.png\` y \`mobile-390x844.png\`.

## 7. Fase 2B.2 — GPU, Worker, LOD y foco

QA final \`phase2b2-qa.json\`, enlazada por SHA-256 a \`atlas-light.html\` y \`position-worker.js\`:

| Perfil | Puntos | Draw calls de puntos | Listo | FPS | Frames >500 ms |
|---|---:|---:|---:|---:|---:|
${gpuQA.results.map(result => `| ${result.profile.name}${result.profile.touch ? ' (emulación)' : ''} | ${integer.format(result.initial.visible)} | ${result.initial.pointsDrawCalls} | ${seconds(result.readyMs)} | ${decimal.format(result.performance.fps)} | ${result.performance.over500ms} |`).join('\n')}

- LOD verificado: **25.000 / 50.000 / 100.000**; contador visible \`visibles 100.000 / cargados 1.593.317 / empaquetados 1.593.317\`.
- Cuatro \`THREE.Points\`; Worker con float64 científico y Float32 solo para render; \`orbitBlocksResident=0\` tras construir el LOD bloque a bloque.
- Escala real por defecto y logarítmica global opcional; esta última solo transforma la presentación.
- Foco verificado en época, 1800, J2000 y final de 2050, incluido un resultado fuera del LOD; órbitas elípticas cerradas y parabólicas/hiperbólicas abiertas bajo demanda.
- Plutón deduplicado frente al Nivel A; cero errores de consola, página, Worker, red, recursos y cero frames >500 ms.
- Mínimo global: **${decimal.format(gpuQA.summary.minFPS)} fps**; listo máximo: **${seconds(gpuQA.summary.maxReadyMs)}**.
- Pico privado muestreado: **${gib(gpuQA.summary.maxObservedPrivateBytes)}**; working set máximo muestreado: ${gib(gpuQA.summary.maxObservedWorkingSetBytes)}. Es un valor alto, medido cada 500 ms en el árbol Chrome, no una cota absoluta ni memoria de teléfono.
- Capturas revisadas: \`phase2b2-mobile-390x844-dpr2.png\`, \`phase2b2-mobile-320x568-dpr2.png\` y sus variantes \`-log.png\`. En escala real la nube queda concentrada; las logarítmicas solo facilitan inspección visual.
- QA complementaria \`qa-emulation.json\`: ${emulationQA.results.length} perfiles, pass=${emulationQA.pass}; también emulación, nunca dispositivo físico.

El A/B anterior y esta QA miden cosas distintas: no se mezclan sus FPS ni sus picos de memoria.

## 8. Fase 2B.3 — búsqueda, picking y fichas

Cierre de prototipo registrado en \`phase2b3-qa.json\`, enlazado por SHA-256 a la aplicación y al Worker verificados. La búsqueda global permanece separada de los **${phase2b3QA.results[0].functional.featured.bodies} destacados**; no altera su contrato.

| Perfil | Consultas | Curadas | Listo | FPS | Frames >500 ms | DPR real/esperado | Fondo más cercano |
|---|---:|---:|---:|---:|---:|---:|---:|
${phase2b3QA.results.map(result => `| ${result.profile.name}${result.profile.touch ? ' (emulación)' : ''} | ${Object.keys(result.functional.searches).length} | ${result.functional.curated.length} | ${seconds(result.readyMs)} | ${decimal.format(result.performance.fps)} | ${result.performance.over500ms} | ${result.picking.dpr.actual}/${result.picking.dpr.expected} | ${decimal.format(result.picking.background.nearestPointCSSPx)} CSS px |`).join('\n')}

- El resumen cubre **${phase2b3QA.summary.searchTypes} tipos de consulta**. \`TYPE:cometa\` y \`TYPE:asteroide\` se ejercitan solo en \`desktop-1440x900\` por su coste; los demás perfiles ejecutan los ocho tipos restantes.
- Se verifican **${phase2b3QA.summary.curatedCanonicalEntities} entidades canónicas curadas**, una sola ficha y los 17 destacados intactos, con Plutón deduplicado.
- Picking GPU RGB con ID \`globalRow+1\` y fondo 0. El DPR esperado coincide con el real, el target con el drawing buffer y la escala de puntos con el DPR. La sonda de fondo devuelve \`null\` y el punto más cercano queda a más de 12 CSS px (mínimo medido: **${decimal.format(minPhase2b3BackgroundCSSPx)} CSS px**).
- Oclusión comprobada como positivo→\`null\`→positivo: \`${phase2b3QA.results[0].picking.occlusion.controlBefore}\` → \`${String(phase2b3QA.results[0].picking.occlusion.occluded)}\` → \`${phase2b3QA.results[0].picking.occlusion.controlAfter}\`.
- Tras las pasadas de picking, \`rendererInfoStable\`, \`normalRenderStable\`, \`normalPixelsStable\` y \`stateRestored\` son \`true\`: renderer, render normal, píxeles y estado quedan inalterados.
- \`orbitBlocksResident\` mide la caché real \`__ATLAS_MODULAR__.state.orbit\`, no el \`Map\` legado de \`CatalogLayer\`. Tras el foco hay ${phase2b3QA.results.map(result => result.picking.orbitResidency.runtimeCacheSize).join('/')} bloques residentes por perfil y diagnóstico=caché en todos ellos; un cero inicial tras construir el LOD no se interpreta como residencia posterior total.

Fuentes SBDB visibles y cotejadas con los datos esperados; se publican los valores reales de cada resultado QA:

| Perfil | URL | Fecha UTC | snapshotSHA256 | packageSHA256 |
|---|---|---|---|---|
${phase2b3QA.results.map(result => `| ${result.profile.name} | ${result.ui.sources.href} | ${result.ui.sources.snapshotDateUTC} | \`${result.ui.sources.snapshotSHA256}\` | \`${result.ui.sources.packageSHA256}\` |`).join('\n')}

- \`expectedMatches=true\`, \`domVisible=true\` y \`noNumericSource=true\`: las etiquetas no sustituyen las fuentes por números.
- El wrapping de Nivel D queda sin overflow en \`summary\`, \`orbit\` y \`sources\` (los tres valores son \`false\` en los cuatro perfiles).
- Puck y lluvias comienzan sin solución preseleccionada (valor inicial \`${phase2b3QA.results[0].functional.puckSelector.initial.value || '(vacío)'}\` y \`${phase2b3QA.results[0].functional.showerSelector.initial.value || '(vacío)'}\`); el cambio es explícito. Nivel D conserva posición \`${String(phase2b3QA.results[0].functional.selected.levelD.position)}\`, sin inventar coordenadas.
- Mínimo global: **${decimal.format(phase2b3QA.summary.minFPS)} fps**; listo máximo: **${seconds(phase2b3QA.summary.maxReadyMs)}**; cero errores/red y cero frames >500 ms. Pico privado muestreado: **${gib(phase2b3QA.summary.maxObservedPrivateBytes)}**; working set máximo muestreado: ${gib(phase2b3QA.summary.maxObservedWorkingSetBytes)}. Son métricas del árbol Chrome cada 500 ms, no memoria certificada de teléfono.
- Revisión independiente \`${independentReview.reviewer}\`: **${independentReview.battery.passed}/${independentReview.battery.commands} comandos**, sin fallos, con hash de esta QA y límites físicos en \`false\`. La revisión se generó después de la QA y antes de este informe.
- Reproducibilidad: **${independentReview.buildReproducibility.inputs} inputs** y **${independentReview.buildReproducibility.generatedArtifacts} artefactos de build** permanecen byte-idénticos tras toda la regresión. Dos salidas completas consecutivas y dos nuevas compilaciones independientes coinciden; SHA-256 completo \`${independentReview.buildReproducibility.completeBuildSHA256}\`.
- Las diez capturas tienen encuadre DOM validado: scroll global cero, aplicación igual al viewport y búsqueda ambigua confinada a \`.catalog-scroll\`. El revisor independiente abrió y aprobó las diez imágenes finales; sus notas y hashes están en \`INDEPENDENT_REVIEW_2B3.json\`.

Las **${phase2b3Captures.length} capturas** tienen al menos 300 ms de asentamiento (mínimo declarado: ${decimal.format(minPhase2b3CaptureSettleMs)} ms):

${phase2b3Captures.map(capture => `- \`${capture.basename}\` — ${capture.profile}/${capture.case}, ${decimal.format(capture.settleMs)} ms.`).join('\n')}

## 9. Validado y pendiente

**Validado en el prototipo:** crosswalk completo, aliases y colisiones, cobertura de todos los catálogos, round-trips, hashes, carga selectiva, SPK idéntico, Atlas desktop/emulado, 100.000 puntos, LOD, Worker, escalas, foco lejano/fuera de LOD, órbitas bajo demanda, búsqueda global, picking RGB con oclusión y fondo, fichas canónicas y fuentes visibles de 2B.3, FPS y bloqueo medidos, cero red/errores y HTML de producción intacto.

**Validado documentalmente:** distribución modular offline aprobada por el usuario como arquitectura oficial. Todo cambio posterior exige regenerar manifiesto y hashes; HTML único queda descartado.

**No validado:** móvil físico, memoria real de teléfono, precisión de trayectorias hasta 2050, integración en producción, Fases 2B.4 y 3–7 y revisión independiente final de todo el Atlas. La aprobación modular no certifica hardware ni habilita esas fases.

## 10. Reproducción

\`\`\`powershell
node --max-old-space-size=8192 src/pack-phase2b-identity.mjs
node --max-old-space-size=8192 src/pack-phase2b-sbdb.mjs
python -X utf8 parse_satellite_physical.py
node src/pack-phase2b-natural.mjs
node src/pack-phase2b-small-satellites.mjs
node src/pack-phase2b-showers.mjs
node --max-old-space-size=8192 src/pack-phase2b-spk.mjs
node src/build-phase2b-modular.mjs
node src/test-phase2b-identity.mjs
node --max-old-space-size=8192 src/test-phase2b-sbdb.mjs
node src/test-phase2b-aux.mjs
node research/run-phase2b-modular.mjs --runs=3
node research/run-phase2b-emulated-qa.mjs
node --max-old-space-size=4096 research/run-phase2b2-qa.mjs
node research/capture-phase2b2-log.mjs
node src/test-catalog-picking.mjs
node --max-old-space-size=4096 research/run-phase2b3-qa.mjs
python verify_near_parabolic_mpmath.py
node --max-old-space-size=8192 src/verify-phase2b-modular.mjs
node research/run-phase2b3-independent-review.mjs
# El revisor abre las diez capturas y registra logs/phase2b3-independent-review/capture-review.json
node research/run-phase2b3-independent-review.mjs --attach-capture-review=logs/phase2b3-independent-review/capture-review.json
node src/report-phase2b-modular.mjs
\`\`\`

El runner independiente vuelve a ejecutar los 17 comandos en orden y guarda un log hasheado por comando. Después el revisor abre las diez capturas finales y el modo \`--attach-capture-review\` comprueba sus notas/hashes, repite dos compilaciones en memoria y sella \`INDEPENDENT_REVIEW_2B3.json\`; sin esa evidencia completa el informe modular se detiene antes de generar un cierre. \`npm run test:phase2b3\` es un atajo opcional y no sustituye la secuencia anterior. El manifiesto normativo es \`research/phase2b-modular/manifest.json\`; el inventario final y hashes de QA/capturas están en \`FINAL_MANIFEST.json\`. La aprobación modular no se interpreta como aprobación del paquete anterior, validación de móvil físico ni autorización para saltar fases.
`;
await writeFile(path.join(output, 'INFORME_DISTRIBUCION_MODULAR_2B.md'), markdown);
const artifacts = [];
for (const relative of [
  'manifest.json', 'manifest.js', 'atlas-light.html', 'modular-runtime.iife.js', 'position-worker.js',
  'build-inputs.json', 'build-session.json',
  'report.json', 'phase2b2-qa.json', 'phase2b3-qa.json', 'INDEPENDENT_REVIEW_2B3.json', 'qa-emulation.json', 'INFORME_DISTRIBUCION_MODULAR_2B.md',
  'phase2b2-mobile-390x844-dpr2.png', 'phase2b2-mobile-320x568-dpr2.png',
  'phase2b2-mobile-390x844-dpr2-log.png', 'phase2b2-mobile-320x568-dpr2-log.png',
  ...phase2b3Captures.map(capture => capture.basename),
  'reports/distribution.json', 'reports/esbuild-metafile.json', 'reports/identity-report.json', 'reports/sbdb-packages.json',
  'reports/sbdb-roundtrip.json', 'reports/aux-roundtrip.json', 'reports/spk-roundtrip.json',
]) {
  const file = path.join(output, relative);
  artifacts.push({ path: relative, bytes: (await stat(file)).size, sha256: await hashFile(file) });
}
const scientificEvidence = [];
for (const relative of [
  'data/phase2b/catalog-propagation-v2.json', 'data/phase2b/catalog-propagation-v2.sha256',
  'data/phase2b/horizons-validation-v2.json', 'data/phase2b/horizons-validation-v2.sha256',
  'data/phase2b/near-parabolic-mpmath-v1.json', 'data/phase2b/near-parabolic-mpmath-v1.sha256',
  'data/phase2b/code-inventory-v1.json',
]) {
  const file = path.join(root, relative);
  scientificEvidence.push({ path: relative, bytes: (await stat(file)).size, sha256: await hashFile(file) });
}
const finalGeneratedAt = new Date().toISOString();
if (Date.parse(finalGeneratedAt) < Date.parse(independentReview.generatedAt)) throw new Error('FINAL_MANIFEST sería anterior a la revisión independiente');
const reportManifest = {
  schema: 'atlas-modular-final-manifest/v2', generatedAt: finalGeneratedAt,
  distributionApproval: 'approved-modular-offline-by-user', originalHTMLSHA256: atlasHash,
  realMobileValidated: false, physicalMemoryCertified: false,
  numericalSolver: 'v2', phase2b2: gpuQA.summary,
  phase2b3: { ...phase2b3QA.summary, applicationSHA256: phase2b3QA.applicationSHA256, positionWorkerSHA256: phase2b3QA.positionWorkerSHA256 },
  buildReproducibility: independentReview.buildReproducibility,
  totalDistributionBytes: totalDistribution, packages: 94, chunks: distribution.totalChunkCount, artifacts, scientificEvidence,
};
await writeFile(path.join(output, 'FINAL_MANIFEST.json'), `${JSON.stringify(reportManifest, null, 2)}\n`);
const finalGate = await assertModularFinalManifest({ root, finalManifest: reportManifest, qa: phase2b3QA, gpuQA, closure: phase2b3Closure, distribution, manifestJSBytes: manifestBytes });
console.log(JSON.stringify({ schema: reportManifest.schema, totalDistributionBytes: totalDistribution, packages: 94, chunks: distribution.totalChunkCount, medianModularReadyMs: median(modularRuns.map(run => run.readyMs)), minModularFPS: min(modularRuns.map(run => run.performance.fps)), phase2b2MinFPS: gpuQA.summary.minFPS, phase2b2MaxPrivateBytes: gpuQA.summary.maxObservedPrivateBytes, phase2b3MinFPS: phase2b3QA.summary.minFPS, phase2b3MaxReadyMs: phase2b3QA.summary.maxReadyMs, phase2b3MaxPrivateBytes: phase2b3QA.summary.maxObservedPrivateBytes, phase2b3Closure: { pass: phase2b3Closure.pass, captures: phase2b3Closure.captureCount, minCaptureSettleMs: phase2b3Closure.minCaptureSettleMs, finalManifestSealed: finalGate.pass, independentReview: finalGate.independentReview }, distributionApproval: reportManifest.distributionApproval, realMobileValidated: false, physicalMemoryCertified: false, pass: true }, null, 2));
