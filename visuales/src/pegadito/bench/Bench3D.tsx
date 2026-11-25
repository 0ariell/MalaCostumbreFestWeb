// Prueba de velocidad: escena 3D representativa (texto extruido cromado + pared + luces + cámara que se mueve).
import React from 'react';
import {ThreeCanvas} from '@remotion/three';
import {PerspectiveCamera} from '@react-three/drei';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {Entorno} from '../three/Entorno';
import {TextoCromo} from '../three/TextoCromo';
import {Pared} from '../three/Pared';
import {PALETA} from '../paleta';

const Camara: React.FC = () => {
	const f = useCurrentFrame();
	const {fps} = useVideoConfig();
	const t = f / fps;
	return <PerspectiveCamera makeDefault fov={38} position={[Math.sin(t * 0.6) * 3, 0.6 + Math.sin(t) * 0.3, 9 - t * 0.4]} rotation={[0, Math.sin(t * 0.6) * 0.25, 0]} />;
};

export const Bench3D: React.FC = () => {
	const {width, height} = useVideoConfig();
	const f = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: PALETA.negro}}>
			<ThreeCanvas width={width} height={height} gl={{antialias: true}} dpr={1}>
				<color attach="background" args={[PALETA.negro]} />
				<Camara />
				<Entorno />
				<ambientLight intensity={0.05} />
				<spotLight position={[-6, 6, 6]} angle={0.5} penumbra={0.6} intensity={180} color={PALETA.acento} />
				<pointLight position={[4, -2, 3]} intensity={40} color={PALETA.cromo} />
				<Pared position={[0, 0, -1.2]} />
				<TextoCromo texto="PEGADITO" tam={1.6} fondo={0.6} position={[0, 0.9, 0]} rotation={[0, Math.sin(f / 40) * 0.2, 0]} />
				<TextoCromo texto="A LA PARED" tam={1.1} fondo={0.4} position={[0, -0.9, 0]} material="cromoVioleta" />
			</ThreeCanvas>
		</AbsoluteFill>
	);
};
