import * as T from 'three';
import type { FullJiSeat } from '../../core/types';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { createRoosterRig } from './chickenEffects';
import type { Hu3DMaterials } from './materials';

const smooth = T.MathUtils.smoothstep;
const landingDelays = [0.075, 0, 0.036, 0.107];

export function chickenTitleMap(text: string) {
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
  ctx.fillText(text, 0, 4, 288);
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
  const map = chickenTitleMap('满 鸡');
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

  const shadowMat = new T.SpriteMaterial({ map: mats.glowTex, color: 0x061913, depthWrite: false });
  const up = new T.Vector3(0, 1, 0);
  const right = new T.Vector3(),
    screenUp = new T.Vector3(),
    front = new T.Vector3();
  const outward = new T.Vector3(),
    tangent = new T.Vector3(),
    final = new T.Vector3();
  const heading = new T.Quaternion(),
    facing = new T.Quaternion(),
    turn = new T.Quaternion();

  function makeRow() {
    const row = new T.Group();
    const title = new T.Sprite(titleMat);
    title.renderOrder = 15;
    const badges = Array.from({ length: 4 }, () => {
      const tile = new T.Mesh(factory.geometry, factory.getMaterials(null));
      const shadow = new T.Sprite(shadowMat);
      const halo = new T.Sprite(haloMat);
      row.add(tile, halo, shadow);
      return { tile, halo, shadow };
    });
    row.add(title);
    root.add(row);
    return { row, title, badges };
  }

  const rows: ReturnType<typeof makeRow>[] = [];
  return {
    root,
    update(t: number, seats: readonly FullJiSeat[]) {
      root.visible = seats.length > 0 && t > 0 && t < 1;
      if (!root.visible) return;
      for (let i = seats.length; i < rows.length; i++) rows[i].row.visible = false;
      const fade = 1 - smooth(t, 0.9, 1);
      const reveal = smooth(t, 0.61, 0.76);
      titleMat.opacity = reveal * fade;
      haloMat.opacity = (0.14 + 0.42 * reveal) * fade;
      shadowMat.opacity = 0.54 * fade;
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      screenUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      front.set(0, 0, 1).applyQuaternion(camera.quaternion);
      let count = 0;
      seats.forEach(({ side, cards }, index) => {
        const { row, title, badges } = (rows[index] ??= makeRow());
        row.visible = cards.length > 0;
        if (!row.visible) return;
        const yaw = (side * Math.PI) / 2;
        outward.set(Math.sin(yaw), 0, Math.cos(yaw));
        tangent.set(Math.cos(yaw), 0, -Math.sin(yaw));
        const across = tangent.dot(right);
        const sideView = 1 - Math.abs(across);
        const lineUp = smooth(t, 0.515, 0.735);
        heading.setFromAxisAngle(up, yaw - Math.PI / 2);
        // 向镜头等比提起整条路线，让鸡脚越过牌河；四家仍在各自的桌面坐标里奔跑。
        row.position.copy(camera.position).multiplyScalar(0.18);
        row.scale.setScalar(0.82);
        row.updateMatrix();
        title.position
          .copy(outward)
          .multiplyScalar(3.26)
          .addScaledVector(screenUp, -0.19)
          .addScaledVector(front, 0.42);
        title.scale.set(2.52, 0.525, 1).multiplyScalar((0.7 + 0.3 * reveal) * fade);
        // 同一家集齐多种满鸡时依次亮出对应牌。
        const progress = T.MathUtils.clamp((t - 0.35) / 0.55, 0, 1);
        const card = cards[Math.min(cards.length - 1, Math.floor(progress * cards.length))];
        const materials = factory.getMaterials(card);
        badges.forEach(({ tile, halo, shadow }, i) => {
          const lane = i - 1.5;
          const inner = Math.abs(lane) < 1;
          const u = t - landingDelays[i];
          const enter = smooth(u, 0, 0.055);
          const size = (inner ? 0.85 : 0.78) * enter * fade;
          tile.visible = halo.visible = shadow.visible = size > 0.001;
          if (!tile.visible) return;
          // 先加速下落，触地屈膝回弹，然后扇形跑向持有者。步频随路程变化。
          const air = 1 - Math.min(1, u / 0.215) ** 2;
          const bounce = Math.sin(Math.PI * smooth(u, 0.215, 0.305));
          const travel = smooth(u, 0.26, 0.66);
          const running = smooth(u, 0.24, 0.32) * (1 - smooth(u, 0.55, 0.675));
          const stride = travel * 3.7 + i * 0.22;
          const step = 0.095 * running * Math.abs(Math.cos(stride * Math.PI * 2));
          const cheer = 0.17 * Math.sin(Math.PI * smooth(u, 0.68, 0.785));
          const x = lane * (0.8 + 0.22 * sideView + 0.16 * travel) + 0.05 * Math.sin(stride * 5) * running;
          const radius = (inner ? 1.35 : 1.6) + travel * (inner ? 1.88 : 1.55);
          const offset = lane * (across < -0.01 ? -1 : 1);
          final
            .copy(outward)
            .multiplyScalar(3.26)
            .addScaledVector(right, offset * 0.96);
          const pos = bird.root.position;
          pos.copy(outward).multiplyScalar(radius).addScaledVector(tangent, x).lerp(final, lineUp);
          pos.y += 0.26 + (inner ? 0.07 : 0);
          shadow.position.copy(pos).addScaledVector(screenUp, -0.025);
          shadow.scale.set(1, 0.22, 1).multiplyScalar(size * (1 - air));
          // 俯视镜头下也保留从画面上缘落下的投影。
          pos.y += 4.9 * air;
          pos.addScaledVector(screenUp, 4.7 * air * (1 - screenUp.y));
          turn.setFromAxisAngle(up, offset < 0 ? -0.15 : Math.PI + 0.15);
          facing.copy(camera.quaternion).multiply(turn);
          const quarterTurn = 0.28 * Math.abs(across);
          bird.root.quaternion.copy(heading).slerp(facing, quarterTurn + (1 - quarterTurn) * lineUp);
          bird.root.scale.setScalar(size);
          const flap = (1 - smooth(u, 0.2, 0.29)) * Math.sin(u * 91);
          const hop = 0.21 * bounce + step + cheer;
          bird.animatePose(stride / 6 + 0.12 * u, running, hop, -0.18 * running + 0.13 * bounce);
          bird.wings.forEach(({ pivot, sz }) => {
            pivot.rotation.x -= sz * flap * 0.82;
          });
          bird.root.updateMatrixWorld(true);

          halo.position
            .copy(pos)
            .addScaledVector(screenUp, size * (0.58 + hop))
            .addScaledVector(front, -0.45);
          halo.scale.setScalar(1.65 * size);
          tile.material = materials;
          tile.position
            .set(0.12, 0.41, 0)
            .applyMatrix4(bird.bodyRoot.matrixWorld)
            .addScaledVector(front, 0.35 * size);
          tile.quaternion.copy(camera.quaternion);
          tile.rotateZ(
            (offset < 0 ? -1 : 1) * 0.12 + 0.1 * running * Math.cos(stride * Math.PI * 2),
          );
          tile.scale.setScalar(size * (0.56 + 0.3 * lineUp));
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
      shadowMat.dispose();
      root.clear();
    },
  };
}
