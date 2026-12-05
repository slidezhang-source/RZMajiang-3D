import * as THREE from 'three';
import type { GameEffect } from '@rz-client/state/gameReducer';
import type { TableSide } from '../core/types';
import { SIDE_ROTATIONS } from './TableEnvironment';
import { RoundedTileFactory } from './RoundedTileFactory';

export function isTableAction(kind?: string) {
  return kind === 'peng' || kind === 'gang' || kind === 'hu';
}

// 铜边珐琅印章与实体牌共享牌桌空间，文字始终朝向当前镜头。
export class ActionEffect {
  readonly root = new THREE.Group();
  private readonly seal = new THREE.Group();
  private readonly cards: THREE.Mesh[] = [];
  private readonly sparks: THREE.Mesh[] = [];
  private readonly origin: THREE.Vector3;
  private readonly caption: THREE.Mesh;
  private readonly resources = new Set<{ dispose(): void }>();
  private readonly started = performance.now();
  private struck = false;

  constructor(
    private effect: GameEffect, side: TableSide, label: string, private duration: number,
    factory: RoundedTileFactory, private strike: () => void,
  ) {
    const hu = effect.kind === 'hu';
    const kong = effect.kind === 'gang';
    const enamel = hu ? '#961f27' : kong ? '#233f78' : '#096657';
    const gold = new THREE.MeshStandardMaterial({
      color: 0xffd67a, emissive: 0x744112, roughness: 0.32, metalness: 0.3,
    });
    const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, parent = this.seal) => {
      this.resources.add(geometry);
      this.resources.add(material);
      const object = new THREE.Mesh(geometry, material);
      parent.add(object);
      return object;
    };
    const painted = (width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      paint(ctx);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      this.resources.add(map);
      return new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false });
    };

    this.origin = new THREE.Vector3(0, 1, 3.65).applyAxisAngle(new THREE.Vector3(0, 1, 0), SIDE_ROTATIONS[side]);
    this.root.add(this.seal);
    this.seal.position.x = hu ? -0.55 : -1.14;
    mesh(new THREE.CylinderGeometry(0.93, 0.93, 0.2, 64), gold).rotation.x = Math.PI / 2;
    const face = painted(512, 512, (ctx) => {
      const glaze = ctx.createRadialGradient(180, 130, 10, 256, 256, 310);
      glaze.addColorStop(0, enamel);
      glaze.addColorStop(1, '#101922');
      ctx.fillStyle = glaze;
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = '#e8ba69';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(256, 256, 231, 0, Math.PI * 2);
      ctx.stroke();
      const ink = ctx.createLinearGradient(0, 100, 0, 430);
      ink.addColorStop(0, '#fffbe4');
      ink.addColorStop(0.55, '#ffdc87');
      ink.addColorStop(1, '#d89739');
      ctx.font = 'bold 340px "Kaiti SC", KaiTi, serif';
      ctx.shadowColor = '#160f08';
      ctx.shadowOffsetY = 9;
      ctx.fillStyle = ink;
      ctx.fillText(hu ? '胡' : kong ? '杠' : '碰', 256, 263);
    });
    mesh(new THREE.CircleGeometry(0.91, 64), face).position.z = 0.106;
    mesh(new THREE.TorusGeometry(0.92, 0.038, 10, 64), gold).position.z = 0.1;
    const burst = new THREE.OctahedronGeometry(1);
    for (let i = 0; i < (hu ? 36 : 20); i++) this.sparks.push(mesh(burst, gold, this.root));

    const text = painted(1024, 128, (ctx) => {
      ctx.fillStyle = '#102420';
      ctx.beginPath();
      ctx.roundRect(3, 3, 1018, 122, 61);
      ctx.fill();
      ctx.strokeStyle = '#d4aa60';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.font = 'bold 70px sans-serif';
      ctx.fillStyle = '#fff3d6';
      ctx.fillText(label, 512, 66, 930);
    });
    this.caption = mesh(new THREE.PlaneGeometry(4, 0.5), text, this.root);
    this.caption.position.set(0, -1.32, 0.12);
    for (let i = 0; i < (hu ? 1 : kong ? 4 : 3); i++) {
      const hidden = effect.gangType === 'an' && (i === 0 || i === 2);
      const tile = new THREE.Mesh(factory.geometry, factory.getMaterials(hidden ? null : effect.card));
      tile.userData.hidden = hidden;
      this.cards.push(tile);
      this.root.add(tile);
    }
  }

  tick(camera: THREE.Camera) {
    const t = (performance.now() - this.started) / this.duration;
    if (t >= 1) return false;
    const smooth = THREE.MathUtils.smoothstep;
    const enter = smooth(t, 0, 0.24);
    const exit = smooth(t, 0.82, 1);
    const hu = this.effect.kind === 'hu';
    const kong = this.effect.kind === 'gang';
    const impact = kong ? 0.4 : 0.27;
    if (!this.struck && t >= impact) {
      this.struck = true;
      this.strike();
    }
    const pulse = Math.sin(Math.PI * smooth(t, impact, impact + 0.18));
    this.root.position.set(0, 2.2 + exit * 0.5, 0).lerp(this.origin, 1 - enter);
    this.root.quaternion.copy(camera.quaternion);
    this.root.scale.setScalar((hu ? 1.3 : 1.12) * (0.12 + 0.88 * enter) * (1 - exit));
    this.seal.rotation.y = (1 - enter) * -1.65 + exit;
    this.seal.scale.setScalar(1 + pulse * 0.09);
    this.caption.scale.setScalar(enter);
    this.cards.forEach((tile, i) => {
      const top = i === 3;
      const progress = top ? smooth(t, 0.19, impact) : smooth(t, 0.04, 0.27);
      const offset = hu || top ? 0 : i - 1;
      tile.scale.setScalar(hu ? 2.12 : 1.38);
      tile.position.set(1.02 + offset * (0.68 + (1 - progress) * 0.5),
        (kong ? (top ? 0.46 : -0.44) : 0) + (1 - progress) * (top ? 1.4 : 0.55),
        (1 - progress) * 0.72 + pulse * 0.07);
      tile.rotation.set(-0.08, tile.userData.hidden ? Math.PI : (1 - progress) * Math.PI, 0);
    });
    const spread = smooth(t, impact, 0.83);
    this.sparks.forEach((spark, i) => {
      const a = i * 2.39996;
      const radius = 0.95 + spread * (1 + (i % 5) * 0.24);
      spark.position.set(this.seal.position.x + Math.cos(a) * radius, Math.sin(a) * radius, -0.25 - spread * (i % 3) * 0.22);
      spark.rotation.z = a;
      spark.scale.set(0.14, 0.028, 0.028).multiplyScalar(Math.sin(Math.PI * spread));
    });
    return true;
  }

  dispose() {
    this.root.removeFromParent();
    for (const resource of this.resources) resource.dispose();
  }
}
