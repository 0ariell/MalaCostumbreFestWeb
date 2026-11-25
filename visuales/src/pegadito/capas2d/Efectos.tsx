// Efectos de cámara y de imagen en 2D: sacudón, distorsión por graves (SVG feDisplacementMap), viñeta.
import React from 'react';
import {AbsoluteFill} from 'remotion';

/** Sacudón determinístico (px) según el tiempo y la fuerza. */
export const sacudon = (t: number, fuerza: number): [number, number] => [Math.sin(t * 97.3) * fuerza, Math.cos(t * 83.1) * fuerza * 0.7];

/** Distorsión por graves: envuelve el contenido en un filtro SVG de desplazamiento. escala en px (0 = nada). */
export const Distorsion: React.FC<{id: string; escala: number; t: number; children: React.ReactNode}> = ({id, escala, t, children}) => {
	if (escala < 0.5) return <>{children}</>;
	const fid = `d-${id}`;
	return (
		<AbsoluteFill>
			<svg width="0" height="0" style={{position: 'absolute'}}>
				<filter id={fid} x="-10%" y="-10%" width="120%" height="120%">
					<feTurbulence type="fractalNoise" baseFrequency="0.004 0.03" numOctaves={2} seed={Math.floor(t * 30) % 50} />
					<feDisplacementMap in="SourceGraphic" scale={escala} xChannelSelector="R" yChannelSelector="G" />
				</filter>
			</svg>
			<AbsoluteFill style={{filter: `url(#${fid})`}}>{children}</AbsoluteFill>
		</AbsoluteFill>
	);
};

export const Vineta: React.FC<{fuerza?: number}> = ({fuerza = 0.7}) => (
	<AbsoluteFill style={{background: `radial-gradient(120% 100% at 50% 50%, transparent 55%, rgba(0,0,0,${fuerza}) 100%)`, pointerEvents: 'none'}} />
);
