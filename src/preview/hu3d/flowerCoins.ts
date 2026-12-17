import * as T from 'three';
import { Carving, finish, group, tau, type Palette } from './carving';

type Enamel = 'sakura' | 'rose' | 'turquoise';

function square(radius: number) {
  const shape = new T.Shape();
  shape.moveTo(-radius, -radius);
  shape.lineTo(-radius, radius);
  shape.lineTo(radius, radius);
  shape.lineTo(radius, -radius);
  shape.closePath();
  return shape;
}

// 方穿留给红绸。正反两面的金边和花钿共用几何体，翻转时也能看到完整纹饰。
function casting(p: Palette, color: Enamel) {
  const body = new T.Group();
  const face = new T.Shape();
  face.absarc(0, 0, 0.98, 0, tau, false);
  face.holes.push(square(0.31));
  const disc = new T.ExtrudeGeometry(face, {
    depth: 0.105,
    bevelThickness: 0.035,
    bevelSize: 0.032,
    bevelSegments: 3,
    curveSegments: 40,
  });
  const enamel = color === 'turquoise'
    ? finish(0x02112e, 0x035365, 0x7cefe6)
    : finish(0x360623, color === 'sakura' ? 0xac102d : 0x8b1141, 0xffb18b);
  body.add(new T.Mesh(disc.translate(0, 0, -0.0525), enamel));
  const rim = new Carving();
  rim.ring(p.gold, 1, 0.026);
  rim.mount(body);

  const front = group(body, 0, 0, 0.088);
  rim.ring(p.gold, 0.978, 0.049);
  rim.ring(p.ivory, 0.898, 0.013);
  const collar = square(0.326);
  collar.holes.push(square(0.289));
  front.add(new T.Mesh(new T.ExtrudeGeometry(collar, {
    depth: 0.035,
    bevelThickness: 0.014,
    bevelSize: 0.016,
    bevelSegments: 3,
  }), p.gold));
  rim.mount(front);
  return { body, front };
}

// 樱瓣外缘开缺口，纺轮的玉叶则向相反方向弯曲。隆起的中脊随钱面翻转接光。
function petal(sakura: boolean, direction: number) {
  const geo = new T.PlaneGeometry(1, 1, 16, 16);
  const { position, uv } = geo.attributes;
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i) * 2 - 1;
    const v = uv.getY(i);
    const arch = Math.sin(Math.PI * v);
    const width = sakura ? 0.305 * Math.pow(arch, 0.54) : 0.169 * Math.pow(arch, 0.82);
    const x = u * (width + 0.002);
    const notch = sakura ? 0.117 * v ** 3 * Math.exp(-15 * Math.abs(x)) : 0;
    const y = (sakura ? 0.429 : 0.476) + (sakura ? 0.479 : 0.404) * v - notch;
    const bend = sakura ? 0 : direction * 0.45 * (v - 0.5);
    const z = 0.012 + 0.079 * arch * (1 - u * u);
    position.setXYZ(
      i,
      x * Math.cos(bend) - y * Math.sin(bend),
      x * Math.sin(bend) + y * Math.cos(bend),
      z,
    );
  }
  geo.computeVertexNormals();
  return geo;
}

export function flowerCoin(p: Palette, color: Enamel) {
  const { body, front } = casting(p, color);
  const sakura = color === 'sakura';
  const count = sakura ? 5 : 8;
  const direction = color === 'rose' ? -1 : 1;
  const [shadow, mid, tip] = {
    sakura: [0xb11d36, 0xff7580, 0xfff4d6],
    rose: [0x760b36, 0xff395d, 0xffd8b5],
    turquoise: [0x004555, 0x12d6bf, 0xd8fff7],
  }[color];
  const glaze = finish(shadow, mid, tip, 0.8, `
    float u=abs(vUv.x*2.-1.), v=vUv.y;
    float gold=smoothstep(.74,.96,u);
    float vein=(1.-smoothstep(.02,.10,u))*(1.-smoothstep(.21,.68,v));
    c=mix(c,light,smoothstep(.34,1.,v)*.92);
    c=mix(c,vec3(1.,.61,.18),max(gold,vein));
  `);
  const relief = new Carving();
  const leaf = petal(sakura, direction);
  for (let i = 0; i < count; i++) {
    const a = i * tau / count;
    relief.add(glaze, leaf.clone().rotateZ(a));
    const gap = a + Math.PI / count;
    const x = -Math.sin(gap), y = Math.cos(gap);
    if (sakura) {
      relief.oval(p.gold, [x * 0.72, y * 0.72, 0.027], [0.048, 0.106, 0.038], gap);
    } else {
      const stud = new T.OctahedronGeometry(0.066)
        .scale(0.86, 1.56, 0.64)
        .translate(0, 0.775, 0.032)
        .rotateZ(gap + direction * 0.11);
      relief.add(p.gold, stud);
    }
  }
  leaf.dispose();
  relief.mount(front);
  const back = front.clone();
  back.rotation.y = Math.PI;
  back.position.z = -front.position.z;
  body.add(back);
  return body;
}
