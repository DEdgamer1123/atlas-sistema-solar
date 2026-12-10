# Atlas del Sistema Solar

**Atlas 3D interactivo del Sistema Solar para uso educativo.** Efemérides JPL,
modelos interiores publicados, capas externas esquemáticas, malla gravitatoria
y contexto galáctico en una sola aplicación web que funciona sin conexión.

> **Repositorio público.** El código y las capturas están disponibles para
> portafolio y estudio. El uso comercial no está incluido: vender, monetizar o
> clonar para generar ingresos requiere una licencia comercial con participación
> de ingresos. Ver [`LICENSE`](LICENSE) y
> [`COMMERCIAL-LICENSE.md`](COMMERCIAL-LICENSE.md).

![Tierra en el Atlas del Sistema Solar](docs/screenshots/01-earth-solid.png)

## Qué es

Este proyecto nació como una visualización científica y didáctica del Sistema
Solar. No es una publicación oficial ni una puntuación 100/100: es una vista
previa de trabajo con límites declarados y bloqueos científicos visibles.

- **21 cuerpos en la escena**: Sol, ocho planetas, Plutón, cuatro planetas
  enanos y satélites seleccionados.
- **15 modelos interiores interactivos** con fuentes congeladas; Ceres, Haumea,
  Makemake y Eris permanecen sin modelo radial admisible y se muestran como
  ausencias declaradas, no como capas inventadas.
- **Makemake sigue bloqueado** por falta de un perfil radial peer-reviewed.
- **`atlas100 = false`**: la ruta completa de 21 modelos y la revisión
  científica independiente siguen pendientes.

## Características

### Efemérides y escalas

- Coeficientes **SPK/Chebyshev de NASA/JPL NAIF** para los cuerpos principales.
- Planetas enanos y cuerpos menores mediante **SBDB** con propagación cónica
  declarada, sin confundirla con una efeméride SPK.
- Escala didáctica comprimida o **escala real** (1 UA = 20 unidades).
- Fecha TDB, reproducción, dirección y velocidad de simulación.
- Validación contra Horizons y límites de precisión visibles en la interfaz.

### Capas interiores

- Corte frontal con **tapa completa** por capa: núcleo interno, núcleo externo,
  manto y corteza en la Tierra.
- Tierra con **cuatro capas composicionales PREM** (Dziewonski & Anderson 1981):
  1221,5 km; 3480 km; 6346,6 km; 6371 km.
- Vista explosionada al 100 % con discos y anillos completos, centrada.
- Etiquetas y leyenda clicables; ficha corta con frontera, procedencia, estado,
  composición, temperatura y presión.
- Los modelos de otros cuerpos conservan sus capas publicadas; no se inventan
  subfronteras cuando la fuente las agrupa.

### Capas externas

- Pestaña **Capas** con ilustración original por cuerpo y bandas atmosféricas
  cualitativas: troposfera, estratosfera, mesosfera, termosfera, exosfera, etc.
- Ejemplos didácticos: nubes, ozono, meteoros, auroras, satélites, polvo,
  metano, hielo.
- Solo la Tierra lleva rangos aproximados de referencia; los demás cuerpos
  declaran «sin frontera numérica publicada». No son superficies medidas.

### Malla gravitatoria

- Una sola superficie con los **35 pozos** y **480 × 480 divisiones**.
- Borde radial suavizado; no es una métrica de curvatura.
- Evaluación GPU con Barnes–Hut y umbral predeclarado.
- Se oculta al enfocar un cuerpo para no dibujarse sobre su disco; vuelve con
  «Vista del sistema».

### Heliosfera

- Burbuja esquemática y animada con **~30.400 triángulos** en la cáscara
  principal.
- Cáscara exterior: heliopausa. Cáscara interior: choque de terminación.
  Franja tenue: heliofunda.
- Viento solar en ámbar; rayos cósmicos galácticos en violeta. La mayoría se
  desvía en la heliopausa y una fracción penetra.
- **Modula** la radiación; no es un escudo total ni una superficie medida.
- Encuadre automático al activarla y botón «Ver heliosfera completa».

### Contexto galáctico

- Muestra local Gaia DR3, órbita 3D idealizada con oscilación vertical
  `W = 7,25 km/s` (Schönrich et al. 2010) y `z × 20` de presentación.
