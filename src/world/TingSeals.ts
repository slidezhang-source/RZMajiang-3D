import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';
import { TILE_H, TILE_W } from './RoundedTileFactory';

// 镂空金菱的下尖指向手牌。深色外缘在浅色牌面与桌布上保持轮廓清晰。
function sealMaterial() {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 128;
  const ctx = surface.getContext('2d')!;
  const diamond = new Path2D('M64 8 L116 54 L64 120 L12 54 Z M64 37 L46 54 L64 77 L82 54 Z');
  ctx.lineJoin = 'round';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#12342b';
  ctx.stroke(diamond);
  const gold = ctx.createLinearGradient(0, 8, 0, 120);
  gold.addColorStop(0, '#fffce1');
  gold.addColorStop(0.5, '#ffe48b');
  gold.addColorStop(1, '#ffb32d');
  ctx.fillStyle = gold;
  ctx.fill(diamond, 'evenodd');
  ctx.fillStyle = '#fffcdf';
  ctx.fill(new Path2D('M12 54 L64 8 L46 54 Z'));
  ctx.fillStyle = '#efa22d';
  ctx.fill(new Path2D('M116 54 L64 120 L82 54 Z'));

  const map = new CanvasTexture(surface);
  map.colorSpace = SRGBColorSpace;
  return new SpriteMaterial({ map, depthTest: false, depthWrite: false, toneMapped: false });
}

export const TING_MARKER_SIZE = TILE_W * 0.55;
export const TING_MARKER_Y = TILE_H / 2 + 0.045;
export const TING_MARKER_Z = -0.13;

export class TingSeals {
  private readonly material = sealMaterial();

  create() {
    const sprite = new Sprite(this.material);
    sprite.renderOrder = 90;
    sprite.center.set(0.5, 0);
    sprite.position.set(0, TING_MARKER_Y, TING_MARKER_Z);
    sprite.scale.set(TING_MARKER_SIZE, TING_MARKER_SIZE, 1);
    sprite.visible = false;
    return sprite;
  }

  dispose() {
    this.material.map?.dispose();
    this.material.dispose();
  }
}
