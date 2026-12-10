import type { GameEffect } from '@rz-client/state/gameReducer';
import type { PlayerId } from '@engine/types/game';
import type { Cue } from './catalog';
const patterns: Record<string, GameEffect['pattern']> = {
  pairs: 'da_dui_zi',
  single: 'dan_diao',
  pure: 'qing_yi_se',
  seven: 'qi_dui',
  dragon: 'long_qi_dui',
  earthDragon: 'di_long',
  purePairs: 'qing_da_dui',
  pureSingle: 'qing_dan_diao',
  pureSeven: 'qing_qi_dui',
  pureDragon: 'qing_long_qi_dui',
  pureEarth: 'qing_di_long',
  sky: 'tian_hu',
  earth: 'di_hu',
  readyHu: 'bao_ting_hu',
  breakBell: 'sha_bao_hu',
};
const kinds: Record<string, GameEffect['kind']> = {
  ready: 'bao_ting',
  charge: 'chong_feng_ji',
  responsible: 'responsibility_ji',
  blossom: 'gang_shang_hua',
  after: 'gang_shang_pao',
  rob: 'qiang_gang',
  sea: 'sea_draw',
  seaWin: 'sea_discard',
  plain: 'su_gua_dou',
};
import { isHu3DCue } from './hu3d';

export const original = (id: string) => !!(patterns[id] || kinds[id]);
export function createOriginalLayer(stage: HTMLElement) {
  const iframe = document.createElement('iframe');
  iframe.src = './original-effect.html';
  iframe.className = 'original-effect';
  iframe.title = '原版局内特效';
  iframe.tabIndex = -1;
  stage.append(iframe);
  let key = '',
    event: GameEffect | null = null,
    serial = 0;
  return (cue: Cue, t: number, actor: number, source: number, show2DCompare = false) => {
    const visible = original(cue.id) && (!isHu3DCue(cue.id) || show2DCompare);
    iframe.hidden = !visible;
    iframe.style.opacity = show2DCompare && isHu3DCue(cue.id) ? '0.88' : '1';
    if (!visible) {
      key = '';
      return;
    }
    const signature = [cue.id, actor, source].join('-');
    if (key !== signature) {
      key = signature;
      event = {
        id: ++serial,
        kind: patterns[cue.id] ? 'big_hand' : kinds[cue.id],
        pattern: patterns[cue.id],
        player: actor as PlayerId,
        sourcePlayer: cue.source ? (source as PlayerId) : undefined,
        card:
          cue.id === 'charge'
            ? { suit: 'tiao', rank: 1 }
            : cue.id === 'responsible'
              ? { suit: 'tong', rank: 8 }
              : { suit: 'wan', rank: 7 },
      };
    }
    const frame = iframe.contentWindow as
      (Window & { drawOriginal?: (e: GameEffect, ms: number) => void }) | null;
    if (event) frame?.drawOriginal?.(event, t * cue.seconds * 1000);
  };
}
