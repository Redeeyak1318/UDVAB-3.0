import {
  CircleGeometry, DoubleSide, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion,
} from "three";
import type { HeroAssets } from "./hero-assets";
import type { IdleLights } from "./idle-lights";
import { smooth } from "@/lib/animation/walkthrough";

function pulse(time: number, start: number, duration: number) {
  const t = (time - start) / duration;
  return t > 0 && t < 1 ? Math.sin(Math.PI * t) ** 2 : 0;
}

export function createIdle(canvas: HTMLCanvasElement, assets: HeroAssets,
  lights: IdleLights, invalidate: () => void) {
  const hero = canvas.closest(".hero");
  const button = hero?.querySelector<HTMLElement>(".explore");
  const arrow = button?.querySelector("svg");
  const lens = new CircleGeometry(0.038, 12);
  const joints = ["Shoulder", "Elbow", "Wrist", "JawA", "JawB"];
  const hubs = [[0.52, 0.44], [0.465, 0.395], [0.276, 0.24]];
  const parts = ["L", "R"].flatMap((side, arm) => joints.flatMap((joint, index) => {
    const node = assets.arms.getObjectByName(side + "_" + joint);
    if (!node) return [];
    const saved = new Quaternion();
    const hub = hubs[index];
    const indicator = hub ? new Mesh(lens, new MeshBasicMaterial({
      color: "#ffab49", side: DoubleSide, transparent: true, depthWrite: false, toneMapped: false,
    })) : null;
    if (indicator) {
      indicator.position.set(0, hub[0] * 0.55, (arm ? -1 : 1) * (hub[1] + 0.13));
      indicator.scale.setScalar(hub[0] / 0.52);
      indicator.visible = false;
      node.add(indicator);
    }
    return [{ node, saved, indicator, arm, index }];
  }));

  const lamps = new Map<MeshStandardMaterial, number>();
  assets.doors.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (material instanceof MeshStandardMaterial && material.name === "Illuminated") {
        lamps.set(material, material.emissiveIntensity);
      }
    }
  });

  let visible = false;
  let hovered = button?.matches(":hover") ?? false;
  let hover = 0;
  let time = 0;
  let weight = 1;
  let last = performance.now();
  let request = 0;
  let clock = 0;
  let focused = button?.matches(":focus-visible") ?? false;
  const bulbs = Array.from(lamps);
  let applied = false;
  const active = () => visible && !document.hidden && weight > 0;

  function tick() {
    if (!active()) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    time = clock % 10.5;
    const target = Number(hovered || focused);
    hover += Math.sign(target - hover) * Math.min(Math.abs(target - hover), dt * 4);
    invalidate();
    request = requestAnimationFrame(tick);
  }

  function resume() {
    cancelAnimationFrame(request);
    last = performance.now();
    if (active()) request = requestAnimationFrame(tick);
  }

  function enter() { hovered = true; }
  function leave() { hovered = false; }
  function focus() { focused = true; }
  function blur() { focused = false; }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    resume();
  });
  observer.observe(canvas);
  document.addEventListener("visibilitychange", resume);
  button?.addEventListener("pointerenter", enter);
  button?.addEventListener("pointerleave", leave);

  button?.addEventListener("focus", focus);
  button?.addEventListener("blur", blur);

  function progress(value: number) {
    const wasEnabled = weight > 0;
    weight = 1 - smooth(0, 0.065, value);
    if (wasEnabled !== (weight > 0)) resume();
  }

  // Add offsets only for the draw. Never leave an idle transform in the
  // hierarchy for the next mixer seek, including when the mixer skips a write.
  function beforeDraw() {
    const amount = active() ? weight : 0;
    lights.cycle.value = time;
    lights.strength.value = amount;
    lights.doorTime.value = clock % 4.05;
    lights.hover.value = amount * smooth(0, 1, hover);
    if (arrow) arrow.style.translate = "0 " + (3 * amount * pulse(clock % 2.8, 0.4, 1.25)) + "px";
    if (!amount && !applied) return;
    applied = amount > 0;
    for (const { node, saved, indicator, arm, index } of parts) {
      if (amount) saved.copy(node.quaternion);
      // Overlap the hand-off between axes. Each arm has its own cadence.
      const period = arm ? 3.46 : 3.18;
      const phase = clock + arm * 1.23;
      const cycle = Math.floor(phase / period);
      const t = (phase % period) / period;
      const variation = 0.9 + 0.1 * Math.sin(cycle * 2.4 + arm);
      let angle = 0;
      if (index === 0) angle = 1.1 * pulse(t, 0, 0.46);
      if (index === 1) angle = -1.65 * pulse(t, 0.16, 0.45);
      if (index === 2) angle = 2.7 * pulse(t, 0.49, 0.41);
      if (index >= 3 && (cycle + arm) % 3 === 1) {
        angle = (index === 3 ? 1 : -1) * 1.05 * pulse(t, 0.68, 0.24);
      }
      angle *= variation;
      if (angle && amount) node.rotateZ(angle * amount * Math.PI / 180);
      if (indicator) {
        indicator.material.opacity = amount * pulse(time, 1.7 + index * 0.48 + arm * 0.22, 0.85);
        indicator.visible = indicator.material.opacity > 0;
      }
    }
    for (const [material, initial] of bulbs) {
      material.emissiveIntensity = initial * (1 + 0.65 * amount * pulse(time, 7.45, 1.1));
    }
  }

  function afterDraw() {
    if (!applied) return;
    for (const { node, saved } of parts) node.quaternion.copy(saved);
  }

  function dispose() {
    cancelAnimationFrame(request);
    button?.removeEventListener("focus", focus);
    button?.removeEventListener("blur", blur);
    observer.disconnect();
    document.removeEventListener("visibilitychange", resume);
    button?.removeEventListener("pointerenter", enter);
    button?.removeEventListener("pointerleave", leave);
    arrow?.style.removeProperty("translate");
    for (const { indicator } of parts) {
      indicator?.removeFromParent();
      indicator?.material.dispose();
    }
    lens.dispose();
    for (const [material, initial] of bulbs) material.emissiveIntensity = initial;
  }

  return { beforeDraw, afterDraw, progress, dispose };
}
