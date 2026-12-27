import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {CharacterDNA} from '../../../engine/types/characterDNA';
import {ActorPose} from '../../../engine/ChoreographyLibrary';
import {BrowMode, EyeMode, MouthCue} from '../../../engine/FaceDecalSystem';
import {CelActorRig} from '../../../v4/actors/CelActorRig';
import {dkdMulberry32} from '../timeline';

const KID1_RED_DNA: CharacterDNA = {
  id: 'exam_kid_1_red',
  displayName: 'Exam Kid 1',
  scale: 0.90,
  proportions: {
    headWidth: 0.68,
    headHeight: 0.63,
    headDepth: 0.61,
    torsoWidth: 0.80,
    torsoHeight: 0.82,
    torsoDepth: 0.46,
    handScale: 0.68,
    shoulderWidth: 0.54,
  },
  palette: {
    skin: '#f1ccb0',
    torso: '#3e5c7a',
    pants: '#2f3344',
    boot: '#3b261b',
    accent: '#c98c3e',
    accentDark: '#8f5e24',
    gold: '#d8aa48',
    hair: '#c43828',
    eyePrimary: '#54321c',
    eyeSecondary: '#8f5b3a',
    brow: '#8b2418',
    forearmSkin: false,
  },
  hairPreset: 'swept_wavy',
  hatPreset: 'none',
  outfitPreset: 'knit_scarf_casual',
  accessories: {
    scarfBrooch: false,
    wheatStraw: false,
  },
  faceStyle: 'vinyl_friendly',
  materialProfile: {
    torsoFabric: 'knitRib',
    torsoRoughness: 0.88,
    torsoBumpScale: 0.028,
    skinRoughness: 0.60,
    accentFabric: 'knitRib',
    rimColor: '#ffd99e',
    rimStrength: 0.34,
    warmBounceStrength: 0.20,
  },
  sockets: {
    headSocketOffset: [0, 0.36, 0],
    leftHandSocketOffset: [0, -0.30, 0.04],
    rightHandSocketOffset: [0, -0.30, 0.04],
    mouthAnchorLocal: [0, -0.145, 0.308],
  },
};

const KID2_YELLOW_DNA: CharacterDNA = {
  id: 'exam_kid_2_yellow',
  displayName: 'Exam Kid 2',
  scale: 0.88,
  proportions: {
    headWidth: 0.67,
    headHeight: 0.62,
    headDepth: 0.60,
    torsoWidth: 0.78,
    torsoHeight: 0.80,
    torsoDepth: 0.46,
    handScale: 0.67,
    shoulderWidth: 0.53,
  },
  palette: {
    skin: '#7a4b2d',
    torso: '#4a5b50',
    pants: '#2c3033',
    boot: '#302016',
    accent: '#f0c438',
    accentDark: '#c4961e',
    gold: '#d4a63a',
    hair: '#1e1410',
    eyePrimary: '#241610',
    eyeSecondary: '#543928',
    brow: '#18100c',
    forearmSkin: false,
  },
  hairPreset: 'short_side_locks',
  hatPreset: 'none',
  outfitPreset: 'knit_scarf_casual',
  accessories: {
    scarfBrooch: true,
    wheatStraw: false,
  },
  faceStyle: 'vinyl_friendly',
  materialProfile: {
    torsoFabric: 'wovenLinen',
    torsoRoughness: 0.90,
    torsoBumpScale: 0.024,
    skinRoughness: 0.58,
    accentFabric: 'knitRib',
    rimColor: '#ffe89c',
    rimStrength: 0.36,
    warmBounceStrength: 0.22,
  },
  sockets: {
    headSocketOffset: [0, 0.36, 0],
    leftHandSocketOffset: [0, -0.30, 0.04],
    rightHandSocketOffset: [0, -0.30, 0.04],
    mouthAnchorLocal: [0, -0.145, 0.305],
  },
};

export interface ExamKidRigProps {
  variant: 'kid1_red' | 'kid2_yellow';
  position: [number, number, number];
  rotationY?: number;
  pose: ActorPose;
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
  visible?: boolean;
  rightHandChild?: React.ReactNode;
}

/**
 * Academy entrance exam contestant kids: red-haired rock-thrower (`kid1_red`)
 * and dark-skinned yellow-scarf spellcaster (`kid2_yellow`).
 */
export const ExamKidRig: React.FC<ExamKidRigProps> = ({
  variant,
  position,
  rotationY = 0,
  pose,
  eye,
  brow,
  mouth,
  visible = true,
  rightHandChild,
}) => {
  const dna = variant === 'kid1_red' ? KID1_RED_DNA : KID2_YELLOW_DNA;
  return (
    <CelActorRig
      dna={dna}
      position={position}
      rotationY={rotationY}
      pose={pose}
      eye={eye}
      brow={brow}
      mouth={mouth}
      visible={visible}
      warmRimHex={variant === 'kid1_red' ? '#ffd99e' : '#ffe89c'}
      rightHandSocketChild={rightHandChild}
    />
  );
};

