import {AURA_NOISE_GLSL} from './weatheringPatch';

export const GROUND_SURFACE_INDEX = {
  cobblestone: 0,
  veined_marble: 1,
  arena_slabs: 2,
  obsidian_rock: 3,
  mossy_earth: 4,
} as const;

export const GROUND_REFLECTION_SHADER = {
  name: 'AuraReflectiveGroundShader',
  uniforms: {
    color: {value: null},
    tDiffuse: {value: null},
    textureMatrix: {value: null},
    uBaseColor: {value: null},
    uAccentColor: {value: null},
    uFogColor: {value: null},
    uFogDensity: {value: 0.022},
    uTime: {value: 0},
    uFbmScale: {value: 1.0},
    uPuddleCoverage: {value: 0.5},
    uReflectionStrength: {value: 0.72},
    uCrackIntensity: {value: 0.45},
    uRippleStrength: {value: 0.55},
    uSurfaceType: {value: 0},
    uFloorHalfSize: {value: 44.0},
    uLightningFlash: {value: 0.0},
    uSubBass: {value: 0.0},
    uFogSilhouette: {value: 0.0},
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorldPos;

    #include <common>
    #include <logdepthbuf_pars_vertex>

    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
      #include <logdepthbuf_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform vec3 uBaseColor;
    uniform vec3 uAccentColor;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uTime;
    uniform float uFbmScale;
    uniform float uPuddleCoverage;
    uniform float uReflectionStrength;
    uniform float uCrackIntensity;
    uniform float uRippleStrength;
    uniform int uSurfaceType;
    uniform float uFloorHalfSize;
    uniform float uLightningFlash;
    uniform float uSubBass;
    uniform float uFogSilhouette;

    varying vec4 vUv;
    varying vec3 vWorldPos;

    #include <logdepthbuf_pars_fragment>
    ${AURA_NOISE_GLSL}

    // Smooth Voronoi edge distance for cracks, obsidian plates, and irregular masonry
    vec2 auraVoronoiEdge(vec2 x) {
      vec2 n = floor(x);
      vec2 f = fract(x);
      float md1 = 8.0;
      float md2 = 8.0;
      float cellId = 0.0;
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(float(i), float(j));
          vec2 o = auraHash22(n + g);
          vec2 r = g + (0.15 + 0.70 * o) - f;
          float d = dot(r, r);
          if (d < md1) {
            md2 = md1;
            md1 = d;
            cellId = auraHash21(n + g + vec2(5.2, 9.1));
          } else if (d < md2) {
            md2 = d;
          }
        }
      }
      return vec2(sqrt(max(0.0, md2)) - sqrt(max(0.0, md1)), cellId);
    }

    // Fast deterministic expanding concentric raindrop ripples inside wet puddles
    vec2 auraRainRipples(vec2 uv, float time, float seedOffset) {
      vec2 cell = floor(uv);
      vec2 local = fract(uv);
      vec2 totalGrad = vec2(0.0);

      for (int j = 0; j < 2; j++) {
        for (int i = 0; i < 2; i++) {
          vec2 g = vec2(float(i), float(j));
          vec2 id = cell + g;
          float h1 = auraHash21(id + seedOffset);
          float h2 = auraHash21(id * 1.37 + seedOffset + 19.3);
          float cycle = 1.6 + h1 * 1.35;
          float phase = fract((time + h2 * cycle) / cycle);
          vec2 center = g + (auraHash22(id + seedOffset + 3.1) - 0.5) * 0.45;
          vec2 delta = local - center;
          float dist = length(delta);

          float radius = phase * 0.48;
          float ringDist = dist - radius;
          float wave = sin(ringDist * 42.0) * exp(-ringDist * ringDist * 180.0);
          float env = (1.0 - phase) * (1.0 - phase) * smoothstep(0.0, 0.06, phase);
          vec2 dir = delta / max(dist, 0.0005);
          totalGrad += dir * wave * env;
        }
      }
      return totalGrad;
    }

    // Returns vec4(albedoMask, seamMask, height, microRoughness)
    // Single exit variable avoids ANGLE/HLSL warning X4000 on f_evaluateSurface.
    vec4 evaluateSurface(vec2 xz) {
      float scale = max(0.25, uFbmScale);
      vec2 p = xz * scale;
      vec4 result = vec4(0.0, 0.0, 0.5, 0.7);

      if (uSurfaceType == 0) {
        // Staggered medieval cobblestone with rounded domes & damp mortar seams
        vec2 warp = vec2(auraFbm2D(p * 0.55), auraFbm2D(p * 0.55 + vec2(4.2, -3.1))) - 0.5;
        vec2 cp = p * vec2(1.45, 2.05) + warp * 0.14;
        float row = floor(cp.y);
        cp.x += mod(row, 2.0) * 0.5;
        vec2 id = floor(cp);
        vec2 f = fract(cp);
        float jitter = auraHash21(id);
        vec2 distEdge = min(f, 1.0 - f);
        float edge = min(distEdge.x, distEdge.y * 0.78);
        float mortar = 1.0 - smoothstep(0.035, 0.105, edge);
        float dome = smoothstep(0.02, 0.26, distEdge.x) * smoothstep(0.02, 0.24, distEdge.y);

        vec2 crackV = auraVoronoiEdge(p * 1.9 + warp * 0.3);
        float crack = (1.0 - smoothstep(0.015, 0.055, crackV.x)) * uCrackIntensity * 0.65;
        float grain = auraFbm2D(p * 5.2 + jitter * 11.0);
        float albedoMix = clamp(0.18 + jitter * 0.52 + grain * 0.28 - mortar * 0.45, 0.0, 1.0);
        float rough = clamp(0.68 + grain * 0.22 + mortar * 0.16 - dome * 0.08, 0.25, 0.96);
        result = vec4(albedoMix, clamp(mortar + crack, 0.0, 1.0), dome * (0.75 + grain * 0.25) - crack * 0.35, rough);
      } else if (uSurfaceType == 1) {
        // Luxury veined Academy marble flagstones with hairline brass/dark seams
        vec2 mp = p * 0.52;
        vec2 f = fract(mp);
        vec2 distEdge = min(f, 1.0 - f);
        float tileId = auraHash21(floor(mp));
        float seam = 1.0 - smoothstep(0.004, 0.016, min(distEdge.x, distEdge.y));

        vec2 vp = p * 0.85 + tileId * 3.7;
        float turb = auraFbm2D(vp * 1.4) * 3.6 + auraFbm2D(vp * 3.1 + 2.4) * 1.4;
        float vein = 1.0 - smoothstep(0.0, 0.14, abs(sin((vp.x * 1.6 + vp.y * 0.9) + turb)));
        float subVein = (1.0 - smoothstep(0.0, 0.07, abs(sin((vp.x * 0.8 - vp.y * 1.9) + turb * 1.3)))) * 0.55;
        float totalVein = clamp(vein * 0.85 + subVein, 0.0, 1.0);
        float crack = (1.0 - smoothstep(0.008, 0.028, auraVoronoiEdge(p * 1.6).x)) * uCrackIntensity * 0.25;
        float rough = clamp(0.18 + totalVein * 0.16 + seam * 0.42 + crack * 0.3, 0.08, 0.72);
        result = vec4(clamp(0.15 + totalVein * 0.78 + tileId * 0.08, 0.0, 1.0), clamp(seam * 0.85 + crack, 0.0, 1.0), 0.9 - seam * 0.22 - totalVein * 0.05, rough);
      } else if (uSurfaceType == 2) {
        // Radial colosseum arena slabs with concentric battle rings & cracked masonry
        float r = length(xz) * max(0.3, scale * 0.42);
        float ang = atan(xz.y, xz.x + 0.00001);
        float ringIdx = floor(r);
        float ringF = fract(r);
        float ringSeam = 1.0 - smoothstep(0.014, 0.048, min(ringF, 1.0 - ringF));

        float spokes = max(6.0, 6.0 + ringIdx * 4.0);
        float spokeVal = fract((ang / 6.2831853 + 0.5) * spokes + mod(ringIdx, 2.0) * 0.5);
        float spokeSeam = 1.0 - smoothstep(0.015, 0.055, min(spokeVal, 1.0 - spokeVal) * max(0.5, r * 0.32));
        float radialEmblem = (1.0 - smoothstep(0.02, 0.06, abs(r - 2.15))) * 0.75;

        vec2 warp = vec2(auraFbm2D(p * 0.65), auraFbm2D(p * 0.65 + 6.7)) - 0.5;
        vec2 cr = auraVoronoiEdge(p * 1.15 + warp * 0.4);
        float crack = (1.0 - smoothstep(0.012, 0.052, cr.x)) * uCrackIntensity;
        float grain = auraFbm2D(p * 3.8);
        float slabId = auraHash21(vec2(ringIdx, floor((ang + 3.14159) * spokes * 0.159)));
        float seam = clamp(max(ringSeam, spokeSeam) * 0.9 + crack, 0.0, 1.0);
        float rough = clamp(0.58 + grain * 0.24 + seam * 0.22 - radialEmblem * 0.25, 0.22, 0.95);
        result = vec4(clamp(0.22 + slabId * 0.35 + grain * 0.30 + radialEmblem * 0.25, 0.0, 1.0), seam, 0.72 + grain * 0.2 - seam * 0.38, rough);
      } else if (uSurfaceType == 3) {
        // Jagged volcanic obsidian rock facets with glassy highlights & deep fractures
        vec2 warp = vec2(auraFbm2D(p * 0.8), auraFbm2D(p * 0.8 - 5.1)) - 0.5;
        vec2 ov = auraVoronoiEdge(p * 1.35 + warp * 0.32);
        vec2 ovFine = auraVoronoiEdge(p * 3.2 - warp * 0.25);
        float fissure = (1.0 - smoothstep(0.02, 0.10, ov.x)) * (0.65 + uCrackIntensity * 0.55);
        float micro = (1.0 - smoothstep(0.01, 0.05, ovFine.x)) * 0.35 * uCrackIntensity;
        float grain = auraFbm2D(p * 4.5 + ov.y * 7.0);
        float facet = clamp(ov.y * 0.65 + grain * 0.35, 0.0, 1.0);
        float rough = clamp(0.22 + fissure * 0.62 + grain * 0.18, 0.10, 0.90);
        result = vec4(facet, clamp(fissure + micro, 0.0, 1.0), clamp(0.85 - fissure * 0.65 + ov.y * 0.15, 0.0, 1.0), rough);
      } else {
        // Mossy forest earth with velvety moss cushions & sunken damp soil
        vec2 warp = vec2(auraFbm2D(p * 0.5), auraFbm2D(p * 0.5 + 8.4)) - 0.5;
        float mossPatch = smoothstep(0.36, 0.68, auraFbm2D(p * 0.85 + warp * 0.55));
        float pebble = 1.0 - smoothstep(0.03, 0.11, auraVoronoiEdge(p * 2.8).x);
        float grain = auraFbm2D(p * 5.6);
        float rough = clamp(0.76 + mossPatch * 0.18 - (1.0 - mossPatch) * 0.16, 0.35, 0.96);
        result = vec4(clamp(mossPatch * 0.72 + grain * 0.28, 0.0, 1.0), clamp(pebble * 0.25 * uCrackIntensity, 0.0, 1.0), 0.45 + mossPatch * 0.38 + grain * 0.14, rough);
      }

      return result;
    }

    void main() {
      #include <logdepthbuf_fragment>

      vec2 xz = vWorldPos.xz;
      vec3 viewVec = cameraPosition - vWorldPos;
      float viewDist = length(viewVec);
      vec3 V = viewVec / max(viewDist, 0.0001);

      vec4 surf = evaluateSurface(xz);
      float albedoMix = surf.x;
      float seamMask = surf.y;
      float surfHeight = surf.z;
      float baseRough = surf.w;

      // Fast micro-normal perturbation (avoids re-running full Voronoi+fbm 3x per pixel!)
      float nEps = 0.08;
      float gScale = max(0.4, uFbmScale * 3.8);
      float hC = auraValueNoise2D(xz * gScale);
      float hX = auraValueNoise2D((xz + vec2(nEps, 0.0)) * gScale);
      float hZ = auraValueNoise2D((xz + vec2(0.0, nEps)) * gScale);
      vec3 microN = normalize(vec3((hC - hX) * (1.1 + seamMask * 1.4), 1.0, (hC - hZ) * (1.1 + seamMask * 1.4)));

      // High-contrast fbm puddle wetness mask (dry matte rock right next to mirror puddles!)
      float puddleRaw = auraFbm2D(xz * (uFbmScale * 0.36) + vec2(3.7, -8.2));
      float puddleDetail = auraFbm2D(xz * (uFbmScale * 1.12) - vec2(1.4, 5.9)) * 0.24;
      // Low depressions (mortar / eroded dips) collect puddles first
      float heightBias = (0.55 - surfHeight) * 0.28;
      float wetSignal = puddleRaw + puddleDetail + heightBias;

      float threshold = mix(0.92, 0.12, clamp(uPuddleCoverage, 0.0, 1.0));
      float puddle = smoothstep(threshold - 0.06, threshold + 0.055, wetSignal);
      float wetRim = smoothstep(threshold - 0.24, threshold + 0.015, wetSignal);

      // Polished marble retains a sleek base reflectivity even outside water puddles
      float marbleSheen = (uSurfaceType == 1) ? 0.36 : 0.0;
      float wetness = max(puddle, marbleSheen);

      // Raindrop concentric ripples perturbed strictly inside wet puddles (deterministic uTime)
      vec2 rippleGrad = vec2(0.0);
      if (uRippleStrength > 0.005 && puddle > 0.01) {
        vec2 r1 = auraRainRipples(xz * 0.92, uTime, 1.7);
        vec2 r2 = auraRainRipples(xz * 1.48 + vec2(5.3, -2.9), uTime * 1.18 + 0.7, 17.3);
        rippleGrad = (r1 * 0.68 + r2 * 0.32) * puddle * uRippleStrength;
      }

      // Blend flat mirror normal in puddles with microN on dry/damp rock
      vec3 N = normalize(mix(microN, vec3(rippleGrad.x * 0.28, 1.0, rippleGrad.y * 0.28), puddle));
      float NdotV = clamp(dot(N, V), 0.0, 1.0);

      // Sample true planar Reflector texture with safe projective division
      vec2 baseRefUv = vUv.xy / max(vUv.w, 0.0001);
      vec2 rippleOffset = rippleGrad * 0.018;
      vec2 roughOffset = microN.xz * (0.010 * (1.0 - wetness));
      vec2 refUv = clamp(baseRefUv + rippleOffset + roughOffset, vec2(0.002), vec2(0.998));

      vec3 reflSharp = texture2D(tDiffuse, refUv).rgb;

      // Soft multi-tap blur outside mirror puddles so dry/damp stone gives glossy bounce, not fake ice!
      float blurSpread = mix(0.0065, 0.0007, wetness);
      vec3 reflBlur = (
        reflSharp +
        texture2D(tDiffuse, clamp(refUv + vec2( blurSpread, 0.0), vec2(0.002), vec2(0.998))).rgb +
        texture2D(tDiffuse, clamp(refUv + vec2(-blurSpread, 0.0), vec2(0.002), vec2(0.998))).rgb +
        texture2D(tDiffuse, clamp(refUv + vec2(0.0,  blurSpread), vec2(0.002), vec2(0.998))).rgb +
        texture2D(tDiffuse, clamp(refUv + vec2(0.0, -blurSpread), vec2(0.002), vec2(0.998))).rgb
      ) * 0.2;

      vec3 reflRaw = mix(reflBlur, reflSharp, clamp(puddle * 0.92 + marbleSheen * 0.45, 0.0, 1.0));
      // Soft HDR shoulder so bright lanterns / eclipse corona never blow out the entire floor white
      vec3 reflCol = reflRaw / (vec3(1.0) + reflRaw * 0.34);

      // Base surface albedo with darkened wet rim halo & deep mortar crevices
      vec3 dryAlbedo = mix(uBaseColor, uAccentColor, albedoMix);
      dryAlbedo *= (1.0 - seamMask * 0.56);
      // Capillary darkening where dry rock meets puddles (the secret to photoreal wet ground!)
      dryAlbedo *= mix(1.0, 0.46, clamp(wetRim * 0.85 + puddle * 0.3, 0.0, 0.92));

      // Simple directional + hemisphere lighting keeping dry slabs rich and legible
      vec3 keyDir = normalize(vec3(-0.35, 0.78, -0.52));
      float keyDiff = max(dot(N, keyDir), 0.0);
      vec3 keyLight = mix(vec3(0.42, 0.54, 0.78), vec3(0.86, 0.92, 1.0), uLightningFlash * 0.85);
      vec3 hemiFill = mix(uBaseColor * 0.45, uFogColor * 0.92, 0.58);
      vec3 litDry = dryAlbedo * (hemiFill * 1.15 + keyLight * keyDiff * 0.82);

      // Crisp specular highlight on damp rock edges & expanding ripple crests
      vec3 H = normalize(keyDir + V);
      float specExp = mix(24.0, 160.0, wetness);
      float spec = pow(max(0.0, dot(N, H)), specExp) * mix(0.08, 0.65, wetness);
      litDry += keyLight * spec * (0.65 + uLightningFlash * 1.65);

      // Physically inspired Fresnel reflection blend
      float f0 = mix(0.025, 0.14, wetness);
      float fres = f0 + (1.0 - f0) * pow(max(0.0, 1.0 - NdotV), 3.9);
      float wetReflectWeight = clamp(
        (puddle * 0.92 + marbleSheen * 0.58 + wetRim * 0.14) * uReflectionStrength * (0.38 + fres * 0.82),
        0.0,
        0.84
      );
      // Subtle bass pulse ripple sheen on ultra-dramatic beats
      wetReflectWeight = clamp(wetReflectWeight + puddle * uSubBass * 0.06, 0.0, 0.88);

      vec3 tint = mix(vec3(1.0), color, 0.12);
      vec3 combined = mix(litDry, reflCol * tint * 1.06, wetReflectWeight);

      // Distant sheet-lightning reflection lift across puddles
      combined += vec3(0.32, 0.48, 0.78) * uLightningFlash * (0.14 + puddle * 0.34);

      // Soft exponential-squared distance fog + horizon radial fade merging into DynamicSkyDome
      float fogFactor = 1.0 - exp(-pow(max(0.0, viewDist * uFogDensity), 2.0));
      float edgeDist = length(xz) / max(1.0, uFloorHalfSize);
      float edgeFade = smoothstep(0.68, 0.98, edgeDist);
      float mistReveal = smoothstep(5.0, 22.0, viewDist) * uFogSilhouette * 0.52;
      float totalFog = clamp(max(fogFactor, edgeFade) + mistReveal, 0.0, 1.0);

      vec3 finalCol = mix(combined, uFogColor, totalFog);

      gl_FragColor = vec4(finalCol, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};
