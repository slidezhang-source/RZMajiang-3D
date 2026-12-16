import type { Card, Suit } from '@engine/types/card';
import type { PlayerId } from '@engine/types/game';

export type VoicePackId = 'female-crisp' | 'male-steady' | 'male-deep' | 'female-soft';

export type SeatVoicesMap = Record<PlayerId, VoicePackId>;

export interface VoicePackOption {
  readonly id: VoicePackId;
  readonly label: string;
}

export const DEFAULT_VOICE_PACK: VoicePackId = 'female-crisp';

export const VOICE_PACK_OPTIONS: readonly VoicePackOption[] = [
  { id: 'female-crisp', label: '清脆女声' },
  { id: 'male-steady', label: '沉稳男声' },
  { id: 'male-deep', label: '磁性男声' },
  { id: 'female-soft', label: '温柔女声' },
] as const;

const VOICE_PACK_SET = new Set<string>(VOICE_PACK_OPTIONS.map((item) => item.id));

export const VOICE_CLIP_COUNT = 32;

/** 切换音色时试听片段索引（31 = 自摸） */
export const PREVIEW_CLIP_INDEX = 31;

// 音频顺序：一至九筒（0..8）、幺鸡及二至九条（9..17）、一至九万（18..26）、碰（27）、杠（28）、报听（29）、胡了（30）、自摸（31）。
const SUIT_OFFSETS: Record<Suit, number> = {
  tong: 0,
  tiao: 9,
  wan: 18,
};

const ACTION_CLIPS = new Map<string, number>([
  ['peng', 27],
  ['ming_gang', 28],
  ['an_gang', 28],
  ['bu_gang', 28],
  ['bao_ting', 29],
  ['dian_pao_hu', 30],
  ['zimo', 31],
]);

export const VOICE_PACK_DURATIONS: Record<VoicePackId, number> = {
  'female-crisp': 28.044,
  'male-steady': 31.932,
  'male-deep': 28.836,
  'female-soft': 38.376,
};

export const VOICE_CLIP_RANGES: Record<VoicePackId, readonly (readonly [number, number])[]> = {
  'male-steady': [
    [0.16, 0.74], [1.06, 1.64], [1.96, 2.6], [2.93, 3.56], [3.94, 4.45],
    [4.78, 5.34], [5.63, 6.25], [6.55, 7.09], [7.39, 7.98],
    [8.5, 9.22], [9.82, 10.5], [10.97, 11.71], [12.08, 12.83], [13.21, 13.86],
    [14.24, 14.9], [15.27, 16.01], [16.43, 17.07], [17.47, 18.16],
    [18.42, 19.01], [19.46, 20.03], [20.57, 21.25], [21.74, 22.47], [23.01, 23.64],
    [24.1, 24.7], [25.11, 25.8], [26.3, 26.88], [27.29, 27.95],
    [28.21, 28.66], [28.89, 29.25], [29.58, 30.28], [30.42, 30.98], [31.11, 31.73],
  ],
  'male-deep': [
    [0.3, 0.85], [1.19, 1.74], [2.07, 2.75], [3.05, 3.72], [4.04, 4.72],
    [4.98, 5.61], [5.92, 6.56], [6.92, 7.47], [7.79, 8.35],
    [8.67, 9.35], [9.67, 10.35], [10.47, 11.25], [11.38, 12.18], [12.39, 13.05],
    [13.26, 13.95], [14.04, 14.81], [15.07, 15.73], [15.83, 16.62],
    [16.79, 17.24], [17.71, 18.22], [18.55, 19.14], [19.44, 19.99], [20.3, 20.83],
    [21.05, 21.63], [21.77, 22.36], [22.65, 23.19], [23.44, 23.97],
    [24.29, 24.66], [25.17, 25.51], [25.97, 26.67], [27.09, 27.63], [28.05, 28.6],
  ],
  'female-crisp': [
    [0.1, 0.64], [0.96, 1.54], [1.77, 2.41], [2.62, 3.27], [3.55, 4.13],
    [4.41, 4.99], [5.25, 5.9], [6.19, 6.75], [6.99, 7.62],
    [7.89, 8.5], [8.79, 9.45], [9.64, 10.37], [10.53, 11.28], [11.54, 12.19],
    [12.42, 13.07], [13.25, 13.98], [14.18, 14.84], [14.97, 15.69],
    [15.92, 16.46], [16.72, 17.28], [17.54, 18.17], [18.43, 19.11], [19.38, 19.94],
    [20.26, 20.83], [21.07, 21.73], [22.03, 22.58], [22.82, 23.46],
    [23.83, 24.29], [24.52, 24.88], [25.12, 26.22], [26.39, 26.96], [27.22, 27.85],
  ],
  'female-soft': [
    [0.17, 1.05], [1.48, 2.29], [2.67, 3.57], [3.77, 4.88], [5.04, 5.72],
    [6.04, 6.81], [7.12, 7.96], [8.28, 9.01], [9.07, 10.05],
    [10.45, 11.47], [11.88, 12.77], [13.23, 14.22], [14.86, 15.9], [16.5, 17.42],
    [17.97, 18.87], [19.27, 20.19], [20.83, 21.72], [22.12, 23.05],
    [23.38, 24.12], [24.53, 25.21], [25.55, 26.34], [26.66, 27.47], [28.24, 28.95],
    [29.36, 30.05], [30.42, 31.28], [31.45, 32.08], [32.13, 33.29],
    [33.5, 34.12], [34.16, 34.68], [35.04, 36.19], [36.28, 37.22], [37.47, 38.23],
  ],
};

