import * as T from 'three';
import type { Hu3DMaterials } from './materials';
import { enableShadows, createRippleRings, createSparkleField } from './geoHelpers';

/** 参数化东方曲檐飞翘屋顶（含举折曲坡、四角翘檐、正脊吻兽） */
function createCurvedPalaceRoof(w: number, d: number, h: number, roofMat: T.Material, ridgeMat: T.Material) {
  const group = new T.Group();
  const segsX = 24;
  const segsZ = 18;
  const geo = new T.PlaneGeometry(w, d, segsX, segsZ);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const hw = w * 0.5;
  const hd = d * 0.5;
  const ridgeSpan = Math.max(0, hw - hd * 0.55);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // 歇山式屋脊距离：中间水平正脊，两侧收坡
    const dx = Math.max(0, Math.abs(x) - ridgeSpan);
    const dz = Math.abs(z);
    const maxDist = Math.max(hd, hw - ridgeSpan);
    const tSlope = T.MathUtils.clamp(Math.hypot(dx, dz) / maxDist, 0, 1);

    // 东方「举折」下凹曲线 + 檐角上翘飞檐
    const concave = Math.pow(1 - tSlope, 1.45) * h;
    const corner = Math.pow((Math.abs(x) / hw) * (Math.abs(z) / hd), 1.6);
    const eaveLift = corner * h * 0.34;
    pos.setY(i, concave + eaveLift);

    // 瓦垄 UV：沿横向排筒瓦，纵向顺坡垂落
    uv.setXY(i, (x / w + 0.5) * 2.2, 1 - tSlope);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();

  const roofMesh = new T.Mesh(geo, roofMat);
  group.add(roofMesh);

  // 金色正脊 + 两端鸱吻脊兽
  const ridgeLen = Math.max(0.24, ridgeSpan * 2.05);
  const mainRidge = new T.Mesh(new T.BoxGeometry(ridgeLen, 0.055, 0.06), ridgeMat);
  mainRidge.position.y = h + 0.02;
  group.add(mainRidge);

  for (const sx of [-1, 1]) {
    const chiwen = new T.Mesh(new T.ConeGeometry(0.045, 0.13, 5), ridgeMat);
    chiwen.position.set(sx * (ridgeLen * 0.5), h + 0.075, 0);
    chiwen.rotation.z = sx * -0.25;
    group.add(chiwen);
  }
  return group;
}

