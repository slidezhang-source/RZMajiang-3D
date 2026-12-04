/**
 * 3D 牌桌物理碰撞音效合成器（Web Audio API 纯程序化温润骨牌/玉石落桌声，零外部音频负担；
 * 牌名与吃碰杠胡人声播报由原仓库 useTableVoice 负责）
 */
export class SpatialAudioManager {
  private ctx: AudioContext | null = null;
  private lastClackAt = 0;

  unlock = (): void => {
    if (typeof window === 'undefined' || !window.AudioContext) return;
    try {
      if (!this.ctx) {
        this.ctx = new window.AudioContext();
      }
      if (this.ctx.state !== 'running') {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      // 忽略无音频设备环境
    }
  };

  /** 清脆麻将落桌声 */
  playTileClack(intensity = 1): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = performance.now();
    if (now - this.lastClackAt < 45) return;
    this.lastClackAt = now;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    // 轻微随机音高模拟真实麻将牌个体共鸣差异
    const baseFreq = 780 + (Math.random() - 0.5) * 90;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 1.45, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.48, t + 0.045);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1450, t);
    filter.Q.setValueAtTime(2.2, t);

    const vol = Math.min(0.14, 0.09 * intensity);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t);
    osc.stop(t + 0.06);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
