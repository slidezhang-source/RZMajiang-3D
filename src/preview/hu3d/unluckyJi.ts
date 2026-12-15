import * as T from 'three';
import type { TableSide } from '../../core/types';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { Carving, finish, group, smooth, tau } from './carving';
import { createRoosterRig } from './chickenEffects';
import { chickenTitleMap } from './fullJi';
import type { Hu3DMaterials } from './materials';
import { cloudNoise } from './cloudNoise';

const { sin, cos, PI } = Math;

// 青瓷盘、焦糖脆皮与配菜共用一份模型，各席位只复制变换。
function roastChicken() {
  const plate = new T.Group();
  const c = new Carving();
  const china = finish(0x287682, 0xbdf7e9, 0xffffff);
  const trim = finish(0x824609, 0xf7b742, 0xffffc0);
  const skin = finish(
    0x581706,
    0xda560d,
    0xffcc64,
    1.1,
    `
    float roast=fract(sin(dot(floor(vUv*vec2(150.,93.)),vec2(12.9898,78.233)))*43758.5453);
    c*=.9+.14*roast-.25*step(.94,roast);
    c+=vec3(.32,.14,.032)*pow(max(0.,dot(n,normalize(vec3(.24,.67,.68)))),18.);
  `,
  );
  const bone = finish(0xb19464, 0xffe7ac, 0xfffdec);
  const herb = finish(0x0a4319, 0x6fbc25, 0xdbed5f);
  const tomato = finish(0x710309, 0xef1e07, 0xff9867);
  const profile = [
    [0.001, 0],
    [0.69, 0],
    [0.85, 0.04],
    [1.01, 0.135],
    [1.035, 0.18],
    [1, 0.211],
    [0.86, 0.17],
    [0.75, 0.11],
    [0.001, 0.109],
  ];
  c.add(
    china,
    new T.LatheGeometry(
      profile.map(([x, y]) => new T.Vector2(x, y)),
      72,
    ),
  );
  for (const r of [1.022, 0.915])
    c.add(
      trim,
      new T.TorusGeometry(r, 0.013, 8, 88).rotateX(-PI / 2).translate(0, r > 1 ? 0.2 : 0.195, 0),
    );
  for (let i = 0; i < 22; i++) {
    const a = (i * tau) / 22;
    c.add(
      herb,
      new T.SphereGeometry(1, 14, 8)
        .scale(0.115, 0.063, 0.25)
        .rotateX(-0.27)
        .translate(0, 0.19, 0.65)
        .rotateY(a),
    );
    if (i % 5 === 0) c.oval(tomato, [0.79 * sin(a), 0.263, 0.79 * cos(a)], [0.108, 0.107, 0.108]);
  }
  c.oval(skin, [0, 0.53, -0.088], [0.591, 0.432, 0.68]);
  for (const side of [-1, 1]) {
    c.oval(skin, [side * 0.49, 0.46, -0.27], [0.193, 0.255, 0.394], -side * 0.32);
    c.oval(skin, [side * 0.344, 0.435, 0.407], [0.28, 0.269, 0.326], side * 0.19);
    c.line(skin, [
      [side * 0.36, 0.44, 0.43, 0.225],
      [side * 0.47, 0.53, 0.59, 0.15],
      [side * 0.59, 0.628, 0.739, 0.081],
    ]);
    c.line(bone, [
      [side * 0.58, 0.62, 0.72, 0.059],
      [side * 0.737, 0.749, 0.817, 0.053],
    ]);
    for (const dy of [-0.042, 0.042])
      c.oval(bone, [side * (0.74 - dy * 0.63), 0.746 + dy, 0.82], [0.07, 0.066, 0.074]);
  }
  c.mount(plate);
  return plate;
}

