import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import {AbsoluteFill} from 'remotion';
import * as THREE from 'three';
import {ActiveVfxWindow, Vec3Tuple} from '../types';
import {clamp01, getElementTheme, hashString, mulberry32} from './ElementalThemes';

const MAX_JC_POOL = 2;
const SLICES_PER_JC = 12;
const SHARDS_PER_JC = 24;

const JC_SLICE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const JC_SLICE_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uOpacity;
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  varying vec2 vUv;

  void main() {
    float u = vUv.x;
    float v = vUv.y;

    // Razor diamond profile: pinpoint zero-width tips at u=0,1 and ultra-thin center beam
    float lenMask = smoothstep(0.0, 0.14, u) * smoothstep(1.0, 0.86, u);
    float widthTap = sin(u * 3.14159265);
    float distV = abs(v - 0.5) * 2.0;
    float halfThick = max(0.04, widthTap * (0.48 - uProgress * 0.28));

    float core = 1.0 - smoothstep(0.0, halfThick * 0.34, distV);
    float glow = 1.0 - smoothstep(0.0, halfThick, distV);

    // Quick slash draw-in across first 28% then taut shatter fade
    float sweepIn = 1.0 - smoothstep(min(1.1, uProgress * 3.8), min(1.2, uProgress * 3.8 + 0.15), u);
    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(core * 0.92, 0.0, 1.0));
    float alpha = clamp((glow * 0.72 + core * 0.98) * lenMask * sweepIn * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(col * (1.2 + core * 0.95), alpha);
  }
`;

const JC_RING_FRAG = /* glsl */ `
  uniform float uProgress;
  uniform float uOpacity;
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  varying vec2 vUv;

  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float target = 0.22 + uProgress * 0.72;
    float band = exp(-pow(max(0.0, (r - target) / 0.042), 2.0) * 5.2);
    float hot = exp(-pow(max(0.0, (r - target) / 0.016), 2.0) * 6.0);
    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(hot * 0.9, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.4, clamp(band * uOpacity, 0.0, 1.0));
  }
