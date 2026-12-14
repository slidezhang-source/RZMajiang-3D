import * as T from 'three';
import type { Card } from '@engine/types/card';
import { RoundedTileFactory, TILE_D, TILE_H, TILE_W } from '../../world/RoundedTileFactory';
import type { Hu3DMaterials } from './materials';
import { createCurvedPetalGeometry, enableShadows } from './geoHelpers';

export type ChickenCueId = 'charge' | 'responsible';

export interface ChickenMeta {
  title: string;
  tone: 'gold' | 'jade' | 'pink' | 'ember';
  titleHeight: number;
}

export const CHICKEN_META: Record<ChickenCueId, ChickenMeta> = {
  charge: { title: '冲锋鸡', tone: 'gold', titleHeight: 0.48 },
  responsible: { title: '责任鸡', tone: 'gold', titleHeight: 0.48 },
};

const clamp = (x: number) => T.MathUtils.clamp(x, 0, 1);
const smooth = T.MathUtils.smoothstep;
const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x), 3);

function seatAnchor(seat: number, r: number, y = 0) {
  const a = (seat * Math.PI) / 2;
  return new T.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
}

/** 构造 3D 奶金雄鸡 + 翡翠三羽 + 可动双翼双腿 + 随身鸡牌 */
export function createRoosterRig(mats: Hu3DMaterials, tileFactory: RoundedTileFactory) {
  const root = new T.Group();
  const bodyRoot = new T.Group();
  root.add(bodyRoot);

  // 1. 胖梨形躯干（沿 Y 轴构造再倾躺为胸昂尾翘姿态）
  const torsoProfile = [
    new T.Vector2(0.01, -0.32),
    new T.Vector2(0.24, -0.26),
    new T.Vector2(0.32, -0.08),
    new T.Vector2(0.28, 0.14),
    new T.Vector2(0.2, 0.3),
    new T.Vector2(0.01, 0.34),
  ];
  const torsoGeo = new T.LatheGeometry(torsoProfile, 28);
  const torso = new T.Mesh(torsoGeo, mats.chickenBody);
  torso.scale.set(1.18, 1.0, 0.94);
  torso.rotation.z = -0.78;
  torso.position.set(0.02, 0.46, 0);
  bodyRoot.add(torso);

  // 2. 圆润头部（位于右上方 +X/+Y）
  const headGroup = new T.Group();
  headGroup.position.set(0.28, 0.72, 0);
  const head = new T.Mesh(new T.SphereGeometry(0.2, 24, 20), mats.chickenBody);
  head.scale.set(1.06, 1.02, 0.96);
  headGroup.add(head);

  // 鲜红三瓣鸡冠
  for (const [cx, cy, r, rz] of [
    [-0.08, 0.2, 0.065, 0.3],
    [0.01, 0.24, 0.082, 0.05],
    [0.1, 0.19, 0.06, -0.3],
  ]) {
    const lobe = new T.Mesh(new T.SphereGeometry(r, 14, 12), mats.chickenComb);
    lobe.scale.set(0.9, 1.35, 0.6);
    lobe.position.set(cx, cy, 0);
    lobe.rotation.z = rz;
    headGroup.add(lobe);
  }

  // 金黄尖喙 + 红色肉垂
  const beak = new T.Mesh(new T.ConeGeometry(0.065, 0.2, 4), mats.chickenBeak);
  beak.rotation.z = -Math.PI / 2 - 0.12;
  beak.rotation.x = Math.PI / 4;
  beak.position.set(0.24, -0.02, 0);
  const wattle = new T.Mesh(new T.SphereGeometry(0.058, 12, 10), mats.chickenComb);
  wattle.scale.set(0.85, 1.35, 0.7);
  wattle.position.set(0.16, -0.14, 0);
  headGroup.add(beak, wattle);

  // 灵动黑睛与高光点 + 弯眉
  const eyeMat = new T.MeshBasicMaterial({ color: 0x1b332b });
  const glintMat = new T.MeshBasicMaterial({ color: 0xffffff });
  const browMat = new T.MeshStandardMaterial({ color: 0x765332, roughness: 0.6 });
  for (const sz of [-1, 1]) {
    const eye = new T.Mesh(new T.SphereGeometry(0.042, 12, 10), eyeMat);
    eye.position.set(0.11, 0.055, sz * 0.145);
    const glint = new T.Mesh(new T.SphereGeometry(0.015, 8, 8), glintMat);
    glint.position.set(0.128, 0.072, sz * 0.175);
    const brow = new T.Mesh(new T.BoxGeometry(0.085, 0.016, 0.018), browMat);
    brow.position.set(0.09, 0.115, sz * 0.148);
    brow.rotation.z = 0.18;
    headGroup.add(eye, glint, brow);
  }
  bodyRoot.add(headGroup);

  // 3. 翡翠三尾羽（左后方高翘扇形展开）
  const tailPivot = new T.Group();
  tailPivot.position.set(-0.22, 0.52, 0);
  const tailGeo = createCurvedPetalGeometry(0.22, 0.66, 0.11);
  for (const [rz, ry, sc] of [
    [0.52, 0.0, 1.06],
    [0.92, 0.24, 0.94],
    [0.24, -0.22, 0.88],
  ]) {
    const featherHolder = new T.Group();
    featherHolder.rotation.set(0, ry, rz);
    const feather = new T.Mesh(tailGeo, mats.chickenTail);
    feather.scale.setScalar(sc);
    feather.rotation.y = Math.PI / 2;
    featherHolder.add(feather);
    tailPivot.add(featherHolder);
  }
  bodyRoot.add(tailPivot);

  // 4. 金黄双翼（两侧肩部铰链）
  const wingGeo = createCurvedPetalGeometry(0.24, 0.34, 0.06);
  const wings = [-1, 1].map((sz) => {
    const pivot = new T.Group();
    pivot.position.set(0.04, 0.5, sz * 0.25);
    const mesh = new T.Mesh(wingGeo, mats.chickenWing);
    mesh.rotation.set(sz * 0.28, Math.PI / 2, 1.15);
    pivot.add(mesh);
    bodyRoot.add(pivot);
    return { pivot, sz };
  });

  // 5. 双腿与三趾爪（髋部铰链交替迈步）
  const legs = [-1, 1].map((sz) => {
    const hip = new T.Group();
    hip.position.set(0.02, 0.26, sz * 0.11);
    const shin = new T.Mesh(new T.CylinderGeometry(0.024, 0.02, 0.22, 8), mats.chickenBeak);
    shin.position.set(0, -0.11, 0);
    hip.add(shin);
    for (const [fx, fz, ry] of [
      [0.055, 0, 0],
      [0.035, 0.038, -0.5],
      [0.035, -0.038, 0.5],
    ]) {
      const toe = new T.Mesh(new T.CylinderGeometry(0.012, 0.008, 0.09, 6), mats.chickenBeak);
      toe.rotation.z = Math.PI / 2;
      toe.rotation.y = ry;
      toe.position.set(fx, -0.22, fz);
      hip.add(toe);
    }
    bodyRoot.add(hip);
    return hip;
  });

  // 6. 随行携带的实体 3D 鸡牌（略倾 8° 贴于面向镜头侧胸前）
  const tilePivot = new T.Group();
  tilePivot.position.set(0.16, 0.38, 0.31);
  tilePivot.rotation.set(-0.08, 0.12, -0.14);
  const carriedTile = new T.Mesh(
    tileFactory.geometry,
    tileFactory.getMaterials({ suit: 'tiao', rank: 1 }),
  );
  carriedTile.scale.setScalar(0.86);
  carriedTile.castShadow = carriedTile.receiveShadow = true;
  tilePivot.add(carriedTile);
  bodyRoot.add(tilePivot);

  enableShadows(root);
  return {
    root,
    bodyRoot,
    headGroup,
    tailPivot,
    wings,
    legs,
    carriedTile,
    tilePivot,
    dispose() {
      root.traverse((obj) => {
        if (obj instanceof T.Mesh && obj !== carriedTile) obj.geometry.dispose();
      });
      eyeMat.dispose();
      glintMat.dispose();
      browMat.dispose();
    },
    setCard(card: Card) {
      carriedTile.material = tileFactory.getMaterials(card);
    },
    animatePose(t: number, runSpeed: number, hopY: number, tiltZ: number) {
      bodyRoot.position.y = hopY;
      bodyRoot.rotation.z = tiltZ;
      // 整数周期摆动保证循环首尾完全一致
      const stride = Math.sin(t * Math.PI * 12) * 0.48 * runSpeed;
      legs[0].rotation.z = stride;
      legs[1].rotation.z = -stride;
      const flap = Math.sin(t * Math.PI * 8) * (0.14 + 0.32 * runSpeed);
      wings[0].pivot.rotation.x = flap;
      wings[1].pivot.rotation.x = -flap;
      tailPivot.rotation.z = Math.sin(t * Math.PI * 6) * (0.08 + 0.12 * runSpeed);
      headGroup.rotation.z = Math.sin(t * Math.PI * 6) * 0.06;
    },
  };
}

