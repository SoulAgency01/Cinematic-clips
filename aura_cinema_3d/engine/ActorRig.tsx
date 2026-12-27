import React, {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {CharacterDNA, HandPose} from './types/characterDNA';
import {applyFresnelRim, createBrushedGoldBump, createFabricMapSet} from './MaterialFactory';
import {
  BrowMode,
  createFaceCanvasTextureV2,
  drawFaceToCanvasV2,
  EyeMode,
  getWheatStrawAnchor,
  MouthCue,
} from './FaceDecalSystem';
import {ActorPose} from './MotionEngine';
import {ModularHair} from './hair/ModularHairCatalog';
import {getOrCreateOutfitUVTexture} from './materials/UvOutfitPainter';

interface EmissiveEyesSpec {
  enabled: boolean;
  colorHex: string;
  intensity: number;
}

interface ActorRigProps {
  dna: CharacterDNA;
  position: [number, number, number];
  rotationY: number;
  pose: ActorPose;
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
  gaze?: [number, number];
  handPose?: HandPose;
  emissiveEyes?: EmissiveEyesSpec;
  headSocketChild?: React.ReactNode;
  leftHandSocketChild?: React.ReactNode;
  rightHandSocketChild?: React.ReactNode;
  backSocketChild?: React.ReactNode;
}

/**
 * Generates a soft radial alpha glow texture for additive emissive eye halos.
 */
function createEyeHaloTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 2, half, half, half);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.28, 'rgba(255, 255, 255, 0.72)');
  g.addColorStop(0.62, 'rgba(255, 255, 255, 0.20)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp emissive eye meshes + soft outer additive halo planes seated ~2mm in front
 * of the head face decal so blazing eyes slice straight through thick indigo fog
 * and reflect crisply in planar marble/puddle floors.
 */
const BlazingEmissiveEyes: React.FC<{
  dna: CharacterDNA;
  spec: EmissiveEyesSpec;
}> = ({dna, spec}) => {
  const {proportions: pr, faceStyle} = dna;
  const planeW = pr.headWidth * 0.90;
  const planeH = pr.headHeight * 0.90;
  const eyeYCanvas = faceStyle === 'stern_glow' ? 468 : 458;
  const eyeLocalY = -0.01 + (0.5 - eyeYCanvas / 1024) * planeH;
  const leftLocalX = ((352 - 512) / 1024) * planeW;
  const rightLocalX = ((672 - 512) / 1024) * planeW;
  // Face decal sits at headDepth * 0.5 + 0.004; seat glowing eyes ~2mm ahead with halo directly behind core
  const haloZ = pr.headDepth * 0.5 + 0.0055;
  const coreZ = pr.headDepth * 0.5 + 0.0068;
  const innerZ = pr.headDepth * 0.5 + 0.0074;

  const assets = useMemo(() => {
    const buildEyeShape = (isRight: boolean, scale = 1.0): THREE.Shape => {
      const s = new THREE.Shape();
      const hw = (faceStyle === 'stern_glow' ? 0.088 : 0.092) * planeW * scale;
      const hhTop = (faceStyle === 'stern_glow' ? 0.022 : 0.018) * planeH * scale;
      const hhBot = (faceStyle === 'stern_glow' ? 0.036 : 0.030) * planeH * scale;
      const innerDip = (faceStyle === 'stern_glow' ? -0.009 : -0.007) * planeH * scale;
      const outerRaise = (faceStyle === 'stern_glow' ? 0.026 : 0.020) * planeH * scale;

      if (isRight) {
        // Inner left corner angled downward, outer right corner sharp & swept up
        s.moveTo(-hw * 0.88, innerDip);
        s.lineTo(hw * 1.02, outerRaise);
        s.lineTo(hw * 0.80, -hhBot);
        s.lineTo(-hw * 0.82, -hhBot * 0.86);
      } else {
        // Outer left corner sharp & swept up, inner right corner angled downward
        s.moveTo(-hw * 1.02, outerRaise);
        s.lineTo(hw * 0.88, innerDip);
        s.lineTo(hw * 0.82, -hhBot * 0.86);
        s.lineTo(-hw * 0.80, -hhBot);
      }
      s.closePath();
      void hhTop;
      return s;
    };

    const leftCoreGeo = new THREE.ShapeGeometry(buildEyeShape(false, 1.0));
    const rightCoreGeo = new THREE.ShapeGeometry(buildEyeShape(true, 1.0));
    const leftInnerGeo = new THREE.ShapeGeometry(buildEyeShape(false, 0.58));
    const rightInnerGeo = new THREE.ShapeGeometry(buildEyeShape(true, 0.58));
    const haloTex = createEyeHaloTexture();

    return {leftCoreGeo, rightCoreGeo, leftInnerGeo, rightInnerGeo, haloTex};
  }, [faceStyle, planeW, planeH]);

  useEffect(() => {
    return () => {
      assets.leftCoreGeo.dispose();
      assets.rightCoreGeo.dispose();
      assets.leftInnerGeo.dispose();
      assets.rightInnerGeo.dispose();
      assets.haloTex.dispose();
    };
  }, [assets]);

  const gain = Math.max(0.6, spec.intensity);
  const coreColor = useMemo(() => {
    const c = new THREE.Color(spec.colorHex);
    c.multiplyScalar(Math.min(3.5, Math.max(1.0, gain)));
    return c;
  }, [spec.colorHex, gain]);

  const hotCoreColor = useMemo(() => {
    const c = new THREE.Color(spec.colorHex).lerp(new THREE.Color('#ffffff'), 0.72);
    c.multiplyScalar(Math.min(3.8, Math.max(1.15, gain * 1.15)));
    return c;
  }, [spec.colorHex, gain]);

  const haloW = planeW * 0.34;
  const haloH = planeH * 0.21;
  const haloOpacity = Math.min(0.95, 0.42 + gain * 0.24);

  return (
    <group>
      {[
        {x: leftLocalX, coreGeo: assets.leftCoreGeo, innerGeo: assets.leftInnerGeo, rotZ: 0.04},
        {x: rightLocalX, coreGeo: assets.rightCoreGeo, innerGeo: assets.rightInnerGeo, rotZ: -0.04},
      ].map((item, idx) => (
        <group key={idx} position={[item.x, eyeLocalY, 0]}>
          {/* Soft outer additive glow halo slicing through fog */}
          <mesh position={[0, 0.004, haloZ]} rotation={[0, 0, item.rotZ]} renderOrder={18}>
            <planeGeometry args={[haloW, haloH]} />
            <meshBasicMaterial
              map={assets.haloTex}
              color={spec.colorHex}
              transparent
              opacity={haloOpacity}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              fog={false}
              toneMapped={false}
            />
          </mesh>
          {/* Crisp emissive colored iris/eye silhouette */}
          <mesh geometry={item.coreGeo} position={[0, 0, coreZ]} renderOrder={19}>
            <meshBasicMaterial
              color={coreColor}
              fog={false}
              toneMapped={false}
            />
          </mesh>
          {/* White-hot inner core for @bromadeitworse anime punch */}
          <mesh geometry={item.innerGeo} position={[0, 0.001, innerZ]} renderOrder={20}>
            <meshBasicMaterial
              color={hotCoreColor}
              fog={false}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/**
 * Contour-hugging curved leather satchel strap wrapping snugly up the back,
 * over Pip's left shoulder, diagonally down across the curved apron front,
 * and directly onto the right-hip leather satchel pouch (ZERO floating gap!).
 */
const PipSatchelStrap: React.FC<{
  torsoWidth: number;
  torsoHeight: number;
  torsoDepth: number;
  leatherHex: string;
}> = ({torsoWidth, torsoHeight, torsoDepth, leatherHex}) => {
  const strapGeo = useMemo(() => {
    const sx = torsoWidth / 0.82;
    const sy = torsoHeight / 0.84;
    const sz = torsoDepth / 0.48;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.42 * sx, 0.19 * sy, -0.06 * sz),
      new THREE.Vector3(0.38 * sx, 0.30 * sy, -0.178 * sz),
      new THREE.Vector3(0.22 * sx, 0.44 * sy, -0.242 * sz),
      new THREE.Vector3(0.00 * sx, 0.60 * sy, -0.248 * sz),
      new THREE.Vector3(-0.22 * sx, 0.76 * sy, -0.225 * sz),
      new THREE.Vector3(-0.29 * sx, 0.845 * sy, -0.12 * sz),
      new THREE.Vector3(-0.30 * sx, 0.850 * sy, 0.00 * sz),
      new THREE.Vector3(-0.29 * sx, 0.822 * sy, 0.145 * sz),
      new THREE.Vector3(-0.24 * sx, 0.71 * sy, 0.272 * sz),
      new THREE.Vector3(-0.12 * sx, 0.59 * sy, 0.308 * sz),
      new THREE.Vector3(0.02 * sx, 0.47 * sy, 0.316 * sz),
      new THREE.Vector3(0.16 * sx, 0.35 * sy, 0.304 * sz),
      new THREE.Vector3(0.30 * sx, 0.255 * sy, 0.258 * sz),
      new THREE.Vector3(0.405 * sx, 0.195 * sy, 0.145 * sz),
      new THREE.Vector3(0.425 * sx, 0.145 * sy, 0.04 * sz),
    ]);
    return new THREE.TubeGeometry(curve, 52, 0.024, 10, false);
  }, [torsoWidth, torsoHeight, torsoDepth]);

  useEffect(() => {
    return () => strapGeo.dispose();
  }, [strapGeo]);

  return (
    <>
      <mesh geometry={strapGeo} castShadow receiveShadow>
        <meshStandardMaterial color={leatherHex} roughness={0.58} metalness={0.06} />
      </mesh>
      {/* Brass strap adjuster buckle seated flush on front diagonal strap */}
      <mesh position={[0.09, 0.415, 0.316]} rotation={[-0.08, 0.22, 0.76]} castShadow>
        <boxGeometry args={[0.064, 0.044, 0.024]} />
        <meshStandardMaterial color="#c99c42" metalness={0.76} roughness={0.32} />
      </mesh>
      {/* Right-hip leather satchel pouch with subtle flap & brass clasp */}
      <group position={[0.42, 0.10, 0.03]} rotation={[0, 0.08, -0.06]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.15, 0.28, 0.30]} />
          <meshStandardMaterial color={leatherHex} roughness={0.54} />
        </mesh>
        <mesh position={[0.012, 0.075, 0]} castShadow>
          <boxGeometry args={[0.148, 0.14, 0.312]} />
          <meshStandardMaterial color={leatherHex} roughness={0.58} />
        </mesh>
        <mesh position={[0.082, 0.015, 0]}>
          <boxGeometry args={[0.018, 0.042, 0.056]} />
          <meshStandardMaterial color="#c99c42" metalness={0.78} roughness={0.30} />
        </mesh>
      </group>
    </>
  );
};

/**
 * Generates a curved cylindrical apron/wrap shell hugging the torso cleanly with zero floating gap.
 */
function buildCurvedWrapGeometry(
  radiusX: number,
  radiusZ: number,
  height: number,
  arcHalfRad: number,
  thickness: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const segs = 24;
  // Outer curve
  for (let i = 0; i <= segs; i++) {
    const a = -arcHalfRad + (i / segs) * (arcHalfRad * 2);
    const x = Math.sin(a) * (radiusX + thickness);
    const y = Math.cos(a) * (radiusZ + thickness);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  // Inner curve return
  for (let i = segs; i >= 0; i--) {
    const a = -arcHalfRad + (i / segs) * (arcHalfRad * 2);
    const x = Math.sin(a) * radiusX;
    const y = Math.cos(a) * radiusZ;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 16,
  });
  // Rotate +90° around X so extrusion runs vertically along Y AND curved front stays on +Z!
  geo.rotateX(Math.PI / 2);
  geo.translate(0, height / 2, 0);
  return geo;
}

/**
 * Classic cinema Roblox R15 beveled cylindrical head (smooth chamfered rim, crisp 28 segs).
 */
function buildR15BeveledHeadGeometry(width: number, height: number): THREE.BufferGeometry {
  const r = width * 0.50;
  const hh = height * 0.50;
  const chamfer = Math.min(r * 0.24, hh * 0.26, 0.105);
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.0, -hh), new THREE.Vector2(r - chamfer, -hh)];
  // Smooth 6-step rounded bottom & top chamfer arc for porcelain R15 highlights
  for (let i = 1; i <= 5; i++) {
    const a = -Math.PI * 0.5 + (i / 6) * (Math.PI * 0.5);
    pts.push(new THREE.Vector2(r - chamfer + Math.cos(a) * chamfer, -hh + chamfer + Math.sin(a) * chamfer));
  }
  pts.push(new THREE.Vector2(r, -hh + chamfer));
  pts.push(new THREE.Vector2(r, hh - chamfer));
  for (let i = 1; i <= 5; i++) {
    const a = (i / 6) * (Math.PI * 0.5);
    pts.push(new THREE.Vector2(r - chamfer + Math.cos(a) * chamfer, hh - chamfer + Math.sin(a) * chamfer));
  }
  pts.push(new THREE.Vector2(r - chamfer, hh));
  pts.push(new THREE.Vector2(0.0, hh));
  const geo = new THREE.LatheGeometry(pts, 44);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Optional blocky-cuff hand style for clean R15 cinema silhouettes (weapon-grip ready).
 */
const BlockyCuffHand: React.FC<{
  skinMat: THREE.Material;
  scale: number;
  pose: HandPose;
}> = ({skinMat, scale, pose}) => {
  const curlTilt = pose === 'fist_brace' || pose === 'sword_grip' ? 0.16 : pose === 'point_accuse' ? -0.10 : 0.04;
  return (
    <group scale={[scale, scale, scale]} rotation={[curlTilt, 0, 0]}>
      <mesh position={[0, -0.02, 0]} material={skinMat} castShadow>
        <boxGeometry args={[0.205, 0.175, 0.205]} />
      </mesh>
      <mesh position={[0, -0.105, 0.032]} material={skinMat} castShadow>
        <boxGeometry args={[0.19, 0.075, 0.145]} />
      </mesh>
    </group>
  );
};

/**
 * Anatomically chiral sculpted stylized hand:
 *   For RIGHT hand (side='right'): medial direction m = -1 (thumb & index sit on -X, facing body!)
 *   For LEFT  hand (side='left'):  medial direction m = +1 (thumb & index sit on +X, facing body!)
 * Finger order strictly runs MEDIAL -> LATERAL:
 *   Index (m * 0.068) -> Middle (m * 0.022) -> Ring (-m * 0.024) -> Pinky (-m * 0.068)
 */
const SculptedHand: React.FC<{
  side: 'left' | 'right';
  pose: HandPose;
  skinMat: THREE.Material;
  scale: number;
}> = ({side, pose, skinMat, scale}) => {
  // Medial unit vector (toward body midline in local palm-facing-forward space)
  const m = side === 'right' ? -1 : 1;

  // Ordered strictly medial (index, adjacent to thumb) -> lateral (pinky)
  const xIndex = m * 0.068;
  const xMiddle = m * 0.022;
  const xRing = -m * 0.024;
  const xPinky = -m * 0.068;

  const fingers: Array<{x: number; len: number; r: number}> = [
    {x: xIndex, len: 0.115, r: 0.032},
    {x: xMiddle, len: 0.125, r: 0.032},
    {x: xRing, len: 0.112, r: 0.030},
    {x: xPinky, len: 0.090, r: 0.027},
  ];

  return (
    <group scale={[scale, scale, scale]}>
      {/* Sculpted rounded palm core */}
      <mesh material={skinMat} castShadow>
        <sphereGeometry args={[0.135, 16, 12]} />
      </mesh>
      <mesh position={[0, -0.045, 0.015]} material={skinMat} scale={[1.05, 1.08, 0.72]} castShadow>
        <sphereGeometry args={[0.122, 14, 10]} />
      </mesh>

      {pose === 'point_accuse' ? (
        <>
          {/* Thumb tucked lightly over the curled middle finger (medial side) */}
          <mesh
            position={[m * 0.088, -0.062, 0.092]}
            rotation={[0.25, 0, -m * 1.15]}
            material={skinMat}
            castShadow
          >
            <capsuleGeometry args={[0.040, 0.088, 6, 10]} />
          </mesh>
          {/* INDEX finger ONLY (adjacent to thumb at xIndex = m * 0.068!) extended straight forward */}
          <mesh
            position={[xIndex, -0.022, 0.185]}
            rotation={[Math.PI / 2 - 0.08, 0, 0]}
            material={skinMat}
            castShadow
          >
            <capsuleGeometry args={[0.038, 0.175, 8, 12]} />
          </mesh>
          {/* Middle, Ring, and Pinky curled cleanly into palm */}
          {[
            {x: xMiddle, len: 0.072},
            {x: xRing, len: 0.068},
            {x: xPinky, len: 0.056},
          ].map((f, idx) => (
            <mesh
              key={idx}
              position={[f.x, -0.105, 0.068]}
              rotation={[1.38, 0, 0]}
              material={skinMat}
              castShadow
            >
              <capsuleGeometry args={[0.032, f.len, 6, 8]} />
            </mesh>
          ))}
        </>
      ) : pose === 'fist_brace' || pose === 'sword_grip' ? (
        <>
          <mesh
            position={[m * 0.095, -0.055, 0.098]}
            rotation={[0.18, 0, -m * 1.05]}
            material={skinMat}
            castShadow
          >
            <capsuleGeometry args={[0.042, 0.088, 6, 10]} />
          </mesh>
          {fingers.map((f, idx) => (
            <mesh
              key={idx}
              position={[f.x, -0.105, 0.066]}
              rotation={[1.45, 0, 0]}
              material={skinMat}
              castShadow
            >
              <capsuleGeometry args={[f.r + 0.002, f.len * 0.62, 6, 8]} />
            </mesh>
          ))}
        </>
      ) : pose === 'open_gesture' || pose === 'shrug_palm' ? (
        <>
          {/* Thumb abducted outward on medial side */}
          <mesh
            position={[m * 0.132, -0.02, 0.045]}
            rotation={[-0.18, 0, -m * 0.88]}
            material={skinMat}
            castShadow
          >
            <capsuleGeometry args={[0.040, 0.092, 6, 10]} />
          </mesh>
          {fingers.map((f, idx) => (
            <mesh
              key={idx}
              position={[f.x * 1.12, -0.135, 0.032]}
              rotation={[pose === 'shrug_palm' ? 0.12 : 0.28, 0, f.x * 1.65]}
              material={skinMat}
              castShadow
            >
              <capsuleGeometry args={[f.r * 0.94, f.len * 0.85, 6, 8]} />
            </mesh>
          ))}
        </>
      ) : (
        /* Relaxed natural curl */
        <>
          <mesh
            position={[m * 0.122, -0.024, 0.056]}
            rotation={[0.24, 0, -m * 0.56]}
            material={skinMat}
            castShadow
          >
            <capsuleGeometry args={[0.040, 0.088, 6, 10]} />
          </mesh>
          {fingers.map((f, idx) => (
            <mesh
              key={idx}
              position={[f.x, -0.115, 0.052]}
              rotation={[0.82, 0, 0]}
              material={skinMat}
              castShadow
            >
              <capsuleGeometry args={[f.r * 0.95, f.len * 0.62, 6, 8]} />
            </mesh>
          ))}
        </>
      )}
    </group>
  );
};

/**
 * Builds a smoothly tapered TubeGeometry along a 3D spline with optional ridge corrugation,
 * keeping triangle areas non-degenerate and vertex normals freshly recomputed.
 */
function createTaperedTubeGeometry(
  curve: THREE.CatmullRomCurve3,
  tubularSegments: number,
  baseRadius: number,
  radialSegments: number,
  taperFn: (u: number) => number,
): THREE.BufferGeometry {
  const geo = new THREE.TubeGeometry(curve, tubularSegments, baseRadius, radialSegments, false);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  const ringStride = radialSegments + 1;

  for (let i = 0; i <= tubularSegments; i++) {
    const u = i / tubularSegments;
    curve.getPointAt(u, center);
    const scale = Math.max(0.02, taperFn(u));
    const baseIdx = i * ringStride;
    for (let j = 0; j < ringStride; j++) {
      const idx = baseIdx + j;
      vertex.fromBufferAttribute(pos, idx);
      vertex.sub(center).multiplyScalar(scale).add(center);
      pos.setXYZ(idx, vertex.x, vertex.y, vertex.z);
    }
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Multi-layered swept wavy hair sculpture (TubeGeometry Bezier ribbons matching cast_renn.png),
 * with optional V3 cheek-framing tapered side locks (sideLockLength).
 */
const SweptWavyHair: React.FC<{
  material: THREE.Material;
  sideLockLength?: number;
}> = ({material, sideLockLength}) => {
  const locks = useMemo(() => {
    const curves = [
      // Crown dome volume sweeping left-to-right
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.22, 0.28, -0.24),
        new THREE.Vector3(-0.08, 0.40, -0.02),
        new THREE.Vector3(0.18, 0.37, 0.18),
        new THREE.Vector3(0.30, 0.24, 0.22),
      ]),
      // Left swept fringe wave
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.02, 0.38, 0.04),
        new THREE.Vector3(-0.18, 0.34, 0.22),
        new THREE.Vector3(-0.33, 0.26, 0.24),
        new THREE.Vector3(-0.38, 0.20, 0.14),
      ]),
      // Signature front center comma-bang curl (tapered tip end cap)
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.06, 0.38, 0.12),
        new THREE.Vector3(-0.01, 0.33, 0.25),
        new THREE.Vector3(-0.05, 0.24, 0.27),
      ]),
      // Upper-right flared wave crest
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.05, 0.41, -0.08),
        new THREE.Vector3(0.16, 0.42, 0.08),
        new THREE.Vector3(0.34, 0.33, 0.13),
        new THREE.Vector3(0.41, 0.23, 0.03),
      ]),
      // Left temple sweep
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.26, 0.26, 0.08),
        new THREE.Vector3(-0.34, 0.15, 0.14),
        new THREE.Vector3(-0.33, -0.02, 0.08),
      ]),
      // Right temple sweep
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.26, 0.26, 0.08),
        new THREE.Vector3(0.34, 0.15, 0.14),
        new THREE.Vector3(0.33, -0.02, 0.08),
      ]),
      // Back nape volume lock
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.0, 0.32, -0.22),
        new THREE.Vector3(0.0, 0.12, -0.32),
        new THREE.Vector3(0.0, -0.08, -0.27),
      ]),
    ];
    const radii = [0.135, 0.105, 0.044, 0.11, 0.072, 0.072, 0.16];
    return curves.map((c, idx) => ({
      geo: new THREE.TubeGeometry(c, 18, radii[idx], 12, false),
      r: radii[idx],
      start: c.getPoint(0),
      end: c.getPoint(1),
    }));
  }, []);

  useEffect(() => {
    return () => locks.forEach((l) => l.geo.dispose());
  }, [locks]);

  const sideLocks = useMemo(() => {
    const len = sideLockLength ?? 0;
    if (len <= 0.01) return [];
    const buildSideLock = (side: -1 | 1, radius: number, lengthFactor: number, zShift: number) => {
      const drop = len * lengthFactor;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.28, 0.21, 0.10 + zShift * 0.5),
        new THREE.Vector3(side * (0.345 - zShift * 0.4), 0.06, 0.185 + zShift),
        new THREE.Vector3(side * (0.32 - zShift * 0.5), 0.16 - drop * 0.56, 0.195 + zShift),
        new THREE.Vector3(side * (0.265 - zShift * 0.6), 0.16 - drop, 0.165 + zShift),
      ]);
      const geo = createTaperedTubeGeometry(
        curve,
        18,
        radius,
        10,
        (u) => Math.max(0.08, (1.0 - u * 0.90) * (0.94 + 0.14 * Math.sin(u * Math.PI))),
      );
      return {geo, r: radius, start: curve.getPointAt(0)};
    };
    return [
      buildSideLock(-1, 0.052, 1.0, 0.0),
      buildSideLock(1, 0.052, 1.0, 0.0),
      buildSideLock(-1, 0.032, 0.80, 0.035),
      buildSideLock(1, 0.032, 0.80, 0.035),
    ];
  }, [sideLockLength]);

  useEffect(() => {
    return () => sideLocks.forEach((l) => l.geo.dispose());
  }, [sideLocks]);

  return (
    <group>
      {/* Solid inner hair cap closing all scalp gaps */}
      <mesh position={[0, 0.22, -0.03]} scale={[1.12, 0.65, 1.06]} material={material} castShadow>
        <sphereGeometry args={[0.345, 24, 16]} />
      </mesh>
      <mesh position={[0, 0.08, -0.17]} scale={[1.02, 0.92, 0.70]} material={material} castShadow>
        <sphereGeometry args={[0.33, 18, 12]} />
      </mesh>
      {/* Forehead hairline base rim */}
      <mesh position={[0, 0.28, 0.11]} scale={[1.16, 0.32, 0.85]} material={material} castShadow>
        <sphereGeometry args={[0.31, 20, 12]} />
      </mesh>
      {locks.map((l, i) => (
        <group key={i}>
          <mesh geometry={l.geo} material={material} castShadow />
          <mesh position={[l.start.x, l.start.y, l.start.z]} material={material} castShadow>
            <sphereGeometry args={[l.r, 12, 10]} />
          </mesh>
          <mesh position={[l.end.x, l.end.y, l.end.z]} material={material} castShadow>
            <sphereGeometry args={[l.r * 0.96, 12, 10]} />
          </mesh>
        </group>
      ))}
      {sideLocks.map((l, i) => (
        <group key={`sidelock_${i}`}>
          <mesh geometry={l.geo} material={material} castShadow />
          <mesh position={[l.start.x, l.start.y, l.start.z]} material={material} castShadow>
            <sphereGeometry args={[l.r * 0.95, 10, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/**
 * V3 Demon King curved obsidian horns with sculpted tapered ridges and crimson magma base glow rings.
 */
const DemonCurvedHorns: React.FC<{magmaHex: string}> = ({magmaHex}) => {
  const assets = useMemo(() => {
    const hornMat = new THREE.MeshStandardMaterial({
      color: '#130f1a',
      roughness: 0.34,
      metalness: 0.30,
    });
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: '#1e1828',
      roughness: 0.42,
      metalness: 0.24,
    });
    const glowColor = new THREE.Color(magmaHex).multiplyScalar(1.65);
    const magmaGlowMat = new THREE.MeshBasicMaterial({
      color: glowColor,
      toneMapped: false,
    });

    const baseRadius = 0.096;
    const taperAt = (u: number) =>
      Math.max(
        0.03,
        Math.pow(1.0 - u, 0.72) * (1.0 + 0.075 * Math.sin(u * Math.PI * 16) * (1.0 - u * 0.85)),
      );

    const zAxis = new THREE.Vector3(0, 0, 1);
    const horns = ([-1, 1] as const).map((side) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.21, 0.23, 0.07),
        new THREE.Vector3(side * 0.34, 0.36, 0.02),
        new THREE.Vector3(side * 0.46, 0.51, -0.07),
        new THREE.Vector3(side * 0.47, 0.69, -0.01),
        new THREE.Vector3(side * 0.37, 0.83, 0.12),
      ]);
      const hornGeo = createTaperedTubeGeometry(curve, 32, baseRadius, 14, taperAt);

      const baseU = 0.19;
      const basePt = curve.getPointAt(baseU);
      const baseTan = curve.getTangentAt(baseU).normalize();
      const baseQuat = new THREE.Quaternion().setFromUnitVectors(zAxis, baseTan);
      const baseGlowGeo = new THREE.TorusGeometry(baseRadius * taperAt(baseU) * 1.05, 0.016, 8, 20);

      const ridges = [0.34, 0.50, 0.66].map((ru) => {
        const pt = curve.getPointAt(ru);
        const tan = curve.getTangentAt(ru).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(zAxis, tan);
        const geo = new THREE.TorusGeometry(baseRadius * taperAt(ru) * 1.03, 0.013 * (1 - ru * 0.42), 8, 18);
        return {
          geo,
          pos: [pt.x, pt.y, pt.z] as [number, number, number],
          quat: [quat.x, quat.y, quat.z, quat.w] as [number, number, number, number],
        };
      });

      return {
        hornGeo,
        baseGlowGeo,
        basePos: [basePt.x, basePt.y, basePt.z] as [number, number, number],
        baseQuat: [baseQuat.x, baseQuat.y, baseQuat.z, baseQuat.w] as [number, number, number, number],
        ridges,
      };
    });

    return {hornMat, ridgeMat, magmaGlowMat, horns};
  }, [magmaHex]);

  useEffect(() => {
    return () => {
      assets.hornMat.dispose();
      assets.ridgeMat.dispose();
      assets.magmaGlowMat.dispose();
      assets.horns.forEach((h) => {
        h.hornGeo.dispose();
        h.baseGlowGeo.dispose();
        h.ridges.forEach((r) => r.geo.dispose());
      });
    };
  }, [assets]);

  return (
    <group>
      {assets.horns.map((h, idx) => (
        <group key={idx}>
          <mesh geometry={h.hornGeo} material={assets.hornMat} castShadow receiveShadow />
          <mesh
            name="horn_magma_glow_ring"
            geometry={h.baseGlowGeo}
            material={assets.magmaGlowMat}
            position={h.basePos}
            quaternion={h.baseQuat}
            userData={{__skipOutline: true, __skipCelOutline: true}}
          />
          {h.ridges.map((r, rIdx) => (
            <mesh
              key={rIdx}
              geometry={r.geo}
              material={assets.ridgeMat}
              position={r.pos}
              quaternion={r.quat}
              castShadow
            />
          ))}
        </group>
      ))}
    </group>
  );
};

