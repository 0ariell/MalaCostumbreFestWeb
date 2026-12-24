// Los dos personajes, dibujados en vectores. Origen (0,0) = entre los pies. Alto ≈ 900.
// Ángulos en grados desde "colgando": 0 = abajo, 90 = hacia la derecha, 180 = arriba.
import React from 'react';

export const TINTA = '#150a2a';
export type Cara = 'normal' | 'sueno' | 'picaro' | 'susto' | 'feliz' | 'mira-abajo';
export type Brazo = [hombro: number, codo: number];
export type Mano = 'nada' | 'vaso' | 'abanico' | 'celular';
export type Pose = {
	izq?: Brazo; der?: Brazo; manoIzq?: Mano; manoDer?: Mano;
	piernaIzq?: Brazo; piernaDer?: Brazo;
	torso?: number; cabeza?: number; sube?: number; aplasta?: number;
};
type Ropa = 'pijama' | 'fiesta';
type Props = {quien: 'el' | 'ella'; ropa?: Ropa; cara: Cara; pose: Pose; x: number; y: number; escala?: number; espejo?: boolean; parpadeo?: boolean; medio?: boolean};

const rad = (g: number) => (g * Math.PI) / 180;
const PIEL = {el: '#d9977a', ella: '#edb394'};
const SOMBRA = {el: '#b9725d', ella: '#d08e78'};

