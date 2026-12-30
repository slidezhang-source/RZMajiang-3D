import { dealingView, type OnlineRound } from './onlineOpening';
import { createSeededRandom } from '@engine/core/table';
import type { Action } from '@engine/types/action';
import type { OpeningExchangeRules } from '@engine/config/exchange';
import type { AgentStrategyProfile } from '@engine/agent/types';
import type { PlayerId } from '@engine/types/game';
import type {
  ClientCommandType,
  CommandResultPayload,
  DecisionRequiredPayload,
  ErrorPayload,
  PlayerGameView,
  ProjectedGameEvent,
  RoomBindingPayload,
  RoomSeatView,
  RoomStateView,
  ServerMessageEnvelope,
} from '@server/protocol';
import { settlementEffects, winningEffects } from '@rz-client/components/settlementEffects';
import { OnlineGameClient } from '@rz-client/online/OnlineGameClient';
import { resolveRuleProfileGameRules, type RuleProfile } from '@rz-client/rules/ruleProfiles';
import { createInitialState, gameReducer, type GameEffect, type UIState } from '@rz-client/state/gameReducer';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { loadSelfVoicePack, type SeatVoicesMap, type VoicePackId } from './voicePacks';

const RESUME_STORAGE_KEY = 'rzmajiang-online-resume';

type ResumeBinding = RoomBindingPayload;
type RoomRuleFields = 'scoringRules' | 'chickenRules';

function roomRules(profile: RuleProfile) {
  return {
    rules: resolveRuleProfileGameRules(profile),
    scoringRules: profile.scoringRules,
    chickenRules: profile.chickenRules,
  };
}

export interface OnlineSeatView extends RoomSeatView {
  coins?: number;
  voicePack?: VoicePackId;
}

export type ReceivedRoomState = Omit<RoomStateView, RoomRuleFields | 'seats'> &
  Partial<Pick<RoomStateView, RoomRuleFields>> & {
    initialCoins?: number;
    seatCoins?: Record<PlayerId, number>;
    seatVoices?: SeatVoicesMap;
    roundLimit?: number;
    roundsPlayedInSeries?: number;
    seriesFinished?: boolean;
    seats: Array<OnlineSeatView | null>;
  };

export interface OnlineLobbyState {
  connected: boolean;
  reconnecting: boolean;
  room: ReceivedRoomState | null;
  error: string | null;
}

function loadResumeBinding(): ResumeBinding | null {
  try {
    const raw = localStorage.getItem(RESUME_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ResumeBinding) : null;
  } catch {
    return null;
  }
}

function saveResumeBinding(binding: ResumeBinding): void {
  localStorage.setItem(RESUME_STORAGE_KEY, JSON.stringify(binding));
}

function clearResumeBinding(): void {
  localStorage.removeItem(RESUME_STORAGE_KEY);
}

/**
 * 联机房间会话 Hook：
 * - 复用上游协议与状态归约，支持初始金币随房下发；
 * - 局间保持结算态停留在牌桌原地准备，全员就绪后服务端自动开启下一局。
 */
