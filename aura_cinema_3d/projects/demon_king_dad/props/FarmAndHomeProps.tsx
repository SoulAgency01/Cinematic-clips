import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {makeAcademyFlyerTexture} from '../shared/proceduralTextures';
import {dkdMulberry32} from '../timeline';

export interface BasePropProps {
  visible?: boolean;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}

function finalizeTex(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeCarrotTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(3101);
  ctx.fillStyle = '#f07119';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 42; i++) {
    const y = rng() * 256;
    const x = rng() * 256;
    const w = 24 + rng() * 54;
    ctx.strokeStyle = rng() > 0.4 ? 'rgba(182, 68, 12, 0.55)' : 'rgba(255, 164, 72, 0.35)';
    ctx.lineWidth = 3 + rng() * 4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y + (rng() - 0.5) * 4);
    ctx.stroke();
  }
  return finalizeTex(c);
}

function makeChoreScrollTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f5e8c8';
  ctx.fillRect(0, 0, 384, 512);
  ctx.strokeStyle = '#9c7848';
  ctx.lineWidth = 10;
  ctx.strokeRect(16, 16, 352, 480);

  ctx.fillStyle = '#3d2514';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('CHORES', 192, 86);
  ctx.fillStyle = '#8b1e20';
  ctx.fillRect(72, 104, 240, 6);

  ctx.textAlign = 'left';
  ctx.font = 'bold 28px Georgia, serif';
  ctx.fillStyle = '#2e1d12';
  const items = [
    '1. Cut firewood',
    '2. Light candles',
    '3. Fetch river',
    '4. Feed Biscuit',
    '   (3 sticks!)',
    '5. Milk cow',
  ];
  items.forEach((line, idx) => {
    ctx.fillText(line, 44, 174 + idx * 54);
  });
  return finalizeTex(c);
}

function makeWoodStaveTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const rng = dkdMulberry32(3105);
  ctx.fillStyle = '#9d683b';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 40; i++) {
    const x = rng() * 256;
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(92,54,26,0.42)' : 'rgba(196,138,84,0.3)';
    ctx.lineWidth = 2 + rng() * 4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rng() - 0.5) * 14, 85, x + (rng() - 0.5) * 14, 170, x, 256);
    ctx.stroke();
  }
  return finalizeTex(c);
}

function makeLogEndTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d9b07a';
  ctx.fillRect(0, 0, 256, 256);
  for (let r = 120; r > 8; r -= 14) {
    ctx.strokeStyle = r % 28 === 0 ? '#a87842' : '#c08e52';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  return finalizeTex(c);
}

function makeDigit1Geometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.07, 0);
  s.lineTo(0.08, 0);
  s.lineTo(0.08, 0.34);
  s.lineTo(-0.02, 0.34);
  s.lineTo(-0.1, 0.25);
  s.lineTo(-0.04, 0.21);
  s.lineTo(0.0, 0.25);
  s.lineTo(0.0, 0.06);
  s.lineTo(-0.07, 0.06);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
}

function makeDigit7Geometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.11, 0.34);
  s.lineTo(0.12, 0.34);
  s.lineTo(0.12, 0.27);
  s.lineTo(-0.02, 0);
  s.lineTo(-0.095, 0);
  s.lineTo(0.04, 0.27);
  s.lineTo(-0.11, 0.27);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
}

