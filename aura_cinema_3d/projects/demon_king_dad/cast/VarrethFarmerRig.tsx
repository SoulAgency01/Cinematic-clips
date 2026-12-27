import React, { useEffect, useMemo } from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import { CharacterDNA } from '../../../engine/types/characterDNA';
import { ActorPose } from '../../../engine/ChoreographyLibrary';
import { BrowMode, EyeMode, MouthCue } from '../../../engine/FaceDecalSystem';
import { CelActorRig } from '../../../v4/actors/CelActorRig';
import varrethFarmerJson from './varreth_farmer.json';

const VARRETH_FARMER_DNA = varrethFarmerJson as CharacterDNA;

export interface VarrethFarmerRigProps {
  position: [number, number, number];
  rotationY?: number;
  pose: ActorPose;
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
  gaze?: [number, number];
  showSockAndStraw?: boolean;
  showHorns?: boolean;
  leftHandChild?: React.ReactNode;
  rightHandChild?: React.ReactNode;
  visible?: boolean;
}

/**
 * Builds a closed outward-facing tapered curved horn BufferGeometry along a spline.
 */
function buildTaperedHornGeo(
  curve: THREE.CatmullRomCurve3,
  tubularSegs: number,
  baseRadius: number,
  radialSegs: number,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const stride = radialSegs + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs;
    const p = curve.getPointAt(u);
    const n = frames.normals[i];
    const b = frames.binormals[i];
    const ridgeMod = 1.0 + 0.065 * Math.sin(u * Math.PI * 16) * (1.0 - u * 0.85);
    const r = Math.max(0.004, baseRadius * Math.pow(1.0 - u, 0.72) * ridgeMod);

    for (let j = 0; j <= radialSegs; j++) {
      const v = j / radialSegs;
      const theta = v * Math.PI * 2;
      const cx = Math.cos(theta);
      const sy = Math.sin(theta);
      positions.push(
        p.x + r * (cx * n.x + sy * b.x),
        p.y + r * (cx * n.y + sy * b.y),
        p.z + r * (cx * n.z + sy * b.z),
      );
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const d = i * stride + (j + 1);
      const bIdx = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      indices.push(a, d, bIdx, bIdx, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const FarmerHornsAndDecor: React.FC<{
  showHorns: boolean;
  showSockAndStraw: boolean;
}> = ({ showHorns, showSockAndStraw }) => {
  const assets = useMemo(() => {
    const baseRadius = 0.092;
    const zAxis = new THREE.Vector3(0, 0, 1);

    const hornMat = new THREE.MeshStandardMaterial({
      color: '#16131d',
      roughness: 0.36,
      metalness: 0.24,
    });
    const goldBandMat = new THREE.MeshStandardMaterial({
      color: '#d8a642',
      roughness: 0.28,
      metalness: 0.80,
    });
    const redSockMat = new THREE.MeshStandardMaterial({
      color: '#d42836',
      roughness: 0.88,
      metalness: 0.02,
    });
    const whiteSockMat = new THREE.MeshStandardMaterial({
      color: '#f5f1e6',
      roughness: 0.90,
      metalness: 0.0,
    });
    const strawLightMat = new THREE.MeshStandardMaterial({
      color: '#efd16c',
      roughness: 0.72,
      metalness: 0.02,
    });
    const strawDarkMat = new THREE.MeshStandardMaterial({
      color: '#cda03a',
      roughness: 0.78,
      metalness: 0.02,
    });

    const horns = ([-1, 1] as const).map((side) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.20, 0.21, 0.06),
        new THREE.Vector3(side * 0.35, 0.37, 0.02),
        new THREE.Vector3(side * 0.50, 0.57, -0.06),
        new THREE.Vector3(side * 0.49, 0.79, -0.02),
        new THREE.Vector3(side * 0.37, 0.95, 0.10),
      ]);
      const hornGeo = buildTaperedHornGeo(curve, 32, baseRadius, 14);

      const bands = [0.22, 0.48].map((bu) => {
        const pt = curve.getPointAt(bu);
        const tan = curve.getTangentAt(bu).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(zAxis, tan);
        const r = baseRadius * Math.pow(1.0 - bu, 0.72) * 1.07;
        const geo = new THREE.TorusGeometry(r, 0.017, 10, 22);
        return {
          geo,
          pos: [pt.x, pt.y, pt.z] as [number, number, number],
          quat: [quat.x, quat.y, quat.z, quat.w] as [number, number, number, number],
        };
      });

      const hangPt = curve.getPointAt(0.76);
      return {
        side,
        hornGeo,
        bands,
        hangPos: [hangPt.x, hangPt.y, hangPt.z] as [number, number, number],
      };
    });

    const sockBandGeo = new THREE.CylinderGeometry(0.056, 0.054, 0.058, 16);
    const sockCuffGeo = new THREE.TorusGeometry(0.058, 0.016, 10, 18);
    const sockHeelGeo = new THREE.SphereGeometry(0.054, 12, 10);
    const sockToeGeo = new THREE.CapsuleGeometry(0.048, 0.095, 8, 12);
    const strawGeo = new THREE.CylinderGeometry(0.0085, 0.0055, 0.24, 6);

    const strawPieces: Array<{ pos: [number, number, number]; rot: [number, number, number]; light: boolean }> = [
      { pos: [-0.08, 0.34, 0.08], rot: [0.35, 0.2, 0.72], light: true },
      { pos: [-0.04, 0.36, 0.05], rot: [-0.22, 0.4, 0.42], light: false },
      { pos: [0.02, 0.35, 0.09], rot: [0.48, -0.35, -0.28], light: true },
      { pos: [0.07, 0.33, 0.04], rot: [-0.15, -0.2, -0.82], light: false },
      { pos: [-0.18, 0.29, 0.09], rot: [0.55, 0.1, 1.05], light: true },
      { pos: [-0.13, 0.32, 0.02], rot: [-0.45, 0.3, 0.58], light: false },
      { pos: [0.11, 0.31, 0.11], rot: [0.62, -0.25, -0.64], light: true },
    ];

    return {
      hornMat,
      goldBandMat,
      redSockMat,
      whiteSockMat,
      strawLightMat,
      strawDarkMat,
      horns,
      sockBandGeo,
      sockCuffGeo,
      sockHeelGeo,
      sockToeGeo,
      strawGeo,
      strawPieces,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.hornMat.dispose();
      assets.goldBandMat.dispose();
      assets.redSockMat.dispose();
      assets.whiteSockMat.dispose();
      assets.strawLightMat.dispose();
      assets.strawDarkMat.dispose();
      assets.horns.forEach((h) => {
        h.hornGeo.dispose();
        h.bands.forEach((b) => b.geo.dispose());
      });
      assets.sockBandGeo.dispose();
      assets.sockCuffGeo.dispose();
      assets.sockHeelGeo.dispose();
      assets.sockToeGeo.dispose();
      assets.strawGeo.dispose();
    };
  }, [assets]);

  const leftHorn = assets.horns[0];

  return (
    <group name="varreth_farmer_head_decor">
      {/* Tall curved black horns with gold bands */}
      {showHorns &&
        assets.horns.map((h) => (
          <group key={h.side} name={`varreth_farmer_horn_${h.side < 0 ? 'left' : 'right'}`}>
            <mesh geometry={h.hornGeo} material={assets.hornMat} castShadow receiveShadow />
            {h.bands.map((b, bIdx) => (
              <mesh
                key={bIdx}
                geometry={b.geo}
                material={assets.goldBandMat}
                position={b.pos}
                quaternion={b.quat}
                castShadow
              />
            ))}
          </group>
        ))}

      {/* Red-and-white striped sock draped off left horn (-X side) + golden straw tuft */}
      {showSockAndStraw && (
        <>
          <group
            name="varreth_horn_striped_sock"
            position={[leftHorn.hangPos[0] - 0.015, leftHorn.hangPos[1] + 0.015, leftHorn.hangPos[2] + 0.01]}
            rotation={[0.14, 0.22, -0.34]}
          >
            {/* Plush white cuff hugging the upper left horn */}
            <mesh position={[0, 0.01, 0]} rotation={[Math.PI * 0.5, 0, 0]} geometry={assets.sockCuffGeo} material={assets.whiteSockMat} castShadow />
            {/* Alternating red & white sock tube stripes hanging downward */}
            {[0, 1, 2, 3, 4].map((idx) => (
              <mesh
                key={idx}
                position={[0, -0.028 - idx * 0.056, 0]}
                geometry={assets.sockBandGeo}
                material={idx % 2 === 0 ? assets.redSockMat : assets.whiteSockMat}
                castShadow
              />
            ))}
            {/* Red heel */}
            <mesh position={[0, -0.305, 0.004]} geometry={assets.sockHeelGeo} material={assets.redSockMat} castShadow />
            {/* Hanging curved striped foot + red toe */}
            <mesh
              position={[-0.078, -0.325, 0.035]}
              rotation={[0.25, -0.32, Math.PI * 0.44]}
              geometry={assets.sockToeGeo}
              material={assets.whiteSockMat}
              castShadow
            />
            <mesh
              position={[-0.145, -0.340, 0.056]}
              scale={[0.92, 0.85, 0.92]}
              geometry={assets.sockHeelGeo}
              material={assets.redSockMat}
              castShadow
            />
          </group>

          {/* Tiny golden straw tuft tucked into hair/horn base */}
          <group name="varreth_golden_straw_tuft">
            {assets.strawPieces.map((st, idx) => (
              <mesh
                key={idx}
                position={st.pos}
                rotation={st.rot}
                geometry={assets.strawGeo}
                material={st.light ? assets.strawLightMat : assets.strawDarkMat}
                castShadow
              />
            ))}
          </group>
        </>
      )}
    </group>
  );
};

/**
 * Varreth in his peaceful farmer attire (silver hair, piercing red eyes,
 * cream tunic, tan apron) wrapping CelActorRig with optional curved black horns,
 * gold bands, and red-and-white striped sock + straw tuft.
 */
export const VarrethFarmerRig: React.FC<VarrethFarmerRigProps> = ({
  position,
  rotationY = 0,
  pose,
  eye,
  brow,
  mouth,
  gaze = [0, 0],
  showSockAndStraw = false,
  showHorns = true,
  leftHandChild,
  rightHandChild,
  visible = true,
}) => {
  return (
    <CelActorRig
      dna={VARRETH_FARMER_DNA}
      position={position}
      rotationY={rotationY}
      pose={pose}
      eye={eye}
      brow={brow}
      mouth={mouth}
      gaze={gaze}
      visible={visible}
      warmRimHex="#ffe6b5"
      headSocketChild={
        showHorns || showSockAndStraw ? (
          <FarmerHornsAndDecor showHorns={showHorns} showSockAndStraw={showSockAndStraw} />
        ) : undefined
      }
      leftHandSocketChild={leftHandChild}
      rightHandSocketChild={rightHandChild}
    />
  );
};
