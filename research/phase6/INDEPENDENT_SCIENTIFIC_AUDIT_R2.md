# Auditoría científica independiente R2 del candidato postrevisión de 21 interiores

## 1. Identidad, alcance y autoría

- **Revisor/sesión real:** `ses_db7f69820ffeXgLGOvxPdS4sE2` (el mismo subagente R2 en OpenCode que emitió la revisión anterior).
- **Fecha real de esta actualización:** `2026-12-05T18:04:23.5872408-05:00`.
- **Nuevo candidato revisado:** `C:\Users\Pc\AppData\Local\Temp\opencode\atlas-r2-candidate-postreview-20261205-174838\`.
- **SHA-256 real del nuevo `data.json`:** `a8ad94f4b76a7663fdf26831de7db77f1a673de9eedfbfa604777fc37a2e2de6`.
- **Alcance comprobado:** 21 modelos, 43 fuentes y 542 checks de oráculo. El único registro de cobertura no conforme es `makemake` con `blocked-no-peer-reviewed-layer-model`.
- **Autoría:** actualicé personalmente este informe, `research/phase7/SCIENTIFIC_REVIEW.json` y `logs/phase6-independent-scientific-review/session.log`; el implementador no los completó por mí.

La independencia es procedural, no criptográfica. Trabajé en una sesión separada, comparé el nuevo candidato con el anterior y contrasté las correcciones con los documentos congelados. Los hashes identifican bytes, no prueban identidad, independencia ni validez científica. No aprobé por conteo, hashes, coincidencia generador–oráculo ni por el resultado informado del verificador.

No edité código, generadores, JSON vigentes, cobertura, manifiesto, políticas, tests ni umbrales. No ejecuté build, publicación, actualización atómica ni la batería. No promoví el candidato y mantuve `atlas100=false`.

**Distinción indispensable:** el nuevo candidato temporal contiene 21 entradas en `models`; los JSON vigentes continúan conteniendo **15 modelos**, no 21, y conservan sus hashes anteriores. Esta revisión no afirma que los vigentes hayan sido actualizados.

## 2. Veredicto actualizado

**NO APTO: `pass=false`.** Persiste **un hallazgo Crítico**, R2-C01 en Makemake, por lo que la ruta A sigue sin cumplirse y Fase 6 no puede aprobarse ni promocionarse.

Estado de hallazgos vigentes:

- **Crítico: 1** — Makemake.
- **Alto: 0**.
- **Medio: 0** — los cuatro hallazgos Medios anteriores quedan verificados como resueltos.
- **Bajo: 13 salvedades científicas de alcance**, no bloqueantes. Las tres correcciones Bajas anteriores —Eris, Luna y ficha de Europa— quedan cerradas.
- **Resueltos en esta ronda: 7 hallazgos no críticos** — R2-M01, R2-M02, R2-M03, R2-M04, R2-L11, R2-L12 y R2-L13.

Las decisiones por cuerpo permanecen en **12 defendibles, 8 parciales y 1 bloqueado**. «Ninguno» en la columna de severidad significa que la corrección eliminó el hallazgo activo; no significa ausencia de incertidumbre científica ni conversión del modelo en medición única.

Un Crítico implica `pass=false`; las veinte evaluaciones restantes no compensan ese bloqueo. Los 542 checks tampoco constituyen validación científica independiente: verifican transcripción y coherencia interna, no la verdad del perfil.

## 3. Evaluación actualizada de los 21 cuerpos

| # | Cuerpo | Decisión | Severidad vigente | Juicio científico independiente actualizado |
|---:|---|---|---|---|
| 1 | Sol (`sun`) | parcial | Bajo | MSFC/NSSDCA respaldan zonas interiores y valores puntuales. Fotosfera, cromosfera y corona siguen correctamente sin una esfera exterior inventada. |
| 2 | Mercurio (`mercury`) | parcial | Ninguno; R2-M02 resuelto | La advertencia y ambos extremos describen ahora 0,3–0,7 como envolvente aproximada/redondeada, no intervalo exacto. Los extremos 595,5/1389,5 km siguen `render=false`; el núcleo externo agrupado conserva 1985±39 km. |
| 3 | Venus (`venus`) | defendible | Bajo | Dos escenarios completos sin preselección: 3147,1±16,8 km sin núcleo interno y ≈4000 km con interno >2000 km no renderizado. |
| 4 | Tierra (`earth`) | parcial | Bajo | Alternativa reducida NSSDCA: núcleo 3485 km y exterior agrupado, sin importar PREM ni asignar densidad global a una capa. |
| 5 | Marte (`mars`) | defendible | Bajo | Tres soluciones autocontenidas, sin mezcla ni preselección. Samuel conserva CMB=1650 km y `Rl=1780±20 km` como radio aparente/techo de la parte completamente fundida de la BML. |
| 6 | Júpiter (`jupiter`) | defendible | Bajo | Militzer modelo A conserva radios, presiones e incertidumbres; no se presentan como cortes observacionales exactos. |
| 7 | Saturno (`saturn`) | defendible | Ninguno; R2-M01 resuelto | La capa exterior ahora se llama «Envoltura exterior y remanente del gradiente Z» y declara 0,62–0,63 Rp sin crear otra isobara. Las tres parejas radio–presión y el exterior a 1 bar conservan evidencia del mismo modelo Bodenheimer. |
| 8 | Urano (`uranus`) | defendible | Bajo | Tabla 1/Fig. 5B respaldan el modelo representativo; 799 GPa central queda como registro no renderizado. |
| 9 | Neptuno (`neptune`) | defendible | Bajo | Tabla 1/Fig. 5C respaldan el modelo representativo; 1341 GPa central queda como registro no renderizado. |
| 10 | Ceres (`ceres`) | defendible | Bajo | CM 280+190 km y CI 400+70 km siguen como aproximaciones completas y no preseleccionadas, no mediciones directas. |
| 11 | Plutón (`pluto`) | defendible | Bajo | La Fig. 2 verificada muestra 890 km, 1188 km, 0,19 GPa y 1,25 GPa; 890≈900 km es honesto dentro del modelo ICYMOON y el agua permanece agrupada. |
| 12 | Haumea (`haumea`) | parcial | Bajo | El esquema equivalente en volumen 779,5/669,5 km sigue siendo honesto solo como esquema, no como forma física triaxial; 30,4 MPa pertenece a la CMB triaxial. |
| 13 | Makemake (`makemake`) | bloqueado | Crítico | No cambió la evidencia: Glein no publica un perfil específico, Bierson–Nimmo no da fronteras y Aldred sigue siendo un reference-model Zenodo no revisado. R2-C01 persiste. |
| 14 | Eris (`eris`) | defendible | Ninguno; R2-L11 resuelto | El modelo y las dos capas derivadas declaran R=1163±6 km y su herencia nominal. Las fórmulas 1043=1163−120 y 1133=1043+90 siguen siendo derivadas, no medidas. |
| 15 | Luna (`moon`) | defendible | Ninguno; R2-L12 resuelto | El locator general y el manifiesto ya incluyen PMB=480±15 km, coherente con Weber y con la capa. La zona 330–480 km permanece separada. |
| 16 | Ío (`io`) | parcial | Ninguno; R2-M03 resuelto | El nombre «caso didáctico, no central» y la advertencia explicitan que 0,5 R no es el punto medio 0,445 R ni una solución independiente. El estado desconocido/probablemente líquido se conserva. |
| 17 | Europa (`europa`) | defendible | Ninguno; R2-L13 resuelto | La versión ya es P&SS **243**:105868 en candidato, manifiesto y dossier, coherente con Crossref. Kimura sigue siendo un escenario completo con hidrosfera agrupada, no una medición única. |
| 18 | Ganimedes (`ganymede`) | parcial | Bajo | Las geometrías 650/900 km siguen etiquetadas como derivadas de acotación, no soluciones independientes medidas. |
| 19 | Calisto (`callisto`) | parcial | Ninguno; R2-M04 resuelto | El registro 600 km ahora usa `provenance="approximate"` y «referencia indicativa de plausibilidad», ya no `upper-bound`; sigue `render=false` y solo se dibuja el cuerpo agrupado. |
| 20 | Titán (`titan`) | defendible | Bajo | Petricca aporta el modelo completo sin océano global; Goossens no se completa artificialmente porque océano/corteza no quedan determinados con certeza. |
| 21 | Tritón (`triton`) | parcial | Bajo | Gaeman conserva núcleo 950 km y océano/hielo combinado 403 km, sin una interfaz única. |

## 4. Crítico persistente — R2-C01: Makemake sigue sin cierre científico admisible

1. **Glein et al. 2024, §3.2, p. 16:** «time-dependent models specific to Eris and Makemake have not been published». Los autores recurren a Plutón y Titania como analogías. Su Fig. 4 presenta escenarios hipotéticos y dimensiones no a escala, no radios de capa.
2. **Bierson–Nimmo 2019, §2 y §2.2:** parte de un KBO indiferenciado, estudia cierre de porosidad y excluye del cálculo la diferenciación. Predice densidad global para Makemake; no proporciona CMB ni espesor de manto.
3. **Aldred 2026:** `compute.py` calcula presión central de densidad uniforme (línea 27) y deriva una geometría de dos componentes (líneas 28–31). El propio `paper.md`, §5, advierte que la presión uniforme es menor que la diferenciada y que no sustenta afirmaciones estructurales precisas. Un DOI de Zenodo, un script reproducible y la asistencia de IA no equivalen a revisión por pares ni demuestran error por sí mismos.
4. El nuevo candidato mantiene `blocked-no-peer-reviewed-layer-model`, `interactiveModel=true` y las capas de núcleo/manto con `render=true`. Esta contradicción no cierra el modelo y refuerza que el paquete no debe promocionarse como completo.

**Requisito:** obtener un perfil de capas completo y científicamente admisible para Makemake, o mantener el bloqueo con representación coherente. No se debe sustituir por analogías, reference-model/preprint ni eliminar el cuerpo para declarar artificialmente 21/21. No hay evidencia nueva que justifique cambiar este Crítico.

## 5. Verificación de las siete correcciones no críticas

| Hallazgo anterior | Estado | Comprobación directa en el nuevo candidato |
|---|---|---|
| **R2-M01 — Saturno** | **Resuelto** | `layers[3].name="Envoltura exterior y remanente del gradiente Z"`; `state`, `composition`, `uncertainty` y `pressureEvidence.locator` declaran el remanente 0,62–0,63 Rp. No se añadió una isobara. Las cuatro presiones conservan `pressureEvidence`. |
| **R2-M02 — Mercurio** | **Resuelto** | El `warning` y las incertidumbres de ambos extremos describen envolvente aproximada/redondeada, no intervalo universal exacto ni límites publicados. Ambos extremos siguen no renderizados. |
| **R2-M03 — Ío** | **Resuelto** | El nombre incluye «caso didáctico, no central»; el aviso y la capa dicen explícitamente que 0,5 R no es el punto medio aritmético 0,445 R ni solución independiente. |
| **R2-M04 — Calisto** | **Resuelto** | El registro 600 km cambió a `provenance="approximate"` y al nombre «referencia indicativa de plausibilidad»; desapareció `upper-bound` y continúa `render=false`. |
| **R2-L11 — Eris** | **Resuelto** | El `warning` contiene R=1163±6 km y exige acompañar su incertidumbre; núcleo y capa convectiva declaran espesores nominales y herencia al comunicar precisión. |
| **R2-L12 — Luna** | **Resuelto** | `data.sources["moon-weber-2011"].locator` y `sourceManifest` incluyen `PMB≈480±15 km`; el registry coincide y Weber respalda ese valor. |
| **R2-L13 — Europa** | **Resuelto** | `data.sources["europa-kimura-2024"].version`, `sourceManifest` y `SCIENTIFIC_DOSSIER_21_R2.md` indican `P&SS 243:105868`, coherente con el DOI/Crossref. |

La comparación semántica entre el candidato anterior y el nuevo produjo **19 cambios en `data.json`, todos dentro de estas siete correcciones**. `coverage.json` es idéntico; el manifiesto solo cambia las entradas de Europa y Luna. El nuevo oráculo contiene 542 checks y refleja las incertidumbres/procedencias corregidas, incluidos `provenance="approximate"` para Calisto y el locator lunar actualizado. No lo edité ni lo usé como sustituto de juicio científico.

## 6. Hallazgos restantes por severidad

### Crítico

- **R2-C01 — Makemake:** perfil no cerrado por evidencia revisada por pares; ver sección 4. Bloquea `pass`.

### Alto

Ninguno.

### Medio

Ninguno. R2-M01, R2-M02, R2-M03 y R2-M04 están resueltos según la sección 5.

### Bajo — salvedades de alcance, no bloqueantes

- **Sol:** atmósfera exterior cualitativa y valores centrales puntuales, no capas homogéneas.
- **Venus:** escenarios end-member, no mediciones únicas.
- **Tierra:** alternativa NSSDCA parcial, no perfil completo.
- **Marte:** soluciones alternativas de modelo que no deben mezclarse ni preseleccionarse.
- **Júpiter:** modelo A e incertidumbres de ensemble, no fronteras observadas directamente.
- **Urano y Neptuno:** modelos representativos PNAS; presiones centrales solo como registros.
- **Ceres:** soluciones CM/CI aproximadas, no mediciones directas.
- **Plutón:** valores de modelo ICYMOON; agua sin separación océano/corteza.
- **Haumea:** equivalencia volumétrica, no esfera física.
- **Ganimedes:** geometrías derivadas de acotación, no soluciones independientes.
- **Titán:** Petricca completo; Goossens sin espesores únicos determinados.
- **Tritón:** océano/hielo agrupado y dependiente de evolución térmica.

## 7. Fuentes y cautelas científicas confirmadas

- **Saturno:** §3.2 de Bodenheimer fija 3,2/2,1/1,47 Mbar y §5 fija 44,6–55,0% y 55–62% Rp del mismo modelo Standard; Tabla 2 da 5,865×10⁹ cm=58650 km y 133 K a 1 bar. No se exige ni se importa 0,59 R de Mankovich.
- **Europa:** arXiv declara aceptación y Crossref confirma P&SS 243:105868. El caso 364 km/6500 kg/m³, manto 1405 km, hidrosfera 160 km hasta 1565 km y 1050 kg/m³ es admisible como escenario completo, no medición única.
- **Haumea:** el PDF final declara accepted/published 2019 y los ejes triaxiales. Las raíces cúbicas dan 779,4967 y 669,4718 km; el redondeo es correcto.
- **Plutón:** la apertura directa de `pluto-mckinnon-2017-page3.png` confirmó 890, 1188, 0,19 GPa y 1,25 GPa; §3.1 da 1188,3±1,6 km.
- **Eris:** 1043 y 1133 km son aritmética derivada de R=1163±6 km y espesores nominales 120/90/30 km.
- **Marte/Samuel:** 1780 km es radio aparente de núcleo más silicatos completamente fundidos, no CMB.
- **Makemake:** las nuevas correcciones no alteran sus fuentes ni aportan un perfil revisado por pares.

## 8. Política `reference-model` y preprints

**Decisión sin cambios: `referenceModelPolicy.admissible=false`.**

Un `reference-model`, depósito Zenodo o preprint **sin revisión editorial por pares no es admisible como sustituto autónomo de peer review para cerrar un perfil Nivel A**. Reproducibilidad, hashes, DOI de datos y asistencia de IA no prueban validación científica. La revisión por pares no garantiza verdad, pero es el umbral probatorio usado para cerrar esta matriz.

Sí pueden evaluarse por su contenido los manuscritos aceptados con declaración explícita y DOI editorial verificable, artículos publicados, capítulos científicos editoriales y fuentes oficiales delimitadas. Los cálculos no revisados pueden permanecer como material exploratorio o registro bloqueado, no como evidencia de cierre.

## 9. Requisitos restantes y estado de promoción

1. Resolver R2-C01 con evidencia científica real para Makemake; mientras tanto `pass=false` y `atlas100=false`.
2. Conservar las siete correcciones verificadas y sus equivalentes en el oráculo; no reintroducir etiquetas exactas, centrales o de cota formal.
3. Mantener agrupación océano/hielo donde la interfaz no sea única, soluciones alternativas sin preselección y cotas/registros no renderizados.
4. No interpretar este informe como autorización para compilar, ejecutar la batería o realizar actualización atómica. El implementador decidirá los pasos posteriores solo conforme a la instrucción del usuario.

**Cierre:** las siete correcciones no críticas están resueltas. El nuevo candidato mejora la fidelidad de etiquetas y metadatos, pero R2-C01 permanece y la ruta A sigue sin cumplirse. Los JSON vigentes de 15 modelos no han sido promocionados ni modificados por esta revisión.
