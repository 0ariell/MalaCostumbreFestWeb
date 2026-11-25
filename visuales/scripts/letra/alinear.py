#!/usr/bin/env python3
"""Alinea la letra (timeline/letra.txt) palabra por palabra con el audio.

Método: alineación forzada CTC (modelo multilingüe MMS de wav2vec2 exportado a ONNX, paquete `ctc_forced_aligner`).
- Si las líneas tienen ancla "@SEG", cada línea se alinea dentro de su ventana (no se puede ir lejos).
- Sin anclas, se alinea todo el tema de una (con comodines <star> que absorben lo que no es letra).
Confianza por palabra: probabilidad media del modelo + coincidencia con el borrador de Whisper.

Uso:  python3 scripts/letra/alinear.py   →  timeline/letra.json (gitignored: tiene la letra completa)
Requisitos (una vez): ver scripts/letra/LEEME.md
"""
import json, os, re, sys, math, unicodedata, difflib
import numpy as np

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
AUDIO = os.path.join(RAIZ, 'public', 'audio', 'malas-costumbres.mp3')
LETRA = os.path.join(RAIZ, 'timeline', 'letra.txt')
BORRADOR = os.path.join(RAIZ, 'timeline', 'letra.borrador.json')
SALIDA = os.path.join(RAIZ, 'timeline', 'letra.json')
CACHE = os.path.join(RAIZ, 'timeline', '.cache')
MODELO = os.environ.get('MCF_ALINEADOR', os.path.expanduser('~/.cache/mcf-alineador/model.onnx'))
SR = 16000

import librosa, onnxruntime
from ctc_forced_aligner import (Tokenizer, generate_emissions, preprocess_text, get_alignments, get_spans,
                                postprocess_results, ensure_onnx_model, MODEL_URL)

def normal(s):
    s = unicodedata.normalize('NFKD', s.lower())
    s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-zñ' ]", ' ', s).strip()

# ---- Letra ----
lineas = []
for raw in open(LETRA, encoding='utf-8'):
    raw = raw.strip()
    if not raw or raw.startswith('#'):
        continue
    m = re.match(r'^@(\d+(?:\.\d+)?)\s+(.*)$', raw)
    lineas.append({'ancla': float(m.group(1)) if m else None, 'texto': (m.group(2) if m else raw).strip()})
if not lineas:
    sys.exit('letra.txt está vacío')

# ---- Emisiones (se guardan en caché: tardan) ----
os.makedirs(CACHE, exist_ok=True)
cache_em = os.path.join(CACHE, 'emisiones.npz')
if os.path.exists(cache_em) and os.path.getmtime(cache_em) > os.path.getmtime(AUDIO):
    z = np.load(cache_em); em, stride = z['em'], int(z['stride'])
else:
    ensure_onnx_model(MODELO, MODEL_URL)
    ses = onnxruntime.InferenceSession(MODELO)
    wav, _ = librosa.load(AUDIO, sr=SR, mono=True)
    em, stride = generate_emissions(ses, wav.astype(np.float32), batch_size=2)
    np.savez(cache_em, em=em, stride=stride)
tok = Tokenizer()
dur = em.shape[0] * stride / 1000

def alinear(texto, t0, t1):
    a, b = int(max(0, t0) * 1000 / stride), int(min(dur, t1) * 1000 / stride)
    sub = np.ascontiguousarray(em[a:b])
    toks, txt = preprocess_text(texto, romanize=True, language='spa')
    segs, scores, blank = get_alignments(sub, toks, tok)
    spans = get_spans(toks, segs, blank)
    res = postprocess_results(txt, spans, stride, scores)
    # probabilidad media por palabra (en los frames de la palabra)
    out = []
    for r in res:
        fa, fb = int(r['start'] * 1000 / stride), max(int(r['start'] * 1000 / stride) + 1, int(r['end'] * 1000 / stride))
        p = float(np.exp(scores[fa:fb]).mean()) if fb > fa else 0.0
        out.append({'palabra': r['text'], 'inicio': round(r['start'] + t0, 3), 'fin': round(r['end'] + t0, 3), 'p': round(p, 3)})
    return out

