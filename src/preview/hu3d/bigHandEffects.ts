import * as T from 'three';
import type { Card } from '@engine/types/card';
import { RoundedTileFactory, TILE_D, TILE_H, TILE_W } from '../../world/RoundedTileFactory';
import type { Hu3DMaterials } from './materials';
import {
  createCoinGroup,
  createCoiledDragonSculpture,
  createCrescentHook,
  createEndlessKnot,
  createFacetedDragonHead,
  createJadeBell,
  createJadeBi,
  createLotusSculpture,
  createRippleRings,
  createSparkleField,
  createTassel,
} from './geoHelpers';
import { createLandscapeDiorama, createPalaceComplex } from './architecturalModels';

export type BigHandCueId =
  | 'pairs'
  | 'single'
  | 'pure'
  | 'seven'
  | 'dragon'
  | 'earthDragon'
  | 'purePairs'
  | 'pureSingle'
  | 'pureSeven'
  | 'pureDragon'
  | 'pureEarth'
  | 'sky'
  | 'earth'
  | 'readyHu'
  | 'breakBell';

export interface BigHandMeta {
  title: string;
  cinematic: boolean;
  tone: 'gold' | 'jade' | 'pink' | 'ember';
  titleHeight: number;
}

export const BIG_HAND_META: Record<BigHandCueId, BigHandMeta> = {
  pairs: { title: '对对胡', cinematic: false, tone: 'gold', titleHeight: 0.48 },
  single: { title: '单吊', cinematic: false, tone: 'jade', titleHeight: 0.48 },
  pure: { title: '清一色', cinematic: false, tone: 'jade', titleHeight: 0.48 },
  seven: { title: '七对', cinematic: false, tone: 'pink', titleHeight: 0.46 },
  dragon: { title: '龙七对', cinematic: true, tone: 'gold', titleHeight: 0.72 },
  earthDragon: { title: '地龙', cinematic: true, tone: 'gold', titleHeight: 0.72 },
  purePairs: { title: '清大对', cinematic: true, tone: 'jade', titleHeight: 0.72 },
  pureSingle: { title: '清单吊', cinematic: true, tone: 'jade', titleHeight: 0.72 },
  pureSeven: { title: '清七对', cinematic: true, tone: 'jade', titleHeight: 0.72 },
  pureDragon: { title: '清龙七', cinematic: true, tone: 'jade', titleHeight: 0.72 },
  pureEarth: { title: '清地龙', cinematic: true, tone: 'jade', titleHeight: 0.72 },
  sky: { title: '天胡', cinematic: true, tone: 'gold', titleHeight: 0.74 },
  earth: { title: '地胡', cinematic: true, tone: 'jade', titleHeight: 0.74 },
  readyHu: { title: '报听胡', cinematic: false, tone: 'jade', titleHeight: 0.48 },
  breakBell: { title: '杀报胡', cinematic: false, tone: 'jade', titleHeight: 0.48 },
};

const clamp = (x: number) => T.MathUtils.clamp(x, 0, 1);
const smooth = T.MathUtils.smoothstep;
const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x), 3);

function seatAnchor(seat: number, r: number, y = 0) {
  const a = (seat * Math.PI) / 2;
  return new T.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
}

