import * as T from 'three';
import { heavenClouds } from './heavenClouds';
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js';
import { Carving, finish, group, smooth, type Palette } from './carving';

const { sin, cos, PI } = Math;

// 四坡歇山顶。檐口和瓦垄共用曲面采样，飞檐末梢顺着屋角上翘。
function hall(p: Palette) {
  const root = new T.Group();
  const c = new Carving();
  const porcelain = finish(0x5a7180, 0xf1f0e3, 0xffffff, 0.55);
  const wall = finish(0x5a0d16, 0xe33822, 0xff935c, 0.44);
  const windowMat = finish(0x81220a, 0xffad42, 0xffedaf);
  function box(mat: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    c.add(mat, new T.BoxGeometry(w, h, d).translate(x, y, z));
  }
  function roof(y: number, size: number) {
    for (let side = 0; side < 4; side++) {
      const end = side % 2 === 1;
      const span = end ? 1.34 : 2.43,
        depth = end ? 2.43 : 1.34;
      const angle = (side * PI) / 2;
      function sample(u: number, v: number, out: T.Vector3) {
        const f = 2 * u - 1;
        const x = f * T.MathUtils.lerp(end ? 0 : 1.18, span, v);
        const z = T.MathUtils.lerp(end ? 1.18 : 0, depth, v);
        const h = 1.02 * (1 - v) ** 2 + 0.19 * (1 - v) + 0.44 * f ** 6 * v ** 2;
        out.set(x * size, y + h * size, z * size).applyAxisAngle(T.Object3D.DEFAULT_UP, angle);
      }
      c.add(porcelain, new ParametricGeometry(sample, 44, 14));
      function rail(u: number, v: number, r: number): [number, number, number, number] {
        const out = new T.Vector3();
        sample(u, v, out);
        return [out.x, out.y, out.z, r * size];
      }
      for (let i = 0; i <= (end ? 20 : 36); i++) {
        const u = i / (end ? 20 : 36);
        c.line(
          i === 0 ? p.gold : p.pearl,
          Array.from({ length: 6 }, (_, j) => rail(u, j / 5, i === 0 ? 0.064 : 0.024)),
        );
      }
      c.line(
        p.gold,
        Array.from({ length: 17 }, (_, i) => rail(i / 16, 1, 0.057)),
      );
      const [x, h, z] = rail(0, 1, 0);
      c.oval(p.gold, [x, h - 0.2 * size, z], [0.059, 0.16, 0.059]);
      c.oval(p.ruby, [x, h - 0.33 * size, z], [0.044, 0.074, 0.044]);
    }
    const top = y + 1.21 * size;
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.305 * size;
      c.oval(p.gold, [x, top + 0.081, 0], [0.04, 0.093, 0.04]);
    }
    for (const side of [-1, 1]) {
      // 檐角悬铃，窗下鎏金回纹。
      const x = side * 2.43 * size,
        z = 1.34 * size;
      const tip = y + 0.44 * size;
      c.line(p.gold, [
        [x, tip, z, 0.019],
        [x, tip - 0.42, z, 0.013],
      ]);
      c.add(p.gold, new T.CylinderGeometry(0.04, 0.092, 0.124, 10).translate(x, tip - 0.39, z));
      c.oval(p.ruby, [x, tip - 0.514, z], [0.023, 0.074, 0.023]);
    }
    box(p.gold, 0, top, 0, 2.51 * size, 0.13, 0.14);
    for (const side of [-1, 1])
      c.line(p.gold, [
        [side * size, top, 0, 0.085],
        [1.29 * side * size, top + 0.055, 0, 0.12],
        [1.48 * side * size, top + 0.28, 0, 0],
      ]);
  }
  for (let i = 0; i < 3; i++)
    box(i === 1 ? p.gold : porcelain, 0, 0.1 + i * 0.15, 0, 4.42 - 0.18 * i, 0.17, 2.54 - 0.16 * i);
  for (let i = 0; i < 6; i++)
    box(porcelain, 0, 0.035 + i * 0.073, 1.9 - i * 0.14, 1.58, 0.083, 0.28);
  for (let tier = 0; tier < 2; tier++) {
    const k = tier ? 0.72 : 1,
      base = tier ? 2.36 : 0.42,
      h = tier ? 1.05 : 1.4;
    box(wall, 0, base + h / 2, 0, 3.56 * k, h, 1.64 * k);
    for (const side of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        const x = i * 0.66 * k;
        box(p.ink, x, base + h * 0.49, side * 0.84 * k, 0.55 * k, h * 0.88, 0.055);
        box(windowMat, x, base + h * 0.57, side * 0.88 * k, 0.44 * k, h * 0.58, 0.04);
        for (let j = -1; j <= 1; j++) {
          box(wall, x + j * 0.11 * k, base + h * 0.57, side * 0.92 * k, 0.027, h * 0.61, 0.04);
          box(wall, x, base + h * (0.57 + j * 0.15), side * 0.92 * k, 0.47 * k, 0.026, 0.041);
        }
      }
      for (let i = -2; i <= 2; i++) {
        box(p.gold, i * 0.66 * k, base + h * 0.25, side * 0.92 * k, 0.49 * k, 0.034, 0.034);
        for (const dx of [-1, 1])
          box(
            p.gold,
            (i * 0.66 + dx * 0.23) * k,
            base + h * 0.57,
            side * 0.92 * k,
            0.018,
            h * 0.66,
            0.032,
          );
        box(p.gold, i * 0.66 * k, base + h * 0.13, side * 0.92 * k, 0.24 * k, 0.025, 0.03);
      }
      for (let i = 0; i <= 5; i++) {
        const x = (i - 2.5) * 0.69 * k,
          z = side * k;
        c.add(
          wall,
          new T.CylinderGeometry(0.086 * k, 0.102 * k, h, 12).translate(x, base + h / 2, z),
        );
        for (const dy of [0.08, h - 0.19, h - 0.05])
          box(p.gold, x, base + dy, z, 0.21 * k, 0.063, 0.21 * k);
        box(p.deepJade, x, base + h - 0.11, z, 0.32 * k, 0.11, 0.32 * k);
      }
    }
    box(p.red, 0, base + h, 0, 4.14 * k, 0.17, 2.16 * k);
    box(p.gold, 0, base + h + 0.11, 0, 4.14 * k, 0.07, 2.16 * k);
    roof(base + h + 0.16, tier ? 0.84 : 1);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = side * (0.88 + i * 0.38);
      box(porcelain, x, 0.65, 1.06, 0.09, 0.51, 0.09);
      c.oval(p.gold, [x, 0.92, 1.06], [0.07, 0.075, 0.07]);
    }
    box(porcelain, side * 1.45, 0.8, 1.06, 1.2, 0.059, 0.075);
    c.oval(p.ruby, [side * 1.38, 1.51, 1.13], [0.14, 0.21, 0.14]);
    c.oval(p.gold, [side * 1.38, 1.29, 1.13], [0.045, 0.085, 0.045]);
  }
  c.mount(root);
  return root;
}

