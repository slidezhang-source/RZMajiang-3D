import { worldSeconds } from '../preview/hu3d/bigHandEffects';
import { BLOSSOM_SECONDS } from '../preview/hu3d/blossomGarden';
import { KONG_DUEL_SECONDS } from '../world/KongBlast';
import { STORM_SECONDS } from '../world/stormTimeline';
import type { MahjongWorld } from '../world/MahjongWorld';
import type { Hu3DCueId } from '../preview/hu3d';
import { resolveTableSide, type SettlementVisualDerived } from '../core/selectors';
import type { TableSide } from '../core/types';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import GameEffectLayer from '@rz-client/components/GameEffectLayer';
import { GAME_EFFECT_CONFIG, GAME_EFFECT_PLAYBACK_RATE } from '@rz-client/components/gameEffectConfig';
import { fanJiDuration } from '../world/WallFlip';
import { scoreDuration } from '@rz-client/components/settlementScoreTimeline';
import { playKongDuelSound } from '@rz-client/components/kongDuelSound';
import type { GameEffect } from '@rz-client/state/gameReducer';
import type { PlayerId } from '@engine/types/game';

const styles = { A: '写实光影', B: '水墨书法', C: '水波折光' };
const key = 'rz3d-action-style';
function readStyle() {
  try {
    const saved = localStorage.getItem(key);
    if (saved && Object.hasOwn(styles, saved)) return saved;
  } catch {}
  return 'A';
}