/** 构造所有 15 种精细大牌 3D 特效 */
export function createBigHandEffects(mats: Hu3DMaterials, tileFactory: RoundedTileFactory) {
  const root = new T.Group();
  const scenes: Record<BigHandCueId, T.Group> = {
    pairs: new T.Group(),
    single: new T.Group(),
    pure: new T.Group(),
    seven: new T.Group(),
    dragon: new T.Group(),
    earthDragon: new T.Group(),
    purePairs: new T.Group(),
    pureSingle: new T.Group(),
    pureSeven: new T.Group(),
    pureDragon: new T.Group(),
    pureEarth: new T.Group(),
    sky: new T.Group(),
    earth: new T.Group(),
    readyHu: new T.Group(),
    breakBell: new T.Group(),
  };
  Object.values(scenes).forEach((g) => {
    g.visible = false;
    root.add(g);
  });

  // 1 & 7: 对对胡 / 清大对
  function buildCoinsScene(jade: boolean) {
    const g = jade ? scenes.purePairs : scenes.pairs;
    const coinL = createCoinGroup(
      jade ? mats.jadeCoin : mats.bronzeCoin,
      jade ? mats.gold : mats.paleGold,
      0.46,
      0.12,
      0.062,
    );
    const coinR = createCoinGroup(
      jade ? mats.jadeCoin : mats.bronzeCoin,
      jade ? mats.gold : mats.paleGold,
      0.46,
      0.12,
      0.062,
    );
    const knot = createEndlessKnot(mats.silkCord, mats.gold, 1.08);
    knot.position.set(0, 1.5, 0.04);
    const tasselL = createTassel(mats.silkCord, mats.gold, jade ? mats.jadeCoin : undefined, 0.42);
    const tasselR = createTassel(mats.silkCord, mats.gold, jade ? mats.jadeCoin : undefined, 0.42);
    tasselL.position.set(-0.22, 0.56, 0.04);
    tasselR.position.set(0.22, 0.56, -0.02);
    const sparks = createSparkleField(mats.starTex, jade ? 0xa5ffe1 : 0xffe49e, jade ? 18 : 10, 0.14);
    g.add(coinL, coinR, knot, tasselL, tasselR, sparks.group);
    return { coinL, coinR, knot, tasselL, tasselR, sparks };
  }
  const pairsRig = buildCoinsScene(false);
  const purePairsRig = buildCoinsScene(true);

  // 2 & 8: 单吊 / 清单吊
  function buildMoonHookScene(ornate: boolean) {
    const g = ornate ? scenes.pureSingle : scenes.single;
    const { group: hook, tipLocal } = createCrescentHook(
      ornate ? mats.jadeHook : mats.whiteJade,
      ornate ? mats.gold : undefined,
      0.78,
    );
    hook.position.set(-0.12, 1.15, 0);

    const cordPivot = new T.Group();
    cordPivot.position.copy(tipLocal).add(hook.position);
    const stringMesh = new T.Mesh(
      new T.CylinderGeometry(0.01, 0.01, 0.36, 10),
      mats.gold,
    );
    stringMesh.position.y = -0.18;
    const clasp = new T.Mesh(new T.SphereGeometry(0.028, 10, 8), mats.gold);
    clasp.position.y = -0.35;
    const tileMesh = new T.Mesh(tileFactory.geometry, tileFactory.getMaterials({ suit: 'wan', rank: 7 }));
    tileMesh.castShadow = tileMesh.receiveShadow = true;
    tileMesh.scale.setScalar(1.08);
    tileMesh.position.set(0, -0.36 - TILE_H * 0.54, 0);
    cordPivot.add(stringMesh, clasp, tileMesh);

    if (ornate) {
      // 四角包金玉牌镶边
      const collar = new T.Mesh(
        new T.BoxGeometry(TILE_W * 1.16, TILE_H * 1.14, TILE_D * 0.9),
        new T.MeshStandardMaterial({
          color: 0xedd283,
          metalness: 0.88,
          roughness: 0.22,
          wireframe: true,
        }),
      );
      collar.position.copy(tileMesh.position);
      const bottomDrop = new T.Mesh(new T.OctahedronGeometry(0.055, 0), mats.jadeHook);
      bottomDrop.scale.set(0.8, 1.35, 0.45);
      bottomDrop.position.set(0, tileMesh.position.y - TILE_H * 0.62, 0);
      cordPivot.add(collar, bottomDrop);
    }

    const orbits = new T.Group();
    orbits.position.set(0, 1.12, 0);
    if (ornate) {
      for (const [rx, ry, r] of [
        [0.42, 0.24, 1.18],
        [-0.38, -0.28, 1.3],
      ]) {
        const ring = new T.Mesh(new T.TorusGeometry(r, 0.012, 10, 64), mats.gold);
        ring.rotation.set(rx, ry, 0);
        orbits.add(ring);
      }
    }
    const sparks = createSparkleField(mats.starTex, ornate ? 0xbfffe9 : 0xdff5ff, ornate ? 20 : 10, 0.14);
    g.add(hook, cordPivot, orbits, sparks.group);
    return { hook, cordPivot, tileMesh, orbits, sparks };
  }
  const singleRig = buildMoonHookScene(false);
  const pureSingleRig = buildMoonHookScene(true);

  // 3: 清一色（云纹青玉璧）
  const pureRig = (() => {
    const g = scenes.pure;
    const bi = createJadeBi(mats.jadeBi, mats.paleGold, 0.74, 0.28);
    bi.position.set(0, 1.08, 0);
    const drop = new T.Mesh(new T.OctahedronGeometry(0.115, 0), mats.jadeBi);
    drop.scale.set(0.85, 1.35, 0.45);
    drop.position.set(0, -0.86, 0);
    bi.add(drop);
    const orbit = new T.Mesh(new T.TorusGeometry(0.96, 0.009, 8, 64), mats.paleGold);
    orbit.position.set(0, 1.08, 0);
    const sparks = createSparkleField(mats.starTex, 0x9effdf, 20, 0.13);
    g.add(bi, orbit, sparks.group);
    return { bi, orbit, sparks };
  })();

  // 4 & 9: 七对 / 清七对
  function buildLotusScene(jade: boolean) {
    const g = jade ? scenes.pureSeven : scenes.seven;
    const lotus = createLotusSculpture(
      jade ? mats.petalJade : mats.petalPink,
      mats.leafGreen,
      mats.gold,
      jade,
    );
    lotus.group.position.set(0, 0.18, 0);
    let biBase: T.Group | null = null;
    if (jade) {
      const bi = createJadeBi(mats.jadeBi, mats.gold, 1.08, 0.46);
      bi.rotation.x = -Math.PI / 2;
      bi.position.y = 0.08;
      g.add(bi);
      biBase = bi;
    }
    const ripples = createRippleRings(jade ? 0x92f3cf : 0xf4b6cb, 3);
    ripples.group.position.y = 0.025;
    const pairOrbs = Array.from({ length: 14 }, (_, i) => {
      const m = new T.Mesh(
        new T.SphereGeometry(0.055, 10, 8),
        new T.MeshBasicMaterial({
          color: jade ? 0xaefce0 : i % 2 ? 0xf8c8dc : 0xfff0d4,
          transparent: true,
          opacity: 0.9,
        }),
      );
      g.add(m);
      return m;
    });
    const sparks = createSparkleField(mats.starTex, jade ? 0xfff0b5 : 0xffd5e6, jade ? 24 : 14, 0.13);
    g.add(lotus.group, ripples.group, sparks.group);
    return { lotus, biBase, ripples, pairOrbs, sparks };
  }
  const sevenRig = buildLotusScene(false);
  const pureSevenRig = buildLotusScene(true);

  // 5 & 10: 龙七对 / 清龙七（精雕龙鳞盘龙）
  function buildCoiledDragonScene(jade: boolean) {
    const g = jade ? scenes.pureDragon : scenes.dragon;
    const dragon = createCoiledDragonSculpture(
      jade ? mats.jadeDragon : mats.goldDragon,
      mats.paleGold,
      jade ? mats.pearlJade : mats.pearlPink,
    );
    dragon.group.scale.setScalar(1.24);
    const orbits = new T.Group();
    orbits.position.set(0, 1.15, 0);
    for (const [rx, ry, r] of [
      [0.52, 0.3, 1.38],
      [-0.48, -0.35, 1.54],
    ]) {
      const ring = new T.Mesh(new T.TorusGeometry(r, 0.013, 10, 64), mats.paleGold);
      ring.rotation.set(rx, ry, 0);
      orbits.add(ring);
    }
    const pairOrbs = Array.from({ length: 14 }, () => {
      const orb = new T.Mesh(
        new T.SphereGeometry(0.05, 8, 8),
        new T.MeshBasicMaterial({ color: jade ? 0xa5ffe0 : 0xffe49a, transparent: true }),
      );
      g.add(orb);
      return orb;
    });
    const sparks = createSparkleField(mats.starTex, jade ? 0xa8ffe4 : 0xffe8a8, 24, 0.16);
    g.add(dragon.group, orbits, sparks.group);
    return { dragon, orbits, pairOrbs, sparks };
  }
  const dragonRig = buildCoiledDragonScene(false);
  const pureDragonRig = buildCoiledDragonScene(true);

  // 6 & 11: 地龙 / 清地龙（精雕对称晶格龙头）
  function buildEarthDragonScene(jade: boolean) {
    const g = jade ? scenes.pureEarth : scenes.earthDragon;
    const head = createFacetedDragonHead(
      jade ? mats.jadeFacet : mats.earthCopper,
      jade ? mats.paleGold : mats.gold,
    );
    head.scale.setScalar(1.38);
    const ripples = createRippleRings(jade ? 0x8ef5d2 : 0xe3b868, 3);
    ripples.group.position.y = 0.03;
    const sparks = createSparkleField(mats.starTex, jade ? 0xb4ffe5 : 0xffdf99, 20, 0.15);
    g.add(head, ripples.group, sparks.group);
    return { head, ripples, sparks };
  }
  const earthDragonRig = buildEarthDragonScene(false);
  const pureEarthRig = buildEarthDragonScene(true);

  // 12: 天胡（精雕宫阙）
  const skyRig = createPalaceComplex(mats);
  scenes.sky.add(skyRig.group);

  // 13: 地胡（精雕千里江山青绿山水）
  const earthRig = createLandscapeDiorama(mats);
  scenes.earth.add(earthRig.group);

  // 14 & 15: 报听胡 / 杀报胡（波浪金边祥云风铃）
  const readyBell = createJadeBell(mats.jadeBell, mats.gold, { withPendant: true, fractured: false });
  const readyRipples = createRippleRings(0xf4d382, 3);
  const readySparks = createSparkleField(mats.starTex, 0xfff0b8, 4, 0.18);
  scenes.readyHu.add(readyBell.root, readyRipples.group, readySparks.group);

  const breakBell = createJadeBell(mats.jadeBell, mats.gold, { withPendant: false, fractured: true });
  const breakRipples = createRippleRings(0xf4d382, 3);
  const breakSparks = createSparkleField(mats.starTex, 0xfff0b8, 8, 0.16);
  const breakTrailPts = Array.from({ length: 12 }, () => new T.Vector3());
  const breakTrailLine = new T.Line(
    new T.BufferGeometry().setFromPoints(breakTrailPts),
    new T.LineBasicMaterial({ color: 0xf7db8e, transparent: true, opacity: 0.55 }),
  );
  scenes.breakBell.add(breakBell.root, breakRipples.group, breakSparks.group, breakTrailLine);

  function updateSparkOrbit(
    sparks: ReturnType<typeof createSparkleField>,
    t: number,
    center: T.Vector3,
    rx: number,
    ry: number,
    alpha: number,
  ) {
    sparks.sprites.forEach((sp, i) => {
      const a = i * 2.39996 + t * (i % 2 ? 0.55 : -0.45);
      const r = rx * (0.68 + (i % 4) * 0.12);
      sp.position.set(
        center.x + Math.cos(a) * r,
        center.y + Math.sin(a * 1.3) * ry * 0.5 + 0.12 * Math.sin(t * 4 + i),
        center.z + Math.sin(a) * r * 0.72,
      );
      const pulse = 0.35 + 0.65 * Math.pow(Math.sin(t * 5 + i * 1.1), 2);
      sp.material.opacity = alpha * pulse;
    });
  }

  return {
    root,
    update(id: BigHandCueId, t: number, actor: number, source: number, winningCard: Card): {
      anchor: T.Vector3;
      meta: BigHandMeta;
    } {
      (Object.keys(scenes) as BigHandCueId[]).forEach((k) => {
        scenes[k].visible = k === id;
      });
      const meta = BIG_HAND_META[id];
      const viewYaw = actor === 0 ? 0 : actor === 1 ? -0.24 : actor === 3 ? 0.24 : 0;
      const anchor = meta.cinematic ? new T.Vector3(0, 0.56, 0) : seatAnchor(actor, 2.85, 0);
      const exit = 1 - smooth(t, 0.86, 1);

      if (id === 'pairs' || id === 'purePairs') {
        const g = scenes[id];
        const rig = id === 'purePairs' ? purePairsRig : pairsRig;
        g.position.copy(anchor);
        g.rotation.y = viewYaw;
        const converge = easeOut(t / 0.32);
        const knotIn = smooth(t, 0.14, 0.4);
        const sway = Math.sin(t * 9.5) * Math.exp(-Math.max(0, t - 0.32) * 3.2) * 0.24;
        const spread = T.MathUtils.lerp(1.35, 0.34, converge);
        rig.coinL.position.set(-spread, 0.96, 0.04);
        rig.coinL.rotation.set(0, 0.22 * converge, 0.24 * converge);
        rig.coinR.position.set(spread, 0.84, -0.04);
        rig.coinR.rotation.set(0, -0.22 * converge, -0.24 * converge);
        rig.knot.scale.setScalar(1.08 * knotIn * exit);
        rig.tasselL.rotation.z = sway;
        rig.tasselR.rotation.z = -sway * 0.85;
        const heroScale = id === 'purePairs' ? 1.56 : 1.0;
        const enterScale = smooth(t, 0, 0.08);
        g.scale.setScalar(enterScale * exit * heroScale);
        updateSparkOrbit(rig.sparks, t, new T.Vector3(0, 1.0, 0), 1.05, 0.75, exit * knotIn);
      } else if (id === 'single' || id === 'pureSingle') {
        const g = scenes[id];
        const rig = id === 'pureSingle' ? pureSingleRig : singleRig;
        g.position.copy(anchor);
        g.rotation.y = viewYaw;
        g.scale.setScalar(id === 'pureSingle' ? 1.54 : 1.0);
        rig.tileMesh.material = tileFactory.getMaterials(winningCard);
        const enter = easeOut(t / 0.28);
        rig.hook.scale.setScalar(enter * exit);
        const swing = Math.sin(t * 8.5) * Math.exp(-Math.max(0, t - 0.22) * 2.8) * 0.32;
        rig.cordPivot.rotation.z = swing;
        rig.cordPivot.scale.setScalar(smooth(t, 0.12, 0.34) * exit);
        rig.orbits.rotation.y = t * 1.4;
        rig.orbits.scale.setScalar(enter * exit);
        updateSparkOrbit(rig.sparks, t, new T.Vector3(0, 1.1, 0), 1.15, 0.8, exit * enter);
      } else if (id === 'pure') {
        const g = scenes.pure;
        g.position.copy(anchor);
        g.rotation.y = viewYaw;
        const enter = easeOut(t / 0.34);
        pureRig.bi.scale.setScalar(enter * exit);
        pureRig.bi.rotation.y = Math.sin(t * 2.4) * 0.22;
        pureRig.orbit.rotation.x = Math.PI / 2 + Math.sin(t * 3) * 0.25;
        pureRig.orbit.rotation.z = t * 1.5;
        pureRig.orbit.scale.setScalar(enter * exit);
        updateSparkOrbit(pureRig.sparks, t, new T.Vector3(0, 1.08, 0), 1.0, 0.8, exit * enter);
      } else if (id === 'seven' || id === 'pureSeven') {
        const g = scenes[id];
        const rig = id === 'pureSeven' ? pureSevenRig : sevenRig;
        g.position.copy(anchor);
        g.rotation.y = viewYaw;
        g.scale.setScalar(id === 'pureSeven' ? 1.58 : 1.0);
        const gather = easeOut(t / 0.3);
        const bloom = smooth(t, 0.14, 0.52);
        const breath = t > 0.52 ? 0.92 + 0.08 * Math.cos((t - 0.52) * 6) : bloom;
        rig.lotus.setOpen(breath);
        rig.lotus.group.scale.setScalar((0.35 + 0.72 * smooth(t, 0.1, 0.34)) * exit);
        if (rig.biBase) rig.biBase.scale.setScalar(easeOut(t / 0.22) * exit);
        rig.ripples.update(t * 1.8, 0.55, 1.25, 0.42 * exit);
        rig.pairOrbs.forEach((orb, i) => {
          const pair = Math.floor(i / 2);
          const side = i % 2 ? 1 : -1;
          const a = (pair / 7) * Math.PI * 2 + side * 0.08 + gather * 1.2;
          const r = T.MathUtils.lerp(1.45, 0.12, gather);
          orb.visible = gather < 0.98;
          orb.position.set(Math.cos(a) * r, 0.3 + (1 - gather) * 0.6, Math.sin(a) * r);
          (orb.material as T.MeshBasicMaterial).opacity = (1 - gather) * exit;
        });
        updateSparkOrbit(rig.sparks, t, new T.Vector3(0, 0.65, 0), 1.15, 0.65, exit * bloom);
      } else if (id === 'dragon' || id === 'pureDragon') {
        const g = scenes[id];
        const rig = id === 'pureDragon' ? pureDragonRig : dragonRig;
        g.position.copy(anchor);
        g.rotation.y = viewYaw;
        g.scale.setScalar(1.48);
        const enter = easeOut(t / 0.32);
        rig.dragon.group.position.y = (1 - enter) * -0.95;
        rig.dragon.group.scale.setScalar(1.24 * enter * exit);
        rig.dragon.headPivot.rotation.x = 0.28 + Math.sin(t * 4.5) * 0.08;
        rig.dragon.pearlRing.rotation.z = t * 2.2;
        rig.orbits.rotation.y = t * 1.2;
        rig.orbits.scale.setScalar(enter * exit);
        const gather = easeOut(t / 0.26);
        rig.pairOrbs.forEach((orb, i) => {
          const a = (i / 14) * Math.PI * 2 + t * 2.5;
          const r = T.MathUtils.lerp(2.1, 0.3, gather);
          orb.visible = gather < 0.97;
          orb.position.set(Math.cos(a) * r, 0.5 + gather * 0.6, Math.sin(a) * r);
          (orb.material as T.MeshBasicMaterial).opacity = (1 - gather) * exit;
        });
        updateSparkOrbit(rig.sparks, t, new T.Vector3(0, 1.15, 0), 1.5, 0.95, exit * enter);
      } else if (id === 'earthDragon' || id === 'pureEarth') {
        const g = scenes[id];
        const rig = id === 'pureEarth' ? pureEarthRig : earthDragonRig;
        g.position.copy(anchor);
        g.rotation.y = viewYaw;
        g.scale.setScalar(1.48);
        const rise = easeOut(t / 0.34);
        rig.head.position.y = T.MathUtils.lerp(-1.1, 0.08, rise);
        rig.head.rotation.y = Math.sin(t * 2.4) * 0.14;
        rig.head.scale.setScalar(1.38 * exit);
        rig.ripples.update(t * 1.6, 0.75, 1.65, 0.48 * exit);
        updateSparkOrbit(rig.sparks, t, new T.Vector3(0, 1.05, 0), 1.35, 0.8, exit * rise);
      } else if (id === 'sky') {
        const g = scenes.sky;
        g.position.copy(anchor);
        g.rotation.y = 0;
        g.scale.setScalar(1.5);
        const stageIn = easeOut(t / 0.26);
        const wingIn = easeOut((t - 0.08) / 0.26);
        const mainIn = easeOut((t - 0.18) / 0.28);
        skyRig.sun.scale.setScalar(2.15 * stageIn * exit);
        skyRig.sunHalo.scale.setScalar(3.4 * stageIn * exit);
        skyRig.rays.scale.setScalar(stageIn * exit);
        skyRig.base.scale.setScalar(stageIn * exit);
        skyRig.wingL.position.y = 0.3 - (1 - wingIn) * 0.55;
        skyRig.wingR.position.y = 0.3 - (1 - wingIn) * 0.55;
        skyRig.wingL.scale.setScalar(wingIn * exit);
        skyRig.wingR.scale.setScalar(wingIn * exit);
        skyRig.mainHall.position.y = 0.3 - (1 - mainIn) * 0.7;
        skyRig.mainHall.scale.setScalar(mainIn * exit);
        skyRig.clouds.forEach((cl, i) => {
          const dir = i % 2 ? 1 : -1;
          const p = (t * 0.6 + i * 0.18) % 1;
          cl.position.set(dir * (0.75 + p * 1.35), 0.38 + (i % 3) * 0.26, 0.55 - (i % 2) * 0.35);
          cl.scale.setScalar(Math.sin(p * Math.PI) * 0.85 * exit);
        });
        updateSparkOrbit(skyRig.sparks, t, new T.Vector3(0, 1.4, 0), 1.8, 1.1, exit * stageIn);
      } else if (id === 'earth') {
        const g = scenes.earth;
        g.position.copy(anchor);
        g.rotation.y = 0;
        g.scale.setScalar(1.52);
        const farIn = easeOut(t / 0.28);
        const nearIn = easeOut((t - 0.14) / 0.28);
        earthRig.sun.scale.setScalar(1.5 * farIn * exit);
        earthRig.islandBase.scale.setScalar(farIn * exit);
        earthRig.rimRing.scale.setScalar(farIn * exit);
        earthRig.farRange.scale.set(1, farIn * exit, 1);
        earthRig.nearRange.scale.set(1, nearIn * exit, 1);
        earthRig.rivers.forEach((rv, i) => {
          rv.scale.setScalar(smooth(t, 0.2 + i * 0.05, 0.45 + i * 0.05) * exit);
        });
        const pos = earthRig.seaGeo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const bx = earthRig.seaBasePos[i * 3];
          const bz = earthRig.seaBasePos[i * 3 + 2];
          const wave = Math.sin(bx * 4.4 + t * 8) * 0.036 + Math.cos(bz * 5.2 - t * 6) * 0.028;
          pos.setY(i, wave * nearIn);
        }
        pos.needsUpdate = true;
        earthRig.seaGeo.computeVertexNormals();
        earthRig.sea.scale.setScalar(farIn * exit);
        earthRig.ripples.update(t * 2.1, 0.45, 0.72, 0.44 * exit);
        updateSparkOrbit(earthRig.sparks, t, new T.Vector3(0, 0.95, 0), 1.35, 0.75, exit * farIn);
      } else if (id === 'readyHu') {
        const g = scenes.readyHu;
        g.position.copy(anchor);
        g.rotation.y = viewYaw;
        const enter = easeOut(t / 0.22);
        readyBell.root.position.set(0, 1.05, 0);
        readyBell.root.scale.setScalar(1.06 * enter * exit);
        const swing = Math.sin(t * 14) * Math.exp(-t * 2.6) * 0.34;
        readyBell.pivot.rotation.z = swing;
        readyBell.clapper.rotation.z = -swing * 0.65;
        readyRipples.group.position.set(0, 0.72, 0);
        readyRipples.update(t * 2.4, 0.42, 0.95, 0.55 * exit);
        readySparks.sprites.forEach((sp, i) => {
          const on = smooth(t, 0.2 + i * 0.1, 0.36 + i * 0.1) * exit;
          sp.position.set((i % 2 ? 1 : -1) * (0.65 + (i > 1 ? 0.22 : 0)), 0.78 + (i > 1 ? 0.55 : -0.15), 0.18);
          sp.material.opacity = on;
        });
      } else if (id === 'breakBell') {
        const g = scenes.breakBell;
        g.position.set(0, 0, 0);
        const from = seatAnchor(source, 2.8, 1.05);
        const to = seatAnchor(actor, 2.8, 1.05);
        const fly = smooth(t, 0.26, 0.72);
        const shatterAmt = Math.sin(Math.PI * smooth(t, 0.1, 0.76));
        const pos = new T.Vector3().lerpVectors(from, to, fly);
        pos.y += Math.sin(Math.PI * fly) * 0.75;
        breakBell.root.position.copy(pos);
        breakBell.root.rotation.y = viewYaw;
        breakBell.root.scale.setScalar(1.06 * easeOut(t / 0.14) * exit);
        breakBell.pivot.rotation.z = fly >= 0.98 ? Math.sin((t - 0.72) * 18) * 0.18 * exit : 0;

        breakBell.shards.forEach((sh) => {
          sh.mesh.position.copy(sh.dir).multiplyScalar(shatterAmt * 0.95);
          sh.mesh.rotation.set(
            sh.spin.x * shatterAmt,
            sh.spin.y * shatterAmt,
            sh.spin.z * shatterAmt,
          );
        });

        const trailPos = breakTrailLine.geometry.attributes.position;
        for (let i = 0; i < 12; i++) {
          const u = i / 11;
          const p = new T.Vector3().lerpVectors(from, to, u);
          p.y += Math.sin(Math.PI * u) * 0.72;
          trailPos.setXYZ(i, p.x, p.y, p.z);
        }
        trailPos.needsUpdate = true;
        (breakTrailLine.material as T.LineBasicMaterial).opacity =
          smooth(t, 0.15, 0.35) * (1 - smooth(t, 0.7, 0.88)) * 0.75;

        breakRipples.group.position.set(to.x, 0.72, to.z);
        breakRipples.update(Math.max(0, t - 0.68) * 3.5, 0.4, 0.9, smooth(t, 0.68, 0.8) * exit * 0.6);
        updateSparkOrbit(breakSparks, t, to, 0.85, 0.6, smooth(t, 0.68, 0.82) * exit);
      }

      return { anchor, meta };
    },
    dispose() {
      root.traverse((obj) => {
        if (obj instanceof T.Mesh || obj instanceof T.Line || obj instanceof T.LineSegments) {
          obj.geometry.dispose();
        }
      });
    },
  };
}