/** 「鸡跑了」轻标悬浮贴图 */
function createEscapedLabel() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const bg = ctx.createRadialGradient(128, 48, 8, 128, 48, 110);
  bg.addColorStop(0, 'rgba(6, 22, 18, 0.72)');
  bg.addColorStop(1, 'rgba(6, 22, 18, 0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 96);
  ctx.fillStyle = '#e5b5a0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 42px STKaiti, KaiTi, "Songti SC", serif';
  ctx.fillText('鸡跑了', 128, 48);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  const sprite = new T.Sprite(
    new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false }),
  );
  sprite.scale.set(1.25, 0.47, 1);
  sprite.renderOrder = 13;
  return { sprite, tex };
}

/** 构造冲锋鸡 & 责任鸡 3D 特效组 */
export function createChickenEffects(mats: Hu3DMaterials, tileFactory: RoundedTileFactory) {
  const root = new T.Group();
  const rooster = createRoosterRig(mats, tileFactory);

  // 柔和金日背光晕（不刺眼）
  const sunHalo = new T.Sprite(
    new T.SpriteMaterial({
      map: mats.glowTex,
      color: 0xffdf96,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  sunHalo.scale.set(1.85, 1.85, 1);

  // 脚下柔和地面接触影
  const groundShadow = new T.Mesh(
    new T.CircleGeometry(0.42, 24),
    new T.MeshBasicMaterial({
      color: 0x05221d,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  groundShadow.rotation.x = -Math.PI / 2;
  groundShadow.position.y = 0.025;

  // 扬尘团粒子（6 团暖米色柔光云团）
  const dustMat = new T.MeshStandardMaterial({
    color: 0xebd49f,
    emissive: 0x3b2d14,
    roughness: 0.9,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const dustGeo = new T.SphereGeometry(0.11, 10, 8);
  const dustPuffs = Array.from({ length: 6 }, () => {
    const m = new T.Mesh(dustGeo, dustMat.clone());
    root.add(m);
    return m;
  });

  // 跨桌奔跑金色细流光轨迹（责任鸡）
  const trailPts = Array.from({ length: 16 }, () => new T.Vector3());
  const trailLine = new T.Line(
    new T.BufferGeometry().setFromPoints(trailPts),
    new T.LineBasicMaterial({ color: 0xf6d78a, transparent: true, opacity: 0 }),
  );

  const escapedLabel = createEscapedLabel();

  root.add(sunHalo, groundShadow, trailLine, escapedLabel.sprite, rooster.root);

  return {
    root,
    update(id: ChickenCueId, t: number, actor: number, source: number, card: Card): {
      anchor: T.Vector3;
      meta: ChickenMeta;
    } {
      const meta = CHICKEN_META[id];
      const viewYaw = actor === 0 ? 0 : actor === 1 ? -0.22 : actor === 3 ? 0.22 : 0;
      const anchor = seatAnchor(actor, 2.85, 0);
      const enter = smooth(t, 0, 0.12);
      const exit = 1 - smooth(t, 0.86, 1);
      const scaleEnv = enter * exit;
      rooster.setCard(card);

      if (id === 'charge') {
        trailLine.visible = false;
        escapedLabel.sprite.visible = false;

        // 冲锋鸡：从座位左后侧起跑助跳，跃落于赢家座前
        const dash = easeOut(t / 0.62);
        const startOffset = new T.Vector3(-1.35, 0, -0.25);
        const pos = anchor.clone().addScaledVector(startOffset, 1 - dash);
        const hop1 = Math.sin(Math.PI * clamp((t - 0.08) / 0.32)) * 0.42;
        const hop2 = Math.sin(Math.PI * clamp((t - 0.42) / 0.24)) * 0.22;
        const hopY = Math.max(0, hop1 + hop2);

        rooster.root.position.copy(pos);
        rooster.root.rotation.y = viewYaw;
        rooster.root.scale.setScalar(1.22 * scaleEnv);

        const runPower = 1 - smooth(t, 0.56, 0.72);
        const lean = Math.sin(Math.PI * clamp(t / 0.65)) * -0.14;
        rooster.animatePose(t, runPower, hopY, lean);

        groundShadow.position.set(pos.x, 0.025, pos.z);
        groundShadow.scale.setScalar((1 - hopY * 0.45) * 1.15 * scaleEnv);

        const sunAlpha = smooth(t, 0.14, 0.44) * exit * 0.55;
        sunHalo.visible = sunAlpha > 0.01;
        sunHalo.position.set(anchor.x, 0.75, anchor.z - 0.18);
        sunHalo.scale.setScalar((1.3 + 0.55 * smooth(t, 0.14, 0.5)) * exit);
        sunHalo.material.opacity = sunAlpha;

        dustPuffs.forEach((puff, i) => {
          const p = clamp((t - i * 0.065) / 0.58);
          puff.visible = p > 0.01 && p < 0.98;
          puff.position.set(
            pos.x - 0.28 - p * (0.45 + i * 0.1),
            0.09 + p * 0.28,
            pos.z + ((i % 2 ? 1 : -1) * 0.12),
          );
          puff.scale.setScalar((0.45 + p * 1.15) * exit);
          (puff.material as T.MeshStandardMaterial).opacity = Math.sin(p * Math.PI) * 0.52 * exit;
        });
      } else {
        // 责任鸡：从来源方座前惊起跑走 -> 跨桌奔向赢家座前 -> 跃落亮出八筒
        const from = seatAnchor(source, 2.85, 0);
        const to = anchor;
        const runPhase = smooth(t, 0.2, 0.72);

        // 跨越桌面弧线（微微绕过/跃过正中台面）
        const pos = new T.Vector3().lerpVectors(from, to, runPhase);
        const arcLift = Math.sin(Math.PI * runPhase) * 0.65;
        const stepBounce =
          runPhase > 0.02 && runPhase < 0.98
            ? Math.abs(Math.sin(runPhase * Math.PI * 6)) * 0.14
            : 0;
        const landHop = Math.sin(Math.PI * clamp((t - 0.72) / 0.18)) * 0.24;
        const hopY = arcLift + stepBounce + Math.max(0, landHop);

        const dx = to.x - from.x;
        const dz = to.z - from.z;
        const travelYaw = Math.atan2(-dz, dx);
        const settleYaw = smooth(t, 0.68, 0.84);
        // 插值最短角度转向镜头朝向
        const deltaYaw = Math.atan2(Math.sin(viewYaw - travelYaw), Math.cos(viewYaw - travelYaw));
        const curYaw = travelYaw + deltaYaw * settleYaw;

        rooster.root.position.copy(pos);
        rooster.root.rotation.y = curYaw;
        rooster.root.scale.setScalar(1.22 * scaleEnv);

        const running = smooth(t, 0.14, 0.24) * (1 - smooth(t, 0.72, 0.84));
        rooster.animatePose(t, running, hopY, -0.14 * running);

        groundShadow.position.set(pos.x, 0.025, pos.z);
        groundShadow.scale.setScalar(Math.max(0.45, 1 - hopY * 0.4) * 1.15 * scaleEnv);

        // 到达赢家后亮起微光背晕
        const arriveSun = smooth(t, 0.68, 0.86) * exit * 0.48;
        sunHalo.visible = arriveSun > 0.01;
        sunHalo.position.set(to.x, 0.75, to.z - 0.18);
        sunHalo.scale.setScalar(1.75 * exit);
        sunHalo.material.opacity = arriveSun;

        // 来源方留下「鸡跑了」轻标
        const escapedAlpha = smooth(t, 0.24, 0.42) * (1 - smooth(t, 0.76, 0.94));
        escapedLabel.sprite.visible = escapedAlpha > 0.01;
        escapedLabel.sprite.position.set(from.x, 0.56 + (1 - escapedAlpha) * 0.08, from.z);
        escapedLabel.sprite.material.opacity = escapedAlpha;

        // 跨桌奔跑金色轨迹
        trailLine.visible = true;
        const tPos = trailLine.geometry.attributes.position;
        for (let i = 0; i < 16; i++) {
          const u = (i / 15) * runPhase;
          const tp = new T.Vector3().lerpVectors(from, to, u);
          tp.y = 0.24 + Math.sin(Math.PI * u) * 0.65;
          tPos.setXYZ(i, tp.x, tp.y, tp.z);
        }
        tPos.needsUpdate = true;
        (trailLine.material as T.LineBasicMaterial).opacity =
          smooth(t, 0.2, 0.35) * (1 - smooth(t, 0.72, 0.92)) * 0.65;

        // 沿途扬起尘团
        dustPuffs.forEach((puff, i) => {
          const p = clamp((t - 0.18 - i * 0.08) / 0.52);
          puff.visible = p > 0.01 && p < 0.98;
          const trailU = clamp(runPhase - i * 0.09);
          const dp = new T.Vector3().lerpVectors(from, to, trailU);
          puff.position.set(dp.x, 0.1 + p * 0.25, dp.z);
          puff.scale.setScalar((0.4 + p * 1.1) * exit);
          (puff.material as T.MeshStandardMaterial).opacity = Math.sin(p * Math.PI) * 0.46 * exit;
        });
      }

      return { anchor, meta };
    },
    dispose() {
      rooster.root.removeFromParent();
      rooster.dispose();
      root.traverse((obj) => {
        if (obj instanceof T.Mesh || obj instanceof T.Line) {
          obj.geometry.dispose();
        }
      });
      dustPuffs.forEach((p) => (p.material as T.Material).dispose());
      (groundShadow.material as T.Material).dispose();
      (trailLine.material as T.Material).dispose();
      (sunHalo.material as T.Material).dispose();
      escapedLabel.tex.dispose();
      escapedLabel.sprite.material.dispose();
    },
  };
}
