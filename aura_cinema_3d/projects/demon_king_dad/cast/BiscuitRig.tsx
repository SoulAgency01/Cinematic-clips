import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type BiscuitMode = 'idle' | 'fetch_run' | 'cake_chomp' | 'watch';

export interface BiscuitRigProps {
  position: [number, number, number];
  rotationY?: number;
  mode: BiscuitMode;
  tSec: number;
  scale?: number;
  visible?: boolean;
}

interface HeadSpec {
  id: string;
  collarHex: string;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  baseYaw: number;
  phase: number;
  stickTilt: number;
  stickLen: number;
}

const HEAD_SPECS: HeadSpec[] = [
  {
    id: 'left',
    collarHex: '#44c855',
    offsetX: -0.32,
    offsetY: 0.78,
    offsetZ: 0.36,
    baseYaw: 0.30,
    phase: 0.0,
    stickTilt: 0.11,
    stickLen: 0.54,
  },
  {
    id: 'center',
    collarHex: '#f5cc38',
    offsetX: 0.0,
    offsetY: 0.87,
    offsetZ: 0.44,
    baseYaw: 0.0,
    phase: 1.9,
    stickTilt: -0.05,
    stickLen: 0.62,
  },
  {
    id: 'right',
    collarHex: '#e03e42',
    offsetX: 0.32,
    offsetY: 0.78,
    offsetZ: 0.36,
    baseYaw: -0.30,
    phase: 3.7,
    stickTilt: -0.13,
    stickLen: 0.52,
  },
];

const LEG_SPECS: Array<{id: string; x: number; z: number; phase: number; isFront: boolean}> = [
  {id: 'fl', x: -0.24, z: 0.30, phase: 0.0, isFront: true},
  {id: 'fr', x: 0.24, z: 0.30, phase: Math.PI * 0.25, isFront: true},
  {id: 'bl', x: -0.25, z: -0.32, phase: Math.PI, isFront: false},
  {id: 'br', x: 0.25, z: -0.32, phase: Math.PI * 1.25, isFront: false},
];

function isBiscuitBlink(tSec: number, headIndex: number): boolean {
  const period = 3.9 + headIndex * 0.47;
  const phase = (tSec + headIndex * 1.37) % period;
  return phase > period - 0.14;
}

/**
 * Fluffy dark black-indigo three-headed Cerberus hound ("Biscuit") with
 * independent animated heads, glowing yellow eyes, green/yellow/red collars,
 * wooden fetch sticks, wagging tail, and cake-chomping animation.
 */
