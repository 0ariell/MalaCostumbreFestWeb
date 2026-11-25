# Audio de "Pegadito a la pared" (análisis real)

Archivo: `public/audio/malas-costumbres.mp3` (no va al repo). Duración **294.82 s** = 17689 cuadros a 60 fps / 8845 a 30 fps.

Generado por `scripts/audio/analizar.py` (librosa) → `audio.json`; este texto por `scripts/audio/informe.py`.

## Qué es
Un solo archivo: intro hablada propia ("hay malas costumbres que no se pierden… se respetan") pegada al remix de "Pegaito a la pared" (Tego Calderón con Plan B). El tema arranca en el drop y dura ≈4:41, igual que el remix oficial (4:42).

## Tempo

- **108.00 BPM** (beat = 555.6 ms, compás de 4 = 2.222 s). Tempo fijo: la grilla anclada en el drop no se corre en ninguna ventana de 30 s (deriva 0 ms en las 9 ventanas).
- El pedido decía ≈107,7: el valor fino es 108.00 (búsqueda cada 0,005 BPM, el pico es nítido y simétrico).
- ¿Doble o mitad? A 216 BPM los golpes no se apilan (nitidez 1.373 contra 2.008). A 54 se apilan igual (2.109) porque cualquier múltiplo del período apila: el tempo es el período más corto que apila bien → **108**. Musicalmente cierra: un dembow a 108 es perreo movido; a 54 un compás duraría 4,4 s, imposible para el patrón que se escucha.

## Límite intro / canción

| Momento | Tiempo | Cuadro @60 | Cuadro @30 |
|---|---|---|---|
| Fin de la voz de la intro | 11.469 s (0:11.47) | 688 | 344 |
| Casi silencio: empieza | 11.683 s (0:11.68) | 701 | 351 |
| Casi silencio: termina | 12.616 s (0:12.62) | 757 | 378 |
| Casi silencio: empieza | 13.170 s (0:13.17) | 790 | 395 |
| Casi silencio: termina | 13.405 s (0:13.40) | 804 | 402 |
| **Golpe seco** | 12.611 s (0:12.61) | 757 | 378 |
| **Drop (entra el beat) = beat 0, compás 0** | 13.679 s (0:13.68) | 821 | 410 |

Entre el golpe y el drop hay 1.068 s (casi 2 beats: el golpe cae 43 ms después del beat −2 de la grilla). Mirado en la forma de onda: el "golpe" no es un golpe de batería sino una ráfaga corta de voz ("¡ey!", ≈12,61–13,1 s, con algo de graves) en medio del silencio; después vuelve el casi-silencio hasta el drop. "Esto está súper oscuro" arranca sobre el drop. El drop sí es un golpe pleno (kick + agudos) y los kicks siguientes caen sobre la grilla.

## Patrón dentro del compás (16 semicorcheas desde el drop, 1 = el más fuerte)

| | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| graves_kick | 0.87 | 0.54 | 0.94 | 0.77 | 0.75 | 1.00 | 0.53 | 0.68 | 0.84 | 0.88 | 0.99 | 0.56 | 0.57 | 0.94 | 0.88 | 0.74 |
| medios_snare | 0.67 | 0.80 | 1.00 | 0.72 | 0.72 | 0.93 | 0.77 | 0.83 | 0.72 | 0.91 | 0.93 | 0.67 | 0.69 | 0.98 | 0.90 | 0.83 |
| total | 0.69 | 0.76 | 1.00 | 0.74 | 0.72 | 0.95 | 0.72 | 0.83 | 0.72 | 0.93 | 0.95 | 0.64 | 0.69 | 0.98 | 0.91 | 0.82 |

Los acentos más fuertes caen en las semicorcheas 2, 5, 9–10 y 13 (el "tun-ta" del dembow). Los visuales no usan un patrón fijo: leen los golpes reales de `audio.json` (`kicks`, `snares`, `transitorios`).

## Golpes detectados
- Graves/kick (30–130 Hz): 1062
- Snare/clap (1,5–6 kHz): 895
- Transitorios (todas las bandas): 1043
- Cada uno con tiempo, fuerza 0–1 y semicorchea en la grilla.

## Curvas (30 por segundo, 0–1)
`energia` (RMS), `graves` (<150 Hz), `sub` (<60 Hz), `medios`, `agudos`, `golpes` (flujo espectral). Para 60 fps se interpolan.

## Secciones
Etiquetas ubicadas con la letra alineada y ajustadas al compás; al lado, el corte automático (novedad de timbre/armonía/graves) más cercano para comparar.