export function isVoicePackId(raw: unknown): raw is VoicePackId {
  return typeof raw === 'string' && VOICE_PACK_SET.has(raw);
}

export function normalizeVoicePack(
  raw: unknown,
  fallback: VoicePackId = DEFAULT_VOICE_PACK,
): VoicePackId {
  return isVoicePackId(raw) ? raw : fallback;
}

export function resolveVoiceClipIndex(entry: {
  action: string;
  card?: Card;
}): number | undefined {
  if (entry.action === 'discard' && entry.card) {
    const offset = SUIT_OFFSETS[entry.card.suit];
    if (offset === undefined || entry.card.rank < 1 || entry.card.rank > 9) return undefined;
    return offset + entry.card.rank - 1;
  }
  return ACTION_CLIPS.get(entry.action);
}

/**
 * 为四个座位生成默认音色映射：本人使用 selfVoice（默认清脆女声），其余席位顺时针错开为另外三种音色。
 */
export function defaultSeatVoices(
  selfPlayerId: PlayerId = 0,
  selfVoice: VoicePackId = DEFAULT_VOICE_PACK,
): SeatVoicesMap {
  const others = VOICE_PACK_OPTIONS.map((item) => item.id).filter((id) => id !== selfVoice);
  const voices = {} as SeatVoicesMap;
  voices[selfPlayerId] = selfVoice;
  for (let offset = 1; offset <= 3; offset += 1) {
    const id = ((selfPlayerId + offset) % 4) as PlayerId;
    voices[id] = others[(offset - 1) % others.length];
  }
  return voices;
}

/** 从尚未被其他席位占用的音色中挑一个，满员冲突时按座位号轮询兜底。 */
export function pickUnusedVoicePack(
  used: Iterable<VoicePackId>,
  seatIndex: number,
): VoicePackId {
  const taken = new Set(used);
  const free = VOICE_PACK_OPTIONS.find((item) => !taken.has(item.id));
  if (free) return free.id;
  return VOICE_PACK_OPTIONS[((seatIndex % VOICE_PACK_OPTIONS.length) + VOICE_PACK_OPTIONS.length) % VOICE_PACK_OPTIONS.length].id;
}

export const SELF_VOICE_STORAGE_KEY = 'rz3d-self-voice-pack';
export const LOCAL_SEAT_VOICES_STORAGE_KEY = 'rz3d-local-seat-voices';

export function loadSelfVoicePack(): VoicePackId {
  if (typeof window === 'undefined') return DEFAULT_VOICE_PACK;
  try {
    return normalizeVoicePack(window.localStorage.getItem(SELF_VOICE_STORAGE_KEY));
  } catch {
    return DEFAULT_VOICE_PACK;
  }
}

export function saveSelfVoicePack(pack: VoicePackId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SELF_VOICE_STORAGE_KEY, pack);
  } catch {
    // 忽略受限存储环境
  }
}

export function loadLocalSeatVoices(selfPlayerId: PlayerId = 0): SeatVoicesMap {
  const selfVoice = loadSelfVoicePack();
  const fallback = defaultSeatVoices(selfPlayerId, selfVoice);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(LOCAL_SEAT_VOICES_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    return {
      0: normalizeVoicePack(parsed['0'], fallback[0]),
      1: normalizeVoicePack(parsed['1'], fallback[1]),
      2: normalizeVoicePack(parsed['2'], fallback[2]),
      3: normalizeVoicePack(parsed['3'], fallback[3]),
    };
  } catch {
    return fallback;
  }
}

export function saveLocalSeatVoices(voices: SeatVoicesMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_SEAT_VOICES_STORAGE_KEY, JSON.stringify(voices));
  } catch {
    // 忽略受限存储环境
  }
}
