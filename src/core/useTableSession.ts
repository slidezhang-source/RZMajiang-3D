import { useCallback, useEffect, useMemo, useState } from 'react';
import { resolveAgentStrategyConfig } from '@engine/agent/protocol';
import type { AgentStrategyProfile } from '@engine/agent/types';
import { DEFAULT_CHICKEN_RULES } from '@engine/config/chicken';
import { DEFAULT_SCORING_RULES } from '@engine/config/scoring';
import type { DecisionSnapshot } from '@engine/types/snapshot';
import { INITIAL_AI_HINT, type AIHintState } from '@rz-client/agent/agentHint';
import { decideWithLocalAlgorithm } from '@rz-client/agent/localAlgorithmDecision';
import { EXCHANGE_DURATION_MS } from '@rz-client/components/exchangeMotion';
import { useGameEngine } from '@rz-client/hooks/useGameEngine';
import { useOnlineRoomGame } from './useOnlineRoomGame';
import { useTableVoice } from './useTableVoice';
import {
  defaultSeatVoices,
  loadLocalSeatVoices,
  loadSelfVoicePack,
  normalizeVoicePack,
  saveLocalSeatVoices,
  saveSelfVoicePack,
  type SeatVoicesMap,
  type VoicePackId,
} from './voicePacks';
import { EMPTY_LOCAL_SCORE_LEDGER } from '@rz-client/state/localScoreLedger';
import type { PlayerId } from '@engine/types/game';

export type GameMode = 'local' | 'online';

const ONLINE_ACTIVE_SESSION_KEY = 'rz3d-active-online';
const ONLINE_RESUME_STORAGE_KEY = 'rzmajiang-online-resume';

export function readUrlRoomCode(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('room')?.trim() ?? '';
  return /^\d{6}$/.test(raw) ? raw : null;
}

export function readSavedResumeRoomCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(ONLINE_RESUME_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { roomCode?: unknown };
    return typeof parsed.roomCode === 'string' && /^\d{6}$/.test(parsed.roomCode)
      ? parsed.roomCode
      : null;
  } catch {
    return null;
  }
}

