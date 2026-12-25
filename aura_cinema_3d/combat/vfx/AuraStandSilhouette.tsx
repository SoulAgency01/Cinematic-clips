import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {ActiveVfxWindow, CombatActorFrameState} from '../types';
import {clamp01, getElementTheme, smoothstep01} from './ElementalThemes';

export interface AuraStandSilhouetteProps {
  activeVfx: ActiveVfxWindow[];
  actorStates: Record<string, CombatActorFrameState>;
  vfxAnimTime: number;
  rawFrame: number;
}

const MAX_STANDS = 2;
const BASE_RIBBON_COUNT = 8;

const AURA_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uSwayAmp;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  void main() {
    vec3 p = position;
    float heightFactor = smoothstep(0.0, 5.5, p.y);
    // Subtle spectral breathing & rising wind ripple
    p.x += sin(p.y * 1.4 - uTime * 3.8 + p.z * 0.9) * uSwayAmp * heightFactor;
    p.z += cos(p.y * 1.15 - uTime * 3.2 + p.x * 0.8) * uSwayAmp * 0.65 * heightFactor;

    vec4 worldPos = modelMatrix * vec4(p, 1.0);
    vec4 mvPos = viewMatrix * worldPos;
    vNormal = normalize(normalMatrix * normal);
    vViewPos = -mvPos.xyz;
    vLocalPos = p;
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const AURA_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.5);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm3(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      val += amp * vnoise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewPos);
    float ndv = abs(dot(n, v));

    // Sharp blazing ethereal Fresnel edge contour with translucent see-through core
    float fres = pow(max(0.0, 1.0 - ndv), 2.15);
    float outerRim = pow(max(0.0, 1.0 - ndv), 3.6);

    // Upward rippling spectral aura streaks
    float streakCoordX = vLocalPos.x * 1.45 + vLocalPos.z * 0.7;
    float flame = fbm3(vec2(streakCoordX, vLocalPos.y * 0.9 - uTime * 2.8));
    float fineStreak = vnoise(vec2(vWorldPos.x * 3.8 + vWorldPos.z * 2.1, vLocalPos.y * 2.2 - uTime * 5.2));
    float bands = sin(vLocalPos.y * 4.2 - uTime * 6.5) * 0.5 + 0.5;

    // Seamless mist dissolve at lower waist so the stand floats menacingly behind the fighter
    float waistMask = smoothstep(-0.15, 1.25 + flame * 0.55, vLocalPos.y);

    float energy = fres * 1.05 + flame * 0.28 + fineStreak * fres * 0.45 + bands * 0.08;
    vec3 col = mix(uSecondaryColor, uPrimaryColor, clamp(fres * 0.78 + flame * 0.42, 0.0, 1.0));
    col = mix(col, uCoreColor, clamp(outerRim * 0.92 + pow(max(0.0, fineStreak * fres), 1.6) * 0.55, 0.0, 1.0));

    // Keep interior clearly translucent so eclipse & arena pillars read straight through!
    float alpha = clamp((0.06 + energy * 0.58) * waistMask * uOpacity, 0.0, 0.80);

    gl_FragColor = vec4(col * (1.1 + uIntensity * 0.45), alpha);
  }
`;

const BASE_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BASE_RING_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float ang = atan(p.y, p.x);

    float outer = smoothstep(0.95, 0.86, r) * smoothstep(0.68, 0.76, r);
    float inner = smoothstep(0.56, 0.50, r) * smoothstep(0.36, 0.42, r);
    float spokes = pow(max(0.0, abs(cos(ang * 6.0 + uTime * 1.8))), 12.0) * smoothstep(0.92, 0.82, r) * smoothstep(0.32, 0.42, r);
    float pulse = 0.75 + 0.25 * sin(ang * 3.0 - uTime * 5.0);

    float mask = clamp(outer * 0.8 + inner * 0.65 * pulse + spokes * 0.5, 0.0, 1.0);
    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(outer * 0.4 + spokes * 0.65, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.55, mask * uOpacity * 0.78);
  }
`;

