import * as THREE from 'three';
import type { TableSide } from '../core/types';
import { SIDE_ROTATIONS } from './TableEnvironment';

const WET_FELT_VERTEX_SHADER = /* glsl */ `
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
    float quadSafety = smoothstep(0.0, 0.09, vUv.x) * smoothstep(1.0, 0.91, vUv.x)
                     * smoothstep(0.0, 0.09, vUv.y) * smoothstep(1.0, 0.93, vUv.y);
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

    float centerGlint = exp(-dot(q * vec2(0.75, 1.05), q * vec2(0.75, 1.05)) * 1.45);
    vec3 lightningReflect = vec3(0.58, 0.80, 0.98) * uFlash * waterFilm
                          * (0.12 * centerGlint + 0.42 * waveCrest * centerGlint + 0.46 * ripples + 0.25 * shoreline);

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
    float endFade = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.72, vUv.x);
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

/** 绘制 512×512 多层次翻涌墨灰积雨云雾贴图 */
function createStormCloudTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  const puffs: Array<[number, number, number, string, string]> = [
    [256, 266, 220, 'rgba(22, 33, 43, 0.92)', 'rgba(15, 24, 32, 0)'],
    [186, 246, 165, 'rgba(30, 44, 56, 0.85)', 'rgba(18, 28, 36, 0)'],
    [328, 252, 168, 'rgba(26, 39, 50, 0.85)', 'rgba(18, 28, 36, 0)'],
    [244, 214, 152, 'rgba(43, 60, 74, 0.75)', 'rgba(24, 35, 45, 0)'],
    [152, 286, 128, 'rgba(19, 29, 38, 0.8)', 'rgba(14, 22, 29, 0)'],
    [358, 288, 132, 'rgba(19, 29, 38, 0.8)', 'rgba(14, 22, 29, 0)'],
  ];

  for (const [x, y, r, c0, c1] of puffs) {
    const g = ctx.createRadialGradient(x, y, r * 0.12, x, y, r);
    g.addColorStop(0, c0);
    g.addColorStop(0.56, c0.replace(/[\d.]+\)$/, '0.48)'));
    g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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
    -hw, -hh, 0,
     hw, -hh, 0,
     hw,  hh, 0,
    -hw,  hh, 0,
    // Plane B (ZY)
    0, -hh, -hw,
    0, -hh,  hw,
    0,  hh,  hw,
    0,  hh, -hw,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
  ]);
  const indices = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * 构建精细三维弧面叶片几何体（纵向自然微拱、中脉微折、叶尖微翘，绝非死板平面片）
 */
function createCurvedLeafGeometry(): THREE.BufferGeometry {
  const segU = 8;
  const segV = 4;
  const length = 0.44;
  const halfWidth = 0.106;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU; // 0 = 叶柄端, 1 = 叶尖端
    // 柳叶/竹叶流线轮廓包络
    const profile = Math.sin(Math.pow(u, 0.72) * Math.PI) * (1 - 0.22 * u);
    const archY = Math.sin(u * Math.PI) * 0.036 - Math.pow(Math.max(0, u - 0.72), 2) * 0.12;
    const x = (u - 0.46) * length;

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV; // 0 .. 1
      const side = (v - 0.5) * 2; // -1 .. +1
      const z = side * halfWidth * Math.max(0.08, profile);
      // 中脉微折出立体叶脊
      const foldY = Math.abs(side) * 0.015 * profile;
      positions.push(x, archY + foldY, z);
      uvs.push(u, v);
    }
  }

  const rowStride = segV + 1;
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * rowStride + iv;
      const b = a + 1;
      const c = (iu + 1) * rowStride + iv;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 绘制 512×256 高精度秋叶/竹叶纹理（含叶柄、主叶脉、羽状侧叶脉与斑驳秋色渐变） */
function createBotanicalLeafTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 256);

  // 1. 叶片外形路径（左端细短叶柄 -> 饱满叶腹 -> 修长叶尖）
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(16, 128);
  ctx.lineTo(44, 126);
  ctx.bezierCurveTo(132, 34, 316, 38, 496, 128);
  ctx.bezierCurveTo(316, 218, 132, 222, 44, 130);
  ctx.lineTo(16, 128);
  ctx.closePath();
  ctx.clip();

  // 叶片斑驳金秋底色渐变（白底偏暖金黄，方便与实例色彩相乘呈现枯金、赭红、苍竹青多色落叶）
  const bodyGrad = ctx.createLinearGradient(36, 56, 488, 198);
  bodyGrad.addColorStop(0, '#c8b878');
  bodyGrad.addColorStop(0.38, '#f0cf7b');
  bodyGrad.addColorStop(0.74, '#e2a856');
  bodyGrad.addColorStop(1, '#b56e33');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, 0, 512, 256);

  // 叶缘自然风干暗褐色微晕
  const rimGrad = ctx.createRadialGradient(246, 128, 36, 256, 128, 228);
  rimGrad.addColorStop(0, 'rgba(255, 248, 220, 0.22)');
  rimGrad.addColorStop(0.7, 'rgba(180, 120, 48, 0.05)');
  rimGrad.addColorStop(1, 'rgba(92, 52, 18, 0.48)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, 0, 512, 256);

  // 中央主叶脉
  ctx.strokeStyle = 'rgba(255, 244, 198, 0.78)';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(18, 128);
  ctx.quadraticCurveTo(256, 125, 490, 128);
  ctx.stroke();

  // 10 对细腻羽状侧脉
  ctx.strokeStyle = 'rgba(255, 240, 186, 0.44)';
  ctx.lineWidth = 1.9;
  for (let i = 1; i <= 10; i++) {
    const t = i / 11;
    const x0 = 54 + t * 392;
    const span = Math.sin(Math.pow(t, 0.75) * Math.PI) * 74;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x0, 128);
      ctx.quadraticCurveTo(x0 + 24, 128 + dir * span * 0.56, x0 + 52, 128 + dir * span * 0.92);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 叶柄深褐勾勒
  ctx.strokeStyle = '#6e4720';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(14, 128);
  ctx.lineTo(48, 128);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 递归中点位移三维折线闪电生成 */
function buildLightningPoints(
  start: THREE.Vector3,
  end: THREE.Vector3,
  subdivisions: number,
  jitterScale: number,
  rand: () => number,
): THREE.Vector3[] {
  let pts = [start.clone(), end.clone()];
  let disp = jitterScale;
  for (let l = 0; l < subdivisions; l++) {
    const next: THREE.Vector3[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const mid = a.clone().lerp(b, 0.5);
      mid.x += (rand() - 0.5) * disp;
      mid.z += (rand() - 0.5) * disp;
      mid.y += (rand() - 0.5) * disp * 0.25;
      next.push(mid, b);
    }
    pts = next;
    disp *= 0.54;
  }
  return pts;
}

interface StormBolt {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  plasmaMat: THREE.MeshBasicMaterial;
  impactLocal: THREE.Vector3;
  strikeAt: number;
  geometries: THREE.BufferGeometry[];
}

function createStormBolt(
  skyStart: THREE.Vector3,
  impactLocal: THREE.Vector3,
  strikeAt: number,
  seed: number,
): StormBolt {
  let s = seed;
  const rand = () => {
    s = (s * 48271) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const plasmaMat = new THREE.MeshBasicMaterial({
    color: 0x60a5fa,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];

  const trunkPts = buildLightningPoints(skyStart, impactLocal, 5, 0.86, rand);
  const trunkCurve = new THREE.CatmullRomCurve3(trunkPts, false, 'catmullrom', 0.12);
  const cGeo = new THREE.TubeGeometry(trunkCurve, 68, 0.03, 7, false);
  const pGeo = new THREE.TubeGeometry(trunkCurve, 68, 0.085, 8, false);
  geometries.push(cGeo, pGeo);

  const cMesh = new THREE.Mesh(cGeo, coreMat);
  const pMesh = new THREE.Mesh(pGeo, plasmaMat);
  cMesh.renderOrder = 15;
  pMesh.renderOrder = 14;
  group.add(pMesh, cMesh);

  for (const [bIdx, frac] of [0.2, 0.36, 0.52, 0.68, 0.8].entries()) {
    const idx = Math.min(trunkPts.length - 2, Math.max(1, Math.round(frac * (trunkPts.length - 1))));
    const bStart = trunkPts[idx].clone();
    const ang = bIdx * 1.55 + rand() * 0.9;
    const reach = (1 - frac) * (0.72 + rand() * 0.45) + 0.32;
    const bEnd = new THREE.Vector3(
      bStart.x + Math.cos(ang) * reach,
      Math.max(0.18, bStart.y - bStart.y * (0.45 + rand() * 0.3)),
      bStart.z + Math.sin(ang) * reach * 0.65,
    );
    const bPts = buildLightningPoints(bStart, bEnd, 4, 0.34, rand);
    const bCurve = new THREE.CatmullRomCurve3(bPts, false, 'catmullrom', 0.14);
    const bcGeo = new THREE.TubeGeometry(bCurve, 24, 0.014, 6, false);
    const bpGeo = new THREE.TubeGeometry(bCurve, 24, 0.042, 6, false);
    geometries.push(bcGeo, bpGeo);
    const bc = new THREE.Mesh(bcGeo, coreMat);
    const bp = new THREE.Mesh(bpGeo, plasmaMat);
    bc.renderOrder = 15;
    bp.renderOrder = 14;
    group.add(bp, bc);
  }

  group.visible = false;
  return { group, coreMat, plasmaMat, impactLocal, strikeAt, geometries };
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
    let a = (i / 10) * Math.PI * 2 + (rand() - 0.5) * 0.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      a += (rand() - 0.5) * 0.75;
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

/**
 * 「一炮多响」放炮者局部席位专属 3D 特效：
 * 狂风呼啸（弧形气流风带） + 倾盆斜雨（160 道晶莹斜雨丝 & 飞溅水珠） + 电闪雷鸣（翻涌墨云 + 云内紫电 + 三道错落分叉惊雷）
 * + 落叶吹散（26 片带叶脉三维弧面秋叶空中翻滚与湿桌贴附） + 浸湿局部座位（FBM 渗透湿绒 + 水膜镜面雷光倒影 + 雨滴涟漪）
 */
export class MultiPaoStorm3D {
  readonly group = new THREE.Group();
  private readonly seatRoot = new THREE.Group();

  // 1. 局部浸湿水膜桌面
  private readonly wetPatchMat: THREE.ShaderMaterial;
  private readonly wetPatchMesh: THREE.Mesh;

  // 2. 墨灰积雨雷云与云内闪光
  private readonly cloudGroup = new THREE.Group();
  private readonly cloudPuffs: Array<{
    mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    basePos: THREE.Vector3;
    speed: number;
  }> = [];
  private readonly cloudInnerGlows: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];

  // 3. 三道错落分叉惊雷 + 落点电弧光斑 + 雷电动态光源
  private bolts: StormBolt[] = [];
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
  private readonly windRibbons: THREE.Mesh[] = [];

  // 5. 34 片三维弧面叶脉吹散落叶
  private readonly leafCount = 34;
  private readonly leavesMesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly leafSeeds: LeafParticleSeed[] = [];

  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly dummy = new THREE.Object3D();

  constructor() {
    this.group.visible = false;
    this.group.add(this.seatRoot);

    // ==================== 1. 局部座位浸湿水膜与雨滴涟漪 ====================
    this.wetPatchMat = new THREE.ShaderMaterial({
      vertexShader: WET_FELT_VERTEX_SHADER,
      fragmentShader: WET_FELT_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uWetSpread: { value: 0 },
        uOpacity: { value: 0 },
        uFlash: { value: 0 },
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
    const cloudTex = createStormCloudTexture();
    const cloudGlowTex = createCloudGlowTexture();
    const puffGeo = new THREE.PlaneGeometry(2.45, 1.55);

    const puffConfigs: Array<[number, number, number, number, number]> = [
      [-1.35, 3.82, 4.55, 1.08, 0.25],
      [-0.45, 3.98, 4.38, 1.24, -0.18],
      [0.52, 3.94, 4.42, 1.22, 0.22],
      [1.38, 3.78, 4.58, 1.05, -0.24],
      [-0.88, 3.68, 4.78, 1.12, 0.15],
      [0.12, 3.72, 4.82, 1.28, -0.14],
      [0.96, 3.66, 4.75, 1.1, 0.19],
    ];
    for (const [x, y, z, sc, spd] of puffConfigs) {
      const mat = new THREE.MeshBasicMaterial({
        map: cloudTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(puffGeo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(sc);
      mesh.rotation.x = 0.42;
      mesh.renderOrder = 13;
      this.cloudGroup.add(mesh);
      this.cloudPuffs.push({ mesh, basePos: new THREE.Vector3(x, y, z), speed: spd });
      this.disposables.push(mat);
    }

    const glowGeo = new THREE.PlaneGeometry(1.9, 1.35);
    for (const gx of [-0.95, 0.05, 0.95]) {
      const gMat = new THREE.MeshBasicMaterial({
        map: cloudGlowTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const gm = new THREE.Mesh(glowGeo, gMat);
      gm.position.set(gx, 3.72, 4.52);
      gm.rotation.x = 0.55;
      gm.renderOrder = 14;
      this.cloudGroup.add(gm);
      this.cloudInnerGlows.push(gm);
      this.disposables.push(gMat);
    }
    this.seatRoot.add(this.cloudGroup);

    // 地面三处雷击电弧光斑（紧凑精致的分支电弧，不泛白掩盖深色浸湿绒面）
    const crackleTex = createGroundCrackleTexture();
    const crackleGeo = new THREE.PlaneGeometry(1.08, 1.08);
    for (let i = 0; i < 3; i++) {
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
    const rainGeo = createCrossedRainGeometry(0.052, 0.72);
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
      this.rainSeeds[i * 4 + 0] = Math.cos(ang) * rad * 2.38; // local X
      this.rainSeeds[i * 4 + 1] = 4.35 + Math.sin(ang) * rad * 1.16; // local Z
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
    this.splashSeeds = new Float32Array(this.splashCount * 4);
    for (let i = 0; i < this.splashCount; i++) {
      this.splashSeeds[i * 4 + 0] = (((i * 29) % 41) / 40 - 0.5) * 4.2;
      this.splashSeeds[i * 4 + 1] = 3.35 + (((i * 17) % 31) / 30) * 1.98;
      this.splashSeeds[i * 4 + 2] = ((i * 43) % 37) / 37;
      this.splashSeeds[i * 4 + 3] = 4.2 + (i % 5) * 0.55;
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
      const rGeo = new THREE.TubeGeometry(curve, 44, 0.068, 6, false);
      const rMesh = new THREE.Mesh(rGeo, this.windRibbonMat);
      rMesh.scale.set(1, 0.68, 1);
      rMesh.renderOrder = 12;
      this.seatRoot.add(rMesh);
      this.windRibbons.push(rMesh);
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
        scale: 0.96 + h3 * 0.46,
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

  private clearBolts(): void {
    for (const b of this.bolts) {
      b.group.removeFromParent();
      b.coreMat.dispose();
      b.plasmaMat.dispose();
      for (const g of b.geometries) g.dispose();
    }
    this.bolts = [];
  }

  /** 启动一炮多响放炮者席位风暴（paoSide 为放炮者方位） */
  prepare(paoSide: TableSide): void {
    this.group.visible = true;
    this.seatRoot.rotation.y = SIDE_ROTATIONS[paoSide];
    // 三道闪电随座位根节点旋转，保留首页已上传的几何体和材质。
    if (this.bolts.length) return;

    const seedBase = Math.floor(performance.now() % 8191) + 101;
    const configs: Array<[THREE.Vector3, THREE.Vector3, number]> = [
      [new THREE.Vector3(-1.05, 3.82, 4.48), new THREE.Vector3(-0.92, 0.12, 4.66), 0.1],
      [new THREE.Vector3(0.08, 3.92, 4.42), new THREE.Vector3(0.04, 0.12, 4.74), 0.34],
      [new THREE.Vector3(1.08, 3.8, 4.5), new THREE.Vector3(0.95, 0.12, 4.64), 0.58],
    ];
    configs.forEach(([sky, impact, strikeAt], idx) => {
      const bolt = createStormBolt(sky, impact, strikeAt, seedBase + idx * 419);
      this.seatRoot.add(bolt.group);
      this.bolts.push(bolt);
      this.crackleDecals[idx].position.set(impact.x, 0.016, impact.z);
    });
  }

  /**
   * 推进单帧风暴演出（总长约 3.2s，t ∈ [0, 1]），返回全局环境压暗系数 dim
   */
  update(t: number, cameraQuat?: THREE.Quaternion): number {
    this.group.visible = true;
    const smooth = THREE.MathUtils.smoothstep;
    const elapsedSec = t * 3.2;
    const enter = smooth(t, 0.0, 0.1);
    const stormFade = 1 - smooth(t, 0.76, 0.98);
    // 浸湿水渍比风雨更晚消退，保留雨后桌面湿漉漉的余韵至最后一刻
    const wetFade = 1 - smooth(t, 0.84, 1.0);

    // 1. 三道错落惊雷强度计算（t = 0.10, 0.34, 0.58 各干脆劈落一次）
    let maxFlash = 0;
    let activeLightX = 0;
    this.bolts.forEach((bolt, idx) => {
      const dtStrike = t - bolt.strikeAt;
      let flash = 0;
      if (dtStrike >= -0.012 && dtStrike <= 0.16) {
        flash =
          dtStrike < 0.015
            ? smooth(dtStrike, -0.012, 0.015)
            : Math.exp(-(((dtStrike - 0.015) / 0.052) ** 2));
      }
      bolt.group.visible = flash > 0.03;
      bolt.coreMat.opacity = THREE.MathUtils.clamp(flash * 1.25, 0, 1);
      bolt.plasmaMat.opacity = THREE.MathUtils.clamp(flash * 0.92, 0, 1);

      if (flash > maxFlash) {
        maxFlash = flash;
        activeLightX = bolt.impactLocal.x;
      }

      // 对应落点电弧裂纹（随雷击瞬间炸裂并快速衰减，凸显浸湿深色水洼与涟漪）
      const crackleLife =
        dtStrike < 0
          ? 0
          : Math.max(flash * 0.92, 0.24 * Math.exp(-dtStrike * 11.0)) * stormFade;
      const decal = this.crackleDecals[idx];
      decal.visible = crackleLife > 0.02;
      decal.material.opacity = Math.min(0.9, crackleLife);
      decal.scale.setScalar(0.85 + Math.min(0.3, Math.max(0, dtStrike) * 1.1));

      // 云团内部同步滚雷紫白闪光
      if (this.cloudInnerGlows[idx]) {
        this.cloudInnerGlows[idx].material.opacity = flash * 0.92;
      }
    });

    this.thunderLight.position.x = activeLightX;
    this.thunderLight.intensity = maxFlash * 8.2 + enter * stormFade * 0.85;

    // 2. 更新局部浸湿水膜与雨滴涟漪
    this.wetPatchMat.uniforms.uTime.value = elapsedSec;
    this.wetPatchMat.uniforms.uWetSpread.value = smooth(t, 0.03, 0.46);
    this.wetPatchMat.uniforms.uOpacity.value = smooth(t, 0.03, 0.16) * wetFade;
    this.wetPatchMat.uniforms.uFlash.value = maxFlash;

    // 3. 更新翻涌墨灰雷云
    const invSeatQuat = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      -this.seatRoot.rotation.y,
    );
    for (const puff of this.cloudPuffs) {
      puff.mesh.position.x = puff.basePos.x + Math.sin(elapsedSec * 1.3 + puff.basePos.z) * 0.16 + elapsedSec * puff.speed * 0.35;
      puff.mesh.position.y = puff.basePos.y + Math.cos(elapsedSec * 1.8 + puff.basePos.x) * 0.06;
      if (cameraQuat) {
        puff.mesh.quaternion.copy(invSeatQuat).multiply(cameraQuat);
      }
      puff.mesh.material.opacity = enter * stormFade * 0.88;
    }
    if (cameraQuat) {
      for (const gm of this.cloudInnerGlows) {
        gm.quaternion.copy(invSeatQuat).multiply(cameraQuat);
      }
    }

    // 4. 更新 180 道狂风倾盆斜雨（约 27° 横风斜射）+ 44 颗水面飞溅水珠
    const windSlantZ = -0.47; // ~27° 横向风驱倾角
    const gustSway = Math.sin(elapsedSec * 5.2) * 0.06;
    this.rainMesh.material.opacity = enter * stormFade * (0.76 + maxFlash * 0.24);
    for (let i = 0; i < this.rainCount; i++) {
      const bx = this.rainSeeds[i * 4 + 0];
      const bz = this.rainSeeds[i * 4 + 1];
      const phase0 = this.rainSeeds[i * 4 + 2];
      const rate = this.rainSeeds[i * 4 + 3];
      const fallP = (phase0 + elapsedSec * rate) % 1;

      const y = THREE.MathUtils.lerp(3.85, 0.12, fallP);
      // 雨滴自左向右斜吹穿过席位
      const x = bx + (fallP - 0.5) * 1.75;
      const z = bz - (fallP - 0.5) * 0.25;
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0.08, 0, windSlantZ + gustSway);
      this.dummy.scale.set(1, 0.88 + (i % 4) * 0.12, 1);
      this.dummy.updateMatrix();
      this.rainMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;

    this.splashMesh.material.opacity = enter * stormFade * 0.78;
    for (let i = 0; i < this.splashCount; i++) {
      const sx = this.splashSeeds[i * 4 + 0];
      const sz = this.splashSeeds[i * 4 + 1];
      const sp0 = this.splashSeeds[i * 4 + 2];
      const sRate = this.splashSeeds[i * 4 + 3];
      const sp = (sp0 + elapsedSec * sRate) % 1;
      const hop = Math.sin(sp * Math.PI) * 0.14;
      this.dummy.position.set(sx + sp * 0.12, 0.02 + hop, sz);
      this.dummy.rotation.set(-Math.PI / 4, 0, 0);
      const sc = Math.sin(sp * Math.PI) * 1.15;
      this.dummy.scale.setScalar(Math.max(0.01, sc));
      this.dummy.updateMatrix();
      this.splashMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.splashMesh.instanceMatrix.needsUpdate = true;

    // 更新 4 道立体弧形疾风流线丝带
    this.windRibbonMat.uniforms.uTime.value = elapsedSec;
    this.windRibbonMat.uniforms.uOpacity.value = enter * stormFade * 0.72;

    // 5. 更新 34 片三维弧面落叶（空中翻滚吹散 + 雨打湿桌贴附滑移）
    this.leavesMesh.material.opacity = Math.min(1, enter * 1.2) * wetFade;
    for (let i = 0; i < this.leafCount; i++) {
      const s = this.leafSeeds[i];
      if (!s.grounded) {
        // 空中狂风卷飞组：从上风口横穿放炮者席位吹向下风口，循环两波饱满落叶潮
        const cycle = (elapsedSec * 0.52 + s.phaseOffset / 6.28) % 1;
        const travel = cycle * 3.1;
        const x = -2.75 + travel * (s.speedX * 0.76);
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
        const edgeScale = Math.sin(Math.min(1, cycle * 4.5) * Math.PI * 0.5) * (1 - smooth(cycle, 0.82, 1.0));
        this.dummy.scale.setScalar(Math.max(0.001, s.scale * edgeScale));
      } else {
        // 雨打落桌贴附组：前段从空中被打落至浸湿水洼面 (y = 0.024)，随后平贴湿润台面顺风微滑
        const touchT = Math.min(1, elapsedSec / (0.58 + (i - 22) * 0.11));
        const y = THREE.MathUtils.lerp(s.startY, 0.024, touchT * touchT);
        const slide = touchT < 1 ? elapsedSec * 0.92 : 0.58 + (elapsedSec - 0.58) * 0.16;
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

    return 0.48 * enter * stormFade;
  }

  close(): void {
    this.group.visible = false;
    this.thunderLight.intensity = 0;
  }

  dispose(): void {
    this.close();
    this.clearBolts();
    for (const d of this.disposables) d.dispose();
    this.group.removeFromParent();
  }
}
