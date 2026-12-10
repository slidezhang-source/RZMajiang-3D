import * as T from 'three';

export function enableShadows<U extends T.Object3D>(obj: U, cast = true, receive = true): U {
  obj.traverse((child) => {
    if (child instanceof T.Mesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
  return obj;
}

/** 将 ExtrudeGeometry / ShapeGeometry 的世界坐标 XY 归一化为 [0,1] 平面 UV，使精绘贴图精准对齐 */
export function applyPlanarUV(geo: T.BufferGeometry, halfSpan: number, centerX = 0, centerY = 0) {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - centerX;
    const y = pos.getY(i) - centerY;
    uv.setXY(i, 0.5 + x / (halfSpan * 2), 0.5 + y / (halfSpan * 2));
  }
  uv.needsUpdate = true;
}

/** 方孔古钱 / 玉钱：外圆内方，带完整平面 UV 映射以展现篆书钱文 / 云纹与包浆 */
export function createCoinGroup(
  bodyMat: T.Material,
  trimMat: T.Material,
  radius = 0.46,
  holeHalf = 0.12,
  depth = 0.062,
) {
  const group = new T.Group();
  const shape = new T.Shape();
  shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
  const hole = new T.Path();
  hole.moveTo(-holeHalf, -holeHalf);
  hole.lineTo(holeHalf, -holeHalf);
  hole.lineTo(holeHalf, holeHalf);
  hole.lineTo(-holeHalf, holeHalf);
  hole.closePath();
  shape.holes.push(hole);

  const geo = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 4,
    curveSegments: 48,
  });
  geo.translate(0, 0, -depth / 2);
  applyPlanarUV(geo, radius + 0.02);
  const disc = new T.Mesh(geo, bodyMat);

  // 外缘立体郭圈（双面凸缘）
  const rimGeo = new T.TorusGeometry(radius - 0.022, 0.02, 12, 56);
  const rimFront = new T.Mesh(rimGeo, trimMat);
  rimFront.position.z = depth / 2 + 0.008;
  const rimBack = new T.Mesh(rimGeo, trimMat);
  rimBack.position.z = -depth / 2 - 0.008;

  // 内方孔立体穿框
  const collarShape = new T.Shape();
  const cOut = holeHalf + 0.026;
  collarShape.moveTo(-cOut, -cOut);
  collarShape.lineTo(cOut, -cOut);
  collarShape.lineTo(cOut, cOut);
  collarShape.lineTo(-cOut, cOut);
  collarShape.closePath();
  const cIn = new T.Path();
  cIn.moveTo(-holeHalf, -holeHalf);
  cIn.lineTo(holeHalf, -holeHalf);
  cIn.lineTo(holeHalf, holeHalf);
  cIn.lineTo(-holeHalf, holeHalf);
  cIn.closePath();
  collarShape.holes.push(cIn);
  const collarGeo = new T.ExtrudeGeometry(collarShape, {
    depth: depth + 0.028,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.007,
    bevelSegments: 2,
  });
  collarGeo.translate(0, 0, -(depth + 0.028) / 2);
  const collar = new T.Mesh(collarGeo, trimMat);

  group.add(disc, rimFront, rimBack, collar);
  return enableShadows(group);
}

/** 立体盘长中国结（含编织纹理 + 金珠悬扣） */
export function createEndlessKnot(cordMat: T.Material, goldMat: T.Material, scale = 1) {
  const group = new T.Group();
  const ptsA = [
    new T.Vector3(-0.19, 0.08, 0.022),
    new T.Vector3(0.18, -0.06, -0.022),
    new T.Vector3(0.24, -0.18, 0.022),
    new T.Vector3(0.08, -0.24, -0.022),
    new T.Vector3(-0.16, 0.02, 0.022),
    new T.Vector3(-0.22, 0.16, -0.022),
    new T.Vector3(-0.06, 0.22, 0.022),
    new T.Vector3(0.18, -0.08, -0.022),
  ];
  const ptsB = ptsA.map((p) => new T.Vector3(-p.x, p.y, -p.z));
  for (const pts of [ptsA, ptsB]) {
    const curve = new T.CatmullRomCurve3(pts, true, 'catmullrom', 0.45);
    const tube = new T.Mesh(new T.TubeGeometry(curve, 84, 0.028, 12, true), cordMat);
    group.add(tube);
  }
  const topLoop = new T.Mesh(new T.TorusGeometry(0.06, 0.018, 10, 28), cordMat);
  topLoop.position.y = 0.26;
  const bead = new T.Mesh(new T.SphereGeometry(0.042, 18, 14), goldMat);
  bead.position.y = 0.31;
  const ring = new T.Mesh(new T.TorusGeometry(0.036, 0.008, 8, 20), goldMat);
  ring.position.y = 0.36;
  group.add(topLoop, bead, ring);
  group.scale.setScalar(scale);
  return enableShadows(group);
}

