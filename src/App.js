import React, { useMemo } from "react";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Line } from "@react-three/drei";
import { Subtraction, Addition, Brush } from "@react-three/csg";
import { useControls } from "leva";
import { AxisX, AxisY } from "./Axis";

// --- レンズ形状コンポーネント（元のコードそのまま） ---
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
  const geometry = useMemo(() => {
    const points = [];
    const rOut = p.dia_out / 2;
    const rIn = p.dia_in / 2;

    // 1. 左面（平面）の中心から外周へ
    points.push(new THREE.Vector2(0, p.posSt));
    points.push(new THREE.Vector2(rOut, p.posSt));

    // 2. 外周の側面（コバ厚部分）を右端まで
    points.push(new THREE.Vector2(rOut, p.posEd));

    // 3. 有効径（dia_in）までの平らな縁部分（dia_out > dia_in の場合）
    if (rOut > rIn) {
      points.push(new THREE.Vector2(rIn, p.posEd));
    }

    // 4. 右面（有効径の端から光軸中心 r=0 までのレンズ面）
    if (p.radius === 0) {
      // 平面の場合
      points.push(new THREE.Vector2(0, p.posEd));
    } else {
      // 球面の場合：32分割して滑らかな曲線プロファイルを生成
      const segments = 32;
      const R = Math.abs(p.radius);
      const sign = Math.sign(p.radius); // 凸面(+1) / 凹面(-1)

      for (let i = 1; i <= segments; i++) {
        const r = rIn * (1 - i / segments);
        const x = p.posR + sign * Math.sqrt(Math.max(0, R * R - r * r));
        points.push(new THREE.Vector2(r, x));
      }
    }

    // Y軸周りに64分割で回転体を生成
    const geo = new THREE.LatheGeometry(points, 64);
    // LatheGeometryはY軸が回転軸なので、Z軸周りに-90度回転させてX軸（光軸）に合わせる
    geo.rotateZ(-Math.PI / 2);
    return geo;
  }, [p.dia_out, p.dia_in, p.posSt, p.posEd, p.radius, p.posR]);

  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial color={p.color} wireframe />
    </mesh>
  );
}

// --- スネルの法則による3Dベクトル屈折計算 ---
// I: 入射ベクトル(正規化済), N: 法線ベクトル(入射側を向く正規化済), eta: n1 / n2
function refractVector(I, N, eta) {
  const cosI = -N.dot(I);
  const sinT2 = eta * eta * (1.0 - cosI * cosI);
  if (sinT2 > 1.0) return null; // 全反射
  const cosT = Math.sqrt(1.0 - sinT2);
  return I.clone()
    .multiplyScalar(eta)
    .add(N.clone().multiplyScalar(eta * cosI - cosT))
    .normalize();
}

