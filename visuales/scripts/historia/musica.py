"""Música y efectos originales de la historia "Me voy a dormir".
Uso: python3 scripts/historia/musica.py   →  public/audio/historia-dormir.wav
Los tiempos son los de src/historia/tiempos.ts."""
import os
os.environ['CUADROS'] = '936'
from sintesis import *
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
enviar, recibir = pop(500, 1100), np.concatenate([pop(880, 900, .09), pop(1180, 1200, .16)])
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
cerrar('public/audio/historia-dormir.wav')