/** 金扣蓬松丝绦流苏（可选菱形镂雕玉坠） */
export function createTassel(
  cordMat: T.Material,
  goldMat: T.Material,
  jadeDropMat?: T.Material,
  length = 0.4,
) {
  const pivot = new T.Group();
  const topCord = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, 0.14, 10), cordMat);
  topCord.position.y = -0.07;
  const capRing = new T.Mesh(new T.TorusGeometry(0.034, 0.01, 8, 20), goldMat);
  capRing.rotation.x = Math.PI / 2;
  capRing.position.y = -0.13;
  const cap = new T.Mesh(new T.CylinderGeometry(0.032, 0.044, 0.065, 14), goldMat);
  cap.position.y = -0.16;
  pivot.add(topCord, capRing, cap);

  if (jadeDropMat) {
    const drop = new T.Mesh(new T.OctahedronGeometry(0.065, 0), jadeDropMat);
    drop.scale.set(0.85, 1.38, 0.48);
    drop.position.y = -0.255;
    const collar = new T.Mesh(new T.TorusGeometry(0.025, 0.007, 6, 16), goldMat);
    collar.position.y = -0.2;
    pivot.add(drop, collar);
  }

  const baseY = jadeDropMat ? -0.325 : -0.19;
  const strandLen = jadeDropMat ? length * 0.68 : length;
  for (let i = -4; i <= 4; i++) {
    for (let layer = 0; layer < 2; layer++) {
      const strand = new T.Mesh(
        new T.CylinderGeometry(0.0085, 0.0035, strandLen, 6),
        cordMat,
      );
      strand.position.set(i * 0.0095, baseY - strandLen * 0.5, (layer - 0.5) * 0.016);
      strand.rotation.z = i * 0.028;
      strand.rotation.x = (layer - 0.5) * 0.06;
      pivot.add(strand);
    }
  }
  return enableShadows(pivot);
}

/** 精致冷玉 / 翠玉弯钩（含归一化 UV 云纹贴图与金丝包边） */
export function createCrescentHook(
  bodyMat: T.Material,
  goldMat?: T.Material,
  radius = 0.78,
) {
  const group = new T.Group();
  const shape = new T.Shape();
  const segs = 56;
  const startA = 0.32 * Math.PI;
  const endA = 1.68 * Math.PI;
  for (let i = 0; i <= segs; i++) {
    const a = T.MathUtils.lerp(startA, endA, i / segs);
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const u = i / segs;
    const a = T.MathUtils.lerp(startA, endA, u);
    const thickness = Math.sin(Math.PI * u) ** 0.72 * radius * 0.36;
    const rIn = radius - thickness;
    const x = Math.cos(a) * rIn + radius * 0.05;
    const y = Math.sin(a) * rIn;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new T.ExtrudeGeometry(shape, {
    depth: 0.072,
    bevelEnabled: true,
    bevelThickness: 0.036,
    bevelSize: 0.026,
    bevelSegments: 5,
  });
  geo.translate(0, 0, -0.036);
  applyPlanarUV(geo, radius + 0.05);
  const mesh = new T.Mesh(geo, bodyMat);
  group.add(mesh);

  const tipX = Math.cos(startA) * (radius - 0.04);
  const tipY = Math.sin(startA) * (radius - 0.04);

  if (goldMat) {
    const outerPts: T.Vector3[] = [];
    const innerPts: T.Vector3[] = [];
    for (let i = 1; i < segs; i++) {
      const u = i / segs;
      const a = T.MathUtils.lerp(startA, endA, u);
      outerPts.push(new T.Vector3(Math.cos(a) * (radius + 0.024), Math.sin(a) * (radius + 0.024), 0));
      const thickness = Math.sin(Math.PI * u) ** 0.72 * radius * 0.36;
      const rIn = radius - thickness - 0.02;
      innerPts.push(new T.Vector3(Math.cos(a) * rIn + radius * 0.05, Math.sin(a) * rIn, 0));
    }
    group.add(
      new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(outerPts), 56, 0.013, 8, false), goldMat),
      new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(innerPts), 56, 0.009, 8, false), goldMat),
    );
    const gem = new T.Mesh(new T.OctahedronGeometry(0.072, 0), goldMat);
    gem.scale.set(0.8, 1.25, 0.55);
    gem.position.set(-radius * 0.84, 0, 0.062);
    const hookRing = new T.Mesh(new T.TorusGeometry(0.04, 0.01, 8, 22), goldMat);
    hookRing.position.set(tipX, tipY - 0.02, 0);
    group.add(gem, hookRing);
  }

  return { group: enableShadows(group), tipLocal: new T.Vector3(tipX, tipY - 0.04, 0) };
}

