import React, { useEffect, useMemo } from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CharacterDNA } from '../../../engine/types/characterDNA';
import { ActorPose } from '../../../engine/ChoreographyLibrary';
import { BrowMode, EyeMode, MouthCue } from '../../../engine/FaceDecalSystem';
import { CelActorRig } from '../../../v4/actors/CelActorRig';
import { CelStyleProfile } from '../../../v3/types';
import varrethDemonJson from './varreth_demon_king.json';

const VARRETH_DEMON_DNA = varrethDemonJson as CharacterDNA;

const DEMON_KING_CEL_PROFILE: CelStyleProfile = {
  enabled: true,
  rampSteps: 3,
  outlineThicknessPx: 2.05,
  outlineHex: '#12070c',
  maxVfxTintBlend: 0.16,
  rimStrength: 0.44,
  faceShadowStability: 0.88,
  hitFlashMode: 'rim_preserved',
};

const SKIP_OUTLINE = { __skipOutline: true, __skipCelOutline: true };

export interface VarrethDemonRigProps {
  position: [number, number, number];
  rotationY?: number;
  pose: ActorPose;
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
  shadowGiantMode?: boolean;
  gauntletFire?: number;
  tSec: number;
  scale?: number;
  visible?: boolean;
}

/**
 * Closed outward-facing tapered curved horn BufferGeometry along a spline.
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
    const ridgeMod = 1.0 + 0.08 * Math.sin(u * Math.PI * 16) * (1.0 - u * 0.82);
    const r = Math.max(0.005, baseRadius * Math.pow(1.0 - u, 0.70) * ridgeMod);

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

/**
 * Generates a billowing scalloped cape panel with optional forward/back S-wave curvature.
 */
function buildCapePanelGeo(
  topWidth: number,
  botWidth: number,
  length: number,
  thickness: number,
  notchCount: number,
  phaseOffset: number,
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-topWidth * 0.5, 0);
  s.lineTo(topWidth * 0.5, 0);
  s.lineTo(botWidth * 0.5, -length * 0.88);

  const steps = notchCount * 2;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = botWidth * 0.5 - u * botWidth;
    const isPeak = i % 2 === 1;
    const jitter = Math.sin(i * 1.9 + phaseOffset) * 0.035;
    const y = -length * (isPeak ? 1.0 + jitter : 0.84 + jitter * 0.5);
    s.lineTo(x, y);
  }
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);

  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const u = Math.min(1, Math.max(0, -y / length));
    const zWave = Math.sin(u * Math.PI) * 0.08 + Math.sin(u * Math.PI * 2.1 + phaseOffset) * 0.03;
    pos.setZ(i, pos.getZ(i) + zWave);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

const DemonRoyalHorns: React.FC = () => {
  const assets = useMemo(() => {
    const baseRadius = 0.104;
    const zAxis = new THREE.Vector3(0, 0, 1);

    const hornMat = new THREE.MeshStandardMaterial({
      color: '#110c17',
      roughness: 0.30,
      metalness: 0.34,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#d8a642',
      roughness: 0.26,
      metalness: 0.82,
    });
    const glowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ff2236').multiplyScalar(2.1),
      toneMapped: false,
    });

    const horns = ([-1, 1] as const).map((side) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.21, 0.22, 0.06),
        new THREE.Vector3(side * 0.38, 0.39, 0.02),
        new THREE.Vector3(side * 0.55, 0.62, -0.08),
        new THREE.Vector3(side * 0.54, 0.88, -0.02),
        new THREE.Vector3(side * 0.40, 1.08, 0.13),
      ]);
      const hornGeo = buildTaperedHornGeo(curve, 36, baseRadius, 14);

      const collarAt = (u: number, scaleMult: number, tube: number) => {
        const pt = curve.getPointAt(u);
        const tan = curve.getTangentAt(u).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(zAxis, tan);
        const r = baseRadius * Math.pow(1.0 - u, 0.70) * scaleMult;
        return {
          geo: new THREE.TorusGeometry(r, tube, 10, 22),
          pos: [pt.x, pt.y, pt.z] as [number, number, number],
          quat: [quat.x, quat.y, quat.z, quat.w] as [number, number, number, number],
        };
      };

      return {
        side,
        hornGeo,
        goldCollar: collarAt(0.20, 1.08, 0.019),
        glowRing: collarAt(0.32, 1.05, 0.014),
      };
    });

    return { hornMat, goldMat, glowMat, horns };
  }, []);

  useEffect(() => {
    return () => {
      assets.hornMat.dispose();
      assets.goldMat.dispose();
      assets.glowMat.dispose();
      assets.horns.forEach((h) => {
        h.hornGeo.dispose();
        h.goldCollar.geo.dispose();
        h.glowRing.geo.dispose();
      });
    };
  }, [assets]);

  return (
    <group name="demon_king_royal_horns">
      {assets.horns.map((h) => (
        <group key={h.side}>
          <mesh geometry={h.hornGeo} material={assets.hornMat} castShadow receiveShadow />
          <mesh
            geometry={h.goldCollar.geo}
            material={assets.goldMat}
            position={h.goldCollar.pos}
            quaternion={h.goldCollar.quat}
            castShadow
          />
          <mesh
            geometry={h.glowRing.geo}
            material={assets.glowMat}
            position={h.glowRing.pos}
            quaternion={h.glowRing.quat}
            userData={SKIP_OUTLINE}
          />
        </group>
      ))}
    </group>
  );
};

