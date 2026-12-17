import * as T from 'three';
import type { Card } from '@engine/types/card';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import { Carving, finish, group, smooth, tau, type Palette } from './carving';
import { lightPlane, winningCharm } from './magicStage';
import { luckyBell } from './pairMagic';

const { PI, sin, cos } = Math;

// 镜湖以地平线为轴，水下复用同一轮月与山影。月光触水后，扰动倒影。
const bambooNight = `
  vec2 p=xy;
  float depth=-.79-p.y;
  float rise=smoothstep(0.,.41,time);
  float impact=smoothstep(.34,.58,time);
  float ripple=length(vec2(p.x,depth*3.1));
  float crest=ripple-impact*6.7;
  float water=step(0.,depth);
  float wave=mist(vec2(p.x*3.,p.y*56.+time*5.))-.5;
  if(depth>0.){
    p.y+=2.*depth;
    p.y+=wave*.39+.12*sin(crest*10.-time*6.)*exp(-abs(crest)*.7);
    p.x+=wave*.53;
  }
  vec2 q=p-vec2(0.,.59+1.29*rise);
  float r=length(q);
  float disk=r-(1.88+.32*rise);
  float sky=exp(-abs(p.y+.79)*.57);
  vec3 c=mix(vec3(.004,.009,.059),vec3(.038,.54,.74),sky);
  c+=vec3(.17,.38,.57)*exp(-abs(disk)*1.42);
  float craters=cloud(q*2.1)+.28*cloud(q*7.2);
  vec3 silver=mix(vec3(.21,.5,.75),vec3(.94,.99,.95),smoothstep(.24,.94,craters));
  c=mix(c,silver+.14*exp(-abs(disk)*7.),1.-smoothstep(-.012,.012,disk));
  float haze=cloud(vec2(.48*p.x+time*.73,p.y*2.4));
  c+=vec3(.12,.24,.27)*smoothstep(.47,.73,haze)*exp(-abs(p.y-.8)*.6);
  for(int i=0;i<3;i++){
    float k=float(i);
    float h=mist(vec2(p.x*.68+7.*k,3.1))+.41*mist(vec2(p.x*2.3,11.2*k));
    h*=.43+1.7*smoothstep(1.1,6.,abs(p.x));
    float ridge=-.74+h*(1.1-.34*k);
    c=mix(c,vec3(.006,.084,.16)*(1.-k*.36)+vec3(.02,.17,.18)*sky/(k+1.),
      1.-smoothstep(ridge-.018,ridge+.018,p.y));
  }
  c=mix(c,c*vec3(.23,.49,.72),water);
  if(depth>0.){
    float shimmer=pow(max(.0,.5+wave),5.);
    c+=vec3(.36,.91,1.)*shimmer*exp(-abs(p.x)*.55);
    c+=vec3(.38,.92,1.)*exp(-abs(crest)*3.)*sin(impact*3.14159);
    c+=vec3(.05,.33,.46)*exp(-.5*depth)*pow(.5+.5*sin(14.*ripple+wave*4.-time*19.),12.);
  }
  float cascade=.78*sin(smoothstep(.24,.73,time)*3.14159);
  c+=vec3(.25,.85,1.)*cascade*exp(-abs(p.x)*4.)*(1.+2.*exp(-abs(depth)*2.));
  c*=1.-.89*smoothstep(2.3,4.36,-xy.y);
`;

// 星河绕两侧的暗星弯折，近景金丝在中心收拢为捕梦网。
const wovenNight = `
  vec2 p=xy;
  float r=length(p);
  float a=atan(p.y,p.x);
  float l=length(p-vec2(-5.6,1.6)), h=length(p-vec2(5.6,-.6));
  float hole=min(l,h);
  float bend=1.25*sin(p.x*.52+time*2.)+.17*p.x;
  vec2 flow=vec2(.31*p.x-time*.55, p.y-bend+1.63/(.54+hole));
  float m=cloud(flow+cloud(flow*1.9));
  float smoke=cloud(p*.73+vec2(time,-time));
  float river=exp(-abs(flow.y+1.6*m-1.1)*.93);
  vec3 c=mix(vec3(.008,.002,.045),vec3(.11,.033,.29),smoke);
  vec3 hue=mix(vec3(.13,.46,1.),vec3(1.,.14,.54),.5+.5*sin(a*2.+r*.73-time*2.));
  c+=hue*river*(.18+1.36*m*m)+vec3(.35,.13,.59)*exp(-.18*r*r);
  c+=vec3(.59,.28,.42)*river*smoothstep(.57,.79,m);
  float arc=abs(flow.y+.66*sin(flow.x*2.+time*5.)-.36);
  c+=hue*.36*exp(-arc*9.);
  float size=.49+.21*sin(time*5.);
  c*=smoothstep(size-.06,size+.52,hole);
  c+=vec3(.94,.42,.71)*exp(-abs(hole-size)*17.);
  c+=hue*.49*exp(-abs(r-(1.+time*7.))*3.);
  c*=1.-.66*smoothstep(2.,4.5,-p.y);
`;

