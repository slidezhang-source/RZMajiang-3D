import * as T from 'three';
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js';
import { Carving, finish, group, smooth, tau, type Palette } from './carving';
import { winningCharm, lightPlane } from './magicStage';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import type { Card } from '@engine/types/card';

const { sin, cos, PI } = Math;

function koi(root: T.Group, p: Palette) {
  const fish = group(root);
  const scales = finish(
    0x9a300a,
    0xffad15,
    0xfff9b6,
    0.8,
    `
    float row=floor(vUv.x*17.);
    vec2 s=fract(vec2(vUv.x*17.,vUv.y*19.+.5*mod(row,2.)))-.5;
    float band=sin(15.*vUv.y+3.*sin(6.28*vUv.x))+cos(14.*vUv.x+12.*vUv.y);
    c=mix(c,vec3(1.,.91,.65),.95*smoothstep(1.18,1.4,band));
    c+=vec3(.29,.15,.045)*smoothstep(.37,.49,length(s))*smoothstep(.1,.4,vUv.x);
  `,
  );
  const skin = new ParametricGeometry(
    (u, v, o) => {
      const r = sin(PI * u) ** 0.57 * (1.36 - 0.78 * u);
      o.set(0.94 - 1.91 * u, 0.41 * r * cos(tau * v), 0.338 * r * sin(tau * v));
    },
    52,
    32,
  );
  fish.add(new T.Mesh(skin, scales));
  const c = new Carving();
  const black = new T.MeshBasicMaterial({ color: 0x130b0b });
  for (const side of [-1, 1]) {
    c.oval(p.ivory, [0.61, 0.086, 0.246 * side], [0.106, 0.106, 0.079]);
    c.oval(black, [0.63, 0.096, 0.294 * side], [0.073, 0.078, 0.064]);
    c.oval(p.pearl, [0.654, 0.132, 0.346 * side], [0.023, 0.023, 0.019]);
    c.line(p.gold, [
      [0.85, -0.05, 0.109 * side, 0.016],
      [0.94, -0.13, 0.23 * side, 0.012],
      [0.77, -0.25, 0.32 * side, 0],
    ]);
    c.line(p.gold, [
      [0.32, 0.32, 0.14 * side, 0.012],
      [0.22, 0.05, 0.336 * side, 0.019],
      [0.32, -0.3, 0.17 * side, 0.005],
    ]);
  }
  c.add(p.bronze, new T.TorusGeometry(0.087, 0.029, 8, 30).rotateY(PI / 2).translate(0.91, 0, 0));
  c.mount(fish);
  const finMat = finish(
    0xab1814,
    0xff6631,
    0xffecd0,
    0.7,
    `
    c=mix(c,vec3(1.,.83,.57),.75*pow(vUv.y,3.)+.29*pow(abs(cos(41.*vUv.x)),16.));
  `,
  );
  function fin(x: number, y: number, z: number, span: number, length: number, fork = 0) {
    const g = new ParametricGeometry(
      (u, v, o) => {
        const a = 2 * u - 1;
        const l = length * (1 - fork * (1 - Math.abs(a)) + 0.05 * sin(8 * u));
        o.set(-v * l, a * span * (0.08 + 0.92 * v ** 1.3), 0.12 * v * sin(PI * u));
      },
      32,
      12,
    );
    const mesh = new T.Mesh(g, finMat);
    mesh.position.set(x, y, z);
    fish.add(mesh);
    return mesh;
  }
  const tail = fin(-0.78, 0, 0, 0.79, 1.25, 0.49);
  const wings = [-1, 1].map((side) => fin(0.29, -0.1, 0.23 * side, 0.24, 0.7));
  const dorsal = fin(0.12, 0.32, 0, 0.19, 0.83);
  dorsal.rotation.z = -0.22;
  const original = skin.attributes.position.clone();
  const point = new T.Vector3();
  return (t: number) => {
    const leap = smooth(t, 0.09, 0.48);
    const dive = smooth(t, 0.53, 0.83);
    const q = 0.51 * leap + 0.49 * dive;
    fish.scale.setScalar(1.17 * smooth(t, 0.09, 0.24) * (1 - smooth(t, 0.68, 0.83)));
    fish.position.set(-1.92 + 3.84 * q, -1.05 + 2.06 * sin(PI * q), 0.23 * sin(tau * q));
    fish.rotation.set(
      -0.16 + 0.32 * sin(tau * q),
      -0.24 * cos(tau * q),
      0.94 * cos(PI * q) + 0.1 * sin(19 * t),
      'YZX',
    );
    const flick = sin(t * 27 + 0.4);
    tail.rotation.y = 0.65 * flick;
    tail.rotation.z = 0.17 * sin(24 * t);
    wings.forEach((f, i) => {
      f.rotation.x = 1.18;
      f.rotation.y = (i ? 1 : -1) * (0.83 + 0.28 * sin(t * 29));
    });
    const pos = skin.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const k = skin.attributes.uv.getX(i);
      pos.setZ(i, original.getZ(i) + 0.175 * sin(t * 27 + 3 * k) * sin(PI * k) ** 2);
    }
    pos.needsUpdate = true;
    skin.computeVertexNormals();
    return point
      .set(0.94 * fish.scale.x, 0, 0)
      .applyQuaternion(fish.quaternion)
      .add(fish.position);
  };
}

