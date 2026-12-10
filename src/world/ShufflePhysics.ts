import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { INTAKE_HALF_WIDTH } from './MachineDeck';
import { TILE_D, TILE_H, TILE_W } from './RoundedTileFactory';
import type { ShuffleTimeline } from './ShuffleTimeline';

export interface ShuffleTileInput {
  root: THREE.Group;
  faceDown: boolean;
}

export interface ShufflePhysicsRunner {
  /** 推进到洗牌相对时刻 t（秒） */
  step(t: number, dt: number): void;
  dispose(): void;
}

/**
 * 基于 cannon-es 的 3D 六自由度刚体碰撞洗牌求解器：
 * - 四面台面板围绕中央 [-1.22, +1.22] 敞开方口，配合升起罗盘底面限高板
 * - 模拟人手从外圈向中间分批平推，前排与后排麻将牌真实碰撞相推
 * - 牌质心越过中央罗盘方口台沿后松手，由真实重力与台沿力矩自然翻转坠入深井
 */
export function createCannonShuffleRunner(
  inputs: readonly ShuffleTileInput[],
  timing: ShuffleTimeline,
  onClack?: (pitch: number) => void,
): ShufflePhysicsRunner {
  const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, -28, 0),
  });
  world.broadphase = new CANNON.SAPBroadphase(world);
  (world.solver as CANNON.GSSolver).iterations = 6;
  world.allowSleep = false;

  // cannon-es 对四点接触盒体会成倍放大库仑摩擦并引发前缘啃地锁死，故采用零接触摩擦 + 线性阻尼模拟绒布顺滑推牌阻力
  world.defaultContactMaterial.friction = 0;
  world.defaultContactMaterial.restitution = 0.05;
  const feltMat = new CANNON.Material('felt');
  const tileMat = new CANNON.Material('tile');
  world.addContactMaterial(
    new CANNON.ContactMaterial(feltMat, tileMat, {
      friction: 0,
      restitution: 0.03,
    }),
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(tileMat, tileMat, {
      friction: 0,
      restitution: 0.06,
    }),
  );

  const GROUP_TABLE = 1;
  const GROUP_TILE = 2;

  // 1. 静态台面与中央方口：围绕中央 [-hole, +hole] ([-1.22, +1.22]) 完整敞开方口
  const hole = INTAKE_HALF_WIDTH;
  const outer = 6.2;
  const slabHalfThick = 0.95;
  const nsSpan = (outer - hole) * 0.5;
  const nsCenter = hole + nsSpan;

  const addStaticBox = (
    hx: number,
    hy: number,
    hz: number,
    x: number,
    y: number,
    z: number,
    quat?: CANNON.Quaternion,
  ) => {
    const body = new CANNON.Body({
      mass: 0,
      material: feltMat,
      shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
      position: new CANNON.Vec3(x, y, z),
      collisionFilterGroup: GROUP_TABLE,
      collisionFilterMask: GROUP_TILE,
    });
    if (quat) body.quaternion.copy(quat);
    world.addBody(body);
    return body;
  };

  // 北 / 南 / 西 / 东四块台面（顶面 y = 0，内缘 ±1.22 构成自然重力倾覆台沿）
  addStaticBox(outer, slabHalfThick, nsSpan, 0, -slabHalfThick, -nsCenter);
  addStaticBox(outer, slabHalfThick, nsSpan, 0, -slabHalfThick, nsCenter);
  addStaticBox(nsSpan, slabHalfThick, hole, -nsCenter, -slabHalfThick, 0);
  addStaticBox(nsSpan, slabHalfThick, hole, nsCenter, -slabHalfThick, 0);

  // 四周外框挡板
  const railPos = 5.72;
  addStaticBox(railPos, 1.2, 0.2, 0, 0.6, -railPos - 0.2);
  addStaticBox(railPos, 1.2, 0.2, 0, 0.6, railPos + 0.2);
  addStaticBox(0.2, 1.2, railPos, -railPos - 0.2, 0.6, 0);
  addStaticBox(0.2, 1.2, railPos, railPos + 0.2, 0.6, 0);

  // 升起罗盘底面限高板（底面 y = 0.48，防止任何叠牌蹿上罗盘顶面）
  addStaticBox(0.96, 0.06, 0.96, 0, 0.54, 0);

  // 2. 创建全部麻将牌动态刚体
  const tileShape = new CANNON.Box(
    new CANNON.Vec3(TILE_W * 0.455, TILE_H * 0.455, TILE_D * 0.455),
  );

  let minR = Infinity;
  let maxR = 0;
  for (const item of inputs) {
    const r = Math.hypot(item.root.position.x, item.root.position.z);
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
  }
  const spanR = Math.max(0.6, maxR - minR);

  let lastClackAt = 0;
  const bodies: {
    body: CANNON.Body;
    root: THREE.Group;
    swallowed: boolean;
    freeFalling: boolean;
    seed: number;
    pushDelay: number;
    laneOffset: number;
  }[] = inputs.map((item, idx) => {
    const p = item.root.position;
    const q = item.root.quaternion;
    const body = new CANNON.Body({
      mass: 1,
      material: tileMat,
      shape: tileShape,
      position: new CANNON.Vec3(p.x, Math.max(TILE_D * 0.5, p.y), p.z),
      quaternion: new CANNON.Quaternion(q.x, q.y, q.z, q.w),
      linearDamping: 0.2,
      angularDamping: 0.36,
      collisionFilterGroup: GROUP_TILE,
      collisionFilterMask: GROUP_TABLE | GROUP_TILE,
    });

    const s1 = Math.sin(idx * 12.9898 + 4.1) * 43758.5453;
    const frac = s1 - Math.floor(s1);
    const s2 = Math.sin(idx * 78.233 + 1.7) * 24634.6345;
    const frac2 = s2 - Math.floor(s2);

    const len = Math.hypot(p.x, p.z) || 1;
    const inwardX = -p.x / len;
    const inwardZ = -p.z / len;
    const isElevated = p.y > TILE_D * 0.85;

    // 起手先把立着的手牌推倒平铺在台呢上（暗手牌向外扣倒露出竹背，亮面牌向内拍倒）
    if (isElevated && len > 4.45) {
      const toppleSign = item.faceDown ? -1 : 1;
      body.angularVelocity.set(
        inwardZ * toppleSign * (9.5 + frac * 3.5),
        (frac - 0.5) * 2.4,
        -inwardX * toppleSign * (9.5 + frac * 3.5),
      );
    }

    // 自适应当前牌面内外圈距离，从 t = 0.02s 起分批向中间平推，确保 2.25s 前全部自然落入深井
    const ringOrder = THREE.MathUtils.clamp((len - minR) / spanR, 0, 1);
    const layerAdvance = isElevated && len < 4.45 ? -0.07 : 0;
    const pushDelay = Math.max(0.02, 0.02 + ringOrder * 0.34 + frac * 0.38 + layerAdvance);
    const laneOffset = (frac2 - 0.5) * 1.56;

    if (onClack && idx % 3 === 0) {
      body.addEventListener('collide', (ev: { contact: CANNON.ContactEquation }) => {
        const now = performance.now();
        if (now - lastClackAt < 58) return;
        const impact = Math.abs(ev.contact.getImpactVelocityAlongNormal());
        if (impact > 1.75) {
          lastClackAt = now;
          onClack(0.88 + (idx % 7) * 0.06);
        }
      });
    }

    world.addBody(body);
    return {
      body,
      root: item.root,
      swallowed: false,
      freeFalling: false,
      seed: frac,
      pushDelay,
      laneOffset,
    };
  });

  let simTime = 0;

  return {
    step(t: number, dt: number) {
      const clampedDt = Math.min(Math.max(dt, 1 / 240), 0.05);
      const lateSweep = THREE.MathUtils.smoothstep(t, 1.35, timing.intakeEnd - 0.42);

      for (let i = 0; i < bodies.length; i++) {
        const entry = bodies[i];
        if (entry.swallowed) continue;
        const { body, root, seed, pushDelay, laneOffset } = entry;
        const px = body.position.x;
        const py = body.position.y;
        const pz = body.position.z;

        // 整张牌完全落入中央罗盘下方深井剪裁面 (-1.15) 以下（py < -1.58）后才冻结隐藏，绝不半空突兀消失
        if (py < -1.58) {
          entry.swallowed = true;
          root.visible = false;
          body.type = CANNON.Body.STATIC;
          body.position.set(0, -6, 0);
          body.velocity.setZero();
          body.angularVelocity.setZero();
          body.updateMassProperties();
          continue;
        }

        // 一旦牌质心越过中央罗盘方口台沿，桌面支撑消失，立即切入无横向卡拱的自然重力倾覆下落
        if (!entry.freeFalling) {
          const overHole = Math.abs(px) < hole - 0.06 && Math.abs(pz) < hole - 0.06;
          if (overHole && t >= pushDelay) {
            entry.freeFalling = true;
            body.collisionFilterMask = 0;
            const rHoriz = Math.hypot(px, pz) || 1;
            const inX = -px / rHoriz;
            const inZ = -pz / rHoriz;
            body.velocity.x = inX * (1.2 + seed * 0.7);
            body.velocity.z = inZ * (1.2 + seed * 0.7);
            body.velocity.y = Math.min(body.velocity.y, -0.6);
            body.angularVelocity.x += inZ * (4.2 + seed * 2.4);
            body.angularVelocity.z -= inX * (4.2 + seed * 2.4);
          }
        }

        if (entry.freeFalling) {
          const bound = hole - 0.26;
          if (px < -bound && body.velocity.x < 0) body.velocity.x *= -0.2;
          if (px > bound && body.velocity.x > 0) body.velocity.x *= -0.2;
          if (pz < -bound && body.velocity.z < 0) body.velocity.z *= -0.2;
          if (pz > bound && body.velocity.z > 0) body.velocity.z *= -0.2;
          continue;
        }

        if (t < pushDelay) continue;

        const absX = Math.abs(px);
        const absZ = Math.abs(pz);

        // 对准该方位所属方口宽敞正面平推（避开四角死角）
        const targetX = absX >= absZ ? 0 : THREE.MathUtils.clamp(laneOffset, -0.82, 0.82);
        const targetZ = absZ > absX ? 0 : THREE.MathUtils.clamp(laneOffset, -0.82, 0.82);
        const dx = targetX - px;
        const dz = targetZ - pz;
        const dist = Math.hypot(dx, dz) || 0.001;
        const dirX = dx / dist;
        const dirZ = dz / dist;

        const targetSpeed = 4.9 + seed * 1.4 + lateSweep * 3.8;
        const curAlong = body.velocity.x * dirX + body.velocity.z * dirZ;
        if (curAlong < targetSpeed) {
          const pushAcc = Math.min(56, (targetSpeed - curAlong) * 16 + 15 + lateSweep * 28);
          body.velocity.x += dirX * pushAcc * clampedDt;
          body.velocity.z += dirZ * pushAcc * clampedDt;
        }
        if (py > 0.35 && body.velocity.y > 0) {
          body.velocity.y *= 0.2;
        }
      }

      const fixedStep = 1 / 90;
      const targetSim = simTime + clampedDt;
      let substeps = 0;
      while (simTime + fixedStep * 0.5 < targetSim && substeps < 3) {
        world.step(fixedStep);
        simTime += fixedStep;
        substeps++;
      }
      if (simTime < targetSim) simTime = targetSim;

      // 仅在中央罗盘盖板已完全闭合封死井口（plateCloseEnd = 2.90s）之后做最终清理
      const lidClosed = t >= timing.plateCloseEnd;
      for (let i = 0; i < bodies.length; i++) {
        const entry = bodies[i];
        if (entry.swallowed) continue;
        if (lidClosed) {
          entry.swallowed = true;
          entry.root.visible = false;
          continue;
        }
        const { body, root } = entry;
        root.visible = true;
        root.position.set(body.position.x, body.position.y, body.position.z);
        root.quaternion.set(
          body.quaternion.x,
          body.quaternion.y,
          body.quaternion.z,
          body.quaternion.w,
        );
        root.scale.setScalar(1);
      }
    },
    dispose() {
      while (world.bodies.length > 0) {
        world.removeBody(world.bodies[world.bodies.length - 1]);
      }
    },
  };
}
