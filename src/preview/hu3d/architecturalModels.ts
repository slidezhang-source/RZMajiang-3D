import * as T from 'three';
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js';
import { Carving, finish, group, smooth, type Palette } from './carving';
import { cloud } from './ornaments';

function sunrise(parent: T.Group, p: Palette, x: number, y: number, r: number) {
  const sun = group(parent, x, y, -1.04);
  const c = new Carving();
  c.oval(p.fire, [0, 0, 0], [r, r, 0.13]);
  for (const rr of [r + 0.082, r + 0.17]) c.ring(p.ivory, rr, 0.013);
  c.mount(sun);
  return sun;
}

// A roof course, its raised hip, gold ribs and finials all use the same slope.
function pavilion(p: Palette) {
  const hall = new T.Group();
  const c = new Carving();
  function roof(u: number, v: number, out: T.Vector3) {
    const x = 2 * u - 1;
    const eave = Math.pow(Math.abs(x), 4) * (0.15 + 0.19 * v);
    out.set(x * (0.64 + 1.12 * v), 0.6 + 0.69 * (1 - v) ** 2 + eave, 0.06 + 0.75 * v);
  }
  c.add(p.deepJade, new ParametricGeometry(roof, 52, 18));
  for (const v of [0, 0.9, 1]) {
    c.line(
      v === 0.9 ? p.gold : p.ivory,
      Array.from({ length: 25 }, (_, j) => {
        const point = new T.Vector3();
        roof(j / 24, v, point);
        return [point.x, point.y, point.z + 0.026, v === 0.9 ? 0.022 : 0.044];
      }),
    );
  }
  for (let i = 0; i <= 20; i++) {
    c.line(
      i % 5 ? p.jade : p.gold,
      Array.from({ length: 7 }, (_, j) => {
        const pt = new T.Vector3();
        roof(i / 20, j / 6, pt);
        return [pt.x, pt.y, pt.z + 0.017, i % 5 ? 0.017 : 0.031];
      }),
    );
  }
  const beam = (m: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    c.add(m, new T.BoxGeometry(w, h, d).translate(x, y, z));
  };
  beam(p.ink, 0, 0.16, 0, 2.26, 0.92, 0.6);
  beam(p.red, 0, 0.53, 0.47, 2.88, 0.16, 0.31);
  beam(p.gold, 0, 0.41, 0.59, 2.54, 0.053, 0.16);
  beam(p.bronze, 0, -0.37, 0.19, 2.92, 0.17, 0.99);
  beam(p.ivory, 0, -0.45, 0.23, 3, 0.06, 0.99);
  for (const s of [-1, 1]) {
    c.line(p.gold, [
      [s * 1.31, 0.66, 0.79, 0.031],
      [s * 1.77, 0.94, 0.79, 0.056],
      [s * 1.88, 1.19, 0.7, 0],
    ]);
    c.line(p.gold, [
      [s * 0.44, 1.34, 0.1, 0.029],
      [s * 0.72, 1.49, 0.1, 0.065],
      [s * 0.81, 1.68, 0.1, 0],
    ]);
    for (const x of [0.32, 0.82, 1.13]) {
      beam(p.red, s * x, 0.08, 0.51, 0.112, 0.81, 0.19);
      for (const y of [-0.28, 0.36]) beam(p.gold, s * x, y, 0.51, 0.16, 0.069, 0.22);
    }
    for (const x of [0.055, 0.18, 0.443, 0.563, 0.683, 0.974]) {
      beam(p.fire, x * s, 0.05, 0.355, 0.085, 0.53, 0.065);
    }
    c.oval(p.ruby, [s * 1.37, 0.37, 0.67], [0.105, 0.134, 0.1]);
    c.line(p.gold, [
      [s * 1.37, 0.32, 0.67, 0.024],
      [s * 1.37, 0.04, 0.67, 0.015],
    ]);
  }
  beam(p.bronze, 0, 0.09, 0.41, 2.18, 0.046, 0.028);
  for (let i = -6; i <= 6; i++) {
    beam(p.ivory, i * 0.222, -0.245, 0.7, 0.035, 0.255, 0.032);
  }
  beam(p.gold, 0, -0.16, 0.7, 2.7, 0.034, 0.034);
  c.mount(hall);
  return hall;
}

