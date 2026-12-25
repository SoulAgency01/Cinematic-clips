import * as THREE from 'three';

/**
 * Shared GLSL ES 3.00-safe procedural noise & fbm library.
 * Strictly guards against negative pow() bases and division by zero for ANGLE / SwiftShader safety.
 */
export const AURA_NOISE_GLSL = /* glsl */ `
float auraHash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 auraHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float auraHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float auraValueNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = auraHash21(i);
  float b = auraHash21(i + vec2(1.0, 0.0));
  float c = auraHash21(i + vec2(0.0, 1.0));
  float d = auraHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float auraValueNoise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = auraHash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = auraHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = auraHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = auraHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = auraHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = auraHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = auraHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = auraHash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  float nxy0 = mix(nx00, nx10, u.y);
  float nxy1 = mix(nx01, nx11, u.y);
  return mix(nxy0, nxy1, u.z);
}

float auraFbm2D(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    value += amp * auraValueNoise2D(p);
    p = rot * p * 2.04 + vec2(17.1, 31.7);
    amp *= 0.5;
  }
  return value;
}

float auraFbm3D(vec3 p) {
  // Fast triplanar-lite 2D+Y blend (~4x faster HLSL compile on Intel UHD ANGLE)
  return auraFbm2D(p.xz + vec2(p.y * 0.73, -p.y * 0.41)) * 0.65
       + auraValueNoise2D(vec2(p.x + p.z, p.y * 1.4)) * 0.35;
}
`;

export interface WeatheringPatchConfig {
  cacheKey: string;
  /** World height (units) over which capillary moisture grime fades out. */
  grimeHeight: number;
  /** 0..1 darkening strength at ground contact (y = 0). */
  grimeStrength: number;
  /** Subtle tint applied inside damp masonry base / moss line. */
  grimeTintHex?: string;
  /** 0..1 world-space fbm albedo micro-weathering contrast. */
  weatheringStrength?: number;
  /** World-space scale for weathering fbm noise. */
  weatheringScale?: number;
  /** 0..1 vertical rain-streak darkening strength. */
  streakStrength?: number;
  /** Optional roughness modulation amplitude from weathering fbm. */
  roughnessVar?: number;
  /** Enable vertex wind displacement pinned at top edge (1.0 - uv.y). */
  wind?: boolean;
  /** Initial deterministic wind clock time (seconds). */
  windTime?: number;
  /** Wind displacement amplitude. */
  windStrength?: number;
}

export interface WeatheringUniformHandles {
  uGrimeHeight: {value: number};
  uGrimeStrength: {value: number};
  uGrimeTint: {value: THREE.Color};
  uWeatherStrength: {value: number};
  uWeatherScale: {value: number};
  uStreakStrength: {value: number};
  uRoughnessVar: {value: number};
  uWindTime: {value: number};
  uWindStrength: {value: number};
}

/**
 * Patches a MeshStandardMaterial via onBeforeCompile with:
 * - World-space fbm micro-weathering & vertical rain streaking
 * - Ground-contact capillary grime darkening + damp roughness drop near y = 0
 * - Optional top-edge pinned WindShader vertex displacement for hanging banners
 *
 * Stores shared uniform wrapper objects on material.userData so deterministic updates
 * (e.g. setMaterialWindTime) work both before and after shader compilation.
 */
