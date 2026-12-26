// "No te des vuelta": historia 3D vertical con diálogo. Las imágenes salen de scripts/vuelta/tomas.py (Blender, 24 por segundo)
// y van en public/vuelta/; el sonido, de scripts/vuelta/musica.py. Acá se montan con los subtítulos, las horas y el cierre.
import React from 'react';
import {Audio} from '@remotion/media';
import {AbsoluteFill, Img, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {Cartel, Cierre, type PropsHistoria} from '../historia/Historia';
import {TINTA} from '../historia/Persona';
import {rebote, va} from '../historia/tiempos';
import {COLOR, FUENTE, vozDeFlyer} from '../lib/marca';
import T from './tiempos.json';

export const FPS_VUELTA = T.fps;
const ultima = T.tomas[T.tomas.length - 1], FIN = ultima.desde + ultima.dura;
export const TOTAL_VUELTA = FIN + T.cierre;
/** Cuadro de la última toma en que se corta el grito (igual que `corte` en musica.py). */
const CORTE = Math.round(3.55 * T.fps);
type Voz = {id: string; quien: string; texto: string; en: number; dura: number};
const HORAS: Record<string, string[]> = {A1: ['06:00'], B1: ['Anoche', '21:40'], D3: ['01:15'], A3: ['06:05']};

const Toma: React.FC<{id: string; salta: number}> = ({id, salta}) => {
	const f = useCurrentFrame();
	return <Img src={staticFile(`vuelta/${id}-${String(f + salta).padStart(4, '0')}.jpg`)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />;
};
/** Lo que se dice, palabra por palabra al ritmo de la voz. */
const Dicho: React.FC<{v: Voz; hasta: number; y?: number}> = ({v, hasta, y = 1290}) => {
	const f = useCurrentFrame();
	if (f < v.en - 1 || f >= hasta) return null;
	const palabras = v.texto.split(' '), total = palabras.reduce((a, p) => a + p.length + 1.5, 0), tel = ['m1', 'm2', 'm3'].includes(v.id);
	let suma = 0;
	return (
		<div style={{position: 'absolute', top: y, left: 80, right: 80, height: 230, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center'}}>
			{tel ? <div style={{fontFamily: FUENTE, fontWeight: 800, fontSize: 38, color: TINTA, background: COLOR.cromo, borderRadius: 999, padding: '8px 28px', marginBottom: 14}}>Mamá, por teléfono</div> : null}
			<div style={{display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: 20, fontFamily: FUENTE, fontWeight: 900, fontSize: 90, lineHeight: 1.06, letterSpacing: '-0.02em'}}>
				{palabras.map((p, i) => {
					const en = v.en + (suma / total) * v.dura * 0.92; suma += p.length + 1.5;
					const sig = v.en + (suma / total) * v.dura * 0.92;
					return <span key={i} style={{opacity: f >= en - 1 ? 1 : 0, scale: String(va(f, en - 1, en + 5, 0.82, 1, rebote)), color: f >= en - 1 && f < sig - 1 ? COLOR.cromo : '#fff', WebkitTextStroke: `20px ${TINTA}`, paintOrder: 'stroke fill'}}>{p}</span>;
				})}
			</div>
		</div>
	);
};
/** Lo que ve Nico en el celular de esa señora. */
const Celu: React.FC = () => {
	const f = useCurrentFrame();
	return (
		<AbsoluteFill style={{background: '#160a30'}}>
			<div style={{position: 'absolute', left: 130, top: 210, width: 820, height: 1420, borderRadius: 96, background: '#08050f', padding: 26, scale: String(va(f, 0, 8, 1.12, 1) + f * 0.0012), rotate: '-4deg'}}>
				<div style={{position: 'relative', width: '100%', height: '100%', borderRadius: 74, overflow: 'hidden', background: COLOR.violetaHondo}}>
					<Img src={staticFile('vuelta/foto.jpg')} style={{position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover'}} />
					<div style={{position: 'absolute', left: 0, right: 0, bottom: 0, padding: '56px 40px 70px', background: TINTA, color: '#fff', textAlign: 'center', fontFamily: FUENTE}}>
						<div style={{...vozDeFlyer, fontWeight: 900, fontSize: 176}}>Mi hija</div>
						<div style={{fontWeight: 700, fontSize: 60, color: COLOR.cromo, marginTop: 14}}>Ahora está durmiendo</div>
					</div>
				</div>
			</div>
		</AbsoluteFill>
	);
};

export const Vuelta: React.FC<PropsHistoria> = (p) => (
	<AbsoluteFill style={{background: '#000'}}>
		{p.conAudio ? <Audio src={staticFile('audio/vuelta.wav')} /> : null}
		{T.tomas.map((t) => (
			<Sequence key={t.id} name={t.id} from={t.desde} durationInFrames={t === ultima ? CORTE : t.dura}>
				<Toma id={t.id} salta={t.salta} />
				<AbsoluteFill style={{background: 'radial-gradient(ellipse 75% 62% at 50% 46%, transparent 55%, rgba(6,2,18,0.55) 100%), linear-gradient(transparent 58%, rgba(6,2,18,0.45) 78%, transparent 96%)'}} />
				{t.id === 'D6' ? <Sequence from={20} durationInFrames={28} layout="none"><Celu /></Sequence> : null}
				{HORAS[t.id] ? <Cartel lineas={HORAS[t.id]} en={0} y={240} tam={HORAS[t.id].length > 1 ? 170 : 220} hasta={t.id === 'B1' ? 44 : t.id === 'A1' ? 24 : 34} /> : null}
				{t.voces.map((v, i) => <Dicho key={v.id} v={v} hasta={Math.min(v.en + v.dura + 10, t.voces[i + 1] ? t.voces[i + 1].en - 1 : 9999)} y={['A5', 'A7'].includes(t.id) ? 1430 : 1290} />)}
			</Sequence>
		))}
		<Sequence name="Cierre" from={FIN} durationInFrames={T.cierre}>
			<Cierre {...p} apuro={0.6} />
			<Dicho v={{id: 'n5', quien: 'nico', ...T.susurro}} hasta={9999} y={1640} />
		</Sequence>
	</AbsoluteFill>
);
