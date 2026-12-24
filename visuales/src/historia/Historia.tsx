// "Me voy a dormir": historia animada vertical (1080×1920, 31 s) para Reels, TikTok e historias.
// Se entiende sin sonido: todo lo que se "dice" está escrito. Lo importante queda entre y=230 e y=1500 (zona segura).
import React from 'react';
import {Audio} from '@remotion/media';
import {AbsoluteFill, Img, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {azar} from '../lib/azar';
import {COLOR, HUMO, LOGO, vozDeFlyer, FUENTE} from '../lib/marca';
import {Persona, TINTA, type Pose} from './Persona';
import {ESCENAS, GOLPE, enDos, pulso, rebote, va, vaiven} from './tiempos';

const ANCHO = 1080, ALTO = 1920;
const NOCHE = '#120726', MEDIA = '#25104f';

export type PropsHistoria = {hora: string; dia: string; lugar: string; bus: string; web: string; legal: string; conAudio: boolean};

export const Lienzo: React.FC<{children: React.ReactNode; style?: React.CSSProperties}> = ({children, style}) => (
	<svg viewBox={`0 0 ${ANCHO} ${ALTO}`} width={ANCHO} height={ALTO} style={{position: 'absolute', inset: 0, ...style}}>{children}</svg>
);
/** Texto de flyer que entra de golpe, palabra por palabra si se le pasan tiempos. */
export const Cartel: React.FC<{lineas: string[]; en: number | number[]; y?: number; tam?: number; color?: string; hasta?: number}> = ({lineas, en, y = 250, tam = 168, color = '#fff', hasta = 9999}) => {
	const f = useCurrentFrame();
	if (f >= hasta) return null;
	return (
		<div style={{position: 'absolute', top: y, left: 0, right: 0, textAlign: 'center', whiteSpace: 'nowrap', ...vozDeFlyer, fontSize: tam, fontWeight: 900, lineHeight: 0.96, color}}>
			{lineas.map((l, i) => {
				const t = Array.isArray(en) ? en[i] : en + i * 4;
				return (
					<div key={l} style={{opacity: f >= t ? 1 : 0, scale: String(va(f, t, t + 14, 1.18, 1, rebote)), WebkitTextStroke: `26px ${TINTA}`, paintOrder: 'stroke fill'}}>{l}</div>
				);
			})}
		</div>
	);
};
const estrella = (r: number, k = 0.2) => { const a = r * k; return `M0 ${-r}L${a} ${-a}L${r} 0L${a} ${a}L0 ${r}L${-a} ${a}L${-r} 0L${-a} ${-a}Z`; };
const Cielo: React.FC<{f: number; n?: number; alto?: number; semilla?: number}> = ({f, n = 38, alto = 900, semilla = 4}) => {
	const r = azar(semilla);
	return <g>{Array.from({length: n}, (_, i) => { const x = r() * ANCHO, y = r() * alto, t = 3 + r() * 9, q = r(); return <path key={i} transform={`translate(${x} ${y})`} d={estrella(t, 0.16)} fill={COLOR.cromo} opacity={0.35 + 0.5 * Math.abs(Math.sin(f / 26 + q * 6))} />; })}</g>;
};

// ── Mensajes ────────────────────────────────────────────────────────────────
export const Globo: React.FC<{texto: string; mio?: boolean; en: number; y: number; tam?: number; x0?: number; x1?: number; hasta?: number}> = ({texto, mio, en, y, tam = 56, x0 = 90, x1 = 90, hasta = 9999}) => {
	const f = useCurrentFrame();
	if (f < en || f >= hasta) return null;
	return (
		<div style={{position: 'absolute', top: y, left: x0, right: x1, display: 'flex', justifyContent: mio ? 'flex-end' : 'flex-start'}}>
			<div style={{scale: String(va(f, en, en + 12, 0.3, 1, rebote)), transformOrigin: mio ? '100% 100%' : '0% 100%', background: mio ? COLOR.violeta : '#fff', color: mio ? '#fff' : TINTA, border: `9px solid ${TINTA}`, borderRadius: 52, borderBottomRightRadius: mio ? 10 : 52, borderBottomLeftRadius: mio ? 52 : 10, padding: '22px 40px', fontFamily: FUENTE, fontWeight: 700, fontSize: tam, lineHeight: 1.1}}>{texto}</div>
		</div>
	);
};
const Escribiendo: React.FC<{desde: number; hasta: number; y: number; x: number}> = ({desde, hasta, y, x}) => {
	const f = useCurrentFrame();
	if (f < desde || f >= hasta) return null;
	return <div style={{position: 'absolute', top: y, left: x, display: 'flex', gap: 14, background: '#fff', border: `9px solid ${TINTA}`, borderRadius: 52, padding: '30px 38px'}}>{[0, 1, 2].map((i) => <div key={i} style={{width: 20, height: 20, borderRadius: 20, background: COLOR.violeta, translate: `0 ${-10 * Math.max(0, Math.sin(f / 3 - i))}px`}} />)}</div>;
};

// ── 1 · Cama ────────────────────────────────────────────────────────────────
const Cama: React.FC = () => {
	const f = useCurrentFrame(), d = enDos(f);
	const resp = Math.sin(d / 14) * 6;
	const mira = f > 122;
	return (
		<AbsoluteFill style={{background: '#1a0b38'}}>
			<AbsoluteFill style={{scale: String(va(f, 0, 144, 1.02, 1.12, (t) => t)), transformOrigin: '50% 62%'}}>
				<Lienzo>
					<rect width={ANCHO} height={ALTO} fill="#1f0e44" />
					{Array.from({length: 9}, (_, i) => <rect key={i} x={i * 130 - 20} width={64} height={1500} fill="#25124f" />)}
					<g transform="translate(730 700)">
						<rect x={-14} y={-14} width={268} height={348} rx={18} fill={TINTA} /><rect width={240} height={320} rx={8} fill="#0e0620" />
						<circle cx={150} cy={104} r={54} fill="#f1edfa" /><circle cx={128} cy={92} r={50} fill="#0e0620" />
						<path transform="translate(60 210)" d={estrella(14)} fill={COLOR.cromo} /><path transform="translate(180 250)" d={estrella(9)} fill={COLOR.cromo} />
						<path d="M120 0V320M0 160H240" stroke={TINTA} strokeWidth={12} />
					</g>
					<path d="M140 1560V1130Q140 1010 260 1010H820Q940 1010 940 1130V1560Z" fill="#4c2b9a" stroke={TINTA} strokeWidth={12} />
					<path d="M200 1500V1150Q200 1070 280 1070H800Q880 1070 880 1150V1500" fill="none" stroke="#6a45c4" strokeWidth={14} />
					<path d="M250 1230Q240 1130 350 1140H730Q840 1130 830 1230L850 1400H230Z" fill="#f1edfa" stroke={TINTA} strokeWidth={12} strokeLinejoin="round" />
					<Persona quien="el" ropa="pijama" medio x={540} y={2010 + resp} escala={1.02} cara={mira ? 'picaro' : f > 60 && f < 92 ? 'sueno' : 'mira-abajo'} parpadeo={!mira && d % 74 > 68} pose={{izq: [-30, 28], der: [48, -62], manoDer: f < 118 ? 'celular' : 'nada', cabeza: mira ? 0 : 5 + resp * 0.3}} />
					<g transform={`translate(0 ${resp * 1.4})`}>
						<path d="M60 1920V1560Q70 1470 200 1474Q360 1440 540 1476Q720 1440 880 1474Q1010 1470 1020 1560V1920Z" fill="#6d3fe0" stroke={TINTA} strokeWidth={12} strokeLinejoin="round" />
						<path d="M60 1590Q300 1530 540 1572Q800 1530 1020 1590V1540Q990 1474 880 1474Q720 1440 540 1476Q360 1440 200 1474Q80 1476 60 1540Z" fill="#d6ccff" stroke={TINTA} strokeWidth={10} strokeLinejoin="round" />
						{[[210, 1700], [470, 1790], [740, 1690], [910, 1830], [330, 1880]].map(([x, y], i) => <path key={i} transform={`translate(${x} ${y})`} d={estrella(34)} fill="#8b5cf6" />)}
					</g>
					{f < 118 ? <circle cx={600} cy={1330} r={430} fill="url(#luz-celu)" style={{mixBlendMode: 'screen'}} opacity={0.75} /> : null}
					<defs><radialGradient id="luz-celu"><stop offset="0" stopColor="#d6ccff" stopOpacity={0.55} /><stop offset="1" stopColor="#8b5cf6" stopOpacity={0} /></radialGradient></defs>
				</Lienzo>
			</AbsoluteFill>
			<Cartel lineas={['Le dije que', 'me iba a dormir']} en={0} tam={156} y={230} />
			<Globo mio texto="Amor, me voy a dormir" en={42} y={590} hasta={132} />
			<Globo texto="Dale, yo también" en={90} y={735} hasta={132} />
		</AbsoluteFill>
	);
};

// ── 2 · Mentira ─────────────────────────────────────────────────────────────
const Rayos: React.FC<{f: number; a?: string; b?: string; cx?: number; cy?: number}> = ({f, a = '#6d3fe0', b = '#8b5cf6', cx = 540, cy = 1060}) => (
	<g><rect width={ANCHO} height={ALTO} fill={a} /><g transform={`translate(${cx} ${cy}) rotate(${enDos(f) * 0.5})`}>{Array.from({length: 12}, (_, i) => <path key={i} transform={`rotate(${i * 30})`} d="M0 0L-190 -1700H190Z" fill={b} />)}</g></g>
);
const Mentira: React.FC = () => {
	const f = useCurrentFrame(), d = enDos(f);
	const ya = f >= 18;
	const salto = ya ? Math.max(0, Math.sin(Math.min(1, (d - 18) / 16) * Math.PI)) * 84 : 0;
	const v = vaiven(d, 2);
	if (!ya)
		return (
			<AbsoluteFill style={{scale: String(va(f, 0, 18, 1, 1.12))}}>
				<Lienzo><rect width={ANCHO} height={ALTO} fill="#1f0e44" /><Persona quien="el" ropa="pijama" medio x={540} y={2560} escala={2.05} cara="picaro" pose={{izq: [-10, -5], der: [10, 5], cabeza: va(f, 0, 14, 0, -5)}} /></Lienzo>
			</AbsoluteFill>
		);
	return (
		<AbsoluteFill style={{scale: String(1 + 0.05 * Math.exp(-(f - 18) / 5))}}>
			<Lienzo>
				<Rayos f={f} />
				<ellipse cx={540} cy={1668} rx={300 - salto * 1.1} ry={34} fill={TINTA} opacity={0.5} />
				<Persona quien="el" x={540} y={1660} escala={1.12} cara={f < 40 ? 'feliz' : 'picaro'} pose={{sube: salto, aplasta: salto > 2 ? -0.04 : 0.03 * pulso(d), izq: salto > 20 ? [-140, -165] : [-62 + v * 6, 40], der: salto > 20 ? [140, 165] : [62 + v * 6, 150], piernaIzq: salto > 20 ? [-38, 20] : [-13, -4], piernaDer: salto > 20 ? [38, -20] : [13, 4], cabeza: v * 5, torso: v * 2}} />
				<g transform={`translate(${va(f, 18, 44, 540, 1500)} ${va(f, 18, 44, 1500, 700)}) rotate(${va(f, 18, 44, 0, 160)})`} opacity={f < 46 ? 1 : 0}>
					<path d="M-420 -160Q-200 -260 0 -170Q220 -260 420 -150Q460 40 400 190Q180 120 0 200Q-220 130 -410 190Q-460 20 -420 -160Z" fill="#6d3fe0" stroke={TINTA} strokeWidth={12} /><path d="M-420 -160Q-200 -260 0 -170Q220 -260 420 -150L424 -90Q220 -190 0 -108Q-200 -200 -428 -96Z" fill="#d6ccff" stroke={TINTA} strokeWidth={10} />
				</g>
			</Lienzo>
			<Cartel lineas={['Mentira.']} en={20} tam={262} y={270} />
		</AbsoluteFill>
	);
};

// ── 3 · Bus ─────────────────────────────────────────────────────────────────
const Fondo: React.FC<{f: number; v: number; y: number; color: string; semilla: number; altos: [number, number]; luz?: boolean}> = ({f, v, y, color, semilla, altos, luz}) => {
	const r = azar(semilla), piezas = Array.from({length: 12}, () => ({w: 110 + r() * 130, h: altos[0] + r() * (altos[1] - altos[0]), q: r()}));
	const largo = piezas.reduce((a, p) => a + p.w, 0), dx = (f * v) % largo;
	let x = -dx;
	return <g>{[...piezas, ...piezas].map((p, i) => { const x0 = x; x += p.w; if (x0 > ANCHO || x < 0) return null; return <g key={i}><rect x={x0} y={y - p.h} width={p.w + 2} height={p.h} fill={color} />{luz ? [0, 1, 2, 3, 4, 5].map((k) => ((k * 7 + Math.floor(p.q * 10)) % 3 ? null : <rect key={k} x={x0 + 24 + (k % 2) * 50} y={y - p.h + 34 + Math.floor(k / 2) * 66} width={26} height={34} fill="#c4b5fd" opacity={0.75} />)) : null}</g>; })}</g>;
};
const Extra: React.FC<{x: number; y: number; d: number; i: number; color: string; e?: number; manos?: boolean}> = ({x, y, d, i, color, e = 1, manos}) => {
	const v = vaiven(d, 2, i * 0.27), s = pulso(d + i * 3) * 14;
	return (
		<g transform={`translate(${x + v * 9} ${y - s}) scale(${e}) rotate(${v * 5})`} stroke={TINTA} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round">
			{manos ? <path d={`M-52 70L${-84 + v * 12} -40M52 70L${80 + v * 14} -52`} fill="none" stroke={TINTA} strokeWidth={40} /> : null}
			{manos ? <path d={`M-52 70L${-84 + v * 12} -40M52 70L${80 + v * 14} -52`} fill="none" stroke={color} strokeWidth={24} /> : null}
			<path d="M-70 230Q-80 70 0 64Q80 70 70 230Z" fill={color} />
			<circle r={56} fill={['#d9977a', '#edb394', '#a86a52', '#c98a6c'][i % 4]} />
			<path d={i % 3 === 0 ? 'M-60 0Q-70 -72 0 -72Q70 -72 60 0Q30 -34 -60 0Z' : i % 3 === 1 ? 'M-62 60Q-86 -78 0 -78Q86 -78 62 60Q52 -30 0 -34Q-52 -30 -62 60Z' : 'M-60 -14Q-50 -84 0 -78Q50 -84 60 -14Q0 -44 -60 -14Z'} fill={['#2a1531', '#5b2fd0', '#38204f'][i % 3]} />
			{i % 3 === 2 ? <path d="M-54 14Q-50 56 0 57Q50 56 54 14Q30 26 0 16Q-30 26 -54 14Z" fill="#2a1531" strokeWidth={0} /> : null}
			<path d="M-26 4q9 -11 18 0M10 4q9 -11 18 0" fill="none" strokeWidth={7} />
			<path d="M-14 26Q0 40 16 26Z" fill="#fff" strokeWidth={6} />
		</g>
	);
};
const Bus: React.FC = () => {
	const f = useCurrentFrame(), d = enDos(f);
	const bx = va(f, 0, 30, -1500, -330) + va(f, 30, 144, 0, -190, (t) => t) + va(f, 128, 144, 0, 900, (t) => t * t * t), by = -10 * pulso(d) + Math.sin(d * 1.3) * 3;
	const rueda = (x: number) => <g transform={`translate(${x} 1490)`}><circle r={104} fill={TINTA} /><circle r={58} fill="#d6ccff" /><g transform={`rotate(${f * 19})`}><path d={estrella(52, 0.3)} fill="#5b2fd0" /></g></g>;
	return (
		<AbsoluteFill>
			<Lienzo>
				<rect width={ANCHO} height={ALTO} fill={NOCHE} />
				<rect y={700} width={ANCHO} height={700} fill={MEDIA} opacity={0.7} />
				<Cielo f={f} /><circle cx={850} cy={740} r={92} fill="#f1edfa" /><circle cx={822} cy={716} r={16} fill="#d6ccff" /><circle cx={880} cy={768} r={22} fill="#d6ccff" />
				<Fondo f={f} v={3} y={1420} color="#2b1460" semilla={3} altos={[280, 520]} luz />
				<Fondo f={f} v={9} y={1450} color="#1b0b3d" semilla={8} altos={[90, 220]} />
				<rect y={1440} width={ANCHO} height={480} fill="#1a0f30" /><rect y={1440} width={ANCHO} height={14} fill="#4c2b9a" />
				{Array.from({length: 6}, (_, i) => <rect key={i} x={((i * 260 - f * 30) % 1560 + 1560) % 1560 - 240} y={1690} width={150} height={20} rx={8} fill={COLOR.cromo} />)}
				<g transform={`translate(${bx} ${by})`}>
					<ellipse cx={850} cy={1590} rx={820} ry={26} fill="#000" opacity={0.5} />
					<path d="M60 1500V1010Q60 920 150 920H1500Q1590 920 1610 1010L1660 1270Q1668 1300 1668 1330V1460Q1668 1500 1628 1500Z" fill="#7c4bf0" stroke={TINTA} strokeWidth={14} strokeLinejoin="round" />
					<path d="M60 1310H1666V1400H60Z" fill="#d6ccff" stroke={TINTA} strokeWidth={10} />
					<rect x={110} y={980} width={1300} height={270} rx={30} fill="#2a1358" stroke={TINTA} strokeWidth={12} />
					<clipPath id="vidrio"><rect x={116} y={960} width={1288} height={284} rx={26} /></clipPath>
					<g clipPath="url(#vidrio)">
						<rect x={110} y={980} width={1300} height={270} fill="#5b2fd0" opacity={0.5 + 0.4 * pulso(d, 3)} />
						{[190, 385, 1130, 1320].map((x, i) => <Extra key={x} x={x} y={1130} d={d} i={i} color={['#a78bfa', '#f1edfa', '#8b5cf6', '#c4b5fd'][i]} e={1.15} manos />)}
						<Persona quien="el" medio x={760} y={1590} escala={0.68} cara="feliz" pose={{izq: [-150 + 14 * vaiven(d, 1), -170], der: [146 + 14 * vaiven(d, 1), 172], cabeza: 9 * vaiven(d, 2), torso: 5 * vaiven(d, 2)}} />
					</g>
					{[300, 500, 1010, 1215].map((x) => <rect key={x} x={x - 6} y={980} width={14} height={270} fill={TINTA} />)}
					<path d="M1452 990H1530Q1550 990 1556 1012L1604 1250H1452Z" fill="#c4b5fd" stroke={TINTA} strokeWidth={12} strokeLinejoin="round" />
					<circle cx={1626} cy={1440} r={30} fill="#fff" stroke={TINTA} strokeWidth={10} /><path d="M1650 1430L2300 1330V1640Z" fill="#fff" opacity={0.16} />
					<text x={800} y={1378} textAnchor="middle" fontFamily={FUENTE} fontWeight={900} fontSize={64} fill={TINTA} style={{fontStretch: '125%'}}>MALA COSTUMBRE</text>
					{rueda(380)}{rueda(1310)}
				</g>
			</Lienzo>
			<Cartel lineas={['22 hs.', 'El bus sale', 'de Moreno']} en={[6, 24, 36]} tam={176} y={240} />
		</AbsoluteFill>
	);
};

// ── 4 · Pileta ──────────────────────────────────────────────────────────────
const Quinta: React.FC<{f: number; pista?: boolean}> = ({f, pista = true}) => {
	const d = enDos(f), p = pulso(d, 3);
	return (
		<g>
			<rect width={ANCHO} height={ALTO} fill={NOCHE} />
			<Cielo f={f} semilla={11} n={30} alto={760} />
			{[-1, 1].map((l) => [0, 1].map((i) => <path key={`${l}${i}`} transform={`translate(${540 + l * 180} 1090) rotate(${l * (18 + i * 22) + 13 * vaiven(f, 4, i * 0.3)})`} d="M0 0L-70 -1200H70Z" fill={i ? COLOR.violeta : COLOR.cromo} opacity={0.13 + 0.1 * p} />))}
			{[[60, 1.2], [230, 0.9], [880, 1], [1040, 1.25]].map(([x, e], i) => <g key={i} transform={`translate(${x} 1120) scale(${e})`}><rect x={-14} y={-160} width={28} height={180} fill="#1b0b3d" /><circle cy={-240} r={130} fill="#1b0b3d" /><circle cx={-90} cy={-170} r={90} fill="#1b0b3d" /><circle cx={90} cy={-180} r={96} fill="#1b0b3d" /></g>)}
			<g>
				<path d="M300 1120V850L540 740L780 850V1120Z" fill="#2f1669" stroke={TINTA} strokeWidth={12} strokeLinejoin="round" />
				<path d="M260 866L540 736L820 866" fill="none" stroke="#6d3fe0" strokeWidth={30} strokeLinejoin="round" strokeLinecap="round" />
				<rect x={350} y={900} width={380} height={210} fill="#0e0620" /><Extra x={540} y={960} d={d} i={0} color="#8b5cf6" e={0.9} manos />
				<rect x={380} y={1040} width={320} height={84} fill="#d6ccff" stroke={TINTA} strokeWidth={10} /><path transform="translate(540 1082)" d={estrella(34)} fill="#5b2fd0" />
				{[318, 762].map((x) => <g key={x}><rect x={x - 50} y={970} width={100} height={154} rx={10} fill="#1d1036" stroke={TINTA} strokeWidth={10} /><circle cx={x} cy={1074} r={30 + 7 * p} fill="#8b5cf6" /><circle cx={x} cy={1006} r={16 + 3 * p} fill="#d6ccff" /></g>)}
			</g>
			<path d="M-20 800Q270 930 540 830Q810 930 1100 800" fill="none" stroke={TINTA} strokeWidth={8} />
			{Array.from({length: 13}, (_, i) => { const x = 30 + i * 85, u = x / 540, y = 800 + 92 * Math.sin((u % 1) * Math.PI) + (u % 2) * 0; const on = (i + Math.floor(f / GOLPE)) % 2; return <circle key={i} cx={x} cy={y + 16} r={17} fill={on ? '#fff' : COLOR.lila} stroke={TINTA} strokeWidth={6} />; })}
			<rect y={1116} width={ANCHO} height={900} fill="#3a1c80" />
			{pista ? Array.from({length: 9}, (_, i) => <Extra key={i} x={40 + i * 126} y={1090 + (i % 2) * 40} d={d} i={i} color={['#8b5cf6', '#f1edfa', '#5b2fd0', '#a78bfa', '#d6ccff'][i % 5]} e={0.92} manos={i % 2 === 0} />) : null}
			{/* La pileta */}
			<path d="M-60 1330Q540 1270 1140 1330V1640Q540 1700 -60 1640Z" fill="#f1edfa" stroke={TINTA} strokeWidth={12} />
			<path d="M-60 1366Q540 1306 1140 1366V1606Q540 1664 -60 1606Z" fill="#6d5cff" stroke={TINTA} strokeWidth={10} />
			{Array.from({length: 11}, (_, i) => <path key={i} transform={`translate(${((i * 263 + Math.sin(d / 16 + i) * 30) % 1080)} ${1400 + (i * 47) % 180})`} d="M-60 0q20 -16 40 0t40 0t40 0" fill="none" stroke="#c4b5fd" strokeWidth={9} strokeLinecap="round" />)}
		</g>
	);
};
const Flotador: React.FC<{x: number; y: number; d: number; i: number}> = ({x, y, d, i}) => (
	<g transform={`translate(${x} ${y + 8 * vaiven(d, 4, i * 0.4)}) rotate(${5 * vaiven(d, 4, i * 0.3)})`}>
		<Extra x={0} y={-134} d={d} i={i + 1} color={['#d6ccff', '#8b5cf6'][i % 2]} e={0.95} manos />
		<path d="M-140 40Q-140 -10 0 -10Q140 -10 140 40Q140 92 0 92Q-140 92 -140 40Z" fill="#f1edfa" stroke={TINTA} strokeWidth={11} />
		{[-96, -34, 34, 96].map((a, k) => <path key={a} d={`M${a - 18} ${k % 3 ? -6 : 2}L${a - 10} 88L${a + 22} 88L${a + 16} ${k % 3 ? -6 : 2}Z`} fill="#8b5cf6" />)}
		<path d="M-96 22Q0 48 96 22" fill="none" stroke={TINTA} strokeWidth={9} strokeLinecap="round" />
	</g>
);
const baile = (d: number, fase = 0): Pose => {
	const v = vaiven(d, 2, fase), w = vaiven(d, 1, fase);
	return {torso: v * 7, cabeza: -v * 9, aplasta: 0.035 * pulso(d), piernaIzq: [-14 + v * 8, -4 - Math.max(0, v) * 30], piernaDer: [14 + v * 8, 4 + Math.max(0, -v) * 30], izq: [-128 + w * 12, -160 + v * 14], der: [118 + w * 10, 164 + v * 10]};
};
const Pileta: React.FC = () => {
	const f = useCurrentFrame(), d = enDos(f);
	const splash = f - 72;
	return (
		<AbsoluteFill>
			<AbsoluteFill style={{scale: String(va(f, 0, 144, 1.14, 1.0, (t) => t) + 0.012 * pulso(f)), transformOrigin: '50% 70%'}}>
				<Lienzo>
					<Quinta f={f} />
					<Flotador x={170} y={1490} d={d} i={0} /><Flotador x={930} y={1470} d={d} i={1} />
					{splash > 0 && splash < 30 ? Array.from({length: 14}, (_, i) => { const a = -Math.PI * (0.12 + 0.76 * (i / 13)), v = 24 + (i * 7) % 14; return <path key={i} transform={`translate(${930 + Math.cos(a) * v * splash} ${1440 + Math.sin(a) * v * splash + 1.3 * splash * splash})`} d="M0 -26Q20 4 0 16Q-20 4 0 -26Z" fill="#d6ccff" stroke={TINTA} strokeWidth={6} />; }) : null}
					<path d="M-20 1700Q540 1650 1100 1700V1940H-20Z" fill="#2a1358" stroke={TINTA} strokeWidth={12} />
					<ellipse cx={540} cy={1778} rx={250} ry={30} fill="#000" opacity={0.45} />
					<Persona quien="el" x={540} y={1772} escala={1.02} cara={f % 72 > 44 ? 'picaro' : 'feliz'} pose={{...baile(d), manoIzq: 'vaso', manoDer: 'abanico'}} />
				</Lienzo>
			</AbsoluteFill>
			<Cartel lineas={['Pileta.']} en={2} hasta={36} tam={260} y={260} />
			<Cartel lineas={['Reggaetón.']} en={36} hasta={72} tam={204} y={280} />
			<Cartel lineas={['Vaso y', 'abanico.']} en={72} tam={226} y={236} />
		</AbsoluteFill>
	);
};

// ── 5 · Celular ─────────────────────────────────────────────────────────────
const Celular: React.FC = () => {
	const f = useCurrentFrame(), d = enDos(f);
	const vib = (f > 6 && f < 20) || (f > 88 && f < 97) ? Math.sin(f * 2.6) * 9 : 0;
	const pista = va(f, 117, 130, 0, 1); // se corre el celular y se ve quién está atrás
	return (
		<AbsoluteFill>
			<AbsoluteFill style={{filter: `blur(${va(f, 0, 12, 0, 9) - pista * 6}px) brightness(${0.62 + pista * 0.25})`, scale: '1.12'}}>
				<Lienzo>
					<Quinta f={f} pista={false} />
					{[80, 250, 960].map((x, i) => <Extra key={x} x={x} y={1100} d={d} i={i} color={['#8b5cf6', '#f1edfa', '#5b2fd0'][i]} e={1} manos />)}
					<Persona quien="ella" x={800} y={1322} escala={0.66} cara="mira-abajo" pose={{izq: [-24, 50], der: [50, -64], manoDer: 'celular', cabeza: -6}} />
					<radialGradient id="luz-ella"><stop offset="0" stopColor="#fff" stopOpacity={0.9} /><stop offset="1" stopColor="#d6ccff" stopOpacity={0} /></radialGradient><circle cx={838} cy={985} r={200} fill="url(#luz-ella)" opacity={0.35 + 0.2 * Math.sin(f / 5)} />
				</Lienzo>
			</AbsoluteFill>
			<AbsoluteFill style={{translate: `${vib - pista * 330}px ${va(f, 0, 16, 1500, 0, rebote) + pista * 90}px`, rotate: `${-3 + vib * 0.15 - pista * 9}deg`, transformOrigin: '50% 80%'}}>
				<div style={{position: 'absolute', left: 170, top: 580, width: 740, height: 1180, borderRadius: 96, background: '#0b0614', border: `14px solid ${TINTA}`, boxShadow: '0 0 0 8px #8b5cf6, 0 40px 120px rgba(0,0,0,.6)'}}>
					<div style={{position: 'absolute', inset: 22, borderRadius: 66, background: '#241049', overflow: 'hidden'}}>
						<div style={{height: 150, background: '#5b2fd0', display: 'flex', alignItems: 'center', gap: 26, padding: '0 40px', color: '#fff', fontFamily: FUENTE, fontWeight: 800, fontSize: 56}}>
							<svg width={92} height={92} viewBox="-150 -300 300 300"><circle cy={-150} r={150} fill="#d6ccff" /><g transform="scale(.8) translate(0 -10)"><path d="M-136 -100Q-170 -280 0 -306Q170 -280 136 -100L110 0H-110Z" fill="#38204f" /><circle cy={-140} r={92} fill="#edb394" /></g></svg>
							Amor
						</div>
					</div>
					<Globo texto="¿Dormís?" en={12} y={230} x0={56} x1={56} tam={66} />
					<Globo mio texto="Re dormido" en={66} y={430} x0={56} x1={56} tam={66} />
					<Escribiendo desde={76} hasta={92} y={640} x={56} />
					<Globo texto="Jaja, yo también" en={92} y={630} x0={50} x1={0} tam={56} />
				</div>
				<svg width={ANCHO} height={ALTO} style={{position: 'absolute', overflow: 'visible'}}>
					{[0, 1, 2, 3].map((i) => <rect key={i} x={118} y={1240 + i * 104} width={118} height={88} rx={44} fill="#d9977a" stroke={TINTA} strokeWidth={11} />)}
					<path d={`M960 1960L950 1420Q${930 - (f > 40 && f < 64 ? 26 * (Math.floor(f / 3) % 2) : 0)} 1240 846 1250Q800 1262 838 1340L856 1560L790 1960Z`} fill="#d9977a" stroke={TINTA} strokeWidth={11} strokeLinejoin="round" />
				</svg>
			</AbsoluteFill>
			<Cartel lineas={['Y justo', 'me escribe']} en={8} hasta={117} tam={176} y={230} />
			<Cartel lineas={['Pará…']} en={124} tam={250} y={250} />
		</AbsoluteFill>
	);
};

// ── 6 · Encuentro ───────────────────────────────────────────────────────────
const Encuentro: React.FC = () => {
	const f = useCurrentFrame(), d = enDos(f);
	if (f < 72) {
		const giro = f < 18, susto = f >= 18;
		const tiembla = susto && f < 40 ? Math.sin(d * 2.1) * 6 : 0;
		return (
			<AbsoluteFill style={{scale: String(susto ? 1.06 + va(f, 18, 72, 0, 0.05, (t) => t) : 1)}}>
				<Lienzo>
					{susto ? <Rayos f={0} a="#2a1358" b="#3a1c80" cy={1150} /> : <Quinta f={0} pista={false} />}
					<Persona quien="el" medio x={270 + tiembla} y={2385} escala={1.34} espejo={giro && f < 9} cara={susto ? 'susto' : 'normal'} pose={susto ? {izq: [-26, -168], der: [16, 166], cabeza: -6, torso: -3} : {izq: [-20, -40], der: [30, 150], manoDer: 'abanico'}} />
					<Persona quien="ella" medio x={810 - tiembla} y={2385} escala={1.34} espejo={!(giro && f < 9)} cara={susto ? 'susto' : 'normal'} pose={susto ? {izq: [-26, -168], der: [16, 166], cabeza: -6, torso: -3} : {izq: [-20, -40], der: [30, 150], manoDer: 'vaso'}} />
					{susto ? <g transform={`translate(540 ${900}) scale(${va(f, 18, 30, 0, 1, rebote)})`}><path d="M-20 -150H20L10 20H-10Z" fill="#fff" stroke={TINTA} strokeWidth={12} strokeLinejoin="round" /><circle cy={66} r={24} fill="#fff" stroke={TINTA} strokeWidth={12} /></g> : null}
				</Lienzo>
				<Cartel lineas={['¿¡Vos no', 'dormías!?']} en={20} tam={192} y={250} />
			</AbsoluteFill>
		);
	}
	const g = f - 72, e = d - 72;
	return (
		<AbsoluteFill style={{scale: String(1 + 0.05 * Math.exp(-g / 5) + 0.012 * pulso(g))}}>
			<Lienzo>
				<Quinta f={f} />
				<path d="M-20 1640Q540 1590 1100 1640V1940H-20Z" fill="#2a1358" stroke={TINTA} strokeWidth={12} />
				<ellipse cx={310} cy={1744} rx={210} ry={26} fill="#000" opacity={0.45} /><ellipse cx={780} cy={1744} rx={200} ry={26} fill="#000" opacity={0.45} />
				<Persona quien="el" x={310} y={1738} escala={0.98} cara="feliz" pose={{...baile(e), manoIzq: 'abanico'}} />
				<Persona quien="ella" x={780} y={1738} escala={0.96} cara="feliz" espejo pose={{...baile(e, 0.5), manoIzq: 'vaso'}} />
				{Array.from({length: 26}, (_, i) => { const r = azar(i + 40), x = r() * ANCHO, v = 9 + r() * 12, y = -80 + ((g * v + r() * 1500) % 1700); return <rect key={i} x={-11} y={-18} width={22} height={36} transform={`translate(${x} ${y}) rotate(${g * (4 + r() * 8)})`} fill={['#fff', '#d6ccff', '#8b5cf6'][i % 3]} stroke={TINTA} strokeWidth={5} />; })}
			</Lienzo>
			<Cartel lineas={['Bueno.', 'Ya estamos.']} en={[74, 90]} tam={184} y={246} />
		</AbsoluteFill>
	);
};

// ── 7 · Cierre ──────────────────────────────────────────────────────────────
export const Cierre: React.FC<PropsHistoria & {apuro?: number}> = (p) => {
	const f = useCurrentFrame(), k = pulso(f);
	const linea = (cuando: number): React.CSSProperties => { const en = cuando * (p.apuro ?? 1); return {opacity: va(f, en, en + 8, 0, 1), translate: `0 ${va(f, en, en + 14, 50, 0)}px`}; };
	return (
		<AbsoluteFill style={{background: '#000'}}>
			{[HUMO.a, HUMO.b].map((h, i) => <AbsoluteFill key={h} style={{backgroundImage: `url(${h})`, backgroundSize: `${1500 + i * 400}px`, backgroundPosition: `${f * (i ? -1.4 : 1)}px ${f * 0.6}px`, opacity: 0.3 + 0.08 * k, mixBlendMode: 'screen'}} />)}
			<Img src={LOGO.halo} style={{position: 'absolute', left: -50, top: 225, width: 1180, opacity: 0.4 + 0.35 * k, mixBlendMode: 'screen'}} />
			<Img src={LOGO.src} style={{position: 'absolute', left: 60, top: 300, width: 960, scale: String(va(f, 0, 16, 1.5, 1, rebote) * (1 + 0.018 * k)), filter: `brightness(${va(f, 0, 14, 2.4, 1) + 0.15 * k})`}} />
			<div style={{position: 'absolute', top: 880, left: 60, right: 60, textAlign: 'center', color: '#fff', fontFamily: FUENTE}}>
				<div style={{...vozDeFlyer, fontWeight: 900, fontSize: 224, ...linea(12)}}>{p.dia}</div>
				<div style={{...vozDeFlyer, fontWeight: 900, fontSize: 104, color: COLOR.cromo, marginTop: 14, ...linea(20)}}>{p.lugar}</div>
				<div style={{fontWeight: 600, fontSize: 46, marginTop: 34, lineHeight: 1.3, ...linea(30)}}>{p.hora}<br />{p.bus}</div>
				<div style={{display: 'inline-block', marginTop: 50, background: COLOR.cromo, color: '#120a1f', borderRadius: 999, padding: '28px 50px', fontWeight: 800, fontSize: 50, ...linea(42)}}>{p.web}</div>
				<div style={{fontWeight: 500, fontSize: 34, marginTop: 34, color: COLOR.violetaClaro, ...linea(50)}}>{p.legal}</div>
			</div>
		</AbsoluteFill>
	);
};

/** Paso de escena: la estrella del logo se abre y tapa el corte. */
const PasoEstrella: React.FC = () => {
	const f = useCurrentFrame(), abre = va(f, 0, 9, 0, 1, (t) => t * t), cierra = va(f, 9, 18, 0, 1);
	return <Lienzo><path transform="translate(540 960)" fillRule="evenodd" d={`${estrella(4200 * abre, 0.3)}${cierra > 0 ? estrella(4200 * cierra, 0.3) : ''}`} fill={COLOR.cromo} /></Lienzo>;
};

export const Historia: React.FC<PropsHistoria> = (p) => {
	const E = ESCENAS;
	return (
		<AbsoluteFill style={{background: '#000'}}>
			{p.conAudio ? <Audio src={staticFile('audio/historia-dormir.wav')} /> : null}
			<Sequence name="1 Cama" from={E.cama.desde} durationInFrames={E.cama.dura}><Cama /></Sequence>
			<Sequence name="2 Mentira" from={E.mentira.desde} durationInFrames={E.mentira.dura}><Mentira /></Sequence>
			<Sequence name="3 Bus" from={E.bus.desde} durationInFrames={E.bus.dura}><Bus /></Sequence>
			<Sequence name="4 Pileta" from={E.pileta.desde} durationInFrames={E.pileta.dura}><Pileta /></Sequence>
			<Sequence name="5 Celular" from={E.celular.desde} durationInFrames={E.celular.dura}><Celular /></Sequence>
			<Sequence name="6 Encuentro" from={E.encuentro.desde} durationInFrames={E.encuentro.dura}><Encuentro /></Sequence>
			<Sequence name="7 Cierre" from={E.cierre.desde} durationInFrames={E.cierre.dura}><Cierre {...p} /></Sequence>
			{[E.bus.desde, E.pileta.desde, E.cierre.desde].map((c) => <Sequence key={c} name="Estrella" from={c - 9} durationInFrames={18}><PasoEstrella /></Sequence>)}
		</AbsoluteFill>
	);
};
