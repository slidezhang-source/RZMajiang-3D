// 在 580 × 360 的逻辑画布中绘制。每次加载只生成所选主题的静态底画。
import type { LoadingTheme } from './theme';

type Ctx = CanvasRenderingContext2D;
type Paint = string | CanvasGradient;

const pi = Math.PI,
  tau = 2 * pi;
function random(seed: number) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function arc(
  c: Ctx,
  x: number,
  y: number,
  r: number,
  stroke: Paint,
  w: number = 1,
  start: number = 0,
  end: number = tau,
) {
  c.beginPath();
  c.arc(x, y, r, start, end);
  c.strokeStyle = stroke;
  c.lineWidth = w;
  c.stroke();
}
function dot(c: Ctx, x: number, y: number, r: number, color: Paint) {
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fillStyle = color;
  c.fill();
}
function path(c: Ctx, d: string, color: Paint, w: number = 1) {
  c.strokeStyle = color;
  c.lineWidth = w;
  c.stroke(new Path2D(d));
}
function glow(c: Ctx, x: number, y: number, rx: number, ry: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(1, 'transparent');
  dot(c, 0, 0, 1, g);
  c.restore();
}
function grain(c: Ctx, x: number, y: number, r: number, color: Paint) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x - r, y);
  c.quadraticCurveTo(x, y, x, y - r * 1.4);
  c.quadraticCurveTo(x, y, x + r, y);
  c.quadraticCurveTo(x, y, x, y + r * 1.4);
  c.quadraticCurveTo(x, y, x - r, y);
  c.fill();
}

function ridge(c: Ctx, points: [number, number][], color: string, seed: number) {
  const rand = random(seed);
  const profile: [number, number][] = [];
  function split(x: number, y: number, xx: number, yy: number, rough: number) {
    if (xx - x < 1) {
      profile.push([x, y]);
      return;
    }
    const mid = (x + xx) / 2,
      height = (y + yy) / 2 + (rand() - 0.5) * rough;
    split(x, y, mid, height, rough * 0.64);
    split(mid, height, xx, yy, rough * 0.64);
  }
  points.slice(1).forEach(([x, y], i) => split(...points[i], x, y, 15));
  const tone = c.createLinearGradient(0, Math.min(...points.map((p) => p[1])), 0, 282);
  tone.addColorStop(0, color + 'c2');
  tone.addColorStop(0.64, color + '62');
  tone.addColorStop(1, color + '00');
  c.fillStyle = tone;
  c.beginPath();
  c.moveTo(points[0][0], 282);
  for (const [x, y] of profile) c.lineTo(x, y);
  c.lineTo(points[points.length - 1][0], 282);
  c.fill();
  for (const [x, y] of profile) {
    const depth = 282 - y;
    for (let j = 0; j < 10; j++) {
      const t = rand() ** 2;
      c.fillStyle = rand() < 0.65 ? color + '38' : '#fff7dc30';
      c.fillRect(x - t * 15, y + t * depth, 0.85, rand() * 4);
    }
    if (rand() < 0.09) dot(c, x, y, rand() * 2.3, color + '8c');
  }
}

