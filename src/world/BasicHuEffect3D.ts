import * as THREE from 'three';
import { StormLightning } from './StormLightning';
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

/** 自摸光柱聚焦胡牌张，普通点炮则只在放炮者面前落下一道闪电。 */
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
  private readonly singleBolt = new StormLightning(0.14);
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

    this.lightningLight = new THREE.PointLight(0xbae6fd, 0, 5.8, 1.5);
    this.lightningLight.position.set(0, 1.05, 0);
    this.dianpaoGroup.add(this.singleBolt.mesh, this.lightningLight);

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
      this.singleBolt,
    );
  }

  /** 开始一次普通胡牌（自摸亮光 / 放炮单次闪电劈放炮者）演出 */
  prepare(mode: BasicHuMode, actorSide: TableSide, sourceSide?: TableSide): void {
    this.group.visible = true;
    this.zimoGroup.visible = mode === 'zimo';
    this.dianpaoGroup.visible = mode === 'dianpao';

    if (mode === 'dianpao') {
      const side = sourceSide ?? actorSide;
      const radius = (side === 0 ? SELF_HAND_RADIUS : OPPONENT_HAND_RADIUS) - 0.26;
      const yaw = SIDE_ROTATIONS[side];
      this.dianpaoGroup.rotation.y = yaw;
      this.dianpaoGroup.position.set(Math.sin(yaw) * radius, 0.16, Math.cos(yaw) * radius);
      this.singleBolt.prepareSingle();
    }
  }

  /**
   * 推进单帧特效，返回当前环境压暗系数 dim ∈ [0, 1]
   * @param t 归一化进度 [0, 1]（总长约 1.6s）
   * @param targetPos 自摸时为胡牌者最右侧胡牌张中心
   */
  update(
    mode: BasicHuMode,
    t: number,
    cameraQuat: THREE.Quaternion,
    actorSide: TableSide,
    targetPos: THREE.Vector3,
    tileScale = 1,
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

    // 俯视时把起点向桌内偏转，避免竖直的闪电投影成一个亮点。落点保持不变。
    const overhead = smooth(cameraQuat.x ** 2 + cameraQuat.z ** 2, 0.22, 0.44);
    this.singleBolt.mesh.rotation.x = -0.56 * overhead;
    // 单击的亮芯和牌面反光同步衰减，不压暗整张牌桌。
    this.lightningLight.intensity = this.singleBolt.update(t * 1.6) * 5.2;
    return 0;
  }

  close(): void {
    this.group.visible = false;
    this.zimoLight.intensity = 0;
    this.lightningLight.intensity = 0;
  }

  dispose(): void {
    this.close();
    for (const d of this.sharedDisposables) d.dispose();
    this.group.removeFromParent();
  }
}
