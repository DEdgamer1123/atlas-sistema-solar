# Puerta obligatoria de build, publicación y cierre

**Estado: BLOQUEADO. `atlas100=false`.**

La secuencia siguiente es obligatoria y no admite excepciones.

**Ruta seleccionada: A — modelos obligatorios.** Se exigen 21 modelos interactivos y cero ausencias. La ruta B está descartada. `research/phase6/COVERAGE_ROUTE.json` es un input obligatorio del build y de la actualización atómica. Las capturas base serán 42 (21 × 2).

**Estado del staging:** 21/21 modelos presentes, pero **Saturno sigue bloqueado por falta de presión numérica y `pressureEvidence` en su frontera estable**. No se promociona a build hasta resolverlo.

## 1. Prerrequisitos científicos

Comando real de la puerta:

```powershell
node src/assert-phase6-build-ready.mjs
```

El archivo contiene una entrada CLI que invoca `assertPhase6BuildReady(root)`. Devuelve 1 y escribe `ready:false` si hay fallos; devuelve 0 solo si la puerta completa está verde. La ejecución de 2026-12-04 devolvió 1 antes de esbuild y quedó conservada en `logs/phase6-build-ready/cli.log` (SHA-256 `291e0a62f717f57a7fc001e91d87065498b18cb7ca59e971526440479f33c70a`). No se compiló.

La puerta comprueba en fresco:

- 17 modelos interactivos reales y 21 registros Nivel A.
- Esquema, fuentes y locators de todos los modelos y capas.
- Oráculo independiente completo y coincidente con la aplicación.
- Snapshots, bytes y SHA-256.
- Júpiter, Saturno, Urano y Neptuno con `pressurePa` numérico y `pressureEvidence` por cada frontera renderizada: `sourceId`, `locator` y valor coincidente. Texto como «1–10 Mbar», `pressurePa:null` o un número sin evidencia específica no desbloquean el build.
- IDs exactos: `sun`, `mercury`, `venus`, `earth`, `mars`, `jupiter`, `saturn`, `uranus`, `neptune`, `pluto`, `moon`, `io`, `europa`, `ganymede`, `callisto`, `titan`, `triton`. Otro cuerpo no puede sustituir uno ausente para llegar a 17.
- Todo `interactiveModel=true` debe tener `representation.mesh=true` y un visual correspondiente en `ATLAS_BODIES`. Un modelo presente solo como dato o punto de catálogo no cuenta como modelo interactivo; la mutación `interactive-without-mesh-rejected` lo demuestra.
- Decisión escrita de un revisor independiente sobre Ceres, Haumea, Makemake y Eris, con una justificación por cuerpo.

La decisión actual es `models-required`: el revisor concluyó que los cuatro cuerpos necesitan modelos publicados/documentados. Los artefactos son una transcripción explícita de esa revisión read-only, no una aprobación ni una firma del revisor. Los campos JSON por sí solos no bastan: `research/phase6/ABSENCE_POLICY_REVIEW.json` debe enlazar su SHA-256 y `logs/phase6-absence-policy/review.log`, con hash y bytes verificados, revisor y declaraciones de no edición. Para una futura aprobación se exige además `reviewerWroteArtifact=true`; el implementador no puede aprobarla.

**La independencia es procedural, no criptográfica.** Los hashes prueban integridad/vínculo de la evidencia, no la identidad del revisor ni su independencia real.

## 2. Actualización atómica de evidencia

Antes de compilar, cualquier cambio científico debe aplicarse con:

```powershell
python research/update-phase6-evidence-atomically.py
```

El coordinador genera siete artefactos en staging: datos, oráculo, cobertura, manifiesto de fuentes, `COVERAGE_ROUTE.json`, decisión y revisión de ausencias. `src/verify-phase6-candidate.mjs` evalúa esos candidatos con la misma puerta, incluidos los cuatro gigantes y la revisión procedural. Solo si todo es verde reemplaza los siete archivos, conserva backup y escribe `research/phase6/ATOMIC_UPDATE.json`. Ante fallo no reemplaza nada o revierte el reemplazo.

La ejecución de seguridad devolvió 1 antes del reemplazo y los cuatro archivos vigentes conservaron exactamente los mismos hashes. No se hizo una actualización parcial.

## 3. Compilación doble

Solo cuando la puerta anterior sea verde, `src/build-phase2b-modular.mjs` podrá compilar. El propio script ejecuta dos compilaciones consecutivas y exige:

- mismos grafos de entrada;
- mismo application/Worker/runtime;
- mismos artefactos completos byte a byte;
- inputs inmutables entre ambas.

La puerta está importada al comienzo del build, antes de crear el lock o invocar esbuild.

## 4. Publicación idéntica

`src/publish-phase2b4.mjs` vuelve a evaluar la puerta antes de copiar archivos. Además ejecuta `assertCurrentBuildInputs()` y `src/publication-build-guard.mjs` para impedir un build viejo con fuentes nuevas, comprobando inputs, build-session, manifest, aplicación, Worker y runtime antes de copiar. La publicación debe contener exactamente el `applicationSHA256` probado, junto con los paquetes verificados.

## 5. QA sobre el mismo hash

Todas las fases deben repetirse contra ese mismo `applicationSHA256`: 2B.4, 3, 4, 5, 6 y 7. Las capturas deben revisarse visualmente después de generarse. No se aceptan QA antiguas ni hashes de otro build.

## 6. Batería y revisión independiente

Un revisor independiente con `ATLAS_REVIEWER_ID` real ejecuta los 28 comandos desde cero. Deben conservarse los 28 logs, fechas, bytes, hashes y exit codes, incluso cuando alguno falle.

Después deben existir y ser válidas:

- auditoría científica R2;
- revisión geométrica/UI;
- `INDEPENDENT_REVIEW.json`;
- `SCIENTIFIC_REVIEW.json`;
- `CAPTURE_REVIEW.json`.

El implementador no puede rellenar esas revisiones ni declararlas.

## 7. Cierre

`src/verify-phase7-evidence.mjs` y `src/verify-phase7-closure.mjs` recalculan artefactos, snapshots, QA, publicación, capturas, logs, revisiones y reproducibilidad.

Cualquier condición incumplida produce:

- exit code distinto de cero;
- `atlas100=false`;
- informe de bloqueo.

No hay una excepción editorial ni una aprobación por marketing, conteo de objetos, hashes aislados o tests que se autoaprueban.

## Pruebas de rechazo

`src/test-phase6-build-gate.mjs` genera `research/phase6/phase6-build-gate-mutations.json`. Demuestra el rechazo de Saturno sin presión, presión numérica sin evidencia, aprobación de ausencias sin revisión/hash/log, build viejo con inputs nuevos y sustitución de IDs. Un fixture procedural válido y un fixture de publicación actual se incluyen como controles positivos; ninguno es una aprobación real ni modifica `atlas100`.
