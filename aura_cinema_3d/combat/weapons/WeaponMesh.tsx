import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {ElementThemeId, WeaponDNA} from '../types';
import {getElementTheme} from '../vfx/ElementalThemes';

export interface WeaponMeshProps {
  weapon: WeaponDNA;
  element: ElementThemeId;
  charge?: number;
  time?: number;
  mode?: 'hand' | 'holstered';
  side?: 'right' | 'left';
  visible?: boolean;
}

export interface ScabbardMeshProps {
  weapon: WeaponDNA;
  drawProgress?: number;
  visible?: boolean;
}

/**
 * Exact center of curled fingers inside ActorRig's <SculptedHand pose="sword_grip" />
 * mounted at forearm socket [0, -0.33, 0.02] (handScale ~0.70).
 * Blade extends straight along +Z with cutting edge facing UP (+Y).
 */
export const WEAPON_GRIP_LOCAL: [number, number, number] = [0, -0.073, 0.046];

/** Shared holster transforms so holstered weapons nest flush inside ScabbardMesh. */
function getHolsterPose(weapon: WeaponDNA): {
  position: [number, number, number];
  outerRot: [number, number, number];
  innerRot: [number, number, number];
} {
  if (weapon.holsterSocket === 'hipScabbard') {
    // Left-hip iaido mount: hilt forward-up (+Z/+Y), curved saya sweeping back-down (-Z/-Y)
    return {
      position: [-0.46, 0.08, 0.14],
      outerRot: [0, Math.PI - 0.12, -0.22],
      innerRot: [-0.36, 0, 0],
    };
  }
  // Back cross-mount: hilt clears right shoulder (+X/+Y), tip drops past left hip (-X/-Y)
  return {
    position: [0.14, 0.66, -0.35],
    outerRot: [0, -0.08, -0.58],
    innerRot: [Math.PI / 2, 0, 0],
  };
}

const COATING_VERT = /* glsl */ `
  uniform float uBladeLen;
  varying float vBladeU;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    vLocalPos = position;
    vBladeU = clamp(position.z / max(uBladeLen, 0.001), 0.0, 1.0);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const COATING_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uCharge;
  uniform vec3 uPrimary;
  uniform vec3 uSecondary;
  uniform vec3 uCore;

  varying float vBladeU;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  float hash21(vec2 p) {
    vec2 q = fract(p * vec2(123.34, 456.21));
    q += dot(q, q + 45.32);
    return fract(q.x * q.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i + vec2(0.0, 0.0));
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    float charge = clamp(uCharge, 0.0, 1.0);
    vec3 n = normalize(vNormalV);
    vec3 v = normalize(vViewPos);
    float fres = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 1.85);

    vec2 uvFlow = vec2(vBladeU * 5.5 - uTime * 3.8, vLocalPos.y * 10.0 + uTime * 1.4);
    float n1 = noise2(uvFlow);
    float n2 = noise2(uvFlow * 2.15 + vec2(-uTime * 2.9, 3.7));
    float ridge = clamp(1.0 - abs(n1 - n2) * 2.4, 0.0, 1.0);
    float arc = pow(ridge, 3.6);

    float pulse = 0.65 + 0.35 * sin(vBladeU * 14.0 - uTime * 12.0);
    float tipBoost = smoothstep(0.18, 1.0, vBladeU);
    float edgeMask = smoothstep(-0.02, 0.04, vLocalPos.y) * 0.45 + 0.55;

    float intensity = (fres * 0.78 + arc * 1.25 + pulse * 0.18) * (0.55 + tipBoost * 0.65) * edgeMask;
    vec3 col = mix(uPrimary, uSecondary, clamp(n1 * 0.8 + fres * 0.35, 0.0, 1.0));
    col = mix(col, uCore, clamp(arc * 0.85 + fres * tipBoost * 0.42, 0.0, 1.0));

    float alpha = clamp(intensity * charge * 0.88, 0.0, 0.96);
    gl_FragColor = vec4(col * (1.25 + charge * 1.35), alpha);
  }
`;

function katanaSoriOffset(u: number): number {
  return -0.082 * u * u;
}

/**
 * Builds curved beveled katana blade extending along +Z with cutting edge at +Y.
 */
