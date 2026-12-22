import React, {useEffect, useMemo} from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {useThree} from '@react-three/fiber';
import {Bloom, ChromaticAberration, EffectComposer, Vignette} from '@react-three/postprocessing';
import {BlendFunction} from 'postprocessing';
import * as THREE from 'three';
import {AuraSkyAct, AuraSkyActMode} from './types';

interface SkyPalette {
  zenith: THREE.Color;
  mid: THREE.Color;
  horizon: THREE.Color;
  sunColor: THREE.Color;
  keyColor: THREE.Color;
  keyIntensity: number;
  fillColor: THREE.Color;
  fillIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  fogColor: THREE.Color;
  fogDensity: number;
  ambientIntensity: number;
  emberColor: string;
}

const SKY_PALETTES: Record<AuraSkyActMode, SkyPalette> = {
  golden_sunset: {
    zenith: new THREE.Color('#14256e'),
    mid: new THREE.Color('#2d4798'),
    horizon: new THREE.Color('#ed9858'),
    sunColor: new THREE.Color('#ffbd68'),
    keyColor: new THREE.Color('#ffe0b5'),
    keyIntensity: 2.35,
    fillColor: new THREE.Color('#6b90ff'),
    fillIntensity: 1.15,
    rimColor: new THREE.Color('#5ee4ff'),
    rimIntensity: 2.3,
    fogColor: new THREE.Color('#243875'),
    fogDensity: 0.0085,
    ambientIntensity: 0.95,
    emberColor: '#ffd28e',
  },
  purple_eclipse: {
    zenith: new THREE.Color('#14082e'),
    mid: new THREE.Color('#3f1c75'),
    horizon: new THREE.Color('#9f3f85'),
    sunColor: new THREE.Color('#a45cff'),
    keyColor: new THREE.Color('#e2c8ff'),
    keyIntensity: 2.25,
    fillColor: new THREE.Color('#6c5ce7'),
    fillIntensity: 1.05,
    rimColor: new THREE.Color('#f5bd33'),
    rimIntensity: 2.8,
    fogColor: new THREE.Color('#241247'),
    fogDensity: 0.011,
    ambientIntensity: 0.85,
    emberColor: '#d99dff',
  },
  crimson_apocalypse: {
    zenith: new THREE.Color('#260712'),
    mid: new THREE.Color('#781224'),
    horizon: new THREE.Color('#e84a32'),
    sunColor: new THREE.Color('#ff5538'),
    keyColor: new THREE.Color('#ffb8a8'),
    keyIntensity: 2.55,
    fillColor: new THREE.Color('#5a7dff'),
    fillIntensity: 0.92,
    rimColor: new THREE.Color('#29e2ff'),
    rimIntensity: 3.1,
    fogColor: new THREE.Color('#3c0f1b'),
    fogDensity: 0.010,
    ambientIntensity: 0.86,
    emberColor: '#ff7b52',
  },
};

