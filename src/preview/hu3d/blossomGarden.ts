import * as T from 'three';
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js';
import type { Card } from '@engine/types/card';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { group, smooth, tau } from './carving';
import type { Hu3DMaterials } from './materials';

export const BLOSSOM_SECONDS = 3.4;
const { sin, cos, PI } = Math;
const up = new T.Vector3(0, 1, 0);

const pondX = 1.55,
  pondZ = 0.42;
const pondDistance = (x: number, z: number) => Math.hypot((x - pondX) / 0.91, (z - pondZ) / 0.53);

// 局部 +Y 为瓣长，+Z 为外侧。杯形、反卷、波浪边和中脉都由曲面构成。
type Blade = 'peony' | 'lily' | 'daisy' | 'poppy' | 'leaf' | 'forget';
function bladeGeometry(kind: Blade) {
  const leaf = kind === 'leaf',
    fine = kind === 'peony' || kind === 'poppy';
  const geometry = new ParametricGeometry(
    (u, v, p) => {
      const x = u * 2 - 1,
        arch = sin(PI * v);
      let width: number,
        bend: number,
        fold: number,
        lip = 0;
      switch (kind) {
        case 'peony':
          width = 0.38 * arch ** 0.48 * (0.38 + v);
          bend = 0.185 * arch - 0.12 * v ** 3;
          fold = 0.15;
          lip = (0.022 * sin(x * 12 + 2 * v) + 0.013 * sin(x * 20)) * v ** 3;
          break;
        case 'lily':
          width = 0.3 * arch ** 0.84;
          bend = -0.14 * arch + 0.24 * v ** 4;
          fold = 0.11;
          break;
        case 'poppy':
          width = 0.67 * arch ** 0.37 * (0.41 + 0.85 * v);
          bend = 0.21 * arch;
          fold = 0.19;
          lip = 0.055 * cos(8 * x) * v ** 3;
          break;
        case 'daisy':
          width = 0.15 * arch ** 0.55 * (0.65 + v * 0.6);
          bend = 0.065 * arch + 0.1 * v ** 3;
          fold = 0.05;
          break;
        case 'forget':
          width = 0.54 * arch ** 0.58 * (0.45 + v);
          bend = 0.12 * arch;
          fold = 0.13;
          break;
        case 'leaf':
          width = 0.27 * arch ** 0.85;
          bend = -0.19 * arch + 0.12 * v ** 2;
          fold = 0.12;
      }
      p.set(x * width, v + lip, bend - fold * arch * (leaf ? Math.abs(x) : x * x) + lip);
    },
    fine ? 12 : leaf ? 4 : 6,
    fine ? 12 : 8,
  );
  const colors = [],
    uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const x = Math.abs(uv.getX(i) * 2 - 1),
      t = uv.getY(i);
    const vein = leaf ? (x < 0.01 ? 0.18 : 0) : 0.065 * cos(21 * x + 3 * t);
    const tint = 0.13 + 0.9 * smooth(t, 0.08, 0.96) + vein;
    colors.push(tint, tint * (0.65 + 0.35 * t), tint * (0.68 + 0.32 * t));
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return geometry;
}

// 每种曲面只提交一次绘制。静态颜色和容量在预热时确定，播放只更新各部件的局部矩阵。
function instances(root: T.Group, geometry: T.BufferGeometry, material: T.Material, shadow = true) {
  const colors: T.Color[] = [];
  const matrices: T.Matrix4[] = [];
  let mesh: T.InstancedMesh;
  return {
    add(color: number, brightness = 1) {
      colors.push(new T.Color(color).multiplyScalar(brightness));
      const matrix = new T.Matrix4();
      matrices.push(matrix);
      return matrix;
    },
    mount() {
      mesh = new T.InstancedMesh(geometry, material, colors.length);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      colors.forEach((color, i) => mesh.setColorAt(i, color));
      root.add(mesh);
    },
    refresh() {
      for (let i = 0; i < matrices.length; i++) mesh.setMatrixAt(i, matrices[i]);
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      mesh.dispose();
    },
  };
}

