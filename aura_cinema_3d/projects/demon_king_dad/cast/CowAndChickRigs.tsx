import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {makeCowHideTexture} from '../shared/proceduralTextures';

export interface TheCowRigProps {
  position: [number, number, number];
  rotationY?: number;
  tSec: number;
  scale?: number;
  visible?: boolean;
}

/**
 * Iconic blocky black-and-white Mountain Cow ("She looked fine.") with spotted
 * procedural hide, pink snout, tiny horns, gold cowbell, and placid blink.
 */
export const TheCowRig: React.FC<TheCowRigProps> = ({
  position,
  rotationY = 0,
  tSec,
  scale = 1,
  visible = true,
}) => {
  const assets = useMemo(() => {
    const hideTex = makeCowHideTexture();
    const bodyGeo = new RoundedBoxGeometry(1.04, 0.84, 1.54, 3, 0.08);
    const legGeo = new RoundedBoxGeometry(0.27, 0.56, 0.27, 2, 0.04);
    const hoofGeo = new RoundedBoxGeometry(0.28, 0.10, 0.29, 2, 0.025);
    const headGeo = new RoundedBoxGeometry(0.68, 0.60, 0.62, 3, 0.065);
    const snoutGeo = new RoundedBoxGeometry(0.54, 0.26, 0.18, 3, 0.055);
    const nostrilGeo = new THREE.SphereGeometry(0.036, 8, 6);
    const hornGeo = new THREE.ConeGeometry(0.058, 0.20, 8);
    const earGeo = new RoundedBoxGeometry(0.22, 0.11, 0.09, 2, 0.025);
    const eyeGeo = new THREE.BoxGeometry(0.11, 0.11, 0.032);
    const pupilGeo = new THREE.BoxGeometry(0.056, 0.072, 0.036);
    const catchlightGeo = new THREE.BoxGeometry(0.022, 0.022, 0.04);
    const strapGeo = new THREE.BoxGeometry(0.74, 0.09, 0.10);
    const bellGeo = new THREE.CylinderGeometry(0.062, 0.105, 0.17, 10);
    const clapperGeo = new THREE.SphereGeometry(0.032, 8, 6);
    const udderGeo = new RoundedBoxGeometry(0.38, 0.16, 0.34, 2, 0.045);
    const tailGeo = new THREE.BoxGeometry(0.08, 0.48, 0.08);
    const tailTuftGeo = new RoundedBoxGeometry(0.14, 0.16, 0.14, 2, 0.03);

    const hideMat = new THREE.MeshStandardMaterial({map: hideTex, roughness: 0.84});
    const creamMat = new THREE.MeshStandardMaterial({color: '#f5f2eb', roughness: 0.84});
    const spotDarkMat = new THREE.MeshStandardMaterial({color: '#1f1d22', roughness: 0.82});
    const snoutMat = new THREE.MeshStandardMaterial({color: '#f2a8b4', roughness: 0.66});
    const nostrilMat = new THREE.MeshStandardMaterial({color: '#8f4f5c', roughness: 0.72});
    const hornMat = new THREE.MeshStandardMaterial({color: '#eadcb8', roughness: 0.56});
    const hoofMat = new THREE.MeshStandardMaterial({color: '#221e24', roughness: 0.64});
    const eyeWhiteMat = new THREE.MeshStandardMaterial({color: '#fbfaf6', roughness: 0.38});
    const eyeDarkMat = new THREE.MeshStandardMaterial({color: '#1a161b', roughness: 0.25});
    const strapMat = new THREE.MeshStandardMaterial({color: '#6b3426', roughness: 0.74});
    const bellGoldMat = new THREE.MeshStandardMaterial({
      color: '#e6b83e',
      roughness: 0.28,
      metalness: 0.78,
    });

    return {
      textures: [hideTex],
      geometries: [
        bodyGeo,
        legGeo,
        hoofGeo,
        headGeo,
        snoutGeo,
        nostrilGeo,
        hornGeo,
        earGeo,
        eyeGeo,
        pupilGeo,
        catchlightGeo,
        strapGeo,
        bellGeo,
        clapperGeo,
        udderGeo,
        tailGeo,
        tailTuftGeo,
      ],
      materials: [
        hideMat,
        creamMat,
        spotDarkMat,
        snoutMat,
        nostrilMat,
        hornMat,
        hoofMat,
        eyeWhiteMat,
        eyeDarkMat,
        strapMat,
        bellGoldMat,
      ],
      bodyGeo,
      legGeo,
      hoofGeo,
      headGeo,
      snoutGeo,
      nostrilGeo,
      hornGeo,
      earGeo,
      eyeGeo,
      pupilGeo,
      catchlightGeo,
      strapGeo,
      bellGeo,
      clapperGeo,
      udderGeo,
      tailGeo,
      tailTuftGeo,
      hideMat,
      creamMat,
      spotDarkMat,
      snoutMat,
      nostrilMat,
      hornMat,
      hoofMat,
      eyeWhiteMat,
      eyeDarkMat,
      strapMat,
      bellGoldMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.textures.forEach((t) => t.dispose());
      assets.geometries.forEach((g) => g.dispose());
      assets.materials.forEach((m) => m.dispose());
    };
  }, [assets]);

  const blinkPeriod = 4.2;
  const blinkPhase = tSec % blinkPeriod;
  const isBlinking = blinkPhase > blinkPeriod - 0.16;
  const chewBob = Math.sin(tSec * 2.4) * 0.014;
  const headPitch = Math.sin(tSec * 1.15) * 0.04;
  const headYaw = Math.sin(tSec * 0.65) * 0.08;
  const bellSwing = Math.sin(tSec * 2.1) * 0.11;
  const earFlickL = Math.max(0, Math.sin(tSec * 1.7)) > 0.94 ? 0.24 : 0.0;
  const tailSway = Math.sin(tSec * 2.8) * 0.24;

  return (
    <group
      name="the_mountain_cow"
      position={position}
      rotation={[0, rotationY, 0]}
      scale={[scale, scale, scale]}
      visible={visible}
    >
      {/* Four sturdy blocky legs grounded strictly at y = 0 */}
      {[
        [-0.34, 0.54, true],
        [0.34, 0.54, false],
        [-0.34, -0.54, false],
        [0.34, -0.54, true],
      ].map(([lx, lz, darkLeg], i) => (
        <group key={i} position={[lx as number, 0, lz as number]}>
          <mesh position={[0, 0.05, 0]} geometry={assets.hoofGeo} material={assets.hoofMat} castShadow receiveShadow />
          <mesh
            position={[0, 0.36, 0]}
            geometry={assets.legGeo}
            material={darkLeg ? assets.spotDarkMat : assets.creamMat}
            castShadow
            receiveShadow
          />
        </group>
      ))}

      {/* Spotted blocky barrel body */}
      <group position={[0, 1.00 + chewBob * 0.4, 0]}>
        <mesh geometry={assets.bodyGeo} material={assets.hideMat} castShadow receiveShadow />
        {/* Cute pink udder */}
        <mesh position={[0, -0.44, -0.28]} geometry={assets.udderGeo} material={assets.snoutMat} />
        {/* Flicking tail */}
        <group position={[0, 0.28, -0.78]} rotation={[0.16, 0, tailSway]}>
          <mesh position={[0, -0.24, -0.02]} geometry={assets.tailGeo} material={assets.creamMat} castShadow />
          <mesh position={[0, -0.50, -0.02]} geometry={assets.tailTuftGeo} material={assets.spotDarkMat} />
        </group>

        {/* Neck collar strap + swaying gold cowbell */}
        <group position={[0, 0.04, 0.78]}>
          <mesh geometry={assets.strapGeo} material={assets.strapMat} castShadow />
          <group position={[0, -0.04, 0.06]} rotation={[0, 0, bellSwing]}>
            <mesh position={[0, -0.10, 0]} geometry={assets.bellGeo} material={assets.bellGoldMat} castShadow />
            <mesh position={[0, -0.19, 0]} geometry={assets.clapperGeo} material={assets.bellGoldMat} />
          </group>
        </group>

        {/* Placid blocky head */}
        <group position={[0, 0.28 + chewBob, 0.96]} rotation={[headPitch, headYaw, 0]}>
          <mesh geometry={assets.headGeo} material={assets.hideMat} castShadow receiveShadow />

          {/* Big iconic pink snout + nostrils */}
          <mesh
            position={[0, -0.13, 0.34]}
            geometry={assets.snoutGeo}
            material={assets.snoutMat}
            castShadow
          />
          <mesh
            position={[-0.12, -0.11, 0.435]}
            scale={[0.8, 1.0, 0.55]}
            geometry={assets.nostrilGeo}
            material={assets.nostrilMat}
          />
          <mesh
            position={[0.12, -0.11, 0.435]}
            scale={[0.8, 1.0, 0.55]}
            geometry={assets.nostrilGeo}
            material={assets.nostrilMat}
          />

          {/* Tiny cream horns */}
          <mesh
            position={[-0.24, 0.37, -0.02]}
            rotation={[0.08, 0, 0.32]}
            geometry={assets.hornGeo}
            material={assets.hornMat}
            castShadow
          />
          <mesh
            position={[0.24, 0.37, -0.02]}
            rotation={[0.08, 0, -0.32]}
            geometry={assets.hornGeo}
            material={assets.hornMat}
            castShadow
          />

          {/* Side ears */}
          <mesh
            position={[-0.43, 0.16, -0.04]}
            rotation={[0, 0, -0.22 - earFlickL]}
            geometry={assets.earGeo}
            material={assets.spotDarkMat}
            castShadow
          />
          <mesh
            position={[0.43, 0.16, -0.04]}
            rotation={[0, 0, 0.22]}
            geometry={assets.earGeo}
            material={assets.creamMat}
            castShadow
          />

          {/* Placid blinking eyes */}
          {[-0.20, 0.20].map((ex, ei) => (
            <group key={ei} position={[ex, 0.08, 0.305]}>
              <mesh
                scale={isBlinking ? [1.0, 0.16, 1.0] : [1.0, 1.0, 1.0]}
                geometry={assets.eyeGeo}
                material={isBlinking ? assets.spotDarkMat : assets.eyeWhiteMat}
              />
              {!isBlinking && (
                <>
                  <mesh
                    position={[ei === 0 ? -0.014 : 0.014, -0.008, 0.005]}
                    geometry={assets.pupilGeo}
                    material={assets.eyeDarkMat}
                  />
                  <mesh
                    position={[ei === 0 ? -0.026 : 0.004, 0.020, 0.008]}
                    geometry={assets.catchlightGeo}
                    material={assets.eyeWhiteMat}
                  />
                </>
              )}
            </group>
          ))}
        </group>
      </group>
    </group>
  );
};

