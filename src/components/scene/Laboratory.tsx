import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer } from "@react-three/drei";
import { PerspectiveCamera } from "three";
import { loadHero, type HeroAssets } from "./hero-assets";
import { connectHeroScroll, type HeroSequence } from "@/lib/animation/hero-scroll";
import { cameraZ, modelPose, smooth, floorY, height } from "@/lib/animation/walkthrough";
import { EntrancePortal } from "./EntrancePortal";
import { LaboratoryCorridor } from "./LaboratoryCorridor";
import { createIdle } from "./hero-idle";
import { idleLights } from "./idle-lights";

type SceneProps = {
  onReady: (sequence: HeroSequence) => void;
  onFailure: () => void;
};

function studioCamera() {
  // Keep the projection independent of rounded DOM measurements.
  const camera = Object.assign(new PerspectiveCamera(28.89, 16 / 9, 0.1, 100), { manual: true });
  camera.position.set(0, 2.08, 16);
  camera.rotation.x = 0.035;
  return camera;
}

function Studio() {
  return (
    <>
      <hemisphereLight args={["#fffdf9", "#d8cfc5", 0.62]} />
      <directionalLight position={[-5, 7, 4]} color="#fff8ef" intensity={1.35} />
      <directionalLight position={[5, 7, 4]} intensity={0.84} />
      <directionalLight position={[0, 6, -2]} intensity={0.8} />
      {/* Broad ceiling reflections and narrow side highlights on the original paint and metal. */}
      <Environment frames={1} resolution={128} background={false}>
        <Lightformer position={[-5, 7, 4]} target={[0, 1, 0]} scale={[6, 4, 1]} intensity={3.6} />
        <Lightformer position={[5, 7, 4]} target={[0, 1, 0]} scale={[6, 4, 1]} intensity={3.1} />
        <Lightformer position={[0, 6, -2]} target={[0, 1, 0]} scale={[8, 2, 1]} intensity={3.2} />
        <Lightformer position={[-7, 2, 1]} target={[0, 1, 0]} scale={[0.8, 5, 1]} intensity={2.4} />
        <Lightformer position={[7, 2, 1]} target={[0, 1, 0]} scale={[0.8, 5, 1]} intensity={2.4} />
      </Environment>
      <ContactShadows
        position={[0, 0, 0]}
        scale={[20, 8]}
        resolution={512}
        frames={1}
        far={0.55}
        blur={1.45}
        opacity={0.6}
      />
    </>
  );
}

function Composition({ assets, onReady, onFailure }: SceneProps & { assets: HeroAssets }) {
  const gl = useThree(state => state.gl);
  const get = useThree(state => state.get);
  const invalidate = useThree(state => state.invalidate);
  const presented = useRef(false);
  const motion = useRef({ progress: 0, pose: 0 });
  const [lights] = useState(idleLights);
  const idle = useRef<ReturnType<typeof createIdle> | null>(null);

  useLayoutEffect(() => {
    const controller = createIdle(gl.domElement, assets, lights, invalidate);
    controller.progress(motion.current.progress);
    idle.current = controller;
    return () => {
      idle.current = null;
      controller.dispose();
    };
  }, [gl, assets, lights, invalidate]);
  const debug = useRef<HTMLPreElement | null>(null);

  useLayoutEffect(() => {
    if (process.env.NODE_ENV !== "development" ||
        new URLSearchParams(window.location.search).get("debugHero") !== "1") return;
    const panel = document.createElement("pre");
    panel.style.cssText = "position:fixed;bottom:12px;right:12px;z-index:1000;background:#000c;color:white;padding:10px;font:12px/1.5 monospace;pointer-events:none";
    document.body.append(panel);
    debug.current = panel;
    return () => {
      debug.current = null;
      panel.remove();
    };
  }, []);

  useLayoutEffect(() => {
    const canvas = gl.domElement;
    canvas.addEventListener("webglcontextlost", onFailure);
    return () => canvas.removeEventListener("webglcontextlost", onFailure);
  }, [gl, onFailure]);

  // Render after the studio passes, with one shared depth buffer for both GLBs.
  useFrame(({ scene, camera }) => {
    try {
      if (gl.getContext().isContextLost()) return onFailure();
      idle.current?.beforeDraw();
      try {
        gl.render(scene, camera);
      } finally {
        idle.current?.afterDraw();
      }
      if (debug.current) {
        const { progress, pose } = motion.current;
        // The adapter keeps its mixers private. Report the normalized clip
        // inputs from the exact frame sent to seek, not mesh displacement.
        const frame = 64 * pose;
        const percent = (n: number) => (100 * Math.min(1, Math.max(0, n))).toFixed(1) + "%";
        debug.current.textContent = [
          "Scroll     " + percent(progress),
          "Camera Z   " + camera.position.z.toFixed(3),
          "Door clip  " + percent((frame - 32) / 24),
          "Arm clip   " + percent((frame - 6) / 42),
          "Corridor   " + Boolean(scene.getObjectByName("LaboratoryCorridor")),
          "Portal     " + Boolean(scene.getObjectByName("EntrancePortal")),
        ].join("\n");
      }
      if (!presented.current) {
        presented.current = true;
        onReady({
          connect: () => connectHeroScroll(gl.domElement, progress => {
            const active = get().camera;
            const pose = modelPose(progress);
            const center = smooth(0.55, 0.73, progress);
            assets.seek(pose);
            idle.current?.progress(progress);
            active.position.set(0, 2.08 + (floorY + height / 2 - 2.08) * center, cameraZ(progress));
            active.rotation.x = 0.035 * (1 - center);
            motion.current.progress = progress;
            motion.current.pose = pose;
            invalidate();
          }),
        });
      }
    } catch {
      onFailure();
    }
  }, 1);

  return (
    <>
      <Studio />
      <EntrancePortal plate={assets.plate} lights={lights} />
      <LaboratoryCorridor />
      <primitive object={assets.arms} dispose={null} />
      <primitive object={assets.doors} dispose={null} />
    </>
  );
}

export default function Laboratory({ onFailure, ...props }: SceneProps) {
  const [camera] = useState(studioCamera);
  const [assets, setAssets] = useState<HeroAssets | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let owned: HeroAssets | undefined;
    loadHero(controller.signal).then(result => {
      if (controller.signal.aborted) {
        result.dispose();
        return;
      }
      owned = result;
      setAssets(result);
    }).catch(() => {
      if (!controller.signal.aborted) onFailure();
    });

    return () => {
      controller.abort();
      owned?.dispose();
    };
  }, [onFailure]);

  if (!assets) return null;

  return (
    <Canvas
      camera={camera}
      frameloop="demand"
      dpr={[1, 1.5]}
      gl={{ alpha: true, antialias: true, depth: true }}
      style={{ pointerEvents: "none" }}
    >
      <Composition assets={assets} onFailure={onFailure} {...props} />
    </Canvas>
  );
}