/**
 * V3 heavy beveled obsidian shoulder pauldron with sweeping upward dark blades and glowing magma seam.
 */
const ObsidianSpikedPauldron: React.FC<{
  side: 'left' | 'right';
  armorMat: THREE.Material;
  goldMat: THREE.Material;
  magmaHex: string;
}> = ({side, armorMat, goldMat, magmaHex}) => {
  const s = side === 'left' ? -1 : 1;
  const assets = useMemo(() => {
    const mainPlateGeo = new RoundedBoxGeometry(0.36, 0.21, 0.38, 4, 0.045);
    const lowerLameGeo = new RoundedBoxGeometry(0.31, 0.13, 0.34, 3, 0.035);
    const collarTrimGeo = new RoundedBoxGeometry(0.14, 0.055, 0.36, 2, 0.015);

    const makeSweptBladeGeo = (reachX: number, reachY: number, baseW: number) => {
      const shape = new THREE.Shape();
      shape.moveTo(0.02, 0.0);
      shape.quadraticCurveTo(reachX * 0.62, reachY * 0.24, reachX, reachY);
      shape.quadraticCurveTo(reachX * 0.56, reachY * 0.68, baseW, reachY * 0.36);
      shape.lineTo(0.0, reachY * 0.14);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.032,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.009,
        bevelSegments: 2,
      });
      geo.translate(0, 0, -0.016);
      return geo;
    };

    const primaryBladeGeo = makeSweptBladeGeo(0.31, 0.36, 0.09);
    const sideBladeGeo = makeSweptBladeGeo(0.22, 0.24, 0.065);

    const bladeMat = new THREE.MeshStandardMaterial({
      color: '#12101a',
      roughness: 0.34,
      metalness: 0.42,
    });

    const seamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.02, 0.115, -0.14),
      new THREE.Vector3(s * 0.10, 0.125, -0.05),
      new THREE.Vector3(s * 0.14, 0.108, 0.06),
      new THREE.Vector3(s * 0.19, 0.072, 0.15),
    ]);
    const magmaSeamGeo = new THREE.TubeGeometry(seamCurve, 14, 0.011, 6, false);
    const magmaMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(magmaHex).multiplyScalar(1.65),
      toneMapped: false,
    });

    return {
      mainPlateGeo,
      lowerLameGeo,
      collarTrimGeo,
      primaryBladeGeo,
      sideBladeGeo,
      bladeMat,
      magmaSeamGeo,
      magmaMat,
    };
  }, [magmaHex, s]);

  useEffect(() => {
    return () => {
      assets.mainPlateGeo.dispose();
      assets.lowerLameGeo.dispose();
      assets.collarTrimGeo.dispose();
      assets.primaryBladeGeo.dispose();
      assets.sideBladeGeo.dispose();
      assets.bladeMat.dispose();
      assets.magmaSeamGeo.dispose();
      assets.magmaMat.dispose();
    };
  }, [assets]);

  const bladeMirrorRotY = side === 'left' ? Math.PI : 0;

  return (
    <group>
      {/* Main beveled obsidian shoulder plate */}
      <group position={[s * 0.045, 0.02, 0]} rotation={[0, 0, -s * 0.22]}>
        <mesh geometry={assets.mainPlateGeo} material={armorMat} castShadow receiveShadow />
        <mesh position={[-s * 0.12, 0.095, 0]} geometry={assets.collarTrimGeo} material={goldMat} castShadow />
        <mesh
          name="pauldron_magma_glow_seam"
          geometry={assets.magmaSeamGeo}
          material={assets.magmaMat}
          userData={{__skipOutline: true, __skipCelOutline: true}}
        />
      </group>

      {/* Tiered lower armor lame */}
      <mesh
        position={[s * 0.095, -0.09, 0]}
        rotation={[0, 0, -s * 0.36]}
        geometry={assets.lowerLameGeo}
        material={armorMat}
        castShadow
        receiveShadow
      />

      {/* Sweeping upward obsidian blades (positive-determinant mirror via Y rotation) */}
      <group position={[s * 0.07, 0.06, 0]} rotation={[0, bladeMirrorRotY, 0]}>
        <mesh geometry={assets.primaryBladeGeo} material={assets.bladeMat} castShadow />
        <mesh position={[0.02, -0.01, -0.105]} rotation={[-0.16, 0.22, 0]} geometry={assets.sideBladeGeo} material={assets.bladeMat} castShadow />
        <mesh position={[0.02, -0.01, 0.105]} rotation={[0.16, -0.22, 0]} geometry={assets.sideBladeGeo} material={assets.bladeMat} castShadow />
      </group>
    </group>
  );
};