type Species = Exclude<Blade, 'leaf'>;
type FlowerSpec = [Species, number, number, number, number, number];
// 花型、颜色、横向位置、纵深、花冠半径、茎高。由中心主花向两端降低。
const borders: FlowerSpec[] = [
  ['peony', 0xff6299, 0, -0.1, 0.88, 1.34],
  ['peony', 0xff3159, -1.68, 0.24, 0.58, 1.04],
  ['peony', 0xff9d72, 2.48, -0.22, 0.52, 1.03],
  ['peony', 0xffc5d7, -2.53, -0.49, 0.46, 0.89],
  ['lily', 0xfff4ce, -1.08, -0.62, 0.48, 1.11],
  ['lily', 0xedacff, 1.21, -0.58, 0.51, 1.16],
  ['lily', 0xffeee1, 2.77, 0.54, 0.43, 0.85],
  ['lily', 0xaf8aff, -2.8, 0.32, 0.4, 0.79],
  ['daisy', 0xffb112, -0.87, 0.51, 0.39, 0.94],
  ['daisy', 0xffea6b, 1.91, -0.73, 0.38, 0.78],
  ['daisy', 0xfffbe9, -2.1, -0.71, 0.36, 1.21],
  ['daisy', 0xffbf21, -2.29, 0.7, 0.33, 0.75],
  ['poppy', 0xff5523, 0.73, -0.91, 0.34, 0.98],
  ['poppy', 0xff3548, 3.11, -0.38, 0.32, 0.75],
  ['poppy', 0xff8246, -3.15, -0.18, 0.32, 0.71],
  ['poppy', 0xff7a55, -1.78, -0.48, 0.31, 0.8],
];

