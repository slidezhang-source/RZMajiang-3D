import * as T from 'three';
import type { Card } from '@engine/types/card';
import { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { BURST_RADIUS, burstAge } from '../../world/KongBlast';
import { createRobWind, type RobFlight } from './robWind';
import { createKongFirework } from './kongFirework';
import type { Hu3DMaterials } from './materials';
import {
  createCurvedPetalGeometry,
  createRippleRings,
  createSparkleField,
  enableShadows,
} from './geoHelpers';

export type SpecialHuCueId = 'blossom' | 'after' | 'rob' | 'sea' | 'seaWin' | 'plain';

export interface SpecialHuMeta {
  title: string;
  tone: 'gold' | 'jade' | 'pink' | 'ember';
  titleHeight: number;
}

export const SPECIAL_HU_META: Record<SpecialHuCueId, SpecialHuMeta> = {
  blossom: { title: '杠上花', tone: 'pink', titleHeight: 0.52 },
  after: { title: '杠上炮', tone: 'ember', titleHeight: 0.52 },
  rob: { title: '抢杠胡', tone: 'jade', titleHeight: 0.52 },
  sea: { title: '海底捞月', tone: 'gold', titleHeight: 0.48 },
  seaWin: { title: '海底捞月', tone: 'gold', titleHeight: 0.48 },
  plain: { title: '素瓜豆', tone: 'jade', titleHeight: 0.48 },
};

const clamp = (x: number) => T.MathUtils.clamp(x, 0, 1);
const smooth = T.MathUtils.smoothstep;
const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x), 3);

function seatAnchor(seat: number, r: number, y = 0) {
  const a = (seat * Math.PI) / 2;
  return new T.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
}

/** 单朵 3D 花卉构造器（梅 / 兰 / 菊） */
function createBlossomMesh(
  kind: 'plum' | 'orchid' | 'chrysanthemum',
  petalMat: T.Material,
  goldMat: T.Material,
  scale = 1,
) {
  const group = new T.Group();
  const center = new T.Mesh(new T.SphereGeometry(0.045, 10, 8), goldMat);
  group.add(center);

  const pivots: { pivot: T.Group; maxRot: number }[] = [];
  if (kind === 'plum') {
    const geo = createCurvedPetalGeometry(0.16, 0.22, 0.05);
    for (let i = 0; i < 5; i++) {
      const ring = new T.Group();
      ring.rotation.y = (i / 5) * Math.PI * 2;
      const pv = new T.Group();
      pv.add(new T.Mesh(geo, petalMat));
      ring.add(pv);
      group.add(ring);
      pivots.push({ pivot: pv, maxRot: 1.1 });
    }
  } else if (kind === 'orchid') {
    const geo = createCurvedPetalGeometry(0.11, 0.28, 0.04);
    for (let i = 0; i < 5; i++) {
      const ring = new T.Group();
      ring.rotation.y = ((i - 2) * 0.88);
      const pv = new T.Group();
      pv.add(new T.Mesh(geo, petalMat));
      ring.add(pv);
      group.add(ring);
      pivots.push({ pivot: pv, maxRot: 1.02 });
    }
  } else {
    const outerGeo = createCurvedPetalGeometry(0.075, 0.3, 0.05);
    const innerGeo = createCurvedPetalGeometry(0.065, 0.21, 0.04);
    for (let i = 0; i < 14; i++) {
      const ring = new T.Group();
      ring.rotation.y = (i / 14) * Math.PI * 2;
      const pv = new T.Group();
      pv.add(new T.Mesh(outerGeo, petalMat));
      ring.add(pv);
      group.add(ring);
      pivots.push({ pivot: pv, maxRot: 1.18 });
    }
    for (let i = 0; i < 10; i++) {
      const ring = new T.Group();
      ring.rotation.y = ((i + 0.5) / 10) * Math.PI * 2;
      const pv = new T.Group();
      pv.add(new T.Mesh(innerGeo, petalMat));
      ring.add(pv);
      group.add(ring);
      pivots.push({ pivot: pv, maxRot: 0.72 });
    }
  }
  group.scale.setScalar(scale);
  enableShadows(group);
  return {
    group,
    setBloom(k: number) {
      pivots.forEach((p) => {
        p.pivot.rotation.x = T.MathUtils.lerp(0.2, p.maxRot, clamp(k));
      });
    },
  };
}

