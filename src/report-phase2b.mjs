import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';
import { assertModularFinalManifest, assertPhase2b3Closure, assertPhase2bParentManifest, assertSupportingEvidence } from './phase2b3-closure-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const outDir = path.join(root, 'research/phase2b');
const phase2b = path.join(root, 'data/phase2b');
const generated = path.join(root, 'research/phase2b1-prototype/generated');
const exec = promisify(execFile);
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
await mkdir(outDir, { recursive: true });
const withRegression = process.argv.includes('--with-regression');
const commandResults = [];
async function run(command, args, parseJSON = false) {
  const started = performance.now();
  const { stdout } = await exec(command, args, { cwd: root, windowsHide: true, shell: command === npm, maxBuffer: 16 * 1024 * 1024 });
  const result = { command: [command, ...args].join(' '), elapsedMs: performance.now() - started, pass: true };
  if (parseJSON) result.result = JSON.parse(stdout);
  commandResults.push(result);
  return result.result;
}
if (withRegression) {
  await run(npm, ['run', 'test:phase1']);
  await run(npm, ['run', 'test:phase2']);
  await run(npm, ['test']);
}
const smallBody = await run(process.execPath, ['src/test-small-body.mjs'], true);
const crosswalkTest = await run(process.execPath, ['src/test-phase2b-crosswalk.mjs'], true);
const massive = await run(process.execPath, ['--max-old-space-size=4096', 'src/test-phase2-massive.mjs'], true);
const nearParabolicTest = await run('python', ['verify_near_parabolic_mpmath.py'], true);
const verification = await run(process.execPath, ['--max-old-space-size=4096', 'src/verify-phase2-evidence.mjs'], true);

const baseline = await readJSON(path.join(phase2b, 'baseline-initial-v1.json'));
const evidenceInventory = await readJSON(path.join(phase2b, 'evidence-inventory-v1.json'));
const codeInventory = await readJSON(path.join(phase2b, 'code-inventory-v1.json'));
const massEvidence = await readJSON(path.join(phase2b, 'catalog-propagation-v2.json'));
const nearParabolic = await readJSON(path.join(phase2b, 'near-parabolic-mpmath-v1.json'));
const horizonsV2 = await readJSON(path.join(phase2b, 'horizons-validation-v2.json'));
const modularFinal = await readJSON(path.join(root, 'research/phase2b-modular/FINAL_MANIFEST.json'));
const modularQA = await readJSON(path.join(root, 'research/phase2b-modular/phase2b2-qa.json'));
const phase2b3QA = await readJSON(path.join(root, 'research/phase2b-modular/phase2b3-qa.json'));
const independentReview = await readJSON(path.join(root, 'research/phase2b-modular/INDEPENDENT_REVIEW_2B3.json'));
const modularManifest = await readJSON(path.join(root, 'research/phase2b-modular/manifest.json'));
const modularDistribution = await readJSON(path.join(root, 'research/phase2b-modular/reports/distribution.json'));
const crosswalk = await readJSON(path.join(phase2b, 'identity-crosswalk-v1.json'));
const roundtrip = await readJSON(path.join(phase2b, 'catalog-roundtrip-v1.json'));
const container = await readJSON(path.join(generated, 'catalog-container-manifest.json'));
const chunks = await readJSON(path.join(generated, 'chunk-manifest.json'));
const browser = await readJSON(path.join(root, 'research/phase2b1-prototype/report.json'));
const browser8 = await readJSON(path.join(root, 'research/phase2b1-prototype/report-8mib-r1.json'));
const browser32 = await readJSON(path.join(root, 'research/phase2b1-prototype/report-32mib-r1.json'));
const browserGzipFullHash = await readJSON(path.join(root, 'research/phase2b1-prototype/report-8mib-gzip-fullhash-r1.json'));
const compression = await readJSON(path.join(root, 'research/phase2b1-prototype/compression-measurements.json'));
const manifestJSBytes = (await stat(path.join(generated, 'chunks/manifest.js'))).size;
const htmlHash = await hashFile(path.resolve(root, '..', 'sistema_solar.html'));
const modularManifestJSBytes = (await stat(path.join(root, 'research/phase2b-modular/manifest.js'))).size;
const phase2b3Closure = await assertPhase2b3Closure({ root, qa: phase2b3QA, manifest: modularManifest });
assertSupportingEvidence({
  gpuQA: modularQA,
  applicationSHA256: phase2b3Closure.applicationSHA256,
  positionWorkerSHA256: phase2b3Closure.positionWorkerSHA256,
  originalSHA256: phase2b3Closure.originalSHA256,
});
const finalGate = await assertModularFinalManifest({
  root, finalManifest: modularFinal, qa: phase2b3QA, gpuQA: modularQA, closure: phase2b3Closure,
  distribution: modularDistribution, manifestJSBytes: modularManifestJSBytes,
});
const compressed = Object.fromEntries(compression.results.map(result => [result.file, result]));
const number = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const bytes = value => `${integer.format(value)} B (${number.format(value / 1048576)} MiB)`;
const ms = value => `${number.format(value / 1000)} s`;
const giB = value => `${number.format(value / 1073741824)} GiB`;
const phase2b3Captures = phase2b3QA.results.flatMap(result => result.captures.map(capture => ({ ...capture, profile: result.profile.name, basename: path.basename(capture.file) })));
const phase2b3MinBackgroundCSSPx = Math.min(...phase2b3QA.results.map(result => result.picking.background.nearestPointCSSPx));
const phase2b3MinCaptureSettleMs = Math.min(...phase2b3Captures.map(capture => capture.settleMs));
const distributionBytes = chunks.totalScriptBytes + manifestJSBytes + browser.architecture.loaderBytes + baseline.html.bytes;
const validationSummary = {
  schema: 'atlas-phase2b-validation-summary/v1', generatedAt: new Date().toISOString(),
  regressionRequested: withRegression, commands: commandResults,
  smallBody, crosswalkTest, massive, nearParabolicTest, verification,
};
await writeFile(path.join(outDir, 'validation-summary.json'), `${JSON.stringify(validationSummary, null, 2)}\n`);