function buildKatanaBladeGeometry(length: number, width: number, inflate = 0): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const segs = 22;
  const halfW = width * 0.5 + inflate;

  // Spine (lower curve, -Y) from base to tip
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const x = u * length;
    const taper = u < 0.82 ? 1.0 - u * 0.16 : 0.87 * (1.0 - (u - 0.82) / 0.18) + 0.02;
    const y = katanaSoriOffset(u) - halfW * taper * 0.92;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }

  // Sharp kissaki point
  const tipX = length + inflate * 1.4;
  const tipY = katanaSoriOffset(1.0) - halfW * 0.05;
  shape.lineTo(tipX, tipY);

  // Cutting edge (upper curve, +Y) returning from tip to base
  for (let i = segs; i >= 0; i--) {
    const u = i / segs;
    const x = u * length;
    const taper = u < 0.80 ? 1.0 - u * 0.14 : Math.max(0.05, 0.88 * Math.pow(1.0 - (u - 0.80) / 0.20, 0.72));
    const y = katanaSoriOffset(u) + halfW * taper;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const thick = 0.011 + inflate * 1.4;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: true,
    bevelThickness: 0.006 + inflate * 0.6,
    bevelSize: 0.003 + inflate * 0.5,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -thick * 0.5);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/** Slim bright hamon edge strip along the +Y cutting edge of the katana. */
function buildKatanaEdgeStripGeometry(length: number, width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const segs = 20;
  const halfW = width * 0.5;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const taper = u < 0.80 ? 1.0 - u * 0.14 : Math.max(0.04, 0.88 * Math.pow(1.0 - (u - 0.80) / 0.20, 0.72));
    const y = katanaSoriOffset(u) + halfW * taper;
    if (i === 0) shape.moveTo(u * length, y);
    else shape.lineTo(u * length, y);
  }
  for (let i = segs; i >= 0; i--) {
    const u = i / segs;
    const taper = u < 0.80 ? 1.0 - u * 0.14 : Math.max(0.02, 0.88 * Math.pow(1.0 - (u - 0.80) / 0.20, 0.72));
    const y = katanaSoriOffset(u) + halfW * taper * 0.42;
    shape.lineTo(u * length, y);
  }
  shape.closePath();
  const thick = 0.015;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -thick * 0.5);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/**
 * Curved lacquered saya (scabbard) following the katana curve along +Z.
 */
function buildKatanaSayaGeometry(length: number, width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const segs = 18;
  const hw = width * 0.76;
  const totalLen = length + 0.06;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const y = katanaSoriOffset(u) - hw;
    if (i === 0) shape.moveTo(u * totalLen, y);
    else shape.lineTo(u * totalLen, y);
  }
  for (let i = segs; i >= 0; i--) {
    const u = i / segs;
    const y = katanaSoriOffset(u) + hw;
    shape.lineTo(u * totalLen, y);
  }
  shape.closePath();
  const depth = 0.036;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.011,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/** Broad double-edged beveled greatsword blade along +Z (blade wide along Y/edge plane). */
function buildGreatswordBladeGeometry(length: number, width: number, inflate = 0): THREE.BufferGeometry {
  const hw = width * 0.5 + inflate;
  const shape = new THREE.Shape();
  shape.moveTo(0, -hw * 0.96);
  shape.lineTo(length * 0.16, -hw * 0.84);
  shape.lineTo(length * 0.56, -hw * 1.04);
  shape.lineTo(length * 0.84, -hw * 0.76);
  shape.lineTo(length + inflate * 1.8, 0);
  shape.lineTo(length * 0.84, hw * 0.76);
  shape.lineTo(length * 0.56, hw * 1.04);
  shape.lineTo(length * 0.16, hw * 0.84);
  shape.lineTo(0, hw * 0.96);
  shape.closePath();

  const thick = 0.032 + inflate * 1.6;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: true,
    bevelThickness: 0.018 + inflate * 0.7,
    bevelSize: 0.014 + inflate * 0.5,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thick * 0.5);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/** Swept sculpted winged crossguard along X axis. */
function buildWingedCrossguardGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.34, 0.065);
  s.quadraticCurveTo(-0.20, -0.055, -0.05, -0.045);
  s.lineTo(0, -0.095);
  s.lineTo(0.05, -0.045);
  s.quadraticCurveTo(0.20, -0.055, 0.34, 0.065);
  s.lineTo(0.37, 0.125);
  s.quadraticCurveTo(0.20, 0.035, 0.05, 0.055);
  s.lineTo(0, 0.105);
  s.lineTo(-0.05, 0.055);
  s.quadraticCurveTo(-0.20, 0.035, -0.37, 0.125);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.052,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.010,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.026);
  // Rotate so wings fan along ±X and sweep forward slightly toward +Z
  geo.rotateX(Math.PI / 2);
  return geo;
}

/** Leaf-shaped beveled spearhead along +Z. */
function buildSpearheadGeometry(length: number, width: number, inflate = 0): THREE.BufferGeometry {
  const hw = width * 0.5 + inflate;
  const s = new THREE.Shape();
  s.moveTo(0, -hw * 0.24);
  s.quadraticCurveTo(length * 0.22, -hw * 1.15, length * 0.45, -hw * 0.88);
  s.quadraticCurveTo(length * 0.78, -hw * 0.36, length + inflate * 1.6, 0);
  s.quadraticCurveTo(length * 0.78, hw * 0.36, length * 0.45, hw * 0.88);
  s.quadraticCurveTo(length * 0.22, hw * 1.15, 0, hw * 0.24);
  s.closePath();

  const thick = 0.018 + inflate * 1.5;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thick,
    bevelEnabled: true,
    bevelThickness: 0.012 + inflate * 0.6,
    bevelSize: 0.008 + inflate * 0.5,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thick * 0.5);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/** Forward energy blade claw fin for energy gauntlets. */
function buildGauntletTalonGeometry(length: number, height: number, inflate = 0): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const h = height * 0.5 + inflate;
  s.moveTo(0, -h * 0.72);
  s.lineTo(length * 0.72, -h * 0.35);
  s.lineTo(length + inflate * 1.5, h * 0.25);
  s.lineTo(length * 0.55, h);
  s.lineTo(0, h * 0.62);
  s.closePath();

  const thick = 0.018 + inflate * 1.2;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thick,
    bevelEnabled: true,
    bevelThickness: 0.008 + inflate * 0.5,
    bevelSize: 0.006 + inflate * 0.4,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thick * 0.5);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

