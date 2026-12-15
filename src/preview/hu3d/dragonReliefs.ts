import { tableReveal } from './tableSurface';
import { dragonWater } from './dragonWater';
import * as T from 'three';
import { Carving, finish, group, palette, smooth, type Palette } from './carving';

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

const { sin, cos, PI } = Math;
const up = new T.Vector3(0, 1, 0);

// 用同一条空间曲线按弧长采样头、脊和尾，避免转弯时龙身伸缩。
function flyingBody(root: T.Group, p: Palette, shortSwim: boolean) {
  // 清龙七沿着水面掠过半圈再正面升起，地龙的路径则完整绕场。
  const points = shortSwim
    ? [
        [-3, -1.5, -1],
        [-3.4, 0.5, -1.4],
        [-2.4, 0.94, -2.5],
        [0.18, 0.58, -3],
        [2.93, 0.32, -1.9],
        [3.11, 0.52, 0.09],
        [1.67, 0.89, 0.96],
        [0, 1.38, 0.76],
        [0, 2.92, 0.35],
      ]
    : [
        [0, -2, 0],
        [0, 1, 0],
        [-1.7, 3.6, 1.3],
        [-4.25, 3.3, 0.6],
        [-4.52, 2.16, -2.44],
        [-2.5, 3.12, -4.42],
        [0.26, 4.42, -4.12],
        [3.4, 3.26, -3.18],
        [4.66, 2.34, 0.16],
        [3.05, 3.5, 2.73],
        [0.6, 2.33, 2.98],
        [-2.75, 1.44, 2.05],
        [-3.35, 2, -1.56],
        [-1.01, 2.16, -2.79],
        [0.28, 2.8, -1.15],
        [0, 3.12, 1.1],
      ];
  const path = new T.CatmullRomCurve3(points.map((v) => new T.Vector3(...v)));
  const count = 144,
    sides = 24;
  const tube = new T.TubeGeometry(path, count, 1, sides, false);
  const skin = p.bronze.clone();
  skin.fragmentShader = skin.fragmentShader.replace(
    'gl_FragColor =',
    `
    vec2 tile=vec2(vUv.x*31.,vUv.y*13.);
    tile.x+=.5*mod(floor(tile.y),2.);
    vec2 cell=fract(tile)-.5;
    float edgeDist=abs(cell.x-.27+1.7*cell.y*cell.y);
    c*=.72+.22*cos(cell.y*5.)-.24*cell.x;
    c=mix(c,light,.82*(1.-smoothstep(.012,.09,edgeDist)));
    c=mix(c,light,.38*smoothstep(.82,1.,sin(vUv.y*6.283)));
    gl_FragColor =`,
  );
  const body = new T.Mesh(tube, skin);
  body.frustumCulled = false;
  root.add(body);
  const fins = new T.InstancedMesh(
    new T.ConeGeometry(0.13, 0.48, 7).translate(0, 0.22, 0),
    p.gold,
    36,
  );
  fins.frustumCulled = false;
  root.add(fins);
  const center = new T.Vector3(),
    tangent = new T.Vector3(),
    axis = new T.Vector3(),
    normal = new T.Vector3();
  const node = new T.Object3D();
  const orientation = new T.Matrix4(),
    origin = new T.Vector3();
  const radial = new T.Vector3();
  const centers = Array.from({ length: count + 1 }, () => new T.Vector3());
  const pos = tube.attributes.position,
    norm = tube.attributes.normal;
  return {
    skin,
    update(progress: number, head: T.Group, face: number, swimming: boolean, exit: number) {
      const length = (shortSwim ? 0.72 : 0.55) - 0.06 * face;
      for (let i = 0; i <= count; i++) {
        const k = i / count;
        const u = Math.max(0, progress - k * length);
        path.getPointAt(u, centers[i]);
        if (swimming && !shortSwim) {
          // 半潜游动，龙背两次出水。收势时抬头靠近镜头。
          const rise = smooth(u, 0.02, 0.11);
          const crest = 1.12 + 1.04 * sin(u * PI * 5.6 - 0.41);
          centers[i].y = T.MathUtils.lerp(-1.45, crest, rise) + smooth(u, 0.76, 1) * (3.12 - crest);
        }
        // 收势时将后半圈盘到头后，留出正面的龙须与口鼻。
        centers[i].z -= face * (shortSwim ? 1.55 : 5.3) * smooth(k, 0.05, 0.38);
      }
      head.position.copy(centers[0]);
      tangent.subVectors(centers[0], centers[1]);
      if (tangent.lengthSq() < 1e-8) path.getTangentAt(progress, tangent);
      else tangent.normalize();
      for (let i = 0; i <= count; i++) {
        const k = i / count;
        center.copy(centers[i]);
        if (i > 0 && centers[i - 1].distanceToSquared(center) > 1e-8) {
          tangent.subVectors(centers[i - 1], centers[Math.min(count, i + 1)]).normalize();
        }
        if (!i) {
          head.quaternion.setFromRotationMatrix(orientation.lookAt(tangent, origin, up));
          axis.set(1, 0, 0);
          if (Math.abs(tangent.y) < 0.96) axis.crossVectors(tangent, up).normalize();
        }
        // 平行移动截面，竖直上冲时保持鬃鳍连续。
        normal.crossVectors(axis, tangent).normalize();
        axis.crossVectors(tangent, normal).normalize();
        const radius = exit * (0.435 + 0.12 * face) * (1 - 0.46 * k) * (1 - smooth(k, 0.73, 1));
        for (let j = 0; j <= sides; j++) {
          const a = (j * 2 * PI) / sides,
            idx = i * (sides + 1) + j;
          radial.copy(axis).multiplyScalar(cos(a)).addScaledVector(normal, sin(a));
          pos.setXYZ(
            idx,
            center.x + radius * radial.x,
            center.y + radius * radial.y,
            center.z + radius * radial.z,
          );
          norm.setXYZ(idx, radial.x, radial.y, radial.z);
        }
        if (i % 4 === 0 && i < count) {
          node.position.copy(center).addScaledVector(normal, radius * 0.91);
          node.quaternion.setFromUnitVectors(
            up,
            radial.copy(normal).addScaledVector(tangent, -0.68).normalize(),
          );
          node.scale.setScalar(radius * 2.8);
          node.updateMatrix();
          fins.setMatrixAt(i / 4, node.matrix);
        }
      }
      pos.needsUpdate = norm.needsUpdate = fins.instanceMatrix.needsUpdate = true;
    },
  };
}