palabras = []
anclas = [l['ancla'] for l in lineas]
if all(x is not None for x in anclas):
    for i, l in enumerate(lineas):
        t0 = l['ancla'] - 1.0
        t1 = (lineas[i + 1]['ancla'] + 1.0) if i + 1 < len(lineas) else min(dur, l['ancla'] + 12)
        t1 = max(t1, l['ancla'] + 1.5)
        for w in alinear(l['texto'], t0, t1):
            w['linea'] = i
            palabras.append(w)
else:
    todo = '\n'.join(l['texto'] for l in lineas)
    i_l = 0
    res = alinear(todo.replace('\n', ' '), 0, dur)
    # reasignar línea por conteo de palabras
    cuenta = [len(l['texto'].split()) for l in lineas]
    k = 0
    for i, n in enumerate(cuenta):
        for w in res[k:k + n]:
            w['linea'] = i
            palabras.append(w)
        k += n

# ---- Limpiar finales: el relleno del alineador estira la última palabra de cada línea ----
for i, w in enumerate(palabras):
    largo_max = 0.25 + 0.11 * len(normal(w['palabra']).replace(' ', ''))
    fin = min(w['fin'], w['inicio'] + largo_max)
    if i + 1 < len(palabras) and palabras[i + 1]['linea'] == w['linea']:
        fin = min(fin, max(w['inicio'] + 0.05, palabras[i + 1]['inicio']))
    w['fin'] = round(fin, 3)

# ---- Confianza: cruzar con el borrador de Whisper ----
wh = []
if os.path.exists(BORRADOR):
    wh = json.load(open(BORRADOR, encoding='utf-8'))['palabras']
def coincide(w):
    n = normal(w['palabra'])
    best = 0.0
    for x in wh:
        if x['fin'] < w['inicio'] - 0.6 or x['inicio'] > w['fin'] + 0.6:
            continue
        best = max(best, difflib.SequenceMatcher(None, n, normal(x['palabra'])).ratio())
    return best
for w in palabras:
    c = coincide(w) if wh else 0.0
    w['whisper'] = round(c, 2)
    dur_w = w['fin'] - w['inicio']
    if w['p'] >= 0.5 and c >= 0.7 and dur_w < 2.5:
        w['confianza'] = 'alta'
    elif (w['p'] >= 0.3 or c >= 0.7) and dur_w < 3:
        w['confianza'] = 'media'
    else:
        w['confianza'] = 'baja'
    w['corregido_a_mano'] = False

# Respetar lo corregido a mano en un letra.json anterior (misma posición y misma palabra)
if os.path.exists(SALIDA):
    try:
        viejo = json.load(open(SALIDA, encoding='utf-8'))['palabras']
        for i, w in enumerate(palabras):
            if i < len(viejo) and viejo[i].get('corregido_a_mano') and normal(viejo[i]['palabra']) == normal(w['palabra']):
                palabras[i] = viejo[i]
    except Exception as e:
        print('aviso: no pude leer el letra.json anterior:', e)

json.dump({'nota': 'Generado por scripts/letra/alinear.py. Corregí a mano inicio/fin y poné corregido_a_mano: true. '
                   'Lo corregido a mano se respeta si volvés a alinear (se toma por posición de palabra).',
           'metodo': 'CTC forced alignment (MMS wav2vec2, ONNX) por línea anclada' if all(x is not None for x in anclas) else 'CTC forced alignment global',
           'lineas': [l['texto'] for l in lineas], 'palabras': palabras},
          open(SALIDA, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
from collections import Counter
print('ok', SALIDA, len(palabras), 'palabras', Counter(w['confianza'] for w in palabras))
