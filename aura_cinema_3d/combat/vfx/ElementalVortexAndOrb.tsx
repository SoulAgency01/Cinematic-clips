import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {ActiveVfxWindow} from '../types';
import {
  clamp01,
  getElementTheme,
  mulberry32,
  smoothstep01,
} from './ElementalThemes';

export interface ElementalVortexAndOrbProps {
  activeVfx: ActiveVfxWindow[];
  vfxAnimTime: number;
  rawFrame: number;
}

const MAX_VORTICES = 2;
const MAX_ORBS = 2;
const EMBER_COUNT = 96;
const CROWN_PUFF_COUNT = 16;

// --- Shared GLSL chunks: bounded 3-octave fbm, single return paths, safe pow() ---
const FBM_CHUNK = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float fbm3(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      p = p * 2.07 + vec2(3.1, 7.4);
      a *= 0.5;
    }
    return v;
  }
`;

const VORTEX_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uTwist;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vec3 p = position;
    float ang = p.y * uTwist + uTime * 3.8;
    float sway = 0.08 * smoothstep(0.0, 1.0, uv.y);
    p.x += sin(ang) * sway;
    p.z += cos(ang) * sway;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VORTEX_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uLayer;
  uniform float uSpinDir;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  ${FBM_CHUNK}

  void main() {
    // Seamless-ish swirling spiral coordinates wrapping around open cone
    float spiralX = vUv.x * 6.0 + vUv.y * 2.8 * uSpinDir - uTime * 1.4 * uSpinDir;
    float spiralY = vUv.y * 3.4 - uTime * (uLayer < 0.5 ? 3.2 : 2.1);
    float n = fbm3(vec2(spiralX, spiralY));
    float tongues = fbm3(vec2(spiralX * 1.8 - 2.3, spiralY * 1.45 - uTime * 1.6));
    float flame = clamp(n * 0.6 + tongues * 0.58, 0.0, 1.0);

    // Alpha-masked ribbons so fighters remain silhouetted clearly beside & behind vortex!
    float cutoff = uLayer < 0.5 ? 0.30 : (uLayer < 1.5 ? 0.42 : 0.48);
    float mask = smoothstep(cutoff, cutoff + 0.30, flame);
    float vFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.72, vUv.y);

    vec3 nrm = normalize(vNormal);
    vec3 viewD = normalize(vViewPos);
    float fres = pow(max(0.0, 1.0 - abs(dot(nrm, viewD))), 1.4);

    vec3 col = mix(uSecondaryColor, uPrimaryColor, clamp(flame * 1.05 + fres * 0.35, 0.0, 1.0));
    col = mix(col, uCoreColor, clamp(pow(max(0.0, flame), 2.8) * (uLayer < 0.5 ? 1.1 : 0.7), 0.0, 1.0));

    float layerAlpha = uLayer < 0.5 ? 0.48 : (uLayer < 1.5 ? 0.36 : 0.28);
    float alpha = clamp(mask * vFade * (0.55 + fres * 0.45) * layerAlpha * uOpacity, 0.0, 0.56);
    gl_FragColor = vec4(col * (uLayer < 0.5 ? 1.55 : 1.25), alpha);
  }
`;

const GROUND_FLAME_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GROUND_FLAME_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  ${FBM_CHUNK}

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float ang = atan(p.y, p.x);
    float radialBand = smoothstep(1.0, 0.74, r) * smoothstep(0.24, 0.52, r);
    float swirl = fbm3(vec2(ang * 2.55 - uTime * 2.6 + r * 3.5, r * 4.2 - uTime * 1.9));
    float ringMask = radialBand * smoothstep(0.28, 0.72, swirl);
    vec3 col = mix(uSecondaryColor, uPrimaryColor, clamp(swirl * 1.15, 0.0, 1.0));
    col = mix(col, uCoreColor, clamp(pow(max(0.0, swirl), 2.6) * 0.75, 0.0, 1.0));
    float alpha = clamp(ringMask * uOpacity * 0.82, 0.0, 0.82);
    gl_FragColor = vec4(col * 1.65, alpha);
  }
