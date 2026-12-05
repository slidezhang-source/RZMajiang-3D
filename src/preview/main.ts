import * as T from 'three';
import { RoundedTileFactory, TILE_D, TILE_W } from '../world/RoundedTileFactory';
import { makeInk, type Action } from './ink';
import { makeWater } from './water';
import './style.css';

const stage = document.querySelector('main')!;
const renderer = new T.WebGLRenderer({ antialias: true });
stage.append(renderer.domElement);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(32, 1, 0.1, 50);
const sun = new T.DirectionalLight(0xffebc8, 2.65);
sun.position.set(3, 4, -2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.004;
sun.shadow.radius = 4;
const fill = new T.DirectionalLight(0xfff7ec, 1.65);
fill.position.set(-2, 2, 5);
scene.add(sun, fill, new T.HemisphereLight(0xfff9ed, 0x77a597, 1.25));

const flow = { value: 0 },
  wet = { value: 0 };
const felt = new T.MeshLambertMaterial({ color: 0x195347 });
felt.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, { flow, wet });
  shader.vertexShader =
    'varying vec2 cloth;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ncloth=position.xy;',
    );
  shader.fragmentShader =
    'varying vec2 cloth; uniform float flow,wet;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    float grain=fract(sin(dot(floor(cloth*490.),vec2(12.9898,78.233)))*43758.54);
    float beam=exp(-pow(abs(cloth.x-cloth.y*.75)*1.4,2.));
    diffuseColor.rgb*=(.67+grain*.6)*(.65+.68*beam);
    vec2 p=cloth*10.;
    float waves=sin(p.x+sin(p.y+flow))+sin(p.y*1.3+cos(p.x-flow))+cos(dot(p,vec2(.76,.63))+flow);
    diffuseColor.rgb+=wet*vec3(.055,.26,.32)*pow(1.-min(1.,abs(waves)*.56),9.)*exp(-dot(cloth,cloth)*.92);
  `,
    );
};
const floor = new T.Mesh(new T.PlaneGeometry(60, 60), felt);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const factory = new RoundedTileFactory();
factory.sideMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader =
    'varying float depth;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ndepth=position.z;');
  shader.fragmentShader =
    'varying float depth;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\nif(depth<-.079) diffuseColor.rgb=vec3(.006,.083,.053);',
    );
};
function tile() {
  const mesh = new T.Mesh(factory.geometry, factory.getMaterials({ suit: 'wan', rank: 7 }));
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}
const tiles = Array.from({ length: 4 }, tile);
for (const side of [-1, 1])
  for (let i = 0; i < 5; i++) {
    const background = tile();
    background.position.set(side * (1.65 + i * 0.52), TILE_D / 2, -2.2 + i * 0.14);
    background.rotation.set(Math.PI / 2, side * -0.26, 0, 'YXZ');
  }
const ink = { 碰: makeInk('碰'), 杠: makeInk('杠'), 胡: makeInk('胡') };
const water = makeWater();
scene.add(water.group, ...Object.values(ink).map((item) => item.group));

// 边缘景深、暗角和侧光只作用于预览镜头。
const target = new T.WebGLRenderTarget(1, 1, { samples: 4, type: T.HalfFloatType });
const post = new T.Scene();
const lens = new T.ShaderMaterial({
  uniforms: {
    frame: { value: target.texture },
    shaft: { value: 0 },
    aspect: { value: 1 },
    speed: { value: 0 },
  },
  vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader: `varying vec2 v;uniform sampler2D frame;uniform float shaft,aspect,speed;
    void main(){
      vec2 p=v-.5;
      float blur=smoothstep(.29,.49,abs(p.y))*.011;
      vec3 c=texture2D(frame,v).rgb;
      for(int i=1;i<=16;i++){
        float f=float(i),a=f*2.39996;
        vec2 offset=vec2(cos(a)/aspect,sin(a))*sqrt(f/16.)*blur;
        offset.x+=sign(p.x)*speed*f*.0014*smoothstep(.04,.18,abs(p.x));
        c+=texture2D(frame,v+offset).rgb;
      }
      c/=17.;
      float d=p.x*aspect-p.y*.82;
      float ray=exp(-d*d*21.)*(.7+.18*sin(d*45.)+.12*cos(d*72.));
      c+=shaft*ray*smoothstep(0.,.55,p.y)*vec3(.46,.36,.21);
      c*=1.-.8*smoothstep(.23,.69,length(p));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
});
post.add(new T.Mesh(new T.PlaneGeometry(2, 2), lens));
const screen = new T.Camera();
function resize() {
  const density = Math.min(devicePixelRatio, 1.6, 2000 / innerWidth);
  renderer.setSize(innerWidth * density, innerHeight * density, false);
  target.setSize(renderer.domElement.width, renderer.domElement.height);
  lens.uniforms.aspect.value = camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  dirty = true;
}

