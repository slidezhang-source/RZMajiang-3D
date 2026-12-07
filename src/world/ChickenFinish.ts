import * as T from 'three';
import type { TileHighlightState } from '../core/types';

const finishes = {
  concrete: { color: 0xa39f98, metalness: 0, roughness: 0.96 },
  silver: { color: 0xd1d9de, metalness: 0.92, roughness: 0.28 },
  gold: { color: 0xe7ae48, metalness: 0.87, roughness: 0.31 },
  rose: { color: 0xe48362, metalness: 0.9, roughness: 0.23 },
};
type Finish = keyof typeof finishes;
const mapping: Partial<Record<TileHighlightState, Finish>> = {
  chicken_reverse: 'concrete',
  chicken_fan: 'silver',
  chicken_chang: 'silver',
  chicken_chong: 'gold',
  chicken_ze: 'gold',
  chicken_gold: 'rose',
};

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

export class ChickenFinish {
  private environment?: T.Texture;
  private cache = new WeakMap<T.Material[], Map<Finish, T.Material[]>>();
  readonly time = { value: 0 };
  apply(base: T.Material[], status: TileHighlightState) {
    const finish = mapping[status];
    if (!finish) return base;
    let variants = this.cache.get(base);
    if (!variants) {
      variants = new Map();
      this.cache.set(base, variants);
    }
    const cached = variants.get(finish);
    if (cached) return cached;
    const property = finishes[finish];
    const body = new T.MeshStandardMaterial({
      ...property,
      envMap: finish === 'concrete' ? null : (this.environment ??= reflection()),
    });
    const face = body.clone();
    face.map = (base[4] as T.MeshLambertMaterial).map;
    face.metalness *= 0.68;
    face.roughness = Math.max(0.39, face.roughness);
    for (const material of [body, face]) {
      material.customProgramCacheKey = () => finish;
      material.onBeforeCompile = (shader) => {
        shader.uniforms.finishTime = this.time;
        shader.vertexShader =
          'varying vec3 localTile;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nlocalTile=position;',
          );
        shader.fragmentShader =
          'varying vec3 localTile; uniform float finishTime;\n' + shader.fragmentShader;
        if (finish === 'concrete')
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            '#include <color_fragment>\n diffuseColor.rgb *= .82+.22*fract(sin(dot(floor(localTile*330.),vec3(12.18,69.1,42.3)))*3715.8);',
          );
        if (finish === 'rose')
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            'float streak=fract(localTile.x*.8+localTile.y*.44-finishTime*.43); outgoingLight+=vec3(.65,.37,.19)*pow(1.-abs(2.*streak-1.),42.)*smoothstep(.12,.7,diffuseColor.r);\n#include <opaque_fragment>',
          );
      };
    }
    const materials = [body, body, body, body, face, body];
    variants.set(finish, materials);
    return materials;
  }
}
