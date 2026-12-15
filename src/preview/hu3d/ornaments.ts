import * as T from 'three';
import type { Card } from '@engine/types/card';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { Carving, group, smooth, tau, type Palette } from './carving';

const sides = [-1, 1];

// The same cloud scroll appears on the moon, palace eaves and river banks.
export function cloud(parent: T.Group, p: Palette, x: number, y: number, z: number, size: number) {
  const node = group(parent, x, y, z);
  node.scale.set(size, Math.abs(size), Math.abs(size));
  const c = new Carving();
  c.line(
    p.gold,
    [
      [-1.8, -0.13, 0, 0],
      [-0.63, -0.11, 0, 0.048],
      [-0.32, 0.08, 0, 0.075],
      [0.03, 0.23, 0, 0.11],
      [0.34, 0.04, 0, 0.086],
      [0.26, -0.13, 0, 0.055],
      [0.05, -0.06, 0, 0],
    ],
    0.52,
  );
  c.line(p.ivory, [
    [-0.92, -0.08, 0, 0],
    [-0.54, 0.13, 0, 0.044],
    [-0.31, 0.14, 0, 0.035],
    [0.04, 0.39, 0, 0.054],
    [0.32, 0.29, 0, 0.045],
    [0.47, 0.16, 0, 0.04],
    [0.74, 0.13, 0, 0.054],
    [0.74, -0.09, 0, 0.032],
    [0.58, -0.06, 0, 0],
  ]);
  c.line(p.gold, [
    [-0.84, -0.29, 0, 0],
    [-0.14, -0.25, 0, 0.041],
    [0.56, -0.25, 0, 0.055],
    [1.67, -0.25, 0, 0],
  ]);
  c.mount(node);
  return node;
}

export function tassel(parent: T.Group, p: Palette, x: number, y: number, z: number, jade: boolean) {
  const pivot = group(parent, x, y, z);
  const c = new Carving();
  const silk = jade ? p.jade : p.ruby;
  c.ring(p.gold, 0.11, 0.035);
  c.oval(silk, [0, -0.25, 0], [0.15, 0.19, 0.15]);
  c.oval(p.gold, [0, -0.42, 0], [0.16, 0.065, 0.16]);
  for (let i = -4; i <= 4; i++) {
    const u = i / 4;
    c.line(i % 3 === 0 ? p.gold : silk, [
      [0.08 * u, -0.44, 0, 0.036],
      [0.16 * u, -0.81, 0.06 * (1 - u * u), 0.047],
      [0.21 * u, -1.22 + 0.14 * Math.abs(u), 0.06, 0],
    ]);
  }
  c.mount(pivot);
  return pivot;
}

// Twin perforated coins. The center hole, rim and bosses turn as one casting.
export function coin(p: Palette, jade: boolean) {
  const coin = new T.Group();
  const face = new T.Shape();
  face.absarc(0, 0, 1, 0, tau, false);
  const hole = new T.Path();
  hole.moveTo(-0.31, -0.31);
  hole.lineTo(-0.31, 0.31);
  hole.lineTo(0.31, 0.31);
  hole.lineTo(0.31, -0.31);
  hole.closePath();
  face.holes.push(hole);
  const disc = new T.ExtrudeGeometry(face, {
    depth: 0.14,
    bevelThickness: 0.045,
    bevelSize: 0.046,
    bevelSegments: 3,
    curveSegments: 36,
  });
  coin.add(new T.Mesh(disc.translate(0, 0, -0.07), jade ? p.deepJade : p.bronze));
  const c = new Carving();
  c.ring(p.gold, 1, 0.07, 0, 0, 0.11);
  c.ring(p.ivory, 0.872, 0.021, 0, 0, 0.127);
  for (let i = 0; i < 4; i++) {
    const panel = group(coin, 0, 0, 0.13);
    panel.rotation.z = (tau * i) / 4;
    c.line(p.gold, [
      [-0.31, 0.31, 0, 0.048],
      [0, 0.31, 0, 0.048],
      [0.31, 0.31, 0, 0.048],
    ]);
    c.line(jade ? p.jade : p.gold, [
      [-0.4, 0.46, 0, 0],
      [-0.19, 0.6, 0, 0.074],
      [0, 0.74, 0, 0.078],
      [0.19, 0.6, 0, 0.074],
      [0.4, 0.46, 0, 0],
    ]);
    c.oval(jade ? p.celadon : p.fire, [0, 0.516, 0.03], [0.084, 0.084, 0.072]);
    c.oval(p.gold, [0.469, 0.469, 0], [0.076, 0.154, 0.066], -0.785);
    c.mount(panel);
  }
  for (let i = 0; i < 32; i++) {
    const a = (tau * i) / 32;
    c.oval(p.ivory, [0.94 * Math.cos(a), 0.94 * Math.sin(a), 0.144], [0.028, 0.028, 0.025]);
  }
  c.mount(coin);
  return coin;
}

