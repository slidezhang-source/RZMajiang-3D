import * as T from 'three';

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  srgb = true,
  repeat?: [number, number],
) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  return tex;
}

function createStudioEnvMap() {
  const tex = makeCanvasTex(256, 128, (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#fff9ea');
    grad.addColorStop(0.24, '#bfe3d7');
    grad.addColorStop(0.47, '#3f6d61');
    grad.addColorStop(0.55, '#0e241e');
    grad.addColorStop(0.76, '#27594c');
    grad.addColorStop(1, '#84b5a2');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);

    ctx.fillStyle = '#fffdf2';
    ctx.fillRect(18, 10, 38, 24);
    ctx.fillRect(108, 6, 48, 22);
    ctx.fillRect(198, 14, 30, 20);
    ctx.fillStyle = 'rgba(186, 255, 232, 0.58)';
    ctx.fillRect(62, 74, 52, 16);
    ctx.fillRect(158, 78, 42, 14);
  });
  tex.mapping = T.EquirectangularReflectionMapping;
  return tex;
}

function drawCloudScroll(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, rot: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(-46, 10);
  ctx.bezierCurveTo(-30, -24, 6, -24, 16, -2);
  ctx.bezierCurveTo(28, -18, 52, -8, 44, 12);
  ctx.bezierCurveTo(28, 28, -12, 24, -46, 10);
  ctx.closePath();
  ctx.restore();
}

