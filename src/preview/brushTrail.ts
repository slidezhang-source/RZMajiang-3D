import * as T from 'three';

// 多股带有断墨的笔丝沿同一条桌面曲线展开，首尾收锋。
export function brushTrail() {
  const group = new T.Group();
  const steps = 72;
  for (let strand = 0; strand < 7; strand++) {
    const geometry = new T.PlaneGeometry(1, 1, 1, steps);
    const positions = geometry.attributes.position;
    for (let j = 0; j <= steps; j++) {
      const u = j / steps;
      const pressure = Math.pow(Math.sin(u * Math.PI), 0.7);
      for (let side = 0; side <= 1; side++) {
        const width = (strand === 0 ? 0.11 : 0.013) * (side - 0.5);
        const shift = (strand - 3) * 0.029 + Math.sin(j * 0.25 + strand) * 0.015;
        positions.setXYZ(
          j * 2 + side,
          (width + shift) * pressure + 0.25 * Math.sin(u * 2 * Math.PI),
          0.09 * pressure,
          u,
        );
      }
    }
    const material = new T.MeshBasicMaterial({
      color: strand === 6 ? 0xbd4d38 : 0xe6d8b1,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    group.add(new T.Mesh(geometry, material));
  }
  return {
    group,
    update(start: T.Vector3, end: T.Vector3, t: number) {
      group.position.copy(start);
      group.rotation.y = Math.atan2(end.x - start.x, end.z - start.z);
      group.scale.z = Math.hypot(end.x - start.x, end.z - start.z);
      const first = Math.floor(T.MathUtils.smoothstep(t, 0.56, 1) * steps);
      const last = Math.ceil(T.MathUtils.smoothstep(t, 0.04, 0.54) * steps);
      for (const child of group.children as T.Mesh[])
        child.geometry.setDrawRange(first * 6, (last - first) * 6);
    },
  };
}
