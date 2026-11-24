// Video para redes con los datos de la fecha (historia 1080×1920 y posteo 1080×1350).
// Mismo fondo y logo que la marca; la información entra en el beat y queda a la vista casi todo el loop.
import React from 'react';
import {AbsoluteFill, Interactive, useVideoConfig} from 'remotion';
import {Aparece} from '../capas/Aparece';
import {Cinta} from '../capas/Cinta';
import {Grilla} from '../capas/Grilla';
import {Humo} from '../capas/Humo';
import {Laseres, type Abanico} from '../capas/Laseres';
import {Logo} from '../capas/Logo';
import {Camara, Flash, LuzCentral, Onda, Vineta} from '../capas/Luces';
import {Particulas} from '../capas/Particulas';
import {COLOR, vozDeFlyer, FUENTE} from '../lib/marca';
import {desde, suave, useBeat, ventana} from '../lib/ritmo';

export type PropsFecha = {
	bpm: number;
	/** Formato: define la diagramación (la historia deja libres arriba y abajo para la interfaz de Instagram). */
	formato: 'historia' | 'posteo';
	/** "X VINICIUS": con quién es la fecha. */
	colaboracion: string;
	dia: string;
	fecha: string;
	/** Línea chica bajo la fecha: hora y lugar. */
	horaYLugar: string;
	/** La entrada: nombre y detalle. */
	entrada: string;
	entradaDetalle: string;
	/** Llamado a la acción y link. */
	llamado: string;
	link: string;
	cinta: string[];
};

type Diagrama = {
	logo: {y: number; ancho: number};
	colab: {y: number; tam: number};
	dia: {y: number; tam: number};
	fecha: {y: number; tam: number};
	hora: {y: number; tam: number};
	placa: {y: number; tam: number};
	llamado: {y: number; tam: number};
	link: {y: number; tam: number};
	cinta: {y: number; tam: number};
	horizonte: number;
};

// Posiciones en fracción del alto; tamaños en px (ancho 1080).
const DIAGRAMA: Record<PropsFecha['formato'], Diagrama> = {
	historia: {
		logo: {y: 0.19, ancho: 860},
		colab: {y: 0.36, tam: 140},
		dia: {y: 0.445, tam: 100},
		fecha: {y: 0.528, tam: 280},
		hora: {y: 0.612, tam: 52},
		placa: {y: 0.697, tam: 72},
		llamado: {y: 0.785, tam: 52},
		link: {y: 0.83, tam: 50},
		cinta: {y: 0.935, tam: 64},
		horizonte: 0.74,
	},
	posteo: {
		logo: {y: 0.148, ancho: 660},
		colab: {y: 0.335, tam: 110},
		dia: {y: 0.42, tam: 80},
		fecha: {y: 0.51, tam: 220},
		hora: {y: 0.6, tam: 44},
		placa: {y: 0.69, tam: 60},
		llamado: {y: 0.79, tam: 42},
		link: {y: 0.84, tam: 44},
		cinta: {y: 0.955, tam: 52},
		horizonte: 0.7,
	},
};

const ABANICOS: Abanico[] = [
	{x: 0.5, y: 1.03, haces: 7, angulo: 0, barrido: 26, periodo: 8, apertura: 9, abre: 4, color: COLOR.violeta, grosor: [0.004, 0.06], activo: () => 0.7},
	{x: -0.04, y: 0.62, haces: 3, angulo: 70, barrido: 22, periodo: 4, apertura: 7, color: COLOR.cromo, activo: (b) => 0.7 * (ventana(b, 8, 16) + ventana(b, 24, 32))},
	{x: 1.04, y: 0.62, haces: 3, angulo: -70, barrido: 22, periodo: 4, apertura: 7, fase: 0.5, color: COLOR.cromo, activo: (b) => 0.7 * (ventana(b, 8, 16) + ventana(b, 24, 32))},
];

const textoCromo = (tam: number, acento = false): React.CSSProperties => ({
	...vozDeFlyer,
	fontSize: tam,
	lineHeight: 0.95,
	backgroundImage: acento
		? `linear-gradient(180deg, #ffffff 0%, ${COLOR.cromo} 48%, ${COLOR.violeta} 100%)`
		: `linear-gradient(180deg, #ffffff 0%, #ffffff 40%, ${COLOR.cromo} 100%)`,
	WebkitBackgroundClip: 'text',
	backgroundClip: 'text',
	WebkitTextFillColor: 'transparent',
	filter: `drop-shadow(0 0 ${tam * 0.12}px rgba(139,92,246,0.7))`,
	paddingTop: tam * 0.08,
	paddingBottom: tam * 0.03,
});

/** Brillo que cruza una placa cada 8 beats (en el 6), como el barrido del logo. */
const BrilloPlaca: React.FC = () => {
	const b = useBeat();
	const p = desde(b, 6, 8) / 1.2;
	if (p > 1) return null;
	const x = suave(p) * 160 - 30;
	return (
		<div
			style={{
				position: 'absolute',
				inset: 0,
				borderRadius: 'inherit',
				background: `linear-gradient(105deg, transparent ${x - 14}%, rgba(255,255,255,0.9) ${x}%, transparent ${x + 14}%)`,
				mixBlendMode: 'overlay',
			}}
		/>
	);
};

