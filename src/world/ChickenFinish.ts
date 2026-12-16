import * as T from 'three';
import type { TileHighlightState } from '../core/types';
import { TILE_D, TILE_H, TILE_W } from './RoundedTileFactory';

const glazes = {
  jade: ['#128664', '#074335', '#b9f5cd'],
  red: ['#d13f20', '#821b10', '#ffbf8c'],
  gold: ['#efab21', '#ab5305', '#fff392'],
  ash: ['#666c70', '#2e3137', '#bfc4c3'],
} as const;
type Glaze = keyof typeof glazes;
const mapping: Partial<Record<TileHighlightState, Glaze>> = {
  chicken_chang: 'jade',
  chicken_fan: 'jade',
  chicken_chong: 'red',
  chicken_ze: 'red',
  chicken_gold: 'gold',
  chicken_reverse: 'ash',
};

// 每种釉色只画一张底纹。牌面沿用牌池已加载的贴图，所有花色共享底纹和侧面。
function glazeTexture(glaze: Glaze) {
  const [color, deep, pale] = glazes[glaze];
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 340;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(122, 143, 22, 128, 169, 194);
  gradient.addColorStop(0, glaze === 'gold' ? '#fff2a1' : '#fffdf0');
  gradient.addColorStop(0.56, pale);
  gradient.addColorStop(0.87, color);
  gradient.addColorStop(1, deep);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 340);

  let seed = 119;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 230; i++) {
    const x = random() * 450 - 60, y = random() * 420 - 30;
    ctx.fillStyle = i % 3 ? '#ffffff0e' : color + '0e';
    ctx.beginPath();
    ctx.ellipse(x, y, 8 + random() * 65, random() * 10, -0.85 + random() * 0.4, 0, 2 * Math.PI);
    ctx.fill();
  }
  function frame(inset: number, width: number, radius: number, stroke: string) {
    ctx.beginPath();
    ctx.roundRect(inset, inset, 256 - inset * 2, 340 - inset * 2, radius);
    ctx.lineWidth = width;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
  frame(14, 15, 22, color + 'af');
  frame(23, 3, 14, glaze === 'gold' ? '#ffe99e' : '#fffce4dc');
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function reflection() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const sky = ctx.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, '#f0efe3');
  sky.addColorStop(0.4, '#596361');
  sky.addColorStop(0.57, '#132720');
  sky.addColorStop(1, '#71877d');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 256, 128);
  for (const x of [24, 136, 201]) {
    ctx.fillStyle = '#fff8e4';
    ctx.fillRect(x, 18, 13, 37);
  }
  const tex = new T.CanvasTexture(canvas);
  tex.mapping = T.EquirectangularReflectionMapping;
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

// 釉色由边缘向中心浸染。用原贴图的低亮度区域保护字和花色，避免自发光吞掉笔画。
const glazeShader = /* glsl */ `
  vec3 p = tilePos / vec3(${TILE_W}, ${TILE_H}, ${TILE_D}) + .5;
  float front = reveal * 1.6 - 1.28 + length(p.xy - .5) * 1.4;
  float amount = smoothstep(-.12, .12, front);
  float mask = 1.;
  float edge = 1.;
  #ifdef USE_MAP
    vec3 raw = diffuseColor.rgb;
    mask = smoothstep(.21, .62, min(raw.r, min(raw.g, raw.b)));
    vec2 d = abs(vMapUv - .5);
    edge = smoothstep(.26, .46, max(d.x, d.y));
    vec3 pattern = mix(raw, vec3(dot(raw, vec3(.299, .587, .114))), ash);
    vec3 glazed = mix(pattern, texture2D(glazeMap, vMapUv).rgb, mask);
  #else
    vec3 raw = vec3(.91, .86, .75);
    vec3 glazed = diffuseColor.rgb + .25 * pow(max(p.z, 0.), 4.);
    float band = 1. - smoothstep(.019, .03, abs(p.z - .24));
    glazed = mix(glazed, mix(vec3(1., .64, .16), vec3(.5), ash), band);
  #endif
  diffuseColor.rgb = mix(raw, glazed, amount);
  float sweep = pow(max(0., 1. - abs(front) * 9.), 3.);
  totalEmissiveRadiance += vec3(.62, .94, .87) * sweep * (1. - ash) * mask * .48;
  if (iridescenceStrength > 0.) {
    float t = finishTime * 1.7;
    float angle = 6.28 * (p.x * .94 + p.y * .52 + p.z * .23) - t;
    vec3 spectrum = .5 + .5 * cos(angle + vec3(0., 4.19, 2.09));
    float glint = pow(.5 + .5 * cos(angle * .77 - t), 6.);
    vec3 light = iridescenceStrength * spectrum * spectrum * edge * (.25 + glint);
    // 金鸡常亮，彩光沿釉边流动，亮度缓慢起伏。
    light += gilded * (vec3(1., .49, .04) * (.27 + .08 * sin(t)) + spectrum * .32 * glint);
    totalEmissiveRadiance += amount * mask * light;
  }
`;

