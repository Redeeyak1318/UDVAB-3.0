import { useLayoutEffect, useRef } from "react";
import { Color, Matrix4, Vector3, type InstancedMesh } from "three";
import { bayCount, bayDepth, entranceZ, lastFrameZ, floorY, height } from "@/lib/animation/walkthrough";

type Finish = "ceramic" | "steel" | "lamps";
type Part = { transform: Matrix4; color: Color };
const batches: Record<Finish, Part[]> = { ceramic: [], steel: [], lamps: [] };
const seal = "#292a2c";
const alloy = "#999993";
const enamel = "#f5f1eb";
const orange = "#ff5709";

function box(finish: Finish, color: string, x: number, y: number, z: number,
  width: number, h: number, depth: number, angle = 0) {
  const transform = new Matrix4().makeRotationZ(angle);
  transform.scale(new Vector3(width, h, depth));
  transform.setPosition(x, y, z);
  batches[finish].push({ transform, color: new Color(color) });
}

function rib(z: number) {
  for (const side of [-1, 1]) {
    // Angled braces follow the chamfers on the entrance.
    for (const [depth, width, color] of [[0.24, 0.18, seal], [0.26, 0.125, "#c7c4bf"]] as const) {
      box("steel", color, side * 2.035, height / 2, z, width, 1.33, depth);
      box("steel", color, side * 1.72, height - 0.395, z, 1.01, width, depth, side * -Math.PI / 4);
      box("steel", color, side * 1.72, 0.395, z, 1.01, width, depth, side * Math.PI / 4);
    }
    box("steel", seal, side * 2.01, 1.28, z, 0.22, 0.34, 0.275);
    box("lamps", orange, side * 1.894, 1.28, z, 0.02, 0.15, 0.07);
    box("lamps", "#ff852a", side * 1.71, 0.426, z + 0.134, 0.46, 0.026, 0.012, side * Math.PI / 4);
  }
  box("steel", seal, 0, height - 0.064, z, 2.94, 0.128, 0.25);
  box("steel", alloy, 0, height - 0.064, z, 2.86, 0.089, 0.27);
}

function segment(index: number) {
  const length = bayDepth;
  const z = entranceZ - length * (index + 0.5);
  const front = z + length / 2;

  box("steel", seal, 0, -0.055, z, 4.36, 0.11, length + 0.002);
  box("steel", "#4b4a48", 0, height + 0.055, z, 4.36, 0.11, length + 0.002);
  for (const side of [-1, 1]) {
    box("steel", seal, side * 2.18, height / 2, z, 0.1, height, length + 0.002);
    for (const offset of [-length / 4, length / 4]) {
      const center = z + offset;
      box("ceramic", enamel, side * 2.11, 1.34, center, 0.06, 1.15, length / 2 - 0.018);
      box("ceramic", "#d9d5cf", side * 2.11, 2.24, center, 0.07, 0.62, length / 2 - 0.018);
      box("steel", "#979795", side * 2.1, 0.37, center, 0.08, 0.74, length / 2 - 0.018);
      box("ceramic", "#d8d5cf", side * 1.11, height - 0.02, center, 1.46, 0.04, length / 2 - 0.026);
      box("steel", "#c3bfba", side * 1.62, 0.01, center, 1.035, 0.02, length / 2 - 0.016);
      box("steel", seal, side * 1.08, height - 0.05, center, 0.166, 0.05, 1.46);
      box("lamps", "#fffaf4", side * 1.08, height - 0.078, center, 0.094, 0.012, 1.32);
    }
    box("steel", "#484849", side * 2.045, 1.87, z, 0.1, 0.115, length);
    box("lamps", "#fff6e6", side * 1.99, 1.84, z, 0.015, 0.024, 2.4);
    box("steel", "#bdb9b2", side * 2.04, 0.8, z, 0.09, 0.105, length);
    box("ceramic", orange, side * 1.978, 0.8, z, 0.055, 0.045, length);
    for (let i = 0; i < 6; i++) {
      box("steel", seal, side * 2.068, 1.52, z - 0.54 + i * 0.055, 0.03, 0.17, 0.026);
    }
    // Edge channels, painted hazard bars and inset guide lights.
    box("steel", "#dedbd7", side * 1.069, 0.017, z, 0.076, 0.034, length);
    for (let i = 0; i < 12; i++) {
      box("ceramic", orange, side * 1.23, 0.024, front - (i + 0.5) * length / 12, 0.12, 0.008, 0.224);
    }
    box("lamps", "#ff8027", side * 1.065, 0.036, z, 0.029, 0.008, 0.65);
  }

  // Cross members and longitudinal bars over a continuous dark subfloor.
  for (let i = 0; i < 42; i++) {
    box("steel", "#89898a", 0, 0.013, front - (i + 0.5) * length / 42, 2.06, 0.026, 0.024);
  }
  for (let i = -12; i <= 12; i++) {
    box("steel", i === 0 ? "#d9d9d6" : alloy, i * 0.082, 0.019, z, i === 0 ? 0.036 : 0.014, 0.022, length);
  }
  box("steel", alloy, 0, 0.018, z, 2.06, 0.028, 0.047);
  for (const offset of [-0.86, 0, 0.86]) {
    box("steel", "#767677", 0, height - 0.035, z + offset, 0.78, 0.07, 0.85);
    box("lamps", "#fffefd", 0, height - 0.073, z + offset, 0.66, 0.01, 0.76);
  }
  rib(front - 0.66);
}

// Leave the far end open to the live DOM underneath the transparent canvas.
for (let i = 0; i < bayCount + 2; i++) segment(i);
rib(lastFrameZ + 0.2);

// One static instance buffer per finish. R3F owns the meshes and their GPU resources.
function Batch({ finish }: { finish: Finish }) {
  const ref = useRef<InstancedMesh>(null);
  const parts = batches[finish];
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    parts.forEach(({ transform, color }, index) => {
      mesh.setMatrixAt(index, transform);
      mesh.setColorAt(index, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [parts]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, parts.length]}>
      <boxGeometry />
      {finish === "lamps" ? <meshBasicMaterial toneMapped={false} /> : (
        <meshStandardMaterial
          metalness={finish === "steel" ? 0.48 : 0.08}
          roughness={finish === "steel" ? 0.41 : 0.62}
          envMapIntensity={1.15}
        />
      )}
    </instancedMesh>
  );
}

export function LaboratoryCorridor() {
  return (
    <group name="LaboratoryCorridor" position={[0, floorY, 0]}>
      <Batch finish="steel" />
      <Batch finish="ceramic" />
      <Batch finish="lamps" />
    </group>
  );
}
