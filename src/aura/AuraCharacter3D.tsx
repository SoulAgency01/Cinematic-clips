import React, {useEffect, useMemo} from 'react';
import {GLTF} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {clone as cloneSkinned} from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as THREE from 'three';
import {AuraAction, AuraCharacterSpec, AuraExpression} from './types';
import {useFaceDecalMaterial} from './FaceDecalController';

interface AuraCharacter3DProps {
  spec: AuraCharacterSpec;
  gltf: GLTF;
  textures: Record<string, THREE.Texture>;
  action: AuraAction;
  expression: AuraExpression;
  position: [number, number, number];
  rotationY: number;
  shadowVoid?: boolean;
  eyeFlare?: boolean;
  trail?: boolean;
  isTalking?: boolean;
  frame: number;
  fps: number;
  animTimeSec: number;
  blinkPhaseOffset?: number;
}

const createFlareTexture = (hex: string): THREE.CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const cx = 256;
  const cy = 64;
  ctx.clearRect(0, 0, 512, 128);

  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 240);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.18, hex);
  grad.addColorStop(0.65, hex + '55');
  grad.addColorStop(1, hex + '00');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1.0, 0.16);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 240, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const core = ctx.createLinearGradient(0, cy, 512, cy);
  core.addColorStop(0, 'rgba(255,255,255,0)');
  core.addColorStop(0.45, 'rgba(255,255,255,0.95)');
  core.addColorStop(0.5, 'rgba(255,255,255,1)');
  core.addColorStop(0.55, 'rgba(255,255,255,0.95)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, cy - 3, 512, 6);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 40);
  ctx.lineTo(cx + 8, cy - 8);
  ctx.lineTo(cx + 68, cy);
  ctx.lineTo(cx + 8, cy + 8);
  ctx.lineTo(cx, cy + 40);
  ctx.lineTo(cx - 8, cy + 8);
  ctx.lineTo(cx - 68, cy);
  ctx.lineTo(cx - 8, cy - 8);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
};

