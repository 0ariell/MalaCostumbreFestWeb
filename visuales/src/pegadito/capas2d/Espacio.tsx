// Espacio 2.5D: perspectiva CSS y un "objeto" ubicado en 3D, centrado en (x, y, z) px.
import React from 'react';

export const En: React.FC<{
	x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; s?: number; sx?: number; sy?: number;
	opacidad?: number; desenfoque?: number; style?: React.CSSProperties; children: React.ReactNode;
}> = ({x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, sx = 1, sy = 1, opacidad = 1, desenfoque = 0, style, children}) => {
	if (opacidad <= 0.002) return null;
	return (
		<div
			style={{
				position: 'absolute', left: '50%', top: '50%', transformStyle: 'preserve-3d',
				transform: `translate3d(${x}px, ${y}px, ${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${s * sx}, ${s * sy}) translate(-50%, -50%)`,
				opacity: opacidad < 1 ? opacidad : undefined,
				filter: desenfoque > 0.3 ? `blur(${desenfoque.toFixed(1)}px)` : undefined,
				...style,
			}}
		>
			{children}
		</div>
	);
};
