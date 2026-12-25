import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {SET_PRESETS, SetPresetId} from '../sets/setPresets';

interface Stage25DProps {
  setPresetId: SetPresetId;
  frame: number;
  rimPulseColor?: string;
  subBass?: number;
  auraHaloColor?: string;
  auraHaloPos?: [number, number, number];
}

function makeSkyGradientTexture(top: string, mid: string, horizon: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0.0, top);
  g.addColorStop(0.55, mid);
  g.addColorStop(1.0, horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBokehWindowTexture(litColor: string): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(s / 2, s / 2, 10, s / 2, s / 2, 62);
  g.addColorStop(0, '#fff4bf');
  g.addColorStop(0.55, litColor);
  g.addColorStop(1, 'rgba(255, 140, 20, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCobblestoneTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const cctx = col.getContext('2d')!;
  cctx.fillStyle = '#0c1121';
  cctx.fillRect(0, 0, size, size);

  const bmp = document.createElement('canvas');
  bmp.width = size;
  bmp.height = size;
  const bctx = bmp.getContext('2d')!;
  bctx.fillStyle = '#181818';
  bctx.fillRect(0, 0, size, size);

  const rgh = document.createElement('canvas');
  rgh.width = size;
  rgh.height = size;
  const rctx = rgh.getContext('2d')!;
  rctx.fillStyle = '#606060';
  rctx.fillRect(0, 0, size, size);

  const rows = 10;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 28;
    for (let x = -32; x < size + 32; x += 58) {
      const shade = 24 + ((r * 17 + x * 11) % 20);
      cctx.fillStyle = `rgb(${shade}, ${shade + 8}, ${shade + 26})`;
      cctx.fillRect(x + offset + 3, r * rowH + 3, 52, rowH - 6);
      bctx.fillStyle = `rgb(${150 + ((r + x) % 60)}, ${150 + ((r + x) % 60)}, ${150 + ((r + x) % 60)})`;
      bctx.fillRect(x + offset + 4, r * rowH + 4, 50, rowH - 8);
      // Wet puddle patches have much lower roughness for sky & warm window bounce reflections
      const isPuddle = (r * 7 + x) % 5 === 0;
      rctx.fillStyle = isPuddle ? '#303030' : '#969696';
      rctx.fillRect(x + offset + 3, r * rowH + 3, 52, rowH - 6);
    }
  }

  const map = new THREE.CanvasTexture(col);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 6);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bmp);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 6);

  const roughnessMap = new THREE.CanvasTexture(rgh);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(6, 6);
  return {map, bumpMap, roughnessMap};
}

/**
 * 100% character-free procedural 2.5D twilight medieval town set.
 * Zero cropped character frames — permanently eliminates ghost crowns/arms in backdrops.
 */
