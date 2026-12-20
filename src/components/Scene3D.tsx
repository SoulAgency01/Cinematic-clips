import React, {Component, Suspense, useEffect, useMemo} from 'react';
import {
  AbsoluteFill,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import {useGLTF} from '@react-three/drei';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {Action3D, HudAccent, TimeWindow, VaultCameraBeat} from '../types/episode';
import {THEME, getAccentColor} from '../theme';
import {VaultRoom3DContent} from './VaultRoom3D';

interface Scene3DProps {
  modelGlb?: string;
  animationName?: string;
  action3d?: Action3D;
  cameraOrbit3d?: boolean;
  showRivalRig?: boolean;
  sceneAccent?: HudAccent;
  durationInFrames: number;
  hitStopFrameOffset?: number;
  /** Stage 2 noir-thriller Vault 45 mode */
  vaultMode?: boolean;
  sceneStartSec?: number;
  cameraBeats?: VaultCameraBeat[];
  fluorescentFlickers?: TimeWindow[];
  clockGlitchAtFrame?: number;
  clockMode?: 'countdown_45' | 'glitch_to_46';
  children?: React.ReactNode;
}

class GlbErrorBoundary extends Component<
  {fallback: React.ReactNode; children: React.ReactNode},
  {hasError: boolean}
> {
  constructor(props: {fallback: React.ReactNode; children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false};
  }
  static getDerivedStateFromError(): {hasError: boolean} {
    return {hasError: true};
  }
  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

/**
 * Deterministic GLB/Mixamo character loader.
 * Drives THREE.AnimationMixer purely from Remotion frame/fps (never useFrame delta).
 */
const ExternalGlbActor: React.FC<{
  src: string;
  animationName?: string;
  timeSec: number;
  position: [number, number, number];
  rotationY?: number;
}> = ({src, animationName, timeSec, position, rotationY = 0}) => {
  const resolved = src.startsWith('http') ? src : staticFile(src);
  const {scene, animations} = useGLTF(resolved);

  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);

  useEffect(() => {
    if (!animations || animations.length === 0) return;
    const targetClip =
      (animationName
        ? animations.find((a) => a.name.toLowerCase().includes(animationName.toLowerCase()))
        : undefined) ?? animations[0];
    const action = mixer.clipAction(targetClip);
    action.reset().play();
    return () => {
      action.stop();
      mixer.stopAllAction();
    };
  }, [mixer, animations, animationName]);

  // Deterministic seek matching the exact rendered frame
  mixer.setTime(Math.max(0, timeSec));

  return (
    <primitive
      object={scene}
      position={position}
      rotation={[0, rotationY, 0]}
    />
  );
};

interface HumanoidRigProps {
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
  armorColor: string;
  trimColor: string;
  eyeColor: string;
  action: Action3D;
  timeSec: number;
  durationSec: number;
  isRival?: boolean;
}

/**
 * Stylized articulated 3D humanoid rig with genuine joint hierarchy:
 * hips -> torso -> head (with glowing visor/eyes) + upper/lower arms + upper/lower legs.
 * All angles are pure deterministic functions of timeSec.
 */
const ArticulatedHumanoidRig: React.FC<HumanoidRigProps> = ({
  position,
  rotationY = 0,
  scale = 1,
  armorColor,
  trimColor,
  eyeColor,
  action,
  timeSec,
  durationSec,
  isRival = false,
}) => {
  let rootZ = 0;
  let rootY = 0;
  let torsoLeanX = 0;
  let torsoTwistY = 0;
  let headTurnY = 0;
  let headPitchX = 0;

  let leftHipX = 0;
  let rightHipX = 0;
  let leftKneeX = 0;
  let rightKneeX = 0;

  let leftShoulderX = 0;
  let rightShoulderX = 0;
  let leftShoulderZ = 0.14;
  let rightShoulderZ = -0.14;
  let leftElbowX = -0.22;
  let rightElbowX = -0.22;

  if (action === 'walk_forward') {
    const cycle = timeSec * Math.PI * 2.1; // ~1.05 strides/sec
    const s = Math.sin(cycle);
    const c = Math.cos(cycle);
    rootY = Math.abs(s) * 0.08;
    rootZ = (timeSec / Math.max(1, durationSec)) * 3.1 - 1.55;
    torsoLeanX = 0.11;
    torsoTwistY = -s * 0.14;
    headTurnY = s * 0.08;

    leftHipX = s * 0.56;
    rightHipX = -s * 0.56;
    leftKneeX = Math.max(0, -c) * 0.62 + 0.08;
    rightKneeX = Math.max(0, c) * 0.62 + 0.08;

    leftShoulderX = -s * 0.48;
    rightShoulderX = s * 0.48;
    leftElbowX = -0.35 - Math.max(0, -s) * 0.35;
    rightElbowX = -0.35 - Math.max(0, s) * 0.35;
  } else if (action === 'punch_strike') {
    const t = Math.min(1, timeSec / Math.max(0.1, durationSec));
    if (isRival) {
      // Rival guards, then reels back sharply at impact (~0.32..0.55)
      const hitStart = 0.24;
      const recoil =
        t < hitStart
          ? 0
          : Math.min(1, (t - hitStart) / 0.16) * (1 - Math.max(0, (t - 0.55) / 0.45) * 0.45);
      torsoLeanX = -0.12 - recoil * 0.42;
      torsoTwistY = recoil * 0.34;
      headPitchX = -recoil * 0.28;
      rootZ = recoil * 0.62;
      leftShoulderX = -0.95 + recoil * 0.55;
      rightShoulderX = -0.82 + recoil * 0.4;
      leftShoulderZ = 0.35;
      rightShoulderZ = -0.35;
      leftElbowX = -1.25 + recoil * 0.6;
      rightElbowX = -1.15 + recoil * 0.55;
      leftHipX = -0.22 - recoil * 0.16;
      rightHipX = 0.28 + recoil * 0.12;
      leftKneeX = 0.24;
      rightKneeX = 0.18;
    } else {
      // Lead winds up (0..0.18), strikes explosively (0.18..0.34), holds/recovers
      const windup = Math.max(0, Math.min(1, t / 0.18));
      const strike = Math.max(0, Math.min(1, (t - 0.18) / 0.14));
      const follow = Math.max(0, Math.min(1, (t - 0.45) / 0.55));
      const thrust = strike * (1 - follow * 0.28);

      rootZ = -0.25 + thrust * 0.92;
      rootY = -0.06 * windup + 0.04 * thrust;
      torsoLeanX = -0.12 * windup + 0.36 * thrust;
      torsoTwistY = 0.42 * windup - 0.78 * thrust;
      headTurnY = -0.25 * windup + 0.42 * thrust;

      rightShoulderX = 0.55 * windup - 2.08 * thrust;
      rightShoulderZ = -0.22 + 0.16 * thrust;
      rightElbowX = -1.35 * windup + 1.25 * thrust;

      leftShoulderX = -0.65 * (1 - thrust) + 0.42 * thrust;
      leftElbowX = -1.15;

      leftHipX = -0.36 * thrust - 0.18;
      rightHipX = 0.42 * thrust + 0.18;
      leftKneeX = 0.45 * thrust + 0.15;
      rightKneeX = 0.12;
    }
  } else {
    // confront_idle / turn_camera_orbit
    const breath = Math.sin(timeSec * Math.PI * 1.15);
    rootY = breath * 0.03;
    torsoLeanX = 0.04 + breath * 0.025;
    torsoTwistY = Math.sin(timeSec * 0.9) * (isRival ? -0.08 : 0.08);
    headTurnY = Math.sin(timeSec * 0.75) * 0.12;
    leftShoulderX = -0.12 + breath * 0.04;
    rightShoulderX = -0.12 - breath * 0.04;
    leftElbowX = -0.32;
    rightElbowX = -0.32;
    leftHipX = -0.12;
    rightHipX = 0.12;
    leftKneeX = 0.14;
    rightKneeX = 0.14;
  }

  return (
    <group
      position={[position[0], position[1] + rootY, position[2] + rootZ]}
      rotation={[0, rotationY, 0]}
      scale={[scale, scale, scale]}
    >
      {/* Pelvis / Hips */}
      <mesh position={[0, 1.0, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.42, 0.2, 0.26]} />
        <meshStandardMaterial color={armorColor} roughness={0.35} metalness={0.7} />
      </mesh>

      {/* Waist / Belt Accent */}
      <mesh position={[0, 1.08, 0]}>
        <boxGeometry args={[0.45, 0.06, 0.29]} />
        <meshStandardMaterial
          color={trimColor}
          emissive={trimColor}
          emissiveIntensity={0.45}
          roughness={0.3}
          metalness={0.85}
        />
      </mesh>

      {/* Upper Body Pivot */}
      <group position={[0, 1.12, 0]} rotation={[torsoLeanX, torsoTwistY, 0]}>
        {/* Torso */}
        <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.56, 0.62, 0.31]} />
          <meshStandardMaterial color={armorColor} roughness={0.3} metalness={0.78} />
        </mesh>

        {/* Glowing Chest Core */}
        <mesh position={[0, 0.42, 0.165]}>
          <octahedronGeometry args={[0.09, 0]} />
          <meshStandardMaterial
            color={eyeColor}
            emissive={eyeColor}
            emissiveIntensity={2.1}
            roughness={0.15}
            metalness={0.2}
          />
        </mesh>

        {/* Armored Shoulder Pauldrons */}
        <mesh position={[-0.38, 0.56, 0]} rotation={[0, 0, 0.25]} castShadow>
          <boxGeometry args={[0.24, 0.18, 0.32]} />
          <meshStandardMaterial color={trimColor} roughness={0.32} metalness={0.82} />
        </mesh>
        <mesh position={[0.38, 0.56, 0]} rotation={[0, 0, -0.25]} castShadow>
          <boxGeometry args={[0.24, 0.18, 0.32]} />
          <meshStandardMaterial color={trimColor} roughness={0.32} metalness={0.82} />
        </mesh>

        {/* High Coat Collar */}
        <mesh position={[0, 0.66, -0.06]}>
          <boxGeometry args={[0.36, 0.14, 0.22]} />
          <meshStandardMaterial color={armorColor} roughness={0.42} metalness={0.62} />
        </mesh>

        {/* Neck & Head */}
        <group position={[0, 0.72, 0]} rotation={[headPitchX, headTurnY, 0]}>
          <mesh position={[0, 0.06, 0]}>
            <cylinderGeometry args={[0.075, 0.09, 0.14, 10]} />
            <meshStandardMaterial color={armorColor} roughness={0.45} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0.26, 0.01]} castShadow>
            <boxGeometry args={[0.26, 0.3, 0.26]} />
            <meshStandardMaterial color="#25304A" roughness={0.35} metalness={0.62} />
          </mesh>
          {/* Glowing Eyes / Visor */}
          <mesh position={[-0.065, 0.28, 0.145]}>
            <boxGeometry args={[0.07, 0.028, 0.02]} />
            <meshStandardMaterial
              color={eyeColor}
              emissive={eyeColor}
              emissiveIntensity={3.2}
            />
          </mesh>
          <mesh position={[0.065, 0.28, 0.145]}>
            <boxGeometry args={[0.07, 0.028, 0.02]} />
            <meshStandardMaterial
              color={eyeColor}
              emissive={eyeColor}
              emissiveIntensity={3.2}
            />
          </mesh>
          {/* Crown / Hair Crest */}
          <mesh position={[0, 0.43, -0.02]} rotation={[-0.25, 0, 0]}>
            <boxGeometry args={[0.28, 0.08, 0.3]} />
            <meshStandardMaterial color={trimColor} roughness={0.28} metalness={0.85} />
          </mesh>
        </group>

        {/* LEFT ARM */}
        <group position={[-0.39, 0.52, 0]} rotation={[leftShoulderX, 0, leftShoulderZ]}>
          <mesh position={[0, -0.17, 0]} castShadow>
            <cylinderGeometry args={[0.08, 0.068, 0.34, 10]} />
            <meshStandardMaterial color={armorColor} roughness={0.35} metalness={0.7} />
          </mesh>
          <group position={[0, -0.34, 0]} rotation={[leftElbowX, 0, 0]}>
            <mesh position={[0, -0.16, 0]} castShadow>
              <cylinderGeometry args={[0.07, 0.058, 0.32, 10]} />
              <meshStandardMaterial color="#2E3B5C" roughness={0.35} metalness={0.72} />
            </mesh>
            {/* Glowing Gauntlet Fist */}
            <mesh position={[0, -0.34, 0]}>
              <boxGeometry args={[0.12, 0.12, 0.12]} />
              <meshStandardMaterial
                color={eyeColor}
                emissive={eyeColor}
                emissiveIntensity={1.2}
                roughness={0.25}
                metalness={0.6}
              />
            </mesh>
          </group>
        </group>

        {/* RIGHT ARM */}
        <group position={[0.39, 0.52, 0]} rotation={[rightShoulderX, 0, rightShoulderZ]}>
          <mesh position={[0, -0.17, 0]} castShadow>
            <cylinderGeometry args={[0.08, 0.068, 0.34, 10]} />
            <meshStandardMaterial color={armorColor} roughness={0.35} metalness={0.7} />
          </mesh>
          <group position={[0, -0.34, 0]} rotation={[rightElbowX, 0, 0]}>
            <mesh position={[0, -0.16, 0]} castShadow>
              <cylinderGeometry args={[0.07, 0.058, 0.32, 10]} />
              <meshStandardMaterial color="#2E3B5C" roughness={0.35} metalness={0.72} />
            </mesh>
            <mesh position={[0, -0.34, 0]}>
              <boxGeometry args={[0.12, 0.12, 0.12]} />
              <meshStandardMaterial
                color={eyeColor}
                emissive={eyeColor}
                emissiveIntensity={action === 'punch_strike' && !isRival ? 2.6 : 1.2}
                roughness={0.25}
                metalness={0.6}
              />
            </mesh>
          </group>
        </group>
      </group>

      {/* LEFT LEG */}
      <group position={[-0.14, 0.96, 0]} rotation={[leftHipX, 0, 0]}>
        <mesh position={[0, -0.24, 0]} castShadow>
          <cylinderGeometry args={[0.098, 0.08, 0.48, 10]} />
          <meshStandardMaterial color={armorColor} roughness={0.35} metalness={0.72} />
        </mesh>
        <group position={[0, -0.48, 0]} rotation={[leftKneeX, 0, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow>
            <cylinderGeometry args={[0.08, 0.068, 0.44, 10]} />
            <meshStandardMaterial color="#273350" roughness={0.38} metalness={0.72} />
          </mesh>
          <mesh position={[0, -0.45, 0.05]}>
            <boxGeometry args={[0.14, 0.1, 0.24]} />
            <meshStandardMaterial color={trimColor} roughness={0.35} metalness={0.8} />
          </mesh>
        </group>
      </group>

      {/* RIGHT LEG */}
      <group position={[0.14, 0.96, 0]} rotation={[rightHipX, 0, 0]}>
        <mesh position={[0, -0.24, 0]} castShadow>
          <cylinderGeometry args={[0.098, 0.08, 0.48, 10]} />
          <meshStandardMaterial color={armorColor} roughness={0.35} metalness={0.72} />
        </mesh>
        <group position={[0, -0.48, 0]} rotation={[rightKneeX, 0, 0]}>
          <mesh position={[0, -0.22, 0]} castShadow>
            <cylinderGeometry args={[0.08, 0.068, 0.44, 10]} />
            <meshStandardMaterial color="#273350" roughness={0.38} metalness={0.72} />
          </mesh>
          <mesh position={[0, -0.45, 0.05]}>
            <boxGeometry args={[0.14, 0.1, 0.24]} />
            <meshStandardMaterial color={trimColor} roughness={0.35} metalness={0.8} />
          </mesh>
        </group>
      </group>
    </group>
  );
};