export function realmSky(root: T.Group, dream: boolean) {
  return lightPlane(
    root,
    96,
    -2.8,
    `
    ${dream ? wovenNight : bambooNight}
    vec2 cell=xy*4.9;
    float seed=hash(floor(cell));
    vec2 v=fract(cell)-.5;
    v+=.64*(vec2(hash(floor(cell)+.3),hash(floor(cell)+.7))-.5);
    float glow=pow(seed,14.)*(.54+.46*sin(seed*1200.+time*10.));
    c+=vec3(.88,.85,1.)*glow*exp(-length(v)*11.)*${dream ? '1.' : 'smoothstep(-.2,1.5,xy.y)'};
    float alpha=1.;
  `,
  );
}

// 前后两层竹枝分别摇曳，越靠近镜头叶片越深、位移越大。
function grove(root: T.Group) {
  const layers = [0, 1].map((layer) => {
    const node = group(root, 0, 0, layer ? 0.32 : -1.96);
    const c = new Carving();
    const stem = finish(0x010e19, layer ? 0x053444 : 0x0d5966, 0x59aec2, 0.36);
    const ink = finish(0x020a22, layer ? 0x07565c : 0x128684, 0x77ded1, 0.35);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const x = side * (3.3 + i * 1.34 + layer * 0.64);
        const lean = side * (0.17 * sin(i * 26 + layer * 9) - 0.076);
        const base = -1.45 - layer * 2.5 - i * 0.36;
        const width = (layer ? 0.14 : 0.076) * (1 + 0.31 * cos(i * 7));
        c.add(
          stem,
          new T.CylinderGeometry(width * 0.56, width * 1.23, 36, 8)
            .rotateZ(-lean)
            .translate(x, base, 0),
        );
        for (let j = -3; j < 8; j++) {
          const y = base + 1.65 * j + 0.51 * sin(i + side);
          const sx = x + Math.tan(lean) * (y - base);
          const sign = j % 2 ? side : -side;
          c.add(
            stem,
            new T.CylinderGeometry(width * 1.12, width, 0.064, 8)
              .rotateZ(-lean)
              .translate(sx, y, 0),
          );
          if (y < -0.9 || y > 6 || (i === 0 && y < 1.5 && sign !== side)) continue;
          const len = sign * (1.11 + 0.44 * cos(j * 28 + i));
          c.line(stem, [
            [sx, y, 0, 0.028],
            [sx + 0.54 * len, y + 0.51, 0, 0.021],
            [sx + len, y + 0.71, 0, 0.001],
          ]);
          for (let k = 0; k < 7; k++) {
            const bx = sx + len * (0.42 + k * 0.095),
              by = y + 0.4 + k * 0.056;
            const dx = sign * (0.27 + 0.29 * sin(i + k * 9));
            const dy = 0.55 * sin(k * 4.2 + i + side);
            c.line(
              ink,
              [
                [bx, by, 0, 0],
                [bx + dx * 0.62, by + dy * 0.6, 0.03, 0.063],
                [bx + dx, by + dy - 0.13, 0.01, 0],
              ],
              0.22,
            );
          }
        }
      }
    }
    c.mount(node);
    return node;
  });
  return (t: number) =>
    layers.forEach((node, i) => {
      node.position.x = (0.05 + i * 0.12) * sin(t * 5 + i);
      node.rotation.z = 0.026 * sin(t * 4 + i);
      const drift = 1.17 - 0.18 * smooth(t, 0, 0.63) + i * 0.04 * t;
      // 竹林从画面两侧进入，避免整片竹林收成屏幕中央的一束。
      node.scale.set(drift + 4 * (1 - smooth(t, 0, 0.23)) + 4 * smooth(t, 0.84, 1), drift, 1);
    });
}

