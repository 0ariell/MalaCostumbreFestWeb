#!/usr/bin/env bash
# Copia liviana para mirar en el celular: H.264 main, yuv420p, faststart, achicada para entrar en una caja.
# Uso: bash scripts/celular.sh out/video.mp4[:ANCHOxALTO] ...   (caja por defecto 1080x1080)
# Ej.: bash scripts/celular.sh out/marca-cuadrada.mp4 out/marca-marquesina.mp4:1920x1920 out/fecha-27-11-historia.mp4:1080x1920
set -euo pipefail
FFMPEG=${FFMPEG:-/usr/bin/ffmpeg}
for arg in "$@"; do
	f="${arg%%:*}"
	caja="1080x1080"; [[ "$arg" == *:* ]] && caja="${arg##*:}"
	w="${caja%x*}"; h="${caja#*x}"
	sal="${f%.mp4}-celular.mp4"
	"$FFMPEG" -y -loglevel error -i "$f" \
		-vf "scale='min($w,iw)':'min($h,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p" \
		-c:v libx264 -profile:v main -level:v 4.1 -preset slow -crf 20 -pix_fmt yuv420p -movflags +faststart -an "$sal"
	echo "$sal"
done
