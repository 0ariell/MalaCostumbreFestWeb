// ESCENAS E01–E05 · Apertura (2.5D): de la oscuridad absoluta al drop y el gancho "SÚPER OSCURO".
// Idea rectora: "la luz revela". Todo existe en la oscuridad y solo se ve cuando la luz lo toca
// (el tema habla de lo que "no se ve" y de "lo oscuro"). Técnica: CSS 3D (perspectiva), extrusión falsa,
// cromo pintado, fragmentos del logo con clip-path, grano, ranura, distorsión por graves.
import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {TextoCromo, tamParaAncho} from '../capas2d/Tipo';
import {LogoRoto} from '../capas2d/LogoRoto';
import {Pared2D} from '../capas2d/Pared2D';
import {En} from '../capas2d/Espacio';
import {Distorsion, Vineta, sacudon} from '../capas2d/Efectos';
import {Grano, Ranura} from '../capas2d/Acabado';
import {PALETA} from '../paleta';
import {LOGO} from '../../lib/marca';
import {DROP, FIN_VOZ_INTRO, GOLPE_SECO, cae, clamp01, curva, entra, frase, golpe, mezcla, suave} from '../lib/audio';

const MALAS = frase('malas_costumbres');
const PIERDEN = frase('no_se_pierden');
const RESPETAN = frase('se_respetan');
const OSCURO = frase('super_oscuro');
const QUE = 1.36; // primera palabra (letra.json, confianza alta)
const ARMADO = RESPETAN.inicio + 0.45;
const RANURA = 13.17; // audio.json → limite.casi_silencio[1].inicio

const ventana = (t: number, a: number, z: number, subida = 0.12, bajada = 0.25) => clamp01((t - a) / subida) * (1 - clamp01((t - z) / bajada));

/** Palabra que viene de lejos y atraviesa la cámara: z de `z0` a `z1` entre a y b; cerca de la cámara se desenfoca. */
const atraviesa = (t: number, a: number, b: number, z0: number, z1: number, W: number) => {
	const k = clamp01((t - a) / (b - a));
	const z = mezcla(z0, z1, Math.pow(k, 1.6));
	const cerca = clamp01((z - W * 0.25) / (W * 0.35));
	return {z, desenfoque: 30 * cerca * cerca, opacidad: (1 - cerca) * clamp01((t - a) / 0.1)};
};

