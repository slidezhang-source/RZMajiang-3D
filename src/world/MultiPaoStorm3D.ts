import { createCurvedLeafGeometry, createBotanicalLeafTexture } from './WindLeaf';
import * as THREE from 'three';
import { StormLightning } from './StormLightning';
import { STORM_SECONDS, STRIKE_TIMES } from './stormTimeline';
import type { TableSide } from '../core/types';
import { SIDE_ROTATIONS } from './TableEnvironment';

const PLANE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WET_FELT_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uWetSpread;
  uniform float uOpacity;
  uniform float uFlash;
  uniform vec2 uHit;
  uniform float uHitAge;

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      v += amp * valueNoise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  // 程序化三层交错雨滴落水同心涟漪环
  float rainRipples(vec2 p, float t) {
    float acc = 0.0;
    for (int layer = 0; layer < 3; layer++) {
      float scale = layer == 0 ? 4.6 : (layer == 1 ? 6.8 : 9.2);
      vec2 gp = p * scale + vec2(float(layer) * 3.7, float(layer) * 2.3);
      vec2 cell = floor(gp);
      vec2 local = fract(gp) - 0.5;
      float h = hash21(cell + float(layer) * 19.0);
      float speed = 1.55 + h * 0.95;
      float phase = fract(t * speed + h * 7.13);
      vec2 jitter = (vec2(hash21(cell + 2.3), hash21(cell + 8.7)) - 0.5) * 0.42;
      float d = length(local - jitter);
      float radius = phase * 0.46;
      float ring1 = exp(-abs(d - radius) * 42.0);
      float ring2 = exp(-abs(d - radius * 0.66) * 48.0) * 0.55;
      float ring = (ring1 + ring2) * (1.0 - phase) * smoothstep(0.015, 0.10, phase);
      acc += ring;
    }
    return clamp(acc, 0.0, 1.6);
  }

  void main() {
    // 局部椭圆坐标 [-1, 1]，叠加 FBM 分形水渍渗透边界
    vec2 q = (vUv - 0.5) * 2.0;
    // 贴近桌边一侧(vUv.y -> 1)收敛避免溢出木框
    q.y *= 1.06;
    float n = fbm(q * 2.5 + vec2(0.4, -0.3));
    float nFine = fbm(q * 6.2 - vec2(0.8, 0.5));
    float organicDist = length(q) - (n - 0.48) * 0.38 - (nFine - 0.5) * 0.10;

    float spreadRadius = mix(0.20, 0.98, uWetSpread);
    // 外圈绒布毛细吸水浸黑区（比积水水膜略宽一圈，呈现真实布料洇湿深色圈）
    float dampMask = 1.0 - smoothstep(spreadRadius - 0.18, spreadRadius + 0.08, organicDist);
    // 内圈薄层积水水膜区
    float waterFilm = 1.0 - smoothstep(spreadRadius - 0.28, spreadRadius - 0.06, organicDist);

    // 严格保证平面四边缘零硬切
    float quadSafety = smoothstep(0.0, 0.09, vUv.x) * (1.0 - smoothstep(0.91, 1.0, vUv.x))
                     * smoothstep(0.0, 0.09, vUv.y) * (1.0 - smoothstep(0.93, 1.0, vUv.y));
    dampMask *= quadSafety;
    waterFilm *= quadSafety;
    if (dampMask < 0.004) discard;

    // 1. 绒布吸水沉入深暗墨绿松青色（明显深于干燥桌面绒布，体现“浸湿”质感）
    vec3 soakedFelt = vec3(0.002, 0.011, 0.009);

    // 2. 横风吹皱水膜细浪高光脊 + 密集雨滴同心水圈
    vec2 windUv = q * vec2(3.8, 2.4);
    float rawWave = sin(windUv.x * 5.8 - uTime * 9.2 + sin(windUv.y * 4.4 + uTime * 3.8) + nFine * 2.4) * 0.5 + 0.5;
    float waveCrest = pow(rawWave, 3.2);
    float ripples = rainRipples(q, uTime) * waterFilm;

    // 3. 积水边缘水线 (meniscus) + 克制的冷青水膜高光 + 闪电局部水波倒影（保留大片深色湿绒底色对比）
    float shoreline = exp(-abs(organicDist - (spreadRadius - 0.14)) * 26.0) * smoothstep(0.12, 0.45, uWetSpread) * quadSafety;
    vec3 sheenColor = vec3(0.05, 0.13, 0.15) * waterFilm * (0.28 + 0.72 * waveCrest)
                    + vec3(0.36, 0.64, 0.78) * ripples * 0.58
                    + vec3(0.24, 0.46, 0.52) * shoreline * 0.52;

    vec2 fromHit = (vUv - 0.5) * vec2(5.3, -2.86) - uHit;
    float d = length(fromHit);
    float wave = exp(-abs(d - uHitAge * 2.5) * 21.) * exp(-uHitAge * 4.2);
    float centerGlint = exp(-d * d * .9);
    vec3 lightningReflect = vec3(.51, .76, 1.) * waterFilm
         * (uFlash * ((.48 + .7 * waveCrest) * centerGlint + .66 * ripples + .25 * shoreline) + .8 * wave);

    vec3 finalCol = soakedFelt + sheenColor + lightningReflect;
    float alpha = dampMask * uOpacity * clamp(0.84 + waterFilm * 0.06 + ripples * 0.08 + shoreline * 0.06, 0.0, 0.95);
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

const WIND_RIBBON_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WIND_RIBBON_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    // 沿丝带纵向高速流淌的多股苍青风丝
    float endFade = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.72, 1.0, vUv.x));
    float sideFade = sin(vUv.y * 3.1415926);
    sideFade = pow(max(0.0, sideFade), 1.4);

    float flow = vUv.x * 4.2 - uTime * 3.4;
    float streak1 = sin(flow * 6.28318 + vUv.y * 5.0) * 0.5 + 0.5;
    float streak2 = sin(flow * 11.5 - vUv.y * 8.0 + 1.4) * 0.5 + 0.5;
    float gustMask = smoothstep(0.28, 0.95, fract(vUv.x * 1.35 - uTime * 1.45));

    float alpha = endFade * sideFade * (0.35 + 0.65 * streak1 * streak2) * (0.45 + 0.55 * gustMask) * uOpacity;
    vec3 windCol = mix(vec3(0.58, 0.78, 0.82), vec3(0.86, 0.96, 0.98), streak1);
    gl_FragColor = vec4(windCol, alpha);
  }