/**
 * Deterministic 3D Camera Rig updated purely from Remotion frame/fps.
 */
const CameraRig: React.FC<{
  action: Action3D;
  orbit: boolean;
  timeSec: number;
  durationSec: number;
  hitShake: number;
}> = ({action, orbit, timeSec, durationSec, hitShake}) => {
  const {camera} = useThree();
  const t = Math.min(1, timeSec / Math.max(0.1, durationSec));
  const ease = 1 - Math.pow(1 - t, 2.2);

  let cx = 0;
  let cy = 2.0;
  let cz = 5.4;
  let tx = 0;
  let ty = 1.45;
  let tz = 0;

  if (action === 'walk_forward' && !orbit) {
    const actorZ = t * 3.1 - 1.55;
    cx = Math.sin(t * Math.PI * 1.2) * 1.45;
    cy = 2.15 + Math.cos(t * Math.PI) * 0.16;
    cz = actorZ + 6.9;
    tx = 0;
    ty = 1.48;
    tz = actorZ;
  } else if (action === 'punch_strike' || orbit) {
    const startAngle = -1.08;
    const endAngle = -0.35;
    const angle = startAngle + ease * (endAngle - startAngle);
    const radius = 6.85 - Math.sin(t * Math.PI) * 0.55;
    cx = Math.sin(angle) * radius;
    cy = 2.05 + Math.sin(t * Math.PI) * 0.25;
    cz = Math.cos(angle) * radius;
    tx = 0;
    ty = 1.38;
    tz = 0.05;
  } else {
    cx = Math.sin(t * Math.PI) * 1.1;
    cy = 2.1;
    cz = 6.7 - ease * 0.6;
    tx = 0;
    ty = 1.45;
    tz = 0;
  }

  if (hitShake > 0.001) {
    cx += Math.sin(timeSec * 85.0) * 0.18 * hitShake;
    cy += Math.cos(timeSec * 72.0) * 0.14 * hitShake;
  }

  camera.position.set(cx, cy, cz);
  camera.lookAt(tx, ty, tz);
  return null;
};