export const Apertura: React.FC<{desde?: number}> = ({desde = 0}) => {
	const frame = useCurrentFrame();
	const {fps, width: W, height: H} = useVideoConfig();
	const t = desde + frame / fps;
	const pre = t < DROP;

	// ---------- energía ----------
	const ey = t > GOLPE_SECO - 0.03 && t < RANURA ? Math.exp(-(t - GOLPE_SECO) / 0.25) : 0;
	const apagon = pre ? cae(t, FIN_VOZ_INTRO + 0.3, RANURA) : 0;
	const kick = pre ? 0 : golpe('kicks', t, 0.14, 0.3);
	const graves = pre ? 0 : curva('graves', t);
	const flash = t >= DROP ? Math.exp(-(t - DROP) / 0.09) : 0; // un solo destello (fotosensibilidad: ok)

	// ---------- cámara (todo el mundo se mueve al revés) ----------
	let camZ = 0, camX = 0, camY = 0, zoom = 1, aplastar = 0;
	if (t < MALAS.inicio) camZ = mezcla(-120, 0, t / MALAS.inicio);
	else if (t < RESPETAN.inicio) camX = mezcla(-W * 0.02, W * 0.02, (t - MALAS.inicio) / (RESPETAN.inicio - MALAS.inicio));
	else if (pre && t >= FIN_VOZ_INTRO) {
		const k = Math.pow(clamp01((t - FIN_VOZ_INTRO) / (DROP - FIN_VOZ_INTRO)), 2);
		zoom = mezcla(1, 5.5, k); // acercamiento extremo a la estrella del logo
		aplastar = 0.55 * k;
	} else if (!pre) {
		// gancho: la cámara se acerca despacio a la pared hasta el corte a la presentación (y respira con el kick)
		zoom = mezcla(1, 1.3, suave((t - (DROP + 3)) / 6)) * (1 + 0.012 * kick);
	}
	const [shx, shy] = sacudon(t, pre ? 6 * ey : W * 0.006 * kick + W * 0.03 * flash);

	// ---------- logo ----------
	const anchoLogo = W * 0.56;
	const armado = t < 2.2 ? 0 : t < ARMADO ? 0.1 * entra(t, 2.2, 4.4) : mezcla(0.1, 1, entra(t, ARMADO, ARMADO + 0.95));
	const roturaLogo = (t > GOLPE_SECO ? 0.07 * entra(t, GOLPE_SECO, GOLPE_SECO + 0.12) : 0) + (pre ? 0 : 1.4 * entra(t, DROP, DROP + 0.6));
	const luzLogo = t < ARMADO ? 0.9 * entra(t, 2.2, 3.4) : mezcla(0.5, 1.05, entra(t, ARMADO, ARMADO + 1.1)) * (1 - 0.93 * apagon) + 0.55 * ey;
	const zLogo = t < ARMADO ? -W * 0.35 : 0;
	// la estrella del logo en pantalla (para que el zoom vaya justo ahí)
	const altoLogo = (anchoLogo * LOGO.alto) / LOGO.ancho;
	const estrellaY = H / 2 + (LOGO.estrella.y - 0.5) * altoLogo;

	// ---------- palabras ----------
	const pM = MALAS.palabras, pP = PIERDEN.palabras, pO = OSCURO.palabras;
	const tamQue = tamParaAncho('¿QUÉ?', 'ancha', W * 0.36);
	const mal = atraviesa(t, pM[0].inicio, PIERDEN.inicio - 0.15, -W * 0.45, W * 0.72, W);
	const cos = atraviesa(t, pM[1].inicio, PIERDEN.inicio + 0.15, -W * 0.7, W * 0.72, W);
	const tamPier = tamParaAncho('PIERDEN', 'flyer', W * 0.62);

	// después del drop
	const golpeO = (w: {inicio: number}) => cae(t, w.inicio - 0.22, w.inicio); // llegada acelerada
	const post = (w: {inicio: number}) => (t >= w.inicio ? Math.exp(-(t - w.inicio) / 0.12) : 0);
	const zPared = -W * 0.3; // donde quedan pegadas las palabras (justo delante de la pared)
	const comp = (W * 0.75 - zPared) / (W * 0.75); // compensa la perspectiva
	const tamSuper = tamParaAncho('SÚPER', 'ancha', W * 0.4 * comp);
	const tamOscuro = tamParaAncho('OSCURO', 'ancha', W * 1.04 * comp); // apenas más ancho que la pantalla: comprimido contra los bordes

	return (
		<AbsoluteFill style={{backgroundColor: PALETA.negro, overflow: 'hidden'}}>
			<Distorsion id="apertura" escala={W * 0.012 * graves * (0.4 + kick)} t={t}>
				<AbsoluteFill style={{perspective: W * 0.75, transformOrigin: `50% ${pre ? estrellaY : H * 0.56}px`, transform: `translate(${shx}px, ${shy}px) scale(${zoom}, ${zoom * (1 - aplastar)})`}}>
					<div style={{position: 'absolute', inset: 0, transformStyle: 'preserve-3d', transform: `translate3d(${-camX}px, ${-camY}px, ${-camZ}px)`}}>
						{/* línea de luz inicial */}
						{t < 4.2 ? (
							<En y={H * 0.24} opacidad={clamp01(t / 1.36) * (1 - clamp01((t - 3.2) / 1))}>
								<div style={{width: W * mezcla(0.05, 0.62, suave(t / 1.36)), height: Math.max(2, H * 0.0025), background: PALETA.cromo, boxShadow: `0 0 ${H * 0.02}px ${H * 0.004}px ${PALETA.acento}`}} />
							</En>
						) : null}

						{/* fragmentos del logo → logo → estallido */}
						{t > 2.2 && t < DROP + 0.55 ? (
							<En z={zLogo} opacidad={(t < 2.6 ? (t - 2.2) / 0.4 : 1) * (1 - clamp01((t - DROP - 0.3) / 0.25))}>
								<LogoRoto ancho={anchoLogo} armado={armado} rotura={roturaLogo} luz={luzLogo} t={t}
									halo={t > ARMADO ? 0.85 * entra(t, ARMADO + 0.3, ARMADO + 1.4) * (1 - clamp01((t - FIN_VOZ_INTRO) / 0.7)) : 0}
									reflejo={mezcla(-0.3, 1.3, clamp01((t - (ARMADO + 0.9)) / 1.1))} />
							</En>
						) : null}

						{/* ¿QUÉ? */}
						<En z={mezcla(-80, 60, clamp01((t - QUE) / 1.4))} opacidad={ventana(t, QUE - 0.02, 2.4, 0.06, 0.45)}>
							<TextoCromo texto="¿QUÉ?" corte="ancha" tam={tamQue} capas={12} dy={1.1} reflejo={mezcla(-0.2, 1.2, (t - QUE) / 0.8)} luz={mezcla(0.4, 1, clamp01((t - QUE) / 0.3))} />
						</En>

						{/* MALAS / COSTUMBRES: atraviesan la cámara */}
						{t > pM[0].inicio - 0.02 ? (
							<En x={-W * 0.12} y={-H * 0.12} z={mal.z} opacidad={mal.opacidad} desenfoque={mal.desenfoque}>
								<TextoCromo texto="MALAS" tam={tamParaAncho('MALAS', 'flyer', W * 0.5)} capas={14} dx={-0.4} dy={1.0} reflejo={(t - pM[0].inicio) / 0.7} />
							</En>
						) : null}
						{t > pM[1].inicio - 0.02 ? (
							<En x={W * 0.08} y={H * 0.2} z={cos.z} opacidad={cos.opacidad} desenfoque={cos.desenfoque}>
								<TextoCromo texto="COSTUMBRES" tam={tamParaAncho('COSTUMBRES', 'flyer', W * 0.8)} capas={14} dx={0.4} dy={1.0} variante="violeta" reflejo={(t - pM[1].inicio) / 0.9} />
							</En>
						) : null}

						{/* NO SE PIERDEN: cada palabra se clava en su tiempo; se van con "se respetan" */}
						{t > pP[0].inicio - 0.05 && t < RESPETAN.inicio + 0.1 ? (
							<En z={mezcla(0, W * 0.9, cae(t, RESPETAN.inicio - 0.3, RESPETAN.inicio + 0.05))} desenfoque={24 * cae(t, RESPETAN.inicio - 0.25, RESPETAN.inicio + 0.05)} opacidad={1 - clamp01((t - RESPETAN.inicio) / 0.06)}>
								<div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: H * 0.01}}>
									<div style={{display: 'flex', gap: W * 0.03}}>
										{['NO', 'SE'].map((w, i) => (
											<div key={w} style={{opacity: ventana(t, pP[i].inicio, 99, 0.04), scale: String(mezcla(1.35, 1, entra(t, pP[i].inicio, pP[i].inicio + 0.18)))}}>
												<TextoCromo texto={w} corte="ancha" tam={tamPier * 0.42} capas={8} variante="blanco" canto={PALETA.acento} />
											</div>
										))}
									</div>
									<div style={{opacity: ventana(t, pP[2].inicio, 99, 0.04), scale: String(mezcla(1.3, 1, entra(t, pP[2].inicio, pP[2].inicio + 0.2)))}}>
										<TextoCromo texto="PIERDEN" tam={tamPier} capas={16} dy={1.2} reflejo={(t - pP[2].inicio) / 0.8} aberracion={W * 0.004 * Math.exp(-(t - pP[2].inicio) / 0.15)} />
									</div>
								</div>
							</En>
						) : null}

						{/* SE RESPETAN: firme, ancho, abajo del logo */}
						<En y={H * 0.34} opacidad={ventana(t, RESPETAN.inicio, ARMADO + 1.6, 0.08, 0.5)}>
							<TextoCromo texto="SE RESPETAN" corte="ancha" tam={tamParaAncho('SE RESPETAN', 'ancha', W * 0.5)} capas={6} variante="blanco" reflejo={(t - RESPETAN.inicio) / 0.9} />
						</En>

						{/* después del drop: la pared y SÚPER OSCURO */}
						{!pre ? (
							<>
								<En z={-W * 0.32}>
									<Pared2D ancho={W * 2.2} alto={H * 2.2} luz={0.18 + 0.75 * kick + 0.6 * flash} desde="centro" />
								</En>
								{/* marca en el drop: MCF gigante en contorno sobre la pared, la prende cada kick; se va cuando llega SÚPER */}
								{t < pO[0].inicio ? (
									<En z={zPared + 2} sx={1 + 0.04 * kick} opacidad={(1 - clamp01((t - (pO[0].inicio - 0.3)) / 0.25)) * clamp01((t - DROP) / 0.05)}>
										<TextoCromo texto="MCF" corte="ancha" tam={tamParaAncho('MCF', 'ancha', W * 0.95 * comp)} capas={0} variante="negro" trazo={1 / 60}
											style={{filter: `brightness(${(0.45 + 0.8 * kick + flash).toFixed(3)}) drop-shadow(0 0 ${(W * 0.012).toFixed(0)}px ${PALETA.acento})`}} />
									</En>
								) : null}
								{t > pO[0].inicio - 0.25 ? (
									<En y={-H * 0.3} z={mezcla(W * 0.42, zPared, golpeO(pO[0]))} s={1 + 0.05 * post(pO[0])} desenfoque={14 * (1 - golpeO(pO[0]))} opacidad={clamp01((t - pO[0].inicio + 0.25) / 0.08)}>
										<TextoCromo texto="SÚPER" corte="ancha" tam={tamSuper} capas={Math.round(mezcla(16, 5, clamp01((t - pO[0].inicio) / 0.15)))} dy={1.0} variante="violeta" />
									</En>
								) : null}
								{t > pO[1].inicio - 0.25 ? (
									<En y={H * 0.12} z={mezcla(W * 0.42, zPared, golpeO(pO[1]))} desenfoque={14 * (1 - golpeO(pO[1]))} opacidad={clamp01((t - pO[1].inicio + 0.25) / 0.08)} sx={1 + 0.06 * post(pO[1])} sy={1 - 0.08 * post(pO[1]) - 0.05 * kick}>
										<TextoCromo texto="OSCURO" corte="ancha" tam={tamOscuro} capas={Math.round(mezcla(18, 6, clamp01((t - pO[1].inicio) / 0.15)))} dy={1.1}
											reflejo={((t - pO[1].inicio) % 2.2) / 1.2} aberracion={W * 0.006 * kick} />
									</En>
								) : null}
							</>
						) : null}
					</div>
				</AbsoluteFill>
			</Distorsion>
			{t >= RANURA && t < DROP ? (
				<AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
					<div style={{width: W * mezcla(0.9, 0.3, (t - RANURA) / (DROP - RANURA)), height: Math.max(2, H * 0.003), background: PALETA.cromo, boxShadow: `0 0 ${H * 0.03}px ${H * 0.006}px ${PALETA.acento}`}} />
				</AbsoluteFill>
			) : null}
			<Ranura abierta={t >= RANURA && t < DROP ? mezcla(0.03, 0.008, (t - RANURA) / (DROP - RANURA)) : 1} />
			<AbsoluteFill style={{backgroundColor: PALETA.acento, opacity: 0.6 * flash, mixBlendMode: 'screen'}} />
			<Vineta fuerza={0.75} />
			<Grano t={t} fuerza={0.05 + 0.05 * curva('energia', t)} />
		</AbsoluteFill>
	);
};
