import * as T from 'three';
import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js';
import { Carving, finish, group, smooth, tau, type Palette } from './carving';
import { jadeLotus, lotusPad } from './jadeLotus';

const { sin, cos, PI } = Math;
const waterLevel = 0.674;

// 水边的顶点向下卷回桌面，波峰和高光跟着起跳、入水两处波源移动。
function lake(root: T.Group, fishing: boolean) {
  const geometry = new ParametricGeometry(
    (u, v, out) => {
      const a = u * tau;
      const radius = (1 + 0.035 * sin(5 * a) + 0.023 * cos(9 * a)) * v;
      out.set(3.54 * radius * cos(a), waterLevel - 0.71 * v ** 15, 1.43 * radius * sin(a));
    },
    128,
    52,
  );
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { time: { value: 0 }, fishing: { value: Number(fishing) } },
    vertexShader: `
      uniform float time, fishing;
      varying vec3 pt;
      varying float radius, crest;
      float pulse(vec2 p,float start) {
        float t = time-start;
        float r = length(p) - t*5.3;
        return sin(20.*r)*exp(-abs(r)*2.)*smoothstep(0.,.05,t)*(1.-smoothstep(.12,.38,t));
      }
      void main(){
        vec3 p=position;
        radius=uv.y;
        crest=mix(pulse(p.xz,.26),pulse(p.xz+vec2(1.35,0.),.235)+pulse(p.xz-vec2(1.37,0.),.72),fishing);
        p.y+=.069*crest+.018*sin(p.x*5.+time*16.)*cos(p.z*6.-time*12.);
        pt=p;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 pt;
      varying float radius,crest;
      uniform float time;
      void main(){
        vec2 p=pt.xz;
        float shimmer=sin(9.*p.x+time*9.+sin(p.y*16.))+sin(24.*p.y-time*14.+2.*cos(p.x*6.));
        vec3 c=mix(vec3(.003,.061,.11),vec3(.018,.46,.41),.16+.51*radius+.14*sin(2.*p.x+p.y)+.07*shimmer);
        float caustic=pow(max(0.,shimmer*.5),10.);
        c+=vec3(.53,.87,.76)*(.24*caustic+.67*max(0.,crest)+.24*exp(-abs(radius-.916)*120.));
        c*=.13+.87*smoothstep(.1,.7,pt.y);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  root.add(new T.Mesh(geometry, material));
  const rim = new Carving();
  const moss = finish(0x0e3025, 0x409744, 0x97c45b, 0.23);
  const rock = finish(0x14282a, 0x59736a, 0xcbd1a9, 0.37);
  for (let i = 0; i < 95; i++) {
    const a = i * 2.4;
    const r = 0.962 + 0.032 * sin(5 * a) + 0.026 * cos(9 * a);
    const x = 3.54 * r * cos(a),
      z = 1.43 * r * sin(a);
    if (sin(6 * a) < -0.46) continue;
    const size = 0.11 + 0.12 * cos(44 * i) ** 2;
    rim.add(
      rock,
      new T.DodecahedronGeometry(size, 1).scale(1.38, 1.25, 1.04).rotateY(a).translate(x, 0.29, z),
    );
    if (i % 2) continue;
    for (let j = -2; j <= 2; j++) {
      const h = 0.58 + 0.18 * cos(i * 57 + j);
      rim.line(moss, [
        [x, 0.22, z, 0],
        [x + j * 0.031, h - 0.04, z, 0.044],
        [x + 0.12 * j, h + 0.18, z + 0.15 * sin(a + j), 0],
      ]);
    }
  }
  rim.mount(root);
  return material.uniforms.time;
}

function koi(root: T.Group, p: Palette) {
  const fish = group(root);
  const scales = finish(
    0x8a0814,
    0xff3012,
    0xffc270,
    0.8,
    `
    float row=floor(vUv.x*17.);
    vec2 s=fract(vec2(vUv.x*17.,vUv.y*19.+.5*mod(row,2.)))-.5;
    float band=sin(15.*vUv.y+3.*sin(6.28*vUv.x))+cos(14.*vUv.x+12.*vUv.y);
    c=mix(c,vec3(1.,.78,.54),.95*smoothstep(1.18,1.4,band));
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
  const tail = fin(-0.78, 0, 0, 0.63, 1.06, 0.52);
  const wings = [-1, 1].map((side) => fin(0.29, -0.1, 0.23 * side, 0.24, 0.7));
  const dorsal = fin(0.12, 0.32, 0, 0.19, 0.83);
  dorsal.rotation.z = -0.22;
  const original = skin.attributes.position.clone();
  const point = new T.Vector3();
  return (t: number) => {
    const u = T.MathUtils.clamp((t - 0.18) / 0.62, 0, 1);
    // 顶点附近减速，入水时先低头、再甩尾。
    const q = 0.5 + 0.48 * (u - 0.5) + 0.26 * (2 * u - 1) ** 3;
    const arc = sin(PI * q);
    fish.visible = u > 0 && u < 1;
    fish.position.set(-1.97 + 3.95 * q, waterLevel - 1.67 + 3.64 * arc, 0.31 * sin(tau * q));
    fish.rotation.set(
      -0.34 + 0.39 * sin(tau * q),
      -0.27 * cos(tau * q),
      Math.atan2(8.6 * cos(PI * q), 4),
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
    return point.set(0.94, 0, 0).applyQuaternion(fish.quaternion).add(fish.position);
  };
}

function angling(root: T.Group, p: Palette) {
  const swim = koi(root, p);
  const rod = group(root, -3.12, 0.83, -0.3);
  const c = new Carving();
  c.line(p.bronze, [
    [0, 0, 0, 0.064],
    [0.28, 1.56, 0, 0.04],
    [0.93, 2.57, 0, 0.026],
    [1.82, 2.92, 0, 0.012],
  ]);
  for (let i = 0; i < 5; i++)
    c.oval(i % 2 ? p.ink : p.gold, [0.023 * i, 0.11 * i, 0], [0.074, 0.06, 0.074]);
  c.mount(rod);
  const hook = group(root);
  c.line(p.ivory, [
    [0, 0.38, 0, 0.02],
    [0, 0.05, 0, 0.02],
    [0.085, 0, 0, 0.019],
    [0.17, 0.12, 0, 0],
  ]);
  c.oval(p.ruby, [0, 0.48, 0], [0.066, 0.16, 0.066]);
  c.oval(p.ivory, [0, 0.57, 0], [0.061, 0.055, 0.061]);
  c.mount(hook);
  const line = new T.Mesh(new T.CylinderGeometry(0.009, 0.009, 1, 6), p.pearl);
  root.add(line);
  const tip = new T.Vector3(),
    diff = new T.Vector3();
  const spray = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), p.pearl, 60);
  spray.frustumCulled = false;
  root.add(spray);
  const drop = new T.Object3D();
  return (t: number) => {
    const mouth = swim(t);
    const withdraw = 1 - smooth(t, 0.56, 0.72);
    rod.scale.setScalar(withdraw);
    const lift = smooth(t, 0.23, 0.42);
    const release = smooth(t, 0.43, 0.57);
    rod.rotation.z = 0.16 * release - 0.32 * sin(PI * lift);
    tip
      .set(1.82, 2.92, 0)
      .multiplyScalar(withdraw)
      .applyQuaternion(rod.quaternion)
      .add(rod.position);
    hook.position.set(-1.34, 0.56 + 0.075 * sin(t * 59), 0).lerp(mouth, smooth(t, 0.21, 0.256));
    hook.position.lerp(diff.set(tip.x + 0.4 * sin(31 * t), tip.y - 1.02, tip.z), release);
    diff.subVectors(tip, hook.position);
    line.position.copy(hook.position).addScaledVector(diff, 0.5);
    line.scale.y = diff.length();
    line.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP, diff.normalize());
    hook.scale.setScalar(withdraw);
    line.scale.x = line.scale.z = withdraw;
    for (let i = 0; i < 60; i++) {
      const hit = i >= 30;
      const age = T.MathUtils.clamp((t - (hit ? 0.684 : 0.225) - 0.004 * (i % 8)) / 0.21, 0, 1);
      const a = i * 2.4,
        r = age * (0.65 + 0.12 * (i % 7));
      const k = sin(PI * age) * (0.035 + 0.009 * (i % 6));
      drop.position.set(
        (hit ? 1.29 : -1.32) + r * cos(a),
        waterLevel + 4 * age * (1 - age) * (0.43 + 0.11 * (i % 9)),
        r * sin(a) * 0.69,
      );
      drop.scale.set(k, k * 1.68, k);
      drop.updateMatrix();
      spray.setMatrixAt(i, drop.matrix);
    }
    spray.instanceMatrix.needsUpdate = true;
  };
}

