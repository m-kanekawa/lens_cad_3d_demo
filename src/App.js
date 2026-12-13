// 完成版

import React, { useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Subtraction, Addition, Brush } from "@react-three/csg";
import { useControls } from "leva";
import { AxisX, AxisY } from "./Axis";

function Side(p) {
  const box_size = Math.abs(p.radius) * 2;
  const box_pos = p.pos - p.depth;

  if (p.radius !== 0) {
    return (
      <Subtraction b>
        <Brush a position={[p.pos, 0, 0]}>
          <sphereGeometry args={[Math.abs(p.radius), 64, 64]} />
        </Brush>
        <Brush b position={[box_pos, 0, 0]}>
          <boxGeometry args={[box_size, box_size + 1, box_size + 1]} />
        </Brush>
      </Subtraction>
    );
  } else return null;
}

function Center(p) {
  const height = p.posEd - p.posSt;
  const center = (p.posSt + p.posEd) / 2;

  return (
    <Brush a position={[center, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[p.dia_out / 2, p.dia_out / 2, height, 64]} />
      <meshBasicMaterial color={p.color} wireframe />
    </Brush>
  );
}

function LensRight(p) {
  if (p.radius === 0) {
    return <Center {...p} />;
  } else if (p.radius > 0) {
    return (
      <mesh>
        <Addition a>
          <Center {...p} />
          <Side
            dia_out={p.dia_out}
            thickness={p.thickness}
            radius={p.radius}
            dia_in={p.dia_in}
            depth={p.depth_R}
            pos={p.posR}
            color={p.color}
          />
        </Addition>
        <meshBasicMaterial color={p.color} wireframe />
      </mesh>
    );
  } else if (p.radius < 0) {
    return (
      <mesh>
        <Subtraction a>
          <Center {...p} />
          <Side
            dia_out={p.dia_out}
            thickness={p.thickness}
            radius={p.radius}
            dia_in={p.dia_in}
            depth={p.depth_R}
            pos={p.posR}
            color={p.color}
          />
        </Subtraction>
        <meshBasicMaterial color={p.color} wireframe />
      </mesh>
    );
  }
}

export default function App() {
  const options = useMemo(() => {
    return {
      dia_out: { value: 3, min: 0, max: 10, step: 0.1 },
      dia_in: { value: 2.7, min: 0, max: 10, step: 0.1 },
      thickness: { value: 1.5, min: 0, max: 10, step: 0.1 },
      radius: { value: 2.1, min: -10, max: 10, step: 0.1 }
    };
  }, []);
  var color = "grey";
  const p = useControls("param", options);

  var depth_R = 0;
  if (p.radius > 0)
    depth_R = p.radius - Math.sqrt(p.radius ** 2 - p.dia_in ** 2 / 4);
  if (p.radius < 0)
    depth_R = p.radius + Math.sqrt(p.radius ** 2 - p.dia_in ** 2 / 4);
  console.log("----");
  console.log("radius", p.radius, "depth_R", depth_R);

  const koba = p.thickness - depth_R;
  console.log("koba", koba);

  const posR = p.thickness / 2 - p.radius;
  console.log("posR", posR);

  const posSt = -(p.thickness / 2);
  const posEd = p.thickness / 2 - depth_R;
  console.log("posSt", posSt, "posEd", posEd);

  if (p.dia_out < p.dia_in) {
    console.error("dia_in should be less than dia_out");
    color = "red";
  }
  if (p.radius !== 0 && Math.abs(p.radius * 2) < p.dia_in) {
    console.error("dia_in should be less than radius*2");
    color = "red";
  }
  if (Math.abs(depth_R) > Math.abs(p.radius)) {
    console.error("depth_R should be less than radius");
    color = "red";
  }
  if (koba < 0) {
    console.error("thickness should be greater than (depth_L + depth_R)");
    color = "red";
  }

  return (
    <Canvas orthographic camera={{ zoom: 60, position: [100, 50, 100] }}>
      <LensRight
        dia_out={p.dia_out}
        dia_in={p.dia_in}
        thickness={p.thickness}
        radius={p.radius}
        depth_R={depth_R}
        posR={posR}
        posSt={posSt}
        posEd={posEd}
        color={color}
      />
      <OrbitControls
        minAzimuthAngle={-Math.PI / 2}
        maxAzimuthAngle={Math.PI / 2}
        minPolarAngle={-Math.PI / 2}
        maxPolarAngle={Math.PI / 2}
      />
      <AxisX color={"red"} />
      <AxisY color={"blue"} />
    </Canvas>
  );
}
