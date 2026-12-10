"""Extrae modelos de orientación del PCK oficial NAIF sin transcripción manual."""
from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "research/sources/pck00011.tpc"
text = SOURCE.read_text(encoding="ascii")
IDS = {
    "sun": (10, None), "mercury": (199, 1), "venus": (299, None),
    "earth": (399, None), "mars": (499, 4), "jupiter": (599, 5),
    "saturn": (699, 6), "uranus": (799, None), "neptune": (899, 8),
    "pluto": (999, None), "moon": (301, 3), "io": (501, 5),
    "europa": (502, 5), "ganymede": (503, 5), "callisto": (504, 5),
    "titan": (606, 6), "triton": (801, 8),
}


def values(name: str, scalar: bool = False):
    pattern = rf"(?m)^\s*{re.escape(name)}\s*=\s*" + (r"([^()\n]+)" if scalar else r"\((.*?)\)")
    matches = list(re.finditer(pattern, text, re.DOTALL))
    if not matches:
        return None
    raw = matches[-1].group(1).replace("D", "E").replace("d", "e")
    numbers = [float(item) for item in re.findall(r"[+\-]?(?:\d+\.\d*|\.\d+|\d+)(?:[Ee][+\-]?\d+)?", raw)]
    if scalar:
        return numbers[0]
    return numbers


systems = {}
for system in (1, 3, 4, 5, 6, 8):
    degree = int(values(f"BODY{system}_MAX_PHASE_DEGREE", scalar=True) or 1)
    coefficients = values(f"BODY{system}_NUT_PREC_ANGLES") or []
    width = degree + 1
    if len(coefficients) % width:
        raise RuntimeError(f"Ángulos incompletos para BODY{system}")
    systems[str(system)] = {
        "degree": degree,
        "angles": [coefficients[i:i + width] for i in range(0, len(coefficients), width)],
    }

bodies = {}
for name, (naif, system) in IDS.items():
    entry = {"naif": naif, "system": system}
    for key, target in (("POLE_RA", "poleRA"), ("POLE_DEC", "poleDec"), ("PM", "pm"),
                        ("NUT_PREC_RA", "nutRA"), ("NUT_PREC_DEC", "nutDec"), ("NUT_PREC_PM", "nutPM")):
        data = values(f"BODY{naif}_{key}")
        if data is not None:
            entry[target] = data
    for required in ("poleRA", "poleDec", "pm"):
        if required not in entry or len(entry[required]) != 3:
            raise RuntimeError(f"Modelo incompleto {name}: {required}")
    for trig in ("nutRA", "nutDec", "nutPM"):
        if trig in entry and system is not None and len(entry[trig]) > len(systems[str(system)]["angles"]):
            raise RuntimeError(f"Coeficientes sin ángulo para {name}/{trig}")
    bodies[name] = entry

output = {
    "schema": "atlas-rotation-models/v1",
    "source": {
        "title": "NAIF generic Planetary Constants Kernel pck00011.tpc (IAU 2015 constants)",
        "url": "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc",
        "sha256": hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
        "wgccreDOI": "10.1007/s10569-017-9805-5",
        "notes": [
            "T y d son siglos y días TDB desde J2000. Los ángulos periódicos usan polinomios en T.",
            "NAIF indica que el informe WGCCRE 2015 no proporciona modelos nuevos para Tierra y Luna; se conservan los modelos anteriores incluidos en pck00011, sin presentarlos como IERS de alta precisión.",
            "La matriz y los términos se validan contra CSPICE bodeul/pxform; la cartografía se registra como equirectangular con longitud 0 en u=0.5 cuando así lo indica el producto."
        ]
    },
    "systems": systems,
    "bodies": bodies,
}
path = ROOT / "src/rotation-models.json"
path.write_text(json.dumps(output, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({"output": str(path), "bodies": len(bodies), "systems": len(systems), "sha256": output["source"]["sha256"]}, indent=2))
