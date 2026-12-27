import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {CharacterDNA} from '../../../engine/types/characterDNA';
import {ActorPose} from '../../../engine/ChoreographyLibrary';
import {BrowMode, EyeMode, MouthCue} from '../../../engine/FaceDecalSystem';
import {CelActorRig} from '../../../v4/actors/CelActorRig';
import orionRaw from './orion.json';
import lucienRaw from './lucien.json';

const ORION_DNA = orionRaw as CharacterDNA;
const LUCIAN_DNA = lucienRaw as CharacterDNA;

export interface NobleHeroRigProps {
  position: [number, number, number];
  rotationY?: number;
  pose: ActorPose;
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
  gaze?: [number, number];
  scale?: number;
  visible?: boolean;
  rightHandChild?: React.ReactNode;
}

/**
 * Builds a tapered curved cloth panel shape (anchored at top y = 0, draping down to -length).
 */
function createCapePanelGeometry(
  topWidth: number,
  botWidth: number,
  length: number,
  curveDepth: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-topWidth * 0.5, 0);
  shape.lineTo(topWidth * 0.5, 0);
  shape.lineTo(botWidth * 0.5, -length);
  shape.quadraticCurveTo(0, -length - 0.09, -botWidth * 0.5, -length);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 8,
  });

  // Gently arch panel back away from heels
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const x = pos.getX(i);
    const t = Math.min(1, Math.max(0, -y / length));
    const zCurve = -t * t * curveDepth - Math.abs(x) * 0.08 * t;
    pos.setZ(i, pos.getZ(i) + zCurve);
  }
  geo.computeVertexNormals();
  return geo;
}

