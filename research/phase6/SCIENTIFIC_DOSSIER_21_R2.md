# Dossier científico de 21 interiores — preparación para R2

**Estado:** material de revisión, no aprobación; actualizado tras el dictamen textual preliminar con nuevas fuentes para Saturno, Haumea y Europa.  
**Preparado por:** implementador.  
**Regla:** ninguna conclusión de este documento sustituye al revisor independiente. `atlas100=false`.

## 1. Alcance y criterio a decidir

La ruta A exige 21 modelos interactivos y cero ausencias. El revisor debe decidir, para cada cuerpo, si el modelo es defendible, parcial o bloqueado, y clasificar los problemas como Crítico/Alto/Medio/Bajo. Un Crítico impide Fase 6.

Debe decidir explícitamente si los modelos `reference-model` y preprints son admisibles para esta matriz o si se exige literatura revisada por pares. Reproducibilidad computacional, hash y conteo de objetos no equivalen a validación científica.

## 2. Tabla de los 21 candidatos

| Cuerpo | Evidencia principal | Lectura técnica y cautelas |
|---|---|---|
| Sol | NASA/MSFC y NSSDCA (`sun-*`) | Zonas interiores documentadas. Fotosfera/cromosfera/corona cualitativas, sin radio exterior inventado para corona. Valores centrales no representan capas homogéneas. |
| Mercurio | Genova et al. 2019 + NSSDCA | Núcleo externo 1985±39 km; razón interna 0.3–0.7. Extremos 595.5/1389.5 km derivados, no soluciones medidas independientes. Núcleo agrupado para evitar esfera interna exacta. |
| Venus | O'Neill 2021, manuscrito aceptado | Dos escenarios completos sin preselección: 3147.1±16.8 km sin núcleo interno y ≈4000 km con interno >2000 km. La cota >2000 km no se dibuja. |
| Tierra | NSSDCA Earth Fact Sheet | Alternativa parcial permitida: núcleo 3485 km y exterior agrupado. No se mezcla PREM. Densidad global 5513 kg/m³, no de capa. |
| Marte | Stähler 2021, Samuel 2023, Khan 2023 + NSSDCA | Tres soluciones completas y sin preselección: 1830±40, 1650±20+BML y 1675±30+LSL 150±15 km. No se separan radios del resto de cada perfil. |
| Júpiter | Militzer et al. 2022, modelo A | Fronteras 0.41±0.03 y 0.63±0.01 conservan incertidumbre. Presiones 2054, 784, 443.2, 93.1 GPa y 1 bar con locators. |
| Saturno | Bodenheimer et al. 2025, PSJ 6:143 (`saturn-bodenheimer-2025.pdf`) | Sustituye, sin mezclar, el candidato Mankovich. Interior profundo agrupado hasta 44.6% Rp/3.2 Mbar; He-enriquecido hasta 55.0%/2.1 Mbar; lluvia He hasta 62%/1.47 Mbar; exterior 1 bar y Rp=58650 km. Revisar si las parejas derivadas de §3.2+§5 son suficientemente explícitas. |
| Urano | Militzer 2024 PNAS, Fig. 5/Tabla 1 | Cuatro capas; presiones 609/222/6.7 GPa y 1 bar; central 799 GPa solo registro. Radio ecuatorial del paper, no volumétrico de otra fuente. |
| Neptuno | Militzer 2024 PNAS, Fig. 5/Tabla 1 | Cuatro capas; presiones 838/266/3.6 GPa y 1 bar; central 1341 GPa solo registro. Misma cautela de radio. |
| Ceres | Park et al. 2016, Fig. 3 | Dos soluciones completas: CM 280+190 km y CI 400+70 km, hasta 470 km. No preselección; aproximadas, no mediciones directas de frontera. |
| Plutón | McKinnon et al. 2017, Fig. 2 | Etiquetas verificadas localmente: 890 km, 1188 km, 0.19 GPa y 1.25 GPa. 890 se muestra como ≈900 km sin precisión falsa. Agua agrupada, sin océano/corteza únicos. |
| Haumea | Dunham et al. 2019, PDF editorial final (`haumea-dunham-2019-final.pdf`) | Declara accepted 2019-03-25 y published 2019-05-22. Ejes 1050×840×537 y núcleo 883×723×470. Radios equivalentes redondeados ≈779.5/≈669.5 km, nunca forma física ni espesor esférico. Revisar si la aproximación equivalente en volumen es admisible. |
| Makemake | Aldred 2026 + evidencia negativa Glein 2024 y Bierson–Nimmo 2019 | **Bloqueo candidato:** Aldred es reproducible pero no peer-reviewed y mezcla riesgosamente presión uniforme con perfil diferenciado. Glein declara que los modelos térmicos específicos de Makemake no habían sido publicados; Bierson predice densidad/porosidad global sin radios de capa. No se encontró perfil revisado por pares. |
| Eris | Nimmo & Brown 2023 | Núcleo 1043 km (=1163−120), capa convectiva hasta 1133 km (=1043+90) y litosfera 1163 km. Fronteras derivadas, no medidas. |
| Luna | Weber et al. 2011 + NSSDCA | Núcleos 240±10/330±20 km, zona parcialmente fundida 480±15 km y manto hasta 1737.4 km. No se omite 330–480 km. |
| Ío | Moore et al. 2007 | Caso aproximado 0.5 R dentro de rango 0.37–0.52 R. Estado desconocido, probablemente líquido. No se afirma radio exacto. |
| Europa | Kimura 2024, P&SS 243:105868 (`europa-kimura-2024.pdf`) | Sustituye Chen/Howell sin mezclar. Manuscrito aceptado: núcleo 364 km y 6500 kg/m³, manto hasta 1405 km, hidrosfera 160 km hasta 1565 km y densidad media 1050 kg/m³. Interfaz océano–hielo variable y agrupada. Revisar que el caso es escenario, no solución única. |
| Ganimedes | Schubert et al. 2004 | Dos geometrías derivadas de acotación con núcleo 650/900 km, olivino y corteza ≈900 km. No son soluciones medidas independientes; etiqueta corregida. |
| Calisto | Anderson et al. 2001 | Cuerpo parcialmente diferenciado; ≈600 km es cota indicativa de plausibilidad porque >25% R se considera improbable, no límite formal ni esfera medida. Se dibuja solo cuerpo agrupado. |
| Titán | Petricca et al. 2025 + Goossens 2024 | Petricca sin océano global: 2026, HP ice 378 e Ih 170 km hasta 2575 km. Goossens no se ofrece como solución única porque océano/corteza no quedan determinados con certeza. |
| Tritón | Gaeman et al. 2012 | Núcleo 950 km y océano/hielo combinado 403 km hasta 1353 km. Evolución térmica modelo-dependiente; sin frontera océano/hielo única. |