/** 立体云纹青玉璧（圆润弧面倒角 + 完整平面云纹贴图） */
export function createJadeBi(jadeMat: T.Material, goldMat: T.Material, outerR = 0.78, innerR = 0.3) {
  const group = new T.Group();
  const shape = new T.Shape();
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false);
  const hole = new T.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new T.ExtrudeGeometry(shape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.032,
    bevelSegments: 6,
    curveSegments: 64,
  });
  geo.translate(0, 0, -0.035);
  applyPlanarUV(geo, outerR + 0.04);
  const disc = new T.Mesh(geo, jadeMat);

  const innerRing = new T.Mesh(new T.TorusGeometry(innerR + 0.01, 0.012, 10, 48), goldMat);
  const outerRing = new T.Mesh(new T.TorusGeometry(outerR + 0.012, 0.01, 10, 64), goldMat);
  const bail = new T.Mesh(new T.TorusGeometry(0.07, 0.014, 10, 28), goldMat);
  bail.position.y = outerR + 0.07;

  group.add(disc, innerRing, outerRing, bail);
  return enableShadows(group);
}

/** 细腻东方弧面花瓣（带纵向中脉折痕与内扣花尖） */
export function createCurvedPetalGeometry(width = 0.32, length = 0.68, cup = 0.15) {
  const geo = new T.PlaneGeometry(width, length, 10, 14);
  geo.translate(0, length * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const v = T.MathUtils.clamp(y / length, 0, 1);
    const u = x / (width * 0.5);
    const profile = Math.sin(Math.pow(v, 0.68) * Math.PI);
    const nx = x * (0.24 + 0.88 * profile);
    const inwardBend = Math.pow(v, 1.95) * cup * 1.5;
    const cupBowl = (1 - u * u) * cup * Math.sin(v * Math.PI);
    const rib = Math.exp(-u * u * 18) * 0.012 * Math.sin(v * Math.PI);
    pos.setXYZ(i, nx, y * (1 - 0.07 * v * v), inwardBend - cupBowl - rib);
  }
  geo.computeVertexNormals();
  return geo;
}

/** 有机波浪缘荷叶曲面 */
function createLotusLeafGeometry(radius = 0.52) {
  const geo = new T.CircleGeometry(radius, 36, 0.12, Math.PI * 1.88);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const rn = r / radius;
    const a = Math.atan2(z, x);
    // 边缘微翘起伏波浪
    const wave = Math.sin(a * 7) * 0.025 * Math.pow(rn, 2) + Math.pow(rn, 2.2) * 0.065;
    pos.setY(i, wave);
    uv.setXY(i, 0.5 + x / (radius * 2), 0.5 + z / (radius * 2));
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** 三层精细莲花雕塑（外 8 / 中 7 / 内 5 错落花瓣 + 莲子莲蓬 + 雄蕊丝 + 脉络荷叶） */
export function createLotusSculpture(
  petalMat: T.Material,
  leafMat: T.Material,
  goldMat: T.Material,
  doubleTwin = false,
) {
  const group = new T.Group();
  const outerGeo = createCurvedPetalGeometry(doubleTwin ? 0.28 : 0.33, doubleTwin ? 0.72 : 0.74, 0.16);
  const midGeo = createCurvedPetalGeometry(doubleTwin ? 0.25 : 0.28, 0.61, 0.14);
  const innerGeo = createCurvedPetalGeometry(0.21, 0.48, 0.12);

  const leafGeo = createLotusLeafGeometry(0.54);
  for (const [lx, lz, sc, ry] of [
    [-0.48, 0.26, 0.84, 0.55],
    [0.44, 0.3, 1.06, -0.45],
  ]) {
    const leaf = new T.Mesh(leafGeo, leafMat);
    leaf.position.set(lx, 0.025, lz);
    leaf.scale.setScalar(sc);
    leaf.rotation.y = ry;
    group.add(leaf);
  }

  // 精致倒锥形莲蓬 + 莲子 + 16 根金丝花蕊
  const podGroup = new T.Group();
  const pod = new T.Mesh(new T.CylinderGeometry(0.15, 0.06, 0.15, 20), goldMat);
  pod.position.y = 0.12;
  podGroup.add(pod);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const nut = new T.Mesh(new T.SphereGeometry(0.024, 10, 8), goldMat);
    nut.position.set(Math.cos(a) * 0.08, 0.195, Math.sin(a) * 0.08);
    podGroup.add(nut);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const filament = new T.Mesh(new T.CylinderGeometry(0.004, 0.004, 0.14, 5), goldMat);
    filament.position.set(Math.cos(a) * 0.17, 0.14, Math.sin(a) * 0.17);
    filament.rotation.z = -Math.cos(a) * 0.28;
    filament.rotation.x = Math.sin(a) * 0.28;
    const anther = new T.Mesh(new T.SphereGeometry(0.015, 8, 6), goldMat);
    anther.position.set(Math.cos(a) * 0.195, 0.21, Math.sin(a) * 0.195);
    podGroup.add(filament, anther);
  }
  group.add(podGroup);

  const petals: { pivot: T.Group; layer: number; baseRotX: number }[] = [];
  const layers = doubleTwin
    ? [
        { count: 7, geo: outerGeo, y: 0.05, r: 0.11, rot: 1.12, offset: 0 },
        { count: 7, geo: midGeo, y: 0.08, r: 0.085, rot: 0.78, offset: 0.5 },
        { count: 5, geo: innerGeo, y: 0.11, r: 0.06, rot: 0.44, offset: 0.25 },
      ]
    : [
        { count: 8, geo: outerGeo, y: 0.05, r: 0.11, rot: 1.12, offset: 0 },
        { count: 7, geo: midGeo, y: 0.08, r: 0.085, rot: 0.76, offset: 0.45 },
        { count: 5, geo: innerGeo, y: 0.11, r: 0.06, rot: 0.42, offset: 0.2 },
      ];

  layers.forEach((cfg, layerIdx) => {
    for (let i = 0; i < cfg.count; i++) {
      const ring = new T.Group();
      ring.rotation.y = ((i + cfg.offset) / cfg.count) * Math.PI * 2;
      const pivot = new T.Group();
      pivot.position.set(0, cfg.y, cfg.r);
      pivot.add(new T.Mesh(cfg.geo, petalMat));
      ring.add(pivot);
      group.add(ring);
      petals.push({ pivot, layer: layerIdx, baseRotX: cfg.rot });
    }
  });

  enableShadows(group);
  return {
    group,
    setOpen(open: number) {
      for (const p of petals) {
        const k = T.MathUtils.clamp((open - p.layer * 0.11) / (1 - p.layer * 0.11), 0, 1);
        p.pivot.rotation.x = T.MathUtils.lerp(0.16, p.baseRotX, k);
      }
    },
  };
}

