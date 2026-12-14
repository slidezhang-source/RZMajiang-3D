import * as T from 'three';
import { Carving, group, smooth, stroke, tau, type Palette } from './carving';

function antler(c: Carving, p: Palette) {
  c.line(p.gold, [
    [0.55, 0.59, 0, 0.19],
    [0.98, 1.23, 0, 0.145],
    [1.08, 1.74, 0, 0.105],
    [1.52, 2.06, 0, 0.067],
    [1.68, 2.5, 0, 0],
  ]);
  c.line(p.ivory, [
    [1, 1.44, 0, 0.1],
    [0.88, 1.92, 0, 0.068],
    [0.93, 2.27, 0, 0],
  ]);
  c.line(p.gold, [
    [1.32, 1.97, 0, 0.079],
    [1.84, 2.06, 0, 0.05],
    [2.12, 2.29, 0, 0],
  ]);
  c.line(p.gold, [
    [0.89, 1.16, 0, 0.12],
    [1.57, 1.47, 0, 0.075],
    [1.84, 1.83, 0, 0],
  ]);
  c.line(p.ivory, [
    [0.67, 0.78, 0.12, 0],
    [0.95, 1.28, 0.13, 0.027],
    [1.1, 1.77, 0.095, 0.021],
    [1.51, 2.06, 0.063, 0],
  ]);
}

function mirror(parent: T.Group, part: T.Group) {
  const twin = part.clone();
  twin.scale.x = -1;
  twin.position.x *= -1;
  parent.add(twin);
  return twin;
}

