import {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {AuraExpression} from './types';

// Exact 4x2 sprite atlas grid mapping (col 0..3, row 0 top / row 1 bottom)
const ATLAS_SLOTS: Record<string, {col: number; row: number}> = {
  deadpan: {col: 0, row: 0},
  smirk: {col: 1, row: 0},
  closed_eyes_calm: {col: 2, row: 0},
  open_laugh: {col: 3, row: 0},
  shock: {col: 0, row: 1},
  talk_open: {col: 1, row: 1},
  talk_mid: {col: 2, row: 1},
  glowing_eye_glint: {col: 3, row: 1},
};

export interface FaceDecalOptions {
  atlasPng: string;
  textures: Record<string, THREE.Texture>;
  expression: AuraExpression;
  isTalking?: boolean;
  frame: number;
  fps: number;
  blinkPhaseOffset?: number;
}

/**
 * Deterministic Face Texture & UV-Offset Controller (ZERO Suspense races).
 * Uses preloaded textures from useAuraAssets (guarded by delayRender()).
 */
export function useFaceDecalMaterial({
  atlasPng,
  textures,
  expression,
  isTalking = false,
  frame,
  fps,
  blinkPhaseOffset = 0,
}: FaceDecalOptions): THREE.MeshStandardMaterial {
  const basePrefix = atlasPng.replace(/_atlas\.png$/i, '');
  const rawAtlas = textures[atlasPng];
  const rawSweat = textures[`${basePrefix}_sweat_panic.png`];
  const rawWink = textures[`${basePrefix}_smug_wink.png`];

  const atlasTex = useMemo(() => {
    if (!rawAtlas) return null;
    const t = rawAtlas.clone();
    t.colorSpace = THREE.SRGBColorSpace;
    // glTF curved FaceMesh exports Blender v=1 (top) at v=0 -> flipY=false puts eyes on top, mouth on bottom!
    t.flipY = false;
    t.repeat.set(0.25, 0.5);
    t.wrapS = THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  }, [rawAtlas]);

  const sweatTex = useMemo(() => {
    if (!rawSweat) return null;
    const t = rawSweat.clone();
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.repeat.set(1, 1);
    t.offset.set(0, 0);
    t.needsUpdate = true;
    return t;
  }, [rawSweat]);

  const winkTex = useMemo(() => {
    if (!rawWink) return null;
    const t = rawWink.clone();
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.repeat.set(1, 1);
    t.offset.set(0, 0);
    t.needsUpdate = true;
    return t;
  }, [rawWink]);

  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        transparent: true,
        alphaTest: 0.06,
        roughness: 0.35,
        metalness: 0.0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      atlasTex?.dispose();
      sweatTex?.dispose();
      winkTex?.dispose();
      material.dispose();
    };
  }, [atlasTex, sweatTex, winkTex, material]);

  let effExpr: AuraExpression = expression;
  if (
    isTalking &&
    expression !== 'glowing_eye_glint' &&
    expression !== 'shock' &&
    expression !== 'sweat_panic' &&
    expression !== 'smug_wink'
  ) {
    const syl = Math.floor(frame / Math.max(2, Math.round(fps * 0.14))) % 3;
    effExpr = syl === 1 ? 'talk_mid' : 'talk_open';
  } else if (expression === 'deadpan' || expression === 'smirk') {
    const period = Math.round(fps * 3.2);
    const phase = (frame + blinkPhaseOffset) % period;
    if (phase >= period - 4 && phase < period - 1) {
      effExpr = 'closed_eyes_calm';
    }
  }

  if (effExpr === 'sweat_panic' && sweatTex) {
    material.map = sweatTex;
    material.emissiveMap = null;
    material.emissive.set('#000000');
    material.emissiveIntensity = 0;
  } else if (effExpr === 'smug_wink' && winkTex) {
    material.map = winkTex;
    material.emissiveMap = null;
    material.emissive.set('#000000');
    material.emissiveIntensity = 0;
  } else if (atlasTex) {
    const slot = ATLAS_SLOTS[effExpr] ?? ATLAS_SLOTS.deadpan;
    atlasTex.repeat.set(0.25, 0.5);
    // With flipY=false, PNG top half (row 0) sits at v=0.0..0.5, bottom half (row 1) at v=0.5..1.0!
    atlasTex.offset.set(slot.col * 0.25, slot.row === 0 ? 0.0 : 0.5);
    atlasTex.needsUpdate = true;
    material.map = atlasTex;

    if (effExpr === 'glowing_eye_glint') {
      material.emissiveMap = atlasTex;
      material.emissive.set('#9ceeff');
      material.emissiveIntensity = 1.15;
    } else if (atlasPng.includes('giant_titan')) {
      material.emissiveMap = atlasTex;
      material.emissive.set('#ffbb33');
      material.emissiveIntensity = 1.35;
    } else {
      material.emissiveMap = null;
      material.emissive.set('#000000');
      material.emissiveIntensity = 0;
    }
  }

  material.needsUpdate = true;
  return material;
}
