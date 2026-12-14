import * as THREE from 'three';

const { smoothstep, randFloat } = THREE.MathUtils;

// 一条带状网格容纳主干、分叉和细枝。沿屏幕法线展开，近看有电晕，远看保留亮芯。
const vertexShader = /* glsl */ `
  attribute vec3 tangentDir;
  attribute vec4 detail; // 横向符号、局部宽度、放电进度、枝杈层级
  varying vec4 vDetail;
  void main() {
    vec4 p = modelViewMatrix * vec4(position, 1.);
    vec3 dir = mat3(modelViewMatrix) * tangentDir;
    vec2 projected = dir.xy - p.xy * dir.z / p.z;
    vec2 normal = normalize(vec2(-projected.y, projected.x) + vec2(.00001));
    p.xy += normal * detail.x * (.034 + detail.y * .124);
    vDetail = detail;
    gl_Position = projectionMatrix * p;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uAge;
  uniform float uPower;
  varying vec4 vDetail;
  void main() {
    float along = vDetail.z;
    float branch = vDetail.w;
    // 先导从云下探，接地瞬间沿原通道回击。侧枝比主干更早熄灭。
    float front = smoothstep(-.135, .0, uAge);
    float reveal = smoothstep(along - .09, along + .01, front);
    float back = smoothstep(-.012, .025, uAge + along * .022);
    float charge = mix(.24, 1., back) * exp(-branch * max(uAge, .0) * 6.);
    float x = abs(vDetail.x);
    float width = vDetail.y;
    float aa = clamp(fwidth(vDetail.x) * .52, .025, .5);
    float core = 1. - smoothstep(.105 * width - aa, .105 * width + aa, x);
    vec3 halo = vec3(.22, .51, 1.) * exp(-x * 4.) + vec3(.22, .11, .65) * exp(-x * 2.4);
    vec3 light = halo * (1. - x) + vec3(1.35, 1.62, 1.95) * core;
    gl_FragColor = vec4(light, reveal * uPower * charge * min(1., width * 1.65));
  }
`;

function path(a: THREE.Vector3, b: THREE.Vector3, levels: number, spread: number) {
  let points = [a, b];
  for (let l = 0; l < levels; l++) {
    const next = [a];
    for (let i = 1; i < points.length; i++) {
      const mid = points[i - 1].clone().lerp(points[i], randFloat(0.39, 0.61));
      mid.x += randFloat(-spread, spread);
      mid.z += randFloat(-spread, spread) * 0.7;
      mid.y += randFloat(-spread, spread) * 0.23;
      next.push(mid, points[i]);
    }
    points = next;
    spread *= 0.55;
  }
  return points;
}

export class StormLightning {
  readonly sky = new THREE.Vector3();
  readonly impact = new THREE.Vector3();
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { uAge: { value: 0 }, uPower: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  readonly mesh = new THREE.Mesh(this.geometry, this.material);
  private echo: number | null = null;
  private power = 1;
  private cursor = 0;
  private readonly segments = 64 + 8 * (16 + 8);
  private readonly positions = new THREE.BufferAttribute(new Float32Array(this.segments * 18), 3);
  private readonly directions = new THREE.BufferAttribute(new Float32Array(this.segments * 18), 3);
  private readonly details = new THREE.BufferAttribute(new Float32Array(this.segments * 24), 4);

  constructor(readonly at: number) {
    this.geometry.setAttribute('position', this.positions);
    this.geometry.setAttribute('tangentDir', this.directions);
    this.geometry.setAttribute('detail', this.details);
    this.mesh.renderOrder = 15;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.material.forceSinglePass = true;
  }

  private write(points: THREE.Vector3[], depth: number, from: number, to: number) {
    const last = points.length - 1;
    const tangent = new THREE.Vector3();
    for (let i = 0; i < last; i++) {
      for (const k of [0, 1, 2, 2, 1, 3]) {
        const j = i + (k >> 1);
        const p = points[j];
        tangent.subVectors(points[Math.min(last, j + 1)], points[Math.max(0, j - 1)]);
        const u = j / last;
        const width =
          depth === 0
            ? (1 - 0.19 * u) * (this.echo === null ? smoothstep(u, 0, 0.09) : 1)
            : (0.78 - depth * 0.16) * (1 - u * 0.97);
        this.positions.setXYZ(this.cursor, p.x, p.y, p.z);
        this.directions.setXYZ(this.cursor, tangent.x, tangent.y, tangent.z);
        this.details.setXYZW(this.cursor++, k % 2 ? 1 : -1, width, from + u * (to - from), depth);
      }
    }
  }

  /** 每次演出换路径，复用首页预热的顶点缓冲、着色器，不在逐帧更新时随机抖动。 */
  prepare(x: number, power: number) {
    this.power = power;
    this.echo = randFloat(0.098, 0.187);
    this.sky.set(randFloat(-1.15, 1.15), 3.45, randFloat(3.85, 4.42));
    this.impact.set(x, 0.045, randFloat(3.51, 4.24));
    this.buildPath(0.69, 8);
  }

  /** 普通点炮以放炮者面前为原点，主干近乎垂直，只留几条短侧枝。 */
  prepareSingle() {
    this.power = 1.24;
    this.echo = null;
    this.sky.set(randFloat(-0.14, 0.14), 4.65, -0.48);
    this.impact.set(0, 0, 0);
    this.buildPath(0.28, 4);
  }

  private buildPath(spread: number, forks: number) {
    const trunk = path(this.sky, this.impact, 6, spread);
    this.cursor = 0;
    this.write(trunk, 0, 0, 1);
    const single = this.echo === null;
    for (let i = 0; i < forks; i++) {
      const j = 3 + Math.floor(((i + Math.random()) * 48) / forks);
      const root = trunk[j];
      const angle = randFloat(0, Math.PI * 2);
      const reach = single ? randFloat(0.26, 0.64) : randFloat(0.45, 1.38) * Math.min(1, root.y);
      const end = root.clone();
      end.x += Math.cos(angle) * reach;
      end.z += Math.sin(angle) * reach * 0.72;
      end.y = Math.max(0.12, root.y - (single ? randFloat(0.42, 0.95) : randFloat(0.23, 1.42)));
      const fork = path(root, end, 4, reach * 0.26);
      const start = j / 64;
      const finish = Math.min(1, start + reach * 0.34);
      this.write(fork, 1, start, finish);
      if (single) continue;
      const twig = fork[7].clone();
      twig.x += randFloat(-0.55, 0.55);
      twig.y = Math.max(0.12, twig.y - randFloat(0.1, 0.57));
      twig.z += randFloat(-0.4, 0.4);
      this.write(path(fork[7], twig, 3, 0.11), 2, start + ((finish - start) * 7) / 16, finish);
    }
    this.geometry.setDrawRange(0, this.cursor);
    this.positions.needsUpdate = this.directions.needsUpdate = this.details.needsUpdate = true;
  }

  update(seconds: number) {
    const age = seconds - this.at;
    let flash = Math.exp(-Math.max(age, 0) * (this.echo === null ? 8 : 12));
    if (this.echo !== null) {
      const echoAge = age - this.echo;
      flash += smoothstep(echoAge, -0.018, 0.006) * Math.exp(-Math.max(0, echoAge) * 15) * 0.72;
    }
    flash *= this.power;
    this.mesh.visible = age > -0.135 && age < 0.52;
    this.material.uniforms.uAge.value = age;
    this.material.uniforms.uPower.value = flash;
    return smoothstep(age, -0.01, 0.008) * flash;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
