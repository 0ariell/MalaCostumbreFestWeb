// Composiciones de Mala Costumbre by TTF.
// "Pantallas": el loop de marca para el boliche (cuadrada y marquesina).
// "Redes": el video con los datos de la fecha (historia y posteo), que reusa src/capas (fondo, logo, cinta).
import React from 'react';
import {Composition, Folder, type CalculateMetadataFunction} from 'remotion';
import {MarcaCuadrada} from './composiciones/MarcaCuadrada';
import {MarcaMarquesina} from './composiciones/MarcaMarquesina';
import type {PropsMarca} from './composiciones/props';
import {FechaRedes, type PropsFecha} from './composiciones/FechaRedes';
import {cuadrosDelLoop} from './lib/ritmo';

const FPS = 30;

/** La duración sale del BPM: 32 beats exactos, así el loop siempre cierra en el beat. */
const duracionPorBpm: CalculateMetadataFunction<PropsMarca> = ({props}) => ({
	durationInFrames: cuadrosDelLoop(props.bpm, FPS),
});
/** Marquesina: dos fases de 32 beats (≈ 40 s). */
const duracionMarquesina: CalculateMetadataFunction<PropsMarca> = ({props}) => ({
	durationInFrames: 2 * cuadrosDelLoop(props.bpm, FPS),
});
const duracionFecha: CalculateMetadataFunction<PropsFecha> = ({props}) => ({
	durationInFrames: cuadrosDelLoop(props.bpm, FPS),
});

export const RemotionRoot: React.FC = () => {
	return (
		<>
		<Folder name="Pantallas">
			<Composition
				id="MarcaCuadrada"
				component={MarcaCuadrada}
				durationInFrames={606}
				fps={30}
				width={2160}
				height={2160}
				calculateMetadata={duracionPorBpm}
				defaultProps={{
					bpm: 95,
					cinta: ['REGGAETON', 'PERREO', 'BELLAKEO'],
					frase: ['La noche', 'se nos hizo', 'mala costumbre…'],
				}}
			/>
			<Composition
				id="MarcaMarquesina"
				component={MarcaMarquesina}
				durationInFrames={1212}
				fps={30}
				width={3840}
				height={512}
				calculateMetadata={duracionMarquesina}
				defaultProps={{
					bpm: 95,
					cinta: ['REGGAETON', 'PERREO', 'BELLAKEO'],
					frase: ['La noche', 'se nos hizo', 'mala costumbre…'],
				}}
			/>
		</Folder>
		<Folder name="Redes">
			<Composition
				id="FechaHistoria"
				component={FechaRedes}
				durationInFrames={606}
				fps={30}
				width={1080}
				height={1920}
				calculateMetadata={duracionFecha}
				defaultProps={{
					bpm: 95,
					formato: 'historia' as const,
					colaboracion: 'X Vinicius',
					dia: 'Viernes',
					fecha: '27/11',
					horaYLugar: 'Desde las 23 h · Vinicius',
					entrada: 'Free VIP · Entrada gratis',
					entradaDetalle: 'Ingreso toda la noche',
					llamado: 'Sacala acá',
					zonaSticker: true,
					cinta: ['REGGAETON', 'PERREO', 'BELLAKEO'],
				}}
			/>
			<Composition
				id="FechaPosteo"
				component={FechaRedes}
				durationInFrames={606}
				fps={30}
				width={1080}
				height={1350}
				calculateMetadata={duracionFecha}
				defaultProps={{
					bpm: 95,
					formato: 'posteo' as const,
					colaboracion: 'X Vinicius',
					dia: 'Viernes',
					fecha: '27/11',
					horaYLugar: 'Desde las 23 h · Vinicius',
					entrada: 'Free VIP · Entrada gratis',
					entradaDetalle: 'Ingreso toda la noche',
					llamado: 'Link en la bio',
					zonaSticker: false,
					cinta: ['REGGAETON', 'PERREO', 'BELLAKEO'],
				}}
			/>
		</Folder>
		</>
	);
};