const RIBBON_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIBBON_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float across = abs(vUv.x - 0.5) * 2.0;
    float edge = pow(max(0.0, 1.0 - across), 1.8);
    float upFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
    float streak = sin(vUv.y * 12.0 - uTime * 8.5 + vUv.x * 4.0) * 0.5 + 0.5;
    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(edge * 0.45 + streak * 0.28, 0.0, 1.0));
    float alpha = clamp(edge * upFade * (0.48 + streak * 0.45) * uOpacity, 0.0, 0.82);
    gl_FragColor = vec4(col * 1.5, alpha);
  }
`;

function createSoftHaloTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds sculpted armored warrior bust geometries (ZERO raw boxes):
 * V-tapered ribcage torso, beveled sweeping pauldrons, horned spectral helm,
 * dorsal energy wings, forearm gauntlets, chest sigil crest, and sharp blazing eyes.
 */
function buildStandGeometries() {
  // 1. V-tapered sculpted torso bust
  const torsoShape = new THREE.Shape();
  torsoShape.moveTo(0, 0.15);
  torsoShape.quadraticCurveTo(0.85, 0.45, 1.15, 1.65);
  torsoShape.lineTo(1.72, 2.95);
  torsoShape.quadraticCurveTo(1.38, 3.45, 0.65, 3.55);
  torsoShape.lineTo(0, 3.42);
  torsoShape.lineTo(-0.65, 3.55);
  torsoShape.quadraticCurveTo(-1.38, 3.45, -1.72, 2.95);
  torsoShape.lineTo(-1.15, 1.65);
  torsoShape.quadraticCurveTo(-0.85, 0.45, 0, 0.15);
  const torsoGeo = new THREE.ExtrudeGeometry(torsoShape, {
    depth: 1.05,
    bevelEnabled: true,
    bevelThickness: 0.34,
    bevelSize: 0.24,
    bevelSegments: 4,
    curveSegments: 14,
  });
  torsoGeo.translate(0, 0, -0.525);

  // 2. Curved sweeping armored pauldron blade (mirrored left/right)
  const pauldronShape = new THREE.Shape();
  pauldronShape.moveTo(0, 0);
  pauldronShape.quadraticCurveTo(0.95, 0.15, 1.62, 0.92);
  pauldronShape.quadraticCurveTo(1.22, 1.38, 0.42, 1.32);
  pauldronShape.quadraticCurveTo(-0.18, 1.05, -0.25, 0.35);
  pauldronShape.closePath();
  const pauldronGeo = new THREE.ExtrudeGeometry(pauldronShape, {
    depth: 0.85,
    bevelEnabled: true,
    bevelThickness: 0.20,
    bevelSize: 0.14,
    bevelSegments: 3,
    curveSegments: 12,
  });
  pauldronGeo.translate(0, 0, -0.425);

  // 3. Sculpted visor/helm head (sleek tapered warrior jaw + brow)
  const headGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.05, -0.68),
      new THREE.Vector2(0.42, -0.52),
      new THREE.Vector2(0.62, -0.10),
      new THREE.Vector2(0.68, 0.35),
      new THREE.Vector2(0.56, 0.72),
      new THREE.Vector2(0.28, 0.96),
      new THREE.Vector2(0.02, 1.06),
    ],
    18,
  );
  headGeo.scale(0.96, 1.0, 1.05);

  // 4. Swept sharp crown horn / crest blade
  const hornShape = new THREE.Shape();
  hornShape.moveTo(0, 0);
  hornShape.quadraticCurveTo(0.22, 0.55, 0.82, 1.55);
  hornShape.quadraticCurveTo(0.18, 1.02, -0.14, 0.38);
  hornShape.closePath();
  const hornGeo = new THREE.ExtrudeGeometry(hornShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 10,
  });
  hornGeo.translate(0, 0, -0.06);

  // 5. Flared collar / nape mantle wrapping behind neck
  const collarShape = new THREE.Shape();
  collarShape.moveTo(-1.18, 0);
  collarShape.lineTo(-1.62, 1.05);
  collarShape.quadraticCurveTo(0, 1.52, 1.62, 1.05);
  collarShape.lineTo(1.18, 0);
  collarShape.quadraticCurveTo(0, 0.38, -1.18, 0);
  const collarGeo = new THREE.ExtrudeGeometry(collarShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
    curveSegments: 12,
  });
  collarGeo.translate(0, 0, -0.09);

  // 6. Forearm gauntlet & upper arm
  const upperArmGeo = new THREE.CapsuleGeometry(0.42, 1.25, 6, 12);
  const forearmGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.32, -0.85),
      new THREE.Vector2(0.50, -0.15),
      new THREE.Vector2(0.44, 0.55),
      new THREE.Vector2(0.28, 0.92),
      new THREE.Vector2(0.10, 1.02),
    ],
    14,
  );

  // 7. Dorsal spirit wing blade
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.quadraticCurveTo(1.4, 0.85, 2.75, 2.65);
  wingShape.quadraticCurveTo(1.65, 1.78, 1.15, 1.72);
  wingShape.quadraticCurveTo(1.75, 1.1, 2.25, 1.38);
  wingShape.quadraticCurveTo(0.95, 0.45, 0.12, -0.35);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 10,
  });
  wingGeo.translate(0, 0, -0.04);

  // 8. Chest diamond sigil + halo ring
  const sigilShape = new THREE.Shape();
  sigilShape.moveTo(0, 0.62);
  sigilShape.lineTo(0.34, 0);
  sigilShape.lineTo(0, -0.62);
  sigilShape.lineTo(-0.34, 0);
  sigilShape.closePath();
  const sigilGeo = new THREE.ExtrudeGeometry(sigilShape, {
    depth: 0.10,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  sigilGeo.translate(0, 0, -0.05);
  const sigilRingGeo = new THREE.TorusGeometry(0.76, 0.045, 10, 32);

  // 9. Twin sharp swept anime eyes (right & left)
  const buildEye = (mirror: number) => {
    const s = new THREE.Shape();
    s.moveTo(-0.24 * mirror, -0.03);
    s.lineTo(0.28 * mirror, 0.11);
    s.lineTo(0.16 * mirror, -0.09);
    s.lineTo(-0.18 * mirror, -0.08);
    s.closePath();
    return new THREE.ShapeGeometry(s);
  };
  const eyeLeftGeo = buildEye(-1);
  const eyeRightGeo = buildEye(1);
  const eyeHaloPlane = new THREE.PlaneGeometry(0.95, 0.56);

  // 10. Base sigil plane + curved upward aura ribbon
  const baseRingGeo = new THREE.PlaneGeometry(4.8, 4.8);
  const ribbonGeo = new THREE.CylinderGeometry(1.0, 0.68, 3.6, 12, 1, true, -0.22, 0.44);
  ribbonGeo.translate(0, 1.8, 0);

  return {
    torsoGeo,
    pauldronGeo,
    headGeo,
    hornGeo,
    collarGeo,
    upperArmGeo,
    forearmGeo,
    wingGeo,
    sigilGeo,
    sigilRingGeo,
    eyeLeftGeo,
    eyeRightGeo,
    eyeHaloPlane,
    baseRingGeo,
    ribbonGeo,
  };
}

interface StandRefs {
  container: THREE.Group | null;
  avatar: THREE.Group | null;
  armL: THREE.Group | null;
  armR: THREE.Group | null;
  wings: THREE.Group | null;
  baseGroup: THREE.Group | null;
  baseRing: THREE.Mesh | null;
  ribbonGroup: THREE.Group | null;
}

/**
 * 3.5x Giant Translucent Spectral "Aura Avatar / Stand" Silhouette looming behind the
 * powering-up fighter with sculpted armor, horned helm, Fresnel GLSL contour, blazing eyes,
 * and rising base aura ribbons around the caster.
 */
export const AuraStandSilhouette: React.FC<AuraStandSilhouetteProps> = ({
  activeVfx,
  actorStates,
  vfxAnimTime,
  rawFrame,
}) => {
  const standRefs = useRef<StandRefs[]>(
    Array.from({length: MAX_STANDS}, () => ({
      container: null,
      avatar: null,
      armL: null,
      armR: null,
      wings: null,
      baseGroup: null,
      baseRing: null,
      ribbonGroup: null,
    })),
  );

  const geos = useMemo(() => buildStandGeometries(), []);
  const haloTex = useMemo(() => createSoftHaloTexture(), []);

  const pools = useMemo(() => {
    return Array.from({length: MAX_STANDS}, () => ({
      bodyMat: new THREE.ShaderMaterial({
        vertexShader: AURA_VERT,
        fragmentShader: AURA_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
          uSecondaryColor: {value: new THREE.Color('#0b75ff')},
          uCoreColor: {value: new THREE.Color('#e8fbff')},
          uTime: {value: 0},
          uSwayAmp: {value: 0.08},
          uOpacity: {value: 0},
          uIntensity: {value: 1},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
      sigilMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#e8fbff'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      eyeCoreMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ffffff'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
      eyeHaloMat: new THREE.MeshBasicMaterial({
        map: haloTex,
        color: new THREE.Color('#3bd6ff'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      baseRingMat: new THREE.ShaderMaterial({
        vertexShader: BASE_RING_VERT,
        fragmentShader: BASE_RING_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
          uCoreColor: {value: new THREE.Color('#e8fbff')},
          uTime: {value: 0},
          uOpacity: {value: 0},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
      ribbonMat: new THREE.ShaderMaterial({
        vertexShader: RIBBON_VERT,
        fragmentShader: RIBBON_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
          uCoreColor: {value: new THREE.Color('#e8fbff')},
          uTime: {value: 0},
          uOpacity: {value: 0},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    }));
  }, [haloTex]);

  const ribbonIndices = useMemo(
    () => Array.from({length: BASE_RIBBON_COUNT}, (_, i) => i),
    [],
  );

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
      haloTex.dispose();
      for (const p of pools) {
        p.bodyMat.dispose();
        p.sigilMat.dispose();
        p.eyeCoreMat.dispose();
        p.eyeHaloMat.dispose();
        p.baseRingMat.dispose();
        p.ribbonMat.dispose();
      }
    };
  }, [geos, haloTex, pools]);

  const standWindows = activeVfx.filter((v) => v.cue === 'aura_stand');

  useLayoutEffect(() => {
    void rawFrame;
    for (let i = 0; i < MAX_STANDS; i++) {
      const refs = standRefs.current[i];
      const mat = pools[i];
      if (!refs.container || !mat) continue;

      if (i >= standWindows.length) {
        refs.container.visible = false;
        continue;
      }

      const vfx = standWindows[i];
      const actor = actorStates[vfx.attackerId];
      const theme = getElementTheme(vfx.element);
      const secTheme = vfx.secondaryElement ? getElementTheme(vfx.secondaryElement) : theme;

      const p = clamp01(vfx.progress);
      const fadeIn = smoothstep01(0.0, 0.16, p);
      const fadeOut = 1 - smoothstep01(0.80, 1.0, p);
      const breath = 0.88 + 0.12 * Math.sin(vfxAnimTime * 4.6 + i);
      const opacity = clamp01(fadeIn * fadeOut * (0.72 + 0.28 * vfx.intensity) * breath);

      const posX = actor ? actor.position[0] : vfx.origin[0];
      const posY = actor ? actor.position[1] : 0;
      const posZ = actor ? actor.position[2] : vfx.origin[2];
      const rotY = actor ? actor.rotationY : 0;
      const fwdX = Math.sin(rotY);
      const fwdZ = Math.cos(rotY);

      refs.container.visible = opacity > 0.02;

      // Loom giant spectral avatar cleanly centered BEHIND fighter so helm, eyes & wings fit inside 9:16!
      if (refs.avatar) {
        const rise = smoothstep01(0.0, 0.22, p);
        const bob = Math.sin(vfxAnimTime * 2.4 + i) * 0.14;
        refs.avatar.position.set(
          posX - fwdX * 1.05,
          posY + 0.42 + rise * 0.58 + bob,
          posZ - fwdZ * 1.05,
        );
        refs.avatar.rotation.set(0.06, rotY, 0);
        const scalePop = 0.78 + 0.22 * rise;
        // ~1.05 scale on ~5.4m sculpted bust => looms ~5.6m tall (~2.9-3.2x fighter, full helm visible!)
        refs.avatar.scale.set(1.02 * scalePop, 1.06 * scalePop, 0.98 * scalePop);
      }

      // Dynamic heroic pose: unleash raises forearms flaring wide; charge guards powerfully
      const isUnleash = vfx.move === 'aura_unleash';
      const armFlare = Math.sin(vfxAnimTime * 3.1) * 0.08;
      if (refs.armL) {
        refs.armL.rotation.set(
          isUnleash ? -0.52 + armFlare : -0.78 + armFlare,
          0.22,
          isUnleash ? 0.58 + armFlare : 0.28,
        );
      }
      if (refs.armR) {
        refs.armR.rotation.set(
          isUnleash ? -0.52 - armFlare : -0.78 - armFlare,
          -0.22,
          isUnleash ? -0.58 - armFlare : -0.28,
        );
      }
      if (refs.wings) {
        const spread = isUnleash ? 1.18 + Math.sin(vfxAnimTime * 5.0) * 0.07 : 0.96;
        refs.wings.scale.set(spread, 1.0 + 0.1 * riseOrZero(p), 1);
      }

      // Base ring + rising ribbons wrap tightly around the fighter's actual feet
      if (refs.baseGroup) {
        refs.baseGroup.position.set(posX, posY, posZ);
        if (refs.baseRing) {
          refs.baseRing.rotation.set(-Math.PI / 2, 0, vfxAnimTime * 1.4);
          const bs = 0.85 + 0.28 * smoothstep01(0.0, 0.2, p);
          refs.baseRing.scale.set(bs, bs, 1);
        }
        if (refs.ribbonGroup) {
          refs.ribbonGroup.rotation.y = vfxAnimTime * 1.85;
        }
      }

      mat.bodyMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      mat.bodyMat.uniforms.uSecondaryColor.value.set(secTheme.secondaryHex);
      mat.bodyMat.uniforms.uCoreColor.value.set(theme.coreHex);
      mat.bodyMat.uniforms.uTime.value = vfxAnimTime;
      mat.bodyMat.uniforms.uSwayAmp.value = isUnleash ? 0.12 : 0.07;
      mat.bodyMat.uniforms.uOpacity.value = opacity;
      mat.bodyMat.uniforms.uIntensity.value = vfx.intensity;

      mat.sigilMat.color.set(theme.coreHex);
      mat.sigilMat.opacity = clamp01(opacity * 0.88);

      mat.eyeCoreMat.color.set(theme.coreHex).lerp(new THREE.Color('#ffffff'), 0.6);
      mat.eyeCoreMat.opacity = clamp01(opacity * 1.15);
      mat.eyeHaloMat.color.set(theme.primaryHex);
      mat.eyeHaloMat.opacity = clamp01(opacity * 0.92);

      mat.baseRingMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      mat.baseRingMat.uniforms.uCoreColor.value.set(theme.coreHex);
      mat.baseRingMat.uniforms.uTime.value = vfxAnimTime;
      mat.baseRingMat.uniforms.uOpacity.value = opacity;

      mat.ribbonMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      mat.ribbonMat.uniforms.uCoreColor.value.set(theme.coreHex);
      mat.ribbonMat.uniforms.uTime.value = vfxAnimTime;
      mat.ribbonMat.uniforms.uOpacity.value = opacity * 0.85;
    }
  });

  return (
    <group name="aura_stand_silhouette_pool">
      {pools.map((mat, i) => (
        <group
          key={i}
          ref={(el) => {
            standRefs.current[i].container = el;
          }}
          visible={false}
        >
          {/* Giant 3.5x Sculpted Spectral Warrior Bust */}
          <group
            ref={(el) => {
              standRefs.current[i].avatar = el;
            }}
          >
            {/* V-tapered Armored Torso */}
            <mesh geometry={geos.torsoGeo} material={mat.bodyMat} renderOrder={18} />

            {/* Chest Glowing Sigil & Halo */}
            <group position={[0, 2.25, 0.86]}>
              <mesh geometry={geos.sigilGeo} material={mat.sigilMat} renderOrder={19} />
              <mesh geometry={geos.sigilRingGeo} material={mat.sigilMat} renderOrder={19} />
            </group>

            {/* Broad Multi-Layered Beveled Pauldrons */}
            {[-1, 1].map((side) => (
              <group
                key={side}
                position={[side * 1.48, 2.86, 0]}
                scale={[side, 1, 1]}
                rotation={[0, 0, -0.14]}
              >
                <mesh geometry={geos.pauldronGeo} material={mat.bodyMat} renderOrder={18} />
                <mesh
                  position={[0.25, 0.38, -0.08]}
                  scale={[0.88, 0.92, 0.85]}
                  rotation={[0, 0, 0.22]}
                  geometry={geos.pauldronGeo}
                  material={mat.bodyMat}
                  renderOrder={18}
                />
              </group>
            ))}

            {/* High Flared Collar Mantle */}
            <mesh
              position={[0, 3.25, -0.35]}
              rotation={[-0.22, 0, 0]}
              geometry={geos.collarGeo}
              material={mat.bodyMat}
              renderOrder={18}
            />

            {/* Sculpted Crowned/Horned Spectral Helm & Blazing Eyes */}
            <group position={[0, 4.18, 0.14]}>
              <mesh geometry={geos.headGeo} material={mat.bodyMat} renderOrder={18} />

              {/* Center crown blade */}
              <mesh
                position={[0, 0.82, -0.05]}
                rotation={[-0.28, 0, 0]}
                scale={[0.72, 1.05, 1]}
                geometry={geos.hornGeo}
                material={mat.bodyMat}
                renderOrder={18}
              />
              {/* Twin sweeping horns + rear hair mantle blades */}
              {[-1, 1].map((side) => (
                <group key={side} scale={[side, 1, 1]}>
                  <mesh
                    position={[0.42, 0.56, 0.12]}
                    rotation={[-0.18, 0.28, -0.45]}
                    geometry={geos.hornGeo}
                    material={mat.bodyMat}
                    renderOrder={18}
                  />
                  <mesh
                    position={[0.38, 0.25, -0.42]}
                    rotation={[-0.55, 0.45, -0.78]}
                    scale={[0.85, 1.25, 1]}
                    geometry={geos.hornGeo}
                    material={mat.bodyMat}
                    renderOrder={18}
                  />
                </group>
              ))}

              {/* Twin Piercing Blazing Eyes (mirror sharply in wet reflective floor!) */}
              <group position={[0, 0.08, 0.72]}>
                <mesh
                  position={[-0.28, 0, 0.02]}
                  geometry={geos.eyeLeftGeo}
                  material={mat.eyeCoreMat}
                  renderOrder={26}
                />
                <mesh
                  position={[0.28, 0, 0.02]}
                  geometry={geos.eyeRightGeo}
                  material={mat.eyeCoreMat}
                  renderOrder={26}
                />
                <mesh
                  position={[-0.28, 0.01, -0.02]}
                  geometry={geos.eyeHaloPlane}
                  material={mat.eyeHaloMat}
                  renderOrder={25}
                />
                <mesh
                  position={[0.28, 0.01, -0.02]}
                  geometry={geos.eyeHaloPlane}
                  material={mat.eyeHaloMat}
                  renderOrder={25}
                />
              </group>
            </group>

            {/* Articulated Ethereal Forearms / Gauntlets */}
            <group
              ref={(el) => {
                standRefs.current[i].armL = el;
              }}
              position={[-1.92, 2.55, 0.18]}
            >
              <mesh
                position={[0, -0.58, 0.15]}
                rotation={[0.22, 0, 0.28]}
                geometry={geos.upperArmGeo}
                material={mat.bodyMat}
                renderOrder={18}
              />
              <mesh
                position={[-0.22, -1.25, 0.95]}
                rotation={[-1.12, 0.18, 0.1]}
                geometry={geos.forearmGeo}
                material={mat.bodyMat}
                renderOrder={18}
              />
            </group>
            <group
              ref={(el) => {
                standRefs.current[i].armR = el;
              }}
              position={[1.92, 2.55, 0.18]}
            >
              <mesh
                position={[0, -0.58, 0.15]}
                rotation={[0.22, 0, -0.28]}
                geometry={geos.upperArmGeo}
                material={mat.bodyMat}
                renderOrder={18}
              />
              <mesh
                position={[0.22, -1.25, 0.95]}
                rotation={[-1.12, -0.18, -0.1]}
                geometry={geos.forearmGeo}
                material={mat.bodyMat}
                renderOrder={18}
              />
            </group>

            {/* Dorsal Spirit Wings framing silhouette */}
            <group
              ref={(el) => {
                standRefs.current[i].wings = el;
              }}
              position={[0, 2.45, -0.82]}
            >
              {[-1, 1].map((side) => (
                <group key={side} scale={[side, 1, 1]} rotation={[0.12, -0.35, -0.12]}>
                  <mesh geometry={geos.wingGeo} material={mat.bodyMat} renderOrder={17} />
                </group>
              ))}
            </group>
          </group>

          {/* Base Aura Ring & Rising Vertical Ribbons tightly around fighter's feet */}
          <group
            ref={(el) => {
              standRefs.current[i].baseGroup = el;
            }}
          >
            <mesh
              ref={(el) => {
                standRefs.current[i].baseRing = el;
              }}
              position={[0, 0.06, 0]}
              geometry={geos.baseRingGeo}
              material={mat.baseRingMat}
              renderOrder={16}
            />
            <group
              ref={(el) => {
                standRefs.current[i].ribbonGroup = el;
              }}
            >
              {ribbonIndices.map((rIdx) => {
                const ang = (rIdx / BASE_RIBBON_COUNT) * Math.PI * 2;
                const rad = 1.05 + (rIdx % 2) * 0.35;
                return (
                  <mesh
                    key={rIdx}
                    position={[Math.cos(ang) * rad, 0.04, Math.sin(ang) * rad]}
                    rotation={[0, -ang + Math.PI * 0.5, 0]}
                    scale={[1.0, 0.8 + (rIdx % 3) * 0.25, 1.0]}
                    geometry={geos.ribbonGeo}
                    material={mat.ribbonMat}
                    renderOrder={19}
                  />
                );
              })}
            </group>
          </group>
        </group>
      ))}
    </group>
  );
};

function riseOrZero(p: number): number {
  return smoothstep01(0.0, 0.25, p);
}
