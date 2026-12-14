import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameEffect } from '@rz-client/state/gameReducer';
import type { TableSide } from '../core/types';
import {
  scoreTransfers,
  scoreTransferStart,
  SCORE_ARRIVE_MS,
} from '@rz-client/components/settlementScoreTimeline';

const COIN_RADIUS = 0.175;
const COIN_DEPTH = 0.032;
const COIN_TOTAL_H = 0.044;

export const COINS_PER_STACK = 60;
export const COIN_TIERS = [15, 30, 45, 60] as const;
export type CoinTier = (typeof COIN_TIERS)[number];

/** 将单堆金币数（1~60）量化为 15 / 30 / 45 / 60 四个清晰视觉档位 */
export function resolveStackTier(stackCoins: number): CoinTier {
  if (stackCoins <= 15) return 15;
  if (stackCoins <= 30) return 30;
  if (stackCoins <= 45) return 45;
  return 60;
}

/** 按每 60 枚一堆拆分余额，每堆输出档位与立体叠放枚数（3 / 6 / 9 / 12 枚） */
export function computeCoinStacks(
  amount: number,
  maxStacks = 12,
): { tier: CoinTier; chips: number }[] {
  if (!Number.isFinite(amount) || amount <= 0) return [];
  const rounded = Math.round(amount);
  const totalStacks = Math.min(maxStacks, Math.ceil(rounded / COINS_PER_STACK));
  const stacks: { tier: CoinTier; chips: number }[] = [];
  let remaining = rounded;

  for (let i = 0; i < totalStacks; i++) {
    const stackCoins =
      i < totalStacks - 1 && remaining > COINS_PER_STACK
        ? COINS_PER_STACK
        : Math.min(COINS_PER_STACK, remaining);
    const tier = resolveStackTier(stackCoins);
    stacks.push({ tier, chips: (tier / 15) * 3 });
    remaining = Math.max(0, remaining - COINS_PER_STACK);
  }
  return stacks;
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  srgb = true,
): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const tex = new T.CanvasTexture(c);
  if (srgb) tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createGoldStudioEnv(): T.CanvasTexture {
  const tex = makeCanvasTex(256, 128, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 128);
    sky.addColorStop(0, '#fff7dc');
    sky.addColorStop(0.32, '#c89b44');
    sky.addColorStop(0.54, '#243c32');
    sky.addColorStop(1, '#587164');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 256, 128);
    for (const [x, w, alpha] of [
      [22, 26, '#fffdf0'],
      [114, 34, '#fff6d2'],
      [204, 22, '#ffe9ad'],
    ] as const) {
      ctx.fillStyle = alpha;
      ctx.fillRect(x, 12, w, 34);
    }
  });
  tex.mapping = T.EquirectangularReflectionMapping;
  return tex;
}

function drawCornerCloud(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angle: number,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-26, 6);
  ctx.bezierCurveTo(-18, -14, 4, -18, 12, -2);
  ctx.bezierCurveTo(22, -10, 32, 4, 18, 14);
  ctx.bezierCurveTo(6, 18, -12, 14, -26, 6);
  ctx.closePath();
  ctx.restore();
}