export function doubleCoins(root: T.Group, p: Palette, jade: boolean) {
  const template = coin(p, jade);
  const knot = group(root, 0, 1.43, -0.17);
  const c = new Carving();
  const silk = jade ? p.jade : p.ruby;
  for (let i = 0; i < 4; i++) {
    const loop = group(knot);
    loop.rotation.z = (i * tau) / 4;
    c.line(silk, [
      [-0.26, 0, 0.08, 0.103],
      [-0.33, 0.56, 0, 0.102],
      [0, 0.89, 0, 0.11],
      [0.33, 0.56, 0, 0.102],
      [0.26, 0, -0.08, 0.103],
    ]);
    c.line(p.ivory, [
      [-0.39, 0.16, 0.08, 0],
      [-0.464, 0.58, 0.05, 0.025],
      [0, 1.02, 0, 0.031],
      [0.464, 0.58, 0.05, 0.025],
      [0.39, 0.16, 0.08, 0],
    ]);
    c.mount(loop);
  }
  c.oval(p.gold, [0, 0, 0.19], [0.36, 0.36, 0.16]);
  c.oval(jade ? p.celadon : p.ruby, [0, 0, 0.35], [0.24, 0.24, 0.12]);
  c.mount(knot);
  if (jade) {
    const garland = group(knot, 0, -1.33, -0.44);
    for (const sign of sides) {
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const x = sign * (0.07 + 2.48 * t),
          y = 1.06 - 2.74 * Math.sin(Math.PI * t);
        const r = i % 4 === 0 ? 0.101 : 0.047;
        c.oval(i % 4 === 0 ? p.gold : p.celadon, [x, y, 0], [r, r, r]);
      }
    }
    c.mount(garland);
  }
  const coins = sides.map((sign) => {
    const node = group(root);
    const disc = template.clone();
    node.add(disc);
    const drop = tassel(node, p, 0, -1.04, 0, jade);
    const bow = group(node, 0, 0, -0.28);
    c.line(silk, [
      [0, 0.9, 0, 0.089],
      [-sign * 0.36, 1.33, 0, 0.087],
      [-sign * 0.93, 1.41, -0.48, 0.09],
    ]);
    c.line(silk, [
      [0, 0.87, 0, 0.083],
      [sign * 0.61, 1.47, 0, 0.105],
      [sign * 1.25, 1.32, 0, 0.08],
      [sign * 1.46, 0.9, 0, 0.074],
      [sign * 1.95, 1.13, 0, 0],
    ]);
    c.line(p.ivory, [
      [sign * 0.03, 1, 0, 0],
      [sign * 0.61, 1.61, 0, 0.028],
      [sign * 1.28, 1.45, 0, 0.03],
      [sign * 1.72, 1.18, 0, 0],
    ]);
    c.mount(bow);
    return { sign, node, disc, drop, bow };
  });
  return {
    update(t: number) {
      const enter = smooth(t, 0.035, 0.33);
      const strike = Math.sin(Math.PI * smooth(t, 0.27, 0.47));
      knot.scale.setScalar(0.14 + 0.86 * smooth(t, 0.09, 0.35));
      knot.rotation.z = (1 - enter) * Math.PI;
      for (const { sign, node, disc, drop, bow } of coins) {
        node.position.set(
          sign * (1.02 + (1 - enter) * 1.44 - 0.17 * strike),
          0.02 + 0.42 * (1 - enter) + 0.09 * Math.cos(t * 10),
          sign * 0.19,
        );
        disc.rotation.set(
          0.14 * Math.cos(t * 13),
          sign * (3.4 * (1 - enter) + 0.19 + 0.11 * Math.sin(t * 9)),
          sign * (0.21 - 0.22 * strike),
        );
        drop.rotation.z = sign * (0.12 + 0.7 * Math.cos(t * 19) * Math.exp(-t * 2));
        bow.rotation.z = sign * 0.09 * Math.sin(t * 12);
      }
    },
  };
}

