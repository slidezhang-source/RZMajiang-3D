import type { ShuffleTimeline } from './ShuffleTimeline';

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

  playShuffleMachine(timing: ShuffleTimeline, mix: boolean): (() => void) | undefined {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const start = ctx.currentTime;
    const motor = ctx.createOscillator();
    const motorGain = ctx.createGain();
    const noise = ctx.createBufferSource();
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.7), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    noise.buffer = buffer;
    noise.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    const muffled = ctx.createGain();
    const soften = (param: AudioParam, time: number, value: number, length: number) => {
      param.setValueAtTime(0, start + time);
      param.linearRampToValueAtTime(value, start + time + Math.min(0.1, length * 0.28));
      param.setValueAtTime(value, start + time + length * 0.73);
      param.linearRampToValueAtTime(0, start + time + length);
    };

    motor.type = 'triangle';
    motor.frequency.setValueAtTime(46, start);
    motor.frequency.setValueAtTime(53, start + timing.plateCloseStart);
    motor.frequency.setValueAtTime(62, start + timing.liftStart);
    motorGain.gain.setValueAtTime(0, start);
    for (const [from, to] of [
      [0, timing.plateRaiseEnd],
      [timing.plateLowerStart, timing.plateLowerEnd],
      [timing.plateCloseStart, timing.plateCloseEnd],
      [timing.liftStart - 0.15, timing.liftEnd],
    ]) soften(motorGain.gain, from, 0.076, to - from);

    lowpass.frequency.setValueAtTime(730, start + timing.intakeStart);
    muffled.gain.setValueAtTime(0, start);
    for (let t = timing.intakeStart + 0.17, beat = 0; t < timing.intakeEnd - 0.1; t += 0.107, beat++) {
      soften(muffled.gain, t, 0.29 + Math.sin(beat * 2.71) * 0.11, 0.095);
    }
    if (mix) {
      lowpass.frequency.setValueAtTime(340, start + timing.rumbleStart);
      for (let t = timing.rumbleStart; t < timing.liftStart - 0.07; t += 0.064) {
        soften(muffled.gain, t, 0.43 + Math.sin(t * 29) * 0.11, 0.06);
      }
    }
    lowpass.frequency.setValueAtTime(1500, start + timing.liftEnd);
    for (const latch of [timing.plateRaiseEnd, timing.plateLowerEnd, timing.plateCloseEnd, timing.liftEnd]) {
      soften(muffled.gain, latch, 0.43, 0.042);
    }

    motor.connect(motorGain).connect(ctx.destination);
    noise.connect(lowpass).connect(muffled).connect(ctx.destination);
    motor.start(start);
    noise.start(start);
    const end = start + timing.end;
    motor.stop(end);
    noise.stop(end);
    return () => {
      motor.disconnect();
      noise.disconnect();
      motorGain.disconnect();
      muffled.disconnect();
    };
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
