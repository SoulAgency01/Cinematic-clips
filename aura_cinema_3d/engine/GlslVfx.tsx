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

const ARC_RIBBON_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ARC_RIBBON_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    float u = vUv.x;
    float v = vUv.y;

    // Animated leading-to-trailing crescent wipe
    float head = clamp(uProgress * 1.45, 0.0, 1.15);
    float tail = clamp((uProgress - 0.24) * 1.38, -0.05, 1.05);

    float leadMask = 1.0 - smoothstep(head - 0.07, head + 0.015, u);
    float streakNoise = valueNoise(vec2(u * 11.0 - uProgress * 7.5, v * 5.0));
    float trailEdge = tail + (streakNoise - 0.5) * 0.14;
    float trailMask = smoothstep(trailEdge - 0.08, trailEdge + 0.18, u);

    // Zero-width feathered ends in UV as backup to geometric taper
    float endTaper = smoothstep(0.0, 0.10, u) * smoothstep(1.0, 0.90, u);

    // Razor outer blade edge (peak near v = 0.78), feathered inner sweep
    float edgeFade = smoothstep(0.0, 0.62, v) * smoothstep(1.0, 0.88, v);
    float razorCore = pow(max(0.0, 1.0 - abs(v - 0.80) * 3.8), 2.4);
    float leadFlare = smoothstep(head - 0.16, head - 0.01, u) * leadMask;

    // Anisotropic anime brush streaks along arc length
    float brush = 0.62 + 0.38 * valueNoise(vec2(u * 20.0 - uProgress * 10.0, v * 14.0));

    float bodyAlpha = leadMask * trailMask * endTaper * (edgeFade * 0.78 + razorCore * 0.85) * brush;
    float hotMask = clamp(razorCore * 0.85 + leadFlare * 0.95, 0.0, 1.0);
    vec3 col = mix(uColor, vec3(1.0, 0.98, 0.95), hotMask);
    float finalAlpha = clamp(bodyAlpha * uOpacity, 0.0, 1.0);

    gl_FragColor = vec4(col * (1.2 + hotMask * 1.1), finalAlpha);
  }
`;

function buildTaperedArcGeometry(
  curve: THREE.CatmullRomCurve3,
  segments = 48,
  maxWidth = 0.24,
): THREE.BufferGeometry {
  const rows = 3; // inner edge, subtle ridge crest, outer razor edge
  const positions = new Float32Array((segments + 1) * rows * 3);
  const uvs = new Float32Array((segments + 1) * rows * 2);
  const indices: number[] = [];

  const points = curve.getPoints(segments);
  const center = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    center.add(points[i]);
  }
  center.divideScalar(segments + 1);

  const tangent = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const upFallback = new THREE.Vector3(0, 1, 0);

  // Peak of t^0.72 * (1-t)^0.42 sits at t = 0.72 / 1.14
  const peakT = 0.72 / 1.14;
  const peakVal = Math.pow(peakT, 0.72) * Math.pow(1 - peakT, 0.42);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getTangent(t, tangent).normalize();
    const p = points[i];

    // Outward crescent sweep direction relative to curve center
    radial.subVectors(p, center);
    radial.addScaledVector(tangent, -radial.dot(tangent));
    if (radial.lengthSq() < 1e-5) {
      radial.crossVectors(tangent, upFallback);
      if (radial.lengthSq() < 1e-5) radial.set(1, 0, 0);
    }
    radial.normalize();
    binormal.crossVectors(tangent, radial).normalize();

    // Pinpoint zero-width tail (t=0) and leading tip (t=1), sweeping wide crescent belly
    const taper =
      i === 0 || i === segments
        ? 0
        : (Math.pow(Math.max(0, t), 0.72) * Math.pow(Math.max(0, 1 - t), 0.42)) / peakVal;
    const width = taper * maxWidth;

    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1); // 0 = inner, 0.5 = ridge, 1 = outer razor
      const radialOffset = (v - 0.35) * width;
      const camber = r === 1 ? width * 0.14 : 0;
      pos.copy(p).addScaledVector(radial, radialOffset).addScaledVector(binormal, camber);

      const vi = (i * rows + r) * 3;
      positions[vi] = pos.x;
      positions[vi + 1] = pos.y;
      positions[vi + 2] = pos.z;

      const ti = (i * rows + r) * 2;
      uvs[ti] = t;
      uvs[ti + 1] = v;
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let r = 0; r < rows - 1; r++) {
      const a = i * rows + r;
      const b = (i + 1) * rows + r;
      const c = (i + 1) * rows + r + 1;
      const d = i * rows + r + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Reusable additive glowing anime tapered crescent motion-arc / slash ribbon shader.
 * Fires cleanly on King's accusing thrust (Beat 2) and punches / sword slashes.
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
    return buildTaperedArcGeometry(curve, 48, 0.28);
  }, []);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: ARC_RIBBON_VERT,
        fragmentShader: ARC_RIBBON_FRAG,
        uniforms: {
          uProgress: {value: 0},
          uOpacity: {value: 0},
          uColor: {value: new THREE.Color(color)},
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  if (frame < startFrame || frame > endFrame) return null;
  const p = Math.min(1, Math.max(0, (frame - startFrame) / Math.max(1, endFrame - startFrame)));
  const fade = Math.sin(p * Math.PI);
  mat.uniforms.uProgress.value = p;
  mat.uniforms.uOpacity.value = fade * 0.92;
  mat.uniforms.uColor.value.set(color);
  const s = scale * (0.76 + p * 0.42);

  return (
    <mesh position={position} rotation={rotation} scale={[s, s, s]} geometry={geo} material={mat} />
  );
};
