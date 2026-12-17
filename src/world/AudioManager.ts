import { tableAudio } from '../core/tableAudio';
import { STORM_SECONDS, STRIKE_TIMES } from './stormTimeline';
import type { ShuffleTimeline } from './ShuffleTimeline';

/**
 * 3D 牌桌物理碰撞音效合成器（Web Audio API 纯程序化温润骨牌/玉石落桌声，零外部音频负担；
 * 牌名与碰杠报听胡自摸人声播报由 src/core/useTableVoice 负责）
 */
export class SpatialAudioManager {
  private lastClackAt = 0;

  /** 清脆麻将落桌声 */
  playTileClack(intensity = 1): void {
    const ctx = tableAudio.context;
    if (!ctx || ctx.state !== 'running') {
      tableAudio.whenRunning(() => this.playTileClack(intensity), 180);
      return;
    }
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

  /** 自摸天光：温润澄澈泛音光鸣 */
  playZimoBeam(): void {
    const ctx = tableAudio.context;
    if (!ctx || ctx.state !== 'running') {
      tableAudio.whenRunning(() => this.playZimoBeam(), 180);
      return;
    }
    const t = ctx.currentTime;
    const freqs = [523.25, 783.99, 1046.5, 1567.98];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.98, t + idx * 0.025);
      osc.frequency.exponentialRampToValueAtTime(f, t + idx * 0.025 + 0.14);
      const peak = 0.045 / (1 + idx * 0.45);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.06 + idx * 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.95);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + idx * 0.02);
      osc.stop(t + 1.0);
    });
  }

  /** 放炮惊雷：单次清脆高压电弧劈裂声 */
  playDianpaoLightning(): void {
    const ctx = tableAudio.context;
    if (!ctx || ctx.state !== 'running') {
      tableAudio.whenRunning(() => this.playDianpaoLightning(), 180);
      return;
    }
    const t = ctx.currentTime + 0.14;
    const dur = 0.52;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const env = Math.exp(-i / (ctx.sampleRate * 0.11));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2100, t);
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.36);
    bp.Q.setValueAtTime(1.3, t);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.48);

    const thump = ctx.createOscillator();
    const tGain = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(115, t);
    thump.frequency.exponentialRampToValueAtTime(36, t + 0.28);
    tGain.gain.setValueAtTime(0.12, t);
    tGain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);

    noise.connect(bp).connect(nGain).connect(ctx.destination);
    thump.connect(tGain).connect(ctx.destination);
    noise.start(t);
    noise.stop(t + dur);
    thump.start(t);
    thump.stop(t + 0.34);
  }

  /** 一炮多响：3.2s 呼啸狂风 + 倾盆暴雨 + 三道连环炸雷空间声景 */
  playMultiPaoStorm(): (() => void) | undefined {
    const ctx = tableAudio.context;
    if (!ctx || ctx.state !== 'running') {
      let stop: (() => void) | undefined;
      const cancel = tableAudio.whenRunning(() => { stop = this.playMultiPaoStorm(); }, 250);
      return () => { cancel(); stop?.(); };
    }
    const start = ctx.currentTime;
    const totalDur = STORM_SECONDS;
    const len = Math.floor(ctx.sampleRate * totalDur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;

    // 1. 呼啸阵风声层（动态扫频带通滤波）
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buf;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.Q.setValueAtTime(3.2, start);
    windFilter.frequency.setValueAtTime(280, start);
    windFilter.frequency.linearRampToValueAtTime(640, start + 0.75);
    windFilter.frequency.linearRampToValueAtTime(410, start + 1.65);
    windFilter.frequency.linearRampToValueAtTime(580, start + 2.25);
    windFilter.frequency.linearRampToValueAtTime(240, start + totalDur);

    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.001, start);
    windGain.gain.linearRampToValueAtTime(0.085, start + 0.32);
    windGain.gain.setValueAtTime(0.08, start + 2.35);
    windGain.gain.linearRampToValueAtTime(0.001, start + totalDur);
    windSrc.connect(windFilter).connect(windGain).connect(ctx.destination);

    // 2. 密集骤雨沙沙高频层
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = buf;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.setValueAtTime(1850, start);
    const rainGain = ctx.createGain();
    rainGain.gain.setValueAtTime(0.001, start);
    rainGain.gain.linearRampToValueAtTime(0.048, start + 0.28);
    rainGain.gain.setValueAtTime(0.045, start + 2.4);
    rainGain.gain.linearRampToValueAtTime(0.001, start + totalDur);
    rainSrc.connect(rainFilter).connect(rainGain).connect(ctx.destination);

    windSrc.start(start);
    rainSrc.start(start);
    windSrc.stop(start + totalDur);
    rainSrc.stop(start + totalDur);

    // 3. 短促的雷击之后，留一段低频滚雷
    const activeNodes: AudioNode[] = [windSrc, windFilter, windGain, rainSrc, rainFilter, rainGain];
    for (const [index, at] of STRIKE_TIMES.entries()) {
      const st = start + at + 0.028;
      const power = [0.76, 0.58, 1][index];
      const crackSrc = ctx.createBufferSource();
      crackSrc.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1850, st);
      bp.frequency.exponentialRampToValueAtTime(320, st + 0.45);
      bp.Q.setValueAtTime(1.2, st);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.11 * power, st);
      cg.gain.exponentialRampToValueAtTime(0.001, st + 0.52);

      const rumble = ctx.createBufferSource();
      rumble.buffer = buf;
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.setValueAtTime(190, st);
      low.frequency.exponentialRampToValueAtTime(62, st + 0.76);
      low.Q.value = 3;
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.001, st);
      rg.gain.linearRampToValueAtTime(0.64 * power, st + 0.052);
      rg.gain.exponentialRampToValueAtTime(0.18 * power, st + 0.22);
      rg.gain.linearRampToValueAtTime(0.31 * power, st + 0.31);
      rg.gain.exponentialRampToValueAtTime(0.001, st + 0.94);

      crackSrc.connect(bp).connect(cg).connect(ctx.destination);
      rumble.connect(low).connect(rg).connect(ctx.destination);
      crackSrc.start(st, at, 0.55);
      rumble.start(st, at, 0.96);
      activeNodes.push(crackSrc, bp, cg, rumble, low, rg);
    }

    return () => {
      for (const n of activeNodes) {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
    };
  }

  playShuffleMachine(timing: ShuffleTimeline, mix: boolean): (() => void) | undefined {
    const ctx = tableAudio.context;
    if (!ctx || ctx.state !== 'running') {
      let stop: (() => void) | undefined;
      const cancel = tableAudio.whenRunning(() => { stop = this.playShuffleMachine(timing, mix); }, 250);
      return () => { cancel(); stop?.(); };
    }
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
    for (const latch of [timing.plateRaiseEnd, timing.plateCloseEnd, timing.liftEnd]) {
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
}
