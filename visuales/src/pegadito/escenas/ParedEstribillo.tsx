// ESCENA · Estribillo "PEGADITO A LA PARED" (2.5D). Se reusa en los 4 estribillos cambiando qué vez de cada frase usa.
// Idea: la letra no se "muestra", se ESTAMPA. Cada palabra viaja desde la cámara y pega contra una pared de revoque
// en el instante exacto en que se canta (frases.json): al pegar pierde la extrusión (queda "pegadita"), se aplasta,
// la pared se agrieta y la luz se prende donde pegó. Planos:
//  A · "LA PARED" sobre una pared derecha en perspectiva rasante (letras gigantes que se pierden en la fuga).
//  A'· "EN LO OSCURO" → se apaga la luz: queda solo el contorno de las letras.
//  B · "LA PARED" (2ª) → paneo látigo (desenfoque direccional) a la pared izquierda.
//  C · "SI TE CAÉS YO TE SUBO" → palabras apiladas de abajo hacia arriba; la cámara sube con ellas.
//  D · "PEGADITO / A LA PARED" → pared de frente, de borde a borde, grietas desde el impacto.
//  E · 2ª vez → la cámara se pega a la pared: perspectiva extrema y la frase repetida en contorno corriendo por la pared.
import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {TextoCromo, anchoTexto, tamParaAncho, type Corte} from '../capas2d/Tipo';
import {Pared2D} from '../capas2d/Pared2D';
import {Vineta, sacudon} from '../capas2d/Efectos';
import {Grano} from '../capas2d/Acabado';
import {PALETA} from '../paleta';
import {cae, clamp01, curva, entra, frase, golpe, mezcla} from '../lib/audio';

type Variante = 'cromo' | 'violeta' | 'blanco' | 'negro';
const azar = (i: number, k: number) => {
	const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
	return s - Math.floor(s);
};

/** Palabra que vuela desde la cámara y se estampa (coordenadas locales de la pared: x,y = centro de la palabra). */
const Estampa: React.FC<{t: number; impacto: number; texto: string; ancho: number; x: number; y: number; corte?: Corte; variante?: Variante; viaje?: number; lejos: number; rz?: number; luz?: number}> = ({
	t, impacto, texto, ancho, x, y, corte = 'flyer', variante = 'cromo', viaje = 0.26, lejos, rz = 0, luz = 1,
}) => {
	if (t < impacto - viaje) return null;
	const k = cae(t, impacto - viaje, impacto);
	const post = t >= impacto ? t - impacto : -1;
	const golpeado = post >= 0 ? Math.exp(-post / 0.09) : 0;
	const capas = variante === 'negro' ? 0 : post < 0 ? 14 : Math.round(mezcla(14, 2, clamp01(post / 0.1)));
	const tam = tamParaAncho(texto, corte, ancho);
	const z = mezcla(lejos, 2, k);
	return (
		<div style={{position: 'absolute', left: x, top: y, transformStyle: 'preserve-3d',
			transform: `translate3d(0, 0, ${z}px) rotateZ(${rz}deg) scale(${1 + 0.1 * golpeado}, ${1 - 0.16 * golpeado}) translate(-50%, -50%)`,
			opacity: clamp01((t - (impacto - viaje)) / 0.06), filter: post < 0 ? `blur(${(6 * (1 - k)).toFixed(1)}px)` : undefined}}>
			{/* sombra de contacto: la pared se oscurece detrás de la palabra */}
			<div style={{position: 'absolute', inset: '-10% -4%', background: 'radial-gradient(closest-side, rgba(0,0,0,0.85), transparent)', opacity: post >= 0 ? 1 : 0, transform: 'translateZ(-1px)'}} />
			<TextoCromo texto={texto} tam={tam} corte={corte} capas={capas} dy={1.1} dx={0.25} variante={variante} luz={luz}
				reflejo={post >= 0 ? post / 0.55 : -1} aberracion={tam * 0.035 * golpeado} />
		</div>
	);
};

