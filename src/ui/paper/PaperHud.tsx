import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cardName, type Card } from '@engine/types/card';
import { actionLabel } from '@rz-client/agent/agentHint';
import shell from '@rz-client/components/dialogShell.module.css';
import { PlayerHistory, PaperSnapshots } from './PaperRecords';
import TingWaitPanel from '@rz-client/components/TingWaitPanel';
import type { CameraViewMode, TableSide, TileSizeMode } from '../../core/types';
import type { PlayerCoinsMap } from '../../core/playerCoins';
import type { TingAnalysisDerived } from '../../core/selectors';
import type { useTableSession } from '../../core/useTableSession';
import { DEFAULT_ROUND_LIMIT } from '../OnlineSeriesControls';
import { Coin, Icon, Landscape, Tile, type SymbolName } from './art';
import './theme.css';
import './live.css';

const panels = {
  menu: '牌桌菜单',
  players: '对局历史',
  camera: '切换视角',
  tileSize: '牌面大小',
  snapshot: '牌局快照',
};
const views = { play: '实战视角', top: '茶室俯视', free: '自由观赏' };
const sizes = { standard: '标准', large: '大号' };
export type TablePopup =
  | keyof typeof panels
  | 'settings'
  | 'ting'
  | 'hint'
  | 'debug'
  | 'settlement'
  | 'score'
  | 'exit'
  | 'guide';
type Session = ReturnType<typeof useTableSession>;
interface Props {
  session: Session;
  seats: ReadonlyMap<TableSide, Session['state']['players'][number]>;
  modeTitle: string;
  coins: PlayerCoinsMap;
  score: string;
  ready: boolean;
  shuffling: boolean;
  ting: TingAnalysisDerived;
  hoveredHandCard: Card | null;
  hintDisabled: boolean;
  cameraMode: CameraViewMode;
  setCameraMode: (mode: CameraViewMode) => void;
  tileSize: TileSizeMode;
  setTileSize: (size: TileSizeMode) => void;
  canDebugSwap: boolean;
  debugSwapEnabled: boolean;
  toggleDebug: () => void;
  popup: TablePopup | null;
  open: (popup: TablePopup | null) => void;
  setGuideTrigger: (trigger: HTMLButtonElement | null) => void;
}

function Panel({
  panel,
  fromMenu,
  open,
  children,
}: {
  panel: keyof typeof panels;
  fromMenu: boolean;
  open: Props['open'];
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={shell.surface + ' ' + panel}
      aria-labelledby="paper-panel-title"
      onCancel={() => open(null)}
      onClick={(e) => {
        if (e.target === e.currentTarget) open(null);
      }}
    >
      <div className={shell.header + ' panelTitle'}>
        {panel !== 'menu' && (
          <button
            aria-label={fromMenu ? '返回菜单' : '返回牌桌'}
            onClick={() => open(fromMenu ? 'menu' : null)}
          >
            <Icon name="back" />
          </button>
        )}
        <h2 id="paper-panel-title" className={shell.title}>
          {panels[panel]}
        </h2>
        <button aria-label="关闭" onClick={() => open(null)}>
          <Icon name="close" size={21} />
        </button>
      </div>
      <section>{children}</section>
    </dialog>
  );
}

function Advice({
  session,
  ting,
  hoveredHandCard,
  hintDisabled,
  popup,
  open,
}: Pick<Props, 'session' | 'ting' | 'hoveredHandCard' | 'hintDisabled' | 'popup' | 'open'>) {
  const { state, aiHint } = session;
  const pinned = popup === 'ting' || popup === 'hint';
  const wait = popup === 'ting' ? ting.currentTingHint : popup === null ? ting.hoveredTingHint : null;
  const suggest = popup === 'hint' && !hintDisabled;
  const aside = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!pinned) return;
    function dismiss(event: PointerEvent) {
      if (
        event.target instanceof Element &&
        !event.target.closest('.live-ink .assist') &&
        !aside.current?.contains(event.target)
      )
        open(null);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [pinned, open]);
  useEffect(() => {
    if (
      popup === 'hint' &&
      (hintDisabled || (aiHint.decisionId !== null && aiHint.decisionId !== state.decisionId))
    )
      open(null);
  }, [popup, hintDisabled, aiHint.decisionId, state.decisionId, open]);
  if (!wait && !suggest) return null;
  const label = suggest
    ? '决策提示'
    : !pinned && hoveredHandCard
      ? '打出' + cardName(hoveredHandCard) + '后听牌'
      : '听牌详情';
  return (
    <aside className={shell.surface + ' ink-advice'} data-pinned={pinned} ref={aside} aria-live="polite">
      <div>
        <strong>{label}</strong>
        {pinned && (
          <button aria-label="收起提示" onClick={() => open(null)}>
            <Icon name="close" />
          </button>
        )}
      </div>
      {wait && <TingWaitPanel hint={wait} label={label} />}
      {suggest && (
        <>
          <div className="suggest">
            {aiHint.action && 'card' in aiHint.action && <Tile card={aiHint.action.card} />}
            {aiHint.action
              ? actionLabel(aiHint.action)
              : aiHint.status === 'error'
                ? '暂时无法提供建议'
                : '思考中 · ' + aiHint.thinkingSeconds + ' 秒'}
          </div>
          {aiHint.rationale && <p>{aiHint.rationale}</p>}
        </>
      )}
    </aside>
  );
}