/** 变半径弯曲龙躯体几何体（带连续龙鳞 UV） */
function createTaperedCurveTube(
  curve: T.CatmullRomCurve3,
  segs: number,
  radialSegs: number,
  radiusAt: (u: number) => number,
) {
  const frames = curve.computeFrenetFrames(segs, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const p = curve.getPointAt(u);
    const n = frames.normals[i];
    const b = frames.binormals[i];
    const r = radiusAt(u);
    for (let j = 0; j <= radialSegs; j++) {
      const v = (j / radialSegs) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);
      const nx = cos * n.x + sin * b.x;
      const ny = cos * n.y + sin * b.y;
      const nz = cos * n.z + sin * b.z;
      positions.push(p.x + r * nx, p.y + r * ny, p.z + r * nz);
      normals.push(nx, ny, nz);
      uvs.push(u, j / radialSegs);
    }
  }
  for (let j = 1; j <= segs; j++) {
    for (let i = 1; i <= radialSegs; i++) {
      const a = (radialSegs + 1) * (j - 1) + (i - 1);
      const b = (radialSegs + 1) * j + (i - 1);
      const c = (radialSegs + 1) * j + i;
      const d = (radialSegs + 1) * (j - 1) + i;
      indices.push(a, b, d, b, c, d);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** 精雕盘龙护珠（分叉鹿角 + 叠层龙鬃 + 龙鳞躯干 + 五指龙爪 + 螺旋游须） */
export function createCoiledDragonSculpture(
  bodyMat: T.Material,
  accentMat: T.Material,
  pearlMat: T.Material,
) {
  const group = new T.Group();

  const pearl = new T.Mesh(new T.SphereGeometry(0.28, 36, 28), pearlMat);
  pearl.position.set(0, 0.92, 0.08);
  group.add(pearl);

  const pearlRing = new T.Mesh(new T.TorusGeometry(0.325, 0.015, 10, 40), accentMat);
  pearlRing.position.copy(pearl.position);
  pearlRing.rotation.set(0.4, 0.25, 0);
  group.add(pearlRing);

  const spinePts = [
    new T.Vector3(-0.74, 0.22, -0.18),
    new T.Vector3(0.46, 0.16, 0.36),
    new T.Vector3(0.76, 0.62, -0.04),
    new T.Vector3(-0.36, 0.9, -0.36),
    new T.Vector3(-0.56, 1.38, 0.05),
    new T.Vector3(-0.08, 1.56, 0.22),
  ];
  const spine = new T.CatmullRomCurve3(spinePts, false, 'catmullrom', 0.45);
  const bodyGeo = createTaperedCurveTube(spine, 96, 18, (u) => {
    const tail = T.MathUtils.smoothstep(u, 0, 0.2);
    const neck = 1 - 0.24 * T.MathUtils.smoothstep(u, 0.72, 1);
    return (0.032 + 0.135 * tail) * neck;
  });
  group.add(new T.Mesh(bodyGeo, bodyMat));

  // 沿龙脊的波浪背鳍
  const finGeo = createCurvedPetalGeometry(0.06, 0.16, 0.02);
  for (let i = 4; i < 36; i++) {
    const u = i / 38;
    const p = spine.getPointAt(u);
    const tan = spine.getTangentAt(u);
    const fin = new T.Mesh(finGeo, accentMat);
    fin.position.copy(p).add(new T.Vector3(0, 0.09, -0.02));
    fin.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(-tan.y * 0.25, 1, 0).normalize());
    fin.rotation.x -= 0.45;
    group.add(fin);
  }

  // 尾鳍羽簇
  for (let k = -1; k <= 1; k++) {
    const tailBlade = new T.Mesh(createCurvedPetalGeometry(0.09, 0.28, 0.04), accentMat);
    tailBlade.position.set(-0.74, 0.22, -0.18);
    tailBlade.rotation.set(0.5 + k * 0.25, -1.8, k * 0.32);
    group.add(tailBlade);
  }

  // 精雕龙首
  const headPivot = new T.Group();
  headPivot.position.set(-0.06, 1.56, 0.24);
  headPivot.rotation.set(0.28, 0.35, -0.12);

  const cranium = new T.Mesh(new T.DodecahedronGeometry(0.17, 1), bodyMat);
  cranium.scale.set(0.95, 0.85, 1.25);
  const snout = new T.Mesh(new T.CylinderGeometry(0.08, 0.115, 0.26, 8), bodyMat);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.02, 0.21);
  const noseBulb = new T.Mesh(new T.SphereGeometry(0.095, 12, 10), bodyMat);
  noseBulb.scale.set(1.15, 0.85, 0.9);
  noseBulb.position.set(0, 0.0, 0.32);
  const jaw = new T.Mesh(new T.BoxGeometry(0.13, 0.055, 0.22), bodyMat);
  jaw.position.set(0, -0.11, 0.17);
  headPivot.add(cranium, snout, noseBulb, jaw);

  // 分叉鹿角、多层后掠鬃毛、龙眉、发光龙眼、游动长须
  const hornMain = new T.CatmullRomCurve3([
    new T.Vector3(0, 0, 0),
    new T.Vector3(0.05, 0.16, -0.09),
    new T.Vector3(0.11, 0.31, -0.24),
  ]);
  const hornTine = new T.CatmullRomCurve3([
    new T.Vector3(0.04, 0.14, -0.08),
    new T.Vector3(0.11, 0.24, -0.02),
  ]);
  const mainHornGeo = new T.TubeGeometry(hornMain, 14, 0.02, 8, false);
  const tineHornGeo = new T.TubeGeometry(hornTine, 8, 0.013, 6, false);
  const eyeMat = new T.MeshBasicMaterial({ color: 0xfff8cf });
  const maneBladeGeo = createCurvedPetalGeometry(0.06, 0.22, 0.03);

  for (const s of [-1, 1]) {
    const h1 = new T.Mesh(mainHornGeo, accentMat);
    const h2 = new T.Mesh(tineHornGeo, accentMat);
    h1.scale.x = h2.scale.x = s;
    h1.position.set(s * 0.08, 0.1, -0.05);
    h2.position.set(s * 0.08, 0.1, -0.05);

    const brow = new T.Mesh(new T.BoxGeometry(0.09, 0.03, 0.12), accentMat);
    brow.position.set(s * 0.09, 0.075, 0.12);
    brow.rotation.z = s * -0.25;
    const eye = new T.Mesh(new T.SphereGeometry(0.024, 8, 8), eyeMat);
    eye.position.set(s * 0.095, 0.03, 0.14);

    for (let m = 0; m < 3; m++) {
      const mane = new T.Mesh(maneBladeGeo, accentMat);
      mane.position.set(s * (0.14 + m * 0.01), 0.04 - m * 0.055, -0.06);
      mane.rotation.set(-1.1, s * 0.45, s * (-0.85 - m * 0.22));
      headPivot.add(mane);
    }

    const whiskerCurve = new T.CatmullRomCurve3([
      new T.Vector3(s * 0.08, -0.01, 0.31),
      new T.Vector3(s * 0.26, 0.06, 0.36),
      new T.Vector3(s * 0.4, -0.06, 0.22),
      new T.Vector3(s * 0.44, -0.18, 0.08),
    ]);
    const whisker = new T.Mesh(new T.TubeGeometry(whiskerCurve, 18, 0.009, 6, false), accentMat);
    headPivot.add(h1, h2, brow, eye, whisker);
  }
  group.add(headPivot);

  // 两只多指龙爪
  for (const [cx, cy, cz, dir] of [
    [-0.27, 0.99, 0.22, 1],
    [0.28, 0.93, 0.2, -1],
  ]) {
    const paw = new T.Group();
    paw.position.set(cx, cy, cz);
    for (let t = -1; t <= 1; t++) {
      const talon = new T.Mesh(new T.ConeGeometry(0.022, 0.11, 5), accentMat);
      talon.position.set(t * 0.032, -0.02, 0.03);
      talon.rotation.set(0.55, 0, dir * 0.4 + t * 0.2);
      paw.add(talon);
    }
    group.add(paw);
  }

  return { group: enableShadows(group), headPivot, pearl, pearlRing };
}