`;

// 多尺度噪声随高度错速平流，云缘受天光照亮，云底由先导和回击透亮。
const CLOUD_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D uNoise;
  uniform float uSeed, uTime, uLight, uOpacity;
  void main() {
    vec2 q = vUv * 2. - 1.;
    vec2 p = q * .029 + vec2(uSeed, uSeed * 2.3);
    vec2 drift = vec2(-.009, .004) * uTime;
    float n = texture2D(uNoise, p + drift).r * .53
            + texture2D(uNoise, p * 2.2 + drift * 1.4).r * .27
            + texture2D(uNoise, p * 4.7 + drift * 2.9).r * .14
            + texture2D(uNoise, p * 10.1 + drift * 6.).r * .06;
    float radius = length(q) + (.51 - n) * .43;
    float alpha = (1. - smoothstep(.50, .96, radius)) * (1. - smoothstep(.84, 1., length(q)));
    float edge = smoothstep(.28, .88, radius);
    float sky = (.46 + .43 * q.y) * (edge + .34) + (n - .5) * .44;
    vec3 color = mix(vec3(.034,.068,.126), vec3(.39,.51,.66), clamp(sky, .0, 1.));
    color += vec3(.44, .62, 1.) * uLight * (.33 + edge * .44 + n * .72 - q.y * .4);
    gl_FragColor = vec4(color, alpha * uOpacity);
  }
`;