`;

const CROWN_SMOKE_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vLocalY;
  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    #ifdef USE_INSTANCING
      mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      vNormal = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    #else
      vNormal = normalize(normalMatrix * normal);
    #endif
    vViewPos = -mvPos.xyz;
    vLocalY = position.y;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const CROWN_SMOKE_FRAG = /* glsl */ `
  uniform vec3 uDarkColor;
  uniform vec3 uMidColor;
  uniform vec3 uRimColor;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vLocalY;
  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewPos);
    float l = clamp(dot(n, normalize(vec3(0.3, 0.9, 0.25))) * 0.5 + 0.5, 0.0, 1.0);
    vec3 col = mix(uDarkColor, uMidColor, smoothstep(0.35, 0.45, l));
    float under = smoothstep(0.1, -0.75, vLocalY);
    float fres = pow(max(0.0, 1.0 - abs(dot(n, v))), 2.2);
    col += uRimColor * (under * 0.65 + fres * 0.45);
    gl_FragColor = vec4(col, clamp(uOpacity * 0.78, 0.0, 0.78));
  }
`;

const ORB_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  void main() {
    vLocalDir = normalize(position);
    float pulse = 1.0 + 0.025 * sin(position.x * 5.0 + uTime * 7.0) * cos(position.y * 5.0 - uTime * 6.0);
    vec4 mvPos = modelViewMatrix * vec4(position * pulse, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const ORB_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  ${FBM_CHUNK}

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewPos);
    float ndv = abs(dot(n, v));
    float fres = pow(max(0.0, 1.0 - ndv), 2.1);

    // Spherical boiling plasma surface (3-octave fbm)
    vec2 uvA = vec2(atan(vLocalDir.z, vLocalDir.x) * 1.4, vLocalDir.y * 2.4);
    float boilA = fbm3(uvA + vec2(uTime * 0.9, -uTime * 0.7));
    float boilB = fbm3(uvA * 1.8 - vec2(uTime * 1.3, uTime * 0.8));
    float ridges = clamp(1.0 - abs(boilA - boilB) * 2.2, 0.0, 1.0);
    float heat = clamp(boilA * 0.55 + pow(max(0.0, ridges), 2.5) * 0.65 + ndv * 0.25, 0.0, 1.0);

    vec3 col = mix(uSecondaryColor, uPrimaryColor, clamp(heat * 1.05, 0.0, 1.0));
    col = mix(col, uCoreColor, clamp(pow(max(0.0, heat), 2.2) * 0.95 + fres * 0.55, 0.0, 1.0));
    float alpha = clamp((0.86 + fres * 0.14) * uOpacity, 0.0, 0.96);
    gl_FragColor = vec4(col * 1.85, alpha);
  }
`;

const ORB_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ORB_RING_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSpinDir;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float ang = atan(p.y, p.x);

    float band = smoothstep(0.98, 0.91, r) * smoothstep(0.68, 0.76, r);
    float thinTrack = smoothstep(0.64, 0.60, r) * smoothstep(0.55, 0.58, r);
    float dashes = smoothstep(0.25, 0.82, sin(ang * 10.0 - uTime * 4.5 * uSpinDir) * 0.5 + 0.5);
    float runes = smoothstep(0.45, 0.92, cos(ang * 24.0 + uTime * 6.0 * uSpinDir) * 0.5 + 0.5);

    float mask = clamp(band * (0.45 + dashes * 0.65) + thinTrack * (0.35 + runes * 0.75), 0.0, 1.0);
    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(dashes * 0.55 + runes * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.8, mask * uOpacity * 0.92);
  }
