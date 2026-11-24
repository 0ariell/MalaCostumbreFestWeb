// Flashes, estrobo, onda expansiva, viñeta y el "golpe de cámara" que comparten todos los formatos.
import React from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {COLOR} from '../lib/marca';
import {BEATS_POR_LOOP, desde, useEnergia} from '../lib/ritmo';

/** Fogonazo del loop + golpe de mitad + ráfagas de estrobo, medidos (nunca blanco pleno sostenido). */
export const Flash: React.FC<{centro?: string; forma?: string}> = ({centro = '50% 42%', forma = '70% 60%'}) => {
	const E = useEnergia();
	const f = E.fogonazo;
	const m = E.mitad;
	const e = E.estrobo;
	const o = Math.min(0.75, 0.62 * f + 0.38 * m + 0.3 * e);
	if (o < 0.01) return null;
	// Estallido: centro blanco que cae a violeta (no un velo gris parejo), más un velo leve en toda la pantalla
	return (
		<>
			<AbsoluteFill
				style={{
					mixBlendMode: 'screen',
					opacity: Math.min(1, o * 1.3),
					background: `radial-gradient(ellipse ${forma} at ${centro}, #ffffff 0%, ${COLOR.cromo} 25%, rgba(139,92,246,0.55) 55%, rgba(59,31,122,0.2) 100%)`,
				}}
			/>
			<AbsoluteFill style={{background: '#efeaff', opacity: o * 0.35, mixBlendMode: 'screen'}} />
		</>
	);
};

/** Anillo de luz que se expande desde el logo en los golpes grandes. */
export const Onda: React.FC<{x: number; y: number; radio: number}> = ({x, y, radio}) => {
	const E = useEnergia();
	const b = E.b;
	const {width: W, height: H} = useVideoConfig();
	if (E.suave) return null; // en el estilo suave no hay anillos de golpe
	const ondas = [
		{d: desde(b, 0, BEATS_POR_LOOP), fuerza: 1},
		{d: desde(b, 16, BEATS_POR_LOOP), fuerza: 0.8},
		{d: desde(b, 8, 16), fuerza: 0.4},
	].filter((o) => o.d < 1.6);
	if (ondas.length === 0) return null;
	return (
		<AbsoluteFill style={{mixBlendMode: 'screen'}}>
			<svg width={W} height={H}>
				{ondas.map((o, i) => {
					const p = o.d / 1.6;
					const r = radio * (0.3 + 1.7 * (1 - Math.pow(1 - p, 3)));
					return (
						<g key={i} opacity={o.fuerza * (1 - p)}>
							<circle cx={x} cy={y} r={r} fill="none" stroke={COLOR.violeta} strokeWidth={radio * 0.09 * (1 - p)} opacity={0.5} />
							<circle cx={x} cy={y} r={r} fill="none" stroke={COLOR.cromo} strokeWidth={radio * 0.012} />
						</g>
					);
				})}
			</svg>
		</AbsoluteFill>
	);
};

/** Luz cenital violeta que respira con el bombo (da profundidad detrás del logo). */
export const LuzCentral: React.FC<{x: number; y: number; rx: number; ry: number}> = ({x, y, rx, ry}) => {
	const E = useEnergia();
	const o = 0.22 + 0.18 * E.bombo(3) + 0.4 * E.fogonazo + 0.25 * E.mitad;
	return (
		<AbsoluteFill
			style={{
				mixBlendMode: 'screen',
				opacity: Math.min(1, o),
				background: `radial-gradient(ellipse ${rx}px ${ry}px at ${x}px ${y}px, rgba(139,92,246,0.55) 0%, rgba(59,31,122,0.35) 45%, rgba(0,0,0,0) 100%)`,
			}}
		/>
	);
};

export const Vineta: React.FC<{fuerza?: number}> = ({fuerza = 0.75}) => (
	<AbsoluteFill
		style={{background: `radial-gradient(ellipse 75% 75% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,${fuerza}) 100%)`}}
	/>
);

/** "Golpe de cámara": un empujón chico en cada compás y uno grande en el fogonazo. */
export const Camara: React.FC<{children: React.ReactNode}> = ({children}) => {
	const E = useEnergia();
	const esc = 1 + 0.012 * E.golpe(0, 4, 4) + 0.004 * E.bombo(6) + 0.035 * E.fogonazo + 0.015 * E.mitad;
	return <AbsoluteFill style={{scale: String(esc)}}>{children}</AbsoluteFill>;
};

