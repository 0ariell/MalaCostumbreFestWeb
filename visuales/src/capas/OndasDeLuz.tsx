// Fase B de la marquesina: lo que reemplaza a las letras entre los logos.
// - Hilos de láser que ondulan (ondas senoidales) y "nacen" en el borde de un logo y mueren en el siguiente.
// - Estrellas ✦ que viajan sobre la onda de un logo al otro.
// - Un espectro de audio (barras espejadas) en la segunda mitad de la fase.
// - Una franja de luz que recorre todo el ancho cada 2 compases (y dispara el barrido de cada logo).
// Todo usa períodos que dividen al loop: empalma solo.
import React from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {COLOR} from '../lib/marca';
import {desde, suave, useEnergia, ventana} from '../lib/ritmo';
import {caminoEstrella} from './Estrella';

type Tramo = {a: number; z: number; tipo: 'entre' | 'borde-izq' | 'borde-der'};

const HILOS = [
	{lambda: 760, fase: 0, amp: 1, color: COLOR.violeta},
	{lambda: 540, fase: 0.33, amp: 0.75, color: COLOR.lila},
	{lambda: 980, fase: 0.6, amp: 0.55, color: COLOR.cromo},
	{lambda: 420, fase: 0.85, amp: 0.4, color: COLOR.violetaClaro},
];