export function useOnlineRoomGame(enabled = true): {
  state: UIState;
  round?: OnlineRound;
  resumeDeal: () => void;
  dealComplete: boolean;
  acknowledgeDeal: () => void;
  lobby: OnlineLobbyState;
  createRoom: (nickname: string, initialCoins?: number, roundLimit?: number, profile?: RuleProfile) => Promise<void>;
  setRuleProfile: (profile: RuleProfile) => void;
  joinRoom: (roomCode: string, nickname: string) => Promise<void>;
  setReady: (ready: boolean) => void;
  addBot: (strategy: AgentStrategyProfile) => void;
  removeBot: (playerId: PlayerId) => void;
  setSeatStrategy: (playerId: PlayerId, strategy: AgentStrategyProfile) => void;
  setSeatVoice: (voicePack: VoicePackId) => void;
  startGame: () => void;
  setGameRules: (rules: import('@engine/config/game').GameRules) => void;
  setAIInterval: (ms: number) => void;
  setTrusteeship: (enabled: boolean) => void;
  setExchangeRules: (rules: OpeningExchangeRules | null) => void;
  setInitialCoins: (initialCoins: number) => void;
  setRoundLimit: (roundLimit: number) => void;
  continueSeries: (roundLimit: number) => void;
  endSeries: () => void;
  finishExchangeAnimation: () => void;
  rematch: () => void;
  performAction: (action: Action) => void;
  dismissGameEffect: (id: number) => void;
  leaveRoom: () => void;
} {
  const [snapshot, dispatch] = useReducer(gameReducer, undefined, () => createInitialState());
  const [round, setRound] = useState<OnlineRound>();
  const roundId = useRef<string>();
  const [completed, setCompleted] = useState(0);
  const state = useMemo(() => round?.steps ? dealingView(snapshot, round, completed) : snapshot,
    [snapshot, round, completed]);
  const [lobby, setLobby] = useState<OnlineLobbyState>({
    connected: false,
    reconnecting: false,
    room: null,
    error: null,
  });
  const clientRef = useRef<OnlineGameClient | null>(null);
  const bindingRef = useRef<ResumeBinding | null>(loadResumeBinding());
  const gameRevisionRef = useRef(0);
  const decisionIdRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intentionallyClosedRef = useRef(false);
  const effectIdRef = useRef(0);

  const resetRound = useCallback(() => {
    decisionIdRef.current = null;
    roundId.current = undefined;
    setRound(undefined);
    setCompleted(0);
    dispatch({ type: 'RESET' });
  }, []);

  const openingId = round?.steps ? round.id : undefined;
  const resumeDeal = useCallback(() => {
    if (openingId && roundId.current === openingId) setCompleted(1);
  }, [openingId]);
  const stepCount = round?.steps?.length ?? 0;
  useEffect(() => {
    if (!completed || completed >= stepCount) return;
    const timer = setTimeout(() => setCompleted(n => n + 1), 110);
    return () => clearTimeout(timer);
  }, [completed, stepCount, round?.id]);

  const acknowledgeDeal = useCallback(() => {
    const binding = bindingRef.current;
    if (!binding || !round?.steps || roundId.current !== round.id || !lobby.connected) return;
    try {
      clientRef.current?.send('opening_ready' as ClientCommandType, { roundId: round.id }, binding.roomId);
    } catch {
      // 断线重连后按服务端快照重新确认，未恢复时由房间超时推进。
    }
  }, [round, lobby.connected]);

  const enqueueEffect = useCallback((effect: Omit<GameEffect, 'id'>) => {
    dispatch({ type: 'SHOW_GAME_EFFECT', effect: { ...effect, id: ++effectIdRef.current } });
  }, []);

  const handleGameEvent = useCallback(
    (event: ProjectedGameEvent) => {
      switch (event.type) {
        case 'exchange_status':
          dispatch({ type: 'EXCHANGE_STATUS', rules: event.rules, submitted: event.submitted });
          break;
        case 'exchange_resolved':
          dispatch({
            type: 'EXCHANGE_RESOLVED',
            source: event.source,
            direction: event.direction,
            counts: event.counts,
            outgoing: event.outgoing,
            incoming: event.incoming,
          });
          break;
        case 'draw':
          dispatch({
            type: 'LOG_EVENT',
            player: event.player,
            action: 'draw',
            ...(event.card ? { card: event.card } : {}),
          });
          break;
        case 'discard':
          dispatch({
            type: 'LOG_EVENT',
            player: event.player,
            action: 'discard',
            card: event.card,
            beforeOnlineSync: true,
          });
          break;
        case 'peng':
          dispatch({ type: 'CLAIM_PENDING_DISCARD' });
          dispatch({ type: 'LOG_EVENT', player: event.player, action: 'peng', card: event.card });
          enqueueEffect({
            kind: 'peng',
            player: event.player,
            sourcePlayer: event.fromPlayer,
            card: event.card,
            detail: '碰牌成立',
          });
          break;
        case 'gang':
          if (event.gangType === 'ming') dispatch({ type: 'CLAIM_PENDING_DISCARD' });
          dispatch({
            type: 'LOG_EVENT',
            player: event.player,
            action:
              event.gangType === 'an'
                ? 'an_gang'
                : event.gangType === 'ming'
                  ? 'ming_gang'
                  : 'bu_gang',
            card: event.card,
          });
          enqueueEffect({
            kind: 'gang',
            gangType: event.gangType,
            player: event.player,
            sourcePlayer: event.fromPlayer,
            card: event.card,
            detail: event.gangType === 'an' ? '暗杠' : event.gangType === 'ming' ? '明杠' : '补杠',
          });
          break;
        case 'bao_ting':
          dispatch({ type: 'DECLARE_BAO_TING', player: event.player, shiSanLan: event.shiSanLan });
          enqueueEffect({ kind: 'bao_ting', player: event.player, card: event.card });
          break;
        case 'hu':
          if (!event.isSelfDraw) dispatch({ type: 'CLAIM_PENDING_DISCARD' });
          dispatch({
            type: 'LOG_EVENT',
            player: event.player,
            action: event.isSelfDraw ? 'zimo' : 'dian_pao_hu',
            card: event.card,
          });
          break;
        case 'chong_feng_ji':
          dispatch({
            type: 'MARK_SPECIAL_CHICKEN',
            chicken: { kind: 'chong_feng_ji', playerId: event.player, card: event.card, zone: 'revealed' },
          });
          enqueueEffect({
            kind: 'chong_feng_ji',
            player: event.player,
            card: event.card,
            detail: '无人响应 · 冲锋成立',
          });
          break;
        case 'responsibility_ji':
          dispatch({
            type: 'MARK_SPECIAL_CHICKEN',
            chicken: {
              kind: 'responsibility_ji',
              playerId: event.player,
              card: event.card,
              zone: event.claimType === 'hu' ? 'hand' : 'meld',
            },
          });
          enqueueEffect({
            kind: 'responsibility_ji',
            player: event.player,
            sourcePlayer: event.fromPlayer,
            card: event.card,
            detail:
              event.claimType === 'peng'
                ? '碰牌转移'
                : event.claimType === 'ming_gang'
                  ? '明杠转移'
                  : '胡牌认领',
          });
          break;
        case 'settlement':
          decisionIdRef.current = null;
          [
            ...winningEffects(event.result, createSeededRandom(event.seed)),
            ...settlementEffects(event.result),
          ].forEach(enqueueEffect);
          dispatch({ type: 'SETTLE', result: event.result });
          break;
        case 'game_started':
          resetRound();
          break;
      }
    },
    [enqueueEffect, resetRound],
  );

  const handleMessage = useCallback(
    (message: ServerMessageEnvelope) => {
      if (typeof message.gameRevision === 'number') gameRevisionRef.current = message.gameRevision;
      switch (message.type) {
        case 'room_created':
        case 'room_joined':
        case 'room_resumed': {
          const binding = message.payload as ResumeBinding;
          bindingRef.current = binding;
          saveResumeBinding(binding);
          setLobby((current) => ({ ...current, error: null, reconnecting: false }));
          break;
        }
        case 'room_state': {
          const room = message.payload as ReceivedRoomState;
          // 整场结束后才回到大厅，普通续局由 game_started 隔离每一局。
          if (room.status === 'waiting' && !room.scoreLedger?.games.length) resetRound();
          setLobby(current => ({ ...current, room, error: null }));
          break;
        }
        case 'state_sync': {
          const view = message.payload as PlayerGameView & { round?: OnlineRound };
          // 断线期间若错过 game_started，也必须隔离上一局的日志、特效与操作。
          if (roundId.current && view.round?.id !== roundId.current) resetRound();
          roundId.current = view.round?.id;
          setRound(view.round);
          decisionIdRef.current = view.pendingDecision?.decisionId ?? null;
          dispatch({ type: 'ONLINE_SYNC', view });
          break;
        }
        case 'decision_required': {
          const { snapshot } = message.payload as DecisionRequiredPayload;
          decisionIdRef.current = snapshot.decisionId;
          dispatch({ type: 'RECORD_SNAPSHOT', snapshot });
          dispatch({
            type: 'ACTION_REQUEST',
            player: snapshot.playerId,
            decisionId: snapshot.decisionId,
            available: snapshot.availableActions,
            mode: snapshot.phase,
          });
          break;
        }
        case 'game_event':
          handleGameEvent(message.payload as ProjectedGameEvent);
          break;
        case 'command_result': {
          const result = message.payload as CommandResultPayload;
          if (!result.accepted) {
            setLobby((current) => ({
              ...current,
              error: `操作未执行：${result.reason ?? '未知原因'}`,
            }));
            const binding = bindingRef.current;
            if (binding) clientRef.current?.send('request_sync', {}, binding.roomId);
          } else {
            setLobby((current) => ({ ...current, error: null }));
          }
          break;
        }
        case 'error':
          setLobby((current) => ({
            ...current,
            error: (message.payload as ErrorPayload).message,
          }));
          break;
      }
    },
    [handleGameEvent, resetRound],
  );

  const scheduleReconnect = useCallback(() => {
    if (intentionallyClosedRef.current || !bindingRef.current || reconnectTimerRef.current) return;
    setLobby((current) => ({ ...current, reconnecting: true }));
    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null;
      const binding = bindingRef.current;
      const client = clientRef.current;
      if (!binding || !client) return;
      void client
        .connect()
        .then(() =>
          client.send('resume_room', {
            roomCode: binding.roomCode,
            resumeToken: binding.resumeToken,
          }),
        )
        .catch(() => scheduleReconnect());
    }, 1_000);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    intentionallyClosedRef.current = false;
    const client = new OnlineGameClient({
      onMessage: handleMessage,
      onConnectionChange: (connected) => {
        setLobby((current) => ({
          ...current,
          connected,
          reconnecting: connected ? false : current.reconnecting,
        }));
        if (!connected) scheduleReconnect();
      },
    });
    clientRef.current = client;
    const binding = bindingRef.current;
    if (binding) {
      setLobby((current) => ({ ...current, reconnecting: true, error: null }));
      void client
        .connect()
        .then(() =>
          client.send('resume_room', {
            roomCode: binding.roomCode,
            resumeToken: binding.resumeToken,
          }),
        )
        .catch(() => scheduleReconnect());
    }
    return () => {
      intentionallyClosedRef.current = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      client.close();
      clientRef.current = null;
    };
  }, [enabled, handleMessage, scheduleReconnect]);

  const connect = useCallback(async () => {
    intentionallyClosedRef.current = false;
    const client = clientRef.current;
    if (!client) throw new Error('联机客户端尚未初始化');
    await client.connect();
    return client;
  }, []);

  const createRoom = useCallback(
    async (nickname: string, initialCoins?: number, roundLimit?: number, profile?: RuleProfile) => {
      setLobby((current) => ({ ...current, error: null }));
      const client = await connect();
      client.send('create_room', {
        nickname,
        ...(profile && roomRules(profile)),
        voicePack: loadSelfVoicePack(),
        ...(initialCoins === undefined ? {} : { initialCoins }),
        ...(roundLimit === undefined ? {} : { roundLimit }),
      });
    },
    [connect],
  );

  const joinRoom = useCallback(
    async (roomCode: string, nickname: string) => {
      setLobby((current) => ({ ...current, error: null }));
      const client = await connect();
      client.send('join_room', { roomCode, nickname, voicePack: loadSelfVoicePack() });
    },
    [connect],
  );

  const setReady = useCallback((ready: boolean) => {
    const binding = bindingRef.current;
    if (binding) clientRef.current?.send('set_ready', { ready }, binding.roomId);
  }, []);

  const addBot = useCallback((strategy: AgentStrategyProfile) => {
    const binding = bindingRef.current;
    if (binding) clientRef.current?.send('add_bot', { strategy }, binding.roomId);
  }, []);

  const removeBot = useCallback((playerId: PlayerId) => {
    const binding = bindingRef.current;
    if (binding) clientRef.current?.send('remove_bot', { playerId }, binding.roomId);
  }, []);

  const setSeatStrategy = useCallback((playerId: PlayerId, strategy: AgentStrategyProfile) => {
    const binding = bindingRef.current;
    if (binding) clientRef.current?.send('set_seat_strategy', { playerId, strategy }, binding.roomId);
  }, []);

  const setSeatVoice = useCallback((voicePack: VoicePackId) => {
    const binding = bindingRef.current;
    if (binding) {
      clientRef.current?.send(
        'set_seat_voice' as ClientCommandType,
        { voicePack },
        binding.roomId,
      );
    }
  }, []);

  const startGame = useCallback(() => {
    const binding = bindingRef.current;
    if (binding) clientRef.current?.send('start_game', {}, binding.roomId);
  }, []);

  const setGameRules = useCallback((rules: import('@engine/config/game').GameRules) => {
    const binding = bindingRef.current;
    if (binding) clientRef.current?.send('set_game_rules', { rules }, binding.roomId);
  }, []);

  const setExchangeRules = useCallback((rules: OpeningExchangeRules | null) => {
    const binding = bindingRef.current;
    if (binding) clientRef.current?.send('set_exchange_rules', { rules }, binding.roomId);
  }, []);

  const setInitialCoins = useCallback((initialCoins: number) => {
    const binding = bindingRef.current;
    if (binding) {
      clientRef.current?.send(
        'set_initial_coins' as ClientCommandType,
        { initialCoins },
        binding.roomId,
      );
    }
  }, []);

  const setRoundLimit = useCallback((roundLimit: number) => {
    const binding = bindingRef.current;
    if (binding) {
      clientRef.current?.send(
        'set_round_limit' as ClientCommandType,
        { roundLimit },
        binding.roomId,
      );
    }
  }, []);

  const continueSeries = useCallback((roundLimit: number) => {
    const binding = bindingRef.current;
    if (binding) {
      clientRef.current?.send(
        'continue_series' as ClientCommandType,
        { roundLimit },
        binding.roomId,
      );
    }
  }, []);

  const endSeries = useCallback(() => {
    const binding = bindingRef.current;
    if (binding) {
      clientRef.current?.send('end_series' as ClientCommandType, {}, binding.roomId);
    }
  }, []);

  const finishExchangeAnimation = useCallback(() => dispatch({ type: 'END_EXCHANGE_ANIMATION' }), []);

  // 牌桌原地准备：不再 RESET 回组队大厅，仅标记本家已准备，等全员就绪后服务端自动开局
  const rematch = useCallback(() => {
    const binding = bindingRef.current;
    if (!binding) return;
    clientRef.current?.send('set_ready', { ready: true }, binding.roomId);
  }, []);

  const performAction = useCallback((action: Action) => {
    const binding = bindingRef.current;
    const decisionId = decisionIdRef.current;
    const client = clientRef.current;
    if (!binding || decisionId === null || !client) return;
    decisionIdRef.current = null;
    dispatch({ type: 'ACTION_DONE' });
    client.submitAction(binding.roomId, decisionId, gameRevisionRef.current, action);
  }, []);

  const dismissGameEffect = useCallback((id: number) => {
    dispatch({ type: 'DISMISS_GAME_EFFECT', id });
  }, []);

  const leaveRoom = useCallback(() => {
    const binding = bindingRef.current;
    intentionallyClosedRef.current = true;
    if (binding) clientRef.current?.send('leave_room', {}, binding.roomId);
    clientRef.current?.close();
    bindingRef.current = null;
    clearResumeBinding();
    setLobby({ connected: false, reconnecting: false, room: null, error: null });
    resetRound();
  }, [resetRound]);

  return {
    state,
    round,
    resumeDeal,
    dealComplete: stepCount > 0 && completed >= stepCount,
    acknowledgeDeal,
    lobby,
    createRoom,
    joinRoom,
    setReady,
    addBot,
    removeBot,
    setSeatStrategy,
    setSeatVoice,
    startGame,
    setAIInterval(ms) {
      const binding = bindingRef.current;
      if (binding) clientRef.current?.send('set_ai_interval', { ms }, binding.roomId);
    },
    setTrusteeship(enabled) {
      const binding = bindingRef.current;
      if (binding) clientRef.current?.send('set_trusteeship', { enabled }, binding.roomId);
    },
    setExchangeRules,
    setInitialCoins,
    setRoundLimit,
    continueSeries,
    endSeries,
    setGameRules,
    setRuleProfile(profile) {
      const binding = bindingRef.current;
      if (!binding || !lobby.connected) throw new Error('连接已断开，请重连后再保存');
      clientRef.current?.send('set_game_rules', roomRules(profile), binding.roomId);
    },
    finishExchangeAnimation,
    rematch,
    performAction,
    dismissGameEffect,
    leaveRoom,
  };
}