/**
 * Dramatic lit obsidian corridor with reflective-style metallic grid floor,
 * glowing rim pillars, and deterministic floating ember particles.
 */
const ObsidianArena: React.FC<{accentHex: string; timeSec: number; showShockRing: boolean}> = ({
  accentHex,
  timeSec,
  showShockRing,
}) => {
  const embers = useMemo(() => {
    const arr: Array<{x: number; y: number; z: number; speed: number; size: number}> = [];
    for (let i = 0; i < 42; i++) {
      const seed = i * 17.31;
      arr.push({
        x: Math.sin(seed * 2.1) * 4.8,
        y: (i * 0.19) % 4.5,
        z: Math.cos(seed * 1.7) * 6.5,
        speed: 0.35 + (i % 5) * 0.14,
        size: 0.03 + (i % 3) * 0.018,
      });
    }
    return arr;
  }, []);

  const ringProgress = Math.max(0, Math.min(1, (timeSec - 1.1) / 1.4));
  const ringScale = 0.4 + ringProgress * 4.8;
  const ringOpacity = showShockRing && timeSec >= 1.1 && timeSec <= 2.6 ? (1 - ringProgress) * 0.85 : 0;

  return (
    <group>
      {/* Background obsidian sky & moody depth fog */}
      <color attach="background" args={['#060913']} />
      <fog attach="fog" args={['#060913', 6, 22]} />

      {/* Glossy dark obsidian floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[32, 32]} />
        <meshStandardMaterial color="#0A0E1A" roughness={0.22} metalness={0.85} />
      </mesh>

      {/* Luminous corridor grid */}
      <gridHelper args={[28, 28, accentHex, '#1C2842']} position={[0, 0.01, 0]} />

      {/* Rim-lit corridor monolith pillars */}
      {[-5.5, -2.2, 1.1, 4.4].map((pz, row) => (
        <React.Fragment key={row}>
          {[-3.4, 3.4].map((px, col) => (
            <group key={`${row}-${col}`} position={[px, 0, pz]}>
              <mesh position={[0, 3.2, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.58, 6.4, 0.58]} />
                <meshStandardMaterial color="#0E1324" roughness={0.4} metalness={0.68} />
              </mesh>
              {/* Glowing vertical trim strip facing corridor */}
              <mesh position={[px < 0 ? 0.3 : -0.3, 3.1, 0]}>
                <boxGeometry args={[0.04, 5.4, 0.1]} />
                <meshStandardMaterial
                  color={accentHex}
                  emissive={accentHex}
                  emissiveIntensity={2.0}
                />
              </mesh>
            </group>
          ))}
        </React.Fragment>
      ))}

      {/* Distant monumental halo ring */}
      <mesh position={[0, 3.2, -9.2]}>
        <torusGeometry args={[2.8, 0.07, 12, 48]} />
        <meshStandardMaterial
          color={accentHex}
          emissive={accentHex}
          emissiveIntensity={2.2}
        />
      </mesh>

      {/* Impact shockwave torus during punch confrontation */}
      {ringOpacity > 0.01 && (
        <mesh position={[0, 1.45, 0.55]} scale={[ringScale, ringScale, 1]}>
          <torusGeometry args={[0.6, 0.04, 10, 36]} />
          <meshStandardMaterial
            color={accentHex}
            emissive={accentHex}
            emissiveIntensity={3.0}
            transparent
            opacity={ringOpacity}
          />
        </mesh>
      )}

      {/* Deterministic floating ember particles */}
      {embers.map((e, i) => {
        const py = ((e.y + timeSec * e.speed) % 4.6) + 0.15;
        const px = e.x + Math.sin(timeSec * 0.9 + i) * 0.25;
        return (
          <mesh key={i} position={[px, py, e.z]}>
            <sphereGeometry args={[e.size, 6, 6]} />
            <meshBasicMaterial color={i % 3 === 0 ? THEME.colors.goldBright : accentHex} />
          </mesh>
        );
      })}
    </group>
  );
};