export type CrowdMode = 'terrified' | 'stare' | 'cheer' | 'shock';
export type CrowdPalette = 'town' | 'academy';

export interface CrowdPoolProps {
  positions: Array<[number, number, number]>;
  lookAt: [number, number, number];
  mode: CrowdMode;
  tSec: number;
  seed: number;
  visible?: boolean;
  palette?: CrowdPalette;
}

const MAX_CROWD_FIGURES = 24;

const TOWN_TUNICS = ['#6b5239', '#4f6246', '#46546a', '#8c523e', '#69516b', '#9a7c45'];
const TOWN_ACCENTS = ['#a67e52', '#c8b596', '#8c3b36', '#5c4a3a'];
const ACADEMY_TUNICS = ['#243558', '#265848', '#6b2638', '#3d3460', '#2f5766', '#4c3b30'];
const ACADEMY_ACCENTS = ['#d9b44a', '#e8dfc8', '#8f2c3c', '#3fa37a'];
const SKIN_HEXES = ['#f2d2b8', '#e5b898', '#c68d68', '#8c5838', '#f5dcc8'];
const HAIR_HEXES = ['#2a1d15', '#523421', '#8a5a32', '#1d1d24', '#6b442a'];

interface CrowdMemberSpec {
  pos: [number, number, number];
  scale: number;
  tunicIdx: number;
  accentIdx: number;
  skinIdx: number;
  hairIdx: number;
  phase: number;
  yawJitter: number;
}

/**
 * Lightweight stylized grouped town or academy crowd pool (capped at 24 figures)
 * with deterministic per-figure silhouettes and mode-driven animation.
 */
