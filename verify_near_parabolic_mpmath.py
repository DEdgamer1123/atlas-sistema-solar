#!/usr/bin/env python3
"""Verificación independiente con mpmath del caso casi parabólico SBDB 1000566.

No importa ni ejecuta el solver JavaScript. Lee los elementos osculadores congelados,
resuelve e*sinh(H)-H=M en precisión extendida y rota el estado perifocal a ECLIPJ2000.
La comparación demuestra estabilidad numérica del caso, no precisión física de la órbita.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import mpmath as mp

ROOT = Path(__file__).resolve().parent
PHASE2 = ROOT / "data" / "phase2"
OUTPUT = ROOT / "data" / "phase2b" / "near-parabolic-mpmath-v1.json"
SPKID = 1000566
EXPECTED_POSITION_AU = (
    -4.146757490691293,
    -0.6462539019433954,
    -0.9729778151522976,
)
EXPECTED_DISTANCE_AU = 4.308123445441176
POSITION_TOLERANCE_AU = 1e-12
DISTANCE_TOLERANCE_AU = 1e-12
MU_SUN_AU3_DAY2 = "0.0002959122082855911"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def load_record() -> tuple[Path, dict[str, object]]:
    manifest = json.loads((PHASE2 / "snapshot-v1.json").read_text(encoding="utf-8"))
    for key in sorted(manifest["pages"], key=int):
        relative = manifest["pages"][key]["file"]
        path = PHASE2 / relative
        page = json.loads(path.read_text(encoding="utf-8"))
        fields = page["fields"]
        spkid_index = fields.index("spkid")
        for row in page["data"]:
            if int(row[spkid_index]) == SPKID:
                return path, dict(zip(fields, row, strict=True))
    raise AssertionError(f"No se encontró SBDB {SPKID} en el snapshot congelado")


def independent_state(record: dict[str, object]) -> dict[str, object]:
    mp.mp.dps = 90
    if str(record["equinox"]).upper() != "J2000":
        raise AssertionError("Esta prueba exige equinoccio J2000")

    e = mp.mpf(str(record["e"]))
    q = mp.mpf(str(record["q"]))
    epoch = mp.mpf(str(record["epoch"]))
    tp = mp.mpf(str(record["tp"]))
    mu = mp.mpf(MU_SUN_AU3_DAY2)
    if not e > 1 or not q > 0:
        raise AssertionError("El caso de referencia debe ser hiperbólico con q > 0")

    # Con tp publicado, a y n se derivan de EC/QR/TP; no se mezclan los redondeos
    # independientes de a/ma/n que también aparecen en la fila SBDB.
    a = q / (1 - e)
    n = mp.sqrt(mu / (-a) ** 3)
    mean_anomaly = n * (epoch - tp)

    def kepler(h: mp.mpf) -> mp.mpf:
        return e * mp.sinh(h) - h - mean_anomaly

    initial_h = mp.cbrt(6 * mean_anomaly)
    h = mp.findroot(kepler, initial_h, tol=mp.mpf("1e-80"), maxsteps=100)
    residual = kepler(h)
    residual_scale = abs(e * mp.sinh(h)) + abs(h) + abs(mean_anomaly)
    scaled_residual = abs(residual) / residual_scale
    if scaled_residual > mp.mpf("1e-75"):
        raise AssertionError(f"Residual de Kepler excesivo: {mp.nstr(scaled_residual, 12)}")

    cosh_h = mp.cosh(h)
    sinh_h = mp.sinh(h)
    root = mp.sqrt(e * e - 1)
    x = a * (cosh_h - e)
    y = -a * root * sinh_h
    r = -a * (e * cosh_h - 1)

    degree = mp.pi / 180
    inclination = mp.mpf(str(record["i"])) * degree
    node = mp.mpf(str(record["om"])) * degree
    argument = mp.mpf(str(record["w"])) * degree
    cw, sw = mp.cos(argument), mp.sin(argument)
    co, so = mp.cos(node), mp.sin(node)
    ci, si = mp.cos(inclination), mp.sin(inclination)
    x1 = cw * x - sw * y
    y1 = sw * x + cw * y
    y2 = ci * y1
    position = (co * x1 - so * y2, so * x1 + co * y2, si * y1)
    distance = mp.sqrt(sum(component * component for component in position))

    return {
        "aAU": a,
        "nRadDay": n,
        "meanAnomalyRad": mean_anomaly,
        "hyperbolicAnomaly": h,
        "keplerResidualRad": residual,
        "keplerScaledResidual": scaled_residual,
        "positionAU": position,
        "distanceAU": distance,
        "radialDistanceAU": r,
        "jd": epoch,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-evidence", action="store_true", help="Regenera el JSON persistido")
    args = parser.parse_args()

    source_path, record = load_record()
    state = independent_state(record)
    position = state["positionAU"]
    errors = [abs(float(position[index]) - EXPECTED_POSITION_AU[index]) for index in range(3)]
    distance_error = abs(float(state["distanceAU"]) - EXPECTED_DISTANCE_AU)
    radial_error = abs(state["distanceAU"] - state["radialDistanceAU"])
    assert max(errors) <= POSITION_TOLERANCE_AU, f"Error de posición {max(errors):.3e} AU"
    assert distance_error <= DISTANCE_TOLERANCE_AU, f"Error de distancia {distance_error:.3e} AU"
    assert radial_error < mp.mpf("1e-70"), "La norma y r perifocal no coinciden en alta precisión"

    evidence = {
        "schema": "atlas-near-parabolic-independent-mpmath/v1",
        "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "scope": "Verificación numérica independiente; no valida precisión física ni perturbaciones fuera del arco observacional.",
        "method": "mpmath findroot a 90 dps sobre e*sinh(H)-H=M; a y n derivados de q/e/tp; rotación perifocal propia a ECLIPJ2000; sin importar ni ejecutar small-body.js.",
        "mpmathVersion": mp.__version__,
        "decimalPrecision": mp.mp.dps,
        "source": {
            "spkid": SPKID,
            "fullName": str(record["full_name"]).strip(),
            "file": source_path.relative_to(ROOT).as_posix(),
            "sha256": sha256(source_path),
            "epoch": str(record["epoch"]),
            "e": str(record["e"]),
            "q": str(record["q"]),
            "tp": str(record["tp"]),
            "i": str(record["i"]),
            "om": str(record["om"]),
            "w": str(record["w"]),
        },
        "result": {
            "jd": float(state["jd"]),
            "branch": "hyperbolic",
            "positionAU": [float(value) for value in position],
            "positionAUHighPrecision": [mp.nstr(value, 50) for value in position],
            "distanceAU": float(state["distanceAU"]),
            "distanceAUHighPrecision": mp.nstr(state["distanceAU"], 50),
            "aAUHighPrecision": mp.nstr(state["aAU"], 50),
            "nRadDayHighPrecision": mp.nstr(state["nRadDay"], 50),
            "meanAnomalyRadHighPrecision": mp.nstr(state["meanAnomalyRad"], 50),
            "hyperbolicAnomalyHighPrecision": mp.nstr(state["hyperbolicAnomaly"], 50),
            "keplerResidualRadHighPrecision": mp.nstr(state["keplerResidualRad"], 12),
            "keplerScaledResidualHighPrecision": mp.nstr(state["keplerScaledResidual"], 12),
        },
        "reference": {
            "positionAU": list(EXPECTED_POSITION_AU),
            "distanceAU": EXPECTED_DISTANCE_AU,
            "positionToleranceAU": POSITION_TOLERANCE_AU,
            "distanceToleranceAU": DISTANCE_TOLERANCE_AU,
        },
        "errors": {
            "positionComponentsAU": errors,
            "maxPositionComponentAU": max(errors),
            "distanceAU": distance_error,
            "normMinusPerifocalRHighPrecision": mp.nstr(radial_error, 12),
        },
        "javascriptSolverUsed": False,
        "pass": True,
    }

    evidence["reference"]["provenance"] = (
        "Referencia independiente mpmath fijada durante la corrección 2B.2; "
        "no fue generada por small-body.js. La entrada primaria y su SHA-256 se conservan en source."
    )
    serialized = json.dumps(evidence, ensure_ascii=False, indent=2) + "\n"
    if args.write_evidence:
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        OUTPUT.write_bytes(serialized.encode("utf-8"))
        (OUTPUT.with_suffix(".sha256")).write_bytes(
            f"{hashlib.sha256(serialized.encode('utf-8')).hexdigest()}  {OUTPUT.name}\n".encode("utf-8")
        )
    else:
        if not OUTPUT.exists() or not OUTPUT.with_suffix(".sha256").exists():
            raise FileNotFoundError("Falta la evidencia mpmath o su sidecar; genérala explícitamente con --write-evidence")
        persisted = json.loads(OUTPUT.read_text(encoding="utf-8"))
        for key in ("schema", "scope", "method", "source", "result", "reference", "errors", "javascriptSolverUsed", "pass"):
            assert evidence[key] == persisted[key], f"Evidencia persistida obsoleta: {key}"
        digest = hashlib.sha256(OUTPUT.read_bytes()).hexdigest()
        expected_hash_line = f"{digest}  {OUTPUT.name}\n"
        assert OUTPUT.with_suffix(".sha256").read_text(encoding="utf-8") == expected_hash_line

    print(json.dumps({
        "schema": evidence["schema"],
        "spkid": SPKID,
        "mpmath": mp.__version__,
        "dps": mp.mp.dps,
        "positionAU": evidence["result"]["positionAU"],
        "distanceAU": evidence["result"]["distanceAU"],
        "maxPositionComponentErrorAU": max(errors),
        "distanceErrorAU": distance_error,
        "scaledResidual": evidence["result"]["keplerScaledResidualHighPrecision"],
        "persisted": args.write_evidence,
        "pass": True,
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
