// Identidad de Mala Costumbre by TTF (la misma de DESIGN.md y src/styles/global.css de la web).
import {loadFont} from '@remotion/fonts';
import {staticFile} from 'remotion';

export const COLOR = {
	negro: '#000000',
	cromo: '#d6ccff', // cromo/lavanda del logo
	violeta: '#8b5cf6',
	violetaHondo: '#3b1f7a',
	violetaClaro: '#c4b5fd',
	lila: '#a78bfa',
	blancoLila: '#f1edfa',
} as const;

/** Archivo variable (ancho 62–125 %, peso 400–900): la "voz de flyer" es ancho 62 %, peso 800, mayúsculas. */
export const FUENTE = 'Archivo';

loadFont({
	family: FUENTE,
	url: staticFile('fonts/archivo-es.woff2'),
	weight: '400 900',
	stretch: '62% 125%',
	display: 'block',
});

export const vozDeFlyer = {
	fontFamily: FUENTE,
	fontStretch: '62%',
	fontWeight: 800,
	textTransform: 'uppercase',
	lineHeight: 0.9,
	letterSpacing: '-0.005em',
} as const;

/** Logo recortado (sin fondo negro, con alfa) y su halo pre-desenfocado. Ver scripts/recortar-logo.py y scripts/texturas.py. */
export const LOGO = {
	src: staticFile('brand/logo-alfa.png'),
	halo: staticFile('texturas/logo-glow.png'),
	ancho: 1680,
	alto: 910,
	/** Margen del halo alrededor del logo (en px del PNG del logo). */
	margenHalo: 160,
	/** Centro de la estrella del logo, en fracción del ancho/alto. */
	estrella: {x: 0.5, y: 0.272},
} as const;

export const HUMO = {
	a: staticFile('texturas/humo-a.png'),
	b: staticFile('texturas/humo-b.png'),
} as const;
