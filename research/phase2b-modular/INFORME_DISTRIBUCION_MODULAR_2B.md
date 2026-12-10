# Distribución modular offline — Fase 2B

**Fecha:** 29 de noviembre de 2026  
**Estado:** distribución modular offline aprobada por el usuario como arquitectura oficial; Fases 2B.2 y 2B.3 cerradas en su ámbito de prototipo tras la verificación independiente.  
**Producción:** sin cambios; `sistema_solar.html` conserva SHA-256 `168fcab1d1addef1373e4901611f66a0129460de281af5402171d71b3b060c31`.  
**Límite:** la aprobación arquitectónica no certifica móvil físico, memoria real de teléfono ni validación final de hardware.

## 1. Precisión y alcance

SBDB aporta elementos osculadores y el runtime calcula posiciones con propagación cónica de dos cuerpos. La finitud no demuestra precisión ni trayectorias exactas hasta 2050. Los módulos orbitales contienen modelo, época, fuente y advertencia de calidad. El prototipo identifica la posición como calculada por modelo; encuadrar un objeto no valida la extrapolación física.

El solver v2 corrige la rama casi parabólica con serie sin cancelación, estabilización a precisión de máquina, `cosh(H)−1` por serie y formas estables para `x` y `r`. El antiguo máximo de ~434 AU en época era un artefacto numérico y solo se conserva como diagnóstico v1. La referencia vigente registra **159.79094553547404 AU** en época (spkid 54352837), 2763.900608908886 AU en 1800, 934.6913202829924 AU en J2000 y 949.4521571161931 AU al final de 2050. El caso 1000566 queda en 4.308123445440972 AU; mpmath independiente a 90 dps obtiene 4.308123445441204 AU, con diferencia JavaScript↔mpmath máxima por componente de 1.6452395001920195e-12 AU frente a la tolerancia float64 predeclarada de 2e-12 AU. Horizons v2 conserva **48/48**, máximo 4.012525915983863 km.

El prototipo ya integra nube GPU/LOD, selector de escala y foco/órbitas bajo demanda; 2B.3 cierra en este ámbito la búsqueda global, el picking y las fichas canónicas. Quedan fuera 2B.4 y las Fases 3–7, incluidas malla multiescala, galaxia, gizmo, interiores, colisiones y acercamientos. No se añadieron satélites artificiales, meteoroides individuales sin catálogo ni tapa de alcantarilla. Los 122 chunks anteriores permanecen como prototipo superado; no son esta distribución.

## 2. Cobertura materializada

- **1.595.397 entidades canónicas** y **1.595.411 registros fuente** enlazados.
- **1.593.317 registros SBDB**, todos presentes en 32 bloques orbitales float64 y 32 bloques de ficha con 43 celdas crudas.
- **461 filas/460 identidades** de satélites naturales, 20 tablas, **46 registros físicos** y una entidad Puck con URA182+URA184.
- **537 satélites de cuerpos menores**: 499 confirmados, 38 no confirmados, 88 con datos orbitales, 449 Nivel D; solo 8 reúnen el conjunto orbital completo declarado.
- **947 lluvias activas**, 1.079 entradas de archivo, 2.199 soluciones y **1.952 enlaces exactos roster↔archivo**; 95 soluciones históricas adicionales y 132 entradas/152 soluciones fuera del roster se conservan.
- **26 targets/40 segmentos SPK**, con reensamblado binario idéntico y 120 comparaciones de estado exactas.

El índice contiene **4.826.136 postings** en 4.822.046 grupos. Hay **822 colisiones reales**; `SOHO` devuelve 1465 candidatos y `301` distingue Luna de `sbdb:20000301`. Formas calificadas `SBDB:`, `NAIF:`, `JPL:` y `CANONICAL:` resuelven por tipo; una colisión devuelve `ambiguous`, nunca una selección silenciosa. El marcador `-` se conserva en datos pero no genera alias.

## 3. Paquetes y tamaños

