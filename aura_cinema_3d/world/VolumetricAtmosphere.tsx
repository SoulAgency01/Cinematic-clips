import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {
  BiomeDNA,
  HorizonSilhouetteType,
  WorldFrameState,
  createSeededRng,
  resolveQualityPreset,
} from './types';
import {MoodConfig} from './MoodRig';

// ---------------------------------------------------------------------------
// Volumetric God-Rays Shader (airy Fresnel-edge + vertical fade + dust noise)
// ---------------------------------------------------------------------------
const GOD_RAY_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    vec4 mvPos = viewMatrix * worldPosition;
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const GOD_RAY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uPhase;
  uniform float uDetail;
  uniform vec3 uColor;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    float viewLen = max(length(vViewPos), 0.001);
    vec3 v = vViewPos / viewLen;
    vec3 n = normalize(vNormalView);

    // Core-bright, silhouette-zero Fresnel falloff -> eliminates milky opaque cone edges!
    float ndotv = clamp(abs(dot(n, v)), 0.0, 1.0);
    float edgeSoft = pow(ndotv, 2.55);

    // Smooth top aperture fade-in and feathered bottom fade before reaching stone ground
    float topFade = smoothstep(1.0, 0.68, vUv.y);
    float bottomFade = smoothstep(0.0, 0.42, vUv.y);
    float vertAtten = topFade * bottomFade * (0.45 + 0.55 * vUv.y);

    // Soft longitudinal air-wisp shafts & shimmering dust striations
    float wisp1 = noise2(vec2(vUv.x * 9.0 + uPhase, vUv.y * 2.2 + uTime * 0.22));
    float wisp2 = noise2(vec2(vUv.x * (12.0 + uDetail * 0.65) - uPhase * 0.7, vUv.y * 3.8 - uTime * 0.16));
    float dust = mix(0.62, 1.0, wisp1 * 0.6 + wisp2 * 0.4);
    float striation = 0.68 + 0.32 * sin(vUv.x * 18.84955 + uPhase * 3.1 + wisp1 * 2.2);

    // Prevent harsh whiteout if camera flies inside a shaft
    float camFade = smoothstep(1.25, 4.8, viewLen);

    float alpha = clamp(edgeSoft * vertAtten * dust * striation * camFade * uOpacity, 0.0, 0.42);
    // Warm core scatter shifting subtly softer toward outer edges
    vec3 finalCol = uColor * (0.82 + 0.48 * pow(ndotv, 1.4));
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

// ---------------------------------------------------------------------------
// Height-Graded Mist Ribbon Shader (soft feathered fbm bands near y = 0.4..2.6)
// ---------------------------------------------------------------------------
const MIST_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const MIST_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSpeed;
  uniform float uSeed;
  uniform vec3 uFogColor;
  uniform vec3 uScatterColor;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise2(p);
      p = p * 2.03 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    float viewLen = max(length(vViewPos), 0.001);
    vec3 v = vViewPos / viewLen;
    vec3 n = normalize(vNormalView);

    // Seamless vertical gradient peaking softly near lower-middle and dissolving at top/bottom
    float lower = smoothstep(0.0, 0.30, vUv.y);
    float upper = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.65);
    float heightMask = lower * upper * 2.25;

    // Periodic wrapping along cylinder circumference (sin/cos prevents UV seam!)
    float ang = vUv.x * 6.2831853;
    vec2 warp = vec2(cos(ang) * 2.6 + uTime * uSpeed, sin(ang) * 2.6 - uTime * uSpeed * 0.65);
    float billow = fbm(warp + vec2(uSeed, vUv.y * 2.4));
    float density = smoothstep(0.24, 0.84, billow);

    float viewSoft = 0.35 + 0.65 * clamp(abs(dot(n, v)), 0.0, 1.0);
    float alpha = clamp(heightMask * density * viewSoft * uOpacity, 0.0, 0.52);

    // Upper edges pick up a whisper of sky/horizon scattering
    vec3 col = mix(uFogColor, uScatterColor, smoothstep(0.25, 0.85, vUv.y) * 0.42);
    gl_FragColor = vec4(col, alpha);
  }
