import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { TableSide } from '../core/types';
import { TILE_D, TILE_H, TILE_W } from './RoundedTileFactory';
import { SIDE_ROTATIONS } from './TableEnvironment';

const half = 0.34;
const bevel = 0.082;
const smooth = T.MathUtils.smoothstep;
const up = new T.Vector3(0, 1, 0);
// RoundedBoxGeometry 的面顺序是 +X、-X、+Y、-Y、+Z、-Z，对面点数之和为七。
const faces = [3, 4, 1, 6, 2, 5];
const normals = [
  new T.Vector3(1, 0, 0), new T.Vector3(-1, 0, 0), up,
  new T.Vector3(0, -1, 0), new T.Vector3(0, 0, 1), new T.Vector3(0, 0, -1),
];

export function faceUp(points: number) {
  return new T.Quaternion().setFromUnitVectors(normals[faces.indexOf(points)], up);
}

// 象牙色圆角骰子，朱红一点和四点。凹点的深度贴图随桌灯、旋转实时受光。
function dieFace(points: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const red = points === 1 || points === 4;
  const pips = [];
  if (points % 2) pips.push([128, 128]);
  if (points >= 2) pips.push([72, 72], [184, 184]);
  if (points >= 4) pips.push([72, 184], [184, 72]);
  if (points === 6) pips.push([72, 128], [184, 128]);
  const radius = points === 1 ? 43 : points === 4 ? 26 : 22;
  ctx.fillStyle = '#fff3d9';
  ctx.fillRect(0, 0, 256, 256);
  for (const [x, y] of pips) {
    const color = ctx.createLinearGradient(x, y - radius, x, y + radius);
    color.addColorStop(0, red ? '#760e09' : '#07181e');
    color.addColorStop(0.82, red ? '#df2b17' : '#143c44');
    color.addColorStop(1, red ? '#ff8062' : '#537781');
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const depth = document.createElement('canvas');
  depth.width = depth.height = 256;
  const bump = depth.getContext('2d')!;
  bump.fillStyle = 'white';
  bump.fillRect(0, 0, 256, 256);
  for (const [x, y] of pips) {
    const well = bump.createRadialGradient(x, y, 0, x, y, radius + 3);
    well.addColorStop(0, 'black');
    well.addColorStop(0.78, '#555');
    well.addColorStop(1, 'white');
    bump.fillStyle = well;
    bump.fillRect(x - radius - 3, y - radius - 3, 2 * radius + 6, 2 * radius + 6);
  }
  return new T.MeshStandardMaterial({
    map, bumpMap: new T.CanvasTexture(depth), bumpScale: 0.018, roughness: 0.29,
  });
}

const hits = [0.56, 0.81, 0.94, 1.01];
const returnToTable = 2.12;
const end = returnToTable + 0.42;

/** 以庄家为局部坐标原点方向，逐帧求解抛物线、衰减弹跳和圆角立方体着地点。 */
export class OpeningDie {
  readonly root = new T.Group();
  private readonly die = new T.Mesh(
    new RoundedBoxGeometry(half * 2, half * 2, half * 2, 6, bevel),
    faces.map(dieFace),
  );
  private readonly shadow = new T.Mesh(
    new T.PlaneGeometry(1.48, 1.48),
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, color: 0x0a100b }),
  );
  private readonly cutGlow = new T.Mesh(
    new RoundedBoxGeometry(TILE_W + 0.02, TILE_H + 0.02, TILE_D + 0.02, 3, 0.046),
    new T.MeshBasicMaterial({ color: 0xffc046, transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
  );
  private readonly pointer = new T.Mesh(
    new T.OctahedronGeometry(0.11),
    new T.MeshStandardMaterial({ color: 0xffcf64, emissive: 0x985219, metalness: 0.42 }),
  );
  private readonly lens = new T.PerspectiveCamera();
  private readonly target = new T.Vector3();
  private readonly rest = new T.Quaternion();
  private readonly spin = new T.Vector3();
  private readonly axis = new T.Vector3();
  private readonly rotation = new T.Quaternion();
  private age = 0;
  private drift = 0;
  private done?: () => void;

  constructor() {
    this.root.visible = false;
    this.die.castShadow = true;
    const surface = document.createElement('canvas');
    surface.width = surface.height = 128;
    const ctx = surface.getContext('2d')!;
    const shade = ctx.createRadialGradient(64, 64, 12, 64, 64, 64);
    shade.addColorStop(0, '#fff');
    shade.addColorStop(1, 'transparent');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 128, 128);
    this.shadow.material.map = new T.CanvasTexture(surface);
    this.shadow.rotation.x = -Math.PI / 2;
    this.root.add(this.shadow, this.die);
    this.cutGlow.add(this.pointer);
  }

  start(dealer: TableSide, points: number, done: () => void, wallHead?: T.Group) {
    this.cutGlow.removeFromParent();
    wallHead?.add(this.cutGlow);
    // 远端庄家的出手轨迹会越过顶栏，先让镜头短暂向上取景。
    this.age = dealer === 2 ? -0.18 : 0;
    this.done = done;
    this.root.rotation.y = SIDE_ROTATIONS[dealer];
    this.drift = Math.sin(points * 4.1 + dealer);
    this.rest.setFromAxisAngle(up, this.drift * 0.32).multiply(faceUp(points));
    this.spin.set(1, 0.36, this.drift * 0.6).normalize();
    this.root.visible = true;
    this.tick(0, () => {});
  }

  cancel() {
    this.cutGlow.removeFromParent();
    this.done = undefined;
    this.root.visible = false;
  }

  tick(dt: number, clack: (intensity: number) => void) {
    if (!this.root.visible) return;
    const t = this.age + dt;
    hits.forEach((hit, i) => {
      if (this.age < hit && hit <= t) clack(1.25 * Math.pow(0.64, i));
    });
    this.age = t;
    if (t < 0) {
      this.die.visible = this.shadow.visible = this.cutGlow.visible = false;
      return;
    }
    this.cutGlow.visible = true;
    if (t >= end) {
      const done = this.done;
      this.cancel();
      done?.();
      return;
    }
    const flight = Math.min(1, t / hits[0]);
    const roll = Math.max(0, 1 - (t - hits[0]) / 0.54);
    const z = t < hits[0] ? 4.74 - 4.04 * flight : 0.7 * roll ** 2;
    const x = this.drift * (0.4 * (1 - flight) + 0.14 * Math.sin(flight * Math.PI));
    let lift = (1 - flight) * (0.86 + 3.85 * flight);
    for (let i = 1; i < hits.length; i++) {
      if (hits[i - 1] <= t && t < hits[i]) lift = 12.3 * (t - hits[i - 1]) * (hits[i] - t);
    }
    const angle = t < hits[0] ? 3.5 + 11.5 * (1 - flight) : 3.5 * roll ** 2;
    const rock = t > 1.1 ? 0.084 * Math.sin(42 * (t - 1.1)) * Math.exp(-16 * (t - 1.1)) : 0;
    const q = this.die.quaternion.setFromAxisAngle(this.spin, angle + rock)
      .multiply(this.rotation.setFromAxisAngle(up, 2.3 * (1 - flight))).multiply(this.rest);
    const normal = this.axis.copy(up).applyQuaternion(this.rotation.copy(q).invert());
    const support = bevel + (half - bevel) * (Math.abs(normal.x) + Math.abs(normal.y) + Math.abs(normal.z));
    const scale = 1 - smooth(t, 1.88, returnToTable);
    // 镜头拉回时短暂点亮实际即将被抓起的那一张，标记在发牌前移除。
    const glow = smooth(t, 1.98, 2.22) * (1 - smooth(t, 2.41, end));
    this.cutGlow.material.opacity = 0.66 * glow;
    this.pointer.scale.set(glow, glow, 1.5 * glow);
    this.pointer.position.z = -0.48 - 0.08 * Math.sin(15 * t);
    this.pointer.rotation.z = t * 5;
    this.die.visible = this.shadow.visible = scale > 0;
    const floor = 0.086 * smooth(flight, 0.68, 0.91);
    this.die.scale.setScalar(scale);
    this.die.position.set(x, floor + support * scale + lift, z);
    this.shadow.position.set(x, floor + 0.004, z);
    this.shadow.scale.setScalar(scale * (1 + lift * 0.6));
    this.shadow.material.opacity = 0.85 * scale / (1 + lift * 5);
  }

  /** 临时镜头只影响这一帧，回到实战视角后才放行第一批牌。 */
  camera(base: T.PerspectiveCamera) {
    const blend = smooth(this.age, 0.23, 1.12) * (1 - smooth(this.age, 1.59, returnToTable));
    const lens = this.lens.copy(base);
    if (this.root.rotation.y === Math.PI && lens.view?.enabled && this.age < 0.56) {
      const pan = smooth(this.age, -0.18, 0) * (1 - smooth(this.age, 0.08, 0.56));
      lens.view.offsetY -= lens.view.fullHeight * 0.14 * pan;
      lens.updateProjectionMatrix();
    }
    lens.position.lerp(this.target.set(0, 5.4, 2.65), blend);
    lens.quaternion.slerp(this.rotation.setFromAxisAngle(this.axis.set(1, 0, 0), -Math.atan2(5.08, 2.65)), blend);
    return lens;
  }

  dispose() {
    this.cancel();
    this.cutGlow.geometry.dispose();
    this.cutGlow.material.dispose();
    this.pointer.geometry.dispose();
    this.pointer.material.dispose();
    this.die.geometry.dispose();
    for (const mat of this.die.material) {
      mat.map?.dispose();
      mat.bumpMap?.dispose();
      mat.dispose();
    }
    this.shadow.geometry.dispose();
    this.shadow.material.map?.dispose();
    this.shadow.material.dispose();
  }
}
