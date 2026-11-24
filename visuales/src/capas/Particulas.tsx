// Estrellas ✦ y polvo que titilan y suben despacio. Cada una recorre un número entero de alturas por loop
// y titila con un período que divide al loop: el último cuadro empalma con el primero.
import React, {useMemo} from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {azar} from '../lib/azar';
import {COLOR} from '../lib/marca';
import {useVuelta, useEnergia} from '../lib/ritmo';
import {caminoEstrella} from './Estrella';

export const Particulas: React.FC<{cantidad?: number; semilla?: number; tam?: number}> = ({
	cantidad = 80,
	semilla = 27,
	tam = 1,
}) => {
	const {width: W, height: H} = useVideoConfig();
	const E = useEnergia();
	const b = E.b;
	const t = useVuelta();
	const menor = Math.min(W, H);

	const puntos = useMemo(() => {
		const r = azar(semilla);
		return Array.from({length: cantidad}, () => {
			const estrella = r() < 0.38;
			return {
				x: r(),
				y: r(),
				z: 0.35 + r() * 0.65, // profundidad: lo lejano es más chico y lento
				estrella,
				vueltas: r() < 0.35 ? 0 : r() < 0.75 ? 1 : 2,
				periodo: [2, 4, 8][Math.floor(r() * 3)],
				fase: r(),
				dembow: r() < 0.25,
				giro: r() * 40 - 20,
			};
		});
	}, [cantidad, semilla]);

	const k = E.bombo(5);
	const d = E.dembow(8);

	return (
		<AbsoluteFill style={{mixBlendMode: 'screen'}}>
			<svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
				{puntos.map((p, i) => {
					const margen = 0.08;
					const y = (((p.y - t * p.vueltas) % 1) + 1) % 1;
					const py = (y * (1 + 2 * margen) - margen) * H;
					const px = p.x * W + Math.sin((t * 2 + p.fase) * Math.PI * 2) * menor * 0.01 * p.z;
					const tit = Math.pow(0.5 + 0.5 * Math.sin(((b / p.periodo + p.fase) * Math.PI * 2)), 3);
					const golpe = p.dembow ? d : k * 0.5;
					const o = Math.min(1, (0.15 + 0.85 * tit) * p.z + golpe * 0.6);
					if (p.estrella) {
						const s = menor * 0.016 * tam * p.z * (0.6 + 0.6 * tit + 0.5 * golpe);
						return (
							<g key={i} transform={`translate(${px},${py}) rotate(${p.giro}) scale(${s})`} opacity={o}>
								<circle r={0.5} fill={COLOR.violeta} opacity={0.35} />
								<path d={caminoEstrella(1.35, 0.07)} fill={i % 3 === 0 ? COLOR.cromo : '#fff'} />
							</g>
						);
					}
					return <circle key={i} cx={px} cy={py} r={menor * 0.0022 * tam * p.z * (1 + golpe)} fill={COLOR.cromo} opacity={o * 0.8} />;
				})}
			</svg>
		</AbsoluteFill>
	);
};
