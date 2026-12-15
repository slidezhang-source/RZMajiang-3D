import type { Card } from '@engine/types/card';
import type { BlastTile } from './KongBlast';
import { ChickenFinish } from './ChickenFinish';
import * as THREE from 'three';
import { PHYSICAL_POOL_SIZE } from '../core/tileMapper';
import type {
  PhysicalTileDescriptor,
  TableSide,
  TileSizeMode,
} from '../core/types';
import { RoundedTileFactory, TILE_W, TILE_H, TILE_D } from './RoundedTileFactory';
import { computeTileTarget } from './TableLayoutEngine';
import { WALL_LIFT_DEPTH } from './MachineDeck';
import type { ShuffleTimeline } from './ShuffleTimeline';
import type { SpatialAudioManager } from './AudioManager';
import {
  createCannonShuffleRunner,
  type ShufflePhysicsRunner,
  type ShuffleTileInput,
} from './ShufflePhysics';

const DISCARD_DURATION = 0.24;
const INSERT_PAUSE = 0.18;

interface TileEntity {
  uid: number;
  root: THREE.Group;
  tileMesh: THREE.Mesh;
  tingDiamond: THREE.Mesh;
  bestRing: THREE.Mesh;
  glowHalo: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  kongArrow: THREE.Mesh;
  initialized: boolean;
  descriptor: PhysicalTileDescriptor | null;

  startPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  targetQuat: THREE.Quaternion;
  targetScale: THREE.Vector3;
  insertion: 'draw' | 'reorder' | null;
  flightElapsed: number;
  flightDuration: number;
  arcHeight: number;
}

const HIGHLIGHT_COLORS: Record<'same_card'|'recommended', { hex: number; opacity: number }> = {
  recommended: { hex: 0x34d399, opacity: 0.52 },
  same_card: { hex: 0x38bdf8, opacity: 0.56 },
};

/**
 * 108 (+4 冗余) 张持久化实体麻将牌池：
 * 统一管理每张牌的平滑插值、抛物线抓打飞行弧线、进听翠玉钻标、最优出牌金环、
 * 桌面同名牌泛光联动、杠牌来源铜标与贵州捉鸡专属印章光效。
 */
export class PhysicalTilePool {
  readonly group = new THREE.Group();
  readonly factory: RoundedTileFactory;
  tilesMoving = false;
  tilesFlying = false;
  decorationsMoving = false;
  private readonly entities: TileEntity[] = [];
  wallHead?: THREE.Group;
  private readonly latestPointer: THREE.Mesh;
  private readonly chickenFinish = new ChickenFinish();


