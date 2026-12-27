import type {} from '@react-three/fiber';
import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {dkdMulberry32} from '../timeline';

export interface CottageSeasonsAddonProps {
  visible: boolean;
  tSec: number;
  season?: 'spring_blossom' | 'winter_snow' | 'none';
}

// Matching roof geometry constants from MountainCottageExterior
const COTTAGE_Z = -4.6;
const COTTAGE_EAVE_Y = 2.86;
const COTTAGE_RIDGE_H = 1.88;
const COTTAGE_ROOF_HALF_Z = 2.05;
const COTTAGE_ROOF_SLOPE_LEN = Math.hypot(COTTAGE_ROOF_HALF_Z, COTTAGE_RIDGE_H);
const COTTAGE_ROOF_ANGLE = Math.atan2(COTTAGE_RIDGE_H, COTTAGE_ROOF_HALF_Z);

function makePetalGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.06);
  s.quadraticCurveTo(0.065, -0.015, 0.046, 0.055);
  s.quadraticCurveTo(0.015, 0.042, 0, 0.025);
  s.quadraticCurveTo(-0.015, 0.042, -0.046, 0.055);
  s.quadraticCurveTo(-0.065, -0.015, 0, -0.06);
  const geo = new THREE.ShapeGeometry(s, 5);
  return geo;
}

function makeSnowBlanketGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(34, 34, 42, 42);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z + 2.2);
    let y = 0.06;
    if (r > 9.2) {
      const t = (r - 9.2) / 28;
      y = -t * t * 9.5 + Math.sin(x * 0.14) * Math.cos(z * 0.13) * 0.65 * Math.min(1, t * 2) + 0.06;
    } else {
      // Subtle pillowy wind-swept snow drifts near yard perimeter
      const drift = Math.max(0, (r - 3.8) / 5.4);
      y += drift * (0.06 + 0.04 * Math.sin(x * 0.8 + z * 0.6));
    }
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeDemonHornGeo(side: -1 | 1): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.22, 0.26, 0.02),
    new THREE.Vector3(side * 0.48, 0.48, -0.02),
    new THREE.Vector3(side * 0.66, 0.82, 0.06),
    new THREE.Vector3(side * 0.56, 1.18, 0.18),
  ]);
  const geo = new THREE.TubeGeometry(curve, 18, 0.088, 10, false);
  // Taper smoothly from thick base to sharp demon-horn tip
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const segIdx = Math.floor(i / 11);
    const t = Math.min(1, segIdx / 18);
    curve.getPointAt(t, center);
    v.fromBufferAttribute(pos, i).sub(center);
    const taper = Math.pow(1 - t * 0.92, 0.85);
    // Subtle Demon King ridged rings along horn
    const ridge = 1 + Math.sin(t * 26) * 0.09 * (1 - t);
    v.multiplyScalar(taper * ridge).add(center);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export const CottageSeasonsAddon: React.FC<CottageSeasonsAddonProps> = ({
  visible,
  tSec,
  season = 'none',
}) => {
  const petalRef = useRef<THREE.InstancedMesh>(null);
  const settledPetalRef = useRef<THREE.InstancedMesh>(null);
  const snowFlakeRef = useRef<THREE.InstancedMesh>(null);
  const scarfTailRef = useRef<THREE.Mesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpColor = useMemo(() => new THREE.Color(), []);

  const assets = useMemo(() => {
    const rng = dkdMulberry32(9305);

    const petalGeo = makePetalGeometry();
    const snowBlanketGeo = makeSnowBlanketGeometry();
    const flakeGeo = new THREE.CircleGeometry(0.055, 6);
    const leftHornGeo = makeDemonHornGeo(-1);
    const rightHornGeo = makeDemonHornGeo(1);

    const petalMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.55,
      side: THREE.DoubleSide,
      emissive: '#ffbfd2',
      emissiveIntensity: 0.18,
    });
    const flakeMat = new THREE.MeshBasicMaterial({
      color: '#f6fbff',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const snowMat = new THREE.MeshStandardMaterial({
      color: '#f4f8ff',
      roughness: 0.72,
      metalness: 0.02,
    });
    const snowShadowMat = new THREE.MeshStandardMaterial({
      color: '#e6effa',
      roughness: 0.78,
    });
    const iceMat = new THREE.MeshStandardMaterial({
      color: '#d4efff',
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.78,
    });
    const hornMat = new THREE.MeshStandardMaterial({
      color: '#18131d',
      roughness: 0.28,
      metalness: 0.32,
      emissive: '#2c0f1b',
      emissiveIntensity: 0.35,
    });
    const coalMat = new THREE.MeshStandardMaterial({
      color: '#17151a',
      roughness: 0.85,
    });
    const carrotMat = new THREE.MeshStandardMaterial({
      color: '#ff6e1a',
      emissive: '#ff4900',
      emissiveIntensity: 0.95,
      roughness: 0.45,
    });
    const stickMat = new THREE.MeshStandardMaterial({
      color: '#4e3522',
      roughness: 0.94,
    });
    const scarfMat = new THREE.MeshStandardMaterial({
      color: '#b82532',
      roughness: 0.82,
    });
    const redGlintMat = new THREE.MeshBasicMaterial({
      color: '#ff3434',
    });

    // Swirling blossom petals data
    const petalPalette = ['#ffd2e0', '#ffa8c4', '#ffecf2', '#f78cb0'];
    const petals = Array.from({length: 360}, () => ({
      bx: (rng() - 0.5) * 20,
      by: rng() * 9.5,
      bz: -7.5 + rng() * 14,
      speedY: 0.55 + rng() * 0.72,
      driftX: 0.9 + rng() * 0.85,
      phase: rng() * Math.PI * 2,
      spin: 1.5 + rng() * 2.4,
      scale: 0.9 + rng() * 0.85,
      hex: petalPalette[Math.floor(rng() * petalPalette.length)],
    }));

    // Settled petals on grass & path edges
    const settledPetals = Array.from({length: 160}, () => {
      const ang = rng() * Math.PI * 2;
      const rad = 1.0 + rng() * 8.2;
      return {
        x: Math.cos(ang) * rad,
        z: Math.sin(ang) * rad - 1.5,
        yaw: rng() * Math.PI * 2,
        scale: 0.85 + rng() * 0.9,
        hex: petalPalette[Math.floor(rng() * petalPalette.length)],
      };
    });

    // Falling winter snowflakes
    const flakes = Array.from({length: 420}, () => ({
      bx: (rng() - 0.5) * 22,
      by: rng() * 10.5,
      bz: -8.0 + rng() * 15,
      speedY: 0.85 + rng() * 0.95,
      swayAmp: 0.35 + rng() * 0.55,
      phase: rng() * Math.PI * 2,
      scale: 0.65 + rng() * 1.1,
    }));

    return {
      petalGeo,
      snowBlanketGeo,
      flakeGeo,
      leftHornGeo,
      rightHornGeo,
      petalMat,
      flakeMat,
      snowMat,
      snowShadowMat,
      iceMat,
      hornMat,
      coalMat,
      carrotMat,
      stickMat,
      scarfMat,
      redGlintMat,
      petals,
      settledPetals,
      flakes,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.petalGeo.dispose();
      assets.snowBlanketGeo.dispose();
      assets.flakeGeo.dispose();
      assets.leftHornGeo.dispose();
      assets.rightHornGeo.dispose();
      assets.petalMat.dispose();
      assets.flakeMat.dispose();
      assets.snowMat.dispose();
      assets.snowShadowMat.dispose();
      assets.iceMat.dispose();
      assets.hornMat.dispose();
      assets.coalMat.dispose();
      assets.carrotMat.dispose();
      assets.stickMat.dispose();
      assets.scarfMat.dispose();
      assets.redGlintMat.dispose();
    };
  }, [assets]);

  // Populate colors & settled petals once
  useLayoutEffect(() => {
    if (petalRef.current) {
      assets.petals.forEach((p, i) => {
        tmpColor.set(p.hex);
        petalRef.current!.setColorAt(i, tmpColor);
      });
      if (petalRef.current.instanceColor) petalRef.current.instanceColor.needsUpdate = true;
    }

    if (settledPetalRef.current) {
      assets.settledPetals.forEach((sp, i) => {
        dummy.position.set(sp.x, 0.062, sp.z);
        dummy.rotation.set(-Math.PI / 2, 0, sp.yaw);
        dummy.scale.setScalar(sp.scale);
        dummy.updateMatrix();
        settledPetalRef.current!.setMatrixAt(i, dummy.matrix);
        tmpColor.set(sp.hex);
        settledPetalRef.current!.setColorAt(i, tmpColor);
      });
      settledPetalRef.current.instanceMatrix.needsUpdate = true;
      if (settledPetalRef.current.instanceColor) {
        settledPetalRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [assets, dummy, tmpColor]);

  // Deterministic seasonal particle animations
  useLayoutEffect(() => {
    if (season === 'spring_blossom' && petalRef.current) {
      assets.petals.forEach((p, i) => {
        const y = ((p.by - tSec * p.speedY) % 9.5 + 9.5) % 9.5 + 0.08;
        const x =
          ((p.bx + tSec * p.driftX + Math.sin(tSec * 1.45 + p.phase) * 0.9 + 10) % 20 + 20) %
            20 -
          10;
        const z = p.bz + Math.cos(tSec * 1.15 + p.phase) * 0.65;
        dummy.position.set(x, y, z);
        dummy.rotation.set(
          tSec * p.spin + p.phase,
          tSec * p.spin * 0.72 + p.phase,
          Math.sin(tSec * 2.2 + p.phase) * 0.9,
        );
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        petalRef.current!.setMatrixAt(i, dummy.matrix);
      });
      petalRef.current.instanceMatrix.needsUpdate = true;
    }

    if (season === 'winter_snow' && snowFlakeRef.current) {
      assets.flakes.forEach((f, i) => {
        const y = ((f.by - tSec * f.speedY) % 10.5 + 10.5) % 10.5 + 0.05;
        const x = f.bx + Math.sin(tSec * 1.1 + f.phase) * f.swayAmp;
        const z = f.bz + Math.cos(tSec * 0.9 + f.phase) * f.swayAmp * 0.6;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, tSec * 0.6 + f.phase);
        dummy.scale.setScalar(f.scale);
        dummy.updateMatrix();
        snowFlakeRef.current!.setMatrixAt(i, dummy.matrix);
      });
      snowFlakeRef.current.instanceMatrix.needsUpdate = true;
    }

    if (scarfTailRef.current) {
      scarfTailRef.current.rotation.z = -0.35 + Math.sin(tSec * 2.8) * 0.14;
      scarfTailRef.current.rotation.y = 0.25 + Math.cos(tSec * 2.1) * 0.12;
    }
  }, [assets, dummy, season, tSec]);

  const normalY = Math.cos(COTTAGE_ROOF_ANGLE);
  const normalZ = Math.sin(COTTAGE_ROOF_ANGLE);
  const frontSnowY = COTTAGE_EAVE_Y + COTTAGE_RIDGE_H * 0.5 + 0.055 + normalY * 0.14;
  const frontSnowZ = COTTAGE_Z + COTTAGE_ROOF_HALF_Z * 0.5 + normalZ * 0.14;
  const backSnowZ = COTTAGE_Z - COTTAGE_ROOF_HALF_Z * 0.5 - normalZ * 0.14;

  return (
    <group visible={visible} name="cottage_seasons_addon">
      {/* === SPRING CHERRY BLOSSOM === */}
      <group visible={season === 'spring_blossom'} name="season_spring_blossom">
        <instancedMesh
          ref={petalRef}
          args={[assets.petalGeo, assets.petalMat, assets.petals.length]}
        />
        <instancedMesh
          ref={settledPetalRef}
          args={[assets.petalGeo, assets.petalMat, assets.settledPetals.length]}
        />
      </group>

      {/* === WINTER SNOW + GIANT HORNED DEMON-SNOWMAN === */}
      <group visible={season === 'winter_snow'} name="season_winter_snow">
        {/* Crisp white snow yard blanket overlay */}
        <mesh
          geometry={assets.snowBlanketGeo}
          material={assets.snowMat}
          receiveShadow
          name="snow_yard_blanket"
        />

        {/* Falling snowflakes */}
        <instancedMesh
          ref={snowFlakeRef}
          args={[assets.flakeGeo, assets.flakeMat, assets.flakes.length]}
        />

        {/* Cottage snow roof cap + puffy ridge + eave icicles */}
        <group name="cottage_snow_roof_cap">
          <mesh
            position={[0, frontSnowY, frontSnowZ]}
            rotation={[COTTAGE_ROOF_ANGLE, 0, 0]}
            castShadow
            receiveShadow
            material={assets.snowMat}
          >
            <boxGeometry args={[5.36, 0.22, COTTAGE_ROOF_SLOPE_LEN + 0.08]} />
          </mesh>
          <mesh
            position={[0, frontSnowY, backSnowZ]}
            rotation={[-COTTAGE_ROOF_ANGLE, 0, 0]}
            castShadow
            receiveShadow
            material={assets.snowMat}
          >
            <boxGeometry args={[5.36, 0.22, COTTAGE_ROOF_SLOPE_LEN + 0.08]} />
          </mesh>
          {/* Rounded ridge bolster */}
          <mesh
            position={[0, COTTAGE_EAVE_Y + COTTAGE_RIDGE_H + 0.26, COTTAGE_Z]}
            rotation={[0, 0, Math.PI / 2]}
            material={assets.snowMat}
          >
            <cylinderGeometry args={[0.24, 0.24, 5.4, 12]} />
          </mesh>
          {/* Eave pillow lip + translucent icicles */}
          {[-2.1, -1.25, -0.35, 0.55, 1.45, 2.2].map((ix, idx) => (
            <group key={`eave_${idx}`} position={[ix, COTTAGE_EAVE_Y + 0.06, COTTAGE_Z + 2.08]}>
              <mesh scale={[1.4, 0.55, 0.65]} material={assets.snowMat}>
                <sphereGeometry args={[0.26, 10, 8]} />
              </mesh>
              <mesh
                position={[0, -0.22 - (idx % 2) * 0.1, 0.04]}
                rotation={[Math.PI, 0, 0]}
                material={assets.iceMat}
              >
                <coneGeometry args={[0.042, 0.34 + (idx % 3) * 0.09, 6]} />
              </mesh>
            </group>
          ))}
          {/* Porch awning snow pillow */}
          <mesh
            position={[0, 2.34, COTTAGE_Z + 2.18]}
            rotation={[0.38, 0, 0]}
            material={assets.snowMat}
          >
            <boxGeometry args={[1.92, 0.16, 1.24]} />
          </mesh>
          {/* Chimney cap snow puff */}
          <mesh
            position={[1.56, 5.34, COTTAGE_Z - 0.58]}
            scale={[1.15, 0.45, 1.15]}
            material={assets.snowMat}
          >
            <sphereGeometry args={[0.45, 12, 10]} />
          </mesh>
        </group>

        {/* Firewood shed snow cap */}
        <mesh
          position={[-4.4, 2.0, -3.38]}
          rotation={[-0.24, 0.26, 0]}
          castShadow
          receiveShadow
          material={assets.snowMat}
        >
          <boxGeometry args={[2.62, 0.18, 1.8]} />
        </mesh>

        {/* Perimeter snowdrifts hugging cottage base */}
        {[
          [-1.7, 0.12, -2.85, 1.1, 0.35, 0.58],
          [1.65, 0.14, -2.8, 1.25, 0.38, 0.62],
          [-2.85, 0.12, -4.3, 0.72, 0.32, 1.4],
          [0.95, 0.11, 0.45, 1.35, 0.24, 0.68],
          [-3.9, 0.12, 0.72, 1.4, 0.26, 0.7],
        ].map(([dx, dy, dz, sx, sy, sz], idx) => (
          <mesh
            key={`drift_${idx}`}
            position={[dx, dy, dz]}
            scale={[sx, sy, sz]}
            receiveShadow
            material={assets.snowShadowMat}
          >
            <sphereGeometry args={[0.85, 12, 8]} />
          </mesh>
        ))}

        {/* === GIANT HORNED DEMON-SNOWMAN === */}
        <group position={[2.88, 0, -1.78]} rotation={[0, -0.36, 0]} name="giant_demon_snowman">
          {/* Mounded snow plinth */}
          <mesh position={[0, 0.1, 0]} scale={[1.38, 0.34, 1.38]} receiveShadow material={assets.snowShadowMat}>
            <sphereGeometry args={[0.88, 16, 10]} />
          </mesh>

          {/* Tier 1: Giant base sphere */}
          <mesh
            position={[0, 0.76, 0]}
            scale={[1.05, 0.9, 1.02]}
            castShadow
            receiveShadow
            material={assets.snowMat}
          >
            <sphereGeometry args={[0.86, 22, 18]} />
          </mesh>

          {/* Tier 2: Mid torso sphere */}
          <mesh
            position={[0, 1.72, 0]}
            scale={[1.04, 0.94, 0.98]}
            castShadow
            receiveShadow
            material={assets.snowMat}
          >
            <sphereGeometry args={[0.64, 22, 18]} />
          </mesh>
          {/* 3 Coal buttons on torso */}
          {[1.92, 1.68, 1.44].map((by, bi) => (
            <mesh key={`btn_${bi}`} position={[0, by, 0.61 - bi * 0.01]} material={assets.coalMat}>
              <sphereGeometry args={[0.072, 10, 10]} />
            </mesh>
          ))}

          {/* Gnarled raised stick arms (dramatic Demon King pose!) */}
          {[-1, 1].map((side) => (
            <group
              key={`arm_${side}`}
              position={[side * 0.56, 1.86, 0]}
              rotation={[0.18, 0, side * -0.95]}
            >
              <mesh position={[0, 0.42, 0]} castShadow material={assets.stickMat}>
                <cylinderGeometry args={[0.036, 0.056, 0.92, 7]} />
              </mesh>
              <mesh
                position={[side * 0.12, 0.78, 0.06]}
                rotation={[0.3, 0, side * -0.55]}
                material={assets.stickMat}
              >
                <cylinderGeometry args={[0.02, 0.032, 0.34, 6]} />
              </mesh>
              <mesh
                position={[-side * 0.09, 0.82, -0.05]}
                rotation={[-0.25, 0, side * 0.5]}
                material={assets.stickMat}
              >
                <cylinderGeometry args={[0.018, 0.028, 0.28, 6]} />
              </mesh>
            </group>
          ))}

          {/* Crimson Demon-King scarf wrapping the neck */}
          <mesh position={[0, 2.22, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow material={assets.scarfMat}>
            <torusGeometry args={[0.45, 0.095, 10, 24]} />
          </mesh>
          <mesh
            ref={scarfTailRef}
            position={[0.32, 2.02, 0.38]}
            rotation={[0.15, 0.25, -0.35]}
            castShadow
            material={assets.scarfMat}
          >
            <boxGeometry args={[0.18, 0.56, 0.06]} />
          </mesh>

          {/* Tier 3: Giant Snow Head */}
          <group position={[0, 2.66, 0]}>
            <mesh scale={[1.02, 0.96, 1.0]} castShadow receiveShadow material={assets.snowMat}>
              <sphereGeometry args={[0.47, 22, 18]} />
            </mesh>

            {/* Curved Black Demon Horns! */}
            <mesh geometry={assets.leftHornGeo} castShadow material={assets.hornMat} />
            <mesh geometry={assets.rightHornGeo} castShadow material={assets.hornMat} />

            {/* Fierce Slanted Coal Eyebrows */}
            <mesh position={[-0.17, 0.19, 0.43]} rotation={[0, 0.24, -0.44]} material={assets.coalMat}>
              <boxGeometry args={[0.25, 0.068, 0.07]} />
            </mesh>
            <mesh position={[0.17, 0.19, 0.43]} rotation={[0, -0.24, 0.44]} material={assets.coalMat}>
              <boxGeometry args={[0.25, 0.068, 0.07]} />
            </mesh>

            {/* Coal button eyes with fierce crimson pinpoint glints */}
            {[-0.16, 0.16].map((ex, ei) => (
              <group key={`eye_${ei}`} position={[ex, 0.09, 0.44]}>
                <mesh material={assets.coalMat}>
                  <sphereGeometry args={[0.068, 12, 12]} />
                </mesh>
                <mesh position={[0, 0, 0.065]} material={assets.redGlintMat}>
                  <sphereGeometry args={[0.022, 8, 8]} />
                </mesh>
              </group>
            ))}

            {/* Glowing Angry Carrot Nose */}
            <mesh
              position={[0, -0.02, 0.56]}
              rotation={[Math.PI / 2 - 0.14, 0, 0]}
              castShadow
              material={assets.carrotMat}
            >
              <coneGeometry args={[0.088, 0.48, 12]} />
            </mesh>

            {/* Jagged Grumpy Coal Grin */}
            {[
              [-0.19, -0.15, 0.41],
              [-0.1, -0.2, 0.44],
              [0, -0.22, 0.45],
              [0.1, -0.2, 0.44],
              [0.19, -0.15, 0.41],
            ].map(([mx, my, mz], mi) => (
              <mesh key={`smile_${mi}`} position={[mx, my, mz]} material={assets.coalMat}>
                <sphereGeometry args={[0.044, 8, 8]} />
              </mesh>
            ))}
          </group>
        </group>
      </group>
    </group>
  );
};
