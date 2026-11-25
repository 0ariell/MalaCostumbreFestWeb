#!/usr/bin/env python3
"""Análisis del audio de "Pegadito a la pared" para sincronizar los visuales.

Uso:  python3 scripts/audio/analizar.py
Lee:  public/audio/malas-costumbres.mp3 (gitignored) y, si existen, timeline/letra.json / letra.borrador.json (para la voz).
Sale: timeline/audio.json (datos para el video) — después correr scripts/audio/informe.py para AUDIO.md.

Todo sale del archivo real. Nada de tiempos inventados: las etiquetas de sección (verso/estribillo) se ubican con la
letra alineada y se ajustan al compás; los cortes automáticos (novedad) quedan al lado para comparar.
"""
import json, os
import numpy as np
import librosa
import scipy.signal as sig
from scipy.ndimage import gaussian_filter1d, uniform_filter1d

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(RAIZ, 'public', 'audio', 'malas-costumbres.mp3')
OUT = os.path.join(RAIZ, 'timeline', 'audio.json')

SR, HOP = 22050, 110          # 5 ms por cuadro de análisis
DT = HOP / SR
y, _ = librosa.load(SRC, sr=SR, mono=True)
DUR = len(y) / SR

def F(t):
    t = float(t)
    return {'s': round(t, 3), 'f60': int(round(t * 60)), 'f30': int(round(t * 30))}

S = np.abs(librosa.stft(y, n_fft=2048, hop_length=HOP)).astype(np.float32)
fr = librosa.fft_frequencies(sr=SR, n_fft=2048)
N = S.shape[1]
t = np.arange(N) * DT
def banda(lo, hi): return S[(fr >= lo) & (fr < hi)].sum(0)
def flux(lo, hi):
    b = np.log1p(100 * S[(fr >= lo) & (fr < hi)])
    return np.maximum(0, np.diff(b, axis=1, prepend=b[:, :1])).sum(0)
graves, sub, medios, agudos = banda(20, 150), banda(20, 60), banda(150, 2000), banda(6000, 11025)
f_low, f_mid, f_full = flux(30, 130), flux(1500, 6000), flux(30, 11025)
rms = librosa.feature.rms(S=S, frame_length=2048)[0]
db = librosa.amplitude_to_db(rms, ref=np.max)
gdb = librosa.amplitude_to_db(graves + 1e-6, ref=graves.max())
i_ = lambda s: int(round(s / DT))

# ---------- 1. Límite intro / canción ----------
# Entrada de graves: primer instante después de 8 s con graves > -30 dB sostenidos 1 s
k0 = next(i for i in range(i_(8), N - i_(1)) if gdb[i] > -30 and np.median(gdb[i:i + i_(1)]) > -30)
# El drop exacto: el transitorio más fuerte (todas las bandas) cerca de esa subida
w = slice(k0 - i_(0.5), k0 + i_(0.3))
t_drop = t[w.start + int(np.argmax(f_full[w]))]
# Fin de la voz de la intro: último instante con nivel > -35 dB antes de 11,8 s (suavizado 50 ms)
dbs = uniform_filter1d(db, 10)
t_fin_voz = t[np.where(dbs[:i_(11.8)] > -35)[0][-1]]
# Casi-silencio: tramos > 150 ms con nivel < -40 dB entre el fin de la voz y el drop
q = dbs < -40
sil, i = [], i_(t_fin_voz)
while i < i_(t_drop):
    if q[i]:
        j = i
        while j < i_(t_drop) and q[j]: j += 1
        if (j - i) * DT > 0.15: sil.append((t[i], t[j]))
        i = j
    else: i += 1
# Golpe seco: graves más fuertes entre el fin de la voz y 0,4 s antes del drop
w = slice(i_(t_fin_voz), i_(t_drop - 0.4))
t_golpe = t[w.start + int(np.argmax(f_low[w] + 0.3 * f_full[w] / f_full[w].max() * f_low[w].max()))]

# ---------- 2. Tempo (plegado de fase: busca el período que mejor "apila" los golpes) ----------
m = t > t_drop - 0.1
def nitidez(env, P, bins=200):
    ph = ((t[m] % P) / P * bins).astype(int)
    h = gaussian_filter1d(np.bincount(ph, weights=env[m], minlength=bins), 2, mode='wrap')
    return h.max() / h.mean()
bpms = np.arange(95, 120, 0.005)
sc = np.array([nitidez(f_full, 60 / b) for b in bpms])
BPM = float(bpms[np.argmax(sc)])
BPM = round(BPM * 4) / 4 if abs(BPM * 4 - round(BPM * 4)) < 0.02 else BPM  # 108,00 exacto si cae ahí
P = 60 / BPM
cand = {'mitad': {'bpm': BPM / 2, 'nitidez': round(nitidez(f_full, 2 * P), 3)},
        'elegido': {'bpm': BPM, 'nitidez': round(nitidez(f_full, P), 3)},
        'doble': {'bpm': BPM * 2, 'nitidez': round(nitidez(f_full, P / 2), 3)}}