const DemonCrimsonCape: React.FC<{ tSec: number }> = ({ tSec }) => {
  const assets = useMemo(() => {
    const mantleGeo = new RoundedBoxGeometry(1.04, 0.14, 0.28, 3, 0.04);
    const centerGeo = buildCapePanelGeo(0.74, 1.24, 1.56, 0.028, 5, 0.35);
    const centerEdgeGeo = buildCapePanelGeo(0.80, 1.33, 1.61, 0.014, 5, 0.35);
    const wingGeo = buildCapePanelGeo(0.38, 0.68, 1.40, 0.024, 3, 1.45);
    const wingEdgeGeo = buildCapePanelGeo(0.43, 0.74, 1.45, 0.012, 3, 1.45);
    const claspGeo = new THREE.OctahedronGeometry(0.052, 0);

    const outerMat = new THREE.MeshStandardMaterial({ color: '#18111e', roughness: 0.86, metalness: 0.08 });
    const crimsonEdgeMat = new THREE.MeshStandardMaterial({
      color: '#a61928',
      emissive: '#3e060e',
      emissiveIntensity: 0.55,
      roughness: 0.72,
      metalness: 0.12,
    });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#d8a642', roughness: 0.28, metalness: 0.82 });

    return { mantleGeo, centerGeo, centerEdgeGeo, wingGeo, wingEdgeGeo, claspGeo, outerMat, crimsonEdgeMat, goldMat };
  }, []);

  useEffect(() => {
    return () => {
      assets.mantleGeo.dispose();
      assets.centerGeo.dispose();
      assets.centerEdgeGeo.dispose();
      assets.wingGeo.dispose();
      assets.wingEdgeGeo.dispose();
      assets.claspGeo.dispose();
      assets.outerMat.dispose();
      assets.crimsonEdgeMat.dispose();
      assets.goldMat.dispose();
    };
  }, [assets]);

  const swayCenter = Math.sin(tSec * 2.2) * 0.11;
  const swayTwist = Math.cos(tSec * 1.6) * 0.06;
  const swayWing = Math.sin(tSec * 2.2 - 0.65) * 0.14;

  return (
    <group name="demon_king_crimson_cape" position={[0, 0.91, -0.30]}>
      {/* Dark royal shoulder mantle with crimson under-trim & gold clasps */}
      <mesh geometry={assets.mantleGeo} material={assets.outerMat} castShadow receiveShadow />
      <mesh position={[-0.36, 0.04, 0.14]} geometry={assets.claspGeo} material={assets.goldMat} />
      <mesh position={[0.36, 0.04, 0.14]} geometry={assets.claspGeo} material={assets.goldMat} />

      {/* Center billowing panel with crimson lining/edge */}
      <group position={[0, -0.02, -0.08]} rotation={[0.24 + swayCenter, swayTwist, swayTwist * 0.5]}>
        <mesh position={[0, 0, -0.008]} geometry={assets.centerGeo} material={assets.outerMat} castShadow receiveShadow />
        <mesh position={[0, 0.01, 0.012]} geometry={assets.centerEdgeGeo} material={assets.crimsonEdgeMat} />
      </group>

      {/* Left billowing cape wing */}
      <group position={[-0.38, -0.04, -0.02]} rotation={[0.28 + swayWing, 0.24, -0.18 - swayTwist * 0.6]}>
        <mesh position={[0, 0, -0.006]} geometry={assets.wingGeo} material={assets.outerMat} castShadow receiveShadow />
        <mesh position={[0, 0.008, 0.010]} geometry={assets.wingEdgeGeo} material={assets.crimsonEdgeMat} />
      </group>

      {/* Right billowing cape wing */}
      <group position={[0.38, -0.04, -0.02]} rotation={[0.28 - swayWing * 0.65, -0.24, 0.18 - swayTwist * 0.6]}>
        <mesh position={[0, 0, -0.006]} geometry={assets.wingGeo} material={assets.outerMat} castShadow receiveShadow />
        <mesh position={[0, 0.008, 0.010]} geometry={assets.wingEdgeGeo} material={assets.crimsonEdgeMat} />
      </group>
    </group>
  );
};