`;

// ---------------------------------------------------------------------------
// Ground Mist Annulus Shader (leaves center combat ring puddles crystal clear!)
// ---------------------------------------------------------------------------
const GROUND_MIST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const GROUND_MIST_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  uniform float uInnerNorm;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 19.19);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float innerFade = smoothstep(uInnerNorm, uInnerNorm + 0.28, r);
    float outerFade = smoothstep(1.0, 0.72, r);
    float drift = noise2(p * 4.2 + vec2(uTime * 0.06, -uTime * 0.04));
    float drift2 = noise2(p * 7.8 - vec2(uTime * 0.04, uTime * 0.05));
    float mask = innerFade * outerFade * (0.45 + 0.55 * (drift * 0.65 + drift2 * 0.35));
    gl_FragColor = vec4(uColor, clamp(mask * uOpacity, 0.0, 0.42));
  }
`;

// ---------------------------------------------------------------------------
// Procedural 360° Horizon Silhouette Canvas Textures
// ---------------------------------------------------------------------------
function makeHorizonSilhouetteTexture(
  type: HorizonSilhouetteType,
  layerIndex: number,
  seed: number,
): THREE.CanvasTexture {
  const width = 1024;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, width, height);

  const rng = createSeededRng(seed + layerIndex * 997 + 41);
  // Subtle height amplification for deeper layers so skylines stack cleanly in parallax
  const layerScale = 0.68 + layerIndex * 0.19;
  const baseLine = height - 8;
  const seamY = Math.max(24, baseLine - 52 * layerScale);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, seamY);

  if (type === 'gothic_rooftops') {
    let x = 0;
    while (x < width) {
      const w = 26 + rng() * 52;
      const bodyH = (56 + rng() * 74) * layerScale;
      const roofH = (26 + rng() * 48) * layerScale;
      const topY = baseLine - bodyH;
      const roll = rng();

      if (roll < 0.18) {
        // Tall gothic bell tower & spire
        const spireH = (58 + rng() * 55) * layerScale;
        ctx.lineTo(x, topY - 12);
        ctx.lineTo(x + w * 0.18, topY - 12);
        ctx.lineTo(x + w * 0.5, Math.max(8, topY - spireH));
        ctx.lineTo(x + w * 0.82, topY - 12);
        ctx.lineTo(x + w, topY - 12);
      } else if (roll < 0.68) {
        // Steep pitched medieval gable roof with occasional chimney
        ctx.lineTo(x, topY);
        ctx.lineTo(x + w * 0.5, Math.max(12, topY - roofH));
        if (rng() > 0.45) {
          const cx = x + w * 0.72;
          ctx.lineTo(cx, topY - roofH * 0.55);
          ctx.lineTo(cx, topY - roofH * 0.82);
          ctx.lineTo(cx + 6, topY - roofH * 0.82);
          ctx.lineTo(cx + 6, topY - roofH * 0.4);
        }
        ctx.lineTo(x + w, topY);
      } else {
        // Stepped parapet / guildhall roof
        ctx.lineTo(x, topY);
        ctx.lineTo(x + w * 0.25, topY - roofH * 0.35);
        ctx.lineTo(x + w * 0.75, topY - roofH * 0.35);
        ctx.lineTo(x + w, topY);
      }
      x += w - 4;
    }
  } else if (type === 'academy_spires') {
    let x = 0;
    while (x < width) {
      const w = 22 + rng() * 44;
      const bodyH = (68 + rng() * 78) * layerScale;
      const topY = baseLine - bodyH;
      const roll = rng();

      if (roll < 0.36) {
        // Needle academy spire with side pinnacles
        const spireH = (68 + rng() * 62) * layerScale;
        ctx.lineTo(x, topY);
        ctx.lineTo(x + w * 0.14, topY - spireH * 0.45);
        ctx.lineTo(x + w * 0.24, topY - 4);
        ctx.lineTo(x + w * 0.5, Math.max(6, topY - spireH));
        ctx.lineTo(x + w * 0.76, topY - 4);
        ctx.lineTo(x + w * 0.86, topY - spireH * 0.42);
        ctx.lineTo(x + w, topY);
      } else if (roll < 0.72) {
        // Domed observatory turret
        const r = w * 0.46;
        ctx.lineTo(x, topY);
        ctx.arc(x + w * 0.5, topY, r, Math.PI, 0, false);
        ctx.lineTo(x + w, topY);
      } else {
        // Collegiate hall & connecting buttress ridge
        ctx.lineTo(x, topY + 12);
        ctx.lineTo(x + w * 0.2, topY - 12);
        ctx.lineTo(x + w * 0.8, topY - 12);
        ctx.lineTo(x + w, topY + 12);
      }
      x += w - 3;
    }
  } else if (type === 'stadium_tiers') {
    // Sweeping colossal stepped arena bowl with tall banner-crowned obelisk pylons
    const stepCount = 32;
    for (let i = 0; i <= stepCount; i++) {
      const t = i / stepCount;
      const x = t * width;
      const archWave = Math.sin(t * Math.PI * 6 + layerIndex * 0.9) * 14 * layerScale;
      const tierH = (92 + archWave) * layerScale;
      if (i % 4 === 0) {
        // Monumental arena pylon obelisk
        const pylonH = tierH + (46 + rng() * 28) * layerScale;
        ctx.lineTo(x - 10, baseLine - tierH);
        ctx.lineTo(x - 7, Math.max(10, baseLine - pylonH));
        ctx.lineTo(x, Math.max(6, baseLine - pylonH - 18));
        ctx.lineTo(x + 7, Math.max(10, baseLine - pylonH));
        ctx.lineTo(x + 10, baseLine - tierH);
      } else {
        ctx.lineTo(x, baseLine - tierH);
      }
    }
  } else if (type === 'jagged_peaks') {
    // Sharp volcanic/obsidian mountain crags with asymmetric ridge spurs
    const segments = 26 + layerIndex * 4;
    const step = width / segments;
    for (let i = 0; i <= segments; i++) {
      const x = i * step;
      const isPeak = i % 2 === 0;
      const peakH = isPeak
        ? (96 + rng() * 96) * layerScale
        : (38 + rng() * 44) * layerScale;
      const cragJitter = (rng() - 0.5) * step * 0.35;
      ctx.lineTo(Math.max(0, Math.min(width, x + cragJitter)), Math.max(8, baseLine - peakH));
    }
  } else {
    // forest_canopy: dense gnarled tree crowns & layered pine silhouettes
    let x = 0;
    while (x < width) {
      const w = 18 + rng() * 34;
      const h = (72 + rng() * 88) * layerScale;
      const isPine = rng() < 0.42;
      if (isPine) {
        const cx = x + w * 0.5;
        ctx.lineTo(x, baseLine - 22);
        ctx.lineTo(cx - w * 0.35, baseLine - h * 0.45);
        ctx.lineTo(cx - w * 0.22, baseLine - h * 0.68);
        ctx.lineTo(cx, Math.max(8, baseLine - h));
        ctx.lineTo(cx + w * 0.22, baseLine - h * 0.68);
        ctx.lineTo(cx + w * 0.35, baseLine - h * 0.45);
        ctx.lineTo(x + w, baseLine - 22);
      } else {
        const crownY = baseLine - h * 0.72;
        ctx.lineTo(x, crownY + 18);
        ctx.quadraticCurveTo(x + w * 0.28, crownY - 22 * layerScale, x + w * 0.52, crownY - 14 * layerScale);
        ctx.quadraticCurveTo(x + w * 0.82, crownY - 24 * layerScale, x + w, crownY + 16);
      }
      x += w * 0.82;
    }
  }

  ctx.lineTo(width, seamY);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  // Solid lower ground-contact skirt prevents any seam or floating edge at low pitch
  ctx.fillRect(0, baseLine - 28 * layerScale, width, height - (baseLine - 28 * layerScale));

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface GodRayInstanceSpec {
  pos: [number, number, number];
  rotZ: number;
  rotY: number;
  topRadius: number;
  bottomRadius: number;
  height: number;
  phase: number;
  opacityWeight: number;
}

