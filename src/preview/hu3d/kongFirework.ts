import * as T from 'three';
import type { Hu3DMaterials } from './materials';

/** 朱金火菊外沿的流星。每束尾迹沿同一条带阻力的抛物线取样。 */
export function createKongFirework(mats: Hu3DMaterials) {
  const group = new T.Group();
  const flash = new T.Sprite(
    new T.SpriteMaterial({
      map: mats.glowTex,
      color: 0xffb045,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  flash.renderOrder = 9;
  const rays = 46,
    samples = 12;
  const geometry = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(rays * samples * 3), 3);
  const colors = new T.BufferAttribute(new Float32Array(rays * samples * 3), 3);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', colors);
  const trails = new T.Points(
    geometry,
    new T.PointsMaterial({
      map: mats.glowTex,
      size: 0.245,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexColors: true,
    }),
  );
  trails.frustumCulled = false;
  trails.renderOrder = 10;
  group.add(trails, flash);
  const seeds = Array.from({ length: rays }, (_, i) => {
    const y = ((i + 0.5) * 2) / rays - 1;
    const radius = Math.sqrt(1 - y * y);
    const angle = i * 2.39996;
    const speed = 6.9 + 1.55 * Math.sin(i * 13.7);
    return {
      vx: radius * Math.cos(angle) * speed,
      vy: y * speed * 0.78 + 1.1,
      vz: radius * Math.sin(angle) * speed * 0.84,
      delay: (i % 5) * 0.012,
      tint: new T.Color([0xffca54, 0xff5924, 0xffed9c][i % 3]),
    };
  });
  return {
    group,
    update(age: number) {
      group.visible = age > -0.12 && age < 0.9;
      if (!group.visible) return;
      flash.scale.setScalar(0.35 + 2.35 * T.MathUtils.smoothstep(age, -0.07, 0.09));
      flash.material.opacity =
        T.MathUtils.smoothstep(age, -0.12, 0) * Math.exp(-Math.max(age, 0) * 11);
      seeds.forEach(({ vx, vy, vz, delay, tint }, i) => {
        for (let j = 0; j < samples; j++) {
          const t = age - delay - j * 0.012;
          const index = i * samples + j;
          const range = (1 - Math.exp(-3.2 * Math.max(0, t))) / 3.2;
          const y = vy * range - 2.9 * t * t;
          const glow = (1 - j / samples) ** 1.55 * (1 - T.MathUtils.smoothstep(age, 0.32, 0.86));
          const k = t > 0 && y > -1.16 ? glow * (j === 0 ? 1.65 : 0.62) : 0;
          positions.setXYZ(index, vx * range, y, vz * range);
          colors.setXYZ(index, k * tint.r, k * tint.g, k * tint.b);
        }
      });
      positions.needsUpdate = colors.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      trails.material.dispose();
      flash.material.dispose();
    },
  };
}