| Sección | Tipo | Inicio | Fin | Compases | Corte auto | Energía | Graves | Intensidad visual |
|---|---|---|---|---|---|---|---|---|
| intro | intro hablada | 0:00.00 | 0:11.47 | — | — | — | — | 2/5 |
| tension | casi silencio + golpe seco | 0:11.47 | 0:13.68 | — | — | — | — | 1/5 |
| gancho_oscuro | gancho/entrada ("esto está súper oscuro") | 0:13.68 | 0:22.57 | [0, 4] | 0 | 0.584 | 0.413 | 4/5 |
| presentacion | presentación (tag de los artistas + primer "no se ve") | 0:22.57 | 0:31.46 | [4, 8] | 6 | 0.626 | 0.47 | 3/5 |
| pre_estribillo_1 | pre-estribillo "no se ve" | 0:31.46 | 0:38.12 | [8, 11] | 9 | 0.581 | 0.405 | 3/5 |
| estribillo_1 | estribillo "pegaito a la pared" | 0:38.12 | 0:51.46 | [11, 17] | 9 | 0.417 | 0.281 | 5/5 |
| verso_1 | verso 1 (Tego) | 0:51.46 | 1:09.23 | [17, 25] | 18 | 0.597 | 0.513 | 4/5 |
| estribillo_1b | estribillo (final del verso 1) | 1:09.23 | 1:20.35 | [25, 30] | 27 | 0.463 | 0.347 | 5/5 |
| verso_2 | verso 2 (Plan B) | 1:20.35 | 2:09.23 | [30, 52] | 31 | 0.673 | 0.559 | 4/5 |
| puente_1 | puente "no se ve" (baja) | 2:09.23 | 2:29.23 | [52, 61] | 52 | 0.727 | 0.631 | 2/5 |
| estribillo_2 | estribillo "pegaito a la pared" | 2:29.23 | 2:42.57 | [61, 67] | 62 | 0.57 | 0.516 | 5/5 |
| verso_3 | verso 3 | 2:42.57 | 3:15.90 | [67, 82] | 66 | 0.594 | 0.518 | 4/5 |
| puente_2 | puente "no se ve" (baja) | 3:15.90 | 3:38.12 | [82, 92] | 83 | 0.581 | 0.485 | 2/5 |
| estribillo_3 | estribillo "pegaito a la pared" | 3:38.12 | 3:51.46 | [92, 98] | 92 | 0.561 | 0.515 | 5/5 |
| break_asi | break "así así así" | 3:51.46 | 3:55.90 | [98, 100] | 100 | 0.418 | 0.242 | 3/5 |
| estribillo_4 | estribillo final | 3:55.90 | 4:07.01 | [100, 105] | 100 | 0.568 | 0.516 | 5/5 |
| outro | outro instrumental | 4:07.01 | 4:54.82 | [105, 127] | 105 | 0.592 | 0.58 | 3/5 |

Cortes automáticos (compás): 0, 6, 9, 14, 18, 27, 31, 36, 40, 43, 47, 52, 56, 62, 66, 70, 75, 80, 83, 87, 92, 95, 100, 105, 111, 116, 126.

Ojo con el outro (≈4:07 en adelante): Whisper "oyó" *a la pared* repetido entre 4:21 y 4:51 con baja confianza. Puede ser un eco/sample o una alucinación: hay que confirmarlo a oído.

## Voz
38 tramos con voz, sacados de `letra.json` (palabras alineadas unidas si hay menos de 0,7 s entre ellas):

0:01.36–0:07.84, 0:08.60–0:09.97, 0:13.80–0:14.20, 0:15.34–0:16.69, 0:17.76–0:18.34, 0:21.86–0:23.86, 0:25.02–0:30.65, 0:32.22–0:34.08, 0:35.08–0:36.59, 0:37.42–0:42.46, 0:43.52–0:48.38, 0:49.26–1:00.22, 1:01.16–1:03.08, 1:03.88–1:06.20, 1:07.04–1:09.14, 1:10.02–1:11.98, 1:12.98–1:14.12, 1:16.08–1:18.02, 1:18.86–1:21.86, 1:23.10–1:28.27, 1:30.00–2:02.74, 2:03.48–2:06.98, 2:07.84–2:09.31, 2:12.98–2:14.52, 2:18.68–2:20.89, 2:21.66–2:23.99, 2:24.82–2:26.32, 2:30.00–2:35.04, 2:36.08–2:46.88, 2:47.92–3:17.62, 3:21.12–3:23.89, 3:26.86–3:32.13, 3:38.12–3:42.06, 3:44.20–3:49.10, 3:50.28–3:51.60, 3:52.40–4:00.96, 4:02.00–4:03.94, 4:04.78–4:06.90
