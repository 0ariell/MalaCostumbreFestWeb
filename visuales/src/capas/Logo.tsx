// El logo vivo: entra con fogonazo y desenfoque al foco, respira con el bombo, lo cruza un barrido cromado,
// la estrella destella, el halo pulsa y en los golpes fuertes se abre en RGB (aberración).
import React from 'react';
import {Img} from 'remotion';
import {COLOR, LOGO} from '../lib/marca';
import {BEATS_POR_LOOP, ESCENA, desde, suave, useEnergia} from '../lib/ritmo';
import {caminoEstrella} from './Estrella';

export const Logo: React.FC<{
	/** Ancho del logo en px. */
	ancho: number;
	/** Centro en px. */
	x: number;
	y: number;
	/** Escala extra (para mover/achicar el logo según la escena). */
	escala?: number;
	/** Retraso (beats) del barrido y del destello: con varios logos, arma una ola que pasa de izquierda a derecha. */
	retraso?: number;
}> = ({ancho, x, y, escala = 1, retraso = 0}) => {
	const E = useEnergia();
	const b = E.b;
	const alto = (ancho * LOGO.alto) / LOGO.ancho;
	const u = ancho / 1000; // unidad relativa al tamaño del logo

	const k = E.bombo(4.5);
	const fog = E.fogonazo;
	const mitad = E.mitad;
	const entrada = E.entrada; // 1 = desenfocado y grande, 0 = en foco

	// Respiración: bombo + entrada
	const esc = escala * (1 + 0.035 * k + 0.16 * entrada * entrada + 0.04 * mitad);
	const desenfoque = 34 * u * Math.pow(entrada, 1.4);
	const brillo = 1 + 0.25 * k + 1.6 * entrada + 0.5 * mitad;

	// Aberración RGB: chica en el dembow, grande en los golpes del loop
	const split = E.suave ? 0 : u * (3 * E.dembow(10) + 2.5 * k + 30 * fog + 18 * mitad);

	// Barrido cromado: avanza de izquierda a derecha durante ESCENA.barrido.largo beats
	const {pos, periodo} = ESCENA.barrido;
	const largo = E.suave ? 2.6 : ESCENA.barrido.largo; // en el estilo suave, un barrido lento
	const pasada = desde(b, pos + retraso, periodo) / largo;
	const barrido = pasada <= 1 ? suave(pasada) : -1;
	// También pasa uno al enfocar el logo, justo después del fogonazo
	const pasadaEntrada = desde(b, 0.6 + retraso, BEATS_POR_LOOP) / 1.6;
	const barridoEntrada = pasadaEntrada <= 1 ? suave(pasadaEntrada) : -1;

	// Destello de la estrella: grande en el fogonazo y la mitad, mediano cada 4 beats (en el 2)
	const destello = Math.max(fog, mitad * 0.9, 0.7 * E.golpe(2 + retraso, 4, 2.6), 0.45 * E.golpe(0.6 + retraso, BEATS_POR_LOOP, 1.2));
	const halo = 0.35 + 0.45 * k + 0.6 * fog + 0.4 * mitad;

	const caja: React.CSSProperties = {position: 'absolute', left: 0, top: 0, width: ancho, height: alto};
	const filtroMain = desenfoque > 0.3 ? `blur(${desenfoque}px) brightness(${brillo})` : `brightness(${brillo})`;
	const margen = (LOGO.margenHalo / LOGO.ancho) * ancho;

	return (
		<div
			style={{
				position: 'absolute',
				left: x - ancho / 2,
				top: y - alto / 2,
				width: ancho,
				height: alto,
				scale: String(esc),
			}}
		>
			<svg width={0} height={0} style={{position: 'absolute'}}>
				<filter id="solo-rojo" colorInterpolationFilters="sRGB">
					<feColorMatrix type="matrix" values="1.4 0 0 0 0.1  0 0 0 0 0  0 0 0.3 0 0  0 0 0 1 0" />
				</filter>
				<filter id="solo-cian" colorInterpolationFilters="sRGB">
					<feColorMatrix type="matrix" values="0 0 0 0 0  0 1 0 0 0.05  0 0 1.4 0 0.1  0 0 0 1 0" />
				</filter>
			</svg>

			{/* Halo que pulsa */}
			<Img
				src={LOGO.halo}
				style={{
					position: 'absolute',
					left: -margen,
					top: -margen,
					width: ancho + margen * 2,
					height: alto + margen * 2,
					opacity: Math.min(1, halo),
					mixBlendMode: 'screen',
				}}
			/>

			{/* Aberración RGB */}
			{split > 0.6 ? (
				<>
					<Img
						src={LOGO.src}
						style={{...caja, translate: `${-split}px ${split * 0.25}px`, filter: `url(#solo-rojo)${desenfoque > 0.3 ? ` blur(${desenfoque}px)` : ''}`, mixBlendMode: 'screen', opacity: Math.min(0.9, split / (6 * u))}}
					/>
					<Img
						src={LOGO.src}
						style={{...caja, translate: `${split}px ${-split * 0.25}px`, filter: `url(#solo-cian)${desenfoque > 0.3 ? ` blur(${desenfoque}px)` : ''}`, mixBlendMode: 'screen', opacity: Math.min(0.9, split / (6 * u))}}
					/>
				</>
			) : null}

			{/* Logo */}
			<Img src={LOGO.src} style={{...caja, filter: filtroMain}} />

			{/* Barrido cromado (solo dentro de las letras: máscara con el alfa del logo) */}
			{[barrido, barridoEntrada].map((p, i) =>
				p >= 0 ? (
					<div
						key={i}
						style={{
							...caja,
							WebkitMaskImage: `url(${LOGO.src})`,
							WebkitMaskSize: '100% 100%',
							maskImage: `url(${LOGO.src})`,
							maskSize: '100% 100%',
							background: `linear-gradient(105deg, transparent ${p * 160 - 46}%, rgba(196,181,253,0.45) ${p * 160 - 24}%, #ffffff ${p * 160 - 19}%, #ffffff ${p * 160 - 17}%, rgba(196,181,253,0.45) ${p * 160 - 12}%, transparent ${p * 160 + 8}%)`,
							mixBlendMode: 'plus-lighter',
							opacity: 1,
						}}
					/>
				) : null,
			)}

			{/* Destello en la estrella del logo */}
			{destello > 0.03 ? (
				<svg
					style={{position: 'absolute', left: 0, top: 0, overflow: 'visible', mixBlendMode: 'screen'}}
					width={ancho}
					height={alto}
				>
					<defs>
						<radialGradient id="destello-luz">
							<stop offset="0" stopColor="#fff" stopOpacity={1} />
							<stop offset="0.25" stopColor={COLOR.cromo} stopOpacity={0.6} />
							<stop offset="1" stopColor={COLOR.violeta} stopOpacity={0} />
						</radialGradient>
					</defs>
					<g transform={`translate(${LOGO.estrella.x * ancho},${LOGO.estrella.y * alto})`} opacity={Math.min(1, destello)}>
						<circle r={ancho * 0.12 * (0.5 + destello)} fill="url(#destello-luz)" />
						<g transform={`scale(${ancho * 0.07 * (0.4 + destello)})`}>
							<path d={caminoEstrella(2.6, 0.05)} fill="#fff" />
						</g>
						<g transform={`rotate(${45 + b * 4}) scale(${ancho * 0.03 * (0.3 + destello)})`}>
							<path d={caminoEstrella(1, 0.06)} fill={COLOR.cromo} />
						</g>
					</g>
				</svg>
			) : null}
		</div>
	);
};
