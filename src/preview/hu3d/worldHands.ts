import * as T from 'three';
import { group, palette, smooth } from './carving';
import { titles, worldSeconds, type WorldHand } from './bigHandEffects';
import { inscription } from './featuredHu';
import { dragonFlight } from './dragonReliefs';
import { palace } from './architecturalModels';
import { riverJourney } from './river';
import type { Card } from '@engine/types/card';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { seatMagic } from './seatMagic';
import { doubleHappiness } from './doubleHappiness';

function skyDome(root: T.Group) {
  const sky = new T.Mesh(
    new T.SphereGeometry(65, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      transparent: true,
      depthWrite: false,
      uniforms: {
        upper: { value: new T.Color() },
        horizon: { value: new T.Color() },
        fade: { value: 0 },
      },
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      varying vec3 ray;
      uniform vec3 upper,horizon;
      uniform float fade;
      void main(){
        vec3 dir=normalize(ray);
        float h=dir.y;
        vec3 c=mix(horizon,upper,smoothstep(-.03,.43,abs(h)));
        float haze=.5+.5*sin(27.*dir.x+cos(dir.y*48.)+sin(dir.x*44.));
        c+=horizon*.23*haze*exp(-7.*abs(h));
        gl_FragColor=vec4(c,fade);
        #include <colorspace_fragment>
      }`,
    }),
  );
  sky.renderOrder = -10;
  root.add(sky);
  return sky;
}

export function createWorldHands(camera: T.PerspectiveCamera, tiles: RoundedTileFactory) {
  const root = new T.Group();
  const p = palette();
  const sky = skyDome(root);
  const spot = new T.SpotLight(0xffc884, 0, 13, 0.43, 0.66);
  spot.visible = false;
  root.add(spot, spot.target);
  // 海面尽头进入晨雾。完全被雾遮住时切回原机位，避免快速倒飞过河谷。
  const haze = new T.Mesh(
    new T.SphereGeometry(1, 24, 12),
    new T.MeshBasicMaterial({
      color: 0xffebcd,
      side: T.BackSide,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    }),
  );
  haze.renderOrder = 30;
  root.add(haze);
  const lens = new T.PerspectiveCamera();
  const destination = new T.Vector3();
  const target = new T.Vector3();
  const riverFog = new T.FogExp2(0xffddac, 0.057);
  const labels = new Map<WorldHand, T.Sprite>();
  const valley = group(root);
  const summit = group(root);
  let journey: ReturnType<typeof riverJourney> | undefined;
  let heaven: ReturnType<typeof palace> | undefined;
  const localScenes = new Map<
    WorldHand,
    { node: T.Group; update: (t: number, card: Card) => void }
  >();
  const dragons = new Map<boolean, { node: T.Group; update: ReturnType<typeof dragonFlight> }>();
  const hidden: T.Object3D[] = [];
  let reveal = 0,
    fogDensity = 0;
  const twilight = new T.Color(0x214e8c),
    dawn = new T.Color(0xffaf78);
  function update(id: WorldHand, t: number, actor: number, card: Card) {
    const local = id === 'pure' || id === 'seven' || id === 'single' || id === 'pairs';
    const pure = id === 'pureDragon' || id === 'pureEarth';
    const river = id === 'earth' || id === 'sky';
    const skyHand = id === 'sky';
    const seconds = t * worldSeconds[id];
    const enter = smooth(seconds, 0, 1.46);
    const leave = river ? 1 - smooth(t, 0.852, 0.923) : 1 - smooth(t, 0.87, 1);
    const mist = river ? smooth(t, 0.872, 0.936) * (1 - smooth(t, 0.957, 1)) : 0;
    const ascent = skyHand ? smooth(seconds, 1.15, 6.93) : 0;
    // 天胡升空时先用暖色云幕盖住山河散去的瞬间，再放云海与宫阙露出。
    const curtain = skyHand ? smooth(ascent, 0.15, 0.27) * (1 - smooth(ascent, 0.32, 0.44)) : 0;
    const veil = Math.max(mist, curtain);
    haze.visible = veil > 0;
    haze.material.opacity = veil;
    reveal = local ? 0 : river ? (t < 0.946 ? enter : 0) : enter * leave;
    sky.visible = reveal > 0;
    valley.visible = river && reveal > 0;
    summit.visible = false;
    for (const scene of localScenes.values()) scene.node.visible = false;
    for (const scene of dragons.values()) scene.node.visible = false;
    let label = labels.get(id);
    if (!label) {
      label = inscription(
        titles[id],
        pure || id === 'earth' || id === 'pure' || id === 'seven',
        true,
      );
      root.add(label);
      labels.set(id, label);
    }
    for (const [key, title] of labels) title.visible = key === id && t > 0 && t < 1;
    spot.visible = local && t > 0 && t < 1;
    if (local) {
      let scene = localScenes.get(id);
      if (!scene) {
        const node = group(root);
        const update = id === 'pairs' ? doubleHappiness(node, p) : seatMagic(id, node, p, tiles);
        scene = { node, update };
        localScenes.set(id, scene);
      }
      const { node } = scene;
      node.visible = spot.visible;
      scene.update(t, card);
      const yaw = (actor * Math.PI) / 2;
      const radius = actor === 0 ? 2.59 : actor === 2 ? 2.42 : 3.13;
      const x = radius * Math.sin(yaw),
        z = radius * Math.cos(yaw);
      node.position.set(x, 1.24 + 0.08 * Math.sin(9 * t), z);
      node.quaternion.copy(camera.quaternion);
      spot.position.set(x * 0.67, 7, z * 0.67);
      spot.target.position.set(x, 0, z);
      spot.color.setHex(id === 'pure' ? 0x9edcff : id === 'seven' ? 0xbabaff : 0xffc884);
      const strength = smooth(t, 0, 0.12) * leave;
      spot.intensity = 118 * strength;
      // 沿视线前移并等比缩小，让饰件与光轮始终浮在牌面上方。
      const scale = 0.75;
      node.position.lerp(camera.position, 1 - scale);
      node.scale.setScalar(scale);
      const show = { pairs: 0.62, seven: 0.49, pure: 0.32, single: 0.37 }[id];
      label.material.opacity = smooth(t, show, show + 0.1) * leave;
      label.scale.set(3.63, 0.635, 1).multiplyScalar(scale);
      label.position
        .set(0, -2.11, 0.24)
        .multiplyScalar(scale)
        .applyQuaternion(camera.quaternion)
        .add(node.position);
      return 0.63 * strength;
    }

    // 在原机位铺满桌面。天胡固定水平位置向上升，地胡沿河推进。
    let move = smooth(seconds, 1.13, river ? 2.37 : 2.24) * (river ? 1 : leave);
    const framing = Math.max(1, 1.28 / camera.aspect);
    const u = sky.material.uniforms;
    u.fade.value = smooth(reveal, 0.68, 1);
    fogDensity = 0;
    let fov = 39;
    if (river) {
      journey ??= riverJourney(valley, p);
      if (skyHand) {
        const lift = 13.7;
        const pitch = smooth(seconds, 1.16, 4.39);
        const distance = 18;
        destination.copy(camera.position);
        destination.y += lift * ascent;
        target.set(
          destination.x,
          destination.y + 3.86 - 5.87 * smooth(seconds, 4.07, 6.91),
          destination.z - distance,
        );
        move = pitch;
        fov = 43 - 4 * smooth(seconds, 4.66, 6.94);
        // 保持相机与云层的空间关系，窄屏放宽竖直视野，留出两侧的偏殿。
        fov = T.MathUtils.radToDeg(
          2 * Math.atan(Math.tan(T.MathUtils.degToRad(fov / 2)) * framing),
        );
        heaven ??= palace(summit, p);
        summit.visible = ascent > 0 && reveal > 0;
        summit.position.set(
          camera.position.x,
          camera.position.y + lift - 4.85,
          camera.position.z - distance,
        );
        heaven.update(seconds, ascent);
        valley.visible = valley.visible && ascent < 0.32;
      } else {
        const progress = smooth(seconds, 1.12, 5.65);
        const z = 10.2 - 34.9 * progress;
        destination.set(1.02 * Math.sin(0.245 * z), 6.5 - 3.78 * progress, z);
        target.set(
          1.04 * Math.sin(0.245 * (z - 6)),
          0.19 + progress * 0.74,
          z - 6.8 - 8 * progress,
        );
        fov = 55;
      }
      fogDensity = (skyHand ? 0.033 : 0.057) * reveal * (1 - smooth(ascent, 0.2, 0.85));
      u.upper.value.setHex(0x358cb2).lerp(twilight, ascent);
      u.horizon.value.setHex(0xffe3b7).lerp(dawn, ascent);
      journey(seconds / worldSeconds.earth, reveal, ascent);
    } else {
      const angle = 0.14 * (1 - smooth(t, 0.22, 0.73));
      destination.set(
        Math.sin(angle) * 16.9 * framing,
        7.7 * framing,
        Math.cos(angle) * 16.9 * framing,
      );
      target.set(0, 2.65, 0);
      u.upper.value.setHex(pure ? 0x09254d : 0x0c0919);
      u.horizon.value.setHex(pure ? 0x72bdd6 : 0x631b12);
    }
    lens.copy(camera, false);
    lens.position.copy(destination);
    lens.lookAt(target);
    lens.quaternion.slerp(camera.quaternion, 1 - move);
    if (!skyHand) lens.position.lerp(camera.position, 1 - move);
    lens.fov = T.MathUtils.lerp(camera.fov, fov, move);
    lens.zoom = T.MathUtils.lerp(camera.zoom, 1, move);
    if (lens.view?.enabled) {
      lens.view.offsetX *= 1 - move;
      lens.view.offsetY *= 1 - move;
    }
    lens.far = Math.max(camera.far, 100);
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld();
    sky.position.copy(lens.position);
    haze.position.copy(reveal > 0 ? lens.position : camera.position);
    if (!river) {
      const flying = id === 'earthDragon' || id === 'pureEarth';
      let dragon = dragons.get(flying);
      if (!dragon) {
        const node = group(root);
        dragon = { node, update: dragonFlight(node, flying) };
        dragons.set(flying, dragon);
      }
      dragon.node.visible = reveal > 0;
      dragon.update(t, reveal, pure, lens);
    }
    label.material.opacity = (skyHand ? smooth(t, 0.736, 0.814) : smooth(t, 0.48, 0.61)) * leave;
    const width = Math.min(1.06, lens.aspect) * 10 * Math.tan(T.MathUtils.degToRad(lens.fov / 2));
    label.scale.set(width * 0.6, width * 0.105, 1);
    label.position
      .set(0, -0.747, 0)
      .unproject(lens)
      .sub(lens.position)
      .setLength(5)
      .add(lens.position);
    return 0;
  }

  // 过渡时以同一个相机先画牌桌，再清深度并按桌面坐标混合实景。
  // 过渡结束只绘制实景。两个阶段都不移动桌体、手牌或碰撞对象。
  function render(renderer: T.WebGLRenderer, scene: T.Scene, owner: T.Group) {
    if (!owner.visible || !root.visible || reveal === 0) {
      renderer.render(scene, camera);
      return;
    }
    const previousFog = scene.fog;
    const background = scene.background;
    const autoClear = renderer.autoClear;
    try {
      if (summit.visible) heaven?.renderClouds(renderer, lens);
      if (reveal < 1) {
        owner.visible = false;
        renderer.render(scene, lens);
        owner.visible = true;
        renderer.autoClear = false;
        scene.background = null;
        renderer.clearDepth();
      }
      for (const child of scene.children) {
        if (
          !child.visible ||
          child === owner ||
          child instanceof T.Light ||
          child instanceof T.Camera
        )
          continue;
        hidden.push(child);
        child.visible = false;
      }
      if (fogDensity > 0) {
        riverFog.density = fogDensity;
        scene.fog = riverFog;
      }
      renderer.render(scene, lens);
    } finally {
      owner.visible = true;
      scene.background = background;
      scene.fog = previousFog;
      renderer.autoClear = autoClear;
      for (const child of hidden) child.visible = true;
      hidden.length = 0;
    }
  }
  function dispose() {
    spot.dispose();
    heaven?.dispose();
    const materials = new Set<T.Material>(Object.values(p));
    const geometries = new Set<T.BufferGeometry>();
    root.traverse((o) => {
      if (o instanceof T.Mesh) {
        geometries.add(o.geometry);
        if (o instanceof T.InstancedMesh) o.dispose();
        if (Array.isArray(o.material)) o.material.forEach((m: T.Material) => materials.add(m));
        else materials.add(o.material);
      }
    });
    for (const label of labels.values()) {
      label.material.map?.dispose();
      label.material.dispose();
    }
    materials.forEach((m) => m.dispose());
    geometries.forEach((g) => g.dispose());
  }
  return { root, update, render, dispose, spot };
}
