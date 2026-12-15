import * as T from 'three';
import type { Card } from '@engine/types/card';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { group, smooth, type Palette } from './carving';
import { chasingDragon, earthMask } from './dragonReliefs';
import { jadeLotus } from './jadeLotus';
import { whiteJadeBi, bell, cloud, doubleCoins, moonCharm } from './ornaments';
import { landscape, palace } from './architecturalModels';

export const tableCues = {
  dragon: '龙七对',
  earthDragon: '地龙',
  purePairs: '清大对',
  pureSingle: '清单吊',
  pureSeven: '清七对',
  pureDragon: '清龙七',
  pureEarth: '清地龙',
  sky: '天胡',
  earth: '地胡',
};
export const seatCues = {
  pairs: '对对胡',
  single: '单吊',
  pure: '清一色',
  seven: '七对',
  readyHu: '报听胡',
  breakBell: '杀报胡',
};
export const titles = { ...tableCues, ...seatCues, ready: '报听' };
export type BigHandCueId = keyof typeof titles;
export function isBigHand(id: string): id is BigHandCueId {
  return Object.hasOwn(titles, id);
}

interface Rig {
  update(t: number, card: Card): void;
  center?: T.Group;
  pearl?: T.Group;
  // Discarder's offset and scale relative to the winner, in the camera plane.
  origin?: T.Vector3;
}

function jadeDragon(root: T.Group, p: Palette, earth: boolean): Rig {
  const jade = { ...p, red: p.deepJade, bronze: p.jade, gold: p.celadon, ivory: p.ivory, fire: p.fire };
  const relief = group(root);
  const dragon = earth ? { update: earthMask(relief, jade) } : chasingDragon(relief, jade);
  const clouds = [cloud(root, p, -1.72, -1.89, 1.32, 0.79), cloud(root, p, 1.74, -1.76, 1.36, -0.89)];
  if (!earth) relief.scale.x = -1;
  return {
    ...dragon,
    update(t) {
      dragon.update(t);
      const enter = smooth(t, 0.08, 0.39);
      clouds.forEach((w, i) => {
        w.position.x = (i ? 1 : -1) * (1.84 + 1.7 * (1 - enter) + 0.23 * Math.cos(t * 10 + i));
        w.position.y = -1.82 + 0.113 * Math.sin(t * 12 + i);
        w.scale.y = enter * 0.82;
      });
    },
  };
}

export function buildBigHand(
  id: BigHandCueId,
  art: T.Group,
  p: Palette,
  tiles: RoundedTileFactory,
): Rig {
  switch (id) {
    case 'pairs':
    case 'purePairs':
      return doubleCoins(art, p, id === 'purePairs');
    case 'single':
    case 'pureSingle':
      return moonCharm(art, p, tiles, id === 'pureSingle');
    case 'pure':
      return whiteJadeBi(art);
    case 'seven':
    case 'pureSeven':
      return jadeLotus(art, p, id === 'seven');
    case 'ready':
    case 'readyHu':
    case 'breakBell':
      return bell(art, p, id === 'breakBell');
    case 'dragon':
      return chasingDragon(art, p);
    case 'earthDragon':
      return { update: earthMask(art, p) };
    case 'pureDragon':
    case 'pureEarth':
      return jadeDragon(art, p, id === 'pureEarth');
    case 'sky':
      return palace(art, p);
    case 'earth':
      return landscape(art, p);
  }
}
