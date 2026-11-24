// Pantalla cuadrada gigante (2160×2160): logo al centro, láseres, piso de club y cintas cruzadas abajo.
// En la segunda mitad del loop el logo sube y aparece la frase.
import React from 'react';
import {AbsoluteFill, Interactive, useVideoConfig} from 'remotion';
import {Cinta} from '../capas/Cinta';
import {Frase} from '../capas/Frase';
import {Grilla} from '../capas/Grilla';
import {Humo} from '../capas/Humo';
import {Laseres, type Abanico} from '../capas/Laseres';
import {Logo} from '../capas/Logo';
import {Camara, Flash, LuzCentral, Onda, Vineta} from '../capas/Luces';
import {Particulas} from '../capas/Particulas';
import {COLOR} from '../lib/marca';
import {ESCENA, suave, useBeat, ventana} from '../lib/ritmo';
import type {PropsMarca} from './props';

const tramo = (b: number, a: number, z: number) => ventana(b, a, z);

const ABANICOS: Abanico[] = [
	// Abanico central desde abajo: siempre
	{x: 0.5, y: 1.04, haces: 7, angulo: 0, barrido: 26, periodo: 8, apertura: 9, abre: 4, color: COLOR.violeta, grosor: [0.003, 0.05], activo: () => 0.8},
	// Cruzados desde las esquinas de arriba: compases 3-4 y 7-8
	{x: -0.03, y: -0.03, haces: 3, angulo: 140, barrido: 18, periodo: 4, apertura: 7, color: COLOR.cromo, activo: (b) => 0.75 * (tramo(b, 8, 16) + tramo(b, 24, 32))},
	{x: 1.03, y: -0.03, haces: 3, angulo: -140, barrido: 18, periodo: 4, apertura: 7, fase: 0.5, color: COLOR.cromo, activo: (b) => 0.75 * (tramo(b, 8, 16) + tramo(b, 24, 32))},
	// Laterales desde abajo: segunda mitad
	{x: -0.02, y: 1.02, haces: 4, angulo: 38, barrido: 22, periodo: 16, apertura: 6, color: COLOR.lila, activo: (b) => tramo(b, 16, 32)},
	{x: 1.02, y: 1.02, haces: 4, angulo: -38, barrido: 22, periodo: 16, apertura: 6, fase: 0.5, color: COLOR.lila, activo: (b) => tramo(b, 16, 32)},
];

/** Posición del logo: centrado en la primera mitad, arriba y un poco más chico mientras está la frase. */
const useEscenaLogo = () => {
	const b = useBeat();
	const sube = suave((b - ESCENA.mitad) / 0.75) * (1 - suave((b - ESCENA.frase.sale - 0.4) / 1.2));
	return sube;
};

export const MarcaCuadrada: React.FC<PropsMarca> = ({cinta, frase}) => {
	const {width: W, height: H} = useVideoConfig();
	const sube = useEscenaLogo();
	const logoY = H * (0.43 - 0.15 * sube);
	const ultimo = frase.length - 1;

	return (
		<AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
			<Camara>
				<Interactive.Div name="Fondo" style={{position: 'absolute', inset: 0}}>
					<Humo centro={{x: 0.5, y: 0.43}} centroOscuro={0.55} />
					<LuzCentral x={W / 2} y={H * 0.42} rx={W * 0.55} ry={H * 0.4} />
					<Grilla horizonte={0.66} columnas={14} />
					<Laseres abanicos={ABANICOS} />
					<Particulas cantidad={95} semilla={2711} />
				</Interactive.Div>

				<Interactive.Div name="Cintas" style={{position: 'absolute', inset: 0}}>
					<Cinta palabras={cinta} tam={112} estilo="contorno" vueltas={-3} y={H * 0.815} giro={4.5} ancho={W * 1.3} x={-W * 0.15} opacidad={0.85} />
					<Cinta palabras={cinta} tam={136} estilo="cromo" vueltas={4} y={H * 0.885} giro={-5} ancho={W * 1.3} x={-W * 0.15} />
				</Interactive.Div>

				<Onda x={W / 2} y={logoY} radio={W * 0.42} />

				<Interactive.Div name="Logo" style={{position: 'absolute', inset: 0}}>
					<Logo ancho={W * 0.74} x={W / 2} y={logoY} escala={1 - 0.22 * sube} />
				</Interactive.Div>

				<Interactive.Div name="Frase" style={{position: 'absolute', inset: 0}}>
					<Frase
						x={W / 2}
						y={H * 0.645}
						sombra={W * 0.5}
						sale={ESCENA.frase.sale}
						renglones={frase.map((texto, i) => ({
							texto,
							entra: ESCENA.frase.entra + i * 1,
							tam: i === ultimo ? 214 : 178,
							acento: i === ultimo,
						}))}
					/>
				</Interactive.Div>
			</Camara>
			<Flash />
			<Vineta fuerza={0.7} />
		</AbsoluteFill>
	);
};
