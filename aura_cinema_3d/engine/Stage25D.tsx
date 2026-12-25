import React, {useEffect, useMemo, useState} from 'react';
import * as THREE from 'three';
import {staticFile} from 'remotion';

interface Stage25DProps {
  plateRelPath: string;
  frame: number;
  rimPulseColor?: string;
}

function makeCobblestoneTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const cctx = col.getContext('2d')!;
  cctx.fillStyle = '#0e1324';
  cctx.fillRect(0, 0, size, size);

  const bmp = document.createElement('canvas');
  bmp.width = size;
  bmp.height = size;
  const bctx = bmp.getContext('2d')!;
  bctx.fillStyle = '#141414';
  bctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 20;
    for (let x = -20; x < size + 20; x += 42) {
      const shade = 26 + ((r * 13 + x * 7) % 18);
      cctx.fillStyle = `rgb(${shade}, ${shade + 8}, ${shade + 26})`;
      cctx.fillRect(x + offset + 2, r * rowH + 2, 38, rowH - 4);
      bctx.fillStyle = `rgb(${150 + ((r + x) % 60)}, ${150 + ((r + x) % 60)}, ${150 + ((r + x) % 60)})`;
      bctx.fillRect(x + offset + 3, r * rowH + 3, 36, rowH - 6);
    }
  }

  const map = new THREE.CanvasTexture(col);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(8, 8);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bmp);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(8, 8);
  return {map, bumpMap};
}

export const Stage25D: React.FC<Stage25DProps> = ({plateRelPath, frame, rimPulseColor}) => {
  const [plateTex, setPlateTex] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    let alive = true;
    const loader = new THREE.TextureLoader();
    const url = staticFile(plateRelPath);
    loader.load(url, (tex) => {
      if (!alive) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      setPlateTex((prev) => {
        if (prev) prev.dispose();
        return tex;
      });
    });
    return () => {
      alive = false;
    };
  }, [plateRelPath]);

  const cobble = useMemo(() => makeCobblestoneTextures(), []);
  useEffect(() => {
    return () => {
      cobble.map.dispose();
      cobble.bumpMap.dispose();
    };
  }, [cobble]);

  // Deterministic drifting warm/cyan embers (strictly behind actors so they never block faces)
  const embers = useMemo(() => {
    return Array.from({length: 26}, (_, i) => ({
      x: ((i * 73) % 100) / 100 * 6.5 - 3.25,
      yBase: ((i * 41) % 100) / 100 * 4.2 + 0.3,
      z: -1.1 - ((i * 29) % 100) / 100 * 2.4,
      speed: 0.012 + (i % 5) * 0.004,
      phase: i * 1.17,
      color: i % 3 === 0 ? '#5bc0ff' : '#ffad38',
      size: 0.01 + (i % 3) * 0.004,
    }));
  }, []);

  const rimColor = rimPulseColor || '#5bc0ff';
  const rimIntensity = rimPulseColor ? 2.4 + Math.sin(frame * 0.35) * 0.4 : 1.7;

  return (
    <group>
      {/* Twilight fog matching town palette */}
      <color attach="background" args={['#101730']} />
      <fogExp2 attach="fog" args={['#131b3a', 0.042]} />

      {/* Cinematic 3-point lighting */}
      <hemisphereLight args={['#3b549c', '#181426', 0.85]} />
      <ambientLight intensity={0.32} color="#1d2b57" />

      {/* Warm amber townhouse key light (casts contact shadows) */}
      <directionalLight
        position={[3.8, 6.2, 4.5]}
        intensity={2.6}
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

      {/* Soft cool front fill so dark skin & clothing folds read clearly on phones */}
      <directionalLight position={[-2.2, 2.8, 4.8]} intensity={0.95} color="#a8c2ff" />

      {/* Electric-blue aura rim light */}
      <directionalLight position={[-3.4, 3.6, -2.8]} intensity={rimIntensity} color={rimColor} />

      {/* Subtle warm townhouse bounce light from lower right */}
      <pointLight position={[2.8, 1.9, 1.6]} intensity={2.2} distance={8} color="#ff8f1f" />

      {/* Curved 2.5D parallax backdrop plate (taller/wider to prevent top sky gaps) */}
      {plateTex && (
        <mesh position={[0, 3.1, -4.6]} scale={[-1, 1, 1]}>
          <cylinderGeometry args={[7.4, 7.4, 12.2, 28, 1, true, Math.PI * 0.68, Math.PI * 0.64]} />
          <meshBasicMaterial map={plateTex} side={THREE.BackSide} />
        </mesh>
      )}

      {/* Wet cobblestone ground plane (receives grounded shadows) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[20, 20]} />
        <meshStandardMaterial
          map={cobble.map}
          bumpMap={cobble.bumpMap}
          bumpScale={0.04}
          roughness={0.34}
          metalness={0.22}
        />
      </mesh>

      {/* Drifting ember / aura spark particles */}
      {embers.map((e, idx) => {
        const y = ((e.yBase + frame * e.speed) % 4.5) + 0.2;
        const x = e.x + Math.sin(frame * 0.05 + e.phase) * 0.14;
        return (
          <mesh key={idx} position={[x, y, e.z]}>
            <sphereGeometry args={[e.size, 6, 6]} />
            <meshBasicMaterial color={e.color} />
          </mesh>
        );
      })}
    </group>
  );
};