function pine(c: Ctx, x: number, y: number, scale: number, flip: number = 1) {
  const rand = random(143);
  c.save();
  c.translate(x, y);
  c.scale(scale * flip, scale);
  const ink = '#234d42';
  path(c, 'M0 0 Q-7 -12 1 -23 T-2 -50', ink, 2.3);
  for (let i = 0; i < 8; i++) {
    const side = i % 2 ? 1 : -1;
    const xx = side * (17 - i * 2.1),
      yy = -18 - i * 5;
    path(c, 'M0 ' + (yy + 6) + ' Q' + xx + ' ' + (yy + 5) + ' ' + xx + ' ' + yy, ink, 1.4);
    for (let n = 0; n < 60; n++) {
      let a = rand() * pi;
      dot(c, xx + Math.cos(a) * rand() * 12, yy - Math.sin(a) * rand() * 5, rand() * 1.8, ink + 'ba');
    }
  }
  c.restore();
}
function landscape(c: Ctx) {
  arc(c, 290, 177, 127, '#b893509c', 1.15, 0.8, 5.85);
  arc(c, 290, 177, 132, '#b8935096', 0.55, 3.39, 4.2);
  arc(c, 290, 177, 132, '#b8935096', 0.55, 4.88, 5.97);
  dot(c, 381, 99, 22, '#be5135');
  c.save();
  c.beginPath();
  c.rect(0, 0, 580, 284);
  c.clip();
  ridge(
    c,
    [
      [28, 251],
      [65, 219],
      [85, 222],
      [119, 152],
      [127, 143],
      [137, 154],
      [155, 131],
      [165, 132],
      [185, 166],
      [226, 172],
      [262, 202],
      [286, 232],
      [337, 206],
      [400, 181],
      [434, 127],
      [447, 118],
      [462, 144],
      [482, 165],
      [500, 161],
      [557, 247],
    ],
    '#839987',
    242,
  );
  ridge(
    c,
    [
      [33, 261],
      [76, 238],
      [97, 212],
      [109, 218],
      [123, 184],
      [135, 169],
      [156, 215],
      [184, 194],
      [227, 235],
      [308, 278],
      [382, 211],
      [402, 183],
      [424, 201],
      [466, 157],
      [475, 162],
      [494, 209],
      [525, 245],
      [553, 271],
    ],
    '#54786b',
    159,
  );
  ridge(
    c,
    [
      [52, 274],
      [79, 256],
      [103, 251],
      [128, 221],
      [143, 223],
      [163, 242],
      [189, 235],
      [201, 248],
      [259, 259],
      [337, 267],
      [395, 241],
      [418, 246],
      [462, 217],
      [478, 220],
      [492, 240],
      [540, 269],
    ],
    '#234d43',
    23,
  );
  pine(c, 125, 233, 0.73);
  pine(c, 112, 241, 0.46);
  pine(c, 465, 225, 0.48, -1);
  pine(c, 476, 230, 0.67, -1);
  c.restore();
  c.save();
  c.globalCompositeOperation = 'destination-in';
  const mist = c.createLinearGradient(0, 226, 0, 282);
  mist.addColorStop(0, '#000');
  mist.addColorStop(0.58, '#0009');
  mist.addColorStop(1, '#0000');
  c.fillStyle = mist;
  c.fillRect(0, 0, 580, 360);
  c.restore();
  const rand = random(234);
  for (let i = 0; i < 67; i++) {
    const y = 266 + rand() * 42,
      f = (y - 266) / 42;
    const x = 290 + (rand() - 0.5) * (418 - 140 * f);
    c.fillStyle = i % 5 ? '#2f594525' : '#ac874581';
    c.fillRect(x, y, rand() * 30 + 4, rand() + 0.4);
  }
  // A horizontal wash fades the ridgelines into the frosted background.
  c.save();
  c.globalCompositeOperation = 'destination-in';
  const wash = c.createLinearGradient(25, 0, 555, 0);
  for (const [k, a] of [
    [0, 0],
    [0.16, 1],
    [0.84, 1],
    [1, 0],
  ])
    wash.addColorStop(k, 'rgba(0,0,0,' + a + ')');
  c.fillStyle = wash;
  c.fillRect(0, 0, 580, 360);
  c.restore();
}
function dial(c: Ctx) {
  c.save();
  c.translate(290, 177);
  glow(c, 0, 0, 185, 175, '#60c6a32e');
  const metal = c.createLinearGradient(-121, -132, 125, 118);
  ['#916a32', '#f7e7af', '#a57a3c', '#ffe8a1', '#ae7e39'].forEach((v, i) => metal.addColorStop(i / 4, v));
  dot(c, 0, 0, 143, '#03242251');
  arc(c, 0, 0, 146, '#edcc8159', 1);
  arc(c, 0, 0, 140, metal, 1.2);
  arc(c, 0, 0, 129, '#ffe0a161', 0.7);
  arc(c, 0, 0, 103, metal, 0.8);
  arc(c, 0, 0, 99, '#ffedaf6e', 0.55);
  for (let i = 0; i < 120; i++) {
    c.rotate(tau / 120);
    c.fillStyle = metal;
    c.fillRect(-0.48, 132, 1, i % 5 === 4 ? 5 : 2);
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '600 16px "Songti SC",serif';
  for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(0, -116);
    c.rotate((-i * pi) / 2);
    c.fillStyle = '#f8d99b';
    c.fillText('東南西北'[i], 0, 1);
    c.restore();
    for (let k = 0; k < 2; k++) {
      c.save();
      c.scale(k ? -1 : 1, 1);
      path(c, 'M15 -115 Q40 -112 61 -98 M20 -111 Q39 -108 54 -99', metal, 0.75);
      dot(c, 16, -115, 1.9, '#e5c386');
      c.restore();
    }
    c.save();
    c.rotate(pi / 4);
    path(
      c,
      'M-16 -115H-10L0 -123L10 -115H16M-12 -115L0 -108L12 -115M-5 -115L0 -119L5 -115L0 -111Z',
      metal,
      1,
    );
    c.restore();
    c.rotate(pi / 2);
  }
  c.restore();
}