export function moonLake(root: T.Group, p: Palette, tiles: RoundedTileFactory) {
  const sway = grove(root);
  const pool = group(root, 0, -1.43);
  const strike = lightPlane(
    pool,
    12,
    0.2,
    `
    float z=length(xy*vec2(1.,4.));
    float u=smoothstep(.32,.73,time);
    float ring=abs(z-.46-u*4.8);
    vec3 c=vec3(.47,.98,1.);
    float alpha=(exp(-ring*6.)+.46*exp(-abs(ring-.45)*13.))*sin(u*3.14);
  `,
    true,
  );
  const charms = [-1, 1].map((side) => ({ side, ...winningCharm(pool, p, tiles) }));
  // 七对流星依次坠入镜湖，后发的光束向两岸展开。
  const template = new T.Group();
  const tail = lightPlane(
    template,
    new T.PlaneGeometry(1.8, 5.4).translate(0, 1.8, 0),
    0,
    `
      float trail=exp(-abs(xy.x)*12.)*smoothstep(-.13,.01,xy.y)*(1.-smoothstep(.0,4.4,xy.y));
      float star=exp(-length(xy)*6.)+exp(-abs(xy.x*xy.y)*153.)*exp(-length(xy)*2.);
      vec3 c=vec3(.26,.91,1.);
      float alpha=star+trail;
    `,
    true,
  );
  tail(0, 1);
  template.add(new T.Mesh(new T.OctahedronGeometry(0.113).scale(0.57, 1.55, 0.57), p.pearl));
  const rays = Array.from({ length: 14 }, () => {
    const star = template.clone();
    pool.add(star);
    return star;
  });
  return {
    update(t: number, card: Card) {
      sway(t);
      strike(t, 1 - smooth(t, 0.69, 0.74));
      rays.forEach((star, i) => {
        const n = i >> 1,
          side = i % 2 ? 1 : -1;
        const u = smooth(t, 0.17 + n * 0.041, 0.46 + n * 0.041);
        const x = side * (0.56 + n * 0.74);
        star.visible = u > 0 && u < 1;
        star.position.set(x * (0.38 + 0.62 * u), 4.6 * (1 - u), 0.2);
        star.rotation.z = Math.atan2(x * 0.62, 4.6);
        star.scale.setScalar(sin(PI * u));
      });
      const land = smooth(t, 0.41, 0.59);
      for (const { side, tile, show } of charms) {
        show(card);
        tile.scale.setScalar(1.27 * land * (1 - smooth(t, 0.84, 0.96)));
        tile.position.set(side * (0.34 + 1.13 * (1 - land)), 0.19 + 0.09 * sin(11 * t), 0.63);
        tile.rotation.set(-0.11, side * (1 - land) * PI, -side * 0.16);
      }
    },
  };
}

