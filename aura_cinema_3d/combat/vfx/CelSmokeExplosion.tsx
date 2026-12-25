import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {ActiveScarState, ActiveVfxWindow} from '../types';
import {
  clamp01,
  getElementTheme,
  hashString,
  mulberry32,
  smoothstep01,
} from './ElementalThemes';

export interface CelSmokeExplosionProps {
  activeScars: ActiveScarState[];
  activeVfx: ActiveVfxWindow[];
  vfxAnimTime: number;
  rawFrame: number;
}

const MAX_CLUSTERS = 5;
const PUFFS_PER_CLUSTER = 20;

const CEL_SMOKE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uDisplacement;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  varying float vLocalY;
  varying float vSeed;

  void main() {
    float instSeed = 0.0;
    #ifdef USE_INSTANCING
      vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      instSeed = fract(sin(dot(vec2(instOrigin.x + instOrigin.y, instOrigin.z - instOrigin.y), vec2(12.9898, 78.233))) * 43758.5453);
    #endif

    // Subtle organic boiling puff contour using bounded trig harmonics
    float wobble = sin(position.x * 3.1 + uTime * 2.2 + instSeed * 6.2831)
      * cos(position.y * 2.9 - uTime * 1.8 + instSeed * 4.1)
      + 0.45 * sin(position.z * 3.6 + uTime * 2.6 - instSeed * 5.3);
    vec3 displaced = position + normal * (wobble * uDisplacement);

    vec4 localPos = vec4(displaced, 1.0);
    vec3 worldN = normal;
    #ifdef USE_INSTANCING
      vec4 instPos = instanceMatrix * localPos;
      worldN = mat3(instanceMatrix) * normal;
    #else
      vec4 instPos = localPos;
    #endif

    vec4 worldPos = modelMatrix * instPos;
    vec4 mvPos = viewMatrix * worldPos;
    vWorldNormal = normalize(mat3(modelMatrix) * worldN);
    vViewDir = normalize(-mvPos.xyz);
    vLocalY = position.y;
    vSeed = instSeed;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const CEL_SMOKE_FRAG = /* glsl */ `
  uniform vec3 uLitColor;
  uniform vec3 uMidColor;
  uniform vec3 uDarkColor;
  uniform vec3 uRimColor;
  uniform vec3 uLightDir;
  uniform float uOpacity;
  uniform float uHeat;
  varying vec3 vWorldNormal;
  varying vec3 vViewDir;
  varying float vLocalY;
  varying float vSeed;

  void main() {
    vec3 n = normalize(vWorldNormal);
    vec3 v = normalize(vViewDir);
    vec3 l = normalize(uLightDir);

    float ndl = dot(n, l) * 0.5 + 0.5;
    float verticalShade = smoothstep(-0.85, 0.75, vLocalY);
    float lightVal = clamp(ndl * 0.68 + verticalShade * 0.36 + (vSeed - 0.5) * 0.08, 0.0, 1.0);

    // Crisp quantized 3-band anime cel ramp (bright lit edge + mid body + dark stylized underside)
    float bandMid = smoothstep(0.30, 0.36, lightVal);
    float bandLit = smoothstep(0.68, 0.74, lightVal);
    vec3 col = mix(uDarkColor, uMidColor, bandMid);
    col = mix(col, uLitColor, bandLit);

    // Stylized underside element / lava bounce + grazing Fresnel rim highlight
    float fres = pow(max(0.0, 1.0 - abs(dot(n, v))), 2.35);
    float bottomGlow = smoothstep(0.25, -0.82, n.y) * (0.35 + uHeat * 0.65);
    float rimMask = smoothstep(0.45, 0.72, fres);
    col += uRimColor * (rimMask * (0.38 + uHeat * 0.42) + bottomGlow * (0.35 + uHeat * 0.55));

    // Slightly softer edges keep clusters airy rather than harsh flat stickers
    float edgeAlpha = mix(0.88, 1.0, smoothstep(0.1, 0.65, abs(dot(n, v))));
    float alpha = clamp(uOpacity * edgeAlpha, 0.0, 0.90);

    gl_FragColor = vec4(col, alpha);
  }
`;

const FLASH_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLASH_RING_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  uniform float uProgress;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float outer = smoothstep(uProgress + 0.14, uProgress, r);
    float inner = smoothstep(uProgress - 0.28, uProgress - 0.04, r);
    float band = outer * inner;
    float core = smoothstep(uProgress + 0.04, uProgress - 0.02, r) * smoothstep(uProgress - 0.10, uProgress - 0.03, r);
    vec3 col = mix(uColor, uCoreColor, clamp(core * 1.4, 0.0, 1.0));
    float alpha = clamp((band * 0.72 + core * 0.45) * uOpacity, 0.0, 0.92);
    gl_FragColor = vec4(col * 1.5, alpha);
  }
