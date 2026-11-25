// Texto extruido 3D cromado (metal con bisel). Centrado en el origen.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {TextGeometry} from 'three/examples/jsm/geometries/TextGeometry.js';
import {FUENTE_3D} from './fuentes';
import {PALETA} from '../paleta';

export type MaterialTexto = 'cromo' | 'cromoVioleta' | 'negroBrillante';

export const useGeometriaTexto = (texto: string, tam: number, fondo: number, fuente: 'flyer' | 'ancha' = 'flyer', bisel = 0.035, curva = 6) =>
	useMemo(() => {
		const g = new TextGeometry(texto, {
			font: FUENTE_3D[fuente],
			size: tam,
			depth: fondo,
			curveSegments: curva,
			bevelEnabled: bisel > 0,
			bevelThickness: bisel * tam,
			bevelSize: bisel * tam * 0.7,
			bevelSegments: 3,
		});
		g.computeBoundingBox();
		const bb = g.boundingBox!;
		g.translate(-(bb.max.x + bb.min.x) / 2, -(bb.max.y + bb.min.y) / 2, -(bb.max.z + bb.min.z) / 2);
		g.computeBoundingBox();
		return g;
	}, [texto, tam, fondo, fuente, bisel, curva]);

export const MaterialCromo: React.FC<{tipo?: MaterialTexto; emisivo?: number}> = ({tipo = 'cromo', emisivo = 0}) => {
	if (tipo === 'negroBrillante') {
		return <meshPhysicalMaterial color="#050308" metalness={0.2} roughness={0.08} clearcoat={1} clearcoatRoughness={0.05} />;
	}
	return (
		<meshPhysicalMaterial
			color={tipo === 'cromoVioleta' ? PALETA.cromo : PALETA.metal}
			metalness={1}
			roughness={tipo === 'cromoVioleta' ? 0.22 : 0.12}
			clearcoat={0.6}
			clearcoatRoughness={0.1}
			emissive={new THREE.Color(PALETA.acento)}
			emissiveIntensity={emisivo}
		/>
	);
};

export const TextoCromo: React.FC<{
	texto: string;
	tam?: number;
	fondo?: number;
	fuente?: 'flyer' | 'ancha';
	material?: MaterialTexto;
	emisivo?: number;
	position?: [number, number, number];
	rotation?: [number, number, number];
	scale?: [number, number, number] | number;
}> = ({texto, tam = 1, fondo = 0.3, fuente = 'flyer', material = 'cromo', emisivo = 0, ...t}) => {
	const geo = useGeometriaTexto(texto, tam, fondo, fuente);
	return (
		<mesh geometry={geo} {...t}>
			<MaterialCromo tipo={material} emisivo={emisivo} />
		</mesh>
	);
};
