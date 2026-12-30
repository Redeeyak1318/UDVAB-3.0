import { useMemo } from "react";
import { DoubleSide, Vector3, type Texture } from "three";
import { entranceZ, floorY } from "@/lib/animation/walkthrough";
import { plateVertex, plateFragment, type IdleLights } from "./idle-lights";

// Project the original photograph from the calibrated camera onto two surfaces.
// The aperture is cut out of the wall, so there is no photographed tunnel behind it.
function projectPlate() {
  const positions: number[] = [];
  const uv: number[] = [];
  const slope = Math.tan(28.89 * Math.PI / 360);
  const sin = Math.sin(0.035);
  const cos = Math.cos(0.035);
  const wall = entranceZ + 0.01;
  const distance = 16 - wall;
  const rise = floorY - 2.08;
  const threshold = (1 - (rise * cos - distance * sin) / (distance * cos + rise * sin) / slope) / 2;

  function point(u: number, v: number) {
    const y = (1 - 2 * v) * slope;
    const depth = v <= threshold ? distance / (cos - y * sin) : rise / (sin + y * cos);
    positions.push((2 * u - 1) * slope * 16 / 9 * depth, 2.08 + depth * (sin + y * cos),
      16 - depth * (cos - y * sin));
    uv.push(u, 1 - v);
  }

  function strip(top: number, bottom: number, left: number, right: number, l = left, r = right) {
    point(left, top); point(l, bottom); point(right, top);
    point(right, top); point(l, bottom); point(r, bottom);
  }

  // Aperture follows the source mask's octagonal outline, tucked under the gasket.
  const edges = [[380 / 941, 115 / 1672], [452 / 941, 194 / 1672],
    [549 / 941, 194 / 1672], [threshold, 125 / 1672]];
  strip(0, edges[0][0], 0, 1);
  for (let i = 1; i < edges.length; i++) {
    const [top, a] = edges[i - 1];
    const [bottom, b] = edges[i];
    strip(top, bottom, 0, 0.5 - a, 0, 0.5 - b);
    strip(top, bottom, 0.5 + a, 1, 0.5 + b, 1);
  }
  const wallCount = positions.length / 3;
  // Subdivide toward the viewer to preserve perspective on the receding grate.
  for (let i = 0; i < 96; i++) {
    strip(threshold + (1 - threshold) * i / 96, threshold + (1 - threshold) * (i + 1) / 96, 0, 1);
  }
  return { positions: new Float32Array(positions), uv: new Float32Array(uv), wallCount };
}

type Point = [number, number];
const profile: Point[] = [
  [-1.35, floorY], [-2.1, 1.93], [-2.1, 2.97], [-1.24, 3.75],
  [1.24, 3.75], [2.1, 2.97], [2.1, 1.93], [1.35, floorY],
];

// Build a continuous stepped metal reveal just in front of the original depth mask.
function reveal(outer: number, front: number, inner: number, back: number) {
  const vertices: number[] = [];
  function vertex([x, y]: Point, scale: number, offset: number) {
    const p = new Vector3(x * scale, 2.47 + (y - 2.47) * scale, entranceZ + offset);
    vertices.push(p.x, p.y, p.z);
  }
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1], b = profile[i];
    vertex(a, outer, front); vertex(b, outer, front); vertex(a, inner, back);
    vertex(b, outer, front); vertex(b, inner, back); vertex(a, inner, back);
  }
  return new Float32Array(vertices);
}

const bands = [
  { vertices: reveal(1.064, 0.04, 1.024, 0.085), color: "#484441" },
  { vertices: reveal(1.024, 0.085, 1.012, 0.085), color: "#bcb5ad" },
  { vertices: reveal(1.012, 0.085, 0.974, 0.025), color: "#242427" },
  { vertices: reveal(0.974, 0.025, 0.974, -0.38), color: "#605c58" },
];

export function EntrancePortal({ plate, lights }: { plate: Texture; lights: IdleLights }) {
  const { positions, uv, wallCount } = useMemo(() => projectPlate(), []);
  const uniforms = useMemo(() => ({ plate: { value: plate }, ...lights }), [plate, lights]);
  return (
    <>
      {/* Paint before PortalMask (-100) without occluding the original arm bases. */}
      <mesh name="EntrancePortal" renderOrder={-200}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-uv" args={[uv, 2]} />
        </bufferGeometry>
        <shaderMaterial uniforms={uniforms} vertexShader={plateVertex} fragmentShader={plateFragment}
          depthWrite={false} toneMapped={false} side={DoubleSide} />
      </mesh>
      {/* Occlude the rectangular seals around the exact aperture. Keep the
          projected foreground floor out of the depth pass to protect the arms. */}
      <mesh renderOrder={-150}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions.subarray(0, wallCount * 3), 3]} />
        </bufferGeometry>
        <meshBasicMaterial colorWrite={false} side={DoubleSide} />
      </mesh>
      <mesh renderOrder={-150} position={[0, floorY - 0.5, entranceZ + 0.01]}>
        <planeGeometry args={[12, 1]} />
        <meshBasicMaterial colorWrite={false} side={DoubleSide} />
      </mesh>
      {bands.map(({ vertices, color }) => (
        <mesh key={color}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[vertices, 3]} />
          </bufferGeometry>
          <meshBasicMaterial color={color} side={DoubleSide} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}
