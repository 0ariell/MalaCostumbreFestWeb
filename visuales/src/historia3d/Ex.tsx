// "Juré que no volvía más con mi ex": historia 3D vertical. Empieza por el final y vuelve atrás.
// Las imágenes salen de scripts/historia3d/ex.py (Blender, 30 reales por segundo) a public/ex3d/; tiempos y voces en ex.json.
import React from 'react';
import {Audio} from '@remotion/media';
import {AbsoluteFill, Img, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {Cierre, type PropsHistoria} from '../historia/Historia';
import {TINTA} from '../historia/Persona';
import {rebote, va} from '../historia/tiempos';
import {COLOR, vozDeFlyer} from '../lib/marca';
import {Reloj} from './Rato';
import guion from './ex.json';

const DURA = Object.fromEntries(guion.escenas) as Record<string, number>;
const VOZ = Object.fromEntries(guion.voces.map((v) => [v[0], {escena: v[2] as string, en: v[3] as number}]));
export const TOTAL_EX = Object.values(DURA).reduce((a, d) => a + d, 0) + guion.cierre;

type Frase = {en: number; hasta?: number; lineas: string[]; y?: number; tam?: number; color?: string};
const dicho = (voz: string, mas: Omit<Frase, 'en'>): Frase => ({en: VOZ[voz].en, ...mas});
const FRASES: Record<string, Frase[]> = {
	A: [{...dicho('jure', {lineas: ['Juré que', 'no volvía', 'con mi ex'], y: 205, tam: 190, hasta: VOZ.dure.en}), en: -20}, dicho('dure', {lineas: ['Duré', '7 horas'], y: 235, tam: 270, color: COLOR.cromo})],
	B: [dicho('yoya', {lineas: ['Yo ya', 'la superé']})],
	C: [dicho('nime', {lineas: ['Ni me acuerdo', 'cómo se llama']})],
	D: [dicho('hasta', {lineas: ['Hasta que', 'llegó']})],
	E: [dicho('nola1', {lineas: ['No la mires'], hasta: VOZ.nola2.en}), dicho('nola2', {lineas: ['¡No la mires,', 'boludo!']})],
	F: [dicho('lamire', {lineas: ['La miré'], tam: 250, y: 1330})],
	H: [dicho('igual', {lineas: ['Igual fue', 'la última vez'], hasta: VOZ.mismo.en - 4}), dicho('mismo', {lineas: ['Lo mismo dijiste', 'el sábado pasado'], color: COLOR.cromo, tam: 124})],
};
const HORA: Record<string, {hora: [number, number]; antes: [number, number]}> = {
	B: {hora: [22, 0], antes: [5, 0]}, C: {hora: [0, 0], antes: [22, 0]}, H: {hora: [5, 0], antes: [0, 0]},
};

const Toma: React.FC<{id: string}> = ({id}) => {
	const f = Math.min(useCurrentFrame(), DURA[id] - 1);
	return <Img src={staticFile(`ex3d/${id}${String(f).padStart(3, '0')}.jpg`)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />;
};
const Texto: React.FC<Frase> = ({en, hasta = 9999, lineas, y = 1360, tam = 150, color = '#fff'}) => {
	const f = useCurrentFrame();
	if (f < en || f >= hasta) return null;
	return (
		<div style={{position: 'absolute', top: y, left: 0, right: 0, textAlign: 'center', whiteSpace: 'nowrap', ...vozDeFlyer, wordSpacing: '0.16em', fontSize: tam, fontWeight: 900, lineHeight: 0.95, color}}>
			{lineas.map((l, i) => <div key={l} style={{opacity: f >= en + i * 6 ? 1 : 0, scale: String(va(f, en + i * 6, en + i * 6 + 12, 1.2, 1, rebote)), WebkitTextStroke: `${Math.round(tam * 0.16)}px ${TINTA}`, paintOrder: 'stroke fill'}}>{l}</div>)}
		</div>
	);
};
/** Fogonazo corto para el golpe del tema y el salto al pasado. */
const Golpe: React.FC<{color?: string}> = ({color = '#fff'}) => <AbsoluteFill style={{background: color, opacity: va(useCurrentFrame(), 0, 7, 0.85, 0)}} />;

export const Ex: React.FC<PropsHistoria> = (p) => {
	let desde = 0;
	return (
		<AbsoluteFill style={{background: '#000'}}>
			{p.conAudio ? <Audio src={staticFile('audio/historia-ex.wav')} /> : null}
			{Object.entries(DURA).map(([id, dura]) => {
				const d = desde; desde += dura;
				return (
					<Sequence key={id} name={id} from={d} durationInFrames={dura}>
						<Toma id={id} />
						{HORA[id] ? <Reloj {...HORA[id]} /> : null}
						{(FRASES[id] ?? []).map((t) => <Texto key={t.lineas.join()} {...t} />)}
						{id === 'B' || id === 'G' ? <Golpe /> : null}
					</Sequence>
				);
			})}
			<Sequence name="Cierre" from={desde} durationInFrames={guion.cierre}><Cierre {...p} apuro={0.4} /></Sequence>
		</AbsoluteFill>
	);
};