/** 精雕汉白玉台基 + 玉阶 + 望柱栏杆 + 重檐宫阙（天胡） */
export function createPalaceComplex(mats: Hu3DMaterials) {
  const g = new T.Group();

  const sun = new T.Sprite(
    new T.SpriteMaterial({
      map: mats.glowTex,
      color: 0xffdc84,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    }),
  );
  sun.position.set(0, 1.72, -0.98);
  const sunHalo = new T.Sprite(
    new T.SpriteMaterial({
      map: mats.glowTex,
      color: 0xffe8a6,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  );
  sunHalo.scale.set(3.4, 3.4, 1);
  sunHalo.position.set(0, 1.72, -1.06);

  const rayMat = new T.MeshBasicMaterial({
    color: 0xffefc0,
    transparent: true,
    opacity: 0.11,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const rays = new T.Group();
  for (let i = 0; i < 4; i++) {
    const ray = new T.Mesh(new T.PlaneGeometry(0.36, 3.2), rayMat);
    ray.position.set((i - 1.5) * 0.62, 1.7, -0.68);
    ray.rotation.z = (i - 1.5) * -0.09;
    rays.add(ray);
  }

  // 三层须弥汉白玉台基 + 中央御道阶梯 + 望柱栏杆
  const base = new T.Group();
  for (let tier = 0; tier < 3; tier++) {
    const slab = new T.Mesh(
      new T.BoxGeometry(2.84 - tier * 0.3, 0.1, 1.38 - tier * 0.14),
      mats.whiteMarble,
    );
    slab.position.y = 0.05 + tier * 0.1;
    base.add(slab);
  }
  // 踏步阶梯（6 级逐层阶梯）
  for (let step = 0; step < 6; step++) {
    const stair = new T.Mesh(
      new T.BoxGeometry(0.48, 0.055, 0.52 - step * 0.065),
      mats.whiteMarble,
    );
    stair.position.set(0, 0.028 + step * 0.052, 0.56 + (5 - step) * 0.025);
    base.add(stair);
  }
  // 两侧汉白玉斜坡栏板与望柱柱头
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = sx * (0.36 + i * 0.24);
      const post = new T.Mesh(new T.CylinderGeometry(0.02, 0.022, 0.14, 8), mats.whiteMarble);
      post.position.set(x, 0.37, 0.52);
      const cap = new T.Mesh(new T.SphereGeometry(0.026, 8, 8), mats.paleGold);
      cap.position.set(x, 0.45, 0.52);
      base.add(post, cap);
    }
    const rail = new T.Mesh(new T.BoxGeometry(0.76, 0.06, 0.02), mats.whiteMarble);
    rail.position.set(sx * 0.72, 0.34, 0.52);
    base.add(rail);
  }

  const makeHall = (w: number, h: number, d: number, twoTier: boolean) => {
    const hall = new T.Group();
    const body = new T.Mesh(new T.BoxGeometry(w, h, d), mats.palaceWall);
    body.position.y = h * 0.5;
    hall.add(body);

    // 檐柱 + 金色柱础
    for (const x of [-w * 0.44, -w * 0.2, w * 0.2, w * 0.44]) {
      const plinth = new T.Mesh(new T.CylinderGeometry(0.036, 0.044, 0.04, 10), mats.paleGold);
      plinth.position.set(x, 0.02, d * 0.5 + 0.025);
      const col = new T.Mesh(new T.CylinderGeometry(0.028, 0.03, h, 10), mats.lacquerRed);
      col.position.set(x, h * 0.5, d * 0.5 + 0.025);
      hall.add(plinth, col);
    }

    // 檐下金色斗拱横枋
    const beam = new T.Mesh(new T.BoxGeometry(w * 1.08, 0.055, d * 1.08), mats.gold);
    beam.position.y = h - 0.02;
    hall.add(beam);

    const roof1 = createCurvedPalaceRoof(w * 1.32, d * 1.34, h * 0.42, mats.palaceRoof, mats.gold);
    roof1.position.y = h;
    hall.add(roof1);

    if (twoTier) {
      const upperBody = new T.Mesh(new T.BoxGeometry(w * 0.68, h * 0.48, d * 0.72), mats.palaceWall);
      upperBody.position.y = h + h * 0.36;
      const upperBeam = new T.Mesh(new T.BoxGeometry(w * 0.74, 0.045, d * 0.78), mats.gold);
      upperBeam.position.y = h + h * 0.58;
      const roof2 = createCurvedPalaceRoof(w * 1.02, d * 1.06, h * 0.4, mats.palaceRoof, mats.gold);
      roof2.position.y = h + h * 0.59;
      const finial = new T.Mesh(new T.OctahedronGeometry(0.072, 0), mats.paleGold);
      finial.position.y = h + h * 1.06;
      hall.add(upperBody, upperBeam, roof2, finial);
    }
    return hall;
  };

  const mainHall = makeHall(1.16, 0.62, 0.72, true);
  mainHall.position.set(0, 0.3, -0.06);
  // 门前一对暖光宫灯
  const lanternMat = new T.MeshBasicMaterial({ color: 0xffb15e });
  for (const sx of [-1, 1]) {
    const lantern = new T.Mesh(new T.SphereGeometry(0.042, 10, 8), lanternMat);
    lantern.scale.set(0.85, 1.3, 0.85);
    lantern.position.set(sx * 0.24, 0.44, 0.38);
    mainHall.add(lantern);
  }

  const wingL = makeHall(0.62, 0.42, 0.56, false);
  wingL.position.set(-0.96, 0.3, 0.08);
  const wingR = makeHall(0.62, 0.42, 0.56, false);
  wingR.position.set(0.96, 0.3, 0.08);

  const cloudMat = new T.MeshStandardMaterial({
    color: 0xfaecc8,
    emissive: 0x453515,
    roughness: 0.58,
    transparent: true,
    opacity: 0.9,
  });
  const clouds = Array.from({ length: 6 }, () => {
    const c = new T.Group();
    for (const [x, y, r] of [
      [-0.22, 0, 0.14],
      [-0.04, 0.07, 0.19],
      [0.14, 0.03, 0.16],
      [0.28, -0.02, 0.12],
    ]) {
      const puff = new T.Mesh(new T.SphereGeometry(r, 14, 10), cloudMat);
      puff.scale.set(1.3, 0.68, 0.85);
      puff.position.set(x, y, 0);
      c.add(puff);
    }
    g.add(c);
    return c;
  });

  const sparks = createSparkleField(mats.starTex, 0xffeeb5, 24, 0.13);
  g.add(sun, sunHalo, rays, base, mainHall, wingL, wingR, sparks.group);
  enableShadows(g);
  sun.castShadow = sunHalo.castShadow = false;
  rays.traverse((c) => {
    c.castShadow = c.receiveShadow = false;
  });

  return { group: g, sun, sunHalo, rays, base, mainHall, wingL, wingR, clouds, sparks };
}

/** 连续有机多峰青绿山峦曲面（取代单调圆锥，高度随峰脊连续起伏） */
function createOrganicMountainMesh(
  width: number,
  depth: number,
  peaks: Array<{ x: number; z: number; h: number; rx: number; rz: number }>,
  mat: T.Material,
) {
  const geo = new T.PlaneGeometry(width, depth, 56, 28);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  let maxH = 0.01;
  const heights = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    let h = 0;
    for (const pk of peaks) {
      const dx = (x - pk.x) / pk.rx;
      const dz = (z - pk.z) / pk.rz;
      const d2 = dx * dx + dz * dz;
      // 柔和锐峰轮廓 + 微妙山体皴折
      const ridge = Math.exp(-d2 * 1.45) * pk.h;
      const crag = Math.sin(x * 8 + z * 6) * 0.03 * Math.exp(-d2);
      h = Math.max(h, ridge + crag);
    }
    // 边缘自然衰减回 0，无悬崖穿帮
    const edgeX = 1 - Math.pow(Math.abs(x) / (width * 0.5), 4);
    const edgeZ = 1 - Math.pow(Math.abs(z) / (depth * 0.5), 4);
    const mask = Math.max(0, edgeX * edgeZ);
    h *= mask;
    heights[i] = h;
    if (h > maxH) maxH = h;
  }

  for (let i = 0; i < pos.count; i++) {
    const h = heights[i];
    pos.setY(i, h);
    // 让 UV 纵向映射海拔高度：底=石青(v=0) -> 峰顶=赭金(v=1)
    uv.setXY(i, (pos.getX(i) / width + 0.5) * 1.5, T.MathUtils.clamp(h / maxH, 0.02, 0.98));
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return new T.Mesh(geo, mat);
}

/** 东方苍松（曲干 + 层叠针叶伞冠） */
function createPineTree(trunkMat: T.Material, foliageMat: T.Material, scale = 1) {
  const tree = new T.Group();
  const trunkCurve = new T.CatmullRomCurve3([
    new T.Vector3(0, 0, 0),
    new T.Vector3(0.02, 0.09, 0.01),
    new T.Vector3(-0.015, 0.18, -0.01),
  ]);
  const trunk = new T.Mesh(new T.TubeGeometry(trunkCurve, 8, 0.014, 6, false), trunkMat);
  tree.add(trunk);
  for (const [x, y, z, rx, ry] of [
    [0, 0.19, 0, 0.11, 0.04],
    [-0.06, 0.15, 0.03, 0.08, 0.03],
    [0.06, 0.14, -0.02, 0.075, 0.03],
  ]) {
    const crown = new T.Mesh(new T.SphereGeometry(rx, 10, 8), foliageMat);
    crown.scale.set(1, ry / rx, 0.85);
    crown.position.set(x, y, z);
    tree.add(crown);
  }
  tree.scale.setScalar(scale);
  return tree;
}

/** 精雕千里江山青绿山水沙盘（地胡） */
export function createLandscapeDiorama(mats: Hu3DMaterials) {
  const g = new T.Group();

  const sun = new T.Sprite(
    new T.SpriteMaterial({
      map: mats.glowTex,
      color: 0xffdf96,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    }),
  );
  sun.scale.set(1.5, 1.5, 1);
  sun.position.set(0.56, 1.48, -0.76);

  // 浮空青玉岩座（斜边石青台座，顶面位于 y=0.01，确保海浪波谷不穿透）
  const islandBase = new T.Mesh(
    new T.CylinderGeometry(1.26, 1.02, 0.14, 40),
    mats.mountainDark,
  );
  islandBase.position.set(0, -0.06, 0.04);
  const rimRing = new T.Mesh(new T.TorusGeometry(1.26, 0.014, 8, 56), mats.gold);
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.set(0, 0.01, 0.04);

  const farRange = new T.Group();
  const farMesh = createOrganicMountainMesh(
    2.25,
    1.1,
    [
      { x: -0.72, z: 0.04, h: 0.92, rx: 0.34, rz: 0.28 },
      { x: -0.26, z: -0.08, h: 1.32, rx: 0.4, rz: 0.34 },
      { x: 0.25, z: -0.02, h: 1.08, rx: 0.36, rz: 0.3 },
      { x: 0.72, z: 0.06, h: 0.88, rx: 0.32, rz: 0.26 },
    ],
    mats.mountainGreen,
  );
  farMesh.position.set(0, 0.01, -0.42);
  farRange.add(farMesh);

  // 点缀苍松
  for (const [px, py, pz, sc] of [
    [-0.68, 0.72, -0.36, 1.0],
    [-0.22, 1.08, -0.46, 1.15],
    [0.28, 0.86, -0.4, 0.95],
  ]) {
    const tree = createPineTree(mats.earthCopper, mats.leafGreen, sc);
    tree.position.set(px, py, pz);
    farRange.add(tree);
  }

  const nearRange = new T.Group();
  const nearMesh = createOrganicMountainMesh(
    2.06,
    0.66,
    [
      { x: -0.6, z: 0.0, h: 0.68, rx: 0.32, rz: 0.22 },
      { x: 0.0, z: -0.05, h: 0.78, rx: 0.34, rz: 0.22 },
      { x: 0.56, z: 0.02, h: 0.66, rx: 0.3, rz: 0.21 },
    ],
    mats.mountainDark,
  );
  nearMesh.position.set(0, 0.01, -0.14);
  nearRange.add(nearMesh);
  for (const [px, py, pz, sc] of [
    [-0.58, 0.5, -0.1, 0.85],
    [0.54, 0.48, -0.08, 0.85],
  ]) {
    const tree = createPineTree(mats.earthCopper, mats.leafGreen, sc);
    tree.position.set(px, py, pz);
    nearRange.add(tree);
  }

  // 三条曲折蜿蜒的金色水脉穿过山谷汇入海面
  const riverMat = new T.MeshBasicMaterial({ color: 0xffe49c, transparent: true, opacity: 0.86 });
  const rivers = [
    [
      new T.Vector3(-0.5, 0.36, -0.3),
      new T.Vector3(-0.26, 0.19, -0.08),
      new T.Vector3(-0.36, 0.11, 0.12),
      new T.Vector3(-0.14, 0.085, 0.34),
    ],
    [
      new T.Vector3(0.02, 0.44, -0.38),
      new T.Vector3(0.16, 0.2, -0.14),
      new T.Vector3(-0.04, 0.11, 0.12),
      new T.Vector3(0.0, 0.085, 0.36),
    ],
    [
      new T.Vector3(0.5, 0.34, -0.28),
      new T.Vector3(0.28, 0.17, -0.06),
      new T.Vector3(0.36, 0.11, 0.14),
      new T.Vector3(0.14, 0.085, 0.34),
    ],
  ].map((pts) => {
    const curve = new T.CatmullRomCurve3(pts);
    const mesh = new T.Mesh(new T.TubeGeometry(curve, 32, 0.018, 8, false), riverMat);
    g.add(mesh);
    return mesh;
  });

  // 扇形波浪大海曲面（抬升至 y=0.095，波谷完全高于台座顶面）
  const seaGeo = new T.PlaneGeometry(2.15, 0.86, 36, 16);
  seaGeo.rotateX(-Math.PI / 2);
  const sPos = seaGeo.attributes.position;
  for (let i = 0; i < sPos.count; i++) {
    const sx = sPos.getX(i);
    const sz = sPos.getZ(i);
    const r = Math.hypot(sx, sz + 0.52);
    if (r > 1.2) {
      const k = 1.2 / r;
      sPos.setX(i, sx * k);
      sPos.setZ(i, (sz + 0.52) * k - 0.52);
    }
  }
  const sea = new T.Mesh(seaGeo, mats.seaSurface);
  sea.position.set(0, 0.095, 0.54);
  const seaBasePos = Float32Array.from(seaGeo.attributes.position.array);

  const ripples = createRippleRings(0x98efde, 3);
  ripples.group.position.set(0, 0.125, 0.56);
  const sparks = createSparkleField(mats.starTex, 0xbaf8df, 20, 0.13);

  g.add(sun, islandBase, rimRing, farRange, nearRange, sea, ripples.group, sparks.group);
  enableShadows(g);
  sun.castShadow = false;

  return { group: g, sun, islandBase, rimRing, farRange, nearRange, rivers, sea, seaGeo, seaBasePos, ripples, sparks };
}
