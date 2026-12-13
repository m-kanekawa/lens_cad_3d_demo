import * as THREE from "three";
import React, { useRef, useEffect, memo } from "react";

const Line = memo(({ vpoints, color }) => {
  const ref = useRef();

  useEffect(() => {
    ref.current.setFromPoints(vpoints);
  }, [vpoints]);

  // renderOrderとdepthTestは最前面に表示するための設定
  return (
    <line renderOrder={1}>
      <bufferGeometry attach="geometry" ref={ref} />
      <lineBasicMaterial attach="material" color={color} depthTest={false} />
    </line>
  );
});

export const AxisX = memo(({ color }) => {
  const vpoints = [
    new THREE.Vector3(-1000, 0, 0),
    new THREE.Vector3(1000, 0, 0)
  ];

  return <Line vpoints={vpoints} color={color} />;
});

export const AxisY = memo(({ color }) => {
  const vpoints = [
    new THREE.Vector3(0, -1000, 0),
    new THREE.Vector3(0, 1000, 0)
  ];

  return <Line vpoints={vpoints} color={color} />;
});

export const AxisZ = memo(({ color }) => {
  const vpoints = [
    new THREE.Vector3(0, 0, -1000),
    new THREE.Vector3(0, 0, 1000)
  ];
  return <Line vpoints={vpoints} color={color} />;
});

const Axis = memo(({ colorX, colorY, colorZ }) => {
  return (
    <>
      <AxisX color={colorX} />
      <AxisY color={colorY} />
      <AxisZ color={colorZ} />
    </>
  );
});

export default Axis;
