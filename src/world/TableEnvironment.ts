import * as THREE from 'three';
import type { TableSide } from '../core/types';
import { MachineDeck } from './MachineDeck';

export const TABLE_INNER = 11.6;
export const TABLE_OUTER = 12.9;
export const SIDE_ROTATIONS: Record<TableSide, number> = {
  0: 0,
  1: Math.PI / 2,
  2: Math.PI,
  3: -Math.PI / 2,
};

/**
 * 「黔中牌室」东方雅致自动麻将桌环境：
 * 松烟绿细绒桌面 + 大漆胡桃木边框 + 哑光暗金嵌线 + 中央升降铭牌罗盘 + 海底捞月水波月影光环
 */
export class TableEnvironment {
  readonly group = new THREE.Group();
  private readonly playingCenter = new THREE.Group();
  private felt!: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  private machineDeck: MachineDeck | null = null;
  private readonly centerCanvas: HTMLCanvasElement;
  private readonly centerTex: THREE.CanvasTexture;
  private readonly turnBars: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>[] = [];
  private readonly seaRings: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = [];
  private seaActive = false;
  private lastSignature = '';

  constructor() {
    this.centerCanvas = document.createElement('canvas');
    this.centerCanvas.width = 512;
    this.centerCanvas.height = 512;
    this.centerTex = new THREE.CanvasTexture(this.centerCanvas);
    this.centerTex.colorSpace = THREE.SRGBColorSpace;
    this.centerTex.anisotropy = 8;

    this.buildFeltSurface();
    this.buildWoodFrame();
    this.buildCenterConsole();
    this.group.add(this.playingCenter);
    this.buildSeaBottomRipples();
  }

