// Paleta de "Pegadito a la pared". Decisión del dueño (25/11/2026): el violeta de la web, NO rosa.
// Mismos tokens que src/styles/global.css / DESIGN.md (negro, cromo/lavanda, violeta, blanco) + cromado violáceo del logo.
// Para probar otra paleta, cambiá PALETA_ACTIVA o pasá {"paleta":"..."} en las props.

export type Paleta = {
	/** Fondo: negro absoluto (en LED, negro = pixel apagado). */
	negro: string;
	/** Acento de luz principal (luces, halos, golpes). */
	acento: string;
	/** Acento profundo (sombras de color, paredes iluminadas). */
	acentoHondo: string;
	/** Cromo: el reflejo claro del metal. */
	cromo: string;
	/** Blanco puro para el texto que tiene que leerse a distancia. */
	blanco: string;
	/** Tinte del metal (color del metalness=1). */
	metal: string;
};

export const PALETAS = {
	/** La de la marca (web): violeta + lavanda cromada. */
	violeta: {
		negro: '#000000',
		acento: '#8b5cf6',
		acentoHondo: '#3b1f7a',
		cromo: '#d6ccff',
		blanco: '#ffffff',
		metal: '#e4ddff',
	},
	/** Alternativa guardada por si el dueño pide más frío (plateado puro). */
	plata: {
		negro: '#000000',
		acento: '#a78bfa',
		acentoHondo: '#2a2440',
		cromo: '#eef0f6',
		blanco: '#ffffff',
		metal: '#f2f2f5',
	},
	/** La del pedido original (rosa chicle), descartada por el dueño: queda solo para comparar. */
	rosa: {
		negro: '#000000',
		acento: '#fa7cba',
		acentoHondo: '#5a1438',
		cromo: '#ffd6ea',
		blanco: '#ffffff',
		metal: '#f4e8ee',
	},
} satisfies Record<string, Paleta>;

export type NombrePaleta = keyof typeof PALETAS;
export const PALETA_ACTIVA: NombrePaleta = 'violeta';
export const PALETA: Paleta = PALETAS[PALETA_ACTIVA];
