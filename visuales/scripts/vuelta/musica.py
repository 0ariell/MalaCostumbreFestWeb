"""Banda de sonido de "No te des vuelta": tema propio (96 por minuto, La menor), ambientes, efectos, voces y mezcla.
Uso: python musica.py <carpeta de voces> <salida.wav>. Todo sintetizado acá; las voces y el coro salen de voces.py."""
import sys, os, wave, json, numpy as np
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from guion import TOMAS, FPS, CIERRE, inicio
AU, OUT = sys.argv[1:3]; SR = 48000; INI = inicio(); FIN = INI['FIN'] + CIERRE; N = int((FIN / FPS + 1.0) * SR); B = 60 / 96; r = np.random.default_rng(1)
seg = lambda t, x=0.: INI[t] / FPS + x
def fil(x, tipo, f, o=2): return sosfilt(butter(o, f, tipo, fs=SR, output='sos'), x, axis=0)
def pista(): return np.zeros((N, 2), np.float32)
def pon(p, t, s, g=1., pan=0.):
    i = int(t * SR); s = np.asarray(s)
    if s.ndim == 1: s = np.stack([s * np.sqrt(.5 - pan / 2), s * np.sqrt(.5 + pan / 2)], 1) * 1.414
    if i < 0: s = s[-i:]; i = 0
    s = s[:max(0, N - i)]; p[i:i + len(s)] += (s * g).astype(np.float32)
T = lambda d: np.arange(int(d * SR)) / SR
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
def adsr(d, a=.005, c=.1, s=.6, f=.08): t = T(d + f); return np.minimum(1, t / a) * (s + (1 - s) * np.exp(-t / c)) * np.where(t > d, np.maximum(0, 1 - (t - d) / f), 1)
# ── instrumentos
def bombo(): t = T(.42); return np.tanh(2.2 * np.sin(2 * np.pi * (47 * t + (135 / 32) * (1 - np.exp(-t * 32)))) * np.exp(-t * 8.5)) * .9 + fil(r.normal(0, 1, len(t)), 'high', 3000) * np.exp(-t * 400) * .25
def caja_(): t = T(.3); return fil(r.normal(0, 1, len(t)), 'band', (1100, 7800)) * np.exp(-t * 21) * .85 + np.sin(2 * np.pi * (188 * t + 1.6 * (1 - np.exp(-t * 60)))) * np.exp(-t * 26) * .75
def palma():
    t = T(.3); x = fil(r.normal(0, 1, len(t)), 'band', (900, 5200)); e = sum(np.where(t > d, np.exp(-(t - d) * k), 0) for d, k in ((0, 180), (.011, 180), (.023, 180), (.034, 22))); return x * e * .8
def hat(d=.045, k=70): t = T(d * 3); return fil(r.normal(0, 1, len(t)), 'high', 8200, 4) * np.exp(-t * k) * .5
def shaker(): t = T(.09); return fil(r.normal(0, 1, len(t)), 'band', (5200, 11000)) * np.sin(np.pi * np.minimum(1, t / .08)) ** 2 * .45
def conga(f, k=14): t = T(.35); return np.sin(2 * np.pi * (f * t + .9 * (1 - np.exp(-t * 50)))) * np.exp(-t * k) * .7 + fil(r.normal(0, 1, len(t)), 'band', (700, 2600)) * np.exp(-t * 130) * .4
def plato(d=2.4): t = T(d); return fil(r.normal(0, 1, (len(t), 2)), 'high', 3800) * (np.exp(-t * 2.2) * .5)[:, None]
def bajo(n, d): t = T(d + .06); f = hz(n); x = np.sin(2 * np.pi * f * t + 1.1 * np.sin(2 * np.pi * f * t) * np.exp(-t * 7)) + .35 * fil(np.sign(np.sin(2 * np.pi * f * t)), 'low', 520); return np.tanh(1.5 * x) * adsr(d, .004, .25, .7, .06) * .62
def marimba(n, d=.5): t = T(1.1); f = hz(n); return (np.sin(2 * np.pi * f * t + 2.2 * np.sin(2 * np.pi * f * 3.99 * t) * np.exp(-t * 26)) * np.exp(-t * 6.5) + .28 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 11)) * np.minimum(1, t / .002) * .5
def sierra(f, t, ph): x = (f * t + ph) % 1; return 2 * x - 1
def acorde(ns, d, corte=2600):
    t = T(d + .25); o = np.zeros((len(t), 2))
    for n in ns:
        for k in range(5): de = (k - 2) * .055; pan = (k - 2) / 2.4; s = sierra(hz(n + de), t, r.random()); o += np.stack([s * (1 - pan), s * (1 + pan)], 1)
    return fil(fil(o, 'low', corte), 'high', 180) * adsr(d, .012, .5, .75, .25)[:len(t), None] * .035
