// Blender's wall at Y=3.69 becomes Z=-3.69 after glTF export.
export const entranceZ = -3.69;
export const floorY = 1.19;
export const height = 2.58;
export const bayDepth = 3.15;
export const bayCount = 10;
export const exitZ = entranceZ - bayCount * bayDepth;
export const lastFrameZ = exitZ - 2 * bayDepth;

export function smooth(start: number, end: number, progress: number) {
  const t = Math.max(0, Math.min(1, (progress - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// The adapter moves the arms on frames 6–48 and doors on 32–56.
export function modelPose(progress: number) {
  if (progress <= 0.14) return 6 * progress / (64 * 0.14);
  // One motor curve drives both tracks through the adapter's shared frame.
  const t = Math.min(1, (progress - 0.14) / 0.41);
  return (6 + 50 * t ** 3 * (10 - 15 * t + 6 * t * t)) / 64;
}

// Integral of a smoothstep velocity ramp. Position, velocity and acceleration
// match the constant-speed segment at both joins.
function ramp(elapsed: number, duration: number) {
  const t = elapsed / duration;
  return duration * t ** 3 * (1 - 0.5 * t);
}

export function cameraZ(progress: number) {
  const rise = 0.14, brake = 0.07, duration = 0.43;
  const t = Math.max(0, Math.min(duration, progress - 0.55));
  const length = duration - (rise + brake) / 2;
  const travel = t < rise ? ramp(t, rise)
    : t > duration - brake ? length - ramp(duration - t, brake)
    : t - rise / 2;
  return 16 + (lastFrameZ - 0.3 - 16) * travel / length;
}
