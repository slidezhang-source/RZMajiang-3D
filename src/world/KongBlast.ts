import * as C from 'cannon-es';
import * as T from 'three';
import { TILE_W, TILE_H, TILE_D } from './RoundedTileFactory';

// 杠上炮与抢杠胡共用 0.7s 重音，礼花、刀光与牌阵以此为起点。
export const KONG_DUEL_SECONDS = 1.9;
export const BURST_RADIUS = 3.05;
export const burstAge = (t: number) => t * KONG_DUEL_SECONDS - 0.7;
const STEP = 1 / 120;
const REST = 1.08;

export const blastPresets = {
  original: { name: '原版', count: 0, lift: 1, spread: 1, angle: 0.23 },
  A: { name: '轻掀', count: 2, lift: 1.38, spread: 1.35, angle: 0.32 },
  B: { name: '震倒', count: 3, lift: 1.83, spread: 1.9, angle: 0.46 },
  C: { name: '炸散', count: 5, lift: 2.4, spread: 2.55, angle: 0.62 },
};
export type BlastLevel = keyof typeof blastPresets;
export const DEFAULT_BLAST: BlastLevel = 'C';
export const MATCH_BLAST_POWER = 2;
export const MATCH_WIND_POWER = 2;

type Impact =
  | { kind: 'blast'; level: BlastLevel; power: number }
  | { kind: 'wind'; winnerYaw: number; power: number };

type BlastPreset = (typeof blastPresets)[BlastLevel];

export interface BlastTile {
  root: T.Object3D;
  top: boolean;
  hand?: 'visible' | 'hidden';
  wall?: 'lower' | 'upper';
  current?: () => boolean;
}

