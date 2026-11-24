// Humo/nebulosa violeta: texturas que se repiten sin costura y se corren un número entero de "baldosas" por loop.
// Los láseres y los flashes "iluminan" el humo (sube su brillo en los golpes).
import React from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {bombo, fogonazo, golpeMitad, estrobo, useBeat, useVuelta} from '../lib/ritmo';
import {HUMO} from '../lib/marca';

type Capa = {
	src: string;
	/** Tamaño de la baldosa como fracción del lado mayor. */
	baldosa: number;
	/** Baldosas que recorre en un loop (enteros: así cierra). */
	dx: number;
	dy: number;
	opacidad: number;
};

const CAPAS: Capa[] = [
	{src: HUMO.a, baldosa: 1.1, dx: 1, dy: 0, opacidad: 0.2},
	{src: HUMO.a, baldosa: 0.75, dx: -1, dy: 1, opacidad: 0.13},
	{src: HUMO.b, baldosa: 0.55, dx: 1, dy: -1, opacidad: 0.12},
];

export const Humo: React.FC<{
	/** Multiplica la opacidad general (0…1+). */
	intensidad?: number;
	/** Oscurecer el centro (donde va el logo) para que se lea. 0 = nada. */
	centroOscuro?: number;
	/** Centro del oscurecido, en fracción. */
	centro?: {x: number; y: number};
}> = ({intensidad = 1, centroOscuro = 0.6, centro = {x: 0.5, y: 0.45}}) => {
	const {width, height} = useVideoConfig();
	const b = useBeat();
	const t = useVuelta();
	const lado = Math.max(width, height);
	const luz = 1 + 0.25 * bombo(b, 3) + 1.6 * fogonazo(b) + 0.9 * golpeMitad(b) + 0.8 * estrobo(b);

	return (
		// Fondo negro propio: el oscurecido con "multiply" necesita algo debajo (sobre transparente pintaría blanco).
		<AbsoluteFill style={{mixBlendMode: 'screen', background: '#000'}}>
			{CAPAS.map((c, i) => {
				const tam = c.baldosa * lado;
				return (
					<AbsoluteFill
						key={i}
						style={{
							backgroundImage: `url(${c.src})`,
							backgroundSize: `${tam}px ${tam}px`,
							backgroundRepeat: 'repeat',
							backgroundPosition: `${t * c.dx * tam}px ${t * c.dy * tam}px`,
							opacity: Math.min(1, c.opacidad * intensidad * luz),
							mixBlendMode: 'screen',
						}}
					/>
				);
			})}
			{centroOscuro > 0 ? (
				<AbsoluteFill
					style={{
						mixBlendMode: 'multiply',
						background: `radial-gradient(ellipse ${width * 0.5}px ${height * 0.42}px at ${centro.x * 100}% ${centro.y * 100}%, rgba(0,0,0,${1 - centroOscuro}) 0%, rgba(0,0,0,${1 - centroOscuro}) 35%, #fff 100%)`,
					}}
				/>
			) : null}
		</AbsoluteFill>
	);
};
