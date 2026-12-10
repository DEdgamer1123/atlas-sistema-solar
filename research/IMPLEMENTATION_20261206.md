# Implementación de correcciones runtime — 2026-12-06, actualizada 2026-12-08

**Estado:** correcciones implementadas y probadas en la vista previa estable `preview/atlas-v3`. **No es una promoción científica, no es un build oficial y no es 100/100.** `atlas100=false` permanece.

## Cambios principales

1. **Malla gravitatoria multipozo**
   - `src/gravity.js` dibuja **una sola malla continua**: los 35 pozos se suman en el mismo shader, con amplitud y ancho normalizados.
   - El encuadre de la malla es siempre global; seleccionar o enfocar no cambia su centro ni elimina contribuciones.
   - La malla no compara profundidades físicas entre cuerpos y se etiqueta como visualización newtoniana multiescala.
   - El LOD SBDB se oculta mientras la malla está activa para evitar que los puntos tapen los pozos; se restaura al apagarla. `CatalogLayer` sincroniza visibilidad, contador y picking con ese estado.
   - La malla única usa mezcla normal y opacidad de línea `0.58`; así los pozos no se queman a blanco.

2. **Ceres, Haumea, Makemake y Eris en el runtime**
   - `src/data.js` conserva `BODIES` con los 17 cuerpos SPK para no romper el crosswalk y añade `ATLAS_BODIES` con los cuatro enanos SBDB (21 visuales en total).
   - `src/scene.js` carga sus órbitas SBDB congeladas una sola vez, calcula posiciones con `smallBodyState`, evita duplicar GM y no inventa polos PCK.
   - Ceres usa su GM publicado; Haumea/Makemake/Eris no reciben masa inventada.
   - Haumea se dibuja como elipsoide triaxial con radio de colisión del eje mayor; su modelo interior equivalente sigue etiquetado como equivalente, no como esfera física.
   - `src/main.js` mapea `sbdb:20000001`, `sbdb:20136108`, `sbdb:20136472` y `sbdb:20136199` a sus visuales. Ficha, fórmula, fuentes y validación usan SBDB y no SPK inexistente.

3. **Modo galáctico corregido**
   - `src/galaxy-layer.js` convierte la órbita de kpc a pc antes de dibujarla y separa el marco galactocéntrico del inset heliocéntrico Gaia.
   - El inset local Gaia (≤50 pc) acompaña al Sol, con etiqueta explícita de que no es un mapa de toda la Vía Láctea ni una propagación estelar.
   - Se añaden centro galáctico, bulbo y disco como esquema del potencial, no como imagen observacional.
   - La cámara sigue al marcador solar. Se ocultan etiquetas, visuales locales y catálogo SBDB en modo galáctico.
   - El selector y el badge de la interfaz se sincronizan con el modo galáctico.

4. **Órbita galáctica 3D con oscilación vertical**
   - Nuevo `verify_phase4_vertical_mwpotential.py` y `data/phase4/mwpotential2014-vertical-validation-v1.json`.
   - Escenario MWPotential2014 con `W=7,25 km/s` de Schönrich, Binney & Dehnen 2010, MNRAS 403:1829, `https://arxiv.org/abs/0912.3693`; no es una solución observacional del movimiento solar.
   - Resultado: `pass=true`, 1.001 muestras, rango vertical `0,200360343 kpc` y deriva de energía `1,6759e-13`.
   - La amplitud física se exagera ×20 solo en presentación; `diagnostics.verticalScaleNote` y la UI lo declaran. El radio orbital físico permanece `320,000999998` unidades.
   - `test-galaxy-vertical.mjs` verifica el escenario y `test-galaxy-layout.mjs` verifica la exageración exacta ×20.
   - Captura: `C:\Users\Pc\Downloads\sistema solar\.build\preview\atlas-v3\screenshots\final-galaxy-solar-glyph.png`.