function simulate(tiles: BlastTile[], yaw: number, preset: BlastPreset, impact: Impact) {
  const world = new C.World({ gravity: new C.Vec3(0, -21, 0) });
  world.defaultContactMaterial.restitution = 0.21;
  world.defaultContactMaterial.friction = 0.46;
  const floor = new C.Body({ mass: 0, shape: new C.Plane() });
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(floor);

  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  // 抛高与初速度的平方成正比。保留牌墙倒塌所需的最低横向推力。
  const speed = Math.sqrt(impact.power);
  const wind =
    impact.kind === 'wind'
      ? new T.Vector3(
          Math.sin(impact.winnerYaw) - sin,
          0,
          Math.cos(impact.winnerYaw) - cos,
        ).normalize()
      : undefined;
  const wallGroup = 2;
  if (wind) {
    // 阻挡中控台及邻家牌阵，风吹起来的牌可以互相碰撞、堆叠，不能穿过桌沿。
    const barrier = (x: number, z: number, width: number, depth: number) => {
      const height = 3;
      const body = new C.Body({
        mass: 0,
        shape: new C.Box(new C.Vec3(width / 2, height / 2, depth / 2)),
      });
      body.position.set(x * cos + z * sin, height / 2, z * cos - x * sin);
      body.quaternion.setFromEuler(0, yaw, 0);
      world.addBody(body);
    };
    barrier(0, 0, 3.1, 2.6);
    for (const sign of [-1, 1]) {
      barrier(sign * 4.84, 3, 0.48, 8);
      barrier(sign * 4.1, 1.55, 1.1, 3.95);
      barrier(sign * 2.55, 0, 2.02, 3.0);
    }
    barrier(0, 5.88, 12, 0.4);
  } else if (tiles.some((tile) => tile.wall)) {
    // 用静态碰撞面约束残墙的散落范围，旁家牌墙与手牌无需加入模拟。
    const rail = (x: number, z: number, angle: number) => {
      const plane = new C.Body({
        mass: 0,
        shape: new C.Plane(),
        collisionFilterMask: wallGroup,
      });
      plane.position.set(x * cos + z * sin, 0, z * cos - x * sin);
      plane.quaternion.setFromEuler(0, yaw + angle, 0);
      world.addBody(plane);
    };
    rail(-3.55, 0, Math.PI / 2);
    rail(3.55, 0, -Math.PI / 2);
    rail(0, 4.64, Math.PI);
    rail(0, 2.64, 0);
  }

  const cx = sin * BURST_RADIUS;
  const cz = cos * BURST_RADIUS;
  const distance = ({ root: { position: p } }: BlastTile) => Math.hypot(p.x - cx, p.z - cz);
  const nearest = new Set(
    wind
      ? []
      : tiles
          .filter((tile) => tile.hand)
          .sort((a, b) => distance(a) - distance(b))
          .slice(0, preset.count),
  );
  const pieces = tiles.map((tile) => {
    const { root, top, current, hand, wall } = tile;
    const p = root.position;
    const dx = p.x - cx;
    const dz = p.z - cz;
    const d = Math.hypot(dx, dz);
    // 由牌位生成稳定差异，拖动预览进度时仍重现同一次爆炸。
    const phase = p.x * 31 + p.z * 17 + p.y * 9;
    const scale = root.scale.x * 0.495;
    const body = new C.Body({
      mass: 1,
      collisionFilterGroup: wall ? wallGroup : 1,
      shape: new C.Box(new C.Vec3(TILE_W * scale, TILE_H * scale, TILE_D * scale)),
      linearDamping: 0.72,
      angularDamping: 0.94,
    });
    body.position.set(p.x, p.y, p.z);
    const q = root.quaternion;
    body.quaternion.set(q.x, q.y, q.z, q.w);
    const piece = { root, wall, current, body, pos: new T.Vector3(), quat: new T.Quaternion() };
    if (wind) {
      // 风前沿依次扫过各牌位。较轻的上层牌先被掀起，底层牌顺势滑动。
      const high = top || wall === 'upper';
      const reach = dx * wind.x + dz * wind.z;
      const delay = T.MathUtils.clamp(0.095 + reach * 0.034 + 0.009 * Math.cos(phase), 0, 0.2);
      const push = speed * (high ? 4.65 : hand ? 3.9 : 3.05) * (1 + 0.23 * Math.sin(phase));
      const eddy = speed * 0.83 * Math.cos(phase * 1.7);
      const lift = (high ? 4.3 : hand ? 3.45 : wall ? 2.05 : 2.6) + 0.88 * Math.sin(phase * 2);
      const impulse = new C.Vec3(
        wind.x * push - wind.z * eddy,
        speed * lift,
        wind.z * push + wind.x * eddy,
      );
      const roll = speed * (hand ? 4.9 : high ? 2.1 : 1.4) * (1 + 0.44 * Math.cos(phase));
      const spin = new C.Vec3(wind.z * roll, eddy * 4, -wind.x * roll);
      return { ...piece, impulse, spin, delay, flight: 0, landing: undefined };
    }
    const strength = (1 - Math.min(d * 0.082, 0.36)) * (1 + Math.sin(phase) * 0.09);
    const center = nearest.has(tile);
    const lift = center ? preset.lift : 1 + (preset.lift - 1) * 0.69;
    const impulse = new C.Vec3(dx * 0.23, 2.74 * strength * lift + (top ? 0.43 : 0), dz * 0.23);
    const lateral = dx * cos - dz * sin;
    if (wall) {
      // 下层退让，上层失去支撑后越过下层边缘。爆心处最强，两端稍迟。
      const upper = wall === 'upper';
      const falloff = 1 - 0.055 * Math.abs(lateral);
      // 墙角横向余量很小，改向桌内卸力，避免两层一起挤到边界后仍叠成一墩。
      const corner = T.MathUtils.smoothstep(Math.abs(lateral), 0.85, 1.8);
      const along =
        ((upper ? 1.34 : 1.02) * Math.tanh(lateral * 1.5) + 0.54 * Math.sin(phase)) * (1 - corner);
      const across = upper
        ? 0.87 + 0.36 * Math.sin(phase) + 0.35 * corner
        : -3.88 - corner * 1.52 + 0.45 * Math.cos(phase);
      impulse.set(
        along * cos + across * sin,
        (upper ? 4.66 : 2.86) * falloff + 0.42 * Math.cos(phase),
        across * cos - along * sin,
      );
    } else if (preset.count) {
      const push = Math.tanh(lateral) * (preset.spread - 1) * 0.63;
      impulse.x += cos * push;
      impulse.z -= sin * push;
    }
    const pushScale = wall ? Math.max(0.9, speed) : speed;
    impulse.x *= pushScale;
    impulse.z *= pushScale;
    impulse.y *= speed;
    const delay = wall ? 0.012 + Math.abs(lateral) * 0.032 : Math.min(d * 0.026, 0.125);
    const flight = Math.min((impulse.y * 2) / 21, REST - delay - (center ? 0.13 : 0.32));
    const spin = new C.Vec3(
      impulse.z * 1.45 + Math.sin(phase) * 0.46,
      Math.sin(phase * 2) * 0.68,
      -impulse.x * 0.86 + Math.cos(phase) * 0.52,
    );
    let landing: T.Quaternion | undefined;
    if (wall) {
      const roll = (wall === 'upper' ? 0.92 : -1.15) + 0.78 * Math.cos(phase);
      spin.set(cos * roll, Math.sin(phase) * (3.25 - 0.81 * Math.abs(lateral)), -sin * roll);
    } else if (center) {
      // 自家亮面倒下，对手扣倒。俯视或报听时本来已平放的牌只掀边，保留朝向。
      const flat = Math.abs(new T.Vector3(0, 0, 1).applyQuaternion(q).y) > 0.8;
      const sign = hand === 'visible' ? -1 : 1;
      landing = flat
        ? q.clone()
        : new T.Quaternion().setFromEuler(new T.Euler((sign * Math.PI) / 2, yaw, 0, 'YXZ'));
      const turn = flat ? -sign * preset.angle * 1.8 : sign * q.angleTo(landing);
      // Cannon 按 (1 - angularDamping)^t 衰减角速度，反算飞行期间所需的初始角速度。
      const damping = -Math.log(1 - body.angularDamping);
      const roll = (turn * damping) / (1 - Math.exp(-damping * flight));
      spin.set(Math.cos(yaw) * roll, Math.sin(phase) * 0.45, -Math.sin(yaw) * roll);
      landing.premultiply(
        new T.Quaternion().setFromAxisAngle(
          new T.Vector3(0, 1, 0),
          Math.sin(phase) * preset.angle * 0.18,
        ),
      );
    }
    return { ...piece, impulse, spin, flight, landing, delay };
  });

  let steps = 0;
  return {
    pieces,
    advance(age: number) {
      while (steps < Math.floor(age / STEP)) {
        for (const { body, delay, spin, impulse } of pieces) {
          if (body.world || steps * STEP < delay) continue;
          world.addBody(body);
          body.applyImpulse(impulse);
          body.angularVelocity.copy(spin);
        }
        world.step(STEP);
        steps++;
      }
    },
  };
}

