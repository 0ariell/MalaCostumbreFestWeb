#!/usr/bin/env python3
"""Borrador automático de la letra con Whisper (faster-whisper, CPU), SIN usar la letra: sirve de control independiente.

Uso: python3 scripts/letra/borrador.py [modelo]   (modelo por defecto: small)
Sale: timeline/letra.borrador.json (gitignored) con palabras, tiempos y probabilidad.
Ojo: faster-whisper falla si le pasás la ruta del mp3; acá se le pasa el audio ya cargado a 16 kHz.
"""
import json, os, sys
import librosa
from faster_whisper import WhisperModel

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
AUDIO = os.path.join(RAIZ, 'public', 'audio', 'malas-costumbres.mp3')
SALIDA = os.path.join(RAIZ, 'timeline', 'letra.borrador.json')
nombre = sys.argv[1] if len(sys.argv) > 1 else 'small'

wav, _ = librosa.load(AUDIO, sr=16000, mono=True)
m = WhisperModel(nombre, device='cpu', compute_type='int8', cpu_threads=4)
segs, info = m.transcribe(wav, language='es', word_timestamps=True, vad_filter=False, beam_size=5,
                          condition_on_previous_text=False)
palabras, segmentos = [], []
for s in segs:
    segmentos.append({'inicio': round(s.start, 2), 'fin': round(s.end, 2), 'texto': s.text.strip(),
                      'no_voz': round(s.no_speech_prob, 3), 'logprob': round(s.avg_logprob, 3)})
    for w in s.words or []:
        conf = 'alta' if w.probability >= 0.8 else ('media' if w.probability >= 0.5 else 'baja')
        palabras.append({'palabra': w.word.strip(), 'inicio': round(w.start, 3), 'fin': round(w.end, 3),
                         'p': round(w.probability, 3), 'confianza': conf})
json.dump({'modelo': f'faster-whisper {nombre} int8 (CPU)', 'nota': 'Borrador automático: impreciso con el español del reggaetón. '
           'No usar como letra; sirve para ubicar en el tiempo y como control.', 'segmentos': segmentos, 'palabras': palabras},
          open(SALIDA, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('ok', SALIDA, len(palabras), 'palabras')
