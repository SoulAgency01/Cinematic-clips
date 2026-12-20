import React, {useMemo} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {
  HudAccent,
  TimeWindow,
  VaultCameraBeat,
  VaultCameraPreset,
  VaultGesture,
} from '../types/episode';
import {THEME} from '../theme';

// Room geometry bounds & character positions (strict anti-clipping constants)
const WALL_BOUNDS = {
  minX: -3.2,
  maxX: 3.2,
  minY: 0.6,
  maxY: 2.8,
  minZ: -3.2,
  maxZ: 3.2,
};

const PRISONER_POS: [number, number, number] = [0, 0, -0.95];
const KAEL_POS: [number, number, number] = [0, 0, 0.95];
const DOOR_CENTER_X = 2.05;
const BACK_WALL_Z = -3.52;
const CLOCK_POS: [number, number, number] = [-0.15, 2.38, -3.44];
const MIN_CHAR_DIST = 1.7;

interface CameraPose {
  pos: [number, number, number];
  target: [number, number, number];
  roll?: number; // Dutch tilt radians
  fov?: number;
}

const getPresetPose = (preset: VaultCameraPreset, tNorm: number): CameraPose => {
  const drift = (tNorm - 0.5) * 0.24;
  switch (preset) {
    case 'over_shoulder_kael':
      return {
        pos: [1.28 + drift * 0.4, 1.76, 2.55 - drift * 0.5],
        target: [-0.08, 1.44, -1.0],
        fov: 44,
      };
    case 'over_shoulder_prisoner':
      return {
        pos: [-1.28 - drift * 0.4, 1.74, -2.55 + drift * 0.5],
        target: [0.08, 1.44, 0.98],
        fov: 44,
      };
    case 'close_face_kael':
      return {
        pos: [1.55 + drift * 0.2, 1.60, -0.45 - drift * 0.25],
        target: [0, 1.46, 0.95],
        fov: 48,
      };
    case 'close_face_prisoner':
      return {
        pos: [-1.55 - drift * 0.2, 1.58, 0.45 + drift * 0.25],
        target: [0, 1.44, -0.95],
        fov: 48,
      };
    case 'wide_vault_dutch':
      return {
        pos: [-1.85 + drift * 0.4, 2.12, 2.95 - drift * 0.25],
        target: [0.65, 1.52, -2.0],
        roll: 0.087, // ~5 degree eerie Dutch tilt
        fov: 58,
      };
    case 'clock_closeup':
      return {
        pos: [-1.55 + drift * 0.25, 2.38, -1.35],
        target: [CLOCK_POS[0], CLOCK_POS[1], CLOCK_POS[2]],
        fov: 54,
      };
    case 'wrist_tally_closeup':
      return {
        pos: [1.74, 1.34, 1.18 - drift * 0.2],
        target: [0.18, 1.15, 0.68],
        fov: 42,
      };
    case 'under_table_reveal':
      return {
        pos: [1.92, 0.60, 1.22 - drift * 0.2],
        target: [0.22, 0.66, 0.16],
        fov: 48,
      };
    case 'blast_door_thermal':
      return {
        pos: [2.25 - drift * 0.25, 1.24, 0.15],
        target: [DOOR_CENTER_X, 1.34, BACK_WALL_Z],
        fov: 46,
      };
    case 'door_breach_smoke':
      return {
        pos: [1.82 - drift * 0.25, 1.62, 0.42],
        target: [DOOR_CENTER_X, 1.42, BACK_WALL_Z + 0.6],
        fov: 46,
      };
    default:
      return {
        pos: [-2.6, 2.0, 2.4],
        target: [0.2, 1.4, -0.8],
        fov: 48,
      };
  }
};

const clampAndAvoidCharacters = (
  pos: [number, number, number],
  charPositions: Array<[number, number, number]>,
): [number, number, number] => {
  let x = Math.min(WALL_BOUNDS.maxX, Math.max(WALL_BOUNDS.minX, pos[0]));
  const y = Math.min(WALL_BOUNDS.maxY, Math.max(WALL_BOUNDS.minY, pos[1]));
  let z = Math.min(WALL_BOUNDS.maxZ, Math.max(WALL_BOUNDS.minZ, pos[2]));

  // Push horizontally outward if closer than MIN_CHAR_DIST to any character cylinder
  for (const cp of charPositions) {
    const dx = x - cp[0];
    const dz = z - cp[2];
    const d = Math.hypot(dx, dz);
    if (d < MIN_CHAR_DIST) {
      const nx = d > 0.001 ? dx / d : 1.0;
      const nz = d > 0.001 ? dz / d : 0.0;
      x = cp[0] + nx * MIN_CHAR_DIST;
      z = cp[2] + nz * MIN_CHAR_DIST;
      x = Math.min(WALL_BOUNDS.maxX, Math.max(WALL_BOUNDS.minX, x));
      z = Math.min(WALL_BOUNDS.maxZ, Math.max(WALL_BOUNDS.minZ, z));
    }
  }
  return [x, y, z];
};