/** 独立刚体世界只接收源家牌。渲染结束立即归还原位姿，避免影响移牌插值、拾取和结算。 */
export class KongBlast {
  /** 飞行中的胡牌张由特效绘制，暂时遮住手牌区的同一张。 */
  coveredTile?: T.Object3D;
  private sim?: ReturnType<typeof simulate>;
  private age = -1;
  private readonly restRotation = new T.Quaternion();
  private readonly preset: BlastPreset;
  constructor(
    private readonly yaw: number,
    private readonly targets: () => BlastTile[],
    private readonly impact: Impact = {
      kind: 'blast',
      level: DEFAULT_BLAST,
      power: MATCH_BLAST_POWER,
    },
  ) {
    const { power } = impact;
    const level = impact.kind === 'blast' ? impact.level : DEFAULT_BLAST;
    const preset = blastPresets[level];
    this.preset = { ...preset, angle: preset.angle * Math.sqrt(power) };
  }

  update(t: number) {
    const age = Math.min(REST, burstAge(t));
    if (age < this.age) this.sim = undefined;
    this.age = age;
    if (age < 0) return;
    this.sim ??= simulate(this.targets(), this.yaw, this.preset, this.impact);
    this.sim.advance(age);
  }

  /** 停在落地的姿态，尚未发生爆炸就取消时不再保留。 */
  finish() {
    this.coveredTile = undefined;
    if (!this.sim) return undefined;
    this.update(1);
    return this;
  }