# Deriva: patrón de 16 semicorcheas por ventana de 30 s vs. patrón global, mejor corrimiento (ms)
def patron(a, b, env, res=64):
    mm = (t >= a) & (t < b)
    rel = ((t[mm] - t_drop) % (4 * P)) / (4 * P) * res
    return np.bincount(rel.astype(int) % res, weights=env[mm], minlength=res)
glob = patron(t_drop, DUR, f_full)
deriva = []
for a in np.arange(t_drop, DUR - 20, 30):
    h = patron(a, a + 30, f_full)
    cc = [np.dot(np.roll(h, s), glob) for s in range(-6, 7)]
    deriva.append({'desde_s': round(float(a), 1), 'corrimiento_ms': round((int(np.argmax(cc)) - 6) * 4 * P / 64 * 1000, 1)})
pat16 = {k: (lambda h: [round(float(x), 2) for x in h / h.max()])(patron(t_drop, DUR, e, 16))
         for k, e in [('graves_kick', f_low), ('medios_snare', f_mid), ('total', f_full)]}

beats = np.arange(t_drop, DUR, P)
beats_antes = np.arange(t_drop - P, 0, -P)[::-1]

# ---------- 3. Golpes ----------
def picos(env, pct, dist):
    e = uniform_filter1d(env, 2)
    thr = np.percentile(e[m], pct)
    p, _ = sig.find_peaks(e, height=thr, distance=i_(dist))
    mx = np.percentile(e[p], 98) if len(p) else 1
    out = []
    for k in p:
        semi = (t[k] - t_drop) / (P / 4)
        out.append({'t': round(float(t[k]), 3), 'f': round(float(min(1, e[k] / mx)), 3),
                    'semi': int(round(semi)) if t[k] >= t_drop - 0.05 else None})
    return out
kicks = picos(f_low, 88, 0.12)
snares = picos(f_mid, 90, 0.1)
transitorios = picos(f_full, 85, 0.08)

# ---------- 4. Curvas (30 por segundo) ----------
ts = np.arange(0, DUR, 1 / 30)
def curva(env, suav):
    e = uniform_filter1d(np.asarray(env, float), suav)
    e = e[np.clip((ts / DT).astype(int), 0, N - 1)]
    return [round(float(x), 3) for x in np.clip(e / np.percentile(e, 99.5), 0, 1.2)]
curvas = {'paso_s': round(1 / 30, 6), 'energia': curva(rms, 20), 'graves': curva(graves, 8), 'sub': curva(sub, 8),
          'medios': curva(medios, 8), 'agudos': curva(agudos, 8), 'golpes': curva(f_full, 3)}

# ---------- 5. Voz ----------
voz, fuente_voz = [], None
for nombre in ('letra.json', 'letra.borrador.json'):
    p = os.path.join(RAIZ, 'timeline', nombre)
    if os.path.exists(p):
        ws = sorted(json.load(open(p, encoding='utf-8'))['palabras'], key=lambda w: w['inicio'])
        fuente_voz = nombre
        for w_ in ws:
            if w_.get('confianza') == 'baja' and nombre == 'letra.borrador.json': continue
            if voz and w_['inicio'] - voz[-1][1] < 0.7: voz[-1][1] = max(voz[-1][1], w_['fin'])
            else: voz.append([w_['inicio'], w_['fin']])
        break
voz = [{'inicio': F(a), 'fin': F(b)} for a, b in voz if b - a > 0.2]

# ---------- 6. Secciones ----------
# 6a. Automático: novedad de Foote sobre rasgos por beat (timbre + armonía + graves + energía), cortes al compás.
bf = librosa.time_to_frames(beats, sr=SR, hop_length=HOP)
mf = librosa.feature.mfcc(S=librosa.power_to_db(librosa.feature.melspectrogram(S=S ** 2, sr=SR)), n_mfcc=13)
ch = librosa.feature.chroma_stft(S=S ** 2, sr=SR)
Fe = np.vstack([mf / (mf.std(1, keepdims=True) + 1e-9), ch, np.log1p(graves / np.median(graves))[None], np.log1p(rms / np.median(rms))[None]])
Fs = librosa.util.sync(Fe, bf, aggregate=np.median)
C = np.corrcoef(Fs.T)
def foote(Sm, L):
    g = sig.windows.gaussian(2 * L, L / 2)
    K = np.outer(g, g) * np.block([[np.ones((L, L)), -np.ones((L, L))], [-np.ones((L, L)), np.ones((L, L))]])
    Pd = np.pad(Sm, L, mode='edge')
    return np.array([np.sum(Pd[i:i + 2 * L, i:i + 2 * L] * K) for i in range(Sm.shape[0])])
nov = foote(C, 8); nov = (nov - nov.min()) / np.ptp(nov)
pk, pr = sig.find_peaks(nov, distance=12, prominence=0.05)
cortes = sorted({int(round(p / 4)) for p in pk})
cortes_auto = [{'compas': c, 't': F(t_drop + c * 4 * P), 'fuerza': round(float(nov[min(len(nov) - 1, c * 4)]), 3)} for c in cortes]

