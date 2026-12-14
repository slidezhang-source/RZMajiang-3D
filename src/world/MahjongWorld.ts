import { createActionPieces } from '../preview/actionPieces';
import type { Action } from '../preview/ink';
import { createHu3DEffects, type Hu3DCueId } from '../preview/hu3d';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Card } from '@engine/types/card';
import type { PlayerId } from '@engine/types/game';
import type { GameEffect } from '@rz-client/state/gameReducer';
import type {
  CameraViewMode,
  PhysicalTileDescriptor,
  TableSide,
  TileInteractionMeta,
  TileSizeMode,
} from '../core/types';
import { SIDE_ROTATIONS, TableEnvironment } from './TableEnvironment';
import { WALL_STEP_GAP } from './MachineDeck';
import { TILE_W } from './RoundedTileFactory';
import { shuffleTimeline } from './ShuffleTimeline';
import { PhysicalTilePool } from './PhysicalTilePool';
import { BaoTingSpotlight, type BaoTingCue } from './BaoTingSpotlight';
import { ChickenFinish } from './ChickenFinish';
import { PlayerCoinStacks } from './ScoreCoins';
import { Settlement3DStage } from './Settlement3D';
import { BasicHuEffect3D, type BasicHuMode } from './BasicHuEffect3D';
import { MultiPaoStorm3D } from './MultiPaoStorm3D';
import { SpatialAudioManager } from './AudioManager';

export interface MahjongWorldCallbacks {
  onHoverCardChange: (card: Card | null) => void;
  onTileTrigger: (meta: TileInteractionMeta) => void;
  onTileFlightChange?: (active: boolean) => void;
}

const CAMERA_PRESETS: Record<CameraViewMode, { pos: THREE.Vector3; target: THREE.Vector3 }> = {
  play: {
    pos: new THREE.Vector3(0, 8.85, 10.15),
    target: new THREE.Vector3(0, -0.32, 1.28),
  },
  top: {
    pos: new THREE.Vector3(0, 15.6, 1.5),
    target: new THREE.Vector3(0, 0, 0.15),
  },
  free: {
    pos: new THREE.Vector3(6.8, 9.8, 9.8),
    target: new THREE.Vector3(0, 0, 0),
  },
};

/**
 * Three.js 3D 麻将世界主控引擎：
 * 管理场景、暖白茶室灯光阴影、桌面、108 实体牌池、多机位导演镜头，
 * 以及对齐 2D 习惯的鼠标单击出牌 / 按住向前拖拽甩牌 / 触屏二次点击确认手势。
 */
export class MahjongWorld {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private machineActive = false;
  private stopMachineSound?: () => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly baoTingLight = new BaoTingSpotlight();
  private readonly tableEnv = new TableEnvironment();
  private readonly audio = new SpatialAudioManager();
  private readonly tilePool: PhysicalTilePool;
  private readonly chickenFinish = new ChickenFinish();
  private readonly coinStacks = new PlayerCoinStacks();
  private readonly baseBgColor = new THREE.Color(0x091c19);
  private readonly dimBgColor = new THREE.Color(0x010404);
  private ambientLight!: THREE.AmbientLight;
  private keyLight!: THREE.DirectionalLight;
  private coolRimLight!: THREE.DirectionalLight;
  private handLampLight!: THREE.DirectionalLight;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2(-99, -99);
  private readonly clock = new THREE.Clock();

  private cameraMode: CameraViewMode = 'play';
  private tileSize: TileSizeMode = 'large';
  private readonly desiredCamPos = CAMERA_PRESETS.play.pos.clone();
  private readonly desiredTarget = CAMERA_PRESETS.play.target.clone();

  private hoveredHandIndex: number | null = null;
  private hoveredCardKey: string | null = null;
  private touchSelectedHandIndex: number | null = null;

  // 拖拽甩牌手势状态
  private dragState: {
    uid: number;
    handIndex: number;
    meta: TileInteractionMeta;
    pointerId: number;
    pointerType: string;
    startClientX: number;
    startClientY: number;
    moved: boolean;
    offsetWorld: THREE.Vector3;
  } | null = null;
  private suppressClickUntil = 0;

