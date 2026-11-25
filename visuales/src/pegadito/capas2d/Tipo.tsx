// Tipografía 2.5D: Archivo con extrusión falsa (capas apiladas), cara cromada pintada con degradados,
// reflejo que barre y luz que "revela". Medición exacta del ancho con las métricas reales de la fuente.
import React from 'react';
import flyer from '../../../public/fonts/archivo-3d-flyer.json';
import ancha from '../../../public/fonts/archivo-3d-ancha.json';
import {FUENTE} from '../../lib/marca';
import {PALETA} from '../paleta';

export type Corte = 'flyer' | 'ancha';
const METRICA: Record<Corte, {glyphs: Record<string, {ha: number}>; resolution: number}> = {
	flyer: flyer as never,
	ancha: ancha as never,
};
/** Estilo CSS de cada corte (mismo eje variable que la fuente 3D medida). */
export const CORTE: Record<Corte, React.CSSProperties> = {
	flyer: {fontFamily: FUENTE, fontStretch: '62%', fontWeight: 800},
	ancha: {fontFamily: FUENTE, fontStretch: '125%', fontWeight: 900},
};
// La fuente real usa ~espacio angosto; para el cálculo usamos el avance original del espacio.
const ESPACIO: Record<Corte, number> = {flyer: 117, ancha: 280};

/** Ancho del texto en px para un tamaño de fuente dado. */
export const anchoTexto = (texto: string, corte: Corte, tam: number) => {
	const m = METRICA[corte];
	let a = 0;
	for (const ch of texto) a += ch === ' ' ? ESPACIO[corte] : (m.glyphs[ch]?.ha ?? 600);
	return (a / m.resolution) * tam;
};
/** Tamaño de fuente para que el texto mida `ancho` px. */
export const tamParaAncho = (texto: string, corte: Corte, ancho: number) => (ancho / anchoTexto(texto, corte, 1000)) * 1000;

/** Degradado del cromo: horizonte oscuro a mitad de letra, cielo claro arriba, rebote violeta abajo (Y2K). */
export const DEGRADE_CROMO = (claro = PALETA.blanco, medio = PALETA.cromo, horizonte = PALETA.acentoHondo, rebote = PALETA.acento) =>
	`linear-gradient(180deg, ${claro} 0%, ${medio} 30%, ${claro} 44%, ${horizonte} 50%, #120a24 56%, ${rebote} 74%, ${medio} 90%, ${claro} 100%)`;

export const TextoCromo: React.FC<{
	texto: string;
	tam: number;
	corte?: Corte;
	/** Capas de extrusión y desplazamiento por capa (px). 0 capas = plano. */
	capas?: number;
	dx?: number;
	dy?: number;
	/** Luz general 0–1 (0 = negro: el cromo sin luz no se ve). */
	luz?: number;
	/** Posición del reflejo que barre (0–1 de izquierda a derecha; fuera de rango = sin reflejo). */
	reflejo?: number;
	/** Color del borde de la extrusión (el canto que agarra la luz). */
	canto?: string;
	/** Aberración cromática en px (dos copias corridas). */
	aberracion?: number;
	interlineado?: number;
	style?: React.CSSProperties;
	variante?: 'cromo' | 'violeta' | 'blanco' | 'negro';
	/** Grosor del contorno de la variante 'negro' (fracción del tamaño). */
	trazo?: number;
}> = ({trazo = 1 / 140, texto, tam, corte = 'flyer', capas = 10, dx = 0, dy = 1.2, luz = 1, reflejo = -1, canto = PALETA.acento, aberracion = 0, interlineado = 0.86, style, variante = 'cromo'}) => {
	const base: React.CSSProperties = {...CORTE[corte], fontSize: tam, lineHeight: interlineado, whiteSpace: 'pre', textTransform: 'uppercase', letterSpacing: '-0.01em'};
	const cara =
		variante === 'blanco'
			? {color: PALETA.blanco}
			: variante === 'negro'
				? {color: '#07040d', WebkitTextStroke: `${Math.max(1, tam * trazo)}px ${PALETA.cromo}`}
				: {
						backgroundImage: variante === 'violeta' ? DEGRADE_CROMO(PALETA.cromo, PALETA.acento, '#1a0b3a', PALETA.cromo) : DEGRADE_CROMO(),
						WebkitBackgroundClip: 'text',
						backgroundClip: 'text',
						color: 'transparent',
						WebkitTextStroke: `${Math.max(0.6, tam / 260)}px rgba(255,255,255,0.55)`,
					};
	const unidad = tam / 100;
	return (
		<div style={{position: 'relative', ...base, filter: luz < 1 ? `brightness(${Math.max(0, luz)})` : undefined, ...style}}>
			{/* extrusión: de atrás (oscuro) hacia adelante (el canto con color) */}
			{Array.from({length: capas}, (_, k) => {
				const i = capas - k; // i = capas … 1
				const f = i / capas;
				return (
					<div key={i} aria-hidden style={{position: 'absolute', inset: 0, color: i === 1 ? canto : `color-mix(in srgb, ${PALETA.acentoHondo} ${Math.round((1 - f) * 70)}%, #000)`, translate: `${dx * i * unidad}px ${dy * i * unidad}px`}}>
						{texto}
					</div>
				);
			})}
			{aberracion > 0 ? (
				<>
					<div aria-hidden style={{position: 'absolute', inset: 0, color: PALETA.acento, translate: `${-aberracion}px 0`, mixBlendMode: 'screen', opacity: 0.8}}>{texto}</div>
					<div aria-hidden style={{position: 'absolute', inset: 0, color: '#7fd8ff', translate: `${aberracion}px 0`, mixBlendMode: 'screen', opacity: 0.45}}>{texto}</div>
				</>
			) : null}
			<div style={{position: 'relative', ...cara}}>{texto}</div>
			{reflejo > -0.3 && reflejo < 1.3 ? (
				<div aria-hidden style={{position: 'absolute', inset: 0, color: 'transparent', backgroundImage: `linear-gradient(105deg, transparent ${reflejo * 100 - 14}%, rgba(255,255,255,0.95) ${reflejo * 100}%, transparent ${reflejo * 100 + 9}%)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', mixBlendMode: 'screen'}}>
					{texto}
				</div>
			) : null}
		</div>
	);
};