export function earthMask(root: T.Group, p: Palette) {
  const { ink, red, bronze, gold, ivory, fire } = p;
  const face = group(root);
  const c = new Carving();
  c.oval(ink, [0, 0.02, 0], [1.09, 1.2, 0.55]);
  c.oval(bronze, [0, 0.62, 0.26], [0.81, 0.8, 0.43]);
  c.oval(ink, [0, -0.93, 0.48], [0.64, 0.61, 0.35]);
  c.oval(red, [0, -1.2, 0.7], [0.42, 0.21, 0.11]);
  c.line(
    gold,
    [
      [0, -1.16, 0.12, 0.49],
      [0, -1.68, 0.17, 0.35],
      [0.03, -2.02, 0.2, 0.19],
      [0, -2.39, 0.18, 0],
    ],
    0.6,
  );
  c.line(
    bronze,
    [
      [0, -1.22, 0.49, 0.27],
      [0, -1.69, 0.48, 0.19],
      [0, -2.17, 0.32, 0],
    ],
    0.6,
  );
  c.oval(gold, [0, -0.11, 0.59], [0.33, 0.67, 0.27]);
  c.oval(bronze, [0, -0.44, 0.85], [0.59, 0.35, 0.22]);
  c.oval(ink, [0, -0.52, 0.98], [0.42, 0.17, 0.14]);
  c.line(ivory, [
    [-0.62, -0.85, 0.83, 0],
    [-0.37, -0.84, 0.92, 0.095],
    [0, -0.74, 0.97, 0.091],
    [0.37, -0.84, 0.92, 0.095],
    [0.62, -0.85, 0.83, 0],
  ]);
  c.line(gold, [
    [-0.6, -0.94, 0.61, 0],
    [-0.42, -1.3, 0.72, 0.09],
    [0, -1.45, 0.81, 0.115],
    [0.42, -1.3, 0.72, 0.09],
    [0.6, -0.94, 0.61, 0],
  ]);
  // A raised flame-shaped boss above the bridge of the nose.
  c.line(
    gold,
    [
      [0, 0.39, 0.68, 0],
      [0, 0.87, 0.71, 0.23],
      [0, 1.28, 0.48, 0.12],
      [0, 1.79, 0.21, 0],
    ],
    0.5,
  );
  c.line(
    red,
    [
      [0, 0.61, 0.79, 0],
      [0, 0.89, 0.82, 0.115],
      [0, 1.28, 0.56, 0],
    ],
    0.5,
  );
  c.mount(face);

  const half = group(face);
  antler(c, p);
  c.line(bronze, [
    [0.66, 0.69, 0.04, 0.27],
    [1.33, 0.99, 0.04, 0.23],
    [1.95, 1.34, 0, 0],
  ]);
  c.line(ivory, [
    [0.84, 0.82, 0.3, 0],
    [1.39, 1.13, 0.21, 0.051],
    [1.95, 1.34, 0, 0],
  ]);
  // Brow, orbital hollow and ridged cheek plate.
  c.line(
    gold,
    [
      [0.04, 0.14, 0.73, 0.03],
      [0.41, 0.52, 0.62, 0.22],
      [0.76, 0.64, 0.46, 0.17],
      [1.03, 0.9, 0.37, 0.09],
      [1.09, 1.21, 0.24, 0],
    ],
    0.7,
  );
  c.line(ivory, [
    [0.08, 0.16, 0.81, 0],
    [0.49, 0.57, 0.77, 0.042],
    [0.85, 0.75, 0.57, 0.033],
    [1.05, 1, 0.41, 0],
  ]);
  c.line(bronze, [
    [0.21, 0.61, 0.61, 0],
    [0.52, 0.95, 0.55, 0.105],
    [0.56, 1.41, 0.25, 0],
  ]);
  c.line(
    ink,
    [
      [0.13, 0.08, 0.64, 0],
      [0.53, 0.21, 0.55, 0.238],
      [1, 0.51, 0.36, 0],
    ],
    0.55,
  );
  c.line(gold, [
    [0.17, -0.09, 0.59, 0],
    [0.61, -0.04, 0.58, 0.08],
    [0.99, 0.27, 0.38, 0.135],
    [1.37, 0.59, 0.17, 0],
  ]);
  c.line(bronze, [
    [0.3, -0.32, 0.49, 0.15],
    [0.74, -0.31, 0.42, 0.23],
    [1.26, 0.05, 0.23, 0.135],
    [1.62, 0.1, 0.15, 0],
  ]);
  c.line(gold, [
    [0.43, -0.76, 0.59, 0],
    [0.76, -0.61, 0.48, 0.14],
    [1.2, -0.34, 0.3, 0.1],
    [1.5, -0.36, 0.21, 0],
  ]);
  c.line(ivory, [
    [0.43, -0.77, 0.95, 0.097],
    [0.44, -0.98, 0.95, 0.066],
    [0.36, -1.2, 0.93, 0],
  ]);
  c.line(ivory, [
    [0.26, -1.39, 0.86, 0.067],
    [0.3, -1.15, 0.84, 0],
  ]);
  c.oval(gold, [0.39, -0.47, 0.99], [0.22, 0.2, 0.12]);
  c.oval(ink, [0.36, -0.47, 1.093], [0.137, 0.081, 0.04], -0.48);
  c.line(gold, [
    [0.5, -0.85, 0.41, 0.18],
    [0.89, -1.35, 0.34, 0.16],
    [0.77, -1.9, 0.18, 0],
  ]);
  c.mount(half);
  const eye = group(half, 0.5, 0.17, 0.69);
  c.line(
    fire,
    [
      [-0.29, -0.11, 0, 0],
      [-0.04, -0.04, 0, 0.089],
      [0.16, 0.07, -0.025, 0.069],
      [0.4, 0.23, -0.12, 0],
    ],
    0.7,
  );
  c.oval(ink, [0, 0, 0.065], [0.023, 0.079, 0.02], -0.15);
  c.mount(eye);
  eye.name = 'eye';
  const leftEye = mirror(face, half).getObjectByName('eye')!;

  const mane = group(face, 0, 0, -0.25);
  for (let i = 0; i < 7; i++) {
    const hair = group(mane);
    hair.rotation.z = 0.83 - i * 0.345;
    const r = 2.55 + 0.24 * Math.cos(i * 2.3);
    c.line(
      red,
      [
        [0.55, 0, 0, 0.34],
        [1.34, 0.08, 0, 0.43],
        [r - 0.55, 0.32, 0, 0.23],
        [r, 0.16, 0, 0],
      ],
      0.66,
    );
    c.line(
      bronze,
      [
        [0.83, 0, 0.22, 0.12],
        [1.49, 0.16, 0.26, 0.193],
        [r - 0.42, 0.37, 0.12, 0.12],
        [r, 0.16, 0, 0],
      ],
      0.62,
    );
    c.line(gold, [
      [0.84, -0.19, 0.31, 0],
      [1.45, 0.04, 0.36, 0.052],
      [r - 0.49, 0.28, 0.23, 0.045],
      [r, 0.16, 0, 0],
    ]);
    c.mount(hair);
  }
  const twinMane = mirror(face, mane);
  // A second set of cheek ridges sweeps towards the beard.
  const fringe = group(face);
  for (let j = 0; j < 3; j++) {
    const x = 0.76 + j * 0.18,
      y = -1.1 + j * 0.25;
    c.line(bronze, [
      [x - 0.35, y + 0.28, 0.23, 0.115],
      [x + 0.04, y, 0.24, 0.158],
      [x + 0.33, y - 0.53, 0.16, 0],
    ]);
    c.line(gold, [
      [x - 0.24, y + 0.12, 0.38, 0],
      [x + 0.15, y - 0.11, 0.38, 0.041],
      [x + 0.33, y - 0.53, 0.16, 0],
    ]);
  }
  c.mount(fringe);
  mirror(face, fringe);
  const whisker = group(face, 0.39, -0.68, 1);
  c.line(gold, [
    [0, 0, 0, 0.071],
    [0.68, 0.16, 0, 0.054],
    [1.36, -0.17, 0, 0.046],
    [2.07, -0.29, 0, 0.036],
    [2.47, 0.09, 0, 0.03],
    [2.21, 0.37, 0, 0.023],
    [2, 0.13, 0, 0.016],
    [2.16, 0.06, 0, 0],
  ]);
  c.line(ivory, [
    [0, -0.04, 0, 0.035],
    [0.42, -0.35, 0, 0.033],
    [1.2, -0.96, 0, 0.023],
    [1.94, -0.84, 0, 0.013],
    [2.83, -0.9, 0, 0],
  ]);
  c.mount(whisker);
  const twinWhisker = mirror(face, whisker);

  return (t: number) => {
    const rise = smooth(t, 0.04, 0.34),
      roar = Math.sin(Math.PI * smooth(t, 0.26, 0.49));
    face.position.y = -1.75 * (1 - rise) + 0.085 * Math.sin(t * 12);
    face.rotation.x = 0.9 * (1 - rise) - 0.13 * roar + 0.06 * Math.cos(t * 13);
    face.rotation.y = 0.12 * Math.sin(t * 9);
    face.scale.setScalar(0.94 * rise + 0.085 * roar);
    eye.scale.y = leftEye.scale.y = smooth(t, 0.21, 0.32) * (1 + roar * 0.34);
    twinMane.rotation.z = -(mane.rotation.z = 0.36 * (1 - rise) + 0.055 * Math.sin(t * 14));
    twinWhisker.rotation.z = -(whisker.rotation.z = -0.45 * (1 - rise) + 0.1 * Math.sin(t * 13));
  };
}

