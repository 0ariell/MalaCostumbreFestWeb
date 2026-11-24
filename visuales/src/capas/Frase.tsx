// "La noche se nos hizo mala costumbre…": cada renglón entra en un beat (desde abajo, del desenfoque al foco)
// y todos salen juntos antes del fogonazo del loop.
import React from 'react';
import {COLOR, vozDeFlyer} from '../lib/marca';
import {suave, useEnergia} from '../lib/ritmo';

export type Renglon = {texto: string; entra: number; tam: number; acento?: boolean};

export const Frase: React.FC<{
	renglones: Renglon[];
	/** Beat en el que sale todo. */
	sale: number;
	x: number;
	y: number;
	/** 'center' | 'left' */
	alinear?: 'center' | 'left';
	interlinea?: number;
	/** 'columna' = un renglón abajo del otro; 'fila' = palabras una al lado de la otra (marquesina). */
	direccion?: 'columna' | 'fila';
	/** Radio horizontal (px) de la sombra que la separa del fondo. 0 = sin sombra. */
	sombra?: number;
}> = ({renglones, sale, x, y, alinear = 'center', interlinea = 0.96, direccion = 'columna', sombra = 0}) => {
	const E = useEnergia();
	const b = E.b;
	const k = E.bombo(5);
	// La frase vive dentro del loop (entra después del beat 0 y sale antes del 32): alcanza con comparar.
	const salida = b >= sale ? suave((b - sale) / 0.9) : 0;
	const presencia = suave((b - renglones[0].entra) / 0.6) * (1 - salida);
	return (
		<>
		{/* Sombra suave detrás del texto: separa la frase de los láseres */}
		{presencia > 0.01 && sombra > 0 ? (
			<div
				style={{
					position: 'absolute',
					left: x,
					top: y,
					width: sombra * 2,
					height: sombra * 1.1,
					translate: alinear === 'center' ? '-50% -50%' : '0 -50%',
					background: 'radial-gradient(ellipse 50% 50% at 50% 50%, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.55) 45%, rgba(0,0,0,0) 100%)',
					opacity: presencia,
				}}
			/>
		) : null}
		<div
			style={{
				position: 'absolute',
				left: x,
				top: y,
				display: 'flex',
				flexDirection: direccion === 'fila' ? 'row' : 'column',
				alignItems: direccion === 'fila' ? 'baseline' : alinear === 'center' ? 'center' : 'flex-start',
				columnGap: direccion === 'fila' ? renglones[0].tam * 0.22 : 0,
				translate: alinear === 'center' ? '-50% -50%' : '0 -50%',
			}}
		>
			{renglones.map((r, i) => {
				const d = b - r.entra;
				const visible = d >= 0 && salida < 1;
				const p = visible ? suave(d / 0.55) : 0;
				const o = visible ? p * (1 - salida) : 0;
				const golpeEntrada = visible ? Math.exp(-d * 5) : 0;
				const blur = (1 - p) * r.tam * 0.12 + salida * r.tam * 0.2;
				return (
					<div key={i} style={{overflow: 'visible', lineHeight: interlinea}}>
						<div
							style={{
								...vozDeFlyer,
								fontSize: r.tam,
								lineHeight: interlinea,
								whiteSpace: 'nowrap',
								opacity: o,
								translate: `0 ${(1 - p) * r.tam * 0.45 - salida * r.tam * 0.25}px`,
								scale: String(1 + 0.06 * golpeEntrada + 0.012 * k),
								filter: `blur(${blur}px) drop-shadow(0 0 ${r.tam * 0.18}px rgba(139,92,246,${0.5 + 0.4 * golpeEntrada}))`,
								backgroundImage: r.acento
									? `linear-gradient(180deg, #ffffff 0%, ${COLOR.cromo} 50%, ${COLOR.violeta} 100%)`
									: `linear-gradient(180deg, #ffffff 0%, #ffffff 40%, ${COLOR.cromo} 100%)`,
								WebkitBackgroundClip: 'text',
								backgroundClip: 'text',
								WebkitTextFillColor: 'transparent',
								paddingTop: r.tam * 0.08,
								paddingBottom: r.tam * 0.04,
							}}
						>
							{r.texto}
						</div>
					</div>
				);
			})}
		</div>
		</>
	);
};
