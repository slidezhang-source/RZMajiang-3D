import type { MahjongWorld } from '../world/MahjongWorld';
import type { Hu3DCueId } from '../preview/hu3d';
import { resolveTableSide } from '../core/selectors';
import type { TableSide } from '../core/types';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import GameEffectLayer from '@rz-client/components/GameEffectLayer';
import { GAME_EFFECT_CONFIG, GAME_EFFECT_PLAYBACK_RATE } from '@rz-client/components/gameEffectConfig';
import { CINEMATIC_DARKEN_MS } from '@rz-client/components/CinematicEffect';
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
function EffectSettings({ value, select }: { value: string; select: (style: string) => void }) {
  const [slot] = useState(() => document.createElement('div'));
  useLayoutEffect(() => {
    document.getElementById('table-settings-title')?.closest('header')?.after(slot);
    return () => slot.remove();
  }, [slot]);
  return createPortal(
    <fieldset className="rz3d-effect-settings">
      <legend>特效设置</legend>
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
    </fieldset>,
    slot,
  );
}

function basic(effect?: GameEffect | null) {
  return effect?.kind === 'peng' || effect?.kind === 'gang' || effect?.kind === 'hu';
}

const PATTERN_TO_HU3D: Record<string, { cueId: Hu3DCueId; duration: number }> = {
  da_dui_zi: { cueId: 'pairs', duration: 2600 },
  dan_diao: { cueId: 'single', duration: 2600 },
  qing_yi_se: { cueId: 'pure', duration: 2600 },
  qi_dui: { cueId: 'seven', duration: 2600 },
  long_qi_dui: { cueId: 'dragon', duration: 4600 },
  di_long: { cueId: 'earthDragon', duration: 4200 },
  qing_da_dui: { cueId: 'purePairs', duration: 4600 },
  qing_dan_diao: { cueId: 'pureSingle', duration: 4600 },
  qing_qi_dui: { cueId: 'pureSeven', duration: 4600 },
  qing_long_qi_dui: { cueId: 'pureDragon', duration: 4600 },
  qing_di_long: { cueId: 'pureEarth', duration: 4600 },
  tian_hu: { cueId: 'sky', duration: 4600 },
  di_hu: { cueId: 'earth', duration: 4600 },
  bao_ting_hu: { cueId: 'readyHu', duration: 2000 },
  sha_bao_hu: { cueId: 'breakBell', duration: 2000 },
};

