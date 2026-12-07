import * as T from 'three';
import type { GameEffect } from '@rz-client/state/gameReducer';
import {
  scoreTransfers,
  scoreTransferStart,
  SCORE_ARRIVE_MS,
} from '@rz-client/components/settlementScoreTimeline';

export function createScoreCoins(effect: GameEffect, seat: (id: number) => number) {
  const transfers = scoreTransfers(effect);
  const total = transfers.reduce((n, step) => n + step.amount, 0);
  const geo = new T.CylinderGeometry(0.105, 0.105, 0.028, 22);
  const material = new T.MeshStandardMaterial({
    color: 0xe9af3d,
    roughness: 0.31,
    metalness: 0.46,
    emissive: 0x4e2602,
    emissiveIntensity: 0.23,
  });
  const coins = new T.InstancedMesh(geo, material, total);
  coins.count = 0;
  coins.frustumCulled = false;
  const transform = new T.Object3D();
  const position = (s: number) =>
    new T.Vector3(Math.sin((s * Math.PI) / 2) * 3.35, 0.82, Math.cos((s * Math.PI) / 2) * 3.35);
  const paths = transfers.map((step, i) => ({
    step,
    start: scoreTransferStart(effect, i),
    from: position(seat(step.from)),
    to: position(seat(step.to)),
  }));
  return {
    coins,
    total,
    update(ms: number) {
      let visible = 0;
      for (const { step, start, from, to } of paths) {
        const progress = (ms - start) / SCORE_ARRIVE_MS;
        if (progress < 0 || progress > 1) continue;
        for (let i = 0; i < step.amount; i++) {
          const offset = step.amount > 1 ? (i / (step.amount - 1)) * 0.26 : 0;
          const u = (progress - offset) / 0.74;
          if (u < 0 || u > 1) continue;
          const arc = Math.sin(Math.PI * u),
            lane = Math.sin(i * 2.39996) * Math.sqrt((i + 0.5) / step.amount);
          transform.position.lerpVectors(from, to, u);
          transform.position.x += arc * lane * 0.55;
          transform.position.z += arc * Math.cos(i * 2.39996) * 0.35;
          transform.position.y += arc * (0.57 + (i % 5) * 0.12);
          transform.rotation.set(0.82 + u * 1.2, i * 0.5, 0);
          transform.updateMatrix();
          coins.setMatrixAt(visible++, transform.matrix);
        }
      }
      coins.count = visible;
      coins.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      coins.removeFromParent();
      coins.dispose();
      geo.dispose();
      material.dispose();
    },
  };
}
