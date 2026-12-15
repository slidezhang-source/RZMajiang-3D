import * as T from 'three';
import { cardEq, type Card } from '@engine/types/card';
import { inscription } from '../preview/hu3d/featuredHu';
import { type RoundedTileFactory, TILE_D } from './RoundedTileFactory';
import { WALL_RADIUS } from './MachineDeck';
import type { ChickenFinish } from './ChickenFinish';

const { sin, cos, PI } = Math;
const smooth = T.MathUtils.smoothstep;
export const fanJiDuration = (count: number, gold: boolean) =>
  3100 + Math.max(0, count - 1) * 160 + (gold ? 950 : 0);

function gilding() {
  const root = new T.Group();
  const intensity = { value: 0 };
  const beam = new T.Mesh(
    new T.CylinderGeometry(0.08, 0.54, 3.5, 40, 1, true),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { intensity },
      vertexShader: `varying vec2 vUv;
      void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 vUv;uniform float intensity;
      void main(){
        float strand=.62+.14*sin(63.*vUv.x)+.17*cos(106.*vUv.x);
        gl_FragColor=vec4(1.,.72,.21,intensity*strand*.28*(1.-vUv.y)*smoothstep(.0,.18,vUv.y));
      }`,
    }),
  );
  beam.position.set(0, 1.52, 0);
  root.add(beam);
  const spark = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { intensity },
      vertexShader: `varying vec2 xy;
      void main(){xy=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 xy;uniform float intensity;
      void main(){
        float r=length(xy);
        float shine=exp(-28.*abs(xy.x*xy.y)-3.*r)+.26*exp(-4.*r);
        gl_FragColor=vec4(1.,.87,.45,2.25*intensity*shine*(1.-smoothstep(.56,1.,r)));
      }`,
    }),
    32,
  );
  spark.frustumCulled = false;
  spark.renderOrder = 6;
  root.add(spark);
  const node = new T.Object3D();
  return {
    root,
    update(t: number, strength: number) {
      root.visible = strength > 0;
      intensity.value = strength;
      if (!root.visible) return;
      for (let i = 0; i < spark.count; i++) {
        const a = i * 2.4 + t * 2.7;
        const u = (t * 5.5 + i * 0.319 + 0.11 * sin(i * 31)) % 1;
        const edge = i < 10;
        const r = edge ? 0.28 : 0.41 + 0.19 * cos(i * 7);
        node.position.set(
          r * cos(a),
          0.165 + 0.6 * r * sin(a) + (edge ? 0 : u * 0.79),
          0.156 - 0.86 * r * sin(a),
        );
        node.rotation.set(-0.96, 0, 0.35 * sin(a * 2));
        node.scale.setScalar((edge ? 0.237 : 0.118) * sin(PI * u) ** 3);
        node.updateMatrix();
        spark.setMatrixAt(i, node.matrix);
      }
      spark.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      spark.dispose();
      spark.geometry.dispose();
      spark.material.dispose();
      beam.geometry.dispose();
      beam.material.dispose();
    },
  };
}