const Miembro: React.FC<{x: number; y: number; a: Brazo; largos: [number, number]; ancho: number; color: string; color2?: string; mano?: Mano; piel: string; pie?: string}> = ({x, y, a, largos, ancho, color, color2, mano, piel, pie}) => {
	const x1 = x + Math.sin(rad(a[0])) * largos[0], y1 = y + Math.cos(rad(a[0])) * largos[0];
	const x2 = x1 + Math.sin(rad(a[1])) * largos[1], y2 = y1 + Math.cos(rad(a[1])) * largos[1];
	const linea = {fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round'} as const;
	const d = `M${x} ${y}L${x1} ${y1}L${x2} ${y2}`;
	return (
		<g>
			<path d={d} {...linea} stroke={TINTA} strokeWidth={ancho + 18} />
			<path d={d} {...linea} stroke={color2 ?? color} strokeWidth={ancho} />
			{color2 ? <path d={`M${x} ${y}L${x1} ${y1}`} {...linea} stroke={color} strokeWidth={ancho} /> : null}
			{pie ? (
				<path d={`M${x2 - 34} ${y2 + 30}q-4 -52 36 -50q52 6 62 32q6 20 -12 20z`} fill={pie} stroke={TINTA} strokeWidth={9} strokeLinejoin="round" />
			) : (
				<g transform={`translate(${x2} ${y2})`}>
					{mano && mano !== 'nada' ? <Objeto que={mano} /> : null}
					<circle r={ancho * 0.62} fill={piel} stroke={TINTA} strokeWidth={9} />
				</g>
			)}
		</g>
	);
};

const Objeto: React.FC<{que: Mano}> = ({que}) => {
	if (que === 'vaso')
		return (
			<g transform="translate(0 -46)">
				<path d="M-44 -70L44 -70L32 62L-32 62Z" fill="#d6ccff" stroke={TINTA} strokeWidth={9} strokeLinejoin="round" />
				<path d="M-40 -34L40 -34L32 62L-32 62Z" fill="#8b5cf6" />
				<path d="M10 -70L34 -138" stroke={TINTA} strokeWidth={20} strokeLinecap="round" />
				<path d="M10 -70L34 -138" stroke="#fff" strokeWidth={8} strokeLinecap="round" />
				<path d="M0 -20l7 17l17 7l-17 7l-7 17l-7 -17l-17 -7l17 -7z" fill="#fff" />
			</g>
		);
	if (que === 'abanico')
		return (
			<g>
				{[-62, -41, -20, 0, 20, 41, 62].map((g, i) => (
					<path key={g} transform={`rotate(${g})`} d="M-6 -20L-34 -176Q0 -204 34 -176L6 -20Z" fill={i % 2 ? '#f1edfa' : '#8b5cf6'} stroke={TINTA} strokeWidth={7} strokeLinejoin="round" />
				))}
			</g>
		);
	return (
		<g transform="translate(0 -40)">
			<rect x={-38} y={-68} width={76} height={134} rx={14} fill="#0b0614" stroke={TINTA} strokeWidth={8} />
			<rect x={-29} y={-57} width={58} height={112} rx={7} fill="#d6ccff" />
		</g>
	);
};

const Ojo: React.FC<{x: number; cara: Cara; parpadeo?: boolean; lado: 1 | -1; ella: boolean}> = ({x, cara, parpadeo, lado, ella}) => {
	const linea = {fill: 'none', stroke: TINTA, strokeWidth: 11, strokeLinecap: 'round'} as const;
	const pest = ella ? <path d={`M${lado * 26} -14l${lado * 20} -14M${lado * 30} 0l${lado * 22} -4`} stroke={TINTA} strokeWidth={8} strokeLinecap="round" /> : null;
	if (parpadeo || cara === 'feliz') return <g transform={`translate(${x} 0)`}><path d={cara === 'feliz' ? 'M-28 8Q0 -30 28 8' : 'M-28 0Q0 16 28 0'} {...linea} />{pest}</g>;
	const r = cara === 'susto' ? 45 : 33;
	const px = cara === 'picaro' ? 9 : 0, py = cara === 'mira-abajo' || cara === 'sueno' ? 13 : 0;
	return (
		<g transform={`translate(${x} 0)`}>
			<ellipse rx={r * 0.92} ry={r} fill="#fff" stroke={TINTA} strokeWidth={9} />
			<circle cx={px} cy={py} r={cara === 'susto' ? 9 : 16} fill={TINTA} />
			{cara !== 'susto' ? <circle cx={px + 6} cy={py - 6} r={5} fill="#fff" /> : null}
			{cara === 'sueno' ? <path d={`M-36 -40H36V-2Q0 6 -36 -2Z`} fill={ella ? SOMBRA.ella : SOMBRA.el} stroke={TINTA} strokeWidth={8} strokeLinejoin="round" /> : null}
			{cara === 'picaro' ? <path d={`M-36 -40H36V${-12 + lado * 5}L-36 ${-12 - lado * 5}Z`} fill={ella ? SOMBRA.ella : SOMBRA.el} stroke={TINTA} strokeWidth={8} strokeLinejoin="round" /> : null}
			{pest}
		</g>
	);
};

const Boca: React.FC<{cara: Cara}> = ({cara}) => {
	const l = {stroke: TINTA, strokeWidth: 10, strokeLinecap: 'round', strokeLinejoin: 'round'} as const;
	switch (cara) {
		case 'susto': return <g><ellipse cy={16} rx={34} ry={46} fill="#3b1030" {...l} /><path d="M-22 44Q0 22 22 44Q0 66 -22 44" fill="#c0527a" /></g>;
		case 'feliz': return <g><path d="M-50 -10Q0 0 50 -10Q42 54 0 54Q-42 54 -50 -10Z" fill="#3b1030" {...l} /><path d="M-42 -4Q0 4 42 -4L38 12Q0 18 -38 12Z" fill="#fff" /></g>;
		case 'picaro': return <path d="M-36 4Q12 34 48 -14" fill="none" {...l} />;
		case 'sueno': return <ellipse cy={6} rx={13} ry={15} fill="#3b1030" {...l} />;
		default: return <path d="M-26 4Q0 18 26 4" fill="none" {...l} />;
	}
};

const Cabeza: React.FC<{quien: 'el' | 'ella'; cara: Cara; parpadeo?: boolean; fiesta: boolean}> = ({quien, cara, parpadeo, fiesta}) => {
	const ella = quien === 'ella';
	const b = {stroke: TINTA, strokeWidth: 10, strokeLinejoin: 'round', strokeLinecap: 'round'} as const;
	const cejas = cara === 'susto' ? [-84, -84, 0, 0] : cara === 'picaro' ? [-50, -72, 10, -8] : [-56, -56, -6, 6];
	return (
		<g transform="translate(0 -128)">
			<path d="M-128 -20Q-128 -140 0 -140Q128 -140 128 -20Q128 70 74 112Q0 152 -74 112Q-128 70 -128 -20Z" fill={PIEL[quien]} {...b} />
			<path d="M128 -20Q128 70 74 112Q30 136 -10 130Q84 96 92 -40Z" fill={SOMBRA[quien]} opacity={0.55} />
			{ella ? null : (
				<path d="M-126 6Q-120 74 -74 112Q0 152 74 112Q120 74 126 6Q112 40 70 44Q0 26 -70 44Q-112 40 -126 6Z" fill="#2a1531" opacity={0.92} />
			)}
			{ella ? <><circle cx={-82} cy={48} r={20} fill="#e2738f" opacity={0.45} /><circle cx={82} cy={48} r={20} fill="#e2738f" opacity={0.45} /></> : null}
			<g transform="translate(0 -18)">
				<g transform="translate(0 0)"><Ojo x={-52} cara={cara} parpadeo={parpadeo} lado={-1} ella={ella} /><Ojo x={52} cara={cara} parpadeo={parpadeo} lado={1} ella={ella} /></g>
				<path d={`M-82 ${cejas[0] + 6}L-26 ${cejas[0] + cejas[2]}`} fill="none" stroke={TINTA} strokeWidth={ella ? 10 : 17} strokeLinecap="round" />
				<path d={`M26 ${cejas[1] + cejas[3]}L82 ${cejas[1] + 6}`} fill="none" stroke={TINTA} strokeWidth={ella ? 10 : 17} strokeLinecap="round" />
			</g>
			<path d="M-10 26Q4 38 14 24" fill="none" stroke={TINTA} strokeWidth={8} strokeLinecap="round" />
			<g transform={`translate(0 ${cara === 'susto' ? 72 : 74})`}>
				{ella || cara === 'susto' || cara === 'feliz' ? null : <ellipse rx={56} ry={24} fill={PIEL.el} />}
				<Boca cara={cara} />
			</g>
			{ella ? (
				<g>
					<path d="M-136 30Q-170 -150 0 -176Q170 -150 136 30Q124 -60 60 -104Q-20 -50 -112 -50Q-130 -20 -136 30Z" fill="#38204f" {...b} />
					<path d="M-60 -138Q0 -166 64 -140" fill="none" stroke="#8b5cf6" strokeWidth={12} strokeLinecap="round" />
				</g>
			) : (
				<g>
					<path d="M-132 -14Q-150 -60 -126 -96Q-142 -140 -92 -152Q-74 -196 -24 -176Q14 -208 54 -174Q108 -180 112 -132Q150 -104 130 -56Q136 -34 130 -14Q112 -40 108 -74Q70 -62 44 -86Q6 -58 -30 -84Q-66 -62 -104 -76Q-112 -40 -132 -14Z" fill="#2a1531" {...b} />
					<path d="M-84 -124q18 -20 36 -4M-20 -146q20 -18 38 0M44 -136q18 -14 32 2" fill="none" stroke="#5b3a78" strokeWidth={9} strokeLinecap="round" />
				</g>
			)}
			{fiesta ? (
				<g transform={`translate(0 ${ella ? -128 : -132}) rotate(${ella ? 0 : -3})`}>
					<path d="M-104 -20H104" stroke={TINTA} strokeWidth={14} />
					<path d="M-108 -30H-10Q-10 34 -58 34Q-106 34 -108 -30ZM10 -30H108Q106 34 58 34Q10 34 10 -30Z" fill="#8b5cf6" {...b} />
					<path d="M-88 -16L-62 -16L-82 10ZM30 -16L56 -16L36 10Z" fill="#f1edfa" opacity={0.85} />
				</g>
			) : null}
		</g>
	);
};

export const Persona: React.FC<Props> = ({quien, ropa = 'fiesta', cara, pose, x, y, escala = 1, espejo, parpadeo, medio}) => {
	const ella = quien === 'ella', fiesta = ropa === 'fiesta';
	const p = {izq: [-18, -8] as Brazo, der: [18, 8] as Brazo, piernaIzq: [-7, -3] as Brazo, piernaDer: [7, 3] as Brazo, torso: 0, cabeza: 0, sube: 0, aplasta: 0, ...pose};
	const piel = PIEL[quien], b = {stroke: TINTA, strokeWidth: 10, strokeLinejoin: 'round', strokeLinecap: 'round'} as const;
	const manga = !fiesta ? '#a78bfa' : ella ? piel : '#5b2fd0';
	const pantalon = !fiesta ? '#8f74e8' : ella ? '#f1edfa' : '#1d1036';
	const ph = ella ? 74 : 96, id = `camisa-${quien}-${ropa}`;
	return (
		<g transform={`translate(${x} ${y - p.sube}) scale(${(espejo ? -1 : 1) * escala * (1 + p.aplasta)} ${escala * (1 - p.aplasta)})`}>
			<defs>
				<pattern id={id} width={92} height={92} patternUnits="userSpaceOnUse" patternTransform="rotate(12)">
					<rect width={92} height={92} fill={!fiesta ? '#a78bfa' : '#5b2fd0'} />
					{!fiesta ? <path d="M30 18a18 18 0 1 0 18 24a15 15 0 0 1 -18 -24z" fill="#f1edfa" /> : (
						<g fill="#d6ccff"><path d="M26 6l6 17l17 6l-17 6l-6 17l-6 -17l-17 -6l17 -6z" /><path d="M70 50l4 12l12 4l-12 4l-4 12l-4 -12l-12 -4l12 -4z" fill="#a78bfa" /></g>
					)}
				</pattern>
			</defs>
			{medio ? null : (
				<g>
					<Miembro x={-38} y={-350} a={p.piernaIzq} largos={[160, 150]} ancho={fiesta && ella ? 50 : 62} color={pantalon} color2={fiesta ? piel : undefined} piel={piel} pie={ella ? '#8b5cf6' : '#f1edfa'} />
					<Miembro x={38} y={-350} a={p.piernaDer} largos={[160, 150]} ancho={fiesta && ella ? 50 : 62} color={pantalon} color2={fiesta ? piel : undefined} piel={piel} pie={ella ? '#8b5cf6' : '#f1edfa'} />
				</g>
			)}
			<g transform={`rotate(${p.torso} 0 -350)`}>
				{ella ? <path d="M-120 -800Q-190 -640 -150 -470Q-96 -430 -60 -500H60Q96 -430 150 -470Q190 -640 120 -800Z" fill="#38204f" {...b} transform={`rotate(${p.cabeza * 0.5} 0 -700)`} /> : null}
				<Miembro x={-ph} y={-598} a={p.izq} largos={[118, 112]} ancho={ella ? 42 : 52} color={manga} color2={fiesta ? piel : undefined} mano={p.manoIzq} piel={piel} />
				<path d={`M${-ph - 8} -620Q0 -660 ${ph + 8} -620Q${ph + 14} -480 ${ella ? 78 : 92} -330Q0 -306 ${ella ? -78 : -92} -330Q${-ph - 14} -480 ${-ph - 8} -620Z`} fill={ella && fiesta ? '#8b5cf6' : `url(#${id})`} {...b} />
				{fiesta && !ella ? (
					<g>
						<path d="M-32 -640L0 -470L32 -640Q0 -652 -32 -640Z" fill={piel} {...b} strokeWidth={8} />
						<path d="M-26 -612Q0 -540 26 -612" fill="none" stroke="#f1edfa" strokeWidth={8} /><path d="M0 -580l6 15l15 6l-15 6l-6 15l-6 -15l-15 -6l15 -6z" fill="#fff" />
						<path d="M0 -470V-322" stroke={TINTA} strokeWidth={8} />
					</g>
				) : null}
				{fiesta && ella ? <path d="M0 -540l14 38l38 14l-38 14l-14 38l-14 -38l-38 -14l38 -14z" fill="#f1edfa" /> : null}
				{fiesta && !medio ? <path d={`M${ella ? -80 : -94} -372Q0 -350 ${ella ? 80 : 94} -372L${ella ? 86 : 98} -290Q0 -262 ${ella ? -86 : -98} -290Z`} fill={pantalon} {...b} /> : null}
				<rect x={-34} y={-672} width={68} height={56} rx={22} fill={SOMBRA[quien]} {...b} strokeWidth={9} />
				<Miembro x={ph} y={-598} a={p.der} largos={[118, 112]} ancho={ella ? 42 : 52} color={manga} color2={fiesta ? piel : undefined} mano={p.manoDer} piel={piel} />
				<g transform={`translate(0 -640) rotate(${p.cabeza})`}><Cabeza quien={quien} cara={cara} parpadeo={parpadeo} fiesta={fiesta} /></g>
			</g>
		</g>
	);
};