/* ==================== 1. GIANT CARROT ==================== */
export const GiantCarrot: React.FC<BasePropProps> = ({
  visible = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const {geo, tex, bodyMat, leafMat} = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.035, 0.08),
      new THREE.Vector2(0.11, 0.34),
      new THREE.Vector2(0.20, 0.64),
      new THREE.Vector2(0.25, 0.88),
      new THREE.Vector2(0.22, 1.02),
      new THREE.Vector2(0.08, 1.08),
      new THREE.Vector2(0.0, 1.06),
    ];
    const g = new THREE.LatheGeometry(pts, 20);
    const t = makeCarrotTexture();
    const bm = new THREE.MeshStandardMaterial({map: t, roughness: 0.64});
    const lm = new THREE.MeshStandardMaterial({color: '#3ca136', roughness: 0.68, side: THREE.DoubleSide});
    return {geo: g, tex: t, bodyMat: bm, leafMat: lm};
  }, []);

  useEffect(() => {
    return () => {
      geo.dispose();
      tex.dispose();
      bodyMat.dispose();
      leafMat.dispose();
    };
  }, [geo, tex, bodyMat, leafMat]);

  return (
    <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_giant_carrot">
      <mesh geometry={geo} material={bodyMat} castShadow receiveShadow />
      {/* Leafy Green Tops */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2;
        const tilt = 0.28 + (i % 2) * 0.22;
        return (
          <group key={i} position={[0, 1.04, 0]} rotation={[Math.cos(a) * tilt, a, Math.sin(a) * tilt]}>
            <mesh position={[0, 0.24, 0]} material={leafMat} castShadow>
              <cylinderGeometry args={[0.022, 0.03, 0.48, 6]} />
            </mesh>
            <mesh position={[0, 0.52, 0]} scale={[1.25, 1.85, 0.25]} material={leafMat} castShadow>
              <sphereGeometry args={[0.11, 8, 8]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};

/* ==================== 2. PAT OF BUTTER ==================== */
export const PatOfButter: React.FC<BasePropProps> = ({
  visible = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const {butterGeo, butterMat, plateMat, rimMat} = useMemo(() => {
    return {
      butterGeo: new RoundedBoxGeometry(0.18, 0.085, 0.18, 3, 0.018),
      butterMat: new THREE.MeshStandardMaterial({
        color: '#ffe258',
        roughness: 0.19,
        metalness: 0.05,
        emissive: '#4d3a00',
        emissiveIntensity: 0.08,
      }),
      plateMat: new THREE.MeshStandardMaterial({color: '#faf6ec', roughness: 0.22, metalness: 0.05}),
      rimMat: new THREE.MeshStandardMaterial({color: '#e5bc4a', roughness: 0.25, metalness: 0.8}),
    };
  }, []);

  useEffect(() => {
    return () => {
      butterGeo.dispose();
      butterMat.dispose();
      plateMat.dispose();
      rimMat.dispose();
    };
  }, [butterGeo, butterMat, plateMat, rimMat]);

  return (
    <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_pat_of_butter">
      {/* Tiny Ceramic Plate */}
      <mesh position={[0, 0.016, 0]} material={plateMat} castShadow receiveShadow>
        <cylinderGeometry args={[0.21, 0.14, 0.032, 24]} />
      </mesh>
      <mesh position={[0, 0.032, 0]} rotation={[Math.PI / 2, 0, 0]} material={rimMat}>
        <torusGeometry args={[0.205, 0.008, 8, 24]} />
      </mesh>
      {/* Glossy Melting Pool */}
      <mesh position={[0, 0.034, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.135, 20]} />
        <meshStandardMaterial color="#ffd73a" roughness={0.12} transparent opacity={0.85} />
      </mesh>
      {/* Beveled Yellow Butter Pat */}
      <mesh geometry={butterGeo} material={butterMat} position={[0, 0.072, 0]} rotation={[0, 0.18, 0]} castShadow />
    </group>
  );
};

/* ==================== 3. CHORE SCROLL ==================== */
export const ChoreScroll: React.FC<BasePropProps> = ({
  visible = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const {tex, paperMat, woodMat, brassMat} = useMemo(() => {
    const t = makeChoreScrollTexture();
    return {
      tex: t,
      paperMat: new THREE.MeshStandardMaterial({map: t, roughness: 0.78, side: THREE.DoubleSide}),
      woodMat: new THREE.MeshStandardMaterial({color: '#6b4226', roughness: 0.65}),
      brassMat: new THREE.MeshStandardMaterial({color: '#dfb34a', roughness: 0.28, metalness: 0.8}),
    };
  }, []);

  useEffect(() => {
    return () => {
      tex.dispose();
      paperMat.dispose();
      woodMat.dispose();
      brassMat.dispose();
    };
  }, [tex, paperMat, woodMat, brassMat]);

  return (
    <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_chore_scroll">
      {/* Main Unfurled Sheet */}
      <mesh position={[0, 0.56, 0]} material={paperMat} castShadow receiveShadow>
        <planeGeometry args={[0.68, 0.96]} />
      </mesh>
      {/* Top & Bottom Rolled Parchment Cylinders */}
      {[1.04, 0.08].map((y) => (
        <group key={y} position={[0, y, 0.015]}>
          <mesh rotation={[0, 0, Math.PI / 2]} material={woodMat} castShadow>
            <cylinderGeometry args={[0.042, 0.042, 0.86, 14]} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]} position={[0, 0, 0.02]}>
            <cylinderGeometry args={[0.055, 0.055, 0.69, 14]} />
            <meshStandardMaterial color="#efe0bc" roughness={0.78} />
          </mesh>
          {([-0.44, 0.44] as const).map((x) => (
            <mesh key={x} position={[x, 0, 0]} material={brassMat}>
              <sphereGeometry args={[0.056, 10, 10]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
};

/* ==================== 4. SILVER SOUP SPOON ==================== */
export const SilverSoupSpoon: React.FC<BasePropProps> = ({
  visible = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const {bowlGeo, silverMat} = useMemo(() => {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(Math.sin(a) * 0.125, -Math.cos(a) * 0.068));
    }
    const g = new THREE.LatheGeometry(pts, 20);
    g.scale(0.85, 1.0, 1.25);
    return {
      bowlGeo: g,
      silverMat: new THREE.MeshStandardMaterial({
        color: '#dde5ee',
        roughness: 0.14,
        metalness: 0.94,
        side: THREE.DoubleSide,
      }),
    };
  }, []);

  useEffect(() => {
    return () => {
      bowlGeo.dispose();
      silverMat.dispose();
    };
  }, [bowlGeo, silverMat]);

  return (
    <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_silver_soup_spoon">
      {/* Concave Metallic Ladle Bowl */}
      <mesh geometry={bowlGeo} material={silverMat} position={[0, 0.07, 0.18]} castShadow />
      {/* Tapered Curved Handle */}
      <mesh position={[0, 0.12, -0.08]} rotation={[Math.PI / 2 - 0.18, 0, 0]} material={silverMat} castShadow>
        <cylinderGeometry args={[0.028, 0.016, 0.44, 12]} />
      </mesh>
      <mesh position={[0, 0.16, -0.32]} scale={[1.3, 0.35, 1.7]} material={silverMat} castShadow>
        <sphereGeometry args={[0.036, 12, 10]} />
      </mesh>
    </group>
  );
};

/* ==================== 5. WOODEN BUCKET ==================== */
export const WoodenBucket: React.FC<BasePropProps & {waterLevel?: number}> = ({
  visible = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  waterLevel = 0,
}) => {
  const {woodTex, woodMat, ironMat, waterMat, staveGeo} = useMemo(() => {
    const wt = makeWoodStaveTexture();
    return {
      woodTex: wt,
      woodMat: new THREE.MeshStandardMaterial({map: wt, roughness: 0.78}),
      ironMat: new THREE.MeshStandardMaterial({color: '#2e3136', roughness: 0.45, metalness: 0.78}),
      waterMat: new THREE.MeshStandardMaterial({color: '#46a8dc', roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.85}),
      staveGeo: new RoundedBoxGeometry(0.11, 0.48, 0.036, 2, 0.008),
    };
  }, []);

  useEffect(() => {
    return () => {
      woodTex.dispose();
      woodMat.dispose();
      ironMat.dispose();
      waterMat.dispose();
      staveGeo.dispose();
    };
  }, [woodTex, woodMat, ironMat, waterMat, staveGeo]);

  const staveCount = 12;

  return (
    <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_wooden_bucket">
      {/* Recessed Bottom Base */}
      <mesh position={[0, 0.04, 0]} material={woodMat} castShadow receiveShadow>
        <cylinderGeometry args={[0.19, 0.19, 0.035, 16]} />
      </mesh>
      {/* 12 Individual Slatted Staves */}
      {Array.from({length: staveCount}, (_, i) => {
        const a = (i / staveCount) * Math.PI * 2;
        return (
          <group key={i} rotation={[0, a, 0]}>
            <mesh
              geometry={staveGeo}
              material={woodMat}
              position={[0, 0.24, 0.205]}
              rotation={[-0.12, 0, 0]}
              castShadow
              receiveShadow
            />
          </group>
        );
      })}
      {/* Iron Hoops */}
      <mesh position={[0, 0.12, 0]} rotation={[Math.PI / 2, 0, 0]} material={ironMat}>
        <torusGeometry args={[0.208, 0.015, 8, 28]} />
      </mesh>
      <mesh position={[0, 0.36, 0]} rotation={[Math.PI / 2, 0, 0]} material={ironMat}>
        <torusGeometry args={[0.236, 0.015, 8, 28]} />
      </mesh>
      {/* Side Ear Lugs */}
      {([-0.24, 0.24] as const).map((x) => (
        <mesh key={x} position={[x, 0.46, 0]} material={ironMat}>
          <boxGeometry args={[0.04, 0.08, 0.04]} />
        </mesh>
      ))}
      {/* Arched Iron Bail Handle + Wood Grip */}
      <mesh position={[0, 0.47, 0]} material={ironMat} castShadow>
        <torusGeometry args={[0.245, 0.011, 8, 24, Math.PI]} />
      </mesh>
      <mesh position={[0, 0.715, 0]} rotation={[0, 0, Math.PI / 2]} material={woodMat}>
        <cylinderGeometry args={[0.026, 0.026, 0.16, 10]} />
      </mesh>
      {waterLevel > 0.01 && (
        <mesh position={[0, 0.08 + waterLevel * 0.32, 0]} material={waterMat}>
          <cylinderGeometry args={[0.18 + waterLevel * 0.035, 0.17, 0.02, 20]} />
        </mesh>
      )}
    </group>
  );
};

/* ==================== 6. FRYING PAN & SPATULA ==================== */
export const FryingPan: React.FC<BasePropProps> = ({
  visible = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const {panGeo, ironMat, woodMat, steelMat} = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.24, 0.0),
      new THREE.Vector2(0.28, 0.02),
      new THREE.Vector2(0.31, 0.095),
      new THREE.Vector2(0.285, 0.098),
      new THREE.Vector2(0.255, 0.03),
      new THREE.Vector2(0.22, 0.026),
      new THREE.Vector2(0.0, 0.026),
    ];
    return {
      panGeo: new THREE.LatheGeometry(pts, 28),
      ironMat: new THREE.MeshStandardMaterial({color: '#222328', roughness: 0.42, metalness: 0.72}),
      woodMat: new THREE.MeshStandardMaterial({color: '#7c4c2a', roughness: 0.68}),
      steelMat: new THREE.MeshStandardMaterial({color: '#bfc8d2', roughness: 0.25, metalness: 0.88}),
    };
  }, []);

  useEffect(() => {
    return () => {
      panGeo.dispose();
      ironMat.dispose();
      woodMat.dispose();
      steelMat.dispose();
    };
  }, [panGeo, ironMat, woodMat, steelMat]);

  return (
    <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_frying_pan">
      {/* Heavy Cast-Iron Skillet Bowl */}
      <mesh geometry={panGeo} material={ironMat} castShadow receiveShadow />
      {/* Cast-Iron Handle + Hang Loop */}
      <mesh position={[0, 0.072, -0.45]} rotation={[0.14, 0, 0]} material={ironMat} castShadow>
        <boxGeometry args={[0.068, 0.024, 0.36]} />
      </mesh>
      <mesh position={[0, 0.1, -0.64]} rotation={[Math.PI / 2, 0, 0]} material={ironMat}>
        <torusGeometry args={[0.034, 0.011, 8, 16]} />
      </mesh>
      {/* Resting Wooden-Handled Spatula */}
      <group position={[0.08, 0.055, 0.06]} rotation={[0.08, 0.62, -0.06]}>
        <mesh position={[0, 0.012, -0.14]} material={steelMat} castShadow>
          <boxGeometry args={[0.11, 0.008, 0.14]} />
        </mesh>
        <mesh position={[0, 0.025, 0.02]} rotation={[Math.PI / 2, 0, 0]} material={steelMat}>
          <cylinderGeometry args={[0.01, 0.01, 0.2, 8]} />
        </mesh>
        <mesh position={[0, 0.032, 0.18]} rotation={[Math.PI / 2, 0, 0]} material={woodMat} castShadow>
          <cylinderGeometry args={[0.018, 0.015, 0.17, 10]} />
        </mesh>
      </group>
    </group>
  );
};

/* ==================== 7. WOODEN PRACTICE SWORD ==================== */
export const WoodenPracticeSword: React.FC<BasePropProps> = ({
  visible = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const {oakMat, walnutMat, wrapMat} = useMemo(() => {
    return {
      oakMat: new THREE.MeshStandardMaterial({color: '#d4ab74', roughness: 0.66}),
      walnutMat: new THREE.MeshStandardMaterial({color: '#5a361e', roughness: 0.7}),
      wrapMat: new THREE.MeshStandardMaterial({color: '#8b4e30', roughness: 0.86}),
    };
  }, []);

  useEffect(() => {
    return () => {
      oakMat.dispose();
      walnutMat.dispose();
      wrapMat.dispose();
    };
  }, [oakMat, walnutMat, wrapMat]);

  return (
    <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_wooden_practice_sword">
      {/* Blade */}
      <mesh position={[0, 0.62, 0]} material={oakMat} castShadow>
        <boxGeometry args={[0.072, 0.88, 0.028]} />
      </mesh>
      <mesh position={[0, 1.07, 0]} rotation={[0, 0, Math.PI / 4]} material={oakMat} castShadow>
        <boxGeometry args={[0.052, 0.052, 0.026]} />
      </mesh>
      {/* Crossguard */}
      <mesh position={[0, 0.18, 0]} material={walnutMat} castShadow>
        <boxGeometry args={[0.24, 0.044, 0.068]} />
      </mesh>
      {/* Cord-Wrapped Grip */}
      <mesh position={[0, 0.04, 0]} material={wrapMat} castShadow>
        <cylinderGeometry args={[0.026, 0.024, 0.24, 10]} />
      </mesh>
      {[0.12, 0.08, 0.04, 0.0, -0.04].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={walnutMat}>
          <torusGeometry args={[0.028, 0.006, 6, 12]} />
        </mesh>
      ))}
      {/* Pommel */}
      <mesh position={[0, -0.095, 0]} material={walnutMat} castShadow>
        <sphereGeometry args={[0.04, 10, 10]} />
      </mesh>
    </group>
  );
};

/* ==================== 8. BIRTHDAY CAKE 17 ==================== */
export interface BirthdayCake17Props extends BasePropProps {
  tSec?: number;
  candlesLit?: boolean;
  dropped?: boolean;
}

export const BirthdayCake17: React.FC<BirthdayCake17Props> = ({
  visible = true,
  tSec = 0,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  candlesLit = true,
  dropped = false,
}) => {
  const {d1Geo, d7Geo, goldMat, frostMat, pinkMat, redMat, candleMat, blackCoreMat, flameRimMat} =
    useMemo(() => {
      return {
        d1Geo: makeDigit1Geometry(),
        d7Geo: makeDigit7Geometry(),
        goldMat: new THREE.MeshStandardMaterial({color: '#e5bc4e', roughness: 0.25, metalness: 0.8}),
        frostMat: new THREE.MeshStandardMaterial({color: '#fff7e8', roughness: 0.56}),
        pinkMat: new THREE.MeshStandardMaterial({color: '#f27894', roughness: 0.36}),
        redMat: new THREE.MeshStandardMaterial({color: '#e62028', roughness: 0.24, metalness: 0.14}),
        candleMat: new THREE.MeshStandardMaterial({color: '#ffefba', roughness: 0.55}),
        blackCoreMat: new THREE.MeshBasicMaterial({color: '#090710'}),
        flameRimMat: new THREE.MeshBasicMaterial({color: '#c8b4ff', transparent: true, opacity: 0.72}),
      };
    }, []);

  useEffect(() => {
    return () => {
      d1Geo.dispose();
      d7Geo.dispose();
      goldMat.dispose();
      frostMat.dispose();
      pinkMat.dispose();
      redMat.dispose();
      candleMat.dispose();
      blackCoreMat.dispose();
      flameRimMat.dispose();
    };
  }, [d1Geo, d7Geo, goldMat, frostMat, pinkMat, redMat, candleMat, blackCoreMat, flameRimMat]);

  const flicker = 1.0 + Math.sin(tSec * 14.0) * 0.14 + Math.cos(tSec * 23.0) * 0.08;

  const candleOffsets: Array<[number, number]> = [
    [-0.20, 0.08],
    [0.20, 0.08],
    [-0.14, -0.14],
    [0.14, -0.14],
  ];

  return (
    <group
      visible={visible}
      position={position}
      rotation={rotation}
      scale={scale}
      name="prop_birthday_cake_17"
    >
      {/* Golden Cake Board */}
      <mesh position={[0, 0.018, 0]} material={goldMat} castShadow receiveShadow>
        <cylinderGeometry args={[0.62, 0.65, 0.036, 28]} />
      </mesh>

      {/* Squashed Splat Puddle when dropped */}
      {dropped && (
        <mesh position={[0.08, 0.008, 0.06]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.88, 22]} />
          <meshStandardMaterial color="#fff1dc" roughness={0.44} />
        </mesh>
      )}

      {/* 3-Tier Frosted Body */}
      <group scale={dropped ? [1.28, 0.56, 1.25] : [1, 1, 1]}>
        {/* Bottom Tier */}
        <mesh position={[0, 0.17, 0]} material={frostMat} castShadow receiveShadow>
          <cylinderGeometry args={[0.50, 0.52, 0.28, 24]} />
        </mesh>
        <mesh position={[0, 0.30, 0]} rotation={[Math.PI / 2, 0, 0]} material={pinkMat}>
          <torusGeometry args={[0.495, 0.04, 10, 28]} />
        </mesh>

        {/* Middle Tier (slid sideways when dropped) */}
        <group position={dropped ? [0.18, 0.40, -0.1] : [0, 0.42, 0]} rotation={dropped ? [0.12, 0.2, -0.22] : [0, 0, 0]}>
          <mesh material={frostMat} castShadow receiveShadow>
            <cylinderGeometry args={[0.37, 0.38, 0.24, 24]} />
          </mesh>
          <mesh position={[0, 0.11, 0]} rotation={[Math.PI / 2, 0, 0]} material={pinkMat}>
            <torusGeometry args={[0.365, 0.034, 10, 24]} />
          </mesh>
        </group>

        {/* Top Tier */}
        <group position={dropped ? [-0.14, 0.56, 0.16] : [0, 0.64, 0]} rotation={dropped ? [-0.26, -0.15, 0.38] : [0, 0, 0]}>
          <mesh material={frostMat} castShadow receiveShadow>
            <cylinderGeometry args={[0.26, 0.27, 0.20, 24]} />
          </mesh>
          <mesh position={[0, 0.095, 0]} rotation={[Math.PI / 2, 0, 0]} material={pinkMat}>
            <torusGeometry args={[0.255, 0.03, 10, 22]} />
          </mesh>

          {/* Bright Red "17" Toppers */}
          <group position={[0, 0.14, 0]} rotation={dropped ? [0.22, 0.2, 0.55] : [0, 0, 0]}>
            <mesh position={[-0.10, 0.02, 0]} material={goldMat}>
              <cylinderGeometry args={[0.012, 0.012, 0.14, 8]} />
            </mesh>
            <mesh position={[0.10, 0.02, 0]} material={goldMat}>
              <cylinderGeometry args={[0.012, 0.012, 0.14, 8]} />
            </mesh>
            <mesh geometry={d1Geo} material={redMat} position={[-0.12, 0.07, -0.028]} castShadow />
            <mesh geometry={d7Geo} material={redMat} position={[0.11, 0.07, -0.028]} castShadow />
          </group>

          {/* Candles + Black Fire Tips / Smoke Wisps */}
          {candleOffsets.map(([cx, cz], idx) => (
            <group key={idx} position={[cx, 0.16, cz]}>
              <mesh material={candleMat}>
                <cylinderGeometry args={[0.018, 0.02, 0.15, 8]} />
              </mesh>
              {candlesLit && !dropped ? (
                <group position={[0, 0.11, 0]} scale={[flicker * 0.85, flicker, flicker * 0.85]}>
                  <mesh material={flameRimMat}>
                    <coneGeometry args={[0.042, 0.11, 10]} />
                  </mesh>
                  <mesh material={blackCoreMat}>
                    <coneGeometry args={[0.026, 0.085, 8]} />
                  </mesh>
                </group>
              ) : (
                <mesh
                  position={[
                    Math.sin(tSec * 2.2 + idx) * 0.025,
                    0.12 + ((tSec * 0.28 + idx * 0.25) % 0.26),
                    0,
                  ]}
                >
                  <sphereGeometry args={[0.028, 6, 6]} />
                  <meshBasicMaterial color="#d2d6de" transparent opacity={0.42} />
                </mesh>
              )}
            </group>
          ))}
        </group>
      </group>
    </group>
  );
};

/* ==================== 9. ACADEMY FLYER ==================== */
export const AcademyFlyer: React.FC<BasePropProps> = ({
  visible = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const {tex, geo, mat, sealMat} = useMemo(() => {
    const t = makeAcademyFlyerTexture();
    const g = new THREE.PlaneGeometry(0.46, 0.6, 6, 8);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      pos.setZ(i, Math.sin((y / 0.3) * Math.PI * 0.65) * 0.018);
    }
    g.computeVertexNormals();
    return {
      tex: t,
      geo: g,
      mat: new THREE.MeshStandardMaterial({map: t, roughness: 0.72, side: THREE.DoubleSide}),
      sealMat: new THREE.MeshStandardMaterial({color: '#d4a238', roughness: 0.28, metalness: 0.7}),
    };
  }, []);

  useEffect(() => {
    return () => {
      tex.dispose();
      geo.dispose();
      mat.dispose();
      sealMat.dispose();
    };
  }, [tex, geo, mat, sealMat]);

  return (
    <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_academy_flyer">
      <mesh geometry={geo} material={mat} castShadow receiveShadow />
      <mesh position={[0, -0.23, 0.022]} rotation={[Math.PI / 2, 0, 0]} material={sealMat}>
        <cylinderGeometry args={[0.032, 0.034, 0.012, 16]} />
      </mesh>
    </group>
  );
};

/* ==================== 10. LEATHER BACKPACK ==================== */
export const LeatherBackpack: React.FC<BasePropProps> = ({
  visible = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
}) => {
  const {bodyGeo, pouchGeo, leatherMat, strapMat, brassMat, bedrollMat} = useMemo(() => {
    return {
      bodyGeo: new RoundedBoxGeometry(0.48, 0.56, 0.28, 4, 0.06),
      pouchGeo: new RoundedBoxGeometry(0.32, 0.18, 0.10, 3, 0.03),
      leatherMat: new THREE.MeshStandardMaterial({color: '#7a4424', roughness: 0.66}),
      strapMat: new THREE.MeshStandardMaterial({color: '#4a2815', roughness: 0.72}),
      brassMat: new THREE.MeshStandardMaterial({color: '#e0b44c', roughness: 0.28, metalness: 0.85}),
      bedrollMat: new THREE.MeshStandardMaterial({color: '#2c5c46', roughness: 0.86}),
    };
  }, []);

  useEffect(() => {
    return () => {
      bodyGeo.dispose();
      pouchGeo.dispose();
      leatherMat.dispose();
      strapMat.dispose();
      brassMat.dispose();
      bedrollMat.dispose();
    };
  }, [bodyGeo, pouchGeo, leatherMat, strapMat, brassMat, bedrollMat]);

  return (
    <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_leather_backpack">
      <mesh geometry={bodyGeo} material={leatherMat} position={[0, 0.30, 0]} castShadow receiveShadow />
      {/* Overhanging Flap */}
      <mesh position={[0, 0.51, 0.03]} rotation={[0.15, 0, 0]} material={strapMat} castShadow>
        <boxGeometry args={[0.50, 0.18, 0.30]} />
      </mesh>
      {/* Front Pocket */}
      <mesh geometry={pouchGeo} material={leatherMat} position={[0, 0.19, 0.16]} castShadow />
      {/* Vertical Straps & Brass Buckles */}
      {([-0.14, 0.14] as const).map((x) => (
        <group key={x} position={[x, 0.38, 0.155]}>
          <mesh material={strapMat}>
            <boxGeometry args={[0.045, 0.32, 0.02]} />
          </mesh>
          <mesh position={[0, -0.05, 0.015]} material={brassMat}>
            <boxGeometry args={[0.06, 0.05, 0.016]} />
          </mesh>
        </group>
      ))}
      {/* Rolled Emerald Blanket Bedroll */}
      <mesh position={[0, 0.65, -0.02]} rotation={[0, 0, Math.PI / 2]} material={bedrollMat} castShadow>
        <cylinderGeometry args={[0.095, 0.095, 0.54, 14]} />
      </mesh>
      {/* Shoulder Straps on Back */}
      {([-0.14, 0.14] as const).map((x) => (
        <mesh key={`sh_${x}`} position={[x, 0.30, -0.155]} material={strapMat}>
          <boxGeometry args={[0.06, 0.44, 0.03]} />
        </mesh>
      ))}
    </group>
  );
};

/* ==================== 11. FIREWOOD LOG & STACK ==================== */
export const FirewoodLogAndStack: React.FC<BasePropProps & {split?: boolean}> = ({
  visible = true,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  split = false,
}) => {
  const {endTex, barkMat, heartMat, endMat, wedgeGeo} = useMemo(() => {
    const et = makeLogEndTexture();
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(0.14, 0);
    s.lineTo(0.07, 0.13);
    s.closePath();
    const wg = new THREE.ExtrudeGeometry(s, {depth: 0.64, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 1});
    wg.translate(-0.07, -0.04, -0.32);

    return {
      endTex: et,
      barkMat: new THREE.MeshStandardMaterial({color: '#4e3322', roughness: 0.92}),
      heartMat: new THREE.MeshStandardMaterial({color: '#dcb47d', roughness: 0.78}),
      endMat: new THREE.MeshStandardMaterial({map: et, roughness: 0.82}),
      wedgeGeo: wg,
    };
  }, []);

  useEffect(() => {
    return () => {
      endTex.dispose();
      barkMat.dispose();
      heartMat.dispose();
      endMat.dispose();
      wedgeGeo.dispose();
    };
  }, [endTex, barkMat, heartMat, endMat, wedgeGeo]);

  if (!split) {
    return (
      <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_firewood_log">
        {/* Chunky Chopping Stump */}
        <mesh position={[0, 0.22, 0]} castShadow receiveShadow material={[barkMat, endMat, endMat]}>
          <cylinderGeometry args={[0.30, 0.34, 0.44, 14]} />
        </mesh>
        {/* Whole Log resting cleanly across top */}
        <mesh
          position={[0, 0.56, 0]}
          rotation={[0, 0.35, Math.PI / 2]}
          castShadow
          receiveShadow
          material={[barkMat, endMat, endMat]}
        >
          <cylinderGeometry args={[0.14, 0.15, 0.78, 12]} />
        </mesh>
      </group>
    );
  }

  const stackOffsets: Array<[number, number, number]> = [
    [-0.24, 0.06, 0.0],
    [-0.08, 0.06, 0.02],
    [0.08, 0.06, -0.01],
    [0.24, 0.06, 0.01],
    [-0.16, 0.19, 0.01],
    [0.0, 0.19, -0.02],
    [0.16, 0.19, 0.02],
    [-0.08, 0.32, 0.0],
    [0.08, 0.32, 0.01],
    [0.0, 0.44, -0.01],
  ];

  return (
    <group visible={visible} position={position} rotation={rotation} scale={scale} name="prop_firewood_stack">
      {/* Compact Shed Stack Side Rails */}
      {([-0.38, 0.38] as const).map((x) => (
        <mesh key={x} position={[x, 0.24, 0]} material={barkMat} castShadow>
          <boxGeometry args={[0.05, 0.48, 0.52]} />
        </mesh>
      ))}
      <mesh position={[0, 0.018, 0]} material={barkMat} receiveShadow>
        <boxGeometry args={[0.82, 0.036, 0.54]} />
      </mesh>
      {stackOffsets.map(([x, y, z], i) => (
        <mesh
          key={i}
          geometry={wedgeGeo}
          material={i % 2 === 0 ? heartMat : barkMat}
          position={[x, y, z]}
          rotation={[0, (i % 3 - 1) * 0.06, i % 3 === 0 ? Math.PI : 0]}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
};
