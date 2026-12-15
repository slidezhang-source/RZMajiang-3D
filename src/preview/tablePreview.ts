import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TableEnvironment } from '../world/TableEnvironment';
import { RoundedTileFactory, TILE_D, TILE_W, TILE_H } from '../world/RoundedTileFactory';
import { createActionLabels } from './actionLabels';
import { createActionPieces } from './actionPieces';

import { DEFAULT_BLAST, MATCH_BLAST_POWER, MATCH_WIND_POWER, KongBlast, type BlastLevel, type BlastTile } from '../world/KongBlast';
import { Settlement3DStage } from '../world/Settlement3D';
import { ChickenFinish } from '../world/ChickenFinish';
import { BasicHuEffect3D } from '../world/BasicHuEffect3D';
import { MultiPaoStorm3D } from '../world/MultiPaoStorm3D';
import { createScoreCoins } from '../world/ScoreCoins';
import { createOriginalLayer } from './originalEffects';
import { createHu3DEffects, isHu3DCue } from './hu3d';

import { scoreTransferStart, SCORE_ARRIVE_MS } from '@rz-client/components/settlementScoreTimeline';
import type { GameEffect } from '@rz-client/state/gameReducer';
import type { Cue } from './catalog';
import type { Card } from '@engine/types/card';
import type { TableSide } from '../core/types';
import type { PlayerId } from '@engine/types/game';
import { fullSettlement, liujuSettlement } from '@engine/core/settlement';
import {
  patternTransfers,
  chickenTransfers,
  displayedPattern,
} from '@rz-client/components/settlementScoreTimeline';

const ids = [0, 1, 2, 3] as const;
const point = (s: number, r: number, y = 0) =>
  new T.Vector3(Math.sin((s * Math.PI) / 2) * r, y, Math.cos((s * Math.PI) / 2) * r);
