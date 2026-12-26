import * as THREE from 'three';
import {CelStyleProfile} from '../types';

export interface AnimeCelPatchOptions {
  gradientMap: THREE.DataTexture;
  rimColorHex: string;
  rimStrength: number;
  shadowTintHex?: string;
  steps?: number;
  isSkin?: boolean;
  cacheKey: string;
}

export interface AnimeCelUniformHandles {
  uCelGradientMap: {value: THREE.DataTexture};
  uCelRimColor: {value: THREE.Color};
  uCelWarmRimColor: {value: THREE.Color};
  uCelShadowTint: {value: THREE.Color};
  uCelRimStrength: {value: number};
  uCelIsSkin: {value: number};
  uCelShadowFloorLift: {value: number};
  uCelEnabled: {value: number};
}

export type SkinPredicate = (
  mesh: THREE.Mesh,
  material: THREE.MeshStandardMaterial,
) => boolean;

const DEFAULT_SHADOW_TINT_CLOTH = '#1c264f';
const DEFAULT_SHADOW_TINT_SKIN = '#6b455a';
const DEFAULT_WARM_RIM_HEX = '#ff9d42';

/**
 * Generates a crisp quantized 1D DataTexture ramp (default 3 bands)
 * with NearestFilter and mipmaps disabled for stepped anime cel terminators.
 */
