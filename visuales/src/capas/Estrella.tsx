// La estrella ✦ de la marca, dibujada (la fuente no trae el glifo): cuatro puntas cóncavas,
// con los brazos horizontales más largos, como la del logo.
import React from 'react';

/** Trazo de la estrella centrada en 0,0 con radio 1 (brazos verticales) y `ancho` en los horizontales. */
export const caminoEstrella = (ancho = 1, cintura = 0.09) => {
	const c = cintura;
	return `M0,-1 Q${c},${-c} ${ancho},0 Q${c},${c} 0,1 Q${-c},${c} ${-ancho},0 Q${-c},${-c} 0,-1Z`;
};

export const Estrella: React.FC<{
	tam: number;
	color?: string;
	ancho?: number;
	cintura?: number;
	style?: React.CSSProperties;
	brillo?: boolean;
}> = ({tam, color = '#fff', ancho = 1, cintura = 0.09, style, brillo = false}) => (
	<svg
		width={tam * Math.max(1, ancho)}
		height={tam}
		viewBox={`${-Math.max(1, ancho)} -1 ${2 * Math.max(1, ancho)} 2`}
		style={{overflow: 'visible', display: 'inline-block', ...style}}
	>
		{brillo ? <circle r={0.35} fill={color} opacity={0.35} /> : null}
		<path d={caminoEstrella(ancho, cintura)} fill={color} />
	</svg>
);