function sampleSkyState(skyActs: AuraSkyAct[] | undefined, frame: number) {
  if (!skyActs || skyActs.length === 0) {
    const p = SKY_PALETTES.golden_sunset;
    return {
      ...p,
      zenith: p.zenith.clone(),
      mid: p.mid.clone(),
      horizon: p.horizon.clone(),
      sunColor: p.sunColor.clone(),
      keyColor: p.keyColor.clone(),
      fillColor: p.fillColor.clone(),
      rimColor: p.rimColor.clone(),
      fogColor: p.fogColor.clone(),
      eclipseWeight: 0,
      ashRainWeight: 0,
    };
  }
  let currentIdx = 0;
  for (let i = 0; i < skyActs.length; i++) {
    if (frame >= skyActs[i].startFrame) currentIdx = i;
  }
  const cur = skyActs[currentIdx];
  const prev = currentIdx > 0 ? skyActs[currentIdx - 1] : cur;
  const blend = Math.max(1, cur.blendFrames ?? 18);
  const tRaw = currentIdx > 0 ? (frame - cur.startFrame) / blend : 1;
  const t = Math.max(0, Math.min(1, tRaw));
  const smooth = t * t * (3 - 2 * t);

  const a = SKY_PALETTES[prev.mode];
  const b = SKY_PALETTES[cur.mode];
  const lerpNum = (x: number, y: number) => x + (y - x) * smooth;

  return {
    zenith: a.zenith.clone().lerp(b.zenith, smooth),
    mid: a.mid.clone().lerp(b.mid, smooth),
    horizon: a.horizon.clone().lerp(b.horizon, smooth),
    sunColor: a.sunColor.clone().lerp(b.sunColor, smooth),
    keyColor: a.keyColor.clone().lerp(b.keyColor, smooth),
    keyIntensity: lerpNum(a.keyIntensity, b.keyIntensity),
    fillColor: a.fillColor.clone().lerp(b.fillColor, smooth),
    fillIntensity: lerpNum(a.fillIntensity, b.fillIntensity),
    rimColor: a.rimColor.clone().lerp(b.rimColor, smooth),
    rimIntensity: lerpNum(a.rimIntensity, b.rimIntensity),
    fogColor: a.fogColor.clone().lerp(b.fogColor, smooth),
    fogDensity: lerpNum(a.fogDensity, b.fogDensity),
    ambientIntensity: lerpNum(a.ambientIntensity, b.ambientIntensity),
    eclipseWeight: lerpNum(prev.showEclipseSun ? 1 : 0, cur.showEclipseSun ? 1 : 0),
    ashRainWeight: lerpNum(prev.ashRain ? 1 : 0, cur.ashRain ? 1 : 0),
    emberColor: b.emberColor,
  };
}

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uSunColor;
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vWorldPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    vec3 dir = normalize(vWorldPos);
    float elev = clamp(dir.y, -0.2, 1.0);

    // Rich royal twilight gradient clamped below Bloom threshold so sky never blows out white!
    vec3 upperSky = mix(uHorizon * 0.85, uMid, smoothstep(0.0, 0.24, max(elev, 0.0)));
    upperSky = mix(upperSky, uZenith, smoothstep(0.18, 0.72, max(elev, 0.0)));

    // Warm horizon band with smooth fade BELOW horizon (zero harsh horizontal seam!)
    float horBand = exp(-pow((dir.y - 0.03) * 5.2, 2.0));
    upperSky += uHorizon * horBand * 0.24;

    // Stylized drifting anime sunset clouds
    if (dir.y > -0.02) {
      float cd = max(dir.y, 0.02);
      vec2 cuv = dir.xz / (cd + 0.28) * 1.35 + vec2(uTime * 0.015, uTime * 0.004);
      float c = noise(cuv) * 0.62 + noise(cuv * 2.4 + 3.7) * 0.38;
      float cloudMask = smoothstep(0.50, 0.78, c) * smoothstep(0.01, 0.16, dir.y) * smoothstep(0.92, 0.38, dir.y);
      vec3 cloudCol = mix(uHorizon * 0.92, uSunColor * 0.98, smoothstep(0.56, 0.86, c));
      upperSky = mix(upperSky, cloudCol, cloudMask * 0.56);
    }

    // Controlled sunset glow off-center left so characters stay 100% readable (no whiteout)
    vec3 sunDir = normalize(vec3(-0.46, 0.20, -0.86));
    float sd = max(dot(dir, sunDir), 0.0);
    upperSky += uSunColor * (pow(sd, 22.0) * 0.26 + pow(sd, 96.0) * 0.42);

    // Subtle twilight stars near zenith
    float starMask = smoothstep(0.30, 0.72, elev);
    float st = step(0.9968, hash(floor(dir.xz / max(0.10, dir.y) * 105.0)));
    upperSky += vec3(0.85, 0.92, 1.0) * st * starMask * 0.55;

    // Smooth atmospheric mist blend beneath horizon (eliminates hard flat purple line!)
    vec3 mistFloor = mix(uHorizon * 0.42, uZenith * 0.28, smoothstep(-0.02, -0.35, dir.y));
    vec3 sky = mix(mistFloor, upperSky, smoothstep(-0.08, 0.04, dir.y));

    sky = clamp(sky, 0.0, 0.96);
    gl_FragColor = vec4(sky, uOpacity);
  }
