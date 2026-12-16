import type { Card } from '@engine/types/card';
import type { PlayerId } from '@engine/types/game';

export type CameraViewMode = 'play' | 'top' | 'free';
export type TileSizeMode = 'standard' | 'large';

/**
 * 4 个物理桌边的空间方位索引（逆时针）：
 * 0 = 南（底部·自己），1 = 东（右侧·下家），2 = 北（顶部·对家），3 = 西（左侧·上家）
 */
export type TableSide = 0 | 1 | 2 | 3;

/** 捉鸡时同一席位集齐的牌种。每个牌种对应四张生效鸡牌。 */
export interface FullJiSeat {
  side: TableSide;
  cards: Card[];
}

export type TileZone =
  | 'wall'
  | 'hand'
  | 'meld_peng'
  | 'meld_gang'
  | 'meld_gang_top'
  | 'river'
  | 'pending_discard'
  | 'exchange_out'
  | 'fan_ji_flip';

export type TileHighlightState =
  | 'none'
  | 'recommended'
  | 'same_card'
  | 'chicken_chang'
  | 'chicken_fan'
  | 'chicken_gold'
  | 'chicken_chong'
  | 'chicken_ze'
  | 'chicken_reverse';

export interface TileInteractionMeta {
  handIndex: number;
  card: Card;
  canPlay: boolean;
  mode: 'discard' | 'bao_ting' | 'exchange' | 'debug';
}

export interface PhysicalTileDescriptor {
  /** 持久化物理牌实体 ID (0 .. POOL_SIZE-1) */
  uid: number;
  visible: boolean;
  /** 已知牌面（暗牌/牌墙背面时为 null） */
  card: Card | null;
  /** 是否盖放（背面朝上或背朝玩家） */
  faceDown: boolean;
  zone: TileZone;
  side: TableSide;
  playerId: PlayerId | null;
  /** 所在区域的槽位索引 */
  slotIndex: number;
  /** 子槽位（如牌墙上下层 0|1，或副露组内第几张 0..2） */
  subIndex: number;
  /** 该区域总牌数（用于居中排版） */
  groupTotal: number;
  /** 人类手牌附加元信息 */
  hasDrawnGap?: boolean;
  isBaoTing?: boolean;
  isDimmed?: boolean;
  hasTingMarker?: boolean;
  isBestTing?: boolean;
  isExchangeSelected?: boolean;
  isExchangeIncoming?: boolean;
  /** 报听宣言打出的第一张牌（在牌河中横置 90 度展示） */
  baoTingRiverIndex?: number;
  isBaoTingDeclaration?: boolean;
  /** 最新落河弃牌（上方悬浮跳动金标） */
  isLatestDiscard?: boolean;
  /** 杠牌来源相对方位（渲染立体铜色指向标） */
  kongSourceDir?: 'left' | 'across' | 'right' | null;
  /** 牌面特殊着色/光效状态 */
  highlight: TileHighlightState;
  /** 玩家可交互拾取元数据 */
  interaction?: TileInteractionMeta;
}