export interface ShoulderChickRigProps {
  position: [number, number, number];
  tSec: number;
  visible?: boolean;
}

/**
 * Adorable tiny yellow smiling chick (`#ffd842`, orange beak, cute eyes)
 * designed to perch happily on a character's shoulder.
 */
export const ShoulderChickRig: React.FC<ShoulderChickRigProps> = ({
  position,
  tSec,
  visible = true,
}) => {
  const assets = useMemo(() => {
    const bodyGeo = new THREE.SphereGeometry(0.115, 14, 12);
    const bellyGeo = new THREE.SphereGeometry(0.088, 12, 10);
    const headTuftGeo = new THREE.ConeGeometry(0.028, 0.072, 6);
    const wingGeo = new THREE.SphereGeometry(0.056, 10, 8);
    const beakGeo = new THREE.ConeGeometry(0.036, 0.068, 4);
    beakGeo.rotateX(Math.PI / 2);
    const eyeGeo = new THREE.SphereGeometry(0.019, 8, 8);
    const shineGeo = new THREE.SphereGeometry(0.008, 6, 6);
    const cheekGeo = new THREE.SphereGeometry(0.024, 8, 6);
    const smileGeo = new THREE.TorusGeometry(0.024, 0.006, 6, 12, Math.PI);
    const footGeo = new RoundedBoxGeometry(0.048, 0.018, 0.066, 1, 0.006);

    const yellowMat = new THREE.MeshStandardMaterial({
      color: '#ffd842',
      roughness: 0.72,
      emissive: '#382a04',
      emissiveIntensity: 0.16,
    });
    const bellyMat = new THREE.MeshStandardMaterial({color: '#fff099', roughness: 0.78});
    const orangeMat = new THREE.MeshStandardMaterial({color: '#ff9824', roughness: 0.48});
    const eyeMat = new THREE.MeshStandardMaterial({color: '#1c1518', roughness: 0.22});
    const shineMat = new THREE.MeshStandardMaterial({color: '#ffffff', roughness: 0.18});
    const cheekMat = new THREE.MeshStandardMaterial({color: '#ff9bb0', roughness: 0.70});

    return {
      geometries: [bodyGeo, bellyGeo, headTuftGeo, wingGeo, beakGeo, eyeGeo, shineGeo, cheekGeo, smileGeo, footGeo],
      materials: [yellowMat, bellyMat, orangeMat, eyeMat, shineMat, cheekMat],
      bodyGeo,
      bellyGeo,
      headTuftGeo,
      wingGeo,
      beakGeo,
      eyeGeo,
      shineGeo,
      cheekGeo,
      smileGeo,
      footGeo,
      yellowMat,
      bellyMat,
      orangeMat,
      eyeMat,
      shineMat,
      cheekMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.geometries.forEach((g) => g.dispose());
      assets.materials.forEach((m) => m.dispose());
    };
  }, [assets]);

  const hopY = Math.abs(Math.sin(tSec * 4.4)) * 0.022;
  const tiltZ = Math.sin(tSec * 2.2) * 0.10;
  const flutter = Math.sin(tSec * 12.0) * 0.22;
  const blink = (tSec + 0.9) % 3.6 > 3.48;

  return (
    <group name="shoulder_chick" position={position} visible={visible}>
      {/* Little orange feet seated cleanly at local y = 0 */}
      <mesh position={[-0.044, 0.01, 0.015]} geometry={assets.footGeo} material={assets.orangeMat} />
      <mesh position={[0.044, 0.01, 0.015]} geometry={assets.footGeo} material={assets.orangeMat} />

      <group position={[0, 0.11 + hopY, 0]} rotation={[0, 0, tiltZ]}>
        {/* Plump round chick body */}
        <mesh scale={[1.0, 0.96, 0.96]} geometry={assets.bodyGeo} material={assets.yellowMat} castShadow />
        <mesh position={[0, -0.02, 0.046]} scale={[0.92, 0.86, 0.72]} geometry={assets.bellyGeo} material={assets.bellyMat} />

        {/* Tiny cowlick feather tuft */}
        <mesh
          position={[0.01, 0.12, 0.0]}
          rotation={[0.12, 0, -0.25]}
          geometry={assets.headTuftGeo}
          material={assets.yellowMat}
        />

        {/* Flapping tiny side wings */}
        <mesh
          position={[-0.108, -0.005, -0.01]}
          scale={[0.52, 0.86, 1.0]}
          rotation={[0, 0, 0.36 + flutter]}
          geometry={assets.wingGeo}
          material={assets.yellowMat}
        />
        <mesh
          position={[0.108, -0.005, -0.01]}
          scale={[0.52, 0.86, 1.0]}
          rotation={[0, 0, -0.36 - flutter]}
          geometry={assets.wingGeo}
          material={assets.yellowMat}
        />

        {/* Cute orange beak + smile arc */}
        <mesh position={[0, 0.006, 0.115]} rotation={[0.08, 0, 0]} geometry={assets.beakGeo} material={assets.orangeMat} />
        <mesh
          position={[0, -0.022, 0.102]}
          rotation={[0, 0, Math.PI]}
          geometry={assets.smileGeo}
          material={assets.orangeMat}
        />

        {/* Cute glossy eyes + rosy cheeks */}
        {[-0.046, 0.046].map((ex, idx) => (
          <group key={idx} position={[ex, 0.036, 0.095]}>
            <mesh
              scale={blink ? [1.0, 0.2, 0.8] : [1.0, 1.0, 0.8]}
              geometry={assets.eyeGeo}
              material={assets.eyeMat}
            />
            {!blink && (
              <mesh
                position={[idx === 0 ? -0.005 : 0.005, 0.006, 0.014]}
                geometry={assets.shineGeo}
                material={assets.shineMat}
              />
            )}
            <mesh
              position={[idx === 0 ? -0.018 : 0.018, -0.036, -0.008]}
              scale={[1.0, 0.65, 0.4]}
              geometry={assets.cheekGeo}
              material={assets.cheekMat}
            />
          </group>
        ))}
      </group>
    </group>
  );
};