export const Stage25D: React.FC<Stage25DProps> = ({
  setPresetId,
  frame,
  rimPulseColor,
  subBass = 0,
  auraHaloColor,
  auraHaloPos = [0, 2.1, -0.9],
}) => {
  const preset = SET_PRESETS[setPresetId] ?? SET_PRESETS.twilight_square_wide;

  const skyTex = useMemo(
    () => makeSkyGradientTexture(preset.skyTop, preset.skyMid, preset.skyHorizon),
    [preset.skyTop, preset.skyMid, preset.skyHorizon],
  );
  useEffect(() => () => skyTex.dispose(), [skyTex]);

  const cobble = useMemo(() => makeCobblestoneTextures(), []);
  useEffect(
    () => () => {
      cobble.map.dispose();
      cobble.bumpMap.dispose();
      cobble.roughnessMap.dispose();
    },
    [cobble],
  );

  const warmGlowTex = useMemo(() => makeBokehWindowTexture('#ff9c2a'), []);
  const goldGlowTex = useMemo(() => makeBokehWindowTexture('#ffd24a'), []);
  useEffect(
    () => () => {
      warmGlowTex.dispose();
      goldGlowTex.dispose();
    },
    [warmGlowTex, goldGlowTex],
  );

  // Subtle out-of-focus background embers strictly behind actors
  const embers = useMemo(() => {
    return Array.from({length: 22}, (_, i) => ({
      x: (((i * 73) % 100) / 100) * 6.8 - 3.4,
      yBase: (((i * 41) % 100) / 100) * 4.5 + 0.4,
      z: -1.6 - (((i * 29) % 100) / 100) * 2.8,
      speed: 0.01 + (i % 4) * 0.004,
      phase: i * 1.25,
      color: i % 3 === 0 ? '#5bc0ff' : '#ffb84d',
      size: 0.012 + (i % 3) * 0.005,
    }));
  }, []);

  const haloTex = useMemo(() => makeBokehWindowTexture(auraHaloColor || '#5bc0ff'), [auraHaloColor]);
  useEffect(() => () => haloTex.dispose(), [haloTex]);

  const rimColor = rimPulseColor || '#5bc0ff';
  const rimIntensity = rimPulseColor
    ? preset.rimIntensity + 0.75 + subBass * 1.15 + Math.sin(frame * 0.32) * 0.3
    : preset.rimIntensity + subBass * 0.65;

  return (
    <group>
      <color attach="background" args={[preset.skyTop]} />
      <fogExp2 attach="fog" args={[preset.fogColor, preset.fogDensity]} />

      {/* Full twilight sky backdrop dome (zero black gaps at any camera pitch) */}
      <mesh position={[0, 3.5, -10]} scale={[26, 20, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={skyTex} fog={false} />
      </mesh>

      {/* Subtle volumetric mist ribbon behind actors */}
      <mesh position={[0, 1.3, -3.6]} scale={[14, 3.2, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color="#273668" transparent opacity={0.28} depthWrite={false} />
      </mesh>

      {/* Cinematic 3-point + soft front fill lighting */}
      <hemisphereLight args={['#4664b5', '#1d1629', 0.92]} />
      <ambientLight intensity={0.28} color="#202f60" />

      {/* Warm amber townhouse key light (casts soft grounded contact shadows) */}
      <directionalLight
        position={[3.6, 5.8, 4.4]}
        intensity={preset.keyIntensity}
        color="#ffbe78"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={0.5}
        shadow-camera-far={18}
        shadow-camera-left={-4.5}
        shadow-camera-right={4.5}
        shadow-camera-top={5.5}
        shadow-camera-bottom={-1.5}
        shadow-bias={-0.0005}
      />

      {/* Soft cool front fill for facial clarity */}
      <directionalLight position={[-2.2, 2.6, 5.2]} intensity={0.92} color="#adc7ff" />

      {/* Electric-cyan back-rim separation light */}
      <directionalLight position={[-3.6, 3.8, -2.8]} intensity={rimIntensity} color={rimColor} />

      {/* Warm amber side bounce */}
      <pointLight position={[2.8, 1.9, 1.5]} intensity={2.4} distance={9} color="#ff8f1f" />

      {/* Character-free layered medieval townhouses with warm glowing bokeh windows */}
      {preset.buildings.map((b, bi) => (
        <group key={bi} position={[b.x, 0, b.z]}>
          {/* Slate-indigo facade */}
          <mesh position={[0, b.h * 0.5, 0]}>
            <boxGeometry args={[b.w, b.h, b.d]} />
            <meshStandardMaterial color="#1f2744" roughness={0.95} />
          </mesh>
          {/* Steep pitched slate roof */}
          <mesh position={[0, b.h + b.roofH * 0.45, 0]} rotation={[0, Math.PI / 4, 0]}>
            <coneGeometry args={[b.w * 0.78, b.roofH, 4]} />
            <meshStandardMaterial color="#151c33" roughness={0.92} />
          </mesh>
          {/* Glowing warm amber square windows + soft radial bokeh halo */}
          {b.windows.map(([wx, wy], wi) => {
            const haloTex = b.litColor.includes('ffd') ? goldGlowTex : warmGlowTex;
            return (
              <group key={wi} position={[wx, wy, b.d * 0.5 + 0.02]}>
                <mesh>
                  <planeGeometry args={[0.48, 0.56]} />
                  <meshBasicMaterial color={b.litColor} />
                </mesh>
                {/* Cross window mullions */}
                <mesh position={[0, 0, 0.01]}>
                  <planeGeometry args={[0.045, 0.56]} />
                  <meshBasicMaterial color="#1d181a" />
                </mesh>
                <mesh position={[0, 0, 0.01]}>
                  <planeGeometry args={[0.48, 0.045]} />
                  <meshBasicMaterial color="#1d181a" />
                </mesh>
                {/* Soft amber bokeh glow halo */}
                <mesh position={[0, 0, 0.02]}>
                  <planeGeometry args={[1.45, 1.55]} />
                  <meshBasicMaterial map={haloTex} transparent opacity={0.55} depthWrite={false} />
                </mesh>
              </group>
            );
          })}
        </group>
      ))}

      {/* Optional stone castle parapet behind the King (Beat 2) */}
      {preset.showParapet && (
        <group position={[0, 0, -2.5]}>
          <mesh position={[0, 0.6, 0]}>
            <boxGeometry args={[10, 1.2, 0.6]} />
            <meshStandardMaterial color="#1e2438" roughness={0.92} />
          </mesh>
          {[-3.4, -2.0, -0.6, 0.8, 2.2, 3.6].map((mx, i) => (
            <mesh key={i} position={[mx, 1.4, 0]}>
              <boxGeometry args={[0.72, 0.45, 0.64]} />
              <meshStandardMaterial color="#252c44" roughness={0.92} />
            </mesh>
          ))}
        </group>
      )}

      {/* Wet cobblestone street ground plane (receives crisp grounded contact shadows) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[22, 22]} />
        <meshStandardMaterial
          map={cobble.map}
          bumpMap={cobble.bumpMap}
          bumpScale={0.045}
          roughnessMap={cobble.roughnessMap}
          roughness={0.55}
          metalness={0.28}
        />
      </mesh>

      {/* Soft emotional aura halo behind active focal character (e.g. King gold / Renn cyan) */}
      {auraHaloColor && (
        <mesh position={auraHaloPos}>
          <planeGeometry args={[4.4, 4.4]} />
          <meshBasicMaterial
            map={haloTex}
            transparent
            opacity={0.22 + subBass * 0.18}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Subtle drifting amber & cyan embers strictly behind actors (audio-reactive drift!) */}
      {embers.map((e, idx) => {
        const y = ((e.yBase + frame * (e.speed + subBass * 0.016)) % 4.6) + 0.3;
        const x = e.x + Math.sin(frame * 0.045 + e.phase) * 0.12;
        return (
          <mesh key={idx} position={[x, y, e.z]}>
            <sphereGeometry args={[e.size * (1 + subBass * 0.45), 6, 6]} />
            <meshBasicMaterial color={e.color} />
          </mesh>
        );
      })}
    </group>
  );
};
