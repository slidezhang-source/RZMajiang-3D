import { createActionPieces } from '../preview/actionPieces';
import type { Action } from '../preview/ink';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Card } from '@engine/types/card';
import type {
  CameraViewMode,
  PhysicalTileDescriptor,
  TableSide,
  TileInteractionMeta,
  TileSizeMode,
} from '../core/types';
import { SIDE_ROTATIONS, TABLE_OUTER, TableEnvironment } from './TableEnvironment';
import { WALL_STEP_GAP } from './MachineDeck';
import { TILE_W } from './RoundedTileFactory';
import { shuffleTimeline } from './ShuffleTimeline';
import { PhysicalTilePool } from './PhysicalTilePool';
import { SpatialAudioManager } from './AudioManager';

export interface MahjongWorldCallbacks {
  onHoverCardChange: (card: Card | null) => void;
  onTileTrigger: (meta: TileInteractionMeta) => void;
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
  private readonly machineCamera = new THREE.OrthographicCamera();
  private machineActive = false;
  private stopMachineSound?: () => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly tableEnv = new TableEnvironment();
  private readonly audio = new SpatialAudioManager();
  private readonly tilePool: PhysicalTilePool;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2(-99, -99);
  private readonly clock = new THREE.Clock();

  private cameraMode: CameraViewMode = 'play';
  private tileSize: TileSizeMode = 'large';
  private fanJiCameraActive = false;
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

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: MahjongWorldCallbacks,
  ) {
    this.tilePool = new PhysicalTilePool(this.audio);

    this.scene.background = new THREE.Color(0x091c19);
    this.scene.fog = new THREE.FogExp2(0x091c19, 0.016);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(41, w / h, 0.1, 80);
    this.camera.position.copy(this.desiredCamPos);
    this.camera.lookAt(this.desiredTarget);
    this.machineCamera.position.set(0, 16, 11);
    this.machineCamera.lookAt(0, 0, 0);
    this.fitMachineCamera(w / h);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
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
    this.scene.add(this.tableEnv.group);
    this.scene.add(this.tilePool.group);

    this.bindEvents();
    this.loop();
  }

  private setupLights(): void {
    const ambient = new THREE.AmbientLight(0xf6efe2, 0.68);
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
    this.scene.add(keyLight);

    const coolRim = new THREE.DirectionalLight(0x9bc7c1, 0.38);
    coolRim.position.set(-7, 9, -6);
    this.scene.add(coolRim);

    const handLamp = new THREE.DirectionalLight(0xfff8ef, 0.32);
    handLamp.position.set(0, 1, 6);
    this.scene.add(handLamp);
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;

    window.addEventListener('pointerdown', this.audio.unlock, { passive: true });
    window.addEventListener('keydown', this.audio.unlock, { passive: true });
    window.addEventListener('resize', this.onResize);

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
    this.fitMachineCamera(w / h);
    this.refreshCameraTargets();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private fitMachineCamera(aspect: number): void {
    const halfHeight = Math.max(6.05, (TABLE_OUTER / 2 + 0.42) / aspect);
    const halfWidth = halfHeight * aspect;
    this.machineCamera.left = -halfWidth;
    this.machineCamera.right = halfWidth;
    this.machineCamera.top = halfHeight;
    this.machineCamera.bottom = -halfHeight;
    this.machineCamera.updateProjectionMatrix();
  }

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
        this.dragState.offsetWorld.set(dx * 0.011, 0, dy * 0.013);
      }
      return;
    }

    const picked = this.pickHandDescriptor();
    const nextIdx = picked?.desc.interaction?.handIndex ?? null;
    const nextCard = picked?.desc.interaction?.card ?? null;
    const nextKey = nextCard ? `${nextCard.suit}${nextCard.rank}-${nextIdx}` : null;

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

  startAction(side: TableSide, card: Card) {
    const pieces=this.pieces??=createActionPieces(this.tilePool.factory);
    this.scene.add(pieces.group);
    pieces.setCard(card);
    const angle=SIDE_ROTATIONS[side];
    pieces.group.position.set(Math.sin(angle)*3.4,0.72,Math.cos(angle)*3.4);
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
        // 碰杠使用牌池中的真实移牌，动作字在触发座位呈现。
        if(action!=='胡')for(const tile of pieces.tiles)tile.visible=false;
      },
      close:()=>pieces.group.removeFromParent(),
    };
  }

  setCameraMode(mode: CameraViewMode): void {
    this.cameraMode = mode;
    this.tilePool.setTopView(mode === 'top');
    this.refreshCameraTargets();
    this.controls.enabled = !this.machineActive && mode === 'free';
    if (mode === 'free') {
      this.camera.position.copy(this.desiredCamPos);
      this.controls.target.copy(this.desiredTarget);
      this.controls.update();
    }
  }

  setTileSize(size: TileSizeMode): void {
    this.tileSize = size;
    this.refreshCameraTargets();
  }

  private refreshCameraTargets(): void {
    const preset = CAMERA_PRESETS[this.cameraMode];
    this.desiredCamPos.copy(preset.pos);
    this.desiredTarget.copy(preset.target);
    if (this.cameraMode === "play" && this.fanJiCameraActive) {
      this.desiredTarget.set(0, 0.35, 0.25);
    }

    this.camera.zoom = 1;
    this.camera.clearViewOffset();
    if (this.cameraMode === 'free') return;

    // 投影牌桌边界，给上下 HUD 留白，再把可见范围居中。
    const view = this.camera.clone();
    view.position.copy(this.desiredCamPos);
    view.lookAt(this.desiredTarget);
    view.updateMatrixWorld();
    const bounds = new THREE.Box3();
    for (const x of [-5.65, 5.65]) {
      for (const z of [-5.65, 5.65]) {
        for (const y of [0, 0.9]) {
          bounds.expandByPoint(new THREE.Vector3(x, y, z).project(view));
        }
      }
    }
    const h = this.container.clientHeight || window.innerHeight;
    const w = h * view.aspect;
    const top = Math.min(100, h * 0.23);
    const bottom = Math.min(60, h * 0.14);
    const size = bounds.getSize(new THREE.Vector3());
    const zoom = Math.min(1.96 / size.x, 2 * (h - top - bottom) / h / size.y);
    this.camera.zoom = zoom;
    const centerY = (bounds.min.y + bounds.max.y) / 2;
    this.camera.setViewOffset(w, h, 0, (bottom - top - centerY * zoom * h) / 2, w, h);
  }

  shuffle(wall: PhysicalTileDescriptor[], mix: boolean, done: () => void): void {
    if (this.machineActive) return;
    this.machineActive = true;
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
    this.tilePool.shuffle(wall, this.clock.getElapsedTime(), timing, (t, rise, slotsOpen) => {
      const drop = smooth(t, timing.plateLowerStart, timing.plateLowerEnd)
        * (1 - smooth(t, timing.plateCloseStart, timing.plateCloseEnd));
      const rumble = mix
        ? smooth(t, timing.rumbleStart, timing.rumbleStart + 0.18)
          * (1 - smooth(t, timing.liftStart - 0.25, timing.liftStart))
        : 0;
      const settle = smooth(t, timing.liftEnd - 0.035, timing.liftEnd)
        * (1 - smooth(t, timing.liftEnd, timing.liftEnd + 0.2));
      const vibration = Math.sin(t * 79) * (0.014 * rumble + 0.004 * settle);
      this.tableEnv.moveMachine(drop, rise, slotsOpen, vibration);
    }, () => {
      this.tableEnv.endMachineShuffle();
      this.stopMachineSound?.();
      this.stopMachineSound = undefined;
      this.machineActive = false;
      this.controls.enabled = this.cameraMode === 'free';
      done();
    });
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
  }): void {
    if (this.machineActive) return;
    if (this.fanJiCameraActive !== params.fanJiSpotlight) {
      this.fanJiCameraActive = params.fanJiSpotlight;
      this.refreshCameraTargets();
    }

    this.tableEnv.updateConsole({
      wallRemaining: params.wallRemaining,
      activeSide: params.activeSide,
      statusLabel: params.statusLabel,
      seaActive: params.seaActive,
      dealerSide: params.dealerSide,
    });

    this.tilePool.syncDescriptors(params.descriptors, {
      hoveredHandIndex: this.hoveredHandIndex,
      touchSelectedHandIndex: this.touchSelectedHandIndex,
      tileSize: this.tileSize,
      elapsed: this.clock.getElapsedTime(),
    });
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = this.clock.getDelta();
    const elapsed = this.clock.elapsedTime;

    this.tableEnv.tick(elapsed);
    this.tilePool.tick(dt, elapsed, {
      hoveredHandIndex: this.hoveredHandIndex,
      touchSelectedHandIndex: this.touchSelectedHandIndex,
      draggedHandIndex: this.dragState?.moved ? this.dragState.handIndex : null,
      dragOffsetWorld: this.dragState?.moved ? this.dragState.offsetWorld : null,
      tileSize: this.tileSize,
    });

    if (this.cameraMode !== 'free') {
      const camLerp = 1 - Math.exp(-6.5 * Math.min(dt, 0.05));
      this.camera.position.lerp(this.desiredCamPos, camLerp);
      this.controls.target.lerp(this.desiredTarget, camLerp);
      this.camera.lookAt(this.controls.target);
    } else {
      this.controls.update();
    }

    this.renderer.render(this.scene, this.machineActive ? this.machineCamera : this.camera);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('pointerdown', this.audio.unlock);
    window.removeEventListener('keydown', this.audio.unlock);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.stopMachineSound?.();
    this.tableEnv.endMachineShuffle();
    this.controls.dispose();
    this.renderer.dispose();
    this.audio.dispose();
    this.renderer.domElement.remove();
  }
}