export function palace(root: T.Group, p: Palette) {
  const main = hall(p);
  const halls = [
    [0, -0.75, 1.25],
    [-5.13, -1.55, 0.7],
    [5.13, -1.55, 0.7],
    [-3.7, 1.75, 0.43],
    [3.7, 1.75, 0.43],
  ].map(([x, z, size], i) => {
    const node = i ? main.clone() : main;
    node.position.set(x, 0, z);
    node.rotation.y = -x * 0.066;
    root.add(node);
    return { node, size };
  });
  const clouds = heavenClouds(root);
  const bridge = group(root);
  const stone = finish(0x58628a, 0xffedd6, 0xfffef9);
  const amber = new T.MeshBasicMaterial({ color: 0xffef9b });
  const steps = new Carving();
  for (let i = 0; i < 24; i++) {
    const z = 1.26 + i * 0.287;
    const y = 1.06 - i * 0.099;
    steps.add(stone, new T.BoxGeometry(2.46, 0.21, 0.32).translate(0, y, z));
    if (i % 3 === 0)
      steps.add(p.gold, new T.BoxGeometry(2.44, 0.02, 0.02).translate(0, y + 0.096, z + 0.16));
    if (i % 3) continue;
    for (const side of [-1, 1]) {
      const x = side * 1.16;
      steps.add(stone, new T.CylinderGeometry(0.067, 0.094, 0.74, 10).translate(x, y + 0.29, z));
      steps.oval(p.gold, [x, y + 0.67, z], [0.104, 0.081, 0.104]);
      steps.oval(amber, [x, y + 0.79, z], [0.081, 0.127, 0.081]);
      if (i < 21)
        for (const dy of [0.23, 0.53]) {
          steps.add(
            stone,
            new T.BoxGeometry(0.069, 0.071, 0.917)
              .rotateX(0.332)
              .translate(x, y + dy - 0.148, z + 0.43),
          );
        }
    }
  }
  steps.add(stone, new T.BoxGeometry(5.32, 1.35, 3.3).translate(0, 0.38, -0.41));
  for (const side of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const x = side * (1.4 + i * 0.272);
      steps.add(p.gold, new T.BoxGeometry(0.026, 0.65, 0.03).translate(x, 0.56, 1.246));
      steps.ring(p.gold, 0.078, 0.015, x + 0.122 * side, 0.58, 1.25);
    }
  steps.mount(bridge);
  // 殿前的金尘沿螺旋上升，远近错开。
  const dust = new T.InstancedMesh(new T.OctahedronGeometry(1), amber, 224);
  dust.frustumCulled = false;
  root.add(dust);
  const mote = new T.Object3D();
  return {
    dispose: clouds.dispose,
    renderClouds: clouds.renderClouds,
    update(seconds: number, ascent: number) {
      clouds.update(seconds, ascent);
      const t = smooth(seconds, 3.55, 7.03);
      const show = smooth(t, 0.25, 0.68);
      bridge.visible = show > 0;
      bridge.position.y = -4.45 * (1 - show);
      halls.forEach(({ node, size }, i) => {
        const rise = i ? smooth(t, 0.25 + i * 0.035, 0.78 + i * 0.046) : show;
        node.position.y = (i ? 0.11 : 1.05) - (1 - rise) * (i ? 4.3 : 4.45);
        node.visible = rise > 0;
        node.scale.setScalar(size);
      });
      dust.visible = show > 0;
      for (let i = 0; i < dust.count; i++) {
        const a = i * 2.4 + seconds * 0.098;
        const r = 2.91 + 5.33 * sin(i * 51) ** 2;
        const u = (i * 0.618 + seconds * 0.082) % 1;
        mote.position.set(r * cos(a), -1 + 10 * u, 3.14 + r * sin(a));
        const size = 0.021 * show * sin(PI * u) * (0.6 + 0.48 * sin(i * 28 + seconds * 3));
        mote.scale.set(size, size * 2.4, size);
        mote.updateMatrix();
        dust.setMatrixAt(i, mote.matrix);
      }
      dust.instanceMatrix.needsUpdate = true;
    },
  };
}