`;

interface SliceSpec {
  pos: Vec3Tuple;
  rot: Vec3Tuple;
  len: number;
  width: number;
  delay: number;
}

interface ShardSpec {
  dir: Vec3Tuple;
  speed: number;
  delay: number;
  size: number;
}

function generateSliceSpecs(seed: number): SliceSpec[] {
  const rng = mulberry32(seed);
  const out: SliceSpec[] = [];
  for (let i = 0; i < SLICES_PER_JC; i++) {
    const phi = rng() * Math.PI * 2;
    const elev = (rng() - 0.5) * 1.2;
    const offsetR = 0.08 + rng() * 0.62;
    out.push({
      pos: [
        Math.cos(phi) * Math.cos(elev) * offsetR,
        Math.sin(elev) * offsetR * 0.85,
        Math.sin(phi) * Math.cos(elev) * offsetR,
      ],
      rot: [
        (rng() - 0.5) * Math.PI,
        rng() * Math.PI,
        (rng() - 0.5) * Math.PI,
      ],
      len: 2.35 + rng() * 1.85,
      width: 0.14 + rng() * 0.16,
      delay: (i / SLICES_PER_JC) * 0.52 + rng() * 0.06,
    });
  }
  return out;
}

function generateShardSpecs(seed: number): ShardSpec[] {
  const rng = mulberry32(seed + 777);
  const out: ShardSpec[] = [];
  for (let i = 0; i < SHARDS_PER_JC; i++) {
    const theta = rng() * Math.PI * 2;
    const z = rng() * 2 - 1;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    out.push({
      dir: [r * Math.cos(theta), z * 0.85, r * Math.sin(theta)],
      speed: 1.8 + rng() * 3.1,
      delay: 0.12 + rng() * 0.52,
      size: 0.045 + rng() * 0.055,
    });
  }
  return out;
}

interface JcSlot {
  sliceMats: THREE.ShaderMaterial[];
  ringMat: THREE.ShaderMaterial;
  shardMat: THREE.MeshBasicMaterial;
}

const _shardZ = new THREE.Vector3(0, 0, 1);
const _shardDir = new THREE.Vector3();
const _shardPos = new THREE.Vector3();
const _shardQuat = new THREE.Quaternion();
const _shardScale = new THREE.Vector3();
const _shardMat = new THREE.Matrix4();

const JudgmentCutSlot: React.FC<{
  vfx: ActiveVfxWindow | undefined;
  slot: JcSlot;
  sliceGeo: THREE.BufferGeometry;
  ringGeo: THREE.BufferGeometry;
  shardGeo: THREE.BufferGeometry;
  vfxAnimTime: number;
}> = ({vfx, slot, sliceGeo, ringGeo, shardGeo, vfxAnimTime}) => {
  const shardMeshRef = useRef<THREE.InstancedMesh>(null);
  const seed = vfx ? hashString(vfx.beatId) : 1;

  const slices = useMemo(() => generateSliceSpecs(seed), [seed]);
  const shards = useMemo(() => generateShardSpecs(seed), [seed]);

  useLayoutEffect(() => {
    const mesh = shardMeshRef.current;
    if (!mesh || !vfx) return;
    const p = clamp01(vfx.progress);
    for (let i = 0; i < SHARDS_PER_JC; i++) {
      const sh = shards[i];
      const sp = clamp01((p - sh.delay) / 0.36);
      if (sp <= 0.01 || sp >= 0.99) {
        _shardScale.set(0, 0, 0);
        _shardMat.compose(_shardPos.set(0, 0, 0), _shardQuat.identity(), _shardScale);
        mesh.setMatrixAt(i, _shardMat);
        continue;
      }
      const dist = 0.25 + sp * sh.speed * 0.68;
      _shardDir.set(sh.dir[0], sh.dir[1], sh.dir[2]).normalize();
      _shardPos.copy(_shardDir).multiplyScalar(dist);
      _shardQuat.setFromUnitVectors(_shardZ, _shardDir);
      const fade = Math.sin(sp * Math.PI);
      _shardScale.set(sh.size * 0.45 * fade, sh.size * 0.45 * fade, sh.size * (3.2 + sp * 3.8));
      _shardMat.compose(_shardPos, _shardQuat, _shardScale);
      mesh.setMatrixAt(i, _shardMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [vfx, shards]);

  const theme = getElementTheme(vfx?.element);
  const p = vfx ? clamp01(vfx.progress) : 0;
  const ringP = vfx ? clamp01((p - 0.16) / 0.78) : 0;
  const ringFade = Math.sin(ringP * Math.PI);
  const intensity = vfx?.intensity ?? 0;

  slot.ringMat.uniforms.uProgress.value = ringP;
  slot.ringMat.uniforms.uOpacity.value = clamp01(ringFade * 0.85 * intensity);
  slot.ringMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
  slot.ringMat.uniforms.uCoreColor.value.set(theme.coreHex);

  slot.shardMat.color.set(theme.lightHex);
  slot.shardMat.opacity = clamp01(Math.sin(p * Math.PI) * 0.95 * intensity);

  const targetPos: Vec3Tuple = vfx
    ? [vfx.target[0], vfx.target[1] + 1.05, vfx.target[2]]
    : [0, 0, 0];

  return (
    <group visible={!!vfx && p > 0.01 && p < 0.99} position={targetPos}>
      {/* 12 delayed criss-crossing thin tapered slice planes shattering around target */}
      {slices.map((sl, i) => {
        const localP = vfx ? clamp01((p - sl.delay) / 0.44) : 0;
        const op = Math.sin(localP * Math.PI) * intensity;
        const mat = slot.sliceMats[i];
        mat.uniforms.uProgress.value = localP;
        mat.uniforms.uOpacity.value = clamp01(op * 1.15);
        mat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
        mat.uniforms.uCoreColor.value.set(theme.coreHex);

        return (
          <mesh
            key={i}
            visible={!!vfx && localP > 0.01 && localP < 0.99}
            geometry={sliceGeo}
            material={mat}
            position={sl.pos}
            rotation={sl.rot}
            scale={[sl.len * (0.85 + localP * 0.25), sl.width, 1]}
            renderOrder={16}
            frustumCulled={false}
          />
        );
      })}

      {/* Dual thin dimensional fracture rings */}
      <mesh
        visible={ringP > 0.01 && ringP < 0.99}
        geometry={ringGeo}
        material={slot.ringMat}
        rotation={[Math.PI * 0.42, vfxAnimTime * 0.2, 0.35]}
        scale={[3.4, 3.4, 1]}
        renderOrder={15}
        frustumCulled={false}
      />
      <mesh
        visible={ringP > 0.04 && ringP < 0.99}
        geometry={ringGeo}
        material={slot.ringMat}
        rotation={[-Math.PI * 0.28, -vfxAnimTime * 0.15, -0.62]}
        scale={[2.6, 2.6, 1]}
        renderOrder={15}
        frustumCulled={false}
      />

      {/* Micro shard spark bursts radiating from slice sphere */}
      <instancedMesh
        ref={shardMeshRef}
        args={[shardGeo, slot.shardMat, SHARDS_PER_JC]}
        frustumCulled={false}
        renderOrder={17}
      />
    </group>
  );
};

/**
 * 3D Judgment Cut dimensional shatter cage:
 * 12 delayed criss-crossing thin tapered glowing slice planes + fracture rings + micro shards.
 */
export const JudgmentCutVfx: React.FC<{
  activeVfx: ActiveVfxWindow[];
  vfxAnimTime: number;
  rawFrame: number;
  fps: number;
}> = ({activeVfx, vfxAnimTime, rawFrame: _rawFrame, fps: _fps}) => {
  const sharedGeos = useMemo(
    () => ({
      sliceGeo: new THREE.PlaneGeometry(1, 1),
      ringGeo: new THREE.PlaneGeometry(1, 1),
      shardGeo: new THREE.BoxGeometry(1, 1, 1),
    }),
    [],
  );

  const slots = useMemo<JcSlot[]>(
    () =>
      Array.from({length: MAX_JC_POOL}, () => ({
        sliceMats: Array.from({length: SLICES_PER_JC}, () =>
          new THREE.ShaderMaterial({
            vertexShader: JC_SLICE_VERT,
            fragmentShader: JC_SLICE_FRAG,
            uniforms: {
              uProgress: {value: 0},
              uOpacity: {value: 0},
              uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
              uCoreColor: {value: new THREE.Color('#e8fbff')},
            },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
          }),
        ),
        ringMat: new THREE.ShaderMaterial({
          vertexShader: JC_SLICE_VERT,
          fragmentShader: JC_RING_FRAG,
          uniforms: {
            uProgress: {value: 0},
            uOpacity: {value: 0},
            uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
            uCoreColor: {value: new THREE.Color('#e8fbff')},
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        }),
        shardMat: new THREE.MeshBasicMaterial({
          color: '#92ebff',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      })),
    [],
  );

  useEffect(() => {
    return () => {
      sharedGeos.sliceGeo.dispose();
      sharedGeos.ringGeo.dispose();
      sharedGeos.shardGeo.dispose();
      for (const s of slots) {
        for (const m of s.sliceMats) m.dispose();
        s.ringMat.dispose();
        s.shardMat.dispose();
      }
    };
  }, [sharedGeos, slots]);

  const jcWindows = activeVfx.filter((v) => v.cue === 'judgment_cut').slice(0, MAX_JC_POOL);

  return (
    <group name="judgment_cut_3d_pool">
      {slots.map((slot, i) => (
        <JudgmentCutSlot
          key={i}
          vfx={jcWindows[i]}
          slot={slot}
          sliceGeo={sharedGeos.sliceGeo}
          ringGeo={sharedGeos.ringGeo}
          shardGeo={sharedGeos.shardGeo}
          vfxAnimTime={vfxAnimTime}
        />
      ))}
    </group>
  );
};

/**
 * 2D screen-space Judgment Cut dimensional split overlay:
 * Razor-thin diagonal white-hot slash line cutting corner-to-corner with cyan bloom glow
 * and subtle micro-split offset glass band.
 */
export const JudgmentCutScreenSplit: React.FC<{
  activeVfx: ActiveVfxWindow[];
  rawFrame: number;
}> = ({activeVfx, rawFrame: _rawFrame}) => {
  const jc = activeVfx.find((v) => v.cue === 'judgment_cut');
  if (!jc) return null;

  const p = clamp01(jc.progress);
  const envelope = Math.sin(p * Math.PI);
  if (envelope <= 0.02) return null;

  const theme = getElementTheme(jc.element);
  const seed = hashString(jc.beatId);
  const flip = seed % 2 === 0;
  const angleDeg = flip ? -18.2 : 18.2;
  const drawLen = clamp01(p * 3.8);
  const lineOpacity = clamp01(envelope * 1.18 * jc.intensity);
  const splitBandOffset = (1 - Math.abs(p - 0.45) * 2.0);
  const bandHeight = Math.max(0, splitBandOffset * 18);

  const x1 = flip ? 0 : 1920;
  const y1 = flip ? 840 : 210;
  const x2 = flip ? 1920 : 0;
  const y2 = flip ? 210 : 840;
  const curX2 = x1 + (x2 - x1) * drawLen;
  const curY2 = y1 + (y2 - y1) * drawLen;

  const showSecondary = p > 0.36 && p < 0.88;
  const secOp = showSecondary ? Math.sin(((p - 0.36) / 0.52) * Math.PI) * 0.72 * jc.intensity : 0;

  return (
    <AbsoluteFill style={{pointerEvents: 'none', overflow: 'hidden'}}>
      {/* Subtle diagonal micro-split glass offset sheen band */}
      {bandHeight > 0.8 && (
        <div
          style={{
            position: 'absolute',
            left: '-15%',
            right: '-15%',
            top: '50%',
            height: `${bandHeight.toFixed(1)}px`,
            transform: `translateY(-50%) rotate(${flip ? -18.2 : 18.2}deg) translateX(${(splitBandOffset * (flip ? 14 : -14)).toFixed(1)}px)`,
            backdropFilter: 'brightness(1.22) contrast(1.20) saturate(1.18)',
            WebkitBackdropFilter: 'brightness(1.22) contrast(1.20) saturate(1.18)',
            background: `linear-gradient(180deg, rgba(255,255,255,0) 0%, ${theme.primaryHex}33 40%, ${theme.coreHex}55 50%, ${theme.primaryHex}33 60%, rgba(255,255,255,0) 100%)`,
            opacity: clamp01(lineOpacity * 0.88),
          }}
        />
      )}

      {/* Corner-to-corner razor-thin diagonal white-hot slash line with elemental bloom */}
      <svg
        viewBox="0 0 1920 1080"
        preserveAspectRatio="none"
        style={{position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: lineOpacity}}
      >
        <defs>
          <filter id="jcScreenBloom" x="-10%" y="-30%" width="120%" height="160%">
            <feGaussianBlur stdDeviation="8" result="blurWide" />
            <feGaussianBlur stdDeviation="2.5" result="blurTight" />
            <feMerge>
              <feMergeNode in="blurWide" />
              <feMergeNode in="blurTight" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <g filter="url(#jcScreenBloom)">
          <line
            x1={x1}
            y1={y1}
            x2={curX2}
            y2={curY2}
            stroke={theme.primaryHex}
            strokeWidth={11}
            strokeLinecap="round"
            opacity={0.72}
          />
          <line
            x1={x1}
            y1={y1}
            x2={curX2}
            y2={curY2}
            stroke={theme.coreHex}
            strokeWidth={4.2}
            strokeLinecap="round"
            opacity={0.94}
          />
          {showSecondary && (
            <line
              x1={flip ? 280 : 1640}
              y1={0}
              x2={flip ? 1560 : 360}
              y2={1080}
              stroke={theme.primaryHex}
              strokeWidth={4.5}
              opacity={secOp}
            />
          )}
        </g>

        {/* Unblurred razor-white core thread */}
        <line
          x1={x1}
          y1={y1}
          x2={curX2}
          y2={curY2}
          stroke="#ffffff"
          strokeWidth={2.0}
          strokeLinecap="round"
          opacity={0.98}
        />

        {/* Subtle sheen diamonds along cut line */}
        {p > 0.25 && (
          <g
            transform={`translate(${((x1 + curX2) * 0.5).toFixed(1)} ${((y1 + curY2) * 0.5).toFixed(1)}) rotate(${angleDeg}) scale(${(0.75 + envelope * 0.65).toFixed(2)})`}
          >
            <polygon points="-95,0 0,-6 95,0 0,6" fill="#ffffff" opacity={0.82} />
            <polygon points="0,-42 5,0 0,42 -5,0" fill={theme.coreHex} opacity={0.68} />
          </g>
        )}
      </svg>
    </AbsoluteFill>
  );
};