// 网线逐层从外圈向中心绷紧，和牌悬在网眼里。铃与羽毛绕各自的挂点摆动。
export function dreamWeaver(root: T.Group, p: Palette, tiles: RoundedTileFactory) {
  const hoop = group(root, 0, 0.47);
  const opal = finish(0x361654, 0xd082ff, 0xfff4fc);
  const c = new Carving();
  c.ring(p.gold, 2.04, 0.044);
  c.ring(p.pearl, 2.15, 0.018);
  c.ring(opal, 1.98, 0.048);
  c.ring(p.gold, 0.73, 0.019, 0, 0, 0.19);
  for (let i = 0; i < 12; i++) {
    const a = (i * tau) / 12;
    const x = cos(a),
      y = sin(a);
    c.oval(p.gold, [2.04 * x, 2.04 * y, 0.05], [0.18, 0.094, 0.07], a);
    c.oval(opal, [2.04 * x, 2.04 * y, 0.106], [0.11, 0.069, 0.05], a);
  }
  c.mount(hoop);
  const net = Array.from({ length: 3 }, (_, layer) => {
    const ring = group(hoop, 0, 0, 0.06 * layer);
    const r = 1.99 - layer * 0.42;
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12;
      const points: [number, number, number, number][] = [];
      for (let j = -4; j <= 4; j++) {
        const u = j / 4,
          theta = a + (u * PI) / 6;
        const d = r - 0.42 * (1 - u * u);
        points.push([d * cos(theta), d * sin(theta), 0.056 * sin(u * PI), 0.014]);
      }
      c.line(layer === 1 ? p.gold : p.pearl, points);
      c.oval(
        layer === 1 ? p.pearl : p.gold,
        [(r - 0.42) * cos(a), (r - 0.42) * sin(a), 0.04],
        [0.046, 0.046, 0.046],
      );
    }
    c.mount(ring);
    return ring;
  });
  const charms = [-1, 0, 1].map((side) => {
    const pivot = group(hoop, side * 1.76, side ? -1.02 : -2.04);
    const length = side ? 1.08 : 0.28;
    c.line(p.gold, [
      [0, 0, 0, 0.019],
      [0, -length, 0, 0.019],
    ]);
    c.oval(p.pearl, [0, -length * 0.62, 0], [0.085, 0.12, 0.085]);
    c.mount(pivot);
    const bell = luckyBell(pivot, p);
    bell.position.y = -length;
    bell.scale.setScalar(side ? 0.78 : 0.61);
    if (side) {
      const feather = group(pivot, 0, -length - 0.52);
      feather.scale.set(1.34, 1.15, 1);
      c.line(
        opal,
        [
          [0, 0, 0, 0],
          [0.09, -0.43, 0, 0.162],
          [-0.08, -0.94, 0, 0],
        ],
        0.32,
      );
      c.line(p.pearl, [
        [0, 0, 0.045, 0.012],
        [0.09, -0.43, 0.06, 0.017],
        [-0.08, -0.94, 0.01, 0],
      ]);
      for (let i = 0; i < 6; i++) {
        const y = -0.26 - i * 0.085;
        c.line(p.ivory, [
          [0.083, y, 0.061, 0.009],
          [-0.065, y - 0.14, 0.045, 0],
        ]);
      }
      c.mount(feather);
    }
    return { pivot, side };
  });
  const strands = [-1, 1].map((side) => {
    const wing = group(hoop, side * 1.75, 1, -0.15);
    for (let i = 0; i < 3; i++) {
      const points: [number, number, number, number][] = [];
      for (let j = 0; j <= 28; j++) {
        const u = j / 28;
        const x = u * 12,
          y = (1.2 + 0.24 * i) * sin(x * 0.68 + i * 0.48) * Math.min(1, x) + 0.29 * x;
        points.push([side * x, y, 0.45 * sin(x), i === 0 ? 0.028 : 0.014]);
        if (j % 2 === 1)
          c.oval(i === 0 ? p.gold : opal, [side * x, y, 0.45 * sin(x)], [0.054, 0.054, 0.054]);
      }
      c.line(i === 0 ? p.gold : p.pearl, points);
    }
    c.mount(wing);
    return { wing, side };
  });
  const charm = winningCharm(hoop, p, tiles);
  const pulse = lightPlane(
    hoop,
    10,
    -0.3,
    `
    float r=length(xy);
    float d=abs(r-2.09);
    float a=atan(xy.y,xy.x)+time;
    vec3 c=vec3(.83,.47,1.);
    float alpha=.62*exp(-d*6.)+.56*exp(-r*r)+.46*exp(-abs(r-2.5+.19*cos(12.*a))*27.);
  `,
    true,
  );
  return {
    update(t: number, card: Card) {
      const open = smooth(t, 0.04, 0.37);
      const lock = smooth(t, 0.32, 0.56);
      hoop.rotation.set(
        0.06 * sin(t * 9),
        0.83 * (1 - open) + 0.13 * sin(t * 7),
        0.06 * cos(t * 9),
      );
      hoop.position.y = 0.47 + 0.09 * cos(t * 9);
      net.forEach((ring, i) => {
        const draw = smooth(t, 0.08 + i * 0.08, 0.32 + i * 0.08);
        ring.scale.setScalar(draw);
        ring.rotation.z = (i === 1 ? -1 : 1) * ((1 - draw) * 1.6 + 0.1 * sin(8 * t));
      });
      charms.forEach(({ pivot, side }) => {
        pivot.rotation.z = 0.16 * sin(13 * t + side) + side * (0.47 * (1 - open) + 0.23);
        pivot.scale.setScalar(smooth(t, 0.16, 0.43));
      });
      strands.forEach(({ wing, side }) => {
        wing.scale.x = open;
        wing.rotation.z = side * (0.17 * sin(t * 7) - 0.38);
      });
      pulse(t, open);
      charm.show(card);
      charm.tile.position.z = 0.41;
      charm.tile.scale.setScalar(1.39 * lock);
      charm.tile.rotation.y = (1 - lock) * PI + 0.17 * cos(t * 10);
    },
  };
}