/** 精雕对称多面晶格龙头（地龙 / 清地龙 参照 orig26） */
export function createFacetedDragonHead(bodyMat: T.Material, accentMat: T.Material) {
  const group = new T.Group();
  // 主额颅、鼻梁棱柱、对称双颊晶面、下颚与眉心菱晶
  const cranium = new T.Mesh(new T.CylinderGeometry(0.32, 0.24, 0.48, 6), bodyMat);
  cranium.scale.set(1.15, 1.0, 0.68);
  cranium.position.set(0, 0.96, 0.06);

  const snoutBridge = new T.Mesh(new T.CylinderGeometry(0.12, 0.22, 0.42, 6), bodyMat);
  snoutBridge.rotation.x = Math.PI * 0.38;
  snoutBridge.position.set(0, 0.78, 0.28);

  const chin = new T.Mesh(new T.ConeGeometry(0.24, 0.36, 6), bodyMat);
  chin.rotation.x = Math.PI;
  chin.position.set(0, 0.42, 0.18);

  const foreheadGem = new T.Mesh(new T.OctahedronGeometry(0.095, 0), accentMat);
  foreheadGem.scale.set(0.8, 1.45, 0.5);
  foreheadGem.position.set(0, 1.18, 0.23);

  const eyeMat = new T.MeshBasicMaterial({ color: 0xfff8d2 });
  group.add(cranium, snoutBridge, chin, foreheadGem);

  for (const s of [-1, 1]) {
    // 眉弓棱盾
    const brow = new T.Mesh(new T.BoxGeometry(0.24, 0.08, 0.14), accentMat);
    brow.position.set(s * 0.21, 1.04, 0.24);
    brow.rotation.set(0.18, s * 0.2, s * 0.22);

    // 颧骨晶面翼
    const cheek = new T.Mesh(new T.ConeGeometry(0.18, 0.36, 4), bodyMat);
    cheek.position.set(s * 0.32, 0.76, 0.16);
    cheek.rotation.z = s * -1.15;

    // 分叉晶格龙角
    const horn1 = new T.Mesh(new T.ConeGeometry(0.085, 0.54, 5), accentMat);
    horn1.position.set(s * 0.24, 1.42, -0.02);
    horn1.rotation.set(-0.22, 0, s * -0.4);
    const horn2 = new T.Mesh(new T.ConeGeometry(0.055, 0.32, 4), accentMat);
    horn2.position.set(s * 0.35, 1.34, 0.08);
    horn2.rotation.set(0.1, 0, s * -0.78);

    // 4 簇向外放射龙鬃棱刺
    for (let k = 0; k < 4; k++) {
      const mane = new T.Mesh(new T.ConeGeometry(0.075, 0.38 - k * 0.03, 4), bodyMat);
      mane.position.set(s * (0.45 + k * 0.03), 1.02 - k * 0.14, -0.02);
      mane.rotation.z = s * (-1.05 - k * 0.18);
      group.add(mane);
    }

    const eye = new T.Mesh(new T.OctahedronGeometry(0.055, 0), eyeMat);
    eye.scale.set(1.35, 0.65, 0.55);
    eye.position.set(s * 0.2, 0.92, 0.28);
    eye.rotation.z = s * 0.2;

    const fang = new T.Mesh(new T.ConeGeometry(0.034, 0.15, 4), eyeMat);
    fang.rotation.x = Math.PI;
    fang.position.set(s * 0.12, 0.54, 0.32);

    const whisker = new T.Mesh(
      new T.TubeGeometry(
        new T.CatmullRomCurve3([
          new T.Vector3(s * 0.16, 0.68, 0.36),
          new T.Vector3(s * 0.36, 0.56, 0.28),
          new T.Vector3(s * 0.48, 0.42, 0.12),
        ]),
        12,
        0.012,
        6,
        false,
      ),
      accentMat,
    );
    group.add(brow, cheek, horn1, horn2, eye, fang, whisker);
  }
  return enableShadows(group);
}

