import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';

function makeCrackTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  ctx.clearRect(0, 0, size, size);

  ctx.shadowColor = '#20d8ff';
  ctx.shadowBlur = 16;

  // Radial shattered cobblestone glow fissures
  for (let i = 0; i < 16; i++) {
    const baseAngle = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    let r = 12;
    let a = baseAngle;
    while (r < 245) {
      r += 24 + ((i * 7 + r) % 18);
      a += ((i % 2 === 0 ? 1 : -1) * 0.14 * ((r % 3) - 1));
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.strokeStyle = i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? '#28dcff' : '#ffd24a';
    ctx.lineWidth = i % 3 === 0 ? 5.5 : 3.2;
    ctx.stroke();
  }

  // Glowing center crater ring
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.strokeStyle = '#d4faff';
  ctx.lineWidth = 7;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeEarthTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Rich cobalt-sapphire ocean
  const ocean = ctx.createLinearGradient(0, 0, 0, h);
  ocean.addColorStop(0, '#10285c');
  ocean.addColorStop(0.5, '#0c3f8a');
  ocean.addColorStop(1, '#0b2250');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, w, h);

  // Stylized crisp glowing-edge continents
  const blobs = [
    {x: 240, y: 185, rx: 95, ry: 68, col: '#2f7a54'},
    {x: 295, y: 315, rx: 52, ry: 82, col: '#296c49'},
    {x: 540, y: 170, rx: 118, ry: 62, col: '#35855b'},
    {x: 535, y: 278, rx: 78, ry: 88, col: '#3e8453'},
    {x: 745, y: 195, rx: 130, ry: 72, col: '#317954'},
    {x: 805, y: 335, rx: 64, ry: 44, col: '#3a7a4f'},
    // Polar ice caps
    {x: 512, y: 18, rx: 540, ry: 32, col: '#dceeff'},
    {x: 512, y: 495, rx: 540, ry: 36, col: '#d6e9ff'},
  ];
  for (const b of blobs) {
    ctx.fillStyle = b.col;
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, b.rx, b.ry, 0.12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft swirling white cloud wisps
  ctx.fillStyle = 'rgba(240, 248, 255, 0.34)';
  for (let i = 0; i < 38; i++) {
    const x = (i * 97) % w;
    const y = 45 + ((i * 53) % (h - 90));
    const rx = 38 + (i % 5) * 22;
    const ry = 8 + (i % 3) * 6;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (i % 3 - 1) * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface AuraShockwave3DProps {
  frame: number;
  fps: number;
  dropFrame: number;
  showGroundShatter: boolean;
  showInfinityDome: boolean;
  showSkyBeam: boolean;
  showEarthShockwave: boolean;
  spaceFactor: number;
  origin?: [number, number, number];
}

export const AuraShockwave3D: React.FC<AuraShockwave3DProps> = ({
  frame,
  fps,
  dropFrame,
  showGroundShatter,
  showInfinityDome,
  showSkyBeam,
  showEarthShockwave,
  spaceFactor,
  origin = [-0.6, 0, 2.2],
}) => {
  const crackTex = useMemo(() => makeCrackTexture(), []);
  const earthTex = useMemo(() => makeEarthTexture(), []);

  useEffect(() => {
    return () => {
      crackTex.dispose();
      earthTex.dispose();
    };
  }, [crackTex, earthTex]);

  const dtSec = Math.max(0, (frame - dropFrame) / fps);
  const active = frame >= dropFrame;

  // Deterministic starfield for deep-space Planet Earth shot
  const stars = useMemo(() => {
    const list: Array<[number, number, number, number]> = [];
    for (let i = 0; i < 160; i++) {
      const th = i * 2.39996;
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 160);
      const r = 78 + (i % 7) * 6;
      list.push([
        r * Math.sin(phi) * Math.cos(th),
        r * Math.cos(phi) + 60,
        r * Math.sin(phi) * Math.sin(th) - 22,
        0.18 + (i % 3) * 0.14,
      ]);
    }
    return list;
  }, []);

  const shatterScale = active ? Math.min(18, 0.8 + dtSec * 14.5) : 0;
  const shatterAlpha = active ? Math.max(0, 1 - Math.max(0, dtSec - 2.2) * 0.45) : 0;

  const domeScale = active ? 0.5 + dtSec * 11.5 : 0;
  const domeAlpha = active ? Math.max(0, 0.72 * Math.exp(-dtSec * 0.65)) : 0;

  const beamAlpha = active ? Math.min(1, dtSec * 5.0) * Math.max(0, 1 - Math.max(0, dtSec - 2.6) * 0.4) : 0;
  const beamRadius = active ? 0.85 + Math.sin(dtSec * 18.0) * 0.12 + Math.min(1.6, dtSec * 0.6) : 0.8;

  const earthRingProgress = active ? Math.max(0, Math.min(1, (dtSec - 1.1) / 2.2)) : 0;

  return (
    <group>
      {/* 1. Ground Shatter & Glowing Cobblestone Cracks */}
      {showGroundShatter && active && shatterAlpha > 0.02 && spaceFactor < 0.7 && (
        <mesh
          position={[origin[0], 0.055, origin[2]]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[shatterScale, shatterScale, 1]}
        >
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            map={crackTex}
            color={new THREE.Color('#42e6ff').multiplyScalar(2.2)}
            transparent
            opacity={shatterAlpha}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* 2. Expanding Infinity Aura Dome + Concentric Shockwave Rings */}
      {showInfinityDome && active && domeAlpha > 0.02 && spaceFactor < 0.75 && (
        <group position={[origin[0], 1.2, origin[2]]}>
          <mesh scale={domeScale}>
            <sphereGeometry args={[1, 32, 24]} />
            <meshBasicMaterial
              color={new THREE.Color('#20d8ff').multiplyScalar(1.9)}
              transparent
              opacity={domeAlpha * 0.36}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          {[0, 0.32, 0.64].map((delay, idx) => {
            const rt = Math.max(0, dtSec - delay);
            const rScale = 0.6 + rt * 15.0;
            const rAlpha = rt > 0 ? Math.max(0, 0.92 * Math.exp(-rt * 1.1)) : 0;
            if (rAlpha <= 0.02) return null;
            return (
              <mesh key={idx} rotation={[-Math.PI / 2, 0, 0]} scale={[rScale, rScale, 1]}>
                <torusGeometry args={[1, 0.055, 10, 48]} />
                <meshBasicMaterial
                  color={new THREE.Color(idx === 1 ? '#ffd04a' : '#26e2ff').multiplyScalar(2.5)}
                  transparent
                  opacity={rAlpha}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  toneMapped={false}
                />
              </mesh>
            );
          })}
        </group>
      )}

      {/* 3. Twin-Color Sky-Splitting Beam (Electric Cyan + Fiery Gold) */}
      {showSkyBeam && active && beamAlpha > 0.02 && spaceFactor < 0.45 && (
        <group position={[0, 32, -16]}>
          {/* Electric Cyan inner pillar */}
          <mesh scale={[beamRadius * 0.42, 1, beamRadius * 0.42]}>
            <cylinderGeometry args={[1, 1.25, 96, 20, 1, true]} />
            <meshBasicMaterial
              color={new THREE.Color('#2ce8ff').multiplyScalar(2.8)}
              transparent
              opacity={beamAlpha * 0.88 * Math.max(0, 1 - spaceFactor * 2.3)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          {/* Fiery Gold outer plasma pillar */}
          <mesh scale={[beamRadius * 0.78, 1, beamRadius * 0.78]}>
            <cylinderGeometry args={[1.05, 1.45, 96, 24, 1, true]} />
            <meshBasicMaterial
              color={new THREE.Color('#ffbe32').multiplyScalar(2.0)}
              transparent
              opacity={beamAlpha * 0.52 * Math.max(0, 1 - spaceFactor * 2.3)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          {/* White-hot core filament */}
          <mesh scale={[beamRadius * 0.18, 1, beamRadius * 0.18]}>
            <cylinderGeometry args={[1, 1.1, 96, 12, 1, true]} />
            <meshBasicMaterial
              color={new THREE.Color('#ffffff').multiplyScalar(3.4)}
              transparent
              opacity={beamAlpha * Math.max(0, 1 - spaceFactor * 2.3)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {/* 4. Macro Planet Earth Space Pull-Back + Expanding Atmospheric Shockwave Ring */}
      {showEarthShockwave && spaceFactor > 0.04 && (
        <group position={[0, 62, -26]} scale={0.9 + spaceFactor * 0.25}>
          {/* Starfield */}
          {stars.map(([sx, sy, sz, ss], idx) => (
            <mesh key={idx} position={[sx, sy - 62, sz + 26]}>
              <sphereGeometry args={[ss, 6, 6]} />
              <meshBasicMaterial
                color={idx % 5 === 0 ? '#a8ddff' : '#ffffff'}
                transparent
                opacity={spaceFactor * 0.9}
              />
            </mesh>
          ))}

          {/* Planet Earth Globe */}
          <mesh rotation={[0.28, dtSec * 0.16 + 0.8, 0.12]}>
            <sphereGeometry args={[10.8, 48, 36]} />
            <meshStandardMaterial
              map={earthTex}
              roughness={0.58}
              metalness={0.08}
              emissive="#09245c"
              emissiveIntensity={0.42}
            />
          </mesh>

          {/* Soft blue atmospheric Fresnel halo */}
          <mesh scale={1.08}>
            <sphereGeometry args={[10.8, 36, 28]} />
            <meshBasicMaterial
              color={new THREE.Color('#38b6ff').multiplyScalar(1.5)}
              transparent
              opacity={0.32 * spaceFactor}
              blending={THREE.AdditiveBlending}
              side={THREE.BackSide}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>

          {/* Expanding Cyan-Gold Planetary Shockwave Ring! */}
          <mesh rotation={[Math.PI * 0.36, 0.2, 0.15]} scale={1.0 + earthRingProgress * 1.45}>
            <torusGeometry args={[11.2, 0.52, 16, 72]} />
            <meshBasicMaterial
              color={new THREE.Color('#32e8ff').multiplyScalar(3.0)}
              transparent
              opacity={Math.max(0, (1 - earthRingProgress * 0.28) * spaceFactor)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[Math.PI * 0.36, 0.2, 0.15]} scale={0.92 + earthRingProgress * 1.18}>
            <torusGeometry args={[11.2, 0.24, 12, 64]} />
            <meshBasicMaterial
              color={new THREE.Color('#ffcf4a').multiplyScalar(2.6)}
              transparent
              opacity={Math.max(0, (1 - earthRingProgress * 0.35) * spaceFactor * 0.85)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>

          {/* Space pillar shooting straight off Earth's bridge point */}
          <mesh position={[0, 14.5, 5.2]} rotation={[0.45, 0, 0]}>
            <cylinderGeometry args={[0.18, 0.65, 22, 12, 1, true]} />
            <meshBasicMaterial
              color={new THREE.Color('#3ce8ff').multiplyScalar(3.2)}
              transparent
              opacity={0.85 * spaceFactor}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}
    </group>
  );
};