def canto(n, d, voc=(780, 1250, 2700)):  # "voz" sintética con formantes y una caidita de tono
    t = T(d + .1); v = hz(n) * (1 - .05 * np.exp(-t * 26)) * (1 + .007 * np.sin(2 * np.pi * 5.6 * t) * np.minimum(1, t / .25)); ph = np.cumsum(v) / SR; o = 0
    for de in (-.006, .006, 0): x = (ph * (1 + de)) % 1; o = o + 2 * x - 1
    s = sum(fil(o, 'band', (f * .86, f * 1.16)) * g for f, g in zip(voc, (1., .62, .28))) + .12 * fil(o, 'low', 500); return s * adsr(d, .018, .2, .7, .1) * .55
def sala(p, d=1.5, cola=.35, g=.2, corte=6500):
    t = T(d); ir = r.normal(0, 1, (len(t), 2)) * np.exp(-t / cola)[:, None]; ir = fil(fil(ir, 'low', corte), 'high', 260); ir[:int(.012 * SR)] = 0; ir /= np.sqrt((ir ** 2).sum(0)); return p + g * np.stack([fftconvolve(p[:, i], ir[:, i])[:len(p)] for i in (0, 1)], 1).astype(np.float32)
def eco(p, t, fb=.42, g=.3, veces=4):
    o = p.copy(); d = int(t * SR); x = p[:, ::-1]
    for k in range(1, veces + 1): o[d * k:] += (x if k % 2 else p)[:-d * k] * g * fb ** (k - 1)
    return o