const GauntletFireFlare: React.FC<{ intensity: number; tSec: number; seedOffset: number }> = ({
  intensity,
  tSec,
  seedOffset,
}) => {
  const assets = useMemo(() => {
    const coreGeo = new THREE.SphereGeometry(0.115, 14, 12);
    const auraGeo = new THREE.SphereGeometry(0.205, 12, 10);
    const shardGeo = new THREE.OctahedronGeometry(0.036, 0);
    const haloRingGeo = new THREE.TorusGeometry(0.175, 0.018, 8, 22);
    return { coreGeo, auraGeo, shardGeo, haloRingGeo };
  }, []);

  useEffect(() => {
    return () => {
      assets.coreGeo.dispose();
      assets.auraGeo.dispose();
      assets.shardGeo.dispose();
      assets.haloRingGeo.dispose();
    };
  }, [assets]);

  const lvl = Math.max(0, Math.min(2.2, intensity));
  if (lvl <= 0.01) return null;

  const flicker = 0.88 + 0.18 * Math.sin(tSec * 14.5 + seedOffset);
  const s = (0.62 + lvl * 0.45) * flicker;
  const hotColor = new THREE.Color('#ffcf90').multiplyScalar(1.4 + lvl * 0.85);
  const fireColor = new THREE.Color('#ff2230').multiplyScalar(1.1 + lvl * 0.65);

  return (
    <group name="demon_gauntlet_fire_flare" scale={[s, s, s]} userData={SKIP_OUTLINE}>
      <mesh geometry={assets.coreGeo} userData={SKIP_OUTLINE}>
        <meshBasicMaterial color={hotColor} transparent opacity={0.85} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh geometry={assets.auraGeo} userData={SKIP_OUTLINE}>
        <meshBasicMaterial color={fireColor} transparent opacity={0.45} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh
        rotation={[tSec * 3.8 + seedOffset, tSec * 2.7, 0.4]}
        geometry={assets.haloRingGeo}
        userData={SKIP_OUTLINE}
      >
        <meshBasicMaterial color="#ff5524" transparent opacity={0.62} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const ang = tSec * 4.5 + seedOffset + (i / 6) * Math.PI * 2;
        const r = 0.165 + Math.sin(tSec * 7 + i * 1.4) * 0.04;
        const y = ((tSec * 0.85 + i * 0.21) % 1) * 0.34 - 0.10;
        return (
          <mesh
            key={i}
            position={[Math.cos(ang) * r, y, Math.sin(ang) * r]}
            rotation={[ang, ang * 0.7, 0]}
            geometry={assets.shardGeo}
            userData={SKIP_OUTLINE}
          >
            <meshBasicMaterial color={i % 2 === 0 ? '#ff6a28' : '#ff1d32'} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
          </mesh>
        );
      })}
    </group>
  );
};

/**
 * Colossal pitch-black shadowed horned Demon King silhouette with blazing
 * crimson slit eyes and a jagged glowing crimson grin.
 */