export function createToonGradientTexture(steps = 3): THREE.DataTexture {
  const bandCount = Math.max(2, Math.min(8, Math.round(Number.isFinite(steps) ? steps : 3)));
  const data = new Uint8Array(bandCount * 4);

  for (let i = 0; i < bandCount; i++) {
    let lum = 255;
    if (bandCount === 3) {
      // Crisp 3-band anime terminator: deep shadow step, midtone step, full lit highlight
      lum = i === 0 ? 54 : i === 1 ? 158 : 255;
    } else if (bandCount === 2) {
      lum = i === 0 ? 64 : 255;
    } else {
      const t = i / (bandCount - 1);
      lum = Math.round(54 + t * 201);
    }
    const base = i * 4;
    data[base + 0] = lum;
    data[base + 1] = lum;
    data[base + 2] = lum;
    data[base + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, bandCount, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Updates live uniform values on an already-patched anime cel material
 * without triggering WebGL2 shader recompiles.
 */
export function updateAnimeCelUniforms(
  material: THREE.MeshStandardMaterial,
  updates: {
    gradientMap?: THREE.DataTexture;
    rimColorHex?: string;
    rimStrength?: number;
    shadowTintHex?: string;
    shadowFloorLift?: number;
    enabled?: boolean;
  },
): void {
  const handles = material.userData.__celUniforms as AnimeCelUniformHandles | undefined;
  if (!handles) return;

  if (updates.gradientMap !== undefined) {
    handles.uCelGradientMap.value = updates.gradientMap;
  }
  if (updates.rimColorHex !== undefined) {
    handles.uCelRimColor.value.set(updates.rimColorHex);
  }
  if (updates.rimStrength !== undefined && Number.isFinite(updates.rimStrength)) {
    handles.uCelRimStrength.value = Math.max(0, updates.rimStrength);
  }
  if (updates.shadowTintHex !== undefined) {
    handles.uCelShadowTint.value.set(updates.shadowTintHex);
  }
  if (updates.shadowFloorLift !== undefined && Number.isFinite(updates.shadowFloorLift)) {
    handles.uCelShadowFloorLift.value = Math.max(0, Math.min(1, updates.shadowFloorLift));
  }
  if (updates.enabled !== undefined) {
    handles.uCelEnabled.value = updates.enabled ? 1.0 : 0.0;
  }
}

/**
 * Patches a MeshStandardMaterial via onBeforeCompile (cleanly replacing any Wave 2
 * applyFresnelRim hook via customProgramCacheKey) for 3-band anime cel shadow terminators,
 * cool twilight shadow tinting, anti-washout soft-knee clamping, and sharp Fresnel rim.
 */
export function applyAnimeCelPatch(
  material: THREE.MeshStandardMaterial,
  opts: AnimeCelPatchOptions,
): THREE.MeshStandardMaterial {
  const steps = Math.max(2, Math.min(8, Math.round(opts.steps ?? 3)));
  const isSkin = Boolean(opts.isSkin);
  const shadowTintHex =
    opts.shadowTintHex ?? (isSkin ? DEFAULT_SHADOW_TINT_SKIN : DEFAULT_SHADOW_TINT_CLOTH);
  const programKey = `aura_anime_cel_v3_${opts.cacheKey}_${isSkin ? 'skin' : 'std'}_s${steps}`;

  const existingHandles = material.userData.__celUniforms as AnimeCelUniformHandles | undefined;
  if (
    material.userData.__celPatched === true &&
    material.userData.__celProgramKey === programKey &&
    existingHandles
  ) {
    updateAnimeCelUniforms(material, {
      gradientMap: opts.gradientMap,
      rimColorHex: opts.rimColorHex,
      rimStrength: opts.rimStrength,
      shadowTintHex,
      enabled: true,
    });
    return material;
  }

  const handles: AnimeCelUniformHandles = {
    uCelGradientMap: {value: opts.gradientMap},
    uCelRimColor: {value: new THREE.Color(opts.rimColorHex)},
    uCelWarmRimColor: {value: new THREE.Color(DEFAULT_WARM_RIM_HEX)},
    uCelShadowTint: {value: new THREE.Color(shadowTintHex)},
    uCelRimStrength: {value: Math.max(0, opts.rimStrength)},
    uCelIsSkin: {value: isSkin ? 1.0 : 0.0},
    uCelShadowFloorLift: {value: 0.0},
    uCelEnabled: {value: 1.0},
  };

  material.userData.__celUniforms = handles;
  material.userData.__celPatched = true;
  material.userData.__celProgramKey = programKey;
  material.userData.__celIsSkin = isSkin;
  material.userData.__celBaseRimHex = opts.rimColorHex;
  material.userData.__celBaseRimStrength = Math.max(0, opts.rimStrength);

  // Cleanly supersedes Wave 2 applyFresnelRim cache key & onBeforeCompile hook
  material.customProgramCacheKey = () => programKey;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCelGradientMap = handles.uCelGradientMap;
    shader.uniforms.uCelRimColor = handles.uCelRimColor;
    shader.uniforms.uCelWarmRimColor = handles.uCelWarmRimColor;
    shader.uniforms.uCelShadowTint = handles.uCelShadowTint;
    shader.uniforms.uCelRimStrength = handles.uCelRimStrength;
    shader.uniforms.uCelIsSkin = handles.uCelIsSkin;
    shader.uniforms.uCelShadowFloorLift = handles.uCelShadowFloorLift;
    shader.uniforms.uCelEnabled = handles.uCelEnabled;

    let frag = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform sampler2D uCelGradientMap;
      uniform vec3 uCelRimColor;
      uniform vec3 uCelWarmRimColor;
      uniform vec3 uCelShadowTint;
      uniform float uCelRimStrength;
      uniform float uCelIsSkin;
      uniform float uCelShadowFloorLift;
      uniform float uCelEnabled;

      vec3 celSafeNormalize(vec3 v) {
        float lenSq = dot(v, v);
        vec3 outDir = vec3(0.0, 0.0, 1.0);
        if (lenSq > 0.000001) {
          outDir = v * inversesqrt(lenSq);
        }
        return outDir;
      }`,
    );

    frag = frag.replace(
      '#include <lights_physical_pars_fragment>',
      `#include <lights_physical_pars_fragment>

      void RE_Direct_AnimeCel(
        const in IncidentLight directLight,
        const in vec3 geometryPosition,
        const in vec3 geometryNormal,
        const in vec3 geometryViewDir,
        const in vec3 geometryClearcoatNormal,
        const in PhysicalMaterial material,
        inout ReflectedLight reflectedLight
      ) {
        if (uCelEnabled < 0.5) {
          RE_Direct_Physical(
            directLight,
            geometryPosition,
            geometryNormal,
            geometryViewDir,
            geometryClearcoatNormal,
            material,
            reflectedLight
          );
        } else {
          float rawDot = dot(geometryNormal, directLight.direction);
          float wrapOffset = uCelIsSkin > 0.5 ? 0.16 : 0.05;
          float litHalf = clamp((rawDot + wrapOffset) / (1.0 + wrapOffset), 0.0, 1.0);
          float litMask = smoothstep(-wrapOffset - 0.08, -wrapOffset + 0.05, rawDot);
          float gradU = clamp(litHalf * 0.92 + 0.04, 0.01, 0.99);
          float band = texture2D(uCelGradientMap, vec2(gradU, 0.5)).r;
          float celFactor = band * litMask;

          vec3 celIrradiance = celFactor * directLight.color;
          reflectedLight.directDiffuse += celIrradiance * BRDF_Lambert(material.diffuseColor);

          vec3 halfDir = celSafeNormalize(directLight.direction + geometryViewDir);
          float dotNH = clamp(dot(geometryNormal, halfDir), 0.0, 1.0);
          float dotNV = clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0);
          float specExpo = mix(72.0, 14.0, clamp(material.roughness, 0.0, 1.0));
          float rawSpec = pow(max(0.0001, dotNH), specExpo);
          float stepSpec = smoothstep(0.46, 0.56, rawSpec);
          float matSpecGate = (1.0 - smoothstep(0.58, 0.92, material.roughness)) * (uCelIsSkin > 0.5 ? 0.10 : 0.85);
          vec3 fresSpec = F_Schlick(material.specularColor, material.specularF90, dotNV);
          reflectedLight.directSpecular += celIrradiance * fresSpec * (stepSpec * matSpecGate * 0.65);
        }
      }

      #undef RE_Direct
      #define RE_Direct RE_Direct_AnimeCel`,
    );

    frag = frag.replace(
      'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
      `vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
      if (uCelEnabled > 0.5) {
        vec3 celNormDiff = reflectedLight.directDiffuse / max(material.diffuseColor * 0.3183, vec3(0.003));
        float celLitRatio = max(celNormDiff.r, max(celNormDiff.g, celNormDiff.b));
        float celShadowMask = 1.0 - smoothstep(0.22, 0.88, celLitRatio);

        vec3 celSkinShadow = material.diffuseColor * mix(vec3(0.62, 0.46, 0.54), uCelShadowTint, 0.25);
        vec3 celClothShadow = material.diffuseColor * vec3(0.36, 0.38, 0.66) + uCelShadowTint * 0.006;
        vec3 celShadowBase = uCelIsSkin > 0.5 ? celSkinShadow : celClothShadow;

        float celFloorMult = 0.55 + uCelShadowFloorLift * 0.45;
        vec3 celIndirect = mix(
          reflectedLight.indirectDiffuse * (0.78 + uCelShadowFloorLift * 0.22),
          max(reflectedLight.indirectDiffuse * 0.45, celShadowBase * celFloorMult),
          celShadowMask
        );

        vec3 celTotalDiff = reflectedLight.directDiffuse + celIndirect;

        // Soft-knee saturation guard keeping dark robes & obsidian armor rich under bright VFX lights
        vec3 celKneeCap = max(material.diffuseColor, vec3(0.02)) * (uCelIsSkin > 0.5 ? 1.42 : 1.32);
        vec3 celOver = max(celTotalDiff - celKneeCap, vec3(0.0));
        celTotalDiff = min(celTotalDiff, celKneeCap) + celOver / (vec3(1.0) + celOver * 2.4);

        float celIndirectSpecKeep = 1.0 - smoothstep(0.32, 0.72, material.roughness);
        vec3 celTotalSpec = reflectedLight.directSpecular + reflectedLight.indirectSpecular * (0.18 + 0.82 * celIndirectSpecKeep);

        vec3 celN = celSafeNormalize(geometryNormal);
        vec3 celV = celSafeNormalize(geometryViewDir);
        float celNdv = clamp(abs(dot(celN, celV)), 0.0, 1.0);
        float celFres = pow(max(0.0001, 1.0 - celNdv), 2.5);
        float celRimStep = smoothstep(0.54, 0.66, celFres);
        float celRimCoolSide = smoothstep(-0.25, 0.70, -celN.x) * 0.65 + 0.35;
        float celRimWarmSide = smoothstep(-0.25, 0.70, celN.x) * 0.55 + 0.20;
        float celRimScale = uCelRimStrength * (uCelIsSkin > 0.5 ? 0.38 : 0.44);
        vec3 celRim = uCelRimColor * (celRimStep * celRimScale * celRimCoolSide)
                    + uCelWarmRimColor * (celRimStep * celRimScale * 0.28 * celRimWarmSide);

        outgoingLight = celTotalDiff + celTotalSpec + totalEmissiveRadiance + celRim;
      }`,
    );

    shader.fragmentShader = frag;
  };

  material.needsUpdate = true;
  return material;
}

