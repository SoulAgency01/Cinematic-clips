import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {Reflector} from 'three/examples/jsm/objects/Reflector.js';
import {BiomePremiumWaterSpec, resolveQualityPreset, WorldFrameState} from '../types';
import {MoodConfig} from '../MoodRig';

/**
 * Layers 7 & 8: Planar Mirror Water with dual-scrolling animated flow normals,
 * Fresnel reflection blend, sunlit glints, and animated cascading cliffside waterfall.
 * Includes the strict ancestor-chain visibility guard so inactive biomes cost 0 passes.
 */

const PREMIUM_WATER_SHADER = {
  name: 'AuraPremiumWaterShader',
  uniforms: {
    color: {value: new THREE.Color('#4d8394')},
    tDiffuse: {value: null},
    textureMatrix: {value: new THREE.Matrix4()},
    uTime: {value: 0},
    uShallowColor: {value: new THREE.Color('#2f828a')},
    uDeepColor: {value: new THREE.Color('#132c44')},
    uSunColor: {value: new THREE.Color('#ffe0a8')},
    uSunDir: {value: new THREE.Vector3(0.4, 0.55, -0.6).normalize()},
    uReflectionStrength: {value: 0.72},
    uRippleStrength: {value: 0.45},
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vReflUv;
    varying vec2 vUv;
    varying vec3 vWorldPos;

    void main() {
      vUv = uv;
      vReflUv = textureMatrix * vec4(position, 1.0);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec3 uShallowColor;
    uniform vec3 uDeepColor;
    uniform vec3 uSunColor;
    uniform vec3 uSunDir;
    uniform float uReflectionStrength;
    uniform float uRippleStrength;

    varying vec4 vReflUv;
    varying vec2 vUv;
    varying vec3 vWorldPos;

    float wHash(vec2 p) {
      p = fract(p * vec2(127.1, 311.7));
      p += dot(p, p + 34.23);
      return fract(p.x * p.y);
    }

    float wNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x),
        mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    float wFbm(vec2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 3; i++) {
        v += a * wNoise(p);
        p = p * 2.07 + vec2(7.3, 13.1);
        a *= 0.5;
      }
      return v;
    }

    void main() {
      // Dual-scrolling animated wave heightfield -> finite-difference flow normal
      vec2 p1 = vWorldPos.xz * 0.72 + vec2(uTime * 0.34, -uTime * 0.22);
      vec2 p2 = vWorldPos.xz * 1.18 + vec2(-uTime * 0.26, uTime * 0.38);
      float eps = 0.08;
      float hC = wFbm(p1) * 0.58 + wFbm(p2) * 0.42;
      float hX = wFbm(p1 + vec2(eps, 0.0)) * 0.58 + wFbm(p2 + vec2(eps, 0.0)) * 0.42;
      float hZ = wFbm(p1 + vec2(0.0, eps)) * 0.58 + wFbm(p2 + vec2(0.0, eps)) * 0.42;

      vec3 waveN = normalize(vec3((hC - hX) * 2.2 * uRippleStrength, 1.0, (hC - hZ) * 2.2 * uRippleStrength));

      // Distort planar mirror reflection UV smoothly with animated normal perturbation
      vec4 projUv = vReflUv;
      projUv.xy += waveN.xz * (0.14 * uRippleStrength) * projUv.w;
      vec3 reflCol = texture2DProj(tDiffuse, projUv).rgb;

      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      float ndv = clamp(dot(waveN, viewDir), 0.0, 1.0);
      float fresnel = clamp(0.18 + 0.82 * pow(1.0 - ndv, 3.0), 0.0, 1.0);

      // Soft shore absorption around edges (brighter translucent emerald-teal shallows)
      float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
      float depthT = smoothstep(0.0, 0.24, edgeDist);
      vec3 waterTint = mix(uShallowColor, uDeepColor, depthT);

      // Subtle sunlit wave crest foam whispers along bank edge
      float shoreFoam = (1.0 - smoothstep(0.0, 0.075, edgeDist)) * smoothstep(0.45, 0.78, hC) * 0.48;

      // Crisp specular sun sparkle dancing over flowing water ripples
      vec3 sunD = normalize(uSunDir);
      vec3 halfV = normalize(sunD + viewDir);
      float spec = pow(max(dot(waveN, halfV), 0.0), 96.0) * 1.35;
      float glint = pow(max(dot(waveN, halfV), 0.0), 18.0) * 0.22;

      float reflMix = clamp(fresnel * uReflectionStrength, 0.14, 0.86);
      vec3 col = mix(waterTint, reflCol, reflMix);
      col += uSunColor * (spec + glint);
      col = mix(col, vec3(0.92, 0.96, 1.0), shoreFoam);

      gl_FragColor = vec4(col, 0.96);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

const WATERFALL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WATERFALL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uWaterColor;
  uniform vec3 uFoamColor;
  varying vec2 vUv;

  float wfHash(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float wfNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(wfHash(i), wfHash(i + vec2(1.0, 0.0)), f.x),
      mix(wfHash(i + vec2(0.0, 1.0)), wfHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    // Fast downward cascading streaks + lacy vertical foam curtains
    float s1 = wfNoise(vec2(vUv.x * 11.0, vUv.y * 4.5 + uTime * 2.8));
    float s2 = wfNoise(vec2(vUv.x * 22.0 + 3.1, vUv.y * 8.0 + uTime * 4.4));
    float streak = s1 * 0.62 + s2 * 0.38;

    float edgeFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
    float topCrest = smoothstep(0.76, 0.99, vUv.y) * 0.55;
    float baseChurn = (1.0 - smoothstep(0.0, 0.24, vUv.y)) * 0.82;

    float foamMask = clamp(smoothstep(0.36, 0.78, streak) * 0.75 + topCrest + baseChurn, 0.0, 1.0);
    vec3 col = mix(uWaterColor, uFoamColor, foamMask);
    float alpha = clamp(edgeFade * (0.64 + foamMask * 0.34), 0.0, 0.95);
    gl_FragColor = vec4(col, alpha);
  }
`;

const SPLASH_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uFoamColor;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float wave = 0.5 + 0.5 * sin(r * 18.0 - uTime * 5.2);
    float core = (1.0 - smoothstep(0.18, 0.96, r)) * (0.55 + 0.45 * wave);
    float ring = exp(-pow((r - fract(uTime * 0.75)) * 7.5, 2.0)) * (1.0 - r);
    float alpha = clamp((core * 0.58 + ring * 0.52) * (1.0 - smoothstep(0.78, 1.0, r)), 0.0, 0.82);
    gl_FragColor = vec4(uFoamColor, alpha);
  }
`;

export const AnimatedWaterAndWaterfall: React.FC<{
  spec: BiomePremiumWaterSpec;
  mood: MoodConfig;
  sunDir: [number, number, number];
  frameState: WorldFrameState;
}> = ({spec, mood, sunDir, frameState}) => {
  const preset = resolveQualityPreset(frameState.quality);
  const reflSize = preset.reflectionSize;

  const {reflector, waterGeo, wfGeo, wfMat, splashGeo, splashMat} = useMemo(() => {
    const geo = new THREE.PlaneGeometry(spec.size[0], spec.size[1], 1, 1);
    const refl = new Reflector(geo, {
      clipBias: 0.003,
      textureWidth: reflSize,
      textureHeight: reflSize,
      color: new THREE.Color('#699ab0'),
      multisample: 0,
      shader: PREMIUM_WATER_SHADER,
    });
    refl.renderOrder = 2;

    const origBefore = refl.onBeforeRender.bind(refl);
    refl.onBeforeRender = (renderer, scene, camera, gArg, mArg, grpArg) => {
      let node: THREE.Object3D | null = refl;
      while (node) {
        if (!node.visible) return;
        node = node.parent;
      }
      origBefore(renderer, scene, camera, gArg, mArg, grpArg);
    };

    // Curved arcing waterfall mesh
    let builtWfGeo: THREE.BufferGeometry | null = null;
    if (spec.waterfall?.enabled) {
      const wfW = spec.waterfall.width;
      const wfH = Math.max(1.5, spec.waterfall.topPos[1] - spec.waterfall.bottomY);
      builtWfGeo = new THREE.PlaneGeometry(wfW, wfH, 10, 18);
      const posAttr = builtWfGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const py = posAttr.getY(i);
        const topT = (py + wfH * 0.5) / wfH; // 0 bottom -> 1 top
        const arcZ = (1 - topT * topT) * 1.15;
        posAttr.setZ(i, arcZ);
      }
      builtWfGeo.computeVertexNormals();
    }

    const builtWfMat = new THREE.ShaderMaterial({
      vertexShader: WATERFALL_VERT,
      fragmentShader: WATERFALL_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: {value: 0},
        uWaterColor: {value: new THREE.Color('#5da6c2')},
        uFoamColor: {value: new THREE.Color('#f4f9ff')},
      },
    });

    const builtSplashGeo = new THREE.PlaneGeometry(1, 1);
    const builtSplashMat = new THREE.ShaderMaterial({
      vertexShader: WATERFALL_VERT,
      fragmentShader: SPLASH_FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: {value: 0},
        uFoamColor: {value: new THREE.Color('#eef7ff')},
      },
    });

    return {
      reflector: refl,
      waterGeo: geo,
      wfGeo: builtWfGeo,
      wfMat: builtWfMat,
      splashGeo: builtSplashGeo,
      splashMat: builtSplashMat,
    };
    // Rebuild GPU Reflector target only when dimensions or quality profile change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    spec.size[0],
    spec.size[1],
    reflSize,
    spec.waterfall?.enabled,
    spec.waterfall?.width,
    spec.waterfall?.topPos[1],
    spec.waterfall?.bottomY,
  ]);

  useEffect(() => {
    return () => {
      reflector.getRenderTarget().dispose();
      reflector.dispose();
      waterGeo.dispose();
      wfGeo?.dispose();
      wfMat.dispose();
      splashGeo.dispose();
      splashMat.dispose();
    };
  }, [reflector, waterGeo, wfGeo, wfMat, splashGeo, splashMat]);

  const mat = reflector.material as THREE.ShaderMaterial;
  const u = mat.uniforms;
  u.uTime.value = frameState.time;
  (u.uShallowColor.value as THREE.Color).set(spec.shallowHex);
  (u.uDeepColor.value as THREE.Color).set(spec.deepHex);
  (u.uSunColor.value as THREE.Color).set(mood.keyColor);
  (u.uSunDir.value as THREE.Vector3).set(sunDir[0], sunDir[1], sunDir[2]).normalize();
  u.uReflectionStrength.value = spec.reflectionStrength;
  u.uRippleStrength.value = spec.rippleStrength;

  wfMat.uniforms.uTime.value = frameState.time;
  (wfMat.uniforms.uFoamColor.value as THREE.Color).set(
    mood.mood === 'cozy_amber_dusk' ? '#ffd9b0' : '#f4f9ff',
  );
  splashMat.uniforms.uTime.value = frameState.time;

  const wf = spec.waterfall;
  const wfCenterY = wf ? (wf.topPos[1] + wf.bottomY) * 0.5 : 0;

  return (
    <group name="premium_animated_water">
      <primitive
        object={reflector}
        position={[spec.center[0], spec.levelY, spec.center[2]]}
        rotation={[-Math.PI / 2, 0, 0]}
      />
      {wf && wf.enabled && wfGeo && (
        <group>
          <mesh
            geometry={wfGeo}
            material={wfMat}
            position={[wf.topPos[0], wfCenterY, wf.topPos[2]]}
            renderOrder={4}
          />
          <mesh
            geometry={splashGeo}
            material={splashMat}
            position={[wf.topPos[0], wf.bottomY + 0.04, wf.topPos[2] + 1.15]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[wf.width * 2.1, wf.width * 1.45, 1]}
            renderOrder={5}
          />
        </group>
      )}
    </group>
  );
};
