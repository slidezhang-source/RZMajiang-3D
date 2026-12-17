import * as T from 'three';
import type { Card } from '@engine/types/card';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { Hu3DMaterials } from './materials';
import type { RobFlight } from './robWind';
import { createUnluckyJi } from './unluckyJi';
import { createFullJi } from './fullJi';
import { createFeaturedHu } from './featuredHu';
import { CinematicStage } from './cinematicStage';
import { createWorldHands } from './worldHands';
import { titles, isWorldHand, isBigHand, type BigHandCueId } from './bigHandEffects';
import { SPECIAL_HU_META, createSpecialHuEffects, type SpecialHuCueId } from './specialHuEffects';
import { CHICKEN_META, createChickenEffects, type ChickenCueId } from './chickenEffects';

export type Hu3DCueId = BigHandCueId | SpecialHuCueId | ChickenCueId;

export const huCueIds = Object.keys({ ...titles, ...SPECIAL_HU_META, ...CHICKEN_META }) as Hu3DCueId[];

export function isHu3DCue(id: string): id is Hu3DCueId {
  return isBigHand(id) || id in SPECIAL_HU_META || id in CHICKEN_META;
}

export function createHu3DEffects(tileFactory: RoundedTileFactory, camera: T.PerspectiveCamera) {
  const group = new T.Group();
  const materials = new Hu3DMaterials();
  const featured = createFeaturedHu(camera, materials, tileFactory);
  const world = createWorldHands(camera, tileFactory);
  const stage = new CinematicStage(materials);
  const specialHus = createSpecialHuEffects(materials, tileFactory, camera);
  const chickens = createChickenEffects(materials, tileFactory);
  const unluckyJi = createUnluckyJi(materials, tileFactory, camera);
  const fullJi = createFullJi(materials, tileFactory, camera);

  group.add(world.root, featured.root, specialHus.root, chickens.root, stage.group);

  return {
    group,
    fullJi,
    unluckyJi,
    render(renderer: T.WebGLRenderer, scene: T.Scene) {
      world.render(renderer, scene, group);
    },
    get seatLit() {
      return group.visible && world.root.visible && world.spot.visible;
    },
    get stageLit() {
      return group.visible && stage.group.visible;
    },
    update(id: string, t: number, actor: number, source: number, winningCard: Card, flight?: RobFlight): number {
      const active = isHu3DCue(id);
      group.visible = active;
      if (!active) return 0;

      if (isWorldHand(id)) {
        world.root.visible = true;
        featured.root.visible = stage.group.visible = specialHus.root.visible = chickens.root.visible = false;
        return world.update(id, t, actor, winningCard);
      }
      world.root.visible = false;
      if (isBigHand(id)) {
        featured.root.visible = true;
        stage.group.visible = false;
        specialHus.root.visible = false;
        chickens.root.visible = false;
        return featured.update(id, t, actor, source, winningCard);
      }

      featured.root.visible = false;
      if (id in SPECIAL_HU_META) {
        specialHus.root.visible = true;
        chickens.root.visible = false;
        const { anchor, meta, flash } = specialHus.update(id as SpecialHuCueId, t, actor, source, winningCard, flight);
        return stage.update({
          visible: true,
          cinematic: false,
          t,
          anchor,
          flash,
          hideBeamAndAura: id === 'blossom',
          title: meta.title,
          tone: meta.tone,
          titleHeight: meta.titleHeight,
        });
      }

      specialHus.root.visible = false;
      chickens.root.visible = true;
      const { anchor, meta } = chickens.update(id as ChickenCueId, t, actor, source, winningCard);
      return stage.update({
        visible: true,
        cinematic: false,
        t,
        anchor,
        title: meta.title,
        tone: meta.tone,
        titleHeight: meta.titleHeight,
      });
    },
    dispose() {
      world.dispose();
      featured.dispose();
      specialHus.dispose();
      chickens.dispose();
      fullJi.dispose();
      unluckyJi.dispose();
      stage.dispose();
      materials.dispose();
    },
  };
}
