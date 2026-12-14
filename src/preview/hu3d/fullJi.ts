import * as T from 'three';
import type { FullJiSeat } from '../../core/types';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { createRoosterRig } from './chickenEffects';
import type { Hu3DMaterials } from './materials';

const smooth = T.MathUtils.smoothstep;

function titleMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(384, 80);
  const jade = ctx.createLinearGradient(0, -60, 0, 60);
  jade.addColorStop(0, '#387561');
  jade.addColorStop(0.52, '#154938');
  jade.addColorStop(1, '#092c29');
  ctx.fillStyle = jade;
  ctx.strokeStyle = '#ffd88a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-166, -56);
  ctx.lineTo(166, -56);
  ctx.quadraticCurveTo(172, -14, 218, 0);
  ctx.quadraticCurveTo(172, 14, 166, 56);
  ctx.lineTo(-166, 56);
  ctx.quadraticCurveTo(-172, 14, -218, 0);
  ctx.quadraticCurveTo(-172, -14, -166, -56);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffdb88';
  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.scale(sign, 1);
    for (const x of [138, 248, 350]) {
      ctx.beginPath();
      ctx.moveTo(x - 11, 0);
      ctx.lineTo(x, -11);
      ctx.lineTo(x + 11, 0);
      ctx.lineTo(x, 11);
      ctx.fill();
    }
    ctx.fillRect(213, -2, 134, 4);
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 92px STKaiti, KaiTi, "Songti SC", serif';
  ctx.fillStyle = '#fff3bc';
  ctx.fillText('满 鸡', 0, 4);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

/** 复用冲锋鸡的骨架、材质与鸡牌。每个命中的席位独立演出，不占用胡牌舞台的灯光。 */
export function createFullJi(
  mats: Hu3DMaterials,
  factory: RoundedTileFactory,
  camera: T.PerspectiveCamera,
) {
  const root = new T.Group();
  root.visible = false;
  const map = titleMap();
  const titleMat = new T.SpriteMaterial({ map, depthWrite: false });
  const haloMat = new T.SpriteMaterial({
    map: mats.glowTex,
    color: 0xffc264,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });

  // 一副骨架依次采样四个动作，各部件按实例批量绘制，最多四家同时出场。
  const bird = createRoosterRig(mats, factory);
  const parts: { source: T.Mesh; batch: T.InstancedMesh }[] = [];
  const matrix = new T.Matrix4();
  bird.root.traverse((source) => {
    if (!(source instanceof T.Mesh) || source === bird.carriedTile) return;
    const batch = new T.InstancedMesh(source.geometry, source.material, 16);
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.frustumCulled = false;
    parts.push({ source, batch });
    root.add(batch);
  });

  // 右半边的鸡转身向左，胸牌仍放在镜头一侧，且牌面文字正向。
  const chest = new T.Group();
  bird.bodyRoot.add(chest);
  chest.add(bird.tilePivot);
  const tileScale = bird.carriedTile.scale.x;

  function makeRow() {
    const row = new T.Group();
    const title = new T.Sprite(titleMat);
    title.renderOrder = 15;
    title.position.set(0, -0.61, 0.4);
    const badges = Array.from({ length: 4 }, () => {
      const tile = new T.Mesh(factory.geometry, factory.getMaterials(null));
      tile.matrixAutoUpdate = false;
      const halo = new T.Sprite(haloMat);
      row.add(tile, halo);
      return { tile, halo };
    });
    row.add(title);
    root.add(row);
    return { row, title, badges };
  }

  const rows: ReturnType<typeof makeRow>[] = [];
  return {
    root,
    update(t: number, seats: readonly FullJiSeat[]) {
      root.visible = seats.length > 0 && t > 0.1 && t < 1;
      if (!root.visible) return;
      for (let i = seats.length; i < rows.length; i++) rows[i].row.visible = false;
      const fade = 1 - smooth(t, 0.87, 0.99);
      const reveal = smooth(t, 0.32, 0.47);
      titleMat.opacity = reveal * fade;
      haloMat.opacity = (0.34 + 0.31 * Math.sin(Math.PI * reveal)) * fade;
      let count = 0;
      seats.forEach(({ side, cards }, index) => {
        const { row, title, badges } = (rows[index] ??= makeRow());
        const yaw = (side * Math.PI) / 2;
        row.visible = true;
        row.position.set(Math.sin(yaw) * 3.18, 0.5, Math.cos(yaw) * 3.18);
        row.quaternion.copy(camera.quaternion);
        // 沿视线向前提起，避免手牌、牌墙挡住鸡脚。保持投影中心与大小不变。
        row.position.lerp(camera.position, 0.18);
        row.scale.setScalar(0.82);
        row.updateMatrix();
        title.scale.set(2.52, 0.525, 1).multiplyScalar((0.7 + 0.3 * reveal) * fade);
        // 同一人集齐多种满鸡时轮换胸前的牌，不叠放第二排。
        const progress = T.MathUtils.clamp((t - 0.36) / 0.52, 0, 1);
        const card = cards[Math.min(cards.length - 1, Math.floor(progress * cards.length))];
        const materials = factory.getMaterials(card);
        badges.forEach(({ tile, halo }, i) => {
          const sign = i < 2 ? 1 : -1;
          const inner = i === 1 || i === 2;
          const u = t - 0.12 - i * 0.045;
          const enter = smooth(u, 0, 0.095);
          const run = 1 - smooth(u, 0.08, 0.21);
          const hop = Math.sin(Math.PI * smooth(u, 0, 0.19)) * 0.46;
          const cheer = Math.sin(Math.PI * smooth(u, 0.36, 0.49)) * 0.2;
          const size = (inner ? 0.84 : 0.77) * enter * fade;
          tile.visible = halo.visible = size > 0.001;
          if (!tile.visible) return;
          const x = (i - 1.5) * 0.94 - sign * run * 0.34;
          const y = inner ? -0.32 : -0.4;
          bird.root.position.set(x, y, 0);
          bird.root.rotation.y = sign > 0 ? 0 : Math.PI;
          bird.root.scale.setScalar(size);
          bird.animatePose(u * 1.6, run + cheer * 3, hop + cheer, -run * 0.17);
          chest.scale.z = sign;
          bird.carriedTile.scale.x = sign * tileScale;
          bird.root.updateMatrixWorld(true);

          halo.position.set(x, y + size * (0.58 + hop + cheer), -0.42);
          halo.scale.setScalar(1.8 * size);
          tile.material = materials;
          tile.matrix.copy(bird.carriedTile.matrixWorld);
          for (const { source, batch } of parts) {
            matrix.multiplyMatrices(row.matrix, source.matrixWorld);
            batch.setMatrixAt(count, matrix);
          }
          count++;
        });
      });
      for (const { batch } of parts) {
        batch.count = count;
        batch.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const { batch } of parts) batch.dispose();
      bird.dispose();
      map.dispose();
      titleMat.dispose();
      haloMat.dispose();
      root.clear();
    },
  };
}