export class ChickenFinish {
  private environment?: T.Texture;
  private readonly surfaces = new Map<Glaze, { map: T.Texture; body: T.MeshStandardMaterial }>();
  private readonly cache = new Map<T.Material[], Map<Glaze, T.Material[]>>();
  readonly time = { value: 0 };
  readonly reveal = { value: 1 };
  private halo?: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
  private readonly halos = new WeakMap<T.Mesh, T.Mesh>();

  // 光晕只占金鸡周围一小圈，不需要整屏泛光或额外的渲染目标。
  setGoldHalo(tile: T.Mesh, enabled: boolean) {
    let halo = this.halos.get(tile);
    if (!halo && enabled) {
      this.halo ??= new T.Mesh(
        new T.PlaneGeometry(TILE_W + 0.26, TILE_H + 0.26),
        new T.ShaderMaterial({
          uniforms: { finishTime: this.time, reveal: this.reveal },
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          vertexShader: `
            varying vec2 xy;
            void main() {
              xy = position.xy;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
            }
          `,
          fragmentShader: `
            varying vec2 xy;
            uniform float finishTime, reveal;
            void main() {
              vec2 q = abs(xy) - vec2(${TILE_W / 2}, ${TILE_H / 2}) + .046;
              float d = length(max(q, 0.)) + min(max(q.x,q.y),0.) - .046;
              float falloff = smoothstep(-.035, 0., d) * (1. - smoothstep(0., .13, d));
              float pulse = .38 + .08 * sin(finishTime * 1.7);
              gl_FragColor = vec4(1., .69, .2, falloff * pulse * smoothstep(0., .46, reveal));
            }
          `,
        }),
      );
      halo = this.halo.clone();
      halo.position.z = TILE_D / 2 + 0.002;
      tile.add(halo);
      this.halos.set(tile, halo);
    }
    if (halo) halo.visible = enabled;
  }

  private material(glaze: Glaze, map: T.Texture, faceMap?: T.Texture) {
    const gold = glaze === 'gold', ash = glaze === 'ash';
    const material = new T.MeshStandardMaterial({
      color: faceMap ? 0xffffff : glazes[glaze][0],
      map: faceMap ?? null,
      envMap: this.environment ??= reflection(),
      envMapIntensity: faceMap ? 0.33 : 0.9,
      roughness: ash ? 0.79 : faceMap ? 0.42 : 0.24,
      metalness: ash ? 0 : faceMap ? 0.05 : gold ? 0.57 : 0.09,
    });
    material.customProgramCacheKey = () => 'chicken-jade';
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, {
        finishTime: this.time,
        reveal: this.reveal,
        glazeMap: { value: map },
        ash: { value: Number(ash) },
        gilded: { value: Number(gold) },
        iridescenceStrength: { value: gold ? 1.4 : glaze === 'red' ? 0.095 : 0 },
      });
      shader.vertexShader = 'varying vec3 tilePos;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\ntilePos = position;',
      );
      shader.fragmentShader = `
        varying vec3 tilePos;
        uniform float finishTime, reveal, ash, gilded, iridescenceStrength;
        uniform sampler2D glazeMap;
      ` + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + glazeShader);
    };
    return material;
  }

  apply(base: T.Material[], status: TileHighlightState) {
    const glaze = mapping[status];
    if (!glaze) return base;
    let variants = this.cache.get(base);
    if (!variants) this.cache.set(base, variants = new Map());
    const cached = variants.get(glaze);
    if (cached) return cached;
    let surface = this.surfaces.get(glaze);
    if (!surface) {
      const map = glazeTexture(glaze);
      surface = { map, body: this.material(glaze, map) };
      this.surfaces.set(glaze, surface);
    }
    const { map, body } = surface;
    const original = (base[4] as T.MeshLambertMaterial).map;
    const face = original ? this.material(glaze, map, original) : body;
    const materials = [body, body, body, body, face, body];
    variants.set(glaze, materials);
    return materials;
  }

  dispose() {
    for (const variants of this.cache.values()) {
      for (const materials of variants.values()) {
        if (materials[4] !== materials[0]) materials[4].dispose();
      }
    }
    for (const { map, body } of this.surfaces.values()) {
      map.dispose();
      body.dispose();
    }
    this.environment?.dispose();
    this.halo?.geometry.dispose();
    this.halo?.material.dispose();
    this.surfaces.clear();
    this.cache.clear();
  }
}