  private rafId = 0;
  private disposed = false;
  private idleTimer = 0;
  private nextFrameAt = 0;
  private lastFrameAt = 0;
  private wasAnimating = false;
  private wasTilesFlying = false;
  private warmedSpotlight = false;
  private readonly adaptiveResolution = window.matchMedia('(pointer: coarse)').matches;
  private qualitySampleMs = 0;
  private slowFrameMs = 0;
  private smoothWindows = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: MahjongWorldCallbacks,
  ) {
    this.tilePool = new PhysicalTilePool(this.audio, this.requestFrame);

    this.scene.background = new THREE.Color(0x091c19);
    this.scene.fog = new THREE.FogExp2(0x091c19, 0.016);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(41, w / h, 0.1, 80);
    this.camera.position.copy(this.desiredCamPos);
    this.camera.lookAt(this.desiredTarget);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.localClippingEnabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(this.desiredTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.1;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 22;
    this.controls.enabled = false;

    this.setupLights();
    this.hu3d = createHu3DEffects(this.tilePool.factory, this.camera);
    this.hu3d.group.visible = false;
    this.settlement3d = new Settlement3DStage(this.tilePool.factory, this.chickenFinish);
    this.scene.add(this.tableEnv.group);
    this.scene.add(
      this.tilePool.group,
      this.baoTingLight.group,
      this.basicHu3d.group,
      this.multiPaoStorm.group,
      this.hu3d.group,
      this.settlement3d.group,
      this.coinStacks.group,
    );

    this.bindEvents();
    this.requestFrame();
  }

  private setupLights(): void {
    const ambient = new THREE.AmbientLight(0xf6efe2, 0.68);
    this.ambientLight = ambient;
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff4de, 1.38);
    keyLight.position.set(2.2, 14.5, 4.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 30;
    const span = 8.6;
    keyLight.shadow.camera.left = -span;
    keyLight.shadow.camera.right = span;
    keyLight.shadow.camera.top = span;
    keyLight.shadow.camera.bottom = -span;
    keyLight.shadow.bias = -0.0005;
    this.keyLight = keyLight;
    this.scene.add(keyLight);

    const coolRim = new THREE.DirectionalLight(0x9bc7c1, 0.38);
    coolRim.position.set(-7, 9, -6);
    this.coolRimLight = coolRim;
    this.scene.add(coolRim);

    const handLamp = new THREE.DirectionalLight(0xfff8ef, 0.32);
    handLamp.position.set(0, 1, 6);
    this.handLampLight = handLamp;
    this.scene.add(handLamp);
  }

  private applySceneDim(dim: number): void {
    const k = Math.max(0, Math.min(1, dim));
    this.ambientLight.intensity = 0.68 * (1 - k * 0.9);
    this.keyLight.intensity = 1.38 * (1 - k * 0.9);
    this.coolRimLight.intensity = 0.38 * (1 - k * 0.9);
    this.handLampLight.intensity = 0.32 * (1 - k * 0.9);
    (this.scene.background as THREE.Color).copy(this.baseBgColor).lerp(this.dimBgColor, k);
    if (this.scene.fog) {
      this.scene.fog.color.copy(this.baseBgColor).lerp(this.dimBgColor, k);
    }
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;

    window.addEventListener('pointerdown', this.audio.unlock, { passive: true });
    window.addEventListener('keydown', this.audio.unlock, { passive: true });
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.controls.addEventListener('change', this.requestFrame);

    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerleave', this.onPointerLeave);
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('click', this.onClick);
  }

  private onResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.refreshCameraTargets();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.requestFrame();
  };

  private updatePointerCoords(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickHandDescriptor(): { uid: number; desc: PhysicalTileDescriptor } | null {
    if (this.machineActive) return null;
    const meshes = this.tilePool.getInteractiveHandMeshes();
    if (meshes.length === 0) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length === 0) return null;
    const uid = hits[0].object.userData.uid as number;
    const desc = this.tilePool.getDescriptorByUid(uid);
    return desc ? { uid, desc } : null;
  }

  private onPointerMove = (e: PointerEvent): void => {
    this.updatePointerCoords(e.clientX, e.clientY);

    if (this.dragState && e.pointerId === this.dragState.pointerId) {
      const dx = e.clientX - this.dragState.startClientX;
      const dy = e.clientY - this.dragState.startClientY;
      if (Math.hypot(dx, dy) > 8) {
        this.dragState.moved = true;
      }
      if (this.dragState.moved) {
        this.requestFrame();
        this.dragState.offsetWorld.set(dx * 0.011, 0, dy * 0.013);
      }
      return;
    }

    const picked = this.pickHandDescriptor();
    const nextIdx = picked?.desc.interaction?.handIndex ?? null;
    const nextCard = picked?.desc.interaction?.card ?? null;
    const nextKey = nextCard ? `${nextCard.suit}${nextCard.rank}-${nextIdx}` : null;

    if (nextIdx !== this.hoveredHandIndex) this.requestFrame();
    this.hoveredHandIndex = nextIdx;
    this.renderer.domElement.style.cursor =
      picked?.desc.interaction?.canPlay ? 'pointer' : 'default';

    if (nextKey !== this.hoveredCardKey) {
      this.hoveredCardKey = nextKey;
      this.callbacks.onHoverCardChange(picked && !picked.desc.isDimmed ? nextCard : null);
    }
  };

  private onPointerLeave = (): void => {
    if (this.dragState) return;
    this.requestFrame();
    this.pointer.set(-99, -99);
    this.hoveredHandIndex = null;
    this.renderer.domElement.style.cursor = 'default';
    if (this.hoveredCardKey !== null) {
      this.hoveredCardKey = null;
      this.callbacks.onHoverCardChange(null);
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (!e.isPrimary || e.button !== 0) return;
    this.updatePointerCoords(e.clientX, e.clientY);
    const picked = this.pickHandDescriptor();
    const meta = picked?.desc.interaction;
    if (!picked || !meta || !meta.canPlay || meta.mode === 'exchange') return;

    this.dragState = {
      uid: picked.uid,
      handIndex: meta.handIndex,
      meta,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
      offsetWorld: new THREE.Vector3(),
    };
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.dragState || e.pointerId !== this.dragState.pointerId) return;
    this.requestFrame();
    const drag = this.dragState;
    this.dragState = null;

    if (drag.moved) {
      this.suppressClickUntil = performance.now() + 250;
      const dy = e.clientY - drag.startClientY;
      // 向上拖过 42px 阈值即触发甩牌出牌！
      if (dy < -42 && drag.meta.canPlay) {
        this.touchSelectedHandIndex = null;
        this.hoveredHandIndex = null;
        this.hoveredCardKey = null;
        this.callbacks.onHoverCardChange(null);
        this.callbacks.onTileTrigger(drag.meta);
      }
      return;
    }

    // 未发生拖拽（<8px 微移点击）：直接在 pointerup 完成点选或出牌，避免轻微手抖丢失 click
    this.suppressClickUntil = performance.now() + 250;
    if (!drag.meta.canPlay) return;

    if (drag.pointerType === 'touch' && this.touchSelectedHandIndex !== drag.handIndex) {
      this.touchSelectedHandIndex = drag.handIndex;
      this.callbacks.onHoverCardChange(drag.meta.card);
      return;
    }

    this.touchSelectedHandIndex = null;
    this.hoveredHandIndex = null;
    this.hoveredCardKey = null;
    this.callbacks.onHoverCardChange(null);
    this.callbacks.onTileTrigger(drag.meta);
  };

  private onClick = (e: MouseEvent): void => {
    if (performance.now() < this.suppressClickUntil) return;
    this.requestFrame();
    this.updatePointerCoords(e.clientX, e.clientY);
    const picked = this.pickHandDescriptor();
    const meta = picked?.desc.interaction;

    if (!picked || !meta || !meta.canPlay) {
      this.touchSelectedHandIndex = null;
      return;
    }

    const isTouch = (e as PointerEvent).pointerType === 'touch';
    if (isTouch && meta.mode !== 'exchange' && this.touchSelectedHandIndex !== meta.handIndex) {
      this.touchSelectedHandIndex = meta.handIndex;
      this.callbacks.onHoverCardChange(meta.card);
      return;
    }

    this.touchSelectedHandIndex = null;
    if (meta.mode !== 'exchange') {
      this.hoveredHandIndex = null;
      this.hoveredCardKey = null;
      this.callbacks.onHoverCardChange(null);
    }
    this.callbacks.onTileTrigger(meta);
  };

  private pieces?: ReturnType<typeof createActionPieces>;
  private readonly basicHu3d = new BasicHuEffect3D();
  private readonly multiPaoStorm = new MultiPaoStorm3D();
  private readonly hu3d: ReturnType<typeof createHu3DEffects>;
  private readonly settlement3d: Settlement3DStage;

  startAction(side: TableSide, card: Card, sourceSide?: TableSide) {
    const pieces=this.pieces??=createActionPieces(this.tilePool.factory);
    this.scene.add(pieces.group);
    this.requestFrame();
    pieces.setCard(card);
    const angle=SIDE_ROTATIONS[side];
    pieces.group.position.set(Math.sin(angle)*3.4,0.72,Math.cos(angle)*3.4);
    const fromOffset =
      sourceSide !== undefined && sourceSide !== side
        ? new THREE.Vector3(
            Math.sin(SIDE_ROTATIONS[sourceSide]) * 3.4 - pieces.group.position.x,
            0,
            Math.cos(SIDE_ROTATIONS[sourceSide]) * 3.4 - pieces.group.position.z,
          )
        : null;
    const facing=new THREE.Quaternion();
    const axis=new THREE.Vector3(0,1,0);
    const gaze=new THREE.Vector3();
    return {
      render:(t:number,style:string,action:Action,concealed:boolean)=>{
        this.camera.getWorldDirection(gaze);
        pieces.group.rotation.y=Math.atan2(-gaze.x,-gaze.z);
        facing.setFromAxisAngle(axis,-pieces.group.rotation.y).multiply(this.camera.quaternion);
        pieces.group.scale.setScalar(1.16*Math.min(1,t*14,(1-t)*9));
        pieces.update(t,style,action,concealed,facing,true);
        if (action === '胡' && fromOffset) {
          const blend = THREE.MathUtils.smoothstep(t, 0.08, 0.52);
          pieces.tiles[0].position.addScaledVector(fromOffset, 1 - blend);
        }
        // 碰杠使用牌池中的真实移牌，动作字在触发座位呈现。
        if(action!=='胡')for(const tile of pieces.tiles)tile.visible=false;
      },
      close:()=>{
        pieces.group.removeFromParent();
        this.renderer.shadowMap.needsUpdate = true;
        this.requestFrame();
      },
    };
  }

  /** 普通胡牌专属 3D 演出：自摸聚光天光柱 / 放炮分叉惊雷，精准打在胡牌者手牌最右侧的胡牌张上 */
  startBasicHu(actorSide: TableSide, sourceSide?: TableSide) {
    const mode: BasicHuMode =
      sourceSide !== undefined && sourceSide !== actorSide ? 'dianpao' : 'zimo';
    if (this.basicHu3d.group.parent !== this.scene) {
      this.scene.add(this.basicHu3d.group);
    }
    this.basicHu3d.prepare(mode, actorSide, sourceSide);
    if (mode === 'zimo') this.audio.playZimoBeam();
    else this.audio.playDianpaoLightning();
    this.requestFrame();
    return {
      render: (t: number) => {
        const target = this.tilePool.getWinningTileTarget(actorSide, this.tileSize);
        const dim = this.basicHu3d.update(
          mode,
          t,
          actorSide,
          target.position,
          target.scale,
          sourceSide,
        );
        this.applySceneDim(dim);
      },
      close: () => {
        this.basicHu3d.close();
        this.applySceneDim(0);
        this.renderer.shadowMap.needsUpdate = true;
        this.requestFrame();
      },
    };
  }

  /** 一炮多响放炮者局部专属 3D 风暴：狂风呼啸、倾盆斜雨、连环惊雷、落叶吹散、浸湿局部座位 */
  startMultiPaoStorm(paoSide: TableSide) {
    if (this.multiPaoStorm.group.parent !== this.scene) {
      this.scene.add(this.multiPaoStorm.group);
    }
    this.multiPaoStorm.prepare(paoSide);
    const stopSound = this.audio.playMultiPaoStorm();
    this.requestFrame();
    return {
      render: (t: number) => {
        const dim = this.multiPaoStorm.update(t, this.camera.quaternion);
        this.applySceneDim(dim);
      },
      close: () => {
        stopSound?.();
        this.multiPaoStorm.close();
        this.applySceneDim(0);
        this.renderer.shadowMap.needsUpdate = true;
        this.requestFrame();
      },
    };
  }

  /** 在正式牌桌中央/对应席位播放 23 种全 3D 大牌、特殊胡、海底与鸡牌演出 */
  startHu3D(cueId: Hu3DCueId, actorSide: TableSide, sourceSide: TableSide, card: Card) {
    if (this.hu3d.group.parent !== this.scene) {
      this.scene.add(this.hu3d.group);
    }
    this.hu3d.group.visible = true;
    this.requestFrame();
    return {
      render: (t: number) => {
        const dim = this.hu3d.update(cueId, t, actorSide, sourceSide, card);
        this.applySceneDim(dim);
      },
      close: () => {
        this.hu3d.group.visible = false;
        this.applySceneDim(0);
        this.renderer.shadowMap.needsUpdate = true;
        this.requestFrame();
      },
    };
  }

  /** 翻牌与翻牌鸡纯 3D 展示（含金鸡压暗聚光） */
  startFanJi(flippedCard: Card, chickenCards: Card[], goldCards: Card[]) {
    const session = this.settlement3d.startFanJi(
      flippedCard,
      chickenCards,
      goldCards,
      (dim) => this.applySceneDim(dim),
    );
    this.requestFrame();
    return {
      render: (elapsedMs: number) => session.render(elapsedMs),
      close: () => {
        session.close();
        this.renderer.shadowMap.needsUpdate = true;
        this.requestFrame();
      },
    };
  }

  /** 全桌捉鸡纯 3D 扫桌波纹与鸡牌陈列 */
  startCatchJi(jiCards: Card[], goldCards: Card[]) {
    const session = this.settlement3d.startCatchJi(
      jiCards,
      goldCards,
      () => this.tilePool.countCaughtChickens(),
    );
    this.requestFrame();
    return {
      render: (elapsedMs: number) => session.render(elapsedMs),
      close: () => {
        session.close();
        this.renderer.shadowMap.needsUpdate = true;
        this.requestFrame();
      },
    };
  }

  /** 更新四家桌面 3D 金币堆显示（退出或归零时清空） */
  syncCoinStacks(coinsBySide: Partial<Record<TableSide, number>>): void {
    this.coinStacks.update(coinsBySide);
    this.renderer.shadowMap.needsUpdate = true;
    this.requestFrame();
  }

  /** 牌型分 / 鸡杠分 / 两两结算金币流纯 3D 展示 */
  startScoreSettlement(
    effect: GameEffect,
    seatOfPlayer: (id: PlayerId) => TableSide,
    onCoinDeltas?: (deltas: Record<PlayerId, number>) => void,
  ) {
    const session = this.settlement3d.startScore(effect, seatOfPlayer, onCoinDeltas);
    if (!session) return null;
    this.requestFrame();
    return {
      render: (elapsedMs: number) => session.render(elapsedMs),
      close: () => {
        session.close();
        this.renderer.shadowMap.needsUpdate = true;
        this.requestFrame();
      },
    };
  }

  setCameraMode(mode: CameraViewMode): void {
    if (this.machineActive) return;
    this.requestFrame();
    this.cameraMode = mode;
    this.tilePool.setTopView(mode === 'top');
    this.refreshCameraTargets();
    this.controls.enabled = mode === 'free';
    if (mode === 'free') {
      this.camera.position.copy(this.desiredCamPos);
      this.controls.target.copy(this.desiredTarget);
      this.controls.update();
    }
  }

  setTileSize(size: TileSizeMode): void {
    this.requestFrame();
    this.tileSize = size;
    if (!this.machineActive) this.refreshCameraTargets();
  }

  private refreshCameraTargets(): void {
    const preset = CAMERA_PRESETS[this.cameraMode];
    this.desiredCamPos.copy(preset.pos);
    this.desiredTarget.copy(preset.target);

    this.camera.zoom = 1;
    this.camera.clearViewOffset();
    if (this.cameraMode === 'free') return;

    // 小屏优先取景四家的手牌和副露区，把空桌角让给牌面。
    const style = getComputedStyle(this.container);
    const compact = style.getPropertyValue('--rz3d-compact').trim() === '1';
    const safe = (edge: string) => parseFloat(style.getPropertyValue(`--rz3d-safe-${edge}`)) || 0;
    const view = this.camera.clone();
    view.position.copy(this.desiredCamPos);
    view.lookAt(this.desiredTarget);
    view.updateMatrixWorld();
    const bounds = new THREE.Box3();
    if (compact) {
      for (const [side, angle] of Object.values(SIDE_ROTATIONS).entries()) {
        const sin = Math.sin(angle);
        const cos = Math.cos(angle);
        const self = side === 0;
        const projectArea = (xRange: number[], zRange: number[], height: number) => {
          for (const x of xRange) {
            for (const z of zRange) {
              for (const y of [0, height]) {
                bounds.expandByPoint(new THREE.Vector3(x * cos + z * sin, y, z * cos - x * sin).project(view));
              }
            }
          }
        };
        projectArea(self ? [-3.7, 4.25] : [-3.6, 3.8],
          self ? [4.82, 5.58] : [4.6, 5.34], self ? 1.05 : 0.72);
        projectArea([-2.4, 4.55], self ? [4.65, 5.36] : [4.52, 5.22], 0.64);
      }
    } else {
      for (const x of [-5.65, 5.65]) {
        for (const z of [-5.65, 5.65]) {
          for (const y of [0, 0.9]) {
            bounds.expandByPoint(new THREE.Vector3(x, y, z).project(view));
          }
        }
      }
    }

    const h = this.container.clientHeight || window.innerHeight;
    const w = h * view.aspect;
    const portrait = view.aspect <= 1.5;
    const top = compact ? (portrait ? 76 : 33) + safe('top') : Math.min(100, h * 0.23);
    const bottom = compact ? (portrait ? 62 : 43) + safe('bottom') : Math.min(60, h * 0.14);
    const left = compact ? safe('left') + 8 : w * 0.01;
    const right = compact ? safe('right') + 8 : w * 0.01;
    const size = bounds.getSize(new THREE.Vector3());
    const zoom = Math.min(
      2 * Math.max(1, w - left - right) / w / size.x,
      2 * Math.max(1, h - top - bottom) / h / size.y,
    );
    this.camera.zoom = zoom;
    const center = bounds.getCenter(new THREE.Vector3());
    const offsetX = (center.x * zoom * w + right - left) / 2;
    const offsetY = (bottom - top - center.y * zoom * h) / 2;
    this.camera.setViewOffset(w, h, offsetX, offsetY, w, h);
  }

  isTileAnimationActive(): boolean {
    return this.machineActive || this.tilePool.tilesFlying;
  }

  private notifyTileFlight(): void {
    const active = this.isTileAnimationActive();
    if (active !== this.wasTilesFlying) {
      this.wasTilesFlying = active;
      this.callbacks.onTileFlightChange?.(active);
    }
  }

  shuffle(wall: PhysicalTileDescriptor[], mix: boolean, done: () => void): void {
    if (this.machineActive) return;
    this.requestFrame();
    this.machineActive = true;
    this.notifyTileFlight();
    this.baoTingLight.setCue(null, this.clock.elapsedTime);
    this.basicHu3d.close();
    this.multiPaoStorm.close();
    this.hu3d.group.visible = false;
    this.applySceneDim(0);
    this.settlement3d.reset();
    this.controls.enabled = false;
    this.dragState = null;
    this.renderer.domElement.style.cursor = 'default';

    const widths = [0, 0, 0, 0];
    for (const tile of wall) {
      const width = (tile.groupTotal - 1) * (TILE_W + WALL_STEP_GAP) + TILE_W + 0.17;
      widths[tile.side] = Math.max(widths[tile.side], width);
    }
    this.tableEnv.updateConsole({
      wallRemaining: wall.length, activeSide: null, dealerSide: null,
      statusLabel: mix ? '洗牌中' : '码牌中', seaActive: false,
    });
    this.tableEnv.beginMachineShuffle(widths);
    const timing = shuffleTimeline(mix);
    this.stopMachineSound = this.audio.playShuffleMachine(timing, mix);
    const smooth = THREE.MathUtils.smoothstep;
    this.tilePool.shuffle(
      wall,
      this.clock.getElapsedTime(),
      timing,
      (t, rise, slotsOpen) => {
        const raise = smooth(t, 0, timing.plateRaiseEnd);
        const close = smooth(t, timing.plateCloseStart, timing.plateCloseEnd);
        const plateOffset = 0.62 * raise * (1 - close);
        this.tableEnv.moveMachine(plateOffset, rise, slotsOpen);
      },
      () => {
        this.tableEnv.endMachineShuffle();
        this.stopMachineSound?.();
        this.stopMachineSound = undefined;
        this.machineActive = false;
        this.controls.enabled = this.cameraMode === 'free';
        this.notifyTileFlight();
        done();
      },
    );
  }

  /** 由 React 状态层推送全桌同步快照 */
  syncWorld(params: {
    descriptors: PhysicalTileDescriptor[];
    wallRemaining: number;
    activeSide: TableSide | null;
    dealerSide: TableSide | null;
    statusLabel: string;
    seaActive: boolean;
    fanJiSpotlight: boolean;
    baoTingCue?: BaoTingCue;
  }): void {
    if (this.machineActive) return;


    this.tableEnv.updateConsole({
      wallRemaining: params.wallRemaining,
      activeSide: params.activeSide,
      statusLabel: params.statusLabel,
      seaActive: params.seaActive,
      dealerSide: params.dealerSide,
    });

    const elapsed = this.clock.getElapsedTime();
    this.baoTingLight.setCue(params.baoTingCue ?? null, elapsed);
    this.tilePool.syncDescriptors(params.descriptors, {
      hoveredHandIndex: this.hoveredHandIndex,
      touchSelectedHandIndex: this.touchSelectedHandIndex,
      tileSize: this.tileSize,
      elapsed,
    });
    this.notifyTileFlight();
    this.renderer.shadowMap.needsUpdate = true;
    this.requestFrame();
    // Lighting variants depend on the number of visible lights. Start compiling
    // once real face materials exist, then immediately restore the current cue.
    if (!this.warmedSpotlight && params.descriptors.some(tile => tile.card)) {
      this.warmedSpotlight = true;
      const group = this.baoTingLight.group;
      const visible = group.visible;
      const basicHuVisible = this.basicHu3d.group.visible;
      const stormVisible = this.multiPaoStorm.group.visible;
      const huVisible = this.hu3d.group.visible;
      const settleVisible = this.settlement3d.group.visible;
      group.visible = true;
      this.basicHu3d.group.visible = true;
      this.multiPaoStorm.group.visible = true;
      this.hu3d.group.visible = true;
      this.settlement3d.group.visible = true;
      try {
        void this.renderer.compileAsync(this.scene, this.camera);
      } finally {
        group.visible = visible;
        this.basicHu3d.group.visible = basicHuVisible;
        this.multiPaoStorm.group.visible = stormVisible;
        this.hu3d.group.visible = huVisible;
        this.settlement3d.group.visible = settleVisible;
      }
    }
  }

  private requestFrame = (): void => {
    if (this.disposed || document.hidden) return;
    clearTimeout(this.idleTimer);
    this.idleTimer = 0;
    if (!this.rafId) this.rafId = requestAnimationFrame(this.loop);
  };

  private onVisibilityChange = (): void => {
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.idleTimer);
    this.rafId = this.idleTimer = 0;
    this.lastFrameAt = this.nextFrameAt = 0;
    this.wasAnimating = false;
    this.requestFrame();
  };

  // Only use consecutive active frames to judge headroom. An intentional pause
  // while a player thinks must never reduce resolution.
  private adjustResolution(interval: number): void {
    if (!this.adaptiveResolution || interval <= 0) return;
    const duration = Math.min(interval, 100);
    this.qualitySampleMs += duration;
    if (interval > 24) this.slowFrameMs += duration;
    if (this.qualitySampleMs < 1500) return;
    const slowShare = this.slowFrameMs / this.qualitySampleMs;
    this.qualitySampleMs = this.slowFrameMs = 0;
    const ceiling = Math.min(window.devicePixelRatio, 2);
    const current = this.renderer.getPixelRatio();
    this.smoothWindows = slowShare < 0.05 ? this.smoothWindows + 1 : 0;
    let next = current;
    if (slowShare > 0.30) next = Math.max(Math.min(ceiling, 1.25), current - 0.25);
    else if (this.smoothWindows >= 6) next = Math.min(ceiling, current + 0.25);
    if (next !== current) {
      this.renderer.setPixelRatio(next);
      this.smoothWindows = 0;
    }
  }

  private loop = (now: number): void => {
    this.rafId = 0;
    if (this.disposed || document.hidden) return;
    if (now + 1 < this.nextFrameAt) {
      this.requestFrame();
      return;
    }
    const framePeriod = 1000 / 60;
    if (now - this.nextFrameAt >= framePeriod) this.nextFrameAt = now;
    this.nextFrameAt += framePeriod;
    const interval = this.lastFrameAt ? now - this.lastFrameAt : 0;
    this.lastFrameAt = now;
    // A newly started flight should not inherit time spent waiting for input.
    const dt = Math.min(interval, this.wasAnimating ? 100 : framePeriod) / 1000;
    const elapsed = this.clock.getElapsedTime();

    const holdCamera = this.machineActive;
    this.tableEnv.tick(elapsed);
    const spotlightMoving = this.baoTingLight.tick(elapsed);
    this.tilePool.tick(dt, elapsed, {
      hoveredHandIndex: this.hoveredHandIndex,
      touchSelectedHandIndex: this.touchSelectedHandIndex,
      draggedHandIndex: this.dragState?.moved ? this.dragState.handIndex : null,
      dragOffsetWorld: this.dragState?.moved ? this.dragState.offsetWorld : null,
      tileSize: this.tileSize,
    });
    this.notifyTileFlight();

    let cameraMoving = false;
    if (!holdCamera) {
      if (this.cameraMode !== 'free') {
        cameraMoving = this.camera.position.distanceToSquared(this.desiredCamPos) > 1e-7 ||
          this.controls.target.distanceToSquared(this.desiredTarget) > 1e-7;
        const camLerp = 1 - Math.exp(-6.5 * Math.min(dt, 0.05));
        this.camera.position.lerp(this.desiredCamPos, camLerp);
        this.controls.target.lerp(this.desiredTarget, camLerp);
        this.camera.lookAt(this.controls.target);
      } else {
        cameraMoving = this.controls.update();
      }
    }

    const action = this.pieces?.group.parent === this.scene;
    const basicHuPlaying = this.basicHu3d.group.visible;
    const stormPlaying = this.multiPaoStorm.group.visible;
    const hu3dPlaying = this.hu3d.group.visible;
    const settlement3dPlaying = this.settlement3d.group.visible;
    if (
      this.tilePool.tilesMoving ||
      holdCamera ||
      (action && this.pieces?.tiles.some(tile => tile.visible)) ||
      basicHuPlaying ||
      stormPlaying ||
      hu3dPlaying ||
      settlement3dPlaying
    ) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.render(this.scene, this.camera);
    const animating =
      this.tilePool.tilesMoving ||
      holdCamera ||
      action ||
      basicHuPlaying ||
      stormPlaying ||
      hu3dPlaying ||
      settlement3dPlaying ||
      spotlightMoving ||
      cameraMoving ||
      this.tableEnv.seaFlowing;
    if (animating) {
      if (this.wasAnimating) this.adjustResolution(interval);
      this.requestFrame();
    } else if (this.tableEnv.decorationsMoving || this.tilePool.decorationsMoving) {
      this.idleTimer = window.setTimeout(this.requestFrame, 50);
    }
    this.wasAnimating = animating;
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('pointerdown', this.audio.unlock);
    window.removeEventListener('keydown', this.audio.unlock);
    clearTimeout(this.idleTimer);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.controls.removeEventListener('change', this.requestFrame);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.stopMachineSound?.();
    this.tilePool.cancelShuffle();
    this.tableEnv.endMachineShuffle();
    this.baoTingLight.dispose();
    this.basicHu3d.dispose();
    this.multiPaoStorm.dispose();
    this.hu3d.dispose();
    this.settlement3d.dispose();
    this.coinStacks.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this.audio.dispose();
    this.renderer.domElement.remove();
  }
}