// --- 光線追跡（Ray Tracing）コンポーネント ---
function RayTracer({
  dia_in,
  radius,
  posR,
  posSt,
  thickness,
  ior,
  rayCount,
  rayLength,
}) {
  const rays = useMemo(() => {
    const paths = [];
    const maxR = (dia_in / 2) * 0.95; // 有効径の95%以内を通す

    for (let i = 0; i < rayCount; i++) {
      // Y方向に均等に光線を配置（-maxR 〜 +maxR）
      const y = rayCount === 1 ? 0 : -maxR + (2 * maxR * i) / (rayCount - 1);

      // 1. 光源（左側からX軸正方向へ平行入射）
      const p0 = new THREE.Vector3(-5, y, 0);
      const dir0 = new THREE.Vector3(1, 0, 0);

      // 2. 左面（平面 x = posSt）との交点
      const p1 = new THREE.Vector3(posSt, y, 0);
      // 左面の法線（左向き [-1, 0, 0]）
      const n1 = new THREE.Vector3(-1, 0, 0);
      // 空気(1.0) -> レンズ(ior) へ屈折
      const dir1 = refractVector(dir0, n1, 1.0 / ior);
      if (!dir1) continue;

      // 3. 右面（球面または平面）との交点計算
      let p2 = null;
      let n2 = null;

      if (radius === 0) {
        // 右面が平面の場合 (x = thickness / 2)
        const xEnd = thickness / 2;
        const t = (xEnd - p1.x) / dir1.x;
        p2 = p1.clone().add(dir1.clone().multiplyScalar(t));
        // 内部から出射するため、法線は入射光と逆向き（左向き）にする
        n2 = new THREE.Vector3(-1, 0, 0);
      } else {
        // 右面が球面の場合: |P - C|^2 = R^2
        const center = new THREE.Vector3(posR, 0, 0);
        const R = Math.abs(radius);
        const oc = p1.clone().sub(center);
        const b = oc.dot(dir1);
        const c = oc.dot(oc) - R * R;
        const disc = b * b - c;

        if (disc < 0) continue;
        const sqrtDisc = Math.sqrt(disc);

        // radius > 0（凸面）なら球の右側の交点、radius < 0（凹面）なら球の左側の交点
        const t = radius > 0 ? -b + sqrtDisc : -b - sqrtDisc;
        if (t <= 0) continue;

        p2 = p1.clone().add(dir1.clone().multiplyScalar(t));

        // 球面の法線（refractVector用に「光線が来る側」を向くように設定）
        if (radius > 0) {
          // 凸面：中心から交点へのベクトルが外向きなので、その逆（内向き）がn2
          n2 = center.clone().sub(p2).normalize();
        } else {
          // 凹面：中心から交点へのベクトルがレンズ内部を向くのでそのままn2
          n2 = p2.clone().sub(center).normalize();
        }
      }

      // 4. レンズ(ior) -> 空気(1.0) へ屈折して出射
      const dir2 = refractVector(dir1, n2, ior / 1.0);
      if (!dir2) {
        // 全反射した場合の可視化（オプション）
        paths.push([p0, p1, p2]);
        continue;
      }

      const p3 = p2.clone().add(dir2.clone().multiplyScalar(rayLength));
      paths.push([p0, p1, p2, p3]);
    }

    return paths;
  }, [dia_in, radius, posR, posSt, thickness, ior, rayCount, rayLength]);

  return (
    <group>
      {rays.map((pts, idx) => (
        <Line key={idx} points={pts} color="#ffaa00" lineWidth={2} />
      ))}
    </group>
  );
}

export default function App() {
  const options = useMemo(() => {
    return {
      dia_out: { value: 3, min: 0, max: 10, step: 0.1 },
      dia_in: { value: 2.7, min: 0, max: 10, step: 0.1 },
      thickness: { value: 1.5, min: 0, max: 10, step: 0.1 },
      radius: { value: 2.1, min: -10, max: 10, step: 0.1 },
      ior: {
        label: "Nd",
        value: 1.52,
        min: 1.0,
        max: 2.5,
        step: 0.01,
      },
      rayCount: { label: "Ray Count", value: 9, min: 1, max: 31, step: 2 },
      rayLength: { label: "Ray Length", value: 8, min: 1, max: 20, step: 0.5 },
    };
  }, []);

  var color = "grey";
  const p = useControls("param", options);

  var depth_R = 0;
  if (p.radius > 0)
    depth_R = p.radius - Math.sqrt(p.radius ** 2 - p.dia_in ** 2 / 4);
  if (p.radius < 0)
    depth_R = p.radius + Math.sqrt(p.radius ** 2 - p.dia_in ** 2 / 4);

  const koba = p.thickness - depth_R;
  const posR = p.thickness / 2 - p.radius;
  const posSt = -(p.thickness / 2);
  const posEd = p.thickness / 2 - depth_R;

  if (p.dia_out < p.dia_in) color = "red";
  if (p.radius !== 0 && Math.abs(p.radius * 2) < p.dia_in) color = "red";
  if (Math.abs(depth_R) > Math.abs(p.radius)) color = "red";
  if (koba < 0) color = "red";

  return (
    <Canvas orthographic camera={{ zoom: 60, position: [0, 0, 100] }}>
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
      {color !== "red" && (
        <RayTracer
          dia_in={p.dia_in}
          radius={p.radius}
          posR={posR}
          posSt={posSt}
          thickness={p.thickness}
          ior={p.ior}
          rayCount={p.rayCount}
          rayLength={p.rayLength}
        />
      )}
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
