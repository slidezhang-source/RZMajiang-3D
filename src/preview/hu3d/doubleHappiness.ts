import * as T from 'three';
import { finish, group, smooth, type Palette } from './carving';
import { flowerPin, luckyBell, pairMagic } from './pairMagic';
import { flowerCoin } from './flowerCoins';
import { tassel } from './ornaments';

const { sin, cos, PI } = Math;

// 每条带子穿过一枚方孔钱，再绕出左右耳、上耳和中心菱格。
// 两路的交点交替走上下层，前端沿结路推进，末端随收紧动作摆动。
function ribbon(root: T.Group, side: number, silk: T.ShaderMaterial, bell: T.Group) {
  const path = [
    [2.77, 0.49, -0.24],
    [2.26, 0.55, -0.31],
    [1.89, 0.06, -0.38],
    [1.51, -0.33, -0.31],
    [0.94, -0.47, -0.29],
    [0.94, -0.47, 0.24],
    [0.72, 0.02, 0.28],
    [0.25, 0.45, 0.27],
    [0, 0.72, 0.29 + side * 0.13],
    [-0.48, 1.2, 0.31],
    [-0.99, 1.38, 0.32],
    [-1.31, 1.16, 0.36],
    [-1.18, 0.84, 0.34],
    [-0.81, 0.8, 0.32],
    [-0.38, 1.17, 0.26],
    [0, 1.56, 0.29 - side * 0.13],
    [0.29, 1.92, 0.31],
    [0.23, 2.23, 0.31],
    [0, 2.32, 0.29 + side * 0.13],
    [-0.19, 2.08, 0.31],
    [-0.16, 1.8, 0.39],
    [0.39, 1.15, 0.47],
    [0.78, 0.74, 0.44],
    [0.81, 0.49, 0.44],
    [0.57, 0.39, 0.47],
    [0.2, 0.78, 0.52],
    [0, 1.04, 0.52 - side * 0.12],
  ].map(([x, y, z]) => new T.Vector3(x * side, y, z));
  const curve = new T.CatmullRomCurve3(path);
  const segments = 224,
    across = 8;
  const knots = curve.getSpacedPoints(segments);
  const geometry = new T.PlaneGeometry(1, 1, across, segments);
  const pos = geometry.attributes.position as T.BufferAttribute;
  pos.setUsage(T.DynamicDrawUsage);
  const strip = new T.Mesh(geometry, silk);
  strip.frustumCulled = false;
  root.add(strip);
  const samples = knots.map(() => new T.Vector3());
  const tangent = new T.Vector3(),
    width = new T.Vector3(),
    normal = new T.Vector3();
  const forward = new T.Vector3(0, 0, 1);
  const tip = new T.Mesh(
    new T.SphereGeometry(0.092, 12, 8),
    new T.MeshBasicMaterial({ color: 0xffda68 }),
  );
  root.add(tip);
  return (t: number) => {
    const feed = smooth(t, 0.18, 0.44);
    const weave = smooth(t, 0.34, 0.69);
    const end = Math.min(segments, Math.floor(segments * (0.24 * feed + 0.76 * weave)));
    strip.visible = end > 0;
    tip.visible = end > 0 && end < segments;
    const wind = smooth(t, 0.53, 0.7);
    const gust = 0.3 + 0.15 * sin(23 * t);
    for (let i = 0; i <= end; i++) {
      const point = samples[i].copy(knots[i]);
      const tail = 1 - smooth(i / segments, 0, 0.188);
      point.x += side * (1 - feed) * 1.45;
      // 从钱孔向自由端传播的风浪，孔内和结心不受风力影响。
      const wave = 33 * t + i * 0.146 + side * 0.82;
      point.x += tail * wind * (0.12 * sin(wave) + 0.12 * sin(19 * t));
      point.y +=
        tail *
        ((1 - wind) * 0.41 * sin(17 * t + i * 0.096) +
          wind * (gust * sin(wave) + 0.14 * sin(17 * t + i * 0.21)));
      point.z += tail * (0.28 * sin(14 * t + i * 0.06) + wind * 0.22 * cos(wave));
    }
    tip.position.copy(samples[end]);
    bell.position.copy(samples[0]);
    bell.rotation.z = side * 0.17 + 0.38 * sin(t * 18 + side);
    bell.scale.setScalar(1.04 * smooth(t, 0.29, 0.46));
    for (let i = 0; i <= end; i++) {
      tangent.subVectors(samples[Math.min(end, i + 1)], samples[Math.max(0, i - 1)]).normalize();
      width.crossVectors(forward, tangent).normalize();
      const u = i / segments;
      width.applyAxisAngle(
        tangent,
        0.64 * sin(23 * u + 7 * t) * (1 - smooth(u, 0, 0.26)) + 0.14 * sin(u * 33),
      );
      normal.crossVectors(tangent, width);
      const size = (0.092 + 0.042 * (1 - smooth(u, 0.01, 0.17))) * smooth(i, 0, 5);
      for (let j = 0; j <= across; j++) {
        const v = (2 * j) / across - 1;
        const w = size * v,
          bulge = 0.04 * (1 - v * v);
        const a = samples[i];
        pos.setXYZ(
          i * (across + 1) + j,
          a.x + width.x * w + normal.x * bulge,
          a.y + width.y * w + normal.y * bulge,
          a.z + width.z * w + normal.z * bulge,
        );
      }
    }
    // 让未展开的截面与带头重合，倒放时法线也只取当前已织出的部分。
    for (let i = end + 1; i <= segments; i++) {
      for (let j = 0; j <= across; j++)
        pos.copyAt(i * (across + 1) + j, pos, end * (across + 1) + j);
    }
    geometry.setDrawRange(0, end * across * 6);
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}

export function doubleHappiness(root: T.Group, p: Palette) {
  const art = group(root);
  const magic = pairMagic(art, false);
  const metal = flowerCoin(p, 'sakura');
  const silk = finish(
    0x650216,
    0xed0c24,
    0xff8e61,
    0.8,
    `
    float d=abs(vUv.x-.5);
    float thread=smoothstep(.386,.404,d)*(1.-smoothstep(.436,.455,d));
    c*=.92+.08*cos(vUv.x*180.);
    c=mix(c,vec3(1.,.56,.113),thread);
  `,
  );
  const coins = [-1, 1].map((side) => {
    const disc = metal.clone();
    art.add(disc);
    const fringe = tassel(art, p, 0.94 * side, -1.31, 0, false);
    return { disc, fringe, side, stitch: ribbon(art, side, silk, luckyBell(art, p)) };
  });
  const jewel = flowerPin(art, p, 1.04, 0.68);
  return (t: number) => {
    const enter = smooth(t, 0.01, 0.185),
      exit = 1 - smooth(t, 0.917, 1);
    const knot = smooth(t, 0.605, 0.71);
    magic(t, smooth(t, 0, 0.14) * exit);
    art.rotation.set(0.065 * sin(9 * t), 0.08 * cos(8 * t), 0.028 * sin(t * 11));
    art.scale.setScalar(0.79 * exit * (1 + 0.045 * sin(PI * knot)));
    jewel.scale.setScalar(knot + 0.26 * sin(PI * knot));
    jewel.rotation.z = (1 - knot) * PI;
    for (const { disc, fringe, side, stitch } of coins) {
      disc.position.set(side * (0.94 + 0.41 * (1 - enter)), -0.47 + 0.53 * (1 - enter), 0);
      disc.rotation.set(
        0.07 * sin(t * 11),
        side * (1.68 * (1 - enter) + 0.08),
        0.13 * side * (1 - enter),
      );
      disc.scale.setScalar(0.84 * enter);
      fringe.scale.setScalar(0.72 * smooth(t, 0.54, 0.765));
      fringe.rotation.z = side * (0.22 * sin(t * 17) + 0.28) * (1 - 0.74 * knot);
      fringe.rotation.z += knot * (0.24 * sin(22 * t + side * 0.47) + 0.09 * sin(37 * t));
      fringe.rotation.x = knot * 0.19 * cos(21 * t + side);
      stitch(t);
    }
  };
}