/** 独立特写镜头。只在绘制这一帧时替换墙头，保留牌池、刚体和玩家视角。 */
export function createWallFlip(factory: RoundedTileFactory, finish: ChickenFinish) {
  const root = new T.Group();
  const spot = new T.SpotLight(0xffe3a0, 0, 8, 0.246, 0.79, 1.6);
  const lens = new T.PerspectiveCamera();
  const target = new T.Vector3(),
    eye = new T.Vector3();
  const initial = new T.Quaternion(),
    back = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), PI / 2);
  const anchor = new T.Group();
  root.add(anchor);
  anchor.add(spot,spot.target);
  root.visible = false;
  const captions = ['翻牌', '翻牌鸡', '金鸡'].map((text) => {
    const label = inscription(text, text === '翻牌鸡', true);
    label.scale.set(1.37, 0.24, 1);
    anchor.add(label);
    return label;
  });
  function tile() {
    const mesh = new T.Mesh(factory.geometry, factory.getMaterials(null));
    mesh.castShadow = mesh.receiveShadow = true;
    anchor.add(mesh);
    return mesh;
  }
  const source = tile();
  // 本鸡与上下鸡规则可同时翻出三种鸡。
  const results = Array.from({ length: 3 }, () => {
    const mesh = tile();
    const glow = gilding();
    anchor.add(glow.root);
    return { mesh, glow };
  });
  let zoom = 0,
    turn = 0,
    spread = 0,
    focus = 0;
  return {
    root,
    spot,
    update(ms: number, card: Card, chickens: readonly Card[], gold: readonly Card[]) {
      root.visible = true;
      const duration = fanJiDuration(chickens.length, gold.length > 0);
      const t = ms / duration;
      const out = 1 - smooth(t, 0.825, 1);
      zoom = smooth(ms, 0, 890) * out;
      turn = smooth(ms, 760, 1460) * (1 - smooth(t, 0.907, 1));
      spread = smooth(ms, 1390, 2010) * out;
      const n = Math.min(chickens.length, results.length);
      focus = n * 0.391 * spread;
      source.material = factory.getMaterials(card);
      source.position.y = 0.456 * turn + 0.216 * sin(PI * turn);
      finish.time.value = ms * 0.001;
      let shine = 0;
      spot.target.position.set(0, 0.55, 0);
      results.forEach(({ mesh, glow }, i) => {
        const u = smooth(ms - 150 * i, 1520, 2080) * out;
        mesh.visible = i < n && u > 0;
        glow.root.visible = false;
        if (!mesh.visible) return;
        const c = chickens[i];
        const lit = gold.some((g) => cardEq(c, g));
        const base = factory.getMaterials(c);
        mesh.material = lit ? finish.apply(base, 'chicken_gold') : base;
        mesh.position.set(
          (i + 1) * 0.782,
          0.55 + 0.18 * sin(PI * u) + 0.023 * sin(ms * 0.005 + i),
          0,
        );
        mesh.rotation.set(
          -1.045 - 0.55 * (1 - u),
          0.44 * (1 - u),
          0.064 * sin(ms * 0.004) * Number(lit),
        );
        mesh.scale.setScalar((1.12 + 0.14 * sin(PI * u)) * u);
        if (lit) {
          const power = smooth(ms - 150 * i, 1750, 2130) * out;
          glow.root.position.copy(mesh.position);
          glow.update(t, power);
          if (power > shine) {
            shine = power;
            spot.target.position.copy(mesh.position);
          }
        }
      });
      spot.intensity = shine * (14 + 2.5 * sin(ms * 0.01));
      for (let i = 0; i < captions.length; i++) {
        const label = captions[i];
        label.material.opacity = i === 0 ? smooth(ms, 1220, 1470) * out : spread;
        label.visible =
          label.material.opacity > 0 && (i === 0 || (n > 0 && i === (gold.length === n ? 2 : 1)));
        label.position.set(i === 0 ? 0 : (n + 1) * 0.391, 0.244, 0.487);
      }
      return zoom * 0.25 + shine * 0.52;
    },
    draw(
      renderer: T.WebGLRenderer,
      scene: T.Scene,
      camera: T.PerspectiveCamera,
      head?: T.Object3D,
    ) {
      if (head) {
        head.getWorldPosition(anchor.position);
        head.getWorldQuaternion(initial);
      } else {
        // 预热或快照中已经没有牌墙时，在近侧牌墙位置演示。
        anchor.position.set(0, TILE_D * 0.5, WALL_RADIUS);
        initial.copy(back);
      }
      source.quaternion.copy(initial).slerp(back, smooth(turn, 0, 0.82));
      source.rotateX(-turn * (PI - 0.51));
      spot.position.set(spot.target.position.x, 3.8, 0.51);
      lens.copy(camera, false);
      const distance = Math.max(2.35, ((focus + 0.65) * 2.94) / camera.aspect);
      target.copy(anchor.position);
      target.x += focus;
      target.y += 0.22 + 0.174 * spread;
      eye.set(0, 0.852, 0.524).multiplyScalar(distance).add(target);
      lens.position.copy(eye);
      lens.lookAt(target);
      lens.quaternion.slerp(camera.quaternion, 1 - zoom);
      lens.position.lerp(camera.position, 1 - zoom);
      lens.fov = T.MathUtils.lerp(camera.fov, 38, zoom);
      lens.zoom = T.MathUtils.lerp(camera.zoom, 1, zoom);
      if (lens.view?.enabled) {
        lens.view.offsetX *= 1 - zoom;
        lens.view.offsetY *= 1 - zoom;
      }
      lens.updateProjectionMatrix();
      const visible = head?.visible;
      if (head) head.visible = false;
      try {
        renderer.render(scene, lens);
      } finally {
        if (head) head.visible = !!visible;
      }
    },
    close() {
      root.visible = false;
      spot.intensity = 0;
    },
    dispose() {
      spot.dispose();
      for (const label of captions) {
        label.material.map?.dispose();
        label.material.dispose();
      }
      for (const result of results) result.glow.dispose();
    },
  };
}