function createCoinPairMaps(jade: boolean) {
  const albedo = makeCanvasTex(512, 512, (ctx) => {
    if (jade) {
      const g = ctx.createRadialGradient(210, 195, 24, 256, 256, 256);
      g.addColorStop(0, '#e6fff5');
      g.addColorStop(0.32, '#7ce8c2');
      g.addColorStop(0.7, '#218b6e');
      g.addColorStop(1, '#0d5443');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);

      // 翡翠内部细丝棉絮纹理
      for (let i = 0; i < 65; i++) {
        ctx.strokeStyle = i % 2 ? 'rgba(235,255,248,0.14)' : 'rgba(10,68,54,0.14)';
        ctx.lineWidth = 2 + (i % 4);
        ctx.beginPath();
        const x = (i * 83) % 512;
        const y = (i * 59) % 512;
        ctx.arc(x, y, 22 + (i % 28), 0, Math.PI * 1.2);
        ctx.stroke();
      }
    } else {
      const g = ctx.createRadialGradient(215, 200, 28, 256, 256, 256);
      g.addColorStop(0, '#f3d796');
      g.addColorStop(0.38, '#c59950');
      g.addColorStop(0.78, '#7c5d2c');
      g.addColorStop(1, '#4c3e25');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);

      // 古铜绿锈包浆肌理
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = i % 3 ? 'rgba(54, 82, 62, 0.16)' : 'rgba(255, 232, 175, 0.1)';
        ctx.beginPath();
        ctx.arc((i * 97) % 512, (i * 61) % 512, 6 + (i % 14), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 凸起外郭金环 & 内方孔框
    ctx.strokeStyle = jade ? '#f4de9c' : '#f4d58d';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.arc(256, 256, 236, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 12;
    ctx.strokeStyle = jade ? '#c8ffe9' : '#8a6833';
    ctx.beginPath();
    ctx.arc(256, 256, 214, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = jade ? '#f0d48a' : '#e6be72';
    ctx.lineWidth = 18;
    ctx.strokeRect(184, 184, 144, 144);

    if (jade) {
      // 玉钱流云金纹
      for (const [cx, cy, rot] of [
        [135, 165, -0.5],
        [375, 345, 2.6],
        [372, 168, 0.6],
        [140, 348, 3.7],
      ]) {
        drawCloudScroll(ctx, cx, cy, 0.85, rot);
        ctx.fillStyle = 'rgba(246, 224, 155, 0.42)';
        ctx.fill();
        ctx.strokeStyle = '#ffeeb6';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    } else {
      // 古铜钱四向篆书铭文
      const chars = ['招', '寶', '進', '財'];
      ctx.fillStyle = '#f5da94';
      ctx.strokeStyle = '#4e391b';
      ctx.lineWidth = 4;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 68px STKaiti, KaiTi, "Songti SC", serif';
      const coords: [number, number][] = [
        [256, 112],
        [256, 404],
        [404, 256],
        [108, 256],
      ];
      coords.forEach(([x, y], i) => {
        ctx.strokeText(chars[i], x, y);
        ctx.fillText(chars[i], x, y);
      });
    }
  });

  const bump = makeCanvasTex(
    512,
    512,
    (ctx) => {
      ctx.fillStyle = '#585858';
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = '#f4f4f4';
      ctx.lineWidth = 28;
      ctx.beginPath();
      ctx.arc(256, 256, 236, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 20;
      ctx.strokeRect(184, 184, 144, 144);
      if (jade) {
        for (const [cx, cy, rot] of [
          [135, 165, -0.5],
          [375, 345, 2.6],
          [372, 168, 0.6],
          [140, 348, 3.7],
        ]) {
          drawCloudScroll(ctx, cx, cy, 0.85, rot);
          ctx.fillStyle = '#dcdcdc';
          ctx.fill();
        }
      } else {
        const chars = ['招', '寶', '進', '財'];
        ctx.fillStyle = '#efefef';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 68px STKaiti, KaiTi, "Songti SC", serif';
        [
          [256, 112],
          [256, 404],
          [404, 256],
          [108, 256],
        ].forEach(([x, y], i) => ctx.fillText(chars[i], x, y));
      }
      // 细微铸造颗粒
      for (let i = 0; i < 600; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
        ctx.fillRect((i * 73) % 512, (i * 137) % 512, 2, 2);
      }
    },
    false,
  );
  return { albedo, bump };
}

function createJadeBiMaps() {
  const albedo = makeCanvasTex(512, 512, (ctx) => {
    const g = ctx.createRadialGradient(210, 190, 30, 256, 256, 260);
    g.addColorStop(0, '#e8fff7');
    g.addColorStop(0.35, '#8af0ca');
    g.addColorStop(0.7, '#27a380');
    g.addColorStop(1, '#10624f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // 玉石内蕴絮状层次
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(220,255,244,0.12)' : 'rgba(12,75,60,0.12)';
      ctx.beginPath();
      ctx.ellipse((i * 89) % 512, (i * 53) % 512, 26, 12, i * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 双圈描金弦纹 + 浮雕金边祥云
    ctx.strokeStyle = 'rgba(250, 229, 158, 0.78)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(256, 256, 228, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(256, 256, 114, 0, Math.PI * 2);
    ctx.stroke();

    for (const [cx, cy, rot] of [
      [155, 165, -0.45],
      [355, 345, 2.7],
      [345, 165, 0.65],
      [165, 348, 3.75],
    ]) {
      drawCloudScroll(ctx, cx, cy, 1.05, rot);
      ctx.fillStyle = 'rgba(225, 255, 240, 0.35)';
      ctx.fill();
      ctx.strokeStyle = '#f8e6ab';
      ctx.lineWidth = 4.5;
      ctx.stroke();
    }
  });

  const bump = makeCanvasTex(
    512,
    512,
    (ctx) => {
      ctx.fillStyle = '#686868';
      ctx.fillRect(0, 0, 512, 512);
      for (const [cx, cy, rot] of [
        [155, 165, -0.45],
        [355, 345, 2.7],
        [345, 165, 0.65],
        [165, 348, 3.75],
      ]) {
        drawCloudScroll(ctx, cx, cy, 1.05, rot);
        ctx.fillStyle = '#ececec';
        ctx.fill();
      }
      ctx.strokeStyle = '#d4d4d4';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(256, 256, 228, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(256, 256, 114, 0, Math.PI * 2);
      ctx.stroke();
    },
    false,
  );
  return { albedo, bump };
}

function createMoonHookMaps(ornate: boolean) {
  const albedo = makeCanvasTex(512, 512, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 512, 512);
    if (ornate) {
      g.addColorStop(0, '#ecfff5');
      g.addColorStop(0.35, '#7de7c0');
      g.addColorStop(0.7, '#1d8a6e');
      g.addColorStop(1, '#9ef7d8');
    } else {
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.35, '#d6eef2');
      g.addColorStop(0.72, '#83b5c0');
      g.addColorStop(1, '#e7f8fa');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // 冰晶云气纹理
    for (let i = 0; i < 60; i++) {
      ctx.strokeStyle = ornate ? 'rgba(235,255,248,0.22)' : 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc((i * 71) % 512, (i * 107) % 512, 18 + (i % 24), 0, Math.PI * 1.1);
      ctx.stroke();
    }
    for (const [cx, cy, rot] of [
      [150, 310, 0.3],
      [175, 175, -0.5],
      [330, 120, 0.2],
    ]) {
      drawCloudScroll(ctx, cx, cy, 0.9, rot);
      ctx.strokeStyle = ornate ? '#fae59e' : '#b4dce4';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  });
  const bump = makeCanvasTex(
    512,
    512,
    (ctx) => {
      ctx.fillStyle = '#747474';
      ctx.fillRect(0, 0, 512, 512);
      for (const [cx, cy, rot] of [
        [150, 310, 0.3],
        [175, 175, -0.5],
        [330, 120, 0.2],
      ]) {
        drawCloudScroll(ctx, cx, cy, 0.9, rot);
        ctx.strokeStyle = '#e8e8e8';
        ctx.lineWidth = 7;
        ctx.stroke();
      }
    },
    false,
  );
  return { albedo, bump };
}

function createBellMaps() {
  // Lathe UV: x=绕铃身一周(0..1), y=Canvas上到下对应铃顶到铃口(top=0, bottom=512)
  const albedo = makeCanvasTex(512, 512, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#beebd1');
    g.addColorStop(0.35, '#89d4ae');
    g.addColorStop(0.78, '#62b992');
    g.addColorStop(1, '#b6edd0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // 温润玻璃釉高光竖纹
    for (let i = 0; i < 6; i++) {
      const x = 40 + i * 86;
      const sg = ctx.createLinearGradient(x - 18, 0, x + 18, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, 'rgba(246,255,250,0.34)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(x - 18, 0, 36, 512);
    }

    // 铃腰三面金色祥云纹饰
    for (const cx of [90, 260, 420]) {
      drawCloudScroll(ctx, cx, 260, 1.15, -0.15);
      ctx.fillStyle = '#f8ebc2';
      ctx.fill();
      ctx.strokeStyle = '#d7ab54';
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    // 铃口波浪描金镶边
    ctx.fillStyle = '#f0cc78';
    ctx.beginPath();
    ctx.moveTo(0, 512);
    for (let x = 0; x <= 512; x += 8) {
      const y = 458 + Math.sin((x / 512) * Math.PI * 10) * 18;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(512, 512);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#fff3c4';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = 0; x <= 512; x += 8) {
      const y = 458 + Math.sin((x / 512) * Math.PI * 10) * 18;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  });

  const bump = makeCanvasTex(
    512,
    512,
    (ctx) => {
      ctx.fillStyle = '#6a6a6a';
      ctx.fillRect(0, 0, 512, 512);
      for (const cx of [90, 260, 420]) {
        drawCloudScroll(ctx, cx, 260, 1.15, -0.15);
        ctx.fillStyle = '#f0f0f0';
        ctx.fill();
      }
      ctx.fillStyle = '#dedede';
      ctx.fillRect(0, 452, 512, 60);
    },
    false,
  );
  return { albedo, bump };
}

function createDragonScaleMaps(jade: boolean) {
  const albedo = makeCanvasTex(
    256,
    256,
    (ctx) => {
      ctx.fillStyle = jade ? '#1c8c6e' : '#a87d34';
      ctx.fillRect(0, 0, 256, 256);
      const cols = 8;
      const rows = 8;
      const cw = 256 / cols;
      const rh = 256 / rows;
      for (let r = -1; r <= rows; r++) {
        for (let c = -1; c <= cols; c++) {
          const x = (c + (r % 2 ? 0.5 : 0)) * cw;
          const y = r * rh;
          const g = ctx.createRadialGradient(x, y + rh * 0.3, 2, x, y + rh * 0.45, cw * 0.68);
          if (jade) {
            g.addColorStop(0, '#d9fff2');
            g.addColorStop(0.5, '#52cfa6');
            g.addColorStop(0.88, '#17755d');
            g.addColorStop(1, '#0c4738');
          } else {
            g.addColorStop(0, '#fff2bc');
            g.addColorStop(0.45, '#e2b557');
            g.addColorStop(0.85, '#926724');
            g.addColorStop(1, '#583c14');
          }
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y + rh * 0.45, cw * 0.56, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = jade ? 'rgba(232,255,244,0.45)' : 'rgba(255,242,190,0.45)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    },
    true,
    [7, 2],
  );

  const bump = makeCanvasTex(
    256,
    256,
    (ctx) => {
      ctx.fillStyle = '#303030';
      ctx.fillRect(0, 0, 256, 256);
      const cols = 8;
      const rows = 8;
      const cw = 256 / cols;
      const rh = 256 / rows;
      for (let r = -1; r <= rows; r++) {
        for (let c = -1; c <= cols; c++) {
          const x = (c + (r % 2 ? 0.5 : 0)) * cw;
          const y = r * rh;
          const g = ctx.createRadialGradient(x, y + rh * 0.35, 1, x, y + rh * 0.45, cw * 0.6);
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.75, '#a8a8a8');
          g.addColorStop(1, '#282828');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y + rh * 0.45, cw * 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    false,
    [7, 2],
  );
  return { albedo, bump };
}

function createPalaceRoofMaps() {
  const albedo = makeCanvasTex(
    512,
    512,
    (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0, '#f7d883');
      g.addColorStop(0.55, '#dfa844');
      g.addColorStop(1, '#b87d25');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);

      // 纵列筒瓦琉璃沟壑
      const ribs = 16;
      const rw = 512 / ribs;
      for (let i = 0; i < ribs; i++) {
        const rg = ctx.createLinearGradient(i * rw, 0, (i + 1) * rw, 0);
        rg.addColorStop(0, '#8d5b17');
        rg.addColorStop(0.35, '#f6d57a');
        rg.addColorStop(0.55, '#fff3b8');
        rg.addColorStop(0.85, '#c98e30');
        rg.addColorStop(1, '#7a4d11');
        ctx.fillStyle = rg;
        ctx.fillRect(i * rw, 0, rw, 512);
      }

      // 水平瓦节叠压纹
      ctx.strokeStyle = 'rgba(92, 54, 12, 0.38)';
      ctx.lineWidth = 3;
      for (let y = 40; y < 480; y += 52) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(512, y);
        ctx.stroke();
      }
      // 檐口圆形瓦当
      for (let i = 0; i < ribs; i++) {
        const cx = (i + 0.5) * rw;
        ctx.fillStyle = '#ffe99d';
        ctx.beginPath();
        ctx.arc(cx, 494, rw * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#9c681c';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    },
    true,
    [2, 1],
  );

  const bump = makeCanvasTex(
    512,
    512,
    (ctx) => {
      ctx.fillStyle = '#505050';
      ctx.fillRect(0, 0, 512, 512);
      const ribs = 16;
      const rw = 512 / ribs;
      for (let i = 0; i < ribs; i++) {
        const rg = ctx.createLinearGradient(i * rw, 0, (i + 1) * rw, 0);
        rg.addColorStop(0, '#222222');
        rg.addColorStop(0.5, '#ffffff');
        rg.addColorStop(1, '#222222');
        ctx.fillStyle = rg;
        ctx.fillRect(i * rw, 0, rw, 512);
      }
    },
    false,
    [2, 1],
  );
  return { albedo, bump };
}

function createPalaceFacadeMaps() {
  const albedo = makeCanvasTex(512, 256, (ctx) => {
    ctx.fillStyle = '#b42b23';
    ctx.fillRect(0, 0, 512, 256);

    // 两侧雕花棂格窗 + 中央朱漆大门与铜钉
    for (const wx of [48, 360]) {
      ctx.fillStyle = '#5b1918';
      ctx.fillRect(wx, 44, 104, 136);
      ctx.strokeStyle = '#f0c874';
      ctx.lineWidth = 4;
      ctx.strokeRect(wx, 44, 104, 136);
      ctx.lineWidth = 2;
      for (let gx = wx + 20; gx < wx + 100; gx += 20) {
        ctx.beginPath();
        ctx.moveTo(gx, 44);
        ctx.lineTo(gx, 180);
        ctx.stroke();
      }
      for (let gy = 70; gy < 176; gy += 24) {
        ctx.beginPath();
        ctx.moveTo(wx, gy);
        ctx.lineTo(wx + 104, gy);
        ctx.stroke();
      }
    }

    // 中门双扇
    ctx.fillStyle = '#8e1f19';
    ctx.fillRect(194, 34, 124, 210);
    ctx.strokeStyle = '#f5d280';
    ctx.lineWidth = 5;
    ctx.strokeRect(194, 34, 124, 210);
    ctx.beginPath();
    ctx.moveTo(256, 34);
    ctx.lineTo(256, 244);
    ctx.stroke();

    // 门钉与铺首铜环
    ctx.fillStyle = '#ffdf88';
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        ctx.beginPath();
        ctx.arc(210 + c * 15, 58 + r * 20, 3.2, 0, Math.PI * 2);
        ctx.arc(272 + c * 15, 58 + r * 20, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = '#ffe59c';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(236, 152, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(276, 152, 9, 0, Math.PI * 2);
    ctx.stroke();
  });

  const bump = makeCanvasTex(
    512,
    256,
    (ctx) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = '#404040';
      ctx.fillRect(48, 44, 104, 136);
      ctx.fillRect(360, 44, 104, 136);
      ctx.strokeStyle = '#e8e8e8';
      ctx.lineWidth = 5;
      ctx.strokeRect(194, 34, 124, 210);
    },
    false,
  );
  return { albedo, bump };
}

function createMountainMaps() {
  // 千里江山图式青绿设色：底部石青 -> 中腰石绿 -> 峰脊赭石描金
  const albedo = makeCanvasTex(512, 512, (ctx) => {
    const g = ctx.createLinearGradient(0, 512, 0, 0);
    g.addColorStop(0, '#143c44');
    g.addColorStop(0.28, '#1e5b5c');
    g.addColorStop(0.6, '#2f8c7a');
    g.addColorStop(0.84, '#60b688');
    g.addColorStop(1, '#d9bf75');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // 皴擦山岩纵向肌理
    for (let i = 0; i < 160; i++) {
      const x = (i * 47) % 512;
      const y = (i * 83) % 512;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(244, 224, 154, 0.22)' : 'rgba(12, 42, 46, 0.25)';
      ctx.lineWidth = 1.5 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (i % 2 ? 12 : -12), y + 48 + (i % 32));
      ctx.stroke();
    }
  });

  const bump = makeCanvasTex(
    512,
    512,
    (ctx) => {
      ctx.fillStyle = '#747474';
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 180; i++) {
        const x = (i * 53) % 512;
        const y = (i * 79) % 512;
        ctx.strokeStyle = i % 2 ? '#b8b8b8' : '#404040';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (i % 2 ? 14 : -14), y + 54);
        ctx.stroke();
      }
    },
    false,
  );
  return { albedo, bump };
}

function createSeaWaveMaps() {
  const albedo = makeCanvasTex(512, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#0e4959');
    g.addColorStop(0.5, '#196f80');
    g.addColorStop(1, '#268c96');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);

    for (let row = 0; row < 7; row++) {
      const yBase = 24 + row * 34;
      ctx.strokeStyle = row % 2 ? 'rgba(182, 248, 240, 0.55)' : 'rgba(255, 228, 158, 0.5)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let x = 0; x <= 512; x += 12) {
        const y = yBase + Math.sin(x * 0.04 + row * 1.3) * 8;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
  return { albedo };
}

function createLotusLeafMaps() {
  const albedo = makeCanvasTex(512, 512, (ctx) => {
    const g = ctx.createRadialGradient(256, 256, 18, 256, 256, 256);
    g.addColorStop(0, '#72ab8e');
    g.addColorStop(0.35, '#3b7d65');
    g.addColorStop(0.88, '#235947');
    g.addColorStop(1, '#8cc29b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(195, 232, 188, 0.52)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(256, 256);
      ctx.quadraticCurveTo(
        256 + Math.cos(a + 0.08) * 140,
        256 + Math.sin(a + 0.08) * 140,
        256 + Math.cos(a) * 245,
        256 + Math.sin(a) * 245,
      );
      ctx.stroke();
    }
  });

  const bump = makeCanvasTex(
    512,
    512,
    (ctx) => {
      ctx.fillStyle = '#686868';
      ctx.fillRect(0, 0, 512, 512);
      ctx.strokeStyle = '#d4d4d4';
      ctx.lineWidth = 4;
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(256, 256);
        ctx.lineTo(256 + Math.cos(a) * 245, 256 + Math.sin(a) * 245);
        ctx.stroke();
      }
    },
    false,
  );
  return { albedo, bump };
}

function createPetalMaps(stops: [number, string][]) {
  const albedo = makeCanvasTex(256, 512, (ctx) => {
    const grad = ctx.createLinearGradient(0, 512, 0, 0);
    for (const [offset, color] of stops) grad.addColorStop(offset, color);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);

    // 细腻纵向花脉与边缘高光描边
    for (let i = -4; i <= 4; i++) {
      ctx.strokeStyle = i === 0 ? 'rgba(255, 252, 242, 0.42)' : 'rgba(255, 252, 242, 0.24)';
      ctx.lineWidth = i === 0 ? 3 : 1.6;
      ctx.beginPath();
      ctx.moveTo(128 + i * 10, 512);
      ctx.quadraticCurveTo(128 + i * 26, 260, 128 + i * 16, 16);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 250, 240, 0.55)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 250, 506);
  });

  const bump = makeCanvasTex(
    256,
    512,
    (ctx) => {
      ctx.fillStyle = '#707070';
      ctx.fillRect(0, 0, 256, 512);
      ctx.strokeStyle = '#c8c8c8';
      ctx.lineWidth = 3;
      for (let i = -4; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(128 + i * 10, 512);
        ctx.quadraticCurveTo(128 + i * 26, 260, 128 + i * 16, 16);
        ctx.stroke();
      }
    },
    false,
  );
  return { albedo, bump };
}

function createSilkCordMaps() {
  const albedo = makeCanvasTex(
    128,
    128,
    (ctx) => {
      ctx.fillStyle = '#ca362a';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = -128; i < 256; i += 16) {
        ctx.strokeStyle = '#f26b4e';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 128, 128);
        ctx.stroke();
        ctx.strokeStyle = '#7d1814';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(i + 8, 0);
        ctx.lineTo(i + 136, 128);
        ctx.stroke();
      }
    },
    true,
    [12, 2],
  );
  const bump = makeCanvasTex(
    128,
    128,
    (ctx) => {
      ctx.fillStyle = '#505050';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = -128; i < 256; i += 16) {
        ctx.strokeStyle = '#e0e0e0';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 128, 128);
        ctx.stroke();
      }
    },
    false,
    [12, 2],
  );
  return { albedo, bump };
}

function createMoonSurfaceTex() {
  return makeCanvasTex(512, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#fff7dc');
    g.addColorStop(0.5, '#ffe192');
    g.addColorStop(1, '#f3be61');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    // 柔润月海云纹肌理
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(204, 146, 62, 0.16)' : 'rgba(255, 250, 224, 0.18)';
      ctx.beginPath();
      ctx.ellipse((i * 79) % 512, 48 + (i * 41) % 160, 38 + (i % 24), 18 + (i % 12), i * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function createLacquerTalismanTex() {
  return makeCanvasTex(128, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 128, 256);
    g.addColorStop(0, '#a62624');
    g.addColorStop(0.5, '#7a191a');
    g.addColorStop(1, '#b8372d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 256);
    ctx.strokeStyle = '#f2cb79';
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 14, 104, 228);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(20, 22, 88, 212);
    ctx.fillStyle = '#fae19c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 54px STKaiti, KaiTi, "Songti SC", serif';
    ctx.fillText('炮', 64, 128);
  });
}

function createMarbleTex() {
  return makeCanvasTex(256, 256, (ctx) => {
    ctx.fillStyle = '#f5ede0';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 32; i++) {
      ctx.strokeStyle = i % 2 ? 'rgba(180, 168, 148, 0.24)' : 'rgba(255, 253, 245, 0.4)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, (i * 19) % 256);
      ctx.bezierCurveTo(80, (i * 37) % 256, 170, (i * 61) % 256, 256, (i * 29) % 256);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(206, 184, 134, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 240, 240);
  });
}

function createChickenBodyTex() {
  return makeCanvasTex(512, 512, (ctx) => {
    // LatheGeometry UV: v=1(top/head/chest) -> v=0(bottom/belly)
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#fff9e0');
    g.addColorStop(0.55, '#ffe39e');
    g.addColorStop(0.85, '#eba84c');
    g.addColorStop(1, '#d38c39');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // 颈胸锯齿绒毛斑纹
    ctx.strokeStyle = '#d3984c';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let x = 0; x <= 512; x += 32) {
      const y = 178 + (x % 64 === 0 ? -12 : 12);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 柔和绒毛笔触
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255, 250, 224, 0.16)' : 'rgba(184, 120, 44, 0.1)';
      ctx.beginPath();
      ctx.ellipse((i * 83) % 512, (i * 59) % 512, 18, 8, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function createChickenTailMaps() {
  const albedo = makeCanvasTex(256, 512, (ctx) => {
    const g = ctx.createLinearGradient(0, 512, 0, 0);
    g.addColorStop(0, '#125a52');
    g.addColorStop(0.45, '#23957f');
    g.addColorStop(0.82, '#7ce0be');
    g.addColorStop(1, '#c8f8df');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 512);

    // 中心羽轴 + 斜向羽丝纹理
    ctx.strokeStyle = 'rgba(202, 245, 212, 0.72)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(128, 505);
    ctx.quadraticCurveTo(118, 250, 128, 18);
    ctx.stroke();

    ctx.lineWidth = 2;
    for (let y = 50; y < 480; y += 22) {
      ctx.strokeStyle = 'rgba(210, 252, 226, 0.34)';
      ctx.beginPath();
      ctx.moveTo(126, y);
      ctx.quadraticCurveTo(75, y - 16, 22, y - 34);
      ctx.moveTo(126, y);
      ctx.quadraticCurveTo(175, y - 16, 234, y - 34);
      ctx.stroke();
    }
  });

  const bump = makeCanvasTex(
    256,
    512,
    (ctx) => {
      ctx.fillStyle = '#686868';
      ctx.fillRect(0, 0, 256, 512);
      ctx.strokeStyle = '#efefef';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(128, 505);
      ctx.quadraticCurveTo(118, 250, 128, 18);
      ctx.stroke();
      ctx.strokeStyle = '#b6b6b6';
      ctx.lineWidth = 2.5;
      for (let y = 50; y < 480; y += 22) {
        ctx.beginPath();
        ctx.moveTo(126, y);
        ctx.lineTo(24, y - 32);
        ctx.moveTo(126, y);
        ctx.lineTo(232, y - 32);
        ctx.stroke();
      }
    },
    false,
  );
  return { albedo, bump };
}

function createChickenWingTex() {
  return makeCanvasTex(256, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 256, 0, 0);
    g.addColorStop(0, '#c68a3e');
    g.addColorStop(0.5, '#f2ca77');
    g.addColorStop(1, '#fff0be');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(155, 102, 34, 0.45)';
    ctx.lineWidth = 3;
    for (let y = 60; y <= 190; y += 42) {
      ctx.beginPath();
      ctx.moveTo(30, y);
      ctx.quadraticCurveTo(128, y + 24, 226, y - 10);
      ctx.stroke();
    }
  });
}

function createSoftGlowTex() {
  return makeCanvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, 'rgba(255, 255, 255, 1)');
    g.addColorStop(0.26, 'rgba(255, 250, 230, 0.72)');
    g.addColorStop(0.6, 'rgba(255, 238, 195, 0.22)');
    g.addColorStop(1, 'rgba(255, 238, 195, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}

function createStarSparkTex() {
  return makeCanvasTex(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 42);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    g.addColorStop(0.3, 'rgba(255, 245, 200, 0.45)');
    g.addColorStop(1, 'rgba(255, 245, 200, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(64, 8);
    ctx.lineTo(72, 56);
    ctx.lineTo(120, 64);
    ctx.lineTo(72, 72);
    ctx.lineTo(64, 120);
    ctx.lineTo(56, 72);
    ctx.lineTo(8, 64);
    ctx.lineTo(56, 56);
    ctx.closePath();
    ctx.fill();
  });
}

function createSealSuTex() {
  return makeCanvasTex(256, 256, (ctx) => {
    ctx.fillStyle = '#a82320';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,210,190,0.06)' : 'rgba(40,5,5,0.08)';
      ctx.fillRect((i * 79) % 256, (i * 113) % 256, 3, 3);
    }
    ctx.strokeStyle = '#f8e6ba';
    ctx.lineWidth = 10;
    ctx.strokeRect(16, 16, 224, 224);
    ctx.fillStyle = '#fff5dc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 148px STKaiti, KaiTi, "Songti SC", serif';
    ctx.fillText('素', 128, 134);
  });
}

export class Hu3DMaterials {
  readonly envMap = createStudioEnvMap();
  readonly glowTex = createSoftGlowTex();
  readonly starTex = createStarSparkTex();
  readonly sealSuTex = createSealSuTex();

  readonly jade: T.MeshPhysicalMaterial;
  readonly jadeBi: T.MeshPhysicalMaterial;
  readonly jadeBell: T.MeshPhysicalMaterial;
  readonly jadeHook: T.MeshPhysicalMaterial;
  readonly jadeCoin: T.MeshPhysicalMaterial;
  readonly jadeDragon: T.MeshPhysicalMaterial;
  readonly jadeFacet: T.MeshPhysicalMaterial;
  readonly whiteJade: T.MeshPhysicalMaterial;
  readonly gold: T.MeshStandardMaterial;
  readonly goldDragon: T.MeshStandardMaterial;
  readonly paleGold: T.MeshStandardMaterial;
  readonly bronzeCoin: T.MeshStandardMaterial;
  readonly earthCopper: T.MeshStandardMaterial;
  readonly lacquerRed: T.MeshStandardMaterial;
  readonly silkCord: T.MeshStandardMaterial;
  readonly palaceWall: T.MeshStandardMaterial;
  readonly palaceRoof: T.MeshStandardMaterial;
  readonly whiteMarble: T.MeshStandardMaterial;
  readonly pearlPink: T.MeshPhysicalMaterial;
  readonly pearlJade: T.MeshPhysicalMaterial;
  readonly leafGreen: T.MeshStandardMaterial;
  readonly mountainGreen: T.MeshStandardMaterial;
  readonly mountainDark: T.MeshStandardMaterial;
  readonly seaSurface: T.MeshStandardMaterial;
  readonly moonSurface: T.MeshStandardMaterial;
  readonly talisman: T.MeshStandardMaterial;
  readonly petalPink: T.MeshStandardMaterial;
  readonly petalJade: T.MeshStandardMaterial;
  readonly petalViolet: T.MeshStandardMaterial;
  readonly petalEmber: T.MeshStandardMaterial;
  readonly petalGold: T.MeshStandardMaterial;
  readonly petalIvory: T.MeshStandardMaterial;
  readonly sealSu: T.MeshStandardMaterial;
  readonly chickenBody: T.MeshStandardMaterial;
  readonly chickenWing: T.MeshStandardMaterial;
  readonly chickenTail: T.MeshPhysicalMaterial;
  readonly chickenComb: T.MeshPhysicalMaterial;
  readonly chickenBeak: T.MeshStandardMaterial;

  private readonly textures: T.Texture[] = [];
  private readonly materials: T.Material[] = [];

  constructor() {
    const bronzeMaps = createCoinPairMaps(false);
    const jadeCoinMaps = createCoinPairMaps(true);
    const biMaps = createJadeBiMaps();
    const whiteHookMaps = createMoonHookMaps(false);
    const jadeHookMaps = createMoonHookMaps(true);
    const bellMaps = createBellMaps();
    const goldDragonMaps = createDragonScaleMaps(false);
    const jadeDragonMaps = createDragonScaleMaps(true);
    const roofMaps = createPalaceRoofMaps();
    const facadeMaps = createPalaceFacadeMaps();
    const mtnMaps = createMountainMaps();
    const seaMaps = createSeaWaveMaps();
    const leafMaps = createLotusLeafMaps();
    const cordMaps = createSilkCordMaps();
    const moonTex = createMoonSurfaceTex();
    const talismanTex = createLacquerTalismanTex();
    const marbleTex = createMarbleTex();
    const chickenBodyTex = createChickenBodyTex();
    const chickenWingTex = createChickenWingTex();
    const chickenTailMaps = createChickenTailMaps();

    const pinkMaps = createPetalMaps([
      [0, '#92365d'],
      [0.34, '#de6596'],
      [0.72, '#f9b7cc'],
      [1, '#fff6f8'],
    ]);
    const jadePetalMaps = createPetalMaps([
      [0, '#0e6d57'],
      [0.42, '#5ad2ab'],
      [0.78, '#b9fce4'],
      [1, '#f4fffb'],
    ]);
    const violetMaps = createPetalMaps([
      [0, '#685385'],
      [0.52, '#bfa2dc'],
      [1, '#fbf2ff'],
    ]);
    const emberMaps = createPetalMaps([
      [0, '#85292f'],
      [0.48, '#e26a47'],
      [0.84, '#f8c16d'],
      [1, '#fff3be'],
    ]);
    const goldPetalMaps = createPetalMaps([
      [0, '#9c6e26'],
      [0.5, '#e2b254'],
      [1, '#fff6c7'],
    ]);
    const ivoryMaps = createPetalMaps([
      [0, '#78a090'],
      [0.5, '#dfe2c8'],
      [1, '#fffef4'],
    ]);

    this.textures.push(
      this.envMap,
      this.glowTex,
      this.starTex,
      this.sealSuTex,
      bronzeMaps.albedo,
      bronzeMaps.bump,
      jadeCoinMaps.albedo,
      jadeCoinMaps.bump,
      biMaps.albedo,
      biMaps.bump,
      whiteHookMaps.albedo,
      whiteHookMaps.bump,
      jadeHookMaps.albedo,
      jadeHookMaps.bump,
      bellMaps.albedo,
      bellMaps.bump,
      goldDragonMaps.albedo,
      goldDragonMaps.bump,
      jadeDragonMaps.albedo,
      jadeDragonMaps.bump,
      roofMaps.albedo,
      roofMaps.bump,
      facadeMaps.albedo,
      facadeMaps.bump,
      mtnMaps.albedo,
      mtnMaps.bump,
      seaMaps.albedo,
      leafMaps.albedo,
      leafMaps.bump,
      cordMaps.albedo,
      cordMaps.bump,
      moonTex,
      talismanTex,
      marbleTex,
      pinkMaps.albedo,
      pinkMaps.bump,
      jadePetalMaps.albedo,
      jadePetalMaps.bump,
      violetMaps.albedo,
      violetMaps.bump,
      emberMaps.albedo,
      emberMaps.bump,
      goldPetalMaps.albedo,
      goldPetalMaps.bump,
      ivoryMaps.albedo,
      ivoryMaps.bump,
      chickenBodyTex,
      chickenWingTex,
      chickenTailMaps.albedo,
      chickenTailMaps.bump,
    );

    this.jade = new T.MeshPhysicalMaterial({
      map: biMaps.albedo,
      bumpMap: biMaps.bump,
      bumpScale: 0.015,
      emissive: 0x0d4232,
      emissiveIntensity: 0.42,
      roughness: 0.17,
      metalness: 0.05,
      clearcoat: 0.92,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.93,
      envMap: this.envMap,
      envMapIntensity: 1.4,
    });

    this.jadeBi = new T.MeshPhysicalMaterial({
      map: biMaps.albedo,
      bumpMap: biMaps.bump,
      bumpScale: 0.024,
      emissive: 0x0e4736,
      emissiveIntensity: 0.44,
      roughness: 0.16,
      metalness: 0.06,
      clearcoat: 0.95,
      clearcoatRoughness: 0.1,
      transparent: true,
      opacity: 0.94,
      envMap: this.envMap,
      envMapIntensity: 1.45,
    });

    this.jadeBell = new T.MeshPhysicalMaterial({
      map: bellMaps.albedo,
      bumpMap: bellMaps.bump,
      bumpScale: 0.022,
      emissive: 0x0c4030,
      emissiveIntensity: 0.36,
      roughness: 0.15,
      metalness: 0.08,
      clearcoat: 0.96,
      clearcoatRoughness: 0.1,
      transparent: true,
      opacity: 0.95,
      side: T.DoubleSide,
      envMap: this.envMap,
      envMapIntensity: 1.5,
    });

    this.jadeHook = new T.MeshPhysicalMaterial({
      map: jadeHookMaps.albedo,
      bumpMap: jadeHookMaps.bump,
      bumpScale: 0.02,
      emissive: 0x0c4435,
      emissiveIntensity: 0.42,
      roughness: 0.16,
      metalness: 0.06,
      clearcoat: 0.95,
      transparent: true,
      opacity: 0.94,
      envMap: this.envMap,
      envMapIntensity: 1.45,
    });

    this.jadeCoin = new T.MeshPhysicalMaterial({
      map: jadeCoinMaps.albedo,
      bumpMap: jadeCoinMaps.bump,
      bumpScale: 0.024,
      emissive: 0x0c4032,
      emissiveIntensity: 0.4,
      roughness: 0.16,
      metalness: 0.08,
      clearcoat: 0.95,
      transparent: true,
      opacity: 0.94,
      envMap: this.envMap,
      envMapIntensity: 1.45,
    });

    this.jadeDragon = new T.MeshPhysicalMaterial({
      map: jadeDragonMaps.albedo,
      bumpMap: jadeDragonMaps.bump,
      bumpScale: 0.032,
      emissive: 0x0c4636,
      emissiveIntensity: 0.42,
      roughness: 0.18,
      metalness: 0.1,
      clearcoat: 0.92,
      transparent: true,
      opacity: 0.95,
      envMap: this.envMap,
      envMapIntensity: 1.5,
    });

    this.jadeFacet = new T.MeshPhysicalMaterial({
      map: jadeDragonMaps.albedo,
      bumpMap: jadeDragonMaps.bump,
      bumpScale: 0.018,
      emissive: 0x0c4435,
      emissiveIntensity: 0.46,
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 0.95,
      flatShading: true,
      transparent: true,
      opacity: 0.94,
      envMap: this.envMap,
      envMapIntensity: 1.55,
    });

    this.whiteJade = new T.MeshPhysicalMaterial({
      map: whiteHookMaps.albedo,
      bumpMap: whiteHookMaps.bump,
      bumpScale: 0.018,
      emissive: 0x1e3f4b,
      emissiveIntensity: 0.36,
      roughness: 0.15,
      metalness: 0.05,
      clearcoat: 0.96,
      transparent: true,
      opacity: 0.95,
      envMap: this.envMap,
      envMapIntensity: 1.45,
    });

    this.gold = new T.MeshStandardMaterial({
      color: 0xf0c975,
      emissive: 0x3b2606,
      emissiveIntensity: 0.4,
      metalness: 0.88,
      roughness: 0.24,
      envMap: this.envMap,
      envMapIntensity: 1.45,
    });

    this.goldDragon = new T.MeshStandardMaterial({
      map: goldDragonMaps.albedo,
      bumpMap: goldDragonMaps.bump,
      bumpScale: 0.036,
      emissive: 0x3b2606,
      emissiveIntensity: 0.35,
      metalness: 0.86,
      roughness: 0.25,
      envMap: this.envMap,
      envMapIntensity: 1.5,
    });

    this.paleGold = new T.MeshStandardMaterial({
      color: 0xfaebb8,
      emissive: 0x453513,
      emissiveIntensity: 0.42,
      metalness: 0.84,
      roughness: 0.22,
      envMap: this.envMap,
      envMapIntensity: 1.4,
    });

    this.bronzeCoin = new T.MeshStandardMaterial({
      map: bronzeMaps.albedo,
      bumpMap: bronzeMaps.bump,
      bumpScale: 0.028,
      emissive: 0x221606,
      emissiveIntensity: 0.28,
      metalness: 0.8,
      roughness: 0.32,
      envMap: this.envMap,
      envMapIntensity: 1.35,
    });

    this.earthCopper = new T.MeshStandardMaterial({
      map: goldDragonMaps.albedo,
      bumpMap: goldDragonMaps.bump,
      bumpScale: 0.02,
      color: 0xd0a256,
      emissive: 0x2b1d07,
      emissiveIntensity: 0.34,
      metalness: 0.78,
      roughness: 0.3,
      flatShading: true,
      envMap: this.envMap,
      envMapIntensity: 1.4,
    });

    this.lacquerRed = new T.MeshStandardMaterial({
      color: 0xc9352b,
      emissive: 0x380807,
      emissiveIntensity: 0.32,
      metalness: 0.08,
      roughness: 0.28,
      envMap: this.envMap,
      envMapIntensity: 0.9,
    });

    this.silkCord = new T.MeshStandardMaterial({
      map: cordMaps.albedo,
      bumpMap: cordMaps.bump,
      bumpScale: 0.02,
      emissive: 0x2d0706,
      emissiveIntensity: 0.28,
      metalness: 0.05,
      roughness: 0.44,
      envMap: this.envMap,
      envMapIntensity: 0.75,
    });

    this.palaceWall = new T.MeshStandardMaterial({
      map: facadeMaps.albedo,
      bumpMap: facadeMaps.bump,
      bumpScale: 0.018,
      emissive: 0x280605,
      emissiveIntensity: 0.26,
      roughness: 0.42,
      metalness: 0.08,
    });

    this.palaceRoof = new T.MeshStandardMaterial({
      map: roofMaps.albedo,
      bumpMap: roofMaps.bump,
      bumpScale: 0.03,
      emissive: 0x362205,
      emissiveIntensity: 0.32,
      metalness: 0.72,
      roughness: 0.26,
      side: T.DoubleSide,
      envMap: this.envMap,
      envMapIntensity: 1.4,
    });

    this.whiteMarble = new T.MeshStandardMaterial({
      map: marbleTex,
      emissive: 0x262219,
      emissiveIntensity: 0.22,
      roughness: 0.38,
      metalness: 0.06,
    });

    this.pearlPink = new T.MeshPhysicalMaterial({
      map: moonTex,
      color: 0xffe4e6,
      emissive: 0x8f4e5c,
      emissiveIntensity: 0.5,
      roughness: 0.14,
      metalness: 0.1,
      clearcoat: 1.0,
      envMap: this.envMap,
      envMapIntensity: 1.5,
    });

    this.pearlJade = new T.MeshPhysicalMaterial({
      map: moonTex,
      color: 0xd9fff1,
      emissive: 0x288f71,
      emissiveIntensity: 0.52,
      roughness: 0.14,
      metalness: 0.08,
      clearcoat: 1.0,
      envMap: this.envMap,
      envMapIntensity: 1.55,
    });

    this.leafGreen = new T.MeshStandardMaterial({
      map: leafMaps.albedo,
      bumpMap: leafMaps.bump,
      bumpScale: 0.018,
      emissive: 0x0b261d,
      emissiveIntensity: 0.26,
      roughness: 0.44,
      metalness: 0.05,
      side: T.DoubleSide,
    });

    this.mountainGreen = new T.MeshStandardMaterial({
      map: mtnMaps.albedo,
      bumpMap: mtnMaps.bump,
      bumpScale: 0.028,
      emissive: 0x092424,
      emissiveIntensity: 0.26,
      roughness: 0.52,
      metalness: 0.08,
    });

    this.mountainDark = new T.MeshStandardMaterial({
      map: mtnMaps.albedo,
      bumpMap: mtnMaps.bump,
      bumpScale: 0.03,
      color: 0x7cb8b0,
      emissive: 0x071a1a,
      emissiveIntensity: 0.24,
      roughness: 0.56,
      metalness: 0.06,
    });

    this.seaSurface = new T.MeshStandardMaterial({
      map: seaMaps.albedo,
      emissive: 0x0d3640,
      emissiveIntensity: 0.42,
      roughness: 0.22,
      metalness: 0.45,
      transparent: true,
      opacity: 0.92,
      envMap: this.envMap,
      envMapIntensity: 1.3,
    });

    this.moonSurface = new T.MeshStandardMaterial({
      map: moonTex,
      emissive: 0xffc660,
      emissiveMap: moonTex,
      emissiveIntensity: 0.48,
      roughness: 0.34,
      metalness: 0.06,
    });

    this.talisman = new T.MeshStandardMaterial({
      map: talismanTex,
      emissive: 0x3b120c,
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.15,
    });

    const petalMat = (maps: { albedo: T.Texture; bump: T.Texture }, emissive: number) =>
      new T.MeshStandardMaterial({
        map: maps.albedo,
        bumpMap: maps.bump,
        bumpScale: 0.014,
        emissive,
        emissiveMap: maps.albedo,
        emissiveIntensity: 0.36,
        roughness: 0.34,
        metalness: 0.04,
        side: T.DoubleSide,
      });

    this.petalPink = petalMat(pinkMaps, 0xffc6d6);
    this.petalJade = petalMat(jadePetalMaps, 0x9ef7d6);
    this.petalViolet = petalMat(violetMaps, 0xd8c0f0);
    this.petalEmber = petalMat(emberMaps, 0xffaa70);
    this.petalGold = petalMat(goldPetalMaps, 0xffe49c);
    this.petalIvory = petalMat(ivoryMaps, 0xf2f4dd);

    this.sealSu = new T.MeshStandardMaterial({
      map: this.sealSuTex,
      roughness: 0.35,
      metalness: 0.12,
    });

    this.chickenBody = new T.MeshStandardMaterial({
      map: chickenBodyTex,
      emissive: 0x3b280b,
      emissiveIntensity: 0.24,
      roughness: 0.44,
      metalness: 0.04,
      envMap: this.envMap,
      envMapIntensity: 0.75,
    });

    this.chickenWing = new T.MeshStandardMaterial({
      map: chickenWingTex,
      emissive: 0x382208,
      emissiveIntensity: 0.22,
      roughness: 0.42,
      metalness: 0.05,
      side: T.DoubleSide,
      envMap: this.envMap,
      envMapIntensity: 0.8,
    });

    this.chickenTail = new T.MeshPhysicalMaterial({
      map: chickenTailMaps.albedo,
      bumpMap: chickenTailMaps.bump,
      bumpScale: 0.016,
      emissive: 0x0a342c,
      emissiveIntensity: 0.26,
      roughness: 0.28,
      metalness: 0.08,
      clearcoat: 0.68,
      clearcoatRoughness: 0.2,
      side: T.DoubleSide,
      envMap: this.envMap,
      envMapIntensity: 1.25,
    });

    this.chickenComb = new T.MeshPhysicalMaterial({
      color: 0xda5247,
      emissive: 0x3e0b08,
      emissiveIntensity: 0.28,
      roughness: 0.28,
      metalness: 0.06,
      clearcoat: 0.65,
      envMap: this.envMap,
      envMapIntensity: 1.0,
    });

    this.chickenBeak = new T.MeshStandardMaterial({
      color: 0xf1b84b,
      emissive: 0x331e05,
      emissiveIntensity: 0.22,
      roughness: 0.36,
      metalness: 0.1,
      envMap: this.envMap,
      envMapIntensity: 0.9,
    });

    this.materials.push(
      this.jade,
      this.jadeBi,
      this.jadeBell,
      this.jadeHook,
      this.jadeCoin,
      this.jadeDragon,
      this.jadeFacet,
      this.whiteJade,
      this.gold,
      this.goldDragon,
      this.paleGold,
      this.bronzeCoin,
      this.earthCopper,
      this.lacquerRed,
      this.silkCord,
      this.palaceWall,
      this.palaceRoof,
      this.whiteMarble,
      this.pearlPink,
      this.pearlJade,
      this.leafGreen,
      this.mountainGreen,
      this.mountainDark,
      this.seaSurface,
      this.moonSurface,
      this.talisman,
      this.petalPink,
      this.petalJade,
      this.petalViolet,
      this.petalEmber,
      this.petalGold,
      this.petalIvory,
      this.sealSu,
      this.chickenBody,
      this.chickenWing,
      this.chickenTail,
      this.chickenComb,
      this.chickenBeak,
    );
  }

  dispose() {
    this.textures.forEach((t) => t.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
