import React, {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {ActiveVfxWindow} from '../types';
import {clamp01, getElementTheme, smoothstep01} from './ElementalThemes';

export interface AnimeEnergyBeamProps {
  activeVfx: ActiveVfxWindow[];
  vfxAnimTime: number;
  rawFrame: number;
}

const MAX_BEAMS = 3;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

const SHEATH_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SHEATH_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uLayer;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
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

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewPos);
    float ndv = abs(dot(n, v));
    float fres = pow(max(0.0, 1.0 - ndv), uLayer > 0.5 ? 1.55 : 0.9);

    // High-speed axial plasma streaks shooting along beam shaft
    float streakA = vnoise(vec2(vUv.x * 18.0, vUv.y * 5.0 - uTime * 11.0));
    float streakB = vnoise(vec2(vUv.x * 32.0 + 3.1, vUv.y * 9.0 - uTime * 18.0));
    float axial = clamp(streakA * 0.62 + streakB * 0.58, 0.0, 1.0);
    float pulse = 0.85 + 0.15 * sin(vUv.y * 18.0 - uTime * 22.0);
    float endTaper = smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.93, vUv.y);

    vec3 innerCol = mix(uPrimaryColor, uCoreColor, clamp(pow(max(0.0, ndv), 0.7) * 0.88 + 0.18, 0.0, 1.0));
    vec3 outerCol = mix(uSecondaryColor, uPrimaryColor, clamp(axial * 0.75 + fres * 0.5, 0.0, 1.0));
    outerCol = mix(outerCol, uCoreColor, clamp(pow(max(0.0, axial), 3.0) * 0.55, 0.0, 1.0));
    vec3 col = mix(innerCol, outerCol, uLayer);

    float intensity = uLayer > 0.5 ? (1.28 + axial * 0.58) : (2.35 * pulse);
    float alphaBase = uLayer > 0.5
      ? clamp((0.20 + fres * 0.62 + pow(max(0.0, axial), 2.2) * 0.42) * endTaper, 0.0, 0.78)
      : clamp((0.72 + pow(max(0.0, ndv), 1.4) * 0.28) * endTaper, 0.0, 0.98);

    gl_FragColor = vec4(col * intensity, alphaBase * uOpacity);
  }
`;

const HELIX_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HELIX_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uDirection;
  varying vec2 vUv;

  void main() {
    float flow = sin(vUv.x * 26.0 - uTime * 20.0 * uDirection) * 0.5 + 0.5;
    float hotRibbon = smoothstep(0.22, 0.88, flow);
    float tipFade = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.90, vUv.x);
    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(hotRibbon * 0.78, 0.0, 1.0));
    float alpha = clamp((0.36 + hotRibbon * 0.64) * tipFade * uOpacity, 0.0, 0.95);
    gl_FragColor = vec4(col * 1.95, alpha);
  }
`;

const IMPACT_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const IMPACT_RING_FRAG = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uCoreColor;
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 centered = vUv - 0.5;
    float r = length(centered) * 2.0;
    float ang = atan(centered.y, centered.x);
    float ripple = 0.04 * sin(ang * 8.0 + uTime * 10.0);
    float rad = 0.24 + uProgress * 0.64 + ripple;
    float outer = smoothstep(rad + 0.12, rad, r);
    float inner = smoothstep(rad - 0.20, rad - 0.02, r);
    float ring = outer * inner;
    float thin = smoothstep(rad + 0.04, rad - 0.01, r) * smoothstep(rad - 0.07, rad - 0.02, r);
    vec3 col = mix(uPrimaryColor, uCoreColor, clamp(thin * 1.25, 0.0, 1.0));
    float alpha = clamp((ring * 0.72 + thin * 0.5) * uOpacity, 0.0, 0.95);
    gl_FragColor = vec4(col * 1.75, alpha);
  }
