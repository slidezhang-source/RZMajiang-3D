import { createPaperTexture } from '../../world/paperFelt';
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedTileFactory, TILE_D, TILE_H } from '../../world/RoundedTileFactory';
import { TableEnvironment, SIDE_ROTATIONS, TABLE_OUTER } from '../../world/TableEnvironment';
import type { TableSide } from '../../core/types';

// 只用于排版的牌面样例。三种花色依次用 1–9、11–19、21–29 表示。
export const suits = ['wan', 'tiao', 'tong'] as const;
export const faces = [3, 4, 5, 5, 5, 12, 13, 14, 26, 27, 28, 29, 29];
export const rivers = [
  [1, 18, 21, 9, 22, 16],
  [19, 24, 1, 17, 8, 29],
  [23, 9, 11, 6, 25, 19],
  [7, 29, 22, 8, 11],
];
export const views = ['实战视角', '茶室俯视', '自由观赏'] as const;
export const scenes = ['碰杠胡', '出牌', '报听', '换三张', '单局结算'] as const;
export type Scene = (typeof scenes)[number];
export type View = (typeof views)[number];
export type TableState = { scene: Scene; view: View; large: boolean; selected: number[]; hint: boolean };
export const card = (n: number) => ({ suit: suits[Math.floor(n / 10)], rank: n % 10 });
export const label = (n: number) => '一二三四五六七八九'[(n % 10) - 1] + '万条筒'[Math.floor(n / 10)];

