#!/usr/bin/env bash
# Cuadros fijos para revisar: bash scripts/pegadito/cuadros.sh CARPETA "1.6 5.3 9.8" [ANCHO ALTO] [FPS]
# (tiempos en segundos; render chico por defecto 960×540 a 30 fps; arma una hoja de contactos CARPETA.jpg)
# Para mirar cuadros exactos a 60 fps (p. ej. el drop, cuadro 821): FPS=60 y tiempos = cuadro/60.
set -euo pipefail
cd "$(dirname "$0")/../.."
O=$1; T=$2; W=${3:-960}; H=${4:-540}; FPS=${5:-30}
F=$(python3 -c "import sys; print(','.join(str(round(float(x)*$FPS)) for x in sys.argv[1].split()))" "$T")
rm -rf "$O"; mkdir -p "$O"
npx remotion bundle --out-dir=out/pegadito/bundle --log=error >/dev/null
npx remotion render out/pegadito/bundle Pegadito "$O" --sequence --frames="$F" --image-format=jpeg --jpeg-quality=85 \
  --gl=swangle --log=error --props="{\"conAudio\":false,\"ancho\":$W,\"alto\":$H,\"fps\":$FPS}"
python3 scripts/pegadito/hoja.py "$O" "$O.jpg" "$FPS"
