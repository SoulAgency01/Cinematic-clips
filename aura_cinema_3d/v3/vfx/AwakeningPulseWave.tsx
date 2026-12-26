import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {ElementThemeId, Vec3Tuple} from '../../combat/types';
import {
  clamp01,
  getElementTheme,
  hashString,
  mulberry32,
  smoothstep01,
} from '../../combat/vfx/ElementalThemes';

export interface AwakeningPulseWaveProps {
  rawFrame: number;
  pulseFrame: number;
  origin: Vec3Tuple;
  element?: ElementThemeId;
  vfxAnimTime: number;
}

const PULSE_DURATION_FRAMES = 36;
const WISP_COUNT = 18;

const SHOCKWAVE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHOCKWAVE_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uCoreColor;
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;

  float apHash21(vec2 p) {
    vec2 q = fract(p * vec2(127.1, 311.7));
    q += dot(q, q + 34.23);
    return fract(q.x * q.y);
  }

  float apNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = apHash21(i);
    float b = apHash21(i + vec2(1.0, 0.0));
    float c = apHash21(i + vec2(0.0, 1.0));
    float d = apHash21(i + vec2(1.0, 1.0));
    float res = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    return res;
  }

  float apFbm3(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      val += amp * apNoise(p);
      p = p * 2.05 + vec2(2.7, 5.1);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float safeX = abs(p.x) < 0.0001 ? 0.0001 : p.x;
    float ang = atan(p.y, safeX);

    float ease = 1.0 - pow(max(0.0001, 1.0 - clamp(uProgress, 0.0, 1.0)), 2.8);
    float shardNoise = apFbm3(vec2(cos(ang) * 4.5 + uTime * 0.4, sin(ang) * 4.5 - uProgress * 2.5));
    float frostFilaments = apFbm3(vec2(r * 7.0 - uTime * 2.2, ang * 2.5));

    float mainRad = 0.16 + ease * 0.78 + (shardNoise - 0.5) * 0.055;
    float outerBand = (1.0 - smoothstep(mainRad - 0.005, mainRad + 0.045, r)) * smoothstep(mainRad - 0.15, mainRad - 0.015, r);
    float dRazor = (r - mainRad) / 0.022;
    float razorCrest = exp(-dRazor * dRazor * 3.8);

    float trailRad = max(0.08, mainRad - 0.19);
    float dTrail = (r - trailRad) / 0.042;
    float trailRing = exp(-dTrail * dTrail * 4.5) * (0.45 + frostFilaments * 0.75);

    float crystalRefract = smoothstep(0.42, 0.86, frostFilaments) * outerBand;
    float intensity = outerBand * (0.50 + crystalRefract * 0.60) + razorCrest * 1.05 + trailRing * 0.52;

    vec3 col = mix(uSecondaryColor, uPrimaryColor, clamp(outerBand * 0.8 + crystalRefract * 0.5, 0.0, 1.0));
    col = mix(col, uCoreColor, clamp(razorCrest * 0.85 + crystalRefract * 0.30, 0.0, 1.0));

    float edgeFade = 1.0 - smoothstep(0.88, 1.0, r);
    float alpha = clamp(intensity * edgeFade * uOpacity, 0.0, 0.78);
    gl_FragColor = vec4(col * 1.32, alpha);
  }
