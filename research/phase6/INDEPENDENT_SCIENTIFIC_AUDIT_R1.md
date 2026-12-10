# Auditoría científica independiente R1 — Fase 6

**Proyecto:** `C:\Users\Pc\Downloads\sistema solar\.build`  
**Plan:** `C:\Users\Pc\.opencode\plan\atlas-solar-v3-100.md`, §§1, 3, 10, 12 y 14.  
**Modo:** revisión estática independiente y comprobación puntual de fuentes públicas, sin builds ni modificaciones.

## Veredicto

- **Fase 6: NO APROBADA.**
- **Declaración global 100/100: NO PERMITIDA.**
- `phaseComplete=true`, `coverageComplete=true` y `pass=true` no constituyen evidencia científica de cumplimiento.

## Hallazgos críticos

### C-01 — El corte 3D no llega a aplicarse; las tapas no representan una sección válida

`src/scene.js:78-83`; `src/interior-layer.js:37-52,56,59-68`.

El material asigna `clippingPlanes`, pero el renderer nunca activa `localClippingEnabled`. Cada capa recibe un disco completo coplanar en vez de núcleo circular y coronas exteriores. El plano y las tapas no se transforman coherentemente con el ángulo. `capClosed:true` se deriva de nombres, no de geometría.

**Corrección:** corte geométrico real, disco para el núcleo y anillos exteriores, ángulo coherente y validación geométrica/de píxeles.

### C-02 — El interior no sigue al cuerpo ni conserva su escala

`src/interior-layer.js:54`; `src/scene.js:275-295,334-342,368-420`.

La posición se copia una sola vez; `updatePositions()` y `updateScale()` no sincronizan el interior. La cámara sigue al cuerpo y deja el corte atrás.

**Corrección:** sincronizar posición/orientación/escala por frame y ante cambios de escala; probar avance temporal.

### C-03 — La aceptación está forzada y las pruebas son circulares

`research/run-phase6-qa.mjs:24-35,46-47`; `src/test-phase6-interiors.mjs:35-47`.

El runner asigna literalmente `pass:true`, fija `pending:[]` y reduce cobertura a 17 modelos. Importa el propio modelo como oráculo y no contrasta fuentes, geometría, etiquetas, leyenda, escala ni niveles de presión.

**Corrección:** pase calculado desde una matriz explícita con oráculos independientes y fallos obligatorios.

## Hallazgos altos

### A-01 — Faltan fuentes por capa, fronteras y presentación científica detallada

Las 37 capas carecen de `source`; cinco no tienen `outerRadiusKm`. El fallback `layer.outerRadiusKm ?? model.outerRadiusKm` sustituye desconocidos. La UI no presenta los campos por capa, fuentes de interiores, etiquetas ancladas, leyenda ni escala.

**Corrección:** esquema completo, prohibición del fallback radial y panel/etiquetas/leyenda/escala con desconocidos explícitos.

### A-02 — El Sol omite capas obligatorias y contradice sus fuentes

Solo incluye núcleo, radiativa y convectiva. Faltan fotosfera, cromosfera y corona. NSSDCA publica fotosfera (~500 km), cromosfera (~2500 km) y propiedades atmosféricas; MSFC publica valores de densidad/temperatura para las zonas.

**Corrección:** añadir capas documentadas y corregir avisos. La corona puede ser cualitativa, sin frontera radial inventada.

### A-03 — Los gigantes no están definidos por niveles de presión

Júpiter, Saturno, Urano y Neptuno solo identifican 1 bar exterior; las fronteras internas son fracciones radiales con `pressure:null`. Helled/Nettelmann/Guillot no respalda una transición universal exacta a 0,70 R.

**Corrección:** perfiles publicados radio–presión completos y soluciones alternativas; si no existen en el snapshot, no marcar conformidad.

### A-04 — Ganimedes contradice su fuente

El modelo une núcleo y una supuesta capa de hielo hasta la superficie, omitiendo el manto de olivino y sin conservar la corteza de ~900 km.

**Corrección:** núcleo, manto y corteza separados, con estructura radial completa por solución.

### A-05 — Las soluciones de Venus no representan los escenarios publicados

O’Neill publica un escenario terrestre (3147,1 ± 16,8 km, sin núcleo interno) y otro enriquecido (~4000 km con núcleo interno >2000 km). El JSON elimina aproximación y estructura interna del segundo.

**Corrección:** capas completas por escenario e incertidumbre numérica.

### A-06 — Marte y Titán convierten rangos en soluciones incompletas

Marte separa artificialmente 1650 y 1675 km sin perfiles asociados y usa una noticia secundaria. Titán combina extremos de núcleo con una corteza fija de 100 km aunque los parámetros están relacionados.

