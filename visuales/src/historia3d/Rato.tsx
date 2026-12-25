// "Voy un rato y me vuelvo": historia 3D vertical de 18,6 s. Las imágenes salen de scripts/historia3d/rato.py (Blender)
// y van en public/rato3d/; acá se les ponen los textos, el sonido y el cierre.
import React from 'react';
import {Audio} from '@remotion/media';
import {AbsoluteFill, Img, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {Cartel, Cierre, type PropsHistoria} from '../historia/Historia';
import {TINTA} from '../historia/Persona';
import {rebote, va} from '../historia/tiempos';
import {COLOR, FUENTE, vozDeFlyer} from '../lib/marca';

/** Cada cuántos cuadros hay una imagen de Blender (2 = 15 dibujos por segundo). */
const PASO = 2;
const ESCENAS = [
	{id: 'A', dura: 90, frase: ['Voy un rato', 'y me vuelvo'], en: 46},
	{id: 'B', dura: 72, hora: [22, 0], antes: [20, 0], frase: ['Saludo y me voy'], en: 34},
	{id: 'C', dura: 72, hora: [1, 0], antes: [22, 0], frase: ['Un tema más', 'y me voy'], en: 8},
	{id: 'D', dura: 90, hora: [4, 0], antes: [1, 0], frase: ['Bueno, el último'], en: 10},
	{id: 'E', dura: 108, hora: [5, 59], antes: [4, 0], frase: ['¿Ya se van?'], en: 72},
] as const;
const REMATE = 36, CIERRE = 90;
export const TOTAL_RATO = ESCENAS.reduce((a, e) => a + e.dura, 0) + REMATE + CIERRE;

const Toma: React.FC<{id: string; ultimo: number; fijo?: number}> = ({id, ultimo, fijo}) => {
	const f = useCurrentFrame();
	const n = fijo ?? Math.min(Math.floor(f / PASO) * PASO, ultimo);
	return <Img src={staticFile(`rato3d/${id}${String(n).padStart(3, '0')}.jpg`)} style={{width: '100%', height: '100%', objectFit: 'cover', scale: String(fijo === undefined ? va(f, 0, 9, 1.07, 1) : 1)}} />;
};
/** El reloj corre desde la hora anterior y frena en la nueva. */
export const Reloj: React.FC<{hora: readonly [number, number]; antes: readonly [number, number]}> = ({hora, antes}) => {
	const f = useCurrentFrame();
	const a = antes[0] * 60 + antes[1], b0 = hora[0] * 60 + hora[1], b = b0 < a ? b0 + 1440 : b0;
	const m = Math.round(va(f, 0, 11, a, b)) % 1440;
	const dos = (x: number) => String(x).padStart(2, '0');
	return <div style={{position: 'absolute', top: 225, left: 0, right: 0, textAlign: 'center', ...vozDeFlyer, fontVariantNumeric: 'tabular-nums', fontWeight: 900, fontSize: 290, color: COLOR.cromo, WebkitTextStroke: `28px ${TINTA}`, paintOrder: 'stroke fill', scale: String(va(f, 9, 22, 1.14, 1, rebote))}}>{dos(Math.floor(m / 60))}:{dos(m % 60)}</div>;
};
const Dicho: React.FC<{lineas: readonly string[]; en: number; x?: number}> = ({lineas, en, x = 0}) => {
	const f = useCurrentFrame();
	if (f < en) return null;
	return (
		<div style={{position: 'absolute', top: 1300, left: 0, right: 0, display: 'flex', justifyContent: 'center', translate: `${x}px 0`}}>
			<div style={{position: 'relative', scale: String(va(f, en, en + 13, 0.4, 1, rebote)), transformOrigin: '50% 0%', background: '#fff', color: TINTA, borderRadius: 60, padding: '30px 54px 34px', textAlign: 'center', fontFamily: FUENTE, fontWeight: 900, fontSize: 92, lineHeight: 1.02, letterSpacing: '-0.02em', whiteSpace: 'nowrap', border: `10px solid ${TINTA}`}}>
				<svg width={90} height={70} viewBox="0 0 90 70" style={{position: 'absolute', top: -66, left: '50%', marginLeft: -45}}><path d="M8 70L52 6L78 70" fill="#fff" stroke={TINTA} strokeWidth={10} strokeLinejoin="round" /><path d="M14 66H72V72H14Z" fill="#fff" /></svg>
				{lineas.map((l) => <div key={l}>{l}</div>)}
			</div>
		</div>
	);
};

export const Rato: React.FC<PropsHistoria> = (p) => {
	let desde = 0;
	return (
		<AbsoluteFill style={{background: '#000'}}>
			{p.conAudio ? <Audio src={staticFile('audio/historia-rato.wav')} /> : null}
			{ESCENAS.map((e) => {
				const d = desde; desde += e.dura;
				return (
					<Sequence key={e.id} name={e.id} from={d} durationInFrames={e.dura}>
						<Toma id={e.id} ultimo={e.dura - PASO} />
						{'hora' in e ? <Reloj hora={e.hora} antes={e.antes} /> : <Cartel lineas={['¿Quién de tus', 'amigos dice esto?']} en={-30} y={225} tam={138} />}
						<Dicho lineas={e.frase} en={e.en} x={e.id === 'E' || e.id === 'C' ? -160 : 0} />
					</Sequence>
				);
			})}
			<Sequence name="Remate" from={desde} durationInFrames={REMATE}>
				<AbsoluteFill style={{scale: '1.12'}}><Toma id="D" ultimo={88} fijo={18} /></AbsoluteFill>
				<Cartel lineas={['Etiquetá a', 'ese amigo']} en={0} y={225} tam={224} />
			</Sequence>
			<Sequence name="Cierre" from={desde + REMATE} durationInFrames={CIERRE}><Cierre {...p} apuro={0.4} /></Sequence>
		</AbsoluteFill>
	);
};