function profile(head: T.Group, p: Palette) {
  const { ink, red, bronze, gold, ivory, fire } = p;
  const c = new Carving();
  for (let j = 0; j < 5; j++) {
    const x = -1.78 + j * 0.09,
      y = 0.86 - j * 0.41;
    c.line(
      red,
      [
        [0, 0, -0.18, 0.26],
        [-0.61, y * 0.39, -0.12, 0.31],
        [x + 0.53, y, -0.08, 0.17],
        [x, y + 0.21, 0, 0],
      ],
      0.7,
    );
    c.line(gold, [
      [-0.2, 0, 0.06, 0.02],
      [-0.8, y * 0.54, 0.13, 0.071],
      [x + 0.47, y + 0.03, 0.05, 0.058],
      [x, y + 0.21, 0, 0],
    ]);
  }
  c.line(gold, [
    [-0.18, 0.22, 0, 0.134],
    [-0.51, 0.87, 0, 0.108],
    [-1.06, 1.18, 0, 0.075],
    [-1.44, 1.61, 0, 0],
  ]);
  c.line(ivory, [
    [-0.68, 0.95, 0, 0.091],
    [-0.77, 1.45, 0, 0],
  ]);
  c.line(gold, [
    [-0.96, 1.14, 0, 0.073],
    [-1.66, 1.29, 0, 0],
  ]);
  c.line(ivory, [
    [0.08, 0.37, -0.12, 0.09],
    [-0.03, 0.96, -0.12, 0.065],
    [-0.41, 1.48, -0.12, 0],
  ]);
  c.oval(bronze, [0, 0.04, 0.08], [0.63, 0.59, 0.38]);
  c.line(ink, [
    [0.03, -0.24, 0.12, 0.21],
    [0.5, -0.35, 0.1, 0.24],
    [1, -0.43, 0.11, 0],
  ]);
  c.line(red, [
    [0.15, -0.43, 0.22, 0.06],
    [0.62, -0.58, 0.2, 0.098],
    [1.13, -0.54, 0.22, 0],
  ]);
  c.line(gold, [
    [0.05, -0.36, 0.31, 0.18],
    [0.47, -0.71, 0.18, 0.12],
    [1, -0.75, 0.18, 0.088],
    [1.22, -0.62, 0.2, 0],
  ]);
  c.line(
    gold,
    [
      [-0.12, 0.19, 0.28, 0.34],
      [0.36, 0.11, 0.26, 0.24],
      [0.95, 0.02, 0.23, 0.196],
      [1.29, 0.086, 0.23, 0.24],
      [1.51, 0.14, 0.24, 0],
    ],
    0.72,
  );
  c.oval(gold, [1.28, 0.11, 0.21], [0.225, 0.226, 0.21]);
  c.oval(ink, [1.35, 0.16, 0.405], [0.102, 0.065, 0.03], 0.52);
  c.line(ivory, [
    [0.41, -0.16, 0.34, 0],
    [0.81, -0.19, 0.31, 0.049],
    [1.25, -0.13, 0.35, 0.078],
    [1.5, 0, 0.25, 0],
  ]);
  for (const x of [0.72, 0.9, 1.19]) {
    c.line(ivory, [
      [x, -0.18, 0.31, 0.068],
      [x - 0.025, -0.29, 0.32, 0.042],
      [x - 0.116, x > 1 ? -0.51 : -0.37, 0.33, 0],
    ]);
    c.line(ivory, [
      [x - 0.16, -0.69, 0.24, 0.052],
      [x - 0.15, -0.5, 0.25, 0],
    ]);
  }
  c.line(gold, [
    [0.26, -0.55, 0.17, 0.12],
    [0.25, -0.93, 0.07, 0.104],
    [0.03, -1.3, 0.04, 0],
  ]);
  c.line(gold, [
    [0.06, -0.35, 0.17, 0.13],
    [-0.31, -0.81, 0.14, 0.15],
    [-0.36, -1.23, 0.12, 0],
  ]);
  c.line(
    ink,
    [
      [-0.28, 0.32, 0.5, 0],
      [0.143, 0.186, 0.52, 0.176],
      [0.52, 0.14, 0.41, 0],
    ],
    0.56,
  );
  c.line(fire, [
    [-0.13, 0.27, 0.59, 0],
    [0.16, 0.17, 0.62, 0.079],
    [0.4, 0.15, 0.56, 0],
  ]);
  c.oval(ink, [0.217, 0.167, 0.7], [0.026, 0.066, 0.028]);
  c.line(gold, [
    [0.53, 0.13, 0.44, 0],
    [0.24, 0.35, 0.52, 0.11],
    [-0.18, 0.49, 0.46, 0.132],
    [-0.51, 0.78, 0.39, 0],
  ]);
  c.line(ivory, [
    [0.3, 0.33, 0.62, 0],
    [0.04, 0.47, 0.59, 0.04],
    [-0.48, 0.62, 0.44, 0.025],
    [-0.8, 0.86, 0.21, 0],
  ]);
  c.line(gold, [
    [0.32, 0.025, 0.53, 0],
    [-0.16, -0.06, 0.52, 0.124],
    [-0.67, 0.23, 0.42, 0.124],
    [-1, 0.24, 0.32, 0],
  ]);
  c.line(gold, [
    [0.17, -0.18, 0.45, 0],
    [-0.31, -0.32, 0.46, 0.098],
    [-0.84, -0.28, 0.37, 0],
  ]);
  c.mount(head);
  const whisker = group(head, 1.2, -0.08, 0.51);
  c.line(ivory, [
    [0, 0, 0, 0.038],
    [0.51, 0.14, 0, 0.03],
    [0.87, 0.72, 0, 0.025],
    [1.41, 0.91, 0, 0.021],
    [1.67, 0.63, 0, 0.016],
    [1.42, 0.43, 0, 0.012],
    [1.38, 0.6, 0, 0],
  ]);
  c.line(gold, [
    [0, 0, 0, 0.039],
    [-0.43, -0.25, 0.13, 0.04],
    [-1.43, -0.61, 0.14, 0.03],
    [-1.97, -1.17, 0.11, 0.023],
    [-1.62, -1.53, 0.11, 0.017],
    [-1.39, -1.32, 0.11, 0],
  ]);
  c.mount(whisker);
  return whisker;
}

