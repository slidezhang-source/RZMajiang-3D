import * as T from 'three';
import type { Card } from '@engine/types/card';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { burstAge, MATCH_WIND_POWER } from '../../world/KongBlast';
import { createCurvedLeafGeometry, createBotanicalLeafTexture } from '../../world/WindLeaf';
import { createJadeBlade } from './geoHelpers';
import type { Hu3DMaterials } from './materials';

export interface RobFlight {
  origin?: T.Vector3;
  target: { position: T.Vector3; scale: number };
  power: number;
}

const smooth = T.MathUtils.smoothstep;
const mix = T.MathUtils.lerp;
const pi = Math.PI;
const UP = new T.Vector3(0, 1, 0);
const segmentCount = 28;

// 沿曲线拼出尖头、收尾的光带，内缘高亮、外缘逐渐透出牌桌。
function ribbon(parent: T.Group, tint: number) {
  const geo = new T.BufferGeometry();
  const vertices = new T.BufferAttribute(new Float32Array((segmentCount + 1) * 9), 3);
  const colors: number[] = [],
    indices: number[] = [];
  const hue = new T.Color(tint);
  for (let i = 0; i <= segmentCount; i++) {
    colors.push(0, 0, 0, hue.r, hue.g, hue.b, 0, 0, 0);
    if (i === segmentCount) continue;
    for (let j = 0; j < 2; j++) {
      const k = i * 3 + j;
      indices.push(k, k + 1, k + 3, k + 3, k + 1, k + 4);
    }
  }
  geo.setAttribute('position', vertices);
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  const mat = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  parent.add(mesh);
  const point = new T.Vector3();
  return {
    draw(alpha: number, width: number, axis: T.Vector3, path: (p: T.Vector3, u: number) => void) {
      mesh.visible = alpha > 0.002;
      if (!mesh.visible) return;
      mat.opacity = alpha;
      for (let i = 0; i <= segmentCount; i++) {
        const u = i / segmentCount;
        path(point, u);
        const w = width * Math.sin(pi * u) ** 0.68;
        for (let j = 0; j < 3; j++) {
          const a = (j === 0 ? -0.78 : j === 1 ? 0 : 0.22) * w;
          vertices.setXYZ(
            i * 3 + j,
            point.x + axis.x * a,
            point.y + axis.y * a,
            point.z + axis.z * a,
          );
        }
      }
      vertices.needsUpdate = true;
    },
    dispose() {
      mat.dispose();
    },
  };
}