// 鱼跃出朝阳，带出一张和牌。落水前牌坠脱钩，单独悬停一拍。
export function dawnCatch(root: T.Group, p: Palette, tiles: RoundedTileFactory) {
  const swim = koi(root, p);
  const charm = winningCharm(root, p, tiles);
  const thread = new T.Mesh(new T.CylinderGeometry(0.014, 0.014, 1, 8), p.ivory);
  root.add(thread);
  const disk = group(root, 0, 0.24, -0.62);
  const c = new Carving();
  c.ring(p.gold, 1.54, 0.034);
  c.ring(p.ivory, 1.63, 0.012);
  c.mount(disk);
  for (let i = 0; i < 32; i++) {
    const a = (i * tau) / 32;
    c.add(
      p.gold,
      new T.OctahedronGeometry(0.051)
        .scale(0.58, i % 4 ? 1.3 : 3.1, 0.6)
        .translate(0, 1.72, 0)
        .rotateZ(a),
    );
  }
  c.mount(disk);
  const sunrise = lightPlane(
    disk,
    5,
    -0.06,
    `
    float r=length(xy);
    float d=abs(r-1.52);
    float a=atan(xy.y,xy.x);
    vec3 c=mix(vec3(.97,.12,.013),vec3(1.,.85,.24),smoothstep(-1.,1.5,xy.y));
    c+=.46*exp(-d*12.)+.18*pow(abs(sin(a*16.+time)),8.);
    float alpha=.87*(1.-smoothstep(1.43,1.55,r));
  `,
  );
  const surf = lightPlane(
    root,
    6.6,
    -0.29,
    `
    vec2 q=xy-vec2(0.,-1.06);
    q.y*=3.8;
    float r=length(q);
    float current=mist(vec2(4.*q.x,9.*q.y+time*10.));
    float foam=sin(12.*r-time*30.+sin(q.x*5.)+2.*current)*.5+.5;
    vec3 c=mix(vec3(.008,.17,.3),vec3(.05,.42,.47),foam*current);
    c+=vec3(1.,.64,.22)*pow(foam,8.)*current*.76;
    float alpha=(1.-smoothstep(1.9,2.83,r))*.95;
  `,
  );
  const spray = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), p.celadon, 54);
  spray.frustumCulled = false;
  root.add(spray);
  const drop = new T.Object3D();
  return (t: number, card: Card) => {
    const mouth = swim(t);
    const lift = smooth(t, 0.18, 0.42);
    const release = smooth(t, 0.49, 0.72);
    disk.scale.setScalar(0.6 + 0.4 * smooth(t, 0, 0.35));
    disk.rotation.z = -0.25 + t * 0.49;
    sunrise(t, 1);
    surf(t, 1);
    charm.show(card);
    const length = 0.67 * lift;
    thread.scale.y = length;
    thread.position.copy(mouth);
    thread.position.y -= length / 2;
    thread.visible = t < 0.6;
    thread.scale.x = thread.scale.z = 1 - smooth(t, 0.5, 0.6);
    const tile = charm.tile;
    tile.position.copy(mouth);
    tile.position.y -= length + 0.39 * lift;
    tile.position.lerp(drop.position.set(0, 0.15, 0.83), release);
    tile.rotation.set(0, (1 - lift) * PI, 0.24 * sin(t * 19) * (1 - release));
    tile.scale.setScalar(lift * (1.23 + 0.68 * release));
    for (let i = 0; i < spray.count; i++) {
      const side = i % 2 ? 1 : -1;
      const u = T.MathUtils.clamp((t - (side > 0 ? 0.69 : 0.1) - (i % 6) * 0.009) / 0.24, 0, 1);
      const size = sin(PI * u) * (0.022 + (i % 4) * 0.014);
      drop.position.set(
        side * 1.69 + u * cos(i * 7) * 1.46,
        -1.12 + 4 * u * (1 - u) * (0.42 + 0.19 * (i % 7)),
        sin(i) * u,
      );
      drop.scale.set(size, size * 1.8, size);
      drop.updateMatrix();
      spray.setMatrixAt(i, drop.matrix);
    }
    spray.instanceMatrix.needsUpdate = true;
  };
}
