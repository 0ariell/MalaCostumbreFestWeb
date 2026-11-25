// Pared 2.5D: un plano con textura de revoque generada (scripts/pegadito/texturas.py), teñido con la paleta.
// La luz decide qué se ve: fuera del foco la pared es negra (en LED, pixel apagado). El foco crece con `luz`
// (golpes reales) y puede ponerse donde pega la palabra (focoX/focoY). Se ubica en el espacio con transform 3D del padre.
import React from 'react';
import {staticFile} from 'remotion';
import {PALETA} from '../paleta';

export const Pared2D: React.FC<{
	ancho: number;
	alto: number;
	/** Luz 0–1+ (sube con los golpes). 0 = negro. */
	luz: number;
	/** De dónde viene la luz: 'abajo' (zócalo rasante) o 'foco' (un punto de la pared). */
	desde?: 'abajo' | 'centro' | 'foco';
	/** Centro del foco en fracción del ancho/alto de la pared (solo 'foco'/'centro'). */
	focoX?: number;
	focoY?: number;
	/** Desplazamiento de la textura (para que no se vea repetida en paredes distintas). */
	semilla?: number;
	style?: React.CSSProperties;
	children?: React.ReactNode;
}> = ({ancho, alto, luz, desde = 'abajo', focoX = 0.5, focoY = 0.55, semilla = 0, style, children}) => {
	const l = Math.max(0, luz);
	const lc = Math.min(1.3, l);
	const radio = 22 + 38 * lc; // % del tamaño de la pared que alcanza la luz
	const fx = `${(focoX * 100).toFixed(1)}%`, fy = `${(focoY * 100).toFixed(1)}%`;
	const mapa =
		desde === 'abajo'
			? `radial-gradient(${(radio * 2).toFixed(1)}% ${(radio * 1.6).toFixed(1)}% at 50% 108%, ${PALETA.cromo} 0%, ${PALETA.acento} 20%, ${PALETA.acentoHondo} 50%, #000 100%)`
			: `radial-gradient(${radio.toFixed(1)}% ${(radio * 1.3).toFixed(1)}% at ${fx} ${fy}, ${PALETA.cromo} 0%, ${PALETA.acento} 25%, ${PALETA.acentoHondo} 55%, #000 100%)`;
	return (
		<div style={{position: 'relative', width: ancho, height: alto, transformStyle: 'preserve-3d', background: '#000', ...style}}>
			{/* revoque (gris) */}
			<div style={{position: 'absolute', inset: 0, backgroundImage: `url(${staticFile('texturas/revoque.png')})`, backgroundSize: `${alto * 2}px ${alto}px`, backgroundPosition: `${semilla * 337}px 0`, filter: `brightness(${(0.45 + 0.55 * lc).toFixed(3)}) contrast(1.7)`}} />
			{/* la luz de color multiplica el revoque: se ve el relieve donde pega la luz y el resto queda negro */}
			<div style={{position: 'absolute', inset: 0, background: mapa, mixBlendMode: 'multiply'}} />
			{/* zócalo de luz */}
			{desde === 'abajo' ? (
				<div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.max(3, alto * 0.006), background: PALETA.cromo, boxShadow: `0 0 ${alto * 0.03}px ${alto * 0.012}px ${PALETA.acento}`, opacity: Math.min(1, 0.4 + 0.6 * l)}} />
			) : null}
			{children}
		</div>
	);
};