export interface FarmOxRigProps {
  position: [number, number, number];
  rotationY?: number;
  tSec: number;
  visible?: boolean;
}

/**
 * Blocky brown-and-cream farm ox designed to peek calmly behind the yard fence.
 */
export const FarmOxRig: React.FC<FarmOxRigProps> = ({
  position,
  rotationY = 0,
  tSec,
  visible = true,
}) => {
  const assets = useMemo(() => {
    const bodyGeo = new RoundedBoxGeometry(1.18, 0.94, 1.66, 3, 0.09);
    const shoulderHumpGeo = new RoundedBoxGeometry(1.06, 0.30, 0.72, 3, 0.08);
    const legGeo = new RoundedBoxGeometry(0.30, 0.58, 0.30, 2, 0.04);
    const hoofGeo = new RoundedBoxGeometry(0.31, 0.10, 0.32, 2, 0.025);
    const headGeo = new RoundedBoxGeometry(0.76, 0.66, 0.68, 3, 0.07);
    const blazeGeo = new RoundedBoxGeometry(0.24, 0.40, 0.04, 2, 0.015);
    const muzzleGeo = new RoundedBoxGeometry(0.62, 0.28, 0.20, 3, 0.055);
    const ringGeo = new THREE.TorusGeometry(0.068, 0.016, 8, 16);
    const hornBaseGeo = new THREE.CylinderGeometry(0.048, 0.068, 0.24, 8);
    const hornTipGeo = new THREE.ConeGeometry(0.048, 0.20, 8);
    const earGeo = new RoundedBoxGeometry(0.26, 0.12, 0.10, 2, 0.025);
    const eyeGeo = new THREE.BoxGeometry(0.11, 0.095, 0.032);
    const pupilGeo = new THREE.BoxGeometry(0.052, 0.062, 0.038);
    const yokeGeo = new RoundedBoxGeometry(0.92, 0.16, 0.18, 2, 0.03);
    const tailGeo = new THREE.BoxGeometry(0.085, 0.52, 0.085);

    const coatMat = new THREE.MeshStandardMaterial({color: '#6d472e', roughness: 0.86});
    const creamMat = new THREE.MeshStandardMaterial({color: '#eadbc0', roughness: 0.84});
    const hornMat = new THREE.MeshStandardMaterial({color: '#dfd0b2', roughness: 0.58});
    const hoofMat = new THREE.MeshStandardMaterial({color: '#2c1f19', roughness: 0.66});
    const ringMat = new THREE.MeshStandardMaterial({color: '#d6a642', roughness: 0.32, metalness: 0.78});
    const yokeMat = new THREE.MeshStandardMaterial({color: '#4e331f', roughness: 0.80});
    const eyeWhiteMat = new THREE.MeshStandardMaterial({color: '#f8f3e8', roughness: 0.40});
    const eyeDarkMat = new THREE.MeshStandardMaterial({color: '#1b1412', roughness: 0.28});

    return {
      geometries: [
        bodyGeo,
        shoulderHumpGeo,
        legGeo,
        hoofGeo,
        headGeo,
        blazeGeo,
        muzzleGeo,
        ringGeo,
        hornBaseGeo,
        hornTipGeo,
        earGeo,
        eyeGeo,
        pupilGeo,
        yokeGeo,
        tailGeo,
      ],
      materials: [coatMat, creamMat, hornMat, hoofMat, ringMat, yokeMat, eyeWhiteMat, eyeDarkMat],
      bodyGeo,
      shoulderHumpGeo,
      legGeo,
      hoofGeo,
      headGeo,
      blazeGeo,
      muzzleGeo,
      ringGeo,
      hornBaseGeo,
      hornTipGeo,
      earGeo,
      eyeGeo,
      pupilGeo,
      yokeGeo,
      tailGeo,
      coatMat,
      creamMat,
      hornMat,
      hoofMat,
      ringMat,
      yokeMat,
      eyeWhiteMat,
      eyeDarkMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.geometries.forEach((g) => g.dispose());
      assets.materials.forEach((m) => m.dispose());
    };
  }, [assets]);

  const breatheY = Math.sin(tSec * 1.9 + 0.6) * 0.015;
  const headYaw = Math.sin(tSec * 0.55 + 1.2) * 0.10;
  const isBlinking = (tSec + 1.8) % 4.6 > 4.44;
  const tailSway = Math.sin(tSec * 2.2 + 0.4) * 0.20;

  return (
    <group name="farm_ox" position={position} rotation={[0, rotationY, 0]} visible={visible}>
      {/* Four sturdy legs grounded at y = 0 */}
      {[
        [-0.39, 0.58],
        [0.39, 0.58],
        [-0.39, -0.58],
        [0.39, -0.58],
      ].map(([lx, lz], i) => (
        <group key={i} position={[lx, 0, lz]}>
          <mesh position={[0, 0.05, 0]} geometry={assets.hoofGeo} material={assets.hoofMat} castShadow receiveShadow />
          <mesh position={[0, 0.36, 0]} geometry={assets.legGeo} material={assets.creamMat} castShadow receiveShadow />
        </group>
      ))}

      {/* Sturdy brown & cream body */}
      <group position={[0, 1.05 + breatheY * 0.5, 0]}>
        <mesh geometry={assets.bodyGeo} material={assets.coatMat} castShadow receiveShadow />
        <mesh position={[0, 0.48, 0.36]} geometry={assets.shoulderHumpGeo} material={assets.coatMat} castShadow />
        <mesh position={[0, 0.08, 0.84]} geometry={assets.yokeGeo} material={assets.yokeMat} castShadow />

        {/* Tail */}
        <group position={[0, 0.30, -0.84]} rotation={[0.14, 0, tailSway]}>
          <mesh position={[0, -0.26, -0.02]} geometry={assets.tailGeo} material={assets.creamMat} castShadow />
        </group>

        {/* Head peeking over yard fence */}
        <group position={[0, 0.30 + breatheY, 1.04]} rotation={[0.04, headYaw, 0]}>
          <mesh geometry={assets.headGeo} material={assets.coatMat} castShadow receiveShadow />
          {/* Cream forehead blaze & muzzle */}
          <mesh position={[0, 0.14, 0.338]} geometry={assets.blazeGeo} material={assets.creamMat} />
          <mesh position={[0, -0.14, 0.36]} geometry={assets.muzzleGeo} material={assets.creamMat} castShadow />
          {/* Brass nose ring */}
          <mesh
            position={[0, -0.24, 0.46]}
            rotation={[0.25, 0, 0]}
            geometry={assets.ringGeo}
            material={assets.ringMat}
          />

          {/* Wide sturdy curved pale horns */}
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 0.36, 0.28, -0.02]} rotation={[0.08, 0, side * -1.05]}>
              <mesh position={[0, 0.12, 0]} geometry={assets.hornBaseGeo} material={assets.hornMat} castShadow />
              <mesh
                position={[side * -0.04, 0.28, 0.03]}
                rotation={[0.22, 0, side * 0.56]}
                geometry={assets.hornTipGeo}
                material={assets.hornMat}
                castShadow
              />
            </group>
          ))}

          {/* Ears */}
          <mesh position={[-0.48, 0.14, -0.04]} rotation={[0, 0, -0.18]} geometry={assets.earGeo} material={assets.coatMat} />
          <mesh position={[0.48, 0.14, -0.04]} rotation={[0, 0, 0.18]} geometry={assets.earGeo} material={assets.coatMat} />

          {/* Calm blinking eyes */}
          {[-0.22, 0.22].map((ex, ei) => (
            <group key={ei} position={[ex, 0.08, 0.336]}>
              <mesh
                scale={isBlinking ? [1.0, 0.18, 1.0] : [1.0, 1.0, 1.0]}
                geometry={assets.eyeGeo}
                material={isBlinking ? assets.hoofMat : assets.eyeWhiteMat}
              />
              {!isBlinking && (
                <mesh position={[0, -0.008, 0.005]} geometry={assets.pupilGeo} material={assets.eyeDarkMat} />
              )}
            </group>
          ))}
        </group>
      </group>
    </group>
  );
};
