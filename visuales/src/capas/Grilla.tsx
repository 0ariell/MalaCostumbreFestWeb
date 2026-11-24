// Piso de club: grilla cromada en perspectiva que avanza una línea por beat (32 por loop: cierra exacto).
import React from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {useEnergia} from '../lib/ritmo';
import {COLOR} from '../lib/marca';

export const Grilla: React.FC<{
	/** Altura del horizonte, en fracción del alto. */
	horizonte: number;
	/** Columnas visibles a lo ancho del borde de abajo. */
	columnas?: number;
	/** Cuánto "baja" la cámara (más = líneas más separadas cerca). */
	profundidad?: number;
	opacidad?: number;
}> = ({horizonte, columnas = 14, profundidad = 1, opacidad = 1}) => {
	const {width: W, height: H} = useVideoConfig();
	const E = useEnergia();
	const b = E.b;
	const yH = H * horizonte;
	const alto = H - yH;
	const k = E.bombo(5);
	const brillo = opacidad * (0.45 + 0.35 * k + 0.6 * E.fogonazo + 0.3 * E.mitad);
	const grosor = Math.max(1.5, Math.min(W, H) / 900);

	// Líneas horizontales: z = n + (1 - fase); y = horizonte + alto * profundidad / z
	const fase = E.suave ? (b / 2) % 1 : b % 1; // suave: una línea cada 2 beats
	const horizontales: {y: number; o: number}[] = [];
	for (let n = 0; n < 40; n++) {
		const z = n + 1 - fase + 0.0001;
		const y = yH + (alto * 0.9 * profundidad) / z;
		if (y > H + 4) continue;
		const cerca = Math.min(1, (y - yH) / alto);
		horizontales.push({y, o: Math.pow(cerca, 0.8) * (z < 1.15 ? z / 1.15 : 1)});
	}

	const cx = W / 2;
	const verticales: number[] = [];
	const paso = (W * 1.6) / columnas;
	for (let i = -columnas * 1.4; i <= columnas * 1.4; i++) verticales.push(cx + i * paso);

	return (
		<AbsoluteFill style={{mixBlendMode: 'screen', opacity: Math.min(1, brillo)}}>
			<svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
				<defs>
					<linearGradient id="grilla-fade" x1="0" y1={yH} x2="0" y2={H} gradientUnits="userSpaceOnUse">
						<stop offset="0" stopColor={COLOR.cromo} stopOpacity={0} />
						<stop offset="0.25" stopColor={COLOR.cromo} stopOpacity={0.5} />
						<stop offset="1" stopColor={COLOR.cromo} stopOpacity={1} />
					</linearGradient>
					<linearGradient id="grilla-piso" x1="0" y1={yH} x2="0" y2={H} gradientUnits="userSpaceOnUse">
						<stop offset="0" stopColor={COLOR.violeta} stopOpacity={0.3} />
						<stop offset="0.3" stopColor={COLOR.violetaHondo} stopOpacity={0.08} />
						<stop offset="1" stopColor="#000" stopOpacity={0} />
					</linearGradient>
					<linearGradient id="grilla-horizonte" x1="0" y1={yH - alto * 0.12} x2="0" y2={yH + alto * 0.12} gradientUnits="userSpaceOnUse">
						<stop offset="0" stopColor={COLOR.violeta} stopOpacity={0} />
						<stop offset="0.5" stopColor={COLOR.cromo} stopOpacity={0.55} />
						<stop offset="1" stopColor={COLOR.violeta} stopOpacity={0} />
					</linearGradient>
				</defs>
				<rect x={0} y={yH} width={W} height={alto} fill="url(#grilla-piso)" />
				<g stroke="url(#grilla-fade)" fill="none">
					{verticales.map((x, i) => (
						<line key={`v${i}`} x1={cx + (x - cx) * 0.02} y1={yH} x2={cx + (x - cx) * 2.2} y2={H + alto * 1.2} strokeWidth={grosor} />
					))}
				</g>
				{horizontales.map((l, i) => (
					<g key={`h${i}`}>
						<line x1={0} x2={W} y1={l.y} y2={l.y} stroke={COLOR.violeta} strokeOpacity={l.o * 0.35} strokeWidth={grosor * 5} />
						<line x1={0} x2={W} y1={l.y} y2={l.y} stroke={COLOR.cromo} strokeOpacity={l.o * 0.9} strokeWidth={grosor} />
					</g>
				))}
				<rect x={0} y={yH - alto * 0.12} width={W} height={alto * 0.24} fill="url(#grilla-horizonte)" />
				<line x1={0} x2={W} y1={yH} y2={yH} stroke={COLOR.blancoLila} strokeOpacity={0.9} strokeWidth={grosor * 1.2} />
			</svg>
		</AbsoluteFill>
	);
};
