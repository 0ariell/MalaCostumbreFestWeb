// Acabado 2D sobre todas las escenas: grano fílmico y la "ranura" (la imagen comprimida a una rendija de luz).
import React from 'react';
import {AbsoluteFill} from 'remotion';

/** Grano: ruido SVG con semilla por cuadro (determinístico). Muy sutil: en LED el negro tiene que seguir siendo negro. */
export const Grano: React.FC<{t: number; fuerza?: number}> = ({t, fuerza = 0.07}) => {
	const semilla = Math.floor(t * 30) % 97;
	return (
		<AbsoluteFill style={{opacity: fuerza, mixBlendMode: 'screen', pointerEvents: 'none'}}>
			<svg width="100%" height="100%">
				<filter id={`g${semilla}`}>
					<feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={semilla} stitchTiles="stitch" />
					<feColorMatrix type="saturate" values="0" />
					<feComponentTransfer>
						<feFuncR type="linear" slope="1.6" intercept="-0.45" />
						<feFuncG type="linear" slope="1.6" intercept="-0.45" />
						<feFuncB type="linear" slope="1.6" intercept="-0.45" />
					</feComponentTransfer>
				</filter>
				<rect width="100%" height="100%" filter={`url(#g${semilla})`} />
			</svg>
		</AbsoluteFill>
	);
};

/** Ranura: dos bandas negras que dejan solo una rendija horizontal (abierta = fracción del alto visible). */
export const Ranura: React.FC<{abierta: number}> = ({abierta}) => {
	if (abierta >= 1) return null;
	const banda = `${(50 * (1 - abierta)).toFixed(3)}%`;
	return (
		<AbsoluteFill style={{pointerEvents: 'none'}}>
			<div style={{position: 'absolute', left: 0, right: 0, top: 0, height: banda, background: '#000'}} />
			<div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: banda, background: '#000'}} />
		</AbsoluteFill>
	);
};
