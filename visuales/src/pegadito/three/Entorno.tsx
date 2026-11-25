// Mapa de entorno propio (sin descargar HDRIs): un "estudio" negro con paneles de luz violeta y blanca.
// Se genera una sola vez con PMREMGenerator: es lo que hace que el metal se vea cromado de verdad.
import React, {useLayoutEffect} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {PALETA} from '../paleta';

const panel = (escena: THREE.Scene, color: string, intensidad: number, pos: [number, number, number], tam: [number, number]) => {
	const m = new THREE.Mesh(
		new THREE.PlaneGeometry(tam[0], tam[1]),
		new THREE.MeshBasicMaterial({color: new THREE.Color(color).multiplyScalar(intensidad), side: THREE.DoubleSide}),
	);
	m.position.set(...pos);
	m.lookAt(0, 0, 0);
	escena.add(m);
};

export const Entorno: React.FC<{intensidad?: number}> = ({intensidad = 1}) => {
	const {gl, scene} = useThree();
	useLayoutEffect(() => {
		const est = new THREE.Scene();
		est.background = new THREE.Color('#000000');
		// Tiras blancas arriba (reflejo duro del cromo) y paneles violeta a los costados y abajo
		panel(est, PALETA.blanco, 6 * intensidad, [0, 9, 2], [14, 1.2]);
		panel(est, PALETA.blanco, 3 * intensidad, [-7, 4, 6], [1, 8]);
		panel(est, PALETA.cromo, 2.5 * intensidad, [8, 2, 4], [2, 10]);
		panel(est, PALETA.acento, 5 * intensidad, [-9, -1, -2], [3, 12]);
		panel(est, PALETA.acento, 4 * intensidad, [6, -6, -4], [12, 2]);
		panel(est, PALETA.acentoHondo, 3 * intensidad, [0, -8, 6], [20, 4]);
		const pm = new THREE.PMREMGenerator(gl);
		const tex = pm.fromScene(est, 0.015).texture;
		scene.environment = tex;
		return () => {
			tex.dispose();
			pm.dispose();
		};
	}, [gl, scene, intensidad]);
	return null;
};
