"""Sonido de la historia 3D "Voy un rato y me vuelvo": música, efectos y voces.
Uso: python3 scripts/historia3d/musica.py  (antes: voces.py con salida public/audio)  →  public/audio/historia-rato.wav"""
import os,sys
os.environ['CUADROS']='558'; sys.path.insert(0,os.path.join(os.path.dirname(__file__),'..','historia'))
import sintesis as X
from sintesis import *
A,B,C,D,E,F=0,90,162,234,324,432
compas(18,0,.75,.75,0,.6); tramo(0,90,900,.75)
compas(B,1,.95,.95,.45); compas(C,2,1,1,.9); compas(D,3,1.1,1.1,1); compas(D+72,0,1.1,1.1,1)
tramo(E,E+58,520,.42); L[s(E+58):]=0; R[s(E+58):]=0
compas(F,0,1,1,1,pad=1); compas(F+72,1,1,1,1,pad=1)
# la música baja un poco cuando alguien habla
VOCES=[('a1',3),('a2',47),('b',B+34),('c',C+8),('d',D+10),('e',E+66),('f',F+2)]
def leer(n):
    with wave.open(f'public/audio/v_{n}.wav') as w: a=np.frombuffer(w.readframes(-1),'<i2')/32768
    return np.interp(np.arange(0,len(a),24000/SR),np.arange(len(a)),a)
env=np.ones(N); vs=[(leer(n),c) for n,c in VOCES]
for a,c in vs: env[s(c):s(c)+len(a)]=.42
k=int(.05*SR); env=np.convolve(env,np.ones(k)/k,'same'); X.L[:]*=env; X.R[:]*=env
# efectos
t=T(1.2); golpe=np.sin(2*np.pi*(38*t+6*(1-np.exp(-t*20))))*np.exp(-t*3.2); platillo=ruido(1.4,3500)*np.exp(-T(1.4)*3)
for c in (0,C,D,F): poner(golpe,c,.55); poner(platillo,c,.13)
poner(soplido(.5,False),1,.3)
for c in (B,C,D,E,F): poner(soplido(.27),c-8,.26)
for c in (B,C,D,E):
    for i in range(4): poner(tecla(),c+i*2,.35)
for c in (47,B+34,C+8,D+10,E+66): poner(pop(420,900),c-1,.22)
poner(ruido(.8,400,6500)*np.exp(-T(.8)*4)*np.minimum(1,T(.8)*40),D+1,.45)
g=ruido(2.6,500,2600)*np.minimum(1,T(2.6)*3)*np.minimum(1,(2.6-T(2.6))*2); poner(g*(1+.4*np.sin(2*np.pi*5*T(2.6))),D+4,.06)
for c,f0 in ((E+4,3100),(E+30,2700),(E+60,3200),(E+66,2900),(E+97,3000)):
    for i in range(3): t=T(.09); poner(np.sin(2*np.pi*(f0*t+2600*t*t*(1 if i%2 else -1)))*np.sin(np.pi*t/.09),c+i*4,.09,.4)
for d,dur in ((70,.2),(80,.42)):
    t=T(dur); poner(filtro(np.sign(np.sin(2*np.pi*330*t))+np.sign(np.sin(2*np.pi*415*t)),200,2400)*np.minimum(1,(dur-t)*40),E+d,.1,.3)
for a,c in vs: poner(filtro(a,110),c,.95)
cerrar('public/audio/historia-rato.wav')