export function pond(root: T.Group, p: Palette, fishing: boolean) {
  const time = lake(root, fishing);
  const template = lotusPad(p);
  const pads = Array.from({ length: fishing ? 6 : 12 }, (_, i) => {
    const leaf = template.clone();
    const a = (tau * i) / (fishing ? 6 : 12) + 0.26;
    const x = fishing ? (i % 2 ? 1 : -1) * (2.25 + 0.45 * cos(i * 4)) : 2.35 * cos(a);
    const z = fishing ? 0.77 * sin(i * 2.5) : 0.89 * sin(a);
    leaf.position.set(x, waterLevel, z);
    root.add(leaf);
    return leaf;
  });
  const lotus = group(root);
  const blossom = fishing ? undefined : jadeLotus(lotus, p, true);
  const fish = fishing ? angling(root, p) : undefined;
  return (t: number, actor: number) => {
    time.value = t;
    const yaw = (actor * PI) / 2;
    root.rotation.y = yaw;
    root.position.set(3.26 * sin(yaw), 0, 3.26 * cos(yaw));
    const grow = smooth(t, 0, 0.19) * (1 - smooth(t, 0.86, 1));
    root.scale.set(0.12 + 0.88 * grow, grow, grow);
    pads.forEach((leaf, i) => {
      const scale = (fishing ? 0.4 : 0.55) + 0.17 * sin(7 * i);
      leaf.scale.setScalar(scale * smooth(t, 0.05 + (i % 4) * 0.025, 0.32));
      leaf.rotation.set(
        -PI / 2 + 0.09 * cos(t * 10 + i),
        i * 2.4 + 0.1 * sin(t * 7 + i),
        0.08,
        'YXZ',
      );
      leaf.position.y = waterLevel + 0.03 + 0.03 * sin(10 * t + i);
    });
    lotus.position.y = waterLevel + 0.18 + 0.21 * smooth(t, 0.15, 0.45);
    lotus.rotation.x = -PI / 2;
    lotus.scale.setScalar(0.59 * smooth(t, 0.09, 0.32));
    blossom?.update(smooth(t, 0.07, 0.89));
    if (grow > 0) fish?.(t);
  };
}