  private createFeltBumpTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1800; i++) {
      const x = Math.random() * 128;
      const y = Math.random() * 128;
      const v = 112 + Math.floor(Math.random() * 32);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 1.5, 1.5);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(24, 24);
    return tex;
  }

  private buildFeltSurface(): void {
    const bump = this.createFeltBumpTexture();
    const feltMat = new THREE.MeshStandardMaterial({
      color: 0x133b33,
      bumpMap: bump,
      bumpScale: 0.008,
      roughness: 0.88,
      metalness: 0.02,
    });
    this.felt = new THREE.Mesh(new THREE.BoxGeometry(TABLE_INNER, 0.32, TABLE_INNER), feltMat);
    this.felt.position.y = -0.16;
    this.felt.receiveShadow = true;
    this.group.add(this.felt);

    // 桌面暗金细内框压线（呼应 2D 牌桌内圈圆角细金线）
    const innerLineSize = 8.9;
    const lineMat = new THREE.MeshStandardMaterial({
      color: 0xd6ba7e,
      roughness: 0.42,
      metalness: 0.55,
      transparent: true,
      opacity: 0.42,
    });
    const nsLine = new THREE.BoxGeometry(innerLineSize, 0.01, 0.025);
    const ewLine = new THREE.BoxGeometry(0.025, 0.01, innerLineSize);
    [
      [nsLine, 0, 0.005, -innerLineSize / 2],
      [nsLine, 0, 0.005, innerLineSize / 2],
      [ewLine, innerLineSize / 2, 0.005, 0],
      [ewLine, -innerLineSize / 2, 0.005, 0],
    ].forEach(([geo, x, y, z]) => {
      const m = new THREE.Mesh(geo as THREE.BoxGeometry, lineMat);
      m.position.set(x as number, y as number, z as number);
      this.group.add(m);
    });
  }

  private buildWoodFrame(): void {
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x261710,
      roughness: 0.42,
      metalness: 0.08,
    });
    const rimThick = (TABLE_OUTER - TABLE_INNER) / 2;
    const rimH = 0.54;

    const nsGeo = new THREE.BoxGeometry(TABLE_OUTER, rimH, rimThick);
    const ewGeo = new THREE.BoxGeometry(rimThick, rimH, TABLE_INNER);

    const positions: Array<[THREE.BoxGeometry, number, number, number]> = [
      [nsGeo, 0, 0.03, -(TABLE_INNER + rimThick) / 2],
      [nsGeo, 0, 0.03, (TABLE_INNER + rimThick) / 2],
      [ewGeo, (TABLE_INNER + rimThick) / 2, 0.03, 0],
      [ewGeo, -(TABLE_INNER + rimThick) / 2, 0.03, 0],
    ];
    for (const [geo, x, y, z] of positions) {
      const mesh = new THREE.Mesh(geo, woodMat);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      this.group.add(mesh);
    }

    // 铜金镶边线
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd6ba7e,
      roughness: 0.32,
      metalness: 0.72,
    });
    const trimSpan = TABLE_INNER + 0.06;
    const trimNS = new THREE.BoxGeometry(trimSpan, 0.04, 0.055);
    const trimEW = new THREE.BoxGeometry(0.055, 0.04, trimSpan);
    [
      [trimNS, 0, 0.285, -TABLE_INNER / 2],
      [trimNS, 0, 0.285, TABLE_INNER / 2],
      [trimEW, TABLE_INNER / 2, 0.285, 0],
      [trimEW, -TABLE_INNER / 2, 0.285, 0],
    ].forEach(([geo, x, y, z]) => {
      const m = new THREE.Mesh(geo as THREE.BoxGeometry, brassMat);
      m.position.set(x as number, y as number, z as number);
      this.group.add(m);
    });
  }

  private buildCenterConsole(): void {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(2.36, 0.12, 2.36),
      new THREE.MeshStandardMaterial({
        color: 0x0d2420,
        roughness: 0.36,
        metalness: 0.28,
      }),
    );
    base.position.y = 0.02;
    base.receiveShadow = true;
    this.playingCenter.add(base);

    const goldBezel = new THREE.Mesh(
      new THREE.BoxGeometry(2.42, 0.08, 2.42),
      new THREE.MeshStandardMaterial({
        color: 0xb8995e,
        roughness: 0.38,
        metalness: 0.65,
      }),
    );
    goldBezel.position.y = 0.01;
    this.playingCenter.add(goldBezel);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.96, 1.96),
      new THREE.MeshBasicMaterial({ map: this.centerTex }),
    );
    screen.rotation.x = -Math.PI / 2;
    screen.position.y = 0.085;
    this.playingCenter.add(screen);

    // 四向呼吸灯条
    ([0, 1, 2, 3] as TableSide[]).forEach((side) => {
      const barMat = new THREE.MeshStandardMaterial({
        color: 0x24423b,
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.28,
      });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.04, 0.09), barMat);
      const pivot = new THREE.Group();
      pivot.rotation.y = SIDE_ROTATIONS[side];
      bar.position.set(0, 0.09, 1.07);
      pivot.add(bar);
      this.playingCenter.add(pivot);
      this.turnBars.push(bar);
    });

    this.updateConsole({
      wallRemaining: 108,
      activeSide: null,
      statusLabel: '黔中牌室',
      seaActive: false,
      dealerSide: null,
    });
  }

  private buildSeaBottomRipples(): void {
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.RingGeometry(1.45 + i * 0.6, 1.52 + i * 0.6, 64);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xd6ba7e,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(geo, mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.012;
      ring.visible = false;
      this.group.add(ring);
      this.seaRings.push(ring);
    }
  }

  updateConsole(params: {
    wallRemaining: number;
    activeSide: TableSide | null;
    statusLabel: string;
    seaActive: boolean;
    dealerSide: TableSide | null;
  }): void {
    const { wallRemaining, activeSide, statusLabel, seaActive, dealerSide } = params;
    this.seaActive = seaActive;

    const sig = `${wallRemaining}|${activeSide}|${statusLabel}|${seaActive}|${dealerSide}`;
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;

    const ctx = this.centerCanvas.getContext('2d')!;
    ctx.fillStyle = seaActive ? '#0d2630' : '#0b201d';
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = seaActive ? 'rgba(125, 211, 252, 0.55)' : 'rgba(214, 186, 126, 0.45)';
    ctx.lineWidth = 6;
    ctx.strokeRect(18, 18, 476, 476);

    // 四个方位标签（南/下、东/右、北/上、西/左）
    const windText: Array<[string, number, number, number, TableSide]> = [
      ['南', 256, 468, 0, 0],
      ['东', 464, 256, -Math.PI / 2, 1],
      ['北', 256, 46, Math.PI, 2],
      ['西', 48, 256, Math.PI / 2, 3],
    ];
    for (const [ch, x, y, rot, s] of windText) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = activeSide === s ? '#f5d487' : '#6d8c82';
      ctx.font = '600 30px "PingFang SC", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = dealerSide === s ? `${ch}·庄` : ch;
      ctx.fillText(label, 0, 0);
      ctx.restore();
    }

    ctx.fillStyle = seaActive ? '#7dd3fc' : '#9fb8ae';
    ctx.font = '500 30px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(seaActive ? '海底捞月 · 剩余' : '剩余牌墙', 256, 168);

    ctx.fillStyle = '#f4eddb';
    ctx.font = '700 124px "PingFang SC", sans-serif';
    ctx.fillText(String(wallRemaining), 256, 294);

    ctx.fillStyle = '#d6ba7e';
    ctx.font = '600 32px "PingFang SC", sans-serif';
    ctx.fillText(statusLabel, 256, 376);

    this.centerTex.needsUpdate = true;

    this.turnBars.forEach((bar, idx) => {
      const isAct = activeSide === idx;
      bar.material.color.setHex(isAct ? 0xf3cf7a : 0x1e3b34);
      bar.material.emissive.setHex(isAct ? 0xd99b26 : 0x000000);
      bar.material.emissiveIntensity = isAct ? 1.35 : 0;
    });
  }

  beginMachineShuffle(wallWidths: readonly number[]) {
    this.endMachineShuffle();
    this.machineDeck = new MachineDeck(TABLE_INNER, this.felt.material, wallWidths, this.playingCenter);
    this.felt.visible = false;
    this.group.add(this.machineDeck.group);
  }

  moveMachine(plateOffset: number, wallRise: number, slotsOpen: boolean, vibration: number) {
    this.group.position.x = vibration;
    this.group.position.y = vibration * 0.45;
    this.machineDeck?.update(plateOffset, wallRise, slotsOpen, vibration * 0.6);
  }

  endMachineShuffle() {
    if (!this.machineDeck) return;
    this.group.add(this.playingCenter);
    this.machineDeck.dispose();
    this.machineDeck = null;
    this.group.position.set(0, 0, 0);
    this.felt.visible = true;
  }

  tick(elapsed: number): void {
    // 呼吸脉冲与海底捞月水波涟漪动画
    this.turnBars.forEach((bar) => {
      if (bar.material.emissiveIntensity > 0) {
        bar.material.emissiveIntensity = 1.05 + Math.sin(elapsed * 4.2) * 0.35;
      }
    });

    this.seaRings.forEach((ring, i) => {
      if (!this.seaActive) {
        ring.visible = false;
        return;
      }
      ring.visible = true;
      const phase = (elapsed * 0.45 + i * 0.33) % 1;
      const scale = 0.85 + phase * 1.95;
      ring.scale.set(scale, scale, 1);
      ring.material.opacity = Math.sin(phase * Math.PI) * 0.24;
    });
  }
}
