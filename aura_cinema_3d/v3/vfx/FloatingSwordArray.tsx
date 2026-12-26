import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {SwordArrayWindow} from '../types';
import {Vec3Tuple} from '../../combat/types';
import {
  clamp01,
  getElementTheme,
  smoothstep01,
} from '../../combat/vfx/ElementalThemes';

export interface FloatingSwordArrayProps {
  rawFrame: number;
  window: SwordArrayWindow;
  casterPos: Vec3Tuple;
  casterRotY: number;
  vfxAnimTime: number;
}

const MAX_SWORDS = 12;

const SWORD_BLADE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;
  void main() {
    vUv = uv;
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SWORD_BLADE_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uAimSurge;
  uniform float uSeed;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  float fsHash21(vec2 p) {
    vec2 q = fract(p * vec2(123.34, 456.21));
    q += dot(q, q + 45.32);
    return fract(q.x * q.y);
  }

  float fsNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = fsHash21(i);
    float b = fsHash21(i + vec2(1.0, 0.0));
    float c = fsHash21(i + vec2(0.0, 1.0));
    float d = fsHash21(i + vec2(1.0, 1.0));
    float res = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    return res;
  }

  float fsFbm3(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      val += amp * fsNoise(p);
      p = p * 2.1 + vec2(1.9, 6.4);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    vec3 n = normalize(vNormalView);
    vec3 v = normalize(vViewPos);
    float ndv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float fres = pow(max(0.0001, 1.0 - ndv), 1.65);

    // Beveled diamond center spine highlight & razor-edge gleam
    float spineMask = 1.0 - smoothstep(0.0, 0.022, abs(vLocalPos.x));
    float edgeMask = smoothstep(0.026, 0.058, abs(vLocalPos.x));
    float tipMask = smoothstep(0.65, 1.0, vUv.y);

    float shimmer = fsFbm3(vec2(vUv.x * 4.0 + uSeed * 7.0, vUv.y * 5.5 - uTime * 2.8));
    float pulseWave = 0.5 + 0.5 * sin(vUv.y * 12.0 - uTime * 7.5 - uSeed * 6.28);

    vec3 col = mix(uSecondaryColor, uPrimaryColor, clamp(fres * 0.72 + shimmer * 0.45 + edgeMask * 0.45, 0.0, 1.0));
    col = mix(col, uCoreColor, clamp(spineMask * 0.65 + edgeMask * 0.45 + tipMask * 0.35 + pulseWave * 0.22 + uAimSurge * 0.25, 0.0, 1.0));

    float energy = 1.15 + fres * 0.65 + spineMask * 0.55 + uAimSurge * 0.55;
    float alpha = clamp((0.36 + fres * 0.48 + edgeMask * 0.30 + spineMask * 0.28) * uOpacity, 0.0, 0.94);

    gl_FragColor = vec4(col * energy, alpha);
  }
`;

const RUNE_SPINE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RUNE_SPINE_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uAimSurge;
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    float across = abs(vUv.x - 0.5) * 2.0;
    float core = pow(max(0.0001, 1.0 - across), 1.6);
    float runeSegs = smoothstep(0.18, 0.85, sin(vUv.y * 28.0 - uTime * 9.5 + uSeed * 5.0) * 0.5 + 0.5);
    float tipFade = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
    float glow = core * (0.62 + runeSegs * 0.58 + uAimSurge * 0.65);

    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(core * 0.85 + uAimSurge * 0.25, 0.0, 1.0));
    float alpha = clamp(glow * tipFade * uOpacity, 0.0, 0.98);
    gl_FragColor = vec4(col * (1.85 + uAimSurge * 0.95), alpha);
  }
`;

/**
 * Builds a sleek 4-faceted beveled crystal Jian blade pointing along +Y (y = 0 .. 1.24).
 */
