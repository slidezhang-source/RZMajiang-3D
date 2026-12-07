import type { MahjongWorld } from '../world/MahjongWorld';
import type { TableSide } from '../core/types';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import GameEffectLayer from '@rz-client/components/GameEffectLayer';
import { GAME_EFFECT_CONFIG, GAME_EFFECT_PLAYBACK_RATE } from '@rz-client/components/gameEffectConfig';
import type { GameEffect } from '@rz-client/state/gameReducer';
import type { PlayerId } from '@engine/types/game';
import { cardName } from '@engine/types/card';
import { createActionScene } from '../preview/actionScene';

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

export default function TableEffects({
  effect,
  activeKong,
  selfPlayerId,
  onComplete,
  worldRef,
  side,
  settingsOpen,
  shuffling,
}: {
  effect?: GameEffect;
  activeKong: GameEffect | null;
  selfPlayerId: PlayerId;
  onComplete: (id: number) => void;
  worldRef: React.RefObject<MahjongWorld>;
  side: TableSide;
  settingsOpen: boolean;
  shuffling: boolean;
}) {
  const [style, setStyle] = useState(readStyle);
  const current = useRef(style);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof createActionScene>>();
  const stop = useRef<() => void>();
  const lastKong = useRef<number>();
  const [caption, setCaption] = useState<React.ReactNode>();
  const event = effect ?? activeKong;
  useEffect(
    () => () => {
      stop.current?.();
      scene.current?.dispose();
      scene.current = undefined;
      lastKong.current = undefined;
    },
    [],
  );
  useEffect(() => {
    if (!activeKong) lastKong.current = undefined;
    if (shuffling || (effect && !basic(effect))) {
      stop.current?.();
      return;
    }
    if (!event || !basic(event) || (!effect && lastKong.current === event.id)) return;
    if (!effect) lastKong.current = event.id;
    stop.current?.();
    const node = host.current!;
    node.dataset.seat = String(side);
    const action = event.kind === 'hu' ? '胡' : event.kind === 'gang' ? '杠' : '碰';
    const name = (id: PlayerId) => (id === selfPlayerId ? '你' : '玩家' + 'ABCD'[id]);
    const source = event.sourcePlayer;
    const title =
      action === '胡'
        ? source === undefined
          ? '自摸'
          : '点炮胡'
        : action === '杠'
          ? event.gangType === 'an'
            ? '暗杠'
            : event.gangType === 'bu'
              ? '补杠'
              : '明杠'
          : '碰';
    setCaption(
      <>
        <strong>
          {name(event.player)} · {title}
        </strong>
        <small>
          {cardName(event.card)}
          {source === undefined ? '' : ' · ' + name(source) + (action === '胡' ? '放炮' : '出牌')}
        </small>
      </>,
    );
    const duration = GAME_EFFECT_CONFIG[event.kind].duration / GAME_EFFECT_PLAYBACK_RATE;
    let frame = 0;
    let timer = 0;
    const resize = () => scene.current?.resize();
    const cancel = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener('resize', resize);
      node.style.opacity = '0';
      setCaption('');
      stop.current = undefined;
    };
    stop.current = cancel;
    try {
      const view = (scene.current ??= createActionScene(node));
      view.setCard(event.card);
      resize();
      window.addEventListener('resize', resize);
      const draw = (t: number) => {
        const anchor = worldRef.current?.projectActionSeat(side);
        if (!anchor) return;
        const halfWidth = node.offsetWidth / 2 + 4;
        const halfHeight = node.offsetHeight / 2 + 4;
        const x = Math.max(halfWidth, Math.min(innerWidth - halfWidth, anchor.x));
        const y = Math.max(halfHeight + 48, Math.min(innerHeight - halfHeight - 42, anchor.y));
        node.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
        view.render(t, current.current, action, event.gangType === 'an');
        node.style.opacity = String(Math.min(1, t * 14, (1 - t) * 9));
      };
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
  }, [worldRef, side, event, effect, selfPlayerId, onComplete, shuffling]);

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
      <div className="rz3d-action-scene" data-style={style} ref={host}>
        <span role="status">{caption}</span>
      </div>
      {effect && !basic(effect) && (
        <GameEffectLayer
          effect={effect}
          activeKong={
            effect.kind === 'gang_shang_pao' || effect.kind === 'qiang_gang' ? activeKong : null
          }
          selfPlayerId={selfPlayerId}
          onComplete={onComplete}
        />
      )}
    </>
  );
}
