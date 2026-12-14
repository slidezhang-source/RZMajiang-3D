import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// 笔画按书写顺序排列，每个控制点的第三个数是笔压。
const glyphs = {
  碰: [
    '3 29 2 19 28 8 37 22 4',
    '22 28 8 14 48 6 1 65 0',
    '13 50 6 15 76 5',
    '14 51 3 30 46 7 28 70 5',
    '15 72 4 32 68 6',
    '44 15 1 54 26 9 55 30 2',
    '81 6 10 74 20 5 65 31 0',
    '36 37 2 64 34 7 91 29 5',
    '53 36 7 53 80 6',
    '71 33 8 68 79 6',
    '36 49 0 44 61 8 44 66 2',
    '89 44 9 76 65 0',
    '27 86 1 58 81 8 87 79 8 99 83 1',
  ],
  杠: [
    '4 38 1 24 35 8 44 29 4',
    '22 7 3 28 14 10 26 76 8 23 95 0',
    '23 39 8 14 57 6 1 72 0',
    '28 43 2 39 52 8 42 58 1',
    '45 32 1 65 30 8 88 24 5',
    '66 31 9 63 74 8',
    '34 81 1 61 75 9 87 73 9 99 78 1',
  ],
  胡: [
    '1 35 1 26 31 8 46 27 4',
    '23 8 3 28 14 10 25 53 6',
    '9 53 6 13 79 6',
    '10 55 4 39 49 8 36 72 6',
    '13 75 5 40 71 6',
    '54 17 7 54 51 7 50 72 5 38 91 0',
    '54 19 4 84 12 9 87 18 9 86 79 9 83 90 7 69 80 0',
    '55 39 4 78 34 6',
    '54 58 4 79 53 6',
  ],
};
export type Action = keyof typeof glyphs;

function stroke(data: string, expand = 0) {
  const values = data.split(' ').map(Number);
  const points = [];
  for (let i = 0; i < values.length; i += 3) points.push(new T.Vector3(...values.slice(i, i + 3)));
  const path = new T.CatmullRomCurve3(points, false, 'catmullrom', 0.22);
  const geometry = new T.PlaneGeometry(1, 1, 1, 100);
  const position = geometry.attributes.position;
  for (let j = 0; j <= 100; j++) {
    const p = path.getPoint(j / 100);
    const d = path.getTangent(j / 100);
    const width = Math.max(0, p.z) * (0.63 + 0.035 * Math.sin(j * 17)) + expand;
    for (let k = 0; k < 2; k++) {
      const w = width * (2 * k - 1);
      position.setXYZ(
        j * 2 + k,
        (p.x - d.y * w - 50 + (50 - p.y) * 0.12) / 88,
        (50 - p.y - d.x * w) / 88,
        0,
      );
    }
  }
  return geometry;
}

// 笔触只在初始化时绘制。暗底隔开浅色牌面，外沿保留飞白和溅墨。
function brushSeal(action: Action) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(256, 256);
  const [dark, light] = {
    碰: ['#03362d', '#28c899'],
    杠: ['#092d4c', '#5ccfff'],
    胡: ['#7c150b', '#ff6033'],
  }[action];
  const mist = ctx.createRadialGradient(0, 0, 65, 0, 0, 244);
  mist.addColorStop(0, '#120d08ed');
  mist.addColorStop(0.42, dark + 'eb');
  mist.addColorStop(0.62, dark + '88');
  mist.addColorStop(1, dark + '00');
  ctx.fillStyle = mist;
  ctx.fillRect(-256, -256, 512, 512);

  let seed = 103;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.rotate(-0.42);
  ctx.scale(1, 0.87);
  for (let i = 0; i < 105; i++) {
    const angle = rand() * 0.6 + (i % 2) * Math.PI;
    const r = 153 + rand() * 39;
    ctx.strokeStyle = i % 8 === 0 ? '#ffe396' : i % 3 ? dark : light;
    ctx.globalAlpha = 0.2 + rand() * 0.54;
    ctx.lineWidth = 0.6 + rand() * 3.4;
    ctx.beginPath();
    ctx.arc(0, 0, r, angle, angle + 0.26 + rand() * 2.42);
    ctx.stroke();
  }
  for (let i = 0; i < 58; i++) {
    const angle = rand() * 2 * Math.PI;
    const r = 175 + rand() * 60;
    ctx.fillStyle = i % 3 ? '#ffe18e' : light;
    ctx.globalAlpha = 0.45 + rand() * 0.55;
    ctx.beginPath();
    ctx.ellipse(
      r * Math.cos(angle),
      r * Math.sin(angle),
      1 + rand() * 6,
      1 + rand() * 2,
      angle,
      0,
      2 * Math.PI,
    );
    ctx.fill();
  }
  const map = new T.CanvasTexture(canvas);
  map.center.set(0.5, 0.5);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