/** 精致花瓣波浪裙边青玉金饰风铃（铃身祥云贴图 + 8瓣莲花冠 + 如意挂环） */
export function createJadeBell(
  jadeBellMat: T.Material,
  goldMat: T.Material,
  opts: { withPendant?: boolean; fractured?: boolean } = {},
) {
  const root = new T.Group();
  const pivot = new T.Group();
  pivot.position.y = 0.72;
  root.add(pivot);

  const ring = new T.Mesh(new T.TorusGeometry(0.11, 0.026, 12, 32), goldMat);
  const collar = new T.Mesh(new T.TorusGeometry(0.06, 0.02, 10, 20), goldMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = -0.095;
  const bead = new T.Mesh(new T.SphereGeometry(0.082, 22, 18), jadeBellMat);
  bead.position.y = -0.17;

  // 八瓣金莲覆钵铃顶帽
  const crown = new T.Group();
  crown.position.y = -0.255;
  const petalGeo = createCurvedPetalGeometry(0.11, 0.17, 0.04);
  for (let i = 0; i < 8; i++) {
    const p = new T.Mesh(petalGeo, goldMat);
    p.rotation.y = (i / 8) * Math.PI * 2;
    p.rotation.x = 1.15;
    crown.add(p);
  }
  pivot.add(ring, collar, bead, crown);

  // 从铃口(bottom, v=0)到铃顶(top, v=1)构造剖面，使 createBellMaps 贴图精准对齐
  const profile: T.Vector2[] = [];
  for (let i = 0; i <= 18; i++) {
    const u = 1 - i / 18; // u: 1 (底) -> 0 (顶)
    const r = 0.13 + Math.pow(u, 1.45) * 0.37 + 0.055 * Math.sin(u * Math.PI);
    const y = -0.26 - u * 0.54;
    profile.push(new T.Vector2(r, y));
  }

  // 波浪花瓣型 3D 铃口金边顶点变形
  const applyWavySkirt = (geo: T.BufferGeometry) => {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const depth = T.MathUtils.clamp((-0.26 - y) / 0.54, 0, 1);
      const angle = Math.atan2(z, x);
      const wave = Math.sin(angle * 5) * 0.048 * Math.pow(depth, 2);
      pos.setY(i, y + wave);
    }
    geo.computeVertexNormals();
  };

  // 铃口波浪金色箍边曲线
  const createWavyRimCurve = (phiStart = 0, phiLen = Math.PI * 2, segs = 48) => {
    const pts: T.Vector3[] = [];
    const r = 0.5;
    for (let i = 0; i <= segs; i++) {
      const a = phiStart + (i / segs) * phiLen;
      // LatheGeometry 旋转映射: x = r * sin(phi), z = r * cos(phi)
      const x = r * Math.sin(a);
      const z = r * Math.cos(a);
      const angle = Math.atan2(z, x);
      const y = -0.8 + Math.sin(angle * 5) * 0.048;
      pts.push(new T.Vector3(x, y, z));
    }
    return new T.TubeGeometry(new T.CatmullRomCurve3(pts, phiLen >= Math.PI * 1.99), segs, 0.022, 10, phiLen >= Math.PI * 1.99);
  };

  const clapper = new T.Group();
  const stem = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.35, 10), goldMat);
  stem.position.y = -0.62;
  const ball = new T.Mesh(new T.SphereGeometry(0.088, 20, 16), goldMat);
  ball.position.y = -0.81;
  clapper.add(stem, ball);

  if (opts.withPendant) {
    const link = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 0.12, 8), goldMat);
    link.position.y = -0.92;
    const tag = new T.Mesh(new T.BoxGeometry(0.14, 0.22, 0.038), jadeBellMat);
    tag.position.y = -1.07;
    const tagFrame = new T.Mesh(new T.TorusGeometry(0.02, 0.006, 6, 14), goldMat);
    tagFrame.position.y = -0.97;
    clapper.add(link, tag, tagFrame);
  }
  pivot.add(clapper);

  if (!opts.fractured) {
    const shellGeo = new T.LatheGeometry(profile, 48);
    applyWavySkirt(shellGeo);
    const shell = new T.Mesh(shellGeo, jadeBellMat);
    const rim = new T.Mesh(createWavyRimCurve(), goldMat);
    pivot.add(shell, rim);
    return {
      root: enableShadows(root),
      pivot,
      clapper,
      shards: [] as { mesh: T.Object3D; dir: T.Vector3; spin: T.Vector3 }[],
    };
  }

  const shards: { mesh: T.Object3D; dir: T.Vector3; spin: T.Vector3 }[] = [];
  for (let band = 0; band < 3; band++) {
    const startIdx = band * 6;
    const bandProfile = profile.slice(startIdx, startIdx + 7);
    for (let sec = 0; sec < 3; sec++) {
      const phiStart = (sec / 3) * Math.PI * 2;
      const phiLen = (Math.PI * 2) / 3;
      const shardGeo = new T.LatheGeometry(bandProfile, 16, phiStart, phiLen);
      applyWavySkirt(shardGeo);
      const shardMesh = new T.Mesh(shardGeo, jadeBellMat);
      if (band === 0) {
        // band === 0 对应 profile 起始的底缘（铃口）
        shardMesh.add(new T.Mesh(createWavyRimCurve(phiStart, phiLen, 16), goldMat));
      }
      pivot.add(shardMesh);
      const midA = phiStart + phiLen * 0.5;
      shards.push({
        mesh: shardMesh,
        dir: new T.Vector3(Math.sin(midA), (band - 1) * 0.55, Math.cos(midA)).normalize(),
        spin: new T.Vector3((band - 1) * 1.4, (sec - 1) * 1.8, (sec % 2 ? 1 : -1) * 1.6),
      });
    }
  }
  return { root: enableShadows(root), pivot, clapper, shards };
}

