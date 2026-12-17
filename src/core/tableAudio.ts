// 语音和三维牌桌共用一个由牌桌会话持有的 AudioContext。
export class TableAudio {
  context?: AudioContext;
  private blocked?: (value: boolean) => void;
  private onUnlock?: (ctx: AudioContext) => void;
  private pending = new Set<() => void>();

  private check = () => {
    const ctx = this.context;
    if (!ctx) return;
    if (ctx.state !== 'running') {
      this.blocked?.(true);
      return;
    }
    this.blocked?.(false);
    for (const run of this.pending) run();
    this.pending.clear();
  };

  unlock = () => {
    if (!window.AudioContext) return;
    try {
      if (!this.context || this.context.state === 'closed') {
        this.context = new window.AudioContext();
        this.context.onstatechange = this.check;
      }
      const ctx = this.context;
      if (ctx.state !== 'running') {
        // iOS 返回前台时还可能处于 interrupted。不能等到异步解码完才调用 resume。
        void ctx.resume().then(this.check, this.check);
      }
      this.onUnlock?.(ctx);
      this.check();
    } catch {
      this.blocked?.(true);
    }
  };

  private recover = () => {
    if (!document.hidden && this.context) this.unlock();
  };

  // 限制等待时间，避免切回浏览器或首次点击时补播整段历史。
  whenRunning(play: () => void, ttl: number): () => void {
    if (this.context?.state === 'running') {
      play();
      return () => {};
    }
    const expires = performance.now() + ttl;
    const run = () => {
      clearTimeout(timer);
      if (performance.now() <= expires && !document.hidden) play();
    };
    const timer = setTimeout(() => this.pending.delete(run), ttl);
    this.pending.add(run);
    this.blocked?.(true);
    return () => {
      clearTimeout(timer);
      this.pending.delete(run);
    };
  }

  bind(onUnlock: (ctx: AudioContext) => void, blocked: (value: boolean) => void) {
    this.onUnlock = onUnlock;
    this.blocked = blocked;
    const gestures = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
    for (const event of gestures) window.addEventListener(event, this.unlock, true);
    window.addEventListener('pageshow', this.recover);
    document.addEventListener('visibilitychange', this.recover);
    return () => {
      for (const event of gestures) window.removeEventListener(event, this.unlock, true);
      window.removeEventListener('pageshow', this.recover);
      document.removeEventListener('visibilitychange', this.recover);
      this.pending.clear();
      this.blocked = undefined;
      this.onUnlock = undefined;
      if (this.context) {
        this.context.onstatechange = null;
        void this.context.close().catch(() => {});
        this.context = undefined;
      }
    };
  }
}

export const tableAudio = new TableAudio();
