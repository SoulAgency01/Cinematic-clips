import React from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {AbsoluteFill, Img, interpolate, staticFile} from 'remotion';
import {loadFont as loadPlayfair} from '@remotion/google-fonts/PlayfairDisplay';
import {easeInOutCubic} from './MotionEngine';

const {fontFamily: playfairFamily} = loadPlayfair('normal', {
  weights: ['700', '800'],
});

export interface CameraPreset {
  fromPos: [number, number, number];
  toPos: [number, number, number];
  fromLook: [number, number, number];
  toLook: [number, number, number];
  fov: number;
  sway?: number;
  shakeAt?: number;
}

export const CameraRig: React.FC<{
  preset: CameraPreset;
  localFrame: number;
  durationFrames: number;
  globalFrame: number;
}> = ({preset, localFrame, durationFrames, globalFrame}) => {
  const {camera} = useThree();
  const t = easeInOutCubic(durationFrames > 1 ? localFrame / (durationFrames - 1) : 1);
  const swayAmt = preset.sway ?? 0.02;

  let shakeX = 0;
  let shakeY = 0;
  if (preset.shakeAt !== undefined && globalFrame >= preset.shakeAt) {
    const dt = globalFrame - preset.shakeAt;
    const decay = Math.exp(-dt * 0.18);
    shakeX = Math.sin(dt * 3.1) * 0.16 * decay;
    shakeY = Math.cos(dt * 4.3) * 0.13 * decay;
  }

  const px = preset.fromPos[0] + (preset.toPos[0] - preset.fromPos[0]) * t + Math.sin(globalFrame * 0.09) * swayAmt + shakeX;
  const py = preset.fromPos[1] + (preset.toPos[1] - preset.fromPos[1]) * t + Math.cos(globalFrame * 0.07) * swayAmt * 0.6 + shakeY;
  const pz = preset.fromPos[2] + (preset.toPos[2] - preset.fromPos[2]) * t;

  const lx = preset.fromLook[0] + (preset.toLook[0] - preset.fromLook[0]) * t + shakeX * 0.4;
  const ly = preset.fromLook[1] + (preset.toLook[1] - preset.fromLook[1]) * t + shakeY * 0.4;
  const lz = preset.fromLook[2] + (preset.toLook[2] - preset.fromLook[2]) * t;

  camera.position.set(px, py, pz);
  camera.lookAt(lx, ly, lz);
  if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - preset.fov) > 0.01) {
    camera.fov = preset.fov;
    camera.updateProjectionMatrix();
  }
  return null;
};

export const ShockwaveRing3D: React.FC<{
  frame: number;
  startFrame: number;
  endFrame: number;
}> = ({frame, startFrame, endFrame}) => {
  if (frame < startFrame || frame > endFrame) return null;
  const p = (frame - startFrame) / Math.max(1, endFrame - startFrame);
  const radius = 0.6 + p * 6.5;
  const opacity = Math.max(0, 1 - p * 0.92);

  return (
    <group position={[0, 0.25, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[radius * 0.86, radius, 48]} />
        <meshBasicMaterial color="#5bc0ff" transparent opacity={opacity} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.18, 0]}>
        <ringGeometry args={[radius * 0.72, radius * 0.78, 48]} />
        <meshBasicMaterial color="#dff4ff" transparent opacity={opacity * 0.85} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 1.0, 0]}>
        <sphereGeometry args={[0.5 + p * 4.2, 24, 16]} />
        <meshBasicMaterial color="#3da8ff" transparent opacity={opacity * 0.18} wireframe />
      </mesh>
    </group>
  );
};

export const MangaImpactOverlay: React.FC<{
  frame: number;
  startFrame: number;
  endFrame: number;
}> = ({frame, startFrame, endFrame}) => {
  if (frame < startFrame || frame >= endFrame) return null;
  const p = frame - startFrame;
  const scale = 1.0 + p * 0.035;
  return (
    <AbsoluteFill style={{backgroundColor: '#000', overflow: 'hidden'}}>
      <Img
        src={staticFile('aura_3d_test/M01_clean.png')}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${scale})`,
          filter: 'contrast(1.18) brightness(1.06)',
        }}
      />
      {p === 0 && <AbsoluteFill style={{backgroundColor: 'rgba(255,255,255,0.45)'}} />}
    </AbsoluteFill>
  );
};

export const MobileSerifCaption: React.FC<{
  text: string;
  emphasis?: string;
  localFrame: number;
}> = ({text, emphasis, localFrame}) => {
  if (!text && !emphasis) return null;
  const pop = interpolate(localFrame, [0, 4], [0.92, 1.0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const op = interpolate(localFrame, [0, 3], [0.0, 1.0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: 380,
        paddingLeft: 70,
        paddingRight: 70,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          fontFamily: playfairFamily,
          textAlign: 'center',
          color: '#fffdf5',
          transform: `scale(${pop})`,
          opacity: op,
          lineHeight: 1.08,
          textShadow: '0 6px 20px rgba(0,0,0,0.95), 0 2px 6px rgba(0,0,0,0.95)',
          WebkitTextStroke: '3px rgba(0,0,0,0.9)',
          paintOrder: 'stroke fill',
        }}
      >
        {text && <div style={{fontSize: 64, fontWeight: 700}}>{text}</div>}
        {emphasis && (
          <div style={{fontSize: 76, fontWeight: 800, color: '#fff8dc', marginTop: 4}}>
            {emphasis}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