## 3. Puntos que el revisor debe resolver explícitamente

1. **Makemake:** el dictamen textual preliminar rechazó `reference-model` como sustituto de revisión por pares. Confirmar independientemente si el bloqueo persiste tras revisar Glein y Bierson–Nimmo; no aprobar por necesidad del 21/21.
2. **Europa:** ¿el caso aceptado de Kimura es un perfil completo admisible, con agrupación de océano/hielo y cautelas de escenario? Chen ya no se usa.
3. **Haumea:** ¿la conversión redondeada a radio equivalente es una aproximación legítima o una esfera que no debería renderizarse? Verificar el PDF editorial final.
4. **Eris:** ¿las fronteras derivadas son claras y no se presentan como medidas?
5. **Plutón:** ¿las etiquetas originales prueban 890 km y 0.19 GPa? ¿Es honesto mostrar 890 como ≈900 km?
6. **Saturno:** ¿Bodenheimer publica suficientes datos para asociar 44.6%/3.2 Mbar, 55.0%/2.1 Mbar y 62%/1.47 Mbar sin mezcla? Mankovich sigue sin isobara en 0.59 R y no se usa como evidencia de presión.

## 4. Estado de fuentes problemáticas

- ESSO/Aitta 2026: PDF no congelado por Cloudflare; no se usa como evidencia.
- Chen artículo final: Wiley 403, Sinica 404, ESSO challenge; sigue `metadata-only`.
- Chen INPUT.zip y data.zip: descargas reales Zenodo, con configuración y datos completos.
- McGovern/Nguyen: archivo de 274 MB revisado; no contiene el núcleo requerido.
- McKinnon 2017: PDF completo congelado; Fig. 2 sí contiene las etiquetas indicadas.
- Saturno suplemento Caltech: revisado; no publica presión única de frontera.
- Bodenheimer 2025: PDF editorial completo congelado; ofrece otro modelo autocontenido con presiones y fracciones de radio, sin usar Mankovich.
- Haumea: PDF editorial final congelado; ya no depende de arXiv v1.
- Europa: Kimura DOI `10.1016/j.pss.2024.105868`, manuscrito aceptado completo congelado; la página arXiv declara «Accepted for publication in P&SS».
- Makemake: `makemake-glein-2024.pdf` y `makemake-bierson-nimmo-2019.html` congelados como evidencia de que densidad/procesos globales no proporcionan radios de capa; Aldred permanece no validado y bloqueado.
- Marte/Samuel: corregida la descripción de 1780 km como techo de la parte completamente fundida, no frontera núcleo–BML.
- Ganimedes/Calisto/Ío/Luna: etiquetas de acotación, plausibilidad y caso didáctico corregidas; PMB lunar incorpora ±15 km.

## 5. Decisión requerida antes de cualquier build

El revisor debe escribir personalmente:

- `research/phase6/INDEPENDENT_SCIENTIFIC_AUDIT_R2.md`;
- `research/phase7/SCIENTIFIC_REVIEW.json`;
- `logs/phase6-independent-scientific-review/session.log`.

Debe incluir veredicto, tabla de los 21, severidades, decisión sobre `reference-model` y requisitos restantes. Un Crítico bloquea Fase 6. La independencia es procedural, no criptográfica; hashes y logs enlazan evidencia, no prueban identidad ni independencia real.