export const OndasDeLuz: React.FC<{
	/** Centros de los logos (px) y medio ancho "ocupado" por cada logo. */
	logos: number[];
	medio: number;
	/** Ventana de la fase, en beats. */
	desdeBeat: number;
	hastaBeat: number;
	/** Cuándo aparece el espectro (beats). */
	espectro: [number, number];
}> = ({logos, medio, desdeBeat, hastaBeat, espectro}) => {
	const {width: W, height: H} = useVideoConfig();
	const E = useEnergia();
	const b = E.b;
	const I = ventana(b, desdeBeat, hastaBeat, 1.2);
	if (I <= 0.001) return null;
	const k = E.bombo(4);
	const Isp = ventana(b, espectro[0], espectro[1], 1);
	const cy = H / 2;

	const tramos: Tramo[] = [{a: 0, z: logos[0] - medio, tipo: 'borde-izq'}];
	for (let i = 0; i < logos.length - 1; i++) tramos.push({a: logos[i] + medio, z: logos[i + 1] - medio, tipo: 'entre'});
	tramos.push({a: logos[logos.length - 1] + medio, z: W, tipo: 'borde-der'});

	const env = (t: Tramo, x: number) => {
		const u = (x - t.a) / (t.z - t.a);
		if (t.tipo === 'entre') return Math.pow(Math.sin(Math.PI * u), 0.8);
		if (t.tipo === 'borde-izq') return 0.55 * Math.pow(1 - u, 0.6); // desde el borde de la pantalla hasta el logo
		return 0.55 * Math.pow(u, 0.6);
	};

	// La onda viaja de izquierda a derecha: una vuelta cada 2 beats
	const yHilo = (h: (typeof HILOS)[number], t: Tramo, x: number, j: number) => {
		const resp = 0.75 + 0.25 * Math.sin(((b / 8 + j * 0.25) * Math.PI * 2));
		const A = H * 0.3 * h.amp * resp * (0.85 + 0.15 * k);
		return cy + A * env(t, x) * Math.sin(2 * Math.PI * (x / h.lambda - b / 2 + h.fase));
	};

	const caminos: React.ReactNode[] = [];
	HILOS.forEach((h, j) => {
		tramos.forEach((t, ti) => {
			const pts: string[] = [];
			for (let x = t.a; x <= t.z + 0.1; x += 8) pts.push(`${x.toFixed(1)},${yHilo(h, t, x, j).toFixed(1)}`);
			const d = `M${pts.join(' L')}`;
			const o = I * (1 - 0.45 * Isp);
			caminos.push(
				<g key={`${j}-${ti}`} opacity={o} fill="none" strokeLinecap="round">
					<path d={d} stroke={h.color} strokeWidth={34} opacity={0.1} />
					<path d={d} stroke={h.color} strokeWidth={12} opacity={0.4} />
					<path d={d} stroke="#fff" strokeWidth={4} opacity={0.95} />
				</g>,
			);
		});
	});

	// Estrellas que viajan de un logo al siguiente, montadas en el primer hilo (3 por tramo, una vuelta cada 4 beats)
	const estrellas: React.ReactNode[] = [];
	tramos
		.filter((t) => t.tipo === 'entre')
		.forEach((t, ti) => {
			for (let n = 0; n < 3; n++) {
				const u = (((b / 4 + n / 3 + ti * 0.17) % 1) + 1) % 1;
				const x = t.a + u * (t.z - t.a);
				const y = yHilo(HILOS[0], t, x, 0);
				const vida = Math.sin(Math.PI * u);
				const s = H * 0.05 * (0.5 + 0.7 * vida);
				estrellas.push(
					<g key={`e${ti}-${n}`} transform={`translate(${x},${y}) scale(${s})`} opacity={I * vida}>
						<circle r={0.9} fill={COLOR.violeta} opacity={0.35} />
						<path d={caminoEstrella(1.5, 0.07)} fill="#fff" />
					</g>,
				);
			}
		});

	// Espectro: barras espejadas en los huecos entre logos
	const barras: React.ReactNode[] = [];
	if (Isp > 0.001) {
		tramos
			.filter((t) => t.tipo === 'entre')
			.forEach((t, ti) => {
				const paso = 26;
				const n = Math.floor((t.z - t.a) / paso);
				for (let i = 0; i < n; i++) {
					const x = t.a + (i + 0.5) * ((t.z - t.a) / n);
					const u = (x - t.a) / (t.z - t.a);
					const m = 1 + ((i * 7 + ti * 3) % 3 === 0 ? 1 : 0); // 1 o 2 golpes cada 2 beats
					const fase = ((i * 37 + ti * 11) % 17) / 17;
					const v = Math.pow(Math.abs(Math.sin(Math.PI * (b * m * 0.5 + fase))), 1.6);
					const alto = H * 0.36 * Math.pow(Math.sin(Math.PI * u), 0.7) * (0.18 + 0.82 * v) * (0.8 + 0.2 * k);
					barras.push(<rect key={`b${ti}-${i}`} x={x - 7} y={cy - alto} width={14} height={alto * 2} rx={7} fill="url(#espectro)" />);
				}
			});
	}

	// Franja de luz que recorre el ancho: cada 8 beats, en el 4, dura 2 beats
	const p = desde(b, 4, 8) / 2;
	const franjaX = p <= 1 ? (-0.1 + 1.2 * suave(p)) * W : null;

	return (
		<AbsoluteFill style={{mixBlendMode: 'screen'}}>
			<svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
				<defs>
					<linearGradient id="espectro" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stopColor={COLOR.violeta} stopOpacity={0.2} />
						<stop offset="0.35" stopColor={COLOR.lila} stopOpacity={0.85} />
						<stop offset="0.5" stopColor="#ffffff" stopOpacity={1} />
						<stop offset="0.65" stopColor={COLOR.lila} stopOpacity={0.85} />
						<stop offset="1" stopColor={COLOR.violeta} stopOpacity={0.2} />
					</linearGradient>
					<linearGradient id="franja" x1="0" y1="0" x2="1" y2="0">
						<stop offset="0" stopColor={COLOR.violeta} stopOpacity={0} />
						<stop offset="0.5" stopColor={COLOR.cromo} stopOpacity={0.55} />
						<stop offset="1" stopColor={COLOR.violeta} stopOpacity={0} />
					</linearGradient>
				</defs>
				{franjaX !== null ? <rect x={franjaX - 260} y={0} width={520} height={H} fill="url(#franja)" opacity={I} /> : null}
				<g opacity={Isp}>{barras}</g>
				{caminos}
				{estrellas}
			</svg>
		</AbsoluteFill>
	);
};
