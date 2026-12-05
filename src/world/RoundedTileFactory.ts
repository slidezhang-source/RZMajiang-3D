import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Card } from '@engine/types/card';

export const TILE_W = 0.48;
export const TILE_H = 0.64;
export const TILE_D = 0.304;

/**
 * 圆角麻将牌几何体与「黔中牌室」温润象牙白 / 竹纹翡翠背 PBR 材质工厂
 */
export class RoundedTileFactory {
  readonly geometry: RoundedBoxGeometry;
  readonly sideMaterial: THREE.MeshStandardMaterial;
  readonly dimmedSideMaterial: THREE.MeshStandardMaterial;
  readonly backMaterial: THREE.MeshStandardMaterial;
  readonly blankFrontMaterial: THREE.MeshStandardMaterial;

  private readonly frontMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly dimmedFrontMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly materialArrayCache = new Map<string, THREE.Material[]>();

  constructor() {
    this.geometry = new RoundedBoxGeometry(TILE_W, TILE_H, TILE_D, 3, 0.046);
    // 修正 RoundedBoxGeometry 转非索引顶点后的 6 面材质分组计数
    const posCount = this.geometry.attributes.position.count;
    const vertsPerFace = Math.floor(posCount / 6);
    this.geometry.clearGroups();
    for (let side = 0; side < 6; side++) {
      this.geometry.addGroup(side * vertsPerFace, vertsPerFace, side);
    }

    this.sideMaterial = new THREE.MeshStandardMaterial({
      color: 0xf5efe0,
      roughness: 0.24,
      metalness: 0.03,
    });

    this.dimmedSideMaterial = new THREE.MeshStandardMaterial({
      color: 0x9aa39e,
      roughness: 0.48,
      metalness: 0.02,
    });

    this.blankFrontMaterial = new THREE.MeshStandardMaterial({
      color: 0xf7f2e4,
      roughness: 0.24,
      metalness: 0.03,
    });

    const backTexture = this.createBackCanvasTexture();
    this.backMaterial = new THREE.MeshStandardMaterial({
      map: backTexture,
      roughness: 0.28,
      metalness: 0.06,
    });
  }

  private createBackCanvasTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 352;
    const ctx = canvas.getContext('2d')!;

    // 先绘制黔中牌室深竹青翡翠底纹 + 暗金几何边框作为即时兜底
    const drawBase = () => {
      const grad = ctx.createLinearGradient(0, 0, 256, 352);
      grad.addColorStop(0, '#1a473d');
      grad.addColorStop(1, '#0f2d26');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 352);

      ctx.strokeStyle = 'rgba(214, 186, 126, 0.42)';
      ctx.lineWidth = 5;
      ctx.strokeRect(24, 28, 208, 296);
    };
    drawBase();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;

    const img = new Image();
    img.src = './tiles/mahjong_tiles/back.png';
    img.onload = () => {
      drawBase();
      ctx.drawImage(img, 14, 16, 228, 320);
      tex.needsUpdate = true;
    };

    return tex;
  }

  private createFaceCanvasTexture(key: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 340;
    const ctx = canvas.getContext('2d')!;

    const drawIvoryBase = () => {
      const grad = ctx.createLinearGradient(0, 0, 256, 340);
      grad.addColorStop(0, '#fffef9');
      grad.addColorStop(1, '#ede3cc');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 340);

      // 内凹微雕浅线，让圆角边缘过渡极其自然
      ctx.strokeStyle = 'rgba(182, 164, 130, 0.24)';
      ctx.lineWidth = 3;
      ctx.strokeRect(18, 20, 220, 300);
    };
    drawIvoryBase();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;

    const img = new Image();
    // 在贴图解码前或加载失败时仍能辨认牌值。
    const suit = key.endsWith('wan') ? '萬' : key.endsWith('tong') ? '筒' : '条';
    ctx.textAlign = 'center';
    ctx.font = 'bold 104px serif';
    ctx.fillStyle = '#183663';
    ctx.fillText('一二三四五六七八九'[Number(key[0]) - 1], 128, 145);
    ctx.fillStyle = suit === '萬' ? '#a32122' : '#176039';
    ctx.fillText(suit, 128, 265);
    img.onload = () => {
      drawIvoryBase();
      // 留出圆角边距，避免花色图案拉伸到倒角侧面
      ctx.drawImage(img, 24, 26, 208, 288);
      tex.needsUpdate = true;
    };

    const base = `${import.meta.env.BASE_URL}tiles/mahjong_tiles/${key}`;
    img.onerror = () => {
      img.onerror = null;
      img.src = base + '.svg';
    };
    img.src = base + '.png';
    return tex;
  }

  getMaterials(card: Card | null, dimmed = false): THREE.Material[] {
    const cardPart = card ? `${card.rank}${card.suit}` : 'hidden';
    const cacheKey = `${cardPart}:${dimmed ? 'dim' : 'std'}`;
    const hit = this.materialArrayCache.get(cacheKey);
    if (hit) return hit;

    const side = dimmed ? this.dimmedSideMaterial : this.sideMaterial;
    let front: THREE.MeshStandardMaterial;

    if (!card) {
      front = dimmed ? this.dimmedSideMaterial : this.blankFrontMaterial;
    } else {
      let baseFront = this.frontMatCache.get(cardPart);
      if (!baseFront) {
        const tex = this.createFaceCanvasTexture(cardPart);
        baseFront = new THREE.MeshStandardMaterial({
          map: tex,
          color: 0xffffff,
          roughness: 0.22,
          metalness: 0.03,
        });
        this.frontMatCache.set(cardPart, baseFront);
      }

      if (!dimmed) {
        front = baseFront;
      } else {
        let dimFront = this.dimmedFrontMatCache.get(cardPart);
        if (!dimFront) {
          dimFront = baseFront.clone();
          dimFront.color.setHex(0x8e9994);
          dimFront.roughness = 0.46;
          this.dimmedFrontMatCache.set(cardPart, dimFront);
        }
        front = dimFront;
      }
    }

    const mats: THREE.Material[] = [
      side,
      side,
      side,
      side,
      front,
      this.backMaterial,
    ];
    this.materialArrayCache.set(cacheKey, mats);
    return mats;
  }
}