const ShadowGiantSilhouette: React.FC<{ tSec: number }> = ({ tSec }) => {
  const assets = useMemo(() => {
    const voidMat = new THREE.MeshBasicMaterial({ color: '#050307' });
    const rimMat = new THREE.MeshBasicMaterial({
      color: '#5a0814',
      transparent: true,
      opacity: 0.72,
    });

    const torsoGeo = new RoundedBoxGeometry(1.58, 1.85, 0.86, 4, 0.18);
    const shouldersGeo = new RoundedBoxGeometry(2.35, 0.68, 0.82, 4, 0.16);
    const headGeo = new THREE.SphereGeometry(0.56, 22, 18);
    const capeGeo = buildCapePanelGeo(2.35, 3.85, 2.75, 0.06, 7, 0.8);
    const wingGeo = buildCapePanelGeo(1.15, 2.2, 2.45, 0.05, 4, 2.1);

    const horns = ([-1, 1] as const).map((side) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.32, 0.32, 0.04),
        new THREE.Vector3(side * 0.76, 0.64, -0.04),
        new THREE.Vector3(side * 1.12, 1.18, -0.10),
        new THREE.Vector3(side * 1.04, 1.72, 0.04),
        new THREE.Vector3(side * 0.68, 2.14, 0.28),
      ]);
      return buildTaperedHornGeo(curve, 36, 0.21, 14);
    });

    // Fierce diagonal slit eye shape
    const makeSlitEyeGeo = (isRight: boolean) => {
      const s = new THREE.Shape();
      const m = isRight ? 1 : -1;
      s.moveTo(-m * 0.17, -0.03);
      s.quadraticCurveTo(0, 0.045, m * 0.22, 0.085);
      s.quadraticCurveTo(m * 0.04, -0.055, -m * 0.17, -0.03);
      s.closePath();
      return new THREE.ShapeGeometry(s);
    };
    const leftEyeGeo = makeSlitEyeGeo(false);
    const rightEyeGeo = makeSlitEyeGeo(true);

    // Jagged glowing crimson grin bar + fangs
    const grinCurveShape = new THREE.Shape();
    grinCurveShape.moveTo(-0.34, 0.075);
    grinCurveShape.quadraticCurveTo(0, -0.09, 0.34, 0.075);
    grinCurveShape.quadraticCurveTo(0, -0.015, -0.34, 0.075);
    grinCurveShape.closePath();
    const grinBaseGeo = new THREE.ShapeGeometry(grinCurveShape);

    const fangGeo = new THREE.ConeGeometry(0.034, 0.115, 3);
    const haloGeo = new THREE.PlaneGeometry(0.56, 0.24);

    // Soft radial alpha texture for blazing eye halos
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0.0, 'rgba(255,255,255,1)');
    g.addColorStop(0.32, 'rgba(255,40,60,0.75)');
    g.addColorStop(1.0, 'rgba(255,0,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const haloTex = new THREE.CanvasTexture(canvas);
    haloTex.colorSpace = THREE.SRGBColorSpace;
    haloTex.needsUpdate = true;

    return {
      voidMat,
      rimMat,
      torsoGeo,
      shouldersGeo,
      headGeo,
      capeGeo,
      wingGeo,
      horns,
      leftEyeGeo,
      rightEyeGeo,
      grinBaseGeo,
      fangGeo,
      haloGeo,
      haloTex,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.voidMat.dispose();
      assets.rimMat.dispose();
      assets.torsoGeo.dispose();
      assets.shouldersGeo.dispose();
      assets.headGeo.dispose();
      assets.capeGeo.dispose();
      assets.wingGeo.dispose();
      assets.horns.forEach((g) => g.dispose());
      assets.leftEyeGeo.dispose();
      assets.rightEyeGeo.dispose();
      assets.grinBaseGeo.dispose();
      assets.fangGeo.dispose();
      assets.haloGeo.dispose();
      assets.haloTex.dispose();
    };
  }, [assets]);

  const pulse = 0.90 + 0.16 * Math.sin(tSec * 2.8);
  const heave = Math.sin(tSec * 1.45) * 0.06;
  const capeSway = Math.sin(tSec * 1.35) * 0.09;

  const crimsonGlow = useMemo(() => new THREE.Color('#ff1c2e').multiplyScalar(2.4 * pulse), [pulse]);
  const hotGlow = useMemo(() => new THREE.Color('#ffd6dc').multiplyScalar(2.2 * pulse), [pulse]);

  return (
    <group name="varreth_shadow_giant_silhouette" position={[0, heave, 0]}>
      {/* Looming billowing mantle shadow */}
      <group position={[0, 2.38, -0.35]} rotation={[0.14 + capeSway, 0, 0]}>
        <mesh geometry={assets.capeGeo} material={assets.voidMat} />
        <mesh position={[0, 0.02, -0.04]} scale={[1.03, 1.01, 1.0]} geometry={assets.capeGeo} material={assets.rimMat} />
      </group>
      <group position={[-1.08, 2.26, -0.20]} rotation={[0.18 + capeSway * 0.8, 0.28, -0.28]}>
        <mesh geometry={assets.wingGeo} material={assets.voidMat} />
      </group>
      <group position={[1.08, 2.26, -0.20]} rotation={[0.18 - capeSway * 0.8, -0.28, 0.28]}>
        <mesh geometry={assets.wingGeo} material={assets.voidMat} />
      </group>

      {/* Massive pitch-black torso & arched spiked shoulders */}
      <mesh position={[0, 1.25, 0]} geometry={assets.torsoGeo} material={assets.voidMat} />
      <mesh position={[0, 2.18, 0.02]} geometry={assets.shouldersGeo} material={assets.voidMat} />
      {/* Subtle crimson rim silhouette outline behind shoulders */}
      <mesh position={[0, 2.19, -0.05]} scale={[1.03, 1.06, 0.96]} geometry={assets.shouldersGeo} material={assets.rimMat} />

      {/* Colossal shadowed horned head */}
      <group position={[0, 2.74, 0.14]}>
        <mesh scale={[1.05, 1.08, 0.95]} geometry={assets.headGeo} material={assets.voidMat} />
        <mesh position={[0, 0.02, -0.05]} scale={[1.10, 1.13, 0.92]} geometry={assets.headGeo} material={assets.rimMat} />

        {/* Towering curved obsidian horns */}
        {assets.horns.map((hGeo, i) => (
          <mesh key={i} geometry={hGeo} material={assets.voidMat} />
        ))}

        {/* Blazing crimson slit eyes + soft additive halos */}
        {[
          { x: -0.21, geo: assets.leftEyeGeo },
          { x: 0.21, geo: assets.rightEyeGeo },
        ].map((item, idx) => (
          <group key={idx} position={[item.x, 0.10, 0.52]}>
            <mesh position={[0, 0.01, 0]} geometry={assets.haloGeo}>
              <meshBasicMaterial
                map={assets.haloTex}
                color="#ff1a2c"
                transparent
                opacity={0.78}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                fog={false}
                toneMapped={false}
              />
            </mesh>
            <mesh position={[0, 0, 0.01]} geometry={item.geo}>
              <meshBasicMaterial color={crimsonGlow} side={THREE.DoubleSide} fog={false} toneMapped={false} />
            </mesh>
            <mesh position={[0, 0, 0.018]} scale={[0.56, 0.52, 1]} geometry={item.geo}>
              <meshBasicMaterial color={hotGlow} side={THREE.DoubleSide} fog={false} toneMapped={false} />
            </mesh>
          </group>
        ))}

        {/* Jagged glowing crimson grin with alternating menacing fangs */}
        <group position={[0, -0.14, 0.535]}>
          <mesh geometry={assets.grinBaseGeo}>
            <meshBasicMaterial color={crimsonGlow} side={THREE.DoubleSide} fog={false} toneMapped={false} />
          </mesh>
          {[-0.24, -0.14, -0.05, 0.05, 0.14, 0.24].map((fx, i) => {
            const smileY = -0.032 + (fx * fx) * 1.15;
            return (
              <mesh
                key={i}
                position={[fx, smileY + (i % 2 === 0 ? 0.025 : -0.012), 0.012]}
                rotation={[0, 0, i % 2 === 0 ? Math.PI : 0]}
                scale={[0.88, i === 1 || i === 4 ? 1.12 : 0.85, 0.5]}
                geometry={assets.fangGeo}
              >
                <meshBasicMaterial color={hotGlow} fog={false} toneMapped={false} />
              </mesh>
            );
          })}
        </group>
      </group>
    </group>
  );
};