export const Scene3D: React.FC<Scene3DProps> = ({
  modelGlb,
  animationName,
  action3d = 'walk_forward',
  cameraOrbit3d = false,
  showRivalRig = false,
  sceneAccent = 'cyan',
  durationInFrames,
  hitStopFrameOffset,
  vaultMode = false,
  sceneStartSec = 0,
  cameraBeats,
  fluorescentFlickers,
  clockGlitchAtFrame,
  clockMode = 'countdown_45',
  children,
}) => {
  const rawFrame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const absFrame = Math.round(sceneStartSec * fps) + rawFrame;

  const hasHitStop = typeof hitStopFrameOffset === 'number' && hitStopFrameOffset >= 0;
  const hitStart = hasHitStop ? hitStopFrameOffset : -100;
  const hitStopLength = 3;
  const isInHitStop = hasHitStop && rawFrame >= hitStart && rawFrame < hitStart + hitStopLength;
  const isWhiteFlash = hasHitStop && rawFrame === hitStart;

  const effectiveFrame = isInHitStop
    ? hitStart
    : hasHitStop && rawFrame >= hitStart + hitStopLength
      ? rawFrame - hitStopLength
      : rawFrame;

  const timeSec = effectiveFrame / fps;
  const durationSec = Math.max(0.5, durationInFrames / fps);
  const accentHex = getAccentColor(sceneAccent);

  const hitShake =
    hasHitStop && rawFrame >= hitStart && rawFrame < hitStart + Math.round(fps * 0.4)
      ? interpolate(rawFrame, [hitStart, hitStart + Math.round(fps * 0.4)], [1, 0], {
          easing: THEME.easings.burst,
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0;

  const enterOpacity = interpolate(rawFrame, [0, Math.round(fps * 0.16)], [0.0, 1.0], {
    easing: THEME.easings.camera,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  const builtInActors = (
    <>
      {showRivalRig ? (
        <>
          <ArticulatedHumanoidRig
            position={[0, 0, -1.25]}
            rotationY={0}
            scale={1.0}
            armorColor="#26314A"
            trimColor={THEME.colors.gold}
            eyeColor={THEME.colors.cyan}
            action={action3d}
            timeSec={timeSec}
            durationSec={durationSec}
          />
          <ArticulatedHumanoidRig
            position={[0, 0, 1.35]}
            rotationY={Math.PI}
            scale={1.04}
            armorColor="#3A1D29"
            trimColor={THEME.colors.crimson}
            eyeColor={THEME.colors.crimson}
            action={action3d}
            timeSec={timeSec}
            durationSec={durationSec}
            isRival
          />
        </>
      ) : (
        <ArticulatedHumanoidRig
          position={[0, 0, 0]}
          rotationY={0}
          scale={1.0}
          armorColor="#24304A"
          trimColor={THEME.colors.gold}
          eyeColor={accentHex}
          action={action3d}
          timeSec={timeSec}
          durationSec={durationSec}
        />
      )}
    </>
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor: THEME.colors.obsidianDeep,
        overflow: 'hidden',
        opacity: enterOpacity,
      }}
    >
      <ThreeCanvas
        width={width}
        height={height}
        shadows
        dpr={[1, 1.5]}
        gl={{
          preserveDrawingBuffer: true,
          antialias: true,
          powerPreference: 'default',
        }}
        camera={{fov: 45, near: 0.1, far: 60, position: [0, 2.15, 6.9]}}
      >
        {vaultMode ? (
          <VaultRoom3DContent
            absFrame={absFrame}
            fps={fps}
            sceneStartSec={sceneStartSec}
            sceneDurationSec={durationSec}
            cameraBeats={cameraBeats}
            fluorescentFlickers={fluorescentFlickers}
            clockGlitchAtFrame={clockGlitchAtFrame}
            clockMode={clockMode}
            sceneAccent={sceneAccent}
            shakeAmp={hitShake}
          />
        ) : (
          <>
            <ambientLight intensity={0.75} color="#B5C9F2" />
            <hemisphereLight args={['#94B6FF', '#1C1630', 0.95]} />
            <directionalLight
              position={[4.5, 8.5, 6.0]}
              intensity={2.1}
              color="#FFF4DE"
              castShadow
            />
            <pointLight position={[-4.2, 3.4, 3.2]} intensity={20} distance={20} color={accentHex} />
            <pointLight
              position={[4.0, 2.8, -3.5]}
              intensity={18}
              distance={20}
              color={showRivalRig ? THEME.colors.crimson : THEME.colors.gold}
            />

            <CameraRig
              action={action3d}
              orbit={cameraOrbit3d}
              timeSec={timeSec}
              durationSec={durationSec}
              hitShake={hitShake}
            />

            <ObsidianArena
              accentHex={accentHex}
              timeSec={timeSec}
              showShockRing={action3d === 'punch_strike'}
            />

            {modelGlb ? (
              <GlbErrorBoundary fallback={builtInActors}>
                <Suspense fallback={builtInActors}>
                  <ExternalGlbActor
                    src={modelGlb}
                    animationName={animationName}
                    timeSec={timeSec}
                    position={[0, 0, 0]}
                  />
                </Suspense>
              </GlbErrorBoundary>
            ) : (
              builtInActors
            )}
          </>
        )}
      </ThreeCanvas>

      {/* Overlays: Atmosphere, HUD Banner, Kinetic Captions */}
      {children}

      {/* Subtle dark film grain */}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          opacity: 0.045,
          mixBlendMode: 'screen',
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 240 240' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.88' numOctaves='2' seed='${(rawFrame % 12) + 1}' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='1'/%3E%3C/svg%3E")`,
          backgroundSize: '240px 240px',
        }}
      />

      {/* Edge vignette */}
      <AbsoluteFill
        style={{
          pointerEvents: 'none',
          background:
            'radial-gradient(ellipse at 50% 45%, rgba(6,9,19,0) 44%, rgba(4,5,10,0.66) 100%)',
        }}
      />

      {/* 1-frame white impact flash */}
      {isWhiteFlash && (
        <AbsoluteFill
          style={{
            backgroundColor: '#FFFFFF',
            opacity: 0.85,
            pointerEvents: 'none',
          }}
        />
      )}
    </AbsoluteFill>
  );
};