5. **Cámara y gizmo**
   - `src/camera-safety.js` contiene ahora `cameraSafetyForFrame`, una función pura sin dependencias de texturas.
   - En modo galáctico no se comprueban los cuerpos locales ocultos; el Sol invisible ya no bloquea el zoom al inset Gaia.
   - En el Sistema Solar se conserva la protección del Sol, del catálogo protegido y del radio de colisión de Haumea.
   - El gizmo ya existente sigue actualizándose con la quaternion de cámara por frame.

6. **Capas, heliosfera, fondo y fórmulas**
   - Tierra sustituida por **cuatro capas composicionales PREM**: núcleo interno 1221,5 km; núcleo externo 3480 km; manto 6346,6 km; corteza 6371 km. Fuente congelada `data/phase6/sources/earth-prem-1981.pdf` (SHA-256 `3ed8c90ddcaa356662f569e6ddc53cc0c00e0c81a0bf6c69b0ecc8cacce7e914`).
   - El oráculo incluye 408 comprobaciones tras añadir las fronteras y campos no nulos de PREM; `schema-and-sources`, `coverage-contract` y `pure-geometry` vuelven a `true`.
   - `interior-layer.js`: capas opacas con `MeshStandardMaterial`, tapas cerradas y borde de tapa; se eliminó el control de ángulo, que no aportaba información.
   - Separación didáctica en vista explosionada: cada capa se coloca al lado de la anterior sumando radios.
   - Etiquetas en pila fija a la derecha para evitar solapamientos.
   - Los modelos de otros planetas conservan sus capas publicadas; no se inventan subfronteras cuando la fuente las agrupa (Saturno, Calisto, Tritón, etc.).
   - El LOD del catálogo se oculta al enfocar un cuerpo, eliminando los puntos que parecían atravesar la Tierra.
   - `heliosphere.js`: capa opcional de heliosfera esquemática, no una esfera medida; radio de presentación ~120 UA.
   - El fondo estelar pasó de esfera finita a `scene.background` equirectangular; no tiene borde al alejar la cámara.
   - El modo galáctico añade un orrery esquemático etiquetado «SISTEMA SOLAR», no a escala, que viaja con el marcador.
   - Las fórmulas del inspector y de la metodología usan MathML nativo (fracciones, subíndices, vectores), sin dependencias.

7. **Puerta contra modelos “interactivos” sin malla**
   - `src/interiors-contract.mjs` exige `representation.mesh=true` y un visual en `ATLAS_BODIES` para cada `interactiveModel=true`.
   - `research/migrate-phase6-data.py` declara la malla de los 21 cuerpos Nivel A, distinguiendo malla física de modelo interior disponible o bloqueado.
   - `research/phase6/BUILD_AND_REVIEW_GATE.md` documenta la nueva exigencia.
   - Nueva mutación `interactive-without-mesh-rejected`: la puerta rechaza el caso.

8. **Alcance del catálogo, sin datos inventados**
   - La interfaz documenta que meteoritos (muestras terrestres) y la tapa de alcantarilla (objeto cultural sin órbita publicada) no se representan como cuerpos del Sistema Solar.
   - No se añadieron órbitas, masas ni posiciones ficticias para esos casos.

## Pruebas ejecutadas

Verdes:

- `npm run test:features`
  - `test-gravity.mjs`: una sola malla, 2 pozos en el fixture, `wellCount=2`, geometría GPU estática y masas retenidas.
  - `test-galaxy-layout.mjs`: radio orbital `320.0009999984375` unidades, relación kpc/pc correcta y exageración vertical exacta ×20.
  - `test-galaxy-vertical.mjs`: `pass=true`, rango vertical `0,200360343 kpc`, deriva `1,6759e-13`.
  - `test-phase5-camera.mjs`: segmento/esfera, empuje exterior, gizmo, Sol oculto en galáctico ignorado y Sol local protegido.