const OrionArmorOverlay: React.FC<{sway: number}> = ({sway}) => {
  const assets = useMemo(() => {
    const capeGeo = createCapePanelGeometry(0.68, 1.02, 1.24, 0.24);
    const pauldronGeo = new THREE.SphereGeometry(0.21, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const pauldronRimGeo = new THREE.TorusGeometry(0.20, 0.024, 8, 20, Math.PI * 1.15);
    const broochGeo = new THREE.OctahedronGeometry(0.068, 0);
    const beltSashGeo = new RoundedBoxGeometry(0.92, 0.09, 0.55, 2, 0.025);

    const emeraldMat = new THREE.MeshStandardMaterial({
      color: '#2c8c5a',
      roughness: 0.62,
      metalness: 0.08,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#f5d25c',
      roughness: 0.28,
      metalness: 0.72,
    });
    const armorMat = new THREE.MeshStandardMaterial({
      color: '#e5b842',
      roughness: 0.30,
      metalness: 0.68,
    });
    const gemMat = new THREE.MeshStandardMaterial({
      color: '#2fd078',
      emissive: '#188848',
      emissiveIntensity: 0.45,
      roughness: 0.20,
      metalness: 0.15,
    });

    return {
      geometries: [capeGeo, pauldronGeo, pauldronRimGeo, broochGeo, beltSashGeo],
      materials: [emeraldMat, goldMat, armorMat, gemMat],
      capeGeo,
      pauldronGeo,
      pauldronRimGeo,
      broochGeo,
      beltSashGeo,
      emeraldMat,
      goldMat,
      armorMat,
      gemMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.geometries.forEach((g) => g.dispose());
      assets.materials.forEach((m) => m.dispose());
    };
  }, [assets]);

  const capePitch = 0.14 + Math.abs(sway) * 0.18;
  const capeSwingZ = sway * 0.16;

  return (
    <group name="orion_armor_overlay">
      {/* Golden layered shoulder pauldrons with emerald studs */}
      {[-1, 1].map((side) => (
        <group
          key={side}
          position={[side * 0.46, 0.86, 0.0]}
          rotation={[0, 0, side * -0.34]}
        >
          <mesh geometry={assets.pauldronGeo} material={assets.armorMat} castShadow />
          <mesh
            position={[0, 0.02, 0]}
            rotation={[Math.PI * 0.5, 0, -Math.PI * 0.075]}
            geometry={assets.pauldronRimGeo}
            material={assets.goldMat}
          />
          <mesh
            position={[side * 0.02, 0.08, 0.16]}
            scale={[0.8, 1.0, 0.6]}
            geometry={assets.broochGeo}
            material={assets.gemMat}
          />
        </group>
      ))}

      {/* Emerald waist sash accent */}
      <mesh position={[0, 0.09, 0.0]} geometry={assets.beltSashGeo} material={assets.emeraldMat} castShadow />

      {/* Emerald hero cape flowing from back shoulders */}
      <group position={[0, 0.86, -0.26]} rotation={[capePitch, 0, capeSwingZ]}>
        <mesh geometry={assets.capeGeo} material={assets.emeraldMat} castShadow receiveShadow />
      </group>
    </group>
  );
};

const LucianNobleOverlay: React.FC<{sway: number; chestYaw: number}> = ({sway, chestYaw}) => {
  const assets = useMemo(() => {
    const centerCapeGeo = createCapePanelGeometry(0.56, 0.92, 1.28, 0.30);
    const wingCapeGeo = createCapePanelGeometry(0.30, 0.50, 1.18, 0.34);
    const buttonGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.022, 12);
    buttonGeo.rotateX(Math.PI / 2);
    const epauletGeo = new RoundedBoxGeometry(0.24, 0.068, 0.24, 2, 0.022);
    const fringeGeo = new THREE.CylinderGeometry(0.011, 0.010, 0.085, 6);
    const cravatKnotGeo = new RoundedBoxGeometry(0.14, 0.10, 0.075, 2, 0.025);
    const cravatTailGeo = new THREE.ConeGeometry(0.098, 0.28, 4);
    cravatTailGeo.rotateY(Math.PI / 4);
    const rubyGeo = new THREE.OctahedronGeometry(0.044, 0);
    const chainBeadGeo = new THREE.TorusGeometry(0.026, 0.010, 6, 12);

    const crimsonMat = new THREE.MeshStandardMaterial({
      color: '#8f2030',
      roughness: 0.70,
      metalness: 0.06,
    });
    const navyLiningMat = new THREE.MeshStandardMaterial({
      color: '#212848',
      roughness: 0.74,
      metalness: 0.05,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#e5be54',
      roughness: 0.28,
      metalness: 0.76,
    });
    const rubyMat = new THREE.MeshStandardMaterial({
      color: '#c42234',
      emissive: '#580a14',
      emissiveIntensity: 0.35,
      roughness: 0.34,
      metalness: 0.12,
    });

    return {
      geometries: [
        centerCapeGeo,
        wingCapeGeo,
        buttonGeo,
        epauletGeo,
        fringeGeo,
        cravatKnotGeo,
        cravatTailGeo,
        rubyGeo,
        chainBeadGeo,
      ],
      materials: [crimsonMat, navyLiningMat, goldMat, rubyMat],
      centerCapeGeo,
      wingCapeGeo,
      buttonGeo,
      epauletGeo,
      fringeGeo,
      cravatKnotGeo,
      cravatTailGeo,
      rubyGeo,
      chainBeadGeo,
      crimsonMat,
      navyLiningMat,
      goldMat,
      rubyMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.geometries.forEach((g) => g.dispose());
      assets.materials.forEach((m) => m.dispose());
    };
  }, [assets]);

  const billow = 0.20 + Math.abs(sway) * 0.28 + Math.abs(chestYaw) * 0.22;
  const wingSpread = 0.20 + Math.abs(sway) * 0.18;

  return (
    <group name="lucian_noble_overlay">
      {/* Double-breasted gold coat buttons down the navy chest */}
      {[-0.115, 0.115].map((bx, ci) =>
        [0.24, 0.39, 0.54].map((by, ri) => (
          <mesh
            key={`btn_${ci}_${ri}`}
            position={[bx, by, 0.258]}
            geometry={assets.buttonGeo}
            material={assets.goldMat}
          />
        )),
      )}

      {/* Sculpted pleated ruby cravat + gleaming ruby clasp */}
      <group position={[0, 0.72, 0.288]}>
        <mesh geometry={assets.cravatKnotGeo} material={assets.rubyMat} castShadow />
        <mesh
          position={[0, -0.14, -0.008]}
          rotation={[Math.PI, 0, 0]}
          scale={[1.0, 1.0, 0.52]}
          geometry={assets.cravatTailGeo}
          material={assets.rubyMat}
          castShadow
        />
        <mesh
          position={[0, 0.0, 0.044]}
          scale={[0.82, 1.12, 0.55]}
          geometry={assets.rubyGeo}
          material={assets.goldMat}
        />
        <mesh
          position={[0, 0.0, 0.058]}
          scale={[0.56, 0.80, 0.45]}
          geometry={assets.rubyGeo}
          material={assets.rubyMat}
        />
      </group>

      {/* Gold shoulder epaulets with hanging fringe */}
      {[-1, 1].map((side) => (
        <group
          key={side}
          position={[side * 0.43, 0.89, 0.0]}
          rotation={[0, 0, side * -0.18]}
        >
          <mesh geometry={assets.epauletGeo} material={assets.goldMat} castShadow />
          {[-0.08, -0.03, 0.02, 0.07].map((fz, fi) => (
            <mesh
              key={fi}
              position={[side * 0.125, -0.045, fz]}
              rotation={[0, 0, side * 0.12]}
              geometry={assets.fringeGeo}
              material={assets.goldMat}
            />
          ))}
        </group>
      ))}

      {/* Billowing 3-panel noble cape (crimson exterior, navy interior lining) */}
      <group position={[0, 0.88, -0.25]} rotation={[billow, 0, sway * 0.24]}>
        <mesh geometry={assets.centerCapeGeo} material={assets.crimsonMat} castShadow receiveShadow />
        <mesh
          position={[0, -0.02, 0.03]}
          scale={[0.92, 0.96, 0.55]}
          geometry={assets.centerCapeGeo}
          material={assets.navyLiningMat}
        />
        {/* Left & right billowing cape wings */}
        <group position={[-0.26, -0.02, 0.01]} rotation={[0.06, -0.18, -wingSpread]}>
          <mesh geometry={assets.wingCapeGeo} material={assets.crimsonMat} castShadow />
        </group>
        <group position={[0.26, -0.02, 0.01]} rotation={[0.06, 0.18, wingSpread]}>
          <mesh geometry={assets.wingCapeGeo} material={assets.crimsonMat} castShadow />
        </group>
        {/* Tiny gold cape clasp beads across upper shoulder edge */}
        {[-0.22, -0.11, 0, 0.11, 0.22].map((cx, idx) => (
          <mesh
            key={idx}
            position={[cx, 0.0, 0.02]}
            geometry={assets.chainBeadGeo}
            material={assets.goldMat}
          />
        ))}
      </group>
    </group>
  );
};

