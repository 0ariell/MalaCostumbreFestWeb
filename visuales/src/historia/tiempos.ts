// Tiempos de la historia "Me voy a dormir". 100 BPM a 30 fps: un golpe = 18 cuadros, un compás = 72.
// Si se cambia algo acá, cambiar también scripts/historia/musica.py.
import {Easing, interpolate} from 'remotion';

export const GOLPE = 18;
export const ESCENAS = {
	cama: {desde: 0, dura: 144},
	mentira: {desde: 144, dura: 72},
	bus: {desde: 216, dura: 144},
	pileta: {desde: 360, dura: 144},
	celular: {desde: 504, dura: 144},
	encuentro: {desde: 648, dura: 144},
	cierre: {desde: 792, dura: 144},
} as const;
export const TOTAL = 936;

export const salida = Easing.bezier(0.23, 1, 0.32, 1);
export const rebote = Easing.spring({damping: 11, mass: 0.7, stiffness: 170});
/** interpolate con tope en las dos puntas. */
export const va = (f: number, a: number, b: number, x: number, y: number, easing: (t: number) => number = salida) =>
	interpolate(f, [a, b], [x, y], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing});
/** Dibujo "de a dos": el personaje cambia 15 veces por segundo, como la animación a mano. La cámara va a 30. */
export const enDos = (f: number) => Math.floor(f / 2) * 2;
/** Vaivén a tempo: -1…1, un ciclo cada `golpes`. */
export const vaiven = (f: number, golpes = 2, fase = 0) => Math.sin(((f / GOLPE / golpes) + fase) * Math.PI * 2);
/** 1 en el golpe y baja. */
export const pulso = (f: number, k = 4) => Math.exp((-(((f % GOLPE) + GOLPE) % GOLPE) / GOLPE) * k);
