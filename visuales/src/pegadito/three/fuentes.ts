// Fuentes 3D (Archivo convertida con scripts/fuente-3d.py). Import directo: carga sincrónica, sin parpadeos al renderizar.
import {FontLoader, type Font} from 'three/examples/jsm/loaders/FontLoader.js';
import flyer from '../../../public/fonts/archivo-3d-flyer.json';
import ancha from '../../../public/fonts/archivo-3d-ancha.json';

const loader = new FontLoader();
export const FUENTE_3D: Record<'flyer' | 'ancha', Font> = {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	flyer: loader.parse(flyer as any),
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	ancha: loader.parse(ancha as any),
};
