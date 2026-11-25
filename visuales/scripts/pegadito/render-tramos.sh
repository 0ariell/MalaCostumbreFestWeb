#!/usr/bin/env bash
# Render completo de "Pegadito a la pared" POR TRAMOS, con reanudación.
# Cada tramo es un mp4 sin audio que se guarda en disco apenas termina (primero como .part, después se renombra):
# si el contenedor se reinicia, se vuelve a correr el MISMO comando y sigue desde el primer tramo que falte.
#
# Uso:   bash scripts/pegadito/render-tramos.sh [FPS] [ANCHO] [ALTO] [CUADROS_POR_TRAMO]
# Ej.:   bash scripts/pegadito/render-tramos.sh 60 1920 1080 600      (≈ 30 tramos de 10 s)
# En segundo plano (sobrevive a cerrar la terminal):
#        nohup bash scripts/pegadito/render-tramos.sh 60 > out/pegadito/render.log 2>&1 &
#
# Al final deja:
#   out/pegadito/pegadito-<ANCHO>x<ALTO>-<FPS>-vj.mp4     → SIN audio (para el VJ / el controlador de pantallas)
#   out/pegadito/pegadito-<ANCHO>x<ALTO>-<FPS>.mp4        → con el audio original (AAC 320k), para revisar
set -euo pipefail
cd "$(dirname "$0")/../.."
FPS=${1:-60}; ANCHO=${2:-1920}; ALTO=${3:-1080}; TRAMO=${4:-600}
# 4 núcleos: UN render a la vez con 4 pestañas de Chrome adentro (correr dos renders en paralelo no suma).
CONC=${CONC:-4}
DUR=$(python3 -c "import json; print(json.load(open('timeline/audio.json'))['duracion']['s'])")
TOTAL=$(python3 -c "import math; print(math.ceil($DUR * $FPS))")
DIR="out/pegadito/tramos-${ANCHO}x${ALTO}-${FPS}"
mkdir -p "$DIR"
PROPS="{\"conAudio\":false,\"ancho\":$ANCHO,\"alto\":$ALTO,\"fps\":$FPS}"

# Bundle una sola vez por corrida (si cambiaste el código, se rehace; los tramos ya hechos NO se rehacen:
# para rehacer uno, borrá su archivo).
npx remotion bundle --out-dir=out/pegadito/bundle --log=error >/dev/null

cuadros_de() { ffprobe -v error -select_streams v:0 -count_packets -show_entries stream=nb_read_packets -of csv=p=0 "$1" 2>/dev/null || echo 0; }

N=$(( (TOTAL + TRAMO - 1) / TRAMO ))
echo "Pegadito: $TOTAL cuadros a $FPS fps, $N tramos de $TRAMO → $DIR"
for ((i = 0; i < N; i++)); do
	a=$(( i * TRAMO )); b=$(( a + TRAMO - 1 )); (( b >= TOTAL )) && b=$(( TOTAL - 1 ))
	f=$(printf "%s/tramo-%04d.mp4" "$DIR" "$i")
	esperado=$(( b - a + 1 ))
	if [[ -f "$f" ]] && [[ "$(cuadros_de "$f")" == "$esperado" ]]; then continue; fi
	t0=$(date +%s)
	npx remotion render out/pegadito/bundle Pegadito "$f.part.mp4" --frames="$a-$b" --props="$PROPS" \
		--gl=swangle --concurrency="$CONC" --codec=h264 --crf=16 --pixel-format=yuv420p --log=error
	[[ "$(cuadros_de "$f.part.mp4")" == "$esperado" ]] || { echo "Tramo $i incompleto: se reintenta en la próxima corrida"; exit 1; }
	mv "$f.part.mp4" "$f"
	echo "tramo $((i + 1))/$N ($a–$b) listo en $(( $(date +%s) - t0 )) s"
done

# Unir: mismos parámetros en todos los tramos → concat sin recodificar (rápido y sin pérdida).
LISTA="$DIR/lista.txt"; : > "$LISTA"
for ((i = 0; i < N; i++)); do printf "file '%s'\n" "$(printf "tramo-%04d.mp4" "$i")" >> "$LISTA"; done
BASE="out/pegadito/pegadito-${ANCHO}x${ALTO}-${FPS}"
ffmpeg -y -loglevel error -f concat -safe 0 -i "$LISTA" -c copy -movflags +faststart "$BASE-vj.mp4"
ffmpeg -y -loglevel error -i "$BASE-vj.mp4" -i public/audio/malas-costumbres.mp3 -map 0:v -map 1:a -c:v copy -c:a aac -b:a 320k -t "$DUR" -movflags +faststart "$BASE.mp4"
echo "Listo: $BASE-vj.mp4 (sin audio) y $BASE.mp4 (con audio). Cuadros: $(cuadros_de "$BASE-vj.mp4") de $TOTAL"
