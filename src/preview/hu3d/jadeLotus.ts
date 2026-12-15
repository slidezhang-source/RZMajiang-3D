import * as T from 'three';
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js';
import { Carving, finish, group, smooth, stroke, tau, type Palette } from './carving';

function petal(p: Palette, rose: boolean) {
  const node = new T.Group();
  const enamel = finish(
    rose ? 0x550938 : 0x00151e,
    rose ? 0xff4982 : 0x0aaf8b,
    rose ? 0xffebed : 0xd9fff0,
    0.8,
    `
    float x = abs(vUv.x*2.-1.);
    float t = vUv.y;
    float veins = pow(abs(cos(x*27.+t*2.)),20.);
    float tint = smoothstep(.15,1.,t);
    c = mix(dark, c, .06+.94*tint*tint);
    ${
      rose
        ? `
    c += vec3(.36,.016,.034)*smoothstep(.32,.96,t);
    c += vec3(.23,.062,.046)*(1.-x)*sin(t*3.14);
    `
        : `
    c *= vec3(.28,1.,.98);
    c += vec3(.0,.21,.125)*smoothstep(.34,.92,t);
    c += vec3(.0,.095,.078) * (1.-x) * sin(t*3.14);
    `
    }
    c = mix(c,light, (.25*x+.42)*pow(t,5.));
    c += vec3(.52,.9,.74) * (.038*veins+.28*exp(-x*52.)) * sin(t*3.14);

  `,
  );
  // Width, cupping and recurved tip all follow the same surface for the
  // gilded edge and enamel. The hinge sits at the base of each petal.
  function surface(u: number, t: number, v: T.Vector3) {
    const x = 2 * u - 1,
      k = Math.sin(Math.PI * t);
    v.set(
      x * 0.32 * Math.pow(k, 0.81) * (0.7 + 0.48 * t),
      t,
      0.145 * k * x * x + 0.17 * t * t + 0.038 * Math.cos(x * Math.PI) * k - 0.083 * Math.pow(t, 8),
    );
  }
  node.add(new T.Mesh(new ParametricGeometry(surface, 32, 40), enamel));
  const c = new Carving();
  for (const u of [0, 1]) {
    const path = Array.from({ length: 33 }, (_, i): [number, number, number, number] => {
      const v = new T.Vector3();
      surface(u, i / 32, v);
      return [v.x, v.y, v.z, 0.004 + 0.0025 * Math.sin((i * Math.PI) / 32)];
    });
    c.add(p.ivory, stroke(path, 1, 48, 6));
  }
  c.mount(node);
  return node;
}

/** 两片带缺口的荷叶托住粉莲，叶脉从叶心向波浪边缘放射。 */
function lotusPads(root: T.Group, p: Palette) {
  const material = finish(
    0x043934,
    0x299261,
    0xaee5a0,
    0.26,
    `
    float r = vUv.y;
    float vein = abs(sin(vUv.x*37.699 + .16*sin(r*6.)));
    float rib = (1.-smoothstep(.0,.13,vein))*smoothstep(.13,.36,r);
    float filaments = pow(abs(cos(vUv.x*113.1+r*2.)), 9.);
    c *= .78 + .18*r + .08*filaments;
    c = mix(c,light,.36*rib + .38*pow(r,18.) + .46*exp(-r*9.));
  `,
  );
  function surface(u: number, r: number, v: T.Vector3) {
    const a = -Math.PI * 0.43 + (tau - 0.36) * u;
    const edge = 1 + 0.032 * Math.sin(7 * a) + 0.018 * Math.sin(13 * a);
    v.set(
      r * edge * Math.cos(a),
      r * edge * Math.sin(a),
      r * r * (0.23 + 0.085 * Math.sin(5 * a)) + 0.023 * Math.cos(12 * a) * r,
    );
  }
  const pad = new T.Group();
  pad.add(new T.Mesh(new ParametricGeometry(surface, 96, 15), material));
  const drops = new Carving();
  for (const [u, r, size] of [
    [0.6, 0.67, 0.09],
    [0.64, 0.75, 0.042],
    [0.18, 0.51, 0.055],
  ]) {
    const v = new T.Vector3();
    surface(u, r, v);
    drops.oval(p.pearl, [v.x, v.y, v.z + size * 0.5], [size, size, size * 0.74]);
  }
  drops.mount(pad);
  const pads = [pad, pad.clone()];
  root.add(...pads);
  return (t: number) => {
    pads.forEach((leaf, i) => {
      const sign = i ? 1 : -1;
      const open = smooth(t, 0.04 + 0.06 * i, 0.36 + 0.06 * i);
      const size = (i ? 1.03 : 1.23) * open;
      leaf.position.set(sign * 1.79 * open, -1.28 + i * 0.32 + 0.06 * Math.sin(8 * t + i), -0.66);
      leaf.scale.set(size, size * 0.79, size);
      leaf.rotation.set(0.42 + 0.1 * Math.cos(9 * t + i), -sign * 0.26, sign * (0.35 * open + 0.1));
    });
  };
}