| Módulo | Bytes binarios/JSON | Scripts clásicos gzip-base64 | Chunks |
|---|---:|---:|---:|
| Aplicación ligera | 16.337.268 B (15,58 MiB) | — | 1 |
| Identidad/búsqueda | 253.135.806 B (241,41 MiB) | 127.253.820 B (121,36 MiB) | 31 |
| 32 bloques orbitales | 151.448.320 B (144,43 MiB) | 143.030.484 B (136,4 MiB) | 32 |
| 32 bloques de ficha | 734.831.607 B (700,79 MiB) | 294.793.874 B (281,14 MiB) | 95 |
| Satélites naturales + física | 913.361 B (0,87 MiB) | 98.679 B (0,09 MiB) | 1 |
| Satélites de cuerpos menores | 753.683 B (0,72 MiB) | 114.366 B (0,11 MiB) | 1 |
| IAU MDC roster + archivo | 12.187.935 B (11,62 MiB) | 1.751.584 B (1,67 MiB) | 2 |
| 26 paquetes SPK | 339.501.024 B (323,77 MiB) | 397.964.654 B (379,53 MiB) | 58 |

- Paquetes funcionales: **94**; chunks totales: **220**.
- Scripts de paquetes: **965.007.461 B (920,3 MiB)**.
- Loader: 19.898 B (0,02 MiB); Worker de posiciones: 6189 B (0,01 MiB); manifiesto clásico: 267.194 B (0,25 MiB).
- **Distribución oficial completa:** **981.638.010 B (936,16 MiB)**, incluidos aplicación, loader, Worker y manifiesto clásico; sin contar artefactos históricos de desarrollo, QA/capturas ni el contenedor monolítico anterior.
- Shell de aplicación: **16.337.268 B (15,58 MiB)**, 452.606.886 B (431,64 MiB) menos base64 SPK incrustado. Esto no es un ahorro total: SPK se carga aparte.

## 4. Round-trip y pruebas

- Identidad: IDs únicos, fuentes completas, 822 colisiones, `SOHO=1465`, `301`, `Europa`, Puck, Plutón y cinco satélites plutonianos verificados.
- SBDB: **68.512.631 celdas** y 17.526.487 comprobaciones escalares; identidad `92a9576d66fa9664660d6961ed2c697fb773061dd3831c65bc77c5baec6a34a5`.
- Naturales: HTML original, 461 soluciones y 46 joins físicos; cotas Kerberos/Styx y cero de Nereid preservados.
- `sb_sat`: JSON original, flags, `~38`, `119,7`, `-186`, padres y Nivel D verificados.
- IAU MDC: textos JSON originales conservados para no perder `-0`; 1.952 enlaces recalculados, flags de siete caracteres, 15 diferencias de cabecera, 83 cambios de longitud y 110 conflictos cabecera/solución.
- SPK: `Buffer.equals(original, reensamblado)=true`, SHA-256 `7e5da047da67b79312160d394f556ce7e80af61c123e66c6e7a0a2e6bcf40b34`, 120 estados idénticos.
- Manifiesto: **94 paquetes y 220 hashes de chunks** verificados.

## 5. Carga bajo demanda y memoria residente

El arranque carga los 26 targets SPK porque el Atlas evalúa los 17 cuerpos y todas sus órbitas. El índice se carga al primer `catalogSearch`. Cada consulta SBDB carga como máximo un bloque orbital y uno de ficha; caché limitada a **2 orbitales + 1 ficha**.

Después de cargar índice, Plutón, primer/último SBDB, naturales, pequeños satélites y lluvias:

- Catálogo residente antes de liberar bloques: **285.494.477 bytes (272,27 MiB)**.
- Tras liberar bloques: solo el índice, 253.135.806 B (241,41 MiB).
- **No se materializó el contenedor SBDB de 971,06 MiB**.
- SPK reensamblado estable: 339.500.622 B (323,77 MiB); es necesario para el Atlas completo y no se confunde con el catálogo SBDB bajo demanda.

## 6. Atlas real A/B — Chrome, offline y file://

Tres ejecuciones por perfil y arquitectura (12 arranques totales), con instrumentación de memoria cada 500 ms:

