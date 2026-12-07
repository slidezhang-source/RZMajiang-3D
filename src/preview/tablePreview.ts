import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TableEnvironment } from '../world/TableEnvironment';
import { RoundedTileFactory, TILE_D, TILE_W, TILE_H } from '../world/RoundedTileFactory';
import { createActionPieces } from './actionPieces';
import { makeWater } from './water';
import { brushTrail } from './brushTrail';
import { motif } from './motifs';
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
  const players = ids.map((id) => ({
    id,
    hand: [1, 1, 1, 2, 3, 4, 5, 6, 7, 7, 8, 9, 9].map((rank) => ({ suit: 'wan' as const, rank })),
    pengArea: [],
    gangArea: [],
    discardHistory: [],
    isTing: id !== 1,
    isBaoTing: false,
    hasBaoTing: false,
  }));
  const ting = { 0: true, 1: false, 2: true, 3: true };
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
  host.append(renderer.domElement);
  const scene = new T.Scene();
  scene.background = new T.Color(0x091c19);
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
  scene.add(key, new T.HemisphereLight(0xfffaef, 0x739083, 1.75));
  const factory = new RoundedTileFactory();
  function tile(c: Card | null, parent: T.Object3D = scene) {
    const m = new T.Mesh(factory.geometry, factory.getMaterials(c));
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const hands = ids.map((s) => {
    const seat = new T.Group();
    seat.rotation.y = (s * Math.PI) / 2;
    scene.add(seat);
    for (let i = 0; i < 8; i++) {
      const m = tile(null, seat);
      m.position.set(((i % 4) - 1.5) * 0.5, TILE_D * (0.5 + Math.floor(i / 4)), 3.95);
      m.rotation.x = Math.PI / 2;
    }
    for (let i = 0; i < 5; i++) {
      const m = tile(handCards[s][i], seat);
      m.position.set(-0.94 + i * TILE_W, TILE_D / 2, 1.66);
      m.rotation.x = -Math.PI / 2;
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
  scene.add(pieces.group);
  const moving = Array.from({ length: 4 }, () => tile(seven));
  const water = makeWater();
  scene.add(water.group);
  const stroke = brushTrail();
  scene.add(stroke.group);
  const ringGeo = new T.TorusGeometry(0.34, 0.025, 8, 48);
  const rings = Array.from({ length: 52 }, () => {
    const r = new T.Mesh(ringGeo, new T.MeshBasicMaterial({ color: 0xefce7d }));
    r.rotation.x = -Math.PI / 2;
    scene.add(r);
    return r;
  });
  const score = ids.map(() => scoreLabel());
  score.forEach((s) => scene.add(s.sprite));
  const win = result(false),
    draw = result(true);
  const sevenPairs = result(false, '自摸结算'),
    plain = result(false, '素瓜豆结算');
  const robbed = ids.map((id) => result(false, '抢杠结算', id));
  const tokenGeo = new T.CylinderGeometry(0.15, 0.15, 0.055, 32);
  const tokens = ids.map(() => {
    const token = new T.Mesh(
      tokenGeo,
      new T.MeshStandardMaterial({ color: 0xd5b678, metalness: 0.48, roughness: 0.32 }),
    );
    scene.add(token);
    return token;
  });
  let view = 'play',
    aspect = 1,
    design = '',
    model: ReturnType<typeof motif> | undefined;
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
  function render(c: Cue, t: number, style: string, actor: number, source: number, sequence: string) {
    const settlement = c.group === '翻鸡与结算',
      scorePhase = ['分', '收', '鸡杠分', '杠分', '结', '查', '查收'].includes(c.art);
    const a = point(actor, 3.25, 0.65),
      b = point(source, 3.25, 0.65);
    const blend = smooth(t, 0.08, 0.52);
    const cinematic = [
      'dragon',
      'earthDragon',
      'purePairs',
      'pureSingle',
      'pureSeven',
      'pureDragon',
      'pureEarth',
      'sky',
      'earth',
      'gold',
    ].includes(c.id);
    const dim = cinematic ? smooth(t, 0, 0.13) * (1 - smooth(t, 0.7, 1)) : 0;
    key.intensity = 1.65 - dim * 0.88;
    tokens.forEach((token) => (token.visible = false));
    stroke.group.visible = style === 'B';
    if (stroke.group.visible) {
      const start = c.source ? b : a.clone().add(new T.Vector3(-0.85, 0, 0.6));
      const end = a.clone().add(new T.Vector3(0.6, 0, -0.38));
      stroke.update(start, end, t);
    }
    const hash = c.id + style;
    if (hash !== design) {
      if (model) {
        scene.remove(model.root);
        model.dispose();
      }
      model = motif(c.art, style);
      scene.add(model.root);
      design = hash;
    }
    const m = model!;
    m.root.visible = false;
    pieces.group.visible = false;
    water.group.visible = false;
    moving.forEach((p) => (p.visible = false));
    rings.forEach((p) => (p.visible = false));
    score.forEach((s) => (s.sprite.visible = false));
    const takes = c.id === 'peng' ? 2 : c.id === 'ming' ? 3 : c.id === 'an' ? 4 : c.id === 'bu' ? 3 : 0;
    const reveal = settlement || c.group === '大牌牌型';
    const single = ['single', 'pureSingle'].includes(c.id);
    const layoutKey = c.id + sequence + actor;
    if (layoutKey !== handSignature) {
      shownHands = handCards.map((cards, side) => {
        if (side !== actor) return cards;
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
      handSignature = layoutKey;
    }
    hands.forEach((h, s) =>
      h.forEach((p, i) => {
        p.visible = !(s === actor && (single ? i !== 0 : takes && i >= 13 - takes));
        if (single && s === actor && i === 0) p.material = factory.getMaterials(seven);
        p.rotation.x =
          reveal || view === 'top'
            ? reveal || s === 0
              ? -Math.PI / 2
              : Math.PI / 2
            : s === 0
              ? -0.27
              : 0;
        p.position.y = reveal || view === 'top' ? TILE_D / 2 : TILE_H / 2 + 0.03;
      }),
    );
    table.updateConsole({
      wallRemaining: 32,
      activeSide: actor as TableSide,
      dealerSide: 0,
      statusLabel: c.name,
      seaActive: c.art === '月',
    });
    table.tick(t * c.seconds);
    function flight(i: number, start: T.Vector3, end: T.Vector3, u: number, card: Card = seven) {
      const p = moving[i];
      p.visible = true;
      p.material = factory.getMaterials(card);
      p.position.lerpVectors(start, end, u);
      p.position.y += Math.sin(Math.PI * u) * 0.85;
      p.rotation.set(-Math.PI / 2 + 0.38 * Math.sin(u * Math.PI), 0, 0);
      return p;
    }
    function mark(i: number, pos: T.Vector3, k: number) {
      const r = rings[i];
      r.visible = k > 0;
      r.position.copy(pos);
      r.scale.setScalar(0.65 + k * 0.65);
      r.material.color.set(style === 'C' ? 0x85def0 : style === 'B' ? 0xe6dbbc : 0xf0c676);
    }
    const basic = c.group === '基础动作',
      hu = c.id.startsWith('win') || c.id.startsWith('self');
    if (basic) {
      pieces.group.visible = true;
      pieces.group.position.copy(a);
      pieces.update(t, style, hu ? '胡' : c.id === 'peng' ? '碰' : '杠', false, camera.quaternion, true);
      pieces.group.rotation.y = 0;
      const tiles = pieces.group.children.slice(0, 4);
      if (takes && c.id !== 'bu') {
        for (let i = 0; i < (c.id === 'an' ? 4 : takes); i++) {
          const target = tiles[i].position.clone();
          const start = hands[actor][13 - takes + i].getWorldPosition(new T.Vector3()).sub(a);
          tiles[i].position.lerpVectors(start, target, smooth(t, 0, 0.35));
        }
      }
      if (c.id === 'an')
        tiles.forEach((p, i) => {
          if (i !== 1) p.rotation.x = Math.PI / 2;
        });
      if (c.id === 'bu') {
        const p = tiles[3];
        const end = p.position.clone();
        p.position
          .copy(point(actor, 5, 0.8))
          .sub(a)
          .lerp(end, smooth(t, 0.03, 0.42));
      }
      if (c.source) {
        const incoming = tiles[c.id === 'peng' ? 2 : hu ? 0 : 3];
        const target = incoming.position.clone();
        incoming.position.copy(b).sub(a).lerp(target, blend);
        incoming.position.y += Math.sin(Math.PI * blend) * 0.95;
      }
      if (!hu) {
        const meld = point(actor, 4.95, 0.0);
        const angle = (actor * Math.PI) / 2;
        meld.x += Math.cos(angle) * 3.45;
        meld.z -= Math.sin(angle) * 3.45;
        const finish = smooth(t, 0.73, 1);
        pieces.group.position.lerp(meld, finish);
        pieces.group.rotation.y = angle * finish;
      } else pieces.group.rotation.y = 0;
    } else if (!scorePhase && !['翻', '金翻', '单翻', '揭', '捉'].includes(c.art)) {
      const face: Card =
        c.art === '鸡'
          ? { rank: c.id === 'charge' ? 1 : 8, suit: c.id === 'charge' ? 'tiao' : 'tong' }
          : seven;
      const piece = flight(0, c.source ? b : a, a, blend, face);
      if (c.id === 'ready') piece.rotation.z = (smooth(t, 0.38, 0.76) * Math.PI) / 2;
    }
    if (hu || (!basic && !settlement) || c.id === 'plain') {
      m.root.visible = true;
      m.root.position.copy(a);
      m.root.position.y += 0.9;
      m.root.position.x -= 0.45;
      if (c.source && !hu)
        m.root.position.lerpVectors(b, a, blend).y += 0.65 + Math.sin(blend * Math.PI) * 0.45;
      m.root.quaternion.copy(camera.quaternion);
      m.update(t);
      m.root.scale.multiplyScalar(c.group === '大牌牌型' ? 1.72 : 1.26);
      if (c.art === '鸡') {
        m.root.position.y += 0.32 * Math.abs(Math.sin(t * Math.PI * 3));
        if (!c.source) m.root.position.x += 1.3 * (blend - 0.5);
      }
      if (c.id === 'breakBell') {
        m.root.rotation.z += Math.sin(t * 40) * 0.25 * (1 - blend);
      }
      if (c.id === 'rob' || c.id === 'after') {
        for (let i = 1; i <= 3; i++) {
          const p = flight(i, b, b, 1);
          p.position.x += (i - 2) * TILE_W;
        }
      }
    }
    if (!basic && style === 'C') {
      water.group.visible = true;
      water.group.position.copy(
        ['翻', '金翻', '单翻', '揭', '捉'].includes(c.art) ? new T.Vector3() : a,
      );
      water.group.position.y = 0.57;
      water.update('杠', t, 0.23);
    }

    if (['翻', '金翻', '单翻', '揭'].includes(c.art)) {
      const origin = new T.Vector3(0, 0.75, 0);
      const values =
        c.art === '金翻' ? [9, 1] : c.art === '单翻' ? [5] : c.art === '揭' ? [6] : [5, 4, 5, 6];
      values.forEach((rank, i) => {
        const start = i === 0 ? 0 : (0.7 + (i - 1) * 0.08) / c.seconds;
        const u = smooth(t, start, start + 0.26);
        const pos = origin.clone();
        pos.x = (i - (values.length - 1) / 2) * 0.62;
        const p = flight(i, origin, pos, u, { rank, suit: c.art === '金翻' ? 'tiao' : 'wan' });
        p.visible = t >= start;
        p.rotation.x = Math.PI / 2 - Math.PI * u;
        if (c.art === '金翻' && i) mark(i, pos, u);
      });
    }
    if (c.id === 'catch') {
      let k = 0;
      hands.forEach((h, s) =>
        h.forEach((p, i) => {
          const card = shownHands[s][i];

          if ((card.suit === 'tiao' && card.rank === 1) || (card.suit === 'tong' && card.rank === 8)) {
            const pos = p.getWorldPosition(new T.Vector3());
            pos.y += 0.19;
            const reveal = smooth(t, s * 0.14, s * 0.14 + 0.2);
            mark(k++, pos, reveal);
          }
        }),
      );
    }
    if (c.id === 'catch') {
      // 数字由当前牌桌上已点亮的匹配牌得出。
      const count = rings.filter((r) => r.visible).length;
      const label = score[0];
      label.sprite.visible = true;
      label.sprite.position.set(0, 1.12, 0);
      label.set('捉鸡 ' + count);
    }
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
      const counts = ids.map(() => 0);
      if (c.id === 'transfer')
        for (const step of patternTransfers(r, 0)) {
          counts[step.from] -= step.amount;
          counts[step.to] += step.amount;
        }
      const collect = ['收', '结', '查收'].includes(c.art);
      if (collect)
        transfers.forEach((step, i) => {
          const parallel = c.id === 'collect';
          const u = T.MathUtils.clamp((parallel ? t : t * transfers.length - i) * 1.25, 0, 1);
          if (u >= 1) {
            counts[step.from] -= step.amount;
            counts[step.to] += step.amount;
          } else if (u > 0 && step.amount) {
            const start = point((step.from + actor) % 4, 3, 0.82),
              end = point((step.to + actor) % 4, 3, 0.82);
            const token = tokens[i % 4];
            token.visible = true;
            token.position.lerpVectors(start, end, u);
            token.position.y += Math.sin(Math.PI * u) * 0.7;
            token.rotation.x = u * Math.PI * 2;
            token.material.color.set(style === 'C' ? 0x8ddadf : style === 'B' ? 0xf2debc : 0xd5b678);
            if (style === 'B') stroke.update(start, end, u);
          }
        });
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
    renderer.render(scene, camera);
  }
  return { render, resize, setView };
}
