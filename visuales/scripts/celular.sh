#!/usr/bin/env bash
# Copia liviana para mirar en el celular: entra en 1080×1080 (máximo 1080 de lado), H.264 main, yuv420p, faststart.
# Uso: bash scripts/celular.sh out/marca-cuadrada.mp4 [más archivos...]  → out/marca-cuadrada-celular.mp4
set -euo pipefail
FFMPEG=${FFMPEG:-/usr/bin/ffmpeg}
for f in "$@"; do
	sal="${f%.mp4}-celular.mp4"
	"$FFMPEG" -y -loglevel error -i "$f" \
		-vf "scale='min(1080,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p" \
		-c:v libx264 -profile:v main -level:v 4.0 -preset slow -crf 20 -pix_fmt yuv420p -movflags +faststart -an "$sal"
	echo "$sal"
done