function coil(parent: T.Group, p: Palette) {
  const c = new Carving();
  const path: Parameters<typeof stroke>[0] = [
    [-0.68, 0.84, 0.04, 0.29],
    [-1.62, 0.51, 0, 0.39],
    [-1.86, -0.53, 0.21, 0.465],
    [-0.83, -1.55, 0.23, 0.444],
    [0.8, -1.79, 0.12, 0.38],
    [2.02, -0.99, 0, 0.309],
    [2.3, 0.29, -0.21, 0.252],
    [1.75, 1.51, -0.36, 0.196],
    [0.5, 2.06, -0.34, 0.138],
    [-0.55, 2.18, -0.28, 0.085],
    [-1.42, 2.72, -0.31, 0],
  ];
  const body = stroke(path, 1, 240, 32);
  c.add(p.bronze, body);
  // Sample the sweep itself so each curved scale sits flush on the coil.
  const pos = body.getAttribute('position');
  function on(
    row: number,
    angle: number,
    width: number,
    lift = 0.008,
  ): [number, number, number, number] {
    const idx = row * 32 + angle;
    return [pos.getX(idx), pos.getY(idx), pos.getZ(idx) + lift, width];
  }
  for (let i = 5; i < 225; i += 4) {
    const r = 0.024 * Math.min(1, (235 - i) / 116);
    for (let j = 2; j <= 14; j += 4) {
      const k = i + (j % 8 === 2 ? 0 : 2);
      c.add(
        j === 2 ? p.ivory : p.gold,
        stroke(
          [on(k, j - 2, 0), on(k + 2, j - 1, r), on(k + 3, j, r), on(k + 2, j + 1, r), on(k, j + 2, 0)],
          1,
          10,
          6,
        ),
      );
    }
    if (i % 8 === 5) {
      const [x, y, z] = on(i, 16, 0);
      const [a, b] = on(i, 0, 0);
      const [tx, ty] = on(i + 4, 16, 0);
      c.line(p.gold, [
        [x, y, z, r * 4],
        [tx + 0.21 * (x - a), ty + 0.21 * (y - b), z, r * 2.2],
        [tx * 2 - x + 0.42 * (x - a), ty * 2 - y + 0.42 * (y - b), z, 0],
      ]);
    }
  }
  for (const j of [1, 15]) {
    c.add(
      j === 1 ? p.ivory : p.gold,
      stroke(
        Array.from({ length: 61 }, (_, i) => on(i * 4, j, 0.032 * (1 - i / 61))),
        1,
        180,
        8,
      ),
    );
  }
  c.line(p.gold, [
    [0.17, 2.14, -0.3, 0.053],
    [-0.71, 2.43, -0.26, 0.08],
    [-0.9, 2.84, -0.26, 0],
  ]);
  c.line(p.gold, [
    [0.16, 2.1, -0.29, 0.06],
    [-0.51, 2.1, -0.26, 0.098],
    [-1.73, 2.42, -0.26, 0],
  ]);
  c.mount(parent);
}

