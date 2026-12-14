import * as T from 'three';
import { cardEq, type Card } from '@engine/types/card';
import type { PlayerId } from '@engine/types/game';
import type { GameEffect } from '@rz-client/state/gameReducer';
import {
  displayedPattern,
  initialScoreTotals,
  SCORE_ARRIVE_MS,
  scoreTransfers,
  scoreTransferStart,
  seatOrder,
  settlementSeats,
} from '@rz-client/components/settlementScoreTimeline';
import {
  visibleScoreValues,
  type ScoreStage,
} from '@rz-client/components/SettlementScoreEffect';
import { CATCH_JI_ANIMATION_MS } from '@rz-client/components/gameEffectConfig';
import type { createFullJi } from '../preview/hu3d/fullJi';
import type { FullJiSeat, TableSide } from '../core/types';
import { SIDE_ROTATIONS } from './TableEnvironment';
import { RoundedTileFactory } from './RoundedTileFactory';
import { ChickenFinish } from './ChickenFinish';
import { createScoreCoins, type PlayerCoinStacks } from './ScoreCoins';

const smooth = T.MathUtils.smoothstep;

interface SpritePlaque {
  sprite: T.Sprite;
  setText(key: string, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): void;
  dispose(): void;
}

function createSpritePlaque(
  width: number,
  height: number,
  scaleX: number,
  scaleY: number,
  renderOrder = 13,
): SpritePlaque {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  const mat = new T.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new T.Sprite(mat);
  sprite.scale.set(scaleX, scaleY, 1);
  sprite.renderOrder = renderOrder;
  let lastKey = '';

  return {
    sprite,
    setText(key, draw) {
      if (lastKey === key) return;
      lastKey = key;
      ctx.clearRect(0, 0, width, height);
      draw(ctx, width, height);
      tex.needsUpdate = true;
    },
    dispose() {
      sprite.removeFromParent();
      tex.dispose();
      mat.dispose();
    },
  };
}