- `node src/test-phase6-build-gate.mjs`: 18 controles verdes, incluido `interactive-without-mesh-rejected`.
- `node src/test-phase6-interiors.mjs`: `schema-and-sources=true`, `coverage-contract=true` y `pure-geometry=true` para los modelos vigentes; el veredicto global sigue `false` por la ruta de 21 y los bloqueos científicos.
- `node src/test-phase2b-aux.mjs`: 95 paquetes, 223 chunks, 975.477.508 bytes de script.
- `node src/test.mjs`: Kepler 100/100, elementos 8/8, 7 lunas y deriva N-cuerpos `2,02e-10`.
- `node src/test-small-body.mjs`: 173 casos, `pass=true`.
- `node src/test-catalog-picking.mjs`: `pass=true`.
- `node src/test-phase3-field.mjs`: 35 masas, 10.000 muestras, `pass=true`.
- `node src/test-phase4-coordinates.mjs`: `pass=true`.
- Compilación de humo esbuild de `src/main.js`: incluye `src/heliosphere.js`, `src/galaxy-layer.js` y `src/data.js`; `src/gravity-atlas.js` ya no existe.

`node src/test-phase6-interiors.mjs` conserva `pure-geometry=true`, pero `pass=false` por cobertura y evidencia científica vigentes: 15/21 modelos, 4 ausencias y bloqueos existentes. `node src/assert-phase6-build-ready.mjs` sigue devolviendo `ready:false` con 28 errores; no se relajó la puerta.

## QA en navegador, vista previa estable

Vista previa estable: `C:\Users\Pc\Downloads\sistema solar\.build\preview\atlas-v3\index.html`. Los paquetes se enlazan desde `research/phase2b-modular/packages`; `public/atlas` no se modificó. Instrucciones en `preview/atlas-v3/LEEME.txt`.

Resultados medidos:

- `BODIES.length=21` y `scene.visuals.size=21`.
- `scene.physicalPositions.size=21`.
- `scene.gravity.bodyCount=35` y `scene.gravity.wellCount=35`; la malla es una sola superficie.
- Los cuatro enanos tienen `catalogRecord` cargado; Ceres conserva su GM publicado sin duplicarlo.
- Haumea: escala triaxial y radio de colisión del eje mayor.
- Con la malla activa: `catalogVisible=0` y `catalogGroupVisible=false`.
- Al apagarla: `catalogVisible=100000` y `catalogGroupVisible=true`.
- Modo galáctico: `orbitRadiusUnits=320.0009999984375`, `markerLocalSeparation=0`, inset Gaia no propagado.
- Consola final sin errores ni warnings.

Capturas revisadas:

- `C:\Users\Pc\Downloads\sistema solar\.build\preview\atlas-v3\screenshots\final-gravity-160.png`
- `C:\Users\Pc\Downloads\sistema solar\.build\preview\atlas-v3\screenshots\final-starfield-infinite.png`
- `C:\Users\Pc\Downloads\sistema solar\.build\preview\atlas-v3\screenshots\final-earth-prem-4layers.png`
- `C:\Users\Pc\Downloads\sistema solar\.build\preview\atlas-v3\screenshots\final-mars-layers-separated.png`
- `C:\Users\Pc\Downloads\sistema solar\.build\preview\atlas-v3\screenshots\final-heliosphere.png`
- `C:\Users\Pc\Downloads\sistema solar\.build\preview\atlas-v3\screenshots\final-galaxy-solar-glyph.png`
- `C:\Users\Pc\Downloads\sistema solar\.build\preview\atlas-v3\screenshots\final-formula-mathml.png`

## Limpieza y vista previa

- Auditoría de referencias sobre `src`: **0 módulos huérfanos**.
- Los generadores `create-phase3-masses.mjs`, `snapshot-phase4-gaia.mjs` y `pack-phase4-gaia.mjs` se registraron en `package.json` (`data:phase3:masses`, `data:phase4:gaia`, `verify:phase4:gaia`) en vez de borrarlos.
- Se eliminó únicamente la carpeta temporal de pruebas `%TEMP%/opencode/atlas-smoke` y sus capturas fallidas.
- Se conservaron evidencias, snapshots, backups, logs, `public/atlas` y el HTML histórico.
- Vista previa estable: `preview/atlas-v3/index.html`; instrucciones en `preview/atlas-v3/LEEME.txt`.
- La carpeta `preview/atlas-v3/packages` es un junction a `research/phase2b-modular/packages`; no se debe mover la vista previa sin recrearlo.