/** Grietas que salen del punto de impacto (SVG, determinístico). */
const Grietas: React.FC<{t: number; impacto: number; x: number; y: number; largo: number; semilla: number}> = ({t, impacto, x, y, largo, semilla}) => {
	if (t < impacto) return null;
	const k = entra(t, impacto, impacto + 0.18);
	const ramas = Array.from({length: 9}, (_, i) => {
		const a = (i / 9) * Math.PI * 2 + azar(semilla, i) * 0.6;
		const l = largo * (0.35 + 0.65 * azar(semilla, i + 20)) * k;
		const p = [[0, 0]];
		for (let s = 1; s <= 5; s++) {
			const d = (l * s) / 5;
			const q = a + (azar(semilla + s, i) - 0.5) * 0.5;
			p.push([Math.cos(q) * d, Math.sin(q) * d * 0.7]);
		}
		return p.map(([px, py]) => `${(px + largo).toFixed(1)},${(py + largo).toFixed(1)}`).join(' ');
	});
	return (
		<svg width={largo * 2} height={largo * 2} style={{position: 'absolute', left: x - largo, top: y - largo, overflow: 'visible', transform: 'translateZ(1px)'}}>
			{ramas.map((r, i) => (
				<polyline key={i} points={r} fill="none" stroke="#000" strokeWidth={largo * 0.012} strokeLinejoin="round" />
			))}
			{ramas.map((r, i) => (
				<polyline key={`l${i}`} points={r} fill="none" stroke={PALETA.cromo} strokeOpacity={0.35 * (1 - k * 0.5)} strokeWidth={largo * 0.003} transform={`translate(${largo * 0.004} ${largo * 0.004})`} />
			))}
		</svg>
	);
};

export type VezEstribillo = {laPared: [number, number]; oscuro: number; subo: number; pegaito: number[]};
export const ESTRIBILLO_1: VezEstribillo = {laPared: [1, 2], oscuro: 0, subo: 0, pegaito: [0, 1]};