function drawTitleBanner(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  text: string,
  tone: 'gold' | 'jade' = 'gold',
) {
  const bg = ctx.createRadialGradient(w / 2, h / 2, 18, w / 2, h / 2, w * 0.44);
  bg.addColorStop(0, 'rgba(8, 26, 22, 0.88)');
  bg.addColorStop(0.7, 'rgba(8, 26, 22, 0.48)');
  bg.addColorStop(1, 'rgba(8, 26, 22, 0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, 26, 0, h - 26);
  if (tone === 'gold') {
    grad.addColorStop(0, '#fff7dc');
    grad.addColorStop(1, '#e1b860');
  } else {
    grad.addColorStop(0, '#f2fffb');
    grad.addColorStop(1, '#9be8cb');
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = grad;
  ctx.font = '600 58px STKaiti, KaiTi, "Songti SC", serif';
  ctx.fillText(text, w / 2, h / 2 + 2, w - 96);

  ctx.shadowBlur = 0;
  ctx.font = '400 24px Georgia, serif';
  ctx.fillStyle = tone === 'gold' ? '#e1b860' : '#9be8cb';
  const span = Math.min(w * 0.41, text.length * 36 + 52);
  ctx.fillText('❧', w / 2 - span, h / 2 + 2);
  ctx.fillText('❧', w / 2 + span, h / 2 + 2);
}

function drawSeatScoreCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  entries: { label?: string; value: number }[],
) {
  const rx = 24;
  const cardW = Math.min(w - 32, entries.length === 1 ? (entries[0].label ? 280 : 230) : 440);
  const padX = (w - cardW) / 2;
  const padY = 16;
  const cardH = h - padY * 2;

  ctx.save();
  const bg = ctx.createLinearGradient(0, padY, 0, h - padY);
  bg.addColorStop(0, 'rgba(30, 64, 54, 0.94)');
  bg.addColorStop(1, 'rgba(13, 38, 32, 0.95)');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(padX, padY, cardW, cardH, rx);
  ctx.fill();

  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(218, 190, 126, 0.58)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const cols = entries.length;
  entries.forEach((item, idx) => {
    const cx = padX + ((idx + 0.5) * cardW) / cols;
    const signed = (item.value > 0 ? '+' : '') + item.value;
    const color =
      item.value > 0 ? '#ffe091' : item.value < 0 ? '#ffb89f' : '#b7cbc0';

    if (item.label) {
      ctx.fillStyle = '#cfdbd0';
      ctx.font = '600 26px sans-serif';
      ctx.fillText(item.label, cx, padY + cardH * 0.27);
      ctx.fillStyle = color;
      ctx.font = '700 54px Georgia, serif';
      ctx.fillText(signed, cx, padY + cardH * 0.67);
    } else {
      ctx.fillStyle = color;
      ctx.font = '700 66px Georgia, serif';
      ctx.fillText(signed, cx, padY + cardH * 0.52);
    }
  });
  ctx.restore();
}

function drawSubBadge(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  text: string,
  accent: string,
  bgFill: string,
) {
  ctx.fillStyle = bgFill;
  ctx.beginPath();
  ctx.roundRect(10, 10, w - 20, h - 20, (h - 20) / 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = accent;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accent;
  ctx.font = '600 32px STKaiti, KaiTi, "Songti SC", sans-serif';
  ctx.fillText(text, w / 2, h / 2 + 1, w - 36);
}

function createGoldGlowTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 124);
  g.addColorStop(0, 'rgba(255, 232, 165, 0.92)');
  g.addColorStop(0.35, 'rgba(244, 195, 92, 0.48)');
  g.addColorStop(0.75, 'rgba(218, 145, 52, 0.14)');
  g.addColorStop(1, 'rgba(218, 145, 52, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

/**
 * 纯 3D 结算阶段演出控制器：
 * 接管 翻鸡 / 捉鸡 / 牌型分 / 鸡杠分 / 两两金币收付 的全部桌面视觉，零 2D DOM 遮挡。
 */
export class Settlement3DStage {
  readonly group = new T.Group();
  private readonly goldGlowTex = createGoldGlowTex();
  private readonly goldHaloGeo = new T.TorusGeometry(0.42, 0.022, 12, 48);
  private readonly goldHaloMat = new T.MeshBasicMaterial({
    color: 0xffd778,
    transparent: true,
    opacity: 0.9,
  });
  private readonly goldSpot = new T.SpotLight(0xffe7ab, 0, 18, 0.44, 0.6, 1.2);
  private readonly scanRingGeo = new T.RingGeometry(0.86, 1.0, 64);
  private readonly scanRingMat = new T.MeshBasicMaterial({
    color: 0xf4cf76,
    transparent: true,
    opacity: 0,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });

  private activeSession: { close: () => void } | null = null;

  constructor(
    private readonly tileFactory: RoundedTileFactory,
    private readonly chickenFinish: ChickenFinish,
    private readonly coinAssets: PlayerCoinStacks['assets'],
    private readonly fullJi: ReturnType<typeof createFullJi>,
  ) {
    this.goldSpot.position.set(0, 7.6, 1.4);
    this.goldSpot.target.position.set(0, 0.35, -0.1);
    this.group.add(this.goldSpot, this.goldSpot.target);
    this.group.visible = false;
  }

  reset(): void {
    this.clearActive();
  }

  private clearActive(): void {
    this.activeSession?.close();
    this.activeSession = null;
    this.goldSpot.intensity = 0;
    this.group.visible = false;
  }

  /** 翻牌与翻牌鸡（含金鸡聚光辉光）纯 3D 展示 */
  startFanJi(
    flippedCard: Card,
    chickenCards: Card[],
    goldCards: Card[],
    onDim?: (dim: number) => void,
  ) {
    this.clearActive();
    const sessionGroup = new T.Group();
    this.group.add(sessionGroup);
    this.group.visible = true;

    const cards = [flippedCard, ...chickenCards];
    const isGold = goldCards.length > 0;
    const meshes: T.Mesh[] = [];
    const goldRings: { halo: T.Mesh; disc: T.Mesh }[] = [];

    cards.forEach((c, i) => {
      const base = this.tileFactory.getMaterials(c);
      const tileIsGold = i > 0 && goldCards.some((g) => cardEq(g, c));
      const mesh = new T.Mesh(
        this.tileFactory.geometry,
        tileIsGold ? this.chickenFinish.apply(base, 'chicken_gold') : base,
      );
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.visible = false;
      sessionGroup.add(mesh);
      meshes.push(mesh);

      if (tileIsGold) {
        const halo = new T.Mesh(this.goldHaloGeo, this.goldHaloMat);
        halo.rotation.x = Math.PI / 2;
        halo.visible = false;
        const discMat = new T.MeshBasicMaterial({
          map: this.goldGlowTex,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          blending: T.AdditiveBlending,
        });
        const disc = new T.Mesh(new T.PlaneGeometry(1.5, 1.5), discMat);
        disc.rotation.x = -Math.PI / 2;
        disc.visible = false;
        sessionGroup.add(disc, halo);
        goldRings.push({ halo, disc });
      }
    });

    const title = createSpritePlaque(640, 140, 2.8, 0.62, 14);
    title.sprite.position.set(0, 1.48, -0.35);
    title.setText(isGold ? 'gold-title' : 'fan-title', (ctx, w, h) =>
      drawTitleBanner(ctx, w, h, isGold ? '翻 出 金 鸡' : chickenCards.length > 0 ? '翻 牌 鸡' : '翻 牌', 'gold'),
    );
    sessionGroup.add(title.sprite);

    const srcTag = createSpritePlaque(256, 80, 0.96, 0.3, 14);
    srcTag.setText('src', (ctx, w, h) =>
      drawSubBadge(ctx, w, h, '翻牌', '#f3e5bd', 'rgba(18, 46, 40, 0.88)'),
    );
    srcTag.sprite.visible = false;
    sessionGroup.add(srcTag.sprite);

    const chickenTag = createSpritePlaque(280, 84, 1.08, 0.32, 14);
    chickenTag.setText(isGold ? 'gold-tag' : 'ji-tag', (ctx, w, h) =>
      drawSubBadge(
        ctx,
        w,
        h,
        isGold ? '金鸡' : '翻牌鸡',
        isGold ? '#ffe394' : '#b7f0d6',
        isGold ? 'rgba(66, 36, 12, 0.9)' : 'rgba(16, 48, 40, 0.88)',
      ),
    );
    chickenTag.sprite.visible = false;
    sessionGroup.add(chickenTag.sprite);

    const origin = new T.Vector3(0, 0.82, 0.25);
    const dest = new T.Vector3();
    let closed = false;

    const session = {
      render: (elapsedMs: number) => {
        if (closed) return;
        this.chickenFinish.time.value = elapsedMs / 1000;

        if (isGold) {
          const env = smooth(elapsedMs, 0, 420);
          onDim?.(0.76 * env);
          this.goldSpot.intensity = 42 * env;
        }

        const count = cards.length;
        const gap = count > 2 ? 0.72 : 0.84;
        const firstChickenDelay = 620;
        let ringIdx = 0;

        cards.forEach((c, i) => {
          const mesh = meshes[i];
          const start = i === 0 ? 0 : firstChickenDelay + (i - 1) * 140;
          if (elapsedMs < start) {
            mesh.visible = false;
            return;
          }
          mesh.visible = true;
          const u = smooth(elapsedMs, start, start + 480);
          const x = (i - (count - 1) / 2) * gap;
          dest.set(x, 0.26, -0.1);
          mesh.position.lerpVectors(origin, dest, u);
          mesh.position.y += Math.sin(Math.PI * u) * 0.92;
          mesh.rotation.set(Math.PI / 2 - Math.PI * u, 0, 0);

          const tileIsGold = i > 0 && goldCards.some((g) => cardEq(g, c));
          mesh.scale.setScalar(
            tileIsGold ? 1.24 + 0.05 * Math.sin(elapsedMs * 0.008) : 1.15,
          );

          if (i === 0) {
            srcTag.sprite.visible = u > 0.35;
            srcTag.sprite.position.set(x, 0.22, 0.45);
          }

          if (tileIsGold && goldRings[ringIdx]) {
            const { halo, disc } = goldRings[ringIdx++];
            const appear = smooth(elapsedMs, start + 180, start + 520);
            halo.visible = disc.visible = appear > 0.02;
            halo.position.set(x, 0.06, -0.1);
            halo.rotation.z = elapsedMs * 0.0024;
            halo.scale.setScalar(0.85 + 0.12 * Math.sin(elapsedMs * 0.006));
            disc.position.set(x, 0.04, -0.1);
            disc.scale.setScalar(1.1 + 0.14 * Math.sin(elapsedMs * 0.005));
          }
        });

        if (count > 1 && elapsedMs >= firstChickenDelay + 140) {
          chickenTag.sprite.visible = true;
          const avgX = (((1 + (count - 1)) / 2) - (count - 1) / 2) * gap;
          chickenTag.sprite.position.set(avgX, 0.22, 0.45);
        } else {
          chickenTag.sprite.visible = false;
        }

        const titleEnv = smooth(elapsedMs, 80, 340);
        title.sprite.material.opacity = titleEnv;
        title.sprite.position.y = 1.44 + (1 - titleEnv) * 0.14;
      },
      close: () => {
        if (closed) return;
        closed = true;
        onDim?.(0);
        this.goldSpot.intensity = 0;
        title.dispose();
        srcTag.dispose();
        chickenTag.dispose();
        for (const r of goldRings) {
          (r.disc.geometry as T.BufferGeometry).dispose();
          (r.disc.material as T.Material).dispose();
        }
        sessionGroup.removeFromParent();
        if (this.activeSession === session) {
          this.activeSession = null;
          this.group.visible = false;
        }
      },
    };

    this.activeSession = session;
    return session;
  }

  /** 全桌捉鸡 3D 扫桌波纹、鸡牌样本陈列与已捉张数实时统计 */
  startCatchJi(
    jiCards: Card[],
    goldCards: Card[],
    getCaughtCount: () => number,
    fullJiSeats: FullJiSeat[],
  ) {
    this.clearActive();
    const sessionGroup = new T.Group();
    this.group.add(sessionGroup);
    this.group.visible = true;

    if (fullJiSeats.length) sessionGroup.add(this.fullJi.root);
    const ring = new T.Mesh(this.scanRingGeo, this.scanRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    sessionGroup.add(ring);

    const sampleMeshes: T.Mesh[] = [];
    const gap = jiCards.length > 3 ? 0.56 : 0.64;
    jiCards.forEach((c, i) => {
      const base = this.tileFactory.getMaterials(c);
      const isGold = goldCards.some((g) => cardEq(g, c));
      const mat = this.chickenFinish.apply(base, isGold ? 'chicken_gold' : 'chicken_chang');
      const mesh = new T.Mesh(this.tileFactory.geometry, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.position.set((i - (jiCards.length - 1) / 2) * gap, 0.34, -0.05);
      mesh.rotation.set(-Math.PI / 2 + 0.36, 0, 0);
      mesh.scale.setScalar(0.95);
      sessionGroup.add(mesh);
      sampleMeshes.push(mesh);
    });

    const title = createSpritePlaque(640, 140, 2.8, 0.62, 14);
    title.sprite.position.set(0, 1.46, -0.3);
    title.setText('catch-title', (ctx, w, h) =>
      drawTitleBanner(ctx, w, h, '全 桌 捉 鸡', 'gold'),
    );
    sessionGroup.add(title.sprite);

    const countBadge = createSpritePlaque(420, 96, 1.65, 0.38, 14);
    countBadge.sprite.position.set(0, 0.24, 0.56);
    sessionGroup.add(countBadge.sprite);

    let closed = false;
    const session = {
      render: (elapsedMs: number) => {
        if (closed) return;
        this.chickenFinish.time.value = elapsedMs / 1000;

        if (fullJiSeats.length) this.fullJi.update(elapsedMs / CATCH_JI_ANIMATION_MS, fullJiSeats);

        // 扫桌探测光环（两次脉冲扫向四家桌面鸡牌）
        const cycle = (elapsedMs % 1350) / 1350;
        const radius = 0.65 + cycle * 5.2;
        ring.scale.setScalar(radius);
        this.scanRingMat.opacity = 0.52 * Math.sin(Math.PI * cycle);

        const enter = smooth(elapsedMs, 0, 320);
        sampleMeshes.forEach((m, idx) => {
          const pop = smooth(elapsedMs, idx * 70, idx * 70 + 260);
          m.scale.setScalar(0.95 * pop);
          m.position.y = 0.34 + Math.sin(elapsedMs * 0.004 + idx) * 0.025;
        });

        const count = getCaughtCount();
        const label = count > 0 ? `已捉 ${count} 张鸡牌` : elapsedMs > 1200 ? '全桌无鸡牌' : '正在巡桌寻鸡…';
        countBadge.setText(label, (ctx, w, h) =>
          drawSubBadge(ctx, w, h, label, '#ffe394', 'rgba(16, 44, 38, 0.9)'),
        );
        title.sprite.material.opacity = enter;
      },
      close: () => {
        if (closed) return;
        closed = true;
        title.dispose();
        countBadge.dispose();
        this.fullJi.root.removeFromParent();
        sessionGroup.removeFromParent();
        if (this.activeSession === session) {
          this.activeSession = null;
          this.group.visible = false;
        }
      },
    };

    this.activeSession = session;
    return session;
  }

  /** 牌型分 / 鸡杠分 / 两两金币结算的纯 3D 展示 */
  startScore(
    effect: GameEffect,
    seatOfPlayer: (id: PlayerId) => TableSide,
    onCoinDeltas?: (deltas: Record<PlayerId, number>) => void,
  ) {
    this.clearActive();
    const result = effect.settlement;
    if (!result) return null;

    const sessionGroup = new T.Group();
    this.group.add(sessionGroup);
    this.group.visible = true;

    const transferStage = effect.kind === 'score_pattern_pair' || effect.kind === 'score_pair';
    const transfers = transferStage ? scoreTransfers(effect) : [];
    const coins = transferStage
      ? createScoreCoins(effect, (id) => seatOfPlayer(id as PlayerId), this.coinAssets)
      : null;
    if (coins) {
      sessionGroup.add(coins.coins);
    }

    const activePlayers = settlementSeats(result);
    const displayedPlayers =
      effect.kind === 'score_pattern' && result.paymentType !== 'liuju'
        ? [effect.player]
        : seatOrder(effect.player, activePlayers);

    const plaques = new Map<PlayerId, SpritePlaque>();
    const seatSides = new Map<PlayerId, TableSide>();
    for (const pid of displayedPlayers) {
      const side = seatOfPlayer(pid);
      seatSides.set(pid, side);
      const angle = SIDE_ROTATIONS[side];
      const plaque = createSpritePlaque(520, 168, 2.35, 0.76, 14);
      plaque.sprite.position.set(Math.sin(angle) * 3.15, 1.28, Math.cos(angle) * 3.15);
      plaque.sprite.visible = false;
      sessionGroup.add(plaque.sprite);
      plaques.set(pid, plaque);
    }

    const header = createSpritePlaque(640, 140, 2.7, 0.6, 14);
    header.sprite.position.set(0, 1.48, 0);
    sessionGroup.add(header.sprite);

    const finalStage =
      effect.kind === 'score_pair' || (result.paymentType === 'liuju' && transferStage);
    const baseHeaderText =
      effect.kind === 'score_pair'
        ? '鸡 杠 结 算'
        : effect.kind === 'score_ji'
          ? '四 家 鸡 杠 分'
          : effect.kind === 'score_gang'
            ? '四 家 杠 分'
            : result.paymentType === 'liuju'
              ? '流 局 查 叫'
              : '牌 型 分';

    const stageKind: ScoreStage =
      effect.kind === 'score_pattern' ? 'pattern' : effect.kind === 'score_gang' ? 'gang' : 'ji';

    let closed = false;
    let lastDeltaKey = '';
    const session = {
      render: (elapsedMs: number) => {
        if (closed) return;

        if (coins) {
          coins.coins.visible = true;
          coins.update(elapsedMs);
        }

        const lastArrivalMs =
          transfers.length > 0
            ? scoreTransferStart(effect, Math.max(0, transfers.length - 1)) + SCORE_ARRIVE_MS
            : 0;
        const finished = transferStage && elapsedMs >= lastArrivalMs;

        const headerText = finished && finalStage ? '本 局 总 分' : baseHeaderText;
        header.setText(headerText, (ctx, w, h) =>
          drawTitleBanner(ctx, w, h, headerText, finished && finalStage ? 'gold' : 'jade'),
        );
        header.sprite.material.opacity = smooth(elapsedMs, 0, 220);

        const totals = transferStage ? initialScoreTotals(effect) : null;
        if (totals) {
          transfers.forEach((step, i) => {
            if (elapsedMs >= scoreTransferStart(effect, i) + SCORE_ARRIVE_MS) {
              totals[step.from] -= step.amount;
              totals[step.to] += step.amount;
            }
          });
          if (onCoinDeltas) {
            const snapshot: Record<PlayerId, number> = {
              0: finished && finalStage ? result.totals[0] : totals[0],
              1: finished && finalStage ? result.totals[1] : totals[1],
              2: finished && finalStage ? result.totals[2] : totals[2],
              3: finished && finalStage ? result.totals[3] : totals[3],
            };
            const key = `${snapshot[0]},${snapshot[1]},${snapshot[2]},${snapshot[3]}`;
            if (key !== lastDeltaKey) {
              lastDeltaKey = key;
              onCoinDeltas(snapshot);
            }
          }
        }

        displayedPlayers.forEach((pid, idx) => {
          const plaque = plaques.get(pid);
          if (!plaque) return;
          const appearDelay = idx * 65;
          if (elapsedMs < appearDelay) {
            plaque.sprite.visible = false;
            return;
          }

          let entries: { label?: string; value: number }[];
          if (totals) {
            const val = finished && finalStage ? result.totals[pid] : totals[pid];
            entries = [{ value: val }];
          } else if (stageKind === 'pattern') {
            entries = [{ label: '牌型分', value: displayedPattern(result, pid) }];
          } else {
            const values = visibleScoreValues(result, pid, stageKind);
            const labels = ['鸡分', '杠分'];
            entries = values
              .map((v, i) => ({ label: labels[i], value: v }))
              .filter((e) => e.value !== 0);
          }

          if (entries.length === 0) {
            plaque.sprite.visible = false;
            return;
          }

          plaque.sprite.visible = true;
          const pop = smooth(elapsedMs, appearDelay, appearDelay + 220);
          const side = seatSides.get(pid) ?? 0;
          const angle = SIDE_ROTATIONS[side];
          plaque.sprite.position.set(
            Math.sin(angle) * 3.18,
            1.42 + (1 - pop) * -0.14,
            Math.cos(angle) * 3.18,
          );
          plaque.sprite.scale.set(2.25 * (0.9 + 0.1 * pop), 0.72 * (0.9 + 0.1 * pop), 1);

          const key = entries.map((e) => `${e.label ?? ''}:${e.value}`).join('|');
          plaque.setText(key, (ctx, w, h) => drawSeatScoreCard(ctx, w, h, entries));
        });
      },
      close: () => {
        if (closed) return;
        closed = true;
        coins?.dispose();
        header.dispose();
        for (const p of plaques.values()) p.dispose();
        sessionGroup.removeFromParent();
        if (this.activeSession === session) {
          this.activeSession = null;
          this.group.visible = false;
        }
      },
    };

    this.activeSession = session;
    return session;
  }

  dispose(): void {
    this.clearActive();
    this.goldSpot.dispose();
    this.goldGlowTex.dispose();
    this.goldHaloGeo.dispose();
    this.goldHaloMat.dispose();
    this.scanRingGeo.dispose();
    this.scanRingMat.dispose();
    this.group.removeFromParent();
  }
}