export default function PaperHud(props: Props) {
  const {
    session,
    seats,
    coins,
    modeTitle,
    ready,
    score,
    ting,
    hintDisabled,
    cameraMode,
    setCameraMode,
    tileSize,
    setTileSize,
    canDebugSwap,
    debugSwapEnabled,
    toggleDebug,
    popup,
    open,
    setGuideTrigger,
  } = props;
  const {
    state,
    isOnline,
    room,
    seat,
    trusteeshipEnabled,
    trusteeshipThinking,
    setTrusteeshipEnabled,
    requestAIHint,
    aiHint,
  } = session;
  const menu = useRef<HTMLButtonElement>(null);
  const privateWait = state.players.find(p => p.id === state.selfPlayerId)?.shiSanLanWait;
  const limit = room?.roundLimit ?? DEFAULT_ROUND_LIMIT;
  const round = Math.min(
    limit,
    (room?.roundsPlayedInSeries ?? 0) + (room?.status === 'playing' ? 1 : 0),
  );
  const dealer = state.settlement?.dealer ?? (session.isOnline ? session.online.round?.dealer : state.opening?.dealer) ?? state.snapshots.at(-1)?.dealer;
  const [fromMenu, setFromMenu] = useState(false);
  const [historyPlayer, setHistoryPlayer] = useState(state.selfPlayerId);
  const hud = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (hud.current) hud.current.inert = props.shuffling;
  }, [props.shuffling]);
  function player(side: TableSide) {
    const p = seats.get(side);
    if (!p) return null;
    const info = isOnline ? room?.seats.find((s) => s?.playerId === p.id) : null;
    const self = p.id === state.selfPlayerId;
    const name = info?.nickname || (self ? '你' : p.name);
    const shortName = self ? '你' : name;
    const status =
      info && ready && room?.status === 'settled'
        ? info.ready
          ? '已准备'
          : '待准备'
        : info?.control === 'bot'
          ? 'AI'
          : info && !info.connected
            ? '断线'
            : info?.trusteeship
              ? '托管'
              : '';
    const tags = [dealer === p.id ? '庄' : '', p.shiSanLan ? '十三烂' : p.isBaoTing ? '听' : '', status].filter(Boolean);
    const money = (
      <span className="coins">
        <Coin />
        {coins[p.id].toLocaleString()}
      </span>
    );
    return (
      <button
        key={side}
        className={'seat s' + side}
        aria-current={!state.settlement && state.currentPlayer === p.id}
        title={[name, ...tags, p.handCount + ' 张'].join(' · ')}
        aria-label={[name, ...tags, '查看对局历史'].join('，')}
        onClick={() => {
          setHistoryPlayer(p.id);
          setFromMenu(false);
          open('players');
        }}
      >
        <Landscape side={side} />
        <span className="who">
          <strong>
            <span>{shortName}</span>
            {tags.map((t) => (
              <em className={t === '庄' || t === '断线' ? 'red' : ''} key={t}>
                {t}
              </em>
            ))}
          </strong>
          {money}
        </span>
      </button>
    );
  }
  function row(icon: SymbolName, label: string, target: TablePopup, note = '', disabled = false) {
    return (
      <button
        className="row"
        aria-label={label}
        disabled={disabled}
        onClick={() => {
          setFromMenu(true);
          if (target === 'players') setHistoryPlayer(state.selfPlayerId);
          if (target === 'guide') setGuideTrigger(menu.current);
          if (target === 'debug') toggleDebug();
          else open(target);
        }}
      >
        <Icon name={icon} />
        {label}
        <small>{note}</small>
        <Icon name="right" size={15} />
      </button>
    );
  }
  function options<T extends string>(labels: Record<T, string>, current: T, select: (value: T) => void) {
    return (Object.keys(labels) as T[]).map((key) => (
      <button
        className="row"
        key={key}
        aria-pressed={current === key}
        onClick={() => {
          select(key);
          open(null);
        }}
      >
        {labels[key]}
        <small>{current === key && <Icon name="check" />}</small>
      </button>
    ));
  }
  function content(panel: keyof typeof panels) {
    switch (panel) {
      case 'menu':
        return (
          <>
            <div>
              <h3>偏好</h3>
              {(!isOnline || (seat && seat.control !== 'bot')) &&
                row('settings', '对局设置', 'settings')}
              {row('camera', '切换视角', 'camera', views[cameraMode])}
              {row('tile', '牌面大小', 'tileSize', sizes[tileSize])}
            </div>
            <div>
              <h3>本局</h3>
              {row('players', '对局历史', 'players', session.scoreLedger.games.length + ' 局')}
              {row('snapshot', '牌局快照', 'snapshot')}
              {row('ledger', '累计得分', 'score', score)}
              {!isOnline &&
                row(
                  'tile',
                  '单机搓牌',
                  'debug',
                  debugSwapEnabled ? '已开启' : canDebugSwap ? '' : '出牌时可用',
                  !canDebugSwap,
                )}
            </div>
            <div>
              <h3>帮助</h3>
              {row('rules', '规则速查', 'guide')}
              {row('exit', '退出对局', 'exit')}
            </div>
          </>
        );
      case 'players':
        return <PlayerHistory session={session} initial={historyPlayer} />;
      case 'camera':
        return options(views, cameraMode, setCameraMode);
      case 'tileSize':
        return (
          <>
            <h3>本家手牌</h3>
            {options(sizes, tileSize, setTileSize)}
          </>
        );
      case 'snapshot':
        return <PaperSnapshots session={session} />;
    }
  }
  const panel = popup && Object.hasOwn(panels, popup) ? (popup as keyof typeof panels) : null;
  return (
    <div ref={hud} className={shell.theme + ' ink-hud live-ink'}>
      <div className="wash west" />
      <div className="wash east" />
      <header>
        <div className="room">
          <span className="seal">黔</span>
          <div>
            <strong>{isOnline ? '好友对局' : '单机练习'}</strong>
            <small>
              {isOnline && room ? '房号 ' + room.roomCode : seats.size + ' 人 · ' + modeTitle}
            </small>
          </div>
          {isOnline && room && (
            <span className="round">
              第 <b>{round}</b> / {limit} 局
            </span>
          )}
        </div>
        {player(2)}
        <nav>
          <button
            aria-label="切换视角"
            onClick={() => {
              setFromMenu(false);
              open('camera');
            }}
          >
            <Icon name="camera" />
            <span>{views[cameraMode]}</span>
            <Icon name="down" size={12} />
          </button>
          <button aria-label="牌桌菜单" ref={menu} onClick={() => open('menu')}>
            <Icon name="menu" />
            <span>菜单</span>
          </button>
        </nav>
      </header>
      <div className="arena">
        {player(3)}
        {player(1)}
        {!props.shuffling && !debugSwapEnabled && <Advice {...props} />}
      </div>
      <footer>
        <div className="self">
          {player(0)}
          <button className="score" onClick={() => open('score')}>
            <span>总得分</span>
            <b>{score}</b>
            <Icon name="right" size={13} />
          </button>
        </div>
        {props.shuffling && (
          <strong className="shuffling" role="status">
            准备下一局
          </strong>
        )}
        {!ready && !props.shuffling && (
          <div className="assist">
            {ting.currentTingHint && (
              <button
                aria-label={privateWait ? `十三烂，听${cardName(privateWait)}，查看听牌详情` : "听牌详情"}
                aria-expanded={popup === 'ting'}
                onClick={() => open(popup === 'ting' ? null : 'ting')}
              >
                <em>听</em>
                <span>{privateWait ? cardName(privateWait) : `${ting.currentTingHint.totalRemaining} 张`}</span>
              </button>
            )}
            <button
              disabled={hintDisabled}
              aria-expanded={popup === 'hint'}
              onClick={() => {
                if (popup === 'hint') return open(null);
                if (aiHint.status !== 'loading') requestAIHint();
                open('hint');
              }}
            >
              <Icon name="hint" />
              提示
            </button>
            <button
              aria-pressed={trusteeshipEnabled}
              onClick={() => {
                open(null);
                setTrusteeshipEnabled(!trusteeshipEnabled);
              }}
            >
              <Icon name="auto" />
              {trusteeshipThinking ? '托管中' : '托管'}
            </button>
          </div>
        )}
      </footer>
      {panel && (
        <Panel key={panel} panel={panel} fromMenu={fromMenu} open={open}>
          {content(panel)}
        </Panel>
      )}
    </div>
  );
}