export const CrowdPool: React.FC<CrowdPoolProps> = ({
  positions,
  lookAt,
  mode,
  tSec,
  seed,
  visible = true,
  palette = 'town',
}) => {
  const assets = useMemo(() => {
    const legGeo = new THREE.BoxGeometry(0.16, 0.56, 0.16);
    const torsoGeo = new RoundedBoxGeometry(0.50, 0.64, 0.30, 2, 0.08);
    const scarfGeo = new THREE.TorusGeometry(0.19, 0.055, 6, 14);
    scarfGeo.rotateX(Math.PI / 2);
    const armGeo = new RoundedBoxGeometry(0.14, 0.52, 0.14, 2, 0.05);
    const headGeo = new THREE.SphereGeometry(0.21, 12, 10);
    const hairGeo = new THREE.SphereGeometry(0.222, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
    const eyeGeo = new THREE.SphereGeometry(0.025, 6, 6);

    const tunicHexes = palette === 'academy' ? ACADEMY_TUNICS : TOWN_TUNICS;
    const accentHexes = palette === 'academy' ? ACADEMY_ACCENTS : TOWN_ACCENTS;

    const tunicMats = tunicHexes.map((c) => new THREE.MeshStandardMaterial({color: c, roughness: 0.84}));
    const accentMats = accentHexes.map((c) => new THREE.MeshStandardMaterial({color: c, roughness: 0.72}));
    const skinMats = SKIN_HEXES.map((c) => new THREE.MeshStandardMaterial({color: c, roughness: 0.66}));
    const hairMats = HAIR_HEXES.map((c) => new THREE.MeshStandardMaterial({color: c, roughness: 0.82}));
    const pantsMat = new THREE.MeshStandardMaterial({
      color: palette === 'academy' ? '#1c2036' : '#352b24',
      roughness: 0.88,
    });
    const eyeMat = new THREE.MeshStandardMaterial({color: '#181416', roughness: 0.35});

    return {
      geometries: [legGeo, torsoGeo, scarfGeo, armGeo, headGeo, hairGeo, eyeGeo],
      materials: [...tunicMats, ...accentMats, ...skinMats, ...hairMats, pantsMat, eyeMat],
      legGeo,
      torsoGeo,
      scarfGeo,
      armGeo,
      headGeo,
      hairGeo,
      eyeGeo,
      tunicMats,
      accentMats,
      skinMats,
      hairMats,
      pantsMat,
      eyeMat,
    };
  }, [palette]);

  useEffect(() => {
    return () => {
      assets.geometries.forEach((g) => g.dispose());
      assets.materials.forEach((m) => m.dispose());
    };
  }, [assets]);

  const members = useMemo<CrowdMemberSpec[]>(() => {
    const rng = dkdMulberry32(seed);
    const clamped = positions.slice(0, MAX_CROWD_FIGURES);
    return clamped.map((pos) => ({
      pos,
      scale: 0.84 + rng() * 0.22,
      tunicIdx: Math.floor(rng() * 6),
      accentIdx: Math.floor(rng() * 4),
      skinIdx: Math.floor(rng() * 5),
      hairIdx: Math.floor(rng() * 5),
      phase: rng() * Math.PI * 2,
      yawJitter: (rng() - 0.5) * 0.18,
    }));
  }, [positions, seed]);

  return (
    <group name={`crowd_pool_${palette}`} visible={visible}>
      {members.map((m, i) => {
        const yaw = Math.atan2(lookAt[0] - m.pos[0], lookAt[2] - m.pos[2]) + m.yawJitter;

        let bobY = 0;
        let jitterX = 0;
        let bodyPitch = 0;
        let armPitchL = 0;
        let armPitchR = 0;
        let armSpread = 0.08;
        let headTiltZ = 0;
        let headPitch = 0;

        if (mode === 'terrified') {
          bobY = -0.09 + Math.sin(tSec * 14 + m.phase) * 0.015;
          jitterX = Math.sin(tSec * 23 + m.phase * 1.7) * 0.025;
          bodyPitch = -0.14;
          armPitchL = -2.15 + Math.sin(tSec * 18 + m.phase) * 0.14;
          armPitchR = -2.15 + Math.cos(tSec * 18 + m.phase) * 0.14;
          armSpread = 0.28;
          headPitch = -0.12;
        } else if (mode === 'cheer') {
          bobY = Math.abs(Math.sin(tSec * 7.8 + m.phase)) * 0.18;
          bodyPitch = 0.04;
          armPitchL = -2.85 + Math.sin(tSec * 11 + m.phase) * 0.28;
          armPitchR = -2.85 + Math.sin(tSec * 11 + m.phase + 0.8) * 0.28;
          armSpread = 0.34;
          headPitch = -0.10;
        } else if (mode === 'shock') {
          bobY = -0.02 + Math.sin(tSec * 26 + m.phase) * 0.008;
          jitterX = Math.sin(tSec * 28 + m.phase) * 0.012;
          bodyPitch = -0.20;
          armPitchL = -1.45;
          armPitchR = -1.45;
          armSpread = 0.72;
          headPitch = -0.18;
        } else {
          // 'stare'
          bobY = Math.sin(tSec * 2.1 + m.phase) * 0.012;
          armPitchL = Math.sin(tSec * 1.6 + m.phase) * 0.05;
          armPitchR = -Math.sin(tSec * 1.6 + m.phase) * 0.05;
          armSpread = 0.08;
          headTiltZ = Math.sin(tSec * 1.1 + m.phase) * 0.06;
        }

        return (
          <group
            key={i}
            position={[m.pos[0] + jitterX, m.pos[1], m.pos[2]]}
            rotation={[0, yaw, 0]}
            scale={[m.scale, m.scale, m.scale]}
          >
            {/* Legs anchored at y = 0 */}
            <mesh position={[-0.12, 0.28, 0]} geometry={assets.legGeo} material={assets.pantsMat} castShadow />
            <mesh position={[0.12, 0.28, 0]} geometry={assets.legGeo} material={assets.pantsMat} castShadow />

            {/* Animated upper body */}
            <group position={[0, 0.54 + bobY, 0]} rotation={[bodyPitch, 0, 0]}>
              <mesh
                position={[0, 0.32, 0]}
                geometry={assets.torsoGeo}
                material={assets.tunicMats[m.tunicIdx]}
                castShadow
                receiveShadow
              />
              <mesh
                position={[0, 0.61, 0.01]}
                geometry={assets.scarfGeo}
                material={assets.accentMats[m.accentIdx]}
              />

              {/* Left arm */}
              <group position={[-0.31, 0.54, 0]} rotation={[armPitchL, 0, armSpread]}>
                <mesh
                  position={[0, -0.20, 0]}
                  geometry={assets.armGeo}
                  material={assets.tunicMats[m.tunicIdx]}
                  castShadow
                />
              </group>
              {/* Right arm */}
              <group position={[0.31, 0.54, 0]} rotation={[armPitchR, 0, -armSpread]}>
                <mesh
                  position={[0, -0.20, 0]}
                  geometry={assets.armGeo}
                  material={assets.tunicMats[m.tunicIdx]}
                  castShadow
                />
              </group>

              {/* Head + hair cap + eyes */}
              <group position={[0, 0.86, 0]} rotation={[headPitch, 0, headTiltZ]}>
                <mesh geometry={assets.headGeo} material={assets.skinMats[m.skinIdx]} castShadow />
                <mesh
                  position={[0, 0.025, -0.02]}
                  rotation={[-0.28, 0, 0]}
                  geometry={assets.hairGeo}
                  material={assets.hairMats[m.hairIdx]}
                />
                <mesh position={[-0.072, 0.015, 0.195]} geometry={assets.eyeGeo} material={assets.eyeMat} />
                <mesh position={[0.072, 0.015, 0.195]} geometry={assets.eyeGeo} material={assets.eyeMat} />
              </group>
            </group>
          </group>
        );
      })}
    </group>
  );
};