function defaultSkinPredicate(mesh: THREE.Mesh, mat: THREE.MeshStandardMaterial): boolean {
  if (mesh.userData.__isSkin === true || mat.userData.__isSkin === true) {
    return true;
  }
  const name = `${mesh.name} ${mat.name}`.toLowerCase();
  return name.includes('skin') || name.includes('face') || name.includes('head');
}

const _tmpShadowCol = new THREE.Color();
const _tmpElemCol = new THREE.Color();
const _tmpRimCol = new THREE.Color();
const _neutralSkyRim = new THREE.Color('#7cc9ff');

/**
 * Idempotently traverses an actor subtree (skipping outline meshes, ShaderMaterials,
 * and transparent decals) and applies 3-band anime cel shading to all MeshStandardMaterials.
 */
export function applyAnimeCelToActorSubtree(
  root: THREE.Object3D,
  celProfile: CelStyleProfile,
  elementThemeColor: string,
  isSkinPredicate?: SkinPredicate,
  providedGradientMap?: THREE.DataTexture,
): THREE.DataTexture | null {
  const steps = Math.max(2, Math.min(8, Math.round(celProfile.rampSteps || 3)));
  let gradientMap = providedGradientMap;

  if (!gradientMap) {
    const cached = root.userData.__celOwnedGradientMap as THREE.DataTexture | undefined;
    const cachedSteps = root.userData.__celOwnedGradientSteps as number | undefined;
    if (cached && cachedSteps === steps) {
      gradientMap = cached;
    } else {
      if (cached) cached.dispose();
      gradientMap = createToonGradientTexture(steps);
      root.userData.__celOwnedGradientMap = gradientMap;
      root.userData.__celOwnedGradientSteps = steps;
    }
  }

  _tmpElemCol.set(elementThemeColor || '#5bc0ff');
  _tmpShadowCol.set(DEFAULT_SHADOW_TINT_CLOTH).lerp(_tmpElemCol, 0.16);
  const clothShadowHex = `#${_tmpShadowCol.getHexString()}`;

  _tmpRimCol.copy(_neutralSkyRim).lerp(_tmpElemCol, 0.72);
  const rimHex = `#${_tmpRimCol.getHexString()}`;

  const predicate = isSkinPredicate ?? defaultSkinPredicate;
  const visitedMats = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.userData.__isOutline === true || obj.userData.__isFaceDecal === true) return;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
      if (mat.transparent && mat.opacity < 0.99) continue;
      if (visitedMats.has(mat)) continue;
      visitedMats.add(mat);

      if (!celProfile.enabled) {
        if (mat.userData.__celPatched === true) {
          updateAnimeCelUniforms(mat, {enabled: false});
        }
        continue;
      }

      const isSkin = predicate(obj, mat);
      const isDarkOrMetal = mat.metalness > 0.45;
      const matRimStrength = isSkin
        ? celProfile.rimStrength * 0.58
        : isDarkOrMetal
          ? celProfile.rimStrength * 1.1
          : celProfile.rimStrength;

      applyAnimeCelPatch(mat, {
        gradientMap,
        rimColorHex: rimHex,
        rimStrength: matRimStrength,
        shadowTintHex: isSkin ? DEFAULT_SHADOW_TINT_SKIN : clothShadowHex,
        steps,
        isSkin,
        cacheKey: `v3_actor_${isSkin ? 'skin' : 'cloth'}`,
      });
    }
  });

  return gradientMap;
}
