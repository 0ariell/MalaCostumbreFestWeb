// Marquesina (3840×512, ~1 m × 7,5 m): tres logos (izquierda, centro, derecha) y un loop de 40 s en dos fases.
// Fase A (beats 0–32, 20 s): letras en los dos huecos entre logos (géneros y después la frase).
// Fase B (beats 32–64, 20 s): sin letras; ondas de láser, estrellas viajeras, espectro y una franja de luz.
// El paso A→B y B→A cae en el fogonazo (beats 32 y 0): los logos vuelven a entrar al foco y todo empalma.
import React from 'react';
import {AbsoluteFill, Interactive, useVideoConfig} from 'remotion';
import {Aparece} from '../capas/Aparece';
import {Grilla} from '../capas/Grilla';
import {Humo} from '../capas/Humo';
import {Laseres, type Abanico} from '../capas/Laseres';
import {Logo} from '../capas/Logo';
import {Camara, Flash, LuzCentral, Onda, Vineta} from '../capas/Luces';
import {OndasDeLuz} from '../capas/OndasDeLuz';
import {Particulas} from '../capas/Particulas';
import {COLOR, vozDeFlyer} from '../lib/marca';
import {BeatsDelVideo, ventana} from '../lib/ritmo';
import type {PropsMarca} from './props';

/** Tamaño de letra en los huecos (fracción del alto). Medido para dejar ~120 px de aire contra cada logo
 * con la palabra más larga ("REGGAETON", "SE NOS HIZO", "COSTUMBRE…"). Si cambian los textos, revisar el margen. */
const TAM_PALABRA = 0.25;
const TAM_FRASE = 0.23;

/** Beats del video entero: dos fases de 32. */
export const BEATS_MARQUESINA = 64;

/** Láseres fuertes en la fase A, a media luz en la B (las ondas son las protagonistas). */
const faseA = (b: number) => ventana(b, 0, 32, 1);
const luzLaser = (b: number) => 0.3 + 0.55 * faseA(b);

const ABANICOS: Abanico[] = [
	{x: 0.305, y: 1.1, haces: 5, angulo: 0, barrido: 40, periodo: 8, apertura: 9, abre: 4, fase: 0, color: COLOR.violeta, grosor: [0.01, 0.12], activo: luzLaser},
	{x: 0.695, y: 1.1, haces: 5, angulo: 0, barrido: 40, periodo: 8, apertura: 9, abre: 4, fase: 0.5, color: COLOR.lila, grosor: [0.01, 0.12], activo: luzLaser},
	// Haces largos casi horizontales que cruzan de punta a punta: compases 3-4 y 7-8 de cada fase
	{x: -0.01, y: 0.15, haces: 3, angulo: 100, barrido: 6, periodo: 4, apertura: 2.5, color: COLOR.cromo, grosor: [0.008, 0.06], activo: (b) => 0.8 * (ventana(b % 32, 8, 16) + ventana(b % 32, 24, 32))},
	{x: 1.01, y: 0.85, haces: 3, angulo: -80, barrido: 6, periodo: 4, apertura: 2.5, fase: 0.5, color: COLOR.cromo, grosor: [0.008, 0.06], activo: (b) => 0.8 * (ventana(b % 32, 8, 16) + ventana(b % 32, 24, 32))},
];

const letraLuz = (tam: number, acento = false): React.CSSProperties => ({
	...vozDeFlyer,
	fontSize: tam,
	lineHeight: 0.92,
	whiteSpace: 'nowrap',
	backgroundImage: acento
		? `linear-gradient(180deg, #ffffff 0%, ${COLOR.cromo} 50%, ${COLOR.violeta} 100%)`
		: `linear-gradient(180deg, #ffffff 0%, #ffffff 40%, ${COLOR.cromo} 100%)`,
	WebkitBackgroundClip: 'text',
	backgroundClip: 'text',
	WebkitTextFillColor: 'transparent',
	filter: `drop-shadow(0 0 ${tam * 0.14}px rgba(139,92,246,0.85))`,
	paddingTop: tam * 0.08,
	paddingBottom: tam * 0.03,
});

