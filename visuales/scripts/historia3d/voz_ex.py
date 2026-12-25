"""Corta las voces por frase, y saca el movimiento de labios de cada una (qué tan abierta y ancha va la boca, 30 por segundo).
Uso: python3 scripts/historia3d/voz_ex.py → public/audio/ex_<frase>.wav y public/audio/labios.json"""
import json,wave,subprocess,numpy as np
T=json.load(open('src/historia3d/ex.json')); SR=24000; lab={}
for n,q,e,f,a,b,vel in T['voces']:
    s=f'public/audio/ex_{n}.wav'; subprocess.run(['ffmpeg','-v','error','-y','-ss',str(a),'-t',str(b-a),'-i',f'entregas/voces-ex/{q}.wav','-af',f'atempo={vel},highpass=f=80,acompressor=threshold=-20dB:ratio=3:attack=5:release=80','-ar',str(SR),'-ac','1',s],check=True)
    with wave.open(s) as w: x=np.frombuffer(w.readframes(-1),'<i2')/32768
    x=x/np.abs(x).max()*.92; k=int(.012*SR); x[:k]*=np.linspace(0,1,k); x[-k:]*=np.linspace(1,0,k)
    with wave.open(s,'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x*32767).astype('<i2').tobytes())
    p=SR//30; m=len(x)//p+1; ab=[];an=[]
    for i in range(m):
        c=x[max(0,i*p-p//2):i*p+p]; c=c if len(c)>64 else np.zeros(p); r=np.sqrt((c**2).mean()); X=np.abs(np.fft.rfft(c*np.hanning(len(c)),2048)); h=np.fft.rfftfreq(2048,1/SR)
        f1=X[(h>500)&(h<1100)].sum(); f0=X[(h>200)&(h<500)].sum(); f2=X[(h>1700)&(h<2900)].sum(); t=f0+f1+f2+1e-6
        ab.append(r*(.45+1.5*f1/t)); an.append(f2/t)
    ab=np.array(ab)/max(np.percentile(ab,95),1e-6); ab=np.clip(ab,0,1.1); ab[ab<.12]=0; g=np.array([.2,.6,.2]); ab=np.convolve(ab,g,'same'); an=np.convolve(.78+1.0*np.array(an),g,'same')
    lab[n]=dict(quien=q,escena=e,desde=f,abre=[round(float(v),3) for v in ab],ancho=[round(float(min(1.15,v)),3) for v in an]); print(n,len(ab),'cuadros')
json.dump(lab,open('public/audio/labios.json','w'))