| Métrica | Modular | Monolito actual |
|---|---:|---:|
| Tiempo hasta listo, mediana | 30,7 s | 11,25 s |
| Tiempo hasta listo, mínimo–máximo | 27,88 s–43,93 s | 10,19 s–19,93 s |
| FPS mínimo | 59,43 | 59,59 |
| Frames >500 ms | 0 | 0 |

Pico privado muestreado conjunto: **3 GiB**; working set máximo: 3,22 GiB. Es un máximo muestreado, no un pico absoluto. La memoria modular es mayor que la del monolito al cargar el índice y módulos auxiliares; el beneficio demostrado es no cargar todo SBDB, no una reducción universal de memoria o tiempo.

Regresiones en cada carga modular:

- Escritorio: Fase 2A 6/6, Fase 1 7/7, funcional 27/27, efemérides 12/12.
- Móvil emulado 390×844: Fase 2A 6/6, Fase 1 7/7, móvil 15/15.
- Cero HTTP, `console.error`, `pageerror`, recursos fallidos y errores de Worker.
- Capturas: `desktop-1440x900.png` y `mobile-390x844.png`.

## 7. Fase 2B.2 — GPU, Worker, LOD y foco

QA final `phase2b2-qa.json`, enlazada por SHA-256 a `atlas-light.html` y `position-worker.js`:

| Perfil | Puntos | Draw calls de puntos | Listo | FPS | Frames >500 ms |
|---|---:|---:|---:|---:|---:|
| desktop-1440x900 | 100.000 | 4 | 41,3 s | 59,87 | 0 |
| desktop-1920x1080 | 100.000 | 4 | 35,14 s | 59,88 | 0 |
| mobile-390x844 (emulación) | 100.000 | 4 | 29,35 s | 59,87 | 0 |
| mobile-320x568 (emulación) | 100.000 | 4 | 27,99 s | 59,9 | 0 |

- LOD verificado: **25.000 / 50.000 / 100.000**; contador visible `visibles 100.000 / cargados 1.593.317 / empaquetados 1.593.317`.
- Cuatro `THREE.Points`; Worker con float64 científico y Float32 solo para render; `orbitBlocksResident=0` tras construir el LOD bloque a bloque.
- Escala real por defecto y logarítmica global opcional; esta última solo transforma la presentación.
- Foco verificado en época, 1800, J2000 y final de 2050, incluido un resultado fuera del LOD; órbitas elípticas cerradas y parabólicas/hiperbólicas abiertas bajo demanda.
- Plutón deduplicado frente al Nivel A; cero errores de consola, página, Worker, red, recursos y cero frames >500 ms.
- Mínimo global: **59,87 fps**; listo máximo: **41,3 s**.
- Pico privado muestreado: **3,9 GiB**; working set máximo muestreado: 4,11 GiB. Es un valor alto, medido cada 500 ms en el árbol Chrome, no una cota absoluta ni memoria de teléfono.
- Capturas revisadas: `phase2b2-mobile-390x844-dpr2.png`, `phase2b2-mobile-320x568-dpr2.png` y sus variantes `-log.png`. En escala real la nube queda concentrada; las logarítmicas solo facilitan inspección visual.
- QA complementaria `qa-emulation.json`: 4 perfiles, pass=true; también emulación, nunca dispositivo físico.

El A/B anterior y esta QA miden cosas distintas: no se mezclan sus FPS ni sus picos de memoria.

## 8. Fase 2B.3 — búsqueda, picking y fichas

Cierre de prototipo registrado en `phase2b3-qa.json`, enlazado por SHA-256 a la aplicación y al Worker verificados. La búsqueda global permanece separada de los **17 destacados**; no altera su contrato.

