"""Sonido de la historia 3D "Juré que no volvía más con mi ex": el tema de la fiesta, efectos y voces.
Uso: python3 scripts/historia3d/musica_ex.py <tema.mp3>  (antes: voz_ex.py) → public/audio/historia-ex.wav
El tema es una canción comercial: el archivo no va al repo. Va a 108 BPM y el golpe grande está en 13,679 s."""
import os,sys,json,subprocess
G=json.load(open('src/historia3d/ex.json')); TOT=sum(d for _,d in G['escenas'])+G['cierre']
os.environ['CUADROS']=str(TOT); sys.path.insert(0,os.path.join(os.path.dirname(__file__),'..','historia'))
import sintesis as X
from sintesis import *
C={}; x=0
for n,d in G['escenas']: C[n]=x; x+=d
C['Z']=x; FPS=30
tema=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',sys.argv[1],'-t','75','-f','f32le','-ac','2','-ar',str(SR),'-'],capture_output=True,check=True).stdout,'<f4').reshape(-1,2).T
def bajo(a,fc,o=4):  # filtro grave por espectro: suena "desde afuera"
    F=np.fft.rfft(a); h=np.fft.rfftfreq(len(a),1/SR); return np.fft.irfft(F/(1+(h/fc)**o)**.5,len(a))
def trozo(desde,cuadros,vel=1.):
    n=int(cuadros/FPS*SR); i=desde*SR+np.arange(n)*vel; return np.array([np.interp(i,np.arange(tema.shape[1]),c) for c in tema])
MUS=np.zeros((2,N))
def musica(a,c,g,ent=.004,sal=.01):
    n=a.shape[1]; e=np.ones(n); k=int(ent*SR); e[:k]=np.linspace(0,1,k); k=int(sal*SR); e[-k:]*=np.linspace(1,0,k); i=s(c); m=min(n,N-i); MUS[:,i:i+m]+=(a*e*g)[:,:m]
fil=lambda a,fc: np.array([bajo(c,fc) for c in a])
EST=51.456  # verso: ritmo pleno
dB,dC,dD,dE,dF,dG,dH=[dict(G['escenas'])[k] for k in 'BCDEFGH']
musica(fil(trozo(EST-dB/FPS,dB),420),C['B'],.8,.5)                       # de lejos
musica(trozo(EST,70),C['C'],.85)                                         # adentro de la fiesta
n=int(.42*SR); v=np.linspace(1,0,n)**.8; i=(EST+70/FPS)*SR+np.cumsum(v); musica(np.array([np.interp(i,np.arange(tema.shape[1]),c) for c in tema])*np.linspace(1,.5,n),C['C']+70,.85)  # el disco se frena
sl=trozo(38.123,dD+3,.72); eco=np.zeros_like(sl)
for k,g in ((.11,.4),(.23,.3),(.37,.22),(.52,.15)): q=int(k*SR); eco[:,q:]+=fil(sl,2600)[:,:-q]*g
musica(sl*.8+eco,C['D'],.95,.03,.1)                                      # entra ella: el tema en cámara lenta
musica(fil(trozo(46.0+.008,dE,1),260),C['E'],.75,.05,.05)
gg=trozo(13.679,dG+dH); w=int(dG/FPS*SR); suave=fil(gg,700); k=int(.25*SR); r=np.clip((np.arange(gg.shape[1])-w)/k,0,1); musica(gg*(1-r)+suave*r*.42,C['G'],1.,.001,.12)  # el golpe del tema
musica(trozo(4.93,G['cierre']+0),C['Z'],1.5,.01,.12)                     # "malas costumbres que no se pierden"
musica(fil(trozo(38.123,G['cierre']),5000),C['Z'],.42,.004,.3)
# baja cuando alguien habla
VO=[]; env=np.ones(N)
for nom,q,e,f,*_ in G['voces']:
    with wave.open(f'public/audio/ex_{nom}.wav') as wv: a=np.frombuffer(wv.readframes(-1),'<i2')/32768; sr=wv.getframerate()
    a=np.interp(np.arange(0,len(a),sr/SR),np.arange(len(a)),a); c=C[e]+f; VO.append((a,c)); env[s(c):s(c)+len(a)]=.45 if e!='D' else .6
k=int(.06*SR); env=np.convolve(env,np.ones(k)/k,'same'); X.L[:]+=MUS[0]*env*.62; X.R[:]+=MUS[1]*env*.62
# efectos
t=T(1.2); golpe=np.sin(2*np.pi*(38*t+6*(1-np.exp(-t*20))))*np.exp(-t*3.2); plat=ruido(1.4,3500)*np.exp(-T(1.4)*3)
poner(golpe,C['A']+56,.5); poner(golpe,C['G'],.5); poner(plat,C['G'],.16); poner(golpe,C['Z'],.45); poner(plat,C['Z'],.1)
poner(soplido(.45),C['B']-13,.4); poner(soplido(.3),C['D']-8,.28); poner(soplido(.25),C['H']-7,.25); poner(soplido(.3),C['F']+1,.2)
for i in range(5): poner(tecla(),C['B']+4+i*5,.4)
poner(soplido(.35),C['B']+54,.3); poner(ruido(.8,400,6500)*np.exp(-T(.8)*4)*np.minimum(1,T(.8)*40),C['B']+73,.55)
for i in range(4): poner(golpe[:int(.22*SR)]*np.exp(-T(.22)*14)[:int(.22*SR)],C['E']+2+i*17,.6); poner(golpe[:int(.2*SR)]*np.exp(-T(.2)*16)[:int(.2*SR)],C['E']+8+i*17,.4)
for c,f0 in ((6,3100),(24,2700),(44,3300),(70,2900),(88,3000)):
    for b in (C['A'],C['H']):
        for i in range(3): t=T(.09); poner(np.sin(2*np.pi*(f0*t+2600*t*t*(1 if i%2 else -1)))*np.sin(np.pi*t/.09),b+c+i*4,.045,.4)
poner(pop(500,1300),C['H']+54,.3)
for a,c in VO: poner(filtro(a,100),c,1.05)
cerrar('public/audio/historia-ex.wav')