function createCoatingMaterial(bladeLength: number, element: ElementThemeId): THREE.ShaderMaterial {
  const theme = getElementTheme(element);
  return new THREE.ShaderMaterial({
    vertexShader: COATING_VERT,
    fragmentShader: COATING_FRAG,
    uniforms: {
      uTime: {value: 0},
      uCharge: {value: 0},
      uBladeLen: {value: Math.max(0.1, bladeLength)},
      uPrimary: {value: new THREE.Color(theme.primaryHex)},
      uSecondary: {value: new THREE.Color(theme.secondaryHex)},
      uCore: {value: new THREE.Color(theme.coreHex)},
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

const WeaponGeometryCore: React.FC<{
  weapon: WeaponDNA;
  element: ElementThemeId;
  charge: number;
  time: number;
  side: 'right' | 'left';
}> = ({weapon, element, charge, time, side}) => {
  const assets = useMemo(() => {
    const primaryMat = new THREE.MeshStandardMaterial({
      color: weapon.primaryHex,
      metalness: weapon.kind === 'spear' ? 0.18 : 0.82,
      roughness: weapon.kind === 'spear' ? 0.56 : 0.28,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      color: weapon.edgeHex,
      metalness: 0.96,
      roughness: 0.14,
      emissive: new THREE.Color(weapon.edgeHex),
      emissiveIntensity: 0.06,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: weapon.accentHex,
      metalness: 0.86,
      roughness: 0.24,
    });
    const wrapDarkMat = new THREE.MeshStandardMaterial({
      color: '#181c24',
      roughness: 0.84,
      metalness: 0.08,
    });
    const samegawaMat = new THREE.MeshStandardMaterial({
      color: '#dcd8cf',
      roughness: 0.72,
      metalness: 0.05,
    });
    const gemMat = new THREE.MeshStandardMaterial({
      color: '#d81728',
      emissive: '#7a0a14',
      emissiveIntensity: 0.85,
      roughness: 0.14,
      metalness: 0.18,
    });
    const steelDarkMat = new THREE.MeshStandardMaterial({
      color: '#1e222b',
      metalness: 0.85,
      roughness: 0.34,
    });
    const coatingMat = createCoatingMaterial(Math.max(0.2, weapon.bladeLength), element);

    const bladeGeo =
      weapon.kind === 'katana'
        ? buildKatanaBladeGeometry(weapon.bladeLength, weapon.bladeWidth, 0)
        : weapon.kind === 'greatsword'
          ? buildGreatswordBladeGeometry(weapon.bladeLength, weapon.bladeWidth, 0)
          : weapon.kind === 'spear'
            ? buildSpearheadGeometry(weapon.bladeLength, weapon.bladeWidth, 0)
            : weapon.kind === 'gauntlets'
              ? buildGauntletTalonGeometry(weapon.bladeLength, weapon.bladeWidth * 0.42, 0)
              : null;

    const coatGeo =
      weapon.kind === 'katana'
        ? buildKatanaBladeGeometry(weapon.bladeLength, weapon.bladeWidth, 0.011)
        : weapon.kind === 'greatsword'
          ? buildGreatswordBladeGeometry(weapon.bladeLength, weapon.bladeWidth, 0.016)
          : weapon.kind === 'spear'
            ? buildSpearheadGeometry(weapon.bladeLength, weapon.bladeWidth, 0.013)
            : weapon.kind === 'gauntlets'
              ? buildGauntletTalonGeometry(weapon.bladeLength, weapon.bladeWidth * 0.42, 0.012)
              : null;

    const extraGeo =
      weapon.kind === 'katana'
        ? buildKatanaEdgeStripGeometry(weapon.bladeLength, weapon.bladeWidth)
        : weapon.kind === 'greatsword'
          ? buildWingedCrossguardGeometry()
          : null;

    return {
      primaryMat,
      edgeMat,
      accentMat,
      wrapDarkMat,
      samegawaMat,
      gemMat,
      steelDarkMat,
      coatingMat,
      bladeGeo,
      coatGeo,
      extraGeo,
    };
  }, [weapon.id, weapon.bladeLength, weapon.bladeWidth, weapon.kind, weapon.primaryHex, weapon.edgeHex, weapon.accentHex]);

  useEffect(() => {
    return () => {
      assets.primaryMat.dispose();
      assets.edgeMat.dispose();
      assets.accentMat.dispose();
      assets.wrapDarkMat.dispose();
      assets.samegawaMat.dispose();
      assets.gemMat.dispose();
      assets.steelDarkMat.dispose();
      assets.coatingMat.dispose();
      assets.bladeGeo?.dispose();
      assets.coatGeo?.dispose();
      assets.extraGeo?.dispose();
    };
  }, [assets]);

  // Synchronize dynamic elemental theme & animation uniforms every render without rebuilding GPU programs
  const theme = getElementTheme(element);
  assets.coatingMat.uniforms.uTime.value = time;
  assets.coatingMat.uniforms.uCharge.value = Math.max(0, Math.min(1, charge));
  assets.coatingMat.uniforms.uPrimary.value.set(theme.primaryHex);
  assets.coatingMat.uniforms.uSecondary.value.set(theme.secondaryHex);
  assets.coatingMat.uniforms.uCore.value.set(theme.coreHex);

  const showCoating = charge > 0.025;
  const sideSign = side === 'left' ? -1 : 1;

  if (weapon.kind === 'katana') {
    const gripBack = -0.26;
    const tsubaZ = 0.17;
    const bladeStartZ = 0.21;
    const diamonds = 8;

    return (
      <group>
        {/* Ray-skin tsuka core passing dead-on through (0,0,0) = WEAPON_GRIP_LOCAL */}
        <mesh position={[0, 0, -0.05]} rotation={[Math.PI / 2, 0, 0]} scale={[0.78, 1.0, 1.15]} material={assets.samegawaMat} castShadow>
          <cylinderGeometry args={[0.024, 0.022, weapon.handleLength, 14]} />
        </mesh>
        {/* Diamond-wrapped tsuka-ito lacing bands */}
        {Array.from({length: diamonds}).map((_, i) => {
          const z = gripBack + 0.032 + (i / (diamonds - 1)) * (weapon.handleLength - 0.075);
          return (
            <group key={i} position={[0, 0, z]}>
              <mesh rotation={[0.42, 0, Math.PI / 4]} scale={[0.88, 1.18, 0.72]} material={assets.wrapDarkMat}>
                <torusGeometry args={[0.026, 0.008, 6, 12]} />
              </mesh>
              <mesh rotation={[-0.42, 0, Math.PI / 4]} scale={[0.88, 1.18, 0.72]} material={assets.wrapDarkMat}>
                <torusGeometry args={[0.026, 0.008, 6, 12]} />
              </mesh>
            </group>
          );
        })}
        {/* Kashira pommel cap */}
        <mesh position={[0, 0, gripBack - 0.008]} rotation={[Math.PI / 2, 0, 0]} scale={[0.82, 1.0, 1.2]} material={assets.accentMat} castShadow>
          <cylinderGeometry args={[0.028, 0.024, 0.034, 14]} />
        </mesh>
        {/* Fuchi collar */}
        <mesh position={[0, 0, tsubaZ - 0.022]} rotation={[Math.PI / 2, 0, 0]} scale={[0.85, 1.0, 1.22]} material={assets.accentMat} castShadow>
          <cylinderGeometry args={[0.028, 0.028, 0.028, 14]} />
        </mesh>
        {/* Ornate round tsuba guard */}
        <group position={[0, 0, tsubaZ]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={assets.steelDarkMat} castShadow>
            <cylinderGeometry args={[0.088, 0.088, 0.014, 24]} />
          </mesh>
          <mesh material={assets.accentMat} castShadow>
            <torusGeometry args={[0.086, 0.009, 10, 28]} />
          </mesh>
          {[0, Math.PI / 2, Math.PI, Math.PI * 1.5].map((ang, idx) => (
            <mesh key={idx} position={[Math.cos(ang) * 0.052, Math.sin(ang) * 0.052, 0]} rotation={[0, 0, ang]} material={assets.accentMat}>
              <boxGeometry args={[0.048, 0.012, 0.018]} />
            </mesh>
          ))}
        </group>
        {/* Brass habaki blade collar */}
        <mesh position={[0, 0, bladeStartZ - 0.005]} scale={[0.72, 1.02, 1.0]} material={assets.accentMat} castShadow>
          <boxGeometry args={[0.038, 0.074, 0.078]} />
        </mesh>
        {/* Curved beveled azure-steel katana blade */}
        <group position={[0, 0, bladeStartZ]}>
          {assets.bladeGeo && <mesh geometry={assets.bladeGeo} material={assets.primaryMat} castShadow receiveShadow />}
          {assets.extraGeo && <mesh geometry={assets.extraGeo} material={assets.edgeMat} />}
          {showCoating && assets.coatGeo && <mesh geometry={assets.coatGeo} material={assets.coatingMat} renderOrder={14} />}
        </group>
      </group>
    );
  }

  if (weapon.kind === 'greatsword') {
    const pommelZ = -0.41;
    const guardZ = 0.19;
    const bladeStartZ = 0.21;

    return (
      <group>
        {/* Heavy dark-leather wrapped two-handed grip */}
        <mesh position={[0, 0, -0.10]} rotation={[Math.PI / 2, 0, 0]} scale={[0.88, 1.0, 1.18]} material={assets.wrapDarkMat} castShadow>
          <cylinderGeometry args={[0.033, 0.029, weapon.handleLength, 14]} />
        </mesh>
        {/* Grip rings */}
        {[-0.31, -0.18, -0.04, 0.09].map((gz, i) => (
          <mesh key={i} position={[0, 0, gz]} scale={[0.92, 1.2, 0.9]} material={assets.accentMat}>
            <torusGeometry args={[0.033, 0.006, 8, 16]} />
          </mesh>
        ))}
        {/* Ornate gold pommel + faceted ruby */}
        <group position={[0, 0, pommelZ]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={assets.accentMat} castShadow>
            <cylinderGeometry args={[0.056, 0.042, 0.056, 8]} />
          </mesh>
          <mesh position={[0, 0, -0.032]} material={assets.gemMat} castShadow>
            <octahedronGeometry args={[0.054, 0]} />
          </mesh>
        </group>
        {/* Sculpted winged crossguard */}
        <group position={[0, 0, guardZ]}>
          {assets.extraGeo && <mesh geometry={assets.extraGeo} material={assets.accentMat} castShadow />}
          <mesh rotation={[0, 0, Math.PI / 4]} material={assets.gemMat} position={[0, 0.045, 0.01]}>
            <boxGeometry args={[0.072, 0.072, 0.072]} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 4]} material={assets.gemMat} position={[0, -0.045, 0.01]}>
            <boxGeometry args={[0.072, 0.072, 0.072]} />
          </mesh>
        </group>
        {/* Massive double-edged blade + recessed fuller + glowing rune ridge */}
        <group position={[0, 0, bladeStartZ]}>
          {assets.bladeGeo && <mesh geometry={assets.bladeGeo} material={assets.edgeMat} castShadow receiveShadow />}
          {/* Central recessed fuller slab */}
          <mesh position={[0, 0, weapon.bladeLength * 0.36]} material={assets.primaryMat} castShadow>
            <boxGeometry args={[0.068, weapon.bladeWidth * 0.30, weapon.bladeLength * 0.66]} />
          </mesh>
          {/* Gold ricasso brackets */}
          <mesh position={[0, 0, 0.14]} material={assets.accentMat} castShadow>
            <boxGeometry args={[0.082, weapon.bladeWidth * 0.86, 0.24]} />
          </mesh>
          {/* Subtle rune inlay ticks along fuller */}
          {[0.38, 0.56, 0.74, 0.92, 1.10].map((rz, idx) => (
            <mesh key={idx} position={[0, 0, rz]} material={assets.gemMat}>
              <boxGeometry args={[0.075, 0.022, 0.06]} />
            </mesh>
          ))}
          {showCoating && assets.coatGeo && <mesh geometry={assets.coatGeo} material={assets.coatingMat} renderOrder={14} />}
        </group>
      </group>
    );
  }

  if (weapon.kind === 'spear') {
    const shaftCenterZ = 0.15;
    const collarZ = 1.07;

    return (
      <group>
        {/* Reinforced long ash-wood polearm shaft passing dead-on through (0,0,0) */}
        <mesh position={[0, 0, shaftCenterZ]} rotation={[Math.PI / 2, 0, 0]} material={assets.primaryMat} castShadow receiveShadow>
          <cylinderGeometry args={[0.025, 0.022, weapon.handleLength, 14]} />
        </mesh>
        {/* Leather grip wrap centered around hand */}
        <mesh position={[0, 0, 0.0]} rotation={[Math.PI / 2, 0, 0]} material={assets.wrapDarkMat}>
          <cylinderGeometry args={[0.0285, 0.0285, 0.32, 14]} />
        </mesh>
        {/* Brass shaft reinforcement rings */}
        {[-0.64, -0.22, 0.22, 0.66].map((bz, idx) => (
          <mesh key={idx} position={[0, 0, bz]} rotation={[Math.PI / 2, 0, 0]} material={assets.accentMat}>
            <cylinderGeometry args={[0.029, 0.029, 0.044, 14]} />
          </mesh>
        ))}
        {/* Bronze butt-spike ferrule */}
        <mesh position={[0, 0, -0.80]} rotation={[-Math.PI / 2, 0, 0]} material={assets.accentMat} castShadow>
          <coneGeometry args={[0.028, 0.12, 8]} />
        </mesh>
        {/* Collar lug & twin swept crescent cross-lugs */}
        <group position={[0, 0, collarZ]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={assets.accentMat} castShadow>
            <cylinderGeometry args={[0.040, 0.030, 0.12, 12]} />
          </mesh>
          <mesh position={[0, 0.068, 0.015]} rotation={[-0.35, 0, 0]} material={assets.accentMat} castShadow>
            <boxGeometry args={[0.024, 0.11, 0.032]} />
          </mesh>
          <mesh position={[0, -0.068, 0.015]} rotation={[0.35, 0, 0]} material={assets.accentMat} castShadow>
            <boxGeometry args={[0.024, 0.11, 0.032]} />
          </mesh>
          {/* Crimson vanguard sash knot below collar */}
          <mesh position={[0, -0.01, -0.08]} rotation={[0.2, 0, 0.2]} material={assets.gemMat}>
            <torusGeometry args={[0.036, 0.014, 8, 16]} />
          </mesh>
        </group>
        {/* Leaf-shaped beveled spearhead */}
        <group position={[0, 0, collarZ + 0.04]}>
          {assets.bladeGeo && <mesh geometry={assets.bladeGeo} material={assets.edgeMat} castShadow receiveShadow />}
          {/* Raised central metallic spine */}
          <mesh position={[0, 0, weapon.bladeLength * 0.42]} material={assets.accentMat}>
            <boxGeometry args={[0.042, 0.018, weapon.bladeLength * 0.72]} />
          </mesh>
          {showCoating && assets.coatGeo && <mesh geometry={assets.coatGeo} material={assets.coatingMat} renderOrder={14} />}
        </group>
      </group>
    );
  }

  if (weapon.kind === 'gauntlets') {
    const runeColor = theme.coreHex;
    return (
      <group>
        {/* Armored knuckle shield seated flush around curled fist */}
        <mesh position={[0, -0.012, 0.048]} material={assets.primaryMat} castShadow>
          <boxGeometry args={[0.20, 0.16, 0.11]} />
        </mesh>
        {/* Beveled outer lateral guard flare */}
        <mesh position={[sideSign * 0.098, 0.015, 0.025]} rotation={[0, sideSign * 0.25, 0]} material={assets.accentMat} castShadow>
          <boxGeometry args={[0.034, 0.20, 0.14]} />
        </mesh>
        {/* 4 faceted knuckle spike studs */}
        {[-0.068, -0.022, 0.022, 0.068].map((kx, idx) => (
          <mesh key={idx} position={[kx, -0.035, 0.112]} rotation={[Math.PI / 2, 0, 0]} material={assets.edgeMat} castShadow>
            <coneGeometry args={[0.021, 0.056, 4]} />
          </mesh>
        ))}
        {/* Forearm vambrace cuff hugging wrist/forearm upward along +Y */}
        <mesh position={[0, 0.125, -0.042]} rotation={[0.06, 0, 0]} material={assets.primaryMat} castShadow>
          <boxGeometry args={[0.21, 0.22, 0.21]} />
        </mesh>
        <mesh position={[0, 0.22, -0.042]} material={assets.accentMat}>
          <boxGeometry args={[0.226, 0.036, 0.226]} />
        </mesh>
        {/* Glowing rune ring inset on knuckle back */}
        <mesh position={[sideSign * 0.02, 0.02, 0.106]}>
          <torusGeometry args={[0.042, 0.008, 8, 20]} />
          <meshBasicMaterial color={runeColor} toneMapped={false} />
        </mesh>
        {/* Forward elemental talon blades */}
        <group position={[sideSign * 0.055, -0.02, 0.095]}>
          {assets.bladeGeo && <mesh geometry={assets.bladeGeo} material={assets.edgeMat} castShadow />}
          {showCoating && assets.coatGeo && <mesh geometry={assets.coatGeo} material={assets.coatingMat} renderOrder={14} />}
        </group>
        <group position={[-sideSign * 0.055, -0.02, 0.095]}>
          {assets.bladeGeo && <mesh geometry={assets.bladeGeo} material={assets.edgeMat} castShadow />}
          {showCoating && assets.coatGeo && <mesh geometry={assets.coatGeo} material={assets.coatingMat} renderOrder={14} />}
        </group>
      </group>
    );
  }

  return null;
};

export const WeaponMesh: React.FC<WeaponMeshProps> = ({
  weapon,
  element,
  charge = 0,
  time = 0,
  mode = 'hand',
  side = 'right',
  visible = true,
}) => {
  if (!visible || weapon.kind === 'unarmed') {
    return null;
  }

  if (mode === 'holstered') {
    if (weapon.kind === 'gauntlets') {
      return null;
    }
    const holster = getHolsterPose(weapon);
    return (
      <group position={holster.position} rotation={holster.outerRot}>
        <group rotation={holster.innerRot}>
          <WeaponGeometryCore weapon={weapon} element={element} charge={charge * 0.35} time={time} side={side} />
        </group>
      </group>
    );
  }

  return (
    <group position={WEAPON_GRIP_LOCAL}>
      <WeaponGeometryCore weapon={weapon} element={element} charge={charge} time={time} side={side} />
    </group>
  );
};

export const ScabbardMesh: React.FC<ScabbardMeshProps> = ({
  weapon,
  drawProgress = 0,
  visible = true,
}) => {
  const assets = useMemo(() => {
    const sayaGeo =
      weapon.kind === 'katana' ? buildKatanaSayaGeometry(weapon.bladeLength, weapon.bladeWidth) : null;
    const sayaMat = new THREE.MeshStandardMaterial({
      color: '#171c26',
      roughness: 0.24,
      metalness: 0.32,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: weapon.accentHex,
      metalness: 0.85,
      roughness: 0.26,
    });
    const sageoMat = new THREE.MeshStandardMaterial({
      color: '#7d1b24',
      roughness: 0.86,
      metalness: 0.04,
    });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: '#2d2119',
      roughness: 0.64,
      metalness: 0.08,
    });
    return {sayaGeo, sayaMat, brassMat, sageoMat, leatherMat};
  }, [weapon.id, weapon.bladeLength, weapon.bladeWidth, weapon.kind, weapon.accentHex]);

  useEffect(() => {
    return () => {
      assets.sayaGeo?.dispose();
      assets.sayaMat.dispose();
      assets.brassMat.dispose();
      assets.sageoMat.dispose();
      assets.leatherMat.dispose();
    };
  }, [assets]);

  if (!visible || weapon.kind === 'unarmed' || weapon.kind === 'gauntlets') {
    return null;
  }

  const holster = getHolsterPose(weapon);
  // Subtle reactive sway as sword leaves the sheath
  const swayZ = drawProgress * 0.04;

  return (
    <group position={holster.position} rotation={holster.outerRot}>
      <group rotation={[holster.innerRot[0] + swayZ, holster.innerRot[1], holster.innerRot[2]]}>
        {weapon.kind === 'katana' && (
          <group position={[0, 0, 0.19]}>
            {assets.sayaGeo && <mesh geometry={assets.sayaGeo} material={assets.sayaMat} castShadow receiveShadow />}
            {/* Brass koiguchi throat collar */}
            <mesh position={[0, 0, 0.025]} scale={[0.96, 1.04, 1.0]} material={assets.brassMat} castShadow>
              <boxGeometry args={[0.068, 0.112, 0.068]} />
            </mesh>
            {/* Crimson braided sageo cord knot */}
            <mesh position={[0, -0.008, 0.24]} scale={[1.0, 1.08, 1.0]} material={assets.sageoMat} castShadow>
              <boxGeometry args={[0.070, 0.116, 0.11]} />
            </mesh>
            {/* Gold kojiri tail end-cap */}
            <mesh
              position={[0, katanaSoriOffset(1.0), weapon.bladeLength + 0.05]}
              scale={[0.96, 1.0, 1.0]}
              material={assets.brassMat}
              castShadow
            >
              <boxGeometry args={[0.066, 0.106, 0.088]} />
            </mesh>
          </group>
        )}

        {weapon.kind === 'greatsword' && (
          <group position={[0, 0, 0.20]}>
            {/* Back harness saddle clasp + leather scabbard strap */}
            <mesh position={[0, 0, 0.05]} material={assets.brassMat} castShadow>
              <boxGeometry args={[0.10, weapon.bladeWidth * 1.12, 0.11]} />
            </mesh>
            <mesh position={[0, 0, 0.56]} material={assets.leatherMat} castShadow>
              <boxGeometry args={[0.086, weapon.bladeWidth * 1.08, 0.88]} />
            </mesh>
            <mesh position={[0, 0, 1.04]} material={assets.brassMat} castShadow>
              <boxGeometry args={[0.098, weapon.bladeWidth * 0.92, 0.12]} />
            </mesh>
          </group>
        )}

        {weapon.kind === 'spear' && (
          <group position={[0, 0, 0.05]}>
            {/* Twin brass back-sling clip rings */}
            <mesh position={[0, 0, -0.18]} rotation={[Math.PI / 2, 0, 0]} material={assets.brassMat}>
              <torusGeometry args={[0.042, 0.011, 8, 16]} />
            </mesh>
            <mesh position={[0, 0, 0.34]} rotation={[Math.PI / 2, 0, 0]} material={assets.brassMat}>
              <torusGeometry args={[0.042, 0.011, 8, 16]} />
            </mesh>
            <mesh position={[0, 0.032, 0.08]} material={assets.leatherMat}>
              <boxGeometry args={[0.035, 0.022, 0.56]} />
            </mesh>
          </group>
        )}
      </group>
    </group>
  );
};
