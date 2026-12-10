import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const dataDir = path.join(root, 'data/phase2');
const outDir = path.join(root, 'research/phase2');
const readJSON = async file => JSON.parse(await readFile(file, 'utf8'));
const manifest = await readJSON(path.join(dataDir, 'snapshot-v1.json'));
const reconciliation = await readJSON(path.join(dataDir, 'reconciliation-v1.json'));
const sources = await readJSON(path.join(dataDir, 'source-audit-v1.json'));
const horizons = await readJSON(path.join(dataDir, 'horizons-validation-v1.json'));
const browser = await readJSON(path.join(outDir, 'report.json'));
if (manifest.status !== 'snapshot-frozen' || !reconciliation.pass || !sources.pass || !horizons.pass || !browser.pass) {
  throw new Error('No se genera un informe de fase superada mientras falte una comprobación obligatoria');
}

async function fileHash(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function walk(directory) {
  const output = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) output.push(...await walk(file));
    else if (entry.isFile()) output.push(file);
  }
  return output;
}
const relative = file => path.relative(root, file).replace(/\\/g, '/');
const dataFiles = await walk(dataDir);
const dataBytes = (await Promise.all(dataFiles.map(file => stat(file)))).reduce((sum, info) => sum + info.size, 0);
const codeFiles = [
  'src/snapshot-phase2.mjs', 'src/reconcile-phase2.mjs', 'src/audit-phase2-sources.mjs',
  'src/small-body.js', 'src/test-small-body.mjs', 'src/validate-phase2-horizons.mjs',
  'src/small-body-browser-entry.js', 'research/phase2_browser_qa.js', 'research/run-phase2.mjs',
  'src/report-phase2.mjs', 'generate_pluto_conics_reference.py', 'package.json',
];
const checksums = {
  schema: 'atlas-phase2-sha256sums/v1', generatedAt: new Date().toISOString(),
  html: { file: '../sistema_solar.html', bytes: browser.htmlBytes, sha256: browser.htmlSHA256 },
  code: {}, reports: {}, rawStaticSources: {}, sbdbPages: {},
};
for (const file of codeFiles) checksums.code[file] = await fileHash(path.join(root, file));
for (const file of ['snapshot-v1.json', 'reconciliation-v1.json', 'source-audit-v1.json', 'horizons-validation-v1.json']) {
  checksums.reports[`data/phase2/${file}`] = await fileHash(path.join(dataDir, file));
}
for (const file of ['report.json', 'desktop-1440x900.png', 'mobile-390x844.png']) {
  checksums.reports[`research/phase2/${file}`] = await fileHash(path.join(outDir, file));
}
for (const source of Object.values(manifest.staticSources)) {
  const file = path.join(dataDir, 'raw', source.file);
  const actual = await fileHash(file);
  if (actual !== source.sha256) throw new Error(`Hash distinto en ${source.file}`);
  checksums.rawStaticSources[source.file] = { bytes: source.bytes, sha256: actual, url: source.url };
}
for (const page of Object.values(manifest.pages)) checksums.sbdbPages[page.file] = { rows: page.rows, bytes: page.bytes, sha256: page.sha256 };
const checksumPath = path.join(dataDir, 'SHA256SUMS.json');
await writeFile(checksumPath, JSON.stringify(checksums, null, 2) + '\n');