/**
 * Hero Orion — golden armor, bright blonde hair, emerald hero cape & blue eyes.
 */
export const OrionRig: React.FC<NobleHeroRigProps> = ({
  position,
  rotationY = 0,
  pose,
  eye,
  brow,
  mouth,
  gaze,
  scale = 1,
  visible = true,
  rightHandChild,
}) => {
  return (
    <group
      name="orion_rig_root"
      position={position}
      scale={[scale, scale, scale]}
      visible={visible}
    >
      <CelActorRig
        dna={ORION_DNA}
        position={[0, 0, 0]}
        rotationY={rotationY}
        pose={pose}
        eye={eye}
        brow={brow}
        mouth={mouth}
        gaze={gaze}
        warmRimHex="#ffe596"
        rightHandSocketChild={rightHandChild}
        backSocketChild={<OrionArmorOverlay sway={pose.scarfSway.x} />}
      />
    </group>
  );
};

/**
 * Smug academy noble Lucian — purple hair, navy-crimson gold-button coat,
 * ruby cravat, gold epaulets, smug violet eyes, and billowing noble cape.
 */
export const LucianRig: React.FC<NobleHeroRigProps> = ({
  position,
  rotationY = 0,
  pose,
  eye,
  brow,
  mouth,
  gaze,
  scale = 1,
  visible = true,
  rightHandChild,
}) => {
  return (
    <group
      name="lucian_rig_root"
      position={position}
      scale={[scale, scale, scale]}
      visible={visible}
    >
      <CelActorRig
        dna={LUCIAN_DNA}
        position={[0, 0, 0]}
        rotationY={rotationY}
        pose={pose}
        eye={eye}
        brow={brow}
        mouth={mouth}
        gaze={gaze}
        warmRimHex="#cfa8ff"
        rightHandSocketChild={rightHandChild}
        backSocketChild={<LucianNobleOverlay sway={pose.scarfSway.x} chestYaw={pose.chestRot.y} />}
      />
    </group>
  );
};
