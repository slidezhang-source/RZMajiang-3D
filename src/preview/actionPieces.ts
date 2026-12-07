import * as T from 'three';
import { RoundedTileFactory, TILE_W, TILE_D } from '../world/RoundedTileFactory';
import { makeInk, type Action } from './ink';
import { makeWater } from './water';
import type { Card } from '@engine/types/card';
export function createActionPieces(factory: RoundedTileFactory) {
  const group = new T.Group();
  const tiles = Array.from({ length: 4 }, () => {
    const mesh = new T.Mesh(factory.geometry, factory.getMaterials({ suit: 'wan', rank: 7 }));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
  const ink = { 碰: makeInk('碰'), 杠: makeInk('杠'), 胡: makeInk('胡') };
  const water = makeWater();
  group.add(...tiles, water.group, ...Object.values(ink).map((i) => i.group));
  return {
    group,
    setCard(card: Card) {
      for (const tile of tiles) tile.material = factory.getMaterials(card);
    },
    update(
      t: number,
      style: string,
      action: Action,
      concealed: boolean,
      facing: T.Quaternion,
      inGame = false,
    ) {
      const smooth = T.MathUtils.smoothstep;
      const hu = action === '胡',
        kong = action === '杠';
      const brush = style === 'B';
      const impact = kong ? 0.48 : hu ? 0.42 : 0.34;
      const merge = smooth(t, 0.06, kong ? 0.26 : impact);
      const lift = smooth(t, 0.06, impact);
      const settle = smooth(t, 0.84, 1);
      const bounce = Math.sin(Math.PI * smooth(t, impact, impact + 0.1));
      const center = brush || inGame ? 0.62 : 0;
      tiles.forEach((card, i) => {
        card.visible = hu ? i === 0 : kong || i < 3;
        card.rotation.set(concealed && (i === 0 || i === 2) ? Math.PI / 2 : -Math.PI / 2, 0, 0, 'YXZ');
        card.position.set(center, TILE_D / 2, 0);
        if (hu) {
          const rise = lift * (1 - settle);
          card.position.y += rise * (0.46 + 0.025 * Math.sin(t * 9));
          card.rotation.set(-Math.PI / 2 + rise * 0.92, -rise * 0.24, -rise * 0.08, 'YXZ');
        } else if (i === 3) {
          const drop = T.MathUtils.clamp((t - 0.25) / 0.23, 0, 1);
          card.position.y += TILE_D + 0.62 * (1 - drop * drop) + 0.045 * bounce;
          card.rotation.y = 0.24 * (1 - drop);
        } else {
          card.position.x += (i - 1) * (TILE_W + (1 - merge) * 0.56 + (kong ? 0 : 0.018 * bounce));
        }
      });
      for (const [key, item] of Object.entries(ink)) {
        item.group.visible = (inGame || brush) && key === action;
        if (!item.group.visible) continue;
        item.group.position.set(-0.88, 0.52, 0.04);
        item.group.quaternion.copy(facing);
        item.update(t, impact, brush);
      }
      water.group.visible = style === 'C';
      water.group.position.x = inGame ? center : 0;
      return water.group.visible ? water.update(action, t, impact) : 0;
    },
  };
}