## Lo que sigue bloqueado

- Makemake sigue sin un perfil radial completo científicamente admisible; no se cambió `referenceModelPolicy`.
- No se ejecutó actualización atómica, `ready:true`, build oficial, publicación, 42 capturas ni la batería de 28 comandos.
- `realMobileValidated=false` y `physicalMemoryCertified=false`.
- No se declara `atlas100=true`.

Próximo paso obligatorio: conseguir la fuente de Makemake o mantener el bloqueo, repetir la revisión científica independiente y solo después ejecutar la actualización atómica, el build doble, la publicación y las revisiones finales sobre el mismo `applicationSHA256`.

## Revisión 2026-12-10: malla, corte, capas externas y heliosfera

- **Malla gravitatoria**: `gravity.js` pasa de 160 a **480 divisiones** (3×). El shader aplica un desvanecimiento radial (`smoothstep(0.88, 1.0, r)`) para que el borde visible sea circular y no un cuadrado. Se mantienen los 35 pozos y la única superficie; el coste medido en la vista previa fue 61 FPS.
- **Corte de la Tierra**: `interior-layer.js` sustituye la media esfera por una **cuña de 90°** (270° de superficie exterior). La superficie exterior de la corteza usa la textura real del cuerpo; las caras de corte son anillos y discos cerrados. Se eliminan las superficies interiores que tapaban las capas y el material es opaco (`transparent:false`). A 0 % no hay vista hueca ni "transparente"; a 100 % cada capa es una cuña separada y la cámara se reencuadra sobre el conjunto.
- **Etiquetas y ficha**: las etiquetas 3D muestran solo el nombre y son clicables. La leyenda del inspector es una rejilla 2×2; al pulsar una capa (leyenda, etiqueta, ilustración o malla 3D) aparece una ficha flotante con frontera, procedencia, estado, composición, temperatura y presión. `onInteriorLayer` conecta el picking 3D con la UI.
- **Capas externas**: nueva pestaña **Capas** y `atmosphere-data.json` con capas cualitativas para los 15 cuerpos. La ilustración SVG usa la textura real del planeta y bandas de color; incluye ejemplos (nubes, ozono, meteoros, auroras, satélites, etc.). La Tierra lleva rangos aproximados de referencia; los demás declaran "sin frontera numérica publicada". El texto visible aclara que no son superficies medidas ni están a escala.
- **Heliosfera**: `heliosphere.js` pasa a 160×96 (30.400 polígonos en la cáscara), añade heliofunda y choque de terminación, 700 partículas de viento solar y 460 rayos cósmicos con estelas. La mayoría de los rayos se desvía en la heliopausa y una fracción penetra; la UI y la metodología dicen que la heliosfera **modula** la radiación, no la bloquea. Mientras la heliosfera está activa, el LOD del catálogo se oculta para que no tape la burbuja.
- **Pruebas**: `test-phase6-interiors --geometry-only` vuelve a `pure-geometry=true` con la nueva cuña; el test completo conserva `schema-and-sources`, `coverage-contract`, oráculo, mutaciones, manifiesto y geometría en verde. `test-phase6-build-gate` mantiene 18 controles verdes; `npm run test:features` sigue verde. `assert-phase6-build-ready` continúa en `ready:false` (28 errores), `atlas100=false`.

Capturas nuevas:

- `preview/atlas-v3/screenshots/final-earth-wedge.png`
- `preview/atlas-v3/screenshots/final-earth-separated.png`
- `preview/atlas-v3/screenshots/gravity-480.png`
- `preview/atlas-v3/screenshots/heliosphere-480.png`
- `preview/atlas-v3/screenshots/layers-popover.png`
- `preview/atlas-v3/screenshots/layers-tab-atmosphere.png`
- `preview/atlas-v3/screenshots/jupiter-layers.png`
- `preview/atlas-v3/screenshots/jupiter-atmosphere.png`
- `preview/atlas-v3/screenshots/physical-illustration.png`
- `preview/atlas-v3/screenshots/gravity-480-real.png`