const handCards = ids.map((side) =>
  Array.from({ length: 13 }, (_, i): Card => ({
    suit: (['wan', 'tiao', 'tong'] as const)[(side + Math.floor(i / 5)) % 3],
    rank: ((i * 2 + side) % 9) + 1,
  })),
);
const robCard: Card = { suit: 'tong', rank: 4 };
const seven: Card = { suit: 'wan', rank: 7 };
// 已和牌的牌型样局以 13 张手牌加单独演出的和牌张展示。
function winningHand(id: string): Card[] {
  const suited = id.startsWith('pure');
  const cards = (ranks: number[], suit: Card['suit']) => ranks.map((rank) => ({ rank, suit }));
  const alt = suited ? 'wan' : 'tong';
  if (['seven', 'pureSeven', 'dragon', 'earthDragon', 'pureDragon', 'pureEarth'].includes(id)) {
    const first = ['seven', 'pureSeven'].includes(id) ? [1, 1, 2, 2] : [1, 1, 1, 1];
    return [...cards(first, 'wan'), ...cards([3, 3, 4, 4, 5, 5, 6, 6], alt), seven];
  }
  if (['pairs', 'purePairs'].includes(id))
    return [...cards([1, 1, 1, 2, 2, 2], 'wan'), ...cards([3, 3, 3, 4, 4, 4], alt), seven];
  return [...cards([1, 2, 3, 4, 5, 6], 'wan'), ...cards([1, 2, 3, 4, 5, 6], alt), seven];
}
function result(draw: boolean, sequence = '', payer?: PlayerId) {
  const unready = draw ? 0 : 1;
  const players = ids.map((id) => ({
    id,
    hand: [1, 1, 1, 2, 3, 4, 5, 6, 7, 7, 8, 9, 9].map((rank) => ({ suit: 'wan' as const, rank })),
    pengArea: [],
    gangArea: [],
    discardHistory: [],
    isTing: id !== unready,
    isBaoTing: false,
    hasBaoTing: false,
  }));
  const ting = { 0: unready !== 0, 1: unready !== 1, 2: true, 3: true };
  return draw
    ? liujuSettlement(players, ting)
    : fullSettlement(
        players,
        0,
        payer === undefined ? 'zimo' : 'dianpao',
        payer,
        sequence === '自摸结算' ? ['qi_dui'] : ['normal'],
        payer === undefined ? [] : ['qiang_gang'],
        { 0: sequence === '素瓜豆结算' ? 0 : 4, 1: 5, 2: 0, 3: 0 },
        { 0: 2, 1: 3, 2: 0, 3: 0 },
        ting,
      );
}
function scoreLabel() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 144;
  const ctx = c.getContext('2d')!,
    map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  const sprite = new T.Sprite(new T.SpriteMaterial({ map, depthTest: false }));
  sprite.scale.set(2.3, 0.65, 1);
  sprite.renderOrder = 9;
  let prior = '';
  return {
    sprite,
    set(s: string) {
      if (prior === s) return;
      prior = s;
      ctx.clearRect(0, 0, 512, 144);
      ctx.fillStyle = '#102e28ed';
      ctx.beginPath();
      ctx.roundRect(12, 14, 488, 116, 45);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff0bc';
      ctx.font = 'bold 64px sans-serif';
      ctx.fillText(s, 256, 75, 466);
      map.needsUpdate = true;
    },
  };
}
export function createTablePreview(host: HTMLElement) {
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  host.append(renderer.domElement);
  const scene = new T.Scene();
  const baseBg = new T.Color(0x091c19);
  const dimBg = new T.Color(0x010404);
  scene.background = baseBg.clone();
  const camera = new T.PerspectiveCamera(37, 1, 0.1, 160);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.maxPolarAngle = 1.28;
  controls.minDistance = 11;
  controls.maxDistance = 95;
  const table = new TableEnvironment();
  scene.add(table.group);
  const key = new T.DirectionalLight(0xfff1d0, 1.65);
  key.position.set(3, 12, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.018;
  const hemi = new T.HemisphereLight(0xfffaef, 0x739083, 1.75);
  scene.add(key, hemi);
  const factory = new RoundedTileFactory();
  function tile(c: Card | null, parent: T.Object3D = scene) {
    const m = new T.Mesh(factory.geometry, factory.getMaterials(c));
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const walls = ids.map(() => [] as T.Mesh[]);
  const rivers = ids.map(() => [] as T.Mesh[]);
  const kongs = ids.map(() => [] as T.Mesh[]);
  let blast: KongBlast | undefined;
  const hands = ids.map((s) => {
    const seat = new T.Group();
    seat.rotation.y = (s * Math.PI) / 2;
    scene.add(seat);
    for (let i = 0; i < 8; i++) {
      const m = tile(null, seat);
      walls[s].push(m);
      m.position.set(((i % 4) - 1.5) * 0.5, TILE_D * (0.5 + Math.floor(i / 4)), 3.95);
      m.rotation.x = Math.PI / 2;
    }
    for (let i = 0; i < 5; i++) {
      const m = tile(handCards[s][i], seat);
      rivers[s].push(m);
      m.position.set(-0.94 + i * TILE_W, TILE_D / 2, 1.66);
      m.rotation.x = -Math.PI / 2;
    }
    // 杠上炮样局保留一组真实叠牌，和手牌、牌河共用座位局部坐标。
    for (let i = 0; i < 4; i++) {
      const m = tile({ suit: 'tong', rank: 5 }, seat);
      m.visible = false;
      m.position.set(2.34 + (i === 3 ? 1 : i) * 0.5, TILE_D * (i === 3 ? 1.5 : 0.5), 5.1);
      m.rotation.x = -Math.PI / 2;
      kongs[s].push(m);
    }
    return handCards[s].map((c, i) => {
      const m = tile(c, seat);
      m.position.set((i - 6) * 0.51, TILE_H / 2, 5.1);
      return m;
    });
  });
  const exposed = Array.from({ length: 12 }, () => tile(null));
  let handSignature = '';
  let shownHands = handCards;
  const pieces = createActionPieces(factory);
  pieces.setCard(seven);
  const labels = createActionLabels();
  scene.add(pieces.group, labels.group);

  const finish = new ChickenFinish();
  const goldCard: Card = { suit: 'tiao', rank: 1 };
  const fanCards: Card[] = [6, 5, 4].map(rank => ({ suit: 'wan', rank }));
  const originalLayer = createOriginalLayer(host);
  const hu3d = createHu3DEffects(factory, camera);
  const catchStage = new Settlement3DStage(factory, finish, undefined, hu3d.fullJi, hu3d.unluckyJi);
  let session: ReturnType<Settlement3DStage['startCatchJi']> | undefined;
  let caught = 0, settlementDim = 0;
  const basicHu3d = new BasicHuEffect3D();
  const multiPaoStorm = new MultiPaoStorm3D();
  const winTileExtra = tile(seven);
  const secondWinTileExtra = tile(seven);
  winTileExtra.visible = false;
  secondWinTileExtra.visible = false;
  let basicHuKey = '';
  let prevHuT = 2;
  let stormKey = '';
  let prevStormT = 2;
  scene.add(hu3d.group, catchStage.group, basicHu3d.group, multiPaoStorm.group);
  let coins: ReturnType<typeof createScoreCoins> | undefined,
    coinKey = '';
  const score = ids.map(() => scoreLabel());
  score.forEach((s) => scene.add(s.sprite));
  const win = result(false),
    draw = result(true);
  const sevenPairs = result(false, '自摸结算'),
    plain = result(false, '素瓜豆结算');
  const robbed = ids.map((id) => result(false, '抢杠结算', id));
  let view = 'play',
    aspect = 1;
  function frame() {
    const dist = Math.max(17, 23 / aspect);
    camera.position.set(0, dist * (view === 'top' ? 0.995 : 0.73), dist * (view === 'top' ? 0.1 : 0.7));
    controls.target.set(0, 0, 0);
    controls.update();
  }
  function resize() {
    aspect = host.clientWidth / host.clientHeight;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    frame();
  }
  function setView(v: string) {
    view = v;
    controls.enabled = v === 'free';
    frame();
  }
  resize();
  setView(view);
  const smooth = T.MathUtils.smoothstep;
  function render(
    c: Cue,
    t: number,
    style: string,
    actor: number,
    source: number,
    sequence: string,
    compare2d = false,
    blastLevel: BlastLevel = DEFAULT_BLAST,
    blastPower: number = MATCH_BLAST_POWER,
    windPower: number = MATCH_WIND_POWER,
  ) {
    const settlement = c.group === '翻鸡与结算',
      scorePhase = ['分', '收', '鸡杠分', '杠分', '结', '查收'].includes(c.art);
    const a = point(actor, 3.25, 0.65),
      b = point(source, 3.25, 0.65);
    const blend = smooth(t, 0.08, 0.52);
    originalLayer(c, t, actor, source, compare2d);
    const rob = c.id === 'rob';
    const cueCard: Card =
      rob || sequence === '抢杠结算' ? robCard :
      c.id === 'charge' || c.id === 'fullJi'
        ? { suit: 'tiao', rank: 1 }
        : c.id === 'responsible'
          ? { suit: 'tong', rank: 8 }
          : seven;
    const actorYaw = (actor * Math.PI) / 2;
    const single = ['single', 'pureSingle'].includes(c.id);
    const winLocalX = ((single ? 1 : 13) - 6) * TILE_W + 0.28;
    const winWorldTarget = new T.Vector3(winLocalX, TILE_D / 2, 5.1).applyAxisAngle(
      T.Object3D.DEFAULT_UP, actorYaw,
    );
    let activeDim = hu3d.update(c.id, t, actor, source, cueCard, rob ? {
      origin: kongs[source][3].getWorldPosition(new T.Vector3()),
      target: { position: winWorldTarget, scale: 1 },
      power: windPower,
    } : undefined);
    const unlucky = c.id === 'unluckyJi';
    const full = c.id === 'fullJi';
    const gold = c.id === 'gold';
    const catchPhase = unlucky || full || c.id === 'catch';
    const goldCatch = sequence === '抢杠结算';
    const unluckyCard: Card = { suit: 'tong', rank: 5 };
    if (coins) coins.coins.visible = false;
    pieces.group.visible = false;
    basicHu3d.group.visible = false;
    multiPaoStorm.group.visible = false;
    winTileExtra.visible = false;
    secondWinTileExtra.visible = false;

    score.forEach((s) => (s.sprite.visible = false));
    const basicHu = c.id === 'self' || c.id === 'win';
    const isMultiWin = c.id === 'multiWin';
    const secondWinner = isMultiWin
      ? ([0, 1, 2, 3].find((s) => s !== actor && s !== source) ?? (actor + 2) % 4)
      : -1;
    const takes = c.id === 'peng' ? 2 : c.id === 'ming' ? 3 : c.id === 'an' ? 4 : c.id === 'bu' ? 3 : 0;
    const reveal =
      basicHu ||
      isMultiWin ||
      settlement ||
      c.group === '大牌牌型' ||
      (isHu3DCue(c.id) && c.id !== 'charge' && c.id !== 'responsible' && c.id !== 'ready');
    const after = c.id === 'after';
    const duel = after || rob;
    const layoutKey = c.id + sequence + actor + (duel ? source + view + (rob ? windPower : blastLevel + blastPower) : '');
    if (layoutKey !== handSignature) {
      session?.close();
      session = undefined;
      if (gold || c.id === 'flip' || c.id === 'flipped' || c.id === 'chicken') {
        session = catchStage.startFanJi(
          gold ? { suit: 'tiao', rank: 9 } : fanCards[1],
          gold ? [goldCard] : c.id === 'flipped' ? [] : c.id === 'chicken' ? [fanCards[0]] : fanCards,
          gold ? [goldCard] : [],
          value => { settlementDim = value; },
        );
      } else if (c.id === 'drawPattern') {
        session = catchStage.startScore(
          { id: 0, kind: 'score_pattern', settlement: draw, player: 0, card: seven },
          id => ((id + actor) % 4) as TableSide,
          camera,
          value => { settlementDim = value; },
        ) ?? undefined;
      } else if (catchPhase) {
        session = catchStage.startCatchJi(
          unlucky ? [unluckyCard] : full || sequence === '素瓜豆结算' ? [] : goldCatch ? [goldCard] : fanCards,
          goldCatch ? [goldCard] : [],
          () => caught,
          full ? [{ side: actor as TableSide, cards: [cueCard] }] : [],
          unlucky ? [actor as TableSide] : [],
        );
      }
      if (c.id === 'bu') pieces.setCard(cueCard);
      else if (c.id === 'peng' || c.id === 'ming' || c.id === 'an') pieces.setCard(seven);
      shownHands = handCards.map((cards, side) => {
        if (side !== actor) return cards;
        if (c.id === 'fullJi') {
          const other = cards.filter((card) => card.suit !== cueCard.suit || card.rank !== cueCard.rank);
          return [...other.slice(0, 10), cueCard, cueCard, cueCard];
        }
        if (sequence === '素瓜豆结算') return winningHand('pure');
        if (c.group === '大牌牌型' || sequence === '自摸结算')
          return winningHand(sequence === '自摸结算' ? 'seven' : c.id);
        return cards;
      });
      hands.forEach((row, s) =>
        row.forEach((mesh, i) => (mesh.material = factory.getMaterials(shownHands[s][i]))),
      );
      exposed.forEach((p, i) => {
        p.visible = single;
        if (!single) return;
        const seatAngle = (actor * Math.PI) / 2;
        const x = (i - 3) * 0.51 + Math.floor(i / 3) * 0.08;
        p.position.copy(point(actor, 4.98, TILE_D / 2));
        p.position.x += Math.cos(seatAngle) * x;
        p.position.z -= Math.sin(seatAngle) * x;
        p.rotation.set(-Math.PI / 2, seatAngle, 0, 'YXZ');
        p.material = factory.getMaterials({
          rank: 1 + Math.floor(i / 3),
          suit: c.id === 'pureSingle' || i < 6 ? 'wan' : 'tong',
        });
      });
      kongs.forEach((row, side) => row.forEach((m, i) => {
        m.visible = (duel && side === source && (!rob || i < 3)) || (unlucky && side === actor);
        if (m.visible) {
          const base = factory.getMaterials(rob ? cueCard : unluckyCard);
          m.material = unlucky ? finish.apply(base, 'chicken_reverse') : base;
        }
      }));
      // 样局的牌已在旋转过的座位组里，所以模拟直接使用局部坐标。
      blast = duel
        ? new KongBlast(
            0,
            () => [
              ...hands[source].filter((m) => m.visible).map<BlastTile>((root) => ({
                root,
                top: false,
                hand: source === 0 ? 'visible' : 'hidden',
              })),
              ...rivers[source].map((root) => ({ root, top: false })),
              ...kongs[source].filter((m) => m.visible).map((root, i) => ({ root, top: i === 3 })),
              ...walls[source].map<BlastTile>((root, i) => ({
                root,
                top: false,
                wall: i < 4 ? 'lower' : 'upper',
              })),
            ],
            rob
              ? { kind: 'wind', winnerYaw: (actor - source) * Math.PI / 2, power: windPower }
              : { kind: 'blast', level: blastLevel, power: blastPower },
          )
        : undefined;
      handSignature = layoutKey;
    }
    hands.forEach((h, s) =>
      h.forEach((p, i) => {
        p.visible = !(s === actor && (single ? i !== 0 : takes && i >= 13 - takes));
        if (((duel && s === source) || (unlucky && s === actor)) && i >= 10) p.visible = false;
        if (single && s === actor && i === 0) p.material = factory.getMaterials(seven);
        const isWinnerReveal = reveal && (s === actor || (isMultiWin && s === secondWinner));
        p.position.x = (i - 6) * (isWinnerReveal ? TILE_W : 0.51);
        p.rotation.x =
          isWinnerReveal || settlement || view === 'top'
            ? isWinnerReveal || settlement || s === 0
              ? -Math.PI / 2
              : Math.PI / 2
            : s === 0
              ? -0.27
              : 0;
        p.position.y = isWinnerReveal || settlement || view === 'top' ? TILE_D / 2 : TILE_H / 2 + 0.03;
      }),
    );

    // 胡牌者最右侧单独陈列带间距的胡牌张（一炮多响时两家胡牌者同时在最右侧亮出胡牌张）
    if (reveal && !rob && !unlucky && c.id !== 'fullJi' && !c.id.startsWith('draw')) {
      winTileExtra.visible = true;
      winTileExtra.material = factory.getMaterials(cueCard);
      winTileExtra.rotation.set(-Math.PI / 2, actorYaw, 0, 'YXZ');
      if ((c.id === 'win' || isMultiWin) && t < 0.1) {
        const u = smooth(t, 0, 0.1);
        const fromRiver = point(source, 2.2, TILE_D / 2);
        winTileExtra.position.lerpVectors(fromRiver, winWorldTarget, u);
        winTileExtra.position.y += Math.sin(u * Math.PI) * 0.48;
      } else {
        winTileExtra.position.copy(winWorldTarget);
      }

      if (isMultiWin && secondWinner >= 0) {
        const secYaw = (secondWinner * Math.PI) / 2;
        const secTarget = new T.Vector3(winLocalX, TILE_D / 2, 5.1).applyAxisAngle(
          new T.Vector3(0, 1, 0),
          secYaw,
        );
        secondWinTileExtra.visible = true;
        secondWinTileExtra.material = factory.getMaterials(cueCard);
        secondWinTileExtra.rotation.set(-Math.PI / 2, secYaw, 0, 'YXZ');
        if (t < 0.1) {
          const u = smooth(t, 0, 0.1);
          const fromRiver = point(source, 2.2, TILE_D / 2);
          secondWinTileExtra.position.lerpVectors(fromRiver, secTarget, u);
          secondWinTileExtra.position.y += Math.sin(u * Math.PI) * 0.48;
        } else {
          secondWinTileExtra.position.copy(secTarget);
        }
      }
    }
    const seaElapsed = t * c.seconds;
    const seaLoopBlend =
      c.art === '月'
        ? Math.min(1, seaElapsed / 0.3) * Math.min(1, Math.max(0, (c.seconds - seaElapsed) / 0.3))
        : 0;
    table.updateConsole({
      wallRemaining: 32,
      activeSide: actor as TableSide,
      dealerSide: 0,
      statusLabel: c.name,
      seaActive: c.art === '月',
      seaBlendOverride: c.art === '月' ? seaLoopBlend : null,
    });
    table.tick(seaElapsed);
    const basic = c.group === '基础动作';
    if (basic) {
      const action = basicHu || isMultiWin ? '胡' : c.id === 'peng' ? '碰' : '杠';
      labels.show(camera, action, isMultiWin ? [actor, secondWinner] : [actor], t, style === 'B');
    } else labels.hide();
    if (isMultiWin) {
      const nextStormKey = `multi-${source}`;
      if (stormKey !== nextStormKey || t < prevStormT - 0.5) {
        stormKey = nextStormKey;
        multiPaoStorm.prepare(source as TableSide);
      }
      prevStormT = t;
      activeDim = multiPaoStorm.update(t, camera);
    } else if (basicHu) {
      const mode = c.id === 'win' ? 'dianpao' : 'zimo';
      const srcSide = c.source ? (source as TableSide) : undefined;
      const nextKey = `${mode}-${actor}-${source}`;
      if (basicHuKey !== nextKey || t < prevHuT - 0.5) {
        basicHuKey = nextKey;
        basicHu3d.prepare(mode, actor as TableSide, srcSide);
      }
      prevHuT = t;
      activeDim = basicHu3d.update(mode, t, camera.quaternion, actor as TableSide, winWorldTarget);
    } else if (basic) {
      pieces.group.visible = true;
      pieces.group.position.copy(a);
      pieces.update(t, style, c.id === 'peng' ? '碰' : '杠', false, true);
      pieces.group.rotation.y = 0;
      const tiles = pieces.tiles;
      const yaw = (actor * Math.PI) / 2;
      // 模型从第一帧起就对齐该席位，整段动作只做平移。
      for (let i = 0; i < (c.id === 'peng' ? 3 : 4); i++) {
        const mesh = tiles[i],
          top = i === 3;
        mesh.rotation.set(c.id === 'an' && !top ? Math.PI / 2 : -Math.PI / 2, yaw, 0, 'YXZ');
        const target = sequence === '抢杠结算' && c.id === 'bu'
          ? kongs[actor][i].getWorldPosition(new T.Vector3())
          : new T.Vector3(
          3.25 + (top ? 1 : i) * 0.5,
          TILE_D * (top ? 1.5 : 0.5),
          4.96,
        ).applyAxisAngle(new T.Vector3(0, 1, 0), yaw);
        const external = (c.id === 'peng' && i === 2) || (c.id === 'ming' && top);
        const handIndex = c.id === 'bu' ? 12 : 13 - takes + i;
        const from =
          c.id === 'bu' && !top
            ? target
            : external
              ? b
              : hands[actor][handIndex].getWorldPosition(new T.Vector3());
        const u = external ? smooth(t, 0.46, 0.9) : smooth(t, 0.02, c.id === 'bu' ? 0.8 : 0.42);
        mesh.position.lerpVectors(from, target, u).sub(a);
        if (top && from !== target) mesh.position.y += 0.15 * Math.sin(u * Math.PI);
      }
    }
    if (session) {
      caught = full || unlucky ? 4 : 0;
      if (c.id === 'catch') {
        hands.forEach((row, side) => row.forEach((mesh, i) => {
          const card = shownHands[side][i];
          const base = factory.getMaterials(card);
          mesh.material = base;
          if (t < side * 0.12 || side === 1) return;
          const chang = (card.rank === 1 && card.suit === 'tiao') || (card.rank === 8 && card.suit === 'tong');
          const fan = !goldCatch && sequence !== '素瓜豆结算' && card.suit === 'wan'
            && fanCards.some(f => f.rank === card.rank);
          if (!chang && !fan) return;
          const lit = goldCatch && card.rank === goldCard.rank && card.suit === goldCard.suit;
          mesh.material = finish.apply(base, lit ? 'chicken_gold' : fan ? 'chicken_fan' : 'chicken_chang');
          caught++;
        }));
      }
      const elapsed = (c.id === 'chicken' ? 1460 : 0) + t * c.seconds * 1000;
      session.render(elapsed);
    }
    activeDim = Math.max(settlementDim, activeDim);
    key.intensity = 1.65 * (1 - activeDim * 0.9);
    hemi.intensity = 1.75 * (1 - activeDim * 0.92);
    (scene.background as T.Color).copy(baseBg).lerp(dimBg, activeDim);
    if (scorePhase) {
      const drawn = c.id.startsWith('draw'),
        r = drawn
          ? draw
          : sequence === '抢杠结算'
            ? robbed[(source - actor + 4) % 4]
            : sequence === '自摸结算'
              ? sevenPairs
              : sequence === '素瓜豆结算'
                ? plain
                : win;
      const transfers = c.id === 'transfer' ? chickenTransfers(r) : patternTransfers(r, 0);
      const payment: GameEffect = {
        id: 0,
        kind: c.id === 'transfer' ? 'score_pair' : 'score_pattern_pair',
        player: 0,
        card: seven,
        settlement: r,
      };
      const counts = ids.map(() => 0);
      if (c.id === 'transfer')
        for (const step of patternTransfers(r, 0)) {
          counts[step.from] -= step.amount;
          counts[step.to] += step.amount;
        }
      const collect = ['收', '结', '查收'].includes(c.art);
      if (collect)
        transfers.forEach((step, i) => {
          if (t * c.seconds * 1000 >= scoreTransferStart(payment, i) + SCORE_ARRIVE_MS) {
            counts[step.from] -= step.amount;
            counts[step.to] += step.amount;
          }
        });
      if (collect) {
        const signature = [sequence, actor, source, c.id].join('-');
        if (coinKey !== signature) {
          coins?.dispose();
          coins = createScoreCoins(payment, (id) => (id + actor) % 4);
          scene.add(coins.coins);
          coinKey = signature;
        }
        coins!.coins.visible = true;
        coins!.update(t * c.seconds * 1000);
      }
      ids.forEach((id) => {
        const s = score[id];
        s.sprite.visible = t >= id * 0.055;
        s.sprite.position.copy(point((id + actor) % 4, 3.35, 1.24));
        const signed = (v: number) => (v > 0 ? '+' : '') + v;
        s.set(
          collect
            ? signed(counts[id])
            : c.art === '鸡杠分'
              ? '鸡 ' + signed(r.jiScores[id]) + ' 杠 ' + signed(r.gangScores[id])
              : c.art === '杠分'
                ? '杠 ' + signed(r.gangScores[id])
                : '牌 ' + displayedPattern(r, id as PlayerId),
        );
      });
    }
    if (blast) {
      blast.update(t);
      blast.draw(() => renderer.render(scene, camera));
    } else if (catchStage.flip.root.visible) catchStage.flip.draw(renderer, scene, camera, walls[actor][7]);
    else hu3d.render(renderer, scene);
  }
  return { render, resize, setView };
}