- Reloj galáctico de presentación sincronizado con play/pausa/dirección/velocidad;
  no es la fecha TDB.
- Orrery esquemático «SISTEMA SOLAR» que acompaña al marcador.

## Capturas

| Tierra sólida | Corte de capas |
|---|---|
| ![Tierra sólida](docs/screenshots/01-earth-solid.png) | ![Corte de capas](docs/screenshots/02-earth-cutaway.png) |

| Escala real | Heliosfera |
|---|---|
| ![Tierra a escala real](docs/screenshots/03-earth-real-scale.png) | ![Heliosfera](docs/screenshots/04-heliosphere.png) |

| Malla gravitatoria | Capas de Júpiter |
|---|---|
| ![Malla gravitatoria](docs/screenshots/05-gravity-mesh.png) | ![Capas de Júpiter](docs/screenshots/06-jupiter-layers.png) |

| Ficha de capa | Oclusión verificada |
|---|---|
| ![Ficha de capa](docs/screenshots/07-layers-popover.png) | ![Júpiter oculto detrás de la Tierra](docs/screenshots/08-earth-occlusion.png) |

Las capturas de QA en varios ángulos están en
`preview/atlas-v3/screenshots/` (`qa-earth-*`, `qa-layers-*`).

## Cómo abrir la vista previa

El repositorio incluye la aplicación compilada actual en `preview/atlas-v3/`.
Los paquetes de datos grandes se guardan con **Git LFS** (~976 MB). GitHub Free
incluye 10 GiB de almacenamiento y 10 GiB de ancho de banda LFS al mes; un clon
completo consume ~976 MB de ese ancho de banda. Para ver el proyecto en el
portafolio, el README y las capturas son la vía rápida; el clon completo es para
ejecutar la aplicación.

```bash
git lfs install
git clone https://github.com/DEdgamer1123/atlas-sistema-solar.git
cd atlas-sistema-solar
python -m http.server 8765 --directory preview/atlas-v3
```

Abre:

```text
http://localhost:8765/
```

También puedes abrir `preview/atlas-v3/index.html` directamente, pero algunos
navegadores bloquean Workers o módulos con `file://`; el servidor local es la
opción recomendada. No hace falta Internet después de clonar: la aplicación y
sus paquetes están incluidos.

Requisitos: navegador actualizado con WebGL 2; se recomiendan 8 GB de RAM o más
para la primera decodificación de los paquetes.

### Si el clon no trae los paquetes LFS

```bash
git lfs pull
```

Sin los paquetes, el arranque mostrará un error de efeméride truncada. No es un
fallo de la aplicación: falta el contenido LFS.

## Estructura

```text
atlas-sistema-solar/
├─ src/                       Código fuente modular y pruebas
├─ assets/                    Texturas y manifiesto de licencias
├─ preview/atlas-v3/          Aplicación compilada actual
│  ├─ index.html
│  ├─ manifest.js / manifest.json
│  ├─ modular-runtime.iife.js
│  ├─ position-worker.js
│  ├─ packages/               Paquetes de datos (Git LFS)
│  └─ screenshots/            Capturas finales y de QA
├─ data/phase6/               Contratos, oráculos y manifiestos interiores
├─ research/                  Documentación de implementación y cobertura
├─ ephemeris/                 Validación Horizons usada por la fuente
├─ docs/screenshots/          Imágenes del README
├─ scripts/                   Enlaces de paquetes para reconstruir
├─ COMMERCIAL-LICENSE.md       Licencia comercial y participación de ingresos
├─ LICENSE
├─ THIRD_PARTY_NOTICES.md
└─ README.md
```

### Reconstrucción desde fuente

```bash
npm install
node scripts/link-packages.ps1   # Windows: enlaza los paquetes del preview
# npm run build:phase2b:modular  # puede requerir insumos históricos no incluidos
```

El build modular usa los paquetes actuales de `preview/atlas-v3/packages`. Los
kernels SPK crudos, los artefactos históricos y los PDF de evidencia científica
**no** se incluyen para mantener el repositorio dentro de los límites de GitHub;
la aplicación compilada ya contiene los coeficientes empaquetados. La vía
soportada para usar el proyecto es la vista previa incluida; la reconstrucción
completa del pipeline de investigación requiere esos insumos externos,
documentados en `research/` y en los manifiestos de `data/phase6/`.