function createCloudNoise() {
  const data = new Uint8Array(128 * 128);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 256;
  const tex = new THREE.DataTexture(data, 128, 128, THREE.RedFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** 云团内部滚雷透光贴图 */
function createCloudGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 122);
  g.addColorStop(0, 'rgba(240, 249, 255, 1)');
  g.addColorStop(0.32, 'rgba(147, 197, 253, 0.78)');
  g.addColorStop(0.68, 'rgba(129, 140, 248, 0.25)');
  g.addColorStop(1, 'rgba(129, 140, 248, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 晶莹雨丝贴图（64×256：底部水珠凝亮，向上拉出饱满半透明银蓝雨痕） */
function createRainStreakTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 64, 256);

  const outerGrad = ctx.createLinearGradient(32, 248, 32, 8);
  outerGrad.addColorStop(0, 'rgba(210, 238, 255, 0.0)');
  outerGrad.addColorStop(0.08, 'rgba(216, 240, 255, 0.68)');
  outerGrad.addColorStop(0.42, 'rgba(176, 220, 248, 0.42)');
  outerGrad.addColorStop(0.85, 'rgba(148, 198, 232, 0.14)');
  outerGrad.addColorStop(1, 'rgba(148, 198, 232, 0.0)');
  ctx.fillStyle = outerGrad;
  ctx.beginPath();
  ctx.ellipse(32, 132, 19, 118, 0, 0, Math.PI * 2);
  ctx.fill();

  const coreGrad = ctx.createLinearGradient(32, 246, 32, 14);
  coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
  coreGrad.addColorStop(0.08, 'rgba(248, 253, 255, 1.0)');
  coreGrad.addColorStop(0.35, 'rgba(216, 242, 255, 0.82)');
  coreGrad.addColorStop(0.78, 'rgba(180, 224, 250, 0.28)');
  coreGrad.addColorStop(1, 'rgba(180, 224, 250, 0.0)');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.ellipse(32, 136, 8, 112, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 十字双面正交雨丝几何体，确保从四家任意方位与俯视/实战视角均饱满可见、永不侧扁消失 */
function createCrossedRainGeometry(width: number, height: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const positions = new Float32Array([
    // Plane A (XY)
    -hw,
    -hh,
    0,
    hw,
    -hh,
    0,
    hw,
    hh,
    0,
    -hw,
    hh,
    0,
    // Plane B (ZY)
    0,
    -hh,
    -hw,
    0,
    -hh,
    hw,
    0,
    hh,
    hw,
    0,
    hh,
    -hw,
  ]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1]);
  const indices = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** 地面雷击分叉电弧贴图 */
function createGroundCrackleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const cx = 128;
  const cy = 128;

  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 78);
  g.addColorStop(0, 'rgba(255,255,255,0.88)');
  g.addColorStop(0.18, 'rgba(186,230,253,0.46)');
  g.addColorStop(0.5, 'rgba(96,165,250,0.08)');
  g.addColorStop(1, 'rgba(96,165,250,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  let s = 91;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  ctx.strokeStyle = 'rgba(240, 249, 255, 0.92)';
  ctx.lineWidth = 2.0;
  for (let i = 0; i < 10; i++) {
    let x = cx;
    let y = cy;
    let a = rand() * Math.PI * 2;
    ctx.lineWidth = 0.6 + rand() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const count = 2 + Math.floor(rand() * 6);
    for (let k = 0; k < count; k++) {
      a += (rand() - 0.5) * 1.65;
      x += Math.cos(a) * 17;
      y += Math.sin(a) * 17;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface LeafParticleSeed {
  startX: number;
  startY: number;
  startZ: number;
  speedX: number;
  driftZ: number;
  fallRate: number;
  swirlAmp: number;
  swirlFreq: number;
  rotSpeedX: number;
  rotSpeedY: number;
  rotSpeedZ: number;
  phaseOffset: number;
  scale: number;
  grounded: boolean; // true = 被雨打落贴附在浸湿水洼桌面上随风微滑
}

/** 一炮多响，所有风雨、雷击与水面效果都在放炮者的局部坐标系内。 */
export class MultiPaoStorm3D {
  readonly group = new THREE.Group();
  private readonly seatRoot = new THREE.Group();

  // 1. 局部浸湿水膜桌面
  private readonly wetPatchMat: THREE.ShaderMaterial;
  private readonly wetPatchMesh: THREE.Mesh;

  // 2. 墨灰积雨雷云与云内闪光
  private readonly cloudGroup = new THREE.Group();
  private readonly cloudPuffs: Array<{
    mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    basePos: THREE.Vector3;
    speed: number;
  }> = [];
  private readonly cloudInnerGlows: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];

  // 3. 三道错落分叉惊雷 + 落点电弧光斑 + 雷电动态光源
  private readonly bolts = STRIKE_TIMES.map((at) => new StormLightning(at));
  private readonly facing = new THREE.Quaternion();
  private readonly viewProjection = new THREE.Matrix4();
  private readonly cloudTop = new THREE.Vector3();
  private readonly crackleDecals: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly thunderLight: THREE.PointLight;

  // 4. 180 道狂风斜雨丝 + 44 颗水洼飞溅水珠 + 4 道流线狂风丝带
  private readonly rainCount = 180;
  private readonly rainMesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly rainSeeds: Float32Array;
  private readonly splashCount = 44;
  private readonly splashMesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly splashSeeds: Float32Array;
  private readonly windRibbonMat: THREE.ShaderMaterial;

  // 5. 34 片三维弧面叶脉吹散落叶
  private readonly leafCount = 34;
  private readonly leavesMesh: THREE.InstancedMesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  private readonly leafSeeds: LeafParticleSeed[] = [];

  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly dummy = new THREE.Object3D();

  constructor() {
    this.group.visible = false;
    this.group.add(this.seatRoot);

    // ==================== 1. 局部座位浸湿水膜与雨滴涟漪 ====================
    this.wetPatchMat = new THREE.ShaderMaterial({
      vertexShader: PLANE_VERTEX_SHADER,
      fragmentShader: WET_FELT_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uWetSpread: { value: 0 },
        uOpacity: { value: 0 },
        uFlash: { value: 0 },
        uHit: { value: new THREE.Vector2() },
        uHitAge: { value: 10 },
      },
    });
    const wetGeo = new THREE.PlaneGeometry(5.3, 2.86);
    this.wetPatchMesh = new THREE.Mesh(wetGeo, this.wetPatchMat);
    this.wetPatchMesh.rotation.x = -Math.PI / 2;
    // z = 4.30 -> 覆盖 [2.87, 5.73]，严丝合缝铺在放炮者手牌与面前绒布上且绝不溢出 5.78 木框
    this.wetPatchMesh.position.set(0, 0.009, 4.3);
    this.wetPatchMesh.renderOrder = 4;
    this.seatRoot.add(this.wetPatchMesh);

    // ==================== 2. 翻涌低垂积雨雷云 ====================
    const cloudTex = createCloudNoise();
    const cloudGlowTex = createCloudGlowTexture();
    const puffGeo = new THREE.PlaneGeometry(2.14, 1.38);
    // 云顶较厚，边缘和云底由更细碎、移动更快的云絮过渡。
    const puffConfigs = [
      [-1.44, 3.48, 4.08, 0.84, 0.28],
      [-0.67, 3.76, 4.08, 1.15, 0.16],
      [0.34, 3.88, 3.98, 1.2, 0.24],
      [1.22, 3.57, 4.12, 0.99, 0.33],
      [-0.98, 3.46, 4.36, 0.91, 0.19],
      [0.18, 3.51, 4.46, 1.17, 0.17],
      [0.96, 3.38, 4.43, 0.7, 0.2],
      [-0.41, 3.24, 4.57, 0.68, 0.4],
      [-1.74, 3.25, 4.2, 0.55, 0.38],
      [1.68, 3.33, 4.29, 0.56, 0.42],
      [0.5, 3.17, 4.28, 0.52, 0.49],
    ];
    for (const [x, y, z, sc, spd] of puffConfigs) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: PLANE_VERTEX_SHADER,
        fragmentShader: CLOUD_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uNoise: { value: cloudTex },
          uSeed: { value: x * 1.28 },
          uTime: { value: 0 },
          uLight: { value: 0 },
          uOpacity: { value: 0 },
        },
      });
      const mesh = new THREE.Mesh(puffGeo, mat);
      mesh.scale.setScalar(sc);
      mesh.renderOrder = 13;
      this.cloudGroup.add(mesh);
      this.cloudPuffs.push({ mesh, basePos: new THREE.Vector3(x, y, z), speed: spd });
      this.disposables.push(mat);
    }

    const glowGeo = new THREE.PlaneGeometry(1.9, 1.35);
    for (const bolt of this.bolts) {
      this.seatRoot.add(bolt.mesh);
      const gMat = new THREE.MeshBasicMaterial({
        map: cloudGlowTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const gm = new THREE.Mesh(glowGeo, gMat);
      gm.renderOrder = 14;
      this.cloudGroup.add(gm);
      this.cloudInnerGlows.push(gm);
      this.disposables.push(gMat);
    }
    this.seatRoot.add(this.cloudGroup);

    // 地面三处雷击电弧光斑（紧凑精致的分支电弧，不泛白掩盖深色浸湿绒面）
    const crackleTex = createGroundCrackleTexture();
    const crackleGeo = new THREE.PlaneGeometry(1.08, 1.08);
    for (let i = 0; i < this.bolts.length; i++) {
      const cMat = new THREE.MeshBasicMaterial({
        map: crackleTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const cm = new THREE.Mesh(crackleGeo, cMat);
      cm.rotation.x = -Math.PI / 2;
      cm.renderOrder = 9;
      this.seatRoot.add(cm);
      this.crackleDecals.push(cm);
      this.disposables.push(cMat);
    }

    this.thunderLight = new THREE.PointLight(0xbae6fd, 0, 7.5, 1.45);
    this.thunderLight.position.set(0, 2.1, 4.45);
    this.seatRoot.add(this.thunderLight);

    // ==================== 3. 180 道狂风倾盆斜雨 + 44 颗飞溅水花 ====================
    const rainTex = createRainStreakTexture();
    const rainGeo = createCrossedRainGeometry(0.039, 0.55);
    const rainMat = new THREE.MeshBasicMaterial({
      map: rainTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, this.rainCount);
    this.rainMesh.renderOrder = 11;
    this.rainSeeds = new Float32Array(this.rainCount * 4);
    for (let i = 0; i < this.rainCount; i++) {
      // 分布在椭圆局部席位上方
      const ang = ((i * 37) % 100) * 0.06283;
      const rad = Math.sqrt(((i * 19 + 7) % this.rainCount) / this.rainCount);
      this.rainSeeds[i * 4 + 0] = Math.cos(ang) * rad * 2.05;
      this.rainSeeds[i * 4 + 1] = 4.36 + Math.sin(ang) * rad * 0.97;
      this.rainSeeds[i * 4 + 2] = ((i * 53) % 109) / 109; // 初始下落相位
      this.rainSeeds[i * 4 + 3] = 2.75 + ((i * 11) % 9) * 0.16; // 下落循环速率
    }
    this.seatRoot.add(this.rainMesh);

    const splashGeo = new THREE.PlaneGeometry(0.088, 0.088);
    const splashMat = new THREE.MeshBasicMaterial({
      map: cloudGlowTex,
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.splashMesh = new THREE.InstancedMesh(splashGeo, splashMat, this.splashCount);
    this.splashMesh.renderOrder = 10;
    this.splashSeeds = new Float32Array(this.splashCount);
    for (let i = 0; i < this.splashCount; i++) {
      this.splashSeeds[i] = Math.random();
    }
    this.seatRoot.add(this.splashMesh);

    // 4 道横扫盘旋的立体疾风流线风带（饱满三维圆弧管体，前视/侧视/俯视均清晰灵动）
    this.windRibbonMat = new THREE.ShaderMaterial({
      vertexShader: WIND_RIBBON_VERTEX_SHADER,
      fragmentShader: WIND_RIBBON_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
    });
    const ribbonPaths: THREE.Vector3[][] = [
      [
        new THREE.Vector3(-2.75, 1.45, 4.88),
        new THREE.Vector3(-0.9, 0.92, 4.05),
        new THREE.Vector3(0.95, 0.68, 4.82),
        new THREE.Vector3(2.85, 1.15, 3.98),
      ],
      [
        new THREE.Vector3(-2.55, 0.72, 3.78),
        new THREE.Vector3(-0.65, 0.45, 5.02),
        new THREE.Vector3(1.15, 0.36, 4.22),
        new THREE.Vector3(2.75, 0.68, 4.72),
      ],
      [
        new THREE.Vector3(-2.35, 1.92, 4.28),
        new THREE.Vector3(-0.4, 1.48, 5.05),
        new THREE.Vector3(1.25, 1.22, 4.12),
        new THREE.Vector3(2.65, 1.56, 3.62),
      ],
      [
        new THREE.Vector3(-2.45, 1.08, 5.22),
        new THREE.Vector3(-0.55, 1.26, 4.42),
        new THREE.Vector3(1.05, 0.86, 3.74),
        new THREE.Vector3(2.7, 1.02, 4.55),
      ],
    ];
    for (const pts of ribbonPaths) {
      const curve = new THREE.CatmullRomCurve3(pts);
      const rGeo = new THREE.TubeGeometry(curve, 44, 0.032, 6, false);
      const rMesh = new THREE.Mesh(rGeo, this.windRibbonMat);
      rMesh.scale.set(1, 0.68, 1);
      rMesh.renderOrder = 12;
      this.seatRoot.add(rMesh);

      this.disposables.push(rGeo);
    }

    // ==================== 4. 34 片带叶脉纹理的三维弧面落叶吹散 ====================
    const leafGeo = createCurvedLeafGeometry();
    const leafTex = createBotanicalLeafTexture();
    const leafMat = new THREE.MeshStandardMaterial({
      map: leafTex,
      roughness: 0.36,
      metalness: 0.05,
      emissive: new THREE.Color(0x2d1e0c),
      emissiveIntensity: 0.38,
      side: THREE.DoubleSide,
      transparent: true,
      alphaTest: 0.12,
    });
    this.leavesMesh = new THREE.InstancedMesh(leafGeo, leafMat, this.leafCount);
    this.leavesMesh.castShadow = true;
    this.leavesMesh.renderOrder = 12;

    const palette = [
      new THREE.Color(0xf6d173), // 银杏明金黄
      new THREE.Color(0xe39246), // 晚秋琥珀橙
      new THREE.Color(0xc66238), // 霜叶丹赭红
      new THREE.Color(0x88a458), // 残青翠竹色
    ];
    for (let i = 0; i < this.leafCount; i++) {
      this.leavesMesh.setColorAt(i, palette[i % palette.length]);
      const grounded = i >= 22; // 后 12 片被暴雨打落贴在湿桌水洼上随风微滑
      const h1 = ((i * 31 + 5) % 97) / 97;
      const h2 = ((i * 59 + 13) % 89) / 89;
      const h3 = ((i * 73 + 29) % 83) / 83;
      this.leafSeeds.push({
        startX: grounded ? -2.05 + h1 * 2.5 : -2.85 - h1 * 1.6,
        startY: grounded ? 0.55 + h2 * 0.85 : 0.42 + h2 * 2.25,
        startZ: grounded ? 3.45 + h3 * 1.85 : 3.35 + h3 * 2.05,
        speedX: grounded ? 0.45 + h2 * 0.42 : 2.35 + h1 * 1.45,
        driftZ: (h2 - 0.55) * 0.82,
        fallRate: grounded ? 1.45 : 0.3 + h3 * 0.34,
        swirlAmp: 0.18 + h1 * 0.24,
        swirlFreq: 3.2 + h2 * 2.8,
        rotSpeedX: 4.2 + h1 * 4.5,
        rotSpeedY: 3.4 + h2 * 4.2,
        rotSpeedZ: 5.1 + h3 * 4.8,
        phaseOffset: h1 * 6.28,
        scale: 0.54 + h3 * 0.39,
        grounded,
      });
    }
    if (this.leavesMesh.instanceColor) this.leavesMesh.instanceColor.needsUpdate = true;
    this.seatRoot.add(this.leavesMesh);

    this.disposables.push(
      this.wetPatchMat,
      wetGeo,
      cloudTex,
      cloudGlowTex,
      puffGeo,
      glowGeo,
      crackleTex,
      crackleGeo,
      rainTex,
      rainGeo,
      rainMat,
      splashGeo,
      splashMat,
      this.windRibbonMat,
      leafGeo,
      leafTex,
      leafMat,
    );
  }

  prepare(paoSide: TableSide): void {
    this.group.visible = true;
    this.seatRoot.rotation.y = SIDE_ROTATIONS[paoSide];
    // 侧击、同一区域的追击、隔一拍再落下的主雷。避免依次横扫座位。
    const side = Math.random() < 0.5 ? -1 : 1;
    const x = side * THREE.MathUtils.randFloat(0.6, 1.2);
    this.bolts[0].prepare(x, 0.95);
    this.bolts[1].prepare(x - side * THREE.MathUtils.randFloat(0.4, 0.95), 0.74);
    this.bolts[2].prepare(-side * THREE.MathUtils.randFloat(0.36, 1.22), 1.26);
    this.bolts.forEach(({ impact, sky }, i) => {
      const decal = this.crackleDecals[i];
      decal.position.set(impact.x, 0.016, impact.z);
      decal.rotation.z = Math.random() * Math.PI * 2;
      this.cloudInnerGlows[i].position.copy(sky);
    });
  }

  /**
   * 推进单帧风暴演出（总长约 3.2s，t ∈ [0, 1]），返回全局环境压暗系数 dim
   */
  update(t: number, camera: THREE.PerspectiveCamera): number {
    this.group.visible = true;
    const smooth = THREE.MathUtils.smoothstep;
    const elapsedSec = t * STORM_SECONDS;
    const enter = smooth(t, 0.0, 0.1);
    const stormFade = 1 - smooth(t, 0.76, 0.98);
    // 浸湿水渍比风雨更晚消退，保留雨后桌面湿漉漉的余韵至最后一刻
    const wetFade = 1 - smooth(t, 0.84, 1.0);

    const weather = enter * stormFade;
    this.facing.copy(this.seatRoot.quaternion).invert().multiply(camera.quaternion);
    const overhead = smooth(this.facing.x ** 2 + this.facing.z ** 2, 0.32, 0.5);
    // 实战牌桌和预览页的缩放、取景偏移不同。按裁剪空间 y < 0.96w 求云顶高度上限。
    camera.updateMatrixWorld();
    const m = this.viewProjection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ).elements;
    const vertical = m[5] - 0.96 * m[7];
    let height = 1 - 0.46 * overhead;
    if (vertical > 0) {
      for (const { basePos, mesh } of this.cloudPuffs) {
        const { x, z } = this.cloudTop.copy(basePos).applyQuaternion(this.seatRoot.quaternion);
        const margin = 0.96 * (m[3] * x + m[11] * z + m[15]) - (m[1] * x + m[9] * z + m[13]);
        height = Math.min(height, margin / (vertical * (basePos.y + 0.72 * mesh.scale.y)));
      }
    }
    this.seatRoot.scale.y = Math.max(0.5, height);
    // 云中先闪，落雷后同一个落点驱动电弧、牌面照明和水面扩散。
    let maxFlash = 0;
    let age = 10;
    let hit = this.bolts[0].impact;
    for (let i = 0; i < this.bolts.length; i++) {
      const bolt = this.bolts[i];
      const dt = elapsedSec - bolt.at;
      const flash = bolt.update(elapsedSec);
      if (dt >= 0) {
        age = dt;
        hit = bolt.impact;
      }
      maxFlash = Math.max(maxFlash, flash);
      const decal = this.crackleDecals[i];
      decal.visible = dt >= 0 && dt < 0.42;
      decal.material.opacity = Math.min(1, flash + 0.25 * Math.exp(-Math.max(0, dt) * 8));
      decal.scale.setScalar(0.56 + smooth(dt, 0, 0.21) * 0.9);
      const glow = this.cloudInnerGlows[i];
      glow.quaternion.copy(this.facing);
      const lead = smooth(dt, -0.29, -0.16) * (1 - smooth(dt, -0.16, -0.04));
      glow.material.opacity = 0.68 * flash + 0.31 * lead;
    }
    this.thunderLight.position.set(hit.x, 1.24, hit.z);
    this.thunderLight.intensity = maxFlash * 6.2 + weather * 0.44;

    const wet = this.wetPatchMat.uniforms;
    wet.uTime.value = elapsedSec;
    wet.uWetSpread.value = smooth(t, 0.01, 0.38);
    wet.uOpacity.value = smooth(t, 0.03, 0.16) * wetFade;
    wet.uFlash.value = maxFlash;
    wet.uHit.value.set(hit.x, hit.z - 4.3);
    wet.uHitAge.value = age;

    // 俯视时云层更透明，让桌面仍然可见。
    for (const { mesh, basePos, speed } of this.cloudPuffs) {
      const drift = elapsedSec * speed;
      mesh.position.copy(basePos);
      mesh.position.x +=
        0.19 * Math.sin(drift * 4 + basePos.x * 1.6) + (elapsedSec - 1.6) * speed * 0.38;
      mesh.position.y += 0.095 * Math.sin(drift * 6 + basePos.x * 3) + (1 - enter) * 0.24;
      mesh.quaternion.copy(this.facing);
      let light = 0;
      for (const glow of this.cloudInnerGlows) {
        light +=
          glow.material.opacity * Math.exp(-mesh.position.distanceToSquared(glow.position) * 0.86);
      }
      const u = mesh.material.uniforms;
      u.uLight.value = light;
      u.uTime.value = elapsedSec * (0.7 + speed);
      u.uOpacity.value = weather * (0.93 - overhead * 0.54);
    }

    const gust = 0.5 + 0.34 * Math.sin(elapsedSec * 4.4) + 0.16 * Math.sin(elapsedSec * 8.7);
    this.rainMesh.material.opacity = weather * (0.39 + gust * 0.14 + maxFlash * 0.28);
    for (let i = 0; i < this.rainCount; i++) {
      const idx = i * 4;
      const rate = this.rainSeeds[idx + 3];
      const fall = (this.rainSeeds[idx + 2] + elapsedSec * rate) % 1;
      const drift = 0.42 + gust * 0.84 + 0.19 * Math.sin(i);
      const x = this.rainSeeds[idx] + (fall - 0.51) * drift;
      const z = this.rainSeeds[idx + 1] - fall * 0.28;
      this.dummy.position.set(x, 3.44 - fall * 3.32, z);
      this.dummy.rotation.set(0.084, 0, Math.atan(drift / 3.32));
      const fade = smooth(fall, 0, 0.14) * (1 - smooth(fall, 0.93, 1));
      this.dummy.scale.set(0.64 + (i % 5) * 0.14, fade * (0.54 + (rate - 2.75) * 0.55), 1);
      this.dummy.updateMatrix();
      this.rainMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;

    // 普通水花跟随雨丝触地，雷击时额外喷起一圈水珠，按抛物线回落。
    this.splashMesh.material.opacity = weather * (0.69 + maxFlash * 0.26);
    this.dummy.quaternion.copy(this.facing);
    for (let i = 0; i < this.splashCount; i++) {
      const idx = i * 4;
      const burst = i % 2 === 0 && age < 0.4;
      const sp = burst
        ? age / 0.4
        : (this.rainSeeds[idx + 2] + elapsedSec * this.rainSeeds[idx + 3]) % 1;
      const radius = burst ? sp * (0.47 + this.splashSeeds[i] * 0.95) : sp * 0.16;
      const height = (burst ? 0.42 : 0.1) * (0.48 + this.splashSeeds[i]);
      const x = burst
        ? hit.x
        : this.rainSeeds[idx] + 0.49 * (0.42 + gust * 0.84 + 0.19 * Math.sin(i));
      const z = burst ? hit.z : this.rainSeeds[idx + 1] - 0.28;
      this.dummy.position.set(
        x + radius * Math.cos(i * 2.4),
        0.024 + height * 4 * sp * (1 - sp),
        z + radius * Math.sin(i * 2.4),
      );
      this.dummy.scale.setScalar((1 - sp) * (burst ? 1.95 : 1.16));
      this.dummy.updateMatrix();
      this.splashMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.splashMesh.instanceMatrix.needsUpdate = true;
    this.windRibbonMat.uniforms.uTime.value = elapsedSec;
    this.windRibbonMat.uniforms.uOpacity.value = weather * (0.08 + gust * 0.18);

    // 5. 更新 34 片三维弧面落叶（空中翻滚吹散 + 雨打湿桌贴附滑移）
    this.leavesMesh.material.opacity = Math.min(1, enter * 1.2) * wetFade;
    for (let i = 0; i < this.leafCount; i++) {
      const s = this.leafSeeds[i];
      if (!s.grounded) {
        // 空中狂风卷飞组：从上风口横穿放炮者席位吹向下风口，循环两波饱满落叶潮
        const cycle = (elapsedSec * 0.52 + s.phaseOffset / 6.28) % 1;
        const travel = cycle * 3.1;
        const x = -2.62 + cycle * 5.24 + Math.sin(cycle * Math.PI * 2) * (s.speedX - 3) * 0.42;
        const turbY = Math.sin(elapsedSec * s.swirlFreq + s.phaseOffset) * s.swirlAmp;
        const y = Math.max(0.08, s.startY - cycle * s.fallRate * 1.4 + turbY);
        const z = THREE.MathUtils.clamp(
          s.startZ + travel * s.driftZ * 0.35 + Math.cos(elapsedSec * 2.7 + s.phaseOffset) * 0.18,
          2.8,
          5.55,
        );
        this.dummy.position.set(x, y, z);
        this.dummy.rotation.set(
          elapsedSec * s.rotSpeedX + s.phaseOffset,
          elapsedSec * s.rotSpeedY,
          elapsedSec * s.rotSpeedZ,
        );
        // 进出风场边缘平滑缩放过渡，消除循环跳变
        const edgeScale =
          Math.sin(Math.min(1, cycle * 4.5) * Math.PI * 0.5) * (1 - smooth(cycle, 0.82, 1.0));
        this.dummy.scale.setScalar(Math.max(0.001, s.scale * edgeScale));
      } else {
        // 雨打落桌贴附组：前段从空中被打落至浸湿水洼面 (y = 0.024)，随后平贴湿润台面顺风微滑
        const landTime = 0.58 + (i - 22) * 0.11;
        const touchT = Math.min(1, elapsedSec / landTime);
        const y = THREE.MathUtils.lerp(s.startY, 0.024, touchT * touchT);
        const slide =
          Math.min(elapsedSec, landTime) * 0.92 + Math.max(0, elapsedSec - landTime) * 0.16;
        const x = THREE.MathUtils.clamp(s.startX + slide * s.speedX, -2.18, 2.22);
        const z = THREE.MathUtils.clamp(s.startZ + slide * s.driftZ * 0.2, 3.35, 5.42);
        this.dummy.position.set(x, y, z);
        const airSpin = 1 - touchT;
        this.dummy.rotation.set(
          airSpin * (elapsedSec * s.rotSpeedX),
          s.phaseOffset + slide * 0.45,
          airSpin * (elapsedSec * s.rotSpeedZ),
        );
        this.dummy.scale.setScalar(s.scale * Math.min(1, enter * 1.5));
      }
      this.dummy.updateMatrix();
      this.leavesMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.leavesMesh.instanceMatrix.needsUpdate = true;

    return 0.29 * weather;
  }

  close(): void {
    this.group.visible = false;
    this.thunderLight.intensity = 0;
  }

  dispose(): void {
    this.close();
    for (const bolt of this.bolts) bolt.dispose();
    for (const d of this.disposables) d.dispose();
    this.group.removeFromParent();
  }
}