## Revisión 2026-12-10 (segunda): malla sobre el disco y heliosfera

- **Causa real del «transparente»**: la malla gravitatoria es un plano que pasa por el centro de la Tierra; al enfocar, sus líneas quedaban por delante del disco. `syncGlobalVisibility()` oculta la malla y la heliosfera cuando `focusedId` está activo y las restaura en `setView`. La leyenda global también se oculta. La superficie de la Tierra nunca fue transparente.
- **Heliosfera**: se eliminó la retícula de alambre. La cáscara exterior usa un shader de borde (rim) y la interior es el choque de terminación; la heliofunda queda como banda tenue entre ambas. Las partículas tienen estelas radiales y tamaño dependiente de `radiusUnits`.
- **Encuadre**: al activar la heliosfera se guarda la vista previa y se encuadra la burbuja completa; al desactivarla se restaura. Si se enfoca un cuerpo, la heliosfera se oculta y el botón «Ver heliosfera completa» la reencuadra. La leyenda distingue viento solar, rayos cósmicos, heliopausa y choque de terminación.
- **Pruebas**: `npm run test:features` verde; `test-phase6-interiors --geometry-only` verde; `test-phase6-build-gate` 18/18; `assert-phase6-build-ready` sigue `ready:false`; `atlas100=false`.

Capturas nuevas:

- `preview/atlas-v3/screenshots/earth-real-no-mesh.png`
- `preview/atlas-v3/screenshots/heliosphere-480.png`

## Revisión 2026-12-10 (tercera): profundidad, corte frontal y QA

- **Planetas a través de la Tierra**: la Tierra usa un `ShaderMaterial` propio; no incluía los chunks `logdepthbuf` y escribía una profundidad incompatible con el buffer logarítmico del renderer. Los planetas estándar podían pasar el test de profundidad. Se añadieron `logdepthbuf_pars_vertex/fragment` y `logdepthbuf_vertex/fragment` al shader de la Tierra, a la atmósfera, a la malla gravitatoria y a la heliosfera. QA: con Júpiter alineado detrás de la Tierra, Júpiter queda oculto (`qa-occlusion-jupiter.png`).
- **Capas semibugueadas**: el corte de cuña dejaba ver las superficies interiores como domos con huecos. Se sustituyó por un **medio sólido con tapa frontal completa** en el plano z=0: disco del núcleo, anillos del núcleo externo, manto y corteza. El frente muestra una sección limpia; la superficie texturizada queda detrás y se ve al girar 180°. La cámara de corte mira al frente.
- **Picking de capas**: los bordes `LineSegments` usaban el umbral por defecto de `Raycaster` (1 unidad) y robaban la selección en el centro. `InteriorLayer.pick` ignora `face-edge` y solo acepta `face`/`outer`; QA: centro = Núcleo interno, 0,35 NDC = Manto.
- **Pruebas**: `test-phase6-interiors --geometry-only` verde con `faceCount = layerCount`; `npm run test:features` verde; `test-phase6-build-gate` 18/18; sin errores de consola en la QA; `assert-phase6-build-ready` sigue `ready:false`; `atlas100=false`.

Capturas QA:

- `preview/atlas-v3/screenshots/qa-earth-front.png`
- `preview/atlas-v3/screenshots/qa-earth-side90.png`
- `preview/atlas-v3/screenshots/qa-earth-back180.png`
- `preview/atlas-v3/screenshots/qa-occlusion-jupiter.png`
- `preview/atlas-v3/screenshots/qa-layers-front.png`
- `preview/atlas-v3/screenshots/qa-layers-side90.png`
- `preview/atlas-v3/screenshots/qa-layers-back180.png`
- `preview/atlas-v3/screenshots/qa-layers-separated.png`
- `preview/atlas-v3/screenshots/final-earth-cutaway.png`
- `preview/atlas-v3/screenshots/final-earth-separated.png`
- `preview/atlas-v3/screenshots/final-earth-real.png`