export const ParedEstribillo: React.FC<{desde: number; vez?: VezEstribillo}> = ({desde, vez = ESTRIBILLO_1}) => {
	const frame = useCurrentFrame();
	const {fps, width: W, height: H} = useVideoConfig();
	const t = desde + frame / fps;

	const lp1 = frase('la_pared', vez.laPared[0]), lp2 = frase('la_pared', vez.laPared[1]), osc = frase('en_lo_oscuro', vez.oscuro);
	const sub = frase('te_subo', vez.subo);
	const pg1 = frase('pegaito', vez.pegaito[0]);
	const pg2 = vez.pegaito[1] !== undefined ? frase('pegaito', vez.pegaito[1]) : null;
	const ult = (p: {palabras: {inicio: number}[]}) => p.palabras[p.palabras.length - 1].inicio;

	const kick = golpe('kicks', t, 0.16, 0.3);
	const graves = curva('graves', t);
	// cortes de plano (un poco antes de la palabra que manda en cada plano)
	const cB = lp2.palabras[0].inicio - 0.12, cC = sub.inicio - 0.3, cD = pg1.inicio - 0.28, cE = pg2 ? pg2.inicio - 0.28 : 1e9;
	const plano = t < cB ? 'A' : t < cC ? 'B' : t < cD ? 'C' : t < cE ? 'D' : 'E';

	// impactos "grandes" (pocos: fotosensibilidad) que prenden la pared
	const grandes = [ult(lp1), ult(lp2), pg1.palabras[0].inicio, ult(pg1), ...(pg2 ? [pg2.palabras[0].inicio, ult(pg2)] : [])];
	let imp = 0;
	for (const i of grandes) if (t >= i) imp = Math.max(imp, Math.exp(-(t - i) / 0.16));
	const apagado = plano === 'A' ? clamp01((t - osc.palabras[osc.palabras.length - 1].inicio) / 0.1) : 0;
	const luz = (1 - 0.9 * apagado) * (0.55 + 0.45 * kick + 0.7 * imp);
	const [shx, shy] = sacudon(t, W * (0.01 * imp + 0.0025 * kick));
	const P = W * 0.7;

	// ---------- planos ----------
	let mundo: React.ReactNode = null;
	if (plano === 'A' || plano === 'B') {
		// pared rasante: el borde cercano a un costado, se pierde en la fuga del otro
		const der = plano === 'A';
		const s = der ? 1 : -1;
		const ini = der ? lp1.inicio - 0.6 : cB;
		const avance = (t - ini) * W * 0.06; // la cámara camina pegada a la pared
		const Lw = W * 5, Hw = H * 1.25, pre = W * 0.35;
		const palabra = der ? lp1 : lp2;
		const xPal = pre + W * (der ? 1.15 : 1.3); // centro de "LA PARED" en la pared
		mundo = (
			<div style={{position: 'absolute', left: der ? W * 0.5 - W * 0.62 : undefined, right: der ? undefined : W * 0.5 - W * 0.62, top: H / 2 - Hw / 2, width: Lw, height: Hw,
				transformOrigin: der ? '0 50%' : '100% 50%', transformStyle: 'preserve-3d',
				transform: `rotateY(${s * 70}deg) translateX(${s * (-pre - avance)}px)`}}>
				<Pared2D ancho={Lw} alto={Hw} luz={luz} desde="foco" focoX={der ? (xPal - W * 0.3) / Lw : 1 - (xPal - W * 0.3) / Lw} focoY={0.5} semilla={der ? 1 : 2}>
					{/* "LA" y "PARED" pegan cada una en su sílaba (las dos últimas palabras de la frase) */}
					{(() => {
						const tam = tamParaAncho('LA PARED', 'flyer', W * 1.7);
						const wLa = anchoTexto('LA', 'flyer', tam), wPa = anchoTexto('PARED', 'flyer', tam);
						const x0 = der ? xPal : Lw - xPal, y0 = Hw * (der ? 0.4 : 0.5);
						const pl = palabra.palabras;
						return (
							<>
								<Estampa t={t} impacto={pl[pl.length - 2].inicio} texto="LA" ancho={wLa} x={x0 - W * 0.85 + wLa / 2} y={y0} lejos={W * 0.5} variante={der ? 'cromo' : 'violeta'} luz={1 - 0.8 * apagado} />
								<Estampa t={t} impacto={ult(palabra)} texto="PARED" ancho={wPa} x={x0 + W * 0.85 - wPa / 2} y={y0} lejos={W * 0.5} variante={der ? 'cromo' : 'violeta'} luz={1 - 0.8 * apagado} />
							</>
						);
					})()}
					{der ? (
						<Estampa t={t} impacto={osc.palabras[osc.palabras.length - 1].inicio} texto="EN LO OSCURO" corte="ancha" variante="negro" ancho={W * 1.9} x={xPal + W * 0.35} y={Hw * 0.83} lejos={W * 0.4} viaje={0.18} />
					) : null}
				</Pared2D>
			</div>
		);
	} else if (plano === 'C') {
		// pared de frente; las palabras se apilan de abajo hacia arriba y la cámara sube
		const palabras = ['SI', 'TE CAÉS', 'YO', 'TE', 'SUBO'];
		const idx = [0, 1, 3, 4, 5];
		const paso = H * 0.36;
		const tiempos = idx.map((i) => (sub.palabras[i] ?? sub.palabras[sub.palabras.length - 1]).inicio);
		let n = 0, subir = 0;
		for (let i = 0; i < tiempos.length; i++) {
			if (t >= tiempos[i] - 0.1) n = i;
			if (i > 0) subir += paso * entra(t, tiempos[i] - 0.12, tiempos[i] + 0.2);
		}
		const Hw = H * 3.2;
		mundo = (
			<div style={{position: 'absolute', left: -W * 0.1, top: H * 0.5 - Hw + H * 0.75 + subir, width: W * 1.2, height: Hw, transformStyle: 'preserve-3d', transform: `translateZ(${-W * 0.05}px) rotateX(${mezcla(-8, 6, clamp01((t - cC) / 1.8))}deg)`}}>
				<Pared2D ancho={W * 1.2} alto={Hw} luz={0.35 + 0.4 * kick} desde="foco" focoX={0.5} focoY={(Hw - H * 0.75 - n * paso) / Hw} semilla={3}>
					{palabras.map((w, i) => (
						<Estampa key={i} t={t} impacto={tiempos[i]} texto={w} corte={i % 2 ? 'ancha' : 'flyer'} ancho={w.length > 3 ? W * 0.78 : W * 0.34}
							x={W * 0.6 + (i % 2 ? 1 : -1) * W * 0.12} y={Hw - H * 0.75 - i * paso} lejos={W * 0.45} viaje={0.2} variante={i === 4 ? 'violeta' : 'blanco'} rz={(i % 2 ? 1 : -1) * 3} />
					))}
				</Pared2D>
			</div>
		);
	} else if (plano === 'D') {
		// de frente, de borde a borde
		const push = mezcla(1, 1.08, clamp01((t - cD) / (cE === 1e9 ? 3 : cE - cD)));
		const Wp = W * 1.1, Hp = H * 1.1;
		mundo = (
			<div style={{position: 'absolute', left: (W - Wp) / 2, top: (H - Hp) / 2, width: Wp, height: Hp, transformStyle: 'preserve-3d', transform: `scale(${push})`}}>
				<Pared2D ancho={Wp} alto={Hp} luz={luz + 0.1} desde="foco" focoX={0.5} focoY={0.5} semilla={4}>
					<Grietas t={t} impacto={pg1.palabras[0].inicio} x={Wp * 0.5} y={Hp * 0.36} largo={W * 0.5} semilla={7} />
					<Grietas t={t} impacto={ult(pg1)} x={Wp * 0.62} y={Hp * 0.7} largo={W * 0.35} semilla={13} />
					<Estampa t={t} impacto={pg1.palabras[0].inicio} texto="PEGADITO" ancho={W * 1.0} x={Wp / 2} y={Hp * 0.37} lejos={W * 0.55} />
					<Estampa t={t} impacto={ult(pg1)} texto="A LA PARED" corte="ancha" ancho={W * 0.9} x={Wp / 2} y={Hp * 0.74} lejos={W * 0.55} variante="violeta" />
				</Pared2D>
			</div>
		);
	} else {
		// E: la cámara pegada a la pared. Pared casi paralela a la mirada; la frase repetida en contorno corre por la pared.
		const Lw = W * 6, Hw = H * 1.4, pre = W * 0.3;
		const corre = ((t - cE) * W * 0.9) % (W * 2.6);
		const filas = [0.14, 0.38, 0.62, 0.86];
		const ang = mezcla(48, 62, entra(t, cE, cE + 0.6));
		mundo = (
			<div style={{position: 'absolute', left: W * 0.5 - W * 0.58, top: H / 2 - Hw / 2, width: Lw, height: Hw, transformOrigin: '0 50%', transformStyle: 'preserve-3d', transform: `rotateY(${ang}deg) translateX(${-pre}px)`}}>
				<Pared2D ancho={Lw} alto={Hw} luz={luz + 0.15} desde="foco" focoX={0.2} focoY={0.5} semilla={5}>
					{filas.map((fy, i) => (
						<div key={i} style={{position: 'absolute', left: -corre * (i % 2 ? -1 : 1) - W * 2.6, top: Hw * fy, translate: '0 -50%', transform: 'translateZ(1px)'}}>
							<TextoCromo texto={'PEGADITO A LA PARED   '.repeat(6)} tam={Hw * 0.2} corte={i % 2 ? 'ancha' : 'flyer'} capas={0} variante="negro" />
						</div>
					))}
					{pg2 ? (
						<>
							<Estampa t={t} impacto={pg2.palabras[0].inicio} texto="PEGADITO" ancho={W * 2.0} x={pre + W * 1.15} y={Hw * 0.34} lejos={W * 0.5} variante="blanco" />
							<Estampa t={t} impacto={ult(pg2)} texto="A LA PARED" corte="ancha" ancho={W * 1.7} x={pre + W * 1.05} y={Hw * 0.8} lejos={W * 0.5} variante="violeta" />
						</>
					) : null}
				</Pared2D>
			</div>
		);
	}

	// paneo látigo al entrar a B: desenfoque horizontal (SVG) y corrimiento
	const latigo = plano === 'B' ? 1 - entra(t, cB, cB + 0.4) : 0;
	const desenfX = W * 0.04 * latigo;
	return (
		<AbsoluteFill style={{backgroundColor: PALETA.negro, overflow: 'hidden'}}>
			<svg width="0" height="0" style={{position: 'absolute'}}>
				<filter id="latigo" x="-5%" y="0" width="110%" height="100%">
					<feGaussianBlur stdDeviation={`${desenfX.toFixed(1)} 0`} />
				</filter>
			</svg>
			<AbsoluteFill style={{filter: desenfX > 0.5 ? 'url(#latigo)' : undefined, translate: `${(-latigo * W * 0.5 + shx).toFixed(1)}px ${shy.toFixed(1)}px`}}>
				<AbsoluteFill style={{perspective: P, perspectiveOrigin: '50% 50%', scale: String(1 + 0.012 * graves * kick)}}>
					<div style={{position: 'absolute', inset: 0, transformStyle: 'preserve-3d'}}>{mundo}</div>
				</AbsoluteFill>
			</AbsoluteFill>
			<Vineta fuerza={0.85} />
			<Grano t={t} fuerza={0.06} />
		</AbsoluteFill>
	);
};