/**
 * V3 thin glowing volcanic magma fissure strips hugging Malakor's obsidian chest & back armor.
 */
const MalakorMagmaVeins: React.FC<{
  torsoWidth: number;
  torsoHeight: number;
  torsoDepth: number;
  magmaHex: string;
}> = ({torsoWidth, torsoHeight, torsoDepth, magmaHex}) => {
  const assets = useMemo(() => {
    const hx = torsoWidth * 0.5;
    const hy = torsoHeight * 0.5;
    const hz = torsoDepth * 0.5;
    const bevelR = 0.095;

    const chestPt = (xNorm: number, yNorm: number, zSign: 1 | -1) => {
      const x = xNorm * hx;
      const y = yNorm * torsoHeight;
      const dx = Math.max(0, Math.abs(x) - (hx - bevelR));
      const dy = Math.max(0, Math.abs(y - hy) - (hy - bevelR));
      const cornerSq = Math.max(0, bevelR * bevelR - dx * dx - dy * dy);
      const z = zSign * (hz - bevelR + Math.sqrt(cornerSq) + 0.006);
      return new THREE.Vector3(x, y, z);
    };

    const paths: THREE.Vector3[][] = [
      // Upper chest center fissures above pendant
      [-1, 1].map((s) => [
        chestPt(s * 0.04, 0.85, 1),
        chestPt(s * 0.12, 0.77, 1),
        chestPt(s * 0.07, 0.70, 1),
        chestPt(s * 0.17, 0.63, 1),
      ]),
      // Lower abdomen center fissures below pendant
      [-1, 1].map((s) => [
        chestPt(s * 0.05, 0.34, 1),
        chestPt(s * 0.14, 0.27, 1),
        chestPt(s * 0.08, 0.21, 1),
        chestPt(s * 0.18, 0.15, 1),
      ]),
      // Outer rib cage magma veins flanking gold lapels
      [-1, 1].map((s) => [
        chestPt(s * 0.68, 0.78, 1),
        chestPt(s * 0.82, 0.67, 1),
        chestPt(s * 0.74, 0.55, 1),
        chestPt(s * 0.90, 0.42, 1),
        chestPt(s * 0.84, 0.28, 1),
      ]),
      // Back armor symmetrical volcanic fissures
      [-1, 1].map((s) => [
        chestPt(s * 0.06, 0.84, -1),
        chestPt(s * 0.28, 0.71, -1),
        chestPt(s * 0.44, 0.56, -1),
        chestPt(s * 0.30, 0.41, -1),
        chestPt(s * 0.58, 0.24, -1),
      ]),
    ].flat();

    const veinGeos = paths.map((pts) => {
      const curve = new THREE.CatmullRomCurve3(pts);
      return new THREE.TubeGeometry(curve, 16, 0.0095, 6, false);
    });

    const magmaMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(magmaHex).multiplyScalar(1.65),
      toneMapped: false,
    });

    return {veinGeos, magmaMat};
  }, [torsoWidth, torsoHeight, torsoDepth, magmaHex]);

  useEffect(() => {
    return () => {
      assets.veinGeos.forEach((g) => g.dispose());
      assets.magmaMat.dispose();
    };
  }, [assets]);

  return (
    <group name="chest_magma_glow_veins" userData={{__skipOutline: true, __skipCelOutline: true}}>
      {assets.veinGeos.map((geo, i) => (
        <mesh
          key={i}
          name="magma_glow_vein"
          geometry={geo}
          material={assets.magmaMat}
          userData={{__skipOutline: true, __skipCelOutline: true}}
        />
      ))}
    </group>
  );
};