function resolveHu3DSpec(effect?: GameEffect | null): { cueId: Hu3DCueId; duration: number } | null {
  if (!effect) return null;
  switch (effect.kind) {
    case 'chong_feng_ji':
      return { cueId: 'charge', duration: 1500 };
    case 'responsibility_ji':
      return { cueId: 'responsible', duration: 1500 };
    case 'gang_shang_hua':
      return { cueId: 'blossom', duration: 1900 };
    case 'gang_shang_pao':
      return { cueId: 'after', duration: 1900 };
    case 'qiang_gang':
      return { cueId: 'rob', duration: 1900 };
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
  activeIds,
  selfPlayerId,
  onComplete,
  worldRef,
  side,
  settingsOpen,
  shuffling,
}: {
  effect?: GameEffect;
  activeKong: GameEffect | null;
  activeIds: readonly PlayerId[];
  selfPlayerId: PlayerId;
  onComplete: (id: number) => void;
  worldRef: React.RefObject<MahjongWorld>;
  side: TableSide;
  settingsOpen: boolean;
  shuffling: boolean;
}) {
  const [style, setStyle] = useState(readStyle);
  const current = useRef(style);
  const stop = useRef<() => void>();
  const lastKong = useRef<number>();
  const event = effect ?? activeKong;
  const hu3dSpec = resolveHu3DSpec(effect);

  useEffect(
    () => () => {
      stop.current?.();
      lastKong.current = undefined;
    },
    [],
  );

  // 基础动作（碰/杠/胡）与 23 种全 3D 胡牌/特殊胡/大牌/冲锋责任鸡演出
  useEffect(() => {
    if (!activeKong) lastKong.current = undefined;
    const spec = resolveHu3DSpec(effect);
    if (shuffling || (effect && !basic(effect) && !spec)) {
      stop.current?.();
      return;
    }

    if (effect && spec) {
      stop.current?.();
      let frame = 0;
      let timer = 0;
      const actorSide = resolveTableSide(activeIds, selfPlayerId, effect.player);
      const sourceSide =
        effect.sourcePlayer !== undefined
          ? resolveTableSide(activeIds, selfPlayerId, effect.sourcePlayer)
          : actorSide;
      const stopAudio =
        effect.kind === 'gang_shang_pao' || effect.kind === 'qiang_gang'
          ? playKongDuelSound(effect.kind, GAME_EFFECT_PLAYBACK_RATE)
          : undefined;
      const view = worldRef.current?.startHu3D(spec.cueId, actorSide, sourceSide, effect.card);
      const cancel = () => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        stopAudio?.();
        view?.close();
        stop.current = undefined;
      };
      stop.current = cancel;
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
        onComplete(effect.id);
      }, spec.duration);
      return cancel;
    }

    if (!event || !basic(event) || (!effect && lastKong.current === event.id)) return;
    if (!effect) lastKong.current = event.id;
    stop.current?.();
    const action = event.kind === 'hu' ? '胡' : event.kind === 'gang' ? '杠' : '碰';
    const duration = GAME_EFFECT_CONFIG[event.kind].duration / GAME_EFFECT_PLAYBACK_RATE;
    let frame = 0;
    let timer = 0;
    const sourceSide =
      event.sourcePlayer !== undefined
        ? resolveTableSide(activeIds, selfPlayerId, event.sourcePlayer)
        : undefined;
    const view = worldRef.current?.startAction(side, event.card, sourceSide);
    const cancel = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      view?.close();
      stop.current = undefined;
    };
    stop.current = cancel;
    try {
      const draw = (t: number) => view?.render(t, current.current, action, event.gangType === 'an');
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
      if (effect) onComplete(effect.id);
    }, duration);
    // 杠信号可能在补牌时提前消失，让动画自然结束。
    if (effect) return cancel;
  }, [worldRef, side, event, effect, activeKong, activeIds, selfPlayerId, onComplete, shuffling]);

  // 翻鸡 3D 翻牌与两两结算 3D 金币流（由外层 GameEffectLayer 管理 UI 与时序完成回调）
  useEffect(() => {
    if (shuffling || !effect) return;
    if (effect.kind === 'fan_ji') {
      const view = worldRef.current?.startFanJi(
        effect.card,
        effect.relatedCards ?? [],
        effect.goldCards ?? [],
      );
      if (!view) return;
      let frame = 0;
      const delayMs = effect.isGold ? CINEMATIC_DARKEN_MS : 0;
      const start = performance.now() + delayMs;
      const tick = () => {
        view.render(Math.max(0, performance.now() - start));
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => {
        cancelAnimationFrame(frame);
        view.close();
      };
    }

    if ((effect.kind === 'score_pattern_pair' || effect.kind === 'score_pair') && effect.settlement) {
      const view = worldRef.current?.startScoreCoins(effect, (playerId) =>
        resolveTableSide(activeIds, selfPlayerId, playerId),
      );
      if (!view) return;
      let frame = 0;
      const start = performance.now();
      const tick = () => {
        view.render(Math.max(0, performance.now() - start));
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => {
        cancelAnimationFrame(frame);
        view.close();
      };
    }
  }, [worldRef, effect, activeIds, selfPlayerId, shuffling]);

  const coinsActive =
    effect?.kind === 'score_pattern_pair' || effect?.kind === 'score_pair';

  return (
    <>
      {settingsOpen && (
        <EffectSettings
          value={style}
          select={(value) => {
            current.current = value;
            setStyle(value);
            try {
              localStorage.setItem(key, value);
            } catch {}
          }}
        />
      )}
      {effect && !basic(effect) && !hu3dSpec && (
        <div className={coinsActive ? 'rz3d-score-coins-overlay' : undefined}>
          <GameEffectLayer
            effect={effect}
            activeKong={null}
            selfPlayerId={selfPlayerId}
            onComplete={onComplete}
          />
        </div>
      )}
    </>
  );
}