/** 精致青玉金柄短刃（带立体刃脊、云纹金护手、绕绳剑柄） */
export function createJadeBlade(jadeMat: T.Material, goldMat: T.Material) {
  const group = new T.Group();
  const shape = new T.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.095, 0.14);
  shape.lineTo(0.068, 0.86);
  shape.lineTo(0, 1.08);
  shape.lineTo(-0.068, 0.82);
  shape.lineTo(-0.075, 0.14);
  shape.closePath();

  const bladeGeo = new T.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 3,
  });
  bladeGeo.translate(0, 0, -0.011);
  applyPlanarUV(bladeGeo, 0.6, 0, 0.52);
  const blade = new T.Mesh(bladeGeo, jadeMat);

  // 中央金脊线
  const ridge = new T.Mesh(new T.CylinderGeometry(0.008, 0.012, 0.85, 6), goldMat);
  ridge.position.set(0, 0.52, 0.024);
  const ridgeBack = ridge.clone();
  ridgeBack.position.z = -0.024;

  // 如意金护手
  const guard = new T.Mesh(new T.BoxGeometry(0.26, 0.052, 0.088), goldMat);
  guard.position.y = 0.02;
  const guardLeft = new T.Mesh(new T.SphereGeometry(0.036, 10, 8), goldMat);
  guardLeft.position.set(-0.13, 0.02, 0);
  const guardRight = guardLeft.clone();
  guardRight.position.x = 0.13;

  const hilt = new T.Mesh(new T.CylinderGeometry(0.034, 0.04, 0.28, 12), goldMat);
  hilt.position.y = -0.14;
  for (let i = 0; i < 4; i++) {
    const wrap = new T.Mesh(new T.TorusGeometry(0.039, 0.008, 6, 16), goldMat);
    wrap.rotation.x = Math.PI / 2;
    wrap.position.y = -0.06 - i * 0.055;
    group.add(wrap);
  }
  const pommel = new T.Mesh(new T.OctahedronGeometry(0.06, 0), goldMat);
  pommel.position.y = -0.31;

  group.add(blade, ridge, ridgeBack, guard, guardLeft, guardRight, hilt, pommel);
  return enableShadows(group);
}