En Linux/macOS, crea el enlace equivalente:

```bash
ln -s ../../preview/atlas-v3/packages research/phase2b-modular/packages
```

## Pruebas

```bash
npm install
npm run test:features
node src/test-phase6-interiors.mjs --geometry-only
```

Estado de esta revisión:

- `npm run test:features`: **verde** en este repositorio.
- `node src/test-phase6-interiors.mjs --geometry-only`: **verde** en este
  repositorio (`pure-geometry`, `no-forbidden-radius-fallback`,
  `manifest-schemas`).
- `test-phase6-build-gate`: dio **18/18** en el workspace de origen, pero no se
  incluye aquí porque depende de los artefactos históricos
  `research/phase2b-modular/atlas-light.html` y `../sistema_solar.html`, que se
  excluyeron por la regla de no incluir versiones antiguas. No se reclama que
  sea ejecutable en este clon.
- `test-phase6-interiors` completo: sigue en `false` por `coverage-level-a`
  (15/21, 4 ausencias) y `scientific-readiness` (Saturno, Ceres, Plutón,
  Haumea, Makemake, Eris, Europa), y además requiere los PDF de evidencia que no
  se incluyen por tamaño.
- `assert-phase6-build-ready`: en el workspace de origen devolvía
  **`ready:false`** con 28 errores; no es ejecutable aquí sin los artefactos
  históricos.
- **`atlas100 = false`**; `realMobileValidated = false`;
  `physicalMemoryCertified = false`.
- Sin errores de consola en la QA visual de escritorio de la vista previa
  incluida.

Las pruebas que verifican los PDF congelados requieren los archivos de
evidencia, que no se incluyen en este repositorio por tamaño. Los manifiestos
conservan sus SHA-256 y las URLs de origen.

## Método y límites

- Vectores geométricos sin tiempo de luz, aberración ni refracción.
- La fecha se interpreta como TDB; «Ahora» convierte desde UTC con corrección
  TT→TDB.
- La iluminación conserva la dirección Sol–cuerpo, pero la exposición se ajusta
  para visibilidad; no es flujo radiométrico absoluto.
- Las texturas no son imágenes en vivo: no se simulan meteorología, actividad
  solar ni evolución de superficies.
- La heliosfera y las capas externas son **esquemas didácticos**, no superficies
  medidas.
- La malla gravitatoria normaliza amplitudes y anchos para que todos los pozos
  sean visibles; no compara profundidades físicas.
- El modo N-cuerpos es opcional y no sustituye DE440/DE441.
- No se certifican precisión de navegación, cobertura móvil real ni memoria
  física.

## Licencia

**Atlas Educational Public License 1.0 — Non-Commercial.**

- **Permitido:** ver, clonar, estudiar, enseñar, crear forks no comerciales y
  mostrar el proyecto en un portafolio, manteniendo la atribución y el enlace al
  repositorio.
- **Prohibido sin licencia comercial:** vender, revender, cobrar cursos o
  membresías, operar SaaS o productos de pago, monetizar con publicidad, usar en
  trabajos de cliente o clonar para generar ingresos.
- **Uso comercial:** requiere un acuerdo escrito aparte, con una tarifa y/o una
  **participación de ingresos negociada**. Ver
  [`COMMERCIAL-LICENSE.md`](COMMERCIAL-LICENSE.md).
- El repositorio es público: el clonado no comercial es técnicamente posible; el
  clonado o uso para vender sin acuerdo **no está autorizado**.
- Los materiales de terceros conservan sus licencias; consulta
  [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

Para permisos, colaboración o licencia comercial:
[@DEdgamer1123](https://github.com/DEdgamer1123).

## Créditos

Three.js, esbuild, Solar System Scope, Celestia Project, NASA/JPL NAIF,
JPL Horizons, JPL SBDB, NSSDCA, ESA/Gaia/DPAC, IAU MDC, LPI/Paul Schenk/Voyager 2,
NASA/JHUAPL/SwRI/New Horizons y las fuentes de interiores citadas en la
aplicación. Los detalles y licencias están en
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

---

**Nota:** esta es una vista previa educativa, no una publicación oficial. No se
declara el 100/100 ni la cobertura completa de la ruta de 21 cuerpos.
