// "Pegadito a la pared" para las pantallas LED de MALA COSTUMBRE FEST.
// Una sola composición con el tema completo; cada escena es un <Sequence> en su tiempo real (timeline/escenas.json).
// Fase 1: están hechas la Apertura (intro → drop) y el estribillo "PEGADITO A LA PARED"; el resto queda en negro
// con su rótulo de pendiente solo en el Studio (no se renderiza en el video final).
import React from 'react';
import {AbsoluteFill, Sequence, staticFile, useVideoConfig} from 'remotion';
import {Audio} from '@remotion/media';
import {Apertura} from './escenas/Apertura';
import {ParedEstribillo} from './escenas/ParedEstribillo';

import {PALETA} from './paleta';
import {AUDIO, DURACION} from './lib/audio';

const sec = (id: string) => {
	const s = AUDIO.secciones.find((x) => x.id === id);
	if (!s) throw new Error(`Falta la sección ${id} en timeline/audio.json`);
	return s;
};

export type PropsPegadito = {ancho: number; alto: number; fps: number; conAudio: boolean};

export const Pegadito: React.FC<PropsPegadito> = ({conAudio}) => {
	const {fps} = useVideoConfig();
	const finApertura = sec('presentacion').inicio.s;
	const e1 = sec('estribillo_1');
	return (
		<AbsoluteFill style={{backgroundColor: PALETA.negro}}>
			{conAudio ? <Audio src={staticFile('audio/malas-costumbres.mp3')} /> : null}
			<Sequence name="Apertura (intro, tensión y drop)" from={0} durationInFrames={Math.round(finApertura * fps)}>
				<Apertura desde={0} />
			</Sequence>
						<Sequence name="Estribillo 1 · PEGADITO A LA PARED" from={Math.round(e1.inicio.s * fps) - Math.round(0.6 * fps)} durationInFrames={Math.round((e1.fin.s - e1.inicio.s + 0.6) * fps)}>
				<ParedEstribillo desde={(Math.round(e1.inicio.s * fps) - Math.round(0.6 * fps)) / fps} />
			</Sequence>
		</AbsoluteFill>
	);
};

export const duracionPegadito = (fps: number) => Math.ceil(DURACION * fps);