`;

interface EmberSeed {
  angle: number;
  heightPhase: number;
  speed: number;
  radialBias: number;
  scale: number;
}

interface CrownSeed {
  angle: number;
  radial: number;
  yOffset: number;
  scale: number;
}

function makeEmberSeeds(seed: number): EmberSeed[] {
  const rng = mulberry32(seed);
  return Array.from({length: EMBER_COUNT}, () => ({
    angle: rng() * Math.PI * 2,
    heightPhase: rng(),
    speed: 0.45 + rng() * 0.65,
    radialBias: 0.65 + rng() * 0.9,
    scale: 0.65 + rng() * 0.95,
  }));
}

function makeCrownSeeds(seed: number): CrownSeed[] {
  const rng = mulberry32(seed);
  return Array.from({length: CROWN_PUFF_COUNT}, (_, i) => ({
    angle: (i / CROWN_PUFF_COUNT) * Math.PI * 2 + (rng() - 0.5) * 0.3,
    radial: 1.85 + rng() * 1.35,
    yOffset: rng() * 1.45,
    scale: 0.82 + rng() * 0.62,
  }));
}

/**
 * 5-Layer Elemental Vortex / Fire Tornado + Overhead Ringed Solar / Spirit Orb.
 * Translucent fbm-masked layers keep fighters clearly readable in front of or beside them.
 */
export const ElementalVortexAndOrb: React.FC<ElementalVortexAndOrbProps> = ({
  activeVfx,
  vfxAnimTime,
  rawFrame,
}) => {
  const vortexGroups = useRef<Array<THREE.Group | null>>([]);
  const vortexCoreCones = useRef<Array<THREE.Mesh | null>>([]);
  const vortexMidCones = useRef<Array<THREE.Mesh | null>>([]);
  const vortexOuterCones = useRef<Array<THREE.Mesh | null>>([]);
  const vortexGrounds = useRef<Array<THREE.Mesh | null>>([]);
  const vortexEmbers = useRef<Array<THREE.InstancedMesh | null>>([]);
  const vortexCrowns = useRef<Array<THREE.InstancedMesh | null>>([]);

  const orbGroups = useRef<Array<THREE.Group | null>>([]);
  const orbRingsA = useRef<Array<THREE.Mesh | null>>([]);
  const orbRingsB = useRef<Array<THREE.Mesh | null>>([]);
  const orbCores = useRef<Array<THREE.Mesh | null>>([]);
  const orbCoronas = useRef<Array<THREE.Mesh | null>>([]);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  const geos = useMemo(() => {
    const coreCone = new THREE.CylinderGeometry(1.02, 0.42, 5.2, 22, 10, true);
    coreCone.translate(0, 2.6, 0);
    const midCone = new THREE.CylinderGeometry(1.58, 0.72, 5.0, 24, 10, true);
    midCone.translate(0, 2.5, 0);
    const outerCone = new THREE.CylinderGeometry(2.12, 1.04, 4.7, 24, 10, true);
    outerCone.translate(0, 2.35, 0);
    const groundPlane = new THREE.PlaneGeometry(6.8, 6.8);
    const emberGeo = new THREE.OctahedronGeometry(0.08, 0);
    const crownPuff = new THREE.SphereGeometry(0.75, 12, 10);
    const orbSphere = new THREE.SphereGeometry(1.18, 28, 22);
    const orbCorona = new THREE.SphereGeometry(1.62, 22, 16);
    const orbRing = new THREE.PlaneGeometry(4.6, 4.6);
    return {
      coreCone,
      midCone,
      outerCone,
      groundPlane,
      emberGeo,
      crownPuff,
      orbSphere,
      orbCorona,
      orbRing,
    };
  }, []);

  const vortexPools = useMemo(() => {
    return Array.from({length: MAX_VORTICES}, (_, i) => {
      const makeConeMat = (layer: number, spinDir: number, twist: number) =>
        new THREE.ShaderMaterial({
          vertexShader: VORTEX_VERT,
          fragmentShader: VORTEX_FRAG,
          uniforms: {
            uPrimaryColor: {value: new THREE.Color('#ff3b28')},
            uSecondaryColor: {value: new THREE.Color('#a40d1e')},
            uCoreColor: {value: new THREE.Color('#ffd9a8')},
            uTime: {value: 0},
            uTwist: {value: twist},
            uOpacity: {value: 0},
            uLayer: {value: layer},
            uSpinDir: {value: spinDir},
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });

      return {
        coreMat: makeConeMat(0, 1, 1.2),
        midMat: makeConeMat(1, -1, 0.85),
        outerMat: makeConeMat(2, 1, 0.55),
        groundMat: new THREE.ShaderMaterial({
          vertexShader: GROUND_FLAME_VERT,
          fragmentShader: GROUND_FLAME_FRAG,
          uniforms: {
            uPrimaryColor: {value: new THREE.Color('#ff3b28')},
            uSecondaryColor: {value: new THREE.Color('#a40d1e')},
            uCoreColor: {value: new THREE.Color('#ffd9a8')},
            uTime: {value: 0},
            uOpacity: {value: 0},
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        }),
        emberMat: new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ffd9a8'),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
        crownMat: new THREE.ShaderMaterial({
          vertexShader: CROWN_SMOKE_VERT,
          fragmentShader: CROWN_SMOKE_FRAG,
          uniforms: {
            uDarkColor: {value: new THREE.Color('#1c0d10')},
            uMidColor: {value: new THREE.Color('#422026')},
            uRimColor: {value: new THREE.Color('#ff5a28')},
            uOpacity: {value: 0},
          },
          transparent: true,
          depthWrite: false,
        }),
        emberSeeds: makeEmberSeeds(3301 + i * 509),
        crownSeeds: makeCrownSeeds(6619 + i * 431),
      };
    });
  }, []);

  const orbPools = useMemo(() => {
    return Array.from({length: MAX_ORBS}, () => ({
      orbMat: new THREE.ShaderMaterial({
        vertexShader: ORB_VERT,
        fragmentShader: ORB_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#ffcf48')},
          uSecondaryColor: {value: new THREE.Color('#ff7a14')},
          uCoreColor: {value: new THREE.Color('#fff8d6')},
          uTime: {value: 0},
          uOpacity: {value: 0},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      coronaMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ffcf48'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      ringMatA: new THREE.ShaderMaterial({
        vertexShader: ORB_RING_VERT,
        fragmentShader: ORB_RING_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#ffcf48')},
          uCoreColor: {value: new THREE.Color('#fff8d6')},
          uTime: {value: 0},
          uOpacity: {value: 0},
          uSpinDir: {value: 1},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
      ringMatB: new THREE.ShaderMaterial({
        vertexShader: ORB_RING_VERT,
        fragmentShader: ORB_RING_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#ff7a14')},
          uCoreColor: {value: new THREE.Color('#fff8d6')},
          uTime: {value: 0},
          uOpacity: {value: 0},
          uSpinDir: {value: -1},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    }));
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      for (const vp of vortexPools) {
        vp.coreMat.dispose();
        vp.midMat.dispose();
        vp.outerMat.dispose();
        vp.groundMat.dispose();
        vp.emberMat.dispose();
        vp.crownMat.dispose();
      }
      for (const op of orbPools) {
        op.orbMat.dispose();
        op.coronaMat.dispose();
        op.ringMatA.dispose();
        op.ringMatB.dispose();
      }
    };
  }, [geos, vortexPools, orbPools]);

  const vortexWindows = activeVfx.filter((v) => v.cue === 'fire_vortex');
  const orbWindows = activeVfx.filter((v) => v.cue === 'solar_orb');

  useLayoutEffect(() => {
    void rawFrame;

    // --- Part A: 5-Layer Elemental Vortex / Fire Tornado ---
    for (let i = 0; i < MAX_VORTICES; i++) {
      const grp = vortexGroups.current[i];
      const pool = vortexPools[i];
      if (!grp || !pool) continue;

      if (i >= vortexWindows.length) {
        grp.visible = false;
        continue;
      }

      const vfx = vortexWindows[i];
      const theme = getElementTheme(vfx.element);
      const secTheme = vfx.secondaryElement ? getElementTheme(vfx.secondaryElement) : theme;
      const p = clamp01(vfx.progress);
      const grow = smoothstep01(0.0, 0.16, p);
      const fadeOut = 1 - smoothstep01(0.76, 1.0, p);
      const opacity = clamp01(grow * fadeOut * (0.72 + 0.28 * vfx.intensity));

      grp.visible = opacity > 0.02;
      grp.position.set(vfx.origin[0], 0, vfx.origin[2]);
      const hScale = 0.65 + 0.35 * grow;
      grp.scale.set(0.85 + 0.18 * grow, hScale, 0.85 + 0.18 * grow);

      if (vortexCoreCones.current[i]) {
        vortexCoreCones.current[i]!.rotation.y = vfxAnimTime * 3.8;
      }
      if (vortexMidCones.current[i]) {
        vortexMidCones.current[i]!.rotation.y = -vfxAnimTime * 2.5;
      }
      if (vortexOuterCones.current[i]) {
        vortexOuterCones.current[i]!.rotation.y = vfxAnimTime * 1.6;
      }
      if (vortexGrounds.current[i]) {
        vortexGrounds.current[i]!.rotation.set(-Math.PI / 2, 0, vfxAnimTime * 2.2);
      }

      for (const cm of [pool.coreMat, pool.midMat, pool.outerMat]) {
        cm.uniforms.uPrimaryColor.value.set(theme.primaryHex);
        cm.uniforms.uSecondaryColor.value.set(secTheme.secondaryHex);
        cm.uniforms.uCoreColor.value.set(theme.coreHex);
        cm.uniforms.uTime.value = vfxAnimTime;
        cm.uniforms.uOpacity.value = opacity;
      }
      pool.groundMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      pool.groundMat.uniforms.uSecondaryColor.value.set(secTheme.secondaryHex);
      pool.groundMat.uniforms.uCoreColor.value.set(theme.coreHex);
      pool.groundMat.uniforms.uTime.value = vfxAnimTime;
      pool.groundMat.uniforms.uOpacity.value = opacity;

      // Spiraling glowing embers
      const embMesh = vortexEmbers.current[i];
      if (embMesh) {
        pool.emberMat.color.set(theme.coreHex).lerp(new THREE.Color(theme.primaryHex), 0.35);
        pool.emberMat.opacity = clamp01(opacity * 0.92);
        for (let k = 0; k < EMBER_COUNT; k++) {
          const es = pool.emberSeeds[k];
          const life = (es.heightPhase + vfxAnimTime * es.speed * 0.65) % 1;
          const rad = (0.7 + life * 2.55) * es.radialBias;
          const ang = es.angle + vfxAnimTime * (2.6 + es.speed) + life * 6.0;
          dummy.position.set(Math.cos(ang) * rad, 0.25 + life * 7.2, Math.sin(ang) * rad);
          dummy.rotation.set(vfxAnimTime * 3 + k, ang, vfxAnimTime * 2);
          const sz = es.scale * Math.sin(life * Math.PI) * 1.15;
          dummy.scale.set(sz * 0.7, sz * 1.75, sz * 0.7);
          dummy.updateMatrix();
          embMesh.setMatrixAt(k, dummy.matrix);
        }
        embMesh.instanceMatrix.needsUpdate = true;
      }

      // Upper billowing toon smoke crown (kept high at y ~ 5.6..7.8m so ground arena reads crisp!)
      const crownMesh = vortexCrowns.current[i];
      if (crownMesh) {
        pool.crownMat.uniforms.uDarkColor.value.set(theme.darkHex);
        pool.crownMat.uniforms.uMidColor.value.set(theme.smokeTintHex);
        pool.crownMat.uniforms.uRimColor.value.set(theme.primaryHex);
        pool.crownMat.uniforms.uOpacity.value = opacity * 0.75;
        for (let k = 0; k < CROWN_PUFF_COUNT; k++) {
          const cs = pool.crownSeeds[k];
          const ang = cs.angle + vfxAnimTime * 0.85;
          const wobble = Math.sin(vfxAnimTime * 2.1 + k) * 0.18;
          dummy.position.set(
            Math.cos(ang) * cs.radial,
            5.7 + cs.yOffset + wobble,
            Math.sin(ang) * cs.radial,
          );
          dummy.rotation.set(k * 0.5, ang, k * 0.3);
          const ps = cs.scale * (0.85 + 0.25 * grow);
          dummy.scale.set(ps * 1.25, ps * 0.85, ps);
          dummy.updateMatrix();
          crownMesh.setMatrixAt(k, dummy.matrix);
        }
        crownMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // --- Part B: Overhead Ringed Solar / Spirit Orb ---
    for (let i = 0; i < MAX_ORBS; i++) {
      const grp = orbGroups.current[i];
      const pool = orbPools[i];
      if (!grp || !pool) continue;

      if (i >= orbWindows.length) {
        grp.visible = false;
        continue;
      }

      const vfx = orbWindows[i];
      const theme = getElementTheme(vfx.element);
      const secTheme = vfx.secondaryElement ? getElementTheme(vfx.secondaryElement) : theme;
      const p = clamp01(vfx.progress);
      const rise = smoothstep01(0.0, 0.22, p);
      const fadeOut = 1 - smoothstep01(0.84, 1.0, p);
      const opacity = clamp01(rise * fadeOut * (0.85 + 0.15 * vfx.intensity));
      const scalePop = (0.35 + 0.85 * rise) * (0.94 + 0.08 * Math.sin(vfxAnimTime * 6.5));

      grp.visible = opacity > 0.02;
      grp.position.set(
        vfx.origin[0],
        3.05 + rise * 0.92 + Math.sin(vfxAnimTime * 2.2) * 0.12,
        vfx.origin[2],
      );
      grp.scale.set(scalePop * 0.78, scalePop * 0.78, scalePop * 0.78);

      if (orbCores.current[i]) {
        orbCores.current[i]!.rotation.y = vfxAnimTime * 0.7;
      }
      if (orbCoronas.current[i]) {
        const cs = 1.0 + 0.08 * Math.sin(vfxAnimTime * 8.0);
        orbCoronas.current[i]!.scale.set(cs, cs, cs);
      }
      if (orbRingsA.current[i]) {
        orbRingsA.current[i]!.rotation.set(Math.PI * 0.38, 0.22, vfxAnimTime * 1.85);
      }
      if (orbRingsB.current[i]) {
        orbRingsB.current[i]!.rotation.set(-Math.PI * 0.32, -0.45, -vfxAnimTime * 2.4);
        orbRingsB.current[i]!.scale.set(1.26, 1.26, 1);
      }

      pool.orbMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      pool.orbMat.uniforms.uSecondaryColor.value.set(secTheme.secondaryHex);
      pool.orbMat.uniforms.uCoreColor.value.set(theme.coreHex);
      pool.orbMat.uniforms.uTime.value = vfxAnimTime;
      pool.orbMat.uniforms.uOpacity.value = opacity;

      pool.coronaMat.color.set(theme.primaryHex);
      pool.coronaMat.opacity = clamp01(opacity * 0.26);

      pool.ringMatA.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      pool.ringMatA.uniforms.uCoreColor.value.set(theme.coreHex);
      pool.ringMatA.uniforms.uTime.value = vfxAnimTime;
      pool.ringMatA.uniforms.uOpacity.value = opacity;

      pool.ringMatB.uniforms.uPrimaryColor.value.set(secTheme.secondaryHex);
      pool.ringMatB.uniforms.uCoreColor.value.set(theme.coreHex);
      pool.ringMatB.uniforms.uTime.value = vfxAnimTime;
      pool.ringMatB.uniforms.uOpacity.value = opacity * 0.92;
    }
  });

  return (
    <group name="elemental_vortex_and_orb_pool">
      {/* 5-Layer Elemental Vortex / Fire Tornado Pool */}
      {vortexPools.map((pool, i) => (
        <group
          key={`vortex_${i}`}
          ref={(el) => {
            vortexGroups.current[i] = el;
          }}
          visible={false}
        >
          <mesh
            ref={(el) => {
              vortexCoreCones.current[i] = el;
            }}
            geometry={geos.coreCone}
            material={pool.coreMat}
            renderOrder={17}
          />
          <mesh
            ref={(el) => {
              vortexMidCones.current[i] = el;
            }}
            geometry={geos.midCone}
            material={pool.midMat}
            renderOrder={16}
          />
          <mesh
            ref={(el) => {
              vortexOuterCones.current[i] = el;
            }}
            geometry={geos.outerCone}
            material={pool.outerMat}
            renderOrder={15}
          />
          <mesh
            ref={(el) => {
              vortexGrounds.current[i] = el;
            }}
            position={[0, 0.06, 0]}
            geometry={geos.groundPlane}
            material={pool.groundMat}
            renderOrder={13}
          />
          <instancedMesh
            ref={(el) => {
              vortexEmbers.current[i] = el;
            }}
            args={[geos.emberGeo, pool.emberMat, EMBER_COUNT]}
            frustumCulled={false}
            renderOrder={19}
          />
          <instancedMesh
            ref={(el) => {
              vortexCrowns.current[i] = el;
            }}
            args={[geos.crownPuff, pool.crownMat, CROWN_PUFF_COUNT]}
            frustumCulled={false}
            renderOrder={14}
          />
        </group>
      ))}

      {/* Overhead Ringed Solar / Spirit Orb Pool */}
      {orbPools.map((pool, i) => (
        <group
          key={`orb_${i}`}
          ref={(el) => {
            orbGroups.current[i] = el;
          }}
          visible={false}
        >
          <mesh
            ref={(el) => {
              orbCores.current[i] = el;
            }}
            geometry={geos.orbSphere}
            material={pool.orbMat}
            renderOrder={22}
          />
          <mesh
            ref={(el) => {
              orbCoronas.current[i] = el;
            }}
            geometry={geos.orbCorona}
            material={pool.coronaMat}
            renderOrder={20}
          />
          <mesh
            ref={(el) => {
              orbRingsA.current[i] = el;
            }}
            geometry={geos.orbRing}
            material={pool.ringMatA}
            renderOrder={21}
          />
          <mesh
            ref={(el) => {
              orbRingsB.current[i] = el;
            }}
            geometry={geos.orbRing}
            material={pool.ringMatB}
            renderOrder={21}
          />
        </group>
      ))}
    </group>
  );
};
