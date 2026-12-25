import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {ActiveVfxWindow, CombatActorFrameState} from '../types';
import {
  clamp01,
  getElementTheme,
  hashString,
  mulberry32,
  smoothstep01,
} from './ElementalThemes';

export interface WindupLightningProps {
  activeVfx: ActiveVfxWindow[];
  actorStates: Record<string, CombatActorFrameState>;
  vfxAnimTime: number;
  rawFrame: number;
}

type BoltMode = 'fist_wrap' | 'blade_arc' | 'sky_pillar';

const MAX_SLOTS = 6;
const MAX_RIBBONS_PER_SLOT = 14;
const SEGMENTS_PER_RIBBON = 10;
// 2 orthogonal crossed strips per segment => visible thickness from every angle & floor reflection
const STRIPS_PER_SEG = 2;
const VERTS_PER_SEG = STRIPS_PER_SEG * 4;
const INDICES_PER_SEG = STRIPS_PER_SEG * 6;
const TOTAL_VERTS_PER_SLOT = MAX_RIBBONS_PER_SLOT * SEGMENTS_PER_RIBBON * VERTS_PER_SEG;
const TOTAL_INDICES_PER_SLOT = MAX_RIBBONS_PER_SLOT * SEGMENTS_PER_RIBBON * INDICES_PER_SEG;

const BOLT_VERT = /* glsl */ `
  attribute float aCoreMask;
  varying vec2 vUv;
  varying float vCoreMask;
  void main() {
    vUv = uv;
    vCoreMask = aCoreMask;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BOLT_FRAG = /* glsl */ `
  uniform vec3 uCoreColor;
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform float uOpacity;
  uniform float uLayerMode;
  uniform float uPulse;
  varying vec2 vUv;
  varying float vCoreMask;

  void main() {
    float across = abs(vUv.x - 0.5) * 2.0;
    float edgeFade = pow(max(0.0, 1.0 - across), uLayerMode > 0.5 ? 2.6 : 1.75);
    float tipFade = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
    float branchFade = mix(0.68, 1.0, vCoreMask);

    vec3 outerCol = mix(uSecondaryColor, uPrimaryColor, pow(max(0.0, 1.0 - across), 0.9));
    vec3 coreCol = mix(uPrimaryColor, uCoreColor, pow(max(0.0, 1.0 - across), 0.65));
    vec3 col = mix(outerCol, coreCol, uLayerMode);

    float intensity = (uLayerMode > 0.5 ? 2.15 : 1.15) * (0.85 + 0.3 * uPulse);
    float alpha = clamp(edgeFade * tipFade * branchFade * uOpacity * (uLayerMode > 0.5 ? 0.96 : 0.62), 0.0, 1.0);

    gl_FragColor = vec4(col * intensity, alpha);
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
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uOpacity;
  uniform float uProgress;
  varying vec2 vUv;

  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float radius = 0.20 + uProgress * 0.62;
    float band = smoothstep(radius + 0.14, radius, r) * smoothstep(radius - 0.24, radius - 0.02, r);
    float hot = smoothstep(radius + 0.04, radius, r) * smoothstep(radius - 0.06, radius - 0.01, r);
    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(hot, 0.0, 1.0));
    float alpha = clamp((band * 0.68 + hot * 0.45) * uOpacity, 0.0, 0.95);
    gl_FragColor = vec4(col * 1.65, alpha);
  }