export const BiscuitRig: React.FC<BiscuitRigProps> = ({
  position,
  rotationY = 0,
  mode,
  tSec,
  scale = 1,
  visible = true,
}) => {
  const assets = useMemo(() => {
    const bodyGeo = new RoundedBoxGeometry(0.76, 0.56, 1.02, 4, 0.22);
    const chestRuffGeo = new THREE.SphereGeometry(0.42, 16, 12);
    const fluffTuftGeo = new THREE.SphereGeometry(0.18, 12, 10);
    const neckGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.28, 12);
    const skullGeo = new RoundedBoxGeometry(0.36, 0.30, 0.34, 3, 0.12);
    const snoutGeo = new RoundedBoxGeometry(0.20, 0.12, 0.22, 3, 0.055);
    const jawGeo = new RoundedBoxGeometry(0.17, 0.07, 0.19, 2, 0.032);
    const tongueGeo = new RoundedBoxGeometry(0.10, 0.024, 0.14, 2, 0.01);
    const earOuterGeo = new THREE.ConeGeometry(0.088, 0.20, 8);
    const earInnerGeo = new THREE.ConeGeometry(0.050, 0.13, 6);
    const noseGeo = new THREE.SphereGeometry(0.044, 10, 8);
    const eyeGeo = new THREE.SphereGeometry(0.042, 10, 8);
    const pupilGeo = new THREE.SphereGeometry(0.022, 8, 8);
    const browGeo = new THREE.BoxGeometry(0.092, 0.022, 0.024);
    const collarGeo = new THREE.TorusGeometry(0.165, 0.038, 10, 22);
    const tagGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.016, 14);
    const legUpperGeo = new THREE.CylinderGeometry(0.105, 0.090, 0.34, 10);
    const pawGeo = new RoundedBoxGeometry(0.17, 0.11, 0.22, 2, 0.045);
    const tailSegGeo = new THREE.SphereGeometry(0.11, 10, 8);
    const tailTipGeo = new THREE.ConeGeometry(0.11, 0.26, 10);
    const stickMainGeo = new THREE.CylinderGeometry(0.024, 0.028, 1.0, 8);
    stickMainGeo.rotateZ(Math.PI / 2);
    const stickTwigGeo = new THREE.CylinderGeometry(0.010, 0.014, 0.12, 6);
    const crumbGeo = new THREE.SphereGeometry(0.028, 8, 6);

    const furMat = new THREE.MeshStandardMaterial({
      color: '#1c1d33',
      roughness: 0.86,
      metalness: 0.04,
      emissive: '#0c0e22',
      emissiveIntensity: 0.38,
    });
    const fluffMat = new THREE.MeshStandardMaterial({
      color: '#292c4d',
      roughness: 0.90,
      metalness: 0.02,
      emissive: '#10142e',
      emissiveIntensity: 0.32,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: '#111220',
      roughness: 0.42,
      metalness: 0.12,
    });
    const tongueMat = new THREE.MeshStandardMaterial({
      color: '#eb6780',
      roughness: 0.52,
      metalness: 0.02,
    });
    const eyeGlowMat = new THREE.MeshStandardMaterial({
      color: '#ffe042',
      emissive: '#ffcf24',
      emissiveIntensity: 1.55,
      roughness: 0.22,
    });
    const eyelidMat = new THREE.MeshStandardMaterial({
      color: '#191a30',
      roughness: 0.85,
    });
    const pupilMat = new THREE.MeshStandardMaterial({
      color: '#161218',
      roughness: 0.30,
    });
    const tagGoldMat = new THREE.MeshStandardMaterial({
      color: '#e6bc45',
      roughness: 0.28,
      metalness: 0.78,
    });
    const stickMat = new THREE.MeshStandardMaterial({
      color: '#8b5d36',
      roughness: 0.82,
      metalness: 0.02,
    });
    const crumbMat = new THREE.MeshStandardMaterial({
      color: '#f7a8be',
      roughness: 0.65,
    });
    const collarMats = HEAD_SPECS.map(
      (h) =>
        new THREE.MeshStandardMaterial({
          color: h.collarHex,
          roughness: 0.36,
          metalness: 0.12,
        }),
    );

    return {
      geometries: [
        bodyGeo,
        chestRuffGeo,
        fluffTuftGeo,
        neckGeo,
        skullGeo,
        snoutGeo,
        jawGeo,
        tongueGeo,
        earOuterGeo,
        earInnerGeo,
        noseGeo,
        eyeGeo,
        pupilGeo,
        browGeo,
        collarGeo,
        tagGeo,
        legUpperGeo,
        pawGeo,
        tailSegGeo,
        tailTipGeo,
        stickMainGeo,
        stickTwigGeo,
        crumbGeo,
      ],
      materials: [
        furMat,
        fluffMat,
        darkMat,
        tongueMat,
        eyeGlowMat,
        eyelidMat,
        pupilMat,
        tagGoldMat,
        stickMat,
        crumbMat,
        ...collarMats,
      ],
      bodyGeo,
      chestRuffGeo,
      fluffTuftGeo,
      neckGeo,
      skullGeo,
      snoutGeo,
      jawGeo,
      tongueGeo,
      earOuterGeo,
      earInnerGeo,
      noseGeo,
      eyeGeo,
      pupilGeo,
      browGeo,
      collarGeo,
      tagGeo,
      legUpperGeo,
      pawGeo,
      tailSegGeo,
      tailTipGeo,
      stickMainGeo,
      stickTwigGeo,
      crumbGeo,
      furMat,
      fluffMat,
      darkMat,
      tongueMat,
      eyeGlowMat,
      eyelidMat,
      pupilMat,
      tagGoldMat,
      stickMat,
      crumbMat,
      collarMats,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.geometries.forEach((g) => g.dispose());
      assets.materials.forEach((m) => m.dispose());
    };
  }, [assets]);

  // Body locomotion & breathing
  const isRun = mode === 'fetch_run';
  const isChomp = mode === 'cake_chomp';
  const isWatch = mode === 'watch';

  const bodyBobY = isRun
    ? Math.abs(Math.sin(tSec * 12.5)) * 0.16
    : isChomp
      ? Math.abs(Math.sin(tSec * 14.0)) * 0.08 - 0.05
      : isWatch
        ? Math.sin(tSec * 2.2) * 0.015
        : Math.sin(tSec * 3.1) * 0.028;

  const bodyPitch = isRun
    ? Math.sin(tSec * 12.5 - 0.4) * 0.11
    : isChomp
      ? 0.22 + Math.sin(tSec * 11.0) * 0.08
      : isWatch
        ? -0.05
        : 0.0;

  const tailSpeed = isRun ? 19.0 : isChomp ? 23.0 : isWatch ? 4.2 : 8.5;
  const tailAmp = isRun ? 0.56 : isChomp ? 0.65 : isWatch ? 0.18 : 0.38;
  const tailWagZ = Math.sin(tSec * tailSpeed) * tailAmp;
  const tailLiftX = isWatch ? 0.55 : isRun ? 0.68 : 0.46 + Math.sin(tSec * 4.5) * 0.08;

  return (
    <group
      name="biscuit_cerberus"
      position={position}
      rotation={[0, rotationY, 0]}
      scale={[scale, scale, scale]}
      visible={visible}
    >
      {/* Root bouncy pelvis/body frame */}
      <group position={[0, bodyBobY, 0]} rotation={[bodyPitch, 0, 0]}>
        {/* Main fluffy barrel body */}
        <mesh
          position={[0, 0.58, -0.02]}
          geometry={assets.bodyGeo}
          material={assets.furMat}
          castShadow
          receiveShadow
        />
        {/* Fluffy chest mane / ruff supporting all 3 necks */}
        <mesh
          position={[0, 0.67, 0.34]}
          scale={[1.28, 0.88, 0.72]}
          geometry={assets.chestRuffGeo}
          material={assets.fluffMat}
          castShadow
        />
        {/* Shoulder & rump fluff tufts for cute silhouette */}
        {[
          [-0.36, 0.71, 0.24, 1.05],
          [0.36, 0.71, 0.24, 1.05],
          [0.0, 0.79, 0.20, 1.15],
          [-0.32, 0.62, -0.34, 0.96],
          [0.32, 0.62, -0.34, 0.96],
          [0.0, 0.72, -0.36, 1.02],
        ].map(([tx, ty, tz, ts], i) => (
          <mesh
            key={`tuft_${i}`}
            position={[tx, ty, tz]}
            scale={[ts, ts * 0.92, ts]}
            geometry={assets.fluffTuftGeo}
            material={assets.fluffMat}
            castShadow
          />
        ))}

        {/* Wagging puffy tail */}
        <group position={[0, 0.70, -0.50]} rotation={[tailLiftX, 0, tailWagZ]}>
          <mesh position={[0, 0.10, -0.06]} geometry={assets.tailSegGeo} material={assets.furMat} castShadow />
          <mesh
            position={[0, 0.24, -0.10]}
            scale={[1.08, 1.08, 1.08]}
            geometry={assets.tailSegGeo}
            material={assets.fluffMat}
            castShadow
          />
          <mesh
            position={[0, 0.37, -0.13]}
            rotation={[-0.32, 0, 0]}
            geometry={assets.tailTipGeo}
            material={assets.fluffMat}
            castShadow
          />
        </group>

        {/* Three independent Cerberus heads & collars */}
        {HEAD_SPECS.map((h, idx) => {
          const chompWave = Math.max(0, Math.sin(tSec * 15.5 + h.phase * 1.4));
          const headYaw =
            h.baseYaw +
            (isWatch
              ? Math.sin(tSec * 1.2 + h.phase) * 0.14
              : isRun
                ? Math.sin(tSec * 7.2 + h.phase) * 0.12
                : Math.sin(tSec * 1.9 + h.phase) * 0.20);
          const headPitch = isChomp
            ? 0.42 + chompWave * 0.30
            : isRun
              ? 0.06 + Math.sin(tSec * 12.5 + h.phase) * 0.09
              : isWatch
                ? -0.08 + Math.sin(tSec * 1.6 + h.phase) * 0.04
                : 0.02 + Math.sin(tSec * 2.5 + h.phase) * 0.07;
          const headRoll = isWatch
            ? (idx === 0 ? 0.18 : idx === 2 ? -0.16 : Math.sin(tSec * 1.1) * 0.12)
            : Math.sin(tSec * 2.1 + h.phase) * 0.09;

          const jawOpen = isRun
            ? 0.16
            : isChomp
              ? 0.08 + chompWave * 0.56
              : isWatch
                ? 0.05
                : 0.16 + Math.max(0, Math.sin(tSec * 5.2 + h.phase)) * 0.16;

          const earTwitch = Math.sin(tSec * 6.5 + h.phase * 2.1) * 0.10;
          const blink = isBiscuitBlink(tSec, idx);
          const headDropY = isChomp ? -0.18 * chompWave - 0.10 : 0.0;

          return (
            <group
              key={h.id}
              name={`biscuit_head_${h.id}`}
              position={[h.offsetX, h.offsetY + headDropY, h.offsetZ]}
              rotation={[0, h.baseYaw, 0]}
            >
              {/* Neck */}
              <mesh
                position={[0, -0.08, 0.02]}
                rotation={[0.24, 0, 0]}
                geometry={assets.neckGeo}
                material={assets.furMat}
                castShadow
              />

              {/* Distinct colored collar + gold name tag */}
              <mesh
                position={[0, -0.06, 0.04]}
                rotation={[Math.PI * 0.5 + 0.24, 0, 0]}
                geometry={assets.collarGeo}
                material={assets.collarMats[idx]}
                castShadow
              />
              <mesh
                position={[0, -0.11, 0.205]}
                rotation={[Math.PI * 0.5 + 0.1, 0, 0]}
                geometry={assets.tagGeo}
                material={assets.tagGoldMat}
                castShadow
              />

              {/* Articulated skull & snout */}
              <group position={[0, 0.11, 0.06]} rotation={[headPitch, headYaw - h.baseYaw, headRoll]}>
                <mesh geometry={assets.skullGeo} material={assets.furMat} castShadow receiveShadow />

                {/* Cheek fluff tufts */}
                <mesh
                  position={[-0.175, -0.03, 0.0]}
                  scale={[0.58, 0.52, 0.62]}
                  geometry={assets.fluffTuftGeo}
                  material={assets.fluffMat}
                />
                <mesh
                  position={[0.175, -0.03, 0.0]}
                  scale={[0.58, 0.52, 0.62]}
                  geometry={assets.fluffTuftGeo}
                  material={assets.fluffMat}
                />
                {/* Little crown fluff tuft */}
                <mesh
                  position={[0, 0.16, 0.02]}
                  scale={[0.62, 0.36, 0.58]}
                  geometry={assets.fluffTuftGeo}
                  material={assets.fluffMat}
                />

                {/* Upper snout + shiny button nose */}
                <mesh
                  position={[0, -0.02, 0.22]}
                  geometry={assets.snoutGeo}
                  material={assets.furMat}
                  castShadow
                />
                <mesh position={[0, 0.022, 0.335]} geometry={assets.noseGeo} material={assets.darkMat} />

                {/* Pink frosting crumbs on snouts during cake_chomp */}
                {isChomp && (
                  <>
                    <mesh
                      position={[-0.085, 0.01, 0.28]}
                      geometry={assets.crumbGeo}
                      material={assets.crumbMat}
                    />
                    <mesh
                      position={[0.075, -0.02, 0.31]}
                      scale={[0.78, 0.78, 0.78]}
                      geometry={assets.crumbGeo}
                      material={assets.crumbMat}
                    />
                  </>
                )}

                {/* Articulated lower jaw + happy tongue */}
                <group position={[0, -0.085, 0.13]} rotation={[jawOpen, 0, 0]}>
                  <mesh
                    position={[0, -0.012, 0.085]}
                    geometry={assets.jawGeo}
                    material={assets.furMat}
                    castShadow
                  />
                  <mesh
                    position={[0, 0.024, 0.115]}
                    rotation={[0.14, 0, 0]}
                    geometry={assets.tongueGeo}
                    material={assets.tongueMat}
                  />
                </group>

                {/* Wooden stick clamped in jaws during fetch_run */}
                {isRun && (
                  <group
                    position={[0, -0.075, 0.265]}
                    rotation={[0.06, 0.0, h.stickTilt]}
                  >
                    <mesh
                      scale={[h.stickLen, 1, 1]}
                      geometry={assets.stickMainGeo}
                      material={assets.stickMat}
                      castShadow
                    />
                    <mesh
                      position={[h.stickLen * 0.28, 0.04, 0.01]}
                      rotation={[0.2, 0, -0.58]}
                      geometry={assets.stickTwigGeo}
                      material={assets.stickMat}
                    />
                  </group>
                )}

                {/* Glowing yellow eyes + periodic blink */}
                {[-0.095, 0.095].map((ex, eyeIdx) => (
                  <group key={eyeIdx} position={[ex, 0.055, 0.168]}>
                    <mesh
                      scale={blink ? [1.0, 0.16, 0.7] : [1.0, 1.0, 0.72]}
                      geometry={assets.eyeGeo}
                      material={blink ? assets.eyelidMat : assets.eyeGlowMat}
                    />
                    {!blink && (
                      <mesh
                        position={[0, 0.0, 0.028]}
                        geometry={assets.pupilGeo}
                        material={assets.pupilMat}
                      />
                    )}
                    {/* Cute expressive brow tuft */}
                    <mesh
                      position={[0, 0.062, -0.004]}
                      rotation={[0, 0, (eyeIdx === 0 ? 1 : -1) * (isWatch ? -0.14 : isChomp ? 0.26 : 0.10)]}
                      geometry={assets.browGeo}
                      material={assets.fluffMat}
                    />
                  </group>
                ))}

                {/* Floppy-perky ears with independent twitch */}
                {[-1, 1].map((side) => (
                  <group
                    key={side}
                    position={[side * 0.145, 0.155, -0.01]}
                    rotation={[0.14 + (side === -1 ? earTwitch : -earTwitch * 0.7), 0, side * -0.44]}
                  >
                    <mesh
                      position={[0, 0.075, 0]}
                      geometry={assets.earOuterGeo}
                      material={assets.furMat}
                      castShadow
                    />
                    <mesh
                      position={[0, 0.068, 0.032]}
                      geometry={assets.earInnerGeo}
                      material={assets.fluffMat}
                    />
                  </group>
                ))}
              </group>
            </group>
          );
        })}
      </group>

      {/* Four chunky bouncy legs grounded at y = 0 */}
      {LEG_SPECS.map((leg) => {
        const swing = isRun
          ? Math.sin(tSec * 12.5 + leg.phase) * 0.62
          : isChomp && leg.isFront
            ? Math.sin(tSec * 16.0 + leg.phase) * 0.26 - 0.16
            : 0.0;
        const liftY = isRun ? Math.max(0, Math.cos(tSec * 12.5 + leg.phase)) * 0.10 : 0.0;

        return (
          <group
            key={leg.id}
            position={[leg.x, 0.42 + bodyBobY * 0.35, leg.z]}
            rotation={[swing, 0, 0]}
          >
            <mesh
              position={[0, -0.16 + liftY * 0.5, 0]}
              geometry={assets.legUpperGeo}
              material={assets.furMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, -0.365 + liftY, 0.035]}
              geometry={assets.pawGeo}
              material={assets.fluffMat}
              castShadow
              receiveShadow
            />
          </group>
        );
      })}
    </group>
  );
};
