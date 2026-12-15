import * as T from 'three';
import { tableReveal } from './tableSurface';
import { smooth } from './carving';

// 水面起伏、浪纹、飞溅水珠都跟随同一处出水点。
export function dragonWater(root: T.Group) {
  const uniforms = {
    time: { value: 0 },
    reveal: { value: 0 },
    wake: { value: new T.Vector2() },
    strength: { value: 0 },
  };
  const waves = `
    uniform float time,strength;
    uniform vec2 wake;
    float wave(vec2 p){
      float r=length(p-wake);
      float swell=sin(1.24*p.y+sin(1.52*p.x+time*3.)+time*7.);
      float roll=sin(4.55*p.y+.6*p.x+1.18*swell+time*14.);
      float fine=sin(7.6*p.y-1.85*p.x+sin(p.x*3.57+time*8.)+time*11.);
      float cap=cos(p.y*13.5+1.24*p.x+roll*2.-time*21.);
      return .055*swell+.029*roll+.013*fine+.006*cap+strength*.114*sin(9.*r-time*45.+.48*roll)*exp(-r*.64);
    }
  `;
  const water = new T.Mesh(
    new T.PlaneGeometry(48, 48, 180, 180).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      vertexShader: `
      ${waves}
      uniform float reveal;
      varying vec3 pt;
      void main(){
        pt=position;
        pt.y+=wave(pt.xz)*reveal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pt,1.);
      }`,
      fragmentShader: `
      ${waves}
      ${tableReveal}
      varying vec3 pt;
      void main(){
        vec2 q=pt.xz;
        float h=wave(q);
        vec3 n=normalize(vec3(h-wave(q+vec2(.04,0.)),.04,h-wave(q+vec2(0.,.04))));
        vec3 eye=normalize(cameraPosition-pt);
        float depth=1.-max(0.,dot(n,eye));
        float glint=max(0.,dot(reflect(-eye,n),normalize(vec3(-.23,.49,-.94))));
        float r=length(q-wake);
        vec3 c=mix(vec3(.002,.048,.105),vec3(.015,.305,.42),.32+1.58*h+.084*cos(q.x*.78+q.y));
        c=mix(c,vec3(.18,.57,.85),pow(depth,3.2));
        c+=vec3(.7,.94,1.)*(.72*pow(glint,124.)+.11*pow(glint,25.));
        float foam=smoothstep(.036,.119,h)*strength*exp(-r*.52);
        c+=vec3(.55,.89,.97)*foam;
        c=mix(c,vec3(.155,.44,.63),smoothstep(8.,23.,length(q)));
        gl_FragColor=vec4(c,deskCoverage(q)*(1.-smoothstep(12.,23.,length(q))));
        #include <colorspace_fragment>
      }`,
    }),
  );
  water.renderOrder = -5;
  root.add(water);
  const droplets = new T.InstancedMesh(
    new T.SphereGeometry(1, 8, 6),
    new T.MeshBasicMaterial({ color: 0xbdefff }),
    108,
  );
  root.add(droplets);
  droplets.frustumCulled = false;
  const node = new T.Object3D();
  return (t: number, fade: number, head: T.Vector3) => {
    uniforms.time.value = t;
    uniforms.reveal.value = fade;
    const kick = smooth(t, 0.04, 0.17) * (1 - smooth(t, 0.65, 0.89));
    const splash = kick * (1 - smooth(Math.abs(head.y), 0.55, 2.6));
    uniforms.strength.value = kick * 0.42 + splash;
    const wake = uniforms.wake.value;
    wake.set(head.x, head.z);
    for (let i = 0; i < droplets.count; i++) {
      const u = (t * 5.7 + i * 0.61803) % 1;
      const a = i * 2.42;
      const r = 0.39 + u * (0.5 + 0.11 * (i % 8));
      const size = (0.014 + 0.006 * (i % 6)) * Math.sin(Math.PI * u) * splash;
      node.position.set(
        wake.x + r * Math.sin(a),
        4 * u * (1 - u) * (0.38 + 0.1 * (i % 9)) * splash,
        wake.y + r * Math.cos(a),
      );
      node.rotation.set(0.46 * Math.cos(a), 0, -0.57 * Math.sin(a));
      node.scale.set(size, size * 2.2, size);
      node.updateMatrix();
      droplets.setMatrixAt(i, node.matrix);
    }
    droplets.instanceMatrix.needsUpdate = true;
  };
}
