/**
 * Layer 4 & 6 GLSL Shader: Instanced Foliage Wind Sway + View-Dependent Subsurface Scattering (SSS).
 * Pure deterministic wind ripples from uTime (zero useFrame clocks, zero X4000 warnings).
 * Supports both alpha-cut foliage sprig cards (uHasMap=1) and solid curved grass/flower geometry.
 */

export const SSS_FOLIAGE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uWindAmp;
  uniform float uWindFreq;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vColor;
  varying float vTipMask;

  void main() {
    vUv = uv;
    vTipMask = clamp(uv.y, 0.0, 1.0);

    vec3 localPos = position;
    vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
    #ifdef USE_INSTANCING
      instOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    #else
      instOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    #endif

    // Rolling deterministic wind wave across world space (weighted softly to blade/frond tips)
    float phase = instOrigin.x * 0.48 + instOrigin.z * 0.36;
    float gust = sin(uTime * uWindFreq + phase) * 0.72 + cos(uTime * uWindFreq * 1.65 + phase * 1.3) * 0.28;
    float sway = gust * uWindAmp * vTipMask * vTipMask;
    localPos.x += sway;
    localPos.z += sway * 0.45;

    #ifdef USE_INSTANCING
      vec4 wp = modelMatrix * instanceMatrix * vec4(localPos, 1.0);
      vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
    #else
      vec4 wp = modelMatrix * vec4(localPos, 1.0);
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
    #endif
    vWorldPos = wp.xyz;

    #ifdef USE_INSTANCING_COLOR
      vColor = instanceColor;
    #else
      vColor = vec3(1.0);
    #endif

    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SSS_FOLIAGE_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uHasMap;
  uniform float uAlphaTest;
  uniform vec3 uBaseColor;
  uniform vec3 uTipColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uSkyFillColor;
  uniform float uTranslucency;
  uniform float uAmbientBoost;
  uniform vec3 uHazeColor;
  uniform float uHazeStrength;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec3 vColor;
  varying float vTipMask;

  void main() {
    vec4 tex = vec4(1.0);
    if (uHasMap > 0.5) {
      tex = texture2D(uMap, vUv);
      if (tex.a < uAlphaTest) discard;
    }

    vec3 gradCol = mix(uBaseColor, uTipColor, smoothstep(0.08, 0.92, vTipMask));
    vec3 albedo = gradCol * tex.rgb * vColor;

    // Two-sided normal so double-sided alpha-cut cards stay lit consistently
    vec3 n = normalize(vWorldNormal);
    if (!gl_FrontFacing) {
      n = -n;
    }

    vec3 sunD = normalize(uSunDir);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float ndl = max(dot(n, sunD), 0.0);
    float wrap = max(0.0, (dot(n, sunD) + 0.42) / 1.42);
    float baseAO = mix(0.62, 1.0, smoothstep(0.0, 0.65, vTipMask));

    // Layer 6: View-dependent Subsurface Scattering (sun shining through petals & leaves!)
    float backDot = clamp(dot(-sunD, viewDir), 0.0, 1.0);
    float sss = pow(backDot, 3.0) * uTranslucency * (0.45 + 0.55 * vTipMask);

    vec3 diffuse = uSkyFillColor * 0.48 * uAmbientBoost + uSunColor * (ndl * 0.58 + wrap * 0.46);
    vec3 col = albedo * diffuse * baseAO + albedo * uSunColor * sss * 1.15;

    float dist = length(cameraPosition - vWorldPos);
    float haze = smoothstep(14.0, 62.0, dist) * uHazeStrength;
    col = mix(col, uHazeColor, clamp(haze, 0.0, 0.52));

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