const markdown = `# Informe de Fase 2B — Atlas del Sistema Solar v3

**Fecha:** 29 de noviembre de 2026  
**Estado:** Fases 2B.0, 2B.1, 2B.2 y 2B.3 cerradas en su ámbito de prototipo tras la verificación correspondiente; distribución modular offline aprobada como arquitectura oficial.  
**No se iniciaron Fases 3–7. No se declara 100/100 ni validación física móvil.**

## 1. Alcance y candados

- El catálogo está integrado en el **prototipo modular** con 100.000 puntos GPU/LOD, Worker, escalas y foco; 2B.3 cierra en ese ámbito búsqueda global, picking y fichas canónicas. Quedan fuera 2B.4 y las Fases 3–7. La aplicación de producción no fue sustituida.
- \`sistema_solar.html\` conserva ${integer.format(baseline.html.bytes)} bytes y SHA-256 \`${htmlHash}\`; 17 cuerpos Nivel A y 22 texturas intactos.
- Se mantiene \`file://\`, contexto offline, cero peticiones HTTP(S), cero \`console.error\`, cero \`pageerror\` y cero recursos fallidos en el prototipo.
- No se ejecutó \`process_assets.py\` ni \`src/report-phase2.mjs\`. Este informe tiene generador propio y no sustituye evidencia 2A.
- Plutón conserva PIA11707; Tritón conserva máscara/advertencia; no se cambiaron malla, texturas ni rotaciones.

## 2. Baseline inicial y regresión

Los comandos iniciales se ejecutaron en el orden exigido: \`npm run test:phase1\`, \`npm run test:phase2\`, \`npm test\`. Resultados: Fase 1 escritorio 7/7 + 27/27 + 12/12; móvil 7/7 + 15/15; Fase 2A escritorio 6/6 + 7/7 + 27/27 + 12/12; móvil 6/6 + 7/7 + 15/15; 173/173 solver; 48/48 referencias; 22/22 texturas; cero errores/red. Los valores y tiempos están en \`data/phase2b/baseline-initial-v1.json\`.

${withRegression ? 'La generación de este informe repitió esos tres comandos de regresión y todos terminaron en verde.' : 'Esta generación no repitió la regresión completa; consulta validation-summary.json para su alcance.'}

**Nota de integridad:** el \`test:phase2\` inicial actualizó metadatos temporales de dos informes mediante el validador offline entonces vigente. No cambió crudos, elementos, estados ni resultados científicos. El inventario 2B se congeló después del baseline. El modo \`--offline --check\` ahora impide nuevas escrituras científicas; el verificador independiente comprueba los 233 artefactos contra esa base y \`INFORME_FASE_2A.md\` permanece intacto.

## 3. Fase 2B.0 — evidencia, normalización e identidades

### Inventario y verificador

- Precedencia documental resuelta: \`PROMPT_REANUDACION_ATLAS.md\` quedó como remisión histórica al relevo y ya no ordena reiniciar Fase 2.
- \`evidence-inventory-v1.json\`: **233 rutas POSIX únicas**, sin autorreferencia; 160 páginas, 13 fuentes, 3 \`sbdb-info\`, 48 respuestas Horizons, 4 derivados y 5 archivos raíz. Incluye además 4 informes asociados; solo el Markdown científico se trata como inmutable, no las capturas/QA regenerables.
- SHA-256 publicado del inventario: \`${evidenceInventory ? await hashFile(path.join(phase2b, 'evidence-inventory-v1.json')) : ''}\`.
- Inventario de código separado y regenerable: **${codeInventory.fileCount} archivos**, en \`code-inventory-v1.json\`. El \`SHA256SUMS.json\` histórico no se reescribe.
- \`verify-phase2-evidence.mjs\`, solo lectura: hashes, páginas, ramas, conteos, reconciliación diaria, auditoría auxiliar, 48 referencias, artefactos 2B y HTML. Resultado: **verde**.

### Normalizador y prueba masiva

\`smallBodyElementsFromSBDB\` normaliza \`null\`, \`undefined\`, \`''\` y espacios como ausencia con máscara \`presence\`; cero publicado sigue siendo presente y los valores no finitos producen error explícito. Se añadieron 47 casos específicos sin alterar los 173 casos cónicos.

Evidencia vigente \`catalog-propagation-v2.json\` (v1 queda solo como diagnóstico del solver anterior):

| Fecha | Finitos | Excepciones | No finitos | Máxima distancia (AU) | SPK-ID del máximo |
|---|---:|---:|---:|---:|---:|
${Object.entries(massEvidence.dates).map(([id, date]) => `| ${id} | ${integer.format(date.finite)} | ${date.exceptions} | ${date.nonFinite} | ${date.maxDistanceAU} | ${date.maxDistanceRecord.spkid} |`).join('\n')}

Total: **${integer.format(massEvidence.rows)} registros × 4 fechas = ${integer.format(massEvidence.evaluations)} evaluaciones**, sin NaN, infinitos ni excepciones. Esto demuestra finitud, no precisión fuera del arco observacional.

La corrección v2 usa serie sin cancelación para e≈1, estabilización a precisión de máquina, \`cosh(H)−1\` por serie y formas estables para \`x\`/\`r\`. El antiguo ~434 AU en época era un artefacto y no debe restaurarse. El caso 1000566 tiene distancia JavaScript ${massEvidence.nearParabolicReference.distanceAU} AU y mpmath ${nearParabolic.result.distanceAU} AU a ${nearParabolic.decimalPrecision} dps; la comparación cruzada tiene máximo por componente ${massEvidence.nearParabolicIndependentComparison.maxPositionComponentErrorAU} AU dentro de la tolerancia float64 predeclarada ${massEvidence.nearParabolicIndependentComparison.positionToleranceAU} AU. Horizons v2: **${horizonsV2.summary.passed}/${horizonsV2.summary.total}**, máximo ${horizonsV2.summary.maxEpochPositionKM} km, sin cambiar los umbrales científicos ni reescribir 2A.

### Crosswalk canónico

- Plutón: \`atlas:pluto\`, NAIF 999, SBDB 20134340; una entidad, ficha, label y punto propietario. Los campos Nivel A y la solución SBDB conservan procedencia separada.
- Luna/301, Io/501, Europa/502, Ganimedes/503, Calisto/504, Titán/606 y Tritón/801: una entidad Nivel A por objeto, con rutas SPK y elementos medios separados. Padre físico y centro SPK no se confunden.
- Puck: una entidad \`natural-satellite:Uranus:715\` con **dos soluciones**, URA182 y URA184. Se recuperó de la fuente cruda el marco Laplace de URA184 sin reescribir el informe 2A.
- Cinco satélites de Plutón compartidos entre JPL mean elements y \`sb_sat.api\`: cinco entidades, no diez.
- Cinco grupos ambiguos de satélites sin nombre: localizador \`source-row-N\` adicional, sin afirmar fusiones no publicadas.
- Unión calculada, no estimada: **${integer.format(crosswalk.coverage.canonicalEntitiesIncludingShowerFlows)} entidades** incluidas lluvias; ${integer.format(crosswalk.coverage.physicalCanonicalEntities)} cuerpos físicos; ${crosswalk.coverage.duplicateOrOverlapRows} solapamientos/filas duplicadas explícitas. Hash de unión \`${crosswalk.unionSHA256}\`.
- \`horizons/20134340.json\` queda etiquetado **diagnóstico PLU060**, nunca referencia final; la referencia activa es CSPICE_N0067 conics desde SBDB.

## 4. Fase 2B.1 — contenedor y round-trip histórico

Contenedor \`atlas-catalog-binary/v1\`: cabecera fija de 128 bytes, magic/version/endian, hashes de esquema/snapshot/payload, cabecera JSON alineada, offsets y conteos, float64 little-endian, máscaras de presencia para 43 campos y 23 valores escalares, diccionario UTF-8 deduplicado, lexemas numéricos exactos, IDs/aliases, categoría/nivel/padre/fuente, bloques físicos sparse y cobertura por tipo/nivel.

Los lexemas numéricos se guardan aparte del diccionario semántico para superar el límite real de \`Map\` sin reducir precisión ni omitir campos. El round-trip comparó **${integer.format(roundtrip.cellsChecked)} celdas** por valor/tipo y **${integer.format(roundtrip.aliasesChecked)} aliases**, todos los campos ausentes, ramas y bloques sparse. \`16 Psyche\` conserva \`diameter_sigma="-1/+4"\`: presencia cruda verdadera, valor escalar desconocido, nunca cero. No se promete serialización JSON byte a byte; las páginas originales conservan sus hashes.

- Registros: **${integer.format(container.rowCount)}**; omisiones: **0**.
- Identidad origen: \`${container.sourceIdentitySHA256}\`.
- Identidad canónica SBDB: \`${container.canonicalIdentitySHA256}\`.
- Contenedor: **${bytes(container.bytes)}**, SHA-256 \`${container.sha256}\`.
- Diccionario: ${integer.format(container.dictionaryCount)} entradas / ${bytes(container.dictionaryBytes)}.
- Secciones: ${container.sectionCount}; aliases: ${integer.format(container.aliasCount)}.
- Empaquetado: ${ms(container.elapsedMs)}; RSS máximo observado ${giB(container.memory.maxObservedRSSBytes)}.
- Round-trip/verificación completa: ${ms(roundtrip.elapsedMs)}; RSS máximo observado ${giB(roundtrip.memory.maxObservedRSSBytes)}. Este tiempo compara las 68,5 millones de celdas y no representa la carga de la aplicación.

## 5. Tamaños por arquitectura

| Arquitectura/artefacto | Tamaño | Resultado |
|---|---:|---|
| Binario completo | ${bytes(container.bytes)} | Round-trip exacto |
| Binario gzip 9 | ${bytes(compressed['catalog.atlasbin.gz'].bytes)} | Almacenamiento comparativo |
| Binario Brotli 11 / ventana 22 | ${bytes(compressed['catalog.atlasbin.br'].bytes)} | Almacenamiento comparativo |
| 122 chunks base64, 8 MiB | ${bytes(browser8.architecture.classicChunkScriptBytes)} | 117,49 s en una carga; poco margen |
| 31 chunks base64, 32 MiB | ${bytes(browser32.architecture.classicChunkScriptBytes)} | 132,27 s; descartado |
| 122 chunks gzip-base64, 8 MiB | ${bytes(chunks.totalScriptBytes)} | Prototipo 2B.1 superado |
| Scripts gzip concatenados, comparativa | ${bytes(compressed['classic-chunks-concatenated.js.gz'].bytes)} | No es descompresión automática file:// |
| Scripts Brotli concatenados, comparativa | ${bytes(compressed['classic-chunks-concatenated.js.br'].bytes)} | No es descompresión automática file:// |
| HTML actual + loader + manifest + chunks gzip | ${bytes(distributionBytes)} | Medición histórica, no distribución oficial |
| **Modular oficial: 94 paquetes/220 chunks + app/loader/Worker/manifiesto** | **${bytes(modularFinal.totalDistributionBytes)}** | **Arquitectura aprobada por el usuario** |

El payload binario comprimido por chunks es ${bytes(chunks.totalStoredBytes)} antes de base64. El HTML único proyectado con gzip-base64 necesita ${integer.format(browser.architecture.singleHTML.projectedCodeUnits)} code units frente a un máximo V8 de ${integer.format(browser.architecture.singleHTML.v8MaxCodeUnits)}; con base64 sin gzip serían ${integer.format(browser8.architecture.singleHTML.projectedCodeUnits)}. La reserva disponible con el 20 % exigido es ${integer.format(browser.architecture.singleHTML.requiredWith20PercentReserveCodeUnits)} code units. **HTML único descartado**, sin reducir float64 ni omitir campos.

## 6. Carga y memoria real en Chrome

Todas las ejecuciones usaron proceso nuevo, \`file://\`, \`offline:true\`, scripts clásicos locales y Worker Blob. No se afirma caché de disco fría del SO. El hash integral se verifica en Node; Chrome verifica cada chunk binario, orden, offsets, cabecera, esquema y cuatro muestras sin repetir una segunda pasada de 1 GiB.

| Variante | Ejecuciones | Mediana | Máximo | Pico privado observado |
|---|---:|---:|---:|---:|
| 8 MiB base64 | 1 | ${ms(browser8.summary.medianTotalLoadMs)} | ${ms(browser8.summary.maxTotalLoadMs)} | ${giB(browser8.summary.maxObservedPrivateBytes)} |
| 32 MiB base64 | 1 | ${ms(browser32.summary.medianTotalLoadMs)} | ${ms(browser32.summary.maxTotalLoadMs)} | ${giB(browser32.summary.maxObservedPrivateBytes)} |
| 8 MiB gzip + hash integral repetido | 1 | ${ms(browserGzipFullHash.summary.medianTotalLoadMs)} | ${ms(browserGzipFullHash.summary.maxTotalLoadMs)} | ${giB(browserGzipFullHash.summary.maxObservedPrivateBytes)} |
| **8 MiB gzip, verificación por chunks** | **3** | **${ms(browser.summary.medianTotalLoadMs)}** | **${ms(browser.summary.maxTotalLoadMs)}** | **${giB(browser.summary.maxObservedPrivateBytes)}** |

Las tres cargas finales fueron ${browser.measurements.map(run => ms(run.load.totalMs)).join(', ')}. Máximo de working set observado: ${giB(browser.summary.maxObservedWorkingSetBytes)}. Memoria privada cargada máxima tras GC: ${giB(Math.max(...browser.measurements.map(run => run.loaded.process.privateBytes)))}; tras liberar, máximo observado ${giB(Math.max(...browser.measurements.map(run => run.released.process.privateBytes)))}. El heap principal cargado quedó alrededor de 1 MiB porque la mayor parte reside en ArrayBuffers/Worker; por eso se mide también el proceso completo. El máximo es muestreado, no un pico absoluto. Tras liberar y forzar GC en la prueba, el heap volvió aproximadamente a 0,8 MiB; la retención del allocator del proceso varía.

Worker Blob y \`DecompressionStream('gzip')\` funcionaron desde \`file://\`. No se usó \`fetch\`, XHR, \`importScripts\`, servidor ni red. Cada archivo JS tiene hash en Node y cada payload binario tiene hash en el Worker.

## 7. Distribución oficial y Fase 2B.2

La arquitectura oficial es la distribución modular offline de **94 paquetes y 220 chunks**, con aplicación ligera, índice, 32 bloques orbitales, 32 fichas, SPK, satélites naturales, satélites menores y lluvias IAU MDC. Total regenerado: **${bytes(modularFinal.totalDistributionBytes)}**, incluidos app, loader, Worker y manifiesto clásico. HTML único queda descartado; cualquier cambio posterior exige regenerar manifiesto y hashes. Los 122 chunks anteriores son solamente el prototipo histórico que permitió medir el descarte.

QA 2B.2 en \`research/phase2b-modular/phase2b2-qa.json\`: cuatro perfiles, **100.000 puntos**, cuatro draw calls de puntos, LOD 25.000/50.000/100.000, Worker float64→Float32 de render, escala real/logarítmica, foco en cuatro fechas y fuera del LOD, órbitas bajo demanda y Plutón deduplicado. Resultados: **${number.format(modularQA.summary.minFPS)} fps mínimo**, ${ms(modularQA.summary.maxReadyMs)} hasta listo como máximo, cero errores/red y cero frames >500 ms.

Pico privado muestreado 2B.2: **${giB(modularQA.summary.maxObservedPrivateBytes)}**; working set máximo: ${giB(modularQA.summary.maxObservedWorkingSetBytes)}. Es memoria alta y muestreada, no certificación de teléfono. Las capturas reales muestran la nube concentrada; las logarítmicas son solo inspección visual. Los 17 destacados y \`catalogSearch\` separado, punto/ficha para enanos sin cartografía y selector explícito de soluciones de lluvia se mantienen como decisiones verificadas en 2B.3.

### Fase 2B.3 — búsqueda, picking y fichas

La evidencia \`research/phase2b-modular/phase2b3-qa.json\` cierra este alcance en el prototipo y queda enlazada a los hashes de aplicación/Worker comprobados por el verificador. La búsqueda global sigue separada de los **${phase2b3QA.results[0].functional.featured.bodies} destacados**.

| Perfil | Consultas | Curadas | Listo | FPS | Frames >500 ms | DPR real/esperado | Fondo más cercano |
|---|---:|---:|---:|---:|---:|---:|---:|
${phase2b3QA.results.map(result => `| ${result.profile.name}${result.profile.touch ? ' (emulación)' : ''} | ${Object.keys(result.functional.searches).length} | ${result.functional.curated.length} | ${ms(result.readyMs)} | ${number.format(result.performance.fps)} | ${result.performance.over500ms} | ${result.picking.dpr.actual}/${result.picking.dpr.expected} | ${number.format(result.picking.background.nearestPointCSSPx)} CSS px |`).join('\n')}

- El resumen contiene **${phase2b3QA.summary.searchTypes} tipos de consulta**; \`TYPE:cometa\` y \`TYPE:asteroide\` solo se ejecutan en \`desktop-1440x900\`. Se validan **${phase2b3QA.summary.curatedCanonicalEntities} entidades curadas**, una ficha por entidad y Plutón sin duplicar.
- Picking GPU RGB \`globalRow+1\`, fondo 0 y DPR/target/escala de puntos coincidentes. El fondo devuelve \`null\`, con el punto más cercano siempre a más de 12 CSS px (mínimo **${number.format(phase2b3MinBackgroundCSSPx)} CSS px**). Oclusión positivo→\`null\`→positivo: \`${phase2b3QA.results[0].picking.occlusion.controlBefore}\` → \`${String(phase2b3QA.results[0].picking.occlusion.occluded)}\` → \`${phase2b3QA.results[0].picking.occlusion.controlAfter}\`.
- \`rendererInfoStable\`, \`normalRenderStable\`, \`normalPixelsStable\` y \`stateRestored\` son \`true\`; renderer, píxeles del render normal y estado quedan inalterados. \`noNumericSource=true\`, y Nivel D no presenta overflow en \`summary\`, \`orbit\` ni \`sources\`.
- \`orbitBlocksResident\` se coteja con \`__ATLAS_MODULAR__.state.orbit.size\` y es positivo tras el foco en los cuatro perfiles; ya no se publica el tamaño del \`Map\` legado como si fuese la caché total.
- Revisión independiente \`${independentReview.reviewer}\`: **${independentReview.battery.passed}/${independentReview.battery.commands} comandos**, sin fallos y enlazada al hash de la QA vigente. No equivale a la revisión final de todo el Atlas.
- Los **${independentReview.buildReproducibility.inputs} inputs** permanecen sin deriva tras la regresión. Dos salidas completas consecutivas y dos compilaciones independientes adicionales coinciden; se sellan \`${independentReview.buildReproducibility.completeBuildSHA256}\`, metafiles, runtime, manifiestos e inventario de código.
- Las diez capturas tienen scroll global cero, viewport completo y desplazamiento ambiguo limitado a \`.catalog-scroll\`; el revisor independiente las abrió y aprobó una por una.
- Puck y lluvias no preseleccionan solución (iniciales \`${phase2b3QA.results[0].functional.puckSelector.initial.value || '(vacío)'}\` y \`${phase2b3QA.results[0].functional.showerSelector.initial.value || '(vacío)'}\`); el usuario elige explícitamente. Nivel D conserva posición \`${String(phase2b3QA.results[0].functional.selected.levelD.position)}\`.

Las fuentes SBDB se muestran con URL, fecha y hashes reales; \`expectedMatches=true\` y \`domVisible=true\` en los cuatro perfiles:

| Perfil | URL | Fecha UTC | snapshotSHA256 | packageSHA256 |
|---|---|---|---|---|
${phase2b3QA.results.map(result => `| ${result.profile.name} | ${result.ui.sources.href} | ${result.ui.sources.snapshotDateUTC} | \`${result.ui.sources.snapshotSHA256}\` | \`${result.ui.sources.packageSHA256}\` |`).join('\n')}

