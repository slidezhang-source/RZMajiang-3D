import * as T from 'three';
import { Carving, finish, group, smooth, type Palette } from './carving';

const { sin, cos, PI } = Math;

// 花轮以双钱为圆心。内圈的金丝先收束，结成的一拍再向外荡开。
function flowerWheel(root: T.Group, full: boolean) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    defines: { FULL: Number(full) },
    uniforms: { time: { value: 0 }, fade: { value: 0 }, bloom: { value: 0 } },
    vertexShader: `
      varying vec2 xy;
      void main(){
        xy=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 xy;
      uniform float time,fade,bloom;
      float line(float d,float w){
        float aa=max(.004,fwidth(d));
        return 1.-smoothstep(w-aa*.5,w+aa*.6,abs(d));
      }
      void main(){
        float open=smoothstep(.02,.34,time);
        float flash=sin(3.14159*bloom);
        vec2 p=xy/(.55+.45*open+.04*flash);
        float r=length(p), a=atan(p.y,p.x);
        float rays=.52+.23*sin(31.*a+time*6.)+.14*sin(53.*a-time*8.)+.11*cos(97.*a);
        float halo=exp(-.29*r*r)+.38*exp(-3.*abs(r-2.2));
        float twirl=time*.63+1.27*(1.-open);
        vec3 gold=vec3(1.,.54,.16);
        #if FULL
          float wash=.5+.5*sin(a*2.+.55*r-time*2.);
          vec3 hue=mix(vec3(.01,.46,.62),vec3(.95,.042,.116),wash);
          float cloud=sin(p.x*1.3+time*2.+sin(p.y+p.x*.4))*cos(p.y*1.3-time);
          vec3 c=vec3(.007,.003,.024)+hue*(.066+.05*cloud+.07*rays)*exp(-.07*r);
          float mist=sin(p.x*.61+time*2.)+.56*sin(p.x*1.1+p.y*.7+time);
          float veil=abs(abs(p.y+.46*mist)-3.63-.42*cloud);
          c+=hue*.062*exp(-1.7*veil);
          c+=hue*halo*(.65+rays);
          float alpha=1.;
          c*=.43+.57*smoothstep(.91,2.52,r);
          // 两重反向转动的纺轮，交点上点金珠。
          float arc=cos(12.*(a+twirl));
          float loop=length(vec2(r-2.44,.8*sin(6.*(a+twirl))));
          float lace=line(loop-.72,.014)+.42*line(loop-.63,.009);
          float outer=length(vec2(r-3.47,1.27*sin(8.*(a-twirl*.42))));
          lace+=line(outer-.37,.014)+line(outer,.063);
          lace+=line(r-3.24,.016)+line(r-3.33,.009)+line(r-2.94,.018);
          lace+=line(r-2.46-.42*arc,.009);
          c+=gold*lace*(.57+.28*sin(3.*a+time*8.))*(1.-smoothstep(2.84,3.76,-p.y));
          c+=gold*.19*exp(-7.*abs(r-3.24));
        #else
          vec3 c=vec3(.072,.002,.026)+vec3(.86,.063,.11)*halo*(.24+.51*rays);
          float alpha=1.-smoothstep(1.85,3.5,r);
          float petal=length(vec2(r-1.73,1.18*sin(2.5*(a-1.57+time*.47))));
          c+=gold*(line(petal-.94,.025)+.53*line(petal-.83,.012)+line(r-2.48,.014));
        #endif
        float wave=r-.72-bloom*4.3;
        c+=gold*(flash*(1.45*exp(-abs(wave)*6.)+.74*halo)+.15*halo);
        #if !FULL
          // 聚光柱渐隐至上方，柱内细光随丝带收紧而变亮。
          float h=xy.y;
          float u=xy.x/max(.3,2.86-.38*h);
          float shaft=(1.-smoothstep(.63,1.,abs(u)))*smoothstep(-1.3,.65,h)*(1.-smoothstep(2.2,5.9,h));
          shaft*=.26+.053*cos(u*33.+time*3.)+.026*sin(u*66.-time*5.);
          c=mix(vec3(1.,.61,.21),c,alpha)+gold*shaft*.38;
          alpha+=shaft*(1.-alpha);
        #endif
        gl_FragColor=vec4(c,alpha*fade);
        #include <colorspace_fragment>
      }`,
  });
  const plane = full ? new T.PlaneGeometry(96, 96) : new T.PlaneGeometry(8, 10).translate(0, 1, 0);
  const wheel = new T.Mesh(plane, mat);
  wheel.position.set(0, full ? 0.48 : 0, full ? -1.8 : -0.65);
  wheel.renderOrder = 4;
  root.add(wheel);
  return (t: number, fade: number) => {
    mat.uniforms.time.value = t;
    mat.uniforms.fade.value = fade;
    mat.uniforms.bloom.value = full ? smooth(t, 0.31, 0.57) : smooth(t, 0.56, 0.8);
  };
}

