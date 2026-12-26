import {AURA_NOISE_GLSL} from './weatheringPatch';

export const CELESTIAL_MODE_INDEX = {
  none: 0,
  moon: 1,
  crimson_eclipse: 2,
  sun: 3,
} as const;

export const SKY_DOME_VERT = /* glsl */ `
  varying vec3 vWorldDir;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SKY_DOME_FRAG = /* glsl */ `
  uniform vec3 uSkyTop;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uTime;
  uniform float uLightningFlash;
  uniform float uFogSilhouette;
  uniform int uCelestialMode;
  uniform vec3 uCelestialDir;

  varying vec3 vWorldDir;

  ${AURA_NOISE_GLSL}

  void main() {
    vec3 dir = normalize(vWorldDir);
    float y = dir.y;

    // Multi-stop cinematic atmospheric gradient (nadir -> horizon haze -> storm mid -> zenith)
    float horizonBand = exp(-pow(max(0.0, abs(y) * 4.4), 1.35));
    float upT = clamp(max(0.0, y), 0.0, 1.0);
    vec3 grad = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.34, upT));
    grad = mix(grad, uSkyTop, smoothstep(0.28, 0.92, upT));

    // Slightly darken nadir below horizon so puddle grazing angles stay rich and grounded
    if (y < 0.0) {
      grad = mix(uSkyHorizon * 0.68, uSkyTop * 0.32, clamp(-y * 2.2, 0.0, 1.0));
    }

    // Subtle twinkling pinpoint starfield only for cool night skies
    float stars = 0.0;
    if (y > 0.04 && uCelestialMode != 2 && uCelestialMode != 3) {
      vec2 starGrid = (dir.xz / max(y + 0.25, 0.05)) * 85.0;
      vec2 starUv = floor(starGrid);
      vec2 starLocal = fract(starGrid) - 0.5;
      float sRand = auraHash21(starUv);
      if (sRand > 0.986) {
        vec2 starOff = (auraHash22(starUv + 4.7) - 0.5) * 0.5;
        float d = length(starLocal - starOff);
        float dotMask = smoothstep(0.16, 0.02, d);
        float twinkle = 0.62 + 0.38 * sin(uTime * 2.1 + sRand * 92.0);
        stars = dotMask * twinkle * smoothstep(0.04, 0.32, y);
      }
    }
    grad += vec3(0.82, 0.90, 1.0) * stars * 0.65;

    // Perspective-foreshortened volumetric cloud canopy
    float cloudMask = 0.0;
    float cloudRim = 0.0;
    float cloudDensity = 0.0;
    if (y > -0.02) {
      float projDenom = max(y, 0.0) + 0.19;
      vec2 cUvBase = dir.xz / projDenom;

      // Broad slow storm banks
      vec2 uv1 = cUvBase * 0.44 + vec2(uTime * 0.016, -uTime * 0.008);
      float n1 = auraFbm2D(uv1);

      // Faster billowing mid-layer clouds
      vec2 uv2 = cUvBase * 0.86 + vec2(-uTime * 0.029, uTime * 0.013) + vec2(n1 * 0.38, -n1 * 0.22);
      float n2 = auraFbm2D(uv2);

      // Fine drifting upper wisps
      vec2 uv3 = cUvBase * 1.72 + vec2(uTime * 0.042, uTime * 0.017);
      float n3 = auraFbm2D(uv3);

      cloudDensity = n1 * 0.56 + n2 * 0.32 + n3 * 0.12;
      float horizonFade = smoothstep(-0.01, 0.16, y);
      cloudMask = smoothstep(0.38, 0.72, cloudDensity) * horizonFade;
      // Thin edge rim catches moonlight / crimson eclipse scatter / lightning
      cloudRim = smoothstep(0.30, 0.50, cloudDensity) * (1.0 - smoothstep(0.50, 0.76, cloudDensity)) * horizonFade;
    }

    // Celestial body angle & dramatic framing
    vec3 cDir = normalize(uCelestialDir);
    float cosA = clamp(dot(dir, cDir), -0.99999, 0.99999);
    float angDist = acos(cosA);

    vec3 celestialGlow = vec3(0.0);
    vec3 celestialDisc = vec3(0.0);
    float moonDiscMask = 0.0;
    vec3 scatterCol = mix(uSkyHorizon, vec3(0.65, 0.80, 1.0), 0.35);

    if (uCelestialMode == 1) {
      // Luminous full moon with procedural crater relief + Rayleigh cool halo
      float radius = 0.068;
      moonDiscMask = 1.0 - smoothstep(radius - 0.004, radius + 0.004, angDist);
      float crater = auraFbm2D((dir.xy - cDir.xy) * 26.0 + vec2(3.1, -1.7));
      float moonShade = mix(0.68, 1.15, crater);
      celestialDisc = vec3(0.92, 0.96, 1.0) * moonShade * 1.65;
      float halo = exp(-angDist * 5.8) * 0.58 + exp(-angDist * 14.5) * 0.48;
      celestialGlow = vec3(0.46, 0.66, 0.98) * halo;
      scatterCol = vec3(0.58, 0.76, 1.0);
    } else if (uCelestialMode == 2) {
      // Iconic Berserk / Arcane Crimson Eclipse: pitch-black core + burning corona plasma
      float radius = 0.088;
      float core = 1.0 - smoothstep(radius - 0.004, radius + 0.003, angDist);
      float flareAngle = atan(dir.y - cDir.y, dir.x - cDir.x + 0.00001);
      // Sample on a unit circle so solar flares wrap seamlessly with zero angle seam
      vec2 flareCircle = vec2(cos(flareAngle), sin(flareAngle)) * 2.15;
      float flareNoise = auraFbm2D(flareCircle + vec2(uTime * 0.32, -uTime * 0.21 + angDist * 5.5));
      float ringDist = abs(angDist - radius);
      float innerRing = exp(-pow(max(0.0, ringDist * 95.0), 1.45));
      float flameLick = exp(-max(0.0, angDist - radius) * mix(16.0, 28.0, flareNoise)) * step(radius * 0.92, angDist);
      float bloodHalo = exp(-angDist * 4.2) * 0.72 + exp(-angDist * 10.5) * 0.55;

      vec3 coronaCol = mix(vec3(0.95, 0.08, 0.06), vec3(1.0, 0.44, 0.14), innerRing * 0.78 + flareNoise * 0.22);
      celestialGlow = coronaCol * (innerRing * 2.4 + flameLick * (0.75 + flareNoise * 0.85))
                    + vec3(0.75, 0.05, 0.08) * bloodHalo;
      celestialDisc = vec3(0.015, 0.004, 0.008) * core;
      scatterCol = vec3(0.98, 0.22, 0.16);
      grad = mix(grad, grad + vec3(0.32, 0.03, 0.05) * bloodHalo, 0.82);
    } else if (uCelestialMode == 3) {
      // Soft peaceful warm sunlit sky corona
      float radius = 0.055;
      moonDiscMask = 1.0 - smoothstep(radius - 0.008, radius + 0.010, angDist);
      celestialDisc = vec3(1.0, 0.96, 0.82) * 1.45;
      float sunHalo = exp(-angDist * 3.8) * 0.45 + exp(-angDist * 11.0) * 0.40;
      celestialGlow = vec3(1.0, 0.88, 0.62) * sunHalo;
      scatterCol = vec3(1.0, 0.92, 0.78);
    }

    // Add celestial glow & disc behind clouds so storm clouds drift dramatically across it
    vec3 skyCol = grad + celestialGlow;
    if (uCelestialMode == 1 || uCelestialMode == 3) {
      skyCol = mix(skyCol, celestialDisc, moonDiscMask * 0.96);
    } else if (uCelestialMode == 2) {
      float coreMask = 1.0 - smoothstep(0.082, 0.090, angDist);
      skyCol = mix(skyCol, vec3(0.012, 0.003, 0.006), coreMask);
    }

    // Shade drifting clouds: bright airy cumulus under sunlight vs moody indigo bellies at night
    float sunAlign = pow(max(0.0, cosA), 5.0);
    vec3 cloudShadow = uCelestialMode == 3
      ? (uSkyTop * 0.35 + vec3(0.55, 0.62, 0.72))
      : (uSkyTop * 0.46 + uSkyMid * 0.22);
    vec3 cloudEdgeLit = uCelestialMode == 3
      ? vec3(1.0, 0.97, 0.90)
      : mix(uSkyHorizon * 1.15, scatterCol * 1.45, 0.35 + sunAlign * 0.65);
    vec3 cloudCol = mix(cloudShadow, cloudEdgeLit, clamp(cloudRim * 1.15 + sunAlign * 0.32, 0.0, 1.0));

    // Distant internal storm sheet-lightning illuminating cloud undersides organically
    if (uLightningFlash > 0.005) {
      float boltZone = auraFbm2D(vec2(atan(dir.z, dir.x) * 2.2, y * 3.0 + floor(uTime * 1.5) * 3.7));
      float flashMask = smoothstep(0.32, 0.78, boltZone) * (0.45 + horizonBand * 0.65);
      vec3 lightningCol = vec3(0.62, 0.82, 1.0) * uLightningFlash * (0.42 + flashMask * 1.45);
      cloudCol += lightningCol * (0.55 + cloudRim * 1.1);
      skyCol += lightningCol * 0.28;
    }

    float eclipseClear = (uCelestialMode == 2) ? (1.0 - exp(-angDist * 9.0)) * 0.55 + 0.45 : 1.0;
    skyCol = mix(skyCol, cloudCol, clamp(cloudMask * 0.78 * eclipseClear, 0.0, 0.84));

    // Re-punch fiery eclipse ring slightly through thin cloud mist so it stays unmistakable
    if (uCelestialMode == 2) {
      float rimPunch = exp(-pow(max(0.0, abs(angDist - 0.088) * 78.0), 1.4));
      skyCol += vec3(1.0, 0.26, 0.10) * rimPunch * 0.92;
    }

    // Seamless mist horizon band fusing sky dome with ReflectiveGround distance fog
    float mistAmt = clamp(horizonBand * (0.72 + uFogSilhouette * 0.28), 0.0, 1.0);
    skyCol = mix(skyCol, mix(uSkyHorizon, uFogColor, 0.68), mistAmt * 0.78);

    gl_FragColor = vec4(skyCol, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
