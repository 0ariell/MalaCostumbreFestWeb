// Envoltorio de entrada "en el beat": entra en `entra` (de abajo, desenfocado → en foco, con un golpe de escala)
// y sale en `sale`, antes del fogonazo del loop. Todo dentro del loop (0 < entra < sale < 32).
import React from 'react';
import {bombo, suave, useBeat} from '../lib/ritmo';

export const Aparece: React.FC<{
	entra: number;
	sale: number;
	/** Centro en px. */
	x: number;
	y: number;
	/** Cuánto viaja al entrar, en px. */
	viaje?: number;
	/** Respira con el bombo (para el llamado a la acción). */
	late?: number;
	children: React.ReactNode;
}> = ({entra, sale, x, y, viaje = 60, late = 0, children}) => {
	const b = useBeat();
	const d = b - entra;
	if (d < 0) return null;
	const salida = b >= sale ? suave((b - sale) / 0.8) : 0;
	if (salida >= 1) return null;
	const p = suave(d / 0.5);
	const golpe = Math.exp(-d * 5);
	return (
		<div
			style={{
				position: 'absolute',
				left: x,
				top: y,
				translate: `-50% calc(-50% + ${(1 - p) * viaje - salida * viaje * 0.6}px)`,
				scale: String(1 + 0.08 * golpe + late * bombo(b, 5)),
				opacity: p * (1 - salida),
				filter: (1 - p) + salida > 0.02 ? `blur(${(1 - p) * 14 + salida * 18}px)` : undefined,
				display: 'flex',
				flexDirection: 'column',
				alignItems: 'center',
				whiteSpace: 'nowrap',
			}}
		>
			{children}
		</div>
	);
};