export function palace(root: T.Group, p: Palette) {
  const sun = sunrise(root, p, 0, 1.24, 1.45);
  const temple = group(root, 0, -0.19);
  const main = pavilion(p);
  const towers = [
    [-1.93, -0.85, -0.46, 0.58],
    [1.93, -0.85, -0.46, 0.58],
    [0, -0.69, 0.04, 1.08],
    [0, 0.47, 0.15, 0.87],
  ].map(([x, y, z, k]) => {
    const node = main.clone();
    node.position.set(x, y, z);
    temple.add(node);
    return { node, k, y };
  });
  const c = new Carving();
  const stairs = group(temple, 0, -1.23, 0.74);
  for (let i = 0; i < 8; i++) {
    c.add(
      i % 2 ? p.ivory : p.gold,
      new T.BoxGeometry(0.66 + i * 0.103, 0.084, 0.11).translate(0, -i * 0.075, i * 0.068),
    );
  }
  for (const s of [-1, 1])
    c.line(p.ivory, [
      [s * 0.39, 0.06, 0, 0.064],
      [s * 0.84, -0.54, 0.53, 0.093],
    ]);
  c.mount(stairs);
  const spire = group(temple, 0, 1.62, 0.28);
  c.line(p.gold, [
    [0, 0, 0, 0.122],
    [0, 0.4, 0, 0.074],
    [0, 0.91, 0, 0],
  ]);
  c.oval(p.fire, [0, 0.45, 0], [0.161, 0.161, 0.14]);
  c.mount(spire);
  const clouds = [
    cloud(root, p, -1.68, -1.59, 1.1, 1.09),
    cloud(root, p, 1.57, -1.74, 1.2, -1.24),
    cloud(root, p, 0, -2.17, 1.18, 0.97),
    cloud(root, p, -1.61, 1.27, -0.61, -0.73),
    cloud(root, p, 1.99, 0.83, -0.53, 0.78),
  ];
  const doors = group(temple, 0, -0.63, 0.49);
  c.oval(p.fire, [0, 0, 0], [0.34, 0.38, 0.01]);
  c.mount(doors);
  return {
    center: doors,
    update(t: number) {
      const rise = smooth(t, 0.055, 0.4);
      sun.position.y = -0.85 + 2.09 * smooth(t, 0, 0.46);
      sun.scale.setScalar(0.47 + 0.53 * rise);
      temple.position.y = -0.19 + 0.068 * Math.sin(t * 11);
      temple.rotation.y = Math.sin(t * 7) * 0.11;
      towers.forEach(({ node, k, y }, i) => {
        const start = i < 2 ? 0.16 : i === 2 ? 0.05 : 0.14;
        const on = smooth(t, start, start + 0.265);
        node.position.y = y - 1.06 * (1 - on);
        node.scale.set(k * on, k * on, k);
      });
      stairs.scale.setScalar(rise);
      spire.scale.setScalar(smooth(t, 0.33, 0.53));
      doors.scale.setScalar(0.64 * smooth(t, 0.34, 0.54));
      clouds.forEach(
        (w, i) =>
          (w.position.x =
            [-1.68, 1.57, 0, -1.61, 1.99][i] +
            0.24 * Math.sin(t * 8 + i) +
            Math.sign(w.scale.x) * (1 - rise) * 1.73),
      );
    },
  };
}

