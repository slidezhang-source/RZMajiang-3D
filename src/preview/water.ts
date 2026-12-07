import * as T from 'three';
import type { Action } from './ink';

export function makeWater() {
  const group = new T.Group();
  const uniforms = { phase: { value: 0 }, kind: { value: 0 }, power: { value: 0 } };
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    vertexShader: `
      uniform float phase,kind,power;
      varying vec3 world;
      varying vec2 coord;
      void main(){
        float a=uv.x*6.283185, v=uv.y;
        float noise=sin(a*11.+phase*9.)*.015+cos(a*23.-v*5.)*.008;
        vec3 p;
        if(kind<.5){
          float r=(.18+v*.92)*(.55+phase*.85);
          p=vec3(cos(a)*r,.018+(.5+.5*sin(v*27.-phase*12.+noise*14.))*.047*power,sin(a)*r);
        }else if(kind<1.5){
          float r=.84+v*.24+noise+sin(v*11.+a*5.)*.022;
          float crown=pow(.5+.5*cos(a*13.+sin(a*4.)),6.);
          p=vec3(r*cos(a),.012+v*power*(.31+.36*crown+noise*3.)*(1.-.52*sin(a)),r*.69*sin(a));
        }else{
          a=2.85+uv.x*4.05;
          float r=.99+noise+sin(v*13.+a*4.-phase*9.)*.026+v*.14;
          p=vec3(r*cos(a),.04+power*(uv.x*.92+v*.43*sin(uv.x*3.14)+noise),r*.66*sin(a));
        }
        coord=uv;
        world=(modelMatrix*vec4(p,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      uniform float power,phase,kind;
      varying vec3 world;
      varying vec2 coord;
      void main(){
        if(kind>1.5 && coord.x>min(1.,phase*2.8)) discard;
        vec3 n=normalize(cross(dFdx(world),dFdy(world)));
        vec3 view=normalize(cameraPosition-world);
        vec3 ray=reflect(-view,n);
        float fres=pow(1.-abs(dot(n,view)),2.);
        float strip=pow(max(0.,1.-abs(ray.y+.32*ray.x-.48)),24.);
        float shine=pow(max(0.,dot(ray,normalize(vec3(.42,.74,-.5)))),42.);
        float rim=smoothstep(.975,1.,coord.y);
        float light=strip*.85+shine*2.+fres*.55+rim*.52;
        vec3 tint=mix(vec3(.008,.19,.28),vec3(.62,.94,1.),min(1.,light));
        gl_FragColor=vec4(tint+shine,power*min(1.,.25+light));
        #include <colorspace_fragment>
      }`,
  });
  const geometry = new T.PlaneGeometry(1, 1, 256, 72);
  const sheets = [new T.Mesh(geometry, material), new T.Mesh(geometry, material)];
  const dropGeo = new T.SphereGeometry(1, 12, 10);
  const dropMat = new T.MeshPhongMaterial({
    color: 0x66bcca,
    specular: 0xffffff,
    shininess: 85,
    transparent: true,
    opacity: 0.78,
  });
  const drops = Array.from({ length: 42 }, () => new T.Mesh(dropGeo, dropMat));
  group.add(...sheets, ...drops);
  return {
    group,
    update(action: Action, t: number, impact: number) {
      const p = T.MathUtils.clamp((t - impact + 0.03) / (1 - impact), 0, 1);
      const power = T.MathUtils.smoothstep(p, 0, 0.19) * (1 - T.MathUtils.smoothstep(p, 0.58, 1));
      uniforms.phase.value = p;
      uniforms.power.value = power;
      uniforms.kind.value = action === '碰' ? 0 : action === '杠' ? 1 : 2;
      sheets[0].position.x = action === '碰' ? -0.42 : 0;
      sheets[1].visible = action === '碰';
      sheets[1].position.x = 0.42;
      drops.forEach((drop, i) => {
        const a = i * 2.39996;
        const r = 0.84 + p * (0.32 + (i % 5) * 0.09);
        drop.visible = action !== '碰' && (Math.sin(a) < 0 || Math.abs(Math.cos(a)) > 0.78);
        drop.scale.setScalar(power * (0.009 + (i % 4) * 0.005));
        drop.position.set(
          r * Math.cos(a),
          4 * p * (1 - p) * (0.46 + (i % 7) * 0.14),
          r * 0.72 * Math.sin(a),
        );
      });
      return power;
    },
  };
}