const Escena: React.FC<PropsMarca> = ({cinta, frase}) => {
	const {width: W, height: H} = useVideoConfig();
	const anchoLogo = H * 1.37; // ~700 px
	const logos = [W * 0.109, W * 0.5, W * 0.891];
	// La ola de brillo: cada logo arranca su barrido cuando la franja de luz pasa por él
	const retrasos = logos.map((x) => (2 * (x / W + 0.1)) / 1.2 - 0.3);
	const huecos = [(logos[0] + logos[1]) / 2, (logos[1] + logos[2]) / 2];
	const cy = H / 2;

	// Fase A, primera mitad: un género por hueco, cambia cada compás (desfasados un medio compás entre huecos)
	const palabras = cinta.length ? cinta : ['REGGAETON'];
	const izq = [1, 5, 9, 13].map((entra, i) => ({entra, texto: palabras[i % palabras.length]}));
	const der = [3, 7, 11].map((entra, i) => ({entra, texto: palabras[(i + 1) % palabras.length]}));

	// Fase A, segunda mitad: "LA NOCHE / SE NOS HIZO" a la izquierda y "MALA / COSTUMBRE…" a la derecha
	const ultima = (frase[frase.length - 1] ?? '').split(' ');
	const derFrase = [ultima[0] ?? '', ultima.slice(1).join(' ')];
	const izqFrase = frase.slice(0, -1);

	return (
		<AbsoluteFill style={{background: '#000', overflow: 'hidden'}}>
			<Camara>
				<Interactive.Div name="Fondo" style={{position: 'absolute', inset: 0}}>
					<Humo centro={{x: 0.5, y: 0.5}} centroOscuro={0.15} intensidad={1.1} />
					{logos.map((x, i) => (
						<LuzCentral key={i} x={x} y={cy} rx={H * 1.3} ry={H * 0.75} />
					))}
					<Grilla horizonte={0.64} columnas={34} profundidad={0.7} opacidad={0.85} />
					<Laseres abanicos={ABANICOS} />
					<Particulas cantidad={150} semilla={3840} tam={2.4} />
				</Interactive.Div>

				<Interactive.Div name="Fase B: ondas de luz" style={{position: 'absolute', inset: 0}}>
					<OndasDeLuz logos={logos} medio={anchoLogo * 0.44} desdeBeat={32.4} hastaBeat={63.5} espectro={[48, 62.5]} />
				</Interactive.Div>

				<Interactive.Div name="Fase A: letras" style={{position: 'absolute', inset: 0}}>
					{izq.map((p, i) => (
						<Aparece key={`i${i}`} entra={p.entra} sale={i === izq.length - 1 ? 15.2 : p.entra + 3.2} x={huecos[0]} y={cy}>
							<div style={letraLuz(H * TAM_PALABRA)}>{p.texto}</div>
						</Aparece>
					))}
					{der.map((p, i) => (
						<Aparece key={`d${i}`} entra={p.entra} sale={i === der.length - 1 ? 14.6 : p.entra + 3.2} x={huecos[1]} y={cy}>
							<div style={letraLuz(H * TAM_PALABRA)}>{p.texto}</div>
						</Aparece>
					))}
					<Aparece entra={16.6} sale={30.4} x={huecos[0]} y={cy}>
						{izqFrase.map((t, i) => (
							<div key={i} style={letraLuz(H * TAM_FRASE)}>{t}</div>
						))}
					</Aparece>
					<Aparece entra={18.6} sale={30.4} x={huecos[1]} y={cy}>
						{derFrase.map((t, i) => (
							<div key={i} style={letraLuz(H * TAM_FRASE, true)}>{t}</div>
						))}
					</Aparece>
				</Interactive.Div>

				{logos.map((x, i) => (
					<Onda key={i} x={x} y={cy} radio={H * 0.85} />
				))}

				<Interactive.Div name="Logos" style={{position: 'absolute', inset: 0}}>
					{logos.map((x, i) => (
						<Logo key={i} ancho={anchoLogo} x={x} y={cy} retraso={retrasos[i]} />
					))}
				</Interactive.Div>
			</Camara>
			<Flash centro="50% 50%" forma="70% 180%" />
			<Vineta fuerza={0.5} />
		</AbsoluteFill>
	);
};

export const MarcaMarquesina: React.FC<PropsMarca> = (props) => (
	<BeatsDelVideo.Provider value={BEATS_MARQUESINA}>
		<Escena {...props} />
	</BeatsDelVideo.Provider>
);
