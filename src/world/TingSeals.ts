import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';
import { TILE_H, TILE_W } from './RoundedTileFactory';

function sealMaterial(best: boolean) {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 256;
  const ctx = surface.getContext('2d')!;
  ctx.scale(2.56, 2.56);
  const ink = '#103d32';
  const paper = '#fff4d0';
  const gold = '#ffdc82';
  const red = '#a33422';
  const rim = best ? gold : paper;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  function paint(path: Path2D, fill: string, edge: string, width: number) {
    ctx.fillStyle = fill;
    ctx.fill(path);
    ctx.strokeStyle = edge;
    ctx.lineWidth = width;
    ctx.stroke(path);
  }

  ctx.shadowColor = '#001d19ba';
  ctx.shadowBlur = 11;
  ctx.shadowOffsetY = 5;
  paint(new Path2D('M34 77L50 97 66 77Z'), rim, ink, 4);
  ctx.translate(50, 44);
  if (best) ctx.rotate(-0.072);
  const seal = new Path2D('M-32 -38L30 -38Q39 -37 39 -28L38 32Q38 39 28 39L-31 38Q-39 38 -39 30L-38 -31Q-38 -38 -32 -38Z');
  paint(seal, best ? red : ink, ink, 8);
  ctx.shadowColor = 'transparent';
  paint(seal, best ? red : ink, rim, 4);
  ctx.fillStyle = paper;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 60px "Songti SC", STSong, serif';
  ctx.fillText('听', 0, 3);
  if (best) paint(new Path2D('M25 -29L33 -37 41 -29 33 -21Z'), gold, red, 2);

  const map = new CanvasTexture(surface);
  map.colorSpace = SRGBColorSpace;
  return new SpriteMaterial({ map, depthTest: false, depthWrite: false, toneMapped: false });
}

// 同一桌共享两张印面。底部尖角跟随手牌，印面始终朝向镜头。
export class TingSeals {
  private readonly normal = sealMaterial(false);
  private readonly best = sealMaterial(true);

  create() {
    const sprite = new Sprite(this.normal);
    sprite.renderOrder = 90;
    sprite.center.set(0.5, 0);
    sprite.position.set(0, TILE_H / 2 + 0.045, -0.13);
    sprite.visible = false;
    return sprite;
  }

  show(sprite: Sprite, best: boolean) {
    sprite.material = best ? this.best : this.normal;
    const width = TILE_W * (best ? 0.94 : 0.79);
    sprite.scale.set(width, width, 1);
    sprite.visible = true;
  }

  dispose() {
    for (const material of [this.normal, this.best]) {
      material.map?.dispose();
      material.dispose();
    }
  }
}