`;

const MANDALA_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uCoreColor;
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float safeX = abs(p.x) < 0.0001 ? 0.0001 : p.x;
    float ang = atan(p.y, safeX);

    float ease = 1.0 - pow(max(0.0001, 1.0 - clamp(uProgress, 0.0, 1.0)), 2.2);
    float scaleR = r / max(0.18, 0.28 + ease * 0.72);

    // Concentric cultivation sword-seal rings (true hollow quadratic Gaussian profiles)
    float dOuter = (scaleR - 0.90) / 0.022;
    float dMid = (scaleR - 0.68) / 0.018;
    float dInner = (scaleR - 0.42) / 0.016;
    float ringOuter = exp(-dOuter * dOuter * 4.5);
    float ringMid = exp(-dMid * dMid * 4.8);
    float ringInner = exp(-dInner * dInner * 5.0);

    // 8-fold imperial sword array radial spokes & segmented glyph ticks
    float rotA = ang + uTime * 1.1;
    float rotB = ang - uTime * 0.75;
    float spokes = pow(max(0.0001, abs(cos(rotA * 4.0))), 18.0) * (1.0 - smoothstep(0.85, 0.91, scaleR)) * smoothstep(0.38, 0.45, scaleR);
    float runeTicks = smoothstep(0.35, 0.75, sin(rotB * 16.0)) * (1.0 - smoothstep(0.82, 0.86, scaleR)) * smoothstep(0.70, 0.74, scaleR);

    // Dual interlocking rotated squares (8-point mandala seal)
    float s1 = max(abs(cos(rotA)), abs(sin(rotA)));
    float s2 = max(abs(cos(rotA + 0.785398)), abs(sin(rotA + 0.785398)));
    float dOct1 = (scaleR * s1 - 0.56) / 0.015;
    float dOct2 = (scaleR * s2 - 0.56) / 0.015;
    float octagram = (exp(-dOct1 * dOct1 * 5.5) + exp(-dOct2 * dOct2 * 5.5)) * 0.72;

    float mask = clamp(ringOuter * 0.95 + ringMid * 0.78 + ringInner * 0.68 + spokes * 0.72 + runeTicks * 0.62 + octagram, 0.0, 1.35);
    float hot = clamp(ringOuter * 0.65 + octagram * 0.55 + spokes * 0.45, 0.0, 1.0);

    vec3 col = mix(uSecondaryColor, uPrimaryColor, clamp(mask * 0.85, 0.0, 1.0));
    col = mix(col, uCoreColor, hot * 0.72);

    float boundaryFade = 1.0 - smoothstep(0.92, 1.0, r);
    float alpha = clamp(mask * boundaryFade * uOpacity * 0.78, 0.0, 0.82);
    gl_FragColor = vec4(col * 1.32, alpha);
  }
`;

interface WispSeed {
  angle: number;
  radius: number;
  orbitSpeed: number;
  riseSpeed: number;
  delay: number;
  heightScale: number;
  widthScale: number;
  colorPick: number;
}

function buildWispSeeds(seed: number): WispSeed[] {
  const rng = mulberry32(seed);
  const out: WispSeed[] = [];
  for (let i = 0; i < WISP_COUNT; i++) {
    const baseAngle = (i / WISP_COUNT) * Math.PI * 2;
    out.push({
      angle: baseAngle + (rng() - 0.5) * 0.24,
      // Keep strictly r >= 0.98m around origin so Vaelen's silhouette stays crystal clear
      radius: 0.98 + rng() * 1.35,
      orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.45 + rng() * 0.55),
      riseSpeed: 2.3 + rng() * 2.1,
      delay: (i / WISP_COUNT) * 0.26 + rng() * 0.08,
      heightScale: 0.46 + rng() * 0.68,
      widthScale: 0.024 + rng() * 0.026,
      colorPick: rng(),
    });
  }
  return out;
}

