#!/usr/bin/env bash
# Mide segundos por cuadro del motor 2.5D con escenas reales, a la resolución final.
# Uso: bash scripts/pegadito/medir.sh [ANCHO] [ALTO]   → imprime una línea por tramo y fps.
# Tramos elegidos: intro (logo), drop (pared + MCF + SÚPER OSCURO) y estribillo (pared rasante y de frente).
set -euo pipefail
cd "$(dirname "$0")/../.."
W=${1:-1920}; H=${2:-1080}; CONC=${CONC:-4}
npx remotion bundle --out-dir=out/pegadito/bundle --log=error >/dev/null
mkdir -p out/pegadito/medir
for FPS in 60 30; do
	# 2 s de cada tramo
	for tramo in "intro 9.0" "drop 13.5" "estribillo-A 38.5" "estribillo-E 49.7"; do
		set -- $tramo; n=$1; s=$2
		a=$(python3 -c "print(round($s*$FPS))"); b=$(( a + 2 * FPS - 1 ))
		t0=$(date +%s.%N)
		npx remotion render out/pegadito/bundle Pegadito "out/pegadito/medir/$n-$FPS.mp4" --frames="$a-$b" \
			--props="{\"conAudio\":false,\"ancho\":$W,\"alto\":$H,\"fps\":$FPS}" --gl=swangle --concurrency="$CONC" \
			--codec=h264 --crf=16 --pixel-format=yuv420p --log=error
		t1=$(date +%s.%N)
		python3 -c "import sys; d=$t1-$t0; c=$b-$a+1; print(sys.argv[1], round(d,1), 's para', c, 'cuadros =', round(d/c,3), 's/cuadro')" "$n fps=$FPS ${W}x${H}:"
	done
done
