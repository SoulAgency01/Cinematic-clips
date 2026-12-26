import React, {useMemo} from 'react';
import type {} from '@react-three/fiber';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {smoothstep} from '../../combat/math/CurveMath';

export type EverydayPropKind = 'bakery_loaf' | 'tea_cup' | 'sealed_scroll' | 'golden_coin';

export interface EverydayPropProps {
  kind: EverydayPropKind;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  visible?: boolean;
  time?: number;
  /** Optional comedic bitten corner reveal for the bakery_loaf. */
  bitten?: boolean;
}

/**
 * Deterministic prop transfer trajectory (with gentle telekinetic lift/tilt arc)
 * for smooth two-hand passing or sliding between scene partners.
 */
export function evaluatePropTransfer(
  fromPos: [number, number, number],
  toPos: [number, number, number],
  rawFrame: number,
  startFrame: number,
  endFrame: number,
  arcLift = 0.24,
): {
  position: [number, number, number];
  rotation: [number, number, number];
  t: number;
} {
  const span = Math.max(1, endFrame - startFrame);
  const t = smoothstep(0, 1, (rawFrame - startFrame) / span);
  const lift = Math.sin(t * Math.PI) * arcLift;
  const tiltRoll = Math.sin(t * Math.PI * 2) * 0.14;
  return {
    position: [
      fromPos[0] + (toPos[0] - fromPos[0]) * t,
      fromPos[1] + (toPos[1] - fromPos[1]) * t + lift,
      fromPos[2] + (toPos[2] - fromPos[2]) * t,
    ],
    rotation: [tiltRoll * 0.5, t * 0.35, tiltRoll],
    t,
  };
}

/**
 * Low-poly beveled everyday props attachable to hand sockets or placed in world space.
 */
export const EverydayPropMesh: React.FC<EverydayPropProps> = ({
  kind,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  visible = true,
  time = 0,
  bitten = false,
}) => {
  const geos = useMemo(
    () => ({
      loafBody: new RoundedBoxGeometry(0.42, 0.19, 0.24, 4, 0.085),
      loafBitten: new RoundedBoxGeometry(0.32, 0.19, 0.24, 4, 0.08),
      wrapSheet: new RoundedBoxGeometry(0.24, 0.20, 0.26, 3, 0.03),
    }),
    [],
  );

  return (
    <group position={position} rotation={rotation} scale={[scale, scale, scale]} visible={visible}>
      {kind === 'bakery_loaf' && (
        <group>
          {/* Warm crusty golden artisanal loaf (shortened with exposed pale crumb when bitten!) */}
          <mesh
            position={[bitten ? -0.04 : 0, 0, 0]}
            geometry={bitten ? geos.loafBitten : geos.loafBody}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color="#d89238" roughness={0.78} />
          </mesh>
          {/* Exposed inner soft crumb face if Renn already snuck a bite! */}
          {bitten && (
            <mesh position={[0.11, 0, 0]} rotation={[0, 0, 0.1]} castShadow>
              <cylinderGeometry args={[0.075, 0.082, 0.18, 12]} />
              <meshStandardMaterial color="#f5e6bf" roughness={0.95} />
            </mesh>
          )}
          {/* Top golden flour scoring stripes lying flush on loaf crust */}
          {[-0.08, 0.0, 0.08].map((sx, idx) => (
            <mesh key={idx} position={[sx - (bitten ? 0.03 : 0), 0.094, 0]} rotation={[Math.PI / 2, 0, 0.45]}>
              <capsuleGeometry args={[0.008, 0.09, 4, 6]} />
              <meshStandardMaterial color="#f3d69b" roughness={0.85} />
            </mesh>
          ))}
          {/* Parchment belly-band wrap + baker twine */}
          <mesh position={[-0.03, -0.005, 0]} geometry={geos.wrapSheet} castShadow receiveShadow>
            <meshStandardMaterial color="#efe3c8" roughness={0.92} />
          </mesh>
          <mesh position={[-0.03, -0.005, 0]} scale={[0.18, 1.03, 1.03]}>
            <cylinderGeometry args={[0.132, 0.132, 0.21, 14]} />
            <meshStandardMaterial color="#a83428" roughness={0.72} />
          </mesh>
        </group>
      )}

      {kind === 'tea_cup' && (
        <group>
          <mesh position={[0, -0.04, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.11, 0.06, 0.02, 18]} />
            <meshStandardMaterial color="#f2ede2" roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.035, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.072, 0.052, 0.11, 18]} />
            <meshStandardMaterial color="#f6f2e8" roughness={0.32} />
          </mesh>
          <mesh position={[0, 0.078, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.062, 18]} />
            <meshStandardMaterial color="#6e4b26" roughness={0.22} />
          </mesh>
          {/* Gentle curling rising steam wisps */}
          {[0, 1, 2].map((w) => {
            const p = (time * 0.75 + w * 0.33) % 1;
            return (
              <mesh
                key={w}
                position={[
                  Math.sin(p * Math.PI * 2 + w * 1.6) * 0.025,
                  0.11 + p * 0.16,
                  Math.cos(p * Math.PI * 2 + w) * 0.02,
                ]}
                scale={[1 - p * 0.45, 1 + p * 0.3, 1 - p * 0.45]}
              >
                <sphereGeometry args={[0.018, 8, 6]} />
                <meshBasicMaterial
                  color="#ffffff"
                  transparent
                  opacity={Math.sin(p * Math.PI) * 0.28}
                  depthWrite={false}
                />
              </mesh>
            );
          })}
        </group>
      )}

      {kind === 'sealed_scroll' && (
        <group rotation={[0, 0, Math.PI / 2]}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[0.042, 0.042, 0.36, 16]} />
            <meshStandardMaterial color="#f0e3c6" roughness={0.86} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.046, 0.046, 0.048, 16]} />
            <meshStandardMaterial color="#9e2028" roughness={0.55} />
          </mesh>
          <mesh position={[0, 0, 0.045]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.026, 0.026, 0.016, 12]} />
            <meshStandardMaterial color="#c41e2e" roughness={0.35} />
          </mesh>
        </group>
      )}

      {kind === 'golden_coin' && (
        <mesh rotation={[Math.PI / 2, 0, time * 1.8]} castShadow>
          <cylinderGeometry args={[0.055, 0.055, 0.014, 18]} />
          <meshStandardMaterial color="#e6ba4a" metalness={0.82} roughness={0.26} />
        </mesh>
      )}
    </group>
  );
};
