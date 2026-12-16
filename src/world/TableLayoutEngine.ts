import * as THREE from 'three';
import type { PhysicalTileDescriptor, TileSizeMode } from '../core/types';
import { SIDE_ROTATIONS } from './TableEnvironment';
import { WALL_RADIUS, WALL_STEP_GAP } from './MachineDeck';
import { TILE_W, TILE_H, TILE_D } from './RoundedTileFactory';

export const SELF_HAND_RADIUS = 5.18;
export const OPPONENT_HAND_RADIUS = 4.98;

export interface TileTransformTarget {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

const _euler = new THREE.Euler();
const _quatSide = new THREE.Quaternion();
const _quatLocal = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);

/**
 * 牌桌四家空间几何排布引擎：
 * 先在“南位（Side 0）标准局部坐标系”中计算牌的位置和旋转，
 * 再绕世界 Y 轴旋转 SIDE_ROTATIONS[side]，一套公式精准适配四人 / 三丁拐 / 二丁拐全部方位。
 */
export function computeTileTarget(
  desc: PhysicalTileDescriptor,
  opts: {
    topView?: boolean;
    isHovered: boolean;
    isTouchSelected: boolean;
    tileSize: TileSizeMode;
    elapsed: number;
  },
): TileTransformTarget {
  const { isHovered, isTouchSelected, tileSize } = opts;
  const localPos = new THREE.Vector3();
  _euler.set(0, 0, 0, 'YXZ');
  const scale = new THREE.Vector3(1, 1, 1);

  const gap = 0;

  switch (desc.zone) {
    case 'wall': {
      // 四边双层牌墙（72 张两花色时自动缩短居中）
      const stacks = desc.groupTotal;
      const step = TILE_W + WALL_STEP_GAP;
      const startX = -((stacks - 1) * step) / 2;
      const x = startX + desc.slotIndex * step;
      const y = TILE_D * (0.5 + desc.subIndex);
      const z = WALL_RADIUS;
      localPos.set(x, y, z);
      // 背面朝上平扣：+Z 牌面朝下 -> rotX = +Math.PI / 2
      _euler.set(Math.PI / 2, 0, 0);
      break;
    }

    case 'hand': {
      const isSelf = desc.side === 0;
      const handScale = isSelf && tileSize === 'large' ? 1.20 : 1.0;
      scale.setScalar(handScale);

      const step = (TILE_W + gap) * handScale;
      const drawnExtra = desc.hasDrawnGap ? 0.28 * handScale : 0;
      // 以 13 张手牌的中心槽为原点。摸牌占右侧新槽，碰杠腾出的空间留给副露。
      // 大号手牌略向左移，为最右的摸牌、金币和副露留空。
      const centerSlot = handScale > 1 ? 6.45 : 6;
      const x = (desc.slotIndex - centerSlot) * step + drawnExtra;
      const baseZ = isSelf ? SELF_HAND_RADIUS : OPPONENT_HAND_RADIUS;

      if (desc.subIndex === 1) {
        // 结算阶段：四家手牌全部向后推倒平摊亮面！
        localPos.set(x, (TILE_D * handScale) / 2, baseZ);
        _euler.set(-Math.PI / 2, 0, 0);
      } else if (isSelf) {
        let liftY = 0;
        let offsetZ = 0;
        if (desc.isExchangeSelected) {
          liftY = 0.34;
          offsetZ = -0.14;
        } else if (desc.isExchangeIncoming) {
          liftY = 0.30;
          offsetZ = -0.08;
        } else if (isTouchSelected) {
          liftY = 0.30;
          offsetZ = -0.10;
        } else if (isHovered && desc.interaction?.canPlay) {
          liftY = 0.16;
          offsetZ = -0.05;
        } else if (desc.highlight === 'recommended') {
          liftY = 0.12;
        }

        if (desc.isDimmed && !desc.isExchangeSelected) {
          offsetZ += 0.08;
        }

        const height = opts.topView ? TILE_D * handScale / 2 : TILE_H * handScale / 2 + 0.035;
        localPos.set(x, height + liftY, baseZ + offsetZ);
        _euler.set(opts.topView ? -Math.PI / 2 : -0.27, 0, 0);
      } else if (opts.topView || desc.isBaoTing) {
        localPos.set(x, TILE_D / 2, baseZ);
        _euler.set(Math.PI / 2, 0, 0);
      } else {
        // 对手暗手牌：直立，翡翠竹纹牌背朝向牌桌中心（玩家只见牌背）
        localPos.set(x, TILE_H / 2, baseZ);
        _euler.set(0, 0, 0);
      }
      break;
    }

    case 'exchange_out': {
      // 开局换三张：盖放在玩家面前内圈，并按顺/逆/对家方向微偏呈现流转动态
      const step = TILE_W + 0.04;
      const startX = -((desc.groupTotal - 1) * step) / 2;
      const dirShift = desc.subIndex === 1 ? 0.65 : desc.subIndex === -1 ? -0.65 : 0;
      const zShift = desc.subIndex === 2 ? -0.65 : 0;
      localPos.set(startX + desc.slotIndex * step + dirShift, TILE_D / 2 + 0.08, 2.94 + zShift);
      _euler.set(Math.PI / 2, 0, 0);
      break;
    }

    case 'meld_peng':
    case 'meld_gang':
    case 'meld_gang_top': {
      // 副露区位于各家右侧（从右边缘往左紧凑排列组块）
      const groupWidth = 3 * (TILE_W + 0.018) + 0.06;
      const rightEdgeX = 4.50;
      const groupRightX = rightEdgeX - desc.slotIndex * groupWidth;
      const cardX = groupRightX - (2 - desc.subIndex) * (TILE_W + 0.018) - TILE_W / 2;
      const z = desc.side === 0 ? SELF_HAND_RADIUS : OPPONENT_HAND_RADIUS;

      if (desc.zone === 'meld_gang_top') {
        // 经典立体杠：第 4 张叠在中间那张上方
        const midX = groupRightX - 1 * (TILE_W + 0.018) - TILE_W / 2;
        localPos.set(midX, TILE_D * 1.5, z);
        _euler.set(-Math.PI / 2, 0, 0);
      } else {
        localPos.set(cardX, TILE_D / 2, z);
        _euler.set(desc.faceDown ? Math.PI / 2 : -Math.PI / 2, 0, 0);
      }
      break;
    }

    case 'pending_discard': {
      // 刚打出等待碰/杠/胡响应的焦点牌：悬浮放大在出牌者正前方
      scale.setScalar(1.22);
      localPos.set(0, TILE_D * 1.8, 2.52);
      _euler.set(-Math.PI / 2, 0, 0);
      break;
    }

    case 'river': {
      // 牌河每行 6 张；报听宣言牌横置 90 度摆放
      const perRow = 6;
      const row = Math.floor(desc.slotIndex / perRow);
      const col = desc.slotIndex % perRow;
      // 四家按同一方向错开，角落只属于一家。横置宣言牌按实际宽度占位。
      const inner = 1.56;
      const outer = 3.55;
      const rows = Math.ceil(desc.groupTotal / perRow);
      const size = Math.min(1, (outer - inner) / (rows * TILE_H));
      scale.setScalar(size);
      const declaration = desc.baoTingRiverIndex ?? -1;
      const followsDeclaration = declaration >= row * perRow && declaration < desc.slotIndex;
      const extra = followsDeclaration ? TILE_H - TILE_W : 0;
      const width = desc.isBaoTingDeclaration ? TILE_H : TILE_W;
      const start = Math.max(-inner, -perRow * TILE_W * size / 2);
      const x = start + (col * TILE_W + extra + width / 2) * size;
      const z = inner + (row + 0.5) * TILE_H * size;
      localPos.set(x, TILE_D * size / 2, z);

      if (desc.isBaoTingDeclaration) {
        _euler.set(-Math.PI / 2, 0, Math.PI / 2);
      } else {
        _euler.set(-Math.PI / 2, 0, 0);
      }
      break;
    }

    case 'fan_ji_flip': {
      // 3D 实体翻鸡特写位：在中央偏上方悬浮倾斜面向玩家镜头
      scale.setScalar(1.32);
      localPos.set(0, 1.38, -0.15);
      // 因为 fan_ji_flip side=2(旋转了 PI)，这里反向补偿使其始终正对玩家摄像机
      _euler.set(-0.45, Math.PI, 0);
      break;
    }
  }

  // 将局部坐标与旋转变换到对应座位方位
  const sideAngle = SIDE_ROTATIONS[desc.side];
  _quatSide.setFromAxisAngle(_upAxis, sideAngle);
  _quatLocal.setFromEuler(_euler);

  const worldPos = localPos.applyQuaternion(_quatSide);
  const worldQuat = _quatSide.clone().multiply(_quatLocal);

  return {
    position: worldPos,
    quaternion: worldQuat,
    scale,
  };
}
