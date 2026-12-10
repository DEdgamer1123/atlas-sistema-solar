import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashFile, readJSON } from './phase2-evidence-lib.mjs';
import { verifyBuildReproducibility } from './phase2b-bundle-lib.mjs';
import { assertPhase2b4Closure, assertPhase2b4IndependentReview } from './phase2b4-closure-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const output = path.join(root, 'research/phase2b4');
const [qa, publication, review] = await Promise.all([
  readJSON(path.join(output, 'phase2b4-qa.json')),
  readJSON(path.join(root, 'public/atlas/PUBLICATION.json')),
  readJSON(path.join(output, 'INDEPENDENT_REVIEW_2B4.json')),
]);
const closure = await assertPhase2b4Closure({ root, qa, publication });
await assertPhase2b4IndependentReview({ root, review, qa, closure });
const buildReproducibility = { ...await verifyBuildReproducibility(root), verifiedAt: new Date().toISOString() };
const number = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const gib = value => number.format(value / 1073741824);
const report = `# Informe de Fase 2B.4 — Atlas del Sistema Solar v3

**Fecha:** 1 de diciembre de 2026  
**Estado:** Fase 2B.4 superada en la publicación modular offline. Fases 3–7 pendientes; no se declara 100/100.  
**Publicación verificada:** \`public/atlas/index.html\`, SHA-256 \`${closure.applicationSHA256}\`.

## Alcance y producción

La publicación contiene 94 paquetes y 220 chunks, con 415 artefactos cuyos bytes y SHA-256 se recalcularon. El archivo histórico \`sistema_solar.html\` conserva 468.944.154 bytes y SHA-256 \`${closure.originalSHA256}\`; no se utilizó como banco de pruebas ni se sustituyó. La aplicación probada es la publicación modular, no una maqueta.

La unión canónica visible contiene **${integer.format(publication.coverage.identityEntities)} entidades** y **${integer.format(publication.coverage.sourceRecords)} registros fuente**. Los ${publication.coverage.sourceRecords - publication.coverage.identityEntities} solapes se conservan como procedencia sin duplicar entidades. La interfaz muestra el snapshot UTC 2026-11-24 y los conteos globales sin necesidad de abrir una ficha.

## Matriz superada

- **32/32 filtros** en cuatro perfiles: 8 planetas, 5 enanos, 992 lunas, 1.589.228 asteroides, 4.089 cometas, 8.391 TNO, 3 interestelares y 1.079 entradas IAU MDC. La paginación queda confinada al scroll interno.
- **Identidad:** Plutón y las siete lunas curadas mantienen una entidad y una ficha; los cuatro enanos sin mapa usan puntos y cálculo SBDB, sin esfera ni textura añadida.
- **Nivel D:** 449 filas fuente enlazan 449 IDs comprobados sin posición artificial; 444 entidades tienen nivel canónico D y cinco solapes plutonianos permanecen unidos a NATURAL.
- **Satélites:** 461 filas naturales / 460 entidades, 46 registros físicos, Puck con dos soluciones y 537 registros de satélites de cuerpos menores.
- **Lluvias:** 947 activas, 1.079 entradas y 2.199 soluciones; selector sin preselección, \`AdNo\` duplicado y entradas fuera del roster, sin crear meteoroides individuales.
- **Interestelares:** 1I, 2I y 3I conservan rama abierta y advertencia visible de parámetros no gravitacionales.
- **Precisión:** el pie distingue SPK, modelo cónico, Nivel D, elementos medios y ausencia de propagación. La fecha de cálculo JD(TDB) ya no se denomina época de elementos.

## Accesibilidad y responsive

| Perfil | Carga (s) | FPS | axe | Objetivos táctiles fallidos | Capturas |
|---|---:|---:|---:|---:|---:|
${qa.results.map(result => `| ${result.profile.name}${result.profile.touch ? ' (emulación)' : ''} | ${number.format(result.readyMs / 1000)} | ${number.format(result.performance.fps)} | ${result.axe.violations.length} | ${result.touchTargets.length} | ${result.captures.length} |`).join('\n')}

Las 16 capturas tienen scroll global cero, viewport completo y contenido específico visible, incluida la advertencia no gravitacional. No se eliminaron toasts ni focos antes de fotografiar para ocultar defectos. axe-core 4.14.1 no encontró infracciones WCAG 2 A/AA y WCAG 2.1 A/AA en los estados medidos. Los controles móviles tienen objetivos de al menos 44 CSS px; los paneles cerrados usan \`inert\`, \`aria-hidden\` y \`aria-expanded\`.

Mínimo medido: **${number.format(qa.summary.minFPS)} fps**; carga máxima: **${number.format(qa.summary.maxReadyMs / 1000)} s**; cero errores/red y cero frames >500 ms. Pico privado muestreado: **${gib(qa.summary.maxObservedPrivateBytes)} GiB**; working set máximo: ${gib(qa.summary.maxObservedWorkingSetBytes)} GiB. Son máximos muestreados del árbol Chrome, no cotas absolutas ni memoria física certificada.

## Revisión independiente y reproducibilidad

Revisor: \`${review.reviewer}\`. Regresión: **${review.regressionReview.battery.passed}/${review.regressionReview.battery.commands}**; capturas revisadas visualmente: **${review.captureReview.captures.length}/${closure.captureCount}**. La revisión enlaza esta QA, sus PNG y la aplicación actual.

Build completo \`${buildReproducibility.completeBuildSHA256}\`; ${buildReproducibility.inputs} inputs sin deriva, dos builds consecutivos y dos compilaciones independientes idénticas. Esto acredita reproducibilidad, no sustituye las pruebas científicas ni la revisión visual.

## Pendientes y límites

No se validó móvil físico ni memoria física: \`realMobileValidated=false\` y \`physicalMemoryCertified=false\`. La finitud y el encuadre no validan extrapolaciones cónicas; SBDB contiene elementos osculadores de dos cuerpos. No se añadieron meteoroides individuales, tapa de alcantarilla, texturas, radios, masas ni posiciones inventadas. Los acercamientos no se presentan como choques predichos.

Fase 3 (malla multiescala), Fase 4 (Gaia/galaxia), Fase 5 (gizmo/cámara), Fase 6 (interiores) y Fase 7 (integración final) siguen pendientes. **No se declara 100/100.**
`;
await writeFile(path.join(output, 'INFORME_FASE_2B4.md'), report);
const artifactPaths = [
  'public/atlas/PUBLICATION.json', 'public/atlas/index.html', 'public/atlas/position-worker.js', 'public/atlas/modular-runtime.iife.js', 'public/atlas/manifest.json',
  'research/phase2b4/phase2b4-qa.json', 'research/phase2b4/capture-review.json', 'research/phase2b4/INDEPENDENT_REVIEW_2B4.json', 'research/phase2b4/INFORME_FASE_2B4.md',
  'research/phase2b-modular/INDEPENDENT_REVIEW_2B3.json', 'research/phase2b-modular/build-inputs.json', 'research/phase2b-modular/build-session.json',
  'data/phase2b/code-inventory-v1.json',
];
const artifacts = [];
for (const relative of artifactPaths) artifacts.push({ path: relative, sha256: await hashFile(path.join(root, relative)) });
const manifest = {
  schema: 'atlas-phase2b4-final-manifest/v1', generatedAt: new Date().toISOString(),
  status: 'phase2b4-closed-offline-publication', pass: true,
  applicationSHA256: closure.applicationSHA256, positionWorkerSHA256: closure.positionWorkerSHA256,
  runtimeSHA256: closure.runtimeSHA256, publicationSHA256: closure.publicationSHA256, originalSHA256: closure.originalSHA256,
  qaSHA256: await hashFile(path.join(output, 'phase2b4-qa.json')), summary: qa.summary,
  buildReproducibility, captures: closure.captures, artifacts,
  realMobileValidated: false, physicalMemoryCertified: false, phases3To7: 'pending', atlas100: false,
};
await writeFile(path.join(output, 'FINAL_MANIFEST.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ schema: manifest.schema, report: 'research/phase2b4/INFORME_FASE_2B4.md', pass: true, captures: closure.captureCount, applicationSHA256: closure.applicationSHA256, originalSHA256: closure.originalSHA256, realMobileValidated: false, physicalMemoryCertified: false }, null, 2));