/** 桌面水波涟漪光环 */
export function createRippleRings(colorHex: number, count = 3) {
  const group = new T.Group();
  const rings: T.Mesh<T.RingGeometry, T.MeshBasicMaterial>[] = [];
  for (let i = 0; i < count; i++) {
    const mat = new T.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0,
      side: T.DoubleSide,
      depthWrite: false,
    });
    const mesh = new T.Mesh(new T.RingGeometry(0.92, 1.0, 64), mat);
    mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);
    rings.push(mesh);
  }
  return {
    group,
    update(phase: number, baseScale = 0.7, spread = 1.4, maxAlpha = 0.45) {
      rings.forEach((ring, i) => {
        const w = (phase + i / count) % 1;
        ring.scale.setScalar(baseScale + w * spread);
        ring.material.opacity = Math.sin(w * Math.PI) * maxAlpha;
      });
    },
  };
}

/** 四芒星粒子 / 光尘场 */
export function createSparkleField(
  tex: T.Texture,
  colorHex: number,
  count: number,
  size = 0.14,
) {
  const group = new T.Group();
  const sprites: T.Sprite[] = [];
  for (let i = 0; i < count; i++) {
    const mat = new T.SpriteMaterial({
      map: tex,
      color: colorHex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    const sp = new T.Sprite(mat);
    sp.scale.setScalar(size * (0.6 + (i % 4) * 0.28));
    group.add(sp);
    sprites.push(sp);
  }
  return { group, sprites };
}
