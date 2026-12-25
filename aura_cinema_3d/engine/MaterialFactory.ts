import * as THREE from 'three';
import {FabricType} from './types/characterDNA';

export interface FabricMapSet {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates lightweight 512x512 procedural PBR bump + roughness maps
 * so stylized fabrics, vinyl skin, and royal velvet never look like flat plastic.
 */
export function createFabricMapSet(pattern: FabricType, repeatX = 3, repeatY = 3): FabricMapSet {
  const size = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);

  if (pattern === 'knitRib') {
    // Rich V-stitch chunky wool sweater ribbing
    const colW = 16;
    const rowH = 18;
    for (let x = 0; x < size; x += colW) {
      const ribShade = ((x / colW) % 2 === 0) ? 14 : -14;
      for (let y = 0; y < size; y += rowH) {
        const lumL = Math.max(40, Math.min(230, 145 + ribShade));
        const lumR = Math.max(40, Math.min(230, 128 + ribShade));
        bCtx.strokeStyle = `rgb(${lumL},${lumL},${lumL})`;
        bCtx.lineWidth = 4.2;
        bCtx.lineCap = 'round';
        bCtx.beginPath();
        bCtx.moveTo(x + 2, y + 3);
        bCtx.lineTo(x + colW * 0.5, y + rowH - 3);
        bCtx.stroke();

        bCtx.strokeStyle = `rgb(${lumR},${lumR},${lumR})`;
        bCtx.beginPath();
        bCtx.moveTo(x + colW - 2, y + 3);
        bCtx.lineTo(x + colW * 0.5, y + rowH - 3);
        bCtx.stroke();

        // Dark stitch recess
        bCtx.fillStyle = '#383838';
        bCtx.fillRect(x + colW * 0.5 - 1, y + rowH - 4, 2, 4);

        // Roughness variation (high matte wool with soft crest highlight)
        rCtx.fillStyle = ((x / colW) % 2 === 0) ? '#dadada' : '#efefef';
        rCtx.fillRect(x, y, colW, rowH);
      }
    }
  } else if (pattern === 'wovenLinen') {
    // Crisp criss-cross woven canvas/linen fibers
    for (let y = 0; y < size; y += 6) {
      const alt = (y / 6) % 2 === 0;
      for (let x = 0; x < size; x += 6) {
        const jitter = ((x * 31 + y * 17) % 18) - 9;
        const v = (alt ? 156 : 108) + jitter;
        bCtx.fillStyle = `rgb(${v},${v},${v})`;
        bCtx.fillRect(x, y, 5, 5);
        const rv = 212 + (jitter % 16);
        rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rCtx.fillRect(x, y, 6, 6);
      }
    }
  } else if (pattern === 'royalVelvet') {
    // Soft plush micro-grain velvet with subtle directional nap
    bCtx.fillStyle = '#787878';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#cfcfcf';
    rCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 6000; i++) {
      const x = (i * 97 + (i % 13) * 19) % size;
      const y = (i * 53 + (i % 7) * 37) % size;
      const v = 104 + ((i * 29) % 52);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.fillRect(x, y, 3, 2);
      const rv = 180 + ((i * 41) % 62);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 4, 3);
    }
  } else {
    // Matte vinyl skin with micro-grain preventing mirror plastic sheen
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#a8a8a8';
    rCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2400; i++) {
      const x = (i * 73) % size;
      const y = (i * 131) % size;
      const v = 122 + (i % 12);
      bCtx.fillStyle = `rgb(${v},${v},${v})`;
      bCtx.fillRect(x, y, 2, 2);
      const rv = 152 + (i % 24);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 3, 3);
    }
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);

  return {
    bumpMap,
    roughnessMap,
    dispose: () => {
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Generates brushed gold micro-streak bump map for royal crowns, brooches, and lapels.
 */
export function createBrushedGoldBump(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    const v = 100 + ((y * 37) % 58);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * Injects dual-tone Cinema-3D Fresnel rim lighting into any MeshStandardMaterial:
 * - Cool electric rim lift (`rimColor`, e.g. #5bc0ff)
 * - Subtle warm amber key wrap (`#ff8f1f`)
 * Safe for both ANGLE/WebGL2 and SwiftShader.
 */
export function applyFresnelRim(
  material: THREE.MeshStandardMaterial,
  rimColorHex: string,
  rimStrength: number,
  warmBounceStrength: number,
  cacheKey: string,
): THREE.MeshStandardMaterial {
  const rimCol = new THREE.Color(rimColorHex);
  const warmCol = new THREE.Color('#ff8f1f');
  material.customProgramCacheKey = () => `aura_fresnel_${cacheKey}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = {value: rimCol};
    shader.uniforms.uWarmColor = {value: warmCol};
    shader.uniforms.uRimStrength = {value: rimStrength};
    shader.uniforms.uWarmStrength = {value: warmBounceStrength};

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uRimColor;
        uniform vec3 uWarmColor;
        uniform float uRimStrength;
        uniform float uWarmStrength;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `{
          vec3 auraN = normalize(normal);
          vec3 auraV = normalize(vViewPosition);
          float auraFres = pow(1.0 - clamp(abs(dot(auraN, auraV)), 0.0, 1.0), 2.8);
          float auraLeft = smoothstep(-0.2, 0.75, -auraN.x) * 0.75 + 0.25;
          float auraRight = smoothstep(-0.2, 0.75, auraN.x) * 0.8 + 0.2;
          gl_FragColor.rgb += uRimColor * auraFres * uRimStrength * auraLeft;
          gl_FragColor.rgb += uWarmColor * auraFres * uWarmStrength * auraRight;
        }
        #include <dithering_fragment>`,
      );
  };
  return material;
}