Mínimo **${number.format(phase2b3QA.summary.minFPS)} fps**, listo máximo ${ms(phase2b3QA.summary.maxReadyMs)}, cero errores/red y cero frames >500 ms. Pico privado muestreado **${giB(phase2b3QA.summary.maxObservedPrivateBytes)}** y working set máximo ${giB(phase2b3QA.summary.maxObservedWorkingSetBytes)}; no es memoria física de teléfono. Las **${phase2b3Captures.length} capturas** declaran al menos 300 ms de asentamiento (mínimo ${number.format(phase2b3MinCaptureSettleMs)} ms):

${phase2b3Captures.map(capture => `- \`${capture.basename}\` — ${capture.profile}/${capture.case}, ${number.format(capture.settleMs)} ms.`).join('\n')}

## 8. Validado y no validado

**Validado en el prototipo:** evidencia 233/233; reconciliación completa; 48/48 referencias v2; normalizador; ${integer.format(massEvidence.evaluations)} propagaciones v2; mpmath independiente y comparación cruzada; crosswalk; contenedor; ${integer.format(roundtrip.cellsChecked)} celdas; aliases; sparse; distribución modular y hashes; 100.000 puntos en 1440×900, 1920×1080, 390×844 y 320×568; FPS/bloqueo en esos perfiles; foco lejano y fuera de LOD; búsqueda global, picking RGB con oclusión/fondo, fichas canónicas y fuentes visibles de 2B.3; cero errores/red; HTML de producción sin cambios.