`;

interface BoltSlot {
  coreGeo: THREE.BufferGeometry;
  outerGeo: THREE.BufferGeometry;
  corePos: Float32Array;
  outerPos: Float32Array;
  coreAttr: THREE.BufferAttribute;
  outerAttr: THREE.BufferAttribute;
  coreMat: THREE.ShaderMaterial;
  outerMat: THREE.ShaderMaterial;
  ringMat: THREE.ShaderMaterial;
}

function buildStaticIndices(): Uint16Array {
  const indices = new Uint16Array(TOTAL_INDICES_PER_SLOT);
  let iPtr = 0;
  let vBase = 0;
  const totalSegs = MAX_RIBBONS_PER_SLOT * SEGMENTS_PER_RIBBON;
  for (let s = 0; s < totalSegs; s++) {
    for (let p = 0; p < STRIPS_PER_SEG; p++) {
      indices[iPtr++] = vBase;
      indices[iPtr++] = vBase + 1;
      indices[iPtr++] = vBase + 2;
      indices[iPtr++] = vBase + 1;
      indices[iPtr++] = vBase + 3;
      indices[iPtr++] = vBase + 2;
      vBase += 4;
    }
  }
  return indices;
}

function createSlotGeometry(indices: Uint16Array): {
  geo: THREE.BufferGeometry;
  pos: Float32Array;
  posAttr: THREE.BufferAttribute;
  coreMaskAttr: THREE.BufferAttribute;
} {
  const pos = new Float32Array(TOTAL_VERTS_PER_SLOT * 3);
  const uv = new Float32Array(TOTAL_VERTS_PER_SLOT * 2);
  const coreMask = new Float32Array(TOTAL_VERTS_PER_SLOT);

  let uPtr = 0;
  let mPtr = 0;
  for (let r = 0; r < MAX_RIBBONS_PER_SLOT; r++) {
    for (let seg = 0; seg < SEGMENTS_PER_RIBBON; seg++) {
      const v0 = seg / SEGMENTS_PER_RIBBON;
      const v1 = (seg + 1) / SEGMENTS_PER_RIBBON;
      for (let p = 0; p < STRIPS_PER_SEG; p++) {
        uv[uPtr++] = 0;
        uv[uPtr++] = v0;
        uv[uPtr++] = 1;
        uv[uPtr++] = v0;
        uv[uPtr++] = 0;
        uv[uPtr++] = v1;
        uv[uPtr++] = 1;
        uv[uPtr++] = v1;
        for (let k = 0; k < 4; k++) coreMask[mPtr++] = 1;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const coreMaskAttr = new THREE.BufferAttribute(coreMask, 1);
  coreMaskAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aCoreMask', coreMaskAttr);
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 32);
  return {geo, pos, posAttr, coreMaskAttr};
}

function resolveBoltMode(vfx: ActiveVfxWindow): BoltMode {
  if (
    vfx.move === 'aura_unleash' ||
    vfx.move === 'ground_slam' ||
    vfx.move === 'beam_cast' ||
    vfx.intensity >= 0.92
  ) {
    return 'sky_pillar';
  }
  if (
    vfx.move === 'sword_m1_4hit' ||
    vfx.move === 'sword_draw_slash' ||
    vfx.move === 'judgment_cut' ||
    vfx.move === 'vortex_slash_360' ||
    vfx.move === 'parry_counter'
  ) {
    return 'blade_arc';
  }
  return 'fist_wrap';
}

interface RibbonWriterState {
  segCursor: number;
  vCursor: number;
  mCursor: number;
  tmpDir: THREE.Vector3;
  tmpSideA: THREE.Vector3;
  tmpSideB: THREE.Vector3;
  tmpUp: THREE.Vector3;
  tmpAlt: THREE.Vector3;
}

function writeCrossedRibbon(
  pts: THREE.Vector3[],
  widthBase: number,
  widthOuterScale: number,
  maskVal: number,
  corePos: Float32Array,
  outerPos: Float32Array,
  coreMask: Float32Array,
  outerMask: Float32Array,
  ws: RibbonWriterState,
): void {
  const segCount = Math.min(SEGMENTS_PER_RIBBON, pts.length - 1);
  for (let s = 0; s < SEGMENTS_PER_RIBBON; s++) {
    if (ws.segCursor >= MAX_RIBBONS_PER_SLOT * SEGMENTS_PER_RIBBON) return;
    if (s >= segCount) {
      // Degenerate zero-area quad for unused segments in this ribbon slot
      for (let k = 0; k < VERTS_PER_SEG; k++) {
        const idx3 = ws.vCursor * 3;
        corePos[idx3] = 0;
        corePos[idx3 + 1] = -999;
        corePos[idx3 + 2] = 0;
        outerPos[idx3] = 0;
        outerPos[idx3 + 1] = -999;
        outerPos[idx3 + 2] = 0;
        coreMask[ws.mCursor] = 0;
        outerMask[ws.mCursor] = 0;
        ws.vCursor++;
        ws.mCursor++;
      }
      ws.segCursor++;
      continue;
    }

    const p0 = pts[s];
    const p1 = pts[s + 1];
    const t0 = s / segCount;
    const t1 = (s + 1) / segCount;
    const taper0 = 0.25 + 0.75 * Math.sin(clamp01(t0) * Math.PI * 0.85 + 0.15);
    const taper1 = 0.25 + 0.75 * Math.sin(clamp01(t1) * Math.PI * 0.85 + 0.15);
    const hw0C = widthBase * taper0;
    const hw1C = widthBase * taper1;
    const hw0O = hw0C * widthOuterScale;
    const hw1O = hw1C * widthOuterScale;

    ws.tmpDir.subVectors(p1, p0);
    if (ws.tmpDir.lengthSq() < 1e-6) {
      ws.tmpDir.set(0, 1, 0);
    } else {
      ws.tmpDir.normalize();
    }
    const refUp = Math.abs(ws.tmpDir.y) > 0.9 ? ws.tmpAlt : ws.tmpUp;
    ws.tmpSideA.crossVectors(ws.tmpDir, refUp).normalize();
    ws.tmpSideB.crossVectors(ws.tmpDir, ws.tmpSideA).normalize();

    const sides = [ws.tmpSideA, ws.tmpSideB];
    for (let p = 0; p < 2; p++) {
      const side = sides[p];
      const sx = side.x;
      const sy = side.y;
      const sz = side.z;
      const i0 = ws.vCursor * 3;
      const i1 = i0 + 3;
      const i2 = i0 + 6;
      const i3 = i0 + 9;

      corePos[i0] = p0.x - sx * hw0C;
      corePos[i0 + 1] = p0.y - sy * hw0C;
      corePos[i0 + 2] = p0.z - sz * hw0C;
      corePos[i1] = p0.x + sx * hw0C;
      corePos[i1 + 1] = p0.y + sy * hw0C;
      corePos[i1 + 2] = p0.z + sz * hw0C;
      corePos[i2] = p1.x - sx * hw1C;
      corePos[i2 + 1] = p1.y - sy * hw1C;
      corePos[i2 + 2] = p1.z - sz * hw1C;
      corePos[i3] = p1.x + sx * hw1C;
      corePos[i3 + 1] = p1.y + sy * hw1C;
      corePos[i3 + 2] = p1.z + sz * hw1C;

      outerPos[i0] = p0.x - sx * hw0O;
      outerPos[i0 + 1] = p0.y - sy * hw0O;
      outerPos[i0 + 2] = p0.z - sz * hw0O;
      outerPos[i1] = p0.x + sx * hw0O;
      outerPos[i1 + 1] = p0.y + sy * hw0O;
      outerPos[i1 + 2] = p0.z + sz * hw0O;
      outerPos[i2] = p1.x - sx * hw1O;
      outerPos[i2 + 1] = p1.y - sy * hw1O;
      outerPos[i2 + 2] = p1.z - sz * hw1O;
      outerPos[i3] = p1.x + sx * hw1O;
      outerPos[i3 + 1] = p1.y + sy * hw1O;
      outerPos[i3 + 2] = p1.z + sz * hw1O;

      coreMask[ws.mCursor] = maskVal;
      coreMask[ws.mCursor + 1] = maskVal;
      coreMask[ws.mCursor + 2] = maskVal;
      coreMask[ws.mCursor + 3] = maskVal;
      outerMask[ws.mCursor] = maskVal;
      outerMask[ws.mCursor + 1] = maskVal;
      outerMask[ws.mCursor + 2] = maskVal;
      outerMask[ws.mCursor + 3] = maskVal;

      ws.vCursor += 4;
      ws.mCursor += 4;
    }
    ws.segCursor++;
  }
}

function collapseRemaining(
  corePos: Float32Array,
  outerPos: Float32Array,
  coreMask: Float32Array,
  outerMask: Float32Array,
  ws: RibbonWriterState,
): void {
  const totalSegs = MAX_RIBBONS_PER_SLOT * SEGMENTS_PER_RIBBON;
  while (ws.segCursor < totalSegs) {
    for (let k = 0; k < VERTS_PER_SEG; k++) {
      const idx3 = ws.vCursor * 3;
      corePos[idx3] = 0;
      corePos[idx3 + 1] = -999;
      corePos[idx3 + 2] = 0;
      outerPos[idx3] = 0;
      outerPos[idx3 + 1] = -999;
      outerPos[idx3 + 2] = 0;
      coreMask[ws.mCursor] = 0;
      outerMask[ws.mCursor] = 0;
      ws.vCursor++;
      ws.mCursor++;
    }
    ws.segCursor++;
  }
}

function fillJaggedSegment(
  outPts: THREE.Vector3[],
  start: THREE.Vector3,
  end: THREE.Vector3,
  jitterAmp: number,
  rng: () => number,
): void {
  const dir = new THREE.Vector3().subVectors(end, start);
  const len = Math.max(0.05, dir.length());
  dir.divideScalar(len);
  const ref = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const sideA = new THREE.Vector3().crossVectors(dir, ref).normalize();
  const sideB = new THREE.Vector3().crossVectors(dir, sideA).normalize();

  for (let i = 0; i <= SEGMENTS_PER_RIBBON; i++) {
    const t = i / SEGMENTS_PER_RIBBON;
    const p = outPts[i];
    p.lerpVectors(start, end, t);
    if (i > 0 && i < SEGMENTS_PER_RIBBON) {
      const env = Math.sin(t * Math.PI);
      const jA = (rng() * 2 - 1) * jitterAmp * env;
      const jB = (rng() * 2 - 1) * jitterAmp * env;
      p.addScaledVector(sideA, jA);
      p.addScaledVector(sideB, jB);
    }
  }
}

function buildBranchFromAnchor(
  outPts: THREE.Vector3[],
  anchor: THREE.Vector3,
  baseDir: THREE.Vector3,
  branchLen: number,
  jitterAmp: number,
  rng: () => number,
): void {
  outPts[0].copy(anchor);
  const cur = outPts[0].clone();
  const stepDir = baseDir.clone().normalize();
  const stepLen = branchLen / 5;
  for (let i = 1; i <= 5; i++) {
    stepDir.x += (rng() - 0.5) * 1.1;
    stepDir.y += (rng() - 0.5) * 0.9;
    stepDir.z += (rng() - 0.5) * 1.1;
    stepDir.normalize();
    cur.addScaledVector(stepDir, stepLen);
    outPts[i].copy(cur);
    if (i < 5) {
      outPts[i].x += (rng() - 0.5) * jitterAmp;
      outPts[i].z += (rng() - 0.5) * jitterAmp;
    }
  }
}

/**
 * Procedural jagged double-shell anime lightning bolts re-jittered deterministically
 * every frame with forked micro-branches. Supports fist_wrap, blade_arc, and sky_pillar.
 */
export const WindupLightning: React.FC<WindupLightningProps> = ({
  activeVfx,
  actorStates,
  vfxAnimTime,
  rawFrame,
}) => {
  const groupRefs = useRef<Array<THREE.Group | null>>([]);
  const ringRefs = useRef<Array<THREE.Mesh | null>>([]);
  const slotsRef = useRef<BoltSlot[] | null>(null);

  const staticIndices = useMemo(() => buildStaticIndices(), []);
  const slots = useMemo<BoltSlot[]>(() => {
    return Array.from({length: MAX_SLOTS}, () => {
      const core = createSlotGeometry(staticIndices);
      const outer = createSlotGeometry(staticIndices);
      const coreMat = new THREE.ShaderMaterial({
        vertexShader: BOLT_VERT,
        fragmentShader: BOLT_FRAG,
        uniforms: {
          uCoreColor: {value: new THREE.Color('#e8fbff')},
          uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
          uSecondaryColor: {value: new THREE.Color('#0b75ff')},
          uOpacity: {value: 0},
          uLayerMode: {value: 1},
          uPulse: {value: 1},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const outerMat = new THREE.ShaderMaterial({
        vertexShader: BOLT_VERT,
        fragmentShader: BOLT_FRAG,
        uniforms: {
          uCoreColor: {value: new THREE.Color('#e8fbff')},
          uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
          uSecondaryColor: {value: new THREE.Color('#0b75ff')},
          uOpacity: {value: 0},
          uLayerMode: {value: 0},
          uPulse: {value: 1},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const ringMat = new THREE.ShaderMaterial({
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
          uCoreColor: {value: new THREE.Color('#e8fbff')},
          uOpacity: {value: 0},
          uProgress: {value: 0.2},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      return {
        coreGeo: core.geo,
        outerGeo: outer.geo,
        corePos: core.pos,
        outerPos: outer.pos,
        coreAttr: core.posAttr,
        outerAttr: outer.posAttr,
        coreMat,
        outerMat,
        ringMat,
      };
    });
  }, [staticIndices]);

  const sharedRingGeo = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  slotsRef.current = slots;

  useEffect(() => {
    return () => {
      sharedRingGeo.dispose();
      for (const s of slots) {
        s.coreGeo.dispose();
        s.outerGeo.dispose();
        s.coreMat.dispose();
        s.outerMat.dispose();
        s.ringMat.dispose();
      }
    };
  }, [slots, sharedRingGeo]);

  // Scratch vectors reused synchronously across slots
  const scratch = useMemo(
    () => ({
      mainPts: Array.from({length: SEGMENTS_PER_RIBBON + 1}, () => new THREE.Vector3()),
      branchPts: Array.from({length: 6}, () => new THREE.Vector3()),
      start: new THREE.Vector3(),
      end: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      ws: {
        segCursor: 0,
        vCursor: 0,
        mCursor: 0,
        tmpDir: new THREE.Vector3(),
        tmpSideA: new THREE.Vector3(),
        tmpSideB: new THREE.Vector3(),
        tmpUp: new THREE.Vector3(0, 1, 0),
        tmpAlt: new THREE.Vector3(1, 0, 0),
      } as RibbonWriterState,
    }),
    [],
  );

  const lightningWindows = activeVfx.filter((v) => v.cue === 'windup_lightning');

  useLayoutEffect(() => {
    const activeSlots = slotsRef.current;
    if (!activeSlots) return;

    for (let slotIdx = 0; slotIdx < MAX_SLOTS; slotIdx++) {
      const grp = groupRefs.current[slotIdx];
      const ring = ringRefs.current[slotIdx];
      const slot = activeSlots[slotIdx];
      if (!grp || !slot) continue;

      if (slotIdx >= lightningWindows.length) {
        grp.visible = false;
        if (ring) ring.visible = false;
        continue;
      }

      const vfx = lightningWindows[slotIdx];
      const theme = getElementTheme(vfx.element);
      const secondaryTheme = vfx.secondaryElement
        ? getElementTheme(vfx.secondaryElement)
        : theme;
      const mode = resolveBoltMode(vfx);
      const attacker = actorStates[vfx.attackerId];
      const rotY = attacker ? attacker.rotationY : 0;
      const fwdX = Math.sin(rotY);
      const fwdZ = Math.cos(rotY);
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);

      const baseX = attacker ? attacker.position[0] : vfx.origin[0];
      const baseY = attacker ? attacker.position[1] : vfx.origin[1];
      const baseZ = attacker ? attacker.position[2] : vfx.origin[2];

      // Crisp anime crackling: re-jitter cleanly every frame using deterministic hash
      const jitterTick = Math.floor(rawFrame);
      const seed = (hashString(vfx.beatId) ^ Math.imul(jitterTick + 17, 2654435761) ^ (slotIdx * 997)) >>> 0;
      const rng = mulberry32(seed);

      const fadeIn = smoothstep01(0.0, 0.08, vfx.progress);
      const fadeOut = 1 - smoothstep01(0.84, 1.0, vfx.progress);
      const flicker = 0.78 + 0.22 * Math.sin(vfxAnimTime * 48 + slotIdx * 2.1);
      const opacity = clamp01(fadeIn * fadeOut * (0.65 + 0.35 * vfx.intensity) * flicker);

      const coreMaskAttr = slot.coreGeo.getAttribute('aCoreMask') as THREE.BufferAttribute;
      const outerMaskAttr = slot.outerGeo.getAttribute('aCoreMask') as THREE.BufferAttribute;
      const coreMask = coreMaskAttr.array as Float32Array;
      const outerMask = outerMaskAttr.array as Float32Array;

      const ws = scratch.ws;
      ws.segCursor = 0;
      ws.vCursor = 0;
      ws.mCursor = 0;

      if (mode === 'fist_wrap') {
        const punchExtend = 0.52 + 0.38 * Math.sin(vfx.progress * Math.PI);
        const fistX = baseX + fwdX * punchExtend + rightX * 0.28;
        const fistY = baseY + 1.38 + (vfx.move === 'uppercut_launch' ? vfx.progress * 0.65 : 0);
        const fistZ = baseZ + fwdZ * punchExtend + rightZ * 0.28;

        // 4 helical tight wrist/knuckle wrapping arcs
        for (let b = 0; b < 4; b++) {
          const baseAngle = rng() * Math.PI * 2 + b * (Math.PI * 0.5);
          for (let i = 0; i <= SEGMENTS_PER_RIBBON; i++) {
            const t = i / SEGMENTS_PER_RIBBON;
            const ang = baseAngle + t * Math.PI * 2.35 + vfxAnimTime * 11 * (b % 2 === 0 ? 1 : -1);
            const rad = 0.20 + (b % 2) * 0.14 + (rng() - 0.5) * 0.11;
            scratch.mainPts[i].set(
              fistX + Math.cos(ang) * rad + (rng() - 0.5) * 0.08,
              fistY + (t - 0.5) * 0.56 + (rng() - 0.5) * 0.08,
              fistZ + Math.sin(ang) * rad + (rng() - 0.5) * 0.08,
            );
          }
          writeCrossedRibbon(
            scratch.mainPts,
            0.022,
            2.9,
            1.0,
            slot.corePos,
            slot.outerPos,
            coreMask,
            outerMask,
            ws,
          );
        }

        // 6 short crackling radial sparks jumping off knuckles
        for (let k = 0; k < 6; k++) {
          const phi = rng() * Math.PI * 2;
          const elev = (rng() - 0.35) * Math.PI * 0.6;
          scratch.start.set(
            fistX + Math.cos(phi) * 0.18,
            fistY + (rng() - 0.5) * 0.22,
            fistZ + Math.sin(phi) * 0.18,
          );
          scratch.dir.set(
            Math.cos(phi) * Math.cos(elev),
            Math.sin(elev),
            Math.sin(phi) * Math.cos(elev),
          );
          buildBranchFromAnchor(
            scratch.branchPts,
            scratch.start,
            scratch.dir,
            0.35 + rng() * 0.42,
            0.06,
            rng,
          );
          writeCrossedRibbon(
            scratch.branchPts.slice(0, 6),
            0.013,
            2.7,
            0.82,
            slot.corePos,
            slot.outerPos,
            coreMask,
            outerMask,
            ws,
          );
        }

        if (ring) {
          ring.visible = opacity > 0.04;
          ring.position.set(fistX, fistY, fistZ);
          ring.rotation.set(0, rotY, 0);
          const rScale = 0.85 + Math.sin(vfx.progress * Math.PI) * 0.55;
          ring.scale.set(rScale, rScale, 1);
        }
      } else if (mode === 'blade_arc') {
        const sweepAngle = (vfx.progress - 0.5) * 1.45;
        const hiltX = baseX + fwdX * 0.45 + rightX * 0.36;
        const hiltY = baseY + 1.24 + Math.sin(vfx.progress * Math.PI) * 0.18;
        const hiltZ = baseZ + fwdZ * 0.45 + rightZ * 0.36;
        const tipX = hiltX + fwdX * Math.cos(sweepAngle) * 1.65 - rightX * Math.sin(sweepAngle) * 0.95;
        const tipY = hiltY + 0.32 + Math.cos(vfx.progress * Math.PI) * 0.45;
        const tipZ = hiltZ + fwdZ * Math.cos(sweepAngle) * 1.65 - rightZ * Math.sin(sweepAngle) * 0.95;

        // 4 crackling arcs hugging sword blade length
        for (let b = 0; b < 4; b++) {
          scratch.start.set(
            hiltX + (rng() - 0.5) * 0.1,
            hiltY + (rng() - 0.5) * 0.1,
            hiltZ + (rng() - 0.5) * 0.1,
          );
          scratch.end.set(
            tipX + (rng() - 0.5) * 0.18,
            tipY + (rng() - 0.5) * 0.18,
            tipZ + (rng() - 0.5) * 0.18,
          );
          fillJaggedSegment(
            scratch.mainPts,
            scratch.start,
            scratch.end,
            0.16 + b * 0.05,
            rng,
          );
          writeCrossedRibbon(
            scratch.mainPts,
            b === 0 ? 0.032 : 0.02,
            2.95,
            b === 0 ? 1.0 : 0.85,
            slot.corePos,
            slot.outerPos,
            coreMask,
            outerMask,
            ws,
          );
        }

        // 6 forked micro-arcs discharging along blade body
        for (let k = 0; k < 6; k++) {
          const along = 0.15 + rng() * 0.8;
          scratch.start.set(
            hiltX + (tipX - hiltX) * along,
            hiltY + (tipY - hiltY) * along,
            hiltZ + (tipZ - hiltZ) * along,
          );
          scratch.dir.set(rng() - 0.5, rng() - 0.25, rng() - 0.5);
          buildBranchFromAnchor(
            scratch.branchPts,
            scratch.start,
            scratch.dir,
            0.35 + rng() * 0.55,
            0.09,
            rng,
          );
          writeCrossedRibbon(
            scratch.branchPts.slice(0, 6),
            0.015,
            2.8,
            0.78,
            slot.corePos,
            slot.outerPos,
            coreMask,
            outerMask,
            ws,
          );
        }

        if (ring) {
          ring.visible = false;
        }
      } else {
        // sky_pillar: towering vertical lightning strike onto origin/target
        const strikeX = vfx.move === 'ground_slam' ? vfx.target[0] : vfx.origin[0];
        const strikeZ = vfx.move === 'ground_slam' ? vfx.target[2] : vfx.origin[2];
        const impactY = 0.08;
        const skyTopY = 22.0;

        // 4 massive staggered vertical main bolts
        for (let b = 0; b < 4; b++) {
          const spreadTop = b === 0 ? 0.35 : 1.35;
          scratch.start.set(
            strikeX + (rng() - 0.5) * spreadTop,
            skyTopY,
            strikeZ + (rng() - 0.5) * spreadTop,
          );
          scratch.end.set(
            strikeX + (rng() - 0.5) * (b === 0 ? 0.12 : 0.72),
            impactY,
            strikeZ + (rng() - 0.5) * (b === 0 ? 0.12 : 0.72),
          );
          fillJaggedSegment(
            scratch.mainPts,
            scratch.start,
            scratch.end,
            b === 0 ? 0.65 : 1.05,
            rng,
          );
          writeCrossedRibbon(
            scratch.mainPts,
            b === 0 ? 0.145 : 0.072,
            2.85,
            b === 0 ? 1.0 : 0.88,
            slot.corePos,
            slot.outerPos,
            coreMask,
            outerMask,
            ws,
          );
        }

        // 6 atmospheric downward forks branching off the pillar
        for (let k = 0; k < 6; k++) {
          const h = 2.8 + rng() * 14.5;
          scratch.start.set(
            strikeX + (rng() - 0.5) * 0.55,
            h,
            strikeZ + (rng() - 0.5) * 0.55,
          );
          const phi = rng() * Math.PI * 2;
          scratch.dir.set(Math.cos(phi) * 0.9, -0.55 - rng() * 0.4, Math.sin(phi) * 0.9);
          buildBranchFromAnchor(
            scratch.branchPts,
            scratch.start,
            scratch.dir,
            2.6 + rng() * 3.8,
            0.22,
            rng,
          );
          writeCrossedRibbon(
            scratch.branchPts.slice(0, 6),
            0.036,
            2.7,
            0.76,
            slot.corePos,
            slot.outerPos,
            coreMask,
            outerMask,
            ws,
          );
        }

        // 4 skittering wet-floor arcs radiating across the ground plane
        for (let g = 0; g < 4; g++) {
          const phi = (g / 4) * Math.PI * 2 + rng() * 0.9;
          scratch.start.set(strikeX, 0.16, strikeZ);
          scratch.dir.set(Math.cos(phi), 0.06, Math.sin(phi));
          buildBranchFromAnchor(
            scratch.branchPts,
            scratch.start,
            scratch.dir,
            2.4 + rng() * 2.2,
            0.16,
            rng,
          );
          for (let i = 0; i <= 5; i++) {
            scratch.branchPts[i].y = Math.max(0.08, scratch.branchPts[i].y);
          }
          writeCrossedRibbon(
            scratch.branchPts.slice(0, 6),
            0.038,
            2.9,
            0.9,
            slot.corePos,
            slot.outerPos,
            coreMask,
            outerMask,
            ws,
          );
        }

        if (ring) {
          ring.visible = opacity > 0.03;
          ring.position.set(strikeX, 0.08, strikeZ);
          ring.rotation.set(-Math.PI / 2, 0, 0);
          const ringScale = 3.2 + vfx.progress * 9.5;
          ring.scale.set(ringScale, ringScale, 1);
        }
      }

      collapseRemaining(slot.corePos, slot.outerPos, coreMask, outerMask, ws);
      slot.coreAttr.needsUpdate = true;
      slot.outerAttr.needsUpdate = true;
      coreMaskAttr.needsUpdate = true;
      outerMaskAttr.needsUpdate = true;

      slot.coreMat.uniforms.uCoreColor.value.set(theme.coreHex);
      slot.coreMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      slot.coreMat.uniforms.uSecondaryColor.value.set(secondaryTheme.secondaryHex);
      slot.coreMat.uniforms.uOpacity.value = opacity;
      slot.coreMat.uniforms.uPulse.value = flicker;

      slot.outerMat.uniforms.uCoreColor.value.set(theme.coreHex);
      slot.outerMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      slot.outerMat.uniforms.uSecondaryColor.value.set(secondaryTheme.secondaryHex);
      slot.outerMat.uniforms.uOpacity.value = opacity;
      slot.outerMat.uniforms.uPulse.value = flicker;

      slot.ringMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      slot.ringMat.uniforms.uCoreColor.value.set(theme.coreHex);
      slot.ringMat.uniforms.uOpacity.value = opacity * 0.9;
      slot.ringMat.uniforms.uProgress.value = vfx.progress;

      grp.visible = opacity > 0.02;
    }
  });

  return (
    <group name="windup_lightning_pool">
      {slots.map((slot, idx) => (
        <group key={idx}>
          <group
            ref={(el) => {
              groupRefs.current[idx] = el;
            }}
            visible={false}
          >
            <mesh geometry={slot.outerGeo} material={slot.outerMat} frustumCulled={false} renderOrder={24} />
            <mesh geometry={slot.coreGeo} material={slot.coreMat} frustumCulled={false} renderOrder={25} />
          </group>
          <mesh
            ref={(el) => {
              ringRefs.current[idx] = el;
            }}
            geometry={sharedRingGeo}
            material={slot.ringMat}
            visible={false}
            renderOrder={20}
          />
        </group>
      ))}
    </group>
  );
};