| Perfil | Consultas | Curadas | Listo | FPS | Frames >500 ms | DPR real/esperado | Fondo más cercano |
|---|---:|---:|---:|---:|---:|---:|---:|
| desktop-1440x900 | 10 | 8 | 22,83 s | 59,54 | 0 | 1/1 | 225,54 CSS px |
| desktop-1920x1080 | 8 | 8 | 24,28 s | 59,6 | 0 | 1/1 | 232,53 CSS px |
| mobile-390x844 (emulación) | 8 | 8 | 24,33 s | 59,75 | 0 | 2/2 | 159,62 CSS px |
| mobile-320x568 (emulación) | 8 | 8 | 28,57 s | 60,06 | 0 | 2/2 | 89,66 CSS px |

- El resumen cubre **10 tipos de consulta**. `TYPE:cometa` y `TYPE:asteroide` se ejercitan solo en `desktop-1440x900` por su coste; los demás perfiles ejecutan los ocho tipos restantes.
- Se verifican **8 entidades canónicas curadas**, una sola ficha y los 17 destacados intactos, con Plutón deduplicado.
- Picking GPU RGB con ID `globalRow+1` y fondo 0. El DPR esperado coincide con el real, el target con el drawing buffer y la escala de puntos con el DPR. La sonda de fondo devuelve `null` y el punto más cercano queda a más de 12 CSS px (mínimo medido: **89,66 CSS px**).
- Oclusión comprobada como positivo→`null`→positivo: `sbdb:1000566` → `null` → `sbdb:1000566`.
- Tras las pasadas de picking, `rendererInfoStable`, `normalRenderStable`, `normalPixelsStable` y `stateRestored` son `true`: renderer, render normal, píxeles y estado quedan inalterados.
- `orbitBlocksResident` mide la caché real `__ATLAS_MODULAR__.state.orbit`, no el `Map` legado de `CatalogLayer`. Tras el foco hay 1/1/1/1 bloques residentes por perfil y diagnóstico=caché en todos ellos; un cero inicial tras construir el LOD no se interpreta como residencia posterior total.

Fuentes SBDB visibles y cotejadas con los datos esperados; se publican los valores reales de cada resultado QA:

| Perfil | URL | Fecha UTC | snapshotSHA256 | packageSHA256 |
|---|---|---|---|---|
| desktop-1440x900 | https://ssd-api.jpl.nasa.gov/sbdb_query.api | 2026-11-24 | `c7b02e95b0dbf05d771ec9019492fb35f10a65e376d9c402292c4a9a34e95d68` | `9bb5b2fd61c4059b4655e9423ad7b50767e38d14e52dfca3017d4cd3060555db` |
| desktop-1920x1080 | https://ssd-api.jpl.nasa.gov/sbdb_query.api | 2026-11-24 | `c7b02e95b0dbf05d771ec9019492fb35f10a65e376d9c402292c4a9a34e95d68` | `9bb5b2fd61c4059b4655e9423ad7b50767e38d14e52dfca3017d4cd3060555db` |
| mobile-390x844 | https://ssd-api.jpl.nasa.gov/sbdb_query.api | 2026-11-24 | `c7b02e95b0dbf05d771ec9019492fb35f10a65e376d9c402292c4a9a34e95d68` | `9bb5b2fd61c4059b4655e9423ad7b50767e38d14e52dfca3017d4cd3060555db` |
| mobile-320x568 | https://ssd-api.jpl.nasa.gov/sbdb_query.api | 2026-11-24 | `c7b02e95b0dbf05d771ec9019492fb35f10a65e376d9c402292c4a9a34e95d68` | `9bb5b2fd61c4059b4655e9423ad7b50767e38d14e52dfca3017d4cd3060555db` |

