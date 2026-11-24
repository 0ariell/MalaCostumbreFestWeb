// Lo que se puede cambiar sin tocar el diseño (también desde el panel de props de Remotion Studio).
export type PropsMarca = {
	/** Tempo de la música. Cambia la duración del loop (32 beats) y todo se re-sincroniza solo. */
	bpm: number;
	/** Palabras de la cinta, separadas por ✦. */
	cinta: string[];
	/** La frase, en renglones (el último va resaltado). */
	frase: string[];
};