const VaultCameraRig: React.FC<{
  pose: CameraPose;
  charPositions: Array<[number, number, number]>;
  shakeAmp: number;
  timeSec: number;
}> = ({pose, charPositions, shakeAmp, timeSec}) => {
  const {camera} = useThree();
  const safe = clampAndAvoidCharacters(pose.pos, charPositions);

  const sx = shakeAmp > 0 ? Math.sin(timeSec * 82.0) * 0.07 * shakeAmp : 0;
  const sy = shakeAmp > 0 ? Math.cos(timeSec * 68.0) * 0.05 * shakeAmp : 0;

  camera.position.set(
    Math.min(WALL_BOUNDS.maxX, Math.max(WALL_BOUNDS.minX, safe[0] + sx)),
    Math.min(WALL_BOUNDS.maxY, Math.max(WALL_BOUNDS.minY, safe[1] + sy)),
    safe[2],
  );
  if (camera instanceof THREE.PerspectiveCamera && pose.fov) {
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
  }
  camera.up.set(0, 1, 0);
  camera.lookAt(pose.target[0], pose.target[1], pose.target[2]);
  if (pose.roll) {
    camera.rotateZ(pose.roll);
  }
  return null;
};

/**
 * Crisp CanvasTexture generator for the Live 3D Digital Wall Clock.
 * Zero external font dependency; sharp in software WebGL swangle.
 */
const useClockTexture = (label: string, isCyanGlitch: boolean, glitchJitter: number) => {
  const canvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 192;
    return c;
  }, []);
  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [canvas]);

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#07090F';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle bezel scanlines
    ctx.fillStyle = isCyanGlitch ? 'rgba(0,229,255,0.06)' : 'rgba(255,42,75,0.05)';
    for (let y = 0; y < canvas.height; y += 6) {
      ctx.fillRect(0, y, canvas.width, 2);
    }

    // Subtle LED frame
    ctx.strokeStyle = isCyanGlitch ? '#00E5FF' : '#FF2A4B';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

    // Outer glow text (sized cleanly so all 5 chars fit with generous LED border padding)
    ctx.font = 'bold 98px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (isCyanGlitch && glitchJitter !== 0) {
      ctx.fillStyle = 'rgba(255, 42, 75, 0.55)';
      ctx.fillText(label, 256 + glitchJitter * 12, 100);
    }

    ctx.shadowColor = isCyanGlitch ? '#00E5FF' : '#FF2A4B';
    ctx.shadowBlur = 24;
    ctx.fillStyle = isCyanGlitch ? '#6AF6FF' : '#FF3B5C';
    ctx.fillText(label, 256 + (glitchJitter !== 0 ? -glitchJitter * 4 : 0), 100);
    ctx.shadowBlur = 0;

    texture.needsUpdate = true;
  }
  return texture;
};

/**
 * Crisp CanvasTexture for the Blast Door thermal scanner (4 hostile silhouettes).
 */