function peaks(parent: T.Group, layer: number, p: Palette) {
  const bank = group(parent, 0, -1.34 - layer * 0.21, -0.68 + layer * 0.42);
  const rock = finish(
    [0x15454b, 0x02303f, 0x001b2c][layer],
    [0x88edce, 0x1dbfa3, 0x058c83][layer],
    0xbeffda,
    0.26,
    `
    float t=vUv.y;
    float x=vUv.x;
    float ridge = .44+.17*sin(31.*x+2.*t)+.085*sin(61.*x-t)+.035*sin(206.*x+sin(t*7.));
    float lit = smoothstep(.18,.95,t)*(.55+.56*ridge);
    c = mix(dark,body,lit)*.86 + c*.14;
    c += light*.14*pow(t,6.);
    c += vec3(.074,.18,.14)*exp(-t*6.);
    c *= .968+.032*fract(sin(dot(vUv,vec2(1354.7,728.9)))*1423.3);
  `,
  );
  function slope(u: number, v: number, out: T.Vector3) {
    const x = (u - 0.5) * 6.62;
    const h = [3.97, 3.5, 2.85][layer];
    const ridge = [-1.02, 1.49, -1.91][layer];
    const major = Math.exp(-((x - ridge) ** 2) * 1.15);
    const minor = Math.exp(-((x + ridge * 1.24) ** 2) * 1.25);
    const k = x * 3.7 + layer * 9;
    const wave =
      0.22 * Math.cos(k) +
      0.14 * Math.cos(2.46 * k) +
      0.072 * Math.sin(4.3 * k) +
      0.052 * Math.sin(10 * k);
    const width = Math.max(0, 1 - (x / 3.31) ** 6);
    const peak = (h * (0.21 + 0.67 * major + 0.43 * minor) + wave) * width;
    const ribs =
      0.094 * Math.sin(k * 1.9 + v) + 0.018 * Math.cos(k * 5.1 - v) + 0.008 * Math.cos(k * 12);
    out.set(
      x + (0.086 * Math.sin(4 * v + k * 0.55) + 0.14 * Math.sin(k)) * (1 - v),
      peak * v,
      (ribs + 0.55 * (1 - v)) * width,
    );
  }
  const c = new Carving();
  c.add(rock, new ParametricGeometry(slope, 256, 24));
  c.line(
    layer === 0 ? p.ivory : p.gold,
    Array.from({ length: 193 }, (_, i) => {
      const v = new T.Vector3();
      slope(i / 192, 1, v);
      return [v.x, v.y, v.z + 0.014, 0.012];
    }),
  );
  c.mount(bank);
  return bank;
}