export function mountTable(host: HTMLElement, pick: (index: number) => void) {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  host.append(canvas);
  const world = new T.Scene();
  const paperTexture = createPaperTexture();
  const table = new TableEnvironment(paperTexture);
  table.paperBlend.value = 0.78;
  const lamp = new T.PointLight(0xffefd5, 5, 9);
  lamp.position.set(0, 4, 5);
  table.group.add(lamp);
  const factory = new RoundedTileFactory();
  const camera = new T.PerspectiveCamera(38, 1, 0.1, 90);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minPolarAngle = 0.04;
  controls.maxPolarAngle = 1.21;
  const key = new T.DirectionalLight(0xfff7e5, 1.82);
  key.position.set(-4, 10, 5);
  const rim = new T.DirectionalLight(0xe2f6ff, 0.64);
  rim.position.set(6, 7, -5);
  world.add(table.group, key, rim, new T.HemisphereLight(0xfffcf4, 0xf4d6ad, 1.25));

  const shade = document.createElement('canvas');
  shade.width = shade.height = 128;
  const ctx = shade.getContext('2d')!;
  ctx.filter = 'blur(8px)';
  ctx.fillRect(18, 18, 92, 92);
  const contact = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(shade),
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const plane = new T.PlaneGeometry(1, 1);
  const seats = ([0, 1, 2, 3] as TableSide[]).map((side) => {
    const g = new T.Group();
    g.rotation.y = SIDE_ROTATIONS[side];
    world.add(g);
    return g;
  });
  const hand: T.Mesh[] = [];
  let current: TableState,
    hover = -1,
    disposed = false,
    ready = false;
  function render() {
    if (ready && !disposed) renderer.render(world, camera);
  }
  controls.addEventListener('change', render);
  function fit() {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h || !current) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.zoom = 1;
    camera.clearViewOffset();
    const top = current.view === '茶室俯视';
    controls.enabled = current.view === '自由观赏';
    camera.position.set(0, top ? 18 : 12.7, top ? 0.01 : 13.3);
    camera.lookAt(0, 0, 0);
    controls.update();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // 用桌沿的投影为 HUD 留出空间，操作栏不随镜头角度移动。
    const bounds = new T.Box3();
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        for (const y of [-0.24, 0.31]) {
          bounds.expandByPoint(
            new T.Vector3((x * TABLE_OUTER) / 2, y, (z * TABLE_OUTER) / 2).project(camera),
          );
        }
    const size = bounds.getSize(new T.Vector3());
    const center = bounds.getCenter(new T.Vector3());
    camera.zoom = Math.min(1.96 / size.x, 1.96 / size.y) * (controls.enabled ? 0.86 : 1);
    camera.setViewOffset(w, h, 0, (-center.y * camera.zoom * h) / 2, w, h);
    render();
  }
  function put(side: number, n: number, x: number, z: number, rotation: number, scale = 1, layer = 0) {
    const tile = new T.Mesh(factory.geometry, factory.getMaterials(n ? card(n) : null));
    const flat = Math.abs(rotation) > 1;
    tile.position.set(x, (flat ? TILE_D * (layer + 0.5) : TILE_H * 0.53) * scale + 0.012, z);
    tile.rotation.x = rotation;
    tile.scale.setScalar(scale);
    seats[side].add(tile);
    if (!layer) {
      const shadow = new T.Mesh(plane, contact);
      shadow.rotation.x = -Math.PI / 2;
      shadow.scale.set(0.79 * scale, (flat ? 1 : 0.64) * scale, 1);
      shadow.position.set(x + 0.023, 0.014, z - 0.03);
      seats[side].add(shadow);
    }
    return tile;
  }
  function paintHand() {
    hand.forEach((mesh, i) => {
      const selected = current.selected.includes(i);
      const lift = selected
        ? 0.34
        : hover === i
          ? 0.22
          : current.hint && i === hand.length - 1
            ? 0.16
            : 0;
      mesh.position.y = mesh.userData.y + lift;
      mesh.position.z = 5.13 - lift * 0.63;
    });
    render();
  }
  function layout(state: TableState) {
    const { scene, view, large } = state;
    const top = view === '茶室俯视';
    const response = scene === '碰杠胡',
      settled = scene === '单局结算',
      exchange = scene === '换三张';
    seats.forEach((s) => s.clear());
    hand.length = 0;
    const cards = response || exchange ? faces : [...faces, settled ? 5 : 19];
    const scale = large ? (host.clientHeight < 440 ? 1.39 : 1.24) : 1.09;
    cards.forEach((n, i) => {
      const mesh = put(
        0,
        n,
        (i - (cards.length - 1) / 2) * 0.493 * scale + (i === 13 ? 0.19 : 0),
        5.13,
        top || settled ? -Math.PI / 2 : -0.46,
        scale,
      );
      mesh.userData.y = mesh.position.y;
      hand.push(mesh);
    });
    for (let side = 0; side < 4; side++) {
      if (side)
        for (let i = 0; i < 13; i++) {
          const n = settled ? ((i + side) % 9) + 1 + 10 * ((i + side) % 3) : 0;
          put(
            side,
            n,
            (i - 6) * 0.494,
            5.07,
            settled ? -Math.PI / 2 : top || side === 1 ? Math.PI / 2 : 0,
          );
        }
      if (!exchange) rivers[side].forEach((n, i) => put(side, n, (i - 2.5) * 0.495, 1.91, -Math.PI / 2));
      const stacks = exchange ? 7 : 4;
      for (let i = 0; i < stacks; i++)
        for (let level = 0; level < 2; level++)
          put(side, 0, (i - (stacks - 1) / 2) * 0.489, 3.96, Math.PI / 2, 1, level);
    }
    if (response) {
      const discard = put(3, 5, -0.99, 2.81, -Math.PI / 2, 1.18);
      discard.position.y += 0.08;
      marker.position.set(-2.81, 0.83, top ? -1.51 : -0.99);
      marker.rotation.x = top ? Math.PI / 2 : 0;
    }
    marker.visible = response;
    table.updateConsole({
      wallRemaining: exchange ? 56 : 32,
      activeSide: settled ? null : 0,
      statusLabel: response
        ? '轮到你响应'
        : settled
          ? '本局结束'
          : exchange
            ? '开局换牌'
            : scene === '报听'
              ? '请选择报听牌'
              : '轮到你出牌',
      seaActive: false,
      dealerSide: 2,
    });
    table.tick(0.4);
  }
  const marker = new T.Mesh(
    new T.ConeGeometry(0.105, 0.18, 4),
    new T.MeshBasicMaterial({ color: 0xffd575 }),
  );
  marker.rotation.z = Math.PI;
  world.add(marker);

  const ray = new T.Raycaster();
  function hit(e: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - box.left) * 2) / box.width - 1,
        1 - ((e.clientY - box.top) * 2) / box.height,
      ),
      camera,
    );
    const first = ray.intersectObjects(hand, false)[0];
    return first ? hand.indexOf(first.object as T.Mesh) : -1;
  }
  function setHover(i: number) {
    if (hover === i) return;
    hover = i;
    canvas.style.cursor = i >= 0 ? 'pointer' : controls.enabled ? 'grab' : 'default';
    paintHand();
  }
  function interactive() {
    return !controls.enabled && ['出牌', '报听', '换三张'].includes(current.scene);
  }
  canvas.onpointermove = (e) => {
    if (interactive() && e.pointerType !== 'touch') setHover(hit(e));
  };
  canvas.onpointerleave = () => setHover(-1);
  canvas.onpointerup = (e) => {
    if (interactive()) {
      const i = hit(e);
      if (i >= 0) pick(i);
    }
  };
  const resize = new ResizeObserver(() => {
    if (current) {
      layout(current);
      fit();
      paintHand();
    }
  });
  resize.observe(host);
  const loading = factory.preload().then(() => {
    if (!disposed) {
      ready = true;
      render();
      canvas.classList.add('loaded');
    }
  });
  return {
    update(state: TableState) {
      const reset =
        !current ||
        current.view !== state.view ||
        current.scene !== state.scene ||
        current.large !== state.large;
      current = state;
      if (reset) {
        hover = -1;
        layout(state);
        fit();
      }
      paintHand();
    },
    dispose() {
      disposed = true;
      resize.disconnect();
      controls.dispose();
      canvas.remove();
      void loading.then(() => {
        const assets = new Set<{ dispose(): void }>();
        world.traverse((o) => {
          if (o instanceof T.Mesh) {
            assets.add(o.geometry);
            for (const mat of [o.material].flat()) {
              assets.add(mat);
              if (mat.map) assets.add(mat.map);
            }
          }
        });
        for (const { suit } of [card(1), card(11), card(21)])
          for (let rank = 1; rank <= 9; rank++) {
            for (const mat of factory.getMaterials({ suit, rank })) {
              assets.add(mat);
              if ('map' in mat && mat.map instanceof T.Texture) assets.add(mat.map);
            }
          }
        assets.forEach((a) => a.dispose());
        paperTexture.dispose();
        renderer.dispose();
      });
    },
  };
}
