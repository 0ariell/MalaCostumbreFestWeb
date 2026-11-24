// Borrador para aprobar el estilo: primeros 5 s de cada formato en MP4 + fotogramas clave en PNG.
// Uso: npm run borrador   (o: node scripts/borrador.mjs MarcaCuadrada)
import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';

const FORMATOS = {
	MarcaCuadrada: 'cuadrada',
	MarcaMarquesina: 'marquesina',
};
// Momentos clave (cuadros a 30 fps, loop de 606): entrada del logo, barrido cromado, estrobo, golpe de mitad, frase.
const CLAVE = {entrada: 4, barrido: 89, estrobo: 285, golpe: 304, frase: 430};

const pedidos = process.argv.slice(2);
const ids = pedidos.length ? pedidos : Object.keys(FORMATOS);
mkdirSync('out/fotogramas', {recursive: true});

const correr = (args) => {
	const t0 = Date.now();
	execFileSync('npx', ['remotion', ...args, '--log=warn'], {stdio: 'inherit'});
	return ((Date.now() - t0) / 1000).toFixed(1);
};

for (const id of ids) {
	const nombre = FORMATOS[id];
	const s = correr(['render', id, `out/borrador-${nombre}.mp4`, '--frames=0-149']);
	console.log(`${id}: 5 s de video en ${s} s`);
	for (const [momento, cuadro] of Object.entries(CLAVE)) {
		correr(['still', id, `out/fotogramas/${nombre}-${momento}.png`, `--frame=${cuadro}`]);
	}
	console.log(`${id}: fotogramas listos`);
}
