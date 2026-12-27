import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';

export type ModularHairStyleId =
  | 'spiky_polygonal'
  | 'noble_swept_fringe'
  | 'messy_shonen_layers'
  | 'side_part_classic'
  | 'long_ponytail'
  | 'sleek_bob'
  | 'twin_braids'
  | 'royal_slickback'
  | 'curled_fluff'
  | 'short_crop_tuft';

export const ALL_MODULAR_HAIR_STYLES: ModularHairStyleId[] = [
  'spiky_polygonal',
  'noble_swept_fringe',
  'messy_shonen_layers',
  'side_part_classic',
  'long_ponytail',
  'sleek_bob',
  'twin_braids',
  'royal_slickback',
  'curled_fluff',
  'short_crop_tuft',
];

export interface ModularHairProps {
  style: ModularHairStyleId;
  baseHex: string;
  tipHex?: string;
  scale?: number;
  headWidth?: number;
  headHeight?: number;
  headDepth?: number;
}

/**
 * Generates a root-to-tip gradient CanvasTexture shared across polygonal hair spikes
 * and sculpted strands (never forced — spiky_polygonal is strictly optional!).
 */
const HAIR_GRAD_CACHE = new Map<string, THREE.CanvasTexture>();
function getHairGradientTexture(baseHex: string, tipHex: string): THREE.CanvasTexture {
  const key = `${baseHex.toLowerCase()}|${tipHex.toLowerCase()}`;
  const existing = HAIR_GRAD_CACHE.get(key);
  if (existing) return existing;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0.0, tipHex);
  g.addColorStop(0.55, baseHex);
  g.addColorStop(1.0, baseHex);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  HAIR_GRAD_CACHE.set(key, tex);
  return tex;
}

/**
 * Modular 10-style sculpted hair catalog seated flush onto both classic & r15_cinema
 * beveled heads with sealed inner crown caps (zero floating gaps or bald front scalps).
 */
