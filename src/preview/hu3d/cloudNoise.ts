import * as T from 'three';
import { smooth } from './carving';

// 烘焙周期性分形噪声。上升时只需在三维密度场内采样，云层的厚度随视线变化。
export function cloudNoise() {
  const size = 64;
  const data = new Uint8Array(size ** 3);
  let seed = 7163;
  for (const span of [8, 4, 2, 1]) {
    const n = size / span;
    const field = new Float32Array(n ** 3);
    for (let i = 0; i < field.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      field[i] = (seed / 4294967296) * 16 * span;
    }
    const mix = T.MathUtils.lerp;
    const coord = Array.from({ length: size }, (_, i) => ({
      a: Math.floor(i / span),
      b: (Math.floor(i / span) + 1) % n,
      w: smooth(i % span, 0, span),
    }));
    let i = 0;
    for (const z of coord)
      for (const y of coord) {
        const a = (z.a * n + y.a) * n,
          b = (z.a * n + y.b) * n,
          c = (z.b * n + y.a) * n,
          d = (z.b * n + y.b) * n;
        for (const x of coord) {
          const front = mix(
            mix(field[a + x.a], field[a + x.b], x.w),
            mix(field[b + x.a], field[b + x.b], x.w),
            y.w,
          );
          const back = mix(
            mix(field[c + x.a], field[c + x.b], x.w),
            mix(field[d + x.a], field[d + x.b], x.w),
            y.w,
          );
          data[i++] += mix(front, back, z.w);
        }
      }
  }
  const texture = new T.Data3DTexture(data, size, size, size);
  texture.format = T.RedFormat;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.wrapR = texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}