/**
 * Builds a flared beveled robe panel shape hanging downward along -Y.
 */
function buildFlaredRobePanelGeo(
  topWidth: number,
  botWidth: number,
  length: number,
  thickness = 0.026,
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-topWidth * 0.5, 0);
  s.lineTo(topWidth * 0.5, 0);
  s.lineTo(botWidth * 0.5, -length);
  s.quadraticCurveTo(0, -length - 0.025, -botWidth * 0.5, -length);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  return geo;
}

/**
 * V3 flared left/right/back midnight-indigo martial lower robe panels with brushed-gold hems
 * hanging cleanly from the hips pivot and swaying subtly with pose.scarfSway.
 */
const VaelenMartialRobeHem: React.FC<{
  torsoWidth: number;
  torsoDepth: number;
  torsoMat: THREE.Material;
  accentMat: THREE.Material;
  accentDarkHex: string;
  goldMat: THREE.Material;
  scarfSway: {x: number; y: number; z: number};
}> = ({torsoWidth, torsoDepth, torsoMat, accentMat, accentDarkHex, goldMat, scarfSway}) => {
  const assets = useMemo(() => {
    const sideLen = 0.60;
    const sideBotW = 0.38;
    const backLen = 0.66;
    const backBotW = 0.41;

    const waistSashGeo = new RoundedBoxGeometry(torsoWidth * 1.00, 0.115, torsoDepth * 1.00, 3, 0.032);
    const sidePanelGeo = buildFlaredRobePanelGeo(0.27, sideBotW, sideLen, 0.024);
    sidePanelGeo.rotateY(Math.PI / 2);

    const backPanelGeo = buildFlaredRobePanelGeo(0.30, backBotW, backLen, 0.024);

    const sideGoldHemGeo = new THREE.BoxGeometry(0.038, 0.044, sideBotW + 0.014);
    const sideAccentLineGeo = new THREE.BoxGeometry(0.034, 0.020, sideBotW - 0.012);
    const backGoldHemGeo = new THREE.BoxGeometry(backBotW + 0.014, 0.046, 0.038);
    const backAccentLineGeo = new THREE.BoxGeometry(backBotW - 0.012, 0.020, 0.034);

    const sashMat = new THREE.MeshStandardMaterial({
      color: accentDarkHex,
      roughness: 0.80,
      metalness: 0.08,
    });

    return {
      sideLen,
      backLen,
      waistSashGeo,
      sidePanelGeo,
      backPanelGeo,
      sideGoldHemGeo,
      sideAccentLineGeo,
      backGoldHemGeo,
      backAccentLineGeo,
      sashMat,
    };
  }, [torsoWidth, torsoDepth, accentDarkHex]);

  useEffect(() => {
    return () => {
      assets.waistSashGeo.dispose();
      assets.sidePanelGeo.dispose();
      assets.backPanelGeo.dispose();
      assets.sideGoldHemGeo.dispose();
      assets.sideAccentLineGeo.dispose();
      assets.backGoldHemGeo.dispose();
      assets.backAccentLineGeo.dispose();
      assets.sashMat.dispose();
    };
  }, [assets]);

  const sidePitch = scarfSway.x * 0.30;
  const sideYaw = scarfSway.y * 0.18;
  const sideFlare = 0.15 + Math.abs(scarfSway.z) * 0.18 + Math.max(0, scarfSway.x) * 0.08;
  const backPitch = 0.21 + scarfSway.x * 0.52;

  return (
    <group>
      {/* Waist martial obi sash & brushed-gold buckle */}
      <mesh position={[0, 0.085, 0]} geometry={assets.waistSashGeo} material={assets.sashMat} castShadow receiveShadow />
      <mesh position={[0, 0.085, torsoDepth * 0.50 + 0.012]} material={goldMat} castShadow>
        <boxGeometry args={[0.14, 0.095, 0.032]} />
      </mesh>

      {/* Left flared martial robe panel + gold hem */}
      <group
        position={[-torsoWidth * 0.475, 0.055, -0.02]}
        rotation={[sidePitch, sideYaw, -sideFlare]}
      >
        <mesh geometry={assets.sidePanelGeo} material={torsoMat} castShadow receiveShadow />
        <mesh position={[0, -assets.sideLen + 0.012, 0]} geometry={assets.sideGoldHemGeo} material={goldMat} castShadow />
        <mesh position={[0, -assets.sideLen + 0.050, 0]} geometry={assets.sideAccentLineGeo} material={accentMat} />
      </group>

      {/* Right flared martial robe panel + gold hem */}
      <group
        position={[torsoWidth * 0.475, 0.055, -0.02]}
        rotation={[sidePitch, sideYaw, sideFlare]}
      >
        <mesh geometry={assets.sidePanelGeo} material={torsoMat} castShadow receiveShadow />
        <mesh position={[0, -assets.sideLen + 0.012, 0]} geometry={assets.sideGoldHemGeo} material={goldMat} castShadow />
        <mesh position={[0, -assets.sideLen + 0.050, 0]} geometry={assets.sideAccentLineGeo} material={accentMat} />
      </group>

      {/* Split back martial coattail panels + gold hems */}
      <group
        position={[-0.19, 0.055, -torsoDepth * 0.46]}
        rotation={[backPitch, 0.10, -0.06 + scarfSway.z * 0.20]}
      >
        <mesh geometry={assets.backPanelGeo} material={torsoMat} castShadow receiveShadow />
        <mesh position={[0, -assets.backLen + 0.012, 0]} geometry={assets.backGoldHemGeo} material={goldMat} castShadow />
        <mesh position={[0, -assets.backLen + 0.052, 0]} geometry={assets.backAccentLineGeo} material={accentMat} />
      </group>
      <group
        position={[0.19, 0.055, -torsoDepth * 0.46]}
        rotation={[backPitch, -0.10, 0.06 + scarfSway.z * 0.20]}
      >
        <mesh geometry={assets.backPanelGeo} material={torsoMat} castShadow receiveShadow />
        <mesh position={[0, -assets.backLen + 0.012, 0]} geometry={assets.backGoldHemGeo} material={goldMat} castShadow />
        <mesh position={[0, -assets.backLen + 0.052, 0]} geometry={assets.backAccentLineGeo} material={accentMat} />
      </group>
    </group>
  );
};

