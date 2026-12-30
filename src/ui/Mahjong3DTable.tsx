import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cardEq, cardKey, cardName, type Card } from '@engine/types/card';
import type { Action } from '@engine/types/action';
import type { PlayerId } from '@engine/types/game';
import { validateExchangeCards } from '@engine/config/exchange';
import { expertExchange } from '@engine/agent/expert';
import type { LocalGameStartOptions } from '@rz-client/types/localGame';
import type { BaoTingDecision } from '@rz-client/state/interaction';

import GameStartPanel from '@rz-client/components/GameStartPanel';
import { PaperRulesDialog } from './paper/PaperRulesDialog';
import OnlineLobbyPanel from '@rz-client/components/OnlineLobbyPanel';
import TableTool from '@rz-client/components/TableTool';
import TableSettingsDialog from '@rz-client/components/TableSettingsDialog';
import RulesGuidePanel from '@rz-client/components/RulesGuidePanel';
import SnapshotPanel from '@rz-client/components/SnapshotPanel';
import DebugTilePicker from '@rz-client/components/DebugTilePicker';
import ExitGameDialog from '@rz-client/components/ExitGameDialog';
import ActionBar from '@rz-client/components/ActionBar';
import AIDecisionDock from '@rz-client/components/AIDecisionDock';
import TingStatusHint from '@rz-client/components/TingStatusHint';
import ScoreLedgerModal from '@rz-client/components/ScoreLedgerModal';
import SettlementModal from '@rz-client/components/SettlementModal';
import { GAME_EFFECT_CONFIG, GAME_EFFECT_PLAYBACK_RATE } from '@rz-client/components/gameEffectConfig';
import { TableSeats } from '@rz-client/components/TableSeats';

import {
  computeInteractionDerived,
  computeSettlementVisuals,
  computeTingAnalysis,
  resolveTableSide,
} from '../core/selectors';
import {
  createUniformCoins,
  loadConfiguredInitialCoins,
  loadSessionPlayerCoins,
  normalizeCoinsAmount,
  saveConfiguredInitialCoins,
  saveSessionPlayerCoins,
  zeroPlayerCoins,
  type PlayerCoinsMap,
  type StoredPlayerCoinsSession,
} from '../core/playerCoins';
import { resolveNextDealerFromSettlement, rollPoints, wallCut } from '../core/roundOpening';
import { VOICE_PACK_OPTIONS, type VoicePackId } from '../core/voicePacks';
import { TileIdentityTracker } from '../core/tileMapper';
import type { CameraViewMode, TableSide, TileInteractionMeta, TileSizeMode } from '../core/types';
import { readUrlRoomCode, useTableSession } from '../core/useTableSession';
import type { MahjongWorld } from '../world/MahjongWorld';
import TableLoading from './loading/TableLoading';
import { randomLoadingTheme } from './loading/theme';
import {
  DEFAULT_ROUND_LIMIT,
  OnlineRoundLimitField,
  OnlineSeriesActionsPortal,
  normalizeRoundLimit,
} from './OnlineSeriesControls';
import './hud.css';
import { PaperLobby } from './paper/PaperLobby';
import { PaperLedger, PaperExit } from './paper/PaperDialogs';
import PaperHud, { type TablePopup } from './paper/PaperHud';
import { Tile } from './paper/art';
import shell from '@rz-client/components/dialogShell.module.css';
import './paper/controls.css';

const COIN_PRESETS = [100, 200, 500, 1000] as const;

