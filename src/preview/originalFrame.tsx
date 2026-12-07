import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import GameEffectLayer from '@rz-client/components/GameEffectLayer';
import type { GameEffect } from '@rz-client/state/gameReducer';

// 只在原版演出专用的 iframe 中驱动时钟。CSS、Canvas 和分段计时共用预览进度。
let clock = 0,
  serial = 0,
  activeId: number | undefined;
const timers = new Map<number, { time: number; run: () => void }>();
const frames = new Map<number, FrameRequestCallback>();
Object.defineProperty(performance, 'now', { value: () => clock });
window.requestAnimationFrame = (callback) => {
  frames.set(++serial, callback);
  return serial;
};
window.cancelAnimationFrame = (id) => {
  frames.delete(id);
};
window.setTimeout = ((callback: () => void, delay = 0, ...args: []) => {
  timers.set(++serial, { time: clock + Math.max(0, delay), run: () => callback(...args) });
  return serial;
}) as typeof window.setTimeout;
window.clearTimeout = (id) => {
  if (id !== undefined) timers.delete(Number(id));
};
const root = createRoot(document.getElementById('original')!);
const starts = new WeakMap<Animation, number>();
const done = () => {};
function sample(ms: number) {
  clock = ms;
  for (const [id, timer] of timers)
    if (timer.time <= ms) {
      timers.delete(id);
      flushSync(timer.run);
    }
  const batch = [...frames.values()];
  frames.clear();
  for (const cb of batch) cb(ms);
  for (const anim of document.getAnimations()) {
    if (!starts.has(anim)) starts.set(anim, clock);
    anim.pause();
    anim.currentTime = (clock - starts.get(anim)!) * anim.playbackRate;
  }
}
function drawOriginal(e: GameEffect, ms: number) {
  if (activeId !== e.id || ms < clock) {
    flushSync(() => root.render(null));
    frames.clear();
    timers.clear();
    clock = 0;
    activeId = e.id;
    const kong =
      e.kind === 'gang_shang_pao' || e.kind === 'qiang_gang'
        ? {
            ...e,
            kind: 'gang' as const,
            player: e.sourcePlayer!,
            gangType: e.kind === 'qiang_gang' ? ('bu' as const) : ('ming' as const),
          }
        : null;
    flushSync(() =>
      root.render(<GameEffectLayer effect={e} activeKong={kong} selfPlayerId={0} onComplete={done} />),
    );
    sample(0);
  }
  // 在计时器边界提交 React 状态，确保拖到中段也能建立正确的画布。
  while (clock < ms) {
    let next = ms;
    for (const timer of timers.values()) if (timer.time > clock) next = Math.min(next, timer.time);
    sample(next);
  }
}
Object.assign(window, { drawOriginal });
