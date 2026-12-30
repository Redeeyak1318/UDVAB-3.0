import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

export function bindHero(arms: GLTF, doors: GLTF): {
  seek(progress: number): void;
  dispose(): void;
};