function buildJianBladeGeometry(): THREE.BufferGeometry {
  const sections = [
    {y: 0.0, w: 0.068, z: 0.028},
    {y: 0.14, w: 0.058, z: 0.025},
    {y: 0.94, w: 0.044, z: 0.020},
    {y: 1.24, w: 0.0, z: 0.0},
  ];

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    ax: number, ay: number, az: number, au: number, av: number,
    bx: number, by: number, bz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cu: number, cv: number,
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    uvs.push(au, av, bu, bv, cu, cv);
  };

  const totalLen = sections[sections.length - 1].y;

  // Base cap (y = 0)
  {
    const s = sections[0];
    pushTri(0, s.y, s.z, 0.5, 0, -s.w, s.y, 0, 0, 0, s.w, s.y, 0, 1, 0);
    pushTri(0, s.y, -s.z, 0.5, 0, s.w, s.y, 0, 1, 0, -s.w, s.y, 0, 0, 0);
  }

  for (let i = 0; i < sections.length - 2; i++) {
    const a = sections[i];
    const b = sections[i + 1];
    const va = a.y / totalLen;
    const vb = b.y / totalLen;

    // Front-Right facet
    pushTri(0, a.y, a.z, 0.5, va, a.w, a.y, 0, 1, va, b.w, b.y, 0, 1, vb);
    pushTri(0, a.y, a.z, 0.5, va, b.w, b.y, 0, 1, vb, 0, b.y, b.z, 0.5, vb);
    // Front-Left facet
    pushTri(-a.w, a.y, 0, 0, va, 0, a.y, a.z, 0.5, va, 0, b.y, b.z, 0.5, vb);
    pushTri(-a.w, a.y, 0, 0, va, 0, b.y, b.z, 0.5, vb, -b.w, b.y, 0, 0, vb);
    // Back-Left facet
    pushTri(0, a.y, -a.z, 0.5, va, -a.w, a.y, 0, 0, va, -b.w, b.y, 0, 0, vb);
    pushTri(0, a.y, -a.z, 0.5, va, -b.w, b.y, 0, 0, vb, 0, b.y, -b.z, 0.5, vb);
    // Back-Right facet
    pushTri(a.w, a.y, 0, 1, va, 0, a.y, -a.z, 0.5, va, 0, b.y, -b.z, 0.5, vb);
    pushTri(a.w, a.y, 0, 1, va, 0, b.y, -b.z, 0.5, vb, b.w, b.y, 0, 1, vb);
  }

  // Sharp beveled tip pyramid
  const baseTip = sections[sections.length - 2];
  const tip = sections[sections.length - 1];
  const v0 = baseTip.y / totalLen;
  pushTri(0, baseTip.y, baseTip.z, 0.5, v0, baseTip.w, baseTip.y, 0, 1, v0, 0, tip.y, 0, 0.5, 1);
  pushTri(-baseTip.w, baseTip.y, 0, 0, v0, 0, baseTip.y, baseTip.z, 0.5, v0, 0, tip.y, 0, 0.5, 1);
  pushTri(0, baseTip.y, -baseTip.z, 0.5, v0, -baseTip.w, baseTip.y, 0, 0, v0, 0, tip.y, 0, 0.5, 1);
  pushTri(baseTip.w, baseTip.y, 0, 1, v0, 0, baseTip.y, -baseTip.z, 0.5, v0, 0, tip.y, 0, 0.5, 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Sculpted upturned imperial Jian wing guard centered near y = 0. */
function buildJianWingGuardGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.21, 0.055);
  s.quadraticCurveTo(-0.11, -0.042, -0.032, -0.035);
  s.lineTo(0, -0.068);
  s.lineTo(0.032, -0.035);
  s.quadraticCurveTo(0.11, -0.042, 0.21, 0.055);
  s.lineTo(0.24, 0.098);
  s.quadraticCurveTo(0.12, 0.015, 0.042, 0.036);
  s.lineTo(0, 0.072);
  s.lineTo(-0.042, 0.036);
  s.quadraticCurveTo(-0.12, 0.015, -0.24, 0.098);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -0.018);
  return geo;
}

/** Dual-sided center rune spine channel floating cleanly along front & back ridge. */
function buildRuneSpineGeometry(): THREE.BufferGeometry {
  const g1 = new THREE.PlaneGeometry(0.026, 0.94, 1, 1);
  g1.translate(0, 0.54, 0.029);
  const g2 = new THREE.PlaneGeometry(0.026, 0.94, 1, 1);
  g2.rotateY(Math.PI);
  g2.translate(0, 0.54, -0.029);

  // Merge the two lightweight quads cleanly without external utility dependency
  const p1 = g1.attributes.position.array as Float32Array;
  const p2 = g2.attributes.position.array as Float32Array;
  const u1 = g1.attributes.uv.array as Float32Array;
  const u2 = g2.attributes.uv.array as Float32Array;
  const i1 = g1.index!.array;
  const i2 = g2.index!.array;

  const pos = new Float32Array(p1.length + p2.length);
  pos.set(p1, 0);
  pos.set(p2, p1.length);

  const uv = new Float32Array(u1.length + u2.length);
  uv.set(u1, 0);
  uv.set(u2, u1.length);

  const vOffset = p1.length / 3;
  const idx = new Uint16Array(i1.length + i2.length);
  idx.set(i1, 0);
  for (let k = 0; k < i2.length; k++) {
    idx[i1.length + k] = i2[k] + vOffset;
  }

  g1.dispose();
  g2.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  merged.computeVertexNormals();
  return merged;
}

