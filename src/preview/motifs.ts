import * as T from 'three';
const clay = new T.SphereGeometry(1, 24, 16),
  hoop = new T.TorusGeometry(1, 0.1, 12, 64),
  cube = new T.BoxGeometry(1, 1, 1),
  cone = new T.ConeGeometry(1, 1, 16);
const colors = {
  gold: 0xcfac65,
  jade: 0x71c8a5,
  red: 0xaf4243,
  pink: 0xf5b8ae,
  leaf: 0x38765a,
  white: 0xf1e5c6,
  blue: 0x70a7b7,
  wood: 0x77533b,
};
type Pigment = keyof typeof colors;
export function motif(art: string, style: string) {
  const root = new T.Group(),
    moving: T.Object3D[] = [];
  const petals: { mesh: T.Mesh; center: T.Vector3; rest: T.Vector3; size: T.Vector3; delay: number }[] =
    [];
  const fragments: T.Mesh[] = [];
  const materials = new Map<Pigment, T.Material>();
  function part(
    g: T.BufferGeometry,
    c: Pigment,
    x: number,
    y: number,
    z: number,
    w: number,
    h = w,
    d = w,
    parent = root,
  ) {
    let m = materials.get(c);
    if (!m) {
      const color = new T.Color(colors[c]);
      if (style === 'B') color.lerp(new T.Color(c === 'red' ? 0xac3e33 : 0xeee4c9), 0.65);
      if (style === 'C') color.lerp(new T.Color(0x6cdded), 0.55);
      m =
        style === 'B'
          ? new T.MeshToonMaterial({ color })
          : new T.MeshPhysicalMaterial({
              color,
              roughness: style === 'C' ? 0.12 : 0.38,
              metalness: c === 'gold' ? 0.36 : 0.06,
              clearcoat: style === 'C' ? 1 : 0.22,
              transparent: style === 'C',
              opacity: style === 'C' ? 0.83 : 1,
            });
      materials.set(c, m);
    }
    const p = new T.Mesh(g, m);
    p.position.set(x, y, z);
    p.scale.set(w, h, d);
    parent.add(p);
    return p;
  }
  function line(c: Pigment, points: number[][], r = 0.035) {
    const path = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)));
    return part(new T.TubeGeometry(path, 32, r, 8, false), c, 0, 0, 0, 1);
  }
  function flower(x: number, y: number, count: number, c: Pigment, r = 0.4) {
    for (let i = 0; i < count; i++) {
      const a = (i * 2 * Math.PI) / count;
      const petal = part(
        clay,
        c,
        x + Math.sin(a) * r * 0.56,
        y + Math.cos(a) * r * 0.56,
        0.12,
        r * 0.26,
        r * 0.54,
        r * 0.15,
      );
      petal.rotation.z = -a;
      petals.push({
        mesh: petal,
        center: new T.Vector3(x, y, 0),
        rest: petal.position.clone(),
        size: petal.scale.clone(),
        delay: 0.08 + (0.2 * i) / count,
      });
    }
    part(clay, 'gold', x, y, 0.17, r * 0.19);
  }
  if (['梅', '兰', '荷', '菊', '双瓣莲', '四君子'].includes(art)) {
    const n = art === '梅' ? 5 : art === '菊' ? 18 : art === '双瓣莲' ? 14 : 7;
    if (art === '梅' || art === '兰') {
      line('wood', [
        [-0.85, -0.42, 0],
        [-0.38, -0.16, 0],
        [0.18, 0.12, 0],
        [0.77, 0.41, 0],
      ]);
      for (let i = 0; i < 3; i++)
        flower(-0.46 + i * 0.46, -0.09 + i * 0.19, n, art === '梅' ? 'pink' : 'white', 0.28);
    } else if (art === '四君子') {
      for (let i = 0; i < 3; i++)
        flower(
          (i - 1) * 0.56,
          0.1 + 0.15 * (i % 2),
          [5, 7, 16][i],
          ['pink', 'white', 'gold'][i] as Pigment,
          0.31,
        );
      for (let i = 0; i < 4; i++)
        line(
          'leaf',
          [
            [0.6 + i * 0.07, -0.4, 0],
            [0.72 + i * 0.1, 0.18, 0],
            [0.85 + i * 0.1, 0.54, 0],
          ],
          0.018,
        );
    } else {
      flower(0, 0.1, n, art === '双瓣莲' ? 'jade' : art === '菊' ? 'gold' : 'pink', 0.66);
      flower(0, 0.1, 7, 'white', 0.31);
    }
  } else if (art.includes('龙')) {
    const c = art.includes('玉') ? 'jade' : art === '地龙' ? 'wood' : 'gold';
    part(clay, c, 0, 0.16, 0, 0.48, 0.36, 0.29);
    part(clay, c, 0, -0.04, 0.29, 0.36, 0.17, 0.31);
    for (const sign of [-1, 1]) {
      part(clay, 'red', sign * 0.23, 0.21, 0.23, 0.066);
      line(
        c,
        [
          [sign * 0.22, 0.39, 0],
          [sign * 0.4, 0.68, -0.1],
          [sign * 0.35, 0.91, -0.12],
        ],
        0.055,
      );
      line(
        c,
        [
          [sign * 0.28, 0.02, 0.4],
          [sign * 0.65, -0.12, 0.34],
          [sign * 0.8, 0.08, 0.27],
        ],
        0.022,
      );
      part(cone, 'white', sign * 0.19, -0.18, 0.48, 0.055, 0.16, 0.05).rotation.z = Math.PI;
    }
  } else if (art === '山' || art === '楼') {
    if (art === '山') {
      for (let i = 0; i < 7; i++) {
        const h = 0.55 + 0.64 * Math.abs(Math.sin(i * 2));
        part(
          cone,
          i % 2 ? 'jade' : 'leaf',
          (i - 3) * 0.26,
          h / 2 - 0.4,
          -Math.abs(i - 3) * 0.07,
          0.45,
          h,
          0.39,
        );
      }
      line('blue', [
        [-0.9, -0.36, 0.2],
        [-0.35, -0.37, 0.48],
        [0.23, -0.36, 0.34],
        [0.8, -0.37, 0.64],
      ]);
    } else
      for (let i = 0; i < 3; i++) {
        const y = i * 0.38;
        part(cube, 'red', 0, y, 0, 0.96 - i * 0.18, 0.35, 0.54 - i * 0.08);
        part(cone, 'white', 0, y + 0.23, 0, 0.88 - i * 0.13, 0.32, 0.68 - i * 0.1).rotation.y =
          Math.PI / 4;
      }
  } else if (art === '鸡') {
    part(clay, 'white', 0, 0, 0, 0.42, 0.34, 0.24);
    part(clay, 'gold', 0.29, 0.32, 0, 0.19);
    part(cone, 'gold', 0.51, 0.31, 0, 0.09, 0.22, 0.09).rotation.z = -Math.PI / 2;
    for (let i = 0; i < 3; i++) part(clay, 'red', 0.19 + i * 0.075, 0.5, 0, 0.064, 0.09, 0.05);
    part(clay, 'wood', 0.36, 0.34, 0.15, 0.03);
    for (let i = 0; i < 5; i++)
      part(
        clay,
        i % 2 ? 'jade' : 'leaf',
        -0.4 - i * 0.056,
        0.19 + i * 0.055,
        -0.11 + i * 0.054,
        0.095,
        0.45,
        0.065,
      ).rotation.z = 0.64 + i * 0.12;
    for (const v of [-1, 1]) {
      const wing = part(clay, 'gold', 0, 0.07, v * 0.22, 0.32, 0.13, 0.16);
      moving.push(wing);
      part(cube, 'gold', v * 0.16, -0.34, 0, 0.042, 0.19, 0.05);
    }
  } else if (art.includes('铃')) {
    const profile = [
      new T.Vector2(0.39, 0),
      new T.Vector2(0.29, 0.1),
      new T.Vector2(0.23, 0.34),
      new T.Vector2(0.09, 0.46),
      new T.Vector2(0, 0.47),
    ];
    const segments = art === '碎铃' ? 8 : 1;
    for (let i = 0; i < segments; i++)
      fragments.push(
        part(
          new T.LatheGeometry(profile, 40, (i * 2 * Math.PI) / segments, (2 * Math.PI) / segments),
          'jade',
          0,
          -0.13,
          0,
          1,
        ),
      );
    part(clay, 'gold', 0, -0.21, 0, 0.1);
    part(hoop, 'gold', 0, 0.39, 0, 0.11);
    line(
      'red',
      [
        [0, 0.46, 0],
        [0, 0.68, 0],
        [0.12, 0.84, 0],
      ],
      0.025,
    );
  } else if (art.includes('钱结')) {
    const coin = new T.Shape();
    coin.absarc(0, 0, 0.34, 0, Math.PI * 2, false);
    const hole = new T.Path();
    hole.moveTo(-0.09, -0.09);
    hole.lineTo(-0.09, 0.09);
    hole.lineTo(0.09, 0.09);
    hole.lineTo(0.09, -0.09);
    hole.closePath();
    coin.holes.push(hole);
    const die = new T.ExtrudeGeometry(coin, {
      depth: 0.065,
      bevelEnabled: true,
      bevelSize: 0.012,
      bevelThickness: 0.008,
    });
    for (const sign of [-1, 1]) {
      part(die, art === '钱结' ? 'gold' : 'jade', sign * 0.27, 0.15, sign * 0.04, 1);
      part(hoop, 'gold', sign * 0.27, 0.15, sign * 0.04 + 0.07, 0.3, 0.3, 0.22);
      line(
        'red',
        [
          [sign * 0.23, -0.12, 0],
          [sign * 0.27, -0.32, 0.05],
          [sign * 0.32, -0.53, 0.06],
        ],
        0.02,
      );
    }
    line(
      'red',
      [
        [-0.5, 0.13, 0.08],
        [0, -0.16, 0.12],
        [0.38, 0.11, 0.09],
        [0, 0.34, 0.1],
        [-0.38, 0.1, 0.12],
        [0, -0.18, 0.1],
        [0, -0.68, 0.08],
      ],
      0.048,
    );
  } else if (art.includes('钩')) {
    line(
      art === '钩' ? 'white' : 'jade',
      [
        [0.45, 0.45, 0],
        [0.48, 0.08, 0],
        [0.28, -0.21, 0],
        [-0.15, -0.26, 0],
        [-0.39, -0.07, 0],
        [-0.43, 0.05, 0],
      ],
      0.085,
    );
    line(
      'gold',
      [
        [0.44, 0.46, 0],
        [0.48, 0.8, 0],
      ],
      0.022,
    );
  } else if (art === '月') {
    part(clay, 'white', 0, 0.17, 0, 0.52, 0.52, 0.14);
    part(hoop, 'blue', 0, -0.39, 0.1, 0.66, 0.24, 0.5).rotation.x = 1.1;
  } else {
    part(hoop, art === '素' ? 'white' : 'jade', 0, 0.12, 0, 0.53);
    part(clay, 'gold', 0, -0.46, 0, 0.1, 0.15, 0.09);
  }
  return {
    root,
    update(t: number) {
      for (const petal of petals) {
        const open = T.MathUtils.smoothstep(t, petal.delay, petal.delay + 0.4);
        petal.mesh.position.lerpVectors(petal.center, petal.rest, open);
        petal.mesh.scale.copy(petal.size).multiplyScalar(open);
        petal.mesh.rotation.x = (1 - open) * 1.1;
      }
      if (art === '碎铃') {
        const spread = Math.sin(Math.PI * T.MathUtils.smoothstep(t, 0.12, 0.84));
        fragments.forEach((p, i) => {
          const a = ((i + 0.5) * Math.PI) / 4;
          p.position.set(
            Math.sin(a) * spread * 0.5,
            -0.13 + spread * Math.cos(a) * 0.25,
            Math.cos(a) * spread * 0.5,
          );
          p.rotation.z = spread * 0.45 * Math.sin(a);
        });
      }
      const reveal = T.MathUtils.smoothstep(t, 0, 0.3);
      root.scale.setScalar(reveal * (1 - 0.14 * T.MathUtils.smoothstep(t, 0.85, 1)));
      root.rotateZ(Math.sin(t * Math.PI * 4) * (1 - t) * (art.includes('铃') ? 0.28 : 0.04));
      for (const [i, p] of moving.entries()) p.rotation.x = (i ? 1 : -1) * Math.sin(t * 24) * 0.7;
    },
    dispose() {
      for (const m of materials.values()) m.dispose();
      root.traverse((o) => {
        if (o instanceof T.Mesh && ![clay, hoop, cube, cone].includes(o.geometry)) o.geometry.dispose();
      });
    },
  };
}
