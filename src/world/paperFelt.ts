import * as T from 'three';

// 桌面与洗牌机升降板共用一张纹理。
export function createPaperTexture() {
  const paper = document.createElement('canvas');
  paper.width = paper.height = 1024;
  const ctx = paper.getContext('2d')!;
  const grad = ctx.createRadialGradient(512, 460, 36, 512, 512, 702);
  grad.addColorStop(0, '#286357');
  grad.addColorStop(0.6, '#164b40');
  grad.addColorStop(1, '#082f29');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);
  const pixels = ctx.getImageData(0, 0, 1024, 1024);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grain = (Math.random() - 0.5) * 16;
    for (let channel = 0; channel < 3; channel++) pixels.data[i + channel] += grain;
  }
  ctx.putImageData(pixels, 0, 0);
  ctx.strokeStyle = '#d8cd8fa6';
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 4; i++) {
    ctx.translate(1024, 0);
    ctx.rotate(Math.PI / 2);
    ctx.save();
    ctx.translate(23, 23);
    ctx.beginPath();
    ctx.moveTo(0, 101);
    ctx.lineTo(0, 0);
    ctx.lineTo(101, 0);
    ctx.moveTo(0, 31);
    ctx.lineTo(22, 31);
    ctx.lineTo(22, 10);
    ctx.lineTo(10, 10);
    ctx.lineTo(10, 22);
    ctx.lineTo(31, 22);
    ctx.lineTo(31, 0);
    ctx.moveTo(9, 77);
    ctx.lineTo(9, 41);
    ctx.lineTo(41, 41);
    ctx.lineTo(41, 9);
    ctx.lineTo(77, 9);
    ctx.stroke();
    ctx.restore();
  }
  const texture = new T.CanvasTexture(paper);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