interface SwordSlotMats {
  bladeMat: THREE.ShaderMaterial;
  spineMat: THREE.ShaderMaterial;
  guardMat: THREE.MeshBasicMaterial;
}

export const FloatingSwordArray: React.FC<FloatingSwordArrayProps> = ({
  rawFrame,
  window,
  casterPos,
  casterRotY,
  vfxAnimTime,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const swordRefs = useRef<Array<THREE.Group | null>>(
    Array.from({length: MAX_SWORDS}, () => null),
  );

  const sharedGeos = useMemo(() => {
    const bladeGeo = buildJianBladeGeometry();
    const guardGeo = buildJianWingGuardGeometry();
    const spineGeo = buildRuneSpineGeometry();
    const gripGeo = new THREE.CylinderGeometry(0.017, 0.021, 0.25, 10);
    gripGeo.translate(0, -0.145, 0);
    const pommelGeo = new THREE.OctahedronGeometry(0.036, 0);
    pommelGeo.scale(0.85, 1.45, 0.65);
    pommelGeo.translate(0, -0.29, 0);
    return {bladeGeo, guardGeo, spineGeo, gripGeo, pommelGeo};
  }, []);

  const slotMats = useMemo<SwordSlotMats[]>(() => {
    return Array.from({length: MAX_SWORDS}, (_, idx) => ({
      bladeMat: new THREE.ShaderMaterial({
        vertexShader: SWORD_BLADE_VERT,
        fragmentShader: SWORD_BLADE_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#7ce8ff')},
          uSecondaryColor: {value: new THREE.Color('#2885d6')},
          uCoreColor: {value: new THREE.Color('#f2fcff')},
          uTime: {value: 0},
          uOpacity: {value: 0},
          uAimSurge: {value: 0},
          uSeed: {value: (idx + 1) * 0.137},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
      spineMat: new THREE.ShaderMaterial({
        vertexShader: RUNE_SPINE_VERT,
        fragmentShader: RUNE_SPINE_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#7ce8ff')},
          uCoreColor: {value: new THREE.Color('#f2fcff')},
          uTime: {value: 0},
          uOpacity: {value: 0},
          uAimSurge: {value: 0},
          uSeed: {value: (idx + 1) * 0.271},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
      guardMat: new THREE.MeshBasicMaterial({
        color: '#c4f5ff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    }));
  }, []);

  useEffect(() => {
    return () => {
      Object.values(sharedGeos).forEach((g) => g.dispose());
      for (const m of slotMats) {
        m.bladeMat.dispose();
        m.spineMat.dispose();
        m.guardMat.dispose();
      }
    };
  }, [sharedGeos, slotMats]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const active = rawFrame >= window.startFrame && rawFrame <= window.endFrame;
    root.visible = active;
    if (!active) return;

    const span = Math.max(1, window.endFrame - window.startFrame);
    const progress = clamp01((rawFrame - window.startFrame) / span);
    const count = Math.max(0, Math.min(MAX_SWORDS, Math.round(window.count || 9)));
    const radius = Math.max(2.4, Math.min(3.1, window.radius > 0 ? window.radius : 2.75));
    const theme = getElementTheme(window.element);

    // Anchor root at caster's ground position & facing yaw so local -Z is strictly behind Vaelen
    root.position.set(casterPos[0], casterPos[1], casterPos[2]);
    root.rotation.set(0, casterRotY, 0);

    const aimTilt = smoothstep01(0.65, 0.90, progress);
    const fadeOut = 1.0 - smoothstep01(0.92, 1.0, progress);

    for (let i = 0; i < MAX_SWORDS; i++) {
      const sword = swordRefs.current[i];
      const mats = slotMats[i];
      if (!sword || !mats) continue;

      if (i >= count) {
        sword.visible = false;
        continue;
      }

      // Symmetric index u in [-1, 1], with center blade right at u = 0 apex
      const u = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
      const distFromCenter = Math.abs(u);
      const summonDelay = distFromCenter * 0.14;
      const summonP = smoothstep01(summonDelay, summonDelay + 0.16, progress);
      const opacity = clamp01(summonP * fadeOut);

      sword.visible = opacity > 0.015;
      if (!sword.visible) continue;

      // Soaring imperial halo arc (theta +-82 deg): y spans ~1.95m at wings to ~4.35m at apex
      const theta = u * (Math.PI * 0.455);
      const hoverBob = Math.sin(vfxAnimTime * 2.75 + i * 0.85) * 0.095;
      const breathRadial = Math.cos(vfxAnimTime * 2.1 + i * 0.5) * 0.045;
      const curR = (radius + breathRadial) * (0.82 + 0.18 * summonP);

      const lx = Math.sin(theta) * curR;
      const ly = 1.82 + Math.cos(theta) * (curR * 0.90) + hoverBob;
      // Curve behind Vaelen & 3.5x Aura Stand so outer wings embrace cleanly
      const lz = -2.02 + distFromCenter * 0.52 - aimTilt * 0.25;

      sword.position.set(lx, ly, lz);

      // Base poise: fanned radially in imperial crown; as progress > 0.65: dramatic aim-tilt forward (+Z)!
      const fanRollZ = -theta * (0.82 * (1.0 - aimTilt * 0.85));
      const aimPitchX = -0.10 + aimTilt * 1.48; // swings tips forward toward opponent
      const inwardYawY = -u * aimTilt * 0.24; // subtle convergence toward target sightline
      sword.rotation.order = 'YXZ';
      sword.rotation.set(aimPitchX, inwardYawY, fanRollZ);

      const bladeScale = 0.84 + 0.16 * (1.0 - distFromCenter * 0.35);
      const appearScale = 0.45 + 0.55 * summonP;
      sword.scale.set(
        bladeScale * appearScale,
        bladeScale * (0.72 + 0.28 * summonP) * (1.0 + aimTilt * 0.12),
        bladeScale * appearScale,
      );

      mats.bladeMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      mats.bladeMat.uniforms.uSecondaryColor.value.set(theme.secondaryHex);
      mats.bladeMat.uniforms.uCoreColor.value.set(theme.coreHex);
      mats.bladeMat.uniforms.uTime.value = vfxAnimTime;
      mats.bladeMat.uniforms.uOpacity.value = opacity;
      mats.bladeMat.uniforms.uAimSurge.value = aimTilt;

      mats.spineMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      mats.spineMat.uniforms.uCoreColor.value.set(theme.coreHex);
      mats.spineMat.uniforms.uTime.value = vfxAnimTime;
      mats.spineMat.uniforms.uOpacity.value = opacity;
      mats.spineMat.uniforms.uAimSurge.value = aimTilt;

      mats.guardMat.color.set(theme.lightHex);
      mats.guardMat.opacity = clamp01(opacity * (0.72 + aimTilt * 0.25));
    }
  }, [rawFrame, window, casterPos, casterRotY, vfxAnimTime, slotMats]);

  return (
    <group ref={rootRef} name="v3_floating_sword_array" visible={false}>
      {slotMats.map((mats, i) => (
        <group
          key={i}
          ref={(el: THREE.Group | null) => {
            swordRefs.current[i] = el;
          }}
          visible={false}
        >
          <mesh
            geometry={sharedGeos.bladeGeo}
            material={mats.bladeMat}
            renderOrder={19}
            frustumCulled={false}
          />
          <mesh
            geometry={sharedGeos.spineGeo}
            material={mats.spineMat}
            renderOrder={20}
            frustumCulled={false}
          />
          <mesh
            geometry={sharedGeos.guardGeo}
            material={mats.guardMat}
            renderOrder={19}
            frustumCulled={false}
          />
          <mesh
            geometry={sharedGeos.gripGeo}
            material={mats.guardMat}
            renderOrder={18}
            frustumCulled={false}
          />
          <mesh
            geometry={sharedGeos.pommelGeo}
            material={mats.guardMat}
            renderOrder={18}
            frustumCulled={false}
          />
        </group>
      ))}
    </group>
  );
};