# 6b. Etiquetadas: el arranque de cada bloque de letra (de letra.json) ajustado al compás más cercano.
#     (bloque, tipo, intensidad 1-5, ancla aproximada en s = primera palabra del bloque según la alineación)
ETIQ = [
    ('gancho_oscuro', 'gancho/entrada ("esto está súper oscuro")', 4, t_drop),
    ('presentacion', 'presentación (tag de los artistas + primer "no se ve")', 3, 22.0),
    ('pre_estribillo_1', 'pre-estribillo "no se ve"', 3, 32.2),
    ('estribillo_1', 'estribillo "pegaito a la pared"', 5, 37.4),
    ('verso_1', 'verso 1 (Tego)', 4, 50.2),
    ('estribillo_1b', 'estribillo (final del verso 1)', 5, 70.0),
    ('verso_2', 'verso 2 (Plan B)', 4, 80.8),
    ('puente_1', 'puente "no se ve" (baja)', 2, 127.9),
    ('estribillo_2', 'estribillo "pegaito a la pared"', 5, 150.0),
    ('verso_3', 'verso 3', 4, 161.4),
    ('puente_2', 'puente "no se ve" (baja)', 2, 196.0),
    ('estribillo_3', 'estribillo "pegaito a la pared"', 5, 218.1),
    ('break_asi', 'break "así así así"', 3, 230.3),
    ('estribillo_4', 'estribillo final', 5, 235.9),
    ('outro', 'outro instrumental', 3, 247.5),
]
def al_compas(s):
    c = round((s - t_drop) / (4 * P))
    return c, t_drop + c * 4 * P
secs = [{'id': 'intro', 'tipo': 'intro hablada', 'intensidad': 2, 'inicio': F(0), 'fin': F(t_fin_voz)},
        {'id': 'tension', 'tipo': 'casi silencio + golpe seco', 'intensidad': 1, 'inicio': F(t_fin_voz), 'fin': F(t_drop)}]
lims = []
for (sid, tipo, inten, ancla) in ETIQ:
    # la primera palabra suele caer un poco antes del compás (anacrusa): se redondea al compás más cercano
    c, tc = al_compas(ancla + 0.25)
    lims.append((sid, tipo, inten, c, tc, ancla))
for k, (sid, tipo, inten, c, tc, ancla) in enumerate(lims):
    fin = lims[k + 1][4] if k + 1 < len(lims) else DUR
    cerca = min(cortes, key=lambda x: abs(x - c)) if cortes else None
    a_, b_ = i_(tc), i_(fin)
    secs.append({'id': sid, 'tipo': tipo, 'intensidad': inten, 'inicio': F(tc), 'fin': F(fin), 'compases': [c, round((fin - t_drop) / (4 * P))],
                 'ancla_letra_s': round(ancla, 2), 'corte_auto_mas_cercano_compas': cerca,
                 'energia': round(float(rms[a_:b_].mean() / np.percentile(rms[m], 90)), 3),
                 'graves': round(float(graves[a_:b_].mean() / np.percentile(graves[m], 90)), 3)})

json.dump({
    'fuente': os.path.basename(SRC), 'duracion': F(DUR),
    'bpm': BPM, 'periodo_beat_s': round(P, 6), 'compas_s': round(4 * P, 6), 'tempo_candidatos': cand,
    'deriva_por_ventana': deriva,
    'limite': {'fin_voz_intro': F(t_fin_voz), 'casi_silencio': [{'inicio': F(a), 'fin': F(b)} for a, b in sil],
               'golpe_seco': F(t_golpe), 'drop': F(t_drop),
               'nota': 'El drop es el beat 0 y el compás 0 de la grilla (primer tiempo fuerte del tema).'},
    'grilla': {'beat0_s': round(float(t_drop), 4), 'beats': [round(float(x), 4) for x in beats],
               'beats_antes_del_drop': [round(float(x), 4) for x in beats_antes]},
    'patron_16_semicorcheas': pat16,
    'kicks': kicks, 'snares': snares, 'transitorios': transitorios,
    'curvas': curvas, 'voz': voz, 'voz_fuente': fuente_voz,
    'novedad_por_beat': [round(float(x), 3) for x in nov], 'cortes_auto': cortes_auto,
    'secciones': secs,
}, open(OUT, 'w'), ensure_ascii=False, default=float)
print('ok', OUT, 'BPM', BPM, 'drop', round(t_drop, 3), 'golpe', round(t_golpe, 3), 'fin voz', round(t_fin_voz, 3), 'sil', sil)
print('cand', cand); print('deriva', deriva); print('pat', pat16)
print('cortes auto (compás):', cortes)
for s in secs: print(s['id'], s['inicio']['s'], s['fin']['s'], s.get('compases'), s.get('corte_auto_mas_cercano_compas'), s.get('energia'))
print(len(kicks), len(snares), len(transitorios), len(voz))