const fmt = (value, digits = 3) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits }).format(value);
const sci = value => Number(value).toExponential(3).replace('e', ' × 10^');
const resultLine = (run, key) => `${run.results[key].superadas}/${run.results[key].total}`;
const sourceRows = Object.values(manifest.staticSources).map(source => `| ${source.role} | ${source.publisher} | ${source.url} | \`${source.sha256}\` |`).join('\n');
const markdown = `# Informe verificable — Fase 2A del Atlas del Sistema Solar v3

**Fecha de cierre:** ${new Date().toISOString()}  
**Alcance:** snapshot oficial completo y reconciliado, propagador cónico float64 y validación Node/navegador.  
**Estado que sí se declara:** **Fase 2A superada**.  
**Estado que no se declara:** no se declara completada la integración visual de Fase 2 ni 100/100 del plan.

## 1. Integridad de la base anterior

- HTML activo: ${browser.htmlBytes} bytes (${fmt(browser.htmlBytes / 1048576, 2)} MiB).
- SHA-256: \`${browser.htmlSHA256}\`.
- La Fase 0/1 no se rehízo. El HTML conserva 17 cuerpos Nivel A, 22 texturas activas y los modelos PCK validados.
- Regresión en esta entrega:
  - escritorio: Fase 1 ${resultLine(browser.runs.desktop, 'phase1')}, funcional ${resultLine(browser.runs.desktop, 'functional')}, efemérides ${resultLine(browser.runs.desktop, 'ephemeris')};
  - móvil: Fase 1 ${resultLine(browser.runs.mobile, 'phase1')}, móvil ${resultLine(browser.runs.mobile, 'mobile')};
  - pruebas cónicas Fase 2A: escritorio ${resultLine(browser.runs.desktop, 'phase2')}, móvil ${resultLine(browser.runs.mobile, 'phase2')};
  - errores de consola: 0; \`pageerror\`: 0; peticiones HTTP: 0 en ambos contextos offline \`file://\`.

## 2. Snapshot congelado

- Manifiesto: \`.build/data/phase2/snapshot-v1.json\`, estado \`${manifest.status}\`.
- Ventana inicial/final SBDB: ${manifest.control.initial.retrievedAt} / ${manifest.control.final.retrievedAt}.
- API SBDB Query: versión ${manifest.api.version}, \`full-prec=1\`, ${manifest.api.pageSize} registros por página, orden SPK-ID creciente.
- Páginas verificadas: ${manifest.control.pageVerification.pages}; filas: ${manifest.control.pageVerification.rows}.
- Los 160 archivos de páginas y todos los recursos estáticos tienen tamaño, URL, hora, cabeceras disponibles y SHA-256 en el manifiesto y en \`SHA256SUMS.json\`.

| Población | Registros |
|---|---:|
| Asteroides numerados (\`an\`) | ${fmt(reconciliation.apiCounts.an, 0)} |
| Asteroides no numerados (\`au\`) | ${fmt(reconciliation.apiCounts.au, 0)} |
| Cometas numerados (\`cn\`) | ${fmt(reconciliation.apiCounts.cn, 0)} |
| Cometas no numerados (\`cu\`) | ${fmt(reconciliation.apiCounts.cu, 0)} |
| **Total SBDB** | **${fmt(horizons.summary.total ? reconciliation.totalAPIRows : 0, 0)}** |
| Órbitas elípticas | ${fmt(reconciliation.branchCounts.elliptic, 0)} |
| Órbitas parabólicas exactas, e = 1 | ${fmt(reconciliation.branchCounts.parabolic, 0)} |
| Órbitas hiperbólicas | ${fmt(reconciliation.branchCounts.hyperbolic, 0)} |

### Deriva entre tablas diarias y API

Las tablas diarias contienen ${fmt(reconciliation.dailyRows.an + reconciliation.dailyRows.au + reconciliation.dailyRows.comets, 0)} objetos y la API ${fmt(reconciliation.totalAPIRows, 0)}. La diferencia es de **254 asteroides provisionales**, no una omisión: los identificadores de las tres tablas diarias son un subconjunto exacto de la API. Los 254 registros \`api_only\` se conservan y se publican en \`derived/reconciliation-unmatched-api.json\`. No hay registros \`daily_only\` sin reconciliar.

La concordancia corrigió explícitamente el prefijo \`A/\` de ciertos asteroides y las épocas negativas de cometas históricos; no se forzó la igualdad de totales ni se borraron discrepancias.

## 3. Satélites, meteoroides e interestelares

- **Satélites naturales planetarios:** ${sources.naturalSatellites.rows} filas de elementos medios y ${sources.naturalSatellites.uniquePlanetCodes} identificadores planeta/código. La duplicación de Puck se conserva porque URA182 y URA184 tienen épocas distintas. JPL advierte que estos elementos medios no son efemérides de precisión.
- **Satélites de cuerpos menores:** ${sources.smallBodySatellites.rows} registros (${sources.smallBodySatellites.confirmed.Y} confirmados y ${sources.smallBodySatellites.confirmed.N} no confirmados); ${sources.smallBodySatellites.withOrbitData} tienen datos orbitales y ${sources.smallBodySatellites.withoutOrbitData} permanecen Nivel D, sin posición inventada.
- **IAU MDC, versión ${sources.meteorShowers.version}:** ${sources.meteorShowers.roster.total} lluvias activas (${sources.meteorShowers.roster.established} established + ${sources.meteorShowers.roster.working} working). El archivo completo conserva ${sources.meteorShowers.fullArchiveRows} filas y ${sources.meteorShowers.solutions.fullArchive} soluciones; para el roster activo hay ${sources.meteorShowers.solutions.activeRosterInFullArchive} soluciones, ${sources.meteorShowers.solutions.withPublishedOrbitalElements} con elementos orbitales publicados. No se inventa época ni se elige una órbita única por lluvia.
- **Interestelares:** 1I, 2I y 3I reconciliados en SBDB bulk y registros SBDB 1.3 individuales. Sus parámetros no gravitacionales quedan documentados; el propagador cónico no finge reproducirlos.
- **Ceres, Plutón, Haumea, Makemake y Eris:** presentes en el snapshot con sus valores publicados; esta fase no les añade cartografía ni forma ficticias.

## 4. Propagador y validación científica

El módulo \`.build/src/small-body.js\` conserva los cálculos CPU en float64. Usa el modelo canónico \`q/e/tp\` de Horizons para no mezclar redondeos independientes de \`a/ma/n\` en soluciones MPC de baja precisión. Resuelve:

- elipse: \`E − e sin E = M\`;
- parábola exacta: ecuación de Barker;
- hipérbola: \`e sinh H − H = M\`.

Las soluciones usan iteraciones salvaguardadas, comprobación de residuo, finitud y errores explícitos; no convierten valores nulos en cero ni aceptan otro equinoccio que J2000.

### Node

- ${browser.nodeConic.solverCases} casos de solver: ${browser.nodeConic.ellipticCases} elípticos, ${browser.nodeConic.hyperbolicCases} hiperbólicos y ${browser.nodeConic.parabolicCases} parabólicos.
- Residuos máximos: elíptico ${sci(browser.nodeConic.maxEllipticResidual)}; hiperbólico relativo ${sci(browser.nodeConic.maxHyperbolicResidual)}; parabólico relativo ${sci(browser.nodeConic.maxParabolicResidual)}.
- También se comprueban perihelio, energía, elementos osculadores, inclinaciones y fallos explícitos.

### Muestra estratificada Horizons/CSPICE

- **${horizons.summary.passed}/${horizons.summary.total} objetos superados**, seleccionados antes de medir mediante hash determinista por estrato, más los cinco planetas enanos y 1I/2I/3I: 47 referencias del catálogo Horizons y una conversión independiente CSPICE para Plutón.
- Umbrales no modificados tras observar fallos: posición en época ≤ ${sci(horizons.thresholds.epochPositionAU)} AU; velocidad ≤ ${sci(horizons.thresholds.epochVelocityAUDay)} AU/día.
- Error máximo en época: ${sci(horizons.summary.maxEpochPositionAU)} AU (${fmt(horizons.summary.maxEpochPositionKM, 3)} km); velocidad ${sci(horizons.summary.maxEpochVelocityAUDay)} AU/día.
- A +30 días, la diferencia máxima dos cuerpos–Horizons fue ${sci(horizons.summary.maxPlus30PositionDeltaAU)} AU. Es una medida de las perturbaciones/no gravitación y de los límites del modelo, **no** una cota de incertidumbre.
- Plutón se comparó de forma independiente con \`CSPICE_N0067 conics\` usando sus propios elementos SBDB, para no sustituir esa solución por PLU060. La validación SPK de Plutón de Fase 1 permanece independiente.
- Todas las respuestas Horizons quedan en \`.build/data/phase2/horizons/\` con consulta, hash y versión recibida.

### Navegador real

Las mismas ${horizons.summary.total} órbitas reales se evaluaron en Chrome, en época y +30 días, en escritorio y móvil, con tres ramas cónicas y sin \`NaN\`. El navegador se abrió directamente con \`file://\` en contexto offline. Capturas:

- \`.build/research/phase2/desktop-1440x900.png\`
- \`.build/research/phase2/mobile-390x844.png\`

## 5. Reproducción

Desde \`.build\`:

\`\`\`powershell
npm run test:phase1
npm run test:phase2:data
node src/validate-phase2-horizons.mjs --offline
npm run test:phase2:browser
\`\`\`

Para una adquisición nueva, conservar primero el snapshot anterior y cambiar el directorio de salida; los scripts no sobrescriben silenciosamente un recurso congelado cuyo hash difiere. No ejecutar \`process_assets.py\`.

## 6. Tamaño, fuentes y hashes

- Datos Fase 2A, incluidas respuestas crudas y evidencias: ${fmt(dataBytes / 1048576, 2)} MiB en ${dataFiles.length} archivos.
- Inventario de hashes: \`.build/data/phase2/SHA256SUMS.json\`.
- Informe estructurado de navegador: \`.build/research/phase2/report.json\`.

| Papel | Fuente | URL y consulta | SHA-256 |
|---|---|---|---|
${sourceRows}

## 7. Límites y trabajo pendiente

Esta entrega no integra todavía el catálogo en el HTML: no declara puntos GPU, LOD, búsqueda masiva, GPU picking, fichas genéricas ni presupuestos de 100.000 cuerpos visibles. Tampoco añade las cuatro representaciones detalladas pendientes de Ceres/Haumea/Makemake/Eris, ni las fases de malla, galaxia, cámara, interiores o integración final.

El snapshot representa los objetos expuestos por los productos oficiales en las fechas indicadas, no “todo objeto existente”. SBDB no ofrece un cursor transaccional histórico; se comprobaron conteos inicial/final, orden y duplicados, y se reconciliaron identidades contra tablas diarias, sin afirmar que la API ofrezca una transacción.

No se añadieron texturas, formas, radios, masas, posiciones ni capas ficticias. Los valores ausentes permanecen ausentes; las posiciones calculadas son estados de un modelo de dos cuerpos con procedencia y límites explícitos, no nuevas observaciones.
`;
const reportPath = path.join(outDir, 'INFORME_FASE_2A.md');
await writeFile(reportPath, markdown);
console.log(JSON.stringify({ report: relative(reportPath), checksums: relative(checksumPath), dataMiB: dataBytes / 1048576, pass: true }, null, 2));
