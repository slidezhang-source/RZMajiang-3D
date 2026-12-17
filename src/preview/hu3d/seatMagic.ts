import * as T from 'three';
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js';
import type { Card } from '@engine/types/card';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { Carving, finish, group, smooth, tau, type Palette } from './carving';
import { lightPlane, noise, winningCharm } from './magicStage';
import { dawnCatch } from './pond';

const { sin, cos, PI } = Math;
type SeatMagic = 'pure' | 'seven' | 'single';

function winterBloom(root: T.Group, p: Palette, tiles: RoundedTileFactory) {
  const flower = group(root);
  const ice = finish(
    0x10237e,
    0x408aff,
    0xc3ffff,
    1.14,
    `
    c+=vec3(.09,.17,.35)*pow(1.-abs(n.z),2.);
  `,
  );
  const frost = finish(0x1b70c6, 0x9bedff, 0xffffff);
  const blue = finish(
    0x060953,
    0x2444eb,
    0xb4faff,
    0.9,
    `
    float d=abs(vUv.x-.5)*2.;
    c+=vec3(.07,.21,.4)*vUv.y;
    c=mix(c,light,.86*smoothstep(.78,1.,d)+.35*exp(-d*33.));
  `,
  );
  const petal = new ParametricGeometry(
    (u, v, out) => {
      const x = u * 2 - 1;
      const w = sin(PI * v) ** 0.74;
      out.set(x * 0.42 * w, 1.49 * v, 0.27 * w * (1 - x * x) + 0.22 * v * v);
    },
    12,
    18,
  );
  const twig = new Carving();
  for (let i = 0; i < 6; i++) {
    const a = (i * tau) / 6;
    for (const sign of [-1, 1]) {
      const point = (d: number, x: number, r: number): [number, number, number, number] => [
        d * sin(a) + sign * x * cos(a),
        d * cos(a) - sign * x * sin(a),
        -0.17,
        r,
      ];
      twig.line(p.pearl, [point(1.24, 0, 0.037), point(1.52, 0.22, 0.048), point(1.73, 0.38, 0)]);
    }
  }
  const branches = group(flower);
  twig.mount(branches);
  const blades = Array.from({ length: 18 }, (_, i) => {
    const pivot = group(flower);
    pivot.rotation.z = (i * tau) / 6 + (i >= 12 ? 0 : i >= 6 ? PI / 6 : 0);
    const length = i < 6 ? 2.03 : 0.89;
    const shape =
      i >= 6 && i < 12
        ? petal
        : new T.OctahedronGeometry(1)
            .scale(i < 6 ? 0.16 : 0.18, length / 2, 0.21)
            .translate(0, length / 2, 0);
    const blade = new T.Mesh(shape, i < 6 ? frost : i >= 12 ? ice : blue);
    pivot.add(blade);
    blade.position.z = (Math.floor(i / 6) - 1) * 0.22;
    return blade;
  });
  const sword = group(root, 0, 0, 0.59);
  const c = new Carving();
  c.line(
    p.pearl,
    [
      [0, -2.53, 0, 0],
      [-0.11, -2.1, 0, 0.12],
      [-0.09, -0.8, 0, 0.13],
      [0, 1.13, 0, 0.124],
    ],
    0.33,
  );
  c.line(ice, [
    [0, -2.49, 0, 0],
    [-0.065, -2.1, 0.04, 0.054],
    [-0.04, -0.8, 0.04, 0.054],
    [0.045, 1.13, 0.04, 0.052],
  ]);
  c.line(p.ink, [
    [0, 1.12, 0, 0.087],
    [0.05, 1.64, 0, 0.091],
    [0.1, 2.21, 0, 0.082],
  ]);
  c.oval(p.gold, [0, 1.13, 0], [0.39, 0.07, 0.105], -0.08);
  for (let i = 0; i < 6; i++)
    c.oval(p.ruby, [0.024 + i * 0.013, 1.36 + 0.14 * i, 0.08], [0.06, 0.044, 0.02], 0.63);
  c.oval(p.gold, [0.1, 2.21, 0], [0.124, 0.073, 0.1]);
  c.mount(sword);
  const slash = lightPlane(
    root,
    6.5,
    0.77,
    `
    float r=length(xy);
    float d=abs(xy.y-.63*xy.x+.12*xy.x*xy.x);
    vec3 c=vec3(.52,.91,1.);
    float alpha=(exp(-13.*d)+.54*exp(-3.4*d))*(1.-smoothstep(1.7,3.2,r));
  `,
    true,
  );
  const cord = group(sword, 0.1, 2.21, 0.17);
  c.line(p.ruby, [
    [0, 0, 0, 0.021],
    [-0.08, -0.34, 0, 0.024],
    [0, -0.76, 0, 0.015],
  ]);
  c.oval(p.gold, [0, -0.69, 0], [0.064, 0.067, 0.059]);
  c.mount(cord);
  const charm = winningCharm(cord, p, tiles);
  charm.tile.position.y = -0.98;
  return (t: number, card: Card) => {
    const cut = smooth(t, 0.12, 0.39);
    const grow = smooth(t, 0.22, 0.63);
    branches.scale.setScalar(smooth(t, 0.33, 0.53));
    flower.rotation.z = 0.27 * t + (1 - grow) * 1.1;
    blades.forEach((b, i) => {
      const u = smooth(t, 0.16 + i * 0.012, 0.4 + i * 0.015);
      b.scale.setScalar(u);
      b.rotation.x = 1.4 * (1 - u) + 0.12 * sin(8 * t + i);
    });
    sword.rotation.z = 2.4 - cut * 1.7 + 0.07 * sin(t * 7);
    sword.scale.setScalar(smooth(t, 0, 0.22));
    slash(t, sin(PI * smooth(t, 0.21, 0.51)));
    charm.show(card);
    cord.rotation.z = -sword.rotation.z - 0.27 + 0.26 * sin(t * 18) * (1 - 0.62 * grow);
    cord.scale.setScalar(grow);
    charm.tile.scale.setScalar(0.83);
  };
}