function eruption(root: T.Group, earth: boolean) {
  const floor = finish(
    0x180b0a,
    earth ? 0x845036 : 0x451418,
    0xefad60,
    0.18,
    `
    vec2 xy=(vUv-.5)*25.;
    float r=length(xy);
    float a=atan(xy.y,xy.x);
    float fissure=abs(sin(a*7.+.6*sin(r*4.)+.26*cos(r*13.+a*6.)));
    float grain=sin(xy.x*62.)*cos(xy.y*47.);
    c*=.21+.08*grain+.54*exp(-.08*r*r);
    c+=vec3(1.,.285,.016)*(.84*exp(-fissure*28.)+.17*exp(-fissure*4.))*exp(-.26*r);
    c+=vec3(.83,.13,.015)*exp(-abs(r-1.3)*3.);
    c=mix(c,vec3(.125,.02,.012),smoothstep(5.,12.,r));
  `,
  );
  floor.transparent = true;
  floor.uniforms.reveal = { value: 0 };
  floor.fragmentShader = tableReveal + floor.fragmentShader;
  floor.fragmentShader = floor.fragmentShader.replace(
    'vec4(c,1.)',
    'vec4(c,deskCoverage(xy)*(1.-smoothstep(7.8,12.2,r)))',
  );
  const ground = new T.PlaneGeometry(25, 25, 104, 104).rotateX(-PI / 2);
  const pos = ground.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      r = Math.hypot(x, z);
    pos.setY(
      i,
      0.12 * sin(x * 4) * cos(z * 9) +
        0.17 * sin(i * 356) +
        0.32 * Math.exp(-((r - 1.45) ** 2) * 4),
    );
  }
  ground.computeVertexNormals();
  const land = new T.Mesh(ground, floor);
  land.renderOrder = -5;
  root.add(land);
  const gravel = new T.InstancedMesh(
    new T.DodecahedronGeometry(1),
    new T.MeshStandardMaterial({ flatShading: true }),
    84,
  );
  const sparks = new T.InstancedMesh(
    new T.SphereGeometry(1, 7, 4),
    new T.MeshBasicMaterial({ color: 0xffbe55 }),
    160,
  );
  root.add(sparks, gravel);
  gravel.visible = earth;
  sparks.frustumCulled = gravel.frustumCulled = false;
  const stone = new T.Object3D();
  for (let i = 0; i < gravel.count; i++)
    gravel.setColorAt(i, new T.Color([0x3b2018, 0x874928, 0x663426, 0xac6737][i % 4]));
  return (t: number, fade: number) => {
    floor.uniforms.reveal.value = fade;
    land.scale.y = 0.001 + 0.999 * smooth(fade, 0.4, 1);
    for (let i = 0; earth && i < gravel.count; i++) {
      const age = smooth(t, 0.12 + (i % 9) * 0.006, 0.42 + (i % 13) * 0.009);
      const r = 0.45 + age * (1.13 + (i % 17) * 0.25),
        a = i * 2.4;
      const size = (0.068 + 0.025 * (i % 8)) * fade;
      stone.position.set(
        r * cos(a),
        -0.28 + 0.33 * age + age * (1 - age) * (5 + (i % 11)),
        r * sin(a),
      );
      stone.rotation.set(i + age * 6, age * 11, i * 12);
      stone.scale.set(size * 1.6, size, size * 1.24);
      stone.updateMatrix();
      gravel.setMatrixAt(i, stone.matrix);
    }
    for (let i = 0; i < sparks.count; i++) {
      const u = (t * 1.53 + i * 0.637512) % 1;
      const a = i * 1.358 + u * 1.25,
        r = 1.2 + (i % 15) * 0.26 + sin(u * 7 + i) * 0.48;
      const size = 0.029 * sin(PI * u) * fade;
      stone.position.set(cos(a) * r, u * 6, sin(a) * r);
      stone.rotation.set(0.2, 0, 0.33 * sin(i + u * 9));
      stone.scale.set(size, 3 * size, size);
      stone.updateMatrix();
      sparks.setMatrixAt(i, stone.matrix);
    }
    sparks.instanceMatrix.needsUpdate = gravel.instanceMatrix.needsUpdate = true;
  };
}

