import torch,soundfile as sf,sys,time,numpy as np
from qwen_tts import Qwen3TTSModel
torch.set_num_threads(4); t=time.time(); torch.manual_seed(int(sys.argv[2]))
m=Qwen3TTSModel.from_pretrained('qm',device_map='cpu',dtype=torch.bfloat16 if len(sys.argv)>3 else torch.float32); print('carga',time.time()-t,flush=True)
EL="Voz de varón joven argentino, porteño de Buenos Aires, 23 años, acento rioplatense muy marcado, con la 'sh' de Buenos Aires y tonada porteña cantada. Habla canchero, pícaro y natural, como contándole una anécdota graciosa a un amigo, ritmo ágil."
ELLA="Voz de mujer joven argentina, porteña de Buenos Aires, 23 años, acento rioplatense muy marcado. Habla seca, irónica y con sueño, sin gritar."
T=dict(el="Juré que no volvía más con mi ex... Duré siete horas. ... Diez de la noche. Sho sha la superé. ... Medianoche. Ni me acuerdo cómo se shama. ... Hasta que shegó. ... No la mires. No la mires, boludo. ... La miré. ... Igual fue la última vez, ¿eh?",ella="Lo mismo dijiste el sábado pasado, boludo.")
q=sys.argv[1]; w,sr=m.generate_voice_design(text=T[q],language='Spanish',instruct=EL if q=='el' else ELLA); a=np.asarray(w[0]); sf.write(f'q_{q}{sys.argv[2]}.wav',a,sr); print(q,len(a)/sr,'s en',round(time.time()-t),flush=True)
