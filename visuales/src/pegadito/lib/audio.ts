// Lectura del análisis real del audio (timeline/audio.json, generado por scripts/audio/analizar.py).
// Todo en SEGUNDOS ABSOLUTOS del tema (t = 0 es el principio del mp3), así cualquier escena se sincroniza igual a 30 o 60 fps.
import audio from '../../../timeline/audio.json';
import frasesJson from '../../../timeline/frases.json';

type Golpe = {t: number; f: number; semi: number | null};
const A = audio as unknown as {
	bpm: number;
	periodo_beat_s: number;
	compas_s: number;
	duracion: {s: number};
	limite: Record<string, {s: number}> & {casi_silencio: {inicio: {s: number}; fin: {s: number}}[]};
	grilla: {beat0_s: number};
	kicks: Golpe[];
	snares: Golpe[];
	transitorios: Golpe[];
	curvas: {paso_s: number} & Record<'energia' | 'graves' | 'sub' | 'medios' | 'agudos' | 'golpes', number[]>;
	secciones: {id: string; inicio: {s: number}; fin: {s: number}; intensidad: number}[];
};

export const AUDIO = A;
export const BEAT0 = A.grilla.beat0_s;
export const P = A.periodo_beat_s;
export const COMPAS = A.compas_s;
export const DROP = A.limite.drop.s;
export const GOLPE_SECO = A.limite.golpe_seco.s;
export const FIN_VOZ_INTRO = A.limite.fin_voz_intro.s;
export const DURACION = A.duracion.s;

/** Beats (con decimales) desde el drop. Negativo antes del drop. */
export const beatEn = (t: number) => (t - BEAT0) / P;
/** Compás (con decimales) desde el drop. */
export const compasEn = (t: number) => (t - BEAT0) / COMPAS;

/** Valor de una curva (0–1) en el segundo t, interpolado. */
export const curva = (nombre: keyof typeof A.curvas & string, t: number) => {
	const c = A.curvas[nombre] as number[];
	const x = t / A.curvas.paso_s;
	const i = Math.max(0, Math.min(c.length - 2, Math.floor(x)));
	const f = Math.min(1, Math.max(0, x - i));
	return c[i] * (1 - f) + c[i + 1] * f;
};

const ultimo = (lista: Golpe[], t: number) => {
	let lo = 0, hi = lista.length - 1, r = -1;
	while (lo <= hi) {
		const m = (lo + hi) >> 1;
		if (lista[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1;
	}
	return r;
};
const FILTRADOS = new Map<string, Golpe[]>();
const filtrar = (tipo: 'kicks' | 'snares' | 'transitorios', min: number) => {
	const k = `${tipo}:${min}`;
	if (!FILTRADOS.has(k)) FILTRADOS.set(k, A[tipo].filter((g) => g.f >= min));
	return FILTRADOS.get(k)!;
};

/** Golpe real con caída exponencial: 1 justo en el golpe, baja con `caida` segundos. 0 si no hubo golpe. */
export const golpe = (tipo: 'kicks' | 'snares' | 'transitorios', t: number, caida = 0.18, min = 0.45) => {
	const l = filtrar(tipo, min);
	const i = ultimo(l, t);
	if (i < 0) return 0;
	return l[i].f * Math.exp(-(t - l[i].t) / caida);
};

/** Cantidad de golpes desde `desde` hasta t (para alternar cosas golpe a golpe). */
export const contarGolpes = (tipo: 'kicks' | 'snares' | 'transitorios', desde: number, t: number, min = 0.45) => {
	const l = filtrar(tipo, min);
	return Math.max(0, ultimo(l, t) - ultimo(l, desde));
};

/** Pulso del beat de la grilla (1 en cada beat, cae con `caida` beats). Para lo que tiene que ser regular. */
export const pulsoBeat = (t: number, caida = 4) => {
	const b = beatEn(t);
	if (b < 0) return 0;
	return Math.exp(-(b - Math.floor(b)) * caida);
};

// ---------- Frases en pantalla (timeline/frases.json) ----------
type Vez = {inicio: number; fin: number; confianza: string; palabras: {inicio: number; fin: number}[]};
const FR = (frasesJson as unknown as {frases: Record<string, {pantalla: string; veces: Vez[]}>}).frases;
export type IdFrase = keyof typeof FR & string;
/** La vez número `n` de una frase (con tiempos de cada palabra). */
export const frase = (id: string, n = 0) => {
	const f = FR[id];
	if (!f || !f.veces[n]) throw new Error(`Falta la frase ${id} #${n} en timeline/frases.json`);
	return {texto: f.pantalla, ...f.veces[n]};
};

// ---------- Utilidades de curvas ----------
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const suave = (x: number) => {
	const t = clamp01(x);
	return t * t * (3 - 2 * t);
};
/** 0→1 entre a y b (segundos), con curva expo-out (decidida, sin rebote). */
export const entra = (t: number, a: number, b: number) => {
	const x = clamp01((t - a) / (b - a));
	return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
};
/** 0→1 entre a y b con aceleración (para lo que cae/choca). */
export const cae = (t: number, a: number, b: number) => {
	const x = clamp01((t - a) / (b - a));
	return x * x * x;
};
export const mezcla = (a: number, b: number, x: number) => a + (b - a) * x;
