"""Voces de la historia 3D con Kokoro-82M (licencia Apache 2.0), con la "y" dicha a la rioplatense.
Uso: python voces.py <carpeta con m.onnx, tokenizer.json, ef_dora.bin y em_alex.bin> <carpeta de salida>
El modelo sale de huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX. Necesita onnxruntime, phonemizer-fork y espeakng-loader."""
import json,sys,wave,numpy as np,onnxruntime as ort,espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path())
EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
from phonemizer import phonemize
K,OUT=sys.argv[1],sys.argv[2]; voc=json.load(open(f'{K}/tokenizer.json'))['model']['vocab']; s=ort.InferenceSession(f'{K}/m.onnx')
def di(n,t,v,vel):
    p=phonemize(t,language='es-419',backend='espeak',preserve_punctuation=True,with_stress=True).strip()
    for c in 'ʝʎɟ': p=p.replace(c,'ʃ')
    k=[voc[c] for c in p if c in voc]; st=np.fromfile(f'{K}/{v}.bin',dtype=np.float32).reshape(-1,1,256)[len(k)]
    a=s.run(None,{'input_ids':np.array([[0,*k,0]],dtype=np.int64),'style':st,'speed':np.array([vel],dtype=np.float32)})[0].squeeze()
    m=np.where(np.abs(a)>.012)[0]; a=a[max(0,m[0]-300):m[-1]+1500]; a=a/np.abs(a).max()*.9
    with wave.open(f'{OUT}/v_{n}.wav','wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes((a*32767).astype('<i2').tobytes())
    print(n,p,round(len(a)/24000,2),'s')
di('a1','¿Quién de tus amigos dice esto?','ef_dora',1.38); di('a2','Voy un rato, y me vuelvo.','em_alex',1.12); di('b','Saludo, y me voy.','em_alex',1.0); di('c','¡Un tema más, y me voy!','em_alex',1.05)
di('d','¡Bueno, el último!','em_alex',1.0); di('e','¿Eh? ¿Ya se van?','em_alex',1.0); di('f','Etiquetá a ese amigo.','ef_dora',1.05)