export function createBlossomGarden(
  root: T.Group,
  mats: Hu3DMaterials,
  factory: RoundedTileFactory,
) {
  let seed = 716;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const petalMat = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.74,
    metalness: 0,
  });
  const matte = new T.MeshStandardMaterial({ roughness: 0.82 });
  const petals = {
    peony: instances(root, bladeGeometry('peony'), petalMat),
    lily: instances(root, bladeGeometry('lily'), petalMat),
    poppy: instances(root, bladeGeometry('poppy'), petalMat),
    daisy: instances(root, bladeGeometry('daisy'), petalMat),
    forget: instances(root, bladeGeometry('forget'), petalMat),
  };
  const leaves = instances(root, bladeGeometry('leaf'), petalMat, false);
  const stems = instances(root, new T.CylinderGeometry(0.68, 1, 1, 6).translate(0, 0.5, 0), matte);
  const dots = instances(root, new T.SphereGeometry(1, 10, 7), matte, false);
  const moss = instances(root, new T.IcosahedronGeometry(1, 1), matte);
  const batches = [...Object.values(petals), leaves, stems, dots, moss];
  const tile = new T.Mesh(factory.geometry, factory.getMaterials(null));
  tile.castShadow = tile.receiveShadow = true;
  root.add(tile);
  const bed = group(root);
  const waterMat = new T.MeshStandardMaterial({
    color: 0x149d9e,
    metalness: 0.25,
    roughness: 0.2,
    emissive: 0x013038,
  });
  const water = new T.Mesh(new T.SphereGeometry(1, 48, 12), waterMat);
  water.scale.set(0.96, 0.085, 0.56);
  water.receiveShadow = true;
  bed.add(water);
  const rippleMat = new T.MeshBasicMaterial({
    color: 0xb2fdf5,
    transparent: true,
    depthWrite: false,
  });
  const ripple = new T.Mesh(new T.TorusGeometry(1, 0.014, 5, 48), rippleMat);
  ripple.rotation.x = PI / 2;
  bed.add(ripple);
  for (let i = 0; i < 3; i++) {
    const pad = new T.Mesh(
      new T.CylinderGeometry(0.22, 0.21, 0.035, 28, 1, false, 0.25, tau - 0.44),
      mats.leafGreen,
    );
    pad.position.set(-0.43 + 0.35 * i, 0.1, 0.15 * cos(i * 3));
    pad.rotation.y = i * 2;
    bed.add(pad);
  }
  const stones = Array.from({ length: 22 }, (_, i) => {
    const a = (tau * i) / 22;
    return {
      x: pondX + 0.95 * sin(a),
      z: pondZ + 0.55 * cos(a),
      r: 0.12 + 0.085 * rand(),
      matrix: moss.add([0x728778, 0x9aa693, 0x596f67][i % 3]),
    };
  });
  const shrubs = Array.from({ length: 87 }, (_, i) => {
    const x = ((i % 29) - 14) * 0.232 + rand() * 0.15;
    const z = (Math.floor(i / 29) - 1) * 0.63 + rand() * 0.32 - 0.16;
    const r = (0.33 + rand() * 0.23) * (1 - 0.23 * (x / 3.3) ** 4);
    const h = 0.29 + 0.14 * rand() + 0.26 * smooth(z, 0, 0.7);
    if (pondDistance(x, z) <= 1.32) return null;
    return {
      x,
      z,
      r,
      h,
      body: moss.add(0x125636, 0.46 + rand() * 0.6),
      sprigs: Array.from({ length: 8 }, (_, j) => ({
        matrix: leaves.add([0x338041, 0x74a73d, 0x1b6242, 0x459b59][Math.floor(rand() * 4)]),
        angle: j * 2.4 + x,
        pitch: rand() * 1.18 + 0.31,
        size: r * (0.81 + 0.73 * rand()),
      })),
    };
  }).filter((p) => p !== null);
  const layout = [...borders];
  for (let i = 0; i < 440 && layout.length < 83; i++) {
    const x = (rand() - 0.5) * 6.8,
      z = (rand() - 0.5) * 2.26;
    const r = 0.115 + 0.163 * rand();
    if (
      (x / 3.66) ** 4 + (z / 1.18) ** 4 > 1 ||
      pondDistance(x, z) < 1.07 ||
      layout.some(([, , a, b, w]) => Math.hypot(x - a, z - b) < (w + r) * 0.87)
    )
      continue;
    const color = [0x78bcff, 0x9872ff, 0xfffcde, 0xffb924, 0xff69a6, 0xacc6ff][
      Math.floor(rand() * 6)
    ];
    layout.push([
      r > 0.224 ? 'daisy' : 'forget',
      color,
      x,
      z,
      r,
      0.63 + rand() * 0.24 + smooth(z, 0.1, 0.68) * 0.25,
    ]);
  }
  layout.push(['lily', 0xff93ce, pondX - 0.29, pondZ, 0.29, 0.87]);
  // 每层定义瓣数、相对长度和盛开时的外倾角。不同花型共用时钟，分别控制开合曲线。
  const rings: Record<Species, [number, number, number][]> = {
    peony: [
      [10, 1, 1.53],
      [9, 0.91, 1.22],
      [8, 0.73, 0.97],
      [7, 0.55, 0.73],
      [5, 0.4, 0.51],
    ],
    lily: [
      [3, 1, 1.3],
      [3, 0.94, 1.04],
    ],
    daisy: [
      [15, 1, 1.57],
      [12, 0.89, 1.33],
    ],
    poppy: [
      [4, 1, 1.37],
      [4, 0.92, 1.02],
    ],
    forget: [[5, 1, 1.46]],
  };
  const flowers = layout.map(([kind, color, x, z, r, h], i) => {
    const phase = rand() * tau;
    const start = i === 0 ? 0.01 : 0.012 + 0.044 * Math.abs(x) + rand() * 0.11;
    const pitch = 0.08 + rand() * 0.34;
    const layers = rings[kind];
    const parts = layers.flatMap(([count, length, open], j) =>
      Array.from({ length: count }, (_, k) => ({
        matrix: petals[kind].add(color, (1.22 - 0.09 * j) * (0.89 + 0.21 * rand())),
        yaw: phase + j * 2.4 + (tau * k) / count + 0.09 * rand(),
        angle: open + 0.19 * rand() - 0.08,
        twist: (rand() - 0.5) * 0.39,
        length: length * (0.94 + 0.12 * rand()),
        delay: (0.14 * j) / layers.length + 0.052 * rand(),
      })),
    );
    const disk = dots.add(
      kind === 'poppy' ? 0x3d1936 : kind === 'daisy' && color === 0xffb112 ? 0x6f310e : 0xffba17,
    );
    const stamens = Array.from(
      { length: kind === 'forget' ? 0 : kind === 'lily' ? 6 : 14 },
      (_, j) => ({
        angle: (tau * j) / (kind === 'lily' ? 6 : 14),
        length: (kind === 'lily' ? 0.57 : kind === 'peony' ? 0.37 : 0.16) + rand() * 0.08,
        tip: dots.add(kind === 'lily' ? 0xb94b18 : 0xffde4b),
        stalk: kind === 'lily' || kind === 'peony' ? stems.add(0xffc943) : undefined,
      }),
    );
    const sepals = Array.from({ length: 5 }, (_, j) => ({
      matrix: leaves.add(0x6eaa30),
      yaw: phase + (j * tau) / 5,
    }));
    const foliage = Array.from({ length: 3 }, (_, j) => ({
      matrix: leaves.add(j === 0 ? 0x307844 : 0x6eaf39),
      yaw: phase + j * 2.4,
    }));
    return {
      x,
      z,
      r,
      h,
      phase,
      start,
      pitch,
      parts,
      disk,
      stamens,
      sepals,
      foliage,
      stalk: stems.add(0x448239),
      base: kind === 'daisy' ? 0.19 : 0.065,
      hero: i === 0,
    };
  });
  const pollen = Array.from({ length: 85 }, (_, i) => ({
    matrix: dots.add(i % 2 ? 0xffdc47 : 0xfff6b9, 1.8),
    phase: rand() * tau,
    flower: flowers[i % flowers.length],
    delay: rand() * 0.17,
  }));
  batches.forEach((b) => b.mount());
  const node = new T.Object3D(),
    head = new T.Object3D(),
    direction = new T.Vector3();
  function place(
    matrix: T.Matrix4,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    yaw = 0,
    pitch = 0,
    roll = 0,
    base?: T.Matrix4,
  ) {
    node.position.set(x, y, z);
    node.rotation.set(pitch, yaw, roll, 'YXZ');
    node.scale.set(sx, sy, sz);
    node.updateMatrix();
    if (base) matrix.multiplyMatrices(base, node.matrix);
    else matrix.copy(node.matrix);
  }
  function update(t: number, actor: number, card: Card) {
    const yaw = (actor * PI) / 2;
    root.rotation.y = yaw;
    root.position.set(sin(yaw) * 3.32, 0, cos(yaw) * 3.32);
    const exit = 1 - smooth(t, 0.88, 1);
    root.visible = t > 0 && t < 1;
    if (!root.visible) return;
    const time = t * BLOSSOM_SECONDS;
    for (const plant of shrubs) {
      const { x, z, r, h, body, sprigs } = plant;
      const u = smooth(t, 0.033 * Math.abs(x), 0.16 + 0.033 * Math.abs(x)) * exit;
      place(body, x, 0.03, z, r * u, h * u, r * 1.05 * u, x);
      for (const s of sprigs) {
        const a = s.angle;
        const k = s.size * u;
        place(
          s.matrix,
          x + 0.18 * sin(a),
          h * 0.6 * u,
          z + 0.18 * cos(a),
          k,
          k,
          k,
          a,
          s.pitch + 0.13 * sin(4 * time + x + a),
        );
      }
    }
    const fill = smooth(t, 0.06, 0.27) * exit;
    bed.position.set(pondX, 0.59 * fill, pondZ);
    bed.scale.setScalar(fill);
    const wave = (time * 1.45) % 1;
    ripple.position.set(0.32, 0.092, 0);
    ripple.scale.set(0.06 + 0.49 * wave, 0.06 + 0.31 * wave, 1);
    rippleMat.opacity = 0.65 * sin(PI * wave);
    for (const { matrix, x, z, r } of stones)
      place(matrix, x, 0.38 * fill, z, r * fill, (0.225 + r) * fill, r * fill, x);
    for (const f of flowers) {
      const { x, z, h, r, phase, pitch, start, parts, hero } = f;
      const age = t - start;
      const grow = smooth(age, 0, 0.17) * exit;
      const bloom = smooth(age, 0.135, hero ? 0.54 : 0.48);
      const sway = 0.06 * sin(time * 3.3 + x + phase);
      const lean = (0.26 * (1 - bloom) + sway) * h;
      const dx = lean * sin(phase),
        dz = lean * cos(phase);
      const height = h * grow;
      direction.set(dx, height, dz);
      const thickness = (0.015 + 0.048 * r) * grow;
      node.quaternion.setFromUnitVectors(up, direction.normalize());
      node.position.set(x, 0, z);
      node.scale.set(thickness, Math.hypot(dx, height, dz), thickness);
      node.updateMatrix();
      f.stalk.copy(node.matrix);
      for (const [j, leaf] of f.foliage.entries()) {
        const part = 0.28 + 0.18 * j;
        const k = grow * (0.21 + r * 0.52);
        place(
          leaf.matrix,
          x + dx * part,
          height * part,
          z + dz * part,
          k,
          k,
          k,
          leaf.yaw,
          0.38 + 0.79 * grow + sway,
        );
      }
      head.position.set(x + dx, height, z + dz);
      head.rotation.set(
        pitch * cos(phase) + 0.64 * (1 - bloom) + sway,
        0,
        pitch * sin(phase) - sway,
      );
      head.scale.setScalar(r * grow);
      head.updateMatrix();
      // 花萼先分开；外圈先展开，内圈滞后。每瓣绕瓣根转动，花心在最后升起。
      for (const s of f.sepals) {
        const angle = 0.19 + 1.93 * smooth(age, 0.105, 0.34);
        place(s.matrix, 0, -0.09, 0, 0.56, 0.66, 0.72, s.yaw, angle, 0, head.matrix);
      }
      for (const p of parts) {
        const open = smooth(age - p.delay, 0.12, hero ? 0.5 : 0.46);
        const relax = 0.068 * sin(PI * open) * sin(open * PI * 2);
        const pitch = 0.04 + open * (p.angle - 0.04) + relax + open * 0.038 * sin(4 * time + p.yaw);
        const length = p.length * (0.71 + 0.29 * open);
        const base = f.base * open;
        place(
          p.matrix,
          sin(p.yaw) * base,
          0,
          cos(p.yaw) * base,
          length * (0.72 + 0.28 * open),
          length,
          length,
          p.yaw,
          pitch,
          p.twist * open,
          head.matrix,
        );
      }
      const core = smooth(age, 0.26, 0.52);
      const radius = (f.base + 0.12) * core;
      place(f.disk, 0, 0.13 * core, 0, radius, 0.15 * core, radius, 0, 0, 0, head.matrix);
      for (const s of f.stamens) {
        const a = s.angle,
          k = s.length * core;
        const ring = (f.base + 0.101) * core;
        const x = sin(a) * ring,
          z = cos(a) * ring;
        if (s.stalk) place(s.stalk, x, 0, z, 0.016 * core, k, 0.016 * core, 0, 0, 0, head.matrix);
        place(s.tip, x, k, z, 0.036 * core, 0.044 * core, 0.033 * core, a, 0, 0, head.matrix);
      }
    }
    for (const { matrix, flower: f, delay, phase } of pollen) {
      const u = smooth(t - f.start - delay, 0.31, 0.71);
      const r = sin(PI * u) * 0.023 * exit;
      place(
        matrix,
        f.x + sin(phase + u * 2.4) * u * 0.62,
        f.h + u * 1.16,
        f.z + cos(phase + u * 2.4) * u * 0.56,
        r,
        r,
        r,
      );
    }
    batches.forEach((b) => b.refresh());

    const seed = smooth(t, 0, 0.085) * (1 - smooth(t, 0.14, 0.25));
    tile.visible = seed > 0;
    tile.material = factory.getMaterials(card);
    tile.position.set(0, 0.46 + seed * 0.95, 0);
    tile.rotation.set(-0.83, -yaw, 0.09 * sin(time * 6), 'YXZ');
    tile.scale.setScalar(1.42 * seed);
  }
  return {
    update,
    dispose() {
      batches.forEach((b) => b.dispose());
      petalMat.dispose();
      matte.dispose();
      waterMat.dispose();
      rippleMat.dispose();
    },
  };
}