/**
 * Demon King Varreth wrapping CelActorRig with black curved horns, billowing
 * crimson-edged cape, glowing gauntlet fire flares, and an optional colossal
 * Shadow Giant silhouette mode.
 */
export const VarrethDemonRig: React.FC<VarrethDemonRigProps> = ({
  position,
  rotationY = 0,
  pose,
  eye,
  brow,
  mouth,
  shadowGiantMode = false,
  gauntletFire = 0,
  tSec,
  scale = 1,
  visible = true,
}) => {
  return (
    <group
      name="varreth_demon_king_rig"
      position={position}
      rotation={[0, rotationY, 0]}
      scale={[scale, scale, scale]}
      visible={visible}
    >
      {shadowGiantMode ? (
        <ShadowGiantSilhouette tSec={tSec} />
      ) : (
        <CelActorRig
          dna={VARRETH_DEMON_DNA}
          position={[0, 0, 0]}
          rotationY={0}
          pose={pose}
          eye={eye}
          brow={brow}
          mouth={mouth}
          celProfile={DEMON_KING_CEL_PROFILE}
          warmRimHex="#ff4d54"
          headSocketChild={<DemonRoyalHorns />}
          backSocketChild={<DemonCrimsonCape tSec={tSec} />}
          leftHandSocketChild={
            gauntletFire > 0 ? (
              <GauntletFireFlare intensity={gauntletFire} tSec={tSec} seedOffset={0.4} />
            ) : undefined
          }
          rightHandSocketChild={
            gauntletFire > 0 ? (
              <GauntletFireFlare intensity={gauntletFire} tSec={tSec} seedOffset={2.1} />
            ) : undefined
          }
        />
      )}
    </group>
  );
};