- `expectedMatches=true`, `domVisible=true` y `noNumericSource=true`: las etiquetas no sustituyen las fuentes por números.
- El wrapping de Nivel D queda sin overflow en `summary`, `orbit` y `sources` (los tres valores son `false` en los cuatro perfiles).
- Puck y lluvias comienzan sin solución preseleccionada (valor inicial `(vacío)` y `(vacío)`); el cambio es explícito. Nivel D conserva posición `null`, sin inventar coordenadas.
- Mínimo global: **59,54 fps**; listo máximo: **28,57 s**; cero errores/red y cero frames >500 ms. Pico privado muestreado: **4,09 GiB**; working set máximo muestreado: 4,31 GiB. Son métricas del árbol Chrome cada 500 ms, no memoria certificada de teléfono.
- Revisión independiente `atlas-2b4-independent-reviewer-2026-12-01-r1`: **17/17 comandos**, sin fallos, con hash de esta QA y límites físicos en `false`. La revisión se generó después de la QA y antes de este informe.
- Reproducibilidad: **63 inputs** y **7 artefactos de build** permanecen byte-idénticos tras toda la regresión. Dos salidas completas consecutivas y dos nuevas compilaciones independientes coinciden; SHA-256 completo `3c399de1a9449ce36c68384d160e1c738a4bcaf9fe6e0a86194c872eaf2e1003`.
- Las diez capturas tienen encuadre DOM validado: scroll global cero, aplicación igual al viewport y búsqueda ambigua confinada a `.catalog-scroll`. El revisor independiente abrió y aprobó las diez imágenes finales; sus notas y hashes están en `INDEPENDENT_REVIEW_2B3.json`.

Las **10 capturas** tienen al menos 300 ms de asentamiento (mínimo declarado: 300 ms):

- `phase2b3-desktop-1440x900-level-d.png` — desktop-1440x900/level-d, 300 ms.
- `phase2b3-desktop-1440x900-parabolic.png` — desktop-1440x900/parabolic, 300 ms.
- `phase2b3-desktop-1440x900-hyperbolic.png` — desktop-1440x900/hyperbolic, 300 ms.
- `phase2b3-desktop-1440x900-interstellar.png` — desktop-1440x900/interstellar, 300 ms.
- `phase2b3-desktop-1440x900-search-ambiguous.png` — desktop-1440x900/search-ambiguous, 300 ms.
- `phase2b3-mobile-390x844-level-d.png` — mobile-390x844/level-d, 300 ms.
- `phase2b3-mobile-390x844-parabolic.png` — mobile-390x844/parabolic, 300 ms.
- `phase2b3-mobile-390x844-hyperbolic.png` — mobile-390x844/hyperbolic, 300 ms.
- `phase2b3-mobile-390x844-interstellar.png` — mobile-390x844/interstellar, 300 ms.
- `phase2b3-mobile-390x844-search-ambiguous.png` — mobile-390x844/search-ambiguous, 300 ms.

## 9. Validado y pendiente

**Validado en el prototipo:** crosswalk completo, aliases y colisiones, cobertura de todos los catálogos, round-trips, hashes, carga selectiva, SPK idéntico, Atlas desktop/emulado, 100.000 puntos, LOD, Worker, escalas, foco lejano/fuera de LOD, órbitas bajo demanda, búsqueda global, picking RGB con oclusión y fondo, fichas canónicas y fuentes visibles de 2B.3, FPS y bloqueo medidos, cero red/errores y HTML de producción intacto.

**Validado documentalmente:** distribución modular offline aprobada por el usuario como arquitectura oficial. Todo cambio posterior exige regenerar manifiesto y hashes; HTML único queda descartado.

**No validado:** móvil físico, memoria real de teléfono, precisión de trayectorias hasta 2050, integración en producción, Fases 2B.4 y 3–7 y revisión independiente final de todo el Atlas. La aprobación modular no certifica hardware ni habilita esas fases.

## 10. Reproducción

```powershell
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
```

El runner independiente vuelve a ejecutar los 17 comandos en orden y guarda un log hasheado por comando. Después el revisor abre las diez capturas finales y el modo `--attach-capture-review` comprueba sus notas/hashes, repite dos compilaciones en memoria y sella `INDEPENDENT_REVIEW_2B3.json`; sin esa evidencia completa el informe modular se detiene antes de generar un cierre. `npm run test:phase2b3` es un atajo opcional y no sustituye la secuencia anterior. El manifiesto normativo es `research/phase2b-modular/manifest.json`; el inventario final y hashes de QA/capturas están en `FINAL_MANIFEST.json`. La aprobación modular no se interpreta como aprobación del paquete anterior, validación de móvil físico ni autorización para saltar fases.
