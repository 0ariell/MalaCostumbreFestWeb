// ESCENA E08 · Estribillo "PEGADITO A LA PARED" (2.5D). Variantes de la misma escena: E10, E13, E16, E18.
// Un pasillo de hormigón en la oscuridad (CSS 3D), con zócalos de luz violeta. Las palabras llegan desde la cámara
// y se ESTAMPAN contra la pared en el instante exacto en que se cantan: al pegar pierden la extrusión (quedan
// "pegaditas"), se ensanchan apenas y la pared se ilumina. La cámara acusa cada impacto.
//  · "LA PARED" → pared derecha, perspectiva rasante extrema.   · "EN LO OSCURO" → se apaga todo.
//  · "LA PARED" (2ª) → pared izquierda, la cámara gira.          · "SI TE CAÉS YO TE SUBO" → palabras que suben.
//  · "PEGADITO A LA PARED" → de frente al fondo, de borde a borde.  · 2ª vez → la cámara se pega a la pared.
import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {TextoCromo, tamParaAncho, type Corte} from '../capas2d/Tipo';
import {Pared2D} from '../capas2d/Pared2D';
import {Distorsion, Vineta, sacudon} from '../capas2d/Efectos';
import {Grano} from '../capas2d/Acabado';
import {PALETA} from '../paleta';
import {cae, clamp01, curva, entra, frase, golpe, mezcla, suave} from '../lib/audio';

/** Palabra que vuela y se estampa contra la pared (coordenadas locales de la pared: x,y desde el centro). */
const Estampa: React.FC<{t: number; impacto: number; texto: string; ancho: number; x: number; y: number; corte?: Corte; variante?: 'cromo' | 'violeta' | 'blanco' | 'negro'; viaje?: number; lejos: number; rz?: number}> = ({t, impacto, texto, ancho, x, y, corte = 'flyer', variante = 'cromo', viaje = 0.3, lejos, rz = 0}) => {
	if (t < impacto - viaje) return null;
	const k = cae(t, impacto - viaje, impacto);
	const post = t >= impacto ? t - impacto : -1;
	const golpeado = post >= 0 ? Math.exp(-post / 0.1) : 0;
	const capas = post < 0 ? 16 : Math.round(mezcla(16, 3, clamp01(post / 0.12)));
	const tam = tamParaAncho(texto, corte, ancho);
	return (
		<div style={{position: 'absolute', left: '50%', top: '50%', transformStyle: 'preserve-3d',
			transform: `translate3d(${x}px, ${y}px, ${mezcla(lejos, 3, k)}px) rotateZ(${rz}deg) scale(${1 + 0.07 * golpeado}, ${1 - 0.1 * golpeado}) translate(-50%, -50%)`}}>
			{/* sombra de contacto: la pared se oscurece detrás de la palabra */}
			<div style={{position: 'absolute', inset: '-8% -3%', background: 'radial-gradient(closest-side, rgba(0,0,0,0.8), transparent)', opacity: post >= 0 ? 1 : 0, transform: 'translateZ(-2px)'}} />
			<TextoCromo texto={texto} tam={tam} corte={corte} capas={capas} dy={1.1} dx={0.3} variante={variante} reflejo={post >= 0 ? post / 0.6 : -1} aberracion={tam * 0.04 * golpeado} />
		</div>
	);
};

