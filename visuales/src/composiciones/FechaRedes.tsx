// Video para redes con los datos de la fecha (historia 1080×1920 y posteo 1080×1350).
// Mismo fondo y logo que la marca; la información entra en el beat y queda a la vista casi todo el loop.
import React from 'react';
import {AbsoluteFill, Img, Interactive, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Aparece} from '../capas/Aparece';
import {Cinta} from '../capas/Cinta';
import {Grilla} from '../capas/Grilla';
import {Humo} from '../capas/Humo';
import {Laseres, type Abanico} from '../capas/Laseres';
import {Logo} from '../capas/Logo';
import {Camara, Flash, LuzCentral, Onda, Vineta} from '../capas/Luces';
import {Particulas} from '../capas/Particulas';
import {COLOR, vozDeFlyer, FUENTE} from '../lib/marca';
import {EstiloDelVideo, desde, respiracion, suave, useBeat} from '../lib/ritmo';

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
	/** Texto que guía hacia el link. */
	llamado: string;
	/** Dejar libre la zona del sticker de enlace de Instagram (historias), con una flecha que la señala. */
	zonaSticker: boolean;
	/** DJ invitado: logo (PNG con transparencia en public/) y línea de estilo. */
	djLogo?: string;
	djEtiqueta?: string;
	djEstilo?: string;
	cinta: string[];
};

type Diagrama = {
	logo: {y: number; ancho: number};
	colab: {y: number; tam: number};
	dj: {y: number; ancho: number};
	dia: {y: number; tam: number};
	fecha: {y: number; tam: number};
	hora: {y: number; tam: number};
	placa: {y: number; tam: number};
	llamado: {y: number; tam: number};
	/** Zona libre para el sticker de enlace: centro y alto en fracción del alto, ancho en px. */
	sticker: {y: number; alto: number; ancho: number};
	cinta: {y: number; tam: number};
	horizonte: number;
};

// Posiciones en fracción del alto; tamaños en px (ancho 1080).
// Historia: Instagram tapa ~250 px arriba (perfil) y ~340 px abajo (responder): lo importante va entre 0,13 y 0,82.
const DIAGRAMA: Record<PropsFecha['formato'], Diagrama> = {
	historia: {
			logo: {y: 0.165, ancho: 580},
			colab: {y: 0.278, tam: 92},
			dj: {y: 0.373, ancho: 350},
			dia: {y: 0.458, tam: 68},
			fecha: {y: 0.52, tam: 180},
			hora: {y: 0.571, tam: 42},
			placa: {y: 0.625, tam: 54},
			llamado: {y: 0.688, tam: 58},
			sticker: {y: 0.778, alto: 0.07, ancho: 780},
			cinta: {y: 0.958, tam: 54},
			horizonte: 0.74,
		},
		posteo: {
			logo: {y: 0.097, ancho: 500},
			colab: {y: 0.236, tam: 84},
			dj: {y: 0.353, ancho: 330},
			dia: {y: 0.47, tam: 62},
			fecha: {y: 0.55, tam: 170},
			hora: {y: 0.617, tam: 40},
			placa: {y: 0.69, tam: 52},
			llamado: {y: 0.805, tam: 52},
			sticker: {y: 0, alto: 0, ancho: 0},
			cinta: {y: 0.955, tam: 52},
			horizonte: 0.7,
		},
	};

