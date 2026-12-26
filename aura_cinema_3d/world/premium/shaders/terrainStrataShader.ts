/**
 * Layer 1 & 2 GLSL Shader: Procedural Triplanar Slope & Elevation Strata Material.
 * Pure WebGL2-safe GLSL (3-octave max fbm, initialized outputs, zero X4000 warnings).
 * Automatically blends layered rock strata on steep faces, lush moss/meadow on flat ledges,
 * and crisp alpine snow caps above uSnowLine.
 */

export const TERRAIN_STRATA_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const TERRAIN_STRATA_FRAG = /* glsl */ `
  uniform vec3 uRockColor;
  uniform vec3 uMossColor;
  uniform vec3 uSnowColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uSkyFillColor;
  uniform vec3 uHazeColor;
  uniform float uSnowLineY;
  uniform float uHazeStrength;
  uniform float uAmbientBoost;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  float tHash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float tNoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = tHash21(i);
    float b = tHash21(i + vec2(1.0, 0.0));
    float c = tHash21(i + vec2(0.0, 1.0));
    float d = tHash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float tFbm3(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * tNoise2(p);
      p = p * 2.06 + vec2(11.3, 27.1);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 up = vec3(0.0, 1.0, 0.0);
    float slopeUp = clamp(dot(n, up), 0.0, 1.0);

    // Triplanar-style projected strata noise (zero UV stretching on steep cliffs)
    float wX = abs(n.x);
    float wY = abs(n.y);
    float wZ = abs(n.z);
    float wSum = max(wX + wY + wZ, 0.0001);
    vec3 triW = vec3(wX, wY, wZ) / wSum;

    float strataX = tFbm3(vec2(vWorldPos.z * 0.24, vWorldPos.y * 0.42));
    float strataZ = tFbm3(vec2(vWorldPos.x * 0.24, vWorldPos.y * 0.42));
    float topNoise = tFbm3(vWorldPos.xz * 0.22);
    float rockDetail = strataX * triW.x + topNoise * triW.y + strataZ * triW.z;

    // Sedimentary cliff bands + dark vertical water-worn fissures
    float bands = 0.5 + 0.5 * sin(vWorldPos.y * 2.2 + rockDetail * 5.2);
    float fissure = smoothstep(0.28, 0.62, tFbm3(vec2(vWorldPos.x * 0.55 + vWorldPos.z * 0.55, vWorldPos.y * 0.16)));
    vec3 rockCol = uRockColor * mix(0.62, 1.24, rockDetail);
    rockCol = mix(rockCol * 0.72, rockCol * 1.12, bands * 0.55 + 0.25);
    rockCol *= mix(0.70, 1.0, fissure);

    // Lush mossy ledges & alpine meadow base
    float mossVar = tFbm3(vWorldPos.xz * 0.36 + vec2(4.2, -7.1));
    vec3 mossCol = uMossColor * mix(0.74, 1.28, mossVar);

    // Blend rock vs moss by slope (steep faces stay exposed rock)
    float rockMask = 1.0 - smoothstep(0.56, 0.76, slopeUp + (rockDetail - 0.5) * 0.18);
    vec3 albedo = mix(mossCol, rockCol, rockMask);

    // Crisp wind-swept snow caps above snowLineY (clinging to upper ledges)
    float snowNoise = tFbm3(vWorldPos.xz * 0.19 + vec2(vWorldPos.y * 0.08, 1.7));
    float altMask = smoothstep(uSnowLineY - 2.4, uSnowLineY + 2.6, vWorldPos.y + (snowNoise - 0.5) * 3.8);
    float snowSlope = smoothstep(0.42, 0.70, slopeUp + (snowNoise - 0.45) * 0.22);
    float snowMask = clamp(altMask * snowSlope, 0.0, 1.0);
    vec3 snowTint = mix(uSnowColor * 0.90, uSnowColor * 1.06, snowNoise);
    albedo = mix(albedo, snowTint, snowMask);

    // Crisp directional lighting + hemisphere sky fill + subtle crevice AO
    vec3 sunD = normalize(uSunDir);
    float ndl = max(dot(n, sunD), 0.0);
    float wrap = max(0.0, (dot(n, sunD) + 0.28) / 1.28);
    float hemi = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
    float ao = mix(0.58, 1.0, clamp(0.4 + slopeUp * 0.45 + rockDetail * 0.35, 0.0, 1.0));

    vec3 lighting = uSkyFillColor * mix(0.28, 0.68, hemi) * uAmbientBoost
      + uSunColor * (ndl * 0.92 + wrap * 0.24);
    vec3 col = albedo * lighting * ao;

    // Gentle snow peak glint catching low sunlight
    if (snowMask > 0.1) {
      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      vec3 halfV = normalize(sunD + viewDir);
      float glint = pow(max(dot(n, halfV), 0.0), 18.0) * 0.28 * snowMask;
      col += uSunColor * glint;
    }

    // Distance-only aerial perspective (never white-washes upper peaks!)
    float dist = length(cameraPosition - vWorldPos);
    float haze = smoothstep(16.0, 72.0, dist) * uHazeStrength;
    float lowMask = 1.0 - smoothstep(4.0, 26.0, vWorldPos.y) * 0.45;
    col = mix(col, uHazeColor, clamp(haze * lowMask, 0.0, 0.58));

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