export function landscape(root: T.Group, p: Palette) {
  const sun = sunrise(root, p, 0.86, 1.53, 0.76);
  const ridges = [0, 1, 2].map((i) => peaks(root, i, p));
  const clouds = [
    cloud(root, p, -1.55, 0.96, 0.32, 0.84),
    cloud(root, p, 1.57, -0.39, 0.74, -0.95),
    cloud(root, p, -0.48, -0.79, 0.78, 0.78),
    cloud(root, p, 1.93, 1.37, -0.52, 0.59),
  ];
  const c = new Carving();
  const lake = group(root, 0, -1.73, 0.91);
  const water = finish(
    0x001a2b,
    0x089e95,
    0x94efd9,
    0.4,
    `
    float x=vUv.x;
    float y=vUv.y;
    float wave = .5+.5*cos(y*95.+sin(19.*x)*1.5);
    float refl = exp(-abs(x-.65+.035*sin(57.*y))*21.);
    c=mix(dark,body,.12+.58*y+.12*wave);
    c+=vec3(.96,.61,.178)*refl*wave*wave;
    c+=vec3(.21,.46,.42)*pow(y,14.);
  `,
  );
  c.add(
    water,
    new ParametricGeometry(
      (u, v, pt) => {
        const width = 3.1 * Math.sqrt(Math.sin(Math.PI * Math.pow(v, 0.78)));
        pt.set((2 * u - 1) * width, v * 1.31 - 0.66, 0.03 * v);
      },
      64,
      48,
    ),
  );
  for (let i = 0; i < 38; i++) {
    const x = 2.56 * Math.sin(i * 8.74) * Math.sin((Math.PI * i) / 38);
    const y = 0.58 - i * 0.031;
    const w = 0.13 + 0.32 * (0.5 + 0.5 * Math.cos(i * 5));
    c.line(i % 3 ? p.celadon : p.gold, [
      [x - w, y, 0.09, 0],
      [x, y, 0.09, 0.013],
      [x + w, y, 0.09, 0],
    ]);
  }
  c.mount(lake);
  // A dark shore and wind-bent pines frame the boat in the foreground.
  for (const side of [-1, 1]) {
    const shore = group(lake, side * 2.13, 0.18, 0.16);
    shore.scale.set(side, side < 0 ? 1 : 0.74, 1);
    c.line(p.deepJade, [
      [-1.04, -0.18, 0, 0],
      [-0.49, -0.046, 0, 0.112],
      [0.03, 0.024, 0, 0.19],
      [0.44, -0.03, 0, 0.16],
      [0.86, -0.19, 0, 0],
    ]);
    c.line(p.gold, [
      [-0.96, -0.187, 0.18, 0],
      [0.09, -0.151, 0.19, 0.021],
      [0.86, -0.19, 0.16, 0],
    ]);
    c.line(p.ink, [
      [0.28, 0.08, 0, 0.087],
      [0.11, 0.47, 0, 0.068],
      [0.21, 0.87, 0, 0.056],
      [-0.035, 1.15, 0, 0.035],
      [-0.047, 1.4, 0, 0],
    ]);
    for (const [x, y, w] of [
      [-0.37, 0.67, 0.44],
      [0.58, 0.92, 0.41],
      [-0.28, 1.04, 0.37],
      [0.086, 1.39, 0.43],
    ]) {
      c.line(p.ink, [
        [0.16, y - 0.34, 0, 0.032],
        [x, y, 0, 0.023],
      ]);
      for (let j = 0; j < 5; j++) {
        c.oval(
          j % 2 ? p.deepJade : p.ink,
          [x + (j - 2) * w * 0.34, y + 0.09 * Math.sin(j * 2), 0.05 + j * 0.018],
          [w * 0.54, 0.084, 0.084],
          0.05,
        );
      }
      c.line(p.gold, [
        [x - w, y + 0.08, 0.14, 0],
        [x - 0.03, y + 0.15, 0.16, 0.015],
        [x + w, y + 0.075, 0.14, 0],
      ]);
    }
    c.mount(shore);
  }
  const boat = group(root, 0, -1.64, 1.23);
  c.line(p.bronze, [
    [-0.87, 0.15, 0, 0],
    [-0.52, -0.065, 0, 0.07],
    [0.43, -0.062, 0, 0.08],
    [0.85, 0.11, 0, 0],
  ]);
  c.line(p.gold, [
    [-0.86, 0.15, 0.03, 0],
    [-0.47, 0.02, 0.03, 0.028],
    [0.53, 0.02, 0.03, 0.028],
    [0.87, 0.12, 0.03, 0],
  ]);
  c.line(p.gold, [
    [0.14, -0.05, 0, 0.027],
    [0.14, 1.28, 0, 0.019],
  ]);
  c.line(
    p.ivory,
    [
      [-0.17, 0.12, 0, 0.273],
      [-0.21, 0.39, 0, 0.315],
      [-0.12, 0.85, 0, 0.227],
      [0.09, 1.28, 0, 0],
    ],
    0.15,
  );
  c.line(
    p.gold,
    [
      [0.36, 0.12, 0, 0.177],
      [0.36, 0.37, 0, 0.18],
      [0.22, 1, 0, 0],
    ],
    0.21,
  );
  c.mount(boat);
  const flock = group(root, 0, 1.54, 0.55);
  for (let i = 0; i < 5; i++) {
    const x = i * 0.33,
      y = 0.24 * Math.sin(i * 1.23);
    for (const s of [-1, 1])
      c.line(p.ink, [
        [x, y, 0, 0.024],
        [x + s * 0.092, y + 0.114, 0, 0.025],
        [x + s * 0.19, y + 0.102, 0, 0],
      ]);
  }
  c.mount(flock);
  return {
    update(t: number) {
      const rise = smooth(t, 0.02, 0.41);
      sun.position.y = -1.29 + 2.82 * rise;
      lake.scale.setScalar(rise);
      ridges.forEach((ridge, i) => {
        ridge.scale.y = smooth(t, 0.04 + 0.07 * i, 0.36 + 0.07 * i);
        ridge.position.x = 0.106 * (i + 1) * Math.sin(t * 5 + i);
      });
      clouds.forEach(
        (w, i) => (w.position.x = [-1.55, 1.57, -0.48, 1.93][i] + 0.38 * Math.sin(t * 7 + i)),
      );
      boat.scale.setScalar(0.85 * smooth(t, 0.26, 0.5));
      boat.position.x = 1.44 - t * 2.68;
      boat.position.y = -1.64 + 0.028 * Math.sin(t * 19);
      boat.rotation.z = 0.061 * Math.sin(17 * t);
      flock.position.x = -2.24 + t * 3.32;
      flock.position.y = 1.75 + 0.165 * Math.sin(t * 10);
      flock.scale.setScalar(smooth(t, 0.21, 0.41));
    },
  };
}
