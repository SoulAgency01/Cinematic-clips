import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ThinCoreLightningProps {
  /** World-space origin of lightning bolt. */
  start: [number, number, number];
  /** World-space target of lightning bolt. */
  end: [number, number, number];
  /** Deterministic frame/step index re-jagged cleanly every 2 frames. */
  frame: number;
  /** Visibility toggle (keeps pool mounted with zero shader recompilation!). */
  visible?: boolean;
  /** Razor-thin inner white core radius [0.014..0.024]. */
  coreRadius?: number;
  /** Outer additive halo multiplier relative to coreRadius (default 4.6x). */
  haloMultiplier?: number;
  /** High-bloom outer aura color (e.g. '#35e8ff' or '#ff4070'). */
  colorHex?: string;
  /** Number of jagged segments along bolt. */
  segments?: number;
  /** Lateral deviation amplitude in meters. */
  jitter?: number;
  /** Deterministic seed. */
  seed?: number;
  /** Whether to spawn 2 short secondary fork branches. */
  withForks?: boolean;
}

function buildJaggedPoints(
  a: [number, number, number],
  b: [number, number, number],
  segments: number,
  jitter: number,
  rng: () => number,
): THREE.Vector3[] {
  const start = new THREE.Vector3(a[0], a[1], a[2]);
  const end = new THREE.Vector3(b[0], b[1], b[2]);
  const dir = new THREE.Vector3().subVectors(end, start);
  const up = Math.abs(dir.clone().normalize().y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(dir, up).normalize();
  const ortho = new THREE.Vector3().crossVectors(right, dir).normalize();

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const p = new THREE.Vector3().lerpVectors(start, end, u);
    if (i > 0 && i < segments) {
      const env = Math.sin(u * Math.PI);
      p.addScaledVector(right, (rng() - 0.5) * 2 * jitter * env);
      p.addScaledVector(ortho, (rng() - 0.5) * 2 * jitter * env);
    }
    pts.push(p);
  }
  return pts;
}

/**
 * Razor-thin high-bloom anime lightning bolt: pure white inner core (0.014-0.024m)
 * surrounded by two additive colored halo tubes (toneMapped: false) for sharp glow.
 */
