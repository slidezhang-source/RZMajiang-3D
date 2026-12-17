import { fanJiDuration } from '../world/WallFlip';
import { BLOSSOM_SECONDS } from './hu3d/blossomGarden';
import { KONG_DUEL_SECONDS } from '../world/KongBlast';
import { STORM_SECONDS } from '../world/stormTimeline';
import { CATCH_JI_ANIMATION_MS, GAME_EFFECT_CONFIG, GAME_EFFECT_PLAYBACK_RATE, SCORE_STAGE_DURATION_MS } from '@rz-client/components/gameEffectConfig';
import { seatCues, tableCues, worldSeconds } from './hu3d/bigHandEffects';

export interface Cue {
  id: string;
  name: string;
  group: string;
  art: string;
  seconds: number;
  source: boolean;
}
const cues: Cue[] = [];
function add(group: string, rows: [string, string, string, number, boolean?][]) {
  for (const [id, name, art, seconds, source = false] of rows)
    cues.push({ group, id, name, art, seconds, source });
}
add('基础动作', [
  ['peng', '碰', '碰', 0.95, true],
  ['ming', '明杠', '杠', 1.05, true],
  ['an', '暗杠', '杠', 1.05],
  ['bu', '补杠', '杠', 1.05],
  ['self', '自摸', '胡', 1.6],
  ['win', '点炮胡', '胡', 1.6, true],
  ['multiWin', '一炮多响', '胡', STORM_SECONDS, true],
]);
add('宣告与特殊胡', [
  ['ready', '报听', '铃', GAME_EFFECT_CONFIG.bao_ting.duration / GAME_EFFECT_PLAYBACK_RATE / 1000],
  ['charge', '冲锋鸡', '鸡', 1.5],
  ['responsible', '责任鸡', '鸡', 1.5, true],
  ['blossom', '杠上花', '花园', BLOSSOM_SECONDS],
  ['after', '杠上炮', '菊', KONG_DUEL_SECONDS, true],
  ['rob', '抢杠胡', '风', KONG_DUEL_SECONDS, true],
  ['sea', '海底自摸', '月', 2.1],
  ['seaWin', '海底点炮', '月', 2.1, true],
]);
add('大牌牌型', [
  ['pairs', '大对子', '铃樱双钱', worldSeconds.pairs],
  ['single', '单吊', '晨晖跃鲤', worldSeconds.single],
  ['pure', '清一色', '雪刃蓝璃', worldSeconds.pure],
  ['seven', '七对', '坠月', worldSeconds.seven],
  ['dragon', '龙七对', '火龙', worldSeconds.dragon],
  ['earthDragon', '地龙', '破土', worldSeconds.earthDragon],
  ['purePairs', '清大对', '赤青纺缘', 4.6],
  ['pureSingle', '清单吊', '星河捕梦', 4.6],
  ['pureSeven', '清七对', '月映竹海', 4.6],
  ['pureDragon', '清龙七', '水龙化玉', worldSeconds.pureDragon],
  ['pureEarth', '清地龙', '游龙化玉', worldSeconds.pureEarth],
  ['sky', '天胡', '云上宫阙', worldSeconds.sky],
  ['earth', '地胡', '江河入海', worldSeconds.earth],
  ['readyHu', '报听胡', '铃', 2],
  ['breakBell', '杀报胡', '碎铃', 2, true],
]);
add('翻鸡与结算', [
  ['flip', '普通翻鸡', '翻', fanJiDuration(3, false) / 1000],
  ['gold', '翻出金鸡', '金翻', fanJiDuration(1, true) / 1000],
  ['flipped', '翻牌 · 单阶段', '单翻', 1.5],
  ['chicken', '揭鸡 · 单阶段', '揭', 1.64],
  ['catch', '全桌捉鸡', '捉', CATCH_JI_ANIMATION_MS / 1000],
  ['unluckyJi', '倒霉鸡', '烤鸡', CATCH_JI_ANIMATION_MS / 1000],
  ['fullJi', '满鸡', '满鸡', CATCH_JI_ANIMATION_MS / 1000],
  ['plain', '素瓜豆', '素', 1.8],
  ['pattern', '胡牌牌型分', '分', 1.5],
  ['collect', '收取牌型分', '收', 0.775],
  ['both', '四家鸡杠分', '鸡杠分', 1.5],
  ['gangScore', '杠分 · 单阶段', '杠分', 1.5],
  ['transfer', '鸡杠两两结算', '结', 2.9],
  ['drawPattern', '流局查叫', '查', SCORE_STAGE_DURATION_MS / 1000],
  ['drawCollect', '流局两两收付', '查收', 2.9],
]);
export const catalog = cues;
export const sequences: Record<string, string[]> = {
  全屏大牌: Object.keys(tableCues),
  局部大牌: Object.keys(seatCues),
  自摸结算: ['self', 'seven', 'flip', 'catch', 'pattern', 'collect', 'both', 'transfer'],
  素瓜豆结算: ['self', 'catch', 'plain', 'pattern', 'collect', 'both', 'transfer'],
  抢杠结算: ['bu', 'rob', 'gold', 'catch', 'pattern', 'collect', 'both', 'transfer'],
  流局结算: ['drawPattern', 'drawCollect'],
};