export function makeInk(action: Action) {
  const group = new T.Group();
  group.renderOrder = 30;
  const seal = brushSeal(action);
  const back = new T.Mesh(
    new T.PlaneGeometry(2.32, 2.32),
    new T.MeshBasicMaterial({
      map: seal,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    }),
  );
  back.renderOrder = 30;
  group.add(back);

  // 水墨风格保留原先的朱砂提笔、绕字收锋，让弧线贴合现在的座前字幅。
  function flourishLine(data: string, color: number) {
    const mesh = new T.Mesh(
      stroke(data),
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
        side: T.DoubleSide,
      }),
    );
    mesh.renderOrder = 30;
    mesh.material.forceSinglePass = true;
    group.add(mesh);
    return mesh;
  }
  const accent = flourishLine('7 104 0 30 99 4 64 94 0', 0xff5935);
  const sweep = flourishLine('4 129 0 89 108 3 197 103 4 249 75 6 254 41 9 227 22 5 172 18 0', 0xffda80);
  sweep.scale.set(0.57, 1.22, 1);
  sweep.position.set(-0.42, 0.01, 0);

  // 相同笔压曲线分层合批，先画整字轮廓，避免相交笔画被逐笔描边切断。
  function layer(expand: number, color: number, order: number, offset: number, gold = false) {
    const paths = glyphs[action].map((data) => stroke(data, expand));
    const geometry = mergeGeometries(paths);
    paths.forEach((path) => path.dispose());
    const material = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: T.DoubleSide,
      uniforms: {
        base: { value: new T.Color(color) },
        shine: { value: 0 },
        face: { value: gold },
      },
      vertexShader: `varying vec2 v, p;
        void main() {
          v = uv; p = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: `varying vec2 v, p;
        uniform vec3 base;
        uniform float shine;
        uniform bool face;
        void main() {
          vec3 color = base;
          if (face) {
            float edge = abs(v.x * 2. - 1.);
            float light = smoothstep(-.45,.28,p.y);
            float grain = fract(sin(dot(floor(p*420.), vec2(12.98,78.23)))*43758.);
            color = mix(vec3(1.,.48,.045),vec3(1.,.96,.71),light);
            color = mix(color, vec3(1.,.99,.84),smoothstep(.71,.99,v.x));
            color *= .91+.09*grain;
            color *= 1.-.36*smoothstep(.76,1.,edge)*(1.-v.x);
            float ray = 1.-smoothstep(.015,.17,abs(p.x-.37*p.y-shine));
            color += ray*vec3(.36,.62,.58);
          }
          gl_FragColor=vec4(color,1.);
          #include <colorspace_fragment>
        }`,
    });
    material.forceSinglePass = true;
    const mesh = new T.Mesh(geometry, material);
    mesh.renderOrder = order;
    mesh.position.y = offset;
    group.add(mesh);
    return mesh;
  }
  const shadow = layer(2.55, 0x1e0b06, 31, -0.025);
  const relief = layer(1.15, 0xb04a0b, 32, -0.015);
  const face = layer(0, 0xffefbc, 33, 0, true);
  return {
    group,
    update(t: number, impact: number, flourish = true) {
      const smooth = T.MathUtils.smoothstep;
      const write = T.MathUtils.clamp((t - 0.025) / (impact - 0.025), 0, 1);
      const length = Math.round(write * glyphs[action].length * 100) * 6;
      for (const mesh of [shadow, relief, face]) mesh.geometry.setDrawRange(0, length);
      face.material.uniforms.shine.value = -0.85 + 1.7 * smooth(t, impact, impact + 0.33);
      back.material.opacity = smooth(t, 0, 0.14) * (flourish ? 1 : 0.86);
      seal.rotation = 0.42 * (1 - smooth(t, 0, impact + 0.12)) - 0.15 * t;
      accent.geometry.setDrawRange(
        0,
        flourish ? Math.round(smooth(t, impact, impact + 0.12) * 100) * 6 : 0,
      );
      sweep.geometry.setDrawRange(
        0,
        flourish ? Math.round(smooth(t, impact, impact + 0.3) * 100) * 6 : 0,
      );
    },
    dispose() {
      for (const mesh of [shadow, relief, face, back, accent, sweep]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      seal.dispose();
    },
  };
}
