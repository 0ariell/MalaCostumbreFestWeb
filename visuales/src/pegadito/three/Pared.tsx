// Pared urbana: revoque/hormigón generado con ruido (determinístico, sin texturas externas).
import React, {useMemo} from 'react';
import * as THREE from 'three';

const hash = (x: number, y: number) => {
	const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
	return s - Math.floor(s);
};
const ruido = (x: number, y: number) => {
	const ix = Math.floor(x), iy = Math.floor(y);
	const fx = x - ix, fy = y - iy;
	const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
	const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
	return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};

/** Mapa de relieve del revoque (gris), en una textura de N×N. */
export const useTexturaRevoque = (N = 512) =>
	useMemo(() => {
		const data = new Uint8Array(N * N * 4);
		for (let y = 0; y < N; y++) {
			for (let x = 0; x < N; x++) {
				let v = 0, amp = 0.5, f = 4 / N;
				for (let o = 0; o < 6; o++) {
					v += amp * ruido(x * f, y * f);
					amp *= 0.5;
					f *= 2.1;
				}
				// grietas/costuras horizontales tipo bloque
				const junta = Math.abs(((y / N) * 6) % 1 - 0.5) < 0.006 ? 0.35 : 0;
				const g = Math.max(0, Math.min(255, (v - junta) * 255));
				const i = (y * N + x) * 4;
				data[i] = data[i + 1] = data[i + 2] = g;
				data[i + 3] = 255;
			}
		}
		const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
		t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.repeat.set(3, 2);
		t.needsUpdate = true;
		return t;
	}, [N]);

export const Pared: React.FC<{
	ancho?: number;
	alto?: number;
	color?: string;
	position?: [number, number, number];
	rotation?: [number, number, number];
}> = ({ancho = 40, alto = 24, color = '#1a1820', ...t}) => {
	const tex = useTexturaRevoque();
	return (
		<mesh {...t}>
			<planeGeometry args={[ancho, alto, 1, 1]} />
			<meshStandardMaterial color={color} roughness={0.92} metalness={0.05} map={tex} bumpMap={tex} bumpScale={2.5} />
		</mesh>
	);
};