const useThermalTexture = (active: boolean, pulsePhase: number) => {
  const canvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 768;
    return c;
  }, []);
  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [canvas]);

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (active) {
      // Cold thermal backdrop
      ctx.fillStyle = 'rgba(18, 6, 14, 0.88)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Scan grid
      ctx.strokeStyle = 'rgba(255, 42, 75, 0.22)';
      ctx.lineWidth = 2;
      for (let x = 0; x <= 512; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 768);
        ctx.stroke();
      }
      for (let y = 0; y <= 768; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(512, y);
        ctx.stroke();
      }

      // 4 glowing thermal hostile silhouettes
      const figures = [
        {x: 92, y: 310, s: 0.9},
        {x: 205, y: 290, s: 1.05},
        {x: 318, y: 295, s: 1.02},
        {x: 422, y: 315, s: 0.88},
      ];
      const glow = 0.72 + 0.28 * Math.sin(pulsePhase * 5.0);
      for (const f of figures) {
        const g = ctx.createRadialGradient(f.x, f.y + 80 * f.s, 10, f.x, f.y + 90 * f.s, 130 * f.s);
        g.addColorStop(0, `rgba(255, 220, 90, ${0.95 * glow})`);
        g.addColorStop(0.42, `rgba(255, 42, 75, ${0.85 * glow})`);
        g.addColorStop(1, 'rgba(255, 20, 50, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(f.x, f.y + 100 * f.s, 68 * f.s, 170 * f.s, 0, 0, Math.PI * 2);
        ctx.fill();

        // Crisp inner core silhouette
        ctx.fillStyle = `rgba(255, 235, 130, ${0.85 * glow})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y - 10 * f.s, 22 * f.s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(f.x - 24 * f.s, f.y + 20 * f.s, 48 * f.s, 130 * f.s);
      }

      // Horizontal sweep line
      const sweepY = (pulsePhase * 280) % 768;
      ctx.fillStyle = 'rgba(255, 70, 90, 0.55)';
      ctx.fillRect(0, sweepY, 512, 6);
    }
    texture.needsUpdate = true;
  }
  return texture;
};

interface VaultHumanoidProps {
  position: [number, number, number];
  rotationY: number;
  seated: boolean;
  coatColor: string;
  trimColor: string;
  eyeColor: string;
  skinColor: string;
  gesture: VaultGesture;
  timeSec: number;
  isPrisoner?: boolean;
  hasWatchGlow?: boolean;
  isClone?: boolean;
}

/**
 * Sleek, stylized noir-cyberpunk humanoid rig:
 * tapered sculpted head/jaw, glowing visor/eyes that narrow/blink,
 * popped-collar dark trench coat, articulated arms/hands, seated or standing legs,
 * prisoner handcuffs + chain, detective glowing wristwatch, and tactical sidearm.
 */
const VaultHumanoidRig: React.FC<VaultHumanoidProps> = ({
  position,
  rotationY,
  seated,
  coatColor,
  trimColor,
  eyeColor,
  skinColor,
  gesture,
  timeSec,
  isPrisoner = false,
  hasWatchGlow = false,
  isClone = false,
}) => {
  const breath = Math.sin(timeSec * Math.PI * 0.9);
  const blink = (timeSec % 3.6) > 3.48 ? 0.15 : 1.0;

  let rootY = seated ? 0 : Math.abs(Math.sin(timeSec * 4.5)) * (gesture === 'clone_step_through_smoke' ? 0.04 : 0);
  let rootZOffset = 0;
  let torsoLeanX = 0.02 + breath * 0.015;
  let torsoTwistY = 0;
  let headPitchX = 0;
  let headTurnY = Math.sin(timeSec * 0.7) * 0.04;

  // Arms default (resting near table or waist)
  let lShX = seated ? -0.58 : -0.08;
  let rShX = seated ? -0.58 : -0.08;
  let lShZ = 0.16;
  let rShZ = -0.16;
  let lElX = seated ? -0.82 : -0.2;
  let rElX = seated ? -0.82 : -0.2;
  let showGun = false;
  let watchIntensity = hasWatchGlow ? 1.4 : 0.0;

  if (gesture === 'reach_holster') {
    rShX = -0.18 + Math.sin(timeSec * 3.0) * 0.06;
    rShZ = -0.28;
    rElX = -0.95;
    torsoTwistY = -0.16;
    torsoLeanX = 0.08;
    headTurnY = 0.08;
  } else if (gesture === 'slam_table') {
    const slam = Math.min(1, (timeSec % 4.0) / 0.35);
    torsoLeanX = 0.28 * slam;
    lShX = -1.05 * slam;
    rShX = -1.05 * slam;
    lElX = -0.35;
    rElX = -0.35;
    headPitchX = 0.12;
  } else if (gesture === 'lean_forward_calm') {
    torsoLeanX = 0.20 + breath * 0.015;
    lShX = -0.78;
    rShX = -0.78;
    lElX = -1.05;
    rElX = -1.05;
    headPitchX = -0.05;
  } else if (gesture === 'check_wrist_shock') {
    lShX = -0.92;
    lShZ = 0.36;
    lElX = -1.25;
    torsoLeanX = 0.12;
    headPitchX = 0.26;
    headTurnY = 0.24;
    watchIntensity = 3.2;
  } else if (gesture === 'duck_under_table') {
    rootY = -0.28;
    torsoLeanX = 0.42;
    headPitchX = 0.35;
    rShX = -1.05;
    rElX = -0.4;
  } else if (gesture === 'touch_earpiece_dread') {
    rShX = -1.25;
    rShZ = -0.42;
    rElX = -1.65;
    headTurnY = -0.18;
    headPitchX = -0.06;
    torsoLeanX = -0.05;
  } else if (gesture === 'dark_coat_swap') {
    const sway = Math.sin(timeSec * 3.8);
    torsoTwistY = sway * 0.32;
    lShX = -0.82 + sway * 0.22;
    rShX = -0.82 - sway * 0.22;
    lElX = -0.6;
    rElX = -0.6;
  } else if (gesture === 'raise_weapon') {
    rShX = -1.45;
    rElX = -0.08;
    torsoLeanX = 0.05;
    showGun = true;
  } else if (gesture === 'clone_step_through_smoke') {
    const walk = Math.sin(timeSec * 3.2);
    rootZOffset = Math.min(1.45, Math.max(0, (timeSec % 10) * 0.22));
    lShX = -walk * 0.26;
    rShX = walk * 0.26;
    lElX = -0.24;
    rElX = -0.24;
    headPitchX = -0.06;
    torsoLeanX = 0.04;
  }

  const hipBaseY = seated ? 0.56 : 0.94;
  const eyeScaleY = isClone ? 0.85 : (gesture === 'lean_forward_calm' || gesture === 'touch_earpiece_dread' ? 0.72 : 1.0) * blink;

  return (
    <group position={[position[0], position[1] + rootY, position[2] + rootZOffset]} rotation={[0, rotationY, 0]}>
      {/* Metal Chair when seated */}
      {seated && (
        <group position={[0, 0, -0.06]}>
          <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.48, 0.05, 0.46]} />
            <meshStandardMaterial color="#1A1F2C" metalness={0.78} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.84, -0.21]} castShadow>
            <boxGeometry args={[0.46, 0.72, 0.04]} />
            <meshStandardMaterial color="#161B26" metalness={0.78} roughness={0.42} />
          </mesh>
          {[-0.2, 0.2].map((lx) =>
            [-0.2, 0.16].map((lz) => (
              <mesh key={`${lx}-${lz}`} position={[lx, 0.24, lz]}>
                <cylinderGeometry args={[0.022, 0.022, 0.48, 6]} />
                <meshStandardMaterial color="#2A3244" metalness={0.85} roughness={0.35} />
              </mesh>
            )),
          )}
        </group>
      )}

      {/* Pelvis */}
      <mesh position={[0, hipBaseY, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.38, 0.18, 0.24]} />
        <meshStandardMaterial color={coatColor} roughness={0.55} metalness={0.28} />
      </mesh>

      {/* Upper Body & Trench Coat */}
      <group position={[0, hipBaseY + 0.08, 0]} rotation={[torsoLeanX, torsoTwistY, 0]}>
        {/* Sculpted Tapered Coat Torso */}
        <mesh position={[0, 0.30, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.28, 0.22, 0.62, 8]} />
          <meshStandardMaterial color={coatColor} roughness={0.58} metalness={0.24} />
        </mesh>

        {/* Coat Lapels & Tie/Trim Accent */}
        <mesh position={[0, 0.38, 0.19]} rotation={[0.08, 0, 0]}>
          <boxGeometry args={[0.14, 0.42, 0.06]} />
          <meshStandardMaterial color={trimColor} roughness={0.38} metalness={0.55} />
        </mesh>
        {/* Shoulder Structure */}
        <mesh position={[0, 0.56, 0]} castShadow>
          <boxGeometry args={[0.62, 0.14, 0.28]} />
          <meshStandardMaterial color={coatColor} roughness={0.52} metalness={0.3} />
        </mesh>
        {/* Popped Trench Coat Collar */}
        <mesh position={[0, 0.66, -0.05]} rotation={[-0.22, 0, 0]}>
          <cylinderGeometry args={[0.17, 0.19, 0.14, 8, 1, true, Math.PI * 0.15, Math.PI * 1.7]} />
          <meshStandardMaterial color={coatColor} side={THREE.DoubleSide} roughness={0.5} metalness={0.25} />
        </mesh>

        {/* Subtle Glowing Earpiece for Kael */}
        {!isPrisoner && (
          <mesh position={[-0.14, 0.88, 0.02]}>
            <sphereGeometry args={[0.022, 6, 6]} />
            <meshStandardMaterial
              color={gesture === 'touch_earpiece_dread' ? THEME.colors.crimson : THEME.colors.cyan}
              emissive={gesture === 'touch_earpiece_dread' ? THEME.colors.crimson : THEME.colors.cyan}
              emissiveIntensity={gesture === 'touch_earpiece_dread' ? 3.5 : 1.1}
            />
          </mesh>
        )}

        {/* Sculpted Head & Jaw */}
        <group position={[0, 0.68, 0.01]} rotation={[headPitchX, headTurnY, 0]}>
          {/* Neck */}
          <mesh position={[0, 0.05, 0]}>
            <cylinderGeometry args={[0.065, 0.078, 0.12, 8]} />
            <meshStandardMaterial color={skinColor} roughness={0.62} metalness={0.1} />
          </mesh>
          {/* Cranium (clean sculpted silhouette, zero intersecting triangle artifacts) */}
          <mesh position={[0, 0.22, 0]} castShadow>
            <cylinderGeometry args={[0.118, 0.095, 0.24, 12]} />
            <meshStandardMaterial color={skinColor} roughness={0.58} metalness={0.12} />
          </mesh>
          {/* Flush sculpted jaw */}
          <mesh position={[0, 0.125, 0.015]} rotation={[0.08, 0, 0]}>
            <boxGeometry args={[0.132, 0.075, 0.132]} />
            <meshStandardMaterial color={skinColor} roughness={0.58} metalness={0.1} />
          </mesh>
          {/* Clean stylized hair cap seated neatly above brow */}
          <mesh position={[0, 0.34, -0.012]} rotation={[-0.08, 0, 0]} castShadow>
            <boxGeometry args={[0.25, 0.095, 0.255]} />
            <meshStandardMaterial
              color={isPrisoner ? '#1A1E28' : '#0E121A'}
              roughness={0.7}
              metalness={0.2}
            />
          </mesh>
          {/* Side temples frame */}
          <mesh position={[-0.115, 0.27, -0.03]}>
            <boxGeometry args={[0.035, 0.11, 0.14]} />
            <meshStandardMaterial color={isPrisoner ? '#1A1E28' : '#0E121A'} roughness={0.7} />
          </mesh>
          <mesh position={[0.115, 0.27, -0.03]}>
            <boxGeometry args={[0.035, 0.11, 0.14]} />
            <meshStandardMaterial color={isPrisoner ? '#1A1E28' : '#0E121A'} roughness={0.7} />
          </mesh>
          {/* Expressive Glowing Eye Slits */}
          <mesh position={[-0.048, 0.23, 0.11]} scale={[1, eyeScaleY, 1]}>
            <boxGeometry args={[0.048, 0.018, 0.016]} />
            <meshStandardMaterial
              color={eyeColor}
              emissive={eyeColor}
              emissiveIntensity={isClone ? 3.8 : 2.5}
            />
          </mesh>
          <mesh position={[0.048, 0.23, 0.11]} scale={[1, eyeScaleY, 1]}>
            <boxGeometry args={[0.048, 0.018, 0.016]} />
            <meshStandardMaterial
              color={eyeColor}
              emissive={eyeColor}
              emissiveIntensity={isClone ? 3.8 : 2.5}
            />
          </mesh>
        </group>

        {/* LEFT ARM */}
        <group position={[-0.31, 0.50, 0]} rotation={[lShX, 0, lShZ]}>
          <mesh position={[0, -0.15, 0]} castShadow>
            <cylinderGeometry args={[0.068, 0.056, 0.30, 8]} />
            <meshStandardMaterial color={coatColor} roughness={0.52} metalness={0.28} />
          </mesh>
          <group position={[0, -0.30, 0]} rotation={[lElX, 0, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <cylinderGeometry args={[0.056, 0.046, 0.28, 8]} />
              <meshStandardMaterial color={coatColor} roughness={0.52} metalness={0.28} />
            </mesh>
            {/* Glowing Wristwatch on Kael's left wrist */}
            {watchIntensity > 0 && (
              <mesh position={[0, -0.25, 0]}>
                <cylinderGeometry args={[0.052, 0.052, 0.045, 10]} />
                <meshStandardMaterial
                  color={THEME.colors.goldBright}
                  emissive={THEME.colors.goldBright}
                  emissiveIntensity={watchIntensity}
                />
              </mesh>
            )}
            <mesh position={[0, -0.30, 0]}>
              <boxGeometry args={[0.078, 0.09, 0.058]} />
              <meshStandardMaterial color={skinColor} roughness={0.6} />
            </mesh>
          </group>
        </group>

        {/* RIGHT ARM */}
        <group position={[0.31, 0.50, 0]} rotation={[rShX, 0, rShZ]}>
          <mesh position={[0, -0.15, 0]} castShadow>
            <cylinderGeometry args={[0.068, 0.056, 0.30, 8]} />
            <meshStandardMaterial color={coatColor} roughness={0.52} metalness={0.28} />
          </mesh>
          <group position={[0, -0.30, 0]} rotation={[rElX, 0, 0]}>
            <mesh position={[0, -0.14, 0]} castShadow>
              <cylinderGeometry args={[0.056, 0.046, 0.28, 8]} />
              <meshStandardMaterial color={coatColor} roughness={0.52} metalness={0.28} />
            </mesh>
            <mesh position={[0, -0.30, 0]}>
              <boxGeometry args={[0.078, 0.09, 0.058]} />
              <meshStandardMaterial color={skinColor} roughness={0.6} />
            </mesh>
            {/* Tactical Sidearm prop */}
            {showGun && (
              <group position={[0, -0.36, 0.08]} rotation={[Math.PI * 0.5, 0, 0]}>
                <mesh>
                  <boxGeometry args={[0.045, 0.24, 0.06]} />
                  <meshStandardMaterial color="#252D3D" metalness={0.85} roughness={0.28} />
                </mesh>
                <mesh position={[0, 0.09, 0.04]}>
                  <boxGeometry args={[0.02, 0.04, 0.02]} />
                  <meshStandardMaterial color={THEME.colors.cyan} emissive={THEME.colors.cyan} emissiveIntensity={2} />
                </mesh>
              </group>
            )}
          </group>
        </group>

        {/* Metallic Handcuffs + Chain across Prisoner wrists */}
        {isPrisoner && seated && (
          <mesh position={[0, 0.14, 0.42]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.015, 0.015, 0.28, 8]} />
            <meshStandardMaterial color="#9BA8BD" metalness={0.95} roughness={0.22} />
          </mesh>
        )}
      </group>

      {/* LEGS (Seated or Standing) */}
      {[-0.12, 0.12].map((lx, idx) => {
        const stride = gesture === 'clone_step_through_smoke' ? Math.sin(timeSec * 3.2) * (idx === 0 ? 0.34 : -0.34) : 0;
        if (seated) {
          return (
            <group key={lx} position={[lx, hipBaseY - 0.04, 0.02]} rotation={[-1.45, 0, 0]}>
              <mesh position={[0, -0.22, 0]} castShadow>
                <cylinderGeometry args={[0.082, 0.068, 0.44, 8]} />
                <meshStandardMaterial color="#121622" roughness={0.6} metalness={0.25} />
              </mesh>
              <group position={[0, -0.44, 0]} rotation={[1.45, 0, 0]}>
                <mesh position={[0, -0.22, 0]} castShadow>
                  <cylinderGeometry args={[0.066, 0.056, 0.44, 8]} />
                  <meshStandardMaterial color="#10141F" roughness={0.55} metalness={0.3} />
                </mesh>
                <mesh position={[0, -0.45, 0.06]}>
                  <boxGeometry args={[0.11, 0.08, 0.22]} />
                  <meshStandardMaterial color="#0A0D14" roughness={0.4} metalness={0.5} />
                </mesh>
              </group>
            </group>
          );
        }
        return (
          <group key={lx} position={[lx, hipBaseY - 0.04, 0]} rotation={[stride, 0, 0]}>
            <mesh position={[0, -0.23, 0]} castShadow>
              <cylinderGeometry args={[0.082, 0.068, 0.46, 8]} />
              <meshStandardMaterial color="#121622" roughness={0.6} metalness={0.25} />
            </mesh>
            <group position={[0, -0.46, 0]} rotation={[Math.max(0, -stride * 0.6), 0, 0]}>
              <mesh position={[0, -0.22, 0]} castShadow>
                <cylinderGeometry args={[0.066, 0.056, 0.44, 8]} />
                <meshStandardMaterial color="#10141F" roughness={0.55} metalness={0.3} />
              </mesh>
              <mesh position={[0, -0.45, 0.06]}>
                <boxGeometry args={[0.11, 0.08, 0.22]} />
                <meshStandardMaterial color="#0A0D14" roughness={0.4} metalness={0.5} />
              </mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
};

export interface VaultRoom3DProps {
  absFrame: number;
  fps: number;
  sceneStartSec: number;
  sceneDurationSec: number;
  cameraBeats?: VaultCameraBeat[];
  fluorescentFlickers?: TimeWindow[];
  clockGlitchAtFrame?: number;
  clockMode?: 'countdown_45' | 'glitch_to_46';
  sceneAccent?: HudAccent;
  shakeAmp: number;
}

export const VaultRoom3DContent: React.FC<VaultRoom3DProps> = ({
  absFrame,
  fps,
  sceneStartSec,
  sceneDurationSec,
  cameraBeats = [],
  fluorescentFlickers = [],
  clockGlitchAtFrame,
  clockMode = 'countdown_45',
  shakeAmp,
}) => {
  const absSec = absFrame / fps;
  const localSec = Math.max(0, absSec - sceneStartSec);

  // Determine active camera beat deterministically from localSec
  let activeBeat: VaultCameraBeat = cameraBeats[0] ?? {
    atSec: 0,
    preset: 'wide_vault_dutch',
    dolly: true,
    kaelGesture: 'seated_idle',
    prisonerGesture: 'seated_idle',
  };
  let beatStart = activeBeat.atSec;
  let beatEnd = sceneDurationSec;
  for (let i = 0; i < cameraBeats.length; i++) {
    const b = cameraBeats[i];
    if (localSec >= b.atSec) {
      activeBeat = b;
      beatStart = b.atSec;
      beatEnd = i + 1 < cameraBeats.length ? cameraBeats[i + 1].atSec : sceneDurationSec;
    }
  }
  const beatNorm = Math.min(1, Math.max(0, (localSec - beatStart) / Math.max(0.1, beatEnd - beatStart)));
  const pose = getPresetPose(activeBeat.preset, activeBeat.dolly !== false ? beatNorm : 0.5);

  // Fluorescent overhead light flicker / blackout windows
  let lightMult = 1.0;
  for (const w of fluorescentFlickers) {
    if (absSec >= w.startSec && absSec <= w.endSec) {
      const p = (absSec - w.startSec) / Math.max(0.05, w.endSec - w.startSec);
      // Sharp electrical flicker -> dead blackout -> harsh cold sputter
      if (p < 0.25) {
        lightMult = Math.sin(absFrame * 2.7) > 0 ? 0.85 : 0.08;
      } else if (p < 0.78) {
        lightMult = 0.05;
      } else {
        lightMult = Math.sin(absFrame * 3.1) > 0 ? 0.9 : 0.2;
      }
      break;
    }
  }

  // Live 3D Digital Wall Clock (00:45 -> 00:00, or racing to 00:00 and glitching into electric cyan 00:46!)
  const isGlitchedTo46 =
    clockMode === 'glitch_to_46' &&
    typeof clockGlitchAtFrame === 'number' &&
    absFrame >= clockGlitchAtFrame;

  let remainingSec = Math.max(0, Math.ceil(45 - absSec));
  if (clockMode === 'glitch_to_46' && typeof clockGlitchAtFrame === 'number' && !isGlitchedTo46) {
    const glitchSec = Math.max(1, clockGlitchAtFrame / fps);
    remainingSec = Math.max(0, Math.ceil(45 * (1 - absSec / glitchSec)));
  }
  let clockLabel = `00:${String(remainingSec).padStart(2, '0')}`;
  let glitchJitter = 0;
  if (isGlitchedTo46) {
    const glitchAge = absFrame - (clockGlitchAtFrame ?? 0);
    if (glitchAge < 18) {
      clockLabel = glitchAge % 3 === 0 ? 'ERR!!' : glitchAge % 2 === 0 ? '00:46' : '00:00';
      glitchJitter = glitchAge % 2 === 0 ? 1 : -1;
    } else {
      clockLabel = '00:46';
    }
  }
  const clockTex = useClockTexture(clockLabel, isGlitchedTo46, glitchJitter);

  const thermalTex = useThermalTexture(Boolean(activeBeat.thermalActive), absSec);

  const doorOpen = activeBeat.doorOpen ?? 0;
  const doorSlideX = DOOR_CENTER_X + doorOpen * 1.18;
  const showClone = Boolean(activeBeat.showClone);
  const redStrobe = Boolean(activeBeat.redStrobe);
  const strobeIntensity = redStrobe ? (Math.sin(absSec * 14.0) > 0 ? 18 : 2) : 0;

  // Deterministic floating dust / smoke particles
  const particles = useMemo(() => {
    const list: Array<{x: number; y: number; z: number; s: number; spd: number}> = [];
    for (let i = 0; i < 36; i++) {
      const k = i * 19.73;
      list.push({
        x: Math.sin(k * 1.3) * 3.1,
        y: (i * 0.14) % 2.9 + 0.25,
        z: Math.cos(k * 1.9) * 3.0,
        s: 0.018 + (i % 3) * 0.012,
        spd: 0.12 + (i % 4) * 0.05,
      });
    }
    return list;
  }, []);

  const charPositions: Array<[number, number, number]> = [KAEL_POS, PRISONER_POS];
  if (showClone) {
    charPositions.push([DOOR_CENTER_X, 0, -2.5]);
  }

  const overheadHex = redStrobe ? THEME.colors.crimson : '#B9EEFF';
  const ambientLevel = redStrobe ? 0.34 : 0.42 * (0.28 + lightMult * 0.72);

  return (
    <group>
      <color attach="background" args={['#05070D']} />
      <fog attach="fog" args={['#05070D', 4.2, 11.5]} />

      {/* Cinema Lighting */}
      <ambientLight intensity={ambientLevel} color={redStrobe ? '#FF758F' : '#8DB4DF'} />
      <hemisphereLight args={[overheadHex, '#0A0D18', 0.55 * (0.25 + lightMult * 0.75)]} />

      {/* Overhead cold fluorescent spotlight over interrogation table */}
      <pointLight
        position={[0, 3.05, 0]}
        intensity={18 * lightMult}
        distance={9.5}
        color="#C9F3FF"
        castShadow
      />
      {/* Rim accent lights so silhouettes stay sharp even during darkness flickers */}
      <pointLight position={[-2.6, 2.2, 1.5]} intensity={6.5} distance={8} color="#3B6EA8" />
      <pointLight position={[DOOR_CENTER_X, 2.1, -2.6]} intensity={showClone || activeBeat.thermalActive || redStrobe ? 15 : 5} distance={7.5} color={isGlitchedTo46 ? THEME.colors.cyan : THEME.colors.crimson} />
      {/* Warm forensic glow under table illuminating the taped note */}
      <pointLight position={[0.25, 0.50, 0.25]} intensity={6.2} distance={3.2} color="#F2D06B" />
      {redStrobe && (
        <pointLight position={[0, 2.8, -1.5]} intensity={strobeIntensity} distance={10} color={THEME.colors.crimson} />
      )}

      {/* Anti-clipping Cinema Camera */}
      <VaultCameraRig
        pose={pose}
        charPositions={charPositions}
        shakeAmp={shakeAmp}
        timeSec={localSec}
      />

      {/* === VAULT 45 CHAMBER SHELL === */}
      {/* Damp reflective dark floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[7.4, 7.4]} />
        <meshStandardMaterial color="#0D111A" roughness={0.22} metalness={0.82} />
      </mesh>
      <gridHelper args={[7.2, 12, '#1E2A40', '#121928']} position={[0, 0.008, 0]} />

      {/* Ceiling */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 3.6, 0]}>
        <planeGeometry args={[7.4, 7.4]} />
        <meshStandardMaterial color="#090C14" roughness={0.85} metalness={0.35} />
      </mesh>

      {/* Walls: Back, Front, Left, Right */}
      <mesh position={[0, 1.8, -3.6]} receiveShadow>
        <planeGeometry args={[7.4, 3.6]} />
        <meshStandardMaterial color="#101520" roughness={0.78} metalness={0.38} />
      </mesh>
      <mesh position={[0, 1.8, 3.6]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[7.4, 3.6]} />
        <meshStandardMaterial color="#0D111B" roughness={0.82} metalness={0.32} />
      </mesh>
      <mesh position={[-3.6, 1.8, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[7.4, 3.6]} />
        <meshStandardMaterial color="#0F1420" roughness={0.8} metalness={0.35} />
      </mesh>
      <mesh position={[3.6, 1.8, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[7.4, 3.6]} />
        <meshStandardMaterial color="#0F1420" roughness={0.8} metalness={0.35} />
      </mesh>

      {/* Vertical structural steel ribs along back wall */}
      {[-2.8, -1.4, 0.95, 3.1].map((rx) => (
        <mesh key={rx} position={[rx, 1.8, -3.55]}>
          <boxGeometry args={[0.16, 3.6, 0.14]} />
          <meshStandardMaterial color="#192131" roughness={0.45} metalness={0.72} />
        </mesh>
      ))}

      {/* Overhead cold-cyan fluorescent light bar */}
      <group position={[0, 3.38, 0]}>
        <mesh>
          <boxGeometry args={[2.1, 0.08, 0.24]} />
          <meshStandardMaterial color="#1E2534" metalness={0.78} roughness={0.35} />
        </mesh>
        <mesh position={[0, -0.05, 0]}>
          <boxGeometry args={[1.9, 0.04, 0.12]} />
          <meshStandardMaterial
            color={overheadHex}
            emissive={overheadHex}
            emissiveIntensity={lightMult > 0.2 ? 3.0 * lightMult : 0.08}
          />
        </mesh>
      </group>

      {/* === LIVE 3D DIGITAL WALL CLOCK (00:45 -> 00:00 / cyan 00:46) === */}
      <group position={CLOCK_POS}>
        <mesh position={[0, 0, -0.04]}>
          <boxGeometry args={[1.68, 0.68, 0.1]} />
          <meshStandardMaterial color="#0A0E17" metalness={0.88} roughness={0.28} />
        </mesh>
        <mesh position={[0, 0, 0.02]}>
          <planeGeometry args={[1.54, 0.56]} />
          <meshBasicMaterial map={clockTex} />
        </mesh>
      </group>

      {/* === REINFORCED STEEL BLAST DOOR (Back Wall Right) === */}
      <group position={[DOOR_CENTER_X, 0, BACK_WALL_Z]}>
        {/* Crimson smoke chamber behind the open door */}
        <mesh position={[0, 1.25, -0.18]}>
          <planeGeometry args={[1.48, 2.5]} />
          <meshBasicMaterial color={doorOpen > 0.05 ? '#3D0712' : '#080B12'} />
        </mesh>
        {/* Swirling translucent crimson smoke veil when breaching */}
        {doorOpen > 0.05 && (
          <mesh position={[0, 1.15, -0.05]}>
            <planeGeometry args={[1.6, 2.4]} />
            <meshBasicMaterial
              color="#FF2A4B"
              transparent
              opacity={0.22 + 0.12 * Math.sin(absSec * 4.0)}
            />
          </mesh>
        )}

        {/* Heavy steel door frame */}
        <mesh position={[-0.78, 1.28, 0.03]}>
          <boxGeometry args={[0.14, 2.56, 0.14]} />
          <meshStandardMaterial color="#20283A" metalness={0.86} roughness={0.32} />
        </mesh>
        <mesh position={[0.78, 1.28, 0.03]}>
          <boxGeometry args={[0.14, 2.56, 0.14]} />
          <meshStandardMaterial color="#20283A" metalness={0.86} roughness={0.32} />
        </mesh>
        <mesh position={[0, 2.56, 0.03]}>
          <boxGeometry args={[1.7, 0.14, 0.16]} />
          <meshStandardMaterial color="#20283A" metalness={0.86} roughness={0.32} />
        </mesh>
        {/* Status beacon above door */}
        <mesh position={[0, 2.74, 0.08]}>
          <boxGeometry args={[0.42, 0.08, 0.08]} />
          <meshStandardMaterial
            color={isGlitchedTo46 ? THEME.colors.cyan : THEME.colors.crimson}
            emissive={isGlitchedTo46 ? THEME.colors.cyan : THEME.colors.crimson}
            emissiveIntensity={2.8}
          />
        </mesh>

        {/* Sliding steel door leaf */}
        <group position={[doorSlideX - DOOR_CENTER_X, 1.25, 0.04]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.44, 2.48, 0.08]} />
            <meshStandardMaterial color="#283145" metalness={0.84} roughness={0.34} />
          </mesh>
          {/* Hazard stripes */}
          <mesh position={[0, -0.78, 0.045]}>
            <boxGeometry args={[1.3, 0.14, 0.015]} />
            <meshStandardMaterial color="#C89B2D" roughness={0.55} metalness={0.4} />
          </mesh>
          {/* Thermal overlay plane on door */}
          {activeBeat.thermalActive && (
            <mesh position={[0, 0, 0.05]}>
              <planeGeometry args={[1.4, 2.42]} />
              <meshBasicMaterial map={thermalTex} transparent />
            </mesh>
          )}
        </group>
      </group>

      {/* === BOLTED STEEL INTERROGATION TABLE === */}
      <group position={[0, 0, 0]}>
        <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.82, 0.06, 0.96]} />
          <meshStandardMaterial color="#222B3D" metalness={0.88} roughness={0.28} />
        </mesh>
        {/* Bolted steel pedestal legs */}
        <mesh position={[-0.76, 0.39, 0]}>
          <boxGeometry args={[0.1, 0.78, 0.68]} />
          <meshStandardMaterial color="#181F2D" metalness={0.85} roughness={0.35} />
        </mesh>
        <mesh position={[0.76, 0.39, 0]}>
          <boxGeometry args={[0.1, 0.78, 0.68]} />
          <meshStandardMaterial color="#181F2D" metalness={0.85} roughness={0.35} />
        </mesh>
        {/* Taped forensic note glowing faintly underneath table (visible in under_table_reveal) */}
        <mesh position={[0.25, 0.735, 0.22]} rotation={[Math.PI / 2, 0, 0.18]}>
          <planeGeometry args={[0.32, 0.22]} />
          <meshStandardMaterial
            color="#EAD8A8"
            emissive="#D4AF37"
            emissiveIntensity={0.42}
            roughness={0.85}
          />
        </mesh>
      </group>

      {/* === CHARACTERS === */}
      {/* Prisoner (seated behind table facing Kael) */}
      <VaultHumanoidRig
        position={PRISONER_POS}
        rotationY={0}
        seated
        coatColor="#2D3340"
        trimColor="#6F7C91"
        eyeColor={THEME.colors.goldBright}
        skinColor="#C5A996"
        gesture={activeBeat.prisonerGesture ?? 'seated_idle'}
        timeSec={localSec}
        isPrisoner
      />

      {/* Detective Kael (facing Prisoner across table) */}
      <VaultHumanoidRig
        position={KAEL_POS}
        rotationY={Math.PI}
        seated={(activeBeat.kaelGesture ?? 'seated_idle') !== 'raise_weapon' && (activeBeat.kaelGesture ?? 'seated_idle') !== 'dark_coat_swap'}
        coatColor="#151C2B"
        trimColor={THEME.colors.cyan}
        eyeColor={THEME.colors.cyan}
        skinColor="#C8AC98"
        gesture={activeBeat.kaelGesture ?? 'seated_idle'}
        timeSec={localSec}
        hasWatchGlow
      />

      {/* Kael's Identical Double stepping through crimson smoke (Ep 3 climax) */}
      {showClone && (
        <VaultHumanoidRig
          position={[DOOR_CENTER_X, 0, -3.25]}
          rotationY={0}
          seated={false}
          coatColor="#151C2B"
          trimColor={THEME.colors.crimson}
          eyeColor={THEME.colors.cyan}
          skinColor="#C8AC98"
          gesture="clone_step_through_smoke"
          timeSec={localSec}
          isClone
        />
      )}

      {/* Floating dust & smoke particles */}
      {particles.map((p, idx) => (
        <mesh
          key={idx}
          position={[
            p.x + Math.sin(absSec * 0.4 + idx) * 0.14,
            ((p.y + absSec * p.spd) % 3.1) + 0.2,
            p.z,
          ]}
        >
          <sphereGeometry args={[p.s, 5, 5]} />
          <meshBasicMaterial
            color={redStrobe ? THEME.colors.crimson : idx % 4 === 0 ? THEME.colors.cyan : '#8EA6C8'}
            transparent
            opacity={0.48}
          />
        </mesh>
      ))}
    </group>
  );
};