// 将花瓣弯成浅弧，所有花瓣共用一个实例批次。由进度直接求姿态，支持预览倒拖。
function fallingPetals(root: T.Group, full: boolean) {
  const geo = new T.PlaneGeometry(1, 1, 6, 7);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * 2, y = pos.getY(i) + 0.5;
    const width = Math.sqrt(y * (1.12 - y));
    pos.setXYZ(
      i,
      x * width * 0.74,
      y - 0.5 - y ** 6 * 0.17 * (1 - Math.abs(x)),
      0.18 * x * x * width + 0.22 * y * y,
    );
  }
  geo.computeVertexNormals();
  const mat = finish(0xff6481, 0xffb2bf, 0xfff7e0, 1, 'c=mix(c,vec3(1.,.94,.8),.58*vUv.y);');
  const petals = new T.InstancedMesh(geo, mat, full ? 104 : 46);
  petals.frustumCulled = false;
  root.add(petals);
  const pose = new T.Object3D();
  return (t: number, fade: number) => {
    const burst = full ? smooth(t, 0.32, 0.67) : smooth(t, 0.58, 0.86);
    for (let i = 0; i < petals.count; i++) {
      const a = i * 2.39996 + t * (1.25 + i % 4);
      const u = (i * 0.4317 + t * (0.75 + (i % 5) * 0.11)) % 1;
      const fly = i % 3 === 0;
      const r = fly ? burst * (1.8 + (i % 13) * (full ? 0.58 : 0.13))
        : (full ? 2.5 : 1.67) + (i % 19) * (full ? 0.35 : 0.074);
      const fall = full ? 4.9 : 2.88;
      pose.position.set(
        r * cos(a),
        fly ? r * sin(a) - 1.3 * burst ** 3 : fall * (1 - 2 * u),
        0.44 + 1.03 * sin(7 * i + t * 6),
      );
      pose.rotation.set(a + i, 12 * t + 3 * i, a + 3 * sin(i + t * 4));
      const size = (full ? 0.12 : 0.134) + 0.019 * (i % 8);
      const life = fly ? sin(PI * burst * 0.86) : Math.min(1, u * 9, (1 - u) * 9);
      pose.scale.setScalar(size * fade * life);
      pose.updateMatrix();
      petals.setMatrixAt(i, pose.matrix);
    }
    petals.instanceMatrix.needsUpdate = true;
  };
}

export function pairMagic(root: T.Group, full: boolean) {
  const wheel = flowerWheel(root, full);
  const petals = fallingPetals(root, full);
  const silk = full ? wovenSilk(root) : undefined;
  return (t: number, fade: number) => {
    wheel(t, fade);
    petals(t, fade);
    silk?.(t, fade);
  };
}

// 金铃的悬点跟随丝带，铃体绕悬点滞后摆动。
export function luckyBell(parent: T.Group, p: Palette) {
  const bell = group(parent);
  const c = new Carving();
  c.ring(p.gold, 0.094, 0.032, 0, -0.09);
  c.oval(p.gold, [0, -0.4, 0], [0.275, 0.265, 0.26]);
  c.add(p.ivory, new T.TorusGeometry(0.27, 0.029, 8, 32).rotateX(PI / 2).translate(0, -0.38, 0));
  c.oval(p.ink, [0, -0.497, 0.237], [0.057, 0.057, 0.014]);
  c.line(p.ink, [
    [0, -0.49, 0.237, 0.018],
    [0, -0.61, 0.15, 0.022],
    [0, -0.664, 0, 0.017],
  ]);
  c.oval(p.ruby, [0, -0.7, 0], [0.073, 0.094, 0.07]);
  c.mount(bell);
  return bell;
}

