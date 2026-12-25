import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';

const PLASMA_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const PLASMA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uBass;
  uniform vec3 uColorCore;
  uniform vec3 uColorRim;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewPos);
    float fres = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 2.35);

    // Animated layered plasma arcs & lightning ridges (clamped strictly >= 0 to prevent NaN/black blotches!)
    float n1 = noise(vWorldPos * 2.4 + vec3(0.0, -uTime * 3.8, uTime * 2.1));
    float n2 = noise(vWorldPos * 5.2 + vec3(uTime * 4.5, uTime * 2.6, -uTime * 3.2));
    float ridge = clamp(1.0 - abs(n1 - n2) * 2.0, 0.0, 1.0);
    float arc = pow(ridge, 5.0);

    // Vertical pulse wave sweeping up dome shell
    float band = smoothstep(0.0, 0.4, sin(vWorldPos.y * 4.0 - uTime * 10.0) * 0.5 + 0.5);

    float intensity = (fres * (0.95 + uBass * 0.45)) + arc * 1.1 + band * fres * 0.28;
    vec3 col = mix(uColorCore, uColorRim, clamp(fres * 0.75 + arc * 0.65, 0.0, 1.0));
    float alpha = clamp(intensity * uOpacity * 0.56, 0.0, 0.78);

    gl_FragColor = vec4(col * (1.05 + uBass * 0.35), alpha);
  }
`;

const RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RING_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float outer = smoothstep(uProgress + 0.08, uProgress, r);
    float inner = smoothstep(uProgress - 0.22, uProgress - 0.03, r);
    float ring = outer * inner;
    float second = smoothstep(uProgress - 0.26, uProgress - 0.34, r) * smoothstep(uProgress - 0.48, uProgress - 0.36, r) * 0.55;
    float a = clamp((ring + second) * uOpacity, 0.0, 1.0);
    vec3 col = mix(uColor, vec3(1.0), smoothstep(0.45, 0.95, ring));
    gl_FragColor = vec4(col * 1.35, a);
  }
`;

/**
 * Custom GLSL Volumetric Plasma Fresnel Shockwave Dome (ZERO wireframe!).
 * Includes expanding refractive-feel ground shock ring & central flash burst.
 */
export const PlasmaShockwaveDome: React.FC<{
  frame: number;
  startFrame: number;
  endFrame: number;
  bassEnergy?: number;
}> = ({frame, startFrame, endFrame, bassEnergy = 0}) => {
  const domeMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: PLASMA_VERT,
        fragmentShader: PLASMA_FRAG,
        uniforms: {
          uTime: {value: 0},
          uOpacity: {value: 1},
          uBass: {value: 0},
          uColorCore: {value: new THREE.Color('#1d7fff')},
          uColorRim: {value: new THREE.Color('#c8f0ff')},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
      }),
    [],
  );

  const ringMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        uniforms: {
          uProgress: {value: 0.2},
          uOpacity: {value: 1},
          uColor: {value: new THREE.Color('#4dbdff')},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      domeMat.dispose();
      ringMat.dispose();
    };
  }, [domeMat, ringMat]);

  if (frame < startFrame || frame > endFrame) return null;

  const p = Math.min(1, Math.max(0, (frame - startFrame) / Math.max(1, endFrame - startFrame)));
  const easeOut = 1 - Math.pow(1 - p, 2.4);
  const radius = 0.85 + easeOut * 3.8;
  const opacity = Math.max(0, 1 - p * 0.78);

  domeMat.uniforms.uTime.value = (frame - startFrame) / 30;
  domeMat.uniforms.uOpacity.value = opacity;
  domeMat.uniforms.uBass.value = bassEnergy;

  ringMat.uniforms.uProgress.value = 0.14 + easeOut * 0.76;
  ringMat.uniforms.uOpacity.value = opacity * 1.1;

  const flashOpacity = p < 0.14 ? (1 - p / 0.14) * 0.55 : 0;

  return (
    <group position={[0, 0, 0]}>
      {/* Volumetric Fresnel plasma dome (single crisp shell so characters stay sharp!) */}
      <mesh position={[0, 1.25, 0]} material={domeMat}>
        <sphereGeometry args={[radius, 36, 24]} />
      </mesh>
      {/* Ground expanding shockwave energy ring */}
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} material={ringMat}>
        <planeGeometry args={[12.5, 12.5]} />
      </mesh>
      {/* Central burst flash */}
      {flashOpacity > 0.01 && (
        <mesh position={[0, 1.2, 0.2]}>
          <sphereGeometry args={[0.9 + p * 3.5, 18, 14]} />
          <meshBasicMaterial
            color="#e8f7ff"
            transparent
            opacity={flashOpacity}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
};

/**
 * Reusable additive glowing anime motion-arc / slash ribbon shader.
 * Fires cleanly on King's accusing thrust (Beat 2) and future punches / sword slashes.
 */
export const MotionArcRibbon: React.FC<{
  frame: number;
  startFrame: number;
  endFrame: number;
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  color?: string;
}> = ({frame, startFrame, endFrame, position, rotation = [0, 0, 0], scale = 1.0, color = '#ffbb44'}) => {
  const geo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.9, -0.5, 0.0),
      new THREE.Vector3(-0.1, 0.35, 0.55),
      new THREE.Vector3(0.55, 0.15, 0.95),
      new THREE.Vector3(0.85, -0.25, 0.7),
    ]);
    return new THREE.TubeGeometry(curve, 24, 0.055, 8, false);
  }, []);

  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [color],
  );

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  if (frame < startFrame || frame > endFrame) return null;
  const p = (frame - startFrame) / Math.max(1, endFrame - startFrame);
  const fade = Math.sin(p * Math.PI);
  mat.opacity = fade * 0.72;
  const s = scale * (0.7 + p * 0.55);

  return (
    <mesh position={position} rotation={rotation} scale={[s, s, s]} geometry={geo} material={mat} />
  );
};
