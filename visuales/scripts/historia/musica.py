"""Música y efectos originales de la historia "Me voy a dormir" (sin samples de nadie).
Uso: python3 scripts/historia/musica.py   →  public/audio/historia-dormir.wav
100 BPM a 30 fps: un golpe = 18 cuadros, un compás = 72 cuadros. Los tiempos son los de src/historia/tiempos.ts."""
import numpy as np, wave
SR = 44100; FPS = 30; TOTAL = 936 / FPS
N = int((TOTAL) * SR); rng = np.random.default_rng(16)
L = np.zeros(N); R = np.zeros(N)
s = lambda f: int(f / FPS * SR)
def poner(x, cuadro, vol=1, pan=0.0):
    i = s(cuadro)
    if i >= N: return
    x = x[: N - i]
    L[i:i+len(x)] += x * vol * min(1, 1 - pan); R[i:i+len(x)] += x * vol * min(1, 1 + pan)
T = lambda d: np.arange(int(d * SR)) / SR
def filtro(x, lo=None, hi=None):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); g = np.ones_like(f)
    if hi: g /= np.sqrt(1 + (f / hi) ** 8)
    if lo: g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1)) ** 8)
    return np.fft.irfft(X * g, len(x))
def ruido(d, lo=None, hi=None): return filtro(rng.standard_normal(int(d * SR)), lo, hi)
# ── batería
t = T(.34); bombo = np.sin(2*np.pi*(48*t + 95/30*(1-np.exp(-t*30)))) * np.exp(-t*9) + .25*np.exp(-t*300)
t = T(.2); caja = ruido(.2, 900, 9000)*np.exp(-t*26)*.7 + np.sin(2*np.pi*205*t)*np.exp(-t*30)*.6
t = T(.05); hat = ruido(.05, 7000)*np.exp(-t*90)
t = T(.12); palma = ruido(.12, 1100, 5000)*(np.exp(-t*40)+.7*np.exp(-np.abs(t-.018)*260))
def nota(m): return 440 * 2 ** ((m - 69) / 12)
def bajo(m, d):
    t = T(d); f = nota(m); x = np.sin(2*np.pi*f*t) + .35*np.sin(4*np.pi*f*t) + .12*np.sin(6*np.pi*f*t)
    return np.tanh(1.6*x) * np.minimum(1, t*200) * np.exp(-t*2.2) * np.minimum(1, (d-t)*60)
def pluck(m, d=.5):
    t = T(d); f = nota(m); x = sum(np.sin(2*np.pi*f*k*t)*np.exp(-t*(5+3*k))/k for k in (1, 2, 3, 4, 5))
    return x * np.minimum(1, t*600)
def colchon(ms, d):
    t = T(d); x = sum(np.sin(2*np.pi*nota(m)*(1+dv)*t + dv*900) for m in ms for dv in (-.003, 0, .003))
    return x/len(ms) * np.minimum(1, t*4) * np.minimum(1, (d-t)*6)
D = 4.5 # cuadros por semicorchea
RAICES = [45, 41, 48, 43]; ACORDES = [(57, 60, 64), (57, 60, 65), (55, 60, 64), (55, 59, 62)]
MEL = [(0, 76), (3, 72), (6, 74), (8, 76), (11, 72), (14, 69)]
def compas(c0, n, bat=1., bas=1., mel=0., pal=1., desde=0, pad=.0):
    r = RAICES[n % 4]; ac = ACORDES[n % 4]
    for k in range(16):
        c = c0 + k * D
        if k < desde: continue
        if k % 4 == 0: poner(bombo, c, .95*bat)
        if k in (3, 6, 11, 14): poner(caja, c, .5*bat)
        if k in (6, 14): poner(palma, c, .35*bat)
        if k % 2 == 0: poner(hat, c, .13*bat, .3 if k % 4 else -.3)
        if k in (0, 3, 6, 8, 11, 14): poner(bajo(r - 12 if k not in (6, 14) else r, .3), c, .42*bas)
        if k in (3, 6, 11, 14) and pal:
            for m in ac: poner(pluck(m, .35), c, .09*pal, .4)
    if mel:
        for k, m in MEL:
            m2 = m + (0, -3, 0, -2)[n % 4] if k in (0, 8) else m
            for eco, v in ((0, 1), (3, .35), (6, .15)):
                if k >= desde: poner(pluck(m2), c0 + (k+eco)*D, .2*mel*v, -.25 if eco % 2 else .25)
    if pad: poner(colchon(ac, 72/FPS), c0, .1*pad)
def tramo(desde, hasta, hi, vol):
    """Tapa la música en un tramo (como oída desde otra pieza)."""
    a, b = s(desde), s(hasta)
    for C in (L, R): C[a:b] = filtro(C[a:b], None, hi) * vol