/** Tapered 4-sided diamond sword-intent needle wisp crystal geometry along +Y. */
function buildNeedleWispGeometry(): THREE.BufferGeometry {
  const geo = new THREE.OctahedronGeometry(1, 0);
  // Stretch asymmetrically along Y into a sleek ascending needle tip
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setY(i, y > 0 ? y * 0.72 : y * 0.28);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

const _wPos = new THREE.Vector3();
const _wQuat = new THREE.Quaternion();
const _wEuler = new THREE.Euler();
const _wScale = new THREE.Vector3();
const _wMat4 = new THREE.Matrix4();
const _wColor = new THREE.Color();

export const AwakeningPulseWave: React.FC<AwakeningPulseWaveProps> = ({
  rawFrame,
  pulseFrame,
  origin,
  element = 'frost_blue',
  vfxAnimTime,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const shockMeshRef = useRef<THREE.Mesh>(null);
  const mandalaMeshRef = useRef<THREE.Mesh>(null);
  const wispMeshRef = useRef<THREE.InstancedMesh>(null);

  const wispSeeds = useMemo(
    () => buildWispSeeds(hashString('awakening_pulse_wave_wisps') ^ 0x4f1bbcdc),
    [],
  );

  const assets = useMemo(() => {
    const planeGeo = new THREE.PlaneGeometry(1, 1);
    const wispGeo = buildNeedleWispGeometry();

    const shockMat = new THREE.ShaderMaterial({
      vertexShader: SHOCKWAVE_VERT,
      fragmentShader: SHOCKWAVE_FRAG,
      uniforms: {
        uPrimaryColor: {value: new THREE.Color('#7ce8ff')},
        uSecondaryColor: {value: new THREE.Color('#2885d6')},
        uCoreColor: {value: new THREE.Color('#f2fcff')},
        uProgress: {value: 0},
        uOpacity: {value: 0},
        uTime: {value: 0},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    const mandalaMat = new THREE.ShaderMaterial({
      vertexShader: SHOCKWAVE_VERT,
      fragmentShader: MANDALA_FRAG,
      uniforms: {
        uPrimaryColor: {value: new THREE.Color('#7ce8ff')},
        uSecondaryColor: {value: new THREE.Color('#2885d6')},
        uCoreColor: {value: new THREE.Color('#f2fcff')},
        uProgress: {value: 0},
        uOpacity: {value: 0},
        uTime: {value: 0},
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });

    const wispMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    return {planeGeo, wispGeo, shockMat, mandalaMat, wispMat};
  }, []);

  useEffect(() => {
    const wisps = wispMeshRef.current;
    if (wisps) {
      _wScale.set(0, 0, 0);
      _wMat4.compose(_wPos.set(0, 0, 0), _wQuat.identity(), _wScale);
      _wColor.set('#ffffff');
      for (let i = 0; i < WISP_COUNT; i++) {
        wisps.setMatrixAt(i, _wMat4);
        wisps.setColorAt(i, _wColor);
      }
      wisps.instanceMatrix.needsUpdate = true;
      if (wisps.instanceColor) wisps.instanceColor.needsUpdate = true;
    }
    return () => {
      wisps?.dispose();
      assets.planeGeo.dispose();
      assets.wispGeo.dispose();
      assets.shockMat.dispose();
      assets.mandalaMat.dispose();
      assets.wispMat.dispose();
    };
  }, [assets]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const shock = shockMeshRef.current;
    const mandala = mandalaMeshRef.current;
    const wisps = wispMeshRef.current;
    if (!root || !shock || !mandala || !wisps) return;

    const age = rawFrame - pulseFrame;
    const active = age >= 0 && age <= PULSE_DURATION_FRAMES;
    root.visible = active;
    if (!active) return;

    const p = clamp01(age / PULSE_DURATION_FRAMES);
    const theme = getElementTheme(element);

    root.position.set(origin[0], origin[1], origin[2]);

    const fadeIn = smoothstep01(0.0, 0.06, p);
    const fadeOut = 1.0 - smoothstep01(0.58, 1.0, p);
    const shockOpacity = clamp01((0.35 + 0.65 * fadeIn) * fadeOut);

    const shockEase = 1.0 - Math.pow(1.0 - p, 2.7);
    const shockSpan = 2.2 + shockEase * 8.4;
    shock.position.set(0, 0.038, 0);
    shock.rotation.set(-Math.PI / 2, 0, vfxAnimTime * 0.45);
    shock.scale.set(shockSpan, shockSpan, 1);

    assets.shockMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
    assets.shockMat.uniforms.uSecondaryColor.value.set(theme.secondaryHex);
    assets.shockMat.uniforms.uCoreColor.value.set(theme.coreHex);
    assets.shockMat.uniforms.uProgress.value = p;
    assets.shockMat.uniforms.uOpacity.value = shockOpacity;
    assets.shockMat.uniforms.uTime.value = vfxAnimTime;

    const mandalaFadeOut = 1.0 - smoothstep01(0.62, 1.0, p);
    const mandalaSpan = 2.2 + (1.0 - Math.pow(1.0 - p, 2.1)) * 5.6;
    mandala.position.set(0, 0.044, 0);
    mandala.rotation.set(-Math.PI / 2, 0, -vfxAnimTime * 0.6);
    mandala.scale.set(mandalaSpan, mandalaSpan, 1);

    assets.mandalaMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
    assets.mandalaMat.uniforms.uSecondaryColor.value.set(theme.secondaryHex);
    assets.mandalaMat.uniforms.uCoreColor.value.set(theme.coreHex);
    assets.mandalaMat.uniforms.uProgress.value = p;
    assets.mandalaMat.uniforms.uOpacity.value = clamp01((0.45 + 0.55 * fadeIn) * mandalaFadeOut);
    assets.mandalaMat.uniforms.uTime.value = vfxAnimTime;

    assets.wispMat.opacity = clamp01((0.4 + 0.6 * fadeIn) * (1.0 - smoothstep01(0.68, 1.0, p)));

    const wispP = clamp01((age + 0.75) / (PULSE_DURATION_FRAMES + 0.75));
    for (let i = 0; i < WISP_COUNT; i++) {
      const s = wispSeeds[i];
      const lp = clamp01((wispP - s.delay) / Math.max(0.25, 1.0 - s.delay));
      if (lp <= 0.005 || lp >= 0.995) {
        _wScale.set(0, 0, 0);
        _wMat4.compose(_wPos.set(0, 0, 0), _wQuat.identity(), _wScale);
        wisps.setMatrixAt(i, _wMat4);
        continue;
      }

      const envelope = Math.sin(lp * Math.PI);
      const curAngle = s.angle + lp * s.orbitSpeed + vfxAnimTime * 0.35;
      const curRad = s.radius + lp * 0.55;
      const wx = Math.cos(curAngle) * curRad;
      const wz = Math.sin(curAngle) * curRad;
      const wy = 0.14 + Math.pow(lp, 0.82) * s.riseSpeed;

      _wPos.set(wx, wy, wz);
      // Slight inward-upward needle tilt tangent to swirl
      _wEuler.set(Math.sin(curAngle) * 0.12, -curAngle, -Math.cos(curAngle) * 0.12);
      _wQuat.setFromEuler(_wEuler);
      _wScale.set(
        s.widthScale * envelope,
        s.heightScale * (0.45 + envelope * 0.85),
        s.widthScale * envelope,
      );
      _wMat4.compose(_wPos, _wQuat, _wScale);
      wisps.setMatrixAt(i, _wMat4);

      if (s.colorPick < 0.35) {
        _wColor.set(theme.coreHex);
      } else if (s.colorPick < 0.78) {
        _wColor.set(theme.primaryHex);
      } else {
        _wColor.set(theme.lightHex);
      }
      _wColor.multiplyScalar(0.85 + envelope * 0.65);
      wisps.setColorAt(i, _wColor);
    }
    wisps.instanceMatrix.needsUpdate = true;
    if (wisps.instanceColor) wisps.instanceColor.needsUpdate = true;
  }, [rawFrame, pulseFrame, origin, element, vfxAnimTime, assets, wispSeeds]);

  return (
    <group ref={rootRef} name="v3_awakening_pulse_wave" visible={false}>
      <mesh
        ref={shockMeshRef}
        geometry={assets.planeGeo}
        material={assets.shockMat}
        renderOrder={14}
        frustumCulled={false}
      />
      <mesh
        ref={mandalaMeshRef}
        geometry={assets.planeGeo}
        material={assets.mandalaMat}
        renderOrder={15}
        frustumCulled={false}
      />
      <instancedMesh
        ref={wispMeshRef}
        args={[assets.wispGeo, assets.wispMat, WISP_COUNT]}
        renderOrder={17}
        frustumCulled={false}
      />
    </group>
  );
};
