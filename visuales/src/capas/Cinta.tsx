// Cinta "REGGAETON ✦ PERREO ✦ BELLAKEO" que pasa sin fin. Se corre un número entero de repeticiones por loop
// (en % de su propio ancho), así cierra sin medir el texto.
import React from 'react';
import {COLOR, vozDeFlyer} from '../lib/marca';
import {bombo, estrobo, fogonazo, golpeMitad, useBeat, useVuelta} from '../lib/ritmo';
import {Estrella} from './Estrella';

const COPIAS = 4;

export const Cinta: React.FC<{
	palabras: string[];
	/** Tamaño de letra en px. */
	tam: number;
	/** 'cromo' = placa lavanda con letra negra; 'contorno' = letra calada; 'luz' = letra cromada sin placa. */
	estilo: 'cromo' | 'contorno' | 'luz';
	/** Repeticiones que avanza por loop (entero; negativo = hacia la derecha). */
	vueltas: number;
	/** Centro vertical en px, giro en grados y ancho de la placa en px. */
	y: number;
	giro?: number;
	ancho: number;
	x?: number;
	opacidad?: number;
	/** Esfumar los extremos (fracción del ancho) para que la letra no se corte en seco. */
	esfumar?: number;
}> = ({palabras, tam, estilo, vueltas, y, giro = 0, ancho, x = 0, opacidad = 1, esfumar = 0}) => {
	const b = useBeat();
	const t = useVuelta();
	const corrimiento = (((t * vueltas) % 1) + 1) % 1; // 0…1 de una repetición
	const alto = tam * 1.32;
	const flash = Math.min(1, fogonazo(b) + golpeMitad(b) * 0.6 + estrobo(b) * 0.5);
	const k = bombo(b, 5);

	const colorLetra = estilo === 'cromo' ? '#05020a' : estilo === 'luz' ? '#fff' : 'transparent';
	const colorEstrella = estilo === 'cromo' ? COLOR.violeta : estilo === 'luz' ? COLOR.violeta : COLOR.cromo;

	const unidad = (
		<div style={{display: 'flex', alignItems: 'center', flexShrink: 0}}>
			{palabras.map((p, i) => (
				<React.Fragment key={i}>
					<span
						style={{
							...vozDeFlyer,
							fontSize: tam,
							lineHeight: 1,
							color: colorLetra,
							WebkitTextStroke: estilo === 'contorno' ? `${Math.max(2, tam / 40)}px ${COLOR.cromo}` : undefined,
							backgroundImage: estilo === 'luz' ? `linear-gradient(180deg, #ffffff 0%, ${COLOR.cromo} 55%, #9d86f0 100%)` : undefined,
							WebkitBackgroundClip: estilo === 'luz' ? 'text' : undefined,
							backgroundClip: estilo === 'luz' ? 'text' : undefined,
							WebkitTextFillColor: estilo === 'luz' ? 'transparent' : undefined,
							filter: estilo === 'luz' ? `drop-shadow(0 0 ${tam * 0.12}px rgba(139,92,246,${0.55 + 0.4 * k}))` : undefined,
							paddingTop: tam * 0.06,
							whiteSpace: 'nowrap',
						}}
					>
						{p}
					</span>
					<Estrella
						tam={tam * 0.62}
						ancho={1.25}
						color={colorEstrella}
						style={{margin: `0 ${tam * 0.32}px`, rotate: `${b * 11.25}deg`}}
					/>
				</React.Fragment>
			))}
		</div>
	);

	return (
		<div
			style={{
				position: 'absolute',
				left: x + ancho / 2,
				top: y,
				width: 0,
				height: 0,
				rotate: `${giro}deg`,
				opacity: opacidad,
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: -ancho / 2,
					top: -alto / 2,
					width: ancho,
					height: alto,
					overflow: 'hidden',
					background: estilo === 'cromo' ? `linear-gradient(180deg, #efeaff 0%, ${COLOR.cromo} 45%, #b9a8f5 100%)` : 'transparent',
					boxShadow: estilo === 'cromo' ? `0 0 ${tam * 0.5}px rgba(139,92,246,${0.35 + 0.35 * k}), inset 0 ${tam * 0.04}px 0 rgba(255,255,255,.8)` : undefined,
					display: 'flex',
					alignItems: 'center',
					...(esfumar > 0
						? {
								WebkitMaskImage: `linear-gradient(90deg, transparent 0%, #000 ${esfumar * 100}%, #000 ${100 - esfumar * 100}%, transparent 100%)`,
								maskImage: `linear-gradient(90deg, transparent 0%, #000 ${esfumar * 100}%, #000 ${100 - esfumar * 100}%, transparent 100%)`,
							}
						: {}),
				}}
			>
				<div style={{display: 'flex', flexShrink: 0, width: 'max-content', translate: `${-corrimiento * (100 / COPIAS)}% 0`}}>
					{Array.from({length: COPIAS}, (_, i) => (
						<React.Fragment key={i}>{unidad}</React.Fragment>
					))}
				</div>
				{flash > 0.02 ? <div style={{position: 'absolute', inset: 0, background: '#fff', opacity: flash * (estilo === 'cromo' ? 0.7 : 0.3), mixBlendMode: 'screen'}} /> : null}
			</div>
		</div>
	);
};
