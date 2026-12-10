import type { PlayerId } from '@engine/types/game';

export const DEFAULT_INITIAL_COINS = 200;

const INITIAL_COINS_CONFIG_KEY = 'rz3d-initial-coins-config';
const SESSION_COINS_KEY = 'rz3d-session-player-coins';

export type PlayerCoinsMap = Record<PlayerId, number>;

export interface StoredPlayerCoinsSession {
  initialCoins: number;
  balances: PlayerCoinsMap;
  settledRoundId: string | null;
}

export function createUniformCoins(amount: number): PlayerCoinsMap {
  const safe = normalizeCoinsAmount(amount);
  return { 0: safe, 1: safe, 2: safe, 3: safe };
}

export function zeroPlayerCoins(): PlayerCoinsMap {
  return { 0: 0, 1: 0, 2: 0, 3: 0 };
}

export function normalizeCoinsAmount(raw: unknown, fallback = DEFAULT_INITIAL_COINS): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(999999, Math.floor(n)));
}

export function loadConfiguredInitialCoins(): number {
  if (typeof window === 'undefined') return DEFAULT_INITIAL_COINS;
  try {
    const saved = window.localStorage.getItem(INITIAL_COINS_CONFIG_KEY);
    if (saved === null) return DEFAULT_INITIAL_COINS;
    return normalizeCoinsAmount(saved, DEFAULT_INITIAL_COINS);
  } catch {
    return DEFAULT_INITIAL_COINS;
  }
}

export function saveConfiguredInitialCoins(amount: number): number {
  const normalized = normalizeCoinsAmount(amount, DEFAULT_INITIAL_COINS);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(INITIAL_COINS_CONFIG_KEY, String(normalized));
    } catch {
      // ignore storage failure
    }
  }
  return normalized;
}

export function loadSessionPlayerCoins(): StoredPlayerCoinsSession {
  const fallback: StoredPlayerCoinsSession = {
    initialCoins: loadConfiguredInitialCoins(),
    balances: zeroPlayerCoins(),
    settledRoundId: null,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(SESSION_COINS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredPlayerCoinsSession>;
    const b = parsed.balances as Partial<Record<PlayerId, unknown>> | undefined;
    return {
      initialCoins: normalizeCoinsAmount(parsed.initialCoins, fallback.initialCoins),
      balances: {
        0: Number.isFinite(Number(b?.[0])) ? Math.round(Number(b?.[0])) : 0,
        1: Number.isFinite(Number(b?.[1])) ? Math.round(Number(b?.[1])) : 0,
        2: Number.isFinite(Number(b?.[2])) ? Math.round(Number(b?.[2])) : 0,
        3: Number.isFinite(Number(b?.[3])) ? Math.round(Number(b?.[3])) : 0,
      },
      settledRoundId: typeof parsed.settledRoundId === 'string' ? parsed.settledRoundId : null,
    };
  } catch {
    return fallback;
  }
}

export function saveSessionPlayerCoins(session: StoredPlayerCoinsSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SESSION_COINS_KEY, JSON.stringify(session));
  } catch {
    // ignore storage failure
  }
}
