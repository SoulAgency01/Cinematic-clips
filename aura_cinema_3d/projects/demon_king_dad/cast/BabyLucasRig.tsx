import React, { useEffect, useMemo } from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';

export interface BabyLucasRigProps {
  position: [number, number, number];
  rotationY?: number;
  crying?: boolean;
  grabbing?: boolean;
  tSec: number;
  visible?: boolean;
}

const SKIP_OUTLINE = { __skipOutline: true, __skipCelOutline: true };

/**
 * Infant Lucas swaddled inside a light-blue blanket bundle (#8cc4ec), featuring
 * a rosy baby face, messy black hair tuft, animated crying mouth/tears or smiling
 * eyes, and a tiny right arm reaching upward when grabbing is active.
 */
export const BabyLucasRig: React.FC<BabyLucasRigProps> = ({
  position,
  rotationY = 0,
  crying = false,
  grabbing = false,
  tSec,
  visible = true,
}) => {
  const assets = useMemo(() => {
    const blanketGeo = new THREE.CapsuleGeometry(0.118, 0.185, 10, 20);
    const wrapFoldGeo = new THREE.TorusGeometry(0.116, 0.021, 10, 24);
    const hoodGeo = new THREE.TorusGeometry(0.124, 0.036, 12, 26);
    const headGeo = new THREE.SphereGeometry(0.118, 22, 18);
    const cheekGeo = new THREE.SphereGeometry(0.028, 12, 10);
    const noseGeo = new THREE.SphereGeometry(0.013, 10, 8);
    const eyeOrbGeo = new THREE.SphereGeometry(0.0185, 12, 10);
    const sparkleGeo = new THREE.SphereGeometry(0.0055, 8, 8);
    const tearGeo = new THREE.SphereGeometry(0.011, 8, 8);
    const hairTuftGeo = new THREE.ConeGeometry(0.028, 0.075, 8);
    const armGeo = new THREE.CapsuleGeometry(0.026, 0.068, 6, 10);
    const handGeo = new THREE.SphereGeometry(0.030, 12, 10);
    const fingerGeo = new THREE.CapsuleGeometry(0.0082, 0.022, 4, 6);
    const browBarGeo = new THREE.CapsuleGeometry(0.006, 0.028, 4, 6);

    const blanketMat = new THREE.MeshStandardMaterial({ color: '#8cc4ec', roughness: 0.88, metalness: 0.0 });
    const blanketLightMat = new THREE.MeshStandardMaterial({ color: '#b2dcf8', roughness: 0.90, metalness: 0.0 });
    const blanketDarkMat = new THREE.MeshStandardMaterial({ color: '#619ac4', roughness: 0.90, metalness: 0.0 });
    const ribbonMat = new THREE.MeshStandardMaterial({ color: '#eef5fb', roughness: 0.82, metalness: 0.02 });
    const skinMat = new THREE.MeshStandardMaterial({ color: '#f7d9c4', roughness: 0.62, metalness: 0.0 });
    const cheekMat = new THREE.MeshStandardMaterial({
      color: '#ef8f96',
      roughness: 0.72,
      transparent: true,
      opacity: 0.65,
    });
    const hairMat = new THREE.MeshStandardMaterial({ color: '#18181f', roughness: 0.58, metalness: 0.04 });
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#223040', roughness: 0.25, metalness: 0.08 });
    const sparkleMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const mouthInnerMat = new THREE.MeshBasicMaterial({ color: '#8c2832' });
    const tongueMat = new THREE.MeshBasicMaterial({ color: '#e8747c' });
    const tearMat = new THREE.MeshBasicMaterial({
      color: '#80e5ff',
      transparent: true,
      opacity: 0.88,
      toneMapped: false,
    });

    return {
      blanketGeo,
      wrapFoldGeo,
      hoodGeo,
      headGeo,
      cheekGeo,
      noseGeo,
      eyeOrbGeo,
      sparkleGeo,
      tearGeo,
      hairTuftGeo,
      armGeo,
      handGeo,
      fingerGeo,
      browBarGeo,
      blanketMat,
      blanketLightMat,
      blanketDarkMat,
      ribbonMat,
      skinMat,
      cheekMat,
      hairMat,
      eyeMat,
      sparkleMat,
      mouthInnerMat,
      tongueMat,
      tearMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.blanketGeo.dispose();
      assets.wrapFoldGeo.dispose();
      assets.hoodGeo.dispose();
      assets.headGeo.dispose();
      assets.cheekGeo.dispose();
      assets.noseGeo.dispose();
      assets.eyeOrbGeo.dispose();
      assets.sparkleGeo.dispose();
      assets.tearGeo.dispose();
      assets.hairTuftGeo.dispose();
      assets.armGeo.dispose();
      assets.handGeo.dispose();
      assets.fingerGeo.dispose();
      assets.browBarGeo.dispose();
      assets.blanketMat.dispose();
      assets.blanketLightMat.dispose();
      assets.blanketDarkMat.dispose();
      assets.ribbonMat.dispose();
      assets.skinMat.dispose();
      assets.cheekMat.dispose();
      assets.hairMat.dispose();
      assets.eyeMat.dispose();
      assets.sparkleMat.dispose();
      assets.mouthInnerMat.dispose();
      assets.tongueMat.dispose();
      assets.tearMat.dispose();
    };
  }, [assets]);

  // Deterministic animation curves driven purely by tSec
  const breath = Math.sin(tSec * (crying ? 5.2 : 2.5));
  const cryTrembleX = crying ? Math.sin(tSec * 21.0) * 0.008 : 0;
  const cryTrembleRot = crying ? Math.sin(tSec * 14.5) * 0.04 : Math.sin(tSec * 1.3) * 0.025;
  const wailOpen = crying ? 0.72 + Math.abs(Math.sin(tSec * 7.8)) * 0.48 : 0;
  const blinkPhase = (tSec * 0.9) % 3.6;
  const isBlinking = !crying && blinkPhase > 3.44;

  // Reaching right arm motion (+X = character's right side)
  const reachLift = Math.sin(tSec * 3.1) * 0.09;
  const fingerCurl = 0.28 + Math.sin(tSec * 4.4) * 0.22;

  const tearDrops = [0, 1, 2].map((i) => {
    const phase = (tSec * 1.55 + i * 0.34) % 1;
    return { phase, side: i % 2 === 0 ? -1 : 1, idx: i };
  });

  if (!visible) return null;

  return (
    <group
      name="baby_lucas_rig"
      position={[position[0] + cryTrembleX, position[1], position[2]]}
      rotation={[0, rotationY, 0]}
    >
      {/* Swaddled cocoon body tilted gently forward so face & tears read clearly */}
      <group
        position={[0, 0.20 + breath * 0.004, 0]}
        rotation={[0.28, 0, cryTrembleRot]}
      >
        <mesh
          scale={[1.08, 1.0 + breath * 0.025, 0.95]}
          geometry={assets.blanketGeo}
          material={assets.blanketMat}
          castShadow
          receiveShadow
        />

        {/* Overlapping diagonal light-blue swaddle wrap folds */}
        <mesh
          position={[0, 0.03, 0.015]}
          rotation={[1.38, 0.32, 0.35]}
          scale={[1.06, 0.96, 1.0]}
          geometry={assets.wrapFoldGeo}
          material={assets.blanketLightMat}
          castShadow
        />
        <mesh
          position={[0, -0.04, 0.012]}
          rotation={[1.46, -0.28, -0.32]}
          scale={[1.02, 0.94, 1.0]}
          geometry={assets.wrapFoldGeo}
          material={assets.blanketDarkMat}
          castShadow
        />

        {/* Soft ribbon tie on front swaddle fold */}
        <group position={[0, -0.02, 0.118]}>
          <mesh rotation={[0, 0, 0.35]} scale={[1.2, 0.65, 0.55]} geometry={assets.noseGeo} material={assets.ribbonMat} />
          <mesh position={[-0.028, 0.008, 0]} rotation={[0, 0, 0.42]} scale={[1.8, 0.9, 0.45]} geometry={assets.noseGeo} material={assets.ribbonMat} />
          <mesh position={[0.028, 0.008, 0]} rotation={[0, 0, -0.42]} scale={[1.8, 0.9, 0.45]} geometry={assets.noseGeo} material={assets.ribbonMat} />
        </group>

        {/* Baby head & plush light-blue hood */}
        <group position={[0, 0.175, 0.018]} rotation={[-0.22, 0, crying ? Math.sin(tSec * 12) * 0.06 : 0]}>
          {/* Plush hood frame cradling head */}
          <mesh position={[0, 0.008, -0.022]} rotation={[0.14, 0, 0]} geometry={assets.hoodGeo} material={assets.blanketMat} castShadow />
          <mesh position={[0, 0.008, -0.012]} rotation={[0.14, 0, 0]} scale={[0.93, 0.93, 0.72]} geometry={assets.hoodGeo} material={assets.blanketLightMat} />

          {/* Round rosy baby head */}
          <mesh scale={[1.07, 0.96, 0.98]} geometry={assets.headGeo} material={assets.skinMat} castShadow receiveShadow />

          {/* Soft pink rosy cheeks */}
          <mesh position={[-0.068, -0.024, 0.095]} scale={[1.25, 0.82, 0.45]} geometry={assets.cheekGeo} material={assets.cheekMat} />
          <mesh position={[0.068, -0.024, 0.095]} scale={[1.25, 0.82, 0.45]} geometry={assets.cheekGeo} material={assets.cheekMat} />

          {/* Tiny button nose */}
          <mesh position={[0, -0.012, 0.117]} scale={[1.05, 0.82, 0.78]} geometry={assets.noseGeo} material={assets.skinMat} />

          {/* Messy black hair tuft on crown & forehead */}
          <group position={[0, 0.098, 0.028]}>
            <mesh position={[0, 0.022, 0.018]} rotation={[0.35, 0, -0.14]} geometry={assets.hairTuftGeo} material={assets.hairMat} castShadow />
            <mesh position={[-0.036, 0.012, 0.012]} rotation={[0.42, 0.25, 0.48]} scale={[0.88, 0.92, 0.88]} geometry={assets.hairTuftGeo} material={assets.hairMat} castShadow />
            <mesh position={[0.038, 0.014, 0.016]} rotation={[0.38, -0.2, -0.52]} scale={[0.85, 0.88, 0.85]} geometry={assets.hairTuftGeo} material={assets.hairMat} castShadow />
            <mesh position={[-0.016, 0.018, 0.052]} rotation={[1.05, 0.18, 0.28]} scale={[0.72, 0.80, 0.65]} geometry={assets.hairTuftGeo} material={assets.hairMat} castShadow />
            <mesh position={[0.020, 0.015, -0.018]} rotation={[-0.3, 0, -0.28]} scale={[0.92, 0.82, 0.88]} geometry={assets.hairTuftGeo} material={assets.hairMat} castShadow />
          </group>

          {/* Facial expressions: crying vs calm/smiling */}
          {crying ? (
            <group name="baby_lucas_crying_face">
              {/* Tightly squeezed > < crying eyes */}
              {([-1, 1] as const).map((s) => (
                <group key={s} position={[s * 0.048, 0.010, 0.112]}>
                  <mesh position={[0, 0.007, 0]} rotation={[0, 0, s * 1.15]} geometry={assets.browBarGeo} material={assets.eyeMat} />
                  <mesh position={[0, -0.007, 0]} rotation={[0, 0, -s * 1.15]} geometry={assets.browBarGeo} material={assets.eyeMat} />
                  {/* Worried raised inner brow */}
                  <mesh position={[-s * 0.004, 0.032, -0.003]} rotation={[0, 0, s * 1.18]} scale={[0.95, 0.88, 0.95]} geometry={assets.browBarGeo} material={assets.hairMat} />
                </group>
              ))}

              {/* Wide animated wailing mouth */}
              <group position={[0, -0.052, 0.108]}>
                <mesh scale={[0.032, 0.022 * wailOpen, 0.010]} material={assets.mouthInnerMat}>
                  <sphereGeometry args={[1, 14, 10]} />
                </mesh>
                <mesh position={[0, -0.009 * wailOpen, 0.005]} scale={[0.019, 0.009 * wailOpen, 0.006]} material={assets.tongueMat}>
                  <sphereGeometry args={[1, 10, 8]} />
                </mesh>
              </group>

              {/* Animated cyan tear streams */}
              {tearDrops.map((td) => (
                <mesh
                  key={td.idx}
                  position={[
                    td.side * (0.062 + td.phase * 0.028),
                    0.006 - td.phase * 0.072,
                    0.108 - td.phase * 0.014,
                  ]}
                  scale={[0.85, 1.3 - td.phase * 0.25, 0.85]}
                  geometry={assets.tearGeo}
                  material={assets.tearMat}
                  userData={SKIP_OUTLINE}
                />
              ))}
              {/* Twin side flying tear beads */}
              {([-1, 1] as const).map((s) => {
                const flick = (tSec * 2.1 + (s < 0 ? 0 : 0.5)) % 1;
                return (
                  <mesh
                    key={s}
                    position={[s * (0.088 + flick * 0.068), 0.012 + Math.sin(flick * Math.PI) * 0.028, 0.088]}
                    scale={[0.75 * (1 - flick * 0.35), 1.05 * (1 - flick * 0.35), 0.75 * (1 - flick * 0.35)]}
                    geometry={assets.tearGeo}
                    material={assets.tearMat}
                    userData={SKIP_OUTLINE}
                  />
                );
              })}
            </group>
          ) : (
            <group name="baby_lucas_happy_face">
              {/* Glossy innocent baby eyes (or gentle blink line) */}
              {([-1, 1] as const).map((s) => (
                <group key={s} position={[s * 0.048, 0.008, 0.111]}>
                  {isBlinking ? (
                    <mesh rotation={[0, 0, Math.PI * 0.5]} geometry={assets.browBarGeo} material={assets.eyeMat} />
                  ) : (
                    <>
                      <mesh scale={[0.92, 1.08, 0.55]} geometry={assets.eyeOrbGeo} material={assets.eyeMat} />
                      <mesh position={[0.006, 0.007, 0.009]} geometry={assets.sparkleGeo} material={assets.sparkleMat} />
                    </>
                  )}
                </group>
              ))}

              {/* Warm soft smiling mouth */}
              <mesh position={[0, -0.045, 0.108]} rotation={[0, 0, Math.PI]} material={assets.eyeMat}>
                <torusGeometry args={[0.020, 0.0042, 8, 16, Math.PI]} />
              </mesh>
            </group>
          )}
        </group>

        {/* Tiny right arm (+X side) reaching playfully up when grabbing is true */}
        {grabbing && (
          <group
            name="baby_lucas_grabbing_arm"
            position={[0.118, 0.085, 0.055]}
            rotation={[-0.65 - reachLift, 0.25, -0.45 + reachLift * 0.6]}
          >
            {/* Plush sleeve cuff peeking from swaddle */}
            <mesh rotation={[Math.PI * 0.5, 0, 0]} scale={[0.32, 0.32, 0.45]} geometry={assets.wrapFoldGeo} material={assets.blanketLightMat} />
            {/* Tiny forearm reaching upward */}
            <mesh position={[0.015, 0.048, 0.018]} rotation={[0.2, 0, -0.22]} geometry={assets.armGeo} material={assets.skinMat} castShadow />
            {/* Chubby baby hand */}
            <group position={[0.028, 0.095, 0.032]} rotation={[-0.25, -0.2, -0.15]}>
              <mesh scale={[1.0, 0.9, 0.85]} geometry={assets.handGeo} material={assets.skinMat} castShadow />
              {/* 4 tiny reaching fingers + thumb */}
              {[-0.018, -0.006, 0.006, 0.017].map((fx, i) => (
                <mesh
                  key={i}
                  position={[fx, 0.026, 0.008]}
                  rotation={[fingerCurl, 0, -fx * 6]}
                  geometry={assets.fingerGeo}
                  material={assets.skinMat}
                />
              ))}
              <mesh
                position={[-0.026, 0.005, 0.014]}
                rotation={[fingerCurl * 0.7, 0, 0.85]}
                geometry={assets.fingerGeo}
                material={assets.skinMat}
              />
            </group>
          </group>
        )}
      </group>
    </group>
  );
};