# ── el tema: vi, IV, I, V. Cada compás son 4 golpes.
AC = [(45, (57, 60, 64, 67)), (41, (57, 60, 65, 69)), (48, (55, 60, 64, 67)), (43, (55, 59, 62, 67))]
LEAD = [[(0, 76), (3, 76), (6, 74), (8, 72), (11, 69), (14, 72)], [(0, 74), (3, 72), (6, 69), (10, 72), (12, 74), (14, 76)], [(0, 79), (3, 79), (6, 76), (8, 74), (11, 72), (14, 74)], [(0, 74), (3, 71), (6, 74), (8, 79), (12, 78), (14, 74)]]
CANTO = [[(0, 81, 2), (3, 79, 2), (6, 76, 4)], [(4, 76, 1.6), (6, 77, 1.6), (8, 81, 3), (12, 79, 3)], [(0, 84, 2), (3, 83, 2), (6, 79, 4)], [(4, 79, 1.6), (6, 81, 1.6), (8, 83, 5)]]
def tema(t0, compases, desde=0, capas='bcdhplvk'):
    """b bombo, c caja, h platillos, d percusión, p bajo, l marimba, v canto, k acordes. Devuelve (batería, melodías)."""
    ba, me, de = pista(), pista(), []; q = B / 4; bm = bombo(); cj = caja_() + palma() * .7
    for c in range(compases):
        t = t0 + c * 4 * B; i = (c + desde) % 4; raiz, ns = AC[i]
        for s in range(16):
            x = t + s * q + (q * .10 if s % 2 else 0); u = r.uniform(.85, 1.1)
            if 'b' in capas and s % 4 == 0: pon(ba, t + s * q, bm, .95); de.append(t + s * q)
            if 'c' in capas and s in (3, 6, 11, 14): pon(ba, t + s * q, cj, .62 if s in (3, 11) else .50)
            if 'h' in capas:
                pon(ba, x, shaker(), .30 * u * (1.3 if s % 4 == 2 else .8), .4)
                if s % 4 == 2: pon(ba, x, hat(.10, 22), .32, -.25)
                elif s % 2 == 0: pon(ba, x, hat(), .30 * u, -.25)
            if 'd' in capas:
                for st, f, g, pa in ((2, 320, .34, .5), (5, 320, .26, .5), (7, 215, .42, .35), (10, 320, .32, .5), (13, 215, .40, .35), (15, 260, .3, .4)):
                    if s == st: pon(ba, x, conga(f), g, pa)
        if 'p' in capas:
            for s, d, o in ((0, 2.6, 0), (3, 2.4, 0), (6, 1.8, 0), (8, 2.6, 0), (11, 2.4, 12), (14, 1.7, 7)): pon(me, t + s * q, bajo(raiz - 12 + o, d * q), .60)
        if 'k' in capas:
            for s, d in ((0, 2.2), (3, 2.2), (6, 1.6), (8, 2.2), (11, 2.2), (14, 1.6)): pon(me, t + s * q, acorde(ns, d * q), .85)
        if 'l' in capas:
            for s, n in LEAD[i]: pon(me, t + s * q, marimba(n), .30, -.2); pon(me, t + s * q, marimba(n + 12), .10, .3)
        if 'v' in capas:
            for s, n, d in CANTO[i]: pon(me, t + s * q, canto(n - 12, d * q * .92), .30, .08)
    g = np.ones(N, np.float32); ti = T(.28)
    for x in de: i = int(x * SR); k = len(ti[:N - i]); g[i:i + k] = np.minimum(g[i:i + k], 1 - .62 * np.exp(-ti[:k] * 11))
    return ba, sala(eco(me, 3 * q, .4, .20, 3) * g[:, None], 1.6, .4, .22)
def recorte(p, a, b, f=.02):
    e = np.zeros(N, np.float32); i, j = int(a * SR), int(b * SR); e[i:j] = 1; k = int(f * SR); e[i:i + k] = np.linspace(0, 1, k); e[max(0, j - k):j] = np.linspace(1, 0, k); return p * e[:, None]
def rampa(ps): return np.interp(np.arange(N) / SR, [a for a, _ in ps], [b for _, b in ps]).astype(np.float32)[:, None]
# ── ruidos y efectos
def ruido(d, f, tipo='low', st=True): return fil(r.normal(0, 1, (int(d * SR), 2)), tipo, f)
def motor(d): t = T(d); w = 1 + .05 * np.sin(2 * np.pi * .4 * t); f = 43 * w; ph = np.cumsum(f) / SR; x = sum(np.sin(2 * np.pi * ph * k) / k for k in (1, 2, 3, 4.02)); return x[:, None] * .11 + ruido(d, 260) * .55 + ruido(d, (500, 1500), 'band') * .035
def whoosh(d=.5, a=500, b=5000): t = T(d); x = r.normal(0, 1, (len(t), 2)); k = (t / d)[:, None]; lo = fil(x, 'band', (a * .6, a * 1.6)); hi = fil(x, 'band', (b * .6, b * 1.4)); return (lo * (1 - k) + hi * k) * np.sin(np.pi * t / d)[:, None] ** 2 * .7
def golpe(): t = T(1.6); return np.tanh(1.8 * np.sin(2 * np.pi * (34 * t + 60 / 9 * (1 - np.exp(-t * 9)))) * np.exp(-t * 2.6)) * .9
def subida(d): t = T(d); k = t / d; x = r.normal(0, 1, (len(t), 2)); s = fil(x, 'high', 1500) * (k ** 2.2)[:, None] * .20; f = 220 * 2 ** (k * 2); return s + (np.sin(2 * np.pi * np.cumsum(f) / SR) * k ** 2 * .13)[:, None]
def abanicazo():
    t = T(.34); x = fil(r.normal(0, 1, len(t)), 'band', (1500, 9000)); e = np.zeros(len(t))
    for i in range(18): d = .006 * i ** .92; e += np.where(t > d, np.exp(-(t - d) * 260), 0) * (.35 + .04 * i)
    d = .115; return x * (e + np.where(t > d, np.exp(-(t - d) * 55), 0) * 1.8) * .5