/**
 * Builds a solid beveled ragged tattered demon cape geometry with longitudinal billow curve.
 */
function buildRaggedCapePanelGeo(
  topWidth: number,
  botWidth: number,
  length: number,
  notchCount: number,
  phaseOffset: number,
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-topWidth * 0.5, 0);
  s.lineTo(topWidth * 0.5, 0);
  s.lineTo(botWidth * 0.5, -length * 0.86);

  const steps = notchCount * 2;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = botWidth * 0.5 - u * botWidth;
    const isPeak = i % 2 === 1;
    const jitter = Math.sin(i * 2.1 + phaseOffset) * 0.04;
    const y = -length * (isPeak ? 1.0 + jitter : 0.80 + jitter * 0.5);
    s.lineTo(x, y);
  }

  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.011);

  // Subtle S-curve billow along cape length so silhouette flows in 3D space
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const u = Math.min(1, Math.max(0, -y / length));
    const zWave = Math.sin(u * Math.PI) * 0.055 + Math.sin(u * Math.PI * 2.2 + phaseOffset) * 0.022;
    pos.setZ(i, pos.getZ(i) + zWave);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * V3 dark ragged demon cape billowing behind the shoulders (chest pivot).
 */
const MalakorTatteredCape: React.FC<{
  torsoHeight: number;
  torsoDepth: number;
  capeHex: string;
  accentDarkHex: string;
  scarfSway: {x: number; y: number; z: number};
}> = ({torsoHeight, torsoDepth, capeHex, accentDarkHex, scarfSway}) => {
  const assets = useMemo(() => {
    const mantleBridgeGeo = new RoundedBoxGeometry(0.84, 0.11, 0.24, 3, 0.03);
    const centerCapeGeo = buildRaggedCapePanelGeo(0.62, 0.96, 1.38, 5, 0.4);
    const sideWingGeo = buildRaggedCapePanelGeo(0.34, 0.56, 1.24, 3, 1.6);

    const capeColor = new THREE.Color(capeHex).lerp(new THREE.Color(accentDarkHex), 0.18);
    const capeMat = new THREE.MeshStandardMaterial({
      color: capeColor,
      roughness: 0.90,
      metalness: 0.06,
    });
    const wingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(capeHex).lerp(new THREE.Color('#09070d'), 0.25),
      roughness: 0.92,
      metalness: 0.04,
    });

    return {mantleBridgeGeo, centerCapeGeo, sideWingGeo, capeMat, wingMat};
  }, [capeHex, accentDarkHex]);

  useEffect(() => {
    return () => {
      assets.mantleBridgeGeo.dispose();
      assets.centerCapeGeo.dispose();
      assets.sideWingGeo.dispose();
      assets.capeMat.dispose();
      assets.wingMat.dispose();
    };
  }, [assets]);

  const backZ = -torsoDepth * 0.5;
  const topY = torsoHeight - 0.04;

  return (
    <group>
      {/* Shoulder mantle cowl arching cleanly past backSocket */}
      <mesh
        position={[0, topY + 0.01, backZ - 0.07]}
        rotation={[0.28, 0, 0]}
        geometry={assets.mantleBridgeGeo}
        material={assets.capeMat}
        castShadow
        receiveShadow
      />

      {/* Center tattered demon mantle */}
      <group
        position={[0, topY - 0.02, backZ - 0.14]}
        rotation={[0.22 + scarfSway.x * 0.52, scarfSway.y * 0.20, scarfSway.z * 0.22]}
      >
        <mesh geometry={assets.centerCapeGeo} material={assets.capeMat} castShadow receiveShadow />
      </group>

      {/* Left & Right billowing ragged shoulder cape wings */}
      <group
        position={[-0.34, topY - 0.04, backZ - 0.08]}
        rotation={[0.25 + scarfSway.x * 0.60, 0.22, -0.13 + scarfSway.z * 0.18]}
      >
        <mesh geometry={assets.sideWingGeo} material={assets.wingMat} castShadow receiveShadow />
      </group>
      <group
        position={[0.34, topY - 0.04, backZ - 0.08]}
        rotation={[0.25 + scarfSway.x * 0.60, -0.22, 0.13 + scarfSway.z * 0.18]}
      >
        <mesh geometry={assets.sideWingGeo} material={assets.wingMat} castShadow receiveShadow />
      </group>
    </group>
  );
};

