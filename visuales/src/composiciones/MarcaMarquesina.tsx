// Marquesina (3840×512, ~1 m × 7,5 m): logo a la izquierda, cinta enorme a lo ancho y láseres que cruzan todo.
// En la segunda mitad la cinta baja y la frase ocupa su lugar, palabra por palabra (legible de lejos).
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
	// Tres abanicos desde abajo, repartidos a lo ancho, desfasados: una ola de luz que recorre la marquesina
	{x: 0.32, y: 1.1, haces: 5, angulo: 0, barrido: 48, periodo: 8, apertura: 10, abre: 5, fase: 0, color: COLOR.violeta, grosor: [0.01, 0.12], activo: () => 0.85},
	{x: 0.6, y: 1.1, haces: 5, angulo: 0, barrido: 48, periodo: 8, apertura: 10, abre: 5, fase: 0.33, color: COLOR.lila, grosor: [0.01, 0.12], activo: () => 0.85},
	{x: 0.88, y: 1.1, haces: 5, angulo: 0, barrido: 48, periodo: 8, apertura: 10, abre: 5, fase: 0.66, color: COLOR.violeta, grosor: [0.01, 0.12], activo: () => 0.85},
	// Haces largos casi horizontales que barren de punta a punta: compases 3-4 y 7-8
	{x: -0.01, y: 0.15, haces: 3, angulo: 100, barrido: 6, periodo: 4, apertura: 2.5, color: COLOR.cromo, grosor: [0.008, 0.06], activo: (b) => tramo(b, 8, 16) + tramo(b, 24, 32)},
	{x: 1.01, y: 0.85, haces: 3, angulo: -80, barrido: 6, periodo: 4, apertura: 2.5, fase: 0.5, color: COLOR.cromo, grosor: [0.008, 0.06], activo: (b) => tramo(b, 8, 16) + tramo(b, 24, 32)},
];

export const MarcaMarquesina: React.FC<PropsMarca> = ({cinta, frase}) => {
	const {width: W, height: H} = useVideoConfig();
	const b = useBeat();
	const logoX = H * 0.95;
	const zonaX = H * 1.9; // donde empieza la zona de texto
	const zonaAncho = W - zonaX - H * 0.12;
	const centroTexto = zonaX + zonaAncho / 2;

	// La cinta se va durante la frase y vuelve para el fogonazo
	const fuera = suave((b - ESCENA.mitad + 0.25) / 0.6) * (1 - suave((b - ESCENA.frase.sale - 0.3) / 1));

	// La frase en dos golpes: todo menos el último renglón, y después el último renglón grande
	const primera = frase.slice(0, -1).join(' ').split(' ').filter(Boolean);
	const ultima = frase[frase.length - 1] ?? '';
	const partePrimera = ESCENA.frase.entra + 0.25 + primera.length * 0.5 + 1.5;

	return (
		<AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
			<Camara>
				<Interactive.Div name="Fondo" style={{position: 'absolute', inset: 0}}>
					<Humo centro={{x: logoX / W, y: 0.5}} centroOscuro={0.3} intensidad={1.1} />
					<LuzCentral x={logoX} y={H * 0.5} rx={H * 1.5} ry={H * 0.8} />
					<Grilla horizonte={0.64} columnas={34} profundidad={0.7} opacidad={0.9} />
					<Laseres abanicos={ABANICOS} />
					<Particulas cantidad={150} semilla={3840} tam={2.4} />
				</Interactive.Div>

				<Interactive.Div name="Cinta" style={{position: 'absolute', inset: 0}}>
					<Cinta
						palabras={cinta}
						tam={H * 0.48}
						estilo="luz"
						vueltas={3}
						y={H * 0.5 + fuera * H * 0.9}
						ancho={zonaAncho + H * 0.1}
						x={zonaX - H * 0.05}
						opacidad={1 - fuera}
						esfumar={0.06}
					/>
				</Interactive.Div>

				<Interactive.Div name="Frase" style={{position: 'absolute', inset: 0}}>
					<Frase
						direccion="fila"
						x={centroTexto}
						y={H * 0.53}
						sombra={zonaAncho * 0.55}
						sale={partePrimera - 0.6}
						renglones={primera.map((texto, i) => ({texto, entra: ESCENA.frase.entra + 0.25 + i * 0.5, tam: H * 0.46}))}
					/>
					<Frase
						direccion="fila"
						x={centroTexto}
						y={H * 0.53}
						sombra={zonaAncho * 0.55}
						sale={ESCENA.frase.sale}
						renglones={[{texto: ultima, entra: partePrimera, tam: H * 0.56, acento: true}]}
					/>
				</Interactive.Div>

				<Onda x={logoX} y={H / 2} radio={H * 0.9} />

				<Interactive.Div name="Logo" style={{position: 'absolute', inset: 0}}>
					<Logo ancho={H * 1.56} x={logoX} y={H * 0.5} />
				</Interactive.Div>
			</Camara>
			<Flash centro={`${(logoX / W) * 100}% 50%`} forma="45% 160%" />
			<Vineta fuerza={0.55} />
		</AbsoluteFill>
	);
};
