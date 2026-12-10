#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TARGET="$ROOT/preview/atlas-v3/packages"
LINK="$ROOT/research/phase2b-modular/packages"
if [ ! -d "$TARGET" ]; then
  echo "No existe el directorio de paquetes: $TARGET" >&2
  exit 1
fi
mkdir -p "$(dirname "$LINK")"
if [ -e "$LINK" ] || [ -L "$LINK" ]; then
  if [ -L "$LINK" ]; then rm "$LINK"; else echo "La ruta $LINK ya existe y no es un enlace." >&2; exit 1; fi
fi
ln -s ../../preview/atlas-v3/packages "$LINK"
echo "Enlace creado: $LINK -> ../../preview/atlas-v3/packages"