interface MistRibbonSpec {
  radius: number;
  height: number;
  yCenter: number;
  speed: number;
  seed: number;
  opacityWeight: number;
}

/**
 * Airy, theatrical Arcane/Fortiche volumetric atmosphere:
 * 1. Fresnel-edged additive diagonal god-rays (ZERO milky opaque cones!)
 * 2. Height-graded feathered mist ribbons + outer ground mist annulus
 * 3. Multi-depth 360° parallax horizon silhouette rings
 */
export const VolumetricAtmosphere: React.FC<{
  dna: BiomeDNA;
  frameState: WorldFrameState;
  mood: MoodConfig;
}> = ({dna, frameState, mood}) => {
  const quality = resolveQualityPreset(frameState.quality);
  const fogSil = Math.max(0, Math.min(1, frameState.fogSilhouetteIntensity));
  const lightning = Math.max(0, Math.min(1, frameState.lightningFlash));
  const subBass = Math.max(0, Math.min(1, frameState.subBass));
  const isOverridden = frameState.moodOverride !== undefined && frameState.moodOverride !== dna.mood;

  // -------------------- 1. God-Ray Specs & Shared Materials --------------------
  const godRaySpecs = useMemo<GodRayInstanceSpec[]>(() => {
    const gr = dna.atmosphere.godRays;
    if (!gr.enabled || gr.count <= 0) return [];
    const rng = createSeededRng(dna.seed + 307);
    const count = Math.max(1, Math.min(10, Math.round(gr.count)));
    const baseTilt = ((gr.angleDeg ?? 24) * Math.PI) / 180;

    return Array.from({length: count}, (_, i) => {
      const u = count === 1 ? 0.5 : i / (count - 1);
      const arcAngle = -Math.PI * 0.85 + u * (Math.PI * 0.7) + (rng() - 0.5) * 0.22;
      const dist = 5.4 + rng() * 6.4;
      const height = 13.5 + rng() * 4.5;
      const topR = 0.52 + rng() * 0.42;
      const botR = topR * (2.5 + rng() * 1.15);
      return {
        pos: [Math.cos(arcAngle) * dist, height * 0.42, Math.sin(arcAngle) * dist - 1.5],
        rotZ: baseTilt + (rng() - 0.5) * 0.14,
        rotY: (rng() - 0.5) * 0.6,
        topRadius: topR,
        bottomRadius: botR,
        height,
        phase: rng() * 10.0,
        opacityWeight: 0.72 + rng() * 0.45,
      };
    });
  }, [dna.seed, dna.atmosphere.godRays.enabled, dna.atmosphere.godRays.count, dna.atmosphere.godRays.angleDeg]);

  const godRayGeos = useMemo(() => {
    return godRaySpecs.map(
      (s) => new THREE.CylinderGeometry(s.topRadius, s.bottomRadius, s.height, 20, 1, true),
    );
  }, [godRaySpecs]);

  const godRayMats = useMemo(() => {
    return godRaySpecs.map(
      (s) =>
        new THREE.ShaderMaterial({
          vertexShader: GOD_RAY_VERT,
          fragmentShader: GOD_RAY_FRAG,
          uniforms: {
            uTime: {value: 0},
            uOpacity: {value: 0.12},
            uPhase: {value: s.phase},
            uDetail: {value: 12},
            uColor: {value: new THREE.Color('#ffdca8')},
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          fog: false,
        }),
    );
  }, [godRaySpecs]);

  useEffect(() => {
    return () => {
      godRayGeos.forEach((g) => g.dispose());
      godRayMats.forEach((m) => m.dispose());
    };
  }, [godRayGeos, godRayMats]);

  // Update god-ray uniforms deterministically
  const rayColor = useMemo(() => {
    const dnaCol = new THREE.Color(dna.atmosphere.godRays.colorHex);
    const moodCol = new THREE.Color(mood.bloomColor);
    const keyCol = new THREE.Color(mood.keyColor);
    moodCol.lerp(keyCol, 0.35);
    return dnaCol.lerp(moodCol, isOverridden ? 0.72 : 0.28);
  }, [dna.atmosphere.godRays.colorHex, mood.bloomColor, mood.keyColor, isOverridden]);

  const rayBaseOpacity =
    dna.atmosphere.godRays.intensity *
    0.16 *
    (1 - fogSil * 0.68) *
    (1 + lightning * 0.45 + subBass * 0.16);

  godRayMats.forEach((mat, i) => {
    mat.uniforms.uTime.value = frameState.time;
    mat.uniforms.uDetail.value = quality.godRaySamples;
    mat.uniforms.uColor.value.copy(rayColor);
    mat.uniforms.uOpacity.value = Math.min(0.28, rayBaseOpacity * (godRaySpecs[i]?.opacityWeight ?? 1));
  });

  // -------------------- 2. Height-Graded Mist Ribbons & Ground Veil --------------------
  const mistSpecs = useMemo<MistRibbonSpec[]>(
    () => [
      {radius: 8.6, height: 2.35, yCenter: 1.18, speed: 0.085, seed: dna.seed * 0.17 + 1.3, opacityWeight: 0.85},
      {radius: 12.8, height: 2.85, yCenter: 1.48, speed: -0.055, seed: dna.seed * 0.17 + 4.7, opacityWeight: 1.0},
      {radius: 18.2, height: 3.4, yCenter: 1.75, speed: 0.04, seed: dna.seed * 0.17 + 8.9, opacityWeight: 1.18},
    ],
    [dna.seed],
  );

  const mistGeos = useMemo(() => {
    return mistSpecs.map((s) => new THREE.CylinderGeometry(s.radius, s.radius, s.height, 40, 1, true));
  }, [mistSpecs]);

  const mistMats = useMemo(() => {
    return mistSpecs.map(
      (s) =>
        new THREE.ShaderMaterial({
          vertexShader: MIST_VERT,
          fragmentShader: MIST_FRAG,
          uniforms: {
            uTime: {value: 0},
            uOpacity: {value: 0.16},
            uSpeed: {value: s.speed},
            uSeed: {value: s.seed},
            uFogColor: {value: new THREE.Color('#131b3a')},
            uScatterColor: {value: new THREE.Color('#233863')},
          },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
        }),
    );
  }, [mistSpecs]);

  const groundMistGeo = useMemo(() => new THREE.PlaneGeometry(44, 44, 1, 1), []);
  const groundMistMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: GROUND_MIST_VERT,
        fragmentShader: GROUND_MIST_FRAG,
        uniforms: {
          uTime: {value: 0},
          uOpacity: {value: 0.22},
          uColor: {value: new THREE.Color('#131b3a')},
          uInnerNorm: {value: 0.26},
        },
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      mistGeos.forEach((g) => g.dispose());
      mistMats.forEach((m) => m.dispose());
      groundMistGeo.dispose();
      groundMistMat.dispose();
    };
  }, [mistGeos, mistMats, groundMistGeo, groundMistMat]);

  const isFoggyMood = mood.mood === 'fog_silhouette' || mood.mood === 'moonlit_mist';
  const moodMistFactor = isFoggyMood ? 1.55 : mood.mood === 'golden_dusk' ? 0.72 : 1.0;
  const mistBaseOpacity = Math.min(
    0.42,
    (0.11 + dna.atmosphere.fogDensity * 1.45) * moodMistFactor * (1 + fogSil * 0.65) +
      lightning * 0.05,
  );
  const mistFogColor = useMemo(() => new THREE.Color(mood.fogColor), [mood.fogColor]);
  const mistScatterColor = useMemo(() => {
    const sc = new THREE.Color(mood.skyHorizon);
    sc.lerp(new THREE.Color(mood.bloomColor), 0.22);
    return sc;
  }, [mood.skyHorizon, mood.bloomColor]);

  mistMats.forEach((mat, i) => {
    mat.uniforms.uTime.value = frameState.time;
    mat.uniforms.uOpacity.value = Math.min(0.46, mistBaseOpacity * (mistSpecs[i]?.opacityWeight ?? 1));
    mat.uniforms.uFogColor.value.copy(mistFogColor);
    mat.uniforms.uScatterColor.value.copy(mistScatterColor);
  });

  groundMistMat.uniforms.uTime.value = frameState.time;
  groundMistMat.uniforms.uOpacity.value = Math.min(0.4, mistBaseOpacity * 0.95);
  groundMistMat.uniforms.uColor.value.copy(mistFogColor);
  groundMistMat.uniforms.uInnerNorm.value = Math.min(
    0.48,
    Math.max(0.16, (dna.combatClearRadius + 0.8) / 22.0),
  );

  // -------------------- 3. Layered Parallax Horizon Silhouette Ring --------------------
  const horizonLayerCount = Math.max(2, Math.min(4, Math.round(dna.horizon.layers || 3)));

  const horizonResources = useMemo(() => {
    return Array.from({length: horizonLayerCount}, (_, i) => {
      const t = horizonLayerCount > 1 ? i / (horizonLayerCount - 1) : 0;
      const radius = 24 + t * 10; // spans radius 24..34
      const height = 10.5 + t * 5.0;
      const tex = makeHorizonSilhouetteTexture(dna.horizon.silhouetteType, i, dna.seed);
      const geo = new THREE.CylinderGeometry(radius, radius, height, 48, 1, true);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.94 - t * 0.22,
        depthWrite: false,
        side: THREE.BackSide,
        fog: false,
      });
      return {radius, height, tex, geo, mat, t, rotY: i * 1.13};
    });
  }, [horizonLayerCount, dna.horizon.silhouetteType, dna.seed]);

  useEffect(() => {
    return () => {
      horizonResources.forEach((l) => {
        l.tex.dispose();
        l.geo.dispose();
        l.mat.dispose();
      });
    };
  }, [horizonResources]);

  // Progressive aerial perspective tinting harmonized with mood + dna.horizon.hazeHex
  horizonResources.forEach((layer) => {
    const deepDark = new THREE.Color('#050814');
    const dnaHaze = new THREE.Color(dna.horizon.hazeHex);
    const moodHaze = new THREE.Color(mood.fogColor).lerp(new THREE.Color(mood.skyHorizon), 0.35);
    const targetHaze = dnaHaze.lerp(moodHaze, isOverridden ? 0.78 : 0.45);
    const layerColor = deepDark.lerp(targetHaze, 0.38 + layer.t * 0.48 + fogSil * 0.14);
    layer.mat.color.copy(layerColor);
    layer.mat.opacity = Math.max(0.42, 0.95 - layer.t * 0.24 - fogSil * 0.08);
  });

  const hideFlatRings = Boolean(dna.premiumWorld?.disableFlatHorizonRings);
  const hideOuterGroundMist = Boolean(dna.premiumWorld?.enabled);

  return (
    <group name="volumetric_atmosphere">
      {/* Multi-depth 360° parallax horizon silhouette rings (disabled when real 3D peaks shine) */}
      {!hideFlatRings &&
        horizonResources.map((layer, i) => (
          <mesh
            key={`horizon-${i}`}
            geometry={layer.geo}
            material={layer.mat}
            position={[0, layer.height * 0.5 - 1.6, 0]}
            rotation={[0, layer.rotY, 0]}
            renderOrder={-30 + i}
          />
        ))}

      {/* Height-graded ground-hugging mist ribbons (y = 0.4..2.6 range) */}
      {!hideOuterGroundMist &&
        mistSpecs.map((spec, i) => (
          <mesh
            key={`mist-${i}`}
            geometry={mistGeos[i]}
            material={mistMats[i]}
            position={[0, spec.yCenter, 0]}
            renderOrder={1 + i}
          />
        ))}

      {/* Outer ground mist annulus keeping combat center puddles clear */}
      {!hideOuterGroundMist && (
        <mesh
          geometry={groundMistGeo}
          material={groundMistMat}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.42, 0]}
          renderOrder={1}
        />
      )}

      {/* Airy Fresnel-faded diagonal volumetric god-rays */}
      {dna.atmosphere.godRays.enabled &&
        godRaySpecs.map((spec, i) => (
          <mesh
            key={`godray-${i}`}
            geometry={godRayGeos[i]}
            material={godRayMats[i]}
            position={spec.pos}
            rotation={[0, spec.rotY, spec.rotZ]}
            renderOrder={4}
          />
        ))}
    </group>
  );
};