export function createRobWind(
  group: T.Group,
  mats: Hu3DMaterials,
  factory: RoundedTileFactory,
  camera: T.Camera,
) {
  const tile = new T.Mesh(factory.geometry, factory.getMaterials(null));
  tile.castShadow = true;
  // 刀光以镜头为朝向，俯视与实战视角都能读出两道交错的弧线。
  const cross = new T.Group();
  const blades = [1, -1].map((sign) => {
    const pivot = new T.Group();
    pivot.rotation.z = sign * 0.62;
    const blade = createJadeBlade(mats.jadeHook, mats.gold);
    const edge = ribbon(pivot, 0xf6ffff);
    const wake = ribbon(pivot, sign > 0 ? 0x51fce2 : 0xffbb52);
    pivot.add(blade);
    cross.add(pivot);
    return { sign, blade, edge, wake };
  });
  const flare = new T.Sprite(
    new T.SpriteMaterial({
      map: mats.starTex,
      color: 0xfffbdc,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  flare.renderOrder = 10;
  cross.add(flare);
  const sparks = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({
      color: 0xffde8a,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
    32,
  );
  sparks.frustumCulled = false;
  cross.add(sparks);
  const leafMap = createBotanicalLeafTexture();
  const leaves = new T.InstancedMesh(
    createCurvedLeafGeometry(),
    new T.MeshStandardMaterial({
      map: leafMap,
      side: T.DoubleSide,
      alphaTest: 0.25,
      roughness: 0.6,
      emissive: 0x39230b,
    }),
    48,
  );
  leaves.frustumCulled = false;
  leaves.castShadow = true;
  const palette = [0xffef9a, 0xf88935, 0xc7f890, 0xffcf71, 0xe95532];
  for (let i = 0; i < leaves.count; i++)
    leaves.setColorAt(i, new T.Color(palette[i % palette.length]));
  const currents = Array.from({ length: 11 }, (_, i) =>
    ribbon(group, i % 4 === 1 ? 0xffd680 : 0x9bfff1),
  );
  const dummy = new T.Object3D();
  const origin = new T.Vector3(),
    hit = new T.Vector3(),
    end = new T.Vector3(),
    side = new T.Vector3();
  const q = new T.Quaternion(),
    axis = new T.Vector3();
  group.add(tile, cross, leaves);
  return {
    update(
      t: number,
      actor: number,
      source: number,
      card: Card,
      anchor: T.Vector3,
      flight?: RobFlight,
    ) {
      const age = burstAge(t);
      const power = Math.sqrt(flight?.power ?? MATCH_WIND_POWER);
      const yaw = (source * pi) / 2;
      const lift = smooth(age, -0.59, -0.08);
      const fly = smooth(age, 0, 0.62);
      const land = smooth(age, 0.79, 1.19);
      hit.set(0, 1.02, 3.28).applyAxisAngle(UP, yaw);
      end.copy(anchor);
      end.y = 1.22;
      if (flight?.origin) origin.copy(flight.origin);
      else origin.set(2.84, 0.456, 5.1).applyAxisAngle(UP, yaw);
      side.subVectors(end, hit).cross(UP).normalize();
      tile.material = factory.getMaterials(card);
      tile.position.lerpVectors(origin, hit, lift).lerp(end, fly);
      tile.position.y += 0.45 * Math.sin(lift * pi) + 0.86 * Math.sin(fly * pi);
      tile.position.addScaledVector(side, 0.46 * Math.sin(fly * pi));
      tile.quaternion
        .setFromEuler(new T.Euler(-pi / 2, yaw, 0, 'YXZ'))
        .slerp(camera.quaternion, lift);
      tile.rotateZ(-0.18 * Math.sin(lift * pi) + 0.31 * Math.sin(fly * pi));
      tile.rotateY(-0.52 * Math.sin(fly * 2 * pi));
      if (flight) {
        tile.position.lerp(flight.target.position, land);
        tile.position.y += 0.42 * Math.sin(land * pi);
        q.setFromEuler(new T.Euler(-pi / 2, (actor * pi) / 2, 0, 'YXZ'));
        tile.quaternion.slerp(q, land);
      }
      tile.scale.setScalar(mix(1 + 0.36 * lift + 0.29 * fly, flight?.target.scale ?? 0, land));

      cross.position.copy(hit);
      cross.quaternion.copy(camera.quaternion);
      cross.translateZ(0.32);
      const flash = smooth(age, -0.065, 0) * Math.exp(-Math.max(0, age) * 10);
      flare.scale.set(3.6 * flash, 2.1 * flash, 1);
      flare.material.opacity = flash * 0.72;
      for (const { sign, blade, edge, wake } of blades) {
        const u = age + sign * 0.049;
        const sweep = smooth(u, -0.22, 0.21);
        const alpha = smooth(u, -0.22, -0.045) * (1 - smooth(u, 0.12, 0.36));
        const x = (sweep - 0.5) * 3.26 * sign;
        blade.position.set(x - sign * 0.74, 0.26 - 0.14 * x * x, 0.05);
        blade.rotation.set(0.16, 0.12, (-sign * pi) / 2 - x * 0.29);
        blade.scale.setScalar(alpha * 1.15);
        const arc = (p: T.Vector3, v: number) => {
          const a = sign * mix(-1.95 + smooth(u, 0.03, 0.36) * 2.8, x * sign + 0.6, v);
          p.set(a, 0.19 - 0.15 * a * a, 0.08);
        };
        wake.draw(alpha * 0.64, 0.42, UP, arc);
        edge.draw(alpha, 0.085, UP, arc);
      }
      const spark = smooth(age, -0.028, 0.35);
      sparks.material.opacity = 1 - smooth(age, 0.08, 0.38);
      for (let i = 0; i < sparks.count; i++) {
        const a = i * 2.4,
          r = 0.21 + Math.sqrt(spark) * (0.63 + (i % 7) * 0.18);
        dummy.position.set(Math.sin(a) * r, Math.cos(a) * r * 0.71 - spark * spark * 0.44, 0.14);
        dummy.rotation.set(0, 0, -a);
        dummy.scale
          .set(0.026, 0.06 + 0.19 * (1 - spark), 0.014)
          .multiplyScalar(Math.sin(pi * spark));
        dummy.updateMatrix();
        sparks.setMatrixAt(i, dummy.matrix);
      }
      sparks.instanceMatrix.needsUpdate = true;

      // 一股风绕着夺牌路线螺旋前行。叶片与细流共享轴线，外侧叶片较慢，临近胡家时下沉。
      axis.copy(side).addScaledVector(UP, 0.55).normalize();
      for (let i = 0; i < currents.length; i++) {
        const phase = i * 2.4;
        const v = (age + 0.1 - (i % 4) * 0.055) / (0.73 + 0.04 * (i % 3));
        const alpha = smooth(v, 0, 0.22) * (1 - smooth(v, 0.7, 1.12));
        currents[i].draw(alpha * (i < 3 ? 0.72 : 0.42), i < 3 ? 0.134 : 0.055, axis, (p, u) => {
          const f = mix(Math.max(-0.22, v * 1.5 - 0.86), Math.min(1.1, v * 1.38), u);
          const a = phase + f * 4.4 - age * 2.8;
          const r = (0.54 + (i % 5) * 0.15) * power;
          p.lerpVectors(hit, end, f).addScaledVector(side, Math.cos(a) * r);
          p.y += 0.38 * Math.sin(f * pi) + 0.59 * Math.sin(a) * r;
        });
      }
      for (let i = 0; i < leaves.count; i++) {
        const phase = i * 2.39996;
        const speed = 0.84 + 0.16 * Math.sin(i * 5.1);
        const v = T.MathUtils.clamp((age + 0.17 - (0.32 * ((i * 13) % 47)) / 47) / speed, 0, 1);
        const f = 1 - (1 - v) ** 1.3;
        const a = phase + v * (3.3 + Math.cos(i) * 1.6);
        const r = power * (0.53 + (i % 9) * 0.146) * (0.9 + 0.33 * Math.sin(v * pi));
        dummy.position
          .lerpVectors(hit, end, f * 1.31 - 0.21)
          .addScaledVector(side, Math.cos(a) * r);
        dummy.position.y = Math.max(
          0.25,
          0.85 + Math.sin(v * pi) * 0.7 + Math.sin(a) * r * 0.56 - 0.44 * v * v,
        );
        dummy.rotation.set(a + v * 6, phase + v * 4, 0.55 * Math.sin(a * 3) + v * 4);
        dummy.scale.setScalar(
          (0.72 + 0.1 * (i % 7)) * smooth(v, 0, 0.13) * (1 - smooth(v, 0.77, 1)),
        );
        dummy.updateMatrix();
        leaves.setMatrixAt(i, dummy.matrix);
      }
      leaves.instanceMatrix.needsUpdate = true;
      return { position: hit, intensity: flash * 3.8 };
    },
    dispose() {
      blades.forEach(({ edge, wake }) => {
        edge.dispose();
        wake.dispose();
      });
      currents.forEach((c) => c.dispose());
      flare.material.dispose();
      sparks.material.dispose();
      sparks.dispose();
      leafMap.dispose();
      leaves.material.dispose();
      leaves.dispose();
    },
  };
}