function fallingMoon(root: T.Group, p: Palette, tiles: RoundedTileFactory) {
  const moon = group(root);
  const orb = new T.Mesh(
    new T.SphereGeometry(1, 64, 40),
    new T.ShaderMaterial({
      vertexShader: `
      varying vec3 n,pt;
      void main(){
        pt=position;
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      varying vec3 n,pt;
      ${noise}
      void main(){
        vec3 v=normalize(n);
        float ash=cloud(pt.xy*4.+pt.z*1.7)+.24*cloud(pt.xy*24.);
        float sun=smoothstep(-.27,.06,dot(v,normalize(vec3(-.54,.68,-.46)))+.16*ash);
        vec3 c=mix(vec3(.009,.004,.044)+vec3(.046,.02,.13)*ash,
          vec3(.54,.58,1.)*(.12+1.44*ash),sun);
        c+=vec3(.55,.54,1.)*pow(1.-max(0.,v.z),3.);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  moon.add(orb);
  const halo = lightPlane(
    moon,
    4.8,
    -0.04,
    `
    float d=abs(length(xy)-1.);
    float a=atan(xy.y,xy.x);
    vec3 c=vec3(.57,.46,1.);
    float alpha=exp(-d*4.)*(.76+.21*cos(a*36.+time*8.))+exp(-d*54.);
  `,
    true,
  );
  const shards = new Carving();
  for (let i = 0; i < 7; i++) {
    for (const side of [-1, 1]) {
      const a = (i * tau) / 7 + side * 0.085;
      shards.add(
        side > 0 ? p.pearl : p.gold,
        new T.OctahedronGeometry(1).scale(0.047, 0.157, 0.055).translate(0, 1.29, 0).rotateZ(a),
      );
    }
  }
  const crown = group(moon);
  shards.ring(p.ivory, 1.138, 0.012);
  shards.mount(crown);
  const streaks = lightPlane(
    root,
    6,
    -0.64,
    `
    float x=xy.x-.017*sin(4.*xy.y+time*9.);
    float h=smoothstep(-.55,1.,xy.y)*(1.-smoothstep(1.8,2.99,xy.y));
    vec3 c=vec3(.49,.49,1.);
    float alpha=h*exp(-abs(x)*1.24)*(.18+.53*pow(abs(cos(12.*x+sin(8.*x))),14.));
  `,
    true,
  );
  const pool = group(root, 0, -1.13);
  const hit = lightPlane(
    pool,
    7,
    0.26,
    `
    float u=smoothstep(.49,.86,time);
    float r=length(xy*vec2(1.,3.9));
    float d=abs(r-2.88*u);
    float flash=exp(-length(xy)*2.8)*1.8*pow(1.-u,4.);
    vec3 c=vec3(.63,.68,1.);
    float alpha=flash+.65*exp(-7.*d)+.28*exp(-14.*abs(d-.42));
  `,
    true,
  );
  const charms = [-1, 1].map((side) => ({ side, ...winningCharm(root, p, tiles) }));
  return (t: number, card: Card) => {
    const fall = T.MathUtils.clamp((t - 0.18) / 0.32, 0, 1) ** 2;
    const impact = smooth(t, 0.5, 0.65);
    const rebound = sin(PI * impact);
    moon.position.y = 1.58 - 1.98 * fall + 0.56 * impact + 0.15 * rebound;
    moon.scale.setScalar(smooth(t, 0, 0.19) * (0.72 + 0.51 * fall - 0.14 * rebound));
    orb.rotation.y = t * 1.67;
    crown.rotation.z = 1.3 * t + fall * 0.71;
    crown.scale.setScalar(1 + 0.49 * rebound);
    halo(t, 1);
    streaks(t, fall * (1 - impact));
    hit(t, smooth(t, 0.48, 0.51) * (1 - smooth(t, 0.7, 0.87)));
    for (const { tile, show, side } of charms) {
      show(card);
      tile.position.set(side * (0.267 + 0.65 * (1 - impact)), -0.76, 1.29);
      tile.rotation.z = side * (-0.14 - 0.91 * (1 - impact));
      tile.scale.setScalar(impact * 0.95);
    }
  };
}

export function seatMagic(id: SeatMagic, root: T.Group, p: Palette, tiles: RoundedTileFactory) {
  const art = group(root);
  const snow = id === 'pure',
    lunar = id === 'seven';
  const play = (snow ? winterBloom : lunar ? fallingMoon : dawnCatch)(art, p, tiles);
  const tint = snow ? 'vec3(.14,.63,1.)' : lunar ? 'vec3(.46,.31,1.)' : 'vec3(1.,.44,.09)';
  const light = lightPlane(
    root,
    11,
    -1.23,
    `
    vec3 tint=${tint};
    float r=length(xy);
    float x=xy.x/max(.2,2.66-.39*xy.y);
    float beam=(1.-smoothstep(.62,1.,abs(x)))*smoothstep(-1.6,.8,xy.y)*(1.-smoothstep(2.3,5.45,xy.y));
    float disk=1.-smoothstep(1.6,3.06,r);
    float spoke=.5+.5*cos(36.*atan(xy.y,xy.x)+time*6.);
    vec3 c=mix(tint,vec3(.002,.006,.03)+tint*(.31+.13*spoke)*exp(-abs(r-1.38)*1.74),disk);
    float alpha=.97*disk+(1.-disk)*beam*(.23+.06*cos(32.*x+time*6.));
  `,
  );
  const motes = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    snow ? p.pearl : lunar ? p.ivory : p.fire,
    66,
  );
  motes.frustumCulled = false;
  art.add(motes);
  const pose = new T.Object3D();
  return (t: number, card: Card) => {
    const fade = smooth(t, 0, 0.12) * (1 - smooth(t, 0.86, 1));
    light(t, fade);
    art.scale.setScalar(fade * 0.91);
    play(t, card);
    for (let i = 0; i < motes.count; i++) {
      const a = i * 2.4 + t * 1.8;
      const u = (i * 0.43 + t * (0.72 + (i % 5) * 0.1)) % 1;
      const launch = lunar && i % 2 === 0;
      const v = T.MathUtils.clamp((t - 0.49) / 0.38, 0, 1);
      const x = cos(a) * (1.52 + (i % 9) * 0.159);
      pose.position.set(
        launch ? x * v : x,
        launch ? -1 + v * (1 - v) * (5 + (i % 7)) : (snow ? -1 : 1) * (u - 0.5) * 4.61,
        sin(i * 58 + t * 7),
      );
      const k = (0.014 + (i % 5) * 0.012) * sin(PI * (launch ? v : u));
      pose.scale.set(k, k * (launch ? 3.7 : 1.47), k);
      pose.rotation.z = launch ? -x * 0.31 : a;
      pose.updateMatrix();
      motes.setMatrixAt(i, pose.matrix);
    }
    motes.instanceMatrix.needsUpdate = true;
  };
}