// 雾团在鸡身前合拢，遮严时换模型。风从左向右吹开，尾部逐渐碎散。
function steam() {
  const noise = cloudNoise();
  const material = new T.ShaderMaterial({
    uniforms: { field: { value: noise }, time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: T.BackSide,
    vertexShader: `
      varying vec3 p,eye;
      void main(){
        eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
        p=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 p,eye;
      uniform highp sampler3D field;
      uniform float time;
      void main(){
        vec3 ray=normalize(p-eye);
        float birth=smoothstep(.223,.437,time), wind=smoothstep(.48,.85,time);
        float r=1.28*birth*(1.-.53*wind);
        vec3 center=vec3(2.19*wind,.48*wind,0.);
        float mid=dot(center-eye,ray);
        float trans=1.,illum=0.;
        for(int i=0;i<20;i++){
          vec3 q=eye+ray*(mid-1.28+.132*float(i))-center;
          vec3 uv=q*vec3(.24,.28,.21)+vec3(-time*.66,-time*.51,.4);
          float a=texture(field,uv).r+.33*texture(field,uv*2.91).r;
          float d=length(q*vec3(.84-.28*wind,1.,1.28));
          float rho=smoothstep(.0,.505,r-d+(a-.56)*.88);
          float absorb=rho*.52;
          illum+=trans*absorb*clamp(.59+.49*q.y+.48*(a-.5),0.,1.);
          trans*=1.-absorb;
        }
        vec3 rgb=mix(vec3(.39,.56,.68),vec3(1.,.987,.93),illum/max(.001,1.-trans));
        gl_FragColor=vec4(rgb,(1.-trans)*birth*(1.-smoothstep(.56,.84,time)));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.BoxGeometry(5.8, 3.86, 3.3), material);
  mesh.renderOrder = 11;
  return { mesh, material, noise };
}

export function createUnluckyJi(
  mats: Hu3DMaterials,
  factory: RoundedTileFactory,
  camera: T.PerspectiveCamera,
) {
  const root = new T.Group();
  root.visible = false;
  const bird = createRoosterRig(mats, factory);
  bird.carriedTile.visible = false;
  const plate = roastChicken();
  const fog = steam();
  const map = chickenTitleMap('倒霉鸡');
  const banner = new T.SpriteMaterial({ map, depthTest: false, depthWrite: false });
  const shadowMat = new T.SpriteMaterial({ map: mats.glowTex, color: 0x021616, depthWrite: false });
  function seat() {
    const pivot = group(root);
    const live = bird.root.clone();
    const roast = plate.clone();
    const cloud = fog.mesh.clone();
    const title = new T.Sprite(banner);
    const shadow = new T.Sprite(shadowMat);
    shadow.scale.set(2.36, 0.52, 1);
    shadow.position.set(0, -0.51, -0.28);
    title.scale.set(2.76, 0.575, 1);
    title.position.set(0, -0.928, 0.45);
    title.renderOrder = 15;
    pivot.add(shadow, live, roast, cloud, title);
    // 沿用冲锋鸡的骨架动画。不同席位共享姿态与几何体。
    const parts: T.Object3D[] = [];
    live.traverse((o) => parts.push(o));
    return { pivot, live, roast, cloud, title, parts };
  }
  const seats: ReturnType<typeof seat>[] = [];
  const source: T.Object3D[] = [];
  bird.root.traverse((o) => source.push(o));
  return {
    root,
    update(t: number, sides: readonly TableSide[]) {
      root.visible = sides.length > 0 && t > 0 && t < 1;
      if (!root.visible) return;
      const fade = smooth(t, 0, 0.124) * (1 - smooth(t, 0.91, 1));
      const panic = smooth(t, 0.13, 0.33);
      bird.animatePose(t, 0.24 + 0.76 * panic, 0.16 * Math.abs(sin(t * 22)), 0.14 * sin(t * 27));
      bird.headGroup.rotation.z += panic * 0.37;
      fog.material.uniforms.time.value = t;
      banner.opacity = smooth(t, 0.634, 0.759) * fade;
      shadowMat.opacity = 0.61 * fade;
      for (const { pivot } of seats) pivot.visible = false;
      sides.forEach((side, i) => {
        const { pivot, live, roast, cloud, title, parts } = (seats[i] ??= seat());
        const yaw = (side * PI) / 2;
        pivot.visible = true;
        pivot.position.set(3.26 * sin(yaw), 0.62, 3.26 * cos(yaw)).lerp(camera.position, 0.14);
        pivot.quaternion.copy(camera.quaternion);
        pivot.scale.setScalar(0.92 * fade);
        live.visible = t < 0.46;
        roast.visible = !live.visible;
        cloud.visible = t > 0.22 && t < 0.84;
        title.visible = banner.opacity > 0;
        if (live.visible) {
          for (let j = 1; j < parts.length; j++) {
            parts[j].position.copy(source[j].position);
            parts[j].quaternion.copy(source[j].quaternion);
          }
          live.scale.setScalar(1.35);
          live.position.y = -0.58;
          live.rotation.y = (side === 1 ? PI + 0.36 : -0.36) + 0.16 * sin(t * 22);
        }
        const pop = sin(PI * smooth(t, 0.51, 0.78));
        roast.position.y = -0.29 + 0.135 * pop + 0.034 * sin(16 * t);
        roast.rotation.set(
          0.5 + 0.079 * pop,
          -0.37 + 0.33 * smooth(t, 0.48, 0.87),
          0.045 * sin(14 * t),
        );
        roast.scale.setScalar(1 + 0.075 * pop);
      });
    },
    dispose() {
      bird.dispose();
      plate.traverse((o) => {
        if (o instanceof T.Mesh) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      fog.material.dispose();
      fog.mesh.geometry.dispose();
      fog.noise.dispose();
      map.dispose();
      banner.dispose();
      shadowMat.dispose();
      root.clear();
    },
  };
}
