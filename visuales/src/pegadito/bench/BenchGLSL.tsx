// Prueba de velocidad: fondo GLSL a pantalla completa (ruido fbm + luz violeta), dibujado con Three.
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {OrthographicCamera} from '@react-three/drei';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {PALETA} from '../paleta';

export const FRAG_HUMO = /* glsl */ `
uniform float uT; uniform vec2 uRes; uniform vec3 uA; uniform vec3 uB; uniform float uGolpe;
varying vec2 vUv;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
 return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+1.),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
void main(){
 vec2 p=(vUv-.5)*vec2(uRes.x/uRes.y,1.);
 float q=fbm(p*2.+vec2(0.,uT*.15));
 float r=fbm(p*3.+q*2.+vec2(uT*.1,-uT*.05));
 float luz=smoothstep(.35,1.,r)*(1.-length(p)*.8);
 vec3 c=mix(vec3(0.),uB,luz)+uA*pow(luz,3.)*(1.+uGolpe);
 gl_FragColor=vec4(c,1.);
}`;
export const VERT_PLANO = /* glsl */ `varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}`;

export const PlanoShader: React.FC<{frag: string; uniforms: Record<string, unknown>}> = ({frag, uniforms}) => {
	const {width, height} = useVideoConfig();
	const mat = useMemo(
		() =>
			new THREE.ShaderMaterial({
				vertexShader: VERT_PLANO,
				fragmentShader: frag,
				uniforms: {uT: {value: 0}, uRes: {value: new THREE.Vector2(width, height)}, uA: {value: new THREE.Color(PALETA.acento)}, uB: {value: new THREE.Color(PALETA.acentoHondo)}, uGolpe: {value: 0}},
				depthTest: false,
			}),
		[frag, width, height],
	);
	for (const [k, v] of Object.entries(uniforms)) {
		if (mat.uniforms[k]) mat.uniforms[k].value = v;
		else mat.uniforms[k] = {value: v};
	}
	return (
		<mesh frustumCulled={false} material={mat}>
			<planeGeometry args={[2, 2]} />
		</mesh>
	);
};

export const BenchGLSL: React.FC = () => {
	const {width, height, fps} = useVideoConfig();
	const f = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: PALETA.negro}}>
			<ThreeCanvas width={width} height={height} dpr={1}>
				<OrthographicCamera makeDefault position={[0, 0, 1]} />
				<PlanoShader frag={FRAG_HUMO} uniforms={{uT: f / fps, uGolpe: 0}} />
			</ThreeCanvas>
		</AbsoluteFill>
	);
};
