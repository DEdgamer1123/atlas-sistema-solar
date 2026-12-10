"""Genera referencias CSPICE independientes para las pruebas Node de rotación."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import spiceypy as spice

ROOT = Path(__file__).resolve().parent
PCK = ROOT / "research/sources/pck00011.tpc"
MODELS = json.loads((ROOT / "src/rotation-models.json").read_text(encoding="utf-8"))
J2000 = 2451545.0
DATES = [2378497.5, 2451545.0, 2460762.4375, 2470172.4993055556]
spice.furnsh(str(PCK))
references = []
for body, model in MODELS["bodies"].items():
    frame = f"IAU_{body.upper()}"
    for jd in DATES:
        et = (jd - J2000) * 86400.0
        ra, dec, w, rate = spice.bodeul(model["naif"], et)
        matrix = spice.pxform("J2000", frame, et)
        references.append({
            "body": body,
            "jdTDB": jd,
            "raRad": ra,
            "decRad": dec,
            "wRad": w,
            "bodyFromJ2000": [list(row) for row in matrix],
        })
report = {
    "schema": "atlas-rotation-reference/v1",
    "generator": "SpiceyPy bodeul + pxform usando el PCK original, sin valores interpolados",
    "cspiceVersion": spice.tkvrsn("TOOLKIT"),
    "spiceypyVersion": spice.__version__,
    "pckURL": "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc",
    "pckSHA256": hashlib.sha256(PCK.read_bytes()).hexdigest(),
    "datesJDTDB": DATES,
    "references": references,
}
spice.kclear()
path = ROOT / "research/rotation-cspice-reference.json"
path.write_text(json.dumps(report, indent=2), encoding="utf-8")
print(json.dumps({"references": len(references), "cspice": report["cspiceVersion"], "sha256": report["pckSHA256"]}))
