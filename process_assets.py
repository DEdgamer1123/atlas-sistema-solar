from PIL import Image
from pathlib import Path

assets = Path(__file__).parent / "assets"
# LEGADO: no volver a añadir aquí Plutón/Tritón. Sus derivados científicos
# se generan exclusivamente con process_scientific_textures.py y máscaras.
items = {
    "io.png": "io.jpg",
    "titan.png": "titan.jpg",
}
for source, destination in items.items():
    image = Image.open(assets / source).convert("RGB")
    image = image.resize((2048, 1024), Image.Resampling.LANCZOS)
    image.save(assets / destination, quality=88, optimize=True)
    print(destination, (assets / destination).stat().st_size)

for source, destination in {
    "europa.jpg": "europa.jpg",
    "ganymede.jpg": "ganymede.jpg",
    "callisto.jpg": "callisto.jpg",
}.items():
    path = assets / source
    image = Image.open(path).convert("RGB")
    image = image.resize((2048, 1024), Image.Resampling.LANCZOS)
    image.save(path, quality=88, optimize=True)
    print(destination, path.stat().st_size)
