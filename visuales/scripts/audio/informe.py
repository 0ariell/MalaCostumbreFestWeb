#!/usr/bin/env python3
"""Arma timeline/AUDIO.md (legible) desde timeline/audio.json. Uso: python3 scripts/audio/informe.py"""
import json, os
RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
d = json.load(open(os.path.join(RAIZ, 'timeline', 'audio.json'), encoding='utf-8'))
L = d['limite']
def mmss(s): return f"{int(s // 60)}:{s % 60:05.2f}"
def fila(nombre, x): return f"| {nombre} | {x['s']:.3f} s ({mmss(x['s'])}) | {x['f60']} | {x['f30']} |"
o = []
o.append('# Audio de "Pegadito a la pared" (análisis real)\n')
o.append(f"Archivo: `public/audio/{d['fuente']}` (no va al repo). Duración **{d['duracion']['s']:.2f} s** "
         f"= {d['duracion']['f60']} cuadros a 60 fps / {d['duracion']['f30']} a 30 fps.\n")
o.append('Generado por `scripts/audio/analizar.py` (librosa) → `audio.json`; este texto por `scripts/audio/informe.py`.\n')
o.append('## Qué es\nUn solo archivo: intro hablada propia ("hay malas costumbres que no se pierden… se respetan") pegada al remix '
         'de "Pegaito a la pared" (Tego Calderón con Plan B). El tema arranca en el drop y dura ≈4:41, igual que el remix oficial (4:42).\n')
c = d['tempo_candidatos']
o.append('## Tempo\n')
o.append(f"- **{d['bpm']:.2f} BPM** (beat = {d['periodo_beat_s'] * 1000:.1f} ms, compás de 4 = {d['compas_s']:.3f} s). "
         'Tempo fijo: la grilla anclada en el drop no se corre en ninguna ventana de 30 s (deriva 0 ms en las 9 ventanas).')
o.append(f"- El pedido decía ≈107,7: el valor fino es {d['bpm']:.2f} (búsqueda cada 0,005 BPM, el pico es nítido y simétrico).")
o.append(f"- ¿Doble o mitad? A {c['doble']['bpm']:.0f} BPM los golpes no se apilan (nitidez {c['doble']['nitidez']} contra "
         f"{c['elegido']['nitidez']}). A {c['mitad']['bpm']:.0f} se apilan igual ({c['mitad']['nitidez']}) porque cualquier múltiplo del "
         'período apila: el tempo es el período más corto que apila bien → **108**. Musicalmente cierra: un dembow a 108 es perreo '
         'movido; a 54 un compás duraría 4,4 s, imposible para el patrón que se escucha.')
o.append('\n## Límite intro / canción\n')
o.append('| Momento | Tiempo | Cuadro @60 | Cuadro @30 |\n|---|---|---|---|')
o.append(fila('Fin de la voz de la intro', L['fin_voz_intro']))
for s in L['casi_silencio']:
    o.append(fila('Casi silencio: empieza', s['inicio'])); o.append(fila('Casi silencio: termina', s['fin']))
o.append(fila('**Golpe seco**', L['golpe_seco']))
o.append(fila('**Drop (entra el beat) = beat 0, compás 0**', L['drop']))
dg = L['drop']['s'] - L['golpe_seco']['s']; off = (L['golpe_seco']['s'] - (L['drop']['s'] - 2 * d['periodo_beat_s'])) * 1000
o.append(f"\nEntre el golpe y el drop hay {dg:.3f} s (casi 2 beats: el golpe cae {abs(off):.0f} ms {'después' if off > 0 else 'antes'} del beat −2 de la grilla). "
         'Mirado en la forma de onda: el "golpe" no es un golpe de batería sino una ráfaga corta de voz ("¡ey!", ≈12,61–13,1 s, '
         'con algo de graves) en medio del silencio; después vuelve el casi-silencio hasta el drop. "Esto está súper oscuro" '
         'arranca sobre el drop. El drop sí es un golpe pleno (kick + agudos) y los kicks siguientes caen sobre la grilla.\n')
p = d['patron_16_semicorcheas']
o.append('## Patrón dentro del compás (16 semicorcheas desde el drop, 1 = el más fuerte)\n')
o.append('| | ' + ' | '.join(str(i) for i in range(16)) + ' |\n|---|' + '---|' * 16)
for k, v in p.items(): o.append(f'| {k} | ' + ' | '.join(f'{x:.2f}' for x in v) + ' |')
o.append('\nLos acentos más fuertes caen en las semicorcheas 2, 5, 9–10 y 13 (el "tun-ta" del dembow). Los visuales '
         'no usan un patrón fijo: leen los golpes reales de `audio.json` (`kicks`, `snares`, `transitorios`).\n')
o.append(f"## Golpes detectados\n- Graves/kick (30–130 Hz): {len(d['kicks'])}\n- Snare/clap (1,5–6 kHz): {len(d['snares'])}\n"
         f"- Transitorios (todas las bandas): {len(d['transitorios'])}\n- Cada uno con tiempo, fuerza 0–1 y semicorchea en la grilla.\n")
o.append('## Curvas (30 por segundo, 0–1)\n`energia` (RMS), `graves` (<150 Hz), `sub` (<60 Hz), `medios`, `agudos`, `golpes` (flujo espectral). '
         'Para 60 fps se interpolan.\n')
o.append('## Secciones\nEtiquetas ubicadas con la letra alineada y ajustadas al compás; al lado, el corte automático (novedad de timbre/armonía/graves) '
         'más cercano para comparar.\n')
o.append('| Sección | Tipo | Inicio | Fin | Compases | Corte auto | Energía | Graves | Intensidad visual |\n|---|---|---|---|---|---|---|---|---|')
for s in d['secciones']:
    cp = s.get('compases'); ca = s.get('corte_auto_mas_cercano_compas')
    o.append(f"| {s['id']} | {s['tipo']} | {mmss(s['inicio']['s'])} | {mmss(s['fin']['s'])} | {cp if cp else '—'} | "
             f"{ca if ca is not None else '—'} | {s.get('energia', '—')} | {s.get('graves', '—')} | {s['intensidad']}/5 |")
o.append(f"\nCortes automáticos (compás): {', '.join(str(x['compas']) for x in d['cortes_auto'])}.\n")
o.append('Ojo con el outro (≈4:07 en adelante): Whisper "oyó" *a la pared* repetido entre 4:21 y 4:51 con baja confianza. '
         'Puede ser un eco/sample o una alucinación: hay que confirmarlo a oído.\n')
o.append(f"## Voz\n{len(d['voz'])} tramos con voz, sacados de `{d['voz_fuente']}` (palabras alineadas unidas si hay menos de 0,7 s entre ellas):\n")
o.append(', '.join(f"{mmss(v['inicio']['s'])}–{mmss(v['fin']['s'])}" for v in d['voz']))
open(os.path.join(RAIZ, 'timeline', 'AUDIO.md'), 'w', encoding='utf-8').write('\n'.join(o) + '\n')
print('ok AUDIO.md')