export function moonCharm(root: T.Group, p: Palette, tiles: RoundedTileFactory, jade: boolean) {
  const moon = group(root, -0.13, 0.06);
  const c = new Carving();
  const metal = jade ? p.jade : p.ivory;
  // Sweep a blade along the crescent, then draw parallel inlaid seams.
  for (const offset of [0, 1, -1]) {
    const arc = Array.from({ length: 29 }, (_, i): [number, number, number, number] => {
      const u = i / 28,
        a = 1.09 + u * 4.22;
      const w = 0.56 * Math.sin(u * Math.PI) ** 1.25;
      const r = 2.15 + offset * w * 0.84;
      return [
        r * Math.cos(a),
        r * Math.sin(a),
        offset === 0 ? 0 : w * 0.37,
        offset === 0 ? w : 0.031 * Math.sin(u * Math.PI) ** 0.35,
      ];
    });
    c.line(offset === 0 ? metal : jade ? p.ivory : p.gold, arc, 0.61);
  }
  for (let i = 0; i < 11; i++) {
    const a = 2.02 + i * 0.23;
    const r = 2.16;
    c.oval(
      i % 2 ? p.gold : jade ? p.celadon : p.bronze,
      [r * Math.cos(a), r * Math.sin(a), 0.362],
      [0.055, i % 2 ? 0.062 : 0.13, 0.05],
      a,
    );
  }
  if (jade) {
    // Gilded osmanthus and pointed leaves emerge along the crescent.
    for (const [x, y, r] of [
      [-2.01, 0.63, 0.26],
      [-1.62, 1.22, 0.16],
      [-2.23, 0.19, 0.123],
      [-1.62, -1.42, 0.2],
      [-2.08, -0.93, 0.143],
    ]) {
      for (let i = 0; i < 5; i++) {
        const a = (tau * i) / 5;
        c.oval(
          p.ivory,
          [x - Math.sin(a) * r * 0.64, y + Math.cos(a) * r * 0.64, 0.426],
          [0.38 * r, 0.58 * r, 0.068],
          a,
        );
      }
      c.oval(p.gold, [x, y, 0.51], [r * 0.33, r * 0.33, 0.069]);
    }
    for (const s of sides) {
      c.line(p.deepJade, [
        [-1.93, 0.67 * s, 0.43, 0],
        [-2.38, 0.88 * s, 0.42, 0.134],
        [-2.7, 1.29 * s, 0.28, 0],
      ]);
      c.line(p.ivory, [
        [-1.93, 0.67 * s, 0.545, 0],
        [-2.39, 0.91 * s, 0.565, 0.023],
        [-2.7, 1.29 * s, 0.28, 0],
      ]);
    }
  }
  c.ring(p.gold, 0.14, 0.045, 0.99, 1.87, 0);
  c.mount(moon);
  const chain = group(moon, 0.99, 1.87, 0.1);
  c.line(p.gold, [
    [0, 0, 0, 0.032],
    [0, -1.09, 0, 0.032],
  ]);
  c.oval(jade ? p.jade : p.ruby, [0, -0.47, 0], [0.129, 0.16, 0.12]);
  c.ring(p.gold, 0.118, 0.04, 0, -0.83, 0);
  c.mount(chain);
  const face = new T.MeshBasicMaterial({ toneMapped: false });
  // Own the mesh and shaders, borrow only the winning face's cached texture.
  const geometry = tiles.geometry.clone();
  geometry.groups[1].materialIndex = 1;
  geometry.groups[2].materialIndex = 2;
  const tile = new T.Mesh(geometry, [p.ivory, face, p.deepJade]);
  tile.scale.setScalar(2.91);
  tile.position.y = -1.94;
  chain.add(tile);
  const drop = tassel(chain, p, 0, -2.91, 0, jade);
  drop.scale.setScalar(0.74);
  const wisps = [
    cloud(root, p, -1.46, -1.56, 0.63, 0.77),
    cloud(root, p, 1.72, 0.98, -0.43, -0.74),
  ];
  const stars = group(root, 0, 0, -0.21);
  for (const [x, y, r] of [
    [-0.42, 1.21, 0.32],
    [-0.92, 0.59, 0.157],
    [1.84, 1.52, 0.2],
    [-0.84, 2.18, 0.13],
    [1.83, -1.22, 0.2],
  ]) {
    c.line(p.fire, [
      [x, y - r, 0, 0],
      [x, y, 0, r * 0.23],
      [x, y + r, 0, 0],
    ]);
    c.line(p.ivory, [
      [x - r * 0.8, y, 0, 0],
      [x, y, 0, r * 0.22],
      [x + r * 0.8, y, 0, 0],
    ]);
  }
  c.mount(stars);
  return {
    update(t: number, card: Card) {
      face.map = (tiles.getMaterials(card)[4] as T.MeshLambertMaterial).map;
      const enter = smooth(t, 0.025, 0.32);
      moon.rotation.z = -1.2 * (1 - enter) + 0.042 * Math.sin(t * 10);
      chain.rotation.z = -moon.rotation.z + 0.64 * Math.sin(t * 17) * Math.exp(-t * 3.1);
      chain.scale.setScalar(smooth(t, 0.06, 0.29));
      tile.rotation.y = (1 - enter) * Math.PI + 0.22 * Math.cos(12 * t);
      drop.rotation.z = 0.25 * Math.sin(16 * t);
      stars.scale.setScalar(enter * (1 + 0.035 * Math.cos(t * 13)));
      wisps.forEach(
        (w, i) =>
          (w.position.x = (i ? 1 : -1) * (1.75 + 1.3 * (1 - enter) + 0.22 * Math.sin(t * 7))),
      );
    },
  };
}