// Estilo suave: los haces barren lento (cada 2 compases) y siempre a media luz, sin prenderse de golpe.
const ABANICOS: Abanico[] = [
	{x: 0.5, y: 1.03, haces: 7, angulo: 0, barrido: 20, periodo: 16, apertura: 9, abre: 3, color: COLOR.violeta, grosor: [0.004, 0.06], activo: () => 0.6},
	{x: -0.04, y: 0.62, haces: 3, angulo: 70, barrido: 16, periodo: 8, apertura: 7, color: COLOR.cromo, activo: () => 0.4},
	{x: 1.04, y: 0.62, haces: 3, angulo: -70, barrido: 16, periodo: 8, apertura: 7, fase: 0.5, color: COLOR.cromo, activo: () => 0.4},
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
	const p = desde(b, 6, 8) / 2.4; // barrido lento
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

/** Flecha que señala el sticker, con un vaivén lento (una vez por compás). */
const Flecha: React.FC<{tam: number}> = ({tam}) => {
	const b = useBeat();
	return (
		<svg width={tam * 1.4} height={tam} viewBox="-14 -10 28 20" style={{translate: `0 ${respiracion(b, 4) * tam * 0.18}px`, overflow: 'visible', filter: 'drop-shadow(0 0 8px rgba(139,92,246,0.9))'}}>
			<path d="M-11,-6 L0,5 L11,-6" fill="none" stroke={COLOR.cromo} strokeWidth={4.2} strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	);
};

/** Zona del sticker de enlace: queda oscura y limpia (nada de láseres ni partículas encima) para que el sticker se lea. */
const ZonaSticker: React.FC<{y: number; alto: number; ancho: number}> = ({y, alto, ancho}) => (
	<div
		style={{
			position: 'absolute',
			left: '50%',
			top: y,
			width: ancho * 1.5,
			height: alto * 2.2,
			translate: '-50% -50%',
			background: 'radial-gradient(ellipse 50% 50% at 50% 50%, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.85) 55%, rgba(0,0,0,0) 100%)',
		}}
	/>
);

const BloqueDJ: React.FC<{D: Diagrama; props: PropsFecha; cx: number; H: number; fin: number}> = ({D, props, cx, H, fin}) => {
	const frame = useCurrentFrame();
	const {fps} = useVideoConfig();
	const resp = 1 + Math.sin((frame / fps) * 1.4) * 0.018;
	const alto = D.dj.ancho * (362 / 812);
	return (
		<Aparece entra={3} sale={fin} x={cx} y={H * D.dj.y} viaje={60}>
			<div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2}}>
				<div style={{fontFamily: FUENTE, fontStretch: '75%', fontWeight: 700, fontSize: 30, letterSpacing: '0.32em', color: COLOR.cromo, textTransform: 'uppercase'}}>
					{props.djEtiqueta ?? 'DJ Set'}
				</div>
				<Img
					src={staticFile(props.djLogo!)}
					style={{width: D.dj.ancho, height: alto, transform: `scale(${resp})`, filter: 'drop-shadow(0 0 22px rgba(236,72,153,0.55)) drop-shadow(0 0 40px rgba(139,92,246,0.45))'}}
				/>
				{props.djEstilo ? (
					<div style={{fontFamily: FUENTE, fontStretch: '75%', fontWeight: 700, fontSize: 28, letterSpacing: '0.14em', color: '#fff', textTransform: 'uppercase'}}>{props.djEstilo}</div>
				) : null}
			</div>
		</Aparece>
	);
};

export const FechaRedes: React.FC<PropsFecha> = (props) => {
	const {width: W, height: H} = useVideoConfig();
	const D = DIAGRAMA[props.formato];
	const fin = 29.6;
	const cx = W / 2;

	return (
		<EstiloDelVideo.Provider value="suave">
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
							height: H * (D.llamado.y - D.colab.y + 0.12),
							background: 'radial-gradient(ellipse 60% 50% at 50% 50%, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0.45) 55%, rgba(0,0,0,0) 100%)',
						}}
					/>
					<Aparece entra={2} sale={fin} x={cx} y={H * D.colab.y}>
						<div style={textoCromo(D.colab.tam)}>{props.colaboracion}</div>
					</Aparece>
					{props.djLogo ? <BloqueDJ D={D} props={props} cx={cx} H={H} fin={fin} /> : null}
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
						<div style={{...vozDeFlyer, fontSize: D.llamado.tam, color: '#fff', letterSpacing: '0.03em', filter: 'drop-shadow(0 0 14px rgba(139,92,246,0.8))'}}>
							{props.llamado}
						</div>
					</Aparece>
					{props.zonaSticker ? (
						<>
							<Aparece entra={8.5} sale={fin} x={cx} y={H * (D.llamado.y + (D.sticker.y - D.sticker.alto / 2 - D.llamado.y) * 0.52)}>
								<Flecha tam={D.llamado.tam * 0.85} />
							</Aparece>
							<ZonaSticker y={H * D.sticker.y} alto={H * D.sticker.alto} ancho={D.sticker.ancho} />
						</>
					) : null}
				</Interactive.Div>
			</Camara>
			<Flash centro={`50% ${D.logo.y * 100}%`} forma="80% 40%" />
			<Vineta fuerza={0.6} />
		</AbsoluteFill>
		</EstiloDelVideo.Provider>
	);
};