`;

function createHelixGeometry(turns: number, radius: number, tubeRadius: number, phaseOffset: number): THREE.TubeGeometry {
  const samples = 56;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const ang = t * Math.PI * 2 * turns + phaseOffset;
    const r = radius * (0.92 + 0.14 * Math.sin(t * Math.PI));
    pts.push(new THREE.Vector3(Math.cos(ang) * r, t, Math.sin(ang) * r));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 64, tubeRadius, 6, false);
}

interface BeamSlotRefs {
  root: THREE.Group | null;
  shaft: THREE.Group | null;
  core: THREE.Mesh | null;
  sheath: THREE.Mesh | null;
  helixA: THREE.Mesh | null;
  helixB: THREE.Mesh | null;
  emitterGroup: THREE.Group | null;
  emitterCore: THREE.Mesh | null;
  emitterRings: Array<THREE.Mesh | null>;
  impactGroup: THREE.Group | null;
  impactCore: THREE.Mesh | null;
  impactDome: THREE.Mesh | null;
  impactRings: Array<THREE.Mesh | null>;
}

interface BeamMaterials {
  coreMat: THREE.ShaderMaterial;
  sheathMat: THREE.ShaderMaterial;
  helixMatA: THREE.ShaderMaterial;
  helixMatB: THREE.ShaderMaterial;
  emitterRingMats: THREE.ShaderMaterial[];
  impactRingMats: THREE.ShaderMaterial[];
  emitterCoreMat: THREE.MeshBasicMaterial;
  impactDomeMat: THREE.MeshBasicMaterial;
}

/**
 * Multi-layered helical anime energy beam: incandescent core, plasma-streaked sheath,
 * counter-rotating helical ribbons, concentric emitter charge rings, and target impact shockwaves.
 */
export const AnimeEnergyBeam: React.FC<AnimeEnergyBeamProps> = ({
  activeVfx,
  vfxAnimTime,
  rawFrame,
}) => {
  const slotRefs = useRef<BeamSlotRefs[]>(
    Array.from({length: MAX_BEAMS}, () => ({
      root: null,
      shaft: null,
      core: null,
      sheath: null,
      helixA: null,
      helixB: null,
      emitterGroup: null,
      emitterCore: null,
      emitterRings: [null, null, null],
      impactGroup: null,
      impactCore: null,
      impactDome: null,
      impactRings: [null, null],
    })),
  );

  // Shared unit geometries (oriented along +Y from 0..1 via translate!)
  const sharedGeos = useMemo(() => {
    const coreCyl = new THREE.CylinderGeometry(0.16, 0.21, 1, 16, 1, true);
    coreCyl.translate(0, 0.5, 0);
    const sheathCyl = new THREE.CylinderGeometry(0.45, 0.58, 1, 20, 1, true);
    sheathCyl.translate(0, 0.5, 0);
    const helixA = createHelixGeometry(3.2, 0.56, 0.045, 0);
    const helixB = createHelixGeometry(2.6, 0.72, 0.036, Math.PI);
    const ringPlane = new THREE.PlaneGeometry(1, 1);
    const sphere = new THREE.SphereGeometry(1, 18, 14);
    const impactDome = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
    return {coreCyl, sheathCyl, helixA, helixB, ringPlane, sphere, impactDome};
  }, []);

  const materials = useMemo<BeamMaterials[]>(() => {
    return Array.from({length: MAX_BEAMS}, () => ({
      coreMat: new THREE.ShaderMaterial({
        vertexShader: SHEATH_VERT,
        fragmentShader: SHEATH_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
          uSecondaryColor: {value: new THREE.Color('#0b75ff')},
          uCoreColor: {value: new THREE.Color('#e8fbff')},
          uTime: {value: 0},
          uOpacity: {value: 0},
          uLayer: {value: 0},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
      sheathMat: new THREE.ShaderMaterial({
        vertexShader: SHEATH_VERT,
        fragmentShader: SHEATH_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
          uSecondaryColor: {value: new THREE.Color('#0b75ff')},
          uCoreColor: {value: new THREE.Color('#e8fbff')},
          uTime: {value: 0},
          uOpacity: {value: 0},
          uLayer: {value: 1},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
      helixMatA: new THREE.ShaderMaterial({
        vertexShader: HELIX_VERT,
        fragmentShader: HELIX_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
          uCoreColor: {value: new THREE.Color('#e8fbff')},
          uTime: {value: 0},
          uOpacity: {value: 0},
          uDirection: {value: 1},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
      helixMatB: new THREE.ShaderMaterial({
        vertexShader: HELIX_VERT,
        fragmentShader: HELIX_FRAG,
        uniforms: {
          uPrimaryColor: {value: new THREE.Color('#0b75ff')},
          uCoreColor: {value: new THREE.Color('#e8fbff')},
          uTime: {value: 0},
          uOpacity: {value: 0},
          uDirection: {value: -1},
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
      emitterRingMats: [0, 1, 2].map(
        () =>
          new THREE.ShaderMaterial({
            vertexShader: IMPACT_RING_VERT,
            fragmentShader: IMPACT_RING_FRAG,
            uniforms: {
              uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
              uCoreColor: {value: new THREE.Color('#e8fbff')},
              uProgress: {value: 0.3},
              uOpacity: {value: 0},
              uTime: {value: 0},
            },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
          }),
      ),
      impactRingMats: [0, 1].map(
        () =>
          new THREE.ShaderMaterial({
            vertexShader: IMPACT_RING_VERT,
            fragmentShader: IMPACT_RING_FRAG,
            uniforms: {
              uPrimaryColor: {value: new THREE.Color('#3bd6ff')},
              uCoreColor: {value: new THREE.Color('#e8fbff')},
              uProgress: {value: 0.3},
              uOpacity: {value: 0},
              uTime: {value: 0},
            },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
          }),
      ),
      emitterCoreMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#e8fbff'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      impactDomeMat: new THREE.MeshBasicMaterial({
        color: new THREE.Color('#3bd6ff'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    }));
  }, []);

  useEffect(() => {
    return () => {
      sharedGeos.coreCyl.dispose();
      sharedGeos.sheathCyl.dispose();
      sharedGeos.helixA.dispose();
      sharedGeos.helixB.dispose();
      sharedGeos.ringPlane.dispose();
      sharedGeos.sphere.dispose();
      sharedGeos.impactDome.dispose();
      for (const m of materials) {
        m.coreMat.dispose();
        m.sheathMat.dispose();
        m.helixMatA.dispose();
        m.helixMatB.dispose();
        m.emitterCoreMat.dispose();
        m.impactDomeMat.dispose();
        for (const r of m.emitterRingMats) r.dispose();
        for (const r of m.impactRingMats) r.dispose();
      }
    };
  }, [sharedGeos, materials]);

  const scratch = useMemo(
    () => ({
      origin: new THREE.Vector3(),
      target: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
    }),
    [],
  );

  const beamWindows = activeVfx.filter((v) => v.cue === 'energy_beam');

  useLayoutEffect(() => {
    void rawFrame;
    for (let i = 0; i < MAX_BEAMS; i++) {
      const refs = slotRefs.current[i];
      const mat = materials[i];
      if (!refs.root || !mat) continue;

      if (i >= beamWindows.length) {
        refs.root.visible = false;
        continue;
      }

      const vfx = beamWindows[i];
      const theme = getElementTheme(vfx.element);
      const secTheme = vfx.secondaryElement ? getElementTheme(vfx.secondaryElement) : theme;
      const p = clamp01(vfx.progress);

      // Raise floor-anchored origins to chest/raised-hand height (+1.35m)
      scratch.origin.set(
        vfx.origin[0],
        vfx.origin[1] < 0.5 ? vfx.origin[1] + 1.35 : vfx.origin[1],
        vfx.origin[2],
      );
      scratch.target.set(
        vfx.target[0],
        vfx.target[1] < 0.5 ? vfx.target[1] + 1.28 : vfx.target[1],
        vfx.target[2],
      );
      scratch.dir.subVectors(scratch.target, scratch.origin);
      const totalLen = Math.max(0.6, scratch.dir.length());
      scratch.dir.normalize();
      scratch.quat.setFromUnitVectors(UP_AXIS, scratch.dir);

      refs.root.visible = true;
      refs.root.position.copy(scratch.origin);
      refs.root.quaternion.copy(scratch.quat);

      // Dramatic charge -> full-bore fire -> clean taper envelope
      const chargePhase = smoothstep01(0.0, 0.16, p);
      const firePhase = smoothstep01(0.14, 0.24, p);
      const fadeOut = 1 - smoothstep01(0.78, 1.0, p);
      const beamLengthFactor = p < 0.22 ? smoothstep01(0.08, 0.22, p) : 1.0;
      const curLen = Math.max(0.01, totalLen * beamLengthFactor);
      const flutter = 0.9 + 0.12 * Math.sin(vfxAnimTime * 42 + i);
      const radiusScale = Math.max(0.05, (0.28 + 0.85 * firePhase) * fadeOut * flutter * (0.85 + 0.25 * vfx.intensity));
      const beamOpacity = clamp01((0.35 + 0.65 * firePhase) * fadeOut);

      if (refs.shaft) {
        refs.shaft.visible = beamLengthFactor > 0.02 && beamOpacity > 0.02;
        refs.shaft.scale.set(radiusScale, curLen, radiusScale);
      }

      if (refs.helixA) {
        refs.helixA.rotation.y = vfxAnimTime * 11.5;
      }
      if (refs.helixB) {
        refs.helixB.rotation.y = -vfxAnimTime * 8.4;
      }

      // Uniforms
      mat.coreMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      mat.coreMat.uniforms.uSecondaryColor.value.set(secTheme.secondaryHex);
      mat.coreMat.uniforms.uCoreColor.value.set(theme.coreHex);
      mat.coreMat.uniforms.uTime.value = vfxAnimTime;
      mat.coreMat.uniforms.uOpacity.value = beamOpacity;

      mat.sheathMat.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      mat.sheathMat.uniforms.uSecondaryColor.value.set(secTheme.secondaryHex);
      mat.sheathMat.uniforms.uCoreColor.value.set(theme.coreHex);
      mat.sheathMat.uniforms.uTime.value = vfxAnimTime;
      mat.sheathMat.uniforms.uOpacity.value = beamOpacity;

      mat.helixMatA.uniforms.uPrimaryColor.value.set(theme.primaryHex);
      mat.helixMatA.uniforms.uCoreColor.value.set(theme.coreHex);
      mat.helixMatA.uniforms.uTime.value = vfxAnimTime;
      mat.helixMatA.uniforms.uOpacity.value = beamOpacity * firePhase;

      mat.helixMatB.uniforms.uPrimaryColor.value.set(secTheme.secondaryHex);
      mat.helixMatB.uniforms.uCoreColor.value.set(theme.coreHex);
      mat.helixMatB.uniforms.uTime.value = vfxAnimTime;
      mat.helixMatB.uniforms.uOpacity.value = beamOpacity * firePhase * 0.9;

      // Emitter charge rings & muzzle core flash at local y = 0.08
      if (refs.emitterGroup) {
        refs.emitterGroup.visible = chargePhase * fadeOut > 0.02;
        if (refs.emitterCore) {
          const eSize = (0.28 + chargePhase * 0.42 + firePhase * 0.14) * fadeOut * flutter;
          refs.emitterCore.scale.set(eSize, eSize, eSize);
          mat.emitterCoreMat.color.set(theme.coreHex);
          mat.emitterCoreMat.opacity = clamp01(chargePhase * fadeOut * 0.92);
        }
        for (let r = 0; r < 3; r++) {
          const rm = refs.emitterRings[r];
          const rMat = mat.emitterRingMats[r];
          if (!rm || !rMat) continue;
          const phase = (vfxAnimTime * 2.1 + r * 0.33) % 1;
          const ringScale = 1.15 + r * 0.65 + (1 - chargePhase) * 0.65;
          rm.position.set(0, 0.05 + r * 0.34, 0);
          rm.rotation.set(Math.PI / 2, 0, vfxAnimTime * (r % 2 === 0 ? 4 : -4));
          rm.scale.set(ringScale, ringScale, 1);
          rMat.uniforms.uPrimaryColor.value.set(r === 1 ? secTheme.secondaryHex : theme.primaryHex);
          rMat.uniforms.uCoreColor.value.set(theme.coreHex);
          rMat.uniforms.uProgress.value = phase * 0.72 + 0.12;
          rMat.uniforms.uOpacity.value = clamp01(chargePhase * fadeOut * 0.88);
          rMat.uniforms.uTime.value = vfxAnimTime;
        }
      }

      // Roaring expanding target impact shockwave rings at tip
      if (refs.impactGroup) {
        const hitVisible = beamLengthFactor > 0.85 && fadeOut > 0.02;
        refs.impactGroup.visible = hitVisible;
        if (hitVisible) {
          refs.impactGroup.position.set(0, totalLen, 0);
          if (refs.impactCore) {
            const ic = (0.30 + firePhase * 0.24) * fadeOut * (0.9 + 0.14 * Math.sin(vfxAnimTime * 36));
            refs.impactCore.scale.set(ic, ic, ic);
          }
          if (refs.impactDome) {
            const ds = (0.56 + firePhase * 0.38) * fadeOut;
            refs.impactDome.scale.set(ds, ds * 0.55, ds);
            // Flip hemisphere mouth toward shooter (-Y)
            refs.impactDome.rotation.set(Math.PI, vfxAnimTime * 3.0, 0);
            mat.impactDomeMat.color.set(theme.primaryHex);
            mat.impactDomeMat.opacity = clamp01(firePhase * fadeOut * 0.22);
          }
          for (let r = 0; r < 2; r++) {
            const rm = refs.impactRings[r];
            const rMat = mat.impactRingMats[r];
            if (!rm || !rMat) continue;
            const ringCycle = (vfxAnimTime * 2.8 + r * 0.5) % 1;
            const rs = 1.15 + ringCycle * 1.85;
            rm.position.set(0, -r * 0.28, 0);
            rm.rotation.set(Math.PI / 2, 0, vfxAnimTime * (r === 0 ? -3.2 : 2.6));
            rm.scale.set(rs, rs, 1);
            rMat.uniforms.uPrimaryColor.value.set(r === 0 ? theme.primaryHex : secTheme.secondaryHex);
            rMat.uniforms.uCoreColor.value.set(theme.coreHex);
            rMat.uniforms.uProgress.value = ringCycle;
            rMat.uniforms.uOpacity.value = clamp01((1 - ringCycle * 0.72) * firePhase * fadeOut * 0.95);
            rMat.uniforms.uTime.value = vfxAnimTime;
          }
        }
      }
    }
  });

  return (
    <group name="anime_energy_beam_pool">
      {materials.map((mat, i) => (
        <group
          key={i}
          ref={(el) => {
            slotRefs.current[i].root = el;
          }}
          visible={false}
        >
          {/* Main shaft scaled smoothly along +Y */}
          <group
            ref={(el) => {
              slotRefs.current[i].shaft = el;
            }}
          >
            <mesh
              ref={(el) => {
                slotRefs.current[i].sheath = el;
              }}
              geometry={sharedGeos.sheathCyl}
              material={mat.sheathMat}
              renderOrder={21}
            />
            <mesh
              ref={(el) => {
                slotRefs.current[i].core = el;
              }}
              geometry={sharedGeos.coreCyl}
              material={mat.coreMat}
              renderOrder={23}
            />
            <mesh
              ref={(el) => {
                slotRefs.current[i].helixA = el;
              }}
              geometry={sharedGeos.helixA}
              material={mat.helixMatA}
              renderOrder={22}
            />
            <mesh
              ref={(el) => {
                slotRefs.current[i].helixB = el;
              }}
              geometry={sharedGeos.helixB}
              material={mat.helixMatB}
              renderOrder={22}
            />
          </group>

          {/* Concentric emitter charge rings & core */}
          <group
            ref={(el) => {
              slotRefs.current[i].emitterGroup = el;
            }}
          >
            <mesh
              ref={(el) => {
                slotRefs.current[i].emitterCore = el;
              }}
              geometry={sharedGeos.sphere}
              material={mat.emitterCoreMat}
              renderOrder={24}
            />
            {[0, 1, 2].map((rIdx) => (
              <mesh
                key={rIdx}
                ref={(el) => {
                  slotRefs.current[i].emitterRings[rIdx] = el;
                }}
                geometry={sharedGeos.ringPlane}
                material={mat.emitterRingMats[rIdx]}
                renderOrder={22}
              />
            ))}
          </group>

          {/* Target impact shockwave & plasma flare */}
          <group
            ref={(el) => {
              slotRefs.current[i].impactGroup = el;
            }}
          >
            <mesh
              ref={(el) => {
                slotRefs.current[i].impactCore = el;
              }}
              geometry={sharedGeos.sphere}
              material={mat.emitterCoreMat}
              renderOrder={24}
            />
            <mesh
              ref={(el) => {
                slotRefs.current[i].impactDome = el;
              }}
              geometry={sharedGeos.impactDome}
              material={mat.impactDomeMat}
              renderOrder={21}
            />
            {[0, 1].map((rIdx) => (
              <mesh
                key={rIdx}
                ref={(el) => {
                  slotRefs.current[i].impactRings[rIdx] = el;
                }}
                geometry={sharedGeos.ringPlane}
                material={mat.impactRingMats[rIdx]}
                renderOrder={22}
              />
            ))}
          </group>
        </group>
      ))}
    </group>
  );
};