export const ModularHair: React.FC<ModularHairProps> = ({
  style,
  baseHex,
  tipHex,
  scale = 1,
  headWidth = 0.72,
  headHeight = 0.68,
  headDepth = 0.68,
}) => {
  const resolvedTip = tipHex ?? baseHex;
  const gradTex = useMemo(
    () => getHairGradientTexture(baseHex, resolvedTip),
    [baseHex, resolvedTip],
  );

  const mats = useMemo(() => {
    const main = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: gradTex,
      roughness: 0.56,
      metalness: 0.04,
    });
    const base = new THREE.MeshStandardMaterial({
      color: baseHex,
      roughness: 0.60,
      metalness: 0.03,
    });
    const tip = new THREE.MeshStandardMaterial({
      color: resolvedTip,
      roughness: 0.48,
      metalness: 0.06,
      emissive: tipHex ? resolvedTip : '#000000',
      emissiveIntensity: tipHex ? 0.14 : 0,
    });
    return {main, base, tip};
  }, [baseHex, resolvedTip, tipHex, gradTex]);

  useEffect(() => {
    return () => {
      mats.main.dispose();
      mats.base.dispose();
      mats.tip.dispose();
    };
  }, [mats]);

  // Fit proportions smoothly to both classic RoundedBox and r15_cinema cylindrical heads
  const sx = (headWidth / 0.72) * scale;
  const sy = (headHeight / 0.68) * scale;
  const sz = (headDepth / 0.68) * scale;

  return (
    <group name={`modular_hair_${style}`} scale={[sx, sy, sz]}>
      {/* Sealed inner scalp cap preventing bald gaps on top/back from every camera angle */}
      <mesh position={[0, 0.20, -0.02]} scale={[1.05, 0.72, 1.03]} material={mats.base} castShadow>
        <sphereGeometry args={[0.375, 18, 12]} />
      </mesh>
      <mesh position={[0, 0.05, -0.18]} scale={[0.98, 0.88, 0.62]} material={mats.base} castShadow>
        <sphereGeometry args={[0.365, 16, 12]} />
      </mesh>

      {/* Optional razor-tipped spiky polygonal anime hair (@solveplot silhouette) */}
      {style === 'spiky_polygonal' && (
        <group>
          {/* Crown & rear radiating spikes */}
          {[
            {p: [0, 0.46, -0.02], r: [-0.15, 0, 0], rad: 0.14, h: 0.46},
            {p: [-0.20, 0.40, -0.04], r: [-0.2, 0.2, 0.56], rad: 0.13, h: 0.42},
            {p: [0.20, 0.40, -0.04], r: [-0.2, -0.2, -0.56], rad: 0.13, h: 0.42},
            {p: [-0.34, 0.26, -0.06], r: [0.05, 0, 1.05], rad: 0.12, h: 0.36},
            {p: [0.34, 0.26, -0.06], r: [0.05, 0, -1.05], rad: 0.12, h: 0.36},
            {p: [0, 0.36, -0.28], r: [-0.88, 0, 0], rad: 0.15, h: 0.42},
            {p: [-0.24, 0.22, -0.26], r: [-0.72, -0.35, 0.55], rad: 0.12, h: 0.36},
            {p: [0.24, 0.22, -0.26], r: [-0.72, 0.35, -0.55], rad: 0.12, h: 0.36},
          ].map((sp, i) => (
            <mesh key={`sp_${i}`} position={sp.p as [number, number, number]} rotation={sp.r as [number, number, number]} material={mats.main} castShadow>
              <coneGeometry args={[sp.rad, sp.h, 5]} />
            </mesh>
          ))}
          {/* Sharp forward-swept bangs framing upper brow without covering eyes */}
          {[
            {p: [-0.22, 0.26, 0.30], r: [2.42, 0.12, 0.22], rad: 0.085, h: 0.28},
            {p: [-0.07, 0.28, 0.32], r: [2.48, 0, 0.08], rad: 0.09, h: 0.26},
            {p: [0.10, 0.27, 0.31], r: [2.45, -0.08, -0.14], rad: 0.088, h: 0.29},
            {p: [0.25, 0.24, 0.28], r: [2.36, -0.2, -0.32], rad: 0.082, h: 0.28},
          ].map((sp, i) => (
            <mesh key={`bg_${i}`} position={sp.p as [number, number, number]} rotation={sp.r as [number, number, number]} material={mats.tip} castShadow>
              <coneGeometry args={[sp.rad, sp.h, 4]} />
            </mesh>
          ))}
          {/* Sideburns */}
          <mesh position={[-0.35, 0.04, 0.12]} rotation={[0.12, 0, 0.1]} material={mats.base} castShadow>
            <coneGeometry args={[0.075, 0.30, 5]} />
          </mesh>
          <mesh position={[0.35, 0.04, 0.12]} rotation={[0.12, 0, -0.1]} material={mats.base} castShadow>
            <coneGeometry args={[0.075, 0.30, 5]} />
          </mesh>
        </group>
      )}

      {style === 'noble_swept_fringe' && (
        <group>
          <mesh position={[0.04, 0.34, 0.04]} rotation={[0.1, 0.25, -0.18]} scale={[1.18, 0.62, 1.0]} material={mats.main} castShadow>
            <sphereGeometry args={[0.31, 16, 12]} />
          </mesh>
          <mesh position={[-0.18, 0.26, 0.24]} rotation={[0.45, 0.32, 0.32]} scale={[0.92, 0.56, 0.55]} material={mats.tip} castShadow>
            <capsuleGeometry args={[0.11, 0.28, 6, 10]} />
          </mesh>
          <mesh position={[0.24, 0.20, 0.18]} rotation={[0.25, -0.25, -0.35]} material={mats.base} castShadow>
            <capsuleGeometry args={[0.095, 0.26, 6, 10]} />
          </mesh>
          <mesh position={[0.33, 0.04, 0.06]} rotation={[0.08, 0, -0.12]} material={mats.base} castShadow>
            <capsuleGeometry args={[0.072, 0.24, 6, 8]} />
          </mesh>
        </group>
      )}

      {style === 'messy_shonen_layers' && (
        <group>
          {[
            [-0.22, 0.32, 0.04, 0.2, 0.35],
            [0.0, 0.36, 0.06, 0.1, 0.0],
            [0.22, 0.32, 0.04, 0.2, -0.35],
            [-0.14, 0.27, 0.28, 0.55, 0.22],
            [0.14, 0.26, 0.28, 0.52, -0.25],
          ].map(([x, y, z, rx, rz], i) => (
            <mesh key={i} position={[x, y, z]} rotation={[rx, 0, rz]} material={i > 2 ? mats.tip : mats.main} castShadow>
              <capsuleGeometry args={[0.115, 0.22, 6, 10]} />
            </mesh>
          ))}
          <mesh position={[-0.34, 0.05, 0.08]} rotation={[0.06, 0, 0.1]} material={mats.base} castShadow>
            <capsuleGeometry args={[0.07, 0.22, 6, 8]} />
          </mesh>
          <mesh position={[0.34, 0.05, 0.08]} rotation={[0.06, 0, -0.1]} material={mats.base} castShadow>
            <capsuleGeometry args={[0.07, 0.22, 6, 8]} />
          </mesh>
        </group>
      )}

      {style === 'side_part_classic' && (
        <group>
          <mesh position={[0.06, 0.33, 0.02]} scale={[1.15, 0.55, 1.02]} material={mats.main} castShadow>
            <sphereGeometry args={[0.32, 16, 12]} />
          </mesh>
          <mesh position={[0.12, 0.28, 0.25]} rotation={[0.35, -0.1, -0.58]} material={mats.tip} castShadow>
            <capsuleGeometry args={[0.095, 0.30, 6, 10]} />
          </mesh>
          <mesh position={[-0.24, 0.26, 0.20]} rotation={[0.25, 0.18, 0.42]} material={mats.base} castShadow>
            <capsuleGeometry args={[0.08, 0.18, 6, 10]} />
          </mesh>
        </group>
      )}

      {style === 'long_ponytail' && (
        <group>
          <mesh position={[0, 0.26, 0.22]} rotation={[0.42, 0, 0]} scale={[1.35, 0.62, 0.65]} material={mats.base} castShadow>
            <capsuleGeometry args={[0.11, 0.32, 6, 10]} />
          </mesh>
          {/* Side face-framing strands */}
          <mesh position={[-0.33, 0.04, 0.16]} rotation={[0.12, 0, 0.08]} material={mats.main} castShadow>
            <capsuleGeometry args={[0.068, 0.30, 6, 8]} />
          </mesh>
          <mesh position={[0.33, 0.04, 0.16]} rotation={[0.12, 0, -0.08]} material={mats.main} castShadow>
            <capsuleGeometry args={[0.068, 0.30, 6, 8]} />
          </mesh>
          {/* Hair tie & long swishing ponytail down the back */}
          <mesh position={[0, 0.22, -0.38]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.085, 0.028, 8, 16]} />
            <meshStandardMaterial color="#e0b848" metalness={0.55} roughness={0.35} />
          </mesh>
          <group position={[0, 0.20, -0.44]} rotation={[0.38, 0, 0]}>
            <mesh position={[0, -0.26, -0.06]} material={mats.main} castShadow>
              <capsuleGeometry args={[0.11, 0.38, 6, 10]} />
            </mesh>
            <mesh position={[0, -0.52, -0.10]} rotation={[0.15, 0, 0]} material={mats.tip} castShadow>
              <coneGeometry args={[0.11, 0.34, 8]} />
            </mesh>
          </group>
        </group>
      )}

      {style === 'sleek_bob' && (
        <group>
          <mesh position={[-0.33, 0.02, 0.02]} scale={[0.76, 1.05, 1.05]} material={mats.main} castShadow>
            <capsuleGeometry args={[0.12, 0.36, 8, 12]} />
          </mesh>
          <mesh position={[0.33, 0.02, 0.02]} scale={[0.76, 1.05, 1.05]} material={mats.main} castShadow>
            <capsuleGeometry args={[0.12, 0.36, 8, 12]} />
          </mesh>
          <mesh position={[0, -0.02, -0.22]} scale={[1.15, 0.92, 0.65]} material={mats.base} castShadow>
            <capsuleGeometry args={[0.24, 0.22, 8, 12]} />
          </mesh>
          {/* Crisp straight-cut anime front fringe */}
          <mesh position={[0, 0.26, 0.28]} rotation={[0.2, 0, Math.PI / 2]} scale={[0.72, 1.0, 0.62]} material={mats.tip} castShadow>
            <capsuleGeometry args={[0.088, 0.44, 6, 10]} />
          </mesh>
        </group>
      )}

      {style === 'twin_braids' && (
        <group>
          <mesh position={[0, 0.27, 0.24]} rotation={[0.38, 0, Math.PI / 2]} material={mats.base} castShadow>
            <capsuleGeometry args={[0.088, 0.38, 6, 10]} />
          </mesh>
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 0.36, 0.08, 0.0]} rotation={[0.08, 0, side * -0.14]}>
              <mesh position={[0, 0.02, 0]}>
                <torusGeometry args={[0.078, 0.022, 8, 14]} />
                <meshStandardMaterial color="#e85874" roughness={0.5} />
              </mesh>
              {[0, 1, 2, 3].map((b) => (
                <mesh key={b} position={[side * b * 0.015, -0.08 - b * 0.13, 0.02 * (b % 2 === 0 ? 1 : -1)]} scale={[0.92 - b * 0.08, 1.0, 0.92 - b * 0.08]} material={b > 1 ? mats.tip : mats.main} castShadow>
                  <sphereGeometry args={[0.088, 10, 8]} />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      )}

      {style === 'royal_slickback' && (
        <group>
          <mesh position={[0, 0.33, -0.06]} rotation={[-0.36, 0, 0]} scale={[1.08, 0.54, 1.18]} material={mats.main} castShadow>
            <sphereGeometry args={[0.34, 18, 12]} />
          </mesh>
          {[-0.20, 0, 0.20].map((rx, i) => (
            <mesh key={i} position={[rx, 0.28, -0.06]} rotation={[-1.12, 0, 0]} material={mats.tip} castShadow>
              <capsuleGeometry args={[0.095, 0.36, 6, 8]} />
            </mesh>
          ))}
        </group>
      )}

      {style === 'curled_fluff' && (
        <group>
          {[
            [0, 0.38, 0.05, 0.20],
            [-0.22, 0.34, 0.04, 0.18],
            [0.22, 0.34, 0.04, 0.18],
            [-0.30, 0.18, 0.02, 0.16],
            [0.30, 0.18, 0.02, 0.16],
            [-0.14, 0.28, 0.24, 0.15],
            [0.14, 0.28, 0.24, 0.15],
            [0, 0.31, 0.25, 0.15],
            [0, 0.22, -0.26, 0.20],
          ].map(([x, y, z, r], i) => (
            <mesh key={i} position={[x, y, z]} material={i % 2 === 0 ? mats.main : mats.tip} castShadow>
              <sphereGeometry args={[r, 12, 10]} />
            </mesh>
          ))}
        </group>
      )}

      {style === 'short_crop_tuft' && (
        <group>
          <mesh position={[0, 0.28, 0.02]} scale={[1.04, 0.56, 1.02]} material={mats.base} castShadow>
            <sphereGeometry args={[0.35, 16, 12]} />
          </mesh>
          <mesh position={[0.06, 0.36, 0.22]} rotation={[0.55, 0, -0.28]} material={mats.tip} castShadow>
            <coneGeometry args={[0.088, 0.20, 6]} />
          </mesh>
          <mesh position={[-0.10, 0.33, 0.24]} rotation={[0.48, 0, 0.22]} material={mats.main} castShadow>
            <coneGeometry args={[0.075, 0.16, 6]} />
          </mesh>
        </group>
      )}
    </group>
  );
};