export function chasingDragon(root: T.Group, p: Palette) {
  const body = group(root, 0, -0.09);
  coil(body, p);
  const head = group(body, -0.81, 0.86, 0.38);
  const whisker = profile(head, p);
  const pearl = group(root);
  const c = new Carving();
  c.oval(p.fire, [0, 0, 0], [0.31, 0.31, 0.31]);
  c.mount(pearl);
  for (let i = 0; i < 3; i++) {
    const flame = group(pearl);
    flame.rotation.z = (tau * i) / 3;
    c.line(p.gold, [
      [0.29, -0.13, 0, 0],
      [0.39, 0.05, 0, 0.042],
      [0.26, 0.36, 0, 0.044],
      [0.31, 0.62, 0, 0],
    ]);
    c.mount(flame);
  }
  return {
    pearl,
    update(t: number) {
      const enter = 1 - (1 - smooth(t, 0, 0.48)) ** 2;
      body.rotation.z = 3.95 * (1 - enter) + 0.13 * Math.sin(9 * t);
      body.scale.setScalar(0.12 + 0.84 * enter);
      body.rotation.x = -0.65 * (1 - enter) + 0.1 * Math.cos(10 * t);
      head.rotation.z = -0.29 + 0.14 * Math.cos(t * 14);
      head.position.y = 0.84 + 0.09 * Math.sin(t * 13);
      whisker.rotation.z = 0.14 * Math.sin(t * 16);
      const a = 4.8 * (1 - enter) + 0.32 * Math.cos(t * 12);
      pearl.position.set(1.05 * Math.cos(a), 0.83 * Math.sin(a) - 0.39, 0.53);
      pearl.rotation.z = -t * 5;
      pearl.scale.setScalar(smooth(t, 0, 0.12) * (1 + 0.084 * Math.sin(t * 21)));
    },
  };
}