export const ParedEstribillo: React.FC<{desde: number; vez?: number}> = ({desde}) => {
	const frame = useCurrentFrame();
	const {fps, width: W, height: H} = useVideoConfig();
	const t = desde + frame / fps;

	const lp1 = frase('la_pared', 1), lp2 = frase('la_pared', 2), osc = frase('en_lo_oscuro', 0);
	const sub = frase('te_subo', 0), pg1 = frase('pegaito', 0), pg2 = frase('pegaito', 1);
	const ult = (p: {palabras: {inicio: number}[]}) => p.palabras[p.palabras.length - 1].inicio;

	const impactos = [ult(lp1), ult(lp2), ...sub.palabras.map((w) => w.inicio), pg1.palabras[0].inicio, ult(pg1), pg2.palabras[0].inicio, ult(pg2)];
	let imp = 0;
	for (const i of impactos) if (t >= i) imp = Math.max(imp, Math.exp(-(t - i) / 0.12));
	const kick = golpe('kicks', t, 0.14, 0.3);
	const graves = curva('graves', t);
	const oscuro = clamp01((t - osc.palabras[2].inicio) / 0.12) * (1 - clamp01((t - (ult(lp2) - 0.35)) / 0.2));
	const luz = (1 - 0.85 * oscuro) * (0.35 + 0.45 * kick + 1.1 * imp);

	// medidas del pasillo
	const X = W * 0.62, L = W * 3.2, AH = H * 1.7; // media distancia entre paredes, largo, alto
	// cámara: posición (x, z) y giro (yaw) por tramos
	let cx = 0, cz = 0, cy = 0, yaw = 0, pitch = 0, persp = W * 0.55;
	if (t < ult(lp2) - 0.35) {
		const k = entra(t, lp1.inicio - 0.8, ult(lp1) + 1.2);
		cx = mezcla(-X * 0.2, -X * 0.45, k); cz = mezcla(W * 0.9, W * 0.5, k); yaw = mezcla(-38, -52, k);
	} else if (t < sub.inicio - 0.3) {
		const k = suave((t - (ult(lp2) - 0.35)) / 0.45);
		cx = mezcla(-X * 0.45, X * 0.45, k); cz = W * 0.5; yaw = mezcla(-52, 50, k);
	} else if (t < pg1.inicio - 0.3) {
		const k = entra(t, sub.inicio - 0.3, pg1.inicio - 0.3);
		cx = mezcla(X * 0.45, 0, suave(k * 2)); cz = mezcla(W * 0.5, -L * 0.15, k); yaw = mezcla(50, 0, suave(k * 2));
		cy = mezcla(H * 0.25, -H * 0.3, k); pitch = mezcla(0, 10, k);
	} else if (t < pg2.inicio - 0.25) {
		const k = entra(t, pg1.inicio - 0.3, pg1.inicio + 0.5);
		cz = mezcla(-L * 0.15, -L * 0.22, k); cy = mezcla(-H * 0.3, 0, k); pitch = mezcla(10, 0, k);
	} else {
		const k = entra(t, pg2.inicio - 0.25, pg2.inicio + 0.45);
		cz = mezcla(-L * 0.22, -L * 0.62, k); persp = mezcla(W * 0.55, W * 0.32, k); // gran angular, pegados a la pared
	}
	const [sx, sy] = sacudon(t, W * 0.012 * imp + W * 0.003 * kick);

	const fondo = -L * 0.92; // z de la pared del fondo (respecto del origen)
	return (
		<AbsoluteFill style={{backgroundColor: PALETA.negro, overflow: 'hidden'}}>
			<Distorsion id="pared" escala={W * 0.01 * graves * kick} t={t}>
				<AbsoluteFill style={{perspective: persp, perspectiveOrigin: '50% 50%', transform: `translate(${sx}px, ${sy}px)`}}>
					<div style={{position: 'absolute', inset: 0, transformStyle: 'preserve-3d',
						transform: `rotateX(${pitch}deg) rotateY(${yaw}deg) translate3d(${-cx}px, ${-cy}px, ${-cz}px)`}}>
						{/* pared derecha */}
						<div style={{position: 'absolute', left: '50%', top: '50%', transformStyle: 'preserve-3d', transform: `translate3d(${X}px, 0, ${-L * 0.46}px) rotateY(-90deg) translate(-50%, -50%)`}}>
							<Pared2D ancho={L} alto={AH} luz={luz} semilla={1}>
								<Estampa t={t} impacto={ult(lp1)} texto="LA PARED" ancho={L * 0.3} x={L * 0.16} y={-AH * 0.02} lejos={W * 1.2} />
								<Estampa t={t} impacto={osc.palabras[2].inicio} texto="EN LO OSCURO" corte="ancha" variante="negro" ancho={L * 0.2} x={-L * 0.12} y={AH * 0.22} lejos={W * 0.8} viaje={0.2} />
							</Pared2D>
						</div>
						{/* pared izquierda */}
						<div style={{position: 'absolute', left: '50%', top: '50%', transformStyle: 'preserve-3d', transform: `translate3d(${-X}px, 0, ${-L * 0.46}px) rotateY(90deg) translate(-50%, -50%)`}}>
							<Pared2D ancho={L} alto={AH} luz={luz} semilla={2}>
								<Estampa t={t} impacto={ult(lp2)} texto="LA PARED" ancho={L * 0.3} x={-L * 0.16} y={-AH * 0.02} lejos={W * 1.2} variante="violeta" />
							</Pared2D>
						</div>
						{/* pared del fondo */}
						<div style={{position: 'absolute', left: '50%', top: '50%', transformStyle: 'preserve-3d', transform: `translate3d(0, 0, ${fondo}px) translate(-50%, -50%)`}}>
							<Pared2D ancho={2 * X} alto={AH} luz={luz * 1.2} semilla={3}>
								{['SI', 'TE CAÉS', 'YO', 'TE', 'SUBO'].map((w, i) => {
									const p = sub.palabras[[0, 1, 3, 4, 5][i]] ?? sub.palabras[sub.palabras.length - 1];
									const visible = t < pg1.inicio - 0.1;
									return visible ? (
										<Estampa key={i} t={t} impacto={p.inicio} texto={w} corte="ancha" ancho={w.length > 3 ? X * 0.75 : X * 0.32}
											x={(i % 2 ? 1 : -1) * X * 0.38} y={AH * 0.3 - i * AH * 0.14} lejos={W * 0.9} viaje={0.22} variante={i === 4 ? 'violeta' : 'blanco'} rz={(i % 2 ? 1 : -1) * 2} />
									) : null;
								})}
								<Estampa t={t} impacto={pg1.palabras[0].inicio} texto="PEGADITO" ancho={2 * X * 0.98} x={0} y={-AH * 0.08} lejos={W * 1.1} />
								<Estampa t={t} impacto={ult(pg1)} texto="A LA PARED" corte="ancha" ancho={2 * X * 0.7} x={0} y={AH * 0.17} lejos={W * 1.1} variante="violeta" />
								{t > pg2.inicio - 0.3 ? (
									<>
										<Estampa t={t} impacto={pg2.palabras[0].inicio} texto="PEGADITO" ancho={2 * X * 1.25} x={0} y={-AH * 0.08} lejos={W * 0.7} variante="blanco" />
										<Estampa t={t} impacto={ult(pg2)} texto="A LA PARED" corte="ancha" ancho={2 * X * 1.1} x={0} y={AH * 0.17} lejos={W * 0.7} />
									</>
								) : null}
							</Pared2D>
						</div>
						{/* piso: negro brillante con el reflejo de la luz */}
						<div style={{position: 'absolute', left: '50%', top: '50%', width: 2 * X, height: L, transform: `translate3d(-50%, -50%, 0) translate3d(0, ${AH / 2}px, ${-L * 0.46}px) rotateX(90deg)`,
							background: `radial-gradient(60% 40% at 50% 10%, rgba(139,92,246,${(0.25 * luz).toFixed(3)}), transparent 70%), #020104`}} />
					</div>
				</AbsoluteFill>
			</Distorsion>
			<Vineta fuerza={0.8} />
			<Grano t={t} fuerza={0.06} />
		</AbsoluteFill>
	);
};