  draw(render: () => void) {
    const covered = this.coveredTile;
    if (!covered?.visible) return this.drawPieces(render);
    covered.visible = false;
    try {
      this.drawPieces(render);
    } finally {
      covered.visible = true;
    }
  }

  private drawPieces(render: () => void) {
    if (!this.sim) return render();
    const { pieces } = this.sim;
    const { angle: tilt, spread, lift } = this.preset;
    const sin = Math.sin(this.yaw),
      cos = Math.cos(this.yaw);
    for (const { root, wall, current, body, pos, quat, landing, delay, flight } of pieces) {
      pos.copy(root.position);
      quat.copy(root.quaternion);
      if (!body.world || (current && !current())) continue;
      const p = body.position;
      const q = body.quaternion;
      // 牌墙与风吹散的牌保留真实落点，可以翻倒、叠落或倚在邻牌上。
      if (wall || this.impact.kind === 'wind') {
        root.position.set(p.x, p.y, p.z);
        root.quaternion.set(q.x, q.y, q.z, q.w);
        continue;
      }
      // 限制个别叠牌碰撞产生的突跳，保留桌面接触时的回弹。
      const drift = Math.hypot(p.x - pos.x, p.z - pos.z);
      const k = Math.min(1, (0.135 * spread * this.impact.power) / Math.max(0.001, drift));
      root.position.set(
        pos.x + (p.x - pos.x) * k,
        pos.y + T.MathUtils.clamp(p.y - pos.y, 0, 0.25 * lift * lift * this.impact.power),
        pos.z + (p.z - pos.z) * k,
      );
      // 预留横倒后的半张牌宽，限制向外沿的位移，朝桌内和左右仍可自由散开。
      const edge = Math.max(0, root.position.x * sin + root.position.z * cos - 5.36);
      root.position.x -= edge * sin;
      root.position.z -= edge * cos;
      root.quaternion.set(q.x, q.y, q.z, q.w);
      if (landing) {
        const settle = T.MathUtils.smoothstep(this.age - delay, flight * 0.8, flight + 0.13);
        root.quaternion.slerp(landing, settle);
        // 用旋转后的牌体下沿落地，避免翻倒途中陷入桌面。
        const { x, y, z, w } = root.quaternion;
        const half =
          root.scale.x *
          0.5 *
          (TILE_W * Math.abs(2 * (x * y + z * w)) +
            TILE_H * Math.abs(1 - 2 * (x * x + z * z)) +
            TILE_D * Math.abs(2 * (y * z - x * w)));
        const height = T.MathUtils.lerp(p.y, (TILE_D * root.scale.x) / 2, settle);
        root.position.y = Math.max(half, height);
      } else {
        const angle = root.quaternion.angleTo(quat);
        root.quaternion.slerp(quat, 1 - Math.min(1, tilt / Math.max(0.001, angle)));
        // 非中心牌保留散开的距离和桌面内偏转，消除落定后的悬空或斜插。
        const rest = T.MathUtils.smoothstep(this.age - delay, flight + 0.08, flight + 0.32);
        if (rest > 0) {
          const twist =
            Math.atan2(
              q.y * quat.w - q.w * quat.y + q.x * quat.z - q.z * quat.x,
              q.x * quat.x + q.y * quat.y + q.z * quat.z + q.w * quat.w,
            ) * 2;
          this.restRotation
            .setFromAxisAngle(
              T.Object3D.DEFAULT_UP,
              T.MathUtils.clamp(twist, -tilt * 0.4, tilt * 0.4),
            )
            .multiply(quat);
          root.quaternion.slerp(this.restRotation, rest);
          root.position.y = T.MathUtils.lerp(root.position.y, pos.y, rest);
        }
      }
    }
    try {
      render();
    } finally {
      for (const { root, pos, quat } of pieces) {
        root.position.copy(pos);
        root.quaternion.copy(quat);
        root.updateMatrixWorld(true);
      }
    }
  }
}
