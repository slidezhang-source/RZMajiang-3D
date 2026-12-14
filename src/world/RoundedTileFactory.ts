import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { tileFaces, tileImage } from './tileImages';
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

  private readonly textureJobs: Promise<void>[] = [];
  private readonly frontMatCache = new Map<string, THREE.MeshLambertMaterial>();
  private readonly dimmedFrontMatCache = new Map<string, THREE.MeshLambertMaterial>();
  private readonly materialArrayCache = new Map<string, THREE.Material[]>();

  constructor(private readonly onTextureReady?: () => void) {
    this.geometry = new RoundedBoxGeometry(TILE_W, TILE_H, TILE_D, 3, 0.046);
    // 四个连续侧面共享一次绘制，保留正背面的材质索引供鸡牌和预览使用。
    const posCount = this.geometry.attributes.position.count;
    const vertsPerFace = Math.floor(posCount / 6);
    this.geometry.clearGroups();
    this.geometry.addGroup(0, vertsPerFace * 4, 0);
    this.geometry.addGroup(vertsPerFace * 4, vertsPerFace, 4);
    this.geometry.addGroup(vertsPerFace * 5, vertsPerFace, 5);

    this.sideMaterial = new THREE.MeshStandardMaterial({
      color: 0xf5efe0,
      roughness: 0.56,
      metalness: 0.03,
    });

    this.dimmedSideMaterial = new THREE.MeshStandardMaterial({
      color: 0x9aa39e,
      roughness: 0.48,
      metalness: 0.02,
    });

    this.blankFrontMaterial = new THREE.MeshStandardMaterial({
      color: 0xf7f2e4,
      roughness: 0.56,
      metalness: 0.03,
    });

    const backTexture = this.createBackCanvasTexture();
    this.backMaterial = new THREE.MeshStandardMaterial({
      map: backTexture,
      roughness: 0.65,
      metalness: 0,
    });
  }

  private paintTexture(key: string, tex: THREE.CanvasTexture, draw: (img: HTMLImageElement) => void) {
    this.textureJobs.push(
      tileImage(key).then((img) => {
        if (!img) {
          console.warn(`麻将贴图 ${key} 加载失败，使用绘制的备用图`);
          return;
        }
        draw(img);
        tex.needsUpdate = true;
        this.onTextureReady?.();
      }),
    );
  }

  async preload() {
    for (const card of tileFaces) this.getMaterials(card);
    await Promise.all(this.textureJobs);
    return [this.backMaterial.map!, ...Array.from(this.frontMatCache.values(), (face) => face.map!)];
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

    this.paintTexture('back', tex, (img) => {
      drawBase();
      ctx.drawImage(img, 14, 16, 228, 320);
    });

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

    // 在贴图解码前或加载失败时仍能辨认牌值。
    const suit = key.endsWith('wan') ? '萬' : key.endsWith('tong') ? '筒' : '条';
    ctx.textAlign = 'center';
    ctx.font = 'bold 104px serif';
    ctx.fillStyle = '#183663';
    ctx.fillText('一二三四五六七八九'[Number(key[0]) - 1], 128, 145);
    ctx.fillStyle = suit === '萬' ? '#a32122' : '#176039';
    ctx.fillText(suit, 128, 265);
    this.paintTexture(key, tex, (img) => {
      drawIvoryBase();
      ctx.drawImage(img, 24, 26, 208, 288);
    });
    return tex;
  }

  getMaterials(card: Card | null, dimmed = false): THREE.Material[] {
    const cardPart = card ? `${card.rank}${card.suit}` : 'hidden';
    const cacheKey = `${cardPart}:${dimmed ? 'dim' : 'std'}`;
    const hit = this.materialArrayCache.get(cacheKey);
    if (hit) return hit;

    const side = dimmed ? this.dimmedSideMaterial : this.sideMaterial;
    let front: THREE.Material;

    if (!card) {
      front = dimmed ? this.dimmedSideMaterial : this.blankFrontMaterial;
    } else {
      let baseFront = this.frontMatCache.get(cardPart);
      if (!baseFront) {
        const tex = this.createFaceCanvasTexture(cardPart);
        // 花色仅接受漫反射，避免俯视或转动镜头时高光盖住图案。
        baseFront = new THREE.MeshLambertMaterial({
          map: tex,
          color: 0xffffff,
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
