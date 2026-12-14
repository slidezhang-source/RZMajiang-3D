import * as T from 'three';
import { makeInk, type Action } from './ink';

const smooth = T.MathUtils.smoothstep;

/** 文字独立于移牌、光柱和雷电。所有机位下朝向镜头，按画面短边保持可读大小。 */
export function createActionLabels() {
  const group = new T.Group();
  group.visible = false;
  const ink = { 碰: makeInk('碰'), 杠: makeInk('杠'), 胡: makeInk('胡') };
  // 一炮多响共享字形、材质和书写进度，只需单独定位。
  const labels = {
    碰: [ink.碰.group],
    杠: [ink.杠.group],
    胡: [ink.胡.group, ink.胡.group.clone(), ink.胡.group.clone()],
  };
  group.add(...labels.碰, ...labels.杠, ...labels.胡);
  const position = new T.Vector3();
  const view = new T.Vector3();

  return {
    group,
    show(
      camera: T.PerspectiveCamera,
      action: Action,
      seats: readonly number[],
      t: number,
      brush = false,
    ) {
      group.visible = t > 0 && t < 1 && seats.length > 0;
      if (!group.visible) return;
      for (const label of group.children) label.visible = false;
      const hu = action === '胡';
      const impact = hu ? 0.23 : action === '杠' ? 0.33 : 0.29;
      ink[action].update(t, impact, brush);
      const enter = smooth(t, 0, 0.1);
      const hit = Math.sin(Math.PI * smooth(t, impact - 0.07, impact + 0.12));
      const exit = smooth(t, 0.86, 1);
      const size = enter * (1 + hit * 0.11) * (1 - exit);
      camera.updateMatrixWorld();
      const shortEdge =
        2 * Math.tan(T.MathUtils.degToRad(camera.getEffectiveFOV() / 2)) * Math.min(camera.aspect, 1);

      seats.forEach((side, i) => {
        const label = labels[action][i];
        if (!label) return;
        const angle = (side * Math.PI) / 2;
        position.set(Math.sin(angle) * 3.15, 0.65, Math.cos(angle) * 3.15);
        const depth = -view.copy(position).applyMatrix4(camera.matrixWorldInverse).z;
        const scale = shortEdge * depth * (hu ? 0.112 : 0.1);
        label.visible = true;
        label.position.copy(position);
        label.quaternion.copy(camera.quaternion);
        label.translateY(scale * (exit * 0.23 - (1 - enter) * 0.18));
        label.scale.setScalar(scale * size);
      });
    },
    hide() {
      group.visible = false;
    },
    dispose() {
      for (const item of Object.values(ink)) item.dispose();
      group.removeFromParent();
    },
  };
}
