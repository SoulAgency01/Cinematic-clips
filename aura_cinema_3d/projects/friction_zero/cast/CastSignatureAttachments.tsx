import React, {useEffect, useMemo} from 'react';
import type {} from '@react-three/fiber';
import * as THREE from 'three';
import type {CastId} from '../types/frictionZeroTypes';

export interface CastSignatureAttachmentsProps {
  castId: CastId;
  /** Toggle Soren's torn left-sleeve cloth rip + bandage strip after Beat 04/05. */
  sorenSleeveTorn?: boolean;
  /** Optional toggle for analytical student's Veridian tablet prop. */
  showTablet?: boolean;
  /** Optional toggle for proctor's parchment scroll prop. */
  showScroll?: boolean;
  /** Optional local frame number for subtle static/deterministic emblem sheen. */
  frame?: number;
}

function makeMuEmblemTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Subtle dark-slate brushed recess disc so silver μ reads sharply against navy coat
  ctx.fillStyle = '#1c2433';
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#c8d4e4';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 102, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp bare silver lowercase μ glyph
  ctx.fillStyle = '#eef4fc';
  ctx.font = 'bold 164px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('μ', 128, 126);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeMiniTabletTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 320);
  grad.addColorStop(0, '#0c2430');
  grad.addColorStop(1, '#12394a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 320);

  ctx.strokeStyle = '#6cf0ff';
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, 228, 292);

  ctx.fillStyle = '#bff8ff';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VERIDIAN', 128, 62);
  ctx.fillText('ACADEMY', 128, 94);

  ctx.strokeStyle = '#38d8f0';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(34, 210);
  ctx.lineTo(80, 198);
  ctx.lineTo(126, 152);
  ctx.lineTo(172, 186);
  ctx.lineTo(222, 126);
  ctx.stroke();

  ctx.fillStyle = '#7deeff';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('μ = 0.00', 128, 266);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lightweight deterministic 3D signature attachments seated flush onto each
 * character's `r15_cinema` rig space (zero useFrame / zero Math.random).
 *
 * Mount inside the character's local torso/root group at origin [0, 0, 0]
 * where chest sits near y = 1.15..1.48, shoulders y = 1.50, eyes y = 1.92.
 */
