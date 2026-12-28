import type { LoadingTheme } from './theme';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const TAU = Math.PI * 2;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const material = (color: number, specular = 0x554932) =>
  new T.MeshPhongMaterial({ color, specular, shininess: 52 });

function tile(face: string) {
  const piece = new T.Group();
  function bevel(w: number, h: number, d: number, r: number, z: number, mat: T.Material | T.Material[]) {
    const mesh = new T.Mesh(new RoundedBoxGeometry(w, h, d, 5, r), mat);
    mesh.position.z = z;
    piece.add(mesh);
  }
  bevel(96, 133, 19, 8, -13, material(0x155f4c, 0x91a484));
  bevel(95.3, 132.5, 10, 5, -6, material(0xc9a560));
  // The alternate tile sprites include an outer shadow. UVs sample only the printed face.
  const map = new T.TextureLoader().load(
    import.meta.env.BASE_URL + 'tiles/mahjong_tiles_1/' + face + '.png',
  );
  map.colorSpace = T.SRGBColorSpace;
  map.offset.set(0.134, 0.096);
  map.repeat.set(0.73, 0.805);
  const ivory = material(0xfff5d9);
  const print = material(0xfffdf9, 0x33271a);
  print.map = map;
  bevel(96, 133, 31, 9, 6, [ivory, ivory, ivory, ivory, print, ivory]);
  return piece;
}

// One continuous rounded cube surface. Each pip is a concave spherical cap in the mesh.
function dieGeometry() {
  const size = 74,
    half = size / 2,
    radius = 11;
  const geo = new T.BoxGeometry(size, size, size, 96, 96, 96);
  const pos = geo.attributes.position;
  const colors: number[] = [];
  const pipRows = [
    [],
    [[0, 0]],
    [
      [-1, 1],
      [1, -1],
    ],
    [
      [-1, 1],
      [0, 0],
      [1, -1],
    ],
    [
      [-1, 1],
      [1, 1],
      [-1, -1],
      [1, -1],
    ],
  ];
  pipRows.push([...pipRows[4], [0, 0]], [...pipRows[4], [-1, 0], [1, 0]]);
  const ivory = new T.Color(0xfff4da),
    red = new T.Color(0xbc2617),
    ink = new T.Color(0x123a32);
  const p = new T.Vector3(),
    core = p.clone(),
    n = p.clone(),
    tint = new T.Color();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(geo.attributes.normal, i);
    const count = [3, 4, 2, 5, 1, 6][Math.floor(i / (97 * 97))];
    const u = n.x ? p.z : p.x,
      v = n.y ? p.z : p.y;
    core.copy(p).clampScalar(-half + radius, half - radius);
    p.sub(core).setLength(radius).add(core);
    tint.copy(ivory);
    const r = count === 1 ? 10.8 : 5.95;
    for (const [a, b] of pipRows[count]) {
      const d = Math.hypot(u - a * 16, v - b * 16);
      if (d > r + 0.35) continue;
      p.addScaledVector(n, -r * 0.34 * Math.max(0, 1 - (d / r) ** 2));
      tint.lerp(count === 1 || count === 4 ? red : ink, clamp((r + 0.35 - d) * 1.9));
    }
    colors.push(tint.r, tint.g, tint.b);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function pieces(canvas: HTMLCanvasElement, mode: LoadingTheme) {
  const isTiles = mode === 'tiles';
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-290, 290, 180, -180, 1, 1200);
  camera.position.z = 600;
  scene.add(new T.HemisphereLight(0xfffffa, 0xb9ab90, 1.56));
  function light(color: number, power: number, x: number, y: number, z: number) {
    const lamp = new T.DirectionalLight(color, power);
    lamp.position.set(x, y, z);
    scene.add(lamp);
  }
  light(0xfff8e6, 2.06, -3, 5, 4);
  light(0xccecdf, 0.62, 5, 1, 2);
  light(0xffe4ae, 2.3, 1, 4, -3);
  const tiles = isTiles ? ['1wan', '1tong', '1tiao'].map(tile) : [];
  const dice: T.Mesh[] = [];
  if (!isTiles) {
    const diceGeometry = dieGeometry();
    const diceMaterial = new T.MeshPhongMaterial({ vertexColors: true, shininess: 38, specular: 0x403425 });
    dice.push(new T.Mesh(diceGeometry, diceMaterial), new T.Mesh(diceGeometry, diceMaterial));
    dice.forEach((m) => m.scale.setScalar(0.919));
  }
  scene.add(...tiles, ...dice);
  function draw(time: number, quiet: boolean) {
    tiles.forEach((m, i) => {
      const side = [-1, 1, 0][i],
        delay = [0, 0.17, 0.32][i];
      const enter = quiet ? 1 : smooth((time - delay * 0.65 + 0.07) / 0.55);
      const t = quiet ? 0 : time;
      const wave = Math.sin(t * 2.24 - side * 1.12);
      const lift = quiet ? 0 : Math.pow((1 + wave) / 2, 3);
      m.scale.setScalar((0.82 + enter * 0.18) * (side ? 0.925 : 1));
      m.position.set(
        side * (90 + wave * 3) * enter,
        (side ? -15 : 7) + lift * 11 - (1 - enter) * 52,
        side ? -13 : 45,
      );
      m.rotation.set(
        0.31 + wave * 0.065,
        side * -0.34 + 0.09 * Math.sin(t * 1.6 + 1.8 * i) + (1 - enter) * Math.PI,
        side * (-0.29 - 0.055 * lift) * enter + 0.024 * wave,
        'ZXY',
      );
    });
    dice.forEach((m, i) => {
      const side = i ? 1 : -1;
      const t = quiet ? 1.8 : Math.max(0, time - i * 0.24);
      const phase = t % 3.7;
      const angle = smooth(phase / 1.22);
      const jump = quiet ? 0 : Math.sin(clamp(phase / 1.19) * Math.PI);
      const bob = quiet ? 0 : Math.sin(t * 2.15 + i * 2);
      const roll = quiet ? 0 : Math.floor(t / 3.7) + angle;
      m.position.set(side * (51 + 4 * jump), i ? -21 + 28 * jump + bob * 4 : 15 + 25 * jump + bob * 5, 0);
      m.rotation.set(
        0.51 + bob * 0.072 + roll * TAU,
        (i ? 1.93 : -0.58) + side * roll * Math.PI,
        side * 0.2 + 0.13 * bob - jump * 0.51,
        'ZXY',
      );
    });
    renderer.render(scene, camera);
  }

  function dispose() {
    const materials = new Set<T.MeshPhongMaterial>();
    const geometry = new Set<T.BufferGeometry>();
    scene.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return;
      geometry.add(obj.geometry);
      for (const mat of [obj.material].flat()) materials.add(mat);
    });
    geometry.forEach((g) => g.dispose());
    materials.forEach((m) => {
      m.map?.dispose();
      m.dispose();
    });
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return { draw, dispose };
}
