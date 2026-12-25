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
  dutchDeg?: number;
  sway?: number;
  shakeAt?: number;
  shakeTrauma?: number;
}

/**
 * Theatrical CameraDirector supporting focal-length compression (32mm-75mm),
 * Dutch tension tilts, trauma-decay directional shake, and audio-reactive kick thump.
 */
export const CameraDirector: React.FC<{
  preset: CameraPreset;
  localFrame: number;
  durationFrames: number;
  globalFrame: number;
  subBass?: number;
  bassReactive?: boolean;
}> = ({preset, localFrame, durationFrames, globalFrame, subBass = 0, bassReactive = false}) => {
  const {camera} = useThree();
  const t = easeInOutCubic(durationFrames > 1 ? localFrame / (durationFrames - 1) : 1);
  const swayAmt = preset.sway ?? 0.018;

  let shakeX = 0;
  let shakeY = 0;
  let shakeRoll = 0;
  if (preset.shakeAt !== undefined && globalFrame >= preset.shakeAt) {
    const dt = globalFrame - preset.shakeAt;
    const trauma = (preset.shakeTrauma ?? 1.0) * Math.exp(-dt * 0.16);
    shakeX = Math.sin(dt * 3.4) * 0.18 * trauma;
    shakeY = Math.cos(dt * 4.7) * 0.14 * trauma;
    shakeRoll = Math.sin(dt * 2.9) * 0.035 * trauma;
  }

  // Audio-reactive micro camera-thump on kick drums after Bass Drop #2
  const kickThump = bassReactive ? subBass * 0.018 : 0;

  const px =
    preset.fromPos[0] +
    (preset.toPos[0] - preset.fromPos[0]) * t +
    Math.sin(globalFrame * 0.085) * swayAmt +
    shakeX;
  const py =
    preset.fromPos[1] +
    (preset.toPos[1] - preset.fromPos[1]) * t +
    Math.cos(globalFrame * 0.068) * swayAmt * 0.55 +
    shakeY -
    kickThump;
  const pz = preset.fromPos[2] + (preset.toPos[2] - preset.fromPos[2]) * t;

  const lx = preset.fromLook[0] + (preset.toLook[0] - preset.fromLook[0]) * t + shakeX * 0.35;
  const ly = preset.fromLook[1] + (preset.toLook[1] - preset.fromLook[1]) * t + shakeY * 0.35;
  const lz = preset.fromLook[2] + (preset.toLook[2] - preset.fromLook[2]) * t;

  camera.position.set(px, py, pz);
  camera.lookAt(lx, ly, lz);

  // Theatrical Dutch tension tilt (subtle roll angle)
  const dutchRad = ((preset.dutchDeg ?? 0) * Math.PI) / 180;
  if (Math.abs(dutchRad + shakeRoll) > 0.0001) {
    camera.rotateZ(dutchRad + shakeRoll);
  }

  if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - preset.fov) > 0.01) {
    camera.fov = preset.fov;
    camera.updateProjectionMatrix();
  }
  return null;
};

/**
 * 1-frame high-contrast silhouette flash + 4-frame clean M01.png manga impact cut.
 */
export const MangaImpactOverlay: React.FC<{
  frame: number;
  startFrame: number;
  endFrame: number;
}> = ({frame, startFrame, endFrame}) => {
  if (frame < startFrame || frame >= endFrame) return null;
  const p = frame - startFrame;
  const scale = 1.0 + p * 0.036;
  const isSilhouetteFlash = p === 0;

  return (
    <AbsoluteFill style={{backgroundColor: isSilhouetteFlash ? '#e8f7ff' : '#000', overflow: 'hidden'}}>
      <Img
        src={staticFile('aura_3d_test/M01_clean.png')}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${scale})`,
          filter: isSilhouetteFlash
            ? 'contrast(2.4) brightness(1.35) saturate(1.4)'
            : 'contrast(1.2) brightness(1.06)',
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * Subtle cinema finishing layer: soft radial vignette + gentle organic film grain.
 */
export const CinemaPostOverlay: React.FC<{
  frame: number;
  tintHex?: string;
  vignetteStrength?: number;
}> = ({frame, tintHex, vignetteStrength = 0.34}) => {
  const grainOffset = ((frame * 37) % 100) / 100;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {/* Vignette */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 52%, rgba(4,8,20,${vignetteStrength}) 100%)`,
        }}
      />
      {/* Optional subtle emotional mood wash */}
      {tintHex && (
        <AbsoluteFill
          style={{
            background: tintHex,
            mixBlendMode: 'soft-light',
            opacity: 0.14,
          }}
        />
      )}
      {/* Lightweight organic film grain shimmer */}
      <AbsoluteFill
        style={{
          opacity: 0.035,
          backgroundImage: `radial-gradient(rgba(255,255,255,0.65) 1px, transparent 0)`,
          backgroundSize: '4px 4px',
          backgroundPosition: `${grainOffset * 4}px ${(grainOffset * 7) % 4}px`,
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * Word-tight mobile serif captions (68-76px) with active-word emphasis color pop
 * that disappear cleanly right when speech ends (never lingering over silence!).
 */
export const MobileSerifCaption: React.FC<{
  text: string;
  emphasis?: string;
  localFrame: number;
  visibleStartFrame?: number;
  visibleEndFrame?: number;
  emphasisColor?: string;
}> = ({text, emphasis, localFrame, visibleStartFrame = 0, visibleEndFrame = 9999, emphasisColor = '#ffe999'}) => {
  if ((!text && !emphasis) || localFrame < visibleStartFrame || localFrame > visibleEndFrame) {
    return null;
  }
  const rel = localFrame - visibleStartFrame;
  const pop = interpolate(rel, [0, 3], [0.90, 1.0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const fadeIn = interpolate(rel, [0, 2], [0.0, 1.0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const fadeOut = interpolate(visibleEndFrame - localFrame, [0, 3], [0.0, 1.0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: 375,
        paddingLeft: 66,
        paddingRight: 66,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          fontFamily: playfairFamily,
          textAlign: 'center',
          color: '#fffdf5',
          transform: `scale(${pop})`,
          opacity: fadeIn * fadeOut,
          lineHeight: 1.06,
          textShadow: '0 6px 22px rgba(0,0,0,0.96), 0 2px 6px rgba(0,0,0,0.96)',
          WebkitTextStroke: '3.2px rgba(0,0,0,0.92)',
          paintOrder: 'stroke fill',
        }}
      >
        {text && <div style={{fontSize: 66, fontWeight: 700}}>{text}</div>}
        {emphasis && (
          <div style={{fontSize: 78, fontWeight: 800, color: emphasisColor, marginTop: 4}}>
            {emphasis}
          </div>
        )}
      </div>
    </AbsoluteFill>
  );
};