export const AuraCharacter3D: React.FC<AuraCharacter3DProps> = ({
  spec,
  gltf,
  textures,
  action,
  expression,
  position,
  rotationY,
  shadowVoid = false,
  eyeFlare = false,
  trail = false,
  isTalking = false,
  frame,
  fps,
  animTimeSec,
  blinkPhaseOffset = 0,
}) => {
  const faceMat = useFaceDecalMaterial({
    atlasPng: spec.atlasPng,
    textures,
    expression,
    isTalking,
    frame,
    fps,
    blinkPhaseOffset,
  });

  const cloned = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);

  const meta = useMemo(() => {
    const origMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const refs: {
      coinMesh: THREE.Object3D | null;
      faceMesh: THREE.Mesh | null;
      haloMesh: THREE.Object3D | null;
    } = {coinMesh: null, faceMesh: null, haloMesh: null};
    const crownObjects: THREE.Object3D[] = [];
    const capeObjects: THREE.Object3D[] = [];

    cloned.traverse((obj) => {
      if (obj.name.startsWith('CoinProp')) refs.coinMesh = obj;
      if (obj.name.startsWith('HaloMesh')) refs.haloMesh = obj;
      if (obj.name.startsWith('CrownMesh') || obj.name.startsWith('CrownSpike')) {
        crownObjects.push(obj);
      }
      if (obj.name.startsWith('CapeMesh')) {
        capeObjects.push(obj);
      }
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        // Disable frustum culling on animated SkinnedMeshes so stale bind bounds NEVER hide actors!
        mesh.frustumCulled = false;
        mesh.castShadow = !mesh.name.includes('FaceMesh');
        mesh.receiveShadow = true;
        if (mesh.name.includes('FaceMesh')) {
          refs.faceMesh = mesh;
        } else {
          origMats.set(mesh, mesh.material);
        }
      }
    });

    const voidMat = new THREE.MeshBasicMaterial({color: '#020205'});
    return {
      origMats,
      coinMesh: refs.coinMesh,
      faceMesh: refs.faceMesh,
      haloMesh: refs.haloMesh,
      crownObjects,
      capeObjects,
      voidMat,
    };
  }, [cloned]);

  useEffect(() => () => meta.voidMat.dispose(), [meta]);

  // Apply face decal, accessory toggles, and shadowVoid synchronously before render
  if (meta.faceMesh) {
    meta.faceMesh.material = faceMat;
    meta.faceMesh.castShadow = false;
  }
  if (meta.coinMesh) {
    meta.coinMesh.visible = spec.showCoin !== false;
  }
  for (const c of meta.crownObjects) c.visible = Boolean(spec.showCrown);
  for (const c of meta.capeObjects) c.visible = Boolean(spec.showCape);

  meta.origMats.forEach((orig, mesh) => {
    if (shadowVoid && !mesh.name.includes('Halo')) {
      mesh.material = meta.voidMat;
    } else {
      mesh.material = orig;
    }
  });

  // Deterministic AnimationMixer seek
  const mixer = useMemo(() => new THREE.AnimationMixer(cloned), [cloned]);
  const clipMap = useMemo(() => {
    const m = new Map<string, THREE.AnimationClip>();
    for (const c of gltf.animations) {
      m.set(c.name.toLowerCase(), c);
    }
    return m;
  }, [gltf.animations]);

  const activeClip = useMemo(() => {
    const key = action.toLowerCase();
    return (
      clipMap.get(key) ??
      Array.from(clipMap.entries()).find(([k]) => k.includes(key))?.[1] ??
      gltf.animations[0]
    );
  }, [clipMap, action, gltf.animations]);

  if (activeClip) {
    mixer.stopAllAction();
    const act = mixer.clipAction(activeClip);
    act.setLoop(
      action === 'BlownBack' || action === 'Kneel' ? THREE.LoopOnce : THREE.LoopRepeat,
      action === 'BlownBack' || action === 'Kneel' ? 1 : Infinity,
    );
    act.clampWhenFinished = true;
    act.reset().play();
    const clipDur = Math.max(0.05, activeClip.duration);
    const localTime =
      action === 'BlownBack' || action === 'Kneel'
        ? Math.min(clipDur, Math.max(0, animTimeSec))
        : Math.max(0, animTimeSec) % clipDur;
    mixer.setTime(localTime);
    cloned.updateMatrixWorld(true);
  }

  // Secondary micro-motion: spinning floating silver coin & gently turning golden halo
  if (meta.coinMesh) {
    meta.coinMesh.rotation.y = animTimeSec * 4.8;
  }
  if (meta.haloMesh) {
    meta.haloMesh.rotation.z = animTimeSec * 0.65;
  }

  const flareColor = spec.eyeFlareColor ?? '#1ebeff';
  const flareTex = useMemo(() => createFlareTexture(flareColor), [flareColor]);
  useEffect(() => () => flareTex.dispose(), [flareTex]);

  const showFlare = eyeFlare || expression === 'glowing_eye_glint';
  const isTitan = spec.id.includes('titan');
  const headCenterY = isTitan ? 6.72 : 1.78;
  const eyeZ = isTitan ? 0.94 : 0.26;
  const flareW = isTitan ? 3.8 : 1.35;
  const flareH = isTitan ? 0.58 : 0.21;
  const flarePulse = showFlare ? 0.92 + 0.14 * Math.sin(animTimeSec * 28.0) : 0;

  const scaleVal = spec.scale ?? 1.0;

  // Deterministic glowing aura streak ribbons behind feet during Sprint/trail beats
  const trailDots = trail ? [0.18, 0.36, 0.56, 0.78] : [];

  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={[scaleVal, scaleVal, scaleVal]}>
      <primitive object={cloned} />

      {/* Horizontal Anime Eye-Flare Streak (Phase 10.3) */}
      {showFlare && (
        <group position={[0, headCenterY, eyeZ]}>
          <sprite scale={[flareW * flarePulse, flareH * flarePulse, 1]}>
            <spriteMaterial
              map={flareTex}
              transparent
              opacity={0.96}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
        </group>
      )}

      {/* Deterministic speed-aura afterimage streaks (no useFrame delta) */}
      {trailDots.map((dz, i) => (
        <mesh key={i} position={[0, 1.05, -dz * 1.6]}>
          <planeGeometry args={[0.72 * (1 - i * 0.16), 1.65 * (1 - i * 0.14)]} />
          <meshBasicMaterial
            color={spec.trailColor ?? '#28d5ff'}
            transparent
            opacity={0.28 * (1 - i * 0.2)}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
};
