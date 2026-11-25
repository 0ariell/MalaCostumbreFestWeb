// Prueba de velocidad: escena 2D (tipografía gigante con transformaciones, halo con blur y el logo).
import React from 'react';
import {AbsoluteFill, Img, useCurrentFrame, useVideoConfig} from 'remotion';
import {LOGO, vozDeFlyer} from '../../lib/marca';
import {PALETA} from '../paleta';

export const Bench2D: React.FC = () => {
	const f = useCurrentFrame();
	const {width, height} = useVideoConfig();
	return (
		<AbsoluteFill style={{backgroundColor: PALETA.negro, overflow: 'hidden'}}>
			{[0, 1, 2, 3].map((i) => (
				<div key={i} style={{...vozDeFlyer, position: 'absolute', left: 0, top: height * (0.05 + i * 0.24), width, fontSize: height * 0.28, color: i % 2 ? 'transparent' : PALETA.blanco, WebkitTextStroke: i % 2 ? `4px ${PALETA.cromo}` : undefined, whiteSpace: 'nowrap', translate: `${((f * (i % 2 ? 9 : -12)) % width) - width * 0.3}px 0`}}>
					PEGADITO A LA PARED PEGADITO A LA PARED
				</div>
			))}
			<Img src={LOGO.src} style={{position: 'absolute', left: width * 0.3, top: height * 0.25, width: width * 0.4, filter: `drop-shadow(0 0 40px ${PALETA.acento})`, scale: String(1 + 0.05 * Math.sin(f / 5))}} />
		</AbsoluteFill>
	);
};