def ding(): t = T(1.3); return sum(np.where(t > d, np.sin(2 * np.pi * f * (t - d)) * np.exp(-(t - d) * 6.5), 0) for d, f in ((0, 1568), (.11, 2093))) * .33
def bocina(d=.75): t = T(d); return np.tanh(1.4 * sum(sierra(f, t, .1) for f in (311, 392, 466))) * np.minimum(1, t / .02) * np.minimum(1, (d - t) / .06) * .30
def latido(): t = T(.5); return np.sin(2 * np.pi * (44 * t + 1.1 * (1 - np.exp(-t * 30)))) * np.exp(-t * 11) + np.where(t > .17, np.sin(2 * np.pi * 40 * (t - .17)) * np.exp(-(t - .17) * 13), 0) * .7
def pizz(n): t = T(.5); return (np.sin(2 * np.pi * hz(n) * t + 1.2 * np.sin(4 * np.pi * hz(n) * t) * np.exp(-t * 30))) * np.exp(-t * 11) * .5
def gentio(d): return fil(r.normal(0, 1, (int(d * SR), 2)), 'band', (350, 1900)) * (1 + .35 * np.sin(2 * np.pi * .7 * T(d)))[:, None] * .10
def grillos(d): t = T(d); return (np.sin(2 * np.pi * 4300 * t) * (np.sin(2 * np.pi * 17 * t) > .3) * (np.sin(2 * np.pi * .9 * t) > 0) * .012)
def bip(): t = T(.09); return np.sin(2 * np.pi * 1200 * t) * np.sin(np.pi * t / .09) * .3
def carga(n): return np.load(f'{AU}/{n}.npy') if n in ('hey', 'esa', 'grito', 'uh') else np.frombuffer(wave.open(f'{AU}/{n}.wav').readframes(-1), '<i2') / 32768.
sube = lambda x: resample_poly(x, 2, 1, axis=0)
if __name__ == '__main__':
    mus, amb, fx, vo = pista(), pista(), pista(), pista()
    # bus de mañana
    fA = seg('B1'); g3 = seg('A3'); fin = seg('FIN'); corte = seg('A8', 3.55)
    for a, b in ((0, fA), (g3, corte)):
        pon(amb, a, motor(b - a), .62)
        for k in range(int((b - a) / .9)): pon(amb, a + .5 + k * .9 + r.uniform(0, .4), fil(r.normal(0, 1, 2400), 'band', (90, 420)) * np.hanning(2400), .5)
    def tension(a, b, notas, paso=B):  # pizzicato en puntas de pie
        for k, x in enumerate(np.arange(a, b, paso)): n = notas[k % len(notas)]; n and pon(mus, x, pizz(n), .52, .25 * (-1) ** k)
    pon(fx, .0, golpe(), .5); pon(fx, .02, whoosh(.45, 3000, 400), .5)
    tension(.55, seg('A2', 2.7), (57, 0, 60, 0, 59, 0, 56, 0), B / 2)
    pon(fx, seg('A2', 2.86), golpe(), .75); pon(mus, seg('A2', 2.86), acorde((45, 52, 56, 59), .8, 1500), 2.2); pon(fx, fA - .42, whoosh(.55), .9)
    # vereda
    pon(amb, fA, ruido(TOMAS['B1']['dura'] / FPS, (200, 900), 'band') * .05); pon(amb, fA, grillos(TOMAS['B1']['dura'] / FPS), 1., -.4)
    t = T(3.4); e = np.exp(-((t - 1.55) / .75) ** 2)[:, None]; pon(fx, seg('B1', .35), (motor(3.4) * 1.6 + ruido(3.4, (300, 2400), 'band') * .25) * e, .9)
    for d, g in ((1.98, .55), (2.22, .5)): pon(fx, seg('B1', d), sala(np.stack([bocina(.16)] * 2, 1).astype(np.float32), .9, .3, .3) if 0 else bocina(.16), g, .35); pon(fx, seg('B1', d + .10), fil(bocina(.16), 'band', (500, 2600)), g * .55, -.6)
    # bus de ida: el tema suena en el parlante del bus y crece hasta la fiesta
    c0, d0 = seg('C1'), seg('D1'); ba, me = tema(d0 - 4 * 4 * B, 4, 0, 'bchlpk'); x = recorte(ba * .8 + me, c0, d0 - .02, .05); lej = fil(fil(x, 'low', 1500), 'high', 170)
    k = rampa([(c0, 0), (d0 - 3.2, .12), (d0 - .5, .9), (d0, 1)]); mus += lej * (1 - k) * .62 + x * k * .55; pon(amb, c0, motor(d0 - c0), .4); pon(fx, d0 - 2.4, subida(2.4), .8); pon(fx, seg('C1', 6.66), abanicazo(), 1.1, .1)
    # fiesta
    ba, me = tema(d0, 10, 0); lleno = ba + me; a, b, c, d, e_ = (seg(k) for k in ('D3', 'D4', 'D5', 'D6', 'A3')); sordo = fil(fil(lleno, 'low', 620), 'high', 60); fi = seg('D6', 2.0)
    pasa = rampa([(d0, 1), (a - .04, 1), (a + .10, 0), (c - .10, 0), (c, 1), (d + .55, 1), (d + 1.15, .0), (e_, .0)]); vol = rampa([(d0, 1), (a, 1), (a + .1, .80), (b, .72), (c - .05, .72), (c, 1.0), (d + 1.1, .8), (fi, .75), (fi + .9, .22), (e_ - .35, .0)]); mus += recorte(lleno * pasa + sordo * (1 - pasa) * 1.1, d0, e_, .004) * vol * .74
    pon(fx, d0, golpe(), .8); pon(fx, d0, plato(), .55); pon(fx, c, plato(), .5); pon(amb, d0, gentio(e_ - d0) * 1.0, .75)
    hey, esa, uh, gr = (sube(carga(n)) for n in ('hey', 'esa', 'uh', 'grito')); pon(fx, d0 + .02, uh, .42)
    for k in (3, 7): pon(fx, d0 + k * B, hey, .40)
    for k in (0, 1, 2, 3, 4): pon(fx, c + k * B, esa, .50)
    pon(fx, seg('D2', 1.6), whoosh(.7, 400, 2500), .35); pon(fx, seg('D4', 2.0), ding(), .95, .45); pon(fx, seg('D6', .55), whoosh(.3), .5); pon(fx, fi, golpe(), .9); [pon(fx, fi + .25 + k * .62, latido(), .9) for k in range(4)]
    # bus de vuelta
    pon(fx, g3 - .05, whoosh(.3, 2500, 400), .6); tension(seg('A3', 1.9), seg('A3', 3.2), (57, 60, 59, 56), B / 2); [pon(fx, seg('A4', .15 + k * .62), latido(), .55 + .1 * k) for k in range(5)]
    t = T(2.6); pon(mus, seg('A4', 1.0), np.sin(2 * np.pi * np.cumsum(hz(57) * (1 + .02 * t)) / SR) * (t / 2.6) ** 2 * .10 + 0); pon(fx, seg('A5'), golpe(), .7); pon(mus, seg('A5'), acorde((45, 52, 57, 60, 63), .9, 1900), 2.0); pon(fx, seg('A5', .74), pizz(76), .5); pon(fx, seg('A6'), whoosh(.25), .4); pon(fx, seg('A7', .28), abanicazo(), 1.3); tension(seg('A7', .7), seg('A7', 2.9), (45, 0, 52, 0), B / 2); pon(fx, seg('A8', .35), pizz(72), .5); pon(fx, seg('A8', .5), pizz(76), .5)
    pon(fx, seg('A8', 2.5), whoosh(.2), .5); pon(fx, seg('A8', 2.60), gr, .85); pon(fx, seg('A8', 2.60), acorde((60, 63, 66, 69), .9, 4000), 1.6)
    for p in (mus, amb, fx): p *= recorte(np.ones((N, 2), np.float32), 0, corte, .006)
    # cierre
    ba, me = tema(fin, 2, 0); mus += recorte(ba + me, fin, fin + 7 * B, .01) * .74 * rampa([(fin, 1), (fin + 5 * B, 1), (fin + 5.3 * B, .16), (N / SR, .16)]); pon(mus, fin + 8 * B, sala(np.stack([marimba(69) + marimba(76)] * 2, 1).astype(np.float32), 1.2, .4, .4), .2); pon(fx, fin, golpe(), .8); pon(fx, fin, plato(), .5); pon(fx, fin + 3 * B, hey, .35)
    # voces: al frente, con el lugar donde están
    pan = dict(cami=-.18, nico=.18, monica=0, roberto=0); tab = json.load(open(f'{AU}/voces.json'))
    for tm, v in TOMAS.items():
        for n, x in v['voces']:
            s = sube(carga(n)); s = fil(s, 'high', 95); s = np.tanh(s * 2.1) / np.tanh(2.1); s = s / np.sqrt((s[np.abs(s) > .05] ** 2).mean()) * .20; tel = n in ('m1', 'm2', 'm3')
            if tel: s = np.tanh(fil(fil(s, 'high', 480, 3), 'low', 3300, 3) * 2.4) * .42; pon(fx, seg(tm, x - .16), fil(r.normal(0, 1, int((len(s) / SR + .3) * SR)), 'band', (800, 3000)) * .006)
            p = 0 if tel else pan[tab[n]['quien']] * (0 if tm in ('A2', 'A5', 'A6', 'B1') else 1); pon(vo, seg(tm, x), s, 1.0 if n[0] != 'n' or tm[0] != 'A' else 1.05, p)
    pon(fx, seg('B1', 4.05), bip(), .5); s = sube(carga('n5')); pon(vo, fin + 5.45 * B, s / np.abs(s).max(), .50)
    vo = sala(vo, .5, .09, .13, 5000); env = np.abs(vo).max(1); h = int(.05 * SR); env = np.convolve(env, np.ones(h) / h, 'same')[::480]; duck = np.zeros(len(env)); y = 0.
    for i, q_ in enumerate(np.minimum(1, env / .05)): y = max(q_, y * .965); duck[i] = y
    duck = np.interp(np.arange(N), np.arange(len(duck)) * 480, np.convolve(duck, np.ones(5) / 5, 'same'))[:, None]
    mus = mus + fil(mus, 'high', 3500) * .75  # más aire arriba
    m = sala(mus, .8, .2, .05) * (1 - .58 * duck) + amb * (1 - .35 * duck) + sala(fx, 1.0, .25, .14) * (1 - .3 * duck) + vo * 1.5
    m = fil(m, 'high', 28); env = np.sqrt(np.convolve((m ** 2).mean(1), np.ones(4800) / 4800, 'same')); m = m * np.clip((.17 / np.maximum(env, .02)) ** .35, .7, 1.6)[:, None]; m = np.tanh(m * 1.25) * .93; m *= rampa([(0, 1), (N / SR - .5, 1), (N / SR, 0)])
    i = int(corte * SR); j = int(fin * SR); m[i:j] *= .02; m *= .79  # cerca de -14 LUFS, lo que usan las redes
    with wave.open(OUT, 'wb') as W: W.setnchannels(2); W.setsampwidth(2); W.setframerate(SR); W.writeframes((np.clip(m, -1, 1) * 32700).astype('<i2').tobytes())
    print('segundos', N / SR, 'pico', np.abs(m).max(), 'rms por toma', {k: round(float(np.sqrt((m[int(seg(k) * SR):int(seg(k) * SR) + 2 * SR] ** 2).mean())), 3) for k in INI})