export const FechaRedes: React.FC<PropsFecha> = (props) => {
	const {width: W, height: H} = useVideoConfig();
	const D = DIAGRAMA[props.formato];
	const fin = 29.6;
	const cx = W / 2;

	return (
		<AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
			<Camara>
				<Interactive.Div name="Fondo" style={{position: 'absolute', inset: 0}}>
					<Humo centro={{x: 0.5, y: 0.45}} centroOscuro={0.45} />
					<LuzCentral x={cx} y={H * D.logo.y} rx={W * 0.7} ry={H * 0.25} />
					<Grilla horizonte={D.horizonte} columnas={10} />
					<Laseres abanicos={ABANICOS} intensidad={0.85} />
					<Particulas cantidad={70} semilla={2711} tam={1.6} />
				</Interactive.Div>

				<Interactive.Div name="Cinta" style={{position: 'absolute', inset: 0}}>
					<Cinta palabras={props.cinta} tam={D.cinta.tam} estilo="cromo" vueltas={4} y={H * D.cinta.y} giro={-4} ancho={W * 1.3} x={-W * 0.15} />
				</Interactive.Div>

				<Onda x={cx} y={H * D.logo.y} radio={W * 0.55} />

				<Interactive.Div name="Logo" style={{position: 'absolute', inset: 0}}>
					<Logo ancho={D.logo.ancho} x={cx} y={H * D.logo.y} />
				</Interactive.Div>

				<Interactive.Div name="Datos" style={{position: 'absolute', inset: 0}}>
					{/* Sombra detrás de los datos: se leen sobre los láseres */}
					<div
						style={{
							position: 'absolute',
							left: 0,
							right: 0,
							top: H * (D.colab.y - 0.06),
							height: H * (D.link.y - D.colab.y + 0.12),
							background: 'radial-gradient(ellipse 60% 50% at 50% 50%, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0) 100%)',
						}}
					/>
					<Aparece entra={2} sale={fin} x={cx} y={H * D.colab.y}>
						<div style={textoCromo(D.colab.tam)}>{props.colaboracion}</div>
					</Aparece>
					<Aparece entra={3.5} sale={fin} x={cx} y={H * D.dia.y}>
						<div style={{...textoCromo(D.dia.tam), letterSpacing: '0.04em'}}>{props.dia}</div>
					</Aparece>
					<Aparece entra={4} sale={fin} x={cx} y={H * D.fecha.y} viaje={90}>
						<div style={{...textoCromo(D.fecha.tam, true), lineHeight: 0.82}}>{props.fecha}</div>
					</Aparece>
					<Aparece entra={5} sale={fin} x={cx} y={H * D.hora.y}>
						<div style={{fontFamily: FUENTE, fontStretch: '75%', fontWeight: 700, fontSize: D.hora.tam, color: COLOR.cromo, letterSpacing: '0.08em', textTransform: 'uppercase'}}>
							{props.horaYLugar}
						</div>
					</Aparece>
					<Aparece entra={6} sale={fin} x={cx} y={H * D.placa.y} viaje={80}>
						{/* Placa blanca: lo importante (como en la web) */}
						<div
							style={{
								position: 'relative',
								background: '#fff',
								borderRadius: D.placa.tam * 0.28,
								padding: `${D.placa.tam * 0.24}px ${D.placa.tam * 0.55}px ${D.placa.tam * 0.2}px`,
								display: 'flex',
								flexDirection: 'column',
								alignItems: 'center',
								boxShadow: `0 0 ${D.placa.tam * 0.8}px rgba(139,92,246,0.65)`,
								overflow: 'hidden',
							}}
						>
							<div style={{...vozDeFlyer, fontSize: D.placa.tam, color: '#0b0812', lineHeight: 1}}>{props.entrada}</div>
							<div style={{fontFamily: FUENTE, fontStretch: '80%', fontWeight: 700, fontSize: D.placa.tam * 0.42, color: '#3b1f7a', textTransform: 'uppercase', letterSpacing: '0.04em', marginTop: D.placa.tam * 0.08}}>
								{props.entradaDetalle}
							</div>
							<BrilloPlaca />
						</div>
					</Aparece>
					<Aparece entra={8} sale={fin} x={cx} y={H * D.llamado.y}>
						<div style={{...vozDeFlyer, fontSize: D.llamado.tam, color: '#fff', letterSpacing: '0.03em'}}>{props.llamado}</div>
					</Aparece>
					<Aparece entra={8.5} sale={fin} x={cx} y={H * D.link.y} late={0.025}>
						<div
							style={{
								position: 'relative',
								background: `linear-gradient(180deg, #efeaff 0%, ${COLOR.cromo} 55%, #b9a8f5 100%)`,
								borderRadius: 999,
								padding: `${D.link.tam * 0.32}px ${D.link.tam * 0.6}px`,
								boxShadow: `0 0 ${D.link.tam * 0.9}px rgba(139,92,246,0.8)`,
								overflow: 'hidden',
							}}
						>
							<div style={{fontFamily: FUENTE, fontStretch: '72%', fontWeight: 800, fontSize: D.link.tam, color: '#120a1f', lineHeight: 1}}>{props.link}</div>
							<BrilloPlaca />
						</div>
					</Aparece>
				</Interactive.Div>
			</Camara>
			<Flash centro={`50% ${D.logo.y * 100}%`} forma="80% 40%" />
			<Vineta fuerza={0.6} />
		</AbsoluteFill>
	);
};
