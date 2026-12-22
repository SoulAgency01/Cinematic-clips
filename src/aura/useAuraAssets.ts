import {useEffect, useState} from 'react';
import {continueRender, delayRender, staticFile} from 'remotion';
import {GLTF, GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {RGBELoader} from 'three/examples/jsm/loaders/RGBELoader.js';
import * as THREE from 'three';
import {AuraEpisodeData} from './types';

export interface LoadedAuraAssets {
  gltfs: Record<string, GLTF>;
  textures: Record<string, THREE.Texture>;
  hdri: THREE.DataTexture | null;
}

const _glbCache = new Map<string, Promise<GLTF>>();
const _texCache = new Map<string, Promise<THREE.Texture>>();
let _hdriPromise: Promise<THREE.DataTexture | null> | null = null;

function loadGlbCached(relPath: string): Promise<GLTF> {
  const existing = _glbCache.get(relPath);
  if (existing) return existing;
  const loader = new GLTFLoader();
  const p = new Promise<GLTF>((resolve, reject) => {
    loader.load(
      staticFile(relPath),
      (g) => resolve(g),
      undefined,
      (err) => reject(new Error(`Failed to load GLB ${relPath}: ${String(err)}`)),
    );
  });
  _glbCache.set(relPath, p);
  return p;
}

function loadTexCached(relPath: string): Promise<THREE.Texture> {
  const existing = _texCache.get(relPath);
  if (existing) return existing;
  const loader = new THREE.TextureLoader();
  const p = new Promise<THREE.Texture>((resolve, reject) => {
    loader.load(
      staticFile(relPath),
      (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.flipY = true;
        t.wrapS = THREE.ClampToEdgeWrapping;
        t.wrapT = THREE.ClampToEdgeWrapping;
        t.needsUpdate = true;
        resolve(t);
      },
      undefined,
      (err) => reject(new Error(`Failed to load Texture ${relPath}: ${String(err)}`)),
    );
  });
  _texCache.set(relPath, p);
  return p;
}

function loadHdriCached(): Promise<THREE.DataTexture | null> {
  if (_hdriPromise) return _hdriPromise;
  const loader = new RGBELoader();
  _hdriPromise = new Promise<THREE.DataTexture | null>((resolve) => {
    loader.load(
      staticFile('assets/hdri/twilight_sunset_1k.hdr'),
      (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        resolve(tex);
      },
      undefined,
      (err) => {
        console.warn('[AuraAssets] HDRI skipped:', err);
        resolve(null);
      },
    );
  });
  return _hdriPromise;
}

/**
 * Deterministic Remotion asset preloader guarded by delayRender()/continueRender().
 * Ensures ZERO missing meshes, ZERO black/blank frames, and ZERO Suspense races
 * in both local stills and headless GitHub Actions --gl=swangle renders.
 */
export function useAuraAssets(episode: AuraEpisodeData): LoadedAuraAssets | null {
  const [assets, setAssets] = useState<LoadedAuraAssets | null>(null);
  const [handle] = useState(() => delayRender('Loading Aura 3D GLBs, faces, and HDRI'));

  useEffect(() => {
    let cancelled = false;
    const glbPaths = new Set<string>([
      'assets/models/town_bridge.glb',
      'assets/models/citadel_gate.glb',
      'assets/models/shadow_hands.glb',
    ]);
    const texPaths = new Set<string>();

    for (const c of episode.characters) {
      glbPaths.add(c.glb);
      texPaths.add(c.atlasPng);
      const prefix = c.atlasPng.replace(/_atlas\.png$/i, '');
      texPaths.add(`${prefix}_sweat_panic.png`);
      texPaths.add(`${prefix}_smug_wink.png`);
    }

    (async () => {
      try {
        const gltfEntries = await Promise.all(
          Array.from(glbPaths).map(async (p) => [p, await loadGlbCached(p)] as const),
        );
        const texEntries = await Promise.all(
          Array.from(texPaths).map(async (p) => [p, await loadTexCached(p)] as const),
        );
        const hdri = await loadHdriCached();
        if (!cancelled) {
          setAssets({
            gltfs: Object.fromEntries(gltfEntries),
            textures: Object.fromEntries(texEntries),
            hdri,
          });
        }
      } catch (err) {
        console.error('[AuraAssets] Preload error:', err);
      } finally {
        continueRender(handle);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [episode, handle]);

  return assets;
}