/** 构造 6 种特殊胡 / 海底 / 素瓜豆 3D 特效 */
export function createSpecialHuEffects(mats: Hu3DMaterials, tileFactory: RoundedTileFactory, camera: T.Camera) {
  const root = new T.Group();
  const scenes: Record<SpecialHuCueId, T.Group> = {
    blossom: new T.Group(),
    after: new T.Group(),
    rob: new T.Group(),
    sea: new T.Group(),
    seaWin: new T.Group(),
    plain: new T.Group(),
  };
  Object.values(scenes).forEach((g) => {
    g.visible = false;
    root.add(g);
  });

  // 16: 杠上花（四君子立体花簇 + 翠竹 + 胡牌）
  const blossomRig = (() => {
    const g = scenes.blossom;
    const tile = new T.Mesh(tileFactory.geometry, tileFactory.getMaterials({ suit: 'wan', rank: 7 }));
    tile.castShadow = tile.receiveShadow = true;
    g.add(tile);

    // 四组翠竹
    const bamboos: T.Group[] = [];
    for (const [x, z, rz] of [
      [-0.86, -0.35, 0.22],
      [-0.65, -0.58, 0.14],
      [0.86, -0.35, -0.22],
      [0.65, -0.58, -0.14],
    ]) {
      const bm = new T.Group();
      for (let seg = 0; seg < 4; seg++) {
        const stalk = new T.Mesh(new T.CylinderGeometry(0.025, 0.03, 0.24, 8), mats.leafGreen);
        stalk.position.y = 0.12 + seg * 0.25;
        const node = new T.Mesh(new T.TorusGeometry(0.032, 0.008, 6, 12), mats.paleGold);
        node.rotation.x = Math.PI / 2;
        node.position.y = 0.24 + seg * 0.25;
        const leaf = new T.Mesh(createCurvedPetalGeometry(0.07, 0.24, 0.03), mats.leafGreen);
        leaf.position.set(0, 0.22 + seg * 0.25, 0);
        leaf.rotation.set(0.95, seg % 2 ? 1.2 : -1.2, 0);
        bm.add(stalk, node, leaf);
      }
      bm.position.set(x, 0, z);
      bm.rotation.z = rz;
      g.add(bm);
      bamboos.push(bm);
    }

    const specs: Array<{
      kind: 'plum' | 'orchid' | 'chrysanthemum';
      mat: T.Material;
      pos: [number, number, number];
      scale: number;
      delay: number;
    }> = [
      { kind: 'plum', mat: mats.petalPink, pos: [-0.62, 0.72, -0.18], scale: 0.9, delay: 0.06 },
      { kind: 'orchid', mat: mats.petalViolet, pos: [-0.15, 0.92, -0.28], scale: 0.92, delay: 0.1 },
      { kind: 'chrysanthemum', mat: mats.petalIvory, pos: [0.48, 0.82, -0.22], scale: 0.88, delay: 0.14 },
      { kind: 'orchid', mat: mats.petalIvory, pos: [-0.82, 0.42, 0.06], scale: 0.85, delay: 0.16 },
      { kind: 'chrysanthemum', mat: mats.petalGold, pos: [-0.36, 0.56, -0.08], scale: 1.02, delay: 0.18 },
      { kind: 'plum', mat: mats.petalEmber, pos: [0.24, 0.62, -0.1], scale: 0.95, delay: 0.22 },
      { kind: 'orchid', mat: mats.petalPink, pos: [0.76, 0.46, 0.08], scale: 0.9, delay: 0.24 },
      { kind: 'plum', mat: mats.petalIvory, pos: [-0.52, 0.26, 0.22], scale: 0.84, delay: 0.26 },
      { kind: 'chrysanthemum', mat: mats.petalEmber, pos: [0.54, 0.28, 0.2], scale: 0.9, delay: 0.28 },
    ];
    const flowers = specs.map((s) => {
      const f = createBlossomMesh(s.kind, s.mat, mats.gold, s.scale);
      f.group.position.set(...s.pos);
      f.group.rotation.x = 0.55;
      g.add(f.group);
      return { f, ...s };
    });
    const sparks = createSparkleField(mats.starTex, 0xffe8b2, 14, 0.12);
    g.add(sparks.group);
    return { tile, bamboos, flowers, sparks };
  })();

  // 杠上炮：胡牌张飞向赢家，火菊、符牌和礼花留在放炮者面前。
  const afterRig = (() => {
    const g = scenes.after;
    const tile = new T.Mesh(tileFactory.geometry, tileFactory.getMaterials(null));
    tile.castShadow = tile.receiveShadow = true;
    const firework = createKongFirework(mats);
    const sourceGroup = new T.Group();
    const chry = createBlossomMesh('chrysanthemum', mats.petalEmber, mats.gold, 1.72);
    chry.group.position.set(0, 0.84, 0);
    chry.group.rotation.x = 0.62;
    sourceGroup.add(chry.group);

    // 两侧朱漆嵌金符牌（含古篆「炮」纹贴图与金穗吊环）
    const plaques = [-1, 1].map((s) => {
      const pq = new T.Group();
      const body = new T.Mesh(
        new T.BoxGeometry(0.18, 0.46, 0.048),
        [mats.lacquerRed, mats.lacquerRed, mats.lacquerRed, mats.lacquerRed, mats.talisman, mats.talisman],
      );
      const topBar = new T.Mesh(new T.BoxGeometry(0.2, 0.042, 0.058), mats.gold);
      topBar.position.y = 0.18;
      const botBar = topBar.clone();
      botBar.position.y = -0.18;
      const topRing = new T.Mesh(new T.TorusGeometry(0.036, 0.008, 6, 16), mats.gold);
      topRing.position.y = 0.24;
      pq.add(body, topBar, botBar, topRing);
      pq.position.set(s * 0.54, 0.48, 0.08);
      pq.rotation.z = s * -0.32;
      sourceGroup.add(pq);
      return pq;
    });
    g.add(tile, sourceGroup, firework.group);
    return { tile, sourceGroup, chry, plaques, firework };
  })();

  const robRig = createRobWind(scenes.rob, mats, tileFactory, camera);

  // 19: 海底自摸 / 海底点炮（金月升海 + 水面月影 + 碎月银波）
  function buildMoonScene(withSource: boolean) {
    const g = withSource ? scenes.seaWin : scenes.sea;
    const winGroup = new T.Group();
    const moon = new T.Mesh(
      new T.SphereGeometry(0.48, 36, 28),
      mats.moonSurface,
    );
    const moonHalo = new T.Sprite(
      new T.SpriteMaterial({
        map: mats.glowTex,
        color: 0xffe4a0,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      }),
    );
    moonHalo.scale.set(1.55, 1.55, 1);
    const reflection = new T.Mesh(
      new T.PlaneGeometry(0.84, 1.12),
      new T.MeshBasicMaterial({
        map: mats.glowTex,
        color: 0xffdf99,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    reflection.rotation.x = -Math.PI / 2;
    reflection.position.set(0, 0.03, 0.35);
    const ripples = createRippleRings(0x9be7dc, 3);
    ripples.group.position.y = 0.025;
    const tile = new T.Mesh(tileFactory.geometry, tileFactory.getMaterials({ suit: 'wan', rank: 7 }));
    tile.castShadow = tile.receiveShadow = true;
    winGroup.add(moon, moonHalo, reflection, ripples.group, tile);
    g.add(winGroup);

    let sourceRipples: ReturnType<typeof createRippleRings> | null = null;
    let silverWake: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial> | null = null;
    if (withSource) {
      sourceRipples = createRippleRings(0xcfe8ff, 3);
      sourceRipples.group.position.y = 0.03;
      silverWake = new T.Mesh(
        new T.PlaneGeometry(0.45, 1.0),
        new T.MeshBasicMaterial({
          map: mats.glowTex,
          color: 0xcbe8ff,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      silverWake.rotation.x = -Math.PI / 2;
      g.add(sourceRipples.group, silverWake);
    }
    return { winGroup, moon, moonHalo, reflection, ripples, tile, sourceRipples, silverWake };
  }
  const seaRig = buildMoonScene(false);
  const seaWinRig = buildMoonScene(true);

  // 20: 素瓜豆（轻旋升牌 + 玉弧金线 + 朱红「素」字方印）
  const plainRig = (() => {
    const g = scenes.plain;
    const tile = new T.Mesh(tileFactory.geometry, tileFactory.getMaterials({ suit: 'wan', rank: 7 }));
    tile.castShadow = tile.receiveShadow = true;

    const jadeArc = new T.Mesh(
      new T.TorusGeometry(0.68, 0.028, 12, 56, Math.PI * 1.45),
      mats.jadeBi,
    );
    jadeArc.position.set(0, 0.64, -0.08);
    jadeArc.rotation.z = 0.55;

    const goldArc1 = new T.Mesh(
      new T.TorusGeometry(0.78, 0.011, 8, 48, Math.PI * 1.1),
      mats.gold,
    );
    goldArc1.position.set(0, 0.64, -0.05);
    goldArc1.rotation.z = -1.2;

    const goldArc2 = new T.Mesh(
      new T.TorusGeometry(0.86, 0.008, 8, 48, Math.PI * 0.9),
      mats.paleGold,
    );
    goldArc2.position.set(0, 0.64, -0.04);
    goldArc2.rotation.z = 2.0;

    // 朱红立体「素」字方印
    const seal = new T.Mesh(
      new T.BoxGeometry(0.28, 0.28, 0.075),
      [
        mats.lacquerRed,
        mats.lacquerRed,
        mats.lacquerRed,
        mats.lacquerRed,
        mats.sealSu,
        mats.lacquerRed,
      ],
    );
    seal.castShadow = true;
    seal.position.set(0.42, 1.02, 0.14);

    const sparks = createSparkleField(mats.starTex, 0xa8ffe4, 8, 0.12);
    g.add(tile, jadeArc, goldArc1, goldArc2, seal, sparks.group);
    return { tile, jadeArc, goldArc1, goldArc2, seal, sparks };
  })();

  return {
    root,
    update(id: SpecialHuCueId, t: number, actor: number, source: number, winningCard: Card, flight?: RobFlight): {
      anchor: T.Vector3;
      meta: SpecialHuMeta;
      flash?: { position: T.Vector3; intensity: number };
    } {
      (Object.keys(scenes) as SpecialHuCueId[]).forEach((k) => {
        scenes[k].visible = k === id;
      });
      const meta = SPECIAL_HU_META[id];
      const yaw = (actor * Math.PI) / 2;
      const viewYaw = actor === 0 ? 0 : actor === 1 ? -0.24 : actor === 3 ? 0.24 : 0;
      const anchor = seatAnchor(actor, 2.85, 0);
      const exit = 1 - smooth(t, 0.86, 1);

      if (id === 'blossom') {
        const g = scenes.blossom;
        g.position.copy(anchor);
        g.rotation.y = viewYaw;
        g.scale.setScalar(1.62);
        const enter = easeOut(t / 0.25);
        blossomRig.tile.material = tileFactory.getMaterials(winningCard);
        blossomRig.tile.position.set(0, 0.48 + enter * 0.25, 0.24);
        blossomRig.tile.rotation.set(-0.32, 0, 0);
        blossomRig.tile.scale.setScalar(enter * exit);
        blossomRig.bamboos.forEach((b, i) => {
          const k = easeOut((t - i * 0.05) / 0.28);
          b.scale.set(1, k * exit, 1);
        });
        blossomRig.flowers.forEach((item) => {
          const k = smooth(t, item.delay, item.delay + 0.36);
          item.f.setBloom(k);
          item.f.group.scale.setScalar(item.scale * k * exit);
        });
        blossomRig.sparks.sprites.forEach((sp, i) => {
          sp.position.set(Math.cos(i * 2.3 + t) * 0.9, 0.4 + (i % 4) * 0.22, Math.sin(i * 1.9) * 0.45);
          sp.material.opacity = smooth(t, 0.2, 0.45) * exit * 0.75;
        });
      } else if (id === 'after') {
        const from = seatAnchor(source, BURST_RADIUS);
        const age = burstAge(t);
        const { tile, sourceGroup, chry, plaques, firework } = afterRig;
        const fly = smooth(age, -0.06, 0.49);
        tile.material = tileFactory.getMaterials(winningCard);
        tile.position.lerpVectors(from, anchor, fly);
        tile.position.y = 0.46 + 0.66 * fly + Math.sin(Math.PI * fly) * 1.06;
        tile.position.z += 0.1 * fly;
        tile.rotation.set(-1.24 + fly * 0.98, viewYaw * fly, 0.1 * Math.sin(fly * Math.PI));
        tile.scale.setScalar(smooth(t, 0, 0.1) * (1 + 0.52 * fly) * exit);

        const bloom = easeOut(age / 0.34);
        sourceGroup.position.copy(from);
        sourceGroup.rotation.y = source === 1 ? -0.24 : source === 3 ? 0.24 : 0;
        sourceGroup.scale.setScalar(1.52);
        chry.setBloom(bloom);
        chry.group.scale.setScalar(1.66 * bloom * exit);
        chry.group.rotation.y = age * 0.57;
        const swing = Math.sin(age * 19) * Math.exp(-Math.max(0, age) * 4) * 0.36 * bloom;
        plaques.forEach((pq, i) => {
          pq.scale.setScalar(smooth(age, -0.25, -0.06) * exit);
          pq.rotation.z = (i === 0 ? 1 : -1) * (0.32 + swing);
        });
        firework.group.position.copy(from);
        firework.group.position.y = 1.28;
        firework.update(age);
        return {
          anchor,
          meta,
          flash: {
            position: firework.group.position,
            intensity: smooth(age, -0.07, 0) * Math.exp(-Math.max(0, age) * 7) * 8,
          },
        };
      } else if (id === 'rob') {
        return { anchor, meta, flash: robRig.update(t, actor, source, winningCard, anchor, flight) };
      } else if (id === 'sea' || id === 'seaWin') {
        const g = scenes[id];
        const rig = id === 'seaWin' ? seaWinRig : seaRig;
        g.position.set(0, 0, 0);
        const from = seatAnchor(source, 2.95, 0);
        const riseStart = id === 'seaWin' ? 0.32 : 0.08;
        const moonRise = easeOut((t - riseStart) / 0.42);

        rig.winGroup.position.copy(anchor);
        rig.winGroup.rotation.y = viewYaw;
        rig.moon.position.set(0, T.MathUtils.lerp(-0.22, 0.76, moonRise), -0.18);
        rig.moon.scale.setScalar(moonRise * exit);
        rig.moonHalo.position.copy(rig.moon.position);
        rig.moonHalo.scale.setScalar(1.55 * moonRise * exit);
        rig.moonHalo.material.opacity = 0.56 * moonRise * exit;
        rig.reflection.material.opacity = 0.26 * moonRise * exit;
        rig.ripples.update(t * 2.0, 0.45, 1.3, 0.28 * moonRise * exit);

        rig.tile.material = tileFactory.getMaterials(winningCard);
        rig.tile.position.set(0.24, 0.42 + moonRise * 0.16, 0.28);
        rig.tile.rotation.set(-0.34, -0.14, 0);
        rig.tile.scale.setScalar(moonRise * exit);

        if (rig.sourceRipples && rig.silverWake) {
          rig.sourceRipples.group.position.copy(from).setY(0.03);
          rig.sourceRipples.update(t * 2.0, 0.4, 1.1, (1 - smooth(t, 0.25, 0.55)) * 0.32);
          const wakeU = smooth(t, 0.14, 0.52);
          const wakePos = new T.Vector3().lerpVectors(from, anchor, wakeU);
          wakePos.y = 0.04;
          rig.silverWake.position.copy(wakePos);
          rig.silverWake.lookAt(anchor.x, 0.04, anchor.z);
          rig.silverWake.rotateX(-Math.PI / 2);
          rig.silverWake.material.opacity = Math.sin(wakeU * Math.PI) * 0.36;
        }
      } else if (id === 'plain') {
        const g = scenes.plain;
        g.position.copy(anchor);
        g.rotation.y = viewYaw;
        const enter = easeOut(t / 0.32);
        plainRig.tile.material = tileFactory.getMaterials(winningCard);
        plainRig.tile.position.set(0, 0.34 + enter * 0.3, 0.05);
        plainRig.tile.rotation.set(-0.32, (1 - enter) * Math.PI * 1.5, 0);
        plainRig.tile.scale.setScalar(enter * exit);

        const arcIn = smooth(t, 0.16, 0.54);
        plainRig.jadeArc.scale.setScalar(arcIn * exit);
        plainRig.jadeArc.rotation.z = 0.55 + t * 0.5;
        plainRig.goldArc1.scale.setScalar(smooth(t, 0.22, 0.6) * exit);
        plainRig.goldArc1.rotation.z = -1.2 - t * 0.7;
        plainRig.goldArc2.scale.setScalar(smooth(t, 0.28, 0.65) * exit);
        plainRig.goldArc2.rotation.z = 2.0 + t * 0.6;

        // 素字朱红方印凌空盖下
        const stamp = easeOut((t - 0.42) / 0.22);
        plainRig.seal.visible = stamp > 0.01;
        plainRig.seal.position.set(0.4, 0.96, 0.16 + (1 - stamp) * 0.5);
        plainRig.seal.scale.setScalar((1.35 - 0.35 * stamp) * exit);
        plainRig.sparks.sprites.forEach((sp, i) => {
          sp.position.set(Math.cos(i * 2.4 + t) * 0.75, 0.45 + (i % 3) * 0.25, Math.sin(i * 2.4) * 0.35);
          sp.material.opacity = arcIn * exit * 0.7;
        });
      }

      return { anchor, meta };
    },
    dispose() {
      afterRig.firework.dispose();
      robRig.dispose();
      root.traverse((obj) => {
        if (obj instanceof T.Mesh) obj.geometry.dispose();
      });
    },
  };
}