export function jadeLotus(root: T.Group, p: Palette, rose = false) {
  const updatePads = rose ? lotusPads(root, p) : undefined;
  const flower = group(root, 0, 0.05);
  const template = petal(p, rose);
  const whorls = (rose ? [2.58, 1.93] : [2.53, 2.1, 1.62, 1.15]).map((length, layer) => {
    const ring = group(flower, 0, 0, layer * 0.14 - 0.34);
    return Array.from({ length: 7 }, (_, i) => {
      const pivot = group(ring);
      pivot.rotation.z = ((i + 0.5 * (layer % 2)) * tau) / 7;
      const blade = template.clone();
      blade.scale.setScalar(length);
      pivot.add(blade);
      return blade;
    });
  });
  const center = group(flower, 0, 0, rose ? 0.38 : 0.83);
  const c = new Carving();
  c.oval(p.fire, [0, 0, 0], [0.225, 0.225, 0.215]);
  for (let i = 0; i < 28; i++) {
    const a = (tau * i) / 28,
      x = Math.cos(a),
      y = Math.sin(a);
    const r = i % 2 ? 0.34 : 0.46;
    c.line(p.gold, [
      [0.17 * x, 0.17 * y, -0.36, 0.032],
      [0.27 * x, 0.27 * y, -0.07, 0.016],
      [x * r, y * r, 0, 0.009],
    ]);
    c.oval(p.ivory, [x * r, y * r, 0], [0.032, 0.032, 0.063]);
  }
  c.mount(center);
  const pairs = Array.from({ length: 7 }, (_, i) => {
    const stem = group(root);
    stem.rotation.z = ((i + 0.5) * tau) / 7;
    const tips = group(stem);
    for (const sign of [-1, 1]) {
      c.oval(p.ivory, [sign * 0.104, 0, 0], [0.057, 0.084, 0.062], sign * -0.37);
      c.line(p.gold, [
        [0, -0.48, 0, 0],
        [sign * 0.021, -0.22, 0, 0.013],
        [sign * 0.1, 0, 0, 0.01],
      ]);
    }
    c.line(
      p.jade,
      [
        [0, -0.21, 0, 0],
        [0, 0.11, 0, 0.073],
        [0, 0.37, 0, 0],
      ],
      0.78,
    );
    c.mount(tips);
    return tips;
  });
  return {
    center,
    update(t: number) {
      updatePads?.(t);
      const unfurl = smooth(t, 0.03, 0.44);
      flower.rotation.set(
        0.92 - (rose ? 0.3 : 0.52) * unfurl + 0.12 * Math.sin(t * 10),
        0.2 * Math.cos(t * 7),
        0.78 * (1 - unfurl) + t * 0.34,
      );
      flower.scale.setScalar(0.32 + 0.68 * unfurl);
      whorls.forEach((row, j) =>
        row.forEach((blade, i) => {
          const start = 0.045 + j * 0.056 + 0.012 * i;
          const open = smooth(t, start, start + 0.28);
          blade.rotation.x =
            1.12 * (1 - open) + open * (-0.16 + j * 0.23 + 0.045 * Math.sin(t * 11 + j));
          blade.rotation.y = 0.15 * Math.cos(t * 6 + j);
        }),
      );
      center.scale.setScalar(smooth(t, 0.22, 0.52) * (1 + 0.06 * Math.sin(t * 20)));
      pairs.forEach((tips, i) => {
        const gather = smooth(t, 0.015 * i, 0.3 + 0.015 * i);
        const spread = smooth(t, 0.26, 0.58);
        tips.position.y = 3.75 * (1 - gather) + 0.3 + spread * (2.28 + 0.074 * Math.sin(t * 10));
        tips.position.z = 0.35 * (1 - spread);
        tips.parent!.rotation.z = ((i + 0.5) * tau) / 7 + (1 - gather) * 1.57 + t * 0.34;
        tips.scale.setScalar(1 - 0.68 * gather + 0.68 * spread);
      });
    },
  };
}
