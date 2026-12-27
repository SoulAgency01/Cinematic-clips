import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import type {PropState} from '../types/frictionZeroTypes';

/* -------------------------------------------------------------------------- */
/* Helpers (strictly deterministic — zero Math.random / Date.now / useFrame)   */
/* -------------------------------------------------------------------------- */

function lerpColorHex(hexA: string, hexB: string, t: number): string {
  const c = new THREE.Color(hexA).lerp(new THREE.Color(hexB), Math.max(0, Math.min(1, t)));
  return `#${c.getHexString()}`;
}

function makePlaqueTexture(
  rankText: string,
  subText: string,
  primaryHex: string,
  borderHex: string,
  bgHex: string,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 192);

  // Chamfered holographic card body
  const cut = 26;
  ctx.beginPath();
  ctx.moveTo(cut, 14);
  ctx.lineTo(512 - cut, 14);
  ctx.lineTo(498, cut + 14);
  ctx.lineTo(498, 178 - cut);
  ctx.lineTo(512 - cut, 178);
  ctx.lineTo(cut, 178);
  ctx.lineTo(14, 178 - cut);
  ctx.lineTo(14, cut + 14);
  ctx.closePath();
  ctx.fillStyle = bgHex;
  ctx.fill();
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 7;
  ctx.stroke();

  // Inner thin accent rule
  ctx.strokeStyle = primaryHex;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(42, 126);
  ctx.lineTo(470, 126);
  ctx.stroke();

  ctx.fillStyle = primaryHex;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(rankText, 256, 76);

  ctx.fillStyle = borderHex;
  ctx.font = 'bold 30px monospace';
  ctx.fillText(subText, 256, 152);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeMuRingTexture(mode: PropState['muRingMode']): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 1024, 1024);

  const cx = 512;
  const cy = 512;
  const mainHex =
    mode === 'cyan_zero'
      ? '#00e5ff'
      : mode === 'cyan_inf'
        ? '#00f2ff'
        : mode === 'gold_gravity'
          ? '#ffbe42'
          : '#1ccfa0';
  const secondaryHex =
    mode === 'cyan_inf'
      ? '#ff3355'
      : mode === 'gold_gravity'
        ? '#ffe89c'
        : '#a6fff0';

  // Outer engraved double circle
  ctx.strokeStyle = mainHex;
  ctx.lineWidth = mode === 'emerald_idle' ? 12 : 16;
  ctx.beginPath();
  ctx.arc(cx, cy, 466, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = secondaryHex;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 430, 0, Math.PI * 2);
  ctx.stroke();

  // Radial etched rune ticks around perimeter
  const ticks = mode === 'gold_gravity' ? 24 : 36;
  for (let i = 0; i < ticks; i++) {
    const a = (i / ticks) * Math.PI * 2;
    const inner = i % 3 === 0 ? 388 : 408;
    const outer = 462;
    ctx.strokeStyle = i % 6 === 0 ? secondaryHex : mainHex;
    ctx.lineWidth = i % 3 === 0 ? 7 : 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.stroke();
  }

  // Inner subtle dashed ring
  ctx.strokeStyle = mainHex;
  ctx.lineWidth = 5;
  ctx.setLineDash([28, 18]);
  ctx.beginPath();
  ctx.arc(cx, cy, 326, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center etched equation label for zero / inf states
  if (mode === 'cyan_zero' || mode === 'cyan_inf') {
    const label = mode === 'cyan_zero' ? 'μ = 0.00' : 'μ = ∞';
    ctx.fillStyle = secondaryHex;
    ctx.font = 'bold 84px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy - 236);
    ctx.save();
    ctx.translate(cx, cy + 236);
    ctx.rotate(Math.PI);
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeBadgeFaceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#252a34';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#9aa4b2';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#d4dbe4';
  ctx.font = 'bold 148px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('F', 128, 134);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeVeridianTabletTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 640;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 640);
  grad.addColorStop(0, '#09202b');
  grad.addColorStop(1, '#103b4c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 640);

  ctx.strokeStyle = '#5eeeff';
  ctx.lineWidth = 10;
  ctx.strokeRect(26, 26, 460, 588);

  ctx.fillStyle = '#d0faff';
  ctx.font = 'bold 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VERIDIAN ACADEMY', 256, 104);

  ctx.fillStyle = '#6fe8f5';
  ctx.font = 'bold 30px monospace';
  ctx.fillText('PLACEMENT TELEMETRY', 256, 158);

  // Clean physics curve graph
  ctx.strokeStyle = 'rgba(94, 238, 255, 0.25)';
  ctx.lineWidth = 2;
  for (let y = 220; y <= 460; y += 60) {
    ctx.beginPath();
    ctx.moveTo(64, y);
    ctx.lineTo(448, y);
    ctx.stroke();
  }
  ctx.strokeStyle = '#3ef5ff';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(64, 442);
  ctx.lineTo(156, 424);
  ctx.lineTo(248, 360);
  ctx.lineTo(340, 396);
  ctx.lineTo(448, 224);
  ctx.stroke();

  ctx.fillStyle = '#ff9842';
  ctx.font = 'bold 38px monospace';
  ctx.fillText('Δμ : 0.00 → ∞', 256, 540);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/* -------------------------------------------------------------------------- */
/* 1. FloatingRankCrests                                                      */
/* -------------------------------------------------------------------------- */

export interface FloatingRankCrestsProps {
  frame?: number;
  muRingMode: PropState['muRingMode'];
  muRingIntensity: number;
  ringCenter?: [number, number, number];
  ringRadius?: number;
  showSorenCrest?: boolean;
  showDariusCrest?: boolean;
  sorenCrestPos?: [number, number, number];
  dariusCrestPos?: [number, number, number];
  sorenCrestOpacity?: number;
  dariusCrestOpacity?: number;
}

export const FloatingRankCrests: React.FC<FloatingRankCrestsProps> = ({
  frame = 0,
  muRingMode,
  muRingIntensity,
  ringCenter = [0, 0.028, -0.4],
  ringRadius = 3.15,
  showSorenCrest = false,
  showDariusCrest = false,
  sorenCrestPos = [-1.4, 2.72, -0.3],
  dariusCrestPos = [1.4, 2.86, -0.3],
  sorenCrestOpacity = 0.92,
  dariusCrestOpacity = 0.95,
}) => {
  const rankTextures = useMemo(() => {
    const fTex = makePlaqueTexture(
      'RANK F',
      'μ · UNCLASSIFIED',
      '#b8c2cf',
      '#7b8796',
      'rgba(24, 30, 40, 0.80)',
    );
    const sTex = makePlaqueTexture(
      'RANK S',
      'MOMENTUM · SOVEREIGN',
      '#ff4258',
      '#ffd166',
      'rgba(48, 12, 18, 0.84)',
    );
    return {fTex, sTex};
  }, []);

  const ringTex = useMemo(
    () => (muRingMode === 'off' ? null : makeMuRingTexture(muRingMode)),
    [muRingMode],
  );

  useEffect(() => {
    return () => {
      rankTextures.fTex.dispose();
      rankTextures.sTex.dispose();
    };
  }, [rankTextures]);

  useEffect(() => {
    return () => {
      ringTex?.dispose();
    };
  }, [ringTex]);

  const hoverOffset = Math.sin(frame * 0.08) * 0.045;
  const ringRotSpeed =
    muRingMode === 'cyan_inf' ? 0.022 : muRingMode === 'cyan_zero' ? 0.012 : 0.005;
  const ringAccentHex =
    muRingMode === 'cyan_zero'
      ? '#00e5ff'
      : muRingMode === 'cyan_inf'
        ? '#00f2ff'
        : muRingMode === 'gold_gravity'
          ? '#ffbe42'
          : '#1ccfa0';

  return (
    <group name="floating_rank_crests">
      {showSorenCrest && (
        <mesh
          position={[sorenCrestPos[0], sorenCrestPos[1] + hoverOffset, sorenCrestPos[2]]}
          userData={{__skipOutline: true}}
        >
          <planeGeometry args={[1.48, 0.56]} />
          <meshBasicMaterial
            map={rankTextures.fTex}
            transparent
            opacity={sorenCrestOpacity}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}
      {showDariusCrest && (
        <mesh
          position={[dariusCrestPos[0], dariusCrestPos[1] - hoverOffset, dariusCrestPos[2]]}
          userData={{__skipOutline: true}}
        >
          <planeGeometry args={[1.76, 0.66]} />
          <meshBasicMaterial
            map={rankTextures.sTex}
            transparent
            opacity={dariusCrestOpacity}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}

      {muRingMode !== 'off' && ringTex && muRingIntensity > 0.001 && (
        <group position={ringCenter} userData={{__skipOutline: true}}>
          {/* Primary etched μ circle decal flush on stone */}
          <mesh rotation={[-Math.PI / 2, 0, frame * ringRotSpeed]}>
            <planeGeometry args={[ringRadius * 2, ringRadius * 2]} />
            <meshBasicMaterial
              map={ringTex}
              transparent
              opacity={Math.min(1, muRingIntensity)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          {/* Secondary glowing torus bevel */}
          <mesh position={[0, 0.012, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[ringRadius * 0.905, 0.024, 8, 64]} />
            <meshBasicMaterial
              color={ringAccentHex}
              transparent
              opacity={Math.min(0.85, muRingIntensity * 0.72)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          {/* Counter-rotating torque band on inf / gold_gravity states */}
          {(muRingMode === 'cyan_inf' || muRingMode === 'gold_gravity') && (
            <mesh position={[0, 0.036, 0]} rotation={[Math.PI / 2, 0, -frame * 0.03]}>
              <torusGeometry args={[ringRadius * 0.62, 0.018, 6, 48, Math.PI * 1.4]} />
              <meshBasicMaterial
                color={muRingMode === 'cyan_inf' ? '#ff3355' : '#ffe89c'}
                transparent
                opacity={Math.min(0.9, muRingIntensity * 0.85)}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          )}
        </group>
      )}
    </group>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. ShatterableBenchAndBadge                                                */
/* -------------------------------------------------------------------------- */

interface BenchShardSpec {
  p0: [number, number, number];
  vel: [number, number, number];
  rotVel: [number, number, number];
  size: [number, number, number];
}

const BENCH_SHARDS: ReadonlyArray<BenchShardSpec> = [
  {p0: [-0.92, 0.56, 0.02], vel: [-1.95, 2.55, -1.6], rotVel: [3.2, 2.1, 4.4], size: [0.46, 0.14, 0.42]},
  {p0: [-0.46, 0.56, -0.05], vel: [-0.95, 3.10, -2.1], rotVel: [4.1, -2.8, 2.4], size: [0.48, 0.14, 0.40]},
  {p0: [0.02, 0.56, 0.04], vel: [0.18, 3.45, -2.5], rotVel: [-3.5, 1.9, 3.9], size: [0.44, 0.14, 0.46]},
  {p0: [0.48, 0.56, -0.02], vel: [1.05, 2.95, -1.9], rotVel: [2.9, 3.6, -2.8], size: [0.48, 0.14, 0.38]},
  {p0: [0.92, 0.56, 0.03], vel: [2.10, 2.35, -1.5], rotVel: [-4.2, -2.2, 3.3], size: [0.45, 0.14, 0.42]},
  {p0: [-0.72, 0.28, 0.0], vel: [-1.45, 1.75, -0.9], rotVel: [2.4, 1.5, -2.9], size: [0.24, 0.42, 0.44]},
  {p0: [0.72, 0.28, 0.0], vel: [1.55, 1.85, -1.1], rotVel: [-2.8, -1.9, 2.5], size: [0.24, 0.42, 0.44]},
  {p0: [-0.28, 0.48, 0.12], vel: [-0.65, 2.25, 1.35], rotVel: [5.0, -3.1, 1.7], size: [0.18, 0.12, 0.18]},
  {p0: [0.16, 0.52, -0.1], vel: [0.55, 2.75, -1.85], rotVel: [-4.8, 2.6, 3.2], size: [0.16, 0.11, 0.16]},
  {p0: [0.35, 0.42, 0.14], vel: [1.22, 1.95, 1.15], rotVel: [3.8, -4.0, 2.0], size: [0.14, 0.10, 0.14]},
];

export interface ShatterableBenchAndBadgeProps {
  badgeOnGround: boolean;
  badgePos: [number, number, number];
  benchShattered: boolean;
  benchBreakProgress: number;
  benchPos?: [number, number, number];
  benchRotationY?: number;
}

export const ShatterableBenchAndBadge: React.FC<ShatterableBenchAndBadgeProps> = ({
  badgeOnGround,
  badgePos,
  benchShattered,
  benchBreakProgress,
  benchPos = [-2.55, 0, -2.25],
  benchRotationY = 0.52,
}) => {
  const mats = useMemo(() => {
    const stone = new THREE.MeshStandardMaterial({
      color: '#c9bfa8',
      roughness: 0.84,
      metalness: 0.04,
    });
    const stoneTrim = new THREE.MeshStandardMaterial({
      color: '#b0a58c',
      roughness: 0.88,
      metalness: 0.05,
    });
    const badgeMetal = new THREE.MeshStandardMaterial({
      color: '#aeb6c2',
      metalness: 0.84,
      roughness: 0.28,
    });
    const badgeTex = makeBadgeFaceTexture();
    const badgeFace = new THREE.MeshStandardMaterial({
      map: badgeTex,
      metalness: 0.55,
      roughness: 0.34,
    });
    const crackRing = new THREE.MeshBasicMaterial({
      color: '#2c2824',
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    return {stone, stoneTrim, badgeMetal, badgeTex, badgeFace, crackRing};
  }, []);

  useEffect(() => {
    return () => {
      mats.stone.dispose();
      mats.stoneTrim.dispose();
      mats.badgeMetal.dispose();
      mats.badgeTex.dispose();
      mats.badgeFace.dispose();
      mats.crackRing.dispose();
    };
  }, [mats]);

  const progress = Math.max(0, Math.min(1, benchBreakProgress));
  const isBroken = benchShattered || progress > 0.001;
  const gravity = 8.4;
  const simT = progress * 1.15;

  return (
    <group name="shatterable_bench_and_badge">
      {/* Metallic "F" practice badge */}
      <group
        position={badgePos}
        rotation={badgeOnGround ? [-Math.PI / 2, 0.24, 0.42] : [0.22, -0.35, 0.14]}
      >
        <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.badgeMetal} castShadow>
          <cylinderGeometry args={[0.175, 0.185, 0.036, 8]} />
        </mesh>
        <mesh position={[0, 0, 0.02]} material={mats.badgeFace}>
          <circleGeometry args={[0.148, 24]} />
        </mesh>
      </group>
      {badgeOnGround && (
        <mesh
          position={[badgePos[0], 0.009, badgePos[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={mats.crackRing}
          userData={{__skipOutline: true}}
        >
          <ringGeometry args={[0.16, 0.34, 8]} />
        </mesh>
      )}

      {/* Carved Academy stone bench (intact or deterministically shattered) */}
      <group position={benchPos} rotation={[0, benchRotationY, 0]}>
        {!isBroken ? (
          <group name="academy_bench_intact">
            {/* Beveled marble top slab */}
            <mesh position={[0, 0.56, 0]} material={mats.stone} castShadow receiveShadow>
              <boxGeometry args={[2.32, 0.14, 0.58]} />
            </mesh>
            <mesh position={[0, 0.47, 0]} material={mats.stoneTrim} castShadow>
              <boxGeometry args={[2.16, 0.05, 0.48]} />
            </mesh>
            {/* Fluted stone pedestal legs */}
            {[-0.82, 0.82].map((lx, i) => (
              <group key={i} position={[lx, 0, 0]}>
                <mesh position={[0, 0.24, 0]} material={mats.stoneTrim} castShadow receiveShadow>
                  <boxGeometry args={[0.24, 0.44, 0.46]} />
                </mesh>
                <mesh position={[0, 0.04, 0]} material={mats.stone} castShadow receiveShadow>
                  <boxGeometry args={[0.32, 0.08, 0.54]} />
                </mesh>
              </group>
            ))}
          </group>
        ) : (
          <group name="academy_bench_shattered">
            {BENCH_SHARDS.map((s, i) => {
              const px = s.p0[0] + s.vel[0] * simT;
              const rawPy = s.p0[1] + s.vel[1] * simT - 0.5 * gravity * simT * simT;
              const floorY = s.size[1] * 0.52;
              const py = Math.max(floorY, rawPy);
              const settled = rawPy <= floorY ? 0.65 : 1.0;
              const pz = s.p0[2] + s.vel[2] * simT;
              return (
                <mesh
                  key={i}
                  position={[px, py, pz]}
                  rotation={[s.rotVel[0] * simT * settled, s.rotVel[1] * simT, s.rotVel[2] * simT * settled]}
                  material={i % 2 === 0 ? mats.stone : mats.stoneTrim}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={s.size} />
                </mesh>
              );
            })}
          </group>
        )}
      </group>
    </group>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. DariusNightArsenal                                                      */
/* -------------------------------------------------------------------------- */

export interface DariusPlasmaSwordProps {
  ignited?: boolean;
  meltProgress?: number;
  droppedOnGround?: boolean;
  dropPos?: [number, number, number];
  frame?: number;
}

export const DariusPlasmaSword: React.FC<DariusPlasmaSwordProps> = ({
  ignited = true,
  meltProgress = 0,
  droppedOnGround = false,
  dropPos = [1.2, 0.06, -0.8],
  frame = 0,
}) => {
  const melt = Math.max(0, Math.min(1, meltProgress));
  const plasmaHex = useMemo(() => {
    if (melt < 0.5) return lerpColorHex('#ff1f44', '#ff7b18', melt * 2);
    return lerpColorHex('#ff7b18', '#fff2a8', (melt - 0.5) * 2);
  }, [melt]);

  const mats = useMemo(() => {
    const hilt = new THREE.MeshStandardMaterial({color: '#20181d', roughness: 0.52, metalness: 0.62});
    const gold = new THREE.MeshStandardMaterial({color: '#d8b254', roughness: 0.28, metalness: 0.85});
    const bladeCore = new THREE.MeshStandardMaterial({color: '#4f3a40', roughness: 0.24, metalness: 0.88});
    return {hilt, gold, bladeCore};
  }, []);

  useEffect(() => {
    return () => {
      mats.hilt.dispose();
      mats.gold.dispose();
      mats.bladeCore.dispose();
    };
  }, [mats]);

  const flicker = 0.94 + Math.sin(frame * 0.65) * 0.06;
  const bladeScaleLen = 1 - melt * 0.14;
  const droop = melt * 0.18;

  const swordBody = (
    <group name="darius_plasma_sword">
      {/* Pommel & grip */}
      <mesh position={[0, -0.14, 0]} material={mats.gold}>
        <octahedronGeometry args={[0.048, 0]} />
      </mesh>
      <mesh position={[0, -0.02, 0]} material={mats.hilt} castShadow>
        <cylinderGeometry args={[0.028, 0.032, 0.24, 10]} />
      </mesh>
      {/* Winged crimson-gold crossguard */}
      <mesh position={[0, 0.12, 0]} material={mats.gold} castShadow>
        <boxGeometry args={[0.30, 0.042, 0.056]} />
      </mesh>
      <mesh position={[-0.16, 0.14, 0]} rotation={[0, 0, -0.45]} material={mats.gold}>
        <coneGeometry args={[0.026, 0.09, 4]} />
      </mesh>
      <mesh position={[0.16, 0.14, 0]} rotation={[0, 0, 0.45]} material={mats.gold}>
        <coneGeometry args={[0.026, 0.09, 4]} />
      </mesh>

      {/* Dark steel core blade */}
      <group position={[0, 0.14, 0]} rotation={[0, 0, droop]}>
        <mesh position={[0, 0.50 * bladeScaleLen, 0]} scale={[1 - melt * 0.22, bladeScaleLen, 0.42]} material={mats.bladeCore} castShadow>
          <boxGeometry args={[0.068, 1.0, 0.04]} />
        </mesh>
        <mesh position={[0, 1.04 * bladeScaleLen, 0]} scale={[1 - melt * 0.25, 1, 0.4]} material={mats.bladeCore}>
          <coneGeometry args={[0.034, 0.18, 4]} />
        </mesh>

        {/* Glowing plasma edge shell shifting crimson -> blinding molten orange */}
        {ignited && (
          <group userData={{__skipOutline: true}}>
            <mesh position={[0, 0.53 * bladeScaleLen, 0]} scale={[flicker * (1 + melt * 0.55), bladeScaleLen, 0.35]}>
              <boxGeometry args={[0.105, 1.04, 0.048]} />
              <meshBasicMaterial
                color={plasmaHex}
                transparent
                opacity={0.78 + melt * 0.2}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            {/* Outer bloom halo */}
            <mesh position={[0, 0.54 * bladeScaleLen, 0]} scale={[1.25 + melt * 0.65, bladeScaleLen, 0.5]}>
              <boxGeometry args={[0.145, 1.06, 0.06]} />
              <meshBasicMaterial
                color={plasmaHex}
                transparent
                opacity={0.28 + melt * 0.24}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            {/* Deterministic molten droplets peeling off edge when melt > 0.25 */}
            {melt > 0.25 &&
              [0, 1, 2, 3, 4].map((d) => {
                const cycle = ((frame * 0.08 + d * 0.21) % 1);
                const dy = 0.28 + d * 0.17 - cycle * 0.42;
                const dx = (d % 2 === 0 ? 1 : -1) * (0.04 + cycle * 0.09);
                return (
                  <mesh key={d} position={[dx, dy, 0]}>
                    <sphereGeometry args={[0.018 * (1 - cycle * 0.5) * Math.min(1.4, melt + 0.3), 8, 8]} />
                    <meshBasicMaterial color="#ffd86e" />
                  </mesh>
                );
              })}
          </group>
        )}
      </group>
    </group>
  );

  if (droppedOnGround) {
    return (
      <group position={dropPos} rotation={[Math.PI / 2, 0.35, 1.28]}>
        {swordBody}
      </group>
    );
  }
  return swordBody;
};

export interface DariusThrusterProps {
  active?: boolean;
  frame?: number;
  side?: 'left' | 'right';
}

export const DariusWristThruster: React.FC<DariusThrusterProps> = ({
  active = true,
  frame = 0,
  side = 'right',
}) => {
  const pulse = 0.85 + Math.sin(frame * 1.45 + (side === 'left' ? 0 : 1.7)) * 0.22;
  return (
    <group name={`darius_wrist_thruster_${side}`}>
      <mesh>
        <cylinderGeometry args={[0.132, 0.138, 0.16, 12]} />
        <meshStandardMaterial color="#23222a" metalness={0.8} roughness={0.34} />
      </mesh>
      <mesh position={[0, 0.072, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.134, 0.012, 8, 16]} />
        <meshStandardMaterial color="#d8b254" metalness={0.85} roughness={0.28} />
      </mesh>
      {/* Twin aft thruster nozzles */}
      {[-0.068, 0.068].map((nz, i) => (
        <group key={i} position={[0, -0.02, -0.13]} rotation={[-Math.PI / 2 - 0.18, 0, 0]}>
          <mesh position={[nz * 0.75, 0, 0]}>
            <cylinderGeometry args={[0.026, 0.042, 0.09, 10]} />
            <meshStandardMaterial color="#3c3a44" metalness={0.85} roughness={0.3} />
          </mesh>
          {active && (
            <group position={[nz * 0.75, -0.26 * pulse, 0]} userData={{__skipOutline: true}}>
              <mesh>
                <coneGeometry args={[0.036, 0.44 * pulse, 8]} />
                <meshBasicMaterial
                  color="#ff284c"
                  transparent
                  opacity={0.78}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </mesh>
              <mesh position={[0, 0.08 * pulse, 0]}>
                <coneGeometry args={[0.018, 0.24 * pulse, 8]} />
                <meshBasicMaterial color="#fff0c4" transparent opacity={0.9} depthWrite={false} />
              </mesh>
            </group>
          )}
        </group>
      ))}
    </group>
  );
};

export const DariusAnkleThruster: React.FC<DariusThrusterProps> = ({
  active = true,
  frame = 0,
  side = 'right',
}) => {
  const pulse = 0.88 + Math.sin(frame * 1.6 + (side === 'left' ? 0.5 : 2.1)) * 0.24;
  return (
    <group name={`darius_ankle_thruster_${side}`}>
      <mesh>
        <cylinderGeometry args={[0.136, 0.145, 0.18, 12]} />
        <meshStandardMaterial color="#23222a" metalness={0.82} roughness={0.32} />
      </mesh>
      <mesh position={[0, -0.078, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.144, 0.014, 8, 16]} />
        <meshStandardMaterial color="#d8b254" metalness={0.85} roughness={0.28} />
      </mesh>
      {/* Downward-angled lift exhaust cones */}
      {[-0.075, 0.075].map((nx, i) => (
        <group key={i} position={[nx, -0.04, -0.14]} rotation={[0.38, 0, 0]}>
          <mesh>
            <cylinderGeometry args={[0.032, 0.048, 0.11, 10]} />
            <meshStandardMaterial color="#3c3a44" metalness={0.85} roughness={0.28} />
          </mesh>
          {active && (
            <group position={[0, -0.36 * pulse, 0]} rotation={[Math.PI, 0, 0]} userData={{__skipOutline: true}}>
              <mesh>
                <coneGeometry args={[0.048, 0.62 * pulse, 10]} />
                <meshBasicMaterial
                  color="#ff284c"
                  transparent
                  opacity={0.76}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </mesh>
              <mesh position={[0, -0.12 * pulse, 0]}>
                <coneGeometry args={[0.024, 0.34 * pulse, 8]} />
                <meshBasicMaterial color="#ffe8c0" transparent opacity={0.92} depthWrite={false} />
              </mesh>
            </group>
          )}
        </group>
      ))}
    </group>
  );
};

/**
 * Shared Stage 2 Clip 2 continuity prop — matte grey fabric medical sling
 * mounted cleanly across an R15 torso/right forearm (false in Clip 1).
 */
export const DariusMedicalSling: React.FC<{visible?: boolean}> = ({visible = false}) => {
  if (!visible) return null;
  return (
    <group name="darius_medical_sling">
      {/* Forearm cradle pouch */}
      <mesh position={[0.10, 1.06, 0.30]} rotation={[0, 0, -0.16]} castShadow>
        <cylinderGeometry args={[0.105, 0.112, 0.44, 14]} />
        <meshStandardMaterial color="#7b8089" roughness={0.9} metalness={0.02} />
      </mesh>
      {/* Front diagonal sling strap rising over left shoulder */}
      <mesh position={[-0.08, 1.32, 0.25]} rotation={[0, 0, 0.56]} castShadow>
        <boxGeometry args={[0.085, 0.56, 0.028]} />
        <meshStandardMaterial color="#6e737c" roughness={0.9} metalness={0.02} />
      </mesh>
      {/* Brushed silver adjuster buckle */}
      <mesh position={[-0.14, 1.40, 0.268]} rotation={[0, 0, 0.56]}>
        <boxGeometry args={[0.102, 0.044, 0.018]} />
        <meshStandardMaterial color="#bfc6d0" metalness={0.82} roughness={0.28} />
      </mesh>
    </group>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. AcademyPracticeRackAndSword                                             */
/* -------------------------------------------------------------------------- */

export interface PlainSteelSwordProps {
  highlightEdge?: boolean;
  frame?: number;
}

export const PlainSteelSword: React.FC<PlainSteelSwordProps> = ({
  highlightEdge = false,
  frame = 0,
}) => {
  const pulse = 0.55 + Math.sin(frame * 0.2) * 0.25;
  return (
    <group name="plain_steel_sword">
      <mesh position={[0, -0.13, 0]}>
        <sphereGeometry args={[0.036, 10, 8]} />
        <meshStandardMaterial color="#58606c" metalness={0.8} roughness={0.32} />
      </mesh>
      <mesh position={[0, -0.02, 0]} castShadow>
        <cylinderGeometry args={[0.024, 0.026, 0.22, 10]} />
        <meshStandardMaterial color="#2a2d34" roughness={0.82} metalness={0.08} />
      </mesh>
      <mesh position={[0, 0.11, 0]} castShadow>
        <boxGeometry args={[0.24, 0.034, 0.044]} />
        <meshStandardMaterial color="#5c6472" metalness={0.82} roughness={0.34} />
      </mesh>
      <mesh position={[0, 0.56, 0]} scale={[1, 1, 0.34]} castShadow>
        <boxGeometry args={[0.056, 0.88, 0.04]} />
        <meshStandardMaterial color="#cfd7e2" metalness={0.88} roughness={0.2} />
      </mesh>
      <mesh position={[0, 1.07, 0]} scale={[1, 1, 0.34]} castShadow>
        <coneGeometry args={[0.028, 0.16, 4]} />
        <meshStandardMaterial color="#d8e0eb" metalness={0.88} roughness={0.18} />
      </mesh>
      {highlightEdge && (
        <mesh position={[0, 0.58, 0]} scale={[1.22, 1.0, 0.28]} userData={{__skipOutline: true}}>
          <boxGeometry args={[0.072, 0.90, 0.03]} />
          <meshBasicMaterial
            color="#a8f4ff"
            transparent
            opacity={0.35 * pulse}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
};

export interface AcademyPracticeRackProps {
  position?: [number, number, number];
  rotationY?: number;
  swordCount?: number;
}

export const AcademyPracticeRack: React.FC<AcademyPracticeRackProps> = ({
  position = [2.85, 0, -2.5],
  rotationY = -0.62,
  swordCount = 4,
}) => {
  return (
    <group name="academy_practice_rack" position={position} rotation={[0, rotationY, 0]}>
      {/* Dark oak A-frame uprights */}
      {[-0.68, 0.68].map((rx, i) => (
        <group key={i} position={[rx, 0, 0]}>
          <mesh position={[0, 0.52, -0.14]} rotation={[0.18, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.08, 1.08, 0.08]} />
            <meshStandardMaterial color="#4a3122" roughness={0.78} metalness={0.06} />
          </mesh>
          <mesh position={[0, 0.52, 0.14]} rotation={[-0.18, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.08, 1.08, 0.08]} />
            <meshStandardMaterial color="#4a3122" roughness={0.78} metalness={0.06} />
          </mesh>
          <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.10, 0.08, 0.54]} />
            <meshStandardMaterial color="#3d271a" roughness={0.82} metalness={0.05} />
          </mesh>
        </group>
      ))}
      {/* Forged iron horizontal notched bars */}
      {[0.24, 0.86].map((by, i) => (
        <mesh key={i} position={[0, by, 0]} castShadow>
          <boxGeometry args={[1.50, 0.075, 0.10]} />
          <meshStandardMaterial color="#3c3a40" metalness={0.78} roughness={0.38} />
        </mesh>
      ))}
      {/* Upright steel practice blades resting inside rack */}
      {Array.from({length: Math.max(0, Math.min(6, swordCount))}).map((_, i) => {
        const span = Math.max(1, swordCount - 1);
        const sx = swordCount === 1 ? 0 : -0.46 + (i / span) * 0.92;
        return (
          <group key={i} position={[sx, 1.02, 0.02]} rotation={[0.08, 0, Math.PI]}>
            <PlainSteelSword />
          </group>
        );
      })}
    </group>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. SideCastPropsAndUmbrellas                                               */
/* -------------------------------------------------------------------------- */

export interface VeridianUmbrellaProps {
  colorHex?: string;
  opacity?: number;
}

export const VeridianUmbrella: React.FC<VeridianUmbrellaProps> = ({
  colorHex = '#1d4e5a',
  opacity = 0.72,
}) => {
  return (
    <group name="veridian_umbrella">
      {/* Slender matte-black shaft */}
      <mesh position={[0, 0.42, 0]} castShadow>
        <cylinderGeometry args={[0.014, 0.014, 0.88, 8]} />
        <meshStandardMaterial color="#1f2228" metalness={0.65} roughness={0.38} />
      </mesh>
      {/* Curved handle hook */}
      <mesh position={[-0.032, -0.02, 0]} rotation={[0, 0, Math.PI]}>
        <torusGeometry args={[0.032, 0.012, 8, 12, Math.PI]} />
        <meshStandardMaterial color="#3d2c22" roughness={0.64} />
      </mesh>
      {/* Gold finial cap */}
      <mesh position={[0, 0.92, 0]}>
        <coneGeometry args={[0.022, 0.12, 8]} />
        <meshStandardMaterial color="#d8b254" metalness={0.85} roughness={0.28} />
      </mesh>
      {/* Translucent Veridian octagonal canopy */}
      <mesh position={[0, 0.72, 0]} castShadow>
        <coneGeometry args={[0.62, 0.28, 8, 1, true]} />
        <meshStandardMaterial
          color={colorHex}
          transparent
          opacity={opacity}
          roughness={0.32}
          metalness={0.08}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
};

export const VeridianTablet: React.FC<{glowIntensity?: number}> = ({glowIntensity = 0.9}) => {
  const tex = useMemo(() => makeVeridianTabletTexture(), []);
  useEffect(() => () => tex.dispose(), [tex]);

  return (
    <group name="veridian_tablet">
      <mesh castShadow>
        <boxGeometry args={[0.38, 0.48, 0.026]} />
        <meshStandardMaterial color="#c8d0dc" metalness={0.82} roughness={0.24} />
      </mesh>
      <mesh position={[0, 0, 0.015]} userData={{__skipOutline: true}}>
        <planeGeometry args={[0.33, 0.42]} />
        <meshStandardMaterial
          map={tex}
          emissiveMap={tex}
          emissive="#58ecff"
          emissiveIntensity={glowIntensity}
          roughness={0.18}
        />
      </mesh>
    </group>
  );
};

export const ProctorParchmentScroll: React.FC<{rotation?: [number, number, number]}> = ({
  rotation = [0, 0, 0],
}) => (
  <group name="proctor_parchment_scroll" rotation={rotation}>
    <mesh castShadow>
      <cylinderGeometry args={[0.048, 0.048, 0.52, 12]} />
      <meshStandardMaterial color="#efe3c6" roughness={0.86} metalness={0.02} />
    </mesh>
    <mesh position={[0, 0.24, 0]}>
      <cylinderGeometry args={[0.052, 0.052, 0.035, 12]} />
      <meshStandardMaterial color="#d8b458" metalness={0.84} roughness={0.28} />
    </mesh>
    <mesh position={[0, -0.24, 0]}>
      <cylinderGeometry args={[0.052, 0.052, 0.035, 12]} />
      <meshStandardMaterial color="#d8b458" metalness={0.84} roughness={0.28} />
    </mesh>
    <mesh position={[0, 0, 0.052]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.034, 0.034, 0.018, 12]} />
      <meshStandardMaterial color="#8f1b24" roughness={0.5} />
    </mesh>
  </group>
);

/* -------------------------------------------------------------------------- */
/* 6. VeyrGravityHalo                                                         */
/* -------------------------------------------------------------------------- */

export interface VeyrGravityHaloProps {
  intensity?: number;
  frame?: number;
  position?: [number, number, number];
  scale?: number;
}

export const VeyrGravityHalo: React.FC<VeyrGravityHaloProps> = ({
  intensity = 1.0,
  frame = 0,
  position = [0, 2.02, -0.34],
  scale = 1.0,
}) => {
  if (intensity <= 0.001) return null;
  const clamped = Math.min(1.5, Math.max(0, intensity));

  return (
    <group name="veyr_gravity_halo" position={position} scale={scale} userData={{__skipOutline: true}}>
      {/* Outer amber-gold beveled halo ring */}
      <mesh rotation={[0, 0, frame * 0.016]}>
        <torusGeometry args={[0.78, 0.026, 10, 48]} />
        <meshBasicMaterial
          color="#ffbe42"
          transparent
          opacity={Math.min(1, 0.85 * clamped)}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      {/* Counter-rotating segmented geometric ring */}
      <mesh rotation={[0, 0, -frame * 0.024]}>
        <torusGeometry args={[0.58, 0.018, 6, 8]} />
        <meshBasicMaterial
          color="#ffe28c"
          transparent
          opacity={Math.min(1, 0.78 * clamped)}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      {/* 8 orbiting diamond rune nodes */}
      {Array.from({length: 8}).map((_, i) => {
        const a = (i / 8) * Math.PI * 2 + frame * 0.016;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.78, Math.sin(a) * 0.78, 0]} rotation={[0, 0, a]}>
            <octahedronGeometry args={[0.048, 0]} />
            <meshBasicMaterial
              color={i % 2 === 0 ? '#ffd262' : '#fff2bc'}
              transparent
              opacity={Math.min(1, 0.92 * clamped)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        );
      })}
      {/* Soft radial backlight aura disc */}
      <mesh position={[0, 0, -0.02]}>
        <circleGeometry args={[0.88, 32]} />
        <meshBasicMaterial
          color="#ff9e24"
          transparent
          opacity={Math.min(0.28, 0.16 * clamped)}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
};
