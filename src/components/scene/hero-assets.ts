import { Mesh, SkinnedMesh, SRGBColorSpace, Texture, TextureLoader, type Material } from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { bindHero } from "@/hero-motion.mjs";

// Each mount owns its scenes. The adapter changes PortalMask and mixer state.
function release(asset: GLTF) {
  const resources = new Set<{ dispose(): void }>();
  asset.scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    resources.add(object.geometry);
    if (object instanceof SkinnedMesh) resources.add(object.skeleton);
    const materials: Material[] = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      resources.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof Texture) resources.add(value);
      }
    }
  });
  for (const resource of resources) {
    if (resource instanceof Texture && typeof ImageBitmap !== "undefined" &&
        resource.image instanceof ImageBitmap) resource.image.close();
    resource.dispose();
  }
}

export async function loadHero(signal: AbortSignal) {
  const loader = new GLTFLoader();
  async function load(name: string) {
    const response = await fetch(`/models/${name}.glb`, { signal });
    if (!response.ok) throw new Error(`Failed to load ${name}`);
    const buffer = await response.arrayBuffer();
    signal.throwIfAborted();
    return loader.parseAsync(buffer, "/models/");
  }

  const [arms, doors, plate] = await Promise.allSettled([
    load("robotic-arms"), load("mechanical-doors"),
    new TextureLoader().loadAsync("/images/Lab.webp"),
  ]);
  function releaseModels() {
    if (arms.status === "fulfilled") release(arms.value);
    if (doors.status === "fulfilled") release(doors.value);
    if (plate.status === "fulfilled") plate.value.dispose();
  }

  try {
    signal.throwIfAborted();
    if (arms.status === "rejected") throw arms.reason;
    if (doors.status === "rejected") throw doors.reason;
    if (plate.status === "rejected") throw plate.reason;
    plate.value.colorSpace = SRGBColorSpace;
    plate.value.anisotropy = 4;
    const motion = bindHero(arms.value, doors.value);
    motion.seek(0);
    return {
      arms: arms.value.scene,
      doors: doors.value.scene,
      plate: plate.value,
      seek: motion.seek,
      dispose() {
        motion.dispose();
        releaseModels();
      },
    };
  } catch (error) {
    releaseModels();
    throw error;
  }
}

export type HeroAssets = Awaited<ReturnType<typeof loadHero>>;
