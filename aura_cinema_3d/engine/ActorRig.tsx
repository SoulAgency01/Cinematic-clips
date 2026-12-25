import React, {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  ActorId,
  BrowMode,
  createFaceCanvasTexture,
  drawFaceToCanvas,
  EyeMode,
  MouthCue,
} from './FaceDecalSystem';
import {ActorPose} from './MotionEngine';

interface ActorRigProps {
  actorId: ActorId;
  position: [number, number, number];
  rotationY: number;
  pose: ActorPose;
  eye: EyeMode;
  brow: BrowMode;
  mouth: MouthCue;
}

function makeFabricBumpTexture(pattern: 'knit' | 'linen' | 'velvet'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);

  if (pattern === 'knit') {
    for (let x = 0; x < 128; x += 8) {
      for (let y = 0; y < 128; y += 8) {
        ctx.fillStyle = (x + y) % 16 === 0 ? '#a8a8a8' : '#585858';
        ctx.fillRect(x, y, 4, 6);
        ctx.fillStyle = '#c8c8c8';
        ctx.fillRect(x + 2, y + 1, 2, 3);
      }
    }
  } else if (pattern === 'linen') {
    for (let i = 0; i < 128; i += 4) {
      ctx.fillStyle = i % 8 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, i, 128, 2);
      ctx.fillRect(i, 0, 2, 128);
    }
  } else {
    for (let i = 0; i < 650; i++) {
      const x = (i * 37) % 128;
      const y = (i * 73) % 128;
      const v = 110 + ((i * 29) % 42);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

const COLORS: Record<
  ActorId,
  {
    skin: string;
    torso: string;
    pants: string;
    boot: string;
    accent: string;
    gold: string;
    hair: string;
    scale: number;
    fabric: 'knit' | 'linen' | 'velvet';
  }
> = {
  renn: {
    skin: '#f0cdb0',
    torso: '#535e36', // olive chunky knit sweater
    pants: '#3b2e26',
    boot: '#32221a',
    accent: '#822026', // crimson scarf
    gold: '#d9aa46',
    hair: '#3b271c',
    scale: 1.0,
    fabric: 'knit',
  },
  pip: {
    skin: '#9c6844',
    torso: '#e3d8c2', // cream laced tunic
    pants: '#3c3128',
    boot: '#3a2518',
    accent: '#c9b898', // beige canvas apron
    gold: '#6e4326', // leather satchel
    hair: '#3a2215',
    scale: 0.98,
    fabric: 'linen',
  },
  king: {
    skin: '#e8c4a6',
    torso: '#6e111b', // crimson velvet robe
    pants: '#281519',
    boot: '#231715',
    accent: '#8e1925',
    gold: '#d8aa43',
    hair: '#241e1a',
    scale: 1.28,
    fabric: 'velvet',
  },
};

export const ActorRig: React.FC<ActorRigProps> = ({
  actorId,
  position,
  rotationY,
  pose,
  eye,
  brow,
  mouth,
}) => {
  const cfg = COLORS[actorId];

  // Shared rounded geometries (clean beveled vinyl/Roblox proportions)
  const geos = useMemo(() => {
    return {
      head: new RoundedBoxGeometry(0.68, 0.64, 0.62, 4, 0.11),
      torso: new RoundedBoxGeometry(0.84, 0.88, 0.48, 4, 0.08),
      hips: new RoundedBoxGeometry(0.80, 0.24, 0.46, 3, 0.06),
      upperArm: new RoundedBoxGeometry(0.30, 0.42, 0.30, 3, 0.08),
      forearm: new RoundedBoxGeometry(0.28, 0.38, 0.28, 3, 0.07),
      thigh: new RoundedBoxGeometry(0.36, 0.44, 0.36, 3, 0.07),
      shin: new RoundedBoxGeometry(0.35, 0.38, 0.35, 3, 0.06),
      boot: new RoundedBoxGeometry(0.38, 0.24, 0.50, 3, 0.07),
      hairChunk: new RoundedBoxGeometry(0.26, 0.18, 0.28, 3, 0.06),
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const bumpTex = useMemo(() => makeFabricBumpTexture(cfg.fabric), [cfg.fabric]);
  useEffect(() => {
    return () => bumpTex.dispose();
  }, [bumpTex]);

  const faceObj = useMemo(() => createFaceCanvasTexture(), []);
  const lastFaceKey = useRef<string>('');
  useEffect(() => {
    return () => faceObj.texture.dispose();
  }, [faceObj]);

  const faceKey = `${actorId}|${eye}|${brow}|${mouth}`;
  if (lastFaceKey.current !== faceKey) {
    drawFaceToCanvas(faceObj.ctx, actorId, eye, brow, mouth);
    faceObj.texture.needsUpdate = true;
    lastFaceKey.current = faceKey;
  }

  // Slight wheat straw bobbing when Renn speaks/smirks
  const strawRotZ = mouth === 'smirk_half' ? -0.44 : mouth === 'X' ? -0.58 : -0.66;

  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={[cfg.scale, cfg.scale, cfg.scale]}>
      {/* Hips anchor (boots rest cleanly at y = 0) */}
      <group
        position={[pose.hipsPos.x, 0.94 + pose.hipsPos.y, pose.hipsPos.z]}
        rotation={[pose.hipsRot.x, pose.hipsRot.y, pose.hipsRot.z]}
      >
        <mesh geometry={geos.hips} castShadow receiveShadow>
          <meshStandardMaterial color={cfg.pants} roughness={0.78} />
        </mesh>

        {/* Left Leg */}
        <group position={[-0.21, -0.06, 0]} rotation={[pose.leftHipRot.x, pose.leftHipRot.y, pose.leftHipRot.z]}>
          <mesh position={[0, -0.22, 0]} geometry={geos.thigh} castShadow receiveShadow>
            <meshStandardMaterial color={cfg.pants} roughness={0.82} />
          </mesh>
          <group position={[0, -0.44, 0]} rotation={[pose.leftShinRot.x, 0, 0]}>
            <mesh position={[0, -0.18, 0]} geometry={geos.shin} castShadow receiveShadow>
              <meshStandardMaterial color={cfg.pants} roughness={0.82} />
            </mesh>
            <mesh position={[0, -0.34, 0.06]} geometry={geos.boot} castShadow receiveShadow>
              <meshStandardMaterial color={cfg.boot} roughness={0.55} metalness={0.08} />
            </mesh>
          </group>
        </group>

        {/* Right Leg */}
        <group position={[0.21, -0.06, 0]} rotation={[pose.rightHipRot.x, pose.rightHipRot.y, pose.rightHipRot.z]}>
          <mesh position={[0, -0.22, 0]} geometry={geos.thigh} castShadow receiveShadow>
            <meshStandardMaterial color={cfg.pants} roughness={0.82} />
          </mesh>
          <group position={[0, -0.44, 0]} rotation={[pose.rightShinRot.x, 0, 0]}>
            <mesh position={[0, -0.18, 0]} geometry={geos.shin} castShadow receiveShadow>
              <meshStandardMaterial color={cfg.pants} roughness={0.82} />
            </mesh>
            <mesh position={[0, -0.34, 0.06]} geometry={geos.boot} castShadow receiveShadow>
              <meshStandardMaterial color={cfg.boot} roughness={0.55} metalness={0.08} />
            </mesh>
          </group>
        </group>

        {/* Torso */}
        <group position={[0, 0.12, 0]} rotation={[pose.torsoRot.x, pose.torsoRot.y, pose.torsoRot.z]}>
          <mesh position={[0, 0.44, 0]} geometry={geos.torso} castShadow receiveShadow>
            <meshStandardMaterial
              color={cfg.torso}
              roughness={cfg.fabric === 'velvet' ? 0.72 : 0.86}
              bumpMap={bumpTex}
              bumpScale={cfg.fabric === 'knit' ? 0.025 : 0.015}
            />
          </mesh>

          {/* Character-specific torso details */}
          {actorId === 'renn' && (
            <>
              {/* Layered Crimson Scarf + Gold Brooch + Swaying Tail */}
              <mesh position={[0, 0.86, 0.02]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <torusGeometry args={[0.31, 0.11, 14, 28]} />
                <meshStandardMaterial color={cfg.accent} roughness={0.85} bumpMap={bumpTex} bumpScale={0.02} />
              </mesh>
              <mesh position={[0, 0.77, 0.06]} rotation={[Math.PI / 2.2, 0, 0]} castShadow>
                <torusGeometry args={[0.33, 0.09, 12, 24]} />
                <meshStandardMaterial color="#6e1a20" roughness={0.85} />
              </mesh>
              {/* Gold brooch button */}
              <mesh position={[0.16, 0.76, 0.34]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.065, 0.065, 0.03, 20]} />
                <meshStandardMaterial color={cfg.gold} metalness={0.82} roughness={0.28} />
              </mesh>
              {/* Trailing scarf end with secondary sway */}
              <group position={[0.1, 0.73, 0.27]} rotation={[pose.scarfSway.x, pose.scarfSway.y, pose.scarfSway.z]}>
                <mesh position={[0, -0.22, 0]} castShadow>
                  <boxGeometry args={[0.17, 0.44, 0.05]} />
                  <meshStandardMaterial color={cfg.accent} roughness={0.85} />
                </mesh>
                <mesh position={[0, -0.44, 0]}>
                  <boxGeometry args={[0.175, 0.03, 0.055]} />
                  <meshStandardMaterial color={cfg.gold} metalness={0.5} roughness={0.45} />
                </mesh>
              </group>
            </>
          )}

          {actorId === 'pip' && (
            <>
              {/* Beige Canvas Apron + Pocket + Tools */}
              <mesh position={[0, 0.28, 0.245]} castShadow receiveShadow>
                <boxGeometry args={[0.64, 0.72, 0.04]} />
                <meshStandardMaterial color={cfg.accent} roughness={0.9} bumpMap={bumpTex} bumpScale={0.015} />
              </mesh>
              {/* Waistband tie */}
              <mesh position={[0, 0.26, 0.01]}>
                <boxGeometry args={[0.88, 0.07, 0.52]} />
                <meshStandardMaterial color="#b9a786" roughness={0.9} />
              </mesh>
              {/* Front pocket */}
              <mesh position={[0, 0.08, 0.275]}>
                <boxGeometry args={[0.42, 0.24, 0.03]} />
                <meshStandardMaterial color="#bfb092" roughness={0.92} />
              </mesh>
              {/* Wooden spoon handle */}
              <mesh position={[-0.1, 0.22, 0.28]} rotation={[0, 0, 0.16]}>
                <cylinderGeometry args={[0.02, 0.018, 0.18, 8]} />
                <meshStandardMaterial color="#a47449" roughness={0.7} />
              </mesh>
              {/* Pastry brush handle */}
              <mesh position={[0.12, 0.21, 0.28]} rotation={[0, 0, -0.18]}>
                <cylinderGeometry args={[0.018, 0.015, 0.16, 8]} />
                <meshStandardMaterial color="#8f633b" roughness={0.7} />
              </mesh>
              <mesh position={[0.135, 0.29, 0.28]} rotation={[0, 0, -0.18]}>
                <boxGeometry args={[0.06, 0.06, 0.02]} />
                <meshStandardMaterial color="#dfd4bd" roughness={0.95} />
              </mesh>
              {/* Leather satchel strap */}
              <mesh position={[0.0, 0.44, 0.25]} rotation={[0, 0, 0.72]}>
                <boxGeometry args={[0.07, 1.02, 0.035]} />
                <meshStandardMaterial color={cfg.gold} roughness={0.55} />
              </mesh>
              {/* Leather satchel bag on hip */}
              <mesh position={[0.45, 0.08, 0.04]} castShadow>
                <boxGeometry args={[0.16, 0.28, 0.30]} />
                <meshStandardMaterial color={cfg.gold} roughness={0.55} />
              </mesh>
            </>
          )}

          {actorId === 'king' && (
            <>
              {/* High gold-trimmed standing collar */}
              <mesh position={[0, 0.90, -0.12]} rotation={[0.25, 0, 0]} castShadow>
                <boxGeometry args={[0.88, 0.28, 0.10]} />
                <meshStandardMaterial color={cfg.gold} metalness={0.78} roughness={0.3} />
              </mesh>
              {/* Left & right gold embroidered robe lapels */}
              <mesh position={[-0.28, 0.46, 0.25]} rotation={[0, 0, 0.16]} castShadow>
                <boxGeometry args={[0.16, 0.78, 0.04]} />
                <meshStandardMaterial color={cfg.gold} metalness={0.82} roughness={0.28} />
              </mesh>
              <mesh position={[0.28, 0.46, 0.25]} rotation={[0, 0, -0.16]} castShadow>
                <boxGeometry args={[0.16, 0.78, 0.04]} />
                <meshStandardMaterial color={cfg.gold} metalness={0.82} roughness={0.28} />
              </mesh>
              {/* Heavy gold chain necklace */}
              <mesh position={[0, 0.72, 0.18]} rotation={[Math.PI / 2.6, 0, 0]}>
                <torusGeometry args={[0.26, 0.045, 10, 20]} />
                <meshStandardMaterial color={cfg.gold} metalness={0.9} roughness={0.22} />
              </mesh>
              {/* Faceted red diamond chest pendant */}
              <mesh position={[0, 0.48, 0.30]} rotation={[0, 0, Math.PI / 4]}>
                <boxGeometry args={[0.16, 0.16, 0.06]} />
                <meshStandardMaterial color="#d41826" emissive="#55060b" emissiveIntensity={0.6} roughness={0.18} metalness={0.2} />
              </mesh>
              {/* Waist belt & buckle */}
              <mesh position={[0, 0.04, 0.02]}>
                <boxGeometry args={[0.88, 0.10, 0.52]} />
                <meshStandardMaterial color="#3b2618" roughness={0.65} />
              </mesh>
              <mesh position={[0, 0.04, 0.29]}>
                <boxGeometry args={[0.18, 0.14, 0.04]} />
                <meshStandardMaterial color={cfg.gold} metalness={0.85} roughness={0.25} />
              </mesh>
            </>
          )}

          {/* Left Arm */}
          <group
            position={[-0.56, 0.72, 0]}
            rotation={[pose.leftShoulderRot.x, pose.leftShoulderRot.y, pose.leftShoulderRot.z]}
          >
            <mesh position={[0, -0.18, 0]} geometry={geos.upperArm} castShadow receiveShadow>
              <meshStandardMaterial color={cfg.torso} roughness={0.86} bumpMap={bumpTex} bumpScale={0.018} />
            </mesh>
            <group position={[0, -0.38, 0]} rotation={[pose.leftForearmRot.x, 0, 0]}>
              <mesh position={[0, -0.16, 0]} geometry={geos.forearm} castShadow receiveShadow>
                <meshStandardMaterial color={actorId === 'pip' ? cfg.skin : cfg.torso} roughness={0.78} />
              </mesh>
              {/* Stylized C-grip vinyl hand */}
              <mesh position={[0, -0.38, 0.02]} rotation={[0, Math.PI / 2, Math.PI / 2]} castShadow>
                <torusGeometry args={[0.105, 0.048, 10, 18, Math.PI * 1.45]} />
                <meshStandardMaterial color={cfg.skin} roughness={0.58} />
              </mesh>
            </group>
          </group>

          {/* Right Arm */}
          <group
            position={[0.56, 0.72, 0]}
            rotation={[pose.rightShoulderRot.x, pose.rightShoulderRot.y, pose.rightShoulderRot.z]}
          >
            <mesh position={[0, -0.18, 0]} geometry={geos.upperArm} castShadow receiveShadow>
              <meshStandardMaterial color={cfg.torso} roughness={0.86} bumpMap={bumpTex} bumpScale={0.018} />
            </mesh>
            <group position={[0, -0.38, 0]} rotation={[pose.rightForearmRot.x, 0, 0]}>
              <mesh position={[0, -0.16, 0]} geometry={geos.forearm} castShadow receiveShadow>
                <meshStandardMaterial color={actorId === 'pip' ? cfg.skin : cfg.torso} roughness={0.78} />
              </mesh>
              <mesh position={[0, -0.38, 0.02]} rotation={[0, Math.PI / 2, Math.PI / 2]} castShadow>
                <torusGeometry args={[0.105, 0.048, 10, 18, Math.PI * 1.45]} />
                <meshStandardMaterial color={cfg.skin} roughness={0.58} />
              </mesh>
            </group>
          </group>

          {/* Neck & Head */}
          <group position={[0, 0.90, 0]} rotation={[pose.headRot.x, pose.headRot.y, pose.headRot.z]}>
            <mesh position={[0, 0.04, 0]}>
              <cylinderGeometry args={[0.14, 0.16, 0.12, 16]} />
              <meshStandardMaterial color={cfg.skin} roughness={0.55} />
            </mesh>
            <group position={[0, 0.36, 0]}>
              <mesh geometry={geos.head} castShadow receiveShadow>
                <meshStandardMaterial color={cfg.skin} roughness={0.5} />
              </mesh>

              {/* FaceDecalPlane 2mm in front of head */}
              <mesh position={[0, -0.01, 0.314]}>
                <planeGeometry args={[0.62, 0.58]} />
                <meshBasicMaterial map={faceObj.texture} transparent depthWrite={false} />
              </mesh>

              {/* Renn: swept wavy dark-brown hair clusters + golden wheat straw */}
              {actorId === 'renn' && (
                <>
                  <mesh position={[0, 0.31, -0.02]} geometry={geos.hairChunk} scale={[2.9, 1.35, 2.5]} castShadow>
                    <meshStandardMaterial color={cfg.hair} roughness={0.48} />
                  </mesh>
                  <mesh position={[-0.22, 0.30, 0.24]} rotation={[0.2, 0.2, -0.35]} geometry={geos.hairChunk} scale={[1.2, 1.0, 0.9]} castShadow>
                    <meshStandardMaterial color={cfg.hair} roughness={0.45} />
                  </mesh>
                  <mesh position={[0.20, 0.32, 0.22]} rotation={[0.15, -0.25, 0.38]} geometry={geos.hairChunk} scale={[1.35, 1.1, 0.95]} castShadow>
                    <meshStandardMaterial color={cfg.hair} roughness={0.45} />
                  </mesh>
                  <mesh position={[-0.02, 0.24, 0.29]} rotation={[0.45, 0.08, -0.2]} geometry={geos.hairChunk} scale={[0.7, 0.85, 0.5]} castShadow>
                    <meshStandardMaterial color={cfg.hair} roughness={0.45} />
                  </mesh>
                  {/* Sideburns */}
                  <mesh position={[-0.33, 0.08, 0.04]} scale={[0.14, 0.38, 0.42]}>
                    <boxGeometry />
                    <meshStandardMaterial color={cfg.hair} roughness={0.5} />
                  </mesh>
                  <mesh position={[0.33, 0.08, 0.04]} scale={[0.14, 0.38, 0.42]}>
                    <boxGeometry />
                    <meshStandardMaterial color={cfg.hair} roughness={0.5} />
                  </mesh>
                  {/* Golden wheat straw angled from mouth corner */}
                  <group position={[0.14, -0.14, 0.34]} rotation={[0.08, 0.16, strawRotZ]}>
                    <mesh position={[0.16, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[0.009, 0.007, 0.34, 8]} />
                      <meshStandardMaterial color="#e6c46c" roughness={0.55} />
                    </mesh>
                    {/* Wheat head tuft */}
                    <mesh position={[0.33, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                      <capsuleGeometry args={[0.024, 0.11, 6, 8]} />
                      <meshStandardMaterial color="#d8ae48" roughness={0.62} />
                    </mesh>
                  </group>
                </>
              )}

              {/* Pip: puffy white knit baker's hat + brown side hair */}
              {actorId === 'pip' && (
                <>
                  {/* Hat band */}
                  <mesh position={[0, 0.26, 0]} castShadow>
                    <cylinderGeometry args={[0.36, 0.35, 0.18, 22]} />
                    <meshStandardMaterial color="#ebe7df" roughness={0.86} />
                  </mesh>
                  {/* Puffy baker toque */}
                  <mesh position={[0, 0.44, -0.02]} scale={[1.25, 0.72, 1.15]} castShadow>
                    <sphereGeometry args={[0.34, 20, 14]} />
                    <meshStandardMaterial color="#f2efe8" roughness={0.88} />
                  </mesh>
                  <mesh position={[-0.18, 0.42, 0.05]} scale={[1.0, 0.72, 0.95]} castShadow>
                    <sphereGeometry args={[0.21, 14, 10]} />
                    <meshStandardMaterial color="#efebe2" roughness={0.88} />
                  </mesh>
                  <mesh position={[0.18, 0.42, 0.03]} scale={[1.0, 0.72, 0.95]} castShadow>
                    <sphereGeometry args={[0.20, 14, 10]} />
                    <meshStandardMaterial color="#efebe2" roughness={0.88} />
                  </mesh>
                  {/* Short dark brown side hair */}
                  <mesh position={[-0.32, 0.08, -0.04]} scale={[0.12, 0.32, 0.44]}>
                    <boxGeometry />
                    <meshStandardMaterial color={cfg.hair} roughness={0.65} />
                  </mesh>
                  <mesh position={[0.32, 0.08, -0.04]} scale={[0.12, 0.32, 0.44]}>
                    <boxGeometry />
                    <meshStandardMaterial color={cfg.hair} roughness={0.65} />
                  </mesh>
                </>
              )}

              {/* King: chunky faceted golden crown + ruby gems + beveled dark beard */}
              {actorId === 'king' && (
                <>
                  {/* Crown base ring */}
                  <mesh position={[0, 0.32, 0]} castShadow>
                    <cylinderGeometry args={[0.39, 0.36, 0.19, 8]} />
                    <meshStandardMaterial color={cfg.gold} metalness={0.86} roughness={0.28} />
                  </mesh>
                  {/* Crown spikes */}
                  {[0, 1, 2, 3, 4, 5].map((idx) => {
                    const ang = (idx / 6) * Math.PI * 2;
                    return (
                      <mesh
                        key={idx}
                        position={[Math.sin(ang) * 0.34, 0.49, Math.cos(ang) * 0.34]}
                        rotation={[0, ang, 0]}
                        castShadow
                      >
                        <coneGeometry args={[0.11, idx === 0 ? 0.28 : 0.21, 4]} />
                        <meshStandardMaterial color={cfg.gold} metalness={0.88} roughness={0.26} />
                      </mesh>
                    );
                  })}
                  {/* Front center ruby diamond gem */}
                  <mesh position={[0, 0.34, 0.38]} rotation={[0, 0, Math.PI / 4]}>
                    <boxGeometry args={[0.11, 0.11, 0.05]} />
                    <meshStandardMaterial color="#d41826" emissive="#66080f" emissiveIntensity={0.65} roughness={0.15} />
                  </mesh>
                  {/* Chunky beveled dark beard (lowered so mouth lip-sync reads cleanly) */}
                  <mesh position={[0, -0.31, 0.12]} scale={[0.74, 0.16, 0.44]} castShadow>
                    <boxGeometry />
                    <meshStandardMaterial color={cfg.hair} roughness={0.7} />
                  </mesh>
                  <mesh position={[-0.27, -0.22, 0.16]} rotation={[0, 0, -0.25]} scale={[0.18, 0.22, 0.38]} castShadow>
                    <boxGeometry />
                    <meshStandardMaterial color={cfg.hair} roughness={0.7} />
                  </mesh>
                  <mesh position={[0.27, -0.22, 0.16]} rotation={[0, 0, 0.25]} scale={[0.18, 0.22, 0.38]} castShadow>
                    <boxGeometry />
                    <meshStandardMaterial color={cfg.hair} roughness={0.7} />
                  </mesh>
                </>
              )}
            </group>
          </group>
        </group>
      </group>
    </group>
  );
};