**No validado:** móvil físico, memoria real de teléfono, precisión física de extrapolaciones hasta 2050, Fases 2B.4 y 3–7, integración en producción y revisión independiente final de todo el Atlas. La aprobación modular no certifica hardware ni precisión física.

## 9. Decisiones aprobadas y límites vigentes

1. Distribución modular offline oficial; HTML único descartado salvo petición expresa posterior.
2. Mantener 17 destacados + \`catalogSearch\` separado; no destruir el contrato de \`mobile_qa.js\`.
3. Ceres/Haumea/Makemake/Eris como punto/ficha, nunca mapas falsos.
4. Escala real por defecto, encuadre dinámico y logarítmica global opcional sin alterar float64.
5. Lluvias con selector explícito de soluciones; nunca elegir una silenciosamente.
6. Nivel D sin posición inventada; desconocidos como null/«no publicado», no cero.

## 10. Reproducción

Desde \`.build\`:

\`\`\`powershell
npm run test:phase1
npm run test:phase2
npm test
node src/create-phase2b-code-inventory.mjs
node src/test-phase2b-crosswalk.mjs
node --max-old-space-size=4096 src/test-phase2-massive.mjs
python verify_near_parabolic_mpmath.py
node src/validate-phase2-horizons.mjs --offline --check
node --max-old-space-size=8192 src/test-phase2b-catalog-binary.mjs
node --max-old-space-size=4096 research/run-phase2b1-prototype.mjs --runs=3
node --max-old-space-size=4096 src/verify-phase2-evidence.mjs
node research/run-phase2b-modular.mjs --runs=3
node research/run-phase2b-emulated-qa.mjs
node --max-old-space-size=4096 research/run-phase2b2-qa.mjs
node research/capture-phase2b2-log.mjs
node src/test-catalog-picking.mjs
node --max-old-space-size=4096 research/run-phase2b3-qa.mjs
node --max-old-space-size=8192 src/verify-phase2b-modular.mjs
node research/run-phase2b3-independent-review.mjs
# Revisión visual independiente y sellado posterior:
node research/run-phase2b3-independent-review.mjs --attach-capture-review=logs/phase2b3-independent-review/capture-review.json
node src/report-phase2b-modular.mjs
node src/report-phase2b.mjs
node src/verify-phase2b3-closure.mjs
\`\`\`

La ejecución independiente repite los 17 comandos y deja 17 logs con fecha, tamaño y SHA-256. Tras abrir las diez capturas, \`--attach-capture-review\` verifica las notas/hashes y repite dos compilaciones antes de sellar \`INDEPENDENT_REVIEW_2B3.json\`; ambos pasos son obligatorios antes de los dos informes. El empaquetado se reproduce con \`pack-phase2b-catalog.mjs\`, \`create-phase2b1-chunks.mjs --chunk-mib=8 --gzip\` y \`measure-phase2b1-compression.mjs\`. No ejecutar \`report-phase2.mjs\`. La política temporal/LOD y las definiciones empaquetado/cargado/visible están en \`research/phase2b/POLITICA_CATALOGO_2B.md\`.
`;
const reportPath = path.join(outDir, 'INFORME_FASE_2B.md');
await writeFile(reportPath, markdown);
const artifactPaths = [
  'data/phase2b/evidence-inventory-v1.json', 'data/phase2b/code-inventory-v1.json', 'data/phase2b/baseline-initial-v1.json',
  'data/phase2b/catalog-propagation-v2.json', 'data/phase2b/catalog-propagation-v2.sha256',
  'data/phase2b/horizons-validation-v2.json', 'data/phase2b/horizons-validation-v2.sha256',
  'data/phase2b/near-parabolic-mpmath-v1.json', 'data/phase2b/near-parabolic-mpmath-v1.sha256',
  'data/phase2b/identity-crosswalk-v1.json', 'data/phase2b/catalog-roundtrip-v1.json',
  'research/phase2b1-prototype/report.json',
  'research/phase2b-modular/FINAL_MANIFEST.json', 'research/phase2b-modular/INFORME_DISTRIBUCION_MODULAR_2B.md',
  'research/phase2b-modular/build-inputs.json', 'research/phase2b-modular/build-session.json',
  'research/phase2b-modular/phase2b2-qa.json', 'research/phase2b-modular/phase2b3-qa.json', 'research/phase2b-modular/INDEPENDENT_REVIEW_2B3.json',
  'research/phase2b1-prototype/compression-measurements.json', 'research/phase2b/validation-summary.json',
  'research/phase2b/POLITICA_CATALOGO_2B.md', 'research/phase2b/FORMATO_BINARIO_2B1.md',
  'research/phase2b/DECISIONES_DISTRIBUCION_2026-11-24.md', 'research/phase2b/INFORME_FASE_2B.md',
];
const artifacts = [];
for (const relative of artifactPaths) artifacts.push({ path: relative, bytes: (await stat(path.join(root, relative))).size, sha256: await hashFile(path.join(root, relative)) });
const parentGeneratedAt = new Date().toISOString();
if (Date.parse(parentGeneratedAt) < Date.parse(modularFinal.generatedAt)) throw new Error('El manifiesto superior sería anterior a FINAL_MANIFEST');
const manifest = {
  schema: 'atlas-phase2b-report-manifest/v1', generatedAt: parentGeneratedAt, htmlSHA256: htmlHash,
  distributionApproval: 'approved-modular-offline-by-user', numericalSolver: 'v2', phase2b2: modularQA.summary,
  phase2b3: phase2b3QA.summary, realMobileValidated: false, physicalMemoryCertified: false,
  decisions: {
    distribution: 'modular-offline-94-packages-220-chunks', singleHTML: 'discarded',
    catalogSearch: 'separate-from-17-featured', dwarfsWithoutMaps: 'catalog-point-and-ficha',
    distantObjects: 'real-default-dynamic-framing-optional-global-log', showers: 'explicit-solution-selector',
  },
  modularCandidate: {
    status: 'approved-official-architecture', packages: modularFinal.packages, chunks: modularFinal.chunks,
    totalDistributionBytes: modularFinal.totalDistributionBytes, realMobileValidated: false, physicalMemoryCertified: false,
  },
  artifacts,
};
await writeFile(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
const parentGate = await assertPhase2bParentManifest({ root, parentManifest: manifest, finalManifest: modularFinal, qa: phase2b3QA, gpuQA: modularQA, closure: phase2b3Closure, distribution: modularDistribution, manifestJSBytes: modularManifestJSBytes });
console.log(JSON.stringify({ schema: manifest.schema, report: 'research/phase2b/INFORME_FASE_2B.md', withRegression, distributionBytes, medianLoadMs: browser.summary.medianTotalLoadMs, maxLoadMs: browser.summary.maxTotalLoadMs, phase2b3Closure: { pass: phase2b3Closure.pass, captures: phase2b3Closure.captureCount, finalManifestSealed: finalGate.pass, parentManifestSealed: parentGate.pass, independentReview: finalGate.independentReview }, pass: true }, null, 2));