// 将墨色和棉絮纹锁在玉料自身坐标内，转动时只有柔光沿弧面移动。
export function whiteJadeBi(root: T.Group) {
  const stone = new T.ShaderMaterial({
    vertexShader: `
      varying vec3 stonePos, viewNormal;
      void main() {
        stonePos = position;
        viewNormal = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec3 stonePos, viewNormal;
      float hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p) {
        vec2 cell = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(cell), hash(cell+vec2(1.,0.)), f.x),
                   mix(hash(cell+vec2(0.,1.)), hash(cell+1.), f.x), f.y);
      }
      float cloud(vec2 p) {
        mat2 turn = mat2(1.6,1.2,-1.2,1.6);
        float v = 0.;
        float w = .53;
        for (int i=0;i<4;i++) {
          v += w * noise(p);
          p = turn*p + vec2(5.8,2.3);
          w *= .5;
        }
        return v;
      }
      void main() {
        vec3 n = normalize(viewNormal);
        vec2 p = stonePos.xy + stonePos.z * vec2(.18,.36);
        float warp = cloud(p*1.6);
        float silk = cloud(p*vec2(3.,7.) + warp*3.5);
        vec2 swirls = p + vec2(.47*(silk-.5),.88*(warp-.45));
        float basin = length((swirls + vec2(1.21,.98))*vec2(.86,1.15));
        float mist = length((swirls - vec2(.46,1.8))*vec2(.67,1.47));
        float stain = exp(-basin*basin*1.13) + .57*exp(-mist*mist*1.64);
        float ink = smoothstep(.1,1.,stain*(.39+.89*silk)+.38*(warp-.45));
        vec3 milk = mix(vec3(.63,.78,.72),vec3(1.,.975,.865),.36+silk*.56);
        vec3 jade = mix(milk,vec3(.17,.44,.33),smoothstep(.0,.65,ink));
        jade = mix(jade,vec3(.006,.068,.048),smoothstep(.39,.98,ink));
        float soft = dot(n,normalize(vec3(-.54,.71,.55)));
        float rim = pow(1.-abs(n.z),2.);
        vec3 c = jade * (.61+.36*soft+.12*warp);
        c += vec3(.15,.22,.19)*rim*(1.-.65*ink);
        c += vec3(.95,1.,.92) * (.18*pow(max(0.,dot(n,normalize(vec3(-.35,.52,.8)))),9.)
             + .32*pow(max(0.,dot(n,normalize(vec3(.54,.48,.68)))),46.));
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  // 圆润的内外倒角和两道浅刻弦纹均由同一圈白玉车出。
  const profile = [
    [0.94, 0],
    [0.96, -0.16],
    [1.09, -0.27],
    [1.5, -0.32],
    [2.06, -0.28],
    [2.26, -0.18],
    [2.31, 0],
    [2.26, 0.18],
    [2.15, 0.245],
    [2.07, 0.266],
    [2.035, 0.247],
    [2, 0.282],
    [1.79, 0.318],
    [1.44, 0.322],
    [1.24, 0.3],
    [1.2, 0.269],
    [1.16, 0.282],
    [1.04, 0.239],
    [0.96, 0.155],
    [0.94, 0],
  ].map(([r, z]) => new T.Vector2(r, z));
  const curve = new T.SplineCurve(profile);
  const bi = new T.Mesh(new T.LatheGeometry(curve.getPoints(96), 128).rotateX(Math.PI / 2), stone);
  root.add(bi);
  return {
    update(t: number) {
      bi.rotation.set(
        0.22 * Math.sin(8 * t),
        1.46 * (1 - smooth(t, 0, 0.34)) + 0.26 * Math.cos(t * 7),
        t * 0.68,
      );
    },
  };
}

// Both wins use the same carved bell. Only 杀报胡 animates the individual
// pivots, carrying the inlay and rim along with their section of the shell.
export function bell(root: T.Group, p: Palette, transfer: boolean) {
  const origin = transfer ? new T.Vector3(0, 0, 1) : undefined;
  const hanger = group(root, 0, 2.03);
  const pieces: { pivot: T.Group; center: T.Vector3; sign: number; lift: number }[] = [];
  function piece(x: number, y: number, sign: number, lift: number) {
    const pivot = group(hanger, x, y);
    pieces.push({ pivot, center: pivot.position.clone(), sign, lift });
    return group(pivot, -x, -y);
  }
  const c = new Carving();
  c.ring(p.gold, 0.34, 0.095, 0, 0.07);
  c.line(p.ruby, [
    [0, 0.92, 0, 0.068],
    [0, 0.44, 0, 0.068],
    [0, 0.25, 0.14, 0.088],
  ]);
  for (const s of sides) {
    c.line(p.ruby, [
      [0, 0.44, 0.18, 0.08],
      [s * 0.51, 0.68, 0.16, 0.115],
      [s * 0.83, 0.4, 0.13, 0.092],
      [s * 0.63, 0.23, 0.14, 0.09],
      [0, 0.44, 0.15, 0.07],
    ]);
  }
  c.mount(piece(0, 0.29, 0, 0.83));
  const profile = [
    [0.08, -0.19, 0],
    [0.58, -0.36, -0.06],
    [0.88, -0.55, 0.08],
    [1.09, -0.91, -0.24],
    [1.17, -1.19, 0.13],
    [1.23, -1.64, -0.19],
    [1.29, -2, 0.22],
    [1.47, -2.56, -0.07],
    [1.71, -2.83, 0.19],
    [1.79, -3.04, -0.02],
    [1.63, -3.11, 0.01],
    [1.53, -2.93, 0.12],
    [1.3, -2.55, -0.07],
    [1.12, -2, 0.22],
    [1.01, -1.2, 0.13],
    [0.68, -0.68, 0.09],
    [0, -0.5, 0],
  ];
  for (const sign of sides) {
    const pos: number[] = [],
      uv: number[] = [],
      indices: number[] = [];
    for (const [j, [r, y, seam]] of profile.entries()) {
      for (let i = 0; i <= 48; i++) {
        const a = (Math.PI * i) / 48;
        const crack = j === 4 || j === 14 || j === 7 || j === 12 ? 0.083 * Math.sin(9 * a) : 0;
        pos.push(sign * r * Math.sin(a) + seam * Math.cos(a) ** 2, y + crack, r * Math.cos(a));
        uv.push(i / 48, j / profile.length);
        const k = j * 49 + i;
        if (i && j) indices.push(k - 50, k - 1, k, k - 50, k, k - 49);
      }
    }
    const shell = new T.BufferGeometry();
    shell.setIndex(indices);
    shell.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    shell.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    shell.computeVertexNormals();
    // Compute normals before separating the three bands, so the cuts
    // disappear completely when the pieces meet. Include the inside faces.
    const bands = [
      { rows: [0, 4, 14, 16], rings: [1, 3, 4], y: -0.77, lift: 0.58 },
      { rows: [4, 7, 12, 14], rings: [], y: -1.87, lift: 0 },
      { rows: [7, 12], rings: [7, 8, 9], y: -2.84, lift: -0.53 },
    ];
    for (const { rows, rings, y, lift } of bands) {
      const section = shell.clone();
      const faces: number[] = [];
      for (let j = 0; j < rows.length; j += 2)
        faces.push(...indices.slice(rows[j] * 48 * 6, rows[j + 1] * 48 * 6));
      section.setIndex(faces);
      c.add(p.deepJade, section);
      for (const i of rings) {
        const [r, y] = profile[i];
        c.add(
          i === 8 ? p.ivory : p.gold,
          new T.TorusGeometry(r, i === 9 ? 0.107 : 0.055, 8, 48, Math.PI)
            .rotateZ(-Math.PI / 2)
            .rotateX(Math.PI / 2)
            .rotateY(sign < 0 ? Math.PI : 0)
            .translate(0, y, 0),
        );
      }
      if (lift === 0)
        for (let j = 0; j < 3; j++) {
          const x = sign * (0.28 + j * 0.405);
          const z = Math.sqrt(1.33 ** 2 - x * x);
          c.oval(p.gold, [x, -1.87, z], [0.136, 0.42, 0.095], -0.19 * sign);
          c.oval(p.jade, [x, -1.87, z + 0.08], [0.074, 0.26, 0.074], -0.19 * sign);
        }
      c.mount(piece(sign * 0.8, y, sign, lift));
    }
    shell.dispose();
  }
  const clapper = group(piece(0, -3.74, 0, -0.9), 0, -2.7);
  c.line(p.gold, [
    [0, 0, 0, 0.064],
    [0, -1.13, 0, 0.068],
  ]);
  c.oval(p.gold, [0, -0.87, 0], [0.34, 0.38, 0.34]);
  c.oval(p.ruby, [0, -1.42, 0], [0.27, 0.53, 0.18]);
  c.mount(clapper);
  const waves = [0, 1, 2].map(() => {
    const mat = new T.MeshBasicMaterial({
      color: 0xa1fff7,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new T.Mesh(new T.TorusGeometry(1, 0.022, 6, 80), mat);
    ring.position.set(0, -1.01, 0.43);
    root.add(ring);
    return ring;
  });

  const trails = transfer
    ? pieces.map((_, i) => {
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(new Float32Array(14 * 3), 3));
        const line = new T.Line(
          geo,
          new T.LineBasicMaterial({
            color: i % 3 === 0 ? 0xffdd83 : 0x94ffe6,
            transparent: true,
            blending: T.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          }),
        );
        line.renderOrder = 10;
        line.frustumCulled = false;
        root.add(line);
        return line;
      })
    : [];

  // Evaluate a shard and its short wake on the same absolute-time curve.
  // This also makes scrubbing backwards and seat changes deterministic.
  const point = new T.Vector3();
  function sample(from: T.Vector3, i: number, t: number) {
    const { center, sign, lift } = pieces[i];
    const delay = ((i * 5) % 8) * 0.011;
    const flight = smooth(t, 0.285 + delay, 0.56 + delay);
    const spread = smooth(t, 0.175, 0.29) * (1 - smooth(t, 0.59 + delay, 0.708 + delay * 0.66));
    const arc = Math.sin(Math.PI * flight);
    const size = T.MathUtils.lerp(from.z, 1, flight);
    point.set(
      from.x * (1 - flight) + size * (center.x + sign * spread * 0.8) + lift * arc * 0.86,
      from.y * (1 - flight) +
        size * (2.45 + center.y + lift * spread) -
        0.42 +
        arc * (1.26 + sign * 0.45),
      arc * (0.84 + lift * 0.36),
    );
    return { arc, spread, size };
  }

  return {
    origin,
    update(t: number) {
      const restored = origin ? smooth(t, 0.735, 0.8) : 1;
      const swingTime = origin && t > 0.735 ? t - 0.735 : t;
      const swing = origin ? 1 - smooth(t, 0.13, 0.22) + restored : 1;
      hanger.rotation.z = 0.42 * Math.sin(swingTime * 18) * Math.exp(-swingTime * 2.85) * swing;
      hanger.rotation.x = (0.135 + 0.11 * Math.sin(swingTime * 18)) * swing;
      clapper.rotation.z =
        -0.64 * Math.sin(swingTime * 18 - 0.55) * Math.exp(-swingTime * 2.2) * swing;
      if (origin) {
        const flight = smooth(t, 0.315, 0.6);
        const size = T.MathUtils.lerp(origin.z, 1, flight);
        hanger.position.set(
          origin.x * (1 - flight),
          origin.y * (1 - flight) + 2.45 * size - 0.42,
          0,
        );
        hanger.scale.setScalar(size * smooth(t, 0, 0.11));
        pieces.forEach(({ pivot, center, sign }, i) => {
          const { arc, spread, size: scale } = sample(origin, i, t);
          if (spread > 0) {
            pivot.position.copy(point).sub(hanger.position).divideScalar(size);
          } else pivot.position.copy(center);
          pivot.scale.setScalar((scale / size) * (1 - arc * 0.44));
          pivot.rotation.set(
            arc * 0.93,
            arc * (sign || 1) * 2.45,
            spread * sign * 0.28 + arc * (i % 2 ? 1 : -1) * 0.75,
          );
          const trail = trails[i];
          trail.visible = arc > 0.001;
          if (!trail.visible) return;
          trail.material.opacity = 0.76 * arc;
          const attr = trail.geometry.attributes.position;
          for (let j = 0; j < attr.count; j++) {
            sample(origin, i, t - j * 0.004);
            attr.setXYZ(j, point.x, point.y, point.z);
          }
          attr.needsUpdate = true;
        });
      }
      waves.forEach((w, i) => {
        const start = origin ? 0.712 + i * 0.054 : 0.12 + 0.13 * i;
        const u = smooth(t, start, start + (origin ? 0.174 : 0.4));
        w.scale.set(1.36 + 1.86 * u, 0.28 + 0.34 * u, 1);
        w.material.opacity = 0.93 * Math.sin(u * Math.PI);
      });
    },
  };
}
