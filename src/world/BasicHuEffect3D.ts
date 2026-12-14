import * as THREE from 'three';
import type { TableSide } from '../core/types';
import { SIDE_ROTATIONS } from './TableEnvironment';
import { OPPONENT_HAND_RADIUS, SELF_HAND_RADIUS } from './TableLayoutEngine';
import { TILE_D, TILE_H, TILE_W } from './RoundedTileFactory';

export type BasicHuMode = 'zimo' | 'dianpao';

const BEAM_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mvPos.xyz;
    vNormalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BEAM_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uReach;
  uniform float uEdgePower;
  uniform vec3 uColorCore;
  uniform vec3 uColorRim;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  void main() {
    // 圆柱侧面法线与视线夹角做菲涅尔柔化，彻底消除几何硬边
    vec3 viewDir = normalize(-vViewPos);
    float facing = abs(dot(normalize(vNormalView), viewDir));
    float fresnel = pow(clamp(facing, 0.0, 1.0), uEdgePower);

    // 自上而下贯通生长：vUv.y = 1 为天顶起点，vUv.y = 0 为胡牌牌面落点
    float fromTop = 1.0 - vUv.y;
    float reachMask = 1.0 - smoothstep(max(0.001, uReach - 0.14), uReach + 0.02, fromTop);

    // 底部落牌处最明亮，整道光柱通体清晰饱满，向天顶自然柔和消散
    float topFade = smoothstep(1.0, 0.80, vUv.y);
    float bottomBoost = 0.72 + 0.78 * pow(1.0 - vUv.y, 1.35);

    // 细腻纵向流光神芒条纹
    float angle = vUv.x * 6.2831853;
    float rays = 0.86 + 0.14 * sin(angle * 10.0 - uTime * 3.8) * cos(angle * 4.0 + uTime * 2.3);

    float alpha = clamp(fresnel * reachMask * topFade * bottomBoost * rays * uOpacity, 0.0, 1.0);
    vec3 col = mix(uColorRim, uColorCore, clamp(fresnel * (1.18 - vUv.y * 0.32), 0.0, 1.0));
    // Three.js AdditiveBlending 默认已乘 SrcAlpha，此处直接输出 col 避免 alpha 二次平方衰减导致上段光柱过淡
    gl_FragColor = vec4(col, alpha);
  }