function createCoinFaceMaps() {
  const albedo = makeCanvasTex(512, 512, (ctx) => {
    const base = ctx.createRadialGradient(212, 200, 20, 256, 256, 256);
    base.addColorStop(0, '#fff2bc');
    base.addColorStop(0.28, '#efc156');
    base.addColorStop(0.68, '#b87f1e');
    base.addColorStop(1, '#7a4d0e');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 512);

    // 放射拉丝金属细腻肌理与锤揲光泽
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 245, 200, 0.14)' : 'rgba(92, 52, 8, 0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(a) * 96, 256 + Math.sin(a) * 96);
      ctx.lineTo(256 + Math.cos(a) * 234, 256 + Math.sin(a) * 234);
      ctx.stroke();
    }

    // 凹面暗金沟壑环与珠圈饰边
    ctx.strokeStyle = '#6c4209';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(256, 256, 214, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffe99d';
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(256 + Math.cos(a) * 202, 256 + Math.sin(a) * 202, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 内方孔立体边框
    ctx.strokeStyle = '#6a400a';
    ctx.lineWidth = 14;
    ctx.strokeRect(184, 184, 144, 144);
    ctx.strokeStyle = '#ffe79c';
    ctx.lineWidth = 6;
    ctx.strokeRect(188, 188, 136, 136);

    // 四角卷云纹
    for (const [cx, cy, rot] of [
      [152, 152, -0.75],
      [360, 152, 0.75],
      [360, 360, 2.35],
      [152, 360, -2.35],
    ] as const) {
      drawCornerCloud(ctx, cx, cy, rot);
      ctx.fillStyle = 'rgba(255, 232, 158, 0.48)';
      ctx.fill();
      ctx.strokeStyle = '#8b5712';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // 四向阳文铭刻：「黔」「寶」「通」「中」
    const glyphs = ['黔', '寶', '通', '中'];
    const positions: [number, number][] = [
      [256, 114],
      [256, 398],
      [398, 256],
      [114, 256],
    ];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 62px STKaiti, KaiTi, "Songti SC", serif';
    positions.forEach(([x, y], idx) => {
      ctx.strokeStyle = '#5a3406';
      ctx.lineWidth = 8;
      ctx.strokeText(glyphs[idx], x, y);
      ctx.fillStyle = '#fff0b8';
      ctx.fillText(glyphs[idx], x, y);
    });
  });

  const bump = makeCanvasTex(
    512,
    512,
    (ctx) => {
      ctx.fillStyle = '#707070';
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 24;
      ctx.beginPath();
      ctx.arc(256, 256, 232, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#e5e5e5';
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(256 + Math.cos(a) * 202, 256 + Math.sin(a) * 202, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = '#f2f2f2';
      ctx.lineWidth = 16;
      ctx.strokeRect(186, 186, 140, 140);

      const glyphs = ['黔', '寶', '通', '中'];
      const positions: [number, number][] = [
        [256, 114],
        [256, 398],
        [398, 256],
        [114, 256],
      ];
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 62px STKaiti, KaiTi, "Songti SC", serif';
      ctx.fillStyle = '#ffffff';
      positions.forEach(([x, y], idx) => ctx.fillText(glyphs[idx], x, y));
    },
    false,
  );

  const roughness = makeCanvasTex(
    512,
    512,
    (ctx) => {
      ctx.fillStyle = '#626262';
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = '#282828';
      ctx.lineWidth = 24;
      ctx.beginPath();
      ctx.arc(256, 256, 232, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 16;
      ctx.strokeRect(186, 186, 140, 140);
    },
    false,
  );

  return { albedo, bump, roughness };
}

function createCoinRimReedingMap() {
  const bump = makeCanvasTex(
    512,
    64,
    (ctx) => {
      ctx.fillStyle = '#606060';
      ctx.fillRect(0, 0, 512, 64);
      const teeth = 96;
      const step = 512 / teeth;
      for (let i = 0; i < teeth; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#f4f4f4' : '#303030';
        ctx.fillRect(i * step, 4, step * 0.72, 56);
      }
    },
    false,
  );
  bump.wrapS = T.RepeatWrapping;
  bump.wrapT = T.ClampToEdgeWrapping;
  return bump;
}

/** 构造单枚精细方孔鎏金通宝双材质组 BufferGeometry（扁平置于 XZ 平面，兼容 InstancedMesh） */
function createDetailedCoinGeometry(
  radius = COIN_RADIUS,
  depth = COIN_DEPTH,
  holeHalf = 0.044,
): T.BufferGeometry {
  const shape = new T.Shape();
  shape.absarc(0, 0, radius - 0.004, 0, Math.PI * 2, false);
  const hole = new T.Path();
  hole.moveTo(-holeHalf, -holeHalf);
  hole.lineTo(holeHalf, -holeHalf);
  hole.lineTo(holeHalf, holeHalf);
  hole.lineTo(-holeHalf, holeHalf);
  hole.closePath();
  shape.holes.push(hole);

  const discRaw = new T.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 32,
  });
  discRaw.translate(0, 0, -depth / 2);
  discRaw.rotateX(-Math.PI / 2);
  const discNonIdx = discRaw.toNonIndexed();
  discRaw.dispose();

  const posAttr = discNonIdx.attributes.position;
  const normAttr = discNonIdx.attributes.normal;
  const facePos: number[] = [];
  const faceNorm: number[] = [];
  const faceUv: number[] = [];
  const rimPos: number[] = [];
  const rimNorm: number[] = [];
  const rimUv: number[] = [];

  for (let i = 0; i < posAttr.count; i += 3) {
    const avgNy =
      (Math.abs(normAttr.getY(i)) +
        Math.abs(normAttr.getY(i + 1)) +
        Math.abs(normAttr.getY(i + 2))) /
      3;
    const isCap = avgNy > 0.72;
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      const x = posAttr.getX(idx);
      const y = posAttr.getY(idx);
      const z = posAttr.getZ(idx);
      const nx = normAttr.getX(idx);
      const ny = normAttr.getY(idx);
      const nz = normAttr.getZ(idx);

      if (isCap) {
        facePos.push(x, y, z);
        faceNorm.push(nx, ny, nz);
        faceUv.push(0.5 + x / (radius * 2), 0.5 + z / (radius * 2));
      } else {
        rimPos.push(x, y, z);
        rimNorm.push(nx, ny, nz);
        rimUv.push(Math.atan2(z, x) / (Math.PI * 2) + 0.5, 0.5 + y / (depth + 0.012));
      }
    }
  }
  discNonIdx.dispose();

  const faceGeo = new T.BufferGeometry();
  faceGeo.setAttribute('position', new T.Float32BufferAttribute(facePos, 3));
  faceGeo.setAttribute('normal', new T.Float32BufferAttribute(faceNorm, 3));
  faceGeo.setAttribute('uv', new T.Float32BufferAttribute(faceUv, 2));

  // 外郭凸圈（正反两面）+ 中心方孔立体穿框，合并进 Group 1（抛光 24K 鎏金边框）
  const rimParts: T.BufferGeometry[] = [];

  const rimBaseGeo = new T.BufferGeometry();
  rimBaseGeo.setAttribute('position', new T.Float32BufferAttribute(rimPos, 3));
  rimBaseGeo.setAttribute('normal', new T.Float32BufferAttribute(rimNorm, 3));
  rimBaseGeo.setAttribute('uv', new T.Float32BufferAttribute(rimUv, 2));
  rimParts.push(rimBaseGeo);

  const torusTop = new T.TorusGeometry(radius - 0.013, 0.0075, 8, 36);
  torusTop.rotateX(-Math.PI / 2);
  torusTop.translate(0, depth / 2 + 0.0045, 0);
  rimParts.push(torusTop.toNonIndexed());
  torusTop.dispose();

  const torusBot = new T.TorusGeometry(radius - 0.013, 0.0075, 8, 36);
  torusBot.rotateX(-Math.PI / 2);
  torusBot.translate(0, -depth / 2 - 0.0045, 0);
  rimParts.push(torusBot.toNonIndexed());
  torusBot.dispose();

  const collarOut = holeHalf + 0.014;
  const collarShape = new T.Shape();
  collarShape.moveTo(-collarOut, -collarOut);
  collarShape.lineTo(collarOut, -collarOut);
  collarShape.lineTo(collarOut, collarOut);
  collarShape.lineTo(-collarOut, collarOut);
  collarShape.closePath();
  collarShape.holes.push(hole);
  const collarRaw = new T.ExtrudeGeometry(collarShape, {
    depth: depth + 0.014,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  collarRaw.translate(0, 0, -(depth + 0.014) / 2);
  collarRaw.rotateX(-Math.PI / 2);
  rimParts.push(collarRaw.toNonIndexed());
  collarRaw.dispose();

  const rimMerged = mergeGeometries(rimParts, false);
  for (const p of rimParts) p.dispose();

  const combined = mergeGeometries([faceGeo, rimMerged], true);
  faceGeo.dispose();
  rimMerged.dispose();
  return combined;
}

function createCoinAssets() {
  const geometry = createDetailedCoinGeometry();
  const env = createGoldStudioEnv();
  const faceMaps = createCoinFaceMaps();
  const reedingBump = createCoinRimReedingMap();

  const faceMat = new T.MeshStandardMaterial({
    map: faceMaps.albedo,
    bumpMap: faceMaps.bump,
    bumpScale: 0.012,
    roughnessMap: faceMaps.roughness,
    roughness: 0.42,
    metalness: 0.86,
    envMap: env,
    envMapIntensity: 1.15,
    emissive: new T.Color(0x4d2a02),
    emissiveIntensity: 0.2,
  });

  const rimMat = new T.MeshStandardMaterial({
    color: 0xffd76c,
    bumpMap: reedingBump,
    bumpScale: 0.014,
    roughness: 0.22,
    metalness: 0.92,
    envMap: env,
    envMapIntensity: 1.32,
    emissive: new T.Color(0x5a3204),
    emissiveIntensity: 0.22,
  });

  return {
    geometry,
    materials: [faceMat, rimMat] as T.Material[],
    dispose() {
      geometry.dispose();
      faceMat.dispose();
      rimMat.dispose();
      faceMaps.albedo.dispose();
      faceMaps.bump.dispose();
      faceMaps.roughness.dispose();
      reedingBump.dispose();
      env.dispose();
    },
  };
}

export function createScoreCoins(
  effect: GameEffect,
  seat: (id: number) => number,
  sharedAssets?: ReturnType<typeof createCoinAssets>,
) {
  const transfers = scoreTransfers(effect);
  const total = transfers.reduce((n, step) => n + step.amount, 0);
  const assets = sharedAssets ?? createCoinAssets();
  const coins = new T.InstancedMesh(assets.geometry, assets.materials, total);
  coins.count = 0;
  coins.castShadow = true;
  coins.frustumCulled = false;
  const transform = new T.Object3D();
  // 从桌面中央区启程，旋转弧线飞抵目标玩家所在桌边位置
  const tableOrigin = (s: number) =>
    new T.Vector3(Math.sin((s * Math.PI) / 2) * 1.45, 0.28, Math.cos((s * Math.PI) / 2) * 1.45);
  const targetSeat = (s: number) =>
    new T.Vector3(Math.sin((s * Math.PI) / 2) * 5.2, 0.56, Math.cos((s * Math.PI) / 2) * 5.2);
  const paths = transfers.map((step, i) => ({
    step,
    start: scoreTransferStart(effect, i),
    from: tableOrigin(seat(step.from)),
    to: targetSeat(seat(step.to)),
  }));
  return {
    coins,
    total,
    update(ms: number) {
      let visible = 0;
      for (const { step, start, from, to } of paths) {
        const progress = (ms - start) / SCORE_ARRIVE_MS;
        if (progress < 0 || progress > 1) continue;
        for (let i = 0; i < step.amount; i++) {
          const offset = step.amount > 1 ? (i / (step.amount - 1)) * 0.26 : 0;
          const u = (progress - offset) / 0.74;
          if (u < 0 || u > 1) continue;
          const arc = Math.sin(Math.PI * u),
            lane = Math.sin(i * 2.39996) * Math.sqrt((i + 0.5) / step.amount);
          transform.position.lerpVectors(from, to, u);
          transform.position.x += arc * lane * 0.55;
          transform.position.z += arc * Math.cos(i * 2.39996) * 0.35;
          transform.position.y += arc * (0.98 + (i % 5) * 0.14);
          transform.rotation.set(0.75 + u * 3.8, i * 0.65 + u * 2.4, 0.22 * Math.sin(u * Math.PI));
          transform.scale.setScalar(1.04);
          transform.updateMatrix();
          coins.setMatrixAt(visible++, transform.matrix);
        }
      }
      coins.count = visible;
      coins.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      coins.removeFromParent();
      coins.dispose();
      if (!sharedAssets) assets.dispose();
    },
  };
}

/**
 * 四家桌面实体金币堆：
 * 每 60 枚为 1 堆，单堆按 15 / 30 / 45 / 60 四个清晰高度档位呈现（3 / 6 / 9 / 12 枚方孔鎏金通宝）。
 */
export class PlayerCoinStacks {
  readonly group = new T.Group();
  readonly assets = createCoinAssets();
  private readonly mesh: T.InstancedMesh;
  private readonly dummy = new T.Object3D();
  private readonly maxStacksPerSeat = 12;
  private readonly maxChipsPerStack = 12;

  constructor() {
    this.mesh = new T.InstancedMesh(
      this.assets.geometry,
      this.assets.materials,
      4 * this.maxStacksPerSeat * this.maxChipsPerStack,
    );
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  update(coinsBySide: Partial<Record<TableSide, number>>): void {
    let idx = 0;
    const up = new T.Vector3(0, 1, 0);
    const localPos = new T.Vector3();
    const cols = 3;
    const stepX = 0.43;
    const stepZ = 0.36;
    const coinScale = 0.92;
    const coinStepY = COIN_TOTAL_H * coinScale;

    for (const side of [0, 1, 2, 3] as TableSide[]) {
      const amount = coinsBySide[side];
      if (amount === undefined || amount <= 0) continue;

      const stacks = computeCoinStacks(amount, this.maxStacksPerSeat);
      const angle = (side * Math.PI) / 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      stacks.forEach(({ chips }, stackIdx) => {
        const col = stackIdx % cols;
        const row = Math.floor(stackIdx / cols);
        // 排布在各家左手侧桌角安全区域内，避免碰触手牌、牌墙或边框
        const baseX = -5.22 + col * stepX;
        const baseZ = 5.36 - row * stepZ;

        for (let c = 0; c < chips; c++) {
          const jitterX = Math.sin(stackIdx * 7.3 + c * 2.1) * 0.008;
          const jitterZ = Math.cos(stackIdx * 5.7 + c * 1.7) * 0.008;
          const y = coinStepY * (0.5 + c);
          localPos.set(baseX + jitterX, y, baseZ + jitterZ);

          this.dummy.position.set(
            localPos.x * cos + localPos.z * sin,
            localPos.y,
            localPos.z * cos - localPos.x * sin,
          );
          this.dummy.quaternion.setFromAxisAngle(
            up,
            angle + stackIdx * 0.35 + c * 0.19,
          );
          this.dummy.scale.setScalar(coinScale);
          this.dummy.updateMatrix();
          this.mesh.setMatrixAt(idx++, this.dummy.matrix);
        }
      });
    }

    this.mesh.count = idx;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.mesh.dispose();
    this.assets.dispose();
  }
}