// 火龙的鬃毛外圈随火舌起伏。
function fireCrown(head: T.Group) {
  const shader = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `
      uniform float time;
      varying vec2 st;
      void main(){
        st=uv;
        float a=uv.x*6.2831853;
        float wave=sin(11.*a+time*17.)*.18+.29*sin(18.*a-time*31.)+.18*cos(31.*a+time*12.);
        float r=1.13+uv.y*(1.65+wave);
        a+=uv.y*.34+sin(time*18.+a*7.+uv.y*5.)*.08*uv.y;
        vec3 pos=vec3(r*cos(a),r*sin(a),-.61-.4*uv.y+.23*sin(9.*a));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      uniform float time;
      void main(){
        float f=.45+.22*sin(st.x*81.68+time*17.)+.16*sin(st.x*213.6-time*23.+st.y*5.)+.13*cos(st.x*301.59+st.y*7.);
        float k=1.-smoothstep(f-.16,f+.29,st.y);
        vec3 c=mix(vec3(1.,.038,.002),vec3(1.,.53,.01),k*k);
        gl_FragColor=vec4(c,k*(1.-st.y));
        #include <colorspace_fragment>
      }`,
  });
  const corona = new T.Mesh(new T.PlaneGeometry(2, 2, 196, 15), shader);
  corona.frustumCulled = false;
  head.add(corona);
  return (t: number) => {
    corona.visible = t > 0.235;
    corona.scale.setScalar(smooth(t, 0.235, 0.43));
    shader.uniforms.time.value = t;
  };
}