let style = 'A',
  action: Action = '碰';
let duration = 2.4,
  time = 0,
  playing = true,
  loop = true,
  dirty = true;
const smooth = T.MathUtils.smoothstep;
function render(t: number) {
  const hu = action === '胡',
    kong = action === '杠';
  const brush = style === 'B';
  const impact = kong ? 0.48 : hu ? 0.42 : 0.34;
  const merge = smooth(t, 0.06, kong ? 0.26 : impact);
  const lift = smooth(t, 0.06, impact);
  const settle = smooth(t, 0.84, 1);
  const bounce = Math.sin(Math.PI * smooth(t, impact, impact + 0.1));
  const center = brush ? 0.62 : 0;
  const span = Math.max(kong ? 2.65 : 2.35, (brush ? 3.75 : 3.05) / camera.aspect);
  const distance = (span / (2 * Math.tan(T.MathUtils.degToRad(16)))) * (1.06 - 0.06 * lift);
  const focus = kong ? 0.32 : hu ? 0.36 : 0.09;
  camera.position.set(0, focus + distance * 0.69, distance * 0.724);
  camera.lookAt(0, focus, 0);
  tiles.forEach((card, i) => {
    card.visible = hu ? i === 0 : kong || i < 3;
    card.rotation.set(-Math.PI / 2, 0, 0, 'YXZ');
    card.position.set(center, TILE_D / 2, 0);
    if (hu) {
      const rise = lift * (1 - settle);
      card.position.y += rise * (0.46 + 0.025 * Math.sin(t * 9));
      card.rotation.set(-Math.PI / 2 + rise * 0.92, -rise * 0.24, -rise * 0.08, 'YXZ');
    } else if (i === 3) {
      const drop = T.MathUtils.clamp((t - 0.25) / 0.23, 0, 1);
      card.position.y += TILE_D + 0.62 * (1 - drop * drop) + 0.045 * bounce;
      card.rotation.y = 0.24 * (1 - drop);
    } else {
      card.position.x += (i - 1) * (TILE_W + (1 - merge) * 0.56 + (kong ? 0 : 0.018 * bounce));
    }
  });
  for (const [key, item] of Object.entries(ink)) {
    item.group.visible = brush && key === action;
    if (!item.group.visible) continue;
    item.group.position.set(-0.88, 0.52, 0.04);
    item.group.quaternion.copy(camera.quaternion);
    item.update(t, impact);
  }
  water.group.visible = style === 'C';
  wet.value = water.group.visible ? water.update(action, t, impact) : 0;
  flow.value = t * 7;
  lens.uniforms.shaft.value = style === 'A' && hu ? lift * (1 - settle) : 0;
  lens.uniforms.speed.value = style === 'A' && !hu ? Math.sin(merge * Math.PI) : 0;
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  renderer.render(post, screen);
}

const play = document.querySelector<HTMLButtonElement>('#play')!;
const slider = document.querySelector<HTMLInputElement>('#time')!;
const output = document.querySelector('output')!;
const choices = document.querySelectorAll<HTMLButtonElement>('nav button');
function restart() {
  time = 0;
  playing = true;
  duration = action === '碰' ? 2.4 : action === '杠' ? 2.8 : 3.2;
  for (const button of choices)
    button.setAttribute(
      'aria-pressed',
      String(button.dataset.style === style || button.dataset.action === action),
    );
}
for (const button of choices)
  button.onclick = () => {
    style = button.dataset.style ?? style;
    action = (button.dataset.action as Action) ?? action;
    restart();
  };
play.onclick = () => {
  if (time >= duration) restart();
  else playing = !playing;
  dirty = true;
};
document.querySelector<HTMLButtonElement>('#restart')!.onclick = restart;
document.querySelector<HTMLButtonElement>('#loop')!.onclick = (event) => {
  loop = !loop;
  (event.currentTarget as HTMLButtonElement).setAttribute('aria-pressed', String(loop));
};
slider.oninput = () => {
  playing = false;
  time = (Number(slider.value) * duration) / 1000;
  dirty = true;
};
window.addEventListener('resize', resize);
resize();
restart();
let previous = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.08, Math.max(0, (now - previous) / 1000));
  previous = now;
  if (!playing && !dirty) return;
  dirty = false;
  if (playing) {
    time += dt;
    if (time >= duration) {
      time = loop ? 0 : duration;
      playing = loop;
    }
  }
  play.setAttribute('aria-label', playing ? '暂停' : '播放');
  slider.value = String(Math.round((time / duration) * 1000));
  output.value = time.toFixed(1) + ' / ' + duration.toFixed(1) + ' s';
  render(time / duration);
});
