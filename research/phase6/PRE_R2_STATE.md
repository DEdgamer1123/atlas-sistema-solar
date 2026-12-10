# Estado congelado antes de la migración R2

**Fecha de inspección:** 2026-12-03  
**Alcance:** preservación y diagnóstico; no es una aprobación de Fase 6 ni de Fase 7.

## Copia previa

- Ruta: `C:\Users\Pc\Downloads\sistema solar\.backups\pre-atlas100-r2-20261203-093137`.
- Se copiaron 4.338 archivos de `.build` (10,360 GiB según Robocopy), el HTML histórico y el plan.
- Solo se excluyeron `.build/node_modules` y `.build/.venv-phase4`, dependencias reinstalables; `package.json` y `package-lock.json` sí están preservados.
- Código de Robocopy: 1 (copia correcta, sin errores).
- HTML histórico: 468.944.154 bytes, SHA-256 `168fcab1d1addef1373e4901611f66a0129460de281af5402171d71b3b060c31`, verificado también en la copia.

## Archivos desfasados o incoherentes con el estado actual

| Archivo | Situación verificada | Consecuencia |
|---|---|---|
| `src/interiors-data.json` | Esquema `atlas-interiors-published/v1`, SHA-256 `72c3c65e20909864f60b62ac063e38ae5cecd18d9b622146e5adc31a45677e44`; fuentes incrustadas por modelo, sin registro global `sources` ni `sourceIds` por capa. | No satisface el contrato consumido por `interior-layer.js`; carece de trazabilidad exigida. |
| `src/interior-layer.js` | Ya resuelve `DATA.sources[sourceId]`, evita el fallback radial y contiene hemisferios/tapas nuevas. | Es una refactorización por validar, no evidencia de que el corte funcione visualmente. |
| `src/test-phase6-interiors.mjs` | Importa el modelo como propia expectativa y conserva el fallback prohibido `layer.outerRadiusKm ?? model.outerRadiusKm`. | Prueba circular y científicamente insuficiente. |
| `research/run-phase6-qa.mjs` | Espera 150 ms, captura solo tres cuerpos por perfil, fija `pending:[]` y escribe `pass:true` literal. | QA v2 inválida para cierre. |
| `research/phase6/phase6-partial-qa.json` | QA histórica parcial, no calculada desde una matriz completa. | Archivada en `research/phase6/archive/pre-r2-20261203/`; no se reutilizará como cierre. |
| `research/phase7/phase7-final-qa.json` | Enlaza `applicationSHA256=5b8bb052…`, distinto del build actual. | Archivada en `research/phase7/archive/pre-v3-20261203/`; no válida para el build actual. |
| `research/run-phase7-final-qa.mjs` | Espera 200 ms tras abrir el interior y solo prueba Tierra en ese modo. | Debe sincronizar el enfoque real y ampliar las comprobaciones científicas/visuales. |
| `src/phase7-regression.mjs` | El comando 28 referencia `src/verify-phase7-evidence.mjs`. | El archivo referenciado no existe; la batería no está cerrada. |
| `src/verify-phase7-evidence.mjs` | Ausente. | Bloqueo de Fase 7. |
| `src/verify-phase7-closure.mjs` | Ausente. | Bloqueo del cierre final. |
| `research/phase7/FINAL_MANIFEST.json` | Ausente. | No existe manifiesto final enlazado. |
| `research/phase7/INFORME_FINAL_V3.md` | Ausente. | No existe informe final v3. |
| `research/phase7/INDEPENDENT_REVIEW.json` | Ausente en el estado inspeccionado. | Falta ejecución independiente de los 28 comandos. |
| `research/phase7/SCIENTIFIC_REVIEW.json` | Ausente. | Falta revisión científica final independiente. |
| `research/phase7/CAPTURE_REVIEW.json` | Ausente. | Falta revisión visual final independiente. |

## Desalineación de artefactos

- Build modular actual: `8c91bd877c061851c34c54be3022dbc94119d0c1c8d60c80236ecc70e6edd1aa`.
- Publicación actual: `d2f55ad57fc777fbd1f730e3918ebae8724d62e53c26e006a73304757033e41f`.
- La publicación no contiene el `applicationSHA256` del build actual; no puede emplearse para el cierre sin una publicación nueva y verificada.
- El árbol fuente es posterior a la última compilación coherente y todavía contiene el JSON v1. No se ha ejecutado ninguna compilación durante esta inspección.

## Evidencia histórica archivada

- `research/phase6/archive/pre-r2-20261203/ARCHIVE.json`: informe v2 y seis capturas, con ruta original, ruta archivada, bytes y SHA-256.
- `research/phase7/archive/pre-v3-20261203/ARCHIVE.json`: informe histórico y doce capturas, con la misma trazabilidad.
- `research/phase6/INDEPENDENT_SCIENTIFIC_AUDIT_R1.md` permanece en su ubicación como auditoría histórica válida. Su veredicto sigue siendo **Fase 6 no aprobada / 100/100 no permitido** hasta que una R2 independiente lo sustituya con evidencia nueva.

## Restricciones mantenidas

- No se ejecutaron `src/build.mjs`, `src/report-phase2.mjs` ni `process_assets.py`.
- No se ejecutó la batería completa ni se publicó.
- `realMobileValidated=false` y `physicalMemoryCertified=false`.
- Los archivos `data/phase6/sources/ice-giants-sd01.txt` a `sd07.txt` no se consideran datasets.
- `saturn-ni-2020.pdf` no se considera descargado ni una fuente congelada.
- `atlas100` permanece `false`.