export function applyWeatheringPatch(
  material: THREE.MeshStandardMaterial,
  config: WeatheringPatchConfig,
): THREE.MeshStandardMaterial {
  const handles: WeatheringUniformHandles = {
    uGrimeHeight: {value: Math.max(0.05, config.grimeHeight)},
    uGrimeStrength: {value: THREE.MathUtils.clamp(config.grimeStrength, 0, 0.92)},
    uGrimeTint: {value: new THREE.Color(config.grimeTintHex ?? '#16201a')},
    uWeatherStrength: {value: THREE.MathUtils.clamp(config.weatheringStrength ?? 0.22, 0, 0.65)},
    uWeatherScale: {value: config.weatheringScale ?? 0.55},
    uStreakStrength: {value: THREE.MathUtils.clamp(config.streakStrength ?? 0.16, 0, 0.55)},
    uRoughnessVar: {value: THREE.MathUtils.clamp(config.roughnessVar ?? 0.14, 0, 0.45)},
    uWindTime: {value: config.windTime ?? 0},
    uWindStrength: {value: config.windStrength ?? 0.14},
  };

  material.userData = {
    ...material.userData,
    auraWeathering: handles,
    uWindTime: handles.uWindTime,
    uWindStrength: handles.uWindStrength,
  };

  const windEnabled = Boolean(config.wind);
  material.customProgramCacheKey = () => `aura_weathering_${config.cacheKey}_${windEnabled ? 'wind' : 'static'}`;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGrimeHeight = handles.uGrimeHeight;
    shader.uniforms.uGrimeStrength = handles.uGrimeStrength;
    shader.uniforms.uGrimeTint = handles.uGrimeTint;
    shader.uniforms.uWeatherStrength = handles.uWeatherStrength;
    shader.uniforms.uWeatherScale = handles.uWeatherScale;
    shader.uniforms.uStreakStrength = handles.uStreakStrength;
    shader.uniforms.uRoughnessVar = handles.uRoughnessVar;
    shader.uniforms.uWindTime = handles.uWindTime;
    shader.uniforms.uWindStrength = handles.uWindStrength;

    // --- Vertex Shader ---
    let vertex = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uWindTime;
      uniform float uWindStrength;
      varying vec3 vAuraWorldPos;
      varying vec3 vAuraWorldNormal;
      varying float vAuraWindMask;`,
    );

    if (windEnabled) {
      vertex = vertex.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float auraPin = clamp(1.0 - uv.y, 0.0, 1.0);
        float auraPinW = pow(max(0.0, auraPin), 1.35);
        float auraGust = 0.72 + 0.28 * sin(uWindTime * 1.15 + position.x * 0.7);
        float auraPhase = uWindTime * 3.1 - auraPin * 4.4;
        float auraWaveZ = sin(auraPhase + position.x * 2.2) * 0.72
                        + sin(auraPhase * 1.73 - position.x * 3.4 + 1.3) * 0.28;
        float auraWaveX = sin(uWindTime * 2.15 - auraPin * 3.1 + 0.8) * 0.34;
        float auraLiftY = abs(auraWaveZ) * 0.06;
        transformed.z += auraWaveZ * uWindStrength * auraPinW * auraGust;
        transformed.x += auraWaveX * uWindStrength * auraPinW * auraGust;
        transformed.y += auraLiftY * uWindStrength * auraPinW;
        vAuraWindMask = auraPinW;`,
      );
    } else {
      vertex = vertex.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vAuraWindMask = 0.0;`,
      );
    }

    // Compute world position safely even when USE_ENVMAP/USE_SHADOWMAP are off,
    // and honor both BatchedMesh and InstancedMesh matrices.
    vertex = vertex.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vec4 auraWp = vec4( transformed, 1.0 );
      vec3 auraWn = objectNormal;
      #ifdef USE_BATCHING
        auraWp = batchingMatrix * auraWp;
        auraWn = mat3( batchingMatrix ) * auraWn;
      #endif
      #ifdef USE_INSTANCING
        auraWp = instanceMatrix * auraWp;
        auraWn = mat3( instanceMatrix ) * auraWn;
      #endif
      auraWp = modelMatrix * auraWp;
      vAuraWorldPos = auraWp.xyz;
      vAuraWorldNormal = normalize( mat3( modelMatrix ) * auraWn + vec3( 0.0, 0.0001, 0.0 ) );`,
    );

    // --- Fragment Shader ---
    let fragment = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      ${AURA_NOISE_GLSL}
      uniform float uGrimeHeight;
      uniform float uGrimeStrength;
      uniform vec3 uGrimeTint;
      uniform float uWeatherStrength;
      uniform float uWeatherScale;
      uniform float uStreakStrength;
      uniform float uRoughnessVar;
      varying vec3 vAuraWorldPos;
      varying vec3 vAuraWorldNormal;
      varying float vAuraWindMask;`,
    );

    fragment = fragment.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float auraWeatherN = 0.5;
      float auraCapillary = 0.0;
      {
        vec3 wp = vAuraWorldPos;
        vec3 wn = normalize(vAuraWorldNormal + vec3(0.0, 0.0001, 0.0));
        float upMask = clamp(wn.y * 0.5 + 0.5, 0.0, 1.0);

        // Multi-octave world-space micro-weathering patina
        float nMacro = auraFbm3D(wp * uWeatherScale);
        float nFine = auraFbm2D(wp.xz * (uWeatherScale * 2.8) + wp.y * 1.45);
        auraWeatherN = nMacro * 0.65 + nFine * 0.35;

        // Vertical rain streaking on walls & columns
        float streakCoord = wp.x * 1.7 + wp.z * 1.7;
        float streak = auraFbm2D(vec2(streakCoord * 1.35, wp.y * 0.28));
        float streakMask = smoothstep(0.46, 0.82, streak) * (1.0 - abs(wn.y)) * uStreakStrength;

        // Ground-contact capillary grime rising irregularly from damp cobbles (y = 0)
        float tideNoise = (auraFbm2D(wp.xz * 0.95 + vec2(4.1, -2.3)) - 0.5) * uGrimeHeight * 0.72;
        float hNorm = smoothstep(0.0, max(0.05, uGrimeHeight), max(0.0, wp.y + tideNoise));
        auraCapillary = (1.0 - hNorm) * uGrimeStrength;
        float mossBand = pow(max(0.0, 1.0 - hNorm), 2.2) * uGrimeStrength;

        // Apply world-space weathering modulation
        float patMod = mix(1.0 - uWeatherStrength, 1.0 + uWeatherStrength * 0.55, auraWeatherN);
        diffuseColor.rgb *= patMod;
        diffuseColor.rgb *= (1.0 - streakMask * 0.55);

        // Upward-facing ledges gather subtle cool twilight dust/dampness
        float dust = smoothstep(0.55, 0.95, upMask) * smoothstep(0.42, 0.85, nFine) * 0.14;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.18 + vec3(0.025, 0.035, 0.045), dust);

        // Capillary damp darkening & mineral/moss tint at floor seam
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.34 + uGrimeTint * 0.28, clamp(auraCapillary, 0.0, 0.88));
        diffuseColor.rgb = mix(diffuseColor.rgb, uGrimeTint * 0.52, clamp(mossBand * 0.36, 0.0, 0.42));

        // Subtle lower-hem edge darkening on waving banners for cloth depth
        if (vAuraWindMask > 0.001) {
          diffuseColor.rgb *= mix(1.0, 0.84, clamp(vAuraWindMask * 0.65, 0.0, 0.45));
        }
      }`,
    );

    fragment = fragment.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      {
        float rShift = (auraWeatherN - 0.5) * uRoughnessVar * 2.0;
        // Wet capillary zones at the wall-to-floor seam become noticeably glossier
        float wetGloss = clamp(auraCapillary * 0.52, 0.0, 0.46);
        roughnessFactor = clamp(roughnessFactor + rShift - wetGloss, 0.08, 0.98);
      }`,
    );

    shader.vertexShader = vertex;
    shader.fragmentShader = fragment;
  };

  material.needsUpdate = true;
  return material;
}

/**
 * Safely updates wind shader clock & strength on any weathering/banner material
 * without reallocating materials or triggering recompiles.
 */
export function setMaterialWindTime(
  material: THREE.Material | THREE.MeshStandardMaterial | null | undefined,
  time: number,
  strength?: number,
): void {
  if (!material || !material.userData) return;
  const uTime = material.userData.uWindTime as {value: number} | undefined;
  if (uTime) {
    uTime.value = time;
  }
  if (strength !== undefined) {
    const uStr = material.userData.uWindStrength as {value: number} | undefined;
    if (uStr) {
      uStr.value = strength;
    }
  }
}
