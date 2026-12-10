"""Valida todas las texturas activas por rol; no modifica los albedos."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
MANIFEST_PATH = ASSETS / "manifest/textures-v3.json"
REPORT_PATH = ROOT / "research/texture-tests.json"
THRESHOLDS = {
    "blackMaxRGB": 6,
    "maxBorderBlackFractionAlbedo": 0.005,
    "minEquirectangularWidth": 1024,
    "minEquirectangularHeight": 512,
    "maxNeutralFillMeanAbsoluteError": 2.0,
    "maxNeutralFillP999AbsoluteError": 12.0,
}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def border_black_fraction(rgb: np.ndarray) -> float:
    dark = np.max(rgb, axis=2) <= THRESHOLDS["blackMaxRGB"]
    markers = Image.fromarray(np.where(dark, 255, 0).astype(np.uint8), "L").copy()
    height, width = dark.shape
    seeds = [(x, 0) for x in range(width)] + [(x, height - 1) for x in range(width)]
    seeds += [(0, y) for y in range(height)] + [(width - 1, y) for y in range(height)]
    for point in seeds:
        if markers.getpixel(point) == 255:
            ImageDraw.floodfill(markers, point, 128)
    return float((np.asarray(markers) == 128).mean())


manifest_bytes = MANIFEST_PATH.read_bytes()
original_manifest = json.loads(manifest_bytes.decode("utf-8"))
manifest = json.loads(manifest_bytes.decode("utf-8"))
results = []
for key, entry in manifest["activeTextures"].items():
    path = ASSETS / entry["file"]
    check = {"texture": key, "role": entry["role"], "file": entry["file"], "pass": True, "failures": []}
    if not path.exists():
        check["pass"] = False
        check["failures"] = ["archivo ausente"]
        results.append(check)
        continue
    with Image.open(path) as image:
        image = image.convert("RGB")
        width, height = image.size
        rgb = np.asarray(image)
    entry.update(dimensions=[width, height], bytes=path.stat().st_size, sha256=sha256(path))
    exact_black = float((np.max(rgb, axis=2) <= 2).mean())
    border_black = border_black_fraction(rgb)
    entry["exactBlackFractionMaxRGB2"] = exact_black
    entry["borderBlackFractionMaxRGB6"] = border_black
    check.update(dimensions=[width, height], exactBlackFraction=exact_black, borderBlackFraction=border_black)
    if entry.get("projection") != "radial-strip":
        if width != 2 * height:
            check["failures"].append("proporción no 2:1")
        if width < THRESHOLDS["minEquirectangularWidth"] or height < THRESHOLDS["minEquirectangularHeight"]:
            check["failures"].append("dimensiones inferiores al mínimo")
    if entry["role"] in ("albedo", "partial") and border_black > THRESHOLDS["maxBorderBlackFractionAlbedo"]:
        check["failures"].append("fondo negro conectado al borde incompatible con albedo")
    if entry["role"] == "partial":
        body = manifest["bodies"][key]
        mask_path = ASSETS / entry["coverageFile"]
        with Image.open(mask_path) as mask_image:
            mask = np.asarray(mask_image.convert("L"))
        observed = mask == 255
        unobserved = mask == 0
        binary = bool(np.all((mask == 0) | (mask == 255)))
        observed_fraction = float(observed.mean())
        neutral = np.array(body["neutralFillRGB"], dtype=np.float64)
        error = np.abs(rgb[unobserved].astype(np.float64) - neutral)
        mean_error = float(error.mean())
        p999_error = float(np.quantile(error, 0.999))
        entry.update(
            coverageSHA256=sha256(mask_path),
            observedFraction=observed_fraction,
            neutralFillMeanAbsoluteError=mean_error,
            neutralFillP999AbsoluteError=p999_error,
        )
        check.update(observedFraction=observed_fraction, neutralFillMeanAbsoluteError=mean_error, neutralFillP999AbsoluteError=p999_error)
        if mask.shape != (height, width) or not binary:
            check["failures"].append("máscara no binaria o dimensiones incoherentes")
        if abs(observed_fraction - body["observedFraction"]) > 1e-7:
            check["failures"].append("fracción de cobertura distinta del manifest")
        if mean_error > THRESHOLDS["maxNeutralFillMeanAbsoluteError"] or p999_error > THRESHOLDS["maxNeutralFillP999AbsoluteError"]:
            check["failures"].append("relleno neutro incoherente con la máscara")
        if sha256(path) != body["albedoSHA256"] or sha256(mask_path) != body["coverageSHA256"]:
            check["failures"].append("hash de albedo/máscara distinto del manifest")
        if not body.get("coverageWarning"):
            check["failures"].append("advertencia de cobertura ausente")
    check["pass"] = not check["failures"]
    results.append(check)

report = {
    "schema": "atlas-texture-tests/v1",
    "manifest": "assets/manifest/textures-v3.json",
    "thresholds": THRESHOLDS,
    "activeTextures": len(results),
    "passed": sum(item["pass"] for item in results),
    "failed": sum(not item["pass"] for item in results),
    "pass": all(item["pass"] for item in results),
    "results": results,
}
# La auditoría es de solo lectura para el input científico del bundle. Conservamos
# el recálculo en memoria y exigimos igualdad de contenido para detectar un manifest
# obsoleto sin reescribirlo durante npm test. Al no escribir, sus bytes no cambian.
if manifest != original_manifest:
    raise SystemExit(
        "assets/manifest/textures-v3.json no coincide con la auditoría; "
        "actualizar el dato fuera de la regresión, nunca desde audit_textures.py"
    )
REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({key: value for key, value in report.items() if key != "results"}, ensure_ascii=False, indent=2))
if not report["pass"]:
    print(json.dumps([item for item in results if not item["pass"]], ensure_ascii=False, indent=2))
    raise SystemExit(1)