# ── música por escena
for n, c in enumerate((0, 72)): compas(c, n, .5, .5, 0, 0)
tramo(0, 144, 190, .55)
compas(144, 3, 1, 1, .8, 1, desde=4)
for n, c in enumerate((216, 288)): compas(c, n, 1, 1, .7)
for n, c in enumerate((360, 432)): compas(c, n + 2, 1.05, 1.05, 1)
for n, c in enumerate((504, 576)): compas(c, n, .9, .9, .6)
tramo(504, 648, 420, .6)
compas(720, 2, 1.1, 1.1, 1)
for n, c in enumerate((792, 864)): compas(c, n, 1, 1, 1, pad=1)
# ── efectos
def pop(f0, f1, d=.13):
    t = T(d); return np.sin(2*np.pi*(f0*t + (f1-f0)*t*t/(2*d))) * np.exp(-t*22)
enviar, recibir = pop(500, 1100), np.concatenate([pop(880, 900, .09), pop(1180, 1200, .16)])
def soplido(d, sube=True):
    x = ruido(d, 300, 6000); t = np.linspace(0, 1, len(x)); return x * (t**2.2 if sube else (1-t)**2)
def vibra(d=.45):
    t = T(d); return np.sign(np.sin(2*np.pi*165*t))*.3*(np.sin(2*np.pi*24*t) > -.2)*np.minimum(1, (d-t)*30)
def tecla():
    t = T(.03); return ruido(.03, 1500, 6000)*np.exp(-t*160)
t = T(144/FPS); grillo = np.sin(2*np.pi*4300*t)*(np.sin(2*np.pi*28*t) > .2)*((t % .9) < .32)
poner(grillo, 0, .018, -.5)
for c in range(20, 40, 3): poner(tecla(), c, .3)
poner(enviar, 42, .4); poner(recibir, 90, .3)
t = T(18/FPS); poner(np.sin(2*np.pi*(200*t+600*t*t))*t*1.2, 144, .16); poner(soplido(18/FPS), 144, .22)
t = T(1.2); golpe = np.sin(2*np.pi*(38*t+6*(1-np.exp(-t*20))))*np.exp(-t*3.2); platillo = ruido(1.4, 3500)*np.exp(-T(1.4)*3)
for c in (162, 720, 792): poner(golpe, c, .6); poner(platillo, c, .16)
poner(soplido(.3), 208, .3); poner(soplido(.3), 351, .3); poner(soplido(.3), 783, .3)
t = T(144/FPS); poner(filtro(np.sin(2*np.pi*55*t)+.8*np.sin(2*np.pi*83*t+np.sin(2*np.pi*9*t)), None, 260)*np.minimum(1, t*3)*np.minimum(1, (144/FPS-t)*4), 216, .1)
for d, f in ((0, 370), (9, 370)): poner(filtro(np.sign(np.sin(2*np.pi*f*T(.2)))+np.sign(np.sin(2*np.pi*f*1.26*T(.2))), 200, 2500)*np.minimum(1, (.2-T(.2))*40), 226+d, .07)
x = ruido(.7, 500, 7000)*np.exp(-T(.7)*5)*np.minimum(1, T(.7)*40); poner(x, 432, .4)
poner(vibra(), 510, .5); poner(recibir, 516, .4)
for c in range(546, 566, 3): poner(tecla(), c, .35)
poner(enviar, 570, .45); poner(vibra(.3), 592, .4); poner(recibir, 596, .4)
poner(recibir, 624, .32, .9)  # el celular de ella, atrás
t = T(.42); raya = filtro(np.sin(2*np.pi*(900*t+55*np.sin(2*np.pi*7*t)))+.8*ruido(.42, 600, 5000)[:len(t)], 300, 6000)*np.exp(-t*4); poner(raya, 646, .38)
for m in (57, 60, 63, 66): poner(pluck(m, 1.6), 666, .22)
poner(golpe, 666, .5)
# ── mezcla: una cola corta de sala, compresión suave y cierre
M = np.stack([L, R]); ir = rng.standard_normal((2, int(.5*SR)))*np.exp(-np.arange(int(.5*SR))/SR*11)
for k in (0, 1):
    n = N + ir.shape[1]; h = np.fft.irfft(np.fft.rfft(M[k], n)*np.fft.rfft(filtro(ir[k], 400, 6000), n), n)[:N]; M[k] += .012*h
M = np.tanh(M*1.05); fin = int(.5*SR); M[:, -fin:] *= np.linspace(1, 0, fin)**1.5
M *= .89/np.abs(M).max()
with wave.open('public/audio/historia-dormir.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((M.T*32767).astype('<i2').tobytes())
print('ok', M.shape[1]/SR, 's')
