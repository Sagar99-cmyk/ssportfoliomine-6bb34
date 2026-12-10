import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

let sharedDracoLoader: DRACOLoader | null = null;

/**
 * Returns a shared DRACOLoader configured against `/draco/` static assets
 * so multiple 3D scenes reuse the same decoder worker pool.
 */
export function getSharedDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath('/draco/');
  }
  return sharedDracoLoader;
}

/**
 * Creates a GLTFLoader pre-wired with Draco mesh decompression support.
 */
export function createConfiguredGLTFLoader(manager?: THREE.LoadingManager): GLTFLoader {
  const loader = new GLTFLoader(manager);
  loader.setDRACOLoader(getSharedDracoLoader());
  return loader;
}

/**
 * Safely disposes geometries, materials, and texture maps inside any loaded Three.js hierarchy.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  const disposedTextures = new Set<THREE.Texture>();
  const disposedMaterials = new Set<THREE.Material>();

  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat || disposedMaterials.has(mat)) continue;
        disposedMaterials.add(mat);
        for (const value of Object.values(mat as unknown as Record<string, unknown>)) {
          if (value && (value as THREE.Texture).isTexture && !disposedTextures.has(value as THREE.Texture)) {
            disposedTextures.add(value as THREE.Texture);
            (value as THREE.Texture).dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}
