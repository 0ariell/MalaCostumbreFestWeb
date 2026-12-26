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
import {Bench3D} from './pegadito/bench/Bench3D';
import {BenchGLSL} from './pegadito/bench/BenchGLSL';
import {Bench2D} from './pegadito/bench/Bench2D';
import {Historia} from './historia/Historia';
import {Rato, TOTAL_RATO} from './historia3d/Rato';
import {FPS_VUELTA, TOTAL_VUELTA, Vuelta} from './vuelta/Vuelta';
import {TOTAL as TOTAL_HISTORIA} from './historia/tiempos';
import {Pegadito, duracionPegadito, type PropsPegadito} from './pegadito/Pegadito';
import {SALIDA} from './pegadito/config';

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
				id="HistoriaVuelta"
				component={Vuelta}
				durationInFrames={TOTAL_VUELTA}
				fps={FPS_VUELTA}
				width={1080}
				height={1920}
				defaultProps={{
					dia: 'Sáb 16.1',
					lugar: 'Quinta en General Rodríguez',
					hora: 'Puertas 22 hs',
					bus: 'Bus ida y vuelta desde Moreno',
					web: 'malacostumbrefest.com.ar',
					legal: 'Mayores de 18, con DNI físico',
					conAudio: true,
				}}
			/>
			<Composition
				id="HistoriaRato"
				component={Rato}
				durationInFrames={TOTAL_RATO}
				fps={30}
				width={1080}
				height={1920}
				defaultProps={{
					dia: 'Sáb 16.1',
					lugar: 'Quinta en General Rodríguez',
					hora: 'Puertas 22 hs',
					bus: 'Bus ida y vuelta desde Moreno',
					web: 'malacostumbrefest.com.ar',
					legal: 'Mayores de 18, con DNI físico',
					conAudio: true,
				}}
			/>
			<Composition
				id="HistoriaDormir"
				component={Historia}
				durationInFrames={TOTAL_HISTORIA}
				fps={30}
				width={1080}
				height={1920}
				defaultProps={{
					dia: 'Sáb 16.1',
					lugar: 'Quinta en General Rodríguez',
					hora: 'Puertas 22 hs',
					bus: 'Bus ida y vuelta desde Moreno',
					web: 'malacostumbrefest.com.ar',
					legal: 'Mayores de 18, con DNI físico',
					conAudio: true,
				}}
			/>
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
					horaYLugar: 'Desde la 1:15 h · Vinicius',
					entrada: 'Free VIP · Entrada gratis',
					entradaDetalle: 'Ingreso toda la noche',
					llamado: 'Sacala acá',
					zonaSticker: true,
						djLogo: 'dj/rama-cozzi.png',
						djEtiqueta: 'DJ Set',
						djEstilo: 'Reggaeton old school',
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
					horaYLugar: 'Desde la 1:15 h · Vinicius',
					entrada: 'Free VIP · Entrada gratis',
					entradaDetalle: 'Ingreso toda la noche',
					llamado: 'Link en la bio',
					zonaSticker: false,
						djLogo: 'dj/rama-cozzi.png',
						djEtiqueta: 'DJ Set',
						djEstilo: 'Reggaeton old school',
					cinta: ['REGGAETON', 'PERREO', 'BELLAKEO'],
				}}
			/>
		</Folder>
		<Folder name="Pegadito">
			<Composition
				id="Pegadito"
				component={Pegadito}
				durationInFrames={duracionPegadito(SALIDA.fps)}
				fps={SALIDA.fps}
				width={SALIDA.ancho}
				height={SALIDA.alto}
				defaultProps={{ancho: SALIDA.ancho, alto: SALIDA.alto, fps: SALIDA.fps, conAudio: true} satisfies PropsPegadito}
				calculateMetadata={({props}) => ({width: props.ancho, height: props.alto, fps: props.fps, durationInFrames: duracionPegadito(props.fps)})}
			/>
		</Folder>
		<Folder name="Pegadito-pruebas">
			<Composition id="Bench3D" component={Bench3D} durationInFrames={600} fps={60} width={1920} height={1080} />
			<Composition id="BenchGLSL" component={BenchGLSL} durationInFrames={600} fps={60} width={1920} height={1080} />
			<Composition id="Bench2D" component={Bench2D} durationInFrames={600} fps={60} width={1920} height={1080} />
		</Folder>
		</>
	);
};
