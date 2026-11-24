// El reloj musical de todos los visuales.
// Todo se calcula en BEATS (no en segundos) y cada movimiento repite con un período que divide al loop,
// así el último cuadro empalma con el primero sin corte.
import {createContext, useContext} from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';

/** Beats que dura un loop: 8 compases de 4/4. */
export const BEATS_POR_LOOP = 32;

/** Cuadros del loop para un tempo dado (95 BPM a 30 fps → 606 cuadros ≈ 20,2 s). */
export const cuadrosDelLoop = (bpm: number, fps: number) =>
	Math.round(((BEATS_POR_LOOP * 60) / bpm) * fps);

/** Beats que dura el video entero. 32 por defecto; la marquesina de 40 s usa 64 (dos fases de 32). */
export const BeatsDelVideo = createContext(BEATS_POR_LOOP);

/** Beat actual (0…32, o 0…64 en un video de dos fases). Sale de la duración real, así el loop cierra exacto. */
export const useBeat = () => {
	const frame = useCurrentFrame();
	const {durationInFrames} = useVideoConfig();
	const beats = useContext(BeatsDelVideo);
	const cuadrosPorBeat = durationInFrames / beats;
	return ((frame % durationInFrames) / cuadrosPorBeat) as number;
};

/** Fracción del loop (0…1). Para lo que se mueve "una vuelta entera por loop" (humo, cinta, partículas). */
export const useVuelta = () => {
	const frame = useCurrentFrame();
	const {durationInFrames} = useVideoConfig();
	return (frame % durationInFrames) / durationInFrames;
};

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Beats pasados desde el último golpe en `pos` (que se repite cada `periodo` beats). */
export const desde = (b: number, pos: number, periodo: number) => mod(b - pos, periodo);

/** Beats que faltan para el próximo golpe en `pos`. */
export const hasta = (b: number, pos: number, periodo: number) => mod(pos - b, periodo);

/** Golpe con caída exponencial: 1 en el golpe y baja según `caida` (por beat). */
export const golpe = (b: number, pos: number, periodo: number, caida: number) =>
	Math.exp(-desde(b, pos, periodo) * caida);

/** Subida antes de un golpe (anticipación), de 0 a 1 en los últimos `largo` beats. */
export const subida = (b: number, pos: number, periodo: number, largo: number, curva = 2) => {
	const h = hasta(b, pos, periodo);
	return h < largo ? Math.pow(1 - h / largo, curva) : 0;
};

/** Bombo: un golpe en cada beat. */
export const bombo = (b: number, caida = 4.5) => golpe(b, 0, 1, caida);

/** Golpes del dembow (el "tun-ta" del reggaetón) dentro del compás: semicorcheas 3, 6, 11 y 14 de 16. */
export const DEMBOW = [0.75, 1.5, 2.75, 3.5];
export const dembow = (b: number, caida = 7) =>
	Math.max(...DEMBOW.map((p) => golpe(b, p, 4, caida)));

/** ¿Está `b` dentro de [desde, hasta) en el loop? */
export const entre = (b: number, a: number, z: number) => b >= a && b < z;

/** Rampa suave 0→1 (smoothstep). */
export const suave = (x: number) => {
	const t = Math.min(1, Math.max(0, x));
	return t * t * (3 - 2 * t);
};

/** Onda periódica 0…1 con período en beats (seno), opcionalmente desfasada. */
export const onda = (b: number, periodo: number, fase = 0) =>
	0.5 + 0.5 * Math.sin(((b / periodo + fase) * Math.PI * 2));

/** Las "escenas" del loop. Cambiar acá cambia la coreografía de todos los formatos. */
export const ESCENA = {
	/** Fogonazo del loop: beat 0 (y su anticipación al final). */
	fogonazo: 0,
	/** Golpe de mitad: beat 16, con ráfaga de estrobo en el beat 15. */
	mitad: 16,
	/** Ráfagas de estrobo: [inicio, fin) en beats. */
	estrobos: [
		[15, 16],
		[31, 32],
	] as const,
	/** Barridos cromados por el logo: arrancan cada 8 beats en el beat 4. */
	barrido: {pos: 4, periodo: 8, largo: 1.4},
	/** La frase aparece en la segunda mitad. */
	frase: {entra: 16.5, sale: 29.5},
} as const;

/** Ráfaga de estrobo: destellos en semicorcheas dentro de las ventanas de ESCENA.estrobos. */
export const estrobo = (b: number) => {
	for (const [a, z] of ESCENA.estrobos) {
		if (entre(mod(b, BEATS_POR_LOOP), a, z)) {
			const semi = mod(b * 4, 1);
			return semi < 0.3 ? 1 : 0;
		}
	}
	return 0;
};

/** Fogonazo grande del loop (1 en el beat 0, con subida en el último medio beat para empalmar). */
export const fogonazo = (b: number) =>
	Math.max(golpe(b, ESCENA.fogonazo, BEATS_POR_LOOP, 3.2), subida(b, ESCENA.fogonazo, BEATS_POR_LOOP, 0.5));

/** Golpe de mitad de loop. */
export const golpeMitad = (b: number) => golpe(b, ESCENA.mitad, BEATS_POR_LOOP, 3.5);

/** Desenfoque/entrada del logo: alto en el fogonazo, se enfoca en ~1,5 beats y vuelve a subir en el último beat. */
export const entradaLogo = (b: number) =>
	Math.max(golpe(b, ESCENA.fogonazo, BEATS_POR_LOOP, 2), subida(b, ESCENA.fogonazo, BEATS_POR_LOOP, 1, 3));

/** Ventana [a, z) con bordes suaves (`borde` beats): sube al entrar y se apaga antes de salir.
 * Si termina en el beat 32, se apaga antes del fogonazo, así el último cuadro coincide con el primero. */
export const ventana = (b: number, a: number, z: number, borde = 0.4) =>
	suave((b - a) / borde) * suave((z - b) / borde);

/** "club": golpes en cada beat (pantallas del boliche). "suave": respiración lenta y continua (redes). */
export type Estilo = 'club' | 'suave';
export const EstiloDelVideo = createContext<Estilo>('club');

/** Respiración suave: 0→1→0 cada `periodo` beats (por defecto 2 compases), sin golpes. */
export const respiracion = (b: number, periodo = 8) => 0.5 - 0.5 * Math.cos((b / periodo) * Math.PI * 2);

/** Todas las "energías" que usan las capas, según el estilo del video. */
export const useEnergia = () => {
	const b = useBeat();
	const estilo = useContext(EstiloDelVideo);
	if (estilo === 'club') {
		return {
			b,
			suave: false,
			bombo: (caida = 4.5) => bombo(b, caida),
			dembow: (caida = 7) => dembow(b, caida),
			fogonazo: fogonazo(b),
			mitad: golpeMitad(b),
			estrobo: estrobo(b),
			entrada: entradaLogo(b),
			golpe: (pos: number, periodo: number, caida: number) => golpe(b, pos, periodo, caida),
		};
	}
	const r = respiracion(b);
	// Un resplandor muy suave alrededor del empalme del loop (simétrico, así cierra sin salto)
	const h = Math.min(desde(b, 0, BEATS_POR_LOOP), hasta(b, 0, BEATS_POR_LOOP));
	const resplandor = 0.18 * Math.exp(-((h / 1.4) ** 2));
	return {
		b,
		suave: true,
		bombo: () => 0.6 * r,
		dembow: () => 0,
		fogonazo: resplandor,
		mitad: 0,
		estrobo: 0,
		entrada: 0,
		golpe: () => 0.5 * r,
	};
};