  // 共享装饰几何体与材质
  private readonly diamondGeo = new THREE.OctahedronGeometry(0.085, 0);
  private readonly diamondMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x10b981,
    emissiveIntensity: 0.85,
    roughness: 0.2,
    metalness: 0.3,
  });
  private readonly bestRingGeo = new THREE.TorusGeometry(TILE_W * 0.48, 0.024, 8, 28);
  private readonly bestRingMat = new THREE.MeshBasicMaterial({
    color: 0xf5d061,
    transparent: true,
    opacity: 0.92,
  });
  private readonly haloGeo = new THREE.BoxGeometry(TILE_W + 0.065, TILE_H + 0.065, TILE_D + 0.065);
  private readonly arrowGeo = new THREE.ConeGeometry(0.075, 0.16, 3);
  private readonly arrowMat = new THREE.MeshStandardMaterial({
    color: 0xd6ba7e,
    emissive: 0x8a6d3b,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.75,
  });

  constructor(private readonly audio: SpatialAudioManager, onTextureReady: () => void) {
    this.factory = new RoundedTileFactory(onTextureReady);
    for (let uid = 0; uid < PHYSICAL_POOL_SIZE; uid++) {
      const entity = this.createEntity(uid);
      this.entities.push(entity);
      this.group.add(entity.root);
    }

    // 最新弃牌上方的悬浮暗金晶锥指针
    this.latestPointer = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.32, 4),
      new THREE.MeshStandardMaterial({
        color: 0xf5d061,
        emissive: 0xd99b26,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.5,
      }),
    );
    this.latestPointer.rotation.x = Math.PI;
    this.latestPointer.visible = false;
    this.group.add(this.latestPointer);
  }

  private createEntity(uid: number): TileEntity {
    const root = new THREE.Group();
    root.visible = false;

    const tileMesh = new THREE.Mesh(
      this.factory.geometry,
      this.factory.getMaterials(null, false),
    );
    tileMesh.castShadow = true;
    tileMesh.receiveShadow = true;
    tileMesh.userData = { uid };
    root.add(tileMesh);

    // 进听翠玉菱形钻标（位于立式手牌顶端）
    const tingDiamond = new THREE.Mesh(this.diamondGeo, this.diamondMat);
    tingDiamond.position.set(0, TILE_H / 2 + 0.16, 0.02);
    tingDiamond.scale.set(0.85, 1.25, 0.85);
    tingDiamond.visible = false;
    root.add(tingDiamond);

    // 最优出牌金色椭圆光环（位于手牌顶部钻标周围）
    const bestRing = new THREE.Mesh(this.bestRingGeo, this.bestRingMat);
    bestRing.position.set(0, TILE_H / 2 + 0.16, 0.02);
    bestRing.visible = false;
    root.add(bestRing);

    // 柔和泛光外罩（用于 AI 推荐、桌面同名牌联动、捉鸡高亮）
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const glowHalo = new THREE.Mesh(this.haloGeo, glowMat);
    glowHalo.visible = false;
    root.add(glowHalo);

    // 杠牌来源指向铜箭头
    const kongArrow = new THREE.Mesh(this.arrowGeo, this.arrowMat);
    kongArrow.position.set(0, TILE_H / 2 + 0.11, TILE_D / 2 + 0.03);
    kongArrow.visible = false;
    root.add(kongArrow);

    return {
      uid,
      root,
      tileMesh,
      tingDiamond,
      bestRing,
      glowHalo,
      kongArrow,
      initialized: false,
      descriptor: null,
      startPos: new THREE.Vector3(),
      targetPos: new THREE.Vector3(),
      targetQuat: new THREE.Quaternion(),
      targetScale: new THREE.Vector3(1, 1, 1),
      insertion: null,
      flightElapsed: 1,
      flightDuration: 0.28,
      arcHeight: 0,
    };
  }

  /** 获取当前可供玩家射线拾取的全部手牌 Mesh */
  getInteractiveHandMeshes(): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const ent of this.entities) {
      if (ent.root.visible && ent.descriptor?.zone === 'hand' && ent.descriptor.side === 0 && ent.descriptor.interaction) {
        meshes.push(ent.tileMesh);
      }
    }
    return meshes;
  }

  getDescriptorByUid(uid: number): PhysicalTileDescriptor | null {
    return this.entities[uid]?.descriptor ?? null;
  }

  /** 获取指定方位玩家胡牌后位于手牌最右侧（带间距）的那张胡牌张的世界目标坐标与缩放 */
  getWinningTileTarget(
    side: TableSide,
    tileSize: TileSizeMode,
  ): { position: THREE.Vector3; scale: number; root?: THREE.Group } {
    let bestEnt: TileEntity | null = null;
    let maxSlot = -1;
    let meldTileCount = 0;

    for (const ent of this.entities) {
      if (!ent.root.visible || !ent.descriptor || ent.descriptor.side !== side) continue;
      const d = ent.descriptor;
      if (d.zone === 'hand') {
        if (d.hasDrawnGap) {
          return { position: ent.targetPos.clone(), scale: ent.targetScale.x, root: ent.root };
        }
        if (d.slotIndex > maxSlot) {
          maxSlot = d.slotIndex;
          bestEnt = ent;
        }
      } else if (d.zone === 'meld_peng' || d.zone === 'meld_gang') {
        meldTileCount += 1;
      }
    }

    if (bestEnt) {
      return { position: bestEnt.targetPos.clone(), scale: bestEnt.targetScale.x };
    }

    const meldGroups = Math.round(meldTileCount / 3);
    const fallbackHandTotal = Math.max(2, 14 - meldGroups * 3);
    const fallback = computeTileTarget(
      {
        uid: 0,
        visible: true,
        card: null,
        faceDown: false,
        zone: 'hand',
        side,
        playerId: null,
        slotIndex: fallbackHandTotal - 1,
        subIndex: 1,
        groupTotal: fallbackHandTotal,
        hasDrawnGap: true,
        highlight: 'none',
      },
      {
        topView: true,
        isHovered: false,
        isTouchSelected: false,
        tileSize,
        elapsed: 0,
      },
    );
    return { position: fallback.position, scale: fallback.scale.x };
  }

  /** 统计当前牌桌上已标记的鸡牌实体张数 */
  countCaughtChickens(): number {
    let count = 0;
    for (const ent of this.entities) {
      const desc = ent.descriptor;
      if (!ent.root.visible || !desc?.highlight.startsWith('chicken_')) continue;
      // 暗杠下层三张不显示高亮，统一由杠顶计四张，避免出现满鸡却只显示捉到一张。
      if (desc.zone === 'meld_gang') continue;
      count += desc.zone === 'meld_gang_top' ? 4 : 1;
    }
    return count;
  }

  private topView = false;

  setTopView(enabled: boolean): void {
    if (this.topView === enabled) return;
    this.topView = enabled;
    // 自家手牌在 tick 中实时更新，对手手牌在切换视角时更新。
    for (const ent of this.entities) {
      const desc = ent.descriptor;
      if (desc?.zone !== 'hand' || desc.side === 0 || desc.subIndex === 1) continue;
      const target = computeTileTarget(desc, {
        topView: enabled, tileSize: 'standard', isHovered: false, isTouchSelected: false, elapsed: 0,
      });
      ent.targetPos.copy(target.position);
      ent.targetQuat.copy(target.quaternion);
    }
    this.tilesFlying =
      Boolean(this.shuffleFrame) ||
      this.entities.some((ent) => ent.root.visible && ent.flightElapsed < 1);
  }

  private shuffleFrame: ((elapsed: number) => void) | null = null;
  // 中央井底位于 y = -1.27，在 -1.15 处裁切坠落的牌。
  private readonly shufflePlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 1.15)];
  private readonly clippedMaterials = new Set<THREE.Material>();
  private activePhysicsRunner: ShufflePhysicsRunner | null = null;

  shuffleMaterials(card: Card | null) {
    const materials = this.factory.getMaterials(card);
    for (const material of materials) {
      material.clippingPlanes = this.shufflePlanes;
      this.clippedMaterials.add(material);
    }
    return materials;
  }

  cancelShuffle(): void {
    for (const material of this.clippedMaterials) material.clippingPlanes = null;
    this.clippedMaterials.clear();
    this.shuffleFrame = null;
    if (this.activePhysicsRunner) {
      this.activePhysicsRunner.dispose();
      this.activePhysicsRunner = null;
    }
  }

  shuffle(
    wall: PhysicalTileDescriptor[],
    start: number,
    timing: ShuffleTimeline,
    onFrame: (time: number, wallRise: number, slotsOpen: boolean) => void,
    done: () => void,
  ): void {
    this.cancelShuffle();
    const options = { isHovered: false, isTouchSelected: false, tileSize: 'standard' as const, elapsed: start };
    const remaining = this.entities.filter((ent) => ent.root.visible && ent.descriptor);
    const heading = (p: THREE.Vector3) => Math.atan2(p.x, p.z);
    remaining.sort((a, b) => heading(a.root.position) - heading(b.root.position));

    const physicsInputs: ShuffleTileInput[] = remaining.map((ent) => {
      const { root, descriptor } = ent;
      const card = descriptor?.card ?? null;
      ent.tileMesh.material = this.shuffleMaterials(card);
      return {
        root,
        faceDown: !card || Boolean(descriptor?.faceDown),
      };
    });

    const runner = createCannonShuffleRunner(physicsInputs, timing, (pitch) =>
      this.audio.playTileClack(pitch),
    );
    this.activePhysicsRunner = runner;

    for (const ent of this.entities) {
      ent.descriptor = null;
      ent.initialized = false;
      ent.insertion = null;
      for (const child of ent.root.children) child.visible = child === ent.tileMesh;
    }
    this.latestPointer.visible = false;

    const stagedWall = wall.map((desc) => ({
      ent: this.entities[desc.uid], target: computeTileTarget(desc, options),
    }));
    const blank = this.factory.getMaterials(null);
    const smooth = THREE.MathUtils.smoothstep;
    let wallStaged = false;
    let prevT = 0;

    this.shuffleFrame = (elapsed) => {
      const t = Math.max(0, elapsed - start);
      const dt = prevT === 0 ? 1 / 60 : Math.max(0, t - prevT);
      prevT = t;

      const rise = smooth(t, timing.liftStart, timing.liftEnd);
      const slotsOpen = t >= timing.liftStart - 0.15;
      onFrame(t, rise, slotsOpen);

      if (!slotsOpen) {
        runner.step(t, dt);
      } else {
        if (!wallStaged) {
          wallStaged = true;
          if (this.activePhysicsRunner) {
            this.activePhysicsRunner.dispose();
            this.activePhysicsRunner = null;
          }
          for (const ent of this.entities) ent.root.visible = false;
          for (const { ent, target } of stagedWall) {
            ent.tileMesh.material = blank;
            ent.root.quaternion.copy(target.quaternion);
            ent.root.scale.copy(target.scale);
          }
        }
        for (const { ent, target } of stagedWall) {
          ent.root.visible = rise > 0;
          ent.root.position.copy(target.position);
          ent.root.position.y -= WALL_LIFT_DEPTH * (1 - rise);
        }
      }

      if (t >= timing.end) {
        this.cancelShuffle();
        this.syncDescriptors(wall, { ...options, hoveredHandIndex: null, touchSelectedHandIndex: null });
        done();
      }
    };
  }

  /** 抢杠成功后引擎只留下碰组。沿用该组原槽位，第四张从中间牌上方起飞。 */
  getRobbedKongOrigin(side: TableSide, card: Card) {
    const middle = this.entities.find(({ root, descriptor: d }) =>
      root.visible && d?.side === side && d.zone === 'meld_peng' && d.subIndex === 1 &&
      d.card?.rank === card.rank && d.card.suit === card.suit,
    );
    if (!middle) return undefined;
    const origin = middle.targetPos.clone();
    origin.y += TILE_D;
    return origin;
  }

  /** 只取源家的牌和该侧尚未摸走的牌墙，逐层参与局部模拟。 */
  getKongBlastTiles(side: TableSide): BlastTile[] {
    const tiles: BlastTile[] = [];
    for (const ent of this.entities) {
      const desc = ent.descriptor;
      if (!ent.root.visible || desc?.side !== side) continue;
      const { zone } = desc;
      switch (zone) {
        case 'wall':
        case 'hand':
        case 'river':
        case 'pending_discard':
        case 'meld_peng':
        case 'meld_gang':
        case 'meld_gang_top':
          tiles.push({
            root: ent.root,
            top: zone === 'meld_gang_top',
            wall: zone === 'wall' ? (desc.subIndex === 1 ? 'upper' : 'lower') : undefined,
            hand: zone === 'hand' ? (desc.card ? 'visible' : 'hidden') : undefined,
            current: () => ent.root.visible && ent.descriptor?.side === side && ent.descriptor.zone === zone,
          });
      }
    }
    return tiles;
  }

  /** 同步新一帧逻辑牌描述子列表 */
  syncDescriptors(
    descriptors: PhysicalTileDescriptor[],
    opts: {
      hoveredHandIndex: number | null;
      touchSelectedHandIndex: number | null;
      tileSize: TileSizeMode;
      elapsed: number;
    },
  ): void {
    const activeByUid = new Map<number, PhysicalTileDescriptor>();
    // 牌墙按边、墩、底至顶的顺序铺设，最后一张即下一张要翻的牌。
    this.wallHead = undefined;
    for (const d of descriptors) {
      if (d.visible && d.zone === 'wall') this.wallHead = this.entities[d.uid]?.root;
      activeByUid.set(d.uid, d);
    }

    for (const ent of this.entities) {
      const desc = activeByUid.get(ent.uid);
      if (!desc || !desc.visible) {
        ent.root.visible = false;
        ent.insertion = null;
        ent.initialized = false;
        ent.descriptor = null;
        continue;
      }

      const wasDrawn = ent.descriptor?.hasDrawnGap;
      const prevZone = ent.descriptor?.zone ?? null;
      ent.descriptor = desc;
      ent.root.visible = true;

      // 更新牌面材质（象牙白 / 暗淡锁定态）
      const dimmed = Boolean(desc.isDimmed);
      ent.tileMesh.material = this.chickenFinish.apply(this.factory.getMaterials(desc.card, dimmed),desc.highlight);

      // 计算目标空间位姿
      const isSelfHand = desc.zone === 'hand' && desc.side === 0;
      const handIdx = desc.interaction?.handIndex ?? -1;
      const target = computeTileTarget(desc, {
        isHovered: isSelfHand && opts.hoveredHandIndex === handIdx,
        isTouchSelected: isSelfHand && opts.touchSelectedHandIndex === handIdx,
        topView: this.topView,
        tileSize: opts.tileSize,
        elapsed: opts.elapsed,
      });

      if (!ent.initialized) {
        ent.root.position.copy(target.position);
        ent.root.quaternion.copy(target.quaternion);
        ent.root.scale.copy(target.scale);
        ent.startPos.copy(target.position);
        ent.targetPos.copy(target.position);
        ent.targetQuat.copy(target.quaternion);
        ent.targetScale.copy(target.scale);
        ent.flightElapsed = 1;
        ent.arcHeight = 0;
        ent.initialized = true;
      } else {
        // 检测是否发生了跨区域迁移（抓牌、发牌、出牌、碰杠聚拢、换牌流转）
        const horizDist = Math.hypot(
          target.position.x - ent.targetPos.x,
          target.position.z - ent.targetPos.z,
        );
        const zoneChanged = prevZone !== null && prevZone !== desc.zone;

        const inserting = isSelfHand && desc.subIndex === 0 &&
          ((prevZone === 'hand' && wasDrawn && !desc.hasDrawnGap) ||
            (prevZone === 'wall' && desc.hasDrawnGap));
        if (inserting) {
          ent.insertion = prevZone === 'hand' ? 'reorder' : 'draw';
          ent.startPos.copy(ent.root.position);
          ent.flightDuration = 0.56;
          // 负进度期间停在原位，等弃牌落定并短暂停顿后再抬牌。
          ent.flightElapsed = ent.insertion === 'reorder'
            ? -(DISCARD_DURATION + INSERT_PAUSE) / ent.flightDuration
            : 0;
        } else if (zoneChanged || (ent.insertion && desc.subIndex === 1)) {
          ent.insertion = null;
          ent.flightElapsed = 1;
        }

        if (!inserting && zoneChanged && horizDist > 0.55) {
          ent.startPos.copy(ent.root.position);
          ent.flightElapsed = 0;
          ent.flightDuration =
            desc.zone === 'pending_discard' || desc.zone === 'river'
              ? DISCARD_DURATION
              : desc.zone === 'exchange_out'
              ? 0.38
              : 0.30;
          if(desc.zone.startsWith('meld_')){
            ent.flightDuration=.36;
            const external=prevZone==='pending_discard'||prevZone==='river';
            ent.flightElapsed=external?-.4/ent.flightDuration:0;
            ent.arcHeight=.08;
            ent.root.quaternion.copy(target.quaternion);
          } else ent.arcHeight = Math.min(2, 0.8 + horizDist * 0.15);

          if (desc.zone === 'pending_discard' || desc.zone === 'river' || desc.zone === 'meld_peng') {
            this.audio.playTileClack(desc.zone === 'meld_peng' ? 1.25 : 1.0);
          }
        }
        ent.targetPos.copy(target.position);
        ent.targetQuat.copy(target.quaternion);
        ent.targetScale.copy(target.scale);
      }

      // 装饰件显隐与色彩更新
      ent.tingDiamond.visible = Boolean(desc.hasTingMarker);
      ent.bestRing.visible = Boolean(desc.isBestTing);

      if (desc.highlight === 'recommended' || desc.highlight === 'same_card') {
        const cfg = HIGHLIGHT_COLORS[desc.highlight];
        ent.glowHalo.visible = true;
        ent.glowHalo.material.color.setHex(cfg.hex);
        ent.glowHalo.material.opacity = cfg.opacity;
      } else {
        ent.glowHalo.visible = false;
      }

      if (desc.kongSourceDir) {
        ent.kongArrow.visible = true;
        ent.kongArrow.rotation.set(
          0,
          0,
          desc.kongSourceDir === 'left'
            ? Math.PI / 2
            : desc.kongSourceDir === 'right'
            ? -Math.PI / 2
            : 0,
        );
      } else {
        ent.kongArrow.visible = false;
      }

    }
    this.tilesFlying =
      Boolean(this.shuffleFrame) ||
      this.entities.some((ent) => ent.root.visible && ent.flightElapsed < 1);
  }

  /** 更新单帧悬停高度微调与所有实体牌的弹簧/抛物线插值 */
  tick(
    dt: number,
    elapsed: number,
    hoverState: {
      hoveredHandIndex: number | null;
      touchSelectedHandIndex: number | null;
      draggedHandIndex: number | null;
      dragOffsetWorld: THREE.Vector3 | null;
      tileSize: TileSizeMode;
    },
  ): void {
    this.chickenFinish.time.value=elapsed;
    this.tilesMoving = Boolean(this.shuffleFrame);
    this.tilesFlying = Boolean(this.shuffleFrame);
    this.decorationsMoving = false;
    if (this.shuffleFrame) return this.shuffleFrame(elapsed);
    const smooth = 1 - Math.exp(-16 * Math.min(dt, 0.05));
    const holdHand = this.entities.some((ent) =>
      ent.insertion === 'reorder' && ent.flightElapsed + dt / ent.flightDuration < 0.25,
    );
    let pointerPlaced = false;

    for (const ent of this.entities) {
      if (!ent.root.visible || !ent.descriptor) continue;
      const desc = ent.descriptor;

      // 自己手牌实时响应悬停 / 触屏选中 / 拖拽跟随，无需重建 descriptors
      if (desc.zone === 'hand' && desc.side === 0 && desc.subIndex === 0) {
        const handIdx = desc.interaction?.handIndex ?? -1;
        const t = computeTileTarget(desc, {
          isHovered: hoverState.hoveredHandIndex === handIdx,
          isTouchSelected: hoverState.touchSelectedHandIndex === handIdx,
          topView: this.topView,
          tileSize: hoverState.tileSize,
          elapsed,
        });
        if (hoverState.draggedHandIndex === handIdx && hoverState.dragOffsetWorld) {
          t.position.add(hoverState.dragOffsetWorld);
          t.position.y += 0.25;
        }
        ent.targetPos.copy(t.position);
        ent.targetQuat.copy(t.quaternion);
        ent.targetScale.copy(t.scale);
      }

      if (ent.flightElapsed < 1 || ent.root.position.distanceToSquared(ent.targetPos) > 1e-8 ||
          ent.root.scale.distanceToSquared(ent.targetScale) > 1e-8 ||
          1 - Math.abs(ent.root.quaternion.dot(ent.targetQuat)) > 1e-8) {
        this.tilesMoving = true;
      }
      if (ent.tingDiamond.visible || ent.bestRing.visible || desc.highlight === 'chicken_gold') {
        this.decorationsMoving = true;
      }

      // 抛物线跨区飞行或平滑阻尼就位
      if (ent.flightElapsed < 1) {
        ent.flightElapsed = Math.min(1, ent.flightElapsed + dt / ent.flightDuration);
        if (ent.flightElapsed < 1) {
          this.tilesFlying = true;
        }
        const p = Math.max(0,ent.flightElapsed);
        if (ent.insertion) {
          // 原地抬高越过邻牌，水平移到槽位正上方，再垂直落下。
          const lift = THREE.MathUtils.smoothstep(p, 0, 0.25);
          const travel = THREE.MathUtils.smoothstep(p, 0.25, 0.75);
          const drop = THREE.MathUtils.smoothstep(p, 0.75, 1);
          const height = Math.max(ent.startPos.y, TILE_H * 2.25);
          ent.root.position.lerpVectors(ent.startPos, ent.targetPos, travel);
          ent.root.position.y = ent.startPos.y + (height - ent.startPos.y) * lift
            + (ent.targetPos.y - height) * drop;
          if (p === 1) ent.insertion = null;
        } else {
          const ease = p * p * (3 - 2 * p);
          ent.root.position.lerpVectors(ent.startPos, ent.targetPos, ease);
          ent.root.position.y += Math.sin(p * Math.PI) * ent.arcHeight;
        }
      } else {
        // 摸牌抬离牌列后，邻牌才开始让位。
        if (!(holdHand && desc.zone === 'hand' && desc.side === 0)) {
          ent.root.position.lerp(ent.targetPos, smooth);
        }
      }

      ent.root.quaternion.slerp(ent.targetQuat, smooth);
      ent.root.scale.lerp(ent.targetScale, smooth);

      // 钻标与金环微呼吸动画
      if (ent.tingDiamond.visible) {
        ent.tingDiamond.rotation.y = elapsed * 2.2;
        ent.tingDiamond.position.y = TILE_H / 2 + 0.16 + Math.sin(elapsed * 3.8) * 0.025;
      }
      if (ent.bestRing.visible) {
        ent.bestRing.rotation.z = elapsed * 1.5;
      }
      // 最新弃牌跳动金锥指针
      if (desc.isLatestDiscard || desc.zone === 'pending_discard') {
        this.latestPointer.position.set(
          ent.root.position.x,
          ent.root.position.y + 0.56 + Math.sin(elapsed * 5.2) * 0.08,
          ent.root.position.z,
        );
        this.latestPointer.rotation.y = elapsed * 2.4;
        this.latestPointer.visible = true;
        pointerPlaced = true;
      }
    }

    this.decorationsMoving ||= pointerPlaced;
    if (!pointerPlaced) {
      this.latestPointer.visible = false;
    }
    this.tilesFlying =
      Boolean(this.shuffleFrame) ||
      this.entities.some((ent) => ent.root.visible && ent.flightElapsed < 1);
  }
}
