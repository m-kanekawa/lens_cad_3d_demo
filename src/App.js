import React, { useMemo } from "react";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Line } from "@react-three/drei";
import { useControls } from "leva";
import { AxisX, AxisY } from "./Axis";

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

// --- つなぎ目のない一体型レンズ形状（LatheGeometry） ---
function LensMesh({
  dia_out,
  dia_inL,
  dia_inR,
  radiusL,
  radiusR,
  posSt,
  posEd,
  centerL,
  centerR,
  color,
}) {
  const geometry = useMemo(() => {
    const points = [];
    const rOut = dia_out / 2;
    const rInL = dia_inL / 2;
    const rInR = dia_inR / 2;
    const segments = 32;

    // 1. 左面（光軸中心 r=0 から有効径端 r=rInL へ）
    if (radiusL === 0) {
      points.push(new THREE.Vector2(0, posSt));
      points.push(new THREE.Vector2(rInL, posSt));
    } else {
      const RL = Math.abs(radiusL);
      const signL = Math.sign(radiusL); // >0: 左に凸(-X方向), <0: 左に凹(+X方向)
      for (let i = 0; i <= segments; i++) {
        const r = rInL * (i / segments);
        const x = centerL - signL * Math.sqrt(Math.max(0, RL * RL - r * r));
        points.push(new THREE.Vector2(r, x));
      }
    }

    // 2. 左側の平らな縁部分（dia_out > dia_inL の場合）
    if (rOut > rInL) {
      points.push(new THREE.Vector2(rOut, posSt));
    }

    // 3. 外周側面（コバ厚部分）を左端から右端へ
    points.push(new THREE.Vector2(rOut, posEd));

    // 4. 右側の平らな縁部分（dia_out > dia_inR の場合）
    if (rOut > rInR) {
      points.push(new THREE.Vector2(rInR, posEd));
    }

    // 5. 右面（有効径端 r=rInR から光軸中心 r=0 へ）
    if (radiusR === 0) {
      points.push(new THREE.Vector2(0, posEd));
    } else {
      const RR = Math.abs(radiusR);
      const signR = Math.sign(radiusR); // >0: 右に凸(+X方向), <0: 右に凹(-X方向)
      for (let i = 1; i <= segments; i++) {
        const r = rInR * (1 - i / segments);
        const x = centerR + signR * Math.sqrt(Math.max(0, RR * RR - r * r));
        points.push(new THREE.Vector2(r, x));
      }
    }

    const geo = new THREE.LatheGeometry(points, 64);
    // LatheGeometryはY軸が回転軸なので、-90度回転してX軸（光軸）に合わせる
    geo.rotateZ(-Math.PI / 2);
    return geo;
  }, [
    dia_out,
    dia_inL,
    dia_inR,
    radiusL,
    radiusR,
    posSt,
    posEd,
    centerL,
    centerR,
  ]);

  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial color={color} wireframe />
    </mesh>
  );
}

