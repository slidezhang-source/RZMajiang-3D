import { tableAudio } from './tableAudio';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { LogEntry } from '@rz-client/state/gameReducer';
import femaleCrispUrl from '../assets/voices/female-crisp.mp3';
import femaleSoftUrl from '../assets/voices/female-soft.mp3';
import maleDeepUrl from '../assets/voices/male-deep.mp3';
import maleSteadyUrl from '../assets/voices/male-steady.mp3';
import {
  DEFAULT_VOICE_PACK,
  PREVIEW_CLIP_INDEX,
  VOICE_CLIP_RANGES,
  resolveVoiceClipIndex,
  type SeatVoicesMap,
  type VoicePackId,
} from './voicePacks';

export const VOICE_PACK_URLS: Record<VoicePackId, string> = {
  'female-crisp': femaleCrispUrl,
  'male-steady': maleSteadyUrl,
  'male-deep': maleDeepUrl,
  'female-soft': femaleSoftUrl,
};

const FADE_SECONDS = 0.008;

export function createMultiSeatTableVoice() {
  let context: AudioContext | undefined;
  const rawBytes = new Map<VoicePackId, Promise<ArrayBuffer | undefined>>();
  const decoded = new Map<VoicePackId, Promise<AudioBuffer | undefined>>();
  const wantedPacks = new Set<VoicePackId>();
  const sources = new Set<AudioBufferSourceNode>();
  let nextStart = 0;
  let generation = 0;

  function fetchBytes(pack: VoicePackId): Promise<ArrayBuffer | undefined> {
    let pending = rawBytes.get(pack);
    if (!pending) {
      pending = fetch(VOICE_PACK_URLS[pack])
        .then((response) => {
          if (!response.ok) throw new Error(`语音资源加载失败: ${pack}`);
          return response.arrayBuffer();
        })
        .catch(() => {
          rawBytes.delete(pack);
          return undefined;
        });
      rawBytes.set(pack, pending);
    }
    return pending;
  }

  function loadBuffer(ctx: AudioContext, pack: VoicePackId): Promise<AudioBuffer | undefined> {
    let pending = decoded.get(pack);
    if (!pending) {
      pending = fetchBytes(pack)
        .then((bytes) => {
          if (context !== ctx) return undefined;
          if (!bytes) {
            decoded.delete(pack);
            return undefined;
          }
          // decodeAudioData 会转移传入 ArrayBuffer 的所有权，传副本保留原始字节。
          return ctx.decodeAudioData(bytes.slice(0));
        })
        .catch(() => {
          if (context === ctx) decoded.delete(pack);
          return undefined;
        });
      decoded.set(pack, pending);
    }
    return pending;
  }

  function stop(): void {
    generation += 1;
    nextStart = 0;
    for (const source of sources) {
      try {
        source.stop();
      } catch {
        // 已结束的节点忽略
      }
    }
    sources.clear();
  }

  function unlock(ctx: AudioContext) {
    if (ctx !== context) {
      if (context) stop();
      decoded.clear();
      context = ctx;
    }
    for (const pack of wantedPacks) void loadBuffer(ctx, pack);
  }

  function preload(packs: Iterable<VoicePackId>): void {
    for (const pack of packs) {
      wantedPacks.add(pack);
      void fetchBytes(pack);
      if (context) {
        void loadBuffer(context, pack);
      }
    }
  }

  function play(pack: VoicePackId, clipIndex: number): void {
    const range = VOICE_CLIP_RANGES[pack]?.[clipIndex];
    if (!range) return;
    const currentGeneration = generation;
    const expires = performance.now() + 1200;
    tableAudio.whenRunning(() => {
      const ctx = tableAudio.context;
      if (!ctx || generation !== currentGeneration) return;
      void loadBuffer(ctx, pack).then((audio) => {
        if (!audio || context !== ctx || generation !== currentGeneration ||
            ctx.state !== 'running' || document.hidden || performance.now() > expires) return;
        const offset = Math.max(0, Math.min(range[0], audio.duration));
        const end = Math.max(offset, Math.min(range[1], audio.duration));
        const duration = end - offset;
        if (duration <= 0.02) return;

        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        source.buffer = audio;
        source.connect(gain);
        gain.connect(ctx.destination);

        const start = Math.max(ctx.currentTime, nextStart);
        const fade = Math.min(FADE_SECONDS, duration / 4);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(1, start + fade);
        gain.gain.setValueAtTime(1, start + duration - fade);
        gain.gain.linearRampToValueAtTime(0.0001, start + duration);

        source.onended = () => {
          sources.delete(source);
          source.disconnect();
          gain.disconnect();
        };

        source.start(start, offset, duration);
        sources.add(source);
        nextStart = start + duration;
      }).catch(() => {});
    }, 500);
  }

  function preview(pack: VoicePackId): void {
    wantedPacks.add(pack);
    tableAudio.unlock();
    stop();
    play(pack, PREVIEW_CLIP_INDEX);
  }

  function dispose(): void {
    stop();
    decoded.clear();
    context = undefined;
  }

  return { unlock, preload, play, preview, stop, dispose };
}

export function useTableVoice(params: {
  logEntries: readonly LogEntry[];
  gameMode: 'local' | 'online';
  seatVoices: SeatVoicesMap;
  restoredThroughLogId?: number;
}) {
  const { logEntries, gameMode, seatVoices, restoredThroughLogId } = params;
  const [voice] = useState(createMultiSeatTableVoice);
  const previous = useRef({ gameMode, logEntries });
  const seatVoicesRef = useRef(seatVoices);
  seatVoicesRef.current = seatVoices;

  const [soundBlocked, setSoundBlocked] = useState(false);
  useEffect(() => {
    const unbind = tableAudio.bind(voice.unlock, setSoundBlocked);
    return () => {
      unbind();
      voice.dispose();
    };
  }, [voice]);

  const v0 = seatVoices[0];
  const v1 = seatVoices[1];
  const v2 = seatVoices[2];
  const v3 = seatVoices[3];
  useEffect(() => {
    voice.preload([v0, v1, v2, v3]);
  }, [voice, v0, v1, v2, v3]);

  useEffect(() => {
    const last = previous.current;
    previous.current = { gameMode, logEntries };
    if (last.gameMode !== gameMode) {
      voice.stop();
      return;
    }

    let from = last.logEntries.length;
    if (from > 0 && last.logEntries[from - 1] !== logEntries[from - 1]) {
      voice.stop();
      from = 0;
    }

    for (let index = from; index < logEntries.length; index += 1) {
      const entry = logEntries[index];
      if (restoredThroughLogId !== undefined && entry.id <= restoredThroughLogId) continue;
      const clip = resolveVoiceClipIndex(entry);
      if (clip === undefined) continue;
      const pack = seatVoicesRef.current[entry.player] ?? DEFAULT_VOICE_PACK;
      voice.play(pack, clip);
    }
  }, [gameMode, logEntries, restoredThroughLogId, voice]);

  const previewVoice = useCallback(
    (pack: VoicePackId) => {
      voice.preview(pack);
    },
    [voice],
  );

  return { previewVoice, soundBlocked, unlockSound: tableAudio.unlock };
}
