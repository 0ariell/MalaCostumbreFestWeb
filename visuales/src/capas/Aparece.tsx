// Envoltorio de entrada "en el beat": entra en `entra` (de abajo, desenfocado → en foco, con un golpe de escala)
// y sale en `sale`, antes del fogonazo del loop. Todo dentro del loop (0 < entra < sale < 32).
import React from 'react';
import {suave, useEnergia} from '../lib/ritmo';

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
	const E = useEnergia();
	const b = E.b;
	const d = b - entra;
	if (d < 0) return null;
	// Sin desenfoque en el contenedor: Chrome pierde el relleno de las letras con degradé (background-clip: text)
	// si un ancestro tiene filter, y quedaban grises. Entra con fundido + desplazamiento.
	// Estilo suave: entra y sale más lento y sin golpe de escala
	const salida = b >= sale ? suave((b - sale) / (E.suave ? 1.4 : 0.8)) : 0;
	if (salida >= 1) return null;
	const p = suave(d / (E.suave ? 1.3 : 0.5));
	const golpe = E.suave ? 0 : Math.exp(-d * 5);
	return (
		<div
			style={{
				position: 'absolute',
				left: x,
				top: y,
				translate: `-50% calc(-50% + ${(1 - p) * viaje - salida * viaje * 0.6}px)`,
				scale: String(1 + 0.08 * golpe + late * E.bombo(5)),
				opacity: p * (1 - salida),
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
