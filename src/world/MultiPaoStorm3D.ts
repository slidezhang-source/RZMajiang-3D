import { createCurvedLeafGeometry, createBotanicalLeafTexture } from './WindLeaf';
import * as THREE from 'three';
import { StormLightning } from './StormLightning';
import { STORM_SECONDS, STRIKE_TIMES } from './stormTimeline';
import type { TableSide } from '../core/types';
import { SIDE_ROTATIONS } from './TableEnvironment';
import { RAIN_DIM, SeatRain } from './SeatRain';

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
  private readonly rain = new SeatRain();
  private readonly seatRoot = this.rain.root;
  private readonly cloudInnerGlows: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];

  // 三道错落分叉惊雷 + 落点电弧光斑 + 雷电动态光源
  private readonly bolts = STRIKE_TIMES.map((at) => new StormLightning(at));
  private readonly crackleDecals: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly thunderLight: THREE.PointLight;

  private readonly windRibbonMat: THREE.ShaderMaterial;

  // 34 片三维弧面叶脉吹散落叶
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

    const glowGeo = new THREE.PlaneGeometry(1.9, 1.35);
    for (const bolt of this.bolts) {
      this.seatRoot.add(bolt.mesh);
      const gMat = new THREE.MeshBasicMaterial({
        map: this.rain.glowTexture,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const gm = new THREE.Mesh(glowGeo, gMat);
      gm.renderOrder = 14;
      this.seatRoot.add(gm);
      this.cloudInnerGlows.push(gm);
      this.disposables.push(gMat);
    }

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
      this.rain,
      glowGeo,
      crackleTex,
      crackleGeo,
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
      const lead = smooth(dt, -0.29, -0.16) * (1 - smooth(dt, -0.16, -0.04));
      glow.material.opacity = 0.68 * flash + 0.31 * lead;
    }
    this.thunderLight.position.set(hit.x, 1.24, hit.z);
    this.thunderLight.intensity = maxFlash * 6.2 + weather * 0.44;

    const gust = this.rain.update(t, camera, elapsedSec, weather, {
      maxFlash, age, hit, glows: this.cloudInnerGlows,
    });
    this.windRibbonMat.uniforms.uTime.value = elapsedSec;
    this.windRibbonMat.uniforms.uOpacity.value = weather * (0.08 + gust * 0.18);

    // 更新 34 片三维弧面落叶（空中翻滚吹散 + 雨打湿桌贴附滑移）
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

    return RAIN_DIM * weather;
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