// --- 両面球面対応・3D光線追跡（Ray Tracing）コンポーネント ---
function RayTracer({
  dia_inL,
  radiusL,
  radiusR,
  thickness,
  centerL,
  centerR,
  ior,
  rayCount,
  rayLength,
}) {
  const rays = useMemo(() => {
    const paths = [];
    // 入射側の有効径の95%以内を通す
    const maxR = (dia_inL / 2) * 0.95;

    for (let i = 0; i < rayCount; i++) {
      const y = rayCount === 1 ? 0 : -maxR + (2 * maxR * i) / (rayCount - 1);

      // 1. 光源（左側からX軸正方向へ平行入射）
      const p0 = new THREE.Vector3(-5, y, 0);
      const dir0 = new THREE.Vector3(1, 0, 0);

      // ==========================================
      // 2. 左面（入射面）との交点と屈折計算
      // ==========================================
      let p1 = null;
      let n1 = null;

      if (radiusL === 0) {
        // 左面が平面の場合 (x = -thickness / 2)
        p1 = new THREE.Vector3(-thickness / 2, y, 0);
        n1 = new THREE.Vector3(-1, 0, 0);
      } else {
        // 左面が球面の場合: |P - C_L|^2 = R_L^2
        const cL = new THREE.Vector3(centerL, 0, 0);
        const RL = Math.abs(radiusL);
        const oc = p0.clone().sub(cL);
        const b = oc.dot(dir0);
        const c = oc.dot(oc) - RL * RL;
        const disc = b * b - c;
        if (disc < 0) continue;

        const sqrtDisc = Math.sqrt(disc);
        // radiusL > 0（左に凸）なら球の左側の交点(-b - sqrtDisc)、radiusL < 0（左に凹）なら球の右側の交点(-b + sqrtDisc)
        const t1 = radiusL > 0 ? -b - sqrtDisc : -b + sqrtDisc;
        if (t1 <= 0) continue;

        p1 = p0.clone().add(dir0.clone().multiplyScalar(t1));

        // 法線ベクトル（空気側＝光が来る側を向くように設定）
        if (radiusL > 0) {
          // 左に凸：球の中心から交点へのベクトルが外向き（空気側）
          n1 = p1.clone().sub(cL).normalize();
        } else {
          // 左に凹：交点から球の中心へのベクトルが外向き（空気側）
          n1 = cL.clone().sub(p1).normalize();
        }
      }

      // 空気(1.0) -> レンズ(ior) へ屈折
      const dir1 = refractVector(dir0, n1, 1.0 / ior);
      if (!dir1) continue;

      // ==========================================
      // 3. 右面（出射面）との交点と屈折計算
      // ==========================================
      let p2 = null;
      let n2 = null;

      if (radiusR === 0) {
        // 右面が平面の場合 (x = thickness / 2)
        const xEnd = thickness / 2;
        const t2 = (xEnd - p1.x) / dir1.x;
        p2 = p1.clone().add(dir1.clone().multiplyScalar(t2));
        n2 = new THREE.Vector3(-1, 0, 0);
      } else {
        // 右面が球面の場合: |P - C_R|^2 = R_R^2
        const cR = new THREE.Vector3(centerR, 0, 0);
        const RR = Math.abs(radiusR);
        const oc = p1.clone().sub(cR);
        const b = oc.dot(dir1);
        const c = oc.dot(oc) - RR * RR;
        const disc = b * b - c;
        if (disc < 0) continue;

        const sqrtDisc = Math.sqrt(disc);
        // radiusR > 0（右に凸）なら球の右側の交点(-b + sqrtDisc)、radiusR < 0（右に凹）なら球の左側の交点(-b - sqrtDisc)
        const t2 = radiusR > 0 ? -b + sqrtDisc : -b - sqrtDisc;
        if (t2 <= 0) continue;

        p2 = p1.clone().add(dir1.clone().multiplyScalar(t2));

        // 法線ベクトル（レンズ内部＝光が来る側を向くように設定）
        if (radiusR > 0) {
          // 右に凸：交点から球の中心へのベクトルがレンズ内部向き
          n2 = cR.clone().sub(p2).normalize();
        } else {
          // 右に凹：球の中心から交点へのベクトルがレンズ内部向き
          n2 = p2.clone().sub(cR).normalize();
        }
      }

      // レンズ(ior) -> 空気(1.0) へ屈折して出射
      const dir2 = refractVector(dir1, n2, ior / 1.0);
      if (!dir2) {
        paths.push([p0, p1, p2]); // 全反射時
        continue;
      }

      const p3 = p2.clone().add(dir2.clone().multiplyScalar(rayLength));
      paths.push([p0, p1, p2, p3]);
    }

    return paths;
  }, [
    dia_inL,
    radiusL,
    radiusR,
    thickness,
    centerL,
    centerR,
    ior,
    rayCount,
    rayLength,
  ]);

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
      dia_out: { label: "Outer Dia", value: 3.0, min: 0.5, max: 10, step: 0.1 },
      dia_inL: {
        label: "Dia L",
        value: 2.7,
        min: 0.2,
        max: 10,
        step: 0.1,
      },
      dia_inR: {
        label: "Dia R",
        value: 2.7,
        min: 0.2,
        max: 10,
        step: 0.1,
      },
      thickness: {
        label: "Center",
        value: 1.5,
        min: 0.1,
        max: 10,
        step: 0.1,
      },
      radiusL: {
        label: "Radius L",
        value: 3.0,
        min: -10,
        max: 10,
        step: 0.1,
      },
      radiusR: {
        label: "Radius R",
        value: 2.5,
        min: -10,
        max: 10,
        step: 0.1,
      },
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

  let color = "grey";
  const p = useControls("param", options);

  // 左面のサグ量（深さ）と球中心X座標
  let depth_L = 0;
  if (p.radiusL > 0)
    depth_L =
      p.radiusL - Math.sqrt(Math.max(0, p.radiusL ** 2 - p.dia_inL ** 2 / 4));
  if (p.radiusL < 0)
    depth_L =
      p.radiusL + Math.sqrt(Math.max(0, p.radiusL ** 2 - p.dia_inL ** 2 / 4));
  const centerL = -(p.thickness / 2) + p.radiusL;

  // 右面のサグ量（深さ）と球中心X座標
  let depth_R = 0;
  if (p.radiusR > 0)
    depth_R =
      p.radiusR - Math.sqrt(Math.max(0, p.radiusR ** 2 - p.dia_inR ** 2 / 4));
  if (p.radiusR < 0)
    depth_R =
      p.radiusR + Math.sqrt(Math.max(0, p.radiusR ** 2 - p.dia_inR ** 2 / 4));
  const centerR = p.thickness / 2 - p.radiusR;

  // 外周（コバ）の開始位置と終了位置、およびコバ厚
  const posSt = -(p.thickness / 2) + depth_L;
  const posEd = p.thickness / 2 - depth_R;
  const koba = posEd - posSt;

  // 幾何学的エラーチェック
  if (p.dia_out < p.dia_inL || p.dia_out < p.dia_inR) color = "red";
  if (p.radiusL !== 0 && Math.abs(p.radiusL * 2) < p.dia_inL) color = "red";
  if (p.radiusR !== 0 && Math.abs(p.radiusR * 2) < p.dia_inR) color = "red";
  if (koba < 0) color = "red"; // コバ厚がマイナス（レンズが途中で食い込む）

  return (
    <Canvas orthographic camera={{ zoom: 60, position: [0, 0, 100] }}>
      <LensMesh
        dia_out={p.dia_out}
        dia_inL={p.dia_inL}
        dia_inR={p.dia_inR}
        radiusL={p.radiusL}
        radiusR={p.radiusR}
        posSt={posSt}
        posEd={posEd}
        centerL={centerL}
        centerR={centerR}
        color={color}
      />
      {color !== "red" && (
        <RayTracer
          dia_inL={p.dia_inL}
          radiusL={p.radiusL}
          radiusR={p.radiusR}
          thickness={p.thickness}
          centerL={centerL}
          centerR={centerR}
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
