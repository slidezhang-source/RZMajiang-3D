import * as T from 'three';
import type { Card } from '@engine/types/card';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { Hu3DMaterials } from './materials';
import { CinematicStage } from './cinematicStage';
import {
  BIG_HAND_META,
  createBigHandEffects,
  type BigHandCueId,
} from './bigHandEffects';
import {
  SPECIAL_HU_META,
  createSpecialHuEffects,
  type SpecialHuCueId,
} from './specialHuEffects';
import {
  CHICKEN_META,
  createChickenEffects,
  type ChickenCueId,
} from './chickenEffects';

export type Hu3DCueId = BigHandCueId | SpecialHuCueId | ChickenCueId;

export function isHu3DCue(id: string): id is Hu3DCueId {
  return id in BIG_HAND_META || id in SPECIAL_HU_META || id in CHICKEN_META;
}

export function createHu3DEffects(tileFactory: RoundedTileFactory) {
  const group = new T.Group();
  const materials = new Hu3DMaterials();
  const stage = new CinematicStage(materials);
  const bigHands = createBigHandEffects(materials, tileFactory);
  const specialHus = createSpecialHuEffects(materials, tileFactory);
  const chickens = createChickenEffects(materials, tileFactory);

  group.add(bigHands.root, specialHus.root, chickens.root, stage.group);

  return {
    group,
    update(id: string, t: number, actor: number, source: number, winningCard: Card): number {
      const active = isHu3DCue(id);
      group.visible = active;
      if (!active) return 0;

      if (id in BIG_HAND_META) {
        bigHands.root.visible = true;
        specialHus.root.visible = false;
        chickens.root.visible = false;
        const { anchor, meta } = bigHands.update(
          id as BigHandCueId,
          t,
          actor,
          source,
          winningCard,
        );
        return stage.update({
          visible: true,
          cinematic: meta.cinematic,
          t,
          anchor,
          title: meta.title,
          tone: meta.tone,
          titleHeight: meta.titleHeight,
        });
      }

      if (id in SPECIAL_HU_META) {
        bigHands.root.visible = false;
        specialHus.root.visible = true;
        chickens.root.visible = false;
        const { anchor, meta } = specialHus.update(
          id as SpecialHuCueId,
          t,
          actor,
          source,
          winningCard,
        );
        return stage.update({
          visible: true,
          cinematic: false,
          t,
          anchor,
          title: meta.title,
          tone: meta.tone,
          titleHeight: meta.titleHeight,
        });
      }

      bigHands.root.visible = false;
      specialHus.root.visible = false;
      chickens.root.visible = true;
      const { anchor, meta } = chickens.update(
        id as ChickenCueId,
        t,
        actor,
        source,
        winningCard,
      );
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
      bigHands.dispose();
      specialHus.dispose();
      chickens.dispose();
      stage.dispose();
      materials.dispose();
    },
  };
}
