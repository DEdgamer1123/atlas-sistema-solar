# Third-party notices and credits

The educational/non-commercial restriction in `LICENSE` applies to the original
code, documentation and original illustrations of this repository. It does not
relicense third-party material, which remains under its own terms.

## Software

- **Three.js r164** — MIT License. https://threejs.org/
- **esbuild** — MIT License. https://esbuild.github.io/
- **axe-core** and **Playwright** — development-only test dependencies, under
  their respective licenses.

## Textures and images

The texture files in `assets/` come from the Solar System Scope texture set and
from public scientific sources. Per-image authorship, source and license are
recorded in `assets/manifest/textures-v3.json` and in the application's source
cards. Credits include:

- **Solar System Scope** textures — CC BY 4.0.
- **Celestia Project** and individual authors — as indicated in the texture
  manifest and source cards.
- **LPI / Paul Schenk / Voyager 2** — CC BY 4.0.
- **NASA / JHUAPL / SwRI / New Horizons** — public domain / NASA media usage
  terms; Pluto uses PIA11707.
- Earth day, night and cloud maps; Moon, Io, Ganymede, Callisto, Titan and
  Triton maps — as recorded in the texture manifest.

No institutional endorsement by NASA, ESA, JPL, LPI or any source is implied.

## Scientific data

- **NASA/JPL NAIF** SPK kernels and Chebyshev coefficients (DE440, MAR099,
  JUP365, SAT441, URA184, NEP098, PLU060, and associated references).
- **NASA/JPL Horizons** — validation states and geometric reference vectors.
- **NASA/JPL Small-Body Database (SBDB)** and SBDB API — orbital elements,
  physical parameters, small-body satellite data.
- **NASA NSSDCA** — planetary fact sheets.
- **ESA / Gaia / DPAC** — Gaia DR3 data, CC BY-SA 3.0 IGO; the local sample is
  distributed through the frozen package in this repository.
- **IAU Meteor Data Center** — shower roster and archive solutions.
- **Dziewonski & Anderson (1981), Preliminary Reference Earth Model (PREM)** —
  radial boundaries used for the Earth's four compositional layers. The frozen
  PDF is cited in `data/phase6/`; the PDF itself is not included in this
  repository to keep the clone size manageable.
- Additional interior-model papers and source snapshots are listed in
  `data/phase6/interiors-source-manifest-v1.json`, `src/interiors-data.json`
  and the application's "Fuentes" tab.

## Data licenses and commercial use

Public-domain NASA/JPL data and CC BY 4.0 textures may allow uses broader than
this repository's educational restriction. The restriction in `LICENSE` cannot
and does not override those third-party licenses. If you need a strictly
non-commercial distribution of every asset, replace the third-party assets with
assets whose licenses permit that restriction, or obtain separate permission
from the respective rights holders.
