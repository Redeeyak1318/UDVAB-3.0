import { cameraZ, lastFrameZ, smooth } from "./walkthrough";

// Keep the section itself in document flow so #events always has its final
// scroll destination. Only the visible strip and the grid inside it move.
export function exitHandoff(track: HTMLElement, hero: HTMLElement, navbar: HTMLElement,
  strip: HTMLElement, grid: HTMLElement) {
  const layers = [strip, grid];
  let viewport = 0;
  let stage = 0;
  let width = 0;
  let stripHeight = 0;
  let distance = 0;

  function measure() {
    viewport = window.innerHeight - navbar.getBoundingClientRect().height;
    const bounds = hero.getBoundingClientRect();
    stage = bounds.height;
    width = bounds.width;
    stripHeight = strip.offsetHeight;
    distance = Math.round(window.innerHeight * 2.5);
    track.style.setProperty("--walk-distance", distance + "px");
    return distance;
  }

  function reset() {
    track.removeAttribute("data-exit");
    track.style.removeProperty("--view-height");
    track.style.removeProperty("--crop-center");
    for (const layer of layers) {
      layer.style.removeProperty("--portal-y");
      layer.style.removeProperty("--portal-scale");
      layer.inert = false;
    }
  }

  // Round the approach to full size, matching the final zero velocity.
  function fit(value: number) {
    if (value <= 0.85) return value;
    const t = Math.min(1, (value - 0.85) / 0.3);
    return 0.85 + 0.15 * t * (2 - t);
  }

  function update(progress: number, physical: number) {
    if (progress <= 0.75) {
      if (track.hasAttribute("data-exit")) reset();
      return;
    }

    // Expand the crop to the viewport under the navbar while still inside
    // the tunnel. Keep the 16:9 projection and center its vanishing point.
    const center = smooth(0.75, 0.85, progress);
    const height = stage + (viewport - stage) * center;
    const landed = progress === 1 && physical === 1;
    track.setAttribute("data-exit", landed ? "landed" : "moving");
    track.style.setProperty("--view-height", height + "px");
    track.style.setProperty("--crop-center", (19 + 31 * center) + "%");

    const reveal = smooth(0.80, 0.85, progress);
    const depth = Math.max(0.1, cameraZ(progress) - lastFrameZ);
    // Project the inner lintel of the last rib, just inside its upper edge.
    const canvasHeight = Math.max(height, width * 9 / 16);
    const opening = fit(4.35 * canvasHeight / (depth * height));
    const scale = reveal * fit(4.9 * canvasHeight * 16 / (9 * width * depth));
    const top = height * (0.5 - 0.5 * opening * reveal);
    // Cancel only the real document displacement. Projection uses the playhead.
    const remaining = (1 - physical) * distance;
    const y = top - remaining;

    // Scale the grid around the same origin as the strip. At release the
    // offsets are exactly zero, so removing the transforms moves no pixels.
    for (const layer of layers) {
      layer.inert = progress < 0.98;
      if (landed) {
        layer.style.removeProperty("--portal-y");
        layer.style.removeProperty("--portal-scale");
      } else {
        const offset = layer === strip ? y : y - stripHeight * (1 - scale);
        layer.style.setProperty("--portal-y", offset + "px");
        layer.style.setProperty("--portal-scale", String(scale));
      }
    }
  }

  function dispose() {
    reset();
    track.removeAttribute("data-walk");
    track.style.removeProperty("--walk-distance");
  }

  measure();
  track.setAttribute("data-walk", "");
  return { measure, update, dispose };
}