function InitialCoinsPortalField({
  value,
  onChange,
  variant,
}: {
  value: number;
  onChange: (next: number) => void;
  variant: 'start' | 'lobby';
}) {
  const [slot] = useState(() => document.createElement('div'));
  useLayoutEffect(() => {
    if (variant !== 'start') return;
    const form = document.querySelector('form[aria-label="入座 · 开局"]');
    const actions = form?.firstElementChild;
    if (actions) {
      actions.after(slot);
    }
    return () => slot.remove();
  }, [slot, variant]);

  const content = (
    <div className={`rz3d-coin-config ${variant === 'lobby' ? 'is-lobby' : 'is-start'}`}>
      <div className="rz3d-coin-config-head">
        <label htmlFor={`rz3d-init-coins-${variant}`}>
          <span className="rz3d-coin-icon" aria-hidden="true" />
          初始金币
        </label>
        <small>默认 200 · 主动退出游戏清零</small>
      </div>
      <div className="rz3d-coin-config-controls">
        <input
          id={`rz3d-init-coins-${variant}`}
          type="number"
          min={0}
          max={999999}
          step={50}
          value={value}
          aria-label="初始金币数量"
          onChange={(e) => onChange(normalizeCoinsAmount(e.target.value, 0))}
        />
        <div className="rz3d-coin-presets" role="group" aria-label="初始金币快捷选择">
          {COIN_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={value === preset ? 'is-active' : ''}
              onClick={() => onChange(preset)}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return variant === 'start' ? createPortal(content, slot) : content;
}

interface PendingAction {
  action: Action;
  decisionId: number | null;
  handIndex?: number;
}

type HudStyle = 'paper' | 'classic';
const HUD_STYLE_KEY = 'rz3d-hud-style';

function readHudStyle(): HudStyle {
  try {
    return localStorage.getItem(HUD_STYLE_KEY) === 'classic' ? 'classic' : 'paper';
  } catch {
    return 'paper';
  }
}

function signedScore(score: number): string {
  return `${score > 0 ? '+' : ''}${score}`;
}

const COMPACT_SEATS_QUERY = '(max-width: 1200px), (max-height: 560px)';
const OTHER_SEAT_SPECS = [
  { side: 2 as const, posCls: 'rz3d-seat-top', sideLabel: '对家' },
  { side: 3 as const, posCls: 'rz3d-seat-left', sideLabel: '左家' },
  { side: 1 as const, posCls: 'rz3d-seat-right', sideLabel: '右家' },
];

export default function Mahjong3DTable() {
  const session = useTableSession();
  const [hudStyle, setHudStyle] = useState(readHudStyle);
  const paper = hudStyle === 'paper';
  const {
    supportsOnlineMode,
    isOnline,
    showOnlineLobby,
    state,
    local,
    online,
    room,
    seat,
    aiHint,
    canRequestHint,
    requestAIHint,
    trusteeshipEnabled,
    trusteeshipThinking,
    setTrusteeshipEnabled,
    performAction,
    dismissGameEffect,
    scoringRules,
    chickenRules,
    gameRules,
    openingExchange,
    ruleName,
    scoreLedger,
    clearScoreLedger,
    roomNames,
    setOnlineSeatStrategy,
    seatVoices,
    selfVoicePack,
    setLocalSeatVoice,
    setOnlineSelfVoice,
    enterOnlineMode,
    exitOnlineMode,
    leaveOnlineRoom,
  } = session;
  const {
    getDebugWallCards,
    debugSwapCard,
    aiDecisionConfig,
    playerDecisionConfigs,
    setPlayerDecisionConfig,
    aiActionIntervalMs,
    setAIActionIntervalMs,
    noShuffleEnabled,
    setNoShuffleEnabled,
    startNewGame,
    resumeDeal: resumeLocalDeal,
    rematchLocalGame,
    returnToStart,
  } = local;
  const urlRoomCode = useMemo(() => readUrlRoomCode(), []);

  const [shuffling, setShuffling] = useState(false);
  const [tilesFlying, setTilesFlying] = useState(false);
  const [effectBusy, setEffectBusy] = useState(false);
  const tilesFlyingRef = useRef(false);
  const effectBusyRef = useRef(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const pendingActionRef = useRef<PendingAction | null>(null);
  const handleTileFlightChange = useCallback((active: boolean) => {
    tilesFlyingRef.current = active;
    setTilesFlying(active);
  }, []);
  const handleEffectBusyChange = useCallback((busy: boolean) => {
    effectBusyRef.current = busy;
    setEffectBusy(busy);
  }, []);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsButtonRef = useRef<HTMLButtonElement>(null);
  const [compactSeats, setCompactSeats] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(COMPACT_SEATS_QUERY).matches
      : false,
  );
  const [seatsExpanded, setSeatsExpanded] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraViewMode>('play');
  const [tileSize, setTileSize] = useState<TileSizeMode>(() => {
    try {
      return window.localStorage.getItem('rz-mahjong-tile-size') === 'standard'
        ? 'standard'
        : 'large';
    } catch {
      return 'large';
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('rz-mahjong-tile-size', tileSize);
    } catch {
      // ignore storage failure
    }
  }, [tileSize]);

  const [hoveredHandCard, setHoveredHandCard] = useState<Card | null>(null);
  const [openPopup, setOpenPopup] = useState<TablePopup | null>(null);
  const [guideTrigger, setGuideTrigger] = useState<HTMLButtonElement | null>(null);

  const togglePopup = useCallback((popup: TablePopup) => {
    setOpenPopup((cur) => (cur === popup ? null : popup));
  }, []);
  const closePopup = useCallback(() => setOpenPopup(null), []);
  const toolsExpanded = toolsOpen || openPopup === 'snapshot';
  const closeTools = useCallback(() => {
    setToolsOpen(false);
    setOpenPopup((cur) => (cur === 'snapshot' ? null : cur));
  }, []);

  // 报听三步门控选择状态
  const [baoTingChoice, setBaoTingChoice] = useState<{
    promptRevision: number;
    value: BaoTingDecision;
  }>({ promptRevision: -1, value: 'offered' });

  // 开局换三张选中索引状态
  const [exchangeSelected, setExchangeSelected] = useState<number[]>([]);
  const [exchangeError, setExchangeError] = useState<string>('');
  useEffect(() => {
    if (!state.exchange) {
      setExchangeSelected([]);
      setExchangeError('');
    }
  }, [state.exchange]);

  // 单机搓牌调试状态
  const [debugSwapEnabled, setDebugSwapEnabled] = useState(false);
  const [debugReplaceIndex, setDebugReplaceIndex] = useState<number | null>(null);
  const [debugWallCards, setDebugWallCards] = useState<Card[]>([]);
  const [debugSwapError, setDebugSwapError] = useState<string | null>(null);

  // 无头派生数据计算
  const interaction = useMemo(
    () => computeInteractionDerived(state, trusteeshipEnabled, baoTingChoice, aiHint, isOnline),
    [state, trusteeshipEnabled, baoTingChoice, aiHint, isOnline],
  );

  const ting = useMemo(
    () =>
      computeTingAnalysis(
        state,
        interaction,
        scoringRules,
        chickenRules,
        hoveredHandCard,
      ),
    [state, interaction, scoringRules, chickenRules, hoveredHandCard],
  );

  const settlementVisuals = useMemo(() => computeSettlementVisuals(state), [state]);

  useEffect(() => {
    if (interaction.canDebugSwap) return;
    setDebugSwapEnabled(false);
    setDebugReplaceIndex(null);
    setDebugSwapError(null);
    setOpenPopup((cur) => (cur === 'debug' ? null : cur));
  }, [interaction.canDebugSwap]);

  const seriesFinished = Boolean(isOnline && room?.seriesFinished);

  useEffect(() => {
    setOpenPopup((cur) => {
      if (cur === 'guide') return cur;
      if (settlementVisuals.settlementReady) {
        return seriesFinished ? 'score' : 'settlement';
      }
      return cur === 'settlement' ? null : cur;
    });
  }, [settlementVisuals.settlementReady, seriesFinished]);

  useEffect(() => {
    if (!ting.currentTingHint) {
      setOpenPopup((cur) => (cur === 'ting' ? null : cur));
    }
  }, [ting.currentTingHint]);

  const [prepared, setPrepared] = useState<{
    world: MahjongWorld;
    TableEffects: typeof import('./TableEffects').default;
  }>();
  const preparedWorld = prepared?.world;
  const [progress, setProgress] = useState(0);
  const [preloadFailed, setPreloadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loadingTheme, setLoadingTheme] = useState(randomLoadingTheme);
  const [backgroundLoad, setBackgroundLoad] = useState(false);
  const [queuedStart, setQueuedStart] = useState<LocalGameStartOptions | null>(null);
  const tableInactive = !preparedWorld || showOnlineLobby || (!isOnline && state.phase === 'idle');

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(COMPACT_SEATS_QUERY);
    const sync = () => {
      setCompactSeats(mq.matches);
      if (!mq.matches) setSeatsExpanded(false);
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (tableInactive) {
      setOpenPopup(null);
      setToolsOpen(false);
      setSeatsExpanded(false);
      setCameraMode('play');
    }
  }, [tableInactive]);

  // ESC 关闭轻量弹层
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (debugSwapEnabled && !openPopup) setDebugSwapEnabled(false);
      if (openPopup === 'snapshot' || openPopup === 'ting' || openPopup === 'hint' || openPopup === 'debug') {
        setOpenPopup(null);
      }
      if (seatsExpanded) {
        setSeatsExpanded(false);
      }
      if (toolsOpen && !openPopup) {
        closeTools();
        toolsButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openPopup, seatsExpanded, toolsOpen, closeTools, debugSwapEnabled]);

  // 108 实体麻将牌持久化追踪器与 Three.js 世界挂载
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<MahjongWorld | null>(null);
  const trackerRef = useRef(new TileIdentityTracker());

  const animationBusy =
    shuffling ||
    state.phase === 'dealing' ||
    Boolean(state.exchangeAnimation) ||
    state.gameEffects.length > 0 ||
    effectBusy ||
    tilesFlying;

  const isAnimationBusyNow = useCallback(
    () =>
      shuffling ||
      state.phase === 'dealing' ||
      Boolean(state.exchangeAnimation) ||
      state.gameEffects.length > 0 ||
      effectBusyRef.current ||
      tilesFlyingRef.current ||
      Boolean(worldRef.current?.isTileAnimationActive()),
    [shuffling, state.phase, state.exchangeAnimation, state.gameEffects.length],
  );

  const executeAction = useCallback((action: Action, handIndex?: number) => {
    if (handIndex !== undefined && (action.type === 'discard' || action.type === 'bao_ting')) {
      trackerRef.current.noteDiscard(handIndex, action.card);
    }
    performAction(action);
  }, [performAction]);

  // 动画播放完成之前，前端将出牌/动作挂起；待动画完全结束后再提交给引擎
  const submitAction = useCallback(
    (action: Action, handIndex?: number) => {
      if (isAnimationBusyNow()) {
        if (pendingActionRef.current) return;
        const queued = { action, handIndex, decisionId: state.decisionId };
        pendingActionRef.current = queued;
        setPendingAction(queued);
        setHoveredHandCard(null);
        return;
      }
      executeAction(action, handIndex);
    },
    [isAnimationBusyNow, executeAction, state.decisionId],
  );

  useEffect(() => {
    if (tableInactive) {
      pendingActionRef.current = null;
      setPendingAction(null);
      return;
    }
    const pending = pendingActionRef.current;
    if (!pending) return;

    const validForExchange =
      pending.action.type === 'exchange' && Boolean(state.exchange) && !state.exchangeAnimation;
    const validForDecision =
      pending.action.type !== 'exchange' &&
      !trusteeshipEnabled &&
      state.waitingForHuman &&
      state.decisionId === pending.decisionId;

    if (!validForExchange && !validForDecision) {
      pendingActionRef.current = null;
      setPendingAction(null);
      return;
    }

    if (animationBusy || worldRef.current?.isTileAnimationActive()) return;

    pendingActionRef.current = null;
    setPendingAction(null);
    executeAction(pending.action, pending.handIndex);
  }, [
    animationBusy,
    tableInactive,
    trusteeshipEnabled,
    state.waitingForHuman,
    state.decisionId,
    state.exchange,
    state.exchangeAnimation,
    pendingAction,
    executeAction,
  ]);

  // 保持最新动作回调供 Three.js 射线事件读取，避免频繁重绑 WebGL
  const triggerHandlerRef = useRef<(meta: TileInteractionMeta) => void>(() => {});
  triggerHandlerRef.current = (meta: TileInteractionMeta) => {
    if (!meta.canPlay || pendingActionRef.current) return;
    if (meta.mode === 'debug') {
      if (!debugSwapEnabled || !interaction.canDebugSwap) return;
      setDebugReplaceIndex(meta.handIndex);
      setDebugWallCards(getDebugWallCards());
      setDebugSwapError(null);
      setOpenPopup('debug');
      return;
    }
    if (debugSwapEnabled) return;
    if (meta.mode === 'exchange') {
      setExchangeError('');
      setExchangeSelected((prev) =>
        prev.includes(meta.handIndex)
          ? prev.filter((idx) => idx !== meta.handIndex)
          : [...prev, meta.handIndex],
      );
      return;
    }
    if (meta.mode === 'bao_ting') {
      const act = interaction.baoTingActions.find((a) => cardEq(a.card, meta.card));
      if (act) submitAction(act, meta.handIndex);
      return;
    }
    const discardAct = interaction.legalDiscards.find((a) => cardEq(a.card, meta.card));
    if (discardAct) submitAction(discardAct, meta.handIndex);
  };

  useEffect(() => {
    let cancelled = false;
    let world: MahjongWorld | undefined;
    const prepare = async () => {
      try {
        setProgress(5);
        // 先绘制大厅和进度，再并行加载 WebGL 与特效。两者就绪后一起挂载。
        const [{ MahjongWorld }, { default: TableEffects }] = await Promise.all([
          import('../world/MahjongWorld'), import('./TableEffects'),
        ]);
        if (cancelled) return;
        world = new MahjongWorld({
          onHoverCardChange: setHoveredHandCard,
          onTileTrigger: (meta) => triggerHandlerRef.current(meta),
          onTileFlightChange: handleTileFlightChange,
        });
        await world.preload(percent => {
          if (!cancelled) setProgress(percent);
        });
        if (!cancelled) setPrepared({ world, TableEffects });
      } catch (error) {
        if (cancelled) return;
        console.error('牌桌初始化失败', error);
        setPreloadFailed(true);
      }
    };
    // 首屏先绘制菜单，StrictMode 试挂载时也不会重复创建 WebGL 上下文。
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => void prepare());
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      world?.dispose();
    };
  }, [attempt, handleTileFlightChange]);

  useLayoutEffect(() => {
    if (tableInactive) {
      setHoveredHandCard(null);
      setShuffling(false);
      tilesFlyingRef.current = false;
      setTilesFlying(false);
      effectBusyRef.current = false;
      setEffectBusy(false);
      pendingActionRef.current = null;
      setPendingAction(null);
      trackerRef.current.reset();
      return;
    }

    const host = canvasHostRef.current;
    if (!host || !preparedWorld) return;
    preparedWorld.attach(host, paper);
    preparedWorld.setCameraMode(cameraMode);
    preparedWorld.setTileSize(tileSize);
    worldRef.current = preparedWorld;

    return () => {
      preparedWorld.detach();
      worldRef.current = null;
    };
  }, [tableInactive, preparedWorld]);

  useLayoutEffect(() => {
    if (!tableInactive) preparedWorld?.setPaperHud(paper);
  }, [preparedWorld, tableInactive, paper]);

  useEffect(() => {
    worldRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

  useEffect(() => {
    worldRef.current?.setTileSize(tileSize);
  }, [tileSize]);

  const onlineRound = isOnline ? online.round : undefined;
  const resumeDeal = isOnline ? online.resumeDeal : resumeLocalDeal;
  const dealerId = state.settlement?.dealer ?? onlineRound?.dealer ?? state.opening?.dealer ?? state.snapshots.at(-1)?.dealer;
  const dealerSide = dealerId === undefined ? null :
    resolveTableSide(state.players.map(p => p.id), state.selfPlayerId, dealerId);
  const points = onlineRound?.points ?? (state.opening && rollPoints(state.opening.seed));
  const cut = useMemo(() => points !== undefined && dealerSide !== null
    ? wallCut(dealerSide, points) : undefined, [dealerSide, points]);
  const rolling = state.phase === 'dealing' && state.players.every(p => p.handCount === 0);

  // 将派生状态同步推送至 3D 物理牌池与中央罗盘
  const descriptors = useMemo(
    () =>
      shuffling ? [] : trackerRef.current.buildDescriptors({
        state,
        cut,
        interaction,
        ting,
        chickenRules: settlementVisuals.chickenHighlightRules,
        showChickenHighlights: Boolean(settlementVisuals.highlightMode),
        hoveredHandCard,
        exchangeSelectedIndices: exchangeSelected,
        debugSwapEnabled,
      }),
    [
      shuffling,
      cut,
      state,
      interaction,
      ting,
      settlementVisuals.chickenHighlightRules,
      settlementVisuals.highlightMode,
      hoveredHandCard,
      exchangeSelected,
      debugSwapEnabled,
    ],
  );

  useEffect(() => {
    if (shuffling) return;
    const world = worldRef.current;
    if (!world || tableInactive) return;

    const activeIds = state.players.map((p) => p.id);
    const activeSide: TableSide | null =
      state.currentPlayer !== null && !settlementVisuals.hasSettlement
        ? resolveTableSide(activeIds, state.selfPlayerId, state.currentPlayer)
        : null;

    const currentSeatName =
      state.currentPlayer !== null
        ? (isOnline
            ? room?.seats.find((s) => s?.playerId === state.currentPlayer)?.nickname
            : undefined) ??
          state.players.find((p) => p.id === state.currentPlayer)?.name ??
          ''
        : '';

    const statusLabel =
      rolling
        ? '庄家掷骰'
        : state.phase === 'dealing'
        ? (isOnline && online.dealComplete ? '等待其他玩家' : '正在发牌')
        : state.exchange || state.exchangeAnimation
        ? '开局换牌'
        : settlementVisuals.hasSettlement
        ? '本局结束'
        : interaction.turnPrompt ??
          (state.currentPlayer !== null ? `${currentSeatName}思考` : '对局中');

    const fanJiSpotlight = Boolean(
      state.gameEffects[0]?.kind === 'fan_ji' || state.gameEffects[0]?.kind === 'catch_ji',
    );

    const currentEffect = state.gameEffects[0];
    const baoTingCue = currentEffect?.kind === 'bao_ting' && !settlementVisuals.hasSettlement
      ? {
          id: currentEffect.id,
          side: resolveTableSide(activeIds, state.selfPlayerId, currentEffect.player),
          duration: GAME_EFFECT_CONFIG.bao_ting.duration / GAME_EFFECT_PLAYBACK_RATE / 1000,
        }
      : undefined;

    world.syncWorld({
      descriptors,
      wallRemaining: state.wallRemaining,
      activeSide,
      dealerSide,
      statusLabel,
      rolling,
      seaActive:
        interaction.seaActive ||
        currentEffect?.kind === 'sea_draw' ||
        currentEffect?.kind === 'sea_discard',
      fanJiSpotlight,
      baoTingCue,
    });
  }, [
    descriptors,
    dealerSide,
    rolling,
    tileSize,
    state.phase,
    online.dealComplete,
    tableInactive,
    isOnline,
    room?.seats,
    state.players,
    state.selfPlayerId,
    state.currentPlayer,
    state.wallRemaining,
    state.exchange,
    state.exchangeAnimation,
    shuffling,
    state.settlement,
    state.gameEffects,
    interaction.turnPrompt,
    interaction.seaActive,
    settlementVisuals.hasSettlement,
  ]);

  // BEGIN_DEAL 已经摆好完整牌墙。只暂停展示队列，实际发牌顺序由引擎决定。
  useEffect(() => {
    if (tableInactive || shuffling || !rolling || !cut || dealerSide === null) return;
    worldRef.current?.rollDie(dealerSide, cut.points, resumeDeal);
  }, [tableInactive, shuffling, rolling, cut, dealerSide, resumeDeal]);

  // 等最后一批手牌落定，再通知服务端开放换牌/出牌。
  useEffect(() => {
    if (!isOnline || tableInactive || shuffling || !online.dealComplete || tilesFlying) return;
    const timer = setTimeout(() => {
      if (!worldRef.current?.isTileAnimationActive()) online.acknowledgeDeal();
    }, 120);
    return () => clearTimeout(timer);
  }, [isOnline, tableInactive, shuffling, online.dealComplete, tilesFlying, online.acknowledgeDeal]);

  // 后台挂起期间房间可能已超时开局，丢弃未完成的本地演出。
  const openingId = onlineRound?.steps ? onlineRound.id : undefined;
  useLayoutEffect(() => {
    if (!openingId) return;
    setHoveredHandCard(null);
    pendingActionRef.current = null;
    setPendingAction(null);
    return () => {
      worldRef.current?.cancelOpening();
      setShuffling(false);
    };
  }, [openingId]);

  const [configuredInitialCoins, setConfiguredInitialCoins] = useState<number>(() =>
    loadConfiguredInitialCoins(),
  );
  const [configuredRoundLimit, setConfiguredRoundLimit] = useState<number>(() => {
    if (typeof window === 'undefined') return DEFAULT_ROUND_LIMIT;
    try {
      const saved = window.localStorage.getItem('rz3d-round-limit-config');
      return saved === null ? DEFAULT_ROUND_LIMIT : normalizeRoundLimit(saved);
    } catch {
      return DEFAULT_ROUND_LIMIT;
    }
  });
  const handleChangeRoundLimit = useCallback((next: number) => {
    const normalized = normalizeRoundLimit(next);
    setConfiguredRoundLimit(normalized);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('rz3d-round-limit-config', String(normalized));
      } catch {
        // ignore storage failure
      }
    }
  }, []);
  const [coinsSession, setCoinsSession] = useState<StoredPlayerCoinsSession>(() =>
    loadSessionPlayerCoins(),
  );
  const [liveCoinDeltas, setLiveCoinDeltas] = useState<PlayerCoinsMap | null>(null);
  const prevOnlineStatusRef = useRef<string | null>(null);

  const handleChangeInitialCoins = useCallback((next: number) => {
    const saved = saveConfiguredInitialCoins(next);
    setConfiguredInitialCoins(saved);
  }, []);

  const initCoinsForNewGame = useCallback(
    (amount: number) => {
      const normalized = normalizeCoinsAmount(amount);
      const next: StoredPlayerCoinsSession = {
        initialCoins: normalized,
        balances: createUniformCoins(normalized),
        settledRoundId: null,
      };
      saveSessionPlayerCoins(next);
      setCoinsSession(next);
      setLiveCoinDeltas(null);
    },
    [],
  );

  const clearCoinsOnExit = useCallback(() => {
    const cleared: StoredPlayerCoinsSession = {
      initialCoins: configuredInitialCoins,
      balances: zeroPlayerCoins(),
      settledRoundId: null,
    };
    saveSessionPlayerCoins(cleared);
    setCoinsSession(cleared);
    setLiveCoinDeltas(null);
    worldRef.current?.syncCoinStacks({});
  }, [configuredInitialCoins]);

  // 累计本人总得分
  const cumulativeSelfScore = useMemo(
    () => scoreLedger.games.reduce((total, game) => total + game.scores[state.selfPlayerId], 0),
    [scoreLedger.games, state.selfPlayerId],
  );

  const displayedCoins: PlayerCoinsMap = useMemo(
    () => ({
      0: coinsSession.balances[0] + (liveCoinDeltas?.[0] ?? 0),
      1: coinsSession.balances[1] + (liveCoinDeltas?.[1] ?? 0),
      2: coinsSession.balances[2] + (liveCoinDeltas?.[2] ?? 0),
      3: coinsSession.balances[3] + (liveCoinDeltas?.[3] ?? 0),
    }),
    [coinsSession.balances, liveCoinDeltas],
  );

  // 一炮多响判定必须在所有早期 return 之前调用，保证 React Hooks 顺序稳定
  const dianPaoWinners = useMemo(() => {
    const winners = new Set<PlayerId>();
    if (state.settlement?.paymentType === 'dianpao') {
      for (const id of state.settlement.huPlayers ?? []) winners.add(id);
    }
    for (const entry of state.logEntries) {
      if (entry.action === 'dian_pao_hu') winners.add(entry.player);
    }
    for (const effect of state.gameEffects) {
      if (effect.kind === 'hu' && effect.sourcePlayer !== undefined) winners.add(effect.player);
    }
    return [...winners];
  }, [state.settlement, state.logEntries, state.gameEffects]);

  // 联机房间金币权威同步：开局前/对局中/重连时直接对齐服务端 room.seatCoins
  useEffect(() => {
    if (!isOnline || !room?.seatCoins) return;
    if (room.status === 'settled' && !settlementVisuals.settlementReady) return;
    const roomBalances: PlayerCoinsMap = {
      0: room.seatCoins[0] ?? room.initialCoins ?? configuredInitialCoins,
      1: room.seatCoins[1] ?? room.initialCoins ?? configuredInitialCoins,
      2: room.seatCoins[2] ?? room.initialCoins ?? configuredInitialCoins,
      3: room.seatCoins[3] ?? room.initialCoins ?? configuredInitialCoins,
    };
    const nextInit = room.initialCoins ?? configuredInitialCoins;
    setCoinsSession((cur) => {
      if (
        cur.initialCoins === nextInit &&
        cur.balances[0] === roomBalances[0] &&
        cur.balances[1] === roomBalances[1] &&
        cur.balances[2] === roomBalances[2] &&
        cur.balances[3] === roomBalances[3]
      ) {
        return cur;
      }
      const synced: StoredPlayerCoinsSession = {
        initialCoins: nextInit,
        balances: roomBalances,
        settledRoundId: cur.settledRoundId,
      };
      saveSessionPlayerCoins(synced);
      return synced;
    });
  }, [
    isOnline,
    room?.status,
    room?.initialCoins,
    room?.seatCoins,
    settlementVisuals.settlementReady,
    configuredInitialCoins,
  ]);

  // 先收起上一局的实体牌，再允许新一局的快照同步到桌面。
  useLayoutEffect(() => {
    if (!isOnline || !room) {
      prevOnlineStatusRef.current = null;
      return;
    }
    const prevStatus = prevOnlineStatusRef.current;
    prevOnlineStatusRef.current = room.status;
    if (prevStatus === 'settled' && room.status === 'playing' && !tableInactive && worldRef.current && !shuffling) {
      setOpenPopup(null);
      setLiveCoinDeltas(null);
      setShuffling(true);
      const count = (room.gameRules?.allowedSuits.length ?? state.gameRules?.allowedSuits.length ?? 3) * 36;
      const wall = trackerRef.current.fullWall(count);
      worldRef.current.shuffle(wall, !noShuffleEnabled, () => {
        setShuffling(false);
      });
    }
  }, [
    isOnline,
    room,
    tableInactive,
    shuffling,
    noShuffleEnabled,
    state.gameRules?.allowedSuits.length,
  ]);

  // 本局结算演出完成后，将净增减正式落账到各玩家金币余额（联机优先采用服务端权威余额）
  useEffect(() => {
    if (!state.settlement || !settlementVisuals.settlementReady) return;
    const roundKey = [
      state.settlement.dealer,
      state.settlement.huPlayer ?? 'liuju',
      state.settlement.totals[0],
      state.settlement.totals[1],
      state.settlement.totals[2],
      state.settlement.totals[3],
      state.logEntries.length,
    ].join(':');
    if (coinsSession.settledRoundId === roundKey) return;

    const totals = state.settlement.totals;
    const nextBalances: PlayerCoinsMap =
      isOnline && room?.seatCoins
        ? {
            0: room.seatCoins[0] ?? coinsSession.balances[0] + totals[0],
            1: room.seatCoins[1] ?? coinsSession.balances[1] + totals[1],
            2: room.seatCoins[2] ?? coinsSession.balances[2] + totals[2],
            3: room.seatCoins[3] ?? coinsSession.balances[3] + totals[3],
          }
        : {
            0: coinsSession.balances[0] + totals[0],
            1: coinsSession.balances[1] + totals[1],
            2: coinsSession.balances[2] + totals[2],
            3: coinsSession.balances[3] + totals[3],
          };
    const nextSession: StoredPlayerCoinsSession = {
      initialCoins: isOnline && room?.initialCoins !== undefined ? room.initialCoins : coinsSession.initialCoins,
      balances: nextBalances,
      settledRoundId: roundKey,
    };
    saveSessionPlayerCoins(nextSession);
    setCoinsSession(nextSession);
    setLiveCoinDeltas(null);
  }, [
    isOnline,
    room?.seatCoins,
    room?.initialCoins,
    state.settlement,
    settlementVisuals.settlementReady,
    state.logEntries.length,
    coinsSession,
  ]);

  // 同步四家桌面 3D 金币堆
  useEffect(() => {
    const world = worldRef.current;
    if (!world || tableInactive) return;
    const ids = state.players.map((p) => p.id);
    const bySide: Partial<Record<TableSide, number>> = {};
    for (const p of state.players) {
      const side = resolveTableSide(ids, state.selfPlayerId, p.id);
      bySide[side] = displayedCoins[p.id];
    }
    world.syncCoinStacks(bySide);
  }, [tableInactive, state.players, state.selfPlayerId, displayedCoins]);

  useEffect(() => {
    if (!queuedStart) return;
    if (isOnline || state.phase !== 'idle') {
      setQueuedStart(null);
      return;
    }
    if (!preparedWorld) return;
    setQueuedStart(null);
    initCoinsForNewGame(configuredInitialCoins);
    void startNewGame(queuedStart);
  }, [
    queuedStart,
    preparedWorld,
    isOnline,
    state.phase,
    initCoinsForNewGame,
    configuredInitialCoins,
    startNewGame,
  ]);

  const canBrowseLobby = showOnlineLobby || (!isOnline && state.phase === 'idle');
  const preparation = !preparedWorld && (
    <TableLoading
      key={attempt}
      theme={loadingTheme}
      progress={progress}
      failed={preloadFailed}
      compact={backgroundLoad && canBrowseLobby && !queuedStart}
      queued={Boolean(queuedStart)}
      onExpand={() => setBackgroundLoad(false)}
      onDismiss={canBrowseLobby ? () => {
        setQueuedStart(null);
        setBackgroundLoad(true);
      } : undefined}
      onRetry={() => {
        setProgress(0);
        setPreloadFailed(false);
        setBackgroundLoad(false);
        setLoadingTheme(randomLoadingTheme());
        setAttempt(n => n + 1);
      }}
    />
  );

  // --- 联机等待大厅（创建 / 加入房间 / 席位准备 / 规则配置） ---
  if (showOnlineLobby) {
    const host = room?.seats[room.selfPlayerId]?.isHost;
    const configuration = (
      <>
        <InitialCoinsPortalField
          value={room?.initialCoins ?? configuredInitialCoins}
          onChange={(next) => {
            if (!room || host) {
              handleChangeInitialCoins(next);
            }
            if (room && host) {
              online.setInitialCoins(next);
            }
          }}
          variant="lobby"
        />
        <OnlineRoundLimitField
          value={room?.roundLimit ?? configuredRoundLimit}
          readOnly={Boolean(room && !host)}
          onChange={(next) => {
            if (!room || host) {
              handleChangeRoundLimit(next);
            }
            if (room && host) {
              online.setRoundLimit(next);
            }
          }}
        />
      </>
    );
    if (paper) return (
      <>
        {preparation}
        <PaperLobby online={online} invite={urlRoomCode} coins={configuredInitialCoins} rounds={configuredRoundLimit}
          onExit={() => {
            clearCoinsOnExit();
            if (room) leaveOnlineRoom();
            else exitOnlineMode();
          }}>
          {configuration}
        </PaperLobby>
      </>
    );
    return (
      <div className="rz3d-lobby-backdrop">
        {preparation}
        {!room && urlRoomCode && (
          <div className="rz3d-lobby-invite-banner" role="status">
            <span>链接邀请房间码：<strong>{urlRoomCode}</strong></span>
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(urlRoomCode)}
            >
              复制房号
            </button>
          </div>
        )}
        {configuration}
        <OnlineLobbyPanel
          lobby={online.lobby}
          onCreateRoom={(nickname) =>
            online.createRoom(nickname, configuredInitialCoins, configuredRoundLimit)
          }
          onJoinRoom={online.joinRoom}
          onReady={online.setReady}
          onAddBot={online.addBot}
          onRemoveBot={online.removeBot}
          onSetSeatStrategy={online.setSeatStrategy}
          onStart={online.startGame}
          onSetGameRules={online.setGameRules}
          onSetExchangeRules={online.setExchangeRules}
          onSetAIInterval={online.setAIInterval}
          onLeave={() => {
            clearCoinsOnExit();
            leaveOnlineRoom();
          }}
          onBack={() => {
            clearCoinsOnExit();
            exitOnlineMode();
          }}
        />
      </div>
    );
  }

  // --- 开局首页大厅（100% 原生黔中牌室大厅 + 种子 + 规则速查 + 四维规则编辑器 + 初始金币配置） ---
  if (!isOnline && state.phase === 'idle') {
    return (
      <>
        <div
          style={{ width: '100%', height: '100%', overflow: 'auto' }}
          ref={(node) => {
            if (node) node.inert = Boolean(queuedStart);
          }}
        >
          <InitialCoinsPortalField
            value={configuredInitialCoins}
            onChange={handleChangeInitialCoins}
            variant="start"
          />
          <GameStartPanel
            RulesEditorScreen={PaperRulesDialog}
            onStart={setQueuedStart}
            onOnline={supportsOnlineMode ? enterOnlineMode : undefined}
          />
        </div>
        {preparation}
      </>
    );
  }

  if (!prepared) {
    return <div className="rz3d-stage">{preparation}</div>;
  }
  const { TableEffects } = prepared;

  const activeIds = state.players.map((p) => p.id);
  const count = state.players.length;
  const modeTitle = count === 2 ? '二丁拐' : count === 3 ? '三丁拐' : '标准模式';

  const seatBySide = new Map<TableSide, (typeof state.players)[number]>();
  for (const p of state.players) {
    seatBySide.set(resolveTableSide(activeIds, state.selfPlayerId, p.id), p);
  }

  // 开局换牌推荐与提交处理
  const selfHand = interaction.selfPlayer.hand ?? [];
  const exchangeRules = state.exchange?.rules ?? null;
  const exchangeLocked =
    !exchangeRules ||
    state.exchange!.submitted.includes(state.selfPlayerId) ||
    !state.waitingForHuman ||
    Boolean(state.exchangeAnimation);
  const selectedExchangeCards = exchangeSelected
    .map((idx) => selfHand[idx])
    .filter((c): c is Card => Boolean(c));
  const exchangeValidationReason = exchangeRules
    ? validateExchangeCards(selfHand, selectedExchangeCards, exchangeRules)
    : null;

  const handleRecommendExchange = () => {
    const snap = [...state.snapshots]
      .reverse()
      .find((s) => s.phase === 'exchange' && s.playerId === state.selfPlayerId);
    if (!snap || !selfHand.length) return;
    try {
      const remaining = [...expertExchange(snap).cards];
      const nextIndices: number[] = [];
      selfHand.forEach((card, idx) => {
        const match = remaining.findIndex((c) => cardKey(c) === cardKey(card));
        if (match >= 0) {
          nextIndices.push(idx);
          remaining.splice(match, 1);
        }
      });
      setExchangeSelected(nextIndices);
      setExchangeError('');
    } catch (err) {
      setExchangeError(err instanceof Error ? err.message : '推荐选牌失败');
    }
  };

  const exchangeDirectionText =
    state.exchangeAnimation?.source === 'wall'
      ? '牌墙递补换牌'
      : state.exchangeAnimation?.direction === 1
      ? '↺ 逆时针互换手牌'
      : state.exchangeAnimation?.direction === -1
      ? '↻ 顺时针互换手牌'
      : state.exchangeAnimation?.direction === 2
      ? '⇄ 对家互换手牌'
      : null;

  const showDecisions =
    !trusteeshipEnabled && !pendingAction && state.waitingForHuman &&
    !state.exchangeAnimation && !state.exchange;
  const hintDisabled =
    settlementVisuals.settlementReady || !canRequestHint || !state.waitingForHuman ||
    trusteeshipEnabled || interaction.hasBaoTingOffer || Boolean(state.exchange || state.exchangeAnimation);
  const response =
    showDecisions && state.promptMode === 'response' && state.pendingDiscard?.status === 'waiting'
      ? state.pendingDiscard
      : null;

  function exchangePrompt() {
    if (!exchangeRules) return '';
    if (exchangeLocked) return '已提交换牌，等待其他玩家…';
    if (exchangeRules.mode === 'free') {
      return paper ? `最多换 ${exchangeRules.maxCount} 张` : `点击 3D 手牌选择最多 ${exchangeRules.maxCount} 张牌交换`;
    }
    const suit = exchangeRules.sameSuit ? '同花色' : '';
    const progress = `${selectedExchangeCards.length}/${exchangeRules.count}`;
    return paper
      ? `换${suit}牌 · ${progress}`
      : `点击 3D 手牌选择 ${exchangeRules.count} 张${suit}牌交换（已选 ${progress}）`;
  }

  function toggleDebug() {
    closeTools();
    closePopup();
    if (debugSwapEnabled) setDebugReplaceIndex(null);
    setHoveredHandCard(null);
    setDebugSwapError(null);
    setDebugSwapEnabled(!debugSwapEnabled);
  }

  function switchHud(next: HudStyle) {
    setToolsOpen(false);
    setSeatsExpanded(false);
    setHudStyle(next);
    try {
      localStorage.setItem(HUD_STYLE_KEY, next);
    } catch {
      // 禁用本地存储时仍可在当前页面切换。
    }
  }

  function renderClassicHud() {
    return (
      <>
        {/* 顶部工具与 3D 机位控制栏 */}
        <header className="rz3d-topbar">
          {toolsExpanded && <div className="rz3d-tools-backdrop" aria-hidden="true" onClick={closeTools} />}
          <button
            className="rz3d-tools-toggle"
            type="button"
            ref={toolsButtonRef}
            aria-expanded={toolsExpanded}
            aria-controls="rz3d-table-toolbar"
            onClick={() => toolsExpanded ? closeTools() : setToolsOpen(true)}
          >
            工具 <span className="rz3d-tools-chevron" aria-hidden="true" />
          </button>
          <div className="rz3d-toolbar-controls" id="rz3d-table-toolbar" data-open={toolsExpanded}>
            <div className="rz3d-topbar-left">
              {(!isOnline || (seat && seat.control !== 'bot')) && (
                <TableTool
                  aria-haspopup="dialog"
                  aria-expanded={openPopup === 'settings'}
                  onClick={() => togglePopup('settings')}
                >
                  设置
                </TableTool>
              )}
              <div className="rz3d-brand-group">
                <span className="rz3d-badge-3d">3D</span>
                <span className="rz3d-brand-title">黔中牌室</span>
                <span className="rz3d-mode-tag">
                  {isOnline ? '好友对局' : '单机练习'} · {modeTitle}
                  {isOnline && room
                    ? ` · 房号 ${room.roomCode} · 第 ${Math.min(
                        room.roundLimit ?? DEFAULT_ROUND_LIMIT,
                        (room.roundsPlayedInSeries ?? 0) + (room.status === 'playing' ? 1 : 0),
                      )}/${room.roundLimit ?? DEFAULT_ROUND_LIMIT} 局`
                    : ''}
                </span>
              </div>
            </div>

            <div className="rz3d-topbar-center" role="group" aria-label="3D 视角切换">
              <div className="rz3d-cam-group">
                {(
                  [
                    ['play', '实战视角'],
                    ['top', '茶室俯视'],
                    ['free', '自由观赏'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    className={`rz3d-cam-btn ${cameraMode === mode ? 'is-active' : ''}`}
                    aria-pressed={cameraMode === mode}
                    onClick={() => {
                      setCameraMode(mode);
                      if (toolsExpanded) {
                        closeTools();
                        toolsButtonRef.current?.focus();
                      }
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rz3d-topbar-right" role="group" aria-label="牌桌工具">
              {!isOnline && (
                <TableTool
                  type="button"
                  disabled={!interaction.canDebugSwap}
                  aria-pressed={debugSwapEnabled}
                  title={
                    interaction.canDebugSwap
                      ? '单机调试：将手牌与牌墙中的牌交换'
                      : '只可在自己的出牌阶段使用'
                  }
                  onClick={toggleDebug}
                >
                  搓牌
                </TableTool>
              )}

              <TableTool
                aria-label="打开规则速查"
                aria-haspopup="dialog"
                aria-expanded={openPopup === 'guide'}
                onClick={(e) => {
                  setGuideTrigger(e.currentTarget);
                  togglePopup('guide');
                }}
              >
                规则
              </TableTool>

              <div className="rz3d-popup-anchor" data-table-popup="snapshot">
                <TableTool
                  aria-expanded={openPopup === 'snapshot'}
                  onClick={() => togglePopup('snapshot')}
                >
                  牌局快照
                </TableTool>
                <SnapshotPanel
                  snapshots={state.snapshots}
                  playerId={state.selfPlayerId}
                  open={openPopup === 'snapshot'}
                />
              </div>

              <TableTool as="label">
                <span>牌面</span>
                <select
                  aria-label="牌面大小"
                  className="rz3d-tilesize-select"
                  value={tileSize}
                  onChange={(e) => setTileSize(e.target.value as TileSizeMode)}
                >
                  <option value="standard">标准</option>
                  <option value="large">大号</option>
                </select>
              </TableTool>

              <TableTool data-tone="danger" onClick={() => togglePopup('exit')}>
                退出
              </TableTool>
            </div>
          </div>
        </header>

        {/* 四家方位角标：大屏分置四边；小窗收拢至本家铭牌，点击从下往上展开其他玩家，点击任意位置收起 */}
        {(() => {
          const renderSeatBody = (
            p: (typeof state.players)[number],
            sideLabel?: string,
          ) => {
            const seatInfo = isOnline ? room?.seats.find((s) => s?.playerId === p.id) : undefined;
            const label = isOnline
              ? p.id === state.selfPlayerId
                ? `${seatInfo?.nickname ?? '你'}（你）`
                : seatInfo?.nickname ?? p.name
              : p.id === state.selfPlayerId
              ? '你（南）'
              : p.name;
            const isOffline = Boolean(
              isOnline && seatInfo && seatInfo.control !== 'bot' && !seatInfo.connected,
            );
            const isBot = Boolean(isOnline && seatInfo?.control === 'bot');
            const isTrusteeship = Boolean(isOnline && seatInfo?.trusteeship);
            return (
              <>
                {sideLabel && <span className="rz3d-seat-side-tag">{sideLabel}</span>}
                <span className="rz3d-seat-name">{label}</span>
                {dealerId === p.id && (
                  <span className="rz3d-mini-seal rz3d-seal-dealer">庄</span>
                )}
                {p.isBaoTing && (
                  <span className="rz3d-mini-seal rz3d-seal-ting">{p.shiSanLan ? '十三烂' : '听'}</span>
                )}
                {isTrusteeship && (
                  <span className="rz3d-mini-seal rz3d-seal-trusteeship">托管</span>
                )}
                {isBot && (
                  <span className="rz3d-mini-seal rz3d-seal-bot">AI</span>
                )}
                {isOffline && (
                  <span className="rz3d-mini-seal rz3d-seal-offline">断线</span>
                )}
                {isOnline && room?.status === 'settled' && settlementVisuals.settlementReady && seatInfo && (
                  <span
                    className={`rz3d-mini-seal ${seatInfo.ready ? 'rz3d-seal-ready' : 'rz3d-seal-wait'}`}
                  >
                    {seatInfo.ready ? '已准备' : '待准备'}
                  </span>
                )}
                <span className="rz3d-seat-cards-count">{p.handCount}张</span>
                <span
                  className={`rz3d-seat-coins ${liveCoinDeltas && liveCoinDeltas[p.id] !== 0 ? 'is-updating' : ''}`}
                  aria-label={`金币 ${displayedCoins[p.id]}`}
                >
                  <span className="rz3d-coin-icon" aria-hidden="true" />
                  <b>{displayedCoins[p.id]}</b>
                </span>
              </>
            );
          };

          const otherSeats = OTHER_SEAT_SPECS.map((spec) => ({
            ...spec,
            player: seatBySide.get(spec.side) ?? null,
          })).filter(
            (item): item is (typeof OTHER_SEAT_SPECS)[number] & { player: (typeof state.players)[number] } =>
              Boolean(item.player),
          );
          const selfPlayer = seatBySide.get(0) ?? null;
          const selfIsCurrent = Boolean(
            selfPlayer && state.currentPlayer === selfPlayer.id && !settlementVisuals.hasSettlement,
          );
          const otherHasTurn = otherSeats.some(
            ({ player }) => state.currentPlayer === player.id && !settlementVisuals.hasSettlement,
          );
          const showDrawer = compactSeats && seatsExpanded && otherSeats.length > 0;

          return (
            <>
              {!compactSeats &&
                otherSeats.map(({ side, posCls, player }) => {
                  const isCurrent =
                    state.currentPlayer === player.id && !settlementVisuals.hasSettlement;
                  return (
                    <div
                      key={player.id}
                      className={`rz3d-seat-pill ${posCls} ${isCurrent ? 'is-active' : ''}`}
                    >
                      {renderSeatBody(player)}
                    </div>
                  );
                })}

              {showDrawer && (
                <div
                  className="rz3d-seats-backdrop"
                  aria-hidden="true"
                  onClick={() => setSeatsExpanded(false)}
                />
              )}

              {selfPlayer && (
                <div className={`rz3d-seat-bottom-anchor ${showDrawer ? 'is-open' : ''}`}>
                  {showDrawer && (
                    <div
                      className="rz3d-seats-drawer"
                      role="region"
                      aria-label="其他玩家信息"
                      onClick={() => setSeatsExpanded(false)}
                    >
                      {otherSeats.map(({ player, sideLabel }) => {
                        const isCurrent =
                          state.currentPlayer === player.id && !settlementVisuals.hasSettlement;
                        return (
                          <div
                            key={player.id}
                            className={`rz3d-seat-drawer-row ${isCurrent ? 'is-active' : ''}`}
                          >
                            {renderSeatBody(player, sideLabel)}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {compactSeats && otherSeats.length > 0 ? (
                    <button
                      type="button"
                      className={`rz3d-seat-pill rz3d-seat-bottom is-collapsible ${selfIsCurrent ? 'is-active' : ''}`}
                      aria-expanded={showDrawer}
                      aria-label={`${showDrawer ? '收起' : '展开'}其他玩家信息`}
                      onClick={() => setSeatsExpanded((cur) => !cur)}
                    >
                      {renderSeatBody(selfPlayer)}
                      <span className="rz3d-seat-expand-hint">
                        {otherHasTurn && (
                          <span className="rz3d-other-turn-dot" aria-label="其他玩家回合中" />
                        )}
                        <span className="rz3d-seat-count-label">{otherSeats.length}家</span>
                        <span className="rz3d-seat-chevron" aria-hidden="true" />
                      </span>
                    </button>
                  ) : (
                    <div
                      className={`rz3d-seat-pill rz3d-seat-bottom ${selfIsCurrent ? 'is-active' : ''}`}
                    >
                      {renderSeatBody(selfPlayer)}
                    </div>
                  )}
                </div>
              )}
            </>
          );
        })()}

        {/* 听牌浮窗与右下角「听 N」徽章 */}
        <div className="rz3d-ting-slot">
          {interaction.selfPlayer.shiSanLanWait && !state.settlement && (
            <span className="rz3d-lan-wait" role="status">
              十三烂 · 胡{cardName(interaction.selfPlayer.shiSanLanWait)}
            </span>
          )}
          {(ting.currentTingHint || ting.hoveredTingHint) && (
            <TingStatusHint
              hint={ting.currentTingHint}
              hoverHint={!debugSwapEnabled && openPopup === null ? ting.hoveredTingHint : undefined}
              hoverLabel={
                hoveredHandCard ? `打出${cardName(hoveredHandCard)}后听牌` : undefined
              }
              open={openPopup === 'ting'}
              onToggle={() => togglePopup('ting')}
            />
          )}
        </div>

        {/* 右下角总得分账本入口 + AI 提示气泡与托管停靠坞 */}
        <div className="rz3d-bottom-right-dock">
          <button
            type="button"
            className="rz3d-ledger-pill"
            onClick={() => togglePopup('score')}
            aria-label={`查看总得分，累计${signedScore(cumulativeSelfScore)}，已记录${scoreLedger.games.length}局`}
          >
            <span>总得分</span>
            <b>{signedScore(cumulativeSelfScore)}</b>
          </button>

          <AIDecisionDock
            hint={aiHint}
            hintDisabled={hintDisabled}
            onRequestHint={() => requestAIHint()}
            trusteeshipEnabled={trusteeshipEnabled}
            trusteeshipThinking={trusteeshipThinking}
            onToggleTrusteeship={() => setTrusteeshipEnabled(!trusteeshipEnabled)}
          />
        </div>
      </>
    );
  }

  // 名称仅供显示，不把昵称写入引擎结算数据或回放。
  const displayNames = roomNames?.map((name, id) => id === state.selfPlayerId ? '你' : name);
  const seriesActions = openPopup === 'score' && seriesFinished && room && (
    <OnlineSeriesActionsPortal inline={paper}
      roundsPlayed={room.roundsPlayedInSeries ?? room.roundLimit ?? DEFAULT_ROUND_LIMIT}
      roundLimit={room.roundLimit ?? DEFAULT_ROUND_LIMIT}
      isHost={Boolean(seat?.isHost)}
      onContinue={(nextLimit) => {
        setLiveCoinDeltas(null);
        closePopup();
        online.continueSeries(nextLimit);
      }}
      onEnd={() => {
        setLiveCoinDeltas(null);
        closePopup();
        online.endSeries();
      }}
      onLeaveRoom={() => {
        clearCoinsOnExit();
        leaveOnlineRoom();
      }}
    />
  );

  const confirmExit = () => {
    closePopup();
    clearCoinsOnExit();
    if (isOnline) leaveOnlineRoom();
    else returnToStart();
  };

  return (
    <TableSeats.Provider value={activeIds}>
      <div className={paper ? 'rz3d-stage ink-layout' : 'rz3d-stage'}
        data-hud={hudStyle} data-game-table="true" data-shuffling={shuffling}>
        {/* Three.js 3D 牌桌世界容器 */}
        <div ref={canvasHostRef} className="rz3d-canvas-host" />

        <TableEffects
          worldRef={worldRef}
          activeIds={activeIds}
          side={resolveTableSide(activeIds, state.selfPlayerId,
            (state.gameEffects[0] ?? state.activeKong)?.player ?? state.selfPlayerId)}
          settingsContent={
            openPopup === 'settings' &&
            (!isOnline || Boolean(seat && seat.control !== 'bot')) && (
              <label>
                牌桌界面
                <select aria-label="牌桌界面" value={hudStyle}
                  onChange={(e) => switchHud(e.target.value as HudStyle)}>
                  <option value="paper">宣纸 · 新版</option>
                  <option value="classic">经典 · 旧版</option>
                </select>
              </label>
            )
          }
          settingsExtra={
            openPopup === 'settings' &&
            (!isOnline || Boolean(seat && seat.control !== 'bot')) && (
              <fieldset className="rz3d-effect-settings">
                <legend>语音播报</legend>
                {isOnline ? (
                  <label>
                    我的语音
                    <select
                      aria-label="我的语音音色"
                      value={seat?.voicePack ?? selfVoicePack}
                      onChange={(e) => setOnlineSelfVoice(e.target.value as VoicePackId)}
                    >
                      {VOICE_PACK_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  state.players.map((player) => {
                    const label = player.id === state.selfPlayerId ? '我的语音' : player.name;
                    return (
                      <label key={player.id}>
                        {label}
                        <select
                          aria-label={`${label}音色`}
                          value={seatVoices[player.id]}
                          onChange={(e) =>
                            setLocalSeatVoice(player.id, e.target.value as VoicePackId)
                          }
                        >
                          {VOICE_PACK_OPTIONS.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    );
                  })
                )}
              </fieldset>
            )
          }
          shuffling={shuffling}
          dianPaoWinners={dianPaoWinners}
          chickenVisuals={settlementVisuals}
          activeKong={state.activeKong}
          effect={state.gameEffects[0]}
          selfPlayerId={state.selfPlayerId}
          onComplete={dismissGameEffect}
          onBusyChange={handleEffectBusyChange}
          onCoinDeltas={setLiveCoinDeltas}
        />

        {paper ? (
          <PaperHud
            session={session}
            seats={seatBySide}
            modeTitle={modeTitle}
            coins={displayedCoins}
            score={signedScore(cumulativeSelfScore)}
            ready={settlementVisuals.settlementReady}
            shuffling={shuffling}
            ting={ting}
            hoveredHandCard={hoveredHandCard}
            hintDisabled={hintDisabled}
            cameraMode={cameraMode}
            setCameraMode={setCameraMode}
            tileSize={tileSize}
            setTileSize={setTileSize}
            canDebugSwap={interaction.canDebugSwap}
            debugSwapEnabled={debugSwapEnabled}
            toggleDebug={toggleDebug}
            popup={openPopup}
            open={setOpenPopup}
            setGuideTrigger={setGuideTrigger}
          />
        ) : renderClassicHud()}

        {cut && state.phase === 'dealing' && !rolling && (
          <div className="rz3d-cut-caption" role="status">
            <b>{cut.points} 点</b> 庄家{cut.relative}开墙 · 留 {cut.points} 墩
          </div>
        )}

        {/* 桌面中央过场提示、联机状态告警 & 结算回看牌桌切换按钮 */}
        <div className="rz3d-center-banner">
          {session.soundBlocked && (
            <button type="button" className="rz3d-status-chip" style={{ pointerEvents: 'auto' }}
              onClick={session.unlockSound}>点击恢复声音</button>
          )}
          {isOnline && online.sending && (
            <div className="rz3d-status-chip" role="status">正在确认操作…</div>
          )}
          {isOnline && !online.lobby.connected && (
            <div className="rz3d-status-chip rz3d-status-warn" role="status">
              {online.lobby.reconnecting ? '正在重连房间…' : '联机连接已断开'}
            </div>
          )}
          {isOnline && online.lobby.error && (
            <div className="rz3d-status-chip rz3d-status-error" role="alert">
              {online.lobby.error}
            </div>
          )}
          {state.exchangeAnimation && exchangeDirectionText && (
            <div className="rz3d-status-chip">
              {exchangeDirectionText} · 换入 {state.exchangeAnimation.incoming.length} 张正在理牌
            </div>
          )}
          {pendingAction && (
            <div className="rz3d-status-chip" role="status">
              {'card' in pendingAction.action && pendingAction.action.card
                ? `已选 ${cardName(pendingAction.action.card)}，等待动画播完出牌…`
                : '动画播放中，已挂起操作等待提交…'}
            </div>
          )}
          {settlementVisuals.settlementReady && openPopup !== 'settlement' && openPopup !== 'score' && (
            <div className="rz3d-settled-actions">
              {isOnline && room?.status === 'settled' && !room.seriesFinished && (() => {
                const occupied = room.seats.filter((s): s is NonNullable<typeof s> => Boolean(s));
                const readyCount = occupied.filter((s) => s.ready).length;
                const selfReady = Boolean(seat?.ready);
                return (
                  <div className="rz3d-rematch-bar" role="region" aria-label="下一局准备">
                    <span className="rz3d-rematch-progress">
                      已准备 {readyCount}/{occupied.length}
                    </span>
                    <button
                      type="button"
                      className={`rz3d-btn ${selfReady ? '' : 'rz3d-btn-gold'}`}
                      onClick={() => online.setReady(!selfReady)}
                    >
                      {selfReady ? '取消准备' : '准备下一局'}
                    </button>
                  </div>
                );
              })()}
              {isOnline && room?.seriesFinished && (
                <button
                  type="button"
                  className="rz3d-view-settlement-btn"
                  onClick={() => togglePopup('score')}
                >
                  查看得分汇总
                </button>
              )}
              <button
                type="button"
                className="rz3d-view-settlement-btn"
                onClick={() => togglePopup('settlement')}
              >
                查看结算
              </button>
            </div>
          )}
        </div>

        {/* 底部交互操作浮层：开局换牌栏 / 搓牌快捷条 / 碰杠胡报听 ActionBar */}
        <div className={paper ? 'rz3d-action-zone ink-actions ' + shell.theme : 'rz3d-action-zone'}>
          {paper && response && (
            <span className="from">
              {['本家', '下家', '对家', '上家'][resolveTableSide(activeIds, state.selfPlayerId, response.playerId)]}打出
              <Tile card={response.card} />
            </span>
          )}
          {paper && showDecisions && !debugSwapEnabled && !response && (
            <span className="turn-prompt">{interaction.turnPrompt}</span>
          )}
          {exchangeRules && !state.exchangeAnimation && (
            <section className="rz3d-exchange-bar" aria-label="开局换牌">
              <div className="rz3d-exchange-hint">
                {exchangePrompt()}
                {exchangeError || (isOnline ? online.lobby.error : '')
                  ? ` · ${exchangeError || online.lobby.error}`
                  : ''}
              </div>
              <div className="rz3d-exchange-btns">
                <button
                  type="button"
                  className="rz3d-btn"
                  disabled={exchangeLocked || exchangeSelected.length === 0}
                  onClick={() => {
                    setExchangeSelected([]);
                    setExchangeError('');
                  }}
                >
                  清空
                </button>
                <button
                  type="button"
                  className="rz3d-btn"
                  disabled={exchangeLocked}
                  onClick={handleRecommendExchange}
                >
                  推荐选牌
                </button>
                {exchangeRules.mode === 'free' && (
                  <button
                    type="button"
                    className="rz3d-btn"
                    disabled={exchangeLocked || Boolean(pendingAction)}
                    onClick={() => submitAction({ type: 'exchange', cards: [] })}
                  >
                    不换牌
                  </button>
                )}
                <button
                  type="button"
                  className="rz3d-btn rz3d-btn-gold"
                  disabled={exchangeLocked || Boolean(exchangeValidationReason) || Boolean(pendingAction)}
                  onClick={() =>
                    submitAction({ type: 'exchange', cards: selectedExchangeCards })
                  }
                >
                  确认换牌
                </button>
              </div>
            </section>
          )}

          {debugSwapEnabled && interaction.canDebugSwap && (
            <div className="rz3d-debug-strip" role="region" aria-label="单机搓牌">
              <span className="rz3d-debug-strip-title">点击手牌替换</span>
              <button className="rz3d-btn" onClick={toggleDebug}>结束搓牌</button>
            </div>
          )}

          <ActionBar
            availableActions={state.availableActions}
            waitingForHuman={showDecisions && !debugSwapEnabled}
            promptMode={state.promptMode}
            aiHint={aiHint}
            onAction={submitAction}
            baoTingDecision={interaction.baoTingDecision}
            onBaoTingDecision={(value) =>
              setBaoTingChoice({
                promptRevision: state.promptRevision,
                value,
              })
            }
          />
        </div>

        {/* 单机搓牌牌墙选牌器弹窗 */}
        {openPopup === 'debug' &&
          debugSwapEnabled &&
          debugReplaceIndex !== null &&
          selfHand[debugReplaceIndex] && (
            <div className={shell.theme + ' paper-picker'}>
              <DebugTilePicker
                replacedCard={selfHand[debugReplaceIndex]}
                wallCards={debugWallCards}
                error={debugSwapError}
                onClose={closePopup}
                onSelect={(targetCard) => {
                  const handCard = selfHand[debugReplaceIndex];
                  if (!handCard) return;
                  const res = debugSwapCard(
                    handCard,
                    targetCard,
                    debugReplaceIndex,
                    debugReplaceIndex === state.lastDrawnIndex,
                  );
                  if (!res.accepted) {
                    setDebugSwapError(res.message ?? '当前无法完成搓牌');
                    setDebugWallCards(getDebugWallCards());
                    return;
                  }
                  setDebugReplaceIndex(null);
                  setDebugSwapError(null);
                  closePopup();
                }}
              />
            </div>
          )}

        {/* 结算总览 + 逐家计分明细二级弹窗 */}
        {state.settlement &&
          settlementVisuals.settlementReady &&
          openPopup === 'settlement' && (
            <SettlementModal
              result={displayNames ? Object.assign({}, state.settlement, { displayNames }) : state.settlement}
              selfPlayerId={state.selfPlayerId}
              specialChicken={state.specialChicken}
              onNewGame={() => {
                setLiveCoinDeltas(null);
                if (isOnline) {
                  closePopup();
                  if (seriesFinished) {
                    togglePopup('score');
                  } else {
                    online.rematch();
                  }
                  return;
                }
                const world = worldRef.current;
                if (!world || shuffling) return;
                closePopup();
                setShuffling(true);
                const count = (state.gameRules?.allowedSuits.length ?? 3) * 36;
                const wall = trackerRef.current.fullWall(count);
                world.shuffle(wall, !noShuffleEnabled, () => {
                  setShuffling(false);
                  void rematchLocalGame(resolveNextDealerFromSettlement(state.settlement, activeIds));
                });
              }}
              onViewTable={closePopup}
            />
          )}

        {/* 牌桌设置弹窗（单机：人机间隔/不洗牌/策略；联机：本人托管策略） */}
        {openPopup === 'settings' && !isOnline && (
          <TableSettingsDialog
            onClose={closePopup}
            settings={{
              mode: 'local',
              intervalMs: aiActionIntervalMs,
              onIntervalChange: setAIActionIntervalMs,
              noShuffle: noShuffleEnabled,
              onNoShuffleChange: setNoShuffleEnabled,
              strategies: state.players.map((player) => ({
                playerId: player.id,
                label: player.id === state.selfPlayerId ? '我的提示 / 托管' : player.name,
                config:
                  player.id === state.selfPlayerId
                    ? aiDecisionConfig
                    : playerDecisionConfigs[player.id],
              })),
              onStrategyChange: setPlayerDecisionConfig,
            }}
          />
        )}
        {openPopup === 'settings' && isOnline && seat && seat.control !== 'bot' && (
          <TableSettingsDialog
            onClose={closePopup}
            settings={{
              mode: 'online',
              strategy: seat.strategy,
              onStrategyChange: setOnlineSeatStrategy,
            }}
          />
        )}

        {/* 跨局累计总得分账本（满局时在底部注入续局/结束对局操作区） */}
        {openPopup === 'score' && (paper ? (
          <PaperLedger ledger={scoreLedger} onClose={closePopup} onClear={clearScoreLedger}
            selfPlayerId={state.selfPlayerId} roomNames={displayNames}>
            {seriesActions}
          </PaperLedger>
        ) : (
          <>
            <ScoreLedgerModal ledger={scoreLedger} onClose={closePopup} onClear={clearScoreLedger}
              selfPlayerId={state.selfPlayerId} roomNames={displayNames} />
            {seriesActions}
          </>
        ))}

        {/* 牌桌内规则速查 */}
        {openPopup === 'guide' && guideTrigger && (
          <RulesGuidePanel
            rules={{
              scoringRules,
              chickenRules,
              gameRules,
              openingExchange,
            }}
            ruleName={ruleName}
            trigger={guideTrigger}
            onClose={closePopup}
          />
        )}

        {/* 退出返回大厅确认弹窗 */}
        {openPopup === 'exit' && paper && (
          <PaperExit online={isOnline} onClose={closePopup} onConfirm={confirmExit} />
        )}
        {openPopup === 'exit' && !paper && !isOnline && (
          <ExitGameDialog onCancel={closePopup} onConfirm={confirmExit} />
        )}
        {openPopup === 'exit' && !paper && isOnline && (
          <div
            className="rz3d-exit-overlay"
            onClick={(e) => {
              if (e.target === e.currentTarget) closePopup();
            }}
          >
            <section
              className="rz3d-exit-dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="online-exit-title"
              aria-describedby="online-exit-desc"
            >
              <span className="rz3d-exit-eyebrow">退出联机房间</span>
              <h2 id="online-exit-title">确定退出当前联机对局？</h2>
              <p id="online-exit-desc">
                退出后将离开房间并放弃断线重连资格，本局金币数量将全部清零。
              </p>
              <div className="rz3d-exit-actions">
                <button type="button" className="rz3d-btn" onClick={closePopup}>
                  继续对局
                </button>
                <button
                  type="button"
                  className="rz3d-btn rz3d-btn-danger"
                  onClick={confirmExit}
                >
                  确认退出
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </TableSeats.Provider>
  );
}
