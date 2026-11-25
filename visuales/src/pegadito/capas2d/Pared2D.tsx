// Pared 2.5D: un plano con textura de revoque generada (scripts/pegadito/texturas.py), teñido con la paleta
// y bañado por una luz rasante violeta desde abajo. Se ubica en el espacio con transform 3D (perspectiva del padre).
import React from 'react';
import {staticFile} from 'remotion';
import {PALETA} from '../paleta';

export const Pared2D: React.FC<{
	ancho: number;
	alto: number;
	/** Luz rasante 0–1+ (sube con los golpes). */
	luz: number;
	/** De dónde viene la luz: 'abajo' (zócalo) o 'centro' (foco). */
	desde?: 'abajo' | 'centro';
	/** Desplazamiento de la textura (para que no se vea repetida en paredes distintas). */
	semilla?: number;
	style?: React.CSSProperties;
	children?: React.ReactNode;
}> = ({ancho, alto, luz, desde = 'abajo', semilla = 0, style, children}) => {
	const foco = desde === 'abajo' ? `radial-gradient(120% 90% at 50% 105%, ${PALETA.acento} 0%, ${PALETA.acentoHondo} 35%, transparent 75%)` : `radial-gradient(60% 60% at 50% 55%, ${PALETA.acento} 0%, ${PALETA.acentoHondo} 45%, transparent 85%)`;
	return (
		<div style={{position: 'relative', width: ancho, height: alto, transformStyle: 'preserve-3d', ...style}}>
			{/* revoque */}
			<div style={{position: 'absolute', inset: 0, backgroundImage: `url(${staticFile('texturas/revoque.png')})`, backgroundSize: `${alto * 2}px ${alto}px`, backgroundPosition: `${semilla * 337}px 0`, filter: `brightness(${(0.5 + 0.5 * Math.min(1.6, luz)).toFixed(3)}) contrast(1.5)`}} />
			{/* la luz de color multiplica el revoque: se ve el relieve donde pega la luz y el resto queda negro */}
			<div style={{position: 'absolute', inset: 0, background: desde === 'abajo' ? `radial-gradient(110% 85% at 50% 108%, ${PALETA.cromo} 0%, ${PALETA.acento} 22%, ${PALETA.acentoHondo} 48%, #000 80%)` : `radial-gradient(55% 60% at 50% 55%, ${PALETA.cromo} 0%, ${PALETA.acento} 30%, ${PALETA.acentoHondo} 58%, #000 88%)`, mixBlendMode: 'multiply'}} />
			<div style={{position: 'absolute', inset: 0, background: `linear-gradient(0deg, transparent 0%, #000 ${desde === 'abajo' ? 95 : 100}%)`, opacity: desde === 'abajo' ? 0.6 : 0}} />
			<div style={{position: 'absolute', inset: 0, background: foco, mixBlendMode: 'screen', opacity: Math.min(0.5, 0.1 * luz)}} />
			{/* zócalo de luz */}
			{desde === 'abajo' ? (
				<div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.max(3, alto * 0.006), background: PALETA.cromo, boxShadow: `0 0 ${alto * 0.03}px ${alto * 0.012}px ${PALETA.acento}`, opacity: Math.min(1, 0.4 + 0.6 * luz)}} />
			) : null}
			{children}
		</div>
	);
};