export const ThinCoreLightning: React.FC<ThinCoreLightningProps> = ({
  start,
  end,
  frame,
  visible = true,
  coreRadius = 0.018,
  haloMultiplier = 4.6,
  colorHex = '#38ebff',
  segments = 11,
  jitter = 0.34,
  seed = 101,
  withForks = true,
}) => {
  const stepBucket = Math.floor(frame / 2);

  const geos = useMemo(() => {
    const rng = mulberry32(seed * 997 + stepBucket * 43);
    const mainPts = buildJaggedPoints(start, end, segments, jitter, rng);
    const mainCurve = new THREE.CatmullRomCurve3(mainPts, false, 'catmullrom', 0.12);

    const core = new THREE.TubeGeometry(mainCurve, segments * 2, coreRadius, 6, false);
    const midHalo = new THREE.TubeGeometry(mainCurve, segments * 2, coreRadius * (haloMultiplier * 0.48), 6, false);
    const outerHalo = new THREE.TubeGeometry(mainCurve, segments * 2, coreRadius * haloMultiplier, 6, false);

    const forks: Array<{core: THREE.BufferGeometry; halo: THREE.BufferGeometry}> = [];
    if (withForks && mainPts.length > 4) {
      for (let f = 0; f < 2; f++) {
        const anchorIdx = Math.max(1, Math.min(mainPts.length - 2, Math.floor((0.28 + f * 0.36) * mainPts.length)));
        const anchor = mainPts[anchorIdx];
        const forkEnd: [number, number, number] = [
          anchor.x + (rng() - 0.5) * 1.15,
          anchor.y + (rng() - 0.5) * 0.9,
          anchor.z + (rng() - 0.5) * 0.95,
        ];
        const fPts = buildJaggedPoints([anchor.x, anchor.y, anchor.z], forkEnd, 5, jitter * 0.6, rng);
        const fCurve = new THREE.CatmullRomCurve3(fPts, false, 'catmullrom', 0.12);
        forks.push({
          core: new THREE.TubeGeometry(fCurve, 8, coreRadius * 0.68, 5, false),
          halo: new THREE.TubeGeometry(fCurve, 8, coreRadius * haloMultiplier * 0.55, 5, false),
        });
      }
    }

    return {core, midHalo, outerHalo, forks};
  }, [start[0], start[1], start[2], end[0], end[1], end[2], stepBucket, coreRadius, haloMultiplier, segments, jitter, seed, withForks]);

  useEffect(() => {
    return () => {
      geos.core.dispose();
      geos.midHalo.dispose();
      geos.outerHalo.dispose();
      geos.forks.forEach((f) => {
        f.core.dispose();
        f.halo.dispose();
      });
    };
  }, [geos]);

  const mats = useMemo(() => {
    const core = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffffff').multiplyScalar(2.6),
      toneMapped: false,
      depthWrite: false,
    });
    const mid = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(1.85),
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const outer = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(1.35),
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    return {core, mid, outer};
  }, [colorHex]);

  useEffect(() => {
    return () => {
      mats.core.dispose();
      mats.mid.dispose();
      mats.outer.dispose();
    };
  }, [mats]);

  return (
    <group visible={visible} userData={{__skipOutline: true, __skipCelOutline: true}}>
      <mesh geometry={geos.outerHalo} material={mats.outer} renderOrder={22} />
      <mesh geometry={geos.midHalo} material={mats.mid} renderOrder={23} />
      <mesh geometry={geos.core} material={mats.core} renderOrder={24} />
      {geos.forks.map((f, i) => (
        <group key={i}>
          <mesh geometry={f.halo} material={mats.outer} renderOrder={22} />
          <mesh geometry={f.core} material={mats.core} renderOrder={24} />
        </group>
      ))}
    </group>
  );
};

/**
 * Horizontal anamorphic eye-flare streak pair placed in an actor's headSocketChild
 * for awakening / counterattack reaction close-ups (`eye_flare_awakening`).
 */
export const HorizontalEyeFlare3D: React.FC<{
  visible?: boolean;
  colorHex?: string;
  streakWidth?: number;
  intensity?: number;
  headDepth?: number;
}> = ({
  visible = true,
  colorHex = '#48f0ff',
  streakWidth = 1.42,
  intensity = 1.0,
  headDepth = 0.72,
}) => {
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(128, 32, 2, 128, 32, 128);
    g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.24, 'rgba(255,255,255,0.86)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.22)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }, []);

  useEffect(() => () => tex.dispose(), [tex]);

  const z = headDepth * 0.5 + 0.028;
  const clamped = Math.max(0.1, Math.min(1.6, intensity));

  return (
    <group visible={visible} position={[0, 0.032, z]} userData={{__skipOutline: true, __skipCelOutline: true}}>
      {[-0.145, 0.145].map((ex, i) => (
        <group key={i} position={[ex, 0, 0]}>
          {/* Razor-thin colored horizontal anamorphic lens flare */}
          <mesh renderOrder={30}>
            <planeGeometry args={[streakWidth * 0.92 * clamped, 0.044]} />
            <meshBasicMaterial
              map={tex}
              color={colorHex}
              transparent
              opacity={Math.min(0.82, 0.58 * clamped)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          {/* Pinpoint white optical core */}
          <mesh position={[0, 0, 0.002]} renderOrder={31}>
            <planeGeometry args={[streakWidth * 0.58 * clamped, 0.013]} />
            <meshBasicMaterial
              map={tex}
              color="#ffffff"
              transparent
              opacity={Math.min(0.95, 0.85 * clamped)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          {/* Soft diamond iris star core */}
          <mesh position={[0, 0, 0.003]} renderOrder={32}>
            <planeGeometry args={[0.16 * clamped, 0.075 * clamped]} />
            <meshBasicMaterial
              map={tex}
              color="#ffffff"
              transparent
              opacity={Math.min(0.9, 0.78 * clamped)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};