`;

export interface TwilightEnvironment3DProps {
  hdri: THREE.DataTexture | null;
  skyActs?: AuraSkyAct[];
  chromaticPulseFrames?: number[];
  spaceFactor?: number;
  dropFrame?: number;
}

export const TwilightEnvironment3D: React.FC<TwilightEnvironment3DProps> = ({
  hdri,
  skyActs,
  chromaticPulseFrames = [],
  spaceFactor = 0,
  dropFrame,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {gl, scene} = useThree();
  const timeSec = frame / fps;

  // Bind preloaded HDRI synchronously via PMREMGenerator (zero <Suspense> races!)
  useEffect(() => {
    if (!hdri) return;
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();
    const envRt = pmrem.fromEquirectangular(hdri);
    scene.environment = envRt.texture;
    return () => {
      scene.environment = null;
      envRt.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, hdri]);

  const state = sampleSkyState(skyActs, frame);

  const skyMat = useMemo(() => {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      transparent: true,
      uniforms: {
        uZenith: {value: new THREE.Color('#14256e')},
        uMid: {value: new THREE.Color('#2d4798')},
        uHorizon: {value: new THREE.Color('#ed9858')},
        uSunColor: {value: new THREE.Color('#ffbd68')},
        uTime: {value: 0},
        uOpacity: {value: 1},
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
  }, []);

  skyMat.uniforms.uZenith.value.copy(state.zenith);
  skyMat.uniforms.uMid.value.copy(state.mid);
  skyMat.uniforms.uHorizon.value.copy(state.horizon);
  skyMat.uniforms.uSunColor.value.copy(state.sunColor);
  skyMat.uniforms.uTime.value = timeSec;
  skyMat.uniforms.uOpacity.value = Math.max(0, 1 - spaceFactor * 1.15);

  // Beat-driven Chromatic Aberration pulse
  let caAmt = 0;
  const pulses = dropFrame !== undefined ? [...chromaticPulseFrames, dropFrame] : chromaticPulseFrames;
  for (const pf of pulses) {
    const dt = frame - pf;
    if (dt >= 0 && dt <= 10) {
      caAmt = Math.max(caAmt, 0.006 * Math.exp(-dt * 0.42));
    }
  }
  const caOffset = useMemo(() => new THREE.Vector2(0, 0), []);
  caOffset.set(caAmt, caAmt * 0.55);

  // Deterministic drifting twilight dust/embers (replaces drei <Sparkles> for rock-solid determinism)
  const embers = useMemo(() => {
    const arr: Array<{x: number; y: number; z: number; s: number; spd: number}> = [];
    for (let i = 0; i < 42; i++) {
      const k = i * 17.31;
      arr.push({
        x: Math.sin(k * 1.7) * 6.5,
        y: (i * 0.24) % 7.5 + 0.4,
        z: Math.cos(k * 1.3) * 12.0 - 2.0,
        s: 0.032 + (i % 3) * 0.014,
        spd: 0.35 + (i % 5) * 0.14,
      });
    }
    return arr;
  }, []);

  const rainStreaks = useMemo(() => {
    const list: Array<{x: number; y: number; z: number; speed: number}> = [];
    for (let i = 0; i < 36; i++) {
      const s = i * 19.73;
      list.push({
        x: Math.sin(s * 2.1) * 9.5,
        y: (i * 0.48) % 16,
        z: Math.cos(s * 1.3) * 14 - 4,
        speed: 9 + (i % 5) * 2.4,
      });
    }
    return list;
  }, []);

  const bgHex = spaceFactor > 0.4 ? '#02040d' : `#${state.fogColor.getHexString()}`;

  return (
    <>
      <color attach="background" args={[bgHex]} />
      {spaceFactor < 0.85 && (
        <fogExp2
          attach="fog"
          args={[state.fogColor.getHex(), state.fogDensity * (1 - spaceFactor)]}
        />
      )}

      {/* Royal Twilight-Cobalt / 3-Act Escalating Sky Dome */}
      {spaceFactor < 0.96 && (
        <mesh material={skyMat} renderOrder={-10}>
          <sphereGeometry args={[180, 32, 20]} />
        </mesh>
      )}

      {/* Distant ocean/valley mist floor below bridge level so no empty void gap ever shows */}
      {spaceFactor < 0.8 && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -4.5, -10]}>
          <planeGeometry args={[280, 280]} />
          <meshStandardMaterial color={state.fogColor} roughness={0.65} metalness={0.2} />
        </mesh>
      )}

      {/* Optional Black Eclipse Sun overhead (Act 2: purple_eclipse) */}
      {state.eclipseWeight > 0.05 && spaceFactor < 0.5 && (
        <group position={[-2.2, 24, -48]} scale={state.eclipseWeight}>
          <mesh>
            <sphereGeometry args={[5.4, 32, 32]} />
            <meshBasicMaterial color="#05020a" />
          </mesh>
          <mesh>
            <torusGeometry args={[5.65, 0.36, 12, 48]} />
            <meshBasicMaterial color="#b35eff" toneMapped={false} />
          </mesh>
          <mesh>
            <torusGeometry args={[6.25, 0.18, 10, 48]} />
            <meshBasicMaterial color="#ffbe3b" transparent opacity={0.85} toneMapped={false} />
          </mesh>
        </group>
      )}

      {/* 3-Point + Strong Back-Rim Lighting */}
      <ambientLight intensity={state.ambientIntensity} color="#d6e2ff" />
      <hemisphereLight args={['#94b8ff', '#281e3a', 1.2 * (1 - spaceFactor * 0.55)]} />
      <directionalLight
        position={[7, 14, 14]}
        intensity={state.keyIntensity}
        color={state.keyColor}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1}
        shadow-camera-far={55}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={20}
        shadow-camera-bottom={-10}
      />
      <directionalLight
        position={[-12, 8, 6]}
        intensity={state.fillIntensity}
        color={state.fillColor}
      />
      {/* Crisp Back-Rim separating white hair & dark coats sharply from medieval town */}
      <directionalLight
        position={[-4, 12, -16]}
        intensity={state.rimIntensity}
        color={state.rimColor}
      />

      {/* Deterministic warm dust/embers */}
      {spaceFactor < 0.7 && (
        <group>
          {embers.map((e, i) => (
            <mesh key={i} position={[e.x + Math.sin(timeSec + i) * 0.2, ((e.y + timeSec * e.spd) % 8.0) + 0.4, e.z]}>
              <sphereGeometry args={[e.s, 6, 6]} />
              <meshBasicMaterial color={state.emberColor} transparent opacity={0.78} />
            </mesh>
          ))}
        </group>
      )}

      {/* Glowing Eclipse Ash/Rain Streaks */}
      {state.ashRainWeight > 0.08 && spaceFactor < 0.5 && (
        <group>
          {rainStreaks.map((r, i) => {
            const py = 16 - ((r.y + timeSec * r.speed) % 16);
            return (
              <mesh key={i} position={[r.x + Math.sin(timeSec + i) * 0.15, py, r.z]} rotation={[0, 0, 0.14]}>
                <boxGeometry args={[0.025, 0.75, 0.025]} />
                <meshBasicMaterial
                  color={i % 2 === 0 ? '#cf7aff' : '#ffce6e'}
                  transparent
                  opacity={0.55 * state.ashRainWeight}
                  toneMapped={false}
                />
              </mesh>
            );
          })}
        </group>
      )}

      {/* Selective Post-Processing: Bloom + Vignette + Beat-Driven Chromatic Aberration */}
      <EffectComposer multisampling={0} frameBufferType={THREE.HalfFloatType}>
        <Bloom
          mipmapBlur
          luminanceThreshold={1.1}
          intensity={0.75}
          radius={0.55}
        />
        <ChromaticAberration
          blendFunction={BlendFunction.NORMAL}
          offset={caOffset}
          radialModulation={false}
          modulationOffset={0.15}
        />
        <Vignette eskil={false} offset={0.28} darkness={0.38} />
      </EffectComposer>
    </>
  );
};
