"""Voces de "No te des vuelta" con Kokoro-82M (Apache 2.0), con la "ll/y" rioplatense y una voz mezclada por personaje.
Uso: python voces.py <carpeta con m.onnx, config.json y las voces .bin> <salida>. Deja cada frase en .wav y los tiempos de boca en voces.json."""
import json,sys,wave,numpy as np,onnxruntime as ort,espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path()); EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
from phonemizer import phonemize
K,OUT=sys.argv[1],sys.argv[2]; voc=json.load(open(f'{K}/config.json'))['vocab']; S=ort.InferenceSession(f'{K}/m.onnx')
QUIEN=dict(cami=([('ef_dora',.6),('af_heart',.4)],1.05),monica=([('ef_dora',.45),('if_sara',.55)],.93),nico=([('em_alex',.75),('am_puck',.25)],1.0),roberto=([('em_santa',.6),('em_alex',.4)],.90))
FRASES=dict(
 n1=('nico','No te des vuelta.',.82,'susurro'),c1=('cami','¿Por qué?',.95,''),n2=('nico','Dice que te conoce.',.92,'susurro'),
 c2=('cami','Mami, me voy a dormir.',.97,''),m1=('monica','Yo también, hija.',.95,'tel'),
 n3=('nico','¿Y esa cara?',1.0,''),c3=('cami','Para mi vieja, estoy durmiendo.',1.05,''),n4=('nico','¿Y tu vieja?',.95,''),c4=('cami','¡A las diez ya está roncando!',1.05,''),
 m2=('monica','Nena... ¿dormís?',.9,'tel'),c5=('cami','¿Y esa música?',1.0,''),m3=('monica','La tele.',.9,'tel'),c6=('cami','Re dormida, mami.',.9,'susurro'),
 c7=('cami','Decime quién es.',.95,'susurro'),m4=('monica','¿Vos no estabas durmiendo?',.88,''),c8=('cami','¿¡Y vos!?',.95,''),m5=('monica','A tu papá, ni una palabra.',.88,''),
 r1=('roberto','¿Ni una palabra de qué?',.9,''),n5=('nico','No te des vuelta.',.8,'susurro'))
VIS=dict(a='A',e='E',ɛ='E',i='I',o='O',ɔ='O',u='U',w='U',m='M',b='M',p='M',β='M',f='F',v='F')
SR=24000; tabla={}
def filtro(x,lo,hi):
    X=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/SR); return np.fft.irfft(X/np.sqrt(1+(lo/np.maximum(f,1))**6)/np.sqrt(1+(f/hi)**8),len(x))
def decir(t,mz,tono,vel,corte=2400):
    p=phonemize(t,language='es-419',backend='espeak',preserve_punctuation=True,with_stress=True).strip().replace('jj','ʃ')
    for c in 'ʝʎɟ': p=p.replace(c,'ʃ')
    k=[voc[c] for c in p if c in voc]; st=sum(np.fromfile(f'{K}/{v}.bin',dtype=np.float32).reshape(-1,1,256)[len(k)]*w for v,w in mz)
    a=S.run(None,{'input_ids':np.array([[0,*k,0]],dtype=np.int64),'style':st.astype(np.float32),'speed':np.array([vel/tono],dtype=np.float32)})[0].squeeze()
    a=np.interp(np.arange(0,len(a),tono),np.arange(len(a)),a); m=np.where(np.abs(a)>.015)[0]; a=a[max(0,m[0]-500):m[-1]+corte]; a[-1200:]*=np.linspace(1,0,min(1200,len(a))); return a,p
for n,(q,t,vel,modo) in FRASES.items():
    mz,tono=QUIEN[q]; a,p=decir(t,mz,tono,vel)
    if modo=='susurro':  # voz baja: la misma articulación con más aire
        N=512; H=128; w=np.hanning(N); r=np.random.default_rng(4); o=np.zeros(len(a)+N)
        for i in range(0,len(a)-N,H): X=np.fft.rfft(a[i:i+N]*w); o[i:i+N]+=np.fft.irfft(np.abs(X)*np.exp(2j*np.pi*r.random(len(X))),N)*w
        a=.72*a+filtro(o[:len(a)]/1.5,900,9000)*.8
    a=a/np.abs(a).max()*.9; env=np.array([np.sqrt((a[i:i+1000]**2).mean()) for i in range(0,len(a),1000)]); env/=env.max()  # 24 valores por segundo
    b=[c for c in p if c.isalpha() or c in 'ɾʃβðɣɲŋɡ']; du=np.array([1.5 if c in 'aeiouɛɔ' else .7 for c in b]); fi=np.cumsum(du)/du.sum()*(len(a)-1800)/SR
    boca=[(round(float(x-d/du.sum()*(len(a)-1800)/SR),3),VIS.get(c,'C')) for x,d,c in zip(fi,du,b)]
    with wave.open(f'{OUT}/{n}.wav','wb') as W: W.setnchannels(1); W.setsampwidth(2); W.setframerate(SR); W.writeframes((a*32767).astype('<i2').tobytes())
    tabla[n]=dict(quien=q,texto=t,dura=round(len(a)/SR,3),env=[round(float(x),3) for x in env],boca=boca); f0=np.fft.irfft(np.abs(np.fft.rfft(a[len(a)//4:len(a)//4+8192]))**2)[60:320]; print(n,q,tabla[n]['dura'],p,'tono',round(SR/(60+int(f0.argmax()))))
json.dump(tabla,open(f'{OUT}/voces.json','w'),ensure_ascii=False)

# el coro de la fiesta: muchas voces distintas, un poco desparejas
GENTE=('ef_dora','em_alex','em_santa','if_sara','af_bella','am_puck','am_fenrir','ff_siwis','hf_alpha','am_echo','af_nova','bm_lewis'); GENTE=[g for g in GENTE if __import__('os').path.exists(f'{K}/{g}.bin')]; r=np.random.default_rng(6)
for n,t,vel,cuantas in (('hey','¡Ey!',.8,10),('esa','¡Esa!',.85,10),('grito','¡Aaaaah!',.55,4),('uh','¡Uuuh!',.6,10)):
    o=np.zeros((SR*3,2))
    for g in (GENTE*2)[:cuantas]:
        a,_=decir(t,[(g,1.)],r.uniform(.94,1.12) if n!='grito' else r.uniform(1.1,1.35),vel*r.uniform(.94,1.06)); a=a/np.abs(a).max(); d=int(r.uniform(0,.05)*SR); pa=r.uniform(.15,.85); a=a[:SR*3-d]; o[d:d+len(a)]+=np.stack([a*np.sqrt(1-pa),a*np.sqrt(pa)],1)
    np.save(f'{OUT}/{n}.npy',(o/np.abs(o).max()).astype(np.float32))