export function dragonFlight(root: T.Group, earth: boolean) {
  const p = palette();
  if (!earth) {
    p.bronze.uniforms.body.value.setHex(0xff2d07);
    p.gold.uniforms.body.value.setHex(0xff8011);
    p.red.uniforms.body.value.setHex(0xc20702);
  }
  const head = group(root);
  const animate = earthMask(head, p);
  const trail = group(root);
  const body = flyingBody(trail, p, !earth);
  const ground = group(root);
  const pool = group(root);
  const burst = eruption(ground, earth);
  const ripple = dragonWater(pool);
  const fire = earth ? undefined : fireCrown(head);
  const rays = group(root);
  const light = new T.MeshBasicMaterial({
    color: 0xffda78,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  const beams = new Carving();
  for (let i = 0; i < 44; i++) {
    const length = 2 + (i % 7) * 0.62;
    beams.add(
      light,
      new T.ConeGeometry(0.047, length, 5).translate(0, length / 2 + 1, 0).rotateZ(i * 2.4),
    );
  }
  beams.mount(rays);
  const colors: { color: T.Color; base: T.Color; water: T.Color; jade: T.Color }[] = [];
  function pair(mat: T.ShaderMaterial, target: T.ShaderMaterial, water: number[]) {
    for (const [i, name] of ['dark', 'body', 'light'].entries()) {
      const color = mat.uniforms[name].value as T.Color;
      colors.push({
        color,
        base: color.clone(),
        water: new T.Color(water[i]),
        jade: target.uniforms[name].value,
      });
    }
  }
  const blue = [0x02183c, 0x1174ca, 0x96edff];
  pair(p.bronze, p.jade, blue);
  pair(p.ink, p.deepJade, [0x010819, 0x02274d, 0x226fbc]);
  pair(p.red, p.deepJade, [0x020c26, 0x073c94, 0x79cfff]);
  pair(p.gold, p.celadon, [0x0d467e, 0x44cdff, 0xf4ffff]);
  pair(p.ivory, p.pearl, [0x448cc4, 0xe5fcff, 0xffffff]);
  pair(p.fire, p.pearl, [0x0a436a, 0xbdfdff, 0xffffff]);
  pair(body.skin, p.jade, blue);
  const gold = new T.Color(3.6, 1.84, 0.42);
  return (t: number, fade: number, pure: boolean, camera: T.Camera) => {
    const phase = Math.max(0, (t - 0.118) * (pure ? 1.32 : 1.14));
    ground.visible = !pure;
    pool.visible = pure;
    if (!pure) burst(phase, fade);
    trail.visible = earth || pure;
    animate(trail.visible ? 0.35 + phase * 0.65 : phase * 0.72);
    if (trail.visible) {
      const face = earth ? smooth(phase, 0.59, 0.754) : smooth(phase, 0.43, 0.72);
      const travel = T.MathUtils.clamp((phase - 0.1) / 0.673, 0, 1);
      const progress = travel + travel * travel * (1 - travel) * 0.74;
      body.update(progress, head, face, pure, 1 - smooth(t, 0.86, 0.97));
      head.quaternion.slerp(camera.quaternion, face);
      head.scale.setScalar(
        (0.595 + (earth ? 0.69 : 0.995) * face) *
          smooth(phase, 0.122, 0.205) *
          (1 - smooth(t, 0.89, 1)),
      );
    } else {
      const rise = smooth(phase, 0.16, 0.63);
      head.position.set(0, -1.5 + 4.42 * rise + 0.11 * sin(t * 11), 0.35);
      head.quaternion.copy(camera.quaternion);
      head.scale.setScalar((0.8 + 0.79 * rise) * fade);
    }
    if (pure) ripple(phase, fade, head.position);
    const jade = pure ? smooth(t, 0.709, 0.794) : 0;
    const flash = sin(PI * jade);
    fire?.(pure ? 0 : phase);
    colors.forEach(({ color, base, water, jade: target }) =>
      color
        .copy(pure ? water : base)
        .lerp(target, jade)
        .lerp(gold, flash * 0.84),
    );
    rays.position.copy(head.position);
    rays.quaternion.copy(camera.quaternion);
    rays.scale.setScalar(0.55 + 1.42 * jade);
    light.opacity = flash;
    rays.visible = flash > 0.001;
  };
}