function setSessionOnlineFlag(active: boolean): void {
  try {
    if (active) window.sessionStorage.setItem(ONLINE_ACTIVE_SESSION_KEY, '1');
    else window.sessionStorage.removeItem(ONLINE_ACTIVE_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

function resolveInitialGameMode(supportsOnlineMode: boolean): GameMode {
  if (!supportsOnlineMode || typeof window === 'undefined') return 'local';
  if (readUrlRoomCode()) return 'online';
  try {
    if (
      window.sessionStorage.getItem(ONLINE_ACTIVE_SESSION_KEY) === '1' &&
      readSavedResumeRoomCode()
    ) {
      return 'online';
    }
  } catch {
    // ignore storage errors
  }
  return 'local';
}

/**
 * 统一封装单机引擎 (`useGameEngine`) 与联机 WebSocket 会话 (`useOnlineGame`)，
 * 向 3D 牌桌提供一致的状态、操作、AI 建议、记分账本与规则视图。
 */
export function useTableSession() {
  const supportsOnlineMode =
    typeof window !== 'undefined' && window.location.protocol !== 'mahjong:';
  const [gameMode, setGameMode] = useState<GameMode>(() =>
    resolveInitialGameMode(supportsOnlineMode),
  );
  const isOnline = gameMode === 'online';

  const local = useGameEngine({ pauseBeforeDeal: true });
  const online = useOnlineRoomGame(isOnline);

  const state = isOnline ? online.state : local.state;
  const room = online.lobby.room;
  const seat = useMemo(
    () => room?.seats.find((s) => s?.playerId === online.state.selfPlayerId) ?? undefined,
    [room?.seats, online.state.selfPlayerId],
  );

  const [selfVoicePack, setSelfVoicePackState] = useState<VoicePackId>(loadSelfVoicePack);
  const [localSeatVoices, setLocalSeatVoicesState] = useState<SeatVoicesMap>(() =>
    loadLocalSeatVoices(local.state.selfPlayerId),
  );

  const onlineSeatVoices = useMemo<SeatVoicesMap>(() => {
    const fallback = defaultSeatVoices(online.state.selfPlayerId, selfVoicePack);
    const byRoom = room?.seatVoices;
    const resolveSeat = (id: PlayerId): VoicePackId => {
      const fromSeat = room?.seats.find((s) => s?.playerId === id)?.voicePack;
      return normalizeVoicePack(fromSeat ?? byRoom?.[id], fallback[id]);
    };
    return {
      0: resolveSeat(0),
      1: resolveSeat(1),
      2: resolveSeat(2),
      3: resolveSeat(3),
    };
  }, [room?.seatVoices, room?.seats, online.state.selfPlayerId, selfVoicePack]);

  const seatVoices = isOnline ? onlineSeatVoices : localSeatVoices;
  const { previewVoice, soundBlocked, unlockSound } = useTableVoice({
    logEntries: state.logEntries,
    preloadPacks: room && isOnline
      ? room.seats.flatMap(s => s ? [seatVoices[s.playerId]] : [])
      : state.phase === 'idle' ? [selfVoicePack] : state.players.map(p => seatVoices[p.id]),
    gameMode,
    seatVoices,
    restoredThroughLogId: state.restoredThroughLogId,
  });

  const setLocalSeatVoice = useCallback(
    (playerId: PlayerId, voicePack: VoicePackId) => {
      setLocalSeatVoicesState((prev) => {
        const next: SeatVoicesMap = { ...prev, [playerId]: voicePack };
        saveLocalSeatVoices(next);
        return next;
      });
      if (playerId === local.state.selfPlayerId) {
        setSelfVoicePackState(voicePack);
        saveSelfVoicePack(voicePack);
      }
      previewVoice(voicePack);
    },
    [local.state.selfPlayerId, previewVoice],
  );

  const setOnlineSelfVoice = useCallback(
    (voicePack: VoicePackId) => {
      setSelfVoicePackState(voicePack);
      saveSelfVoicePack(voicePack);
      online.setSeatVoice(voicePack);
      previewVoice(voicePack);
    },
    [online, previewVoice],
  );

  // 联机状态下在局内自动记录会话标记，刷新当前标签页可直接恢复牌局
  useEffect(() => {
    setSessionOnlineFlag(isOnline);
  }, [isOnline]);

  // 3D 版未挂载 2D <ExchangeAnimation />，联机换牌动画播完后需主动通知 reducer 解锁操作
  useEffect(() => {
    if (!isOnline || !online.state.exchangeAnimation) return;
    const timer = window.setTimeout(() => {
      online.finishExchangeAnimation();
    }, EXCHANGE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [isOnline, online.state.exchangeAnimation, online.finishExchangeAnimation]);

  // 联机本地 AI 出牌/响应建议
  const [onlineHint, setOnlineHint] = useState<{
    snapshot: DecisionSnapshot;
    hint: AIHintState;
  } | null>(null);
  const latestSnapshot = online.state.snapshots.at(-1);
  const canOnlineHint = Boolean(
    latestSnapshot &&
      latestSnapshot.decisionId === online.state.decisionId &&
      online.state.waitingForHuman,
  );

  const trusteeshipEnabled = isOnline
    ? Boolean(seat?.trusteeship)
    : local.trusteeshipEnabled;
  const setTrusteeshipEnabled = isOnline
    ? online.setTrusteeship
    : local.setTrusteeshipEnabled;

  const aiHint: AIHintState = isOnline
    ? canOnlineHint && onlineHint && onlineHint.snapshot === latestSnapshot && !trusteeshipEnabled
      ? onlineHint.hint
      : INITIAL_AI_HINT
    : local.aiHint;

  const requestAIHint = useCallback(() => {
    if (!isOnline) {
      void local.requestAIHint();
      return;
    }
    if (!canOnlineHint || !latestSnapshot || !room || !seat) return;
    const config = resolveAgentStrategyConfig({
      profile: seat.strategy,
      decisionMode: 'algorithm',
    });
    try {
      const result = decideWithLocalAlgorithm(latestSnapshot, config, room.roomId);
      setOnlineHint({
        snapshot: latestSnapshot,
        hint: {
          ...INITIAL_AI_HINT,
          status: 'ready',
          decisionId: latestSnapshot.decisionId,
          action: result.action,
          rationale: result.response?.rationale ?? '',
          source: result.source,
        },
      });
    } catch (error) {
      setOnlineHint({
        snapshot: latestSnapshot,
        hint: {
          ...INITIAL_AI_HINT,
          status: 'error',
          decisionId: latestSnapshot.decisionId,
          rationale: error instanceof Error ? error.message : '无法计算当前建议',
        },
      });
    }
  }, [isOnline, local, canOnlineHint, latestSnapshot, room, seat]);

  const hasPlayedRoundInRoom = Boolean(room && (room.scoreLedger?.games.length ?? 0) > 0);
  const showOnlineLobby =
    isOnline &&
    (!room || (room.status === 'waiting' && !hasPlayedRoundInRoom && !online.state.settlement));

  const enterOnlineMode = useCallback(() => {
    if (!supportsOnlineMode) return;
    setSessionOnlineFlag(true);
    setGameMode('online');
  }, [supportsOnlineMode]);

  const exitOnlineMode = useCallback(() => {
    setSessionOnlineFlag(false);
    setGameMode('local');
  }, []);

  const leaveOnlineRoom = useCallback(() => {
    online.leaveRoom();
  }, [online]);

  const setOnlineSeatStrategy = useCallback(
    (profile: AgentStrategyProfile) => {
      if (!seat) return;
      online.setSeatStrategy(seat.playerId, profile);
    },
    [online, seat],
  );

  const roomScoring =
    room?.scoringRules && room?.chickenRules
      ? { scoringRules: room.scoringRules, chickenRules: room.chickenRules }
      : null;

  const scoringRules = isOnline
    ? roomScoring?.scoringRules ?? DEFAULT_SCORING_RULES
    : local.scoringRules;
  const chickenRules = isOnline
    ? roomScoring?.chickenRules ?? DEFAULT_CHICKEN_RULES
    : local.chickenRules;
  const gameRules = isOnline ? room?.gameRules ?? state.gameRules : state.gameRules;
  const openingExchange = isOnline
    ? room?.openingExchange
    : local.roundRuleProfile?.openingExchange;
  const ruleName = isOnline
    ? roomScoring
      ? '房间规则'
      : '默认计分'
    : local.roundRuleProfile?.ruleProfileName ?? '当前规则';

  const scoreLedger = isOnline
    ? room?.scoreLedger ?? EMPTY_LOCAL_SCORE_LEDGER
    : local.scoreLedger;

  return {
    supportsOnlineMode,
    gameMode,
    isOnline,
    showOnlineLobby,
    state,
    local,
    online,
    room,
    seat,
    aiHint,
    canRequestHint: !isOnline || canOnlineHint,
    requestAIHint,
    trusteeshipEnabled,
    trusteeshipThinking: isOnline ? false : local.trusteeshipThinking,
    setTrusteeshipEnabled,
    performAction: isOnline ? online.performAction : local.performAction,
    dismissGameEffect: isOnline ? online.dismissGameEffect : local.dismissGameEffect,
    scoringRules,
    chickenRules,
    gameRules,
    openingExchange,
    ruleName,
    scoreLedger,
    clearScoreLedger: isOnline ? undefined : local.clearScoreLedger,
    roomNames: isOnline ? room?.seats.map((s) => s?.nickname ?? '空座') : undefined,
    selfStrategy: seat?.strategy,
    setOnlineSeatStrategy,
    seatVoices,
    soundBlocked,
    unlockSound,
    selfVoicePack,
    setLocalSeatVoice,
    setOnlineSelfVoice,
    enterOnlineMode,
    exitOnlineMode,
    leaveOnlineRoom,
  };
}