export function flowerPin(parent: T.Group, p: Palette, y: number, z: number) {
  const pin = group(parent, 0, y, z);
  const c = new Carving();
  for (let i = 0; i < 5; i++) {
    const a = i * PI * 0.4;
    const x = sin(a) * 0.248, dy = cos(a) * 0.248;
    c.oval(p.gold, [x, dy, 0], [0.15, 0.206, 0.062], -a);
    c.oval(p.pearl, [x, dy, 0.049], [0.126, 0.18, 0.074], -a);
  }
  c.ring(p.gold, 0.15, 0.039, 0, 0, 0.13);
  c.oval(p.ruby, [0, 0, 0.13], [0.14, 0.14, 0.102]);
  c.oval(p.ivory, [-0.044, 0.053, 0.226], [0.035, 0.028, 0.009]);
  c.mount(pin);
  return pin;
}

// 两股绫从相反方向穿过纺轮，布幅随翻面收窄。金边和游丝沿同一条曲线运动。
function wovenSilk(root: T.Group) {
  const time = { value: 0 };
  const opacity = { value: 0 };
  const cloth = new T.PlaneGeometry(2, 2, 256, 8);
  for (const side of [-1, 1]) {
    for (const fine of [false, true]) {
      const material = new T.ShaderMaterial({
        transparent: true,
        side: T.DoubleSide,
        depthWrite: false,
        uniforms: {
          time, opacity, side: { value: side }, fine: { value: Number(fine) },
          dye: { value: new T.Color(side > 0 ? 0xfa1249 : 0x03d5de) },
        },
        vertexShader: `
          uniform float time,side,fine;
          varying float x,v,light;
          void main(){
            x=position.x*22.;
            v=position.y;
            float phase=x*.88+time*7.+fine*1.2;
            float bend=sin(x*.64+time*3.2+fine*.8);
            float y=1.64*bend+.71*sin(phase)-.11*x;
            float twist=phase+1.3*sin(x*.77+time*4.);
            float width=(.11+.36*smoothstep(1.,5.,abs(x)))*(1.-.83*fine);
            float z=-1.03+.34*cos(phase)+v*width*sin(twist);
            light=.48+.43*cos(twist)+.12*v;
            vec3 point=vec3(x*side,side*(y+v*width*cos(twist))+.28,z);
            gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
          }`,
        fragmentShader: `
          uniform float time,fine,opacity;
          uniform vec3 dye;
          varying float x,v,light;
          void main(){
            float d=abs(v);
            float front=1.-smoothstep(time*54.-12.,time*54.-9.,x);
            front*=smoothstep(-1.,2.,x+(1.-time)*80.);
            float glint=pow(max(0.,cos(1.42*x-time*18.)),10.);
            float gold=1.-smoothstep(.028,.085+min(.16,fwidth(v)),abs(d-.78));
            vec3 c=dye*(.38+.77*light)+vec3(.45,.27,.14)*glint;
            c=mix(c,vec3(1.,.69,.25)+glint,gold*.92+.04*fine);
            c+=vec3(.33,.19,.14)*pow(max(light,0.),6.)+.012*sin(v*28.);
            gl_FragColor=vec4(c,opacity*front*(1.-.42*d*d)*(1.-.23*fine));
            #include <colorspace_fragment>
          }`,
      });
      material.forceSinglePass = true;
      const strip = new T.Mesh(cloth, material);
      strip.frustumCulled = false;
      strip.renderOrder = 6 + side;
      root.add(strip);
    }
  }
  return (t: number, fade: number) => {
    time.value = t;
    opacity.value = fade;
  };
}