export const CastSignatureAttachments: React.FC<CastSignatureAttachmentsProps> = ({
  castId,
  sorenSleeveTorn = false,
  showTablet = true,
  showScroll = true,
}) => {
  const resources = useMemo(() => {
    const silverMetal = new THREE.MeshStandardMaterial({
      color: '#cfd8e4',
      metalness: 0.82,
      roughness: 0.24,
    });
    const goldMetal = new THREE.MeshStandardMaterial({
      color: '#d8b254',
      metalness: 0.84,
      roughness: 0.26,
    });
    const darkCollar = new THREE.MeshStandardMaterial({
      color: '#1a181e',
      roughness: 0.78,
      metalness: 0.06,
    });
    const obsidianCape = new THREE.MeshStandardMaterial({
      color: '#181920',
      roughness: 0.78,
      metalness: 0.08,
    });
    const crimsonBoot = new THREE.MeshStandardMaterial({
      color: '#6b1b20',
      roughness: 0.62,
      metalness: 0.12,
    });
    const ivoryCloth = new THREE.MeshStandardMaterial({
      color: '#f2eee6',
      roughness: 0.82,
      metalness: 0.02,
    });
    const bandageCloth = new THREE.MeshStandardMaterial({
      color: '#dedad2',
      roughness: 0.88,
      metalness: 0.02,
    });
    const tornEdgeCloth = new THREE.MeshStandardMaterial({
      color: '#262f40',
      roughness: 0.84,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const beigeVest = new THREE.MeshStandardMaterial({
      color: '#d6c8ae',
      roughness: 0.78,
      metalness: 0.03,
    });
    const prismCore = new THREE.MeshStandardMaterial({
      color: '#7ef2ff',
      emissive: '#38d8f0',
      emissiveIntensity: 0.75,
      metalness: 0.2,
      roughness: 0.18,
    });
    const muTex = makeMuEmblemTexture();
    const muMat = new THREE.MeshStandardMaterial({
      map: muTex,
      roughness: 0.28,
      metalness: 0.55,
      transparent: true,
    });
    const glassLens = new THREE.MeshStandardMaterial({
      color: '#d8eeff',
      transparent: true,
      opacity: 0.22,
      roughness: 0.08,
      metalness: 0.3,
    });
    const tabletTex = makeMiniTabletTexture();
    const tabletScreen = new THREE.MeshStandardMaterial({
      map: tabletTex,
      emissiveMap: tabletTex,
      emissive: '#62e8ff',
      emissiveIntensity: 0.85,
      roughness: 0.18,
      metalness: 0.2,
    });
    const parchment = new THREE.MeshStandardMaterial({
      color: '#efe3c6',
      roughness: 0.85,
      metalness: 0.02,
    });
    const waxSeal = new THREE.MeshStandardMaterial({
      color: '#8f1b24',
      roughness: 0.52,
      metalness: 0.08,
    });
    const tealSkirt = new THREE.MeshStandardMaterial({
      color: '#1e4a55',
      roughness: 0.78,
      metalness: 0.05,
    });

    return {
      silverMetal,
      goldMetal,
      darkCollar,
      obsidianCape,
      crimsonBoot,
      ivoryCloth,
      bandageCloth,
      tornEdgeCloth,
      beigeVest,
      prismCore,
      muTex,
      muMat,
      glassLens,
      tabletTex,
      tabletScreen,
      parchment,
      waxSeal,
      tealSkirt,
    };
  }, []);

  useEffect(() => {
    return () => {
      resources.muTex.dispose();
      resources.tabletTex.dispose();
      resources.silverMetal.dispose();
      resources.goldMetal.dispose();
      resources.darkCollar.dispose();
      resources.obsidianCape.dispose();
      resources.crimsonBoot.dispose();
      resources.ivoryCloth.dispose();
      resources.bandageCloth.dispose();
      resources.tornEdgeCloth.dispose();
      resources.beigeVest.dispose();
      resources.prismCore.dispose();
      resources.muMat.dispose();
      resources.glassLens.dispose();
      resources.tabletScreen.dispose();
      resources.parchment.dispose();
      resources.waxSeal.dispose();
      resources.tealSkirt.dispose();
    };
  }, [resources]);

  if (castId === 'soren') {
    return (
      <group name="attach_soren">
        {/* Dark charcoal open waistcoat/shirt front inset (NO tie, NO belt, NO shield) */}
        <mesh position={[0, 1.24, 0.238]} material={resources.darkCollar} castShadow>
          <boxGeometry args={[0.28, 0.44, 0.024]} />
        </mesh>
        {/* Crisp bare silver coat lapels framing the open waistcoat */}
        <mesh position={[-0.175, 1.28, 0.246]} rotation={[0, 0, -0.18]} material={resources.silverMetal}>
          <boxGeometry args={[0.024, 0.36, 0.018]} />
        </mesh>
        <mesh position={[0.175, 1.28, 0.246]} rotation={[0, 0, 0.18]} material={resources.silverMetal}>
          <boxGeometry args={[0.024, 0.36, 0.018]} />
        </mesh>
        {/* Standing slate-silver neck collar rim */}
        <mesh position={[0, 1.505, 0.02]} material={resources.darkCollar}>
          <cylinderGeometry args={[0.145, 0.165, 0.085, 16, 1, true]} />
        </mesh>
        {/* Bare silver μ badge prop mounted on left chest */}
        <group position={[-0.195, 1.335, 0.262]} rotation={[0, -0.06, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={resources.silverMetal}>
            <cylinderGeometry args={[0.072, 0.072, 0.016, 24]} />
          </mesh>
          <mesh position={[0, 0, 0.01]} material={resources.muMat}>
            <planeGeometry args={[0.125, 0.125]} />
          </mesh>
        </group>
        {/* Optional torn left-sleeve cloth rip + compression bandage patch */}
        {sorenSleeveTorn && (
          <group name="soren_torn_left_sleeve" position={[-0.51, 1.18, 0.0]}>
            <mesh position={[0, 0, 0]} rotation={[0.08, 0, 0.12]} material={resources.bandageCloth}>
              <cylinderGeometry args={[0.132, 0.122, 0.19, 12]} />
            </mesh>
            {/* Jagged frayed slate-navy fabric strips peeling outward */}
            {[
              [-0.11, 0.09, 0.07, 0.4, 0.2, 0.65],
              [0.03, 0.10, 0.12, 0.65, -0.1, -0.2],
              [-0.08, -0.08, -0.10, -0.55, 0.2, 0.45],
            ].map(([x, y, z, rx, ry, rz], i) => (
              <mesh key={i} position={[x, y, z]} rotation={[rx, ry, rz]} material={resources.tornEdgeCloth}>
                <coneGeometry args={[0.048, 0.14, 3]} />
              </mesh>
            ))}
          </group>
        )}
      </group>
    );
  }

  if (castId === 'darius') {
    return (
      <group name="attach_darius">
        {/* Dark inner collar gorget (#1a181e) — explicitly NO white ruffled cravat */}
        <mesh position={[0, 1.48, 0.06]} material={resources.darkCollar}>
          <cylinderGeometry args={[0.155, 0.185, 0.12, 16]} />
        </mesh>
        <mesh position={[0, 1.38, 0.242]} material={resources.darkCollar}>
          <boxGeometry args={[0.24, 0.22, 0.025]} />
        </mesh>
        <mesh position={[0, 1.525, 0.06]} rotation={[Math.PI / 2, 0, 0]} material={resources.goldMetal}>
          <torusGeometry args={[0.152, 0.014, 8, 22]} />
        </mesh>
        {/* Gold epaulettes framing broad noble crimson coat */}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.36, 1.505, 0]} rotation={[0, 0, side * -0.12]}>
            <mesh material={resources.goldMetal} castShadow>
              <boxGeometry args={[0.22, 0.036, 0.28]} />
            </mesh>
            <mesh position={[side * 0.11, -0.035, 0]} material={resources.goldMetal}>
              <boxGeometry args={[0.024, 0.065, 0.27]} />
            </mesh>
          </group>
        ))}
        {/* Crimson-and-gold boot cuff accents */}
        {[-0.17, 0.17].map((bx, i) => (
          <group key={i} position={[bx, 0.22, 0.01]}>
            <mesh material={resources.crimsonBoot}>
              <cylinderGeometry args={[0.128, 0.122, 0.24, 12]} />
            </mesh>
            <mesh position={[0, 0.115, 0]} rotation={[Math.PI / 2, 0, 0]} material={resources.goldMetal}>
              <torusGeometry args={[0.126, 0.014, 8, 16]} />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  if (castId === 'mina') {
    return (
      <group name="attach_mina">
        {/* Triangle prism chest crest (gold frame + glowing cyan-silver core) */}
        <group position={[-0.18, 1.33, 0.258]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={resources.goldMetal}>
            <cylinderGeometry args={[0.072, 0.072, 0.018, 3]} />
          </mesh>
          <mesh
            position={[0, -0.002, 0.01]}
            rotation={[Math.PI / 2, 0, 0]}
            material={resources.prismCore}
            userData={{__skipOutline: true}}
          >
            <cylinderGeometry args={[0.044, 0.044, 0.016, 3]} />
          </mesh>
        </group>
        {/* Subtle dark pleated skirt flare around hips */}
        <mesh position={[0, 0.72, 0]} material={resources.tealSkirt} castShadow>
          <cylinderGeometry args={[0.31, 0.42, 0.34, 14]} />
        </mesh>
        <mesh position={[0, 0.56, 0]} rotation={[Math.PI / 2, 0, 0]} material={resources.goldMetal}>
          <torusGeometry args={[0.415, 0.012, 8, 28]} />
        </mesh>
      </group>
    );
  }

  if (castId === 'veyr') {
    return (
      <group name="attach_veyr">
        {/* Heavy layered obsidian sovereign shoulder capelet w/ gold trim */}
        <mesh position={[0, 1.34, -0.04]} material={resources.obsidianCape} castShadow>
          <cylinderGeometry args={[0.30, 0.56, 0.48, 16, 1, true, Math.PI * 0.14, Math.PI * 1.72]} />
        </mesh>
        {/* Lower secondary draped cape tier */}
        <mesh position={[0, 1.05, -0.14]} rotation={[0.14, 0, 0]} material={resources.obsidianCape} castShadow>
          <cylinderGeometry args={[0.46, 0.62, 0.56, 16, 1, true, Math.PI * 0.58, Math.PI * 0.84]} />
        </mesh>
        {/* Raised sovereign collar */}
        <mesh position={[0, 1.54, -0.05]} material={resources.obsidianCape} castShadow>
          <cylinderGeometry args={[0.24, 0.21, 0.20, 14, 1, true, Math.PI * 0.65, Math.PI * 0.7]} />
        </mesh>
        {/* Gold shoulder mantle trim & twin sovereign epaulettes */}
        <mesh position={[0, 1.505, -0.03]} rotation={[Math.PI / 2, 0, 0]} material={resources.goldMetal}>
          <torusGeometry args={[0.31, 0.022, 10, 26]} />
        </mesh>
        <mesh position={[0, 1.11, -0.04]} rotation={[Math.PI / 2, 0, 0]} material={resources.goldMetal}>
          <torusGeometry args={[0.555, 0.016, 8, 28, Math.PI * 1.72]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * 0.42, 1.49, 0]} rotation={[0, 0, side * -0.18]} material={resources.goldMetal} castShadow>
            <boxGeometry args={[0.26, 0.042, 0.34]} />
          </mesh>
        ))}
        {/* Front gold clasp medallion & chain */}
        <mesh position={[0, 1.45, 0.255]} rotation={[Math.PI / 2, 0, 0]} material={resources.goldMetal}>
          <cylinderGeometry args={[0.055, 0.055, 0.022, 8]} />
        </mesh>
      </group>
    );
  }

  if (castId === 'analytical_student') {
    return (
      <group name="attach_analytical_student">
        {/* Beige vest collar V-insert */}
        <mesh position={[0, 1.29, 0.242]} material={resources.beigeVest}>
          <boxGeometry args={[0.20, 0.32, 0.022]} />
        </mesh>
        {/* Thin silver rectangular spectacles */}
        <group position={[0, 1.915, 0.352]}>
          {[-0.108, 0.108].map((lx, i) => (
            <group key={i} position={[lx, 0, 0]}>
              <mesh material={resources.silverMetal}>
                <boxGeometry args={[0.155, 0.012, 0.014]} />
              </mesh>
              <mesh position={[0, -0.068, 0]} material={resources.silverMetal}>
                <boxGeometry args={[0.155, 0.012, 0.014]} />
              </mesh>
              <mesh position={[-0.072, -0.034, 0]} material={resources.silverMetal}>
                <boxGeometry args={[0.012, 0.076, 0.014]} />
              </mesh>
              <mesh position={[0.072, -0.034, 0]} material={resources.silverMetal}>
                <boxGeometry args={[0.012, 0.076, 0.014]} />
              </mesh>
              <mesh position={[0, -0.034, -0.002]} material={resources.glassLens} userData={{__skipOutline: true}}>
                <planeGeometry args={[0.138, 0.06]} />
              </mesh>
            </group>
          ))}
          {/* Bridge bar */}
          <mesh position={[0, -0.014, 0.004]} material={resources.silverMetal}>
            <boxGeometry args={[0.064, 0.011, 0.012]} />
          </mesh>
        </group>
        {/* Veridian Academy glowing silver tablet held by left hand side */}
        {showTablet && (
          <group position={[-0.42, 1.04, 0.34]} rotation={[-0.48, 0.32, 0.14]}>
            <mesh material={resources.silverMetal} castShadow>
              <boxGeometry args={[0.32, 0.42, 0.024]} />
            </mesh>
            <mesh position={[0, 0, 0.014]} material={resources.tabletScreen} userData={{__skipOutline: true}}>
              <planeGeometry args={[0.275, 0.36]} />
            </mesh>
          </group>
        )}
      </group>
    );
  }

  if (castId === 'noble_crony') {
    return (
      <group name="attach_noble_crony">
        {/* Crisp white ruffled cravat collar accent with gold brooch */}
        <mesh position={[0, 1.44, 0.252]} scale={[1.1, 1.0, 0.5]} material={resources.ivoryCloth}>
          <dodecahedronGeometry args={[0.095, 1]} />
        </mesh>
        <mesh position={[0, 1.33, 0.255]} rotation={[0.08, 0, 0]} material={resources.ivoryCloth}>
          <boxGeometry args={[0.135, 0.16, 0.036]} />
        </mesh>
        <mesh position={[0, 1.41, 0.295]} rotation={[Math.PI / 2, 0, 0]} material={resources.goldMetal}>
          <cylinderGeometry args={[0.032, 0.032, 0.018, 12]} />
        </mesh>
      </group>
    );
  }

  if (castId === 'bruiser') {
    return (
      <group name="attach_bruiser">
        {/* Clean ivory forearms reinforcing sleeveless burgundy vest look */}
        {[-0.50, 0.50].map((ax, i) => (
          <mesh key={i} position={[ax, 1.08, 0]} material={resources.ivoryCloth} castShadow>
            <cylinderGeometry args={[0.115, 0.105, 0.36, 12]} />
          </mesh>
        ))}
        {/* Gold shoulder trim rings bordering sleeveless armholes */}
        {[-0.36, 0.36].map((sx, i) => (
          <mesh key={i} position={[sx, 1.39, 0]} rotation={[0, Math.PI / 2, 0]} material={resources.goldMetal}>
            <torusGeometry args={[0.145, 0.016, 8, 18]} />
          </mesh>
        ))}
      </group>
    );
  }

  if (castId === 'proctor') {
    return (
      <group name="attach_proctor">
        {/* Gold half-rim spectacles */}
        <group position={[0, 1.915, 0.352]}>
          {[-0.108, 0.108].map((lx, i) => (
            <group key={i} position={[lx, 0, 0]}>
              <mesh position={[0, -0.068, 0]} material={resources.goldMetal}>
                <boxGeometry args={[0.145, 0.012, 0.014]} />
              </mesh>
              <mesh position={[-0.068, -0.038, 0]} material={resources.goldMetal}>
                <boxGeometry args={[0.011, 0.062, 0.014]} />
              </mesh>
              <mesh position={[0.068, -0.038, 0]} material={resources.goldMetal}>
                <boxGeometry args={[0.011, 0.062, 0.014]} />
              </mesh>
              <mesh position={[0, -0.036, -0.002]} material={resources.glassLens} userData={{__skipOutline: true}}>
                <planeGeometry args={[0.128, 0.056]} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, -0.025, 0.004]} material={resources.goldMetal}>
            <boxGeometry args={[0.064, 0.011, 0.012]} />
          </mesh>
        </group>
        {/* Rolled parchment scroll w/ gold end caps & crimson wax seal */}
        {showScroll && (
          <group position={[0.45, 1.02, 0.28]} rotation={[0.85, 0.2, -0.4]}>
            <mesh material={resources.parchment} castShadow>
              <cylinderGeometry args={[0.044, 0.044, 0.48, 12]} />
            </mesh>
            <mesh position={[0, 0.23, 0]} material={resources.goldMetal}>
              <cylinderGeometry args={[0.048, 0.048, 0.03, 12]} />
            </mesh>
            <mesh position={[0, -0.23, 0]} material={resources.goldMetal}>
              <cylinderGeometry args={[0.048, 0.048, 0.03, 12]} />
            </mesh>
            <mesh position={[0, 0, 0.048]} rotation={[Math.PI / 2, 0, 0]} material={resources.waxSeal}>
              <cylinderGeometry args={[0.032, 0.032, 0.016, 12]} />
            </mesh>
          </group>
        )}
      </group>
    );
  }

  return null;
};
