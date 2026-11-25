// "Pegadito a la pared" para las pantallas LED de MALA COSTUMBRE FEST.
// Una sola composición con el tema completo; cada escena es un <Sequence> en su tiempo real (timeline/escenas.json).
// Fase 1: están hechas la Apertura (intro → drop) y el estribillo "PEGADITO A LA PARED"; el resto queda en negro
// con su rótulo de pendiente solo en el Studio (no se renderiza en el video final).
import React from 'react';
import {AbsoluteFill, Sequence, staticFile, useVideoConfig} from 'remotion';
import {Audio} from '@remotion/media';
import {Apertura} from './escenas/Apertura';
import {ParedEstribillo, type VezEstribillo} from './escenas/ParedEstribillo';

import {PALETA} from './paleta';
import {AUDIO, DURACION} from './lib/audio';

/** Los 4 estribillos (+ el del final del verso 1): qué vez de cada frase de frases.json usa cada uno. */
const ESTRIBILLOS: {seccion: string; nombre: string; vez: VezEstribillo}[] = [
	{seccion: 'estribillo_1', nombre: 'E08 · Estribillo 1', vez: {laPared: [1, 2], oscuro: 0, subo: 0, pegaito: [0, 1]}},
	{seccion: 'estribillo_1b', nombre: 'E10 · Estribillo 1b', vez: {laPared: [4, 5], oscuro: 2, subo: 1, pegaito: [2]}},
	{seccion: 'estribillo_2', nombre: 'E15 · Estribillo 2', vez: {laPared: [6, 7], oscuro: 3, subo: 2, pegaito: [3]}},
	{seccion: 'estribillo_3', nombre: 'E19 · Estribillo 3', vez: {laPared: [8, 9], oscuro: 4, subo: 3, pegaito: [4]}},
	{seccion: 'estribillo_4', nombre: 'E21 · Estribillo 4', vez: {laPared: [10, 11], oscuro: 5, subo: 4, pegaito: [5]}},
];

const sec = (id: string) => {
	const s = AUDIO.secciones.find((x) => x.id === id);
	if (!s) throw new Error(`Falta la sección ${id} en timeline/audio.json`);
	return s;
};

export type PropsPegadito = {ancho: number; alto: number; fps: number; conAudio: boolean};

export const Pegadito: React.FC<PropsPegadito> = ({conAudio}) => {
	const {fps} = useVideoConfig();
	const finApertura = sec('presentacion').inicio.s;
	return (
		<AbsoluteFill style={{backgroundColor: PALETA.negro}}>
			{conAudio ? <Audio src={staticFile('audio/malas-costumbres.mp3')} /> : null}
			<Sequence name="Apertura (intro, tensión y drop)" from={0} durationInFrames={Math.round(finApertura * fps)}>
				<Apertura desde={0} />
			</Sequence>
			{ESTRIBILLOS.map(({seccion, nombre, vez}) => {
				const e = sec(seccion);
				// arranca 0,6 s antes: la primera palabra viaja desde la cámara antes de pegar
				const desde = Math.round((e.inicio.s - 0.6) * fps);
				return (
					<Sequence key={seccion} name={nombre} from={desde} durationInFrames={Math.round(e.fin.s * fps) - desde}>
						<ParedEstribillo desde={desde / fps} vez={vez} />
					</Sequence>
				);
			})}
		</AbsoluteFill>
	);
};

export const duracionPegadito = (fps: number) => Math.ceil(DURACION * fps);
