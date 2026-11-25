// ÚNICO lugar para la resolución y los cuadros por segundo de "Pegadito a la pared".
// Se pueden pisar al renderizar con --props='{"ancho":3840,"alto":1080,"fps":30}' (ver scripts/pegadito/render-tramos.sh).
export const SALIDA = {
	/** Provisorio: 1920×1080. La pantalla LED real puede ser otra proporción: todo se compone en % del ancho/alto. */
	ancho: 1920,
	alto: 1080,
	/** 30 fps es la recomendación para el render final en esta máquina (ver timeline/RENDER.md). 60 es posible con más tiempo/GPU. */
	fps: 30,
} as const;

/** Duración del audio en segundos (sale de timeline/audio.json; acá queda fija para no leer el json en el registro). */
export const DURACION_AUDIO_S = 294.87;

export type PropsSalida = {ancho: number; alto: number; fps: number};
