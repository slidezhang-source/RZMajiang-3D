import * as THREE from 'three';

/**
 * 构建精细三维弧面叶片几何体（纵向自然微拱、中脉微折、叶尖微翘，绝非死板平面片）
 */
export function createCurvedLeafGeometry(): THREE.BufferGeometry {
  const segU = 8;
  const segV = 4;
  const length = 0.44;
  const halfWidth = 0.106;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU; // 0 = 叶柄端, 1 = 叶尖端
    // 柳叶/竹叶流线轮廓包络
    const profile = Math.sin(Math.pow(u, 0.72) * Math.PI) * (1 - 0.22 * u);
    const archY = Math.sin(u * Math.PI) * 0.036 - Math.pow(Math.max(0, u - 0.72), 2) * 0.12;
    const x = (u - 0.46) * length;

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV; // 0 .. 1
      const side = (v - 0.5) * 2; // -1 .. +1
      const z = side * halfWidth * Math.max(0.08, profile);
      // 中脉微折出立体叶脊
      const foldY = Math.abs(side) * 0.015 * profile;
      positions.push(x, archY + foldY, z);
      uvs.push(u, v);
    }
  }

  const rowStride = segV + 1;
  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * rowStride + iv;
      const b = a + 1;
      const c = (iu + 1) * rowStride + iv;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** 绘制 512×256 高精度秋叶/竹叶纹理（含叶柄、主叶脉、羽状侧叶脉与斑驳秋色渐变） */
export function createBotanicalLeafTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 256);

  // 1. 叶片外形路径（左端细短叶柄 -> 饱满叶腹 -> 修长叶尖）
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(16, 128);
  ctx.lineTo(44, 126);
  ctx.bezierCurveTo(132, 34, 316, 38, 496, 128);
  ctx.bezierCurveTo(316, 218, 132, 222, 44, 130);
  ctx.lineTo(16, 128);
  ctx.closePath();
  ctx.clip();

  // 叶片斑驳金秋底色渐变（白底偏暖金黄，方便与实例色彩相乘呈现枯金、赭红、苍竹青多色落叶）
  const bodyGrad = ctx.createLinearGradient(36, 56, 488, 198);
  bodyGrad.addColorStop(0, '#c8b878');
  bodyGrad.addColorStop(0.38, '#f0cf7b');
  bodyGrad.addColorStop(0.74, '#e2a856');
  bodyGrad.addColorStop(1, '#b56e33');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, 0, 512, 256);

  // 叶缘自然风干暗褐色微晕
  const rimGrad = ctx.createRadialGradient(246, 128, 36, 256, 128, 228);
  rimGrad.addColorStop(0, 'rgba(255, 248, 220, 0.22)');
  rimGrad.addColorStop(0.7, 'rgba(180, 120, 48, 0.05)');
  rimGrad.addColorStop(1, 'rgba(92, 52, 18, 0.48)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, 0, 512, 256);

  // 中央主叶脉
  ctx.strokeStyle = 'rgba(255, 244, 198, 0.78)';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(18, 128);
  ctx.quadraticCurveTo(256, 125, 490, 128);
  ctx.stroke();

  // 10 对细腻羽状侧脉
  ctx.strokeStyle = 'rgba(255, 240, 186, 0.44)';
  ctx.lineWidth = 1.9;
  for (let i = 1; i <= 10; i++) {
    const t = i / 11;
    const x0 = 54 + t * 392;
    const span = Math.sin(Math.pow(t, 0.75) * Math.PI) * 74;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x0, 128);
      ctx.quadraticCurveTo(x0 + 24, 128 + dir * span * 0.56, x0 + 52, 128 + dir * span * 0.92);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 叶柄深褐勾勒
  ctx.strokeStyle = '#6e4720';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(14, 128);
  ctx.lineTo(48, 128);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