**Corrección:** rangos como incertidumbre o modelos completos publicados; estudios primarios.

### A-07 — Cambiar de solución apaga el modelo y deja la UI en falso

`src/main.js:451-458`; `src/scene.js:520-531`.

`toggleInterior()` cierra un interior ya visible y el handler escribe «Cerrar capas» incondicionalmente.

**Corrección:** separar cambio de solución de alternar visibilidad; probar A→B→C.

### A-08 — Fuentes secundarias, no revisadas o atribuidas incorrectamente

- Luna: Astronomy.com y NTRS Conference Paper; falta Weber et al. primario.
- Marte: noticia Nature, no estudio primario.
- Io: Physics Today divulgativo.
- Mercurio: enlace Skinner/Pudritz/Cloutier atribuido a Genova.
- Saturno: enlace Fortney et al. atribuido a Mankovich & Fuller.
- Júpiter: primer autor Burkhard Militzer; Wahl es coautor.

**Corrección:** fuentes originales revisadas por pares u oficiales, autoría/DOI/localizador correctos.

### A-09 — No existe snapshot verificable de fuentes de interiores

Solo hay título, URL y localizador. Faltan consulta, versión editorial, DOI, licencia, SHA-256 y snapshot local por documento.

**Corrección:** manifest y snapshots asociados a cada valor/capa.

### A-10 — Cobertura incompleta y ausencia de explicación para objetos sin modelo

Cobertura se declara por 17 cuerpos heredados. No hay matriz para Ceres, Haumea, Makemake, Eris y demás lunas mayores. `selectCanonical()` solo oculta controles.

**Corrección:** matriz Nivel A y ficha explícita de ausencia para el resto.

### A-11 — Componentes exteriores permanecen sobre el interior

Solo se oculta `visual.mesh`; nubes, atmósferas, corona y anillos siguen visibles.

**Corrección:** ocultar/restaurar exactamente todos los componentes exteriores.

### A-12 — Capturas no demuestran el visualizador

Se esperan 150 ms frente a enfoque de 950 ms. Las imágenes no muestran cortes legibles; solo 3 de 17 modelos, sin ángulos/separación/soluciones.

**Corrección:** pausa, espera de enfoque, encuadre y evidencia visual de todos los modelos/estados.

## Hallazgos medios

### M-01 — Fase 7 no es regresión completa

La QA calcula pase por FPS, carga, errores/red, axe y reduced-motion; solo abre Tierra y no repite ciencia de Fase 6.

**Corrección:** presentarla como QA de rendimiento/responsive y exigir batería completa para el cierre global.

### M-02 — Política de desconocidos parcialmente validada

No se prueba fuente para cada valor no nulo, texto de desconocido por campo ni ausencia de fallbacks. Algunas afirmaciones solares de ausencia son falsas.

### M-03 — Radios derivados, aproximados o cotas se materializan como exactos

Valores derivados se muestran con precisión falsa; Calisto convierte una cota de 600 km en esfera concreta.

**Corrección:** `provenance: measured | derived | approximate | upper-bound`, fórmula/rango y representación visual de la incertidumbre.

## Hallazgo bajo

### B-01 — Radio del núcleo terrestre duplicado

`src/interior-layer.js:38` fija 3485 fuera del modelo.

**Corrección:** usar exclusivamente la frontera del modelo seleccionado.

## Comprobaciones favorables

Se encontró respaldo para Júpiter (0,63 R y Z≈0,16–0,19; Militzer et al., DOI 10.3847/PSJ/ac7ec8), Europa (núcleo ~1400 km e hidrosfera 135–185 km; DOI 10.1029/2024JE008928), corteza de Europa (23–47 km; DOI 10.3847/PSJ/abfe10), Plutón (~900 km), Tritón (950 km y 403 km combinados), Io (~0,5 R), valores centrales solares NSSDCA y rangos generales de Titán en Sohl et al. Esto no subsana la falta de trazabilidad completa ni los modelos incoherentes.

Los errores 403/404 no se interpretaron como falsedad. Europa se contrastó mediante registro editorial/indexado.

## Condiciones mínimas para reabrir aprobación

1. Corte real, tapas coherentes y seguimiento posicional/escala.
2. Esquema/UI completos: fuentes, incertidumbre, etiquetas, leyenda y escala.
3. Corregir Sol, gigantes, Ganimedes, Venus, Marte, Titán y radios derivados/cotas.
4. Sustituir fuentes secundarias/mal atribuidas y crear manifest versionado.
5. Reparar soluciones y visibilidad exterior.
6. Rehacer QA con oráculos independientes, capturas válidas y pase derivado de la matriz.

**Conclusión:** Fase 6 no puede aprobarse y el proyecto no puede declarar 100/100 en el estado auditado.
