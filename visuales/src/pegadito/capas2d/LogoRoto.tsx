// El logo partido en fragmentos 2.5D: cada fragmento es la imagen original recortada con clip-path,
// movida en un espacio con perspectiva. Armado (armado=1, rotura=0) es el logo exacto, sin recolorear.
import React from 'react';
import {Img} from 'remotion';
import datos from '../../../public/brand/logo-fragmentos.json';
import {LOGO} from '../../lib/marca';

type Frag = {v: number[]; c: number[]; cov: number};
const D = datos as {ancho: number; alto: number; fragmentos: Frag[]};
const azar = (i: number, k: number) => {
	const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
	return s - Math.floor(s);
};
const POLI = D.fragmentos.map((f) => {
	const p = [0, 1, 2].map((k) => `${((f.v[2 * k] / D.ancho) * 100).toFixed(2)}% ${((f.v[2 * k + 1] / D.alto) * 100).toFixed(2)}%`);
	return {clip: `polygon(${p.join(',')})`, ox: (f.c[0] / D.ancho) * 100, oy: (f.c[1] / D.alto) * 100};
});

export const LogoRoto: React.FC<{
	ancho: number;
	/** 0 = disperso en la oscuridad · 1 = armado. Escalonado por fragmento. */
	armado: number;
	/** 0 = entero · 1 = estallado hacia la cámara. */
	rotura?: number;
	/** Brillo de la imagen (la luz que lo revela). */
	luz?: number;
	/** Tiempo (s) para la deriva lenta de los fragmentos sueltos. */
	t?: number;
	/** Halo violeta detrás (0–1). */
	halo?: number;
	/** Reflejo que cruza el logo armado (0–1, fuera de rango = nada). */
	reflejo?: number;
}> = ({ancho, armado, rotura = 0, luz = 1, t = 0, halo = 0, reflejo = -1}) => {
	const alto = (ancho * D.alto) / D.ancho;
	const margen = (LOGO.margenHalo / LOGO.ancho) * ancho;
	return (
		<div style={{position: 'relative', width: ancho, height: alto, transformStyle: 'preserve-3d'}}>
			{halo > 0 && rotura < 0.2 ? (
				<Img src={LOGO.halo} style={{position: 'absolute', left: -margen, top: -margen, width: ancho + 2 * margen, height: alto + 2 * margen, opacity: Math.min(1, halo), mixBlendMode: 'screen', translate: '0 0 -40px'}} />
			) : null}
			{POLI.map((p, i) => {
				const ret = azar(i, 7) * 0.5;
				const a = Math.min(1, Math.max(0, (armado - ret) / (1 - ret)));
				const e = 1 - Math.pow(1 - a, 3);
				const r = rotura * (0.5 + azar(i, 11));
				const lejos = 1 - e;
				const deriva = lejos * 14 * Math.sin(t * 0.8 + i);
				const x = lejos * (azar(i, 1) - 0.5) * ancho * 1.6 + r * (p.ox - 50) * ancho * 0.045;
				const y = lejos * (azar(i, 2) - 0.5) * alto * 1.8 + deriva + r * (p.oy - 50) * alto * 0.06;
				const z = -lejos * (300 + azar(i, 3) * 1400) + Math.min(1, r) * ancho * (0.25 + azar(i, 10) * 0.9);
				const rx = lejos * (azar(i, 4) - 0.5) * 300 + r * (azar(i, 12) - 0.5) * 200;
				const ry = lejos * (azar(i, 5) - 0.5) * 300 + r * (azar(i, 13) - 0.5) * 200;
				const rz = lejos * (azar(i, 6) - 0.5) * 200 + r * (azar(i, 14) - 0.5) * 120;
				// los fragmentos sueltos solo dejan ver sus bordes (más oscuros); armados, la imagen completa
				const brillo = luz * (0.25 + 0.75 * e) * (1 + 1.2 * Math.min(1, r));
				return (
					<Img
						key={i}
						src={LOGO.src}
						style={{
							position: 'absolute', inset: 0, width: ancho, height: alto, clipPath: p.clip,
							transformOrigin: `${p.ox}% ${p.oy}%`,
							transform: `translate3d(${x}px, ${y}px, ${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)`,
							filter: brillo < 0.999 || brillo > 1.001 ? `brightness(${brillo.toFixed(3)})` : undefined,
							backfaceVisibility: 'visible',
						}}
					/>
				);
			})}
			{reflejo > -0.2 && reflejo < 1.2 ? (
				<div style={{position: 'absolute', inset: 0, WebkitMaskImage: `url(${LOGO.src})`, maskImage: `url(${LOGO.src})`, WebkitMaskSize: '100% 100%', maskSize: '100% 100%',
					background: `linear-gradient(110deg, transparent ${reflejo * 100 - 12}%, rgba(255,255,255,0.9) ${reflejo * 100}%, transparent ${reflejo * 100 + 8}%)`, mixBlendMode: 'screen', translate: '0 0 1px'}} />
			) : null}
		</div>
	);
};
