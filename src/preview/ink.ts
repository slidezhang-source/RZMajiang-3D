import * as T from 'three';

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

function stroke(data: string, color: string) {
  const values = data.split(' ').map(Number);
  const points = [];
  for (let i = 0; i < values.length; i += 3) points.push(new T.Vector3(...values.slice(i, i + 3)));
  const path = new T.CatmullRomCurve3(points, false, 'catmullrom', 0.22);
  const geometry = new T.PlaneGeometry(1, 1, 1, 100);
  const position = geometry.attributes.position;
  for (let j = 0; j <= 100; j++) {
    const p = path.getPoint(j / 100);
    const d = path.getTangent(j / 100);
    const width = Math.max(0, p.z) * (0.59 + 0.035 * Math.sin(j * 17));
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
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { ink: { value: new T.Color(color) } },
    vertexShader: `varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 v; uniform vec3 ink;
      void main(){
        float grain=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.98,78.23)))*43758.);
        float hair=fract(sin(floor(v.x*62.+sin(v.y*6.)))*8231.);
        float edge=abs(v.x*2.-1.);
        if(edge+grain*.1>1. || hair < (.13*edge+.04)*(1.-v.y)) discard;
        gl_FragColor=vec4(ink*(.82+.18*grain),1.);
        #include <colorspace_fragment>
      }`,
  });
  return new T.Mesh(geometry, material);
}

export function makeInk(action: Action) {
  const group = new T.Group();
  const strokes = glyphs[action].map((data) => stroke(data, '#fff2d4'));
  const accent = stroke('7 104 0 30 99 4 64 94 0', '#e24a31');
  const sweep = stroke('4 129 0 89 108 3 197 103 4 249 75 6 254 41 9 227 22 5 172 18 0', '#c9c5a3');
  // 笔锋从牌后绕到桌面前缘，避免末端沉入桌布。
  const edge = sweep.geometry.attributes.position;
  for (let i = 0; i < edge.count; i++) {
    edge.setZ(i, Math.max(-0.28, -0.68 - edge.getY(i) * 1.06));
  }
  group.add(...strokes, accent, sweep);
  function reveal(line: typeof accent, amount: number) {
    line.geometry.setDrawRange(0, Math.round(T.MathUtils.clamp(amount, 0, 1) * 100) * 6);
  }
  return {
    group,
    update(t: number, impact: number, flourish = true) {
      accent.visible = sweep.visible = flourish;
      strokes.forEach((line, i) => reveal(line, ((t - 0.08) / (impact - 0.08)) * strokes.length - i));
      reveal(accent, (t - impact) * 10);
      reveal(sweep, (t - impact + 0.1) * 3);
    },
  };
}
