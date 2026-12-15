import * as T from 'three';
import type { Card } from '@engine/types/card';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { type Palette } from './carving';
import { jadeLotus } from './jadeLotus';
import { whiteJadeBi, bell, doubleCoins, moonCharm } from './ornaments';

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
  // Discarder's offset and scale relative to the winner, in the camera plane.
  origin?: T.Vector3;
}

export const worldSeconds = {
  pairs: 4.2,
  seven: 3.4,
  single: 4.2,
  dragon: 5.4,
  pureDragon: 6.2,
  earthDragon: 6.4,
  pureEarth: 7,
  sky: 8.6,
  earth: 6.4,
};
export type WorldHand = keyof typeof worldSeconds;
export type ReliefHand = Exclude<BigHandCueId, WorldHand>;
export function isWorldHand(id: string): id is WorldHand {
  return Object.hasOwn(worldSeconds, id);
}

export function buildBigHand(
  id: ReliefHand,
  art: T.Group,
  p: Palette,
  tiles: RoundedTileFactory,
): Rig {
  switch (id) {
    case 'purePairs':
      return doubleCoins(art, p, true);
    case 'pureSingle':
      return moonCharm(art, p, tiles, true);
    case 'pure':
      return whiteJadeBi(art);
    case 'pureSeven':
      return jadeLotus(art, p);
    case 'ready':
    case 'readyHu':
    case 'breakBell':
      return bell(art, p, id === 'breakBell');
  }
}
