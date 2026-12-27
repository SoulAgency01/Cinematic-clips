import React, { useEffect, useMemo } from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';

export interface LucasBraceletsProps {
  visible?: boolean;
  glowIntensity?: number;
}

const SKIP_OUTLINE = { __skipOutline: true, __skipCelOutline: true };

/**
 * Ornate pair of white-silver rune limiter bracelets with subtle engraved torus
 * bands and cyan-white emissive rune dots.
 */
export const LucasBracelets: React.FC<LucasBraceletsProps> = ({
  visible = true,
  glowIntensity = 1.0,
}) => {
  const clampedGlow = Math.max(0, glowIntensity);

  const assets = useMemo(() => {
    const bandGeo = new THREE.TorusGeometry(0.118, 0.017, 14, 36);
    const rimGeo = new THREE.TorusGeometry(0.119, 0.0065, 10, 36);
    const grooveGeo = new THREE.TorusGeometry(0.123, 0.0042, 8, 36);
    const runeDotGeo = new THREE.SphereGeometry(0.0115, 10, 10);
    const haloDotGeo = new THREE.SphereGeometry(0.0205, 8, 8);
    const claspGeo = new THREE.OctahedronGeometry(0.017, 0);

    const silverMat = new THREE.MeshStandardMaterial({
      color: '#e5ebf4',
      metalness: 0.84,
      roughness: 0.22,
    });
    const silverBrightMat = new THREE.MeshStandardMaterial({
      color: '#f5f8fd',
      metalness: 0.90,
      roughness: 0.16,
    });
    const grooveMat = new THREE.MeshStandardMaterial({
      color: '#34495d',
      metalness: 0.52,
      roughness: 0.42,
    });

    const dotAngles = [0, 1, 2, 3, 4, 5].map((i) => (i / 6) * Math.PI * 2);

    return {
      bandGeo,
      rimGeo,
      grooveGeo,
      runeDotGeo,
      haloDotGeo,
      claspGeo,
      silverMat,
      silverBrightMat,
      grooveMat,
      dotAngles,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.bandGeo.dispose();
      assets.rimGeo.dispose();
      assets.grooveGeo.dispose();
      assets.runeDotGeo.dispose();
      assets.haloDotGeo.dispose();
      assets.claspGeo.dispose();
      assets.silverMat.dispose();
      assets.silverBrightMat.dispose();
      assets.grooveMat.dispose();
    };
  }, [assets]);

  const runeCoreColor = useMemo(() => {
    const base = new THREE.Color('#c8fbff');
    const gain = Math.min(3.5, 0.55 + clampedGlow * 1.35);
    return base.multiplyScalar(gain);
  }, [clampedGlow]);

  const runeHaloOpacity = Math.min(0.62, clampedGlow * 0.34);

  if (!visible) return null;

  return (
    <group name="lucas_limiter_bracelets">
      {([-1, 1] as const).map((side) => (
        <group
          key={side}
          name={`lucas_bracelet_${side < 0 ? 'left' : 'right'}`}
          position={[side * 0.145, 0, 0]}
          rotation={[Math.PI * 0.5, 0, side * 0.18]}
        >
          {/* Main white-silver torus band */}
          <mesh geometry={assets.bandGeo} material={assets.silverMat} castShadow receiveShadow />

          {/* Upper & lower ornate beveled rims */}
          <mesh position={[0, 0, 0.0145]} geometry={assets.rimGeo} material={assets.silverBrightMat} />
          <mesh position={[0, 0, -0.0145]} geometry={assets.rimGeo} material={assets.silverBrightMat} />

          {/* Subtle engraved channel ring */}
          <mesh geometry={assets.grooveGeo} material={assets.grooveMat} />

          {/* Front & rear diamond clasps */}
          <mesh position={[0, 0.132, 0]} scale={[1.05, 0.85, 0.65]} geometry={assets.claspGeo} material={assets.silverBrightMat} />
          <mesh position={[0, -0.132, 0]} scale={[1.05, 0.85, 0.65]} geometry={assets.claspGeo} material={assets.silverBrightMat} />

          {/* Cyan-white emissive limiter rune dots */}
          {assets.dotAngles.map((ang, i) => {
            const dx = Math.cos(ang) * 0.132;
            const dy = Math.sin(ang) * 0.132;
            return (
              <group key={i} position={[dx, dy, 0]}>
                <mesh geometry={assets.runeDotGeo} userData={SKIP_OUTLINE}>
                  <meshBasicMaterial color={runeCoreColor} toneMapped={false} />
                </mesh>
                {clampedGlow > 0.02 && (
                  <mesh geometry={assets.haloDotGeo} userData={SKIP_OUTLINE}>
                    <meshBasicMaterial
                      color="#7deeff"
                      transparent
                      opacity={runeHaloOpacity}
                      blending={THREE.AdditiveBlending}
                      depthWrite={false}
                      toneMapped={false}
                    />
                  </mesh>
                )}
              </group>
            );
          })}
        </group>
      ))}
    </group>
  );
};

export interface LucasHairStreakProps {
  visible?: boolean;
}

/**
 * Subtle white hair streak wedge styled for Lucas's front-left swept hair bangs
 * (local headSocketChild coordinate space).
 */
export const LucasHairStreak: React.FC<LucasHairStreakProps> = ({ visible = true }) => {
  const assets = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.024, 0.16);
    shape.quadraticCurveTo(0.028, 0.09, 0.044, -0.02);
    shape.quadraticCurveTo(0.052, -0.11, 0.012, -0.185);
    shape.quadraticCurveTo(0.008, -0.08, -0.012, 0.02);
    shape.quadraticCurveTo(-0.032, 0.09, -0.046, 0.145);
    shape.closePath();

    const mainWedgeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.005,
      bevelSegments: 2,
    });
    mainWedgeGeo.translate(0, 0, -0.011);

    const wispShape = new THREE.Shape();
    wispShape.moveTo(-0.010, 0.12);
    wispShape.quadraticCurveTo(0.014, 0.04, 0.022, -0.08);
    wispShape.quadraticCurveTo(-0.002, -0.02, -0.018, 0.10);
    wispShape.closePath();

    const wispGeo = new THREE.ExtrudeGeometry(wispShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 1,
    });
    wispGeo.translate(0, 0, -0.007);

    const streakMat = new THREE.MeshStandardMaterial({
      color: '#edf2f8',
      roughness: 0.56,
      metalness: 0.04,
    });

    return { mainWedgeGeo, wispGeo, streakMat };
  }, []);

  useEffect(() => {
    return () => {
      assets.mainWedgeGeo.dispose();
      assets.wispGeo.dispose();
      assets.streakMat.dispose();
    };
  }, [assets]);

  if (!visible) return null;

  return (
    <group
      name="lucas_white_hair_streak"
      position={[-0.14, 0.255, 0.285]}
      rotation={[0.24, -0.26, 0.28]}
    >
      <mesh geometry={assets.mainWedgeGeo} material={assets.streakMat} castShadow />
      <mesh
        position={[-0.032, -0.02, -0.01]}
        rotation={[0.04, -0.1, 0.14]}
        geometry={assets.wispGeo}
        material={assets.streakMat}
        castShadow
      />
    </group>
  );
};