`;

interface PuffSeed {
  angle: number;
  radialFactor: number;
  riseSpeed: number;
  baseScale: number;
  heightOffset: number;
  spinSpeed: number;
  delay: number;
}

interface ClusterEvent {
  id: string;
  position: [number, number, number];
  ageFrames: number;
  durationFrames: number;
  radius: number;
  lavaGlow: boolean;
  element: ActiveScarState['element'];
  heat: number;
  seed: number;
  isDashDust: boolean;
}

interface ClusterPoolSlot {
  smokeMat: THREE.ShaderMaterial;
  ringMat: THREE.ShaderMaterial;
  flashMat: THREE.MeshBasicMaterial;
  puffs: PuffSeed[];
}

function generatePuffSeeds(seed: number): PuffSeed[] {
  const rng = mulberry32(seed);
  return Array.from({length: PUFFS_PER_CLUSTER}, (_, i) => {
    const ringAngle = (i / PUFFS_PER_CLUSTER) * Math.PI * 2 + (rng() - 0.5) * 0.48;
    const isUpperCrown = i % 4 === 0;
    return {
      angle: ringAngle,
      radialFactor: isUpperCrown ? 0.42 + rng() * 0.42 : 0.72 + rng() * 0.62,
      riseSpeed: isUpperCrown ? 1.45 + rng() * 0.85 : 0.65 + rng() * 0.65,
      baseScale: isUpperCrown ? 0.68 + rng() * 0.42 : 0.48 + rng() * 0.48,
      heightOffset: isUpperCrown ? 0.55 + rng() * 0.45 : 0.08 + rng() * 0.35,
      spinSpeed: (rng() - 0.5) * 1.6,
      delay: rng() * 0.14,
    };
  });
}

/**
 * Stepped 3-band cel-shaded anime smoke explosions & crater billowing clusters.
 * Expands radially in an open ring so fighters inside remain clearly readable on aftermath.
 */
export const CelSmokeExplosion: React.FC<CelSmokeExplosionProps> = ({
  activeScars,
  activeVfx,
  vfxAnimTime,
  rawFrame,
}) => {
  const groupRefs = useRef<Array<THREE.Group | null>>([]);
  const instRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const flashRefs = useRef<Array<THREE.Mesh | null>>([]);
  const ringRefs = useRef<Array<THREE.Mesh | null>>([]);

  const sharedPuffGeo = useMemo(() => new THREE.SphereGeometry(1, 16, 12), []);
  const sharedFlashGeo = useMemo(() => new THREE.SphereGeometry(1, 16, 12), []);
  const sharedRingGeo = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const scratchColA = useMemo(() => new THREE.Color(), []);
  const scratchColB = useMemo(() => new THREE.Color(), []);

  const slots = useMemo<ClusterPoolSlot[]>(() => {
    return Array.from({length: MAX_CLUSTERS}, (_, idx) => {
      const smokeMat = new THREE.ShaderMaterial({
        vertexShader: CEL_SMOKE_VERT,
        fragmentShader: CEL_SMOKE_FRAG,
        uniforms: {
          uTime: {value: 0},
          uDisplacement: {value: 0.11},
          uLitColor: {value: new THREE.Color('#c7d5e6')},
          uMidColor: {value: new THREE.Color('#47586e')},
          uDarkColor: {value: new THREE.Color('#161e2b')},
          uRimColor: {value: new THREE.Color('#3bd6ff')},
          uLightDir: {value: new THREE.Vector3(0.45, 0.85, 0.35).normalize()},
          uOpacity: {value: 0},
          uHeat: {value: 0},
        },
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
      });

      const ringMat = new THREE.ShaderMaterial({
        vertexShader: FLASH_RING_VERT,
        fragmentShader: FLASH_RING_FRAG,
        uniforms: {
          uColor: {value: new THREE.Color('#ff8030')},
          uCoreColor: {value: new THREE.Color('#fff7d6')},
          uProgress: {value: 0.1},
          uOpacity: {value: 0},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const flashMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#fff0cf'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      return {
        smokeMat,
        ringMat,
        flashMat,
        puffs: generatePuffSeeds(9103 + idx * 733),
      };
    });
  }, []);

  useEffect(() => {
    return () => {
      sharedPuffGeo.dispose();
      sharedFlashGeo.dispose();
      sharedRingGeo.dispose();
      for (const s of slots) {
        s.smokeMat.dispose();
        s.ringMat.dispose();
        s.flashMat.dispose();
      }
    };
  }, [slots, sharedPuffGeo, sharedFlashGeo, sharedRingGeo]);

  // Combine crater scars and explicit cel_smoke / dash_dust VFX windows deterministically
  const events: ClusterEvent[] = [];
  for (const scar of activeScars) {
    if (scar.ageFrames >= 0 && scar.ageFrames < 46) {
      events.push({
        id: `scar_${scar.id}`,
        position: scar.position,
        ageFrames: scar.ageFrames,
        durationFrames: 46,
        radius: Math.max(1.05, scar.craterRadius * 0.86),
        lavaGlow: scar.lavaGlow,
        element: scar.element,
        heat: clamp01(scar.heat),
        seed: scar.seed,
        isDashDust: false,
      });
    }
  }
  for (const vfx of activeVfx) {
    if (vfx.cue === 'cel_smoke' || vfx.cue === 'dash_dust') {
      const dur = Math.max(10, vfx.endFrame - vfx.startFrame);
      const isDash = vfx.cue === 'dash_dust';
      events.push({
        id: `vfx_${vfx.beatId}_${vfx.cue}`,
        position: isDash ? vfx.origin : vfx.target,
        ageFrames: vfx.ageFrames,
        durationFrames: isDash ? Math.min(dur, 36) : Math.max(dur, 48),
        radius: isDash ? 0.95 : 1.75 + vfx.intensity * 1.1,
        lavaGlow: vfx.element === 'crimson_flame' || vfx.element === 'solar_gold',
        element: vfx.element,
        heat: clamp01((1 - vfx.progress) * vfx.intensity),
        seed: hashString(vfx.beatId),
        isDashDust: isDash,
      });
    }
  }

  // Prioritize newest explosions so recent hits never drop out of pool
  events.sort((a, b) => a.ageFrames - b.ageFrames);

  useLayoutEffect(() => {
    void rawFrame;
    for (let slotIdx = 0; slotIdx < MAX_CLUSTERS; slotIdx++) {
      const grp = groupRefs.current[slotIdx];
      const inst = instRefs.current[slotIdx];
      const flash = flashRefs.current[slotIdx];
      const ring = ringRefs.current[slotIdx];
      const slot = slots[slotIdx];
      if (!grp || !inst || !slot) continue;

      if (slotIdx >= events.length) {
        grp.visible = false;
        continue;
      }

      const ev = events[slotIdx];
      const p = clamp01(ev.ageFrames / Math.max(1, ev.durationFrames));
      if (p >= 1.0) {
        grp.visible = false;
        continue;
      }

      const theme = getElementTheme(ev.element);
      const easeOut = 1 - Math.pow(1 - p, 2.7);
      const fadeIn = smoothstep01(0.0, 0.08, p);
      const fadeOut = 1 - smoothstep01(ev.isDashDust ? 0.35 : 0.36, 1.0, p);
      const baseOpacity = clamp01(fadeIn * fadeOut * (ev.isDashDust ? 0.42 : 0.56));

      grp.visible = baseOpacity > 0.015;
      grp.position.set(ev.position[0], 0, ev.position[2]);

      const rimHex = ev.lavaGlow && !ev.isDashDust ? '#ff6a1a' : theme.primaryHex;
      // Stylized anime smoke tint: light smoky cool-grey tinted subtly by element
      scratchColA.set('#c4cedb').lerp(scratchColB.set(theme.lightHex), 0.24);
      slot.smokeMat.uniforms.uLitColor.value.copy(scratchColA);
      scratchColA.set('#445266').lerp(scratchColB.set(theme.smokeTintHex), 0.55);
      slot.smokeMat.uniforms.uMidColor.value.copy(scratchColA);
      scratchColA.set('#141924').lerp(scratchColB.set(theme.darkHex), 0.45);
      slot.smokeMat.uniforms.uDarkColor.value.copy(scratchColA);
      slot.smokeMat.uniforms.uRimColor.value.set(rimHex);
      slot.smokeMat.uniforms.uTime.value = vfxAnimTime + (ev.seed % 17) * 0.37;
      slot.smokeMat.uniforms.uDisplacement.value = ev.isDashDust ? 0.09 : 0.13;
      slot.smokeMat.uniforms.uOpacity.value = baseOpacity;
      slot.smokeMat.uniforms.uHeat.value = ev.isDashDust ? ev.heat * 0.4 : ev.heat;

      const puffSeeds = slot.puffs;
      const seedTwist = (ev.seed % 628) * 0.01;
      for (let i = 0; i < PUFFS_PER_CLUSTER; i++) {
        const ps = puffSeeds[i];
        const localP = clamp01((p - ps.delay) / Math.max(0.2, 1 - ps.delay));
        const expand = 1 - Math.pow(1 - localP, 2.3);
        const angle = ps.angle + seedTwist + localP * ps.spinSpeed * 0.55;

        // Billow OUTWARD into an open donut ring so fighters stay clearly readable!
        const minRing = ev.isDashDust ? 0.55 : 0.98;
        const maxRing = ev.isDashDust ? 1.95 : 2.65;
        const dist = ev.radius * ps.radialFactor * (minRing + expand * (maxRing - minRing));
        const heightScale = ev.isDashDust ? 0.28 : 0.88;
        const py = ps.heightOffset * (ev.isDashDust ? 0.25 : 0.52) + expand * ps.riseSpeed * heightScale;

        // Grow briskly at impact, shrink gracefully to zero on dissolve
        const grow = smoothstep01(0.0, 0.16, localP);
        const shrink = 1 - smoothstep01(0.42, 1.0, localP);
        const s = Math.max(0.001, ps.baseScale * (ev.isDashDust ? 0.36 : 0.46 + ev.radius * 0.16) * grow * shrink);

        dummy.position.set(Math.cos(angle) * dist, py, Math.sin(angle) * dist);
        dummy.rotation.set(
          localP * 1.1 + i * 0.7,
          angle + localP * 0.8,
          localP * 0.6 + i * 0.4,
        );
        dummy.scale.set(s * 1.08, s * (ev.isDashDust ? 0.68 : 0.96), s);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;

      // Early glowing core flash underneath during impact burst frames (0..14)
      if (flash) {
        const flashLife = 1 - smoothstep01(0, ev.isDashDust ? 5 : 10, ev.ageFrames);
        flash.visible = flashLife > 0.02 && !ev.isDashDust;
        if (flash.visible) {
          const fr = 0.35 + (1 - flashLife) * ev.radius * 0.72;
          flash.position.set(0, 0.36, 0);
          flash.scale.set(fr, fr * 0.48, fr);
          slot.flashMat.color.set(ev.lavaGlow ? '#ffd8a8' : theme.coreHex);
          slot.flashMat.opacity = flashLife * 0.42;
        }
      }

      // Expanding ground shockwave dust/energy ring
      if (ring) {
        const ringFade = 1 - smoothstep01(0.0, ev.isDashDust ? 0.45 : 0.58, p);
        ring.visible = ringFade > 0.02;
        if (ring.visible) {
          const rSize = ev.radius * (2.6 + easeOut * (ev.isDashDust ? 1.8 : 4.2));
          ring.position.set(0, 0.07, 0);
          ring.rotation.set(-Math.PI / 2, 0, 0);
          ring.scale.set(rSize, rSize, 1);
          slot.ringMat.uniforms.uColor.value.set(rimHex);
          slot.ringMat.uniforms.uCoreColor.value.set(theme.coreHex);
          slot.ringMat.uniforms.uProgress.value = 0.16 + easeOut * 0.76;
          slot.ringMat.uniforms.uOpacity.value = ringFade * (ev.isDashDust ? 0.55 : 0.85);
        }
      }
    }
  });

  return (
    <group name="cel_smoke_explosion_pool">
      {slots.map((slot, idx) => (
        <group
          key={idx}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          visible={false}
        >
          <instancedMesh
            ref={(el) => {
              instRefs.current[idx] = el;
            }}
            args={[sharedPuffGeo, slot.smokeMat, PUFFS_PER_CLUSTER]}
            frustumCulled={false}
            renderOrder={14}
          />
          <mesh
            ref={(el) => {
              flashRefs.current[idx] = el;
            }}
            geometry={sharedFlashGeo}
            material={slot.flashMat}
            visible={false}
            renderOrder={15}
          />
          <mesh
            ref={(el) => {
              ringRefs.current[idx] = el;
            }}
            geometry={sharedRingGeo}
            material={slot.ringMat}
            visible={false}
            renderOrder={12}
          />
        </group>
      ))}
    </group>
  );
};
