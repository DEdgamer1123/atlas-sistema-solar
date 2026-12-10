"""Genera cartografía parcial honesta y un manifiesto semántico auditable.

Solo rellena componentes negros conectados con el borde (no-datos de mosaico).
El relleno es gris neutro con la luminancia Rec.709 media de píxeles observados;
no interpola ni sintetiza relieve, color o geología. Requiere Pillow y NumPy.
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
OUT = ASSETS / "manifest"
OUT.mkdir(exist_ok=True)
SIZE = (4096, 2048)
BLACK_THRESHOLD = 6
GENERATED = datetime.now(timezone.utc).isoformat()


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def border_no_data(rgb: np.ndarray) -> np.ndarray:
    dark = np.max(rgb, axis=2) <= BLACK_THRESHOLD
    # copy(): floodfill no modifica imágenes de solo lectura creadas desde NumPy.
    markers = Image.fromarray(np.where(dark, 255, 0).astype(np.uint8), "L").copy()
    height, width = dark.shape
    seeds = [(x, 0) for x in range(width)] + [(x, height - 1) for x in range(width)]
    seeds += [(0, y) for y in range(height)] + [(width - 1, y) for y in range(height)]
    for point in seeds:
        if markers.getpixel(point) == 255:
            ImageDraw.floodfill(markers, point, 128)
    return np.asarray(markers) == 128


def process_partial(source_name: str, destination_stem: str) -> dict:
    source = ASSETS / "source" / source_name
    with Image.open(source) as image:
        image = image.convert("RGB").resize(SIZE, Image.Resampling.LANCZOS)
        rgb = np.asarray(image).copy()
    no_data = border_no_data(rgb)
    observed = ~no_data
    if not observed.any() or not no_data.any():
        raise RuntimeError(f"Máscara inválida en {source_name}: observados={observed.sum()}, no-datos={no_data.sum()}")
    luminance = rgb[observed].astype(np.float64) @ np.array([0.2126, 0.7152, 0.0722])
    neutral = int(round(float(luminance.mean())))
    rgb[no_data] = (neutral, neutral, neutral)
    albedo = ASSETS / f"{destination_stem}.jpg"
    coverage = ASSETS / f"{destination_stem}-coverage.png"
    Image.fromarray(rgb, "RGB").save(albedo, quality=92, optimize=True, subsampling=0)
    Image.fromarray(np.where(observed, 255, 0).astype(np.uint8), "L").save(coverage, optimize=True)
    return {
        "sourceFile": f"assets/source/{source_name}",
        "sourceSHA256": sha256(source),
        "albedoFile": f"assets/{albedo.name}",
        "albedoSHA256": sha256(albedo),
        "coverageFile": f"assets/{coverage.name}",
        "coverageSHA256": sha256(coverage),
        "dimensions": list(SIZE),
        "blackThresholdMaxRGB": BLACK_THRESHOLD,
        "observedFraction": round(float(observed.mean()), 8),
        "unobservedFraction": round(float(no_data.mean()), 8),
        "neutralFillRGB": [neutral, neutral, neutral],
        "fillMethod": "Luminancia Rec.709 media de píxeles observados; gris constante solo en componentes negros conectados con el borde. Sin interpolación ni geología sintética.",
    }


pluto = process_partial("PIA11707.jpg", "pluto")
triton = process_partial("triton-voyager-lpi.jpg", "triton")
manifest = {
    "schema": "atlas-texture-manifest/v1",
    "generatedAt": GENERATED,
    "colorSpace": "sRGB",
    "projection": "equirectangular 2:1; norte arriba según el producto de origen",
    "policies": {
        "albedo": "No se admiten fondos negros de no-datos. El negro físico local puede conservarse.",
        "partial": "Albedo parcial con máscara de cobertura y relleno neutro declarado; nunca implica observación.",
        "night": "Se admite fondo oscuro físico o de iluminación nocturna.",
        "alpha": "El negro representa transparencia, no albedo.",
        "background": "Panorama de cielo; no es geometría galáctica tridimensional."
    },
    "bodies": {
        "pluto": {
            "role": "partial",
            "product": "PIA11707",
            "title": "Pluto Color Map",
            "publisher": "NASA/JHUAPL/SwRI — New Horizons Ralph/MVIC",
            "url": "https://photojournal.jpl.nasa.gov/catalog/PIA11707",
            "downloadURL": "https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia11/pia11707/PIA11707.jpg",
            "license": "NASA image use policy; crédito obligatorio conservado",
            "coverageWarning": "Mosaico global con cobertura y resolución variables. Las zonas no observadas se muestran en gris neutro, no como terreno cartografiado.",
            **pluto,
        },
        "triton": {
            "role": "partial",
            "product": "Triton global Voyager 2 color mosaic (distribución LPI/Paul Schenk)",
            "title": "Triton Global Mosaic",
            "publisher": "NASA Voyager 2 / Paul Schenk / Lunar and Planetary Institute",
            "url": "https://www.lpi.usra.edu/icy_moons/neptune/triton/",
            "license": "CC BY 4.0 según la página de distribución; crédito conservado",
            "coverageWarning": "Voyager 2 no observó gran parte del hemisferio norte. El gris neutro declara ausencia de cobertura; no es albedo medido ni una reconstrucción del norte.",
            **triton,
        },
    },
    "activeTextures": {
        "sun": {"file": "2k_sun.jpg", "role": "albedo", "sourceKey": "textures"},
        "mercury": {"file": "2k_mercury.jpg", "role": "albedo", "sourceKey": "textures"},
        "venusSurface": {"file": "2k_venus_surface.jpg", "role": "albedo", "sourceKey": "textures"},
        "venusAtmosphere": {"file": "2k_venus_atmosphere.jpg", "role": "albedo", "sourceKey": "textures"},
        "earthDay": {"file": "2k_earth_daymap.jpg", "role": "albedo", "sourceKey": "textures"},
        "earthNight": {"file": "2k_earth_nightmap.jpg", "role": "night", "sourceKey": "textures"},
        "earthClouds": {"file": "2k_earth_clouds.jpg", "role": "alpha", "sourceKey": "textures", "projection": "equirectangular"},
        "mars": {"file": "2k_mars.jpg", "role": "albedo", "sourceKey": "textures"},
        "jupiter": {"file": "2k_jupiter.jpg", "role": "albedo", "sourceKey": "textures"},
        "saturn": {"file": "2k_saturn.jpg", "role": "albedo", "sourceKey": "textures"},
        "saturnRing": {"file": "2k_saturn_ring_alpha.png", "role": "alpha", "sourceKey": "textures", "projection": "radial-strip"},
        "uranus": {"file": "2k_uranus.jpg", "role": "albedo", "sourceKey": "textures"},
        "neptune": {"file": "2k_neptune.jpg", "role": "albedo", "sourceKey": "textures"},
        "pluto": {"file": "pluto.jpg", "role": "partial", "sourceKey": "plutoTexture", "coverageFile": "pluto-coverage.png"},
        "moon": {"file": "2k_moon.jpg", "role": "albedo", "sourceKey": "textures"},
        "io": {"file": "io.jpg", "role": "albedo", "sourceKey": "celestia"},
        "europa": {"file": "europa.jpg", "role": "albedo", "sourceKey": "celestia"},
        "ganymede": {"file": "ganymede.jpg", "role": "albedo", "sourceKey": "celestia"},
        "callisto": {"file": "callisto.jpg", "role": "albedo", "sourceKey": "celestia"},
        "titan": {"file": "titan.jpg", "role": "albedo", "sourceKey": "celestia"},
        "triton": {"file": "triton.jpg", "role": "partial", "sourceKey": "tritonTexture", "coverageFile": "triton-coverage.png"},
        "stars": {"file": "2k_stars_milky_way.jpg", "role": "background", "sourceKey": "textures"}
    },
    "legacyExcluded": [
        {"file": "assets/pluto-color.jpg", "reason": "PIA19956: extensas regiones negras de no-datos; no se usa como albedo activo."},
        {"file": "assets/triton-full.jpg", "reason": "Original conservado solo como evidencia; no se incrusta sin máscara ni relleno."}
    ]
}
(OUT / "textures-v3.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({"pluto": pluto, "triton": triton}, ensure_ascii=False, indent=2))