function clouds(c: Ctx, t: number) {
  c.save();
  c.lineCap = 'round';
  for (const [x, y, s] of [
    [55, 171, 0.7],
    [393, 198, 0.95],
    [111, 259, 0.52],
  ]) {
    c.save();
    c.translate(x + Math.sin(t * 0.76 + y) * 9, y);
    c.scale(s, s);
    path(
      c,
      'M0 0H32C24 -11 45 -17 49 -9C52 -33 86 -28 84 -12C95 -17 103 -6 98 0H143M18 6H118M39 12H75M47 0H81C91 -1 85 -14 79 -8',
      '#fff9decd',
      2.5,
    );
    path(
      c,
      'M0 0H32C24 -11 45 -17 49 -9C52 -33 86 -28 84 -12C95 -17 103 -6 98 0H143M18 6H118M39 12H75M47 0H81C91 -1 85 -14 79 -8',
      '#b58b48c7',
      1.05,
    );
    c.restore();
  }
  for (let i = 0; i < 3; i++) {
    c.save();
    c.translate(153 + Math.sin(t * 0.41) * 10 + i * 19, 103 - i * 7 + (i === 1 ? -9 : 0));
    const h = 4 + Math.sin(t * 3.6 + i) * 2;
    c.scale(1 - i * 0.15, 1 - i * 0.15);
    c.fillStyle = '#254b3e';
    c.fill(new Path2D('M-10 0Q-4 -2 0 3Q4 -' + h + ' 12 -' + h + 'Q5 -2 0 6Q-5 1 -10 0'));
    c.restore();
  }
  c.restore();
}
export function artwork(base: Ctx, top: Ctx, mode: LoadingTheme) {
  const rand = random(42);
  const motes = Array.from({ length: 62 }, () => [rand(), rand(), rand(), rand()]);
  const plate = document.createElement('canvas');
  plate.width = 1160;
  plate.height = 720;
  const bg = plate.getContext('2d')!;
  for (const c of [base, top, bg]) c.setTransform(2, 0, 0, 2, 0, 0);
  const light = mode === 'tiles';
  if (light) landscape(bg);
  else dial(bg);
  return (t: number, p: number) => {
    base.clearRect(0, 0, 580, 360);
    base.drawImage(plate, 0, 0, 580, 360);
    top.clearRect(0, 0, 580, 360);
    if (light) {
      clouds(base, t);
      glow(base, 290, 275, 154, 16, '#3f3e2350');
      glow(base, 290, 270, 75, 8, '#4135174a');
      const a = t * 0.88 - 1.5;
      grain(base, 290 + 127 * Math.cos(a), 177 + 127 * Math.sin(a), 5, '#b2893f');
    } else {
      const a = tau * p - pi / 2;
      arc(base, 290, 177, 146, '#ffe09a', 2, -pi / 2, a);
      const x = 290 + 146 * Math.cos(a),
        y = 177 + 146 * Math.sin(a);
      glow(base, x, y, 23, 23, '#ffca56a0');
      grain(base, x, y, 6.4, '#fff2c6');
      glow(base, 290, 245, 108, 21, '#001613b0');
      for (let i = 0; i < 2; i++) {
        const sign = i ? 1 : -1;
        base.save();
        base.translate(290, 177);
        base.scale(sign, sign);
        path(
          base,
          'M114 50Q166 67 192 40C220 9 190 -7 175 10C162 24 182 36 188 23M162 50Q204 44 212 4M198 32H237M173 54H225',
          '#e7c8838a',
          0.8,
        );
        base.restore();
      }
    }
    for (const [a, b, z, s] of motes) {
      const f = (b + t * (0.035 + 0.05 * z)) % 1;
      const x = 75 + 430 * a + 6 * Math.sin(t + b * 47),
        y = 304 - 262 * f;
      top.globalAlpha = (0.58 + 0.4 * Math.cos(2 * t + s * 46)) * Math.sin(pi * f) ** 2;
      if (Math.abs(x - 290) < (light ? 118 : 90) && y > 85 && y < 245) continue;
      if (z > 0.85) grain(top, x, y, 2 + z * 2, light ? '#b28134' : '#ffe3a3');
      else dot(top, x, y, z * 1.6 + 0.45, light ? '#a4762d' : '#ffe3a3');
    }
    top.globalAlpha = 1;
  };
}
