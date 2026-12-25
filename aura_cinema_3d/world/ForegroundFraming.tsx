import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {BiomeForegroundFramingSpec, ForegroundElementKind, WorldFrameState} from './types';

export interface ForegroundFramingProps {
  spec: BiomeForegroundFramingSpec;
  frameState: WorldFrameState;
}

/**
 * Theatrical 3-zone foreground silhouette framing.
 * Anchors dark beveled near-camera arch corners, pillar edges, hanging chains,
 * and gnarled branch silhouettes strictly inside the outer left/right viewport
 * margins so center characters stay 100% unobstructed.
 */
export const ForegroundFraming: React.FC<ForegroundFramingProps> = ({
  spec,
  frameState,
}) => {
  const stoneMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#0c101b',
        roughness: 0.92,
        metalness: 0.08,
      }),
    [],
  );
  const ironMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#11141e',
        roughness: 0.56,
        metalness: 0.78,
      }),
    [],
  );
  const barkMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#0d0f17',
        roughness: 0.96,
        metalness: 0.02,
      }),
    [],
  );

  const geos = useMemo(() => {
    // Upper corner Gothic arch haunch silhouette
    const archShape = new THREE.Shape();
    archShape.moveTo(0, 0);
    archShape.lineTo(1.75, 0);
    archShape.quadraticCurveTo(0.82, -0.34, 0.36, -1.65);
    archShape.lineTo(0, -1.65);
    archShape.closePath();
    const archCorner = new THREE.ExtrudeGeometry(archShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2,
      curveSegments: 10,
    });
    archCorner.translate(0, 0, -0.21);

    // Chipped dark foreground column edge
    const pillarShaft = new THREE.CylinderGeometry(0.42, 0.46, 5.4, 10);
    const pillarBand = new RoundedBoxGeometry(1.06, 0.24, 1.06, 2, 0.04);

    // Forged interlocking chain link
    const chainLink = new THREE.TorusGeometry(0.085, 0.024, 7, 14);
    const chainHook = new THREE.ConeGeometry(0.055, 0.22, 6);

    // Sweeping dark gnarled branch silhouette entering from upper margin
    const mainCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.3, 0.15, 0),
      new THREE.Vector3(0.42, -0.10, 0.06),
      new THREE.Vector3(1.12, -0.34, -0.05),
      new THREE.Vector3(1.62, -0.60, 0.04),
    ]);
    const branchMain = new THREE.TubeGeometry(mainCurve, 14, 0.075, 6, false);

    const subCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.55, -0.14, 0.04),
      new THREE.Vector3(0.92, -0.58, 0.12),
      new THREE.Vector3(1.20, -0.84, 0.08),
    ]);
    const branchSub = new THREE.TubeGeometry(subCurve, 8, 0.036, 5, false);

    const twigCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.96, -0.28, 0.0),
      new THREE.Vector3(1.26, -0.12, -0.08),
      new THREE.Vector3(1.52, -0.18, -0.04),
    ]);
    const branchTwig = new THREE.TubeGeometry(twigCurve, 6, 0.024, 5, false);

    return {
      archCorner,
      pillarShaft,
      pillarBand,
      chainLink,
      chainHook,
      branchMain,
      branchSub,
      branchTwig,
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      stoneMat.dispose();
      ironMat.dispose();
      barkMat.dispose();
    };
  }, [geos, stoneMat, ironMat, barkMat]);

  if (!spec.enabled || spec.elements.length === 0) return null;

  // Compute safe near-camera rig anchored strictly toward the outer left/right margins
  const camPos = frameState.cameraPos ?? [0, 2.2, 8.2];
  const camVec = new THREE.Vector3(camPos[0], camPos[1], camPos[2]);
  const lookTarget = new THREE.Vector3(0, 1.45, 0);
  const toTarget = lookTarget.clone().sub(camVec);
  const distToOrigin = toTarget.length();
  const forward = distToOrigin > 0.01 ? toTarget.clone().normalize() : new THREE.Vector3(0, 0, -1);
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(forward, up);
  if (right.lengthSq() < 0.0001) right.set(1, 0, 0);
  else right.normalize();

  // Pull framing plane forward of the lens by a safe margin so silhouettes frame corners softly
  const frameDist = Math.min(3.6, Math.max(2.1, distToOrigin * 0.44));
  const anchor = camVec.clone().addScaledVector(forward, frameDist);
  const yaw = Math.atan2(camVec.x - anchor.x, camVec.z - anchor.z);

  // Subtle deterministic breeze sway
  const t = frameState.time;
  const bass = Math.max(0, Math.min(1, frameState.subBass));
  const chainSway = Math.sin(t * 1.15) * (0.065 + bass * 0.03) + Math.sin(t * 2.3 + 1.2) * 0.018;
  const branchSway = Math.sin(t * 0.85 + 0.7) * 0.032 + bass * 0.014;

  // Strictly wide lateral clearance so center ~68% of the frame stays wide open
  const lateralMargin = 2.45;

  const renderElement = (kind: ForegroundElementKind, idx: number) => {
    const side = idx % 2 === 0 ? -1 : 1;

    if (kind === 'arch_corner') {
      return (
        <React.Fragment key={`fg-arch-${idx}`}>
          <mesh
            geometry={geos.archCorner}
            material={stoneMat}
            position={[side * (lateralMargin + 0.65), 1.95, 0]}
            scale={[-side, 1, 1]}
          />
          {spec.elements.length === 1 && (
            <mesh
              geometry={geos.archCorner}
              material={stoneMat}
              position={[-side * (lateralMargin + 0.65), 1.95, 0]}
              scale={[side, 1, 1]}
            />
          )}
        </React.Fragment>
      );
    }

    if (kind === 'pillar_edge') {
      return (
        <group key={`fg-pil-${idx}`} position={[side * (lateralMargin + 0.42), 0.15, -0.35]}>
          <mesh geometry={geos.pillarShaft} material={stoneMat} />
          <mesh geometry={geos.pillarBand} material={stoneMat} position={[0, 1.35, 0]} />
          <mesh geometry={geos.pillarBand} material={stoneMat} position={[0, -1.65, 0]} />
        </group>
      );
    }

    if (kind === 'hanging_chain') {
      return (
        <group
          key={`fg-chn-${idx}`}
          position={[side * (lateralMargin - 0.58), 2.15, 0.18]}
          rotation={[0, 0, chainSway * side]}
        >
          {Array.from({length: 12}, (_, li) => (
            <mesh
              key={`cl-${li}`}
              geometry={geos.chainLink}
              material={ironMat}
              position={[0, -li * 0.135, 0]}
              rotation={[0, (li % 2) * (Math.PI / 2), 0]}
            />
          ))}
          <mesh
            geometry={geos.chainHook}
            material={ironMat}
            position={[0, -1.66, 0]}
            rotation={[Math.PI, 0, 0]}
          />
        </group>
      );
    }

    // branch_silhouette
    return (
      <group
        key={`fg-brn-${idx}`}
        position={[side * (lateralMargin + 0.68), 1.65, 0.25]}
        scale={[-side, 1, 1]}
        rotation={[0, 0, branchSway]}
      >
        <mesh geometry={geos.branchMain} material={barkMat} />
        <mesh geometry={geos.branchSub} material={barkMat} />
        <mesh geometry={geos.branchTwig} material={barkMat} />
      </group>
    );
  };

  return (
    <group
      name="foreground-framing"
      position={[anchor.x, anchor.y, anchor.z]}
      rotation={[0, yaw, 0]}
    >
      {spec.elements.map((kind, i) => renderElement(kind, i))}
    </group>
  );
};
