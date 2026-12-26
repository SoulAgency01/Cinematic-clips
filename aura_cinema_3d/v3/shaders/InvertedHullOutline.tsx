import React, {useLayoutEffect} from 'react';
import * as THREE from 'three';

const OUTLINE_VERT = /* glsl */ `
#include <common>
#include <batching_pars_vertex>
#include <skinning_pars_vertex>
#include <fog_pars_vertex>

uniform float uThicknessPx;
uniform vec2 uResolution;

void main() {
  #include <batching_vertex>
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>

  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  #include <fog_vertex>

  vec3 safeViewNormal = transformedNormal;
  float viewLen = length(safeViewNormal);
  if (viewLen > 0.0001) {
    safeViewNormal = safeViewNormal / viewLen;
  } else {
    safeViewNormal = vec3(0.0, 0.0, 1.0);
  }

  vec3 clipNormal = mat3(projectionMatrix) * safeViewNormal;
  float clipLen = length(clipNormal.xy);
  vec2 extrudeDir = vec2(0.0, 0.0);
  if (clipLen > 0.0001) {
    extrudeDir = clipNormal.xy / clipLen;
  }

  vec2 safeRes = max(uResolution, vec2(1.0, 1.0));
  float safeW = max(gl_Position.w, 0.0001);
  gl_Position.xy += extrudeDir * uThicknessPx * 2.0 * safeW / safeRes;
  gl_Position.z += 0.00012 * safeW;
}
`;

const OUTLINE_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform vec3 uOutlineColor;

void main() {
  gl_FragColor = vec4(uOutlineColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

const _tmpSize = new THREE.Vector3();
const SKIP_NAME_RE = /outline|scabbard|saya|ribbon|trail|smear|afterimage|halo|decal|coating|vfx|glow/i;

/**
 * Creates a WebGL2 / ANGLE-safe inverted-hull outline ShaderMaterial extruded
 * along clip-space normals in screen-space pixel units.
 */
export function createInvertedHullOutlineMaterial(
  outlineHex: string,
  thicknessPx: number,
  width: number,
  height: number,
): THREE.ShaderMaterial {
  const safeW = Math.max(1, Number.isFinite(width) ? width : 1080);
  const safeH = Math.max(1, Number.isFinite(height) ? height : 1920);
  const safePx = Math.max(0, Number.isFinite(thicknessPx) ? thicknessPx : 2.0);

  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uOutlineColor: {value: new THREE.Color(outlineHex || '#0b0e17')},
      uThicknessPx: {value: safePx},
      uResolution: {value: new THREE.Vector2(safeW, safeH)},
    },
  ]);

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: OUTLINE_VERT,
    fragmentShader: OUTLINE_FRAG,
    side: THREE.BackSide,
    depthWrite: true,
    depthTest: true,
    fog: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

/**
 * Updates outline color, pixel thickness, and render resolution uniforms in-place
 * without recompiling the GPU shader program.
 */
export function updateInvertedHullOutlineMaterial(
  mat: THREE.ShaderMaterial,
  outlineHex: string,
  thicknessPx: number,
  width: number,
  height: number,
): void {
  const u = mat.uniforms;
  if (!u) return;
  if (u.uOutlineColor?.value instanceof THREE.Color) {
    u.uOutlineColor.value.set(outlineHex || '#0b0e17');
  }
  if (u.uThicknessPx && Number.isFinite(thicknessPx)) {
    u.uThicknessPx.value = Math.max(0, thicknessPx);
  }
  if (u.uResolution?.value instanceof THREE.Vector2) {
    u.uResolution.value.set(
      Math.max(1, Number.isFinite(width) ? width : 1080),
      Math.max(1, Number.isFinite(height) ? height : 1920),
    );
  }
}

function hasSkipAncestor(obj: THREE.Object3D, root: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData.__skipOutline === true) return true;
    if (cur.name && SKIP_NAME_RE.test(cur.name)) return true;
    if (cur === root) break;
    cur = cur.parent;
  }
  return false;
}

function shouldSkipOutlineMesh(mesh: THREE.Mesh, root: THREE.Object3D): boolean {
  if (mesh.userData.__isOutline === true || mesh.userData.__isFaceDecal === true) {
    return true;
  }
  if (hasSkipAncestor(mesh, root)) {
    return true;
  }

  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (let i = 0; i < mats.length; i++) {
    const mat = mats[i];
    if (!mat) return true;
    if (mat instanceof THREE.ShaderMaterial) return true;
    if (mat.transparent && mat.opacity < 0.999) return true;
    if (mat.blending === THREE.AdditiveBlending) return true;
    if (mat instanceof THREE.MeshBasicMaterial && mat.toneMapped === false) return true;
  }

  const geo = mesh.geometry;
  if (!geo) return true;
  if (!geo.boundingBox) geo.computeBoundingBox();
  if (!geo.boundingBox) return true;

  geo.boundingBox.getSize(_tmpSize);
  const maxDim = Math.max(
    _tmpSize.x * Math.abs(mesh.scale.x),
    _tmpSize.y * Math.abs(mesh.scale.y),
    _tmpSize.z * Math.abs(mesh.scale.z),
  );
  if (maxDim < 0.04) {
    return true;
  }

  return false;
}

