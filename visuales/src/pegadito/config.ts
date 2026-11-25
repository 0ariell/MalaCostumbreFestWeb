// ÚNICO lugar para la resolución y los cuadros por segundo de "Pegadito a la pared".
// Se pueden pisar al renderizar con --props='{"ancho":3840,"alto":1080,"fps":30}' (ver scripts/pegadito/render-tramos.sh).
export const SALIDA = {
	/** Provisorio: 1920×1080. La pantalla LED real puede ser otra proporción: todo se compone en % del ancho/alto. */
	ancho: 1920,
	alto: 1080,
	/** 60 fps provisorio (pedido). Para el render final ver timeline/RENDER.md (medición 60 vs 30). */
	fps: 60,
} as const;

// La duración NO va acá: sale de timeline/audio.json (lib/audio.ts → DURACION = 294,823 s).

export type PropsSalida = {ancho: number; alto: number; fps: number};