`;

/** 绘制自摸牌面落光星芒与金丝罗盘纹理（512×512） */
function createSunburstTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const cx = 256;
  const cy = 256;

  // 中心微透留白以保持胡牌牌面花色字迹清晰，牌缘向四周绽放柔和高光光晕
  const baseGrad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 245);
  baseGrad.addColorStop(0, 'rgba(255, 253, 240, 0.22)');
  baseGrad.addColorStop(0.16, 'rgba(255, 242, 185, 0.72)');
  baseGrad.addColorStop(0.42, 'rgba(245, 188, 72, 0.36)');
  baseGrad.addColorStop(0.78, 'rgba(217, 148, 38, 0.08)');
  baseGrad.addColorStop(1, 'rgba(217, 148, 38, 0)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 512, 512);

  // 12 道细腻放射瑞芒
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 12; i++) {
    ctx.rotate((Math.PI * 2) / 12);
    const len = i % 2 === 0 ? 236 : 178;
    const width = i % 2 === 0 ? 18 : 11;
    const g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, 'rgba(255, 252, 230, 0.72)');
    g.addColorStop(0.45, 'rgba(252, 214, 112, 0.32)');
    g.addColorStop(1, 'rgba(252, 214, 112, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -width * 0.45);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, width * 0.45);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 双圈精细暗金瑞纹环
  ctx.strokeStyle = 'rgba(255, 238, 178, 0.55)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([8, 10]);
  ctx.strokeStyle = 'rgba(255, 224, 130, 0.42)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(cx, cy, 148, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 绘制放炮雷击牌面电弧裂纹贴图（Lichtenberg 分叉电弧，512×512） */
function createElectricCrackleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const cx = 256;
  const cy = 256;

  const core = ctx.createRadialGradient(cx, cy, 4, cx, cy, 220);
  core.addColorStop(0, 'rgba(255, 255, 255, 1)');
  core.addColorStop(0.16, 'rgba(186, 230, 253, 0.9)');
  core.addColorStop(0.42, 'rgba(96, 165, 250, 0.35)');
  core.addColorStop(0.75, 'rgba(129, 140, 248, 0.08)');
  core.addColorStop(1, 'rgba(129, 140, 248, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, 512, 512);

  // 确定性伪随机分叉电弧
  let seed = 137;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const drawArc = (
    x0: number,
    y0: number,
    angle: number,
    length: number,
    width: number,
    depth: number,
  ) => {
    const steps = 7;
    const stepLen = length / steps;
    let x = x0;
    let y = y0;
    let curAng = angle;

    // 外层蓝紫辉光
    const pts: [number, number][] = [[x, y]];
    for (let s = 1; s <= steps; s++) {
      curAng += (rand() - 0.5) * 0.72;
      x += Math.cos(curAng) * stepLen;
      y += Math.sin(curAng) * stepLen;
      pts.push([x, y]);
      if (depth < 2 && s === 3 && rand() > 0.25) {
        drawArc(
          x,
          y,
          curAng + (rand() > 0.5 ? 0.65 : -0.65),
          length * 0.52,
          width * 0.62,
          depth + 1,
        );
      }
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.65)';
    ctx.lineWidth = width * 2.6;
    ctx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();

    ctx.strokeStyle = 'rgba(248, 252, 255, 0.96)';
    ctx.lineWidth = width;
    ctx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.stroke();
  };

  for (let i = 0; i < 11; i++) {
    const baseAngle = (i / 11) * Math.PI * 2 + (rand() - 0.5) * 0.25;
    drawArc(cx, cy, baseAngle, 150 + rand() * 78, 2.8, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 柔和扩散光环贴图 */
function createRippleRingTexture(innerHex: string, outerHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 72, 128, 128, 124);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.55, outerHex);
  g.addColorStop(0.78, innerHex);
  g.addColorStop(0.92, outerHex);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 粒子柔光圆点贴图 */
function createSoftDotTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.38, 'rgba(255,246,210,0.75)');
  g.addColorStop(1, 'rgba(255,246,210,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 麻将牌矩形边缘发光框贴图（精准框住平摊胡牌张四周边缘） */
function createTileRimFrameTexture(coreRgba: string, glowRgba: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 340;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 340);

  ctx.shadowColor = glowRgba;
  ctx.shadowBlur = 24;
  ctx.strokeStyle = coreRgba;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.roundRect(34, 34, 188, 272, 26);
  ctx.stroke();

  ctx.shadowBlur = 10;
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.roundRect(34, 34, 188, 272, 26);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 递归中点位移生成三维锯齿折线点列 */
function buildJaggedPolyline(
  start: THREE.Vector3,
  end: THREE.Vector3,
  subdivisions: number,
  jitterScale: number,
  rand: () => number,
): THREE.Vector3[] {
  let pts = [start.clone(), end.clone()];
  let disp = jitterScale;
  for (let level = 0; level < subdivisions; level++) {
    const next: THREE.Vector3[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const mid = a.clone().lerp(b, 0.5);
      mid.x += (rand() - 0.5) * disp;
      mid.z += (rand() - 0.5) * disp;
      mid.y += (rand() - 0.5) * disp * 0.28;
      next.push(mid, b);
    }
    pts = next;
    disp *= 0.54;
  }
  return pts;
}

interface BoltVariant {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  trunkTubularSegments: number;
}

/** 构建一组含主雷干 + 5 条分叉枝雷的双层圆管三维闪电模型 */
function createLightningBoltVariant(
  skyOffset: THREE.Vector3,
  coreMat: THREE.MeshBasicMaterial,
  plasmaMat: THREE.MeshBasicMaterial,
  seedBase: number,
): BoltVariant {
  let s = seedBase;
  const rand = () => {
    s = (s * 48271) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const impact = new THREE.Vector3(0, 0, 0);
  const trunkPts = buildJaggedPolyline(skyOffset, impact, 5, 0.92, rand); // 33 个折点

  const trunkCurve = new THREE.CatmullRomCurve3(trunkPts, false, 'catmullrom', 0.12);
  const trunkSegs = 72;
  const coreGeo = new THREE.TubeGeometry(trunkCurve, trunkSegs, 0.032, 7, false);
  const plasmaGeo = new THREE.TubeGeometry(trunkCurve, trunkSegs, 0.088, 8, false);
  geometries.push(coreGeo, plasmaGeo);

  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  const plasmaMesh = new THREE.Mesh(plasmaGeo, plasmaMat);
  coreMesh.renderOrder = 12;
  plasmaMesh.renderOrder = 11;
  group.add(plasmaMesh, coreMesh);

  // 5 条向外下方劈裂的分叉枝雷
  const branchFractions = [0.22, 0.36, 0.52, 0.66, 0.78];
  branchFractions.forEach((frac, bIdx) => {
    const idx = Math.min(trunkPts.length - 2, Math.max(1, Math.round(frac * (trunkPts.length - 1))));
    const branchStart = trunkPts[idx].clone();
    const ang = bIdx * 1.65 + rand() * 0.9;
    const reach = (1 - frac) * (0.75 + rand() * 0.55) + 0.35;
    const drop = Math.max(0.18, branchStart.y * (0.48 + rand() * 0.32));
    const branchEnd = new THREE.Vector3(
      branchStart.x + Math.cos(ang) * reach,
      Math.max(0.08, branchStart.y - drop),
      branchStart.z + Math.sin(ang) * reach,
    );
    const bPts = buildJaggedPolyline(branchStart, branchEnd, 4, 0.36, rand);
    const bCurve = new THREE.CatmullRomCurve3(bPts, false, 'catmullrom', 0.14);
    const bCoreGeo = new THREE.TubeGeometry(bCurve, 26, 0.015, 6, false);
    const bPlasmaGeo = new THREE.TubeGeometry(bCurve, 26, 0.045, 6, false);
    geometries.push(bCoreGeo, bPlasmaGeo);

    const bCore = new THREE.Mesh(bCoreGeo, coreMat);
    const bPlasma = new THREE.Mesh(bPlasmaGeo, plasmaMat);
    bCore.renderOrder = 12;
    bPlasma.renderOrder = 11;
    group.add(bPlasma, bCore);
  });

  group.visible = false;
  return { group, geometries, trunkTubularSegments: trunkSegs };
}

/**
 * 普通胡牌专属 3D 特效舞台：
 * - 自摸 (zimo)：一道圣洁温润的天光瑞柱聚焦打在手牌最右侧的胡牌张上，配落光星芒、牌框金辉、双圈涟漪与浮升金尘
 * - 放炮 (dianpao)：一道高能三维分叉闪电自点炮方位上空劈落至手牌最右侧的胡牌张上，配多段雷闪、牌面电弧裂纹与飞溅电火花
 */
export class BasicHuEffect3D {
  readonly group = new THREE.Group();

  // --- 自摸天光组件 ---
  private readonly zimoGroup = new THREE.Group();
  private readonly beamCoreMat: THREE.ShaderMaterial;
  private readonly beamVeilMat: THREE.ShaderMaterial;
  private readonly beamCoreMesh: THREE.Mesh;
  private readonly beamVeilMesh: THREE.Mesh;
  private readonly zimoSunburst: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly zimoTileRim: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly zimoRipples: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[];
  private readonly zimoMotes: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly zimoMoteSeeds: Float32Array;
  private readonly zimoLight: THREE.PointLight;

  // --- 放炮闪电组件（单次轰击放炮者席位） ---
  private readonly dianpaoGroup = new THREE.Group();
  private readonly boltCoreMat: THREE.MeshBasicMaterial;
  private readonly boltPlasmaMat: THREE.MeshBasicMaterial;
  private singleBolt: BoltVariant | null = null;
  private readonly crackleDecal: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly dianpaoRipple: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly sparksMesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  private readonly sparkDirs: THREE.Vector3[] = [];
  private readonly lightningLight: THREE.PointLight;

  private readonly sharedDisposables: Array<{ dispose(): void }> = [];
  private readonly beamHeight = 5.1;

  constructor() {
    this.group.visible = false;
    this.group.add(this.zimoGroup, this.dianpaoGroup);

    // ==================== 1. 构建「自摸 · 天光瑞柱」 ====================
    this.beamCoreMat = new THREE.ShaderMaterial({
      vertexShader: BEAM_VERTEX_SHADER,
      fragmentShader: BEAM_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uReach: { value: 0 },
        uEdgePower: { value: 1.45 },
        uColorCore: { value: new THREE.Color(0xfffef2) },
        uColorRim: { value: new THREE.Color(0xfcd34d) },
      },
    });

    this.beamVeilMat = new THREE.ShaderMaterial({
      vertexShader: BEAM_VERTEX_SHADER,
      fragmentShader: BEAM_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uReach: { value: 0 },
        uEdgePower: { value: 2.25 },
        uColorCore: { value: new THREE.Color(0xfde68a) },
        uColorRim: { value: new THREE.Color(0xd97706) },
      },
    });

    const coreCyl = new THREE.CylinderGeometry(0.14, 0.28, this.beamHeight, 32, 1, true);
    const veilCyl = new THREE.CylinderGeometry(0.32, 0.66, this.beamHeight, 32, 1, true);
    this.beamCoreMesh = new THREE.Mesh(coreCyl, this.beamCoreMat);
    this.beamVeilMesh = new THREE.Mesh(veilCyl, this.beamVeilMat);
    this.beamCoreMesh.position.y = this.beamHeight * 0.5;
    this.beamVeilMesh.position.y = this.beamHeight * 0.5;
    this.beamCoreMesh.renderOrder = 10;
    this.beamVeilMesh.renderOrder = 9;

    const sunburstTex = createSunburstTexture();
    const sunburstGeo = new THREE.PlaneGeometry(1.55, 1.55);
    const sunburstMat = new THREE.MeshBasicMaterial({
      map: sunburstTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.zimoSunburst = new THREE.Mesh(sunburstGeo, sunburstMat);
    this.zimoSunburst.rotation.x = -Math.PI / 2;
    this.zimoSunburst.renderOrder = 8;

    const zimoRimTex = createTileRimFrameTexture(
      'rgba(255, 236, 153, 0.96)',
      'rgba(245, 180, 51, 0.9)',
    );
    const tileRimGeo = new THREE.PlaneGeometry(TILE_W * 1.42, TILE_H * 1.36);
    const zimoRimMat = new THREE.MeshBasicMaterial({
      map: zimoRimTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.zimoTileRim = new THREE.Mesh(tileRimGeo, zimoRimMat);
    this.zimoTileRim.rotation.x = -Math.PI / 2;
    this.zimoTileRim.renderOrder = 9;

    const goldRingTex = createRippleRingTexture(
      'rgba(255, 245, 196, 0.9)',
      'rgba(245, 184, 65, 0.28)',
    );
    const ringPlaneGeo = new THREE.PlaneGeometry(1, 1);
    this.zimoRipples = [0, 1].map(() => {
      const mat = new THREE.MeshBasicMaterial({
        map: goldRingTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(ringPlaneGeo, mat);
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 8;
      this.sharedDisposables.push(mat);
      return m;
    });

    // 28 颗浮升流光金尘
    const moteCount = 28;
    const motePos = new Float32Array(moteCount * 3);
    this.zimoMoteSeeds = new Float32Array(moteCount * 4);
    for (let i = 0; i < moteCount; i++) {
      this.zimoMoteSeeds[i * 4 + 0] = (Math.sin(i * 12.7) * 0.5 + 0.5) * Math.PI * 2;
      this.zimoMoteSeeds[i * 4 + 1] = 0.08 + ((i * 17) % 13) * 0.028;
      this.zimoMoteSeeds[i * 4 + 2] = ((i * 29) % 19) / 19;
      this.zimoMoteSeeds[i * 4 + 3] = 0.65 + ((i * 7) % 11) * 0.08;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const dotTex = createSoftDotTexture();
    const moteMat = new THREE.PointsMaterial({
      map: dotTex,
      color: 0xfff3b8,
      size: 0.13,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.zimoMotes = new THREE.Points(moteGeo, moteMat);
    this.zimoMotes.renderOrder = 11;

    this.zimoLight = new THREE.PointLight(0xfff1ba, 0, 4.2, 1.6);
    this.zimoGroup.add(
      this.beamVeilMesh,
      this.beamCoreMesh,
      this.zimoSunburst,
      this.zimoTileRim,
      ...this.zimoRipples,
      this.zimoMotes,
      this.zimoLight,
    );

    // ==================== 2. 构建「放炮 · 惊雷分叉闪电」 ====================
    this.boltCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.boltPlasmaMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const crackleTex = createElectricCrackleTexture();
    const crackleGeo = new THREE.PlaneGeometry(2.05, 2.05);
    const crackleMat = new THREE.MeshBasicMaterial({
      map: crackleTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.crackleDecal = new THREE.Mesh(crackleGeo, crackleMat);
    this.crackleDecal.rotation.x = -Math.PI / 2;
    this.crackleDecal.renderOrder = 9;

    const elecRingTex = createRippleRingTexture(
      'rgba(224, 242, 254, 0.95)',
      'rgba(129, 140, 248, 0.35)',
    );
    const dianpaoRippleMat = new THREE.MeshBasicMaterial({
      map: elecRingTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.dianpaoRipple = new THREE.Mesh(ringPlaneGeo, dianpaoRippleMat);
    this.dianpaoRipple.rotation.x = -Math.PI / 2;
    this.dianpaoRipple.renderOrder = 8;

    // 22 颗飞溅高压电火花细条
    const sparkCount = 22;
    const sparkGeo = new THREE.BoxGeometry(0.024, 0.024, 0.15);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparksMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, sparkCount);
    this.sparksMesh.renderOrder = 12;
    for (let i = 0; i < sparkCount; i++) {
      const ang = (i / sparkCount) * Math.PI * 2 + Math.sin(i * 9.1) * 0.22;
      const spd = 1.7 + ((i * 13) % 9) * 0.3;
      const up = 2.2 + ((i * 7) % 11) * 0.28;
      this.sparkDirs.push(new THREE.Vector3(Math.cos(ang) * spd, up, Math.sin(ang) * spd));
    }

    this.lightningLight = new THREE.PointLight(0xbae6fd, 0, 5.8, 1.5);
    this.dianpaoGroup.add(
      this.crackleDecal,
      this.dianpaoRipple,
      this.sparksMesh,
      this.lightningLight,
    );

    this.sharedDisposables.push(
      this.beamCoreMat,
      this.beamVeilMat,
      coreCyl,
      veilCyl,
      sunburstTex,
      sunburstGeo,
      sunburstMat,
      zimoRimTex,
      tileRimGeo,
      zimoRimMat,
      goldRingTex,
      ringPlaneGeo,
      moteGeo,
      dotTex,
      moteMat,
      this.boltCoreMat,
      this.boltPlasmaMat,
      crackleTex,
      crackleGeo,
      crackleMat,
      elecRingTex,
      dianpaoRippleMat,
      sparkGeo,
      sparkMat,
    );
  }

  private clearBolts(): void {
    if (this.singleBolt) {
      this.singleBolt.group.removeFromParent();
      for (const g of this.singleBolt.geometries) g.dispose();
      this.singleBolt = null;
    }
  }

  /** 计算放炮者席位受雷击的世界落点坐标（位于放炮者手牌区正中偏内侧，电弧完整落于台面内） */
  static resolvePaoStrikePosition(paoSide: TableSide): THREE.Vector3 {
    const yaw = SIDE_ROTATIONS[paoSide];
    const baseR = paoSide === 0 ? SELF_HAND_RADIUS : OPPONENT_HAND_RADIUS;
    const strikeR = baseR - 0.26;
    return new THREE.Vector3(Math.sin(yaw) * strikeR, 0.16, Math.cos(yaw) * strikeR);
  }

  /** 开始一次普通胡牌（自摸亮光 / 放炮单次闪电劈放炮者）演出 */
  prepare(mode: BasicHuMode, actorSide: TableSide, sourceSide?: TableSide): void {
    this.group.visible = true;
    this.zimoGroup.visible = mode === 'zimo';
    this.dianpaoGroup.visible = mode === 'dianpao';

    if (mode === 'dianpao') {
      this.clearBolts();
      const paoSide = sourceSide ?? actorSide;
      const paoYaw = SIDE_ROTATIONS[paoSide];
      // 天顶起点位于放炮者正上方略偏牌桌中心，单道惊雷直劈放炮者位置
      const skyOffset = new THREE.Vector3(
        -Math.sin(paoYaw) * 0.35,
        4.65,
        -Math.cos(paoYaw) * 0.35,
      );
      const seedNow = Math.floor(performance.now() % 9973) + 53;
      this.singleBolt = createLightningBoltVariant(
        skyOffset,
        this.boltCoreMat,
        this.boltPlasmaMat,
        seedNow,
      );
      this.dianpaoGroup.add(this.singleBolt.group);
    }
  }

  /**
   * 推进单帧特效，返回当前环境压暗系数 dim ∈ [0, 1]
   * @param t 归一化进度 [0, 1]（总长约 1.6s）
   * @param targetPos 自摸时为胡牌者最右侧胡牌张中心；放炮时为放炮者受雷击位置
   */
  update(
    mode: BasicHuMode,
    t: number,
    actorSide: TableSide,
    targetPos: THREE.Vector3,
    tileScale = 1,
    sourceSide?: TableSide,
  ): number {
    this.group.visible = true;
    const smooth = THREE.MathUtils.smoothstep;
    const seatYaw = SIDE_ROTATIONS[actorSide];
    const tileTopY = TILE_D * tileScale;

    if (mode === 'zimo') {
      this.zimoGroup.position.set(targetPos.x, 0, targetPos.z);

      const reach = smooth(t, 0.01, 0.15);
      const fadeOut = 1 - smooth(t, 0.78, 1.0);
      const pulse = 0.92 + 0.08 * Math.sin(t * Math.PI * 7);
      const intensity = smooth(t, 0.01, 0.12) * fadeOut * pulse;

      // 光柱严格垂直居中于胡牌张顶面几何中心 (targetPos.x, tileTopY, targetPos.z)，消除任何倾角偏移与透视视差
      this.beamCoreMesh.position.set(0, tileTopY + this.beamHeight * 0.5, 0);
      this.beamVeilMesh.position.set(0, tileTopY + this.beamHeight * 0.5, 0);
      this.beamCoreMesh.rotation.set(0, 0, 0);
      this.beamVeilMesh.rotation.set(0, 0, 0);

      this.beamCoreMat.uniforms.uTime.value = t * 2.4;
      this.beamCoreMat.uniforms.uReach.value = reach;
      this.beamCoreMat.uniforms.uOpacity.value = intensity * 0.86;

      this.beamVeilMat.uniforms.uTime.value = t * 1.9;
      this.beamVeilMat.uniforms.uReach.value = reach;
      this.beamVeilMat.uniforms.uOpacity.value = intensity * 0.46;

      const impactAppear = smooth(t, 0.07, 0.18) * fadeOut;
      // 星芒光晕与牌框同处胡牌顶面高度 tileTopY，从任何机位观察均 100% 与牌面正中心同心对齐
      this.zimoSunburst.position.set(0, tileTopY + 0.004, 0);
      this.zimoSunburst.rotation.z = t * 0.85;
      this.zimoSunburst.scale.setScalar(tileScale * (0.82 + 0.24 * smooth(t, 0.07, 0.35)));
      this.zimoSunburst.material.opacity = impactAppear * 0.85;

      this.zimoTileRim.position.set(0, tileTopY + 0.008, 0);
      this.zimoTileRim.rotation.set(-Math.PI / 2, 0, -seatYaw);
      this.zimoTileRim.scale.setScalar(tileScale * (0.98 + 0.03 * Math.sin(t * 14)));
      this.zimoTileRim.material.opacity = impactAppear * 0.88;

      // 双圈扩散金色涟漪（同样对齐牌顶高度平面以保持视觉同心）
      this.zimoRipples.forEach((ring, idx) => {
        const start = 0.09 + idx * 0.22;
        const p = THREE.MathUtils.clamp((t - start) / 0.55, 0, 1);
        ring.visible = p > 0 && p < 1;
        ring.position.set(0, tileTopY + 0.003 + idx * 0.002, 0);
        ring.scale.setScalar(tileScale * THREE.MathUtils.lerp(0.45, 2.35, 1 - (1 - p) * (1 - p)));
        ring.material.opacity = Math.sin(p * Math.PI) * (1 - p * 0.45) * fadeOut * 0.82;
      });

      // 浮升金尘微粒
      const posAttr = this.zimoMotes.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < 28; i++) {
        const baseAng = this.zimoMoteSeeds[i * 4 + 0];
        const rad = this.zimoMoteSeeds[i * 4 + 1] * tileScale;
        const phase = (this.zimoMoteSeeds[i * 4 + 2] + t * this.zimoMoteSeeds[i * 4 + 3]) % 1;
        const ang = baseAng + t * 2.6;
        const y = tileTopY + 0.04 + phase * 2.55;
        const spread = rad * (0.75 + phase * 0.95);
        posAttr.setXYZ(i, Math.cos(ang) * spread, y, Math.sin(ang) * spread);
      }
      posAttr.needsUpdate = true;
      this.zimoMotes.material.opacity = impactAppear * 0.88;

      this.zimoLight.position.set(0, tileTopY + 0.95, 0);
      this.zimoLight.intensity = impactAppear * 2.6;

      return 0.38 * smooth(t, 0, 0.14) * fadeOut;
    }

    // ==================== 放炮 · 单次惊雷劈落放炮者位置 ====================
    const paoSide = sourceSide ?? actorSide;
    const paoPos = BasicHuEffect3D.resolvePaoStrikePosition(paoSide);
    this.dianpaoGroup.position.copy(paoPos);

    // 只劈一次：t = 0.10 迅猛劈落达峰值，随后单调自然消散，无二次/三次复闪
    let boltFlash = 0;
    if (t >= 0.085 && t <= 0.36) {
      if (t < 0.115) {
        boltFlash = smooth(t, 0.085, 0.115);
      } else {
        boltFlash = Math.exp(-(((t - 0.115) / 0.095) ** 2));
      }
    }

    if (this.singleBolt) {
      this.singleBolt.group.visible = boltFlash > 0.025;
    }
    this.boltCoreMat.opacity = THREE.MathUtils.clamp(boltFlash * 1.25, 0, 1);
    this.boltPlasmaMat.opacity = THREE.MathUtils.clamp(boltFlash * 0.92, 0, 1);

    // 地面分叉电弧焦痕与单波冲击电环
    const crackleEnv =
      t < 0.09
        ? smooth(t, 0.02, 0.09) * 0.22
        : (1 - smooth(t, 0.58, 0.96)) * (0.42 + 0.58 * boltFlash);
    this.crackleDecal.position.set(0, -paoPos.y + 0.016, 0);
    this.crackleDecal.rotation.z = SIDE_ROTATIONS[paoSide];
    this.crackleDecal.scale.setScalar(0.92 + 0.24 * smooth(t, 0.09, 0.28));
    this.crackleDecal.material.opacity = Math.min(1, crackleEnv * 1.15);

    const rippleP = THREE.MathUtils.clamp((t - 0.1) / 0.46, 0, 1);
    this.dianpaoRipple.visible = rippleP > 0 && rippleP < 1;
    this.dianpaoRipple.position.set(0, -paoPos.y + 0.019, 0);
    this.dianpaoRipple.scale.setScalar(THREE.MathUtils.lerp(0.5, 2.95, 1 - (1 - rippleP) * (1 - rippleP)));
    this.dianpaoRipple.material.opacity = (1 - rippleP) * (1 - rippleP * 0.3) * 0.95;

    // 单次雷击飞溅电火花
    const sparkElapsed = Math.max(0, (t - 0.1) * 1.6);
    const sparkActive = sparkElapsed > 0 && sparkElapsed < 0.78;
    this.sparksMesh.visible = sparkActive;
    if (sparkActive) {
      const dummy = new THREE.Object3D();
      const life = sparkElapsed / 0.78;
      for (let i = 0; i < this.sparkDirs.length; i++) {
        const v = this.sparkDirs[i];
        const px = v.x * sparkElapsed * 0.75;
        const pz = v.z * sparkElapsed * 0.75;
        const py = Math.max(-paoPos.y + 0.02, v.y * sparkElapsed * 0.68 - 5.2 * sparkElapsed * sparkElapsed);
        const vy = v.y * 0.68 - 10.4 * sparkElapsed;
        dummy.position.set(px, py, pz);
        dummy.lookAt(px + v.x, py + vy, pz + v.z);
        const s = Math.max(0.05, (1 - life) * (0.9 + 0.3 * boltFlash));
        dummy.scale.set(s, s, s * (1.1 + sparkElapsed * 0.8));
        dummy.updateMatrix();
        this.sparksMesh.setMatrixAt(i, dummy.matrix);
      }
      this.sparksMesh.instanceMatrix.needsUpdate = true;
      this.sparksMesh.material.opacity = (1 - life) * 0.96;
    }

    this.lightningLight.position.set(0, 1.05, 0);
    this.lightningLight.intensity = boltFlash * 6.2 + crackleEnv * 1.1;

    const fadeEnd = 1 - smooth(t, 0.72, 1.0);
    return 0.42 * smooth(t, 0, 0.1) * fadeEnd;
  }

  close(): void {
    this.group.visible = false;
    this.zimoLight.intensity = 0;
    this.lightningLight.intensity = 0;
    this.clearBolts();
  }

  dispose(): void {
    this.close();
    for (const d of this.sharedDisposables) d.dispose();
    this.group.removeFromParent();
  }
}