/**
 * Traverses an actor subtree ONCE per mounted mesh (collecting candidates before mutating
 * children) and attaches permanently pooled BackSide sibling outline meshes toggled via visible.
 */
export function syncActorInvertedHullOutlines(
  root: THREE.Object3D,
  outlineMat: THREE.ShaderMaterial,
  enabled: boolean,
): void {
  const sourceMeshes: THREE.Mesh[] = [];
  const orphanedOutlines: THREE.Mesh[] = [];

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.userData.__isOutline === true) {
      const src = obj.userData.__sourceMesh as THREE.Mesh | undefined;
      if (!src || src.parent !== obj.parent) {
        orphanedOutlines.push(obj);
      }
      return;
    }
    sourceMeshes.push(obj);
  });

  // Prune any stale outline siblings whose React-managed source mesh unmounted
  for (let i = 0; i < orphanedOutlines.length; i++) {
    const orphan = orphanedOutlines[i];
    orphan.parent?.remove(orphan);
  }

  for (let i = 0; i < sourceMeshes.length; i++) {
    const mesh = sourceMeshes[i];
    const existingOutline = mesh.userData.__outlineMesh as THREE.Mesh | undefined;

    if (shouldSkipOutlineMesh(mesh, root)) {
      if (existingOutline) {
        existingOutline.visible = false;
      }
      continue;
    }

    if (existingOutline && existingOutline.parent === mesh.parent) {
      existingOutline.material = outlineMat;
      existingOutline.position.copy(mesh.position);
      existingOutline.quaternion.copy(mesh.quaternion);
      existingOutline.scale.copy(mesh.scale);
      existingOutline.visible = enabled && mesh.visible;
      continue;
    }

    if (!mesh.parent) continue;

    let outlineMesh: THREE.Mesh;
    if (mesh instanceof THREE.SkinnedMesh && mesh.skeleton) {
      const skinnedOutline = new THREE.SkinnedMesh(mesh.geometry, outlineMat);
      skinnedOutline.bind(mesh.skeleton, mesh.bindMatrix);
      outlineMesh = skinnedOutline;
    } else {
      outlineMesh = new THREE.Mesh(mesh.geometry, outlineMat);
    }

    outlineMesh.name = `${mesh.name || 'actor_part'}_outline`;
    outlineMesh.castShadow = false;
    outlineMesh.receiveShadow = false;
    outlineMesh.frustumCulled = mesh.frustumCulled;
    outlineMesh.renderOrder = mesh.renderOrder;
    outlineMesh.matrixAutoUpdate = mesh.matrixAutoUpdate;
    outlineMesh.position.copy(mesh.position);
    outlineMesh.quaternion.copy(mesh.quaternion);
    outlineMesh.scale.copy(mesh.scale);
    if (!mesh.matrixAutoUpdate) {
      outlineMesh.matrix.copy(mesh.matrix);
    }
    outlineMesh.userData.__isOutline = true;
    outlineMesh.userData.__sourceMesh = mesh;
    outlineMesh.visible = enabled && mesh.visible;

    mesh.userData.__outlineMesh = outlineMesh;
    mesh.userData.__outlineSynced = true;
    mesh.parent.add(outlineMesh);
  }
}

/**
 * Removes all pooled outline sibling meshes attached under root on unmount.
 */
export function cleanupActorInvertedHullOutlines(root: THREE.Object3D): void {
  const toRemove: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.userData.__isOutline === true) {
      toRemove.push(obj);
    } else if (obj instanceof THREE.Mesh && obj.userData.__outlineMesh) {
      delete obj.userData.__outlineMesh;
      delete obj.userData.__outlineSynced;
    }
  });
  for (let i = 0; i < toRemove.length; i++) {
    toRemove[i].parent?.remove(toRemove[i]);
  }
}

export interface InvertedHullOutlineSyncProps {
  targetRef: React.RefObject<THREE.Object3D | null>;
  outlineMaterial: THREE.ShaderMaterial;
  enabled: boolean;
}

/**
 * Optional declarative React wrapper synchronizing pooled inverted-hull outlines
 * on layout commit without per-frame allocations or useFrame loops.
 */
export const InvertedHullOutlineSync: React.FC<InvertedHullOutlineSyncProps> = ({
  targetRef,
  outlineMaterial,
  enabled,
}) => {
  useLayoutEffect(() => {
    const target = targetRef.current;
    if (!target) return;
    syncActorInvertedHullOutlines(target, outlineMaterial, enabled);
  }, [enabled, outlineMaterial, targetRef]);

  return null;
};
