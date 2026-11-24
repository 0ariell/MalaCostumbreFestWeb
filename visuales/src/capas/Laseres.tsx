// Haces de luz tipo láser que barren la pantalla. Cada abanico sale de un punto y oscila con un período en beats
// que divide al loop (4, 8 o 16), así el movimiento cierra.
import React from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {bombo, dembow, estrobo, fogonazo, useBeat} from '../lib/ritmo';

export type Abanico = {
	/** Origen en fracción del ancho/alto (puede estar fuera de cuadro). */
	x: number;
	y: number;
	/** Cantidad de haces. */
	haces: number;
	/** Ángulo central en grados (0 = hacia arriba, positivo = hacia la derecha). */
	angulo: number;
	/** Amplitud del barrido (grados) y su período (beats). */
	barrido: number;
	periodo: number;
	/** Separación entre haces (grados) y cuánto se abre/cierra con el doble de período. */
	apertura: number;
	abre?: number;
	fase?: number;
	color: string;
	/** Intensidad según el beat (0…1). Por defecto, siempre prendido. */
	activo?: (b: number) => number;
	/** Grosor del haz en el origen y en la punta, en fracción del lado menor. */
	grosor?: [number, number];
};

export const Laseres: React.FC<{abanicos: Abanico[]; intensidad?: number}> = ({abanicos, intensidad = 1}) => {
	const {width: W, height: H} = useVideoConfig();
	const b = useBeat();
	const largo = Math.hypot(W, H) * 1.1;
	const menor = Math.min(W, H);
	const pulso = 0.6 + 0.25 * bombo(b, 6) + 0.25 * dembow(b, 9) + 0.4 * estrobo(b) + 0.6 * fogonazo(b);

	const haces: React.ReactNode[] = [];
	const defs: React.ReactNode[] = [];
	abanicos.forEach((a, ai) => {
		const act = (a.activo ? a.activo(b) : 1) * intensidad * pulso;
		if (act <= 0.01) return;
		const fase = a.fase ?? 0;
		const centro = a.angulo + a.barrido * Math.sin(((b / a.periodo + fase) * Math.PI * 2));
		const ap = a.apertura + (a.abre ?? 0) * Math.sin(((b / (a.periodo * 2) + fase) * Math.PI * 2));
		const ox = a.x * W;
		const oy = a.y * H;
		const [g0, g1] = a.grosor ?? [0.002, 0.03];
		for (let i = 0; i < a.haces; i++) {
			const ang = ((centro + (i - (a.haces - 1) / 2) * ap) * Math.PI) / 180;
			const dx = Math.sin(ang);
			const dy = -Math.cos(ang);
			const px = -dy;
			const py = dx;
			const ex = ox + dx * largo;
			const ey = oy + dy * largo;
			const id = `haz-${ai}-${i}`;
			defs.push(
				<linearGradient key={id} id={id} x1={ox} y1={oy} x2={ex} y2={ey} gradientUnits="userSpaceOnUse">
					<stop offset="0" stopColor="#fff" stopOpacity={1} />
					<stop offset="0.08" stopColor={a.color} stopOpacity={0.95} />
					<stop offset="0.55" stopColor={a.color} stopOpacity={0.6} />
					<stop offset="1" stopColor={a.color} stopOpacity={0} />
				</linearGradient>,
			);
			const cono = (w0: number, w1: number) => {
				const a0 = (w0 * menor) / 2;
				const a1 = (w1 * menor) / 2;
				return `${ox + px * a0},${oy + py * a0} ${ex + px * a1},${ey + py * a1} ${ex - px * a1},${ey - py * a1} ${ox - px * a0},${oy - py * a0}`;
			};
			haces.push(
				<g key={id} opacity={Math.min(1, act)}>
					{/* luz volumétrica en el humo */}
					<polygon points={cono(g0 * 8, g1 * 3)} fill={`url(#${id})`} opacity={0.07} />
					<polygon points={cono(g0 * 2.5, g1)} fill={`url(#${id})`} opacity={0.3} />
					{/* núcleo */}
					<polygon points={cono(g0, g1 * 0.14)} fill={`url(#${id})`} opacity={1} />
					<polygon points={cono(g0 * 0.35, g1 * 0.04)} fill="#fff" opacity={0.55} />
				</g>,
			);
		}
	});

	return (
		<AbsoluteFill style={{mixBlendMode: 'screen'}}>
			<svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
				<defs>{defs}</defs>
				{haces}
			</svg>
		</AbsoluteFill>
	);
};