export const ActorRig: React.FC<ActorRigProps> = ({
  dna,
  position,
  rotationY,
  pose,
  eye,
  brow,
  mouth,
  gaze = [0, 0],
  handPose = 'relaxed',
  emissiveEyes,
  headSocketChild,
  leftHandSocketChild,
  rightHandSocketChild,
  backSocketChild,
}) => {
  const {proportions: pr, palette: pal, materialProfile: mp} = dna;
  const isR15 = dna.bodyPreset === 'r15_cinema';
  const useBlockyCuff = dna.handStyle === 'blocky_cuff';

  // Shared smooth beveled geometries
  const geos = useMemo(() => {
    const head = isR15
      ? buildR15BeveledHeadGeometry(pr.headWidth, pr.headHeight)
      : new RoundedBoxGeometry(pr.headWidth, pr.headHeight, pr.headDepth, 5, 0.12);
    const torso = isR15
      ? new RoundedBoxGeometry(pr.torsoWidth, pr.torsoHeight, pr.torsoDepth, 4, 0.068)
      : new RoundedBoxGeometry(pr.torsoWidth, pr.torsoHeight, pr.torsoDepth, 5, 0.095);
    const upperArm = isR15
      ? new RoundedBoxGeometry(0.265, 0.41, 0.265, 3, 0.055)
      : new RoundedBoxGeometry(0.28, 0.40, 0.28, 4, 0.09);
    const forearm = isR15
      ? new RoundedBoxGeometry(0.24, 0.36, 0.24, 3, 0.052)
      : new RoundedBoxGeometry(0.25, 0.35, 0.25, 4, 0.08);
    const thigh = isR15
      ? new RoundedBoxGeometry(0.335, 0.45, 0.335, 3, 0.055)
      : new RoundedBoxGeometry(0.35, 0.44, 0.35, 4, 0.085);
    const shin = isR15
      ? new RoundedBoxGeometry(0.315, 0.39, 0.315, 3, 0.050)
      : new RoundedBoxGeometry(0.33, 0.38, 0.33, 4, 0.075);
    const rFace = Math.max(pr.headWidth, pr.headDepth) * 0.5 + 0.005;
    const faceArc = isR15
      ? new THREE.CylinderGeometry(rFace, rFace, pr.headHeight * 0.80, 24, 1, true, -0.78, 1.56)
      : null;
    return {
      head,
      faceArc,
      torso,
      hips: new RoundedBoxGeometry(pr.torsoWidth * 0.95, 0.24, pr.torsoDepth * 0.95, 4, isR15 ? 0.052 : 0.07),
      upperArm,
      forearm,
      thigh,
      shin,
      boot: new RoundedBoxGeometry(0.36, 0.23, 0.48, 4, isR15 ? 0.058 : 0.08),
      apronWrap: buildCurvedWrapGeometry(pr.torsoWidth * 0.44, pr.torsoDepth * 0.47, pr.torsoHeight * 0.86, 0.96, 0.036),
      scarfTail: new RoundedBoxGeometry(0.17, 0.46, 0.048, 3, 0.02),
    };
  }, [isR15, pr]);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g?.dispose());
    };
  }, [geos]);

  // Cached 1024x1024 procedural 2D UV outfit overlay texture (shared across unique students)
  const outfitUvTex = useMemo(() => {
    return dna.outfitUV ? getOrCreateOutfitUVTexture(dna.outfitUV) : null;
  }, [dna.outfitUV]);

  // Procedural 512x512 PBR Fabric & Skin maps + dual-tone Fresnel rim boost
  const maps = useMemo(() => {
    const torso = createFabricMapSet(mp.torsoFabric, 3, 3);
    const skin = createFabricMapSet('matteVinylSkin', 2, 2);
    const goldBump = createBrushedGoldBump();
    return {torso, skin, goldBump};
  }, [mp.torsoFabric]);

  useEffect(() => {
    return () => {
      maps.torso.dispose();
      maps.skin.dispose();
      maps.goldBump.dispose();
    };
  }, [maps]);

  const mats = useMemo(() => {
    const torso = applyFresnelRim(
      new THREE.MeshStandardMaterial({
        color: pal.torso,
        roughness: mp.torsoRoughness,
        bumpMap: maps.torso.bumpMap,
        bumpScale: mp.torsoBumpScale,
        roughnessMap: maps.torso.roughnessMap,
      }),
      mp.rimColor,
      mp.rimStrength,
      mp.warmBounceStrength,
      `${dna.id}_torso`,
    );

    const accent = applyFresnelRim(
      new THREE.MeshStandardMaterial({
        color: pal.accent,
        roughness: 0.90,
        bumpMap: maps.torso.bumpMap,
        bumpScale: mp.torsoBumpScale * 0.8,
        roughnessMap: maps.torso.roughnessMap,
      }),
      mp.rimColor,
      mp.rimStrength * 0.9,
      mp.warmBounceStrength,
      `${dna.id}_accent`,
    );

    const skin = applyFresnelRim(
      new THREE.MeshStandardMaterial({
        color: pal.skin,
        roughness: mp.skinRoughness,
        bumpMap: maps.skin.bumpMap,
        bumpScale: 0.004,
        roughnessMap: maps.skin.roughnessMap,
      }),
      mp.rimColor,
      mp.rimStrength * 0.55,
      mp.warmBounceStrength * 0.8,
      `${dna.id}_skin`,
    );
    skin.userData.__isSkin = true;

    const hair = applyFresnelRim(
      new THREE.MeshStandardMaterial({
        color: pal.hair,
        roughness: 0.62,
        metalness: 0.03,
      }),
      mp.rimColor,
      mp.rimStrength * 0.62,
      mp.warmBounceStrength * 0.48,
      `${dna.id}_hair_satin`,
    );

    const gold = new THREE.MeshStandardMaterial({
      color: pal.gold,
      metalness: 0.72,
      roughness: 0.30,
      bumpMap: maps.goldBump,
      bumpScale: 0.012,
    });

    const pants = new THREE.MeshStandardMaterial({color: pal.pants, roughness: 0.84});
    const boot = new THREE.MeshStandardMaterial({color: pal.boot, roughness: 0.52, metalness: 0.08});
    const hat = new THREE.MeshStandardMaterial({
      color: pal.hat || '#f2efe8',
      roughness: 0.88,
      bumpMap: maps.torso.bumpMap,
      bumpScale: 0.015,
    });
    const gem = new THREE.MeshStandardMaterial({
      color: pal.gem || '#d41826',
      emissive: dna.v3Extensions?.magmaCrackHex ?? '#58070d',
      emissiveIntensity: dna.v3Extensions?.magmaCrackHex ? 0.95 : 0.65,
      roughness: 0.14,
      metalness: 0.18,
    });

    return {torso, accent, skin, hair, gold, pants, boot, hat, gem};
  }, [dna.id, dna.v3Extensions?.magmaCrackHex, pal, mp, maps]);

  useEffect(() => {
    return () => Object.values(mats).forEach((m) => m.dispose());
  }, [mats]);

  // 1024x1024 Sentient Face Decal CanvasTexture
  const faceObj = useMemo(() => createFaceCanvasTextureV2(), []);
  const lastFaceKey = useRef<string>('');
  useEffect(() => {
    return () => faceObj.texture.dispose();
  }, [faceObj]);

  const gqX = Math.round(gaze[0] * 20) / 20;
  const gqY = Math.round(gaze[1] * 20) / 20;
  const faceKey = `${dna.id}|${eye}|${brow}|${mouth}|${gqX}|${gqY}`;
  if (lastFaceKey.current !== faceKey) {
    drawFaceToCanvasV2(faceObj.ctx, dna, eye, brow, mouth, [gqX, gqY]);
    faceObj.texture.needsUpdate = true;
    lastFaceKey.current = faceKey;
  }

  // Exact mouth-locked wheat straw anchor for Renn
  const straw = getWheatStrawAnchor(mouth);
  const v3 = dna.v3Extensions;
  const royalDepthPad = (pr.torsoDepth - 0.54) * 0.5;

  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={[dna.scale, dna.scale, dna.scale]}>
      {/* Hips anchor (boots grounded cleanly at y = 0) */}
      <group
        position={[pose.hipsPos.x, 0.94 + pose.hipsPos.y, pose.hipsPos.z]}
        rotation={[pose.hipsRot.x, pose.hipsRot.y, pose.hipsRot.z]}
      >
        <mesh geometry={geos.hips} material={mats.pants} castShadow receiveShadow />

        {/* V3 Martial Lower Robe Split Panels */}
        {v3?.robeHemStyle === 'martial_split' && (
          <VaelenMartialRobeHem
            torsoWidth={pr.torsoWidth}
            torsoDepth={pr.torsoDepth}
            torsoMat={mats.torso}
            accentMat={mats.accent}
            accentDarkHex={pal.accentDark}
            goldMat={mats.gold}
            scarfSway={pose.scarfSway}
          />
        )}

        {/* Left Leg */}
        <group position={[-0.20, -0.06, 0]} rotation={[pose.leftHipRot.x, pose.leftHipRot.y, pose.leftHipRot.z]}>
          <mesh position={[0, -0.22, 0]} geometry={geos.thigh} material={mats.pants} castShadow receiveShadow />
          <group position={[0, -0.44, 0]} rotation={[pose.leftShinRot.x, 0, 0]}>
            <mesh position={[0, -0.18, 0]} geometry={geos.shin} material={mats.pants} castShadow receiveShadow />
            <mesh position={[0, -0.34, 0.055]} geometry={geos.boot} material={mats.boot} castShadow receiveShadow />
          </group>
        </group>

        {/* Right Leg */}
        <group position={[0.20, -0.06, 0]} rotation={[pose.rightHipRot.x, pose.rightHipRot.y, pose.rightHipRot.z]}>
          <mesh position={[0, -0.22, 0]} geometry={geos.thigh} material={mats.pants} castShadow receiveShadow />
          <group position={[0, -0.44, 0]} rotation={[pose.rightShinRot.x, 0, 0]}>
            <mesh position={[0, -0.18, 0]} geometry={geos.shin} material={mats.pants} castShadow receiveShadow />
            <mesh position={[0, -0.34, 0.055]} geometry={geos.boot} material={mats.boot} castShadow receiveShadow />
          </group>
        </group>

        {/* Spine -> Chest / Torso (true counter-twist 2-segment upper body) */}
        <group position={[0, 0.12, 0]} rotation={[pose.spineRot.x, pose.spineRot.y, pose.spineRot.z]}>
          <group rotation={[pose.chestRot.x, pose.chestRot.y, pose.chestRot.z]}>
          <mesh
            position={[0, pr.torsoHeight * 0.5, 0]}
            geometry={geos.torso}
            material={mats.torso}
            castShadow
            receiveShadow
          />
          {outfitUvTex && (
            <mesh position={[0, pr.torsoHeight * 0.5, pr.torsoDepth * 0.5 + 0.004]}>
              <planeGeometry args={[pr.torsoWidth * 0.88, pr.torsoHeight * 0.90]} />
              <meshStandardMaterial
                map={outfitUvTex}
                roughness={mp.torsoRoughness}
                metalness={0.04}
                polygonOffset
                polygonOffsetFactor={-1}
              />
            </mesh>
          )}
          {backSocketChild}

          {/* === RENN: Chunky Layered Crimson Scarf + Embossed Gold Brooch === */}
          {dna.outfitPreset === 'knit_scarf_casual' && !dna.outfitUV && (
            <>
              <mesh position={[0, 0.85, 0.02]} rotation={[Math.PI / 2, 0, 0]} material={mats.accent} castShadow>
                <torusGeometry args={[0.32, 0.108, 16, 32]} />
              </mesh>
              <mesh position={[0, 0.76, 0.05]} rotation={[Math.PI / 2.15, 0, 0]} castShadow>
                <torusGeometry args={[0.345, 0.088, 14, 28]} />
                <meshStandardMaterial color={pal.accentDark} roughness={0.92} bumpMap={maps.torso.bumpMap} bumpScale={0.025} />
              </mesh>
              {/* Ribbed hem cuff at waist */}
              <mesh position={[0, 0.06, 0]} material={mats.torso}>
                <boxGeometry args={[pr.torsoWidth + 0.02, 0.11, pr.torsoDepth + 0.02]} />
              </mesh>
              {dna.accessories.scarfBrooch && (
                <group position={[0.16, 0.75, 0.365]} rotation={[Math.PI / 2, 0, 0]}>
                  <mesh material={mats.gold} castShadow>
                    <cylinderGeometry args={[0.066, 0.066, 0.028, 24]} />
                  </mesh>
                  <mesh position={[0, 0.015, 0]} material={mats.gold}>
                    <torusGeometry args={[0.048, 0.008, 8, 20]} />
                  </mesh>
                </group>
              )}
              <group position={[0.09, 0.72, 0.285]} rotation={[pose.scarfSway.x, pose.scarfSway.y, pose.scarfSway.z]}>
                <mesh position={[0, -0.22, 0]} geometry={geos.scarfTail} material={mats.accent} castShadow />
                <mesh position={[0, -0.43, 0]} material={mats.gold}>
                  <boxGeometry args={[0.175, 0.028, 0.054]} />
                </mesh>
              </group>
            </>
          )}

          {/* === PIP: Contour-Wrapped Curved Apron + Snug Belt + Flush Satchel Strap === */}
          {dna.outfitPreset === 'baker_apron_satchel' && (
            <>
              {/* Curved wrap apron hugging torso radius tightly (zero flat paper card!) */}
              <mesh
                position={[0, 0.36, 0.015]}
                geometry={geos.apronWrap}
                material={mats.accent}
                castShadow
                receiveShadow
              />
              {/* Neck-loop straps connecting flush into top corners of curved apron */}
              {[-0.20, 0.20].map((sx, idx) => (
                <mesh key={idx} position={[sx, 0.72, 0.23]} rotation={[0.14, 0, 0]} material={mats.accent} castShadow>
                  <capsuleGeometry args={[0.022, 0.24, 6, 8]} />
                </mesh>
              ))}
              {/* Snug oval-wrapped waist belt hugging torso tightly (zero wide hoop bulge!) */}
              <mesh position={[0, 0.28, 0.0]} scale={[1.06, 1.0, 0.68]} castShadow>
                <cylinderGeometry args={[0.425, 0.425, 0.068, 28]} />
                <meshStandardMaterial color={pal.accentDark} roughness={0.92} bumpMap={maps.torso.bumpMap} bumpScale={0.018} />
              </mesh>
              <mesh position={[-0.02, 0.28, 0.295]} rotation={[0, 0, 0.32]} material={mats.accent}>
                <capsuleGeometry args={[0.028, 0.085, 6, 8]} />
              </mesh>
              <mesh position={[0.03, 0.28, 0.295]} rotation={[0, 0, -0.35]} material={mats.accent}>
                <capsuleGeometry args={[0.026, 0.08, 6, 8]} />
              </mesh>
              {/* Sculpted front pocket seated flush on curved apron */}
              {dna.accessories.apronTools && (
                <group position={[0, 0.10, 0.282]}>
                  <mesh castShadow>
                    <boxGeometry args={[0.38, 0.22, 0.042]} />
                    <meshStandardMaterial color="#bfa983" roughness={0.92} bumpMap={maps.torso.bumpMap} bumpScale={0.016} />
                  </mesh>
                  {/* Wooden rolling pin / spoon */}
                  <mesh position={[-0.09, 0.13, 0.0]} rotation={[0, 0, 0.18]} castShadow>
                    <cylinderGeometry args={[0.024, 0.022, 0.18, 10]} />
                    <meshStandardMaterial color="#a8794c" roughness={0.68} />
                  </mesh>
                  {/* Pastry brush */}
                  <mesh position={[0.10, 0.12, 0.0]} rotation={[0, 0, -0.2]} castShadow>
                    <cylinderGeometry args={[0.018, 0.015, 0.15, 8]} />
                    <meshStandardMaterial color="#916239" roughness={0.7} />
                  </mesh>
                  <mesh position={[0.118, 0.19, 0.0]} rotation={[0, 0, -0.2]}>
                    <boxGeometry args={[0.055, 0.065, 0.025]} />
                    <meshStandardMaterial color="#e0d6bf" roughness={0.95} />
                  </mesh>
                </group>
              )}
              {/* Flush contour-hugging curved leather satchel strap + pouch */}
              {dna.accessories.satchel && (
                <PipSatchelStrap
                  torsoWidth={pr.torsoWidth}
                  torsoHeight={pr.torsoHeight}
                  torsoDepth={pr.torsoDepth}
                  leatherHex={pal.gold}
                />
              )}
            </>
          )}

          {/* === KING: Royal Velvet Robe + Brushed Gold Lapels + Multi-Link Chain + Ruby Pendant === */}
          {dna.outfitPreset === 'royal_velvet_robe' && (
            <>
              {/* High flared gold-trimmed royal collar */}
              <mesh position={[0, 0.94, -0.14]} rotation={[0.28, 0, 0]} material={mats.gold} castShadow>
                <boxGeometry args={[0.92, 0.30, 0.095]} />
              </mesh>
              <mesh position={[-0.44, 0.90, -0.02]} rotation={[0.18, 0.65, 0.28]} material={mats.gold} castShadow>
                <boxGeometry args={[0.18, 0.26, 0.08]} />
              </mesh>
              <mesh position={[0.44, 0.90, -0.02]} rotation={[0.18, -0.65, -0.28]} material={mats.gold} castShadow>
                <boxGeometry args={[0.18, 0.26, 0.08]} />
              </mesh>
              {/* Sculpted beveled gold robe lapels */}
              <mesh position={[-0.27, 0.49, 0.275 + royalDepthPad]} rotation={[0, 0, 0.16]} material={mats.gold} castShadow>
                <boxGeometry args={[0.15, 0.80, 0.045]} />
              </mesh>
              <mesh position={[0.27, 0.49, 0.275 + royalDepthPad]} rotation={[0, 0, -0.16]} material={mats.gold} castShadow>
                <boxGeometry args={[0.15, 0.80, 0.045]} />
              </mesh>
              {/* Heavy multi-link royal gold chain */}
              {[-0.22, -0.14, -0.05, 0.05, 0.14, 0.22].map((cx, i) => (
                <mesh
                  key={i}
                  position={[cx, 0.72 + Math.abs(cx) * 0.28, 0.275 + royalDepthPad + (1 - Math.abs(cx) * 2) * 0.035]}
                  rotation={[0.2, cx * 1.4, (i % 2) * 0.8]}
                  material={mats.gold}
                  castShadow
                >
                  <torusGeometry args={[0.045, 0.016, 8, 14]} />
                </mesh>
              ))}
              {dna.accessories.royalPendant && (
                <group position={[0, 0.50, 0.32 + royalDepthPad]} rotation={[0, 0, Math.PI / 4]}>
                  <mesh material={mats.gold} castShadow>
                    <boxGeometry args={[0.20, 0.20, 0.05]} />
                  </mesh>
                  <mesh position={[0, 0, 0.02]} material={mats.gem}>
                    <boxGeometry args={[0.14, 0.14, 0.045]} />
                  </mesh>
                </group>
              )}
              <mesh position={[0, 0.05, 0.01]}>
                <boxGeometry args={[pr.torsoWidth + 0.04, 0.10, pr.torsoDepth + 0.04]} />
                <meshStandardMaterial color="#382315" roughness={0.62} />
              </mesh>
              <mesh position={[0, 0.05, pr.torsoDepth * 0.54]} material={mats.gold}>
                <boxGeometry args={[0.18, 0.14, 0.04]} />
              </mesh>
            </>
          )}

          {/* V3 Malakor Magma Chest Fissures & Tattered Demon Cape */}
          {v3?.magmaCrackHex && (
            <MalakorMagmaVeins
              torsoWidth={pr.torsoWidth}
              torsoHeight={pr.torsoHeight}
              torsoDepth={pr.torsoDepth}
              magmaHex={v3.magmaCrackHex}
            />
          )}
          {v3?.robeHemStyle === 'tattered_cape' && (
            <MalakorTatteredCape
              torsoHeight={pr.torsoHeight}
              torsoDepth={pr.torsoDepth}
              capeHex={pal.torso}
              accentDarkHex={pal.accentDark}
              scarfSway={pose.scarfSway}
            />
          )}

          {/* Left Arm -> Forearm -> Wrist -> Sculpted Chiral Hand + Socket */}
          <group
            position={[-pr.shoulderWidth, 0.72, 0]}
            rotation={[pose.leftShoulderRot.x, pose.leftShoulderRot.y, pose.leftShoulderRot.z]}
          >
            {v3?.pauldronStyle === 'obsidian_spiked' && (
              <ObsidianSpikedPauldron
                side="left"
                armorMat={mats.torso}
                goldMat={mats.gold}
                magmaHex={v3.magmaCrackHex || pal.accent}
              />
            )}
            <mesh position={[0, -0.17, 0]} geometry={geos.upperArm} material={mats.torso} castShadow receiveShadow />
            <group position={[0, -0.36, 0]} rotation={[pose.leftForearmRot.x, pose.leftForearmRot.y, pose.leftForearmRot.z]}>
              <mesh
                position={[0, -0.15, 0]}
                geometry={geos.forearm}
                material={pal.forearmSkin ? mats.skin : mats.torso}
                castShadow
                receiveShadow
              />
              <group position={[0, -0.33, 0.02]} rotation={[pose.leftWristRot.x, pose.leftWristRot.y, pose.leftWristRot.z]}>
                {useBlockyCuff ? (
                  <BlockyCuffHand skinMat={mats.skin} scale={pr.handScale} pose={pose.leftHandPose ?? handPose} />
                ) : (
                  <SculptedHand side="left" pose={pose.leftHandPose ?? handPose} skinMat={mats.skin} scale={pr.handScale} />
                )}
                {leftHandSocketChild}
              </group>
            </group>
          </group>

          {/* Right Arm -> Forearm -> Wrist -> Sculpted Chiral Hand + Socket */}
          <group
            position={[pr.shoulderWidth, 0.72, 0]}
            rotation={[pose.rightShoulderRot.x, pose.rightShoulderRot.y, pose.rightShoulderRot.z]}
          >
            {v3?.pauldronStyle === 'obsidian_spiked' && (
              <ObsidianSpikedPauldron
                side="right"
                armorMat={mats.torso}
                goldMat={mats.gold}
                magmaHex={v3.magmaCrackHex || pal.accent}
              />
            )}
            <mesh position={[0, -0.17, 0]} geometry={geos.upperArm} material={mats.torso} castShadow receiveShadow />
            <group position={[0, -0.36, 0]} rotation={[pose.rightForearmRot.x, pose.rightForearmRot.y, pose.rightForearmRot.z]}>
              <mesh
                position={[0, -0.15, 0]}
                geometry={geos.forearm}
                material={pal.forearmSkin ? mats.skin : mats.torso}
                castShadow
                receiveShadow
              />
              <group position={[0, -0.33, 0.02]} rotation={[pose.rightWristRot.x, pose.rightWristRot.y, pose.rightWristRot.z]}>
                {useBlockyCuff ? (
                  <BlockyCuffHand skinMat={mats.skin} scale={pr.handScale} pose={pose.rightHandPose ?? handPose} />
                ) : (
                  <SculptedHand side="right" pose={pose.rightHandPose ?? handPose} skinMat={mats.skin} scale={pr.handScale} />
                )}
                {rightHandSocketChild}
              </group>
            </group>
          </group>

          {/* Neck -> Head + FaceDecal v2 + Hair/Hat/Crown + Head Socket */}
          <group position={[0, pr.torsoHeight + 0.02, 0]} rotation={[pose.headRot.x, pose.headRot.y, pose.headRot.z]}>
            <mesh position={[0, 0.04, 0]} material={mats.skin}>
              <cylinderGeometry args={[0.135, 0.16, 0.12, 18]} />
            </mesh>
            <group position={dna.sockets.headSocketOffset}>
              <mesh geometry={geos.head} material={mats.skin} castShadow receiveShadow />

              {/* Gently fitted 1024x1024 FaceDecalPlane (curved cylinder arc on r15_cinema!) */}
              {isR15 && geos.faceArc ? (
                <mesh position={[0, -0.01, 0]} geometry={geos.faceArc} userData={{__skipOutline: true, __skipCelOutline: true}}>
                  <meshBasicMaterial map={faceObj.texture} transparent depthWrite={false} />
                </mesh>
              ) : (
                <mesh position={[0, -0.01, pr.headDepth * 0.5 + 0.004]} userData={{__skipOutline: true, __skipCelOutline: true}}>
                  <planeGeometry args={[pr.headWidth * 0.90, pr.headHeight * 0.90]} />
                  <meshBasicMaterial map={faceObj.texture} transparent depthWrite={false} />
                </mesh>
              )}

              {/* Optional blazing emissive eyes slicing cleanly through fog */}
              {emissiveEyes?.enabled && <BlazingEmissiveEyes dna={dna} spec={emissiveEyes} />}

              {/* Optional Modular 10-Style Hair Catalog (never forces spiky_polygonal!) */}
              {dna.modularHairStyle && (
                <ModularHair
                  style={dna.modularHairStyle}
                  baseHex={pal.hair}
                  tipHex={dna.modularHairTipHex}
                  headWidth={pr.headWidth}
                  headHeight={pr.headHeight}
                  headDepth={pr.headDepth}
                />
              )}

              {/* Legacy Hair Presets (suppressed when modularHairStyle is specified) */}
              {!dna.modularHairStyle && dna.hairPreset === 'swept_wavy' && (
                <SweptWavyHair material={mats.hair} sideLockLength={v3?.sideLockLength} />
              )}

              {/* V3 Demon Curved Horns */}
              {v3?.hornStyle === 'demon_curved' && (
                <DemonCurvedHorns magmaHex={v3.magmaCrackHex || pal.accent} />
              )}

              {!dna.modularHairStyle && dna.hairPreset === 'short_side_locks' && (
                <>
                  {/* Soft rounded side locks hugging Pip's rounded head (zero square earmuff slabs!) */}
                  <mesh position={[-0.315, 0.07, -0.05]} rotation={[0.08, 0, 0.12]} material={mats.hair} castShadow>
                    <capsuleGeometry args={[0.068, 0.22, 8, 12]} />
                  </mesh>
                  <mesh position={[0.315, 0.07, -0.05]} rotation={[0.08, 0, -0.12]} material={mats.hair} castShadow>
                    <capsuleGeometry args={[0.068, 0.22, 8, 12]} />
                  </mesh>
                  <mesh position={[0, 0.12, -0.22]} scale={[0.98, 0.72, 0.55]} material={mats.hair} castShadow>
                    <sphereGeometry args={[0.32, 16, 12]} />
                  </mesh>
                </>
              )}

              {!dna.modularHairStyle && dna.hairPreset === 'royal_short' && (
                <mesh position={[0, 0.22, -0.05]} scale={[1.05, 0.52, 0.98]} material={mats.hair} castShadow>
                  <sphereGeometry args={[0.34, 18, 12]} />
                </mesh>
              )}

              {/* Hat Presets */}
              {dna.hatPreset === 'bakers_toque' && (
                <group position={[0, 0.24, 0.0]} scale={[1.09, 1.0, 0.98]}>
                  {/* Wide oval-fit snug hat band covering rounded forehead corners cleanly */}
                  <mesh material={mats.hat} castShadow>
                    <cylinderGeometry args={[0.425, 0.415, 0.22, 32]} />
                  </mesh>
                  {/* Multi-lobed sculpted pleated baker's puff */}
                  <mesh position={[0, 0.22, -0.02]} scale={[1.28, 0.68, 1.18]} material={mats.hat} castShadow>
                    <sphereGeometry args={[0.36, 22, 16]} />
                  </mesh>
                  <mesh position={[-0.22, 0.20, 0.06]} scale={[0.95, 0.72, 0.9]} material={mats.hat} castShadow>
                    <sphereGeometry args={[0.21, 14, 10]} />
                  </mesh>
                  <mesh position={[0.22, 0.20, 0.04]} scale={[0.95, 0.72, 0.9]} material={mats.hat} castShadow>
                    <sphereGeometry args={[0.20, 14, 10]} />
                  </mesh>
                  <mesh position={[0.02, 0.24, 0.14]} scale={[1.1, 0.65, 0.85]} material={mats.hat} castShadow>
                    <sphereGeometry args={[0.21, 14, 10]} />
                  </mesh>
                </group>
              )}

              {dna.hatPreset === 'royal_crown' && (
                <group position={[0, 0.26, 0]} scale={[1.08, 1.0, 0.99]}>
                  {/* Chunky faceted imperial gold band enclosing entire forehead cleanly */}
                  <mesh material={mats.gold} castShadow>
                    <cylinderGeometry args={[0.445, 0.425, 0.24, 16]} />
                  </mesh>
                  {/* Closed royal crimson velvet inner crown cap (zero hollow hole on overhead drone shots!) */}
                  <mesh position={[0, 0.08, 0]} scale={[1.0, 0.55, 1.0]} material={mats.torso} castShadow>
                    <sphereGeometry args={[0.405, 18, 12]} />
                  </mesh>
                  <mesh position={[0, 0.05, 0]} material={mats.gold}>
                    <cylinderGeometry args={[0.415, 0.415, 0.04, 16]} />
                  </mesh>
                  {/* Beveled gold rim molding */}
                  <mesh position={[0, -0.11, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.gold}>
                    <torusGeometry args={[0.43, 0.03, 10, 28]} />
                  </mesh>
                  {/* Sculpted crown points seated around circumference */}
                  {[0, 1, 2, 3, 4, 5].map((idx) => {
                    const ang = (idx / 6) * Math.PI * 2;
                    return (
                      <group key={idx} position={[Math.sin(ang) * 0.37, 0.21, Math.cos(ang) * 0.37]} rotation={[0, ang, 0]}>
                        <mesh material={mats.gold} castShadow>
                          <coneGeometry args={[0.135, idx === 0 ? 0.32 : 0.24, 4]} />
                        </mesh>
                        <mesh position={[0, idx === 0 ? 0.16 : 0.12, 0]} material={mats.gold}>
                          <octahedronGeometry args={[idx === 0 ? 0.058 : 0.04]} />
                        </mesh>
                      </group>
                    );
                  })}
                  {/* Recessed center & side crimson ruby gems */}
                  {[0, -Math.PI / 2, Math.PI / 2].map((ang, i) => (
                    <mesh
                      key={i}
                      position={[Math.sin(ang) * 0.445, 0.02, Math.cos(ang) * 0.445]}
                      rotation={[0, ang, Math.PI / 4]}
                      material={mats.gem}
                    >
                      <boxGeometry args={[i === 0 ? 0.125 : 0.09, i === 0 ? 0.125 : 0.09, 0.048]} />
                    </mesh>
                  ))}
                </group>
              )}

              {/* King's sculpted beveled dark beard contoured cleanly BELOW mouth line (sealed center) */}
              {dna.accessories.royalBeard && (
                <group position={[0, -0.275, 0.14]}>
                  <mesh scale={[0.78, 0.16, 0.44]} material={mats.hair} castShadow>
                    <boxGeometry />
                  </mesh>
                  {[-0.24, -0.08, 0.08, 0.24].map((bx, i) => (
                    <mesh
                      key={i}
                      position={[bx, -0.03, 0.165]}
                      rotation={[0.14, bx * 0.28, 0]}
                      material={mats.hair}
                      castShadow
                    >
                      <boxGeometry args={[0.18, 0.16, 0.11]} />
                    </mesh>
                  ))}
                  {/* Side jaw beard connectors */}
                  <mesh position={[-0.31, 0.06, 0.04]} rotation={[0, 0, -0.16]} material={mats.hair} castShadow>
                    <boxGeometry args={[0.14, 0.22, 0.34]} />
                  </mesh>
                  <mesh position={[0.31, 0.06, 0.04]} rotation={[0, 0, 0.16]} material={mats.hair} castShadow>
                    <boxGeometry args={[0.14, 0.22, 0.34]} />
                  </mesh>
                </group>
              )}

              {/* Renn's Mouth-Coupled 3D Golden Wheat Straw (angles FORWARD so stem never clips cheek!) */}
              {dna.accessories.wheatStraw && (
                <group position={straw.offset} rotation={[0.08, -0.26, straw.rotZ]}>
                  <mesh position={[0.16, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.009, 0.007, 0.32, 8]} />
                    <meshStandardMaterial color="#e6c46c" roughness={0.55} />
                  </mesh>
                  {[0.28, 0.315, 0.35].map((wx, i) => (
                    <group key={i} position={[wx, 0, 0]}>
                      <mesh position={[0, 0.015, 0]} rotation={[0, 0, 0.45]}>
                        <capsuleGeometry args={[0.012, 0.032, 4, 6]} />
                        <meshStandardMaterial color="#d8ae48" roughness={0.62} />
                      </mesh>
                      <mesh position={[0, -0.015, 0]} rotation={[0, 0, -0.45]}>
                        <capsuleGeometry args={[0.012, 0.032, 4, 6]} />
                        <meshStandardMaterial color="#c99f3c" roughness={0.62} />
                      </mesh>
                    </group>
                  ))}
                </group>
              )}

              {headSocketChild}
            </group>
          </group>
          </group>
        </group>
      </group>
    </group>
  );
};