// 上游设置对话框没有 children 插槽，将控件挂到原生 dialog 内以保留焦点管理。
function EffectSettings({ children, extra, value, select }: {
  children: React.ReactNode;
  extra?: React.ReactNode;
  value: string;
  select: (style: string) => void;
}) {
  const [slot] = useState(() => document.createElement('div'));
  useLayoutEffect(() => {
    document.getElementById('table-settings-title')?.closest('header')?.after(slot);
    return () => slot.remove();
  }, [slot]);
  return createPortal(
    <>
      <fieldset className="rz3d-effect-settings">
        <legend>界面与特效</legend>
        {children}
        <label>
          碰、杠、基础胡
          <select aria-label="特效风格" value={value} onChange={(e) => select(e.target.value)}>
            {Object.entries(styles).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      {extra}
    </>,
    slot,
  );
}

function basic(effect?: GameEffect | null) {
  return effect?.kind === 'peng' || effect?.kind === 'gang' || effect?.kind === 'hu';
}

function isSettlement3D(effect?: GameEffect | null): boolean {
  if (!effect) return false;
  return (
    effect.kind === 'fan_ji' ||
    effect.kind === 'catch_ji' ||
    effect.kind.startsWith('score_')
  );
}

function resolveSettlement3DDuration(effect: GameEffect, fanCount: number): number {
  if (effect.kind === 'fan_ji') {
    return fanJiDuration(fanCount, !!effect.goldCards?.length);
  }
  if (effect.kind.startsWith('score_') && effect.settlement) {
    return scoreDuration(effect);
  }
  return GAME_EFFECT_CONFIG[effect.kind].duration / GAME_EFFECT_PLAYBACK_RATE;
}

const PATTERN_TO_HU3D: Record<string, { cueId: Hu3DCueId; duration: number }> = {
  da_dui_zi: { cueId: 'pairs', duration: worldSeconds.pairs * 1000 },
  dan_diao: { cueId: 'single', duration: worldSeconds.single * 1000 },
  qing_yi_se: { cueId: 'pure', duration: 2600 },
  qi_dui: { cueId: 'seven', duration: worldSeconds.seven * 1000 },
  long_qi_dui: { cueId: 'dragon', duration: worldSeconds.dragon * 1000 },
  di_long: { cueId: 'earthDragon', duration: worldSeconds.earthDragon * 1000 },
  qing_da_dui: { cueId: 'purePairs', duration: 4600 },
  qing_dan_diao: { cueId: 'pureSingle', duration: 4600 },
  qing_qi_dui: { cueId: 'pureSeven', duration: 4600 },
  qing_long_qi_dui: { cueId: 'pureDragon', duration: worldSeconds.pureDragon * 1000 },
  qing_di_long: { cueId: 'pureEarth', duration: worldSeconds.pureEarth * 1000 },
  tian_hu: { cueId: 'sky', duration: worldSeconds.sky * 1000 },
  di_hu: { cueId: 'earth', duration: worldSeconds.earth * 1000 },
  bao_ting_hu: { cueId: 'readyHu', duration: 2000 },
  shi_san_lan: { cueId: 'readyHu', duration: 2000 },
  sha_bao_hu: { cueId: 'breakBell', duration: 2000 },
};

function resolveHu3DSpec(effect?: GameEffect | null): { cueId: Hu3DCueId; duration: number } | null {
  if (!effect) return null;
  switch (effect.kind) {
    case 'bao_ting':
      return { cueId: 'ready', duration: GAME_EFFECT_CONFIG.bao_ting.duration / GAME_EFFECT_PLAYBACK_RATE };
    case 'chong_feng_ji':
      return { cueId: 'charge', duration: 1500 };
    case 'responsibility_ji':
      return { cueId: 'responsible', duration: 1500 };
    case 'gang_shang_hua':
      return { cueId: 'blossom', duration: BLOSSOM_SECONDS * 1000 };
    case 'gang_shang_pao':
      return { cueId: 'after', duration: KONG_DUEL_SECONDS * 1000 };
    case 'qiang_gang':
      return { cueId: 'rob', duration: KONG_DUEL_SECONDS * 1000 };
    case 'sea_draw':
      return { cueId: 'sea', duration: 2100 };
    case 'sea_discard':
      return { cueId: 'seaWin', duration: 2100 };
    case 'su_gua_dou':
      return { cueId: 'plain', duration: 1800 };
    case 'big_hand':
      return effect.pattern ? PATTERN_TO_HU3D[effect.pattern] ?? null : null;
    default:
      return null;
  }
}

export default function TableEffects({
  effect,
  activeKong,
  chickenVisuals,
  activeIds,
  selfPlayerId,
  onComplete,
  onBusyChange,
  onCoinDeltas,
  worldRef,
  side,
  settingsContent,
  settingsExtra,
  shuffling,
  dianPaoWinners,
}: {
  effect?: GameEffect;
  activeKong: GameEffect | null;
  chickenVisuals: Pick<SettlementVisualDerived, 'fullJiSeats' | 'unluckyJiSides' | 'revealedChickens'>;
  activeIds: readonly PlayerId[];
  selfPlayerId: PlayerId;
  onComplete: (id: number) => void;
  onBusyChange?: (busy: boolean) => void;
  onCoinDeltas?: (deltas: Record<PlayerId, number> | null) => void;
  worldRef: React.RefObject<MahjongWorld>;
  side: TableSide;
  settingsContent: React.ReactNode;
  settingsExtra?: React.ReactNode;
  shuffling: boolean;
  dianPaoWinners: readonly PlayerId[];
}) {
  const [style, setStyle] = useState(readStyle);
  const current = useRef(style);
  const queuedStopRef = useRef<(() => void) | undefined>();
  const kongStopRef = useRef<(() => void) | undefined>();
  const playedKongIdRef = useRef<number | undefined>();
  const playedMultiPaoRef = useRef(false);
  const latestRef = useRef({
    worldRef,
    side,
    activeIds,
    chickenVisuals,
    selfPlayerId,
    dianPaoWinners,
    onComplete,
    onBusyChange,
    onCoinDeltas,
  });
  latestRef.current = {
    worldRef,
    side,
    activeIds,
    chickenVisuals,
    selfPlayerId,
    dianPaoWinners,
    onComplete,
    onBusyChange,
    onCoinDeltas,
  };

  const isMultiPao = dianPaoWinners.length > 1;
  useEffect(() => {
    if (shuffling || !isMultiPao) {
      playedMultiPaoRef.current = false;
    }
  }, [shuffling, isMultiPao]);

  const syncBusy = () => {
    latestRef.current.onBusyChange?.(Boolean(queuedStopRef.current || kongStopRef.current));
  };

  useEffect(
    () => () => {
      queuedStopRef.current?.();
      kongStopRef.current?.();
      playedKongIdRef.current = undefined;
    },
    [],
  );

  // 当 activeKong 被重置为空时允许后续新的杠触发
  useEffect(() => {
    if (!activeKong) {
      playedKongIdRef.current = undefined;
    }
  }, [activeKong]);

  // 队列内特效（碰 / 胡 / 报听 / 23 种 3D 大牌与特殊胡）：仅按 effect.id 启停，避免玩家后续出牌重render导致重播
  const queuedEffectId = shuffling ? undefined : effect?.id;
  const queuedEffectRef = useRef<GameEffect | undefined>(effect);
  queuedEffectRef.current = effect;

  useEffect(() => {
    if (shuffling || queuedEffectId === undefined) {
      queuedStopRef.current?.();
      syncBusy();
      return;
    }

    const currentEffect = queuedEffectRef.current;
    if (!currentEffect) return;

    const spec = resolveHu3DSpec(currentEffect);
    const settlement3d = isSettlement3D(currentEffect);
    if (!basic(currentEffect) && !spec && !settlement3d) {
      queuedStopRef.current?.();
      syncBusy();
      return;
    }

    // 正式队列特效接管时，清理仍在收尾的独立杠特效
    kongStopRef.current?.();
    queuedStopRef.current?.();

    const { worldRef: wRef, activeIds: ids, selfPlayerId: selfId } = latestRef.current;
    let frame = 0;
    let timer = 0;

    if (settlement3d) {
      const { revealedChickens, fullJiSeats, unluckyJiSides } = latestRef.current.chickenVisuals;
      const duration = resolveSettlement3DDuration(currentEffect, revealedChickens.length);
      const view =
        currentEffect.kind === 'fan_ji'
          ? wRef.current?.startFanJi(
              currentEffect.card,
              revealedChickens,
              currentEffect.goldCards ?? [],
            )
          : currentEffect.kind === 'catch_ji'
            ? wRef.current?.startCatchJi(
                revealedChickens,
                currentEffect.goldCards ?? [],
                fullJiSeats,
                unluckyJiSides,
              )
            : wRef.current?.startScoreSettlement(
                currentEffect,
                (pid) => resolveTableSide(ids, selfId, pid),
                (deltas) => latestRef.current.onCoinDeltas?.(deltas),
              );
      const cancel = () => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        view?.close();
        if (queuedStopRef.current === cancel) {
          queuedStopRef.current = undefined;
          syncBusy();
        }
      };
      queuedStopRef.current = cancel;
      syncBusy();
      try {
        view?.render(0);
        const start = performance.now();
        const tick = () => {
          view?.render(performance.now() - start);
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      } catch (error) {
        console.error('3D 结算特效渲染失败', error);
      }
      timer = window.setTimeout(() => {
        cancel();
        latestRef.current.onComplete(currentEffect.id);
      }, duration);
      return cancel;
    }

    if (spec) {
      const actorSide = resolveTableSide(ids, selfId, currentEffect.player);
      const sourceSide =
        currentEffect.sourcePlayer !== undefined
          ? resolveTableSide(ids, selfId, currentEffect.sourcePlayer)
          : actorSide;
      const stopAudio =
        currentEffect.kind === 'gang_shang_pao' || currentEffect.kind === 'qiang_gang'
          ? playKongDuelSound(currentEffect.kind, GAME_EFFECT_PLAYBACK_RATE)
          : undefined;
      const view = wRef.current?.startHu3D(spec.cueId, actorSide, sourceSide, currentEffect.card);
      const cancel = () => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        stopAudio?.();
        view?.close();
        if (queuedStopRef.current === cancel) {
          queuedStopRef.current = undefined;
          syncBusy();
        }
      };
      queuedStopRef.current = cancel;
      syncBusy();
      try {
        view?.render(0);
        const start = performance.now();
        const tick = () => {
          view?.render(Math.min(1, (performance.now() - start) / spec.duration));
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      } catch (error) {
        console.error('3D 特效渲染失败', error);
      }
      timer = window.setTimeout(() => {
        cancel();
        latestRef.current.onComplete(currentEffect.id);
      }, spec.duration);
      return cancel;
    }

    // basic queued effects: peng / hu
    const duration = GAME_EFFECT_CONFIG[currentEffect.kind].duration / GAME_EFFECT_PLAYBACK_RATE;
    const actorSide = resolveTableSide(ids, selfId, currentEffect.player);
    const sourceSide =
      currentEffect.sourcePlayer !== undefined
        ? resolveTableSide(ids, selfId, currentEffect.sourcePlayer)
        : undefined;

    if (currentEffect.kind === 'hu') {
      // 一炮多响特殊化演出：所有胡牌家同时扑倒亮牌，放炮者席位播放一次完整的 3.2s 狂风雷雨落叶浸座风暴
      if (isMultiPao && sourceSide !== undefined) {
        if (playedMultiPaoRef.current) {
          syncBusy();
          latestRef.current.onComplete(currentEffect.id);
          return;
        }
        playedMultiPaoRef.current = true;
        const stormDuration = STORM_SECONDS * 1000;
        const winners = latestRef.current.dianPaoWinners.map((id) => resolveTableSide(ids, selfId, id));
        const stormView = wRef.current?.startMultiPaoStorm(sourceSide, winners);
        const cancelStorm = () => {
          cancelAnimationFrame(frame);
          clearTimeout(timer);
          stormView?.close();
          if (queuedStopRef.current === cancelStorm) {
            queuedStopRef.current = undefined;
            syncBusy();
          }
        };
        queuedStopRef.current = cancelStorm;
        syncBusy();
        try {
          stormView?.render(0);
          const start = performance.now();
          const tick = () => {
            stormView?.render(Math.min(1, (performance.now() - start) / stormDuration));
            frame = requestAnimationFrame(tick);
          };
          frame = requestAnimationFrame(tick);
        } catch (error) {
          console.error('一炮多响 3D 风暴特效渲染失败', error);
        }
        timer = window.setTimeout(() => {
          cancelStorm();
          latestRef.current.onComplete(currentEffect.id);
        }, stormDuration);
        return cancelStorm;
      }

      const view = wRef.current?.startBasicHu(actorSide, sourceSide);
      const cancel = () => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        view?.close();
        if (queuedStopRef.current === cancel) {
          queuedStopRef.current = undefined;
          syncBusy();
        }
      };
      queuedStopRef.current = cancel;
      syncBusy();
      try {
        view?.render(0);
        const start = performance.now();
        const tick = () => {
          view?.render(Math.min(1, (performance.now() - start) / duration));
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      } catch (error) {
        console.error('胡牌 3D 特效渲染失败', error);
      }
      timer = window.setTimeout(() => {
        cancel();
        latestRef.current.onComplete(currentEffect.id);
      }, duration);
      return cancel;
    }

    const action = currentEffect.kind === 'gang' ? '杠' : '碰';
    const view = wRef.current?.startAction(actorSide, currentEffect.card);
    const cancel = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      view?.close();
      if (queuedStopRef.current === cancel) {
        queuedStopRef.current = undefined;
        syncBusy();
      }
    };
    queuedStopRef.current = cancel;
    syncBusy();
    try {
      const draw = (t: number) =>
        view?.render(t, current.current, action, currentEffect.gangType === 'an');
      draw(0);
      const start = performance.now();
      const tick = () => {
        draw(Math.min(1, (performance.now() - start) / duration));
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    } catch (error) {
      console.error('特效渲染失败', error);
    }
    timer = window.setTimeout(() => {
      cancel();
      latestRef.current.onComplete(currentEffect.id);
    }, duration);
    return cancel;
  }, [shuffling, queuedEffectId]);

  // 独立杠牌动画（activeKong 不进入 gameEffects 队列，自然播完不被后续摸打或清零打断）
  const activeKongId = shuffling ? undefined : activeKong?.id;
  const activeKongRef = useRef<GameEffect | null>(activeKong);
  activeKongRef.current = activeKong;

  useEffect(() => {
    if (shuffling) {
      kongStopRef.current?.();
      playedKongIdRef.current = undefined;
      syncBusy();
      return;
    }
    const kong = activeKongRef.current;
    if (
      !kong ||
      kong.kind !== 'gang' ||
      queuedEffectId !== undefined ||
      playedKongIdRef.current === kong.id
    ) {
      return;
    }
    playedKongIdRef.current = kong.id;
    kongStopRef.current?.();

    const { worldRef: wRef, activeIds: ids, selfPlayerId: selfId } = latestRef.current;
    const duration = GAME_EFFECT_CONFIG.gang.duration / GAME_EFFECT_PLAYBACK_RATE;
    const actorSide = resolveTableSide(ids, selfId, kong.player);
    let frame = 0;
    let timer = 0;
    const view = wRef.current?.startAction(actorSide, kong.card);
    const cancel = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      view?.close();
      if (kongStopRef.current === cancel) {
        kongStopRef.current = undefined;
        syncBusy();
      }
    };
    kongStopRef.current = cancel;
    syncBusy();
    try {
      const draw = (t: number) => view?.render(t, current.current, '杠', kong.gangType === 'an');
      draw(0);
      const start = performance.now();
      const tick = () => {
        draw(Math.min(1, (performance.now() - start) / duration));
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    } catch (error) {
      console.error('杠牌特效渲染失败', error);
    }
    timer = window.setTimeout(cancel, duration);
  }, [shuffling, activeKongId, queuedEffectId]);

  const hu3dSpec = resolveHu3DSpec(effect);
  const settlement3d = isSettlement3D(effect);

  return (
    <>
      {settingsContent && (
        <EffectSettings
          value={style}
          extra={settingsExtra}
          select={(value) => {
            current.current = value;
            setStyle(value);
            try {
              localStorage.setItem(key, value);
            } catch {}
          }}
        >
          {settingsContent}
        </EffectSettings>
      )}
      {effect && !basic(effect) && !hu3dSpec && !settlement3d && (
        <GameEffectLayer
          effect={effect}
          activeKong={null}
          selfPlayerId={selfPlayerId}
          onComplete={onComplete}
        />
      )}
    </>
  );
}
