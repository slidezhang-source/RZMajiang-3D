import * as T from 'three';
import { smooth } from './carving';

// 烘焙周期性分形噪声。上升时只需在三维密度场内采样，云层的厚度随视线变化。
function cloudNoise() {
  const size = 64;
  const data = new Uint8Array(size ** 3);
  let seed = 7163;
  for (const span of [8, 4, 2, 1]) {
    const n = size / span;
    const field = new Float32Array(n ** 3);
    for (let i = 0; i < field.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      field[i] = (seed / 4294967296) * 16 * span;
    }
    const mix = T.MathUtils.lerp;
    const coord = Array.from({ length: size }, (_, i) => ({
      a: Math.floor(i / span),
      b: (Math.floor(i / span) + 1) % n,
      w: smooth(i % span, 0, span),
    }));
    let i = 0;
    for (const z of coord)
      for (const y of coord) {
        const a = (z.a * n + y.a) * n,
          b = (z.a * n + y.b) * n,
          c = (z.b * n + y.a) * n,
          d = (z.b * n + y.b) * n;
        for (const x of coord) {
          const front = mix(
            mix(field[a + x.a], field[a + x.b], x.w),
            mix(field[b + x.a], field[b + x.b], x.w),
            y.w,
          );
          const back = mix(
            mix(field[c + x.a], field[c + x.b], x.w),
            mix(field[d + x.a], field[d + x.b], x.w),
            y.w,
          );
          data[i++] += mix(front, back, z.w);
        }
      }
  }
  const texture = new T.Data3DTexture(data, size, size, size);
  texture.format = T.RedFormat;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.wrapR = texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function heavenClouds(root: T.Group) {
  const noise = cloudNoise();
  const uniforms = {
    field: { value: noise },
    time: { value: 0 },
    light: { value: 0 },
    coverage: { value: 0 },
  };
  const vertexShader = `
    varying vec3 ray,eye;
    void main(){
      eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
      ray=position-eye;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`;
  const common = `
    varying vec3 ray,eye;
    uniform highp sampler3D field;
    uniform float time,light,coverage;
    float fbm(vec3 p){return texture(field,p).r;}
  `;
  // 日轮位于殿后。以宫殿中轴为心，三圈莲瓣与径向光束分别缓慢转动。
  const glory = new T.Mesh(
    new T.SphereGeometry(53, 48, 32),
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      side: T.BackSide,
      transparent: true,
      depthWrite: false,
      fragmentShader:
        common +
        `
    float thread(float d){
      return exp(-abs(d)*72.)+.22*exp(-abs(d)*13.);
    }
    void main(){
      vec3 dir=normalize(ray);
      vec2 q=(eye.xy+dir.xy*(eye.z+8.)/max(.01,-dir.z)-vec2(0.,2.4))*.72;
      float r=length(q);
      float a=atan(q.y,q.x);
      float high=smoothstep(-.26,.18,dir.y);
      vec3 sky=mix(vec3(.85,.45,.20),vec3(.008,.041,.17),high);
      vec3 air=vec3(dir.x*1.25,dir.y*3.5,time*.012);
      float strands=fbm(air)+.29*fbm(air*3.74);
      sky=mix(sky,vec3(1.,.86,.71),smoothstep(.53,.92,strands)*.44);
      float blade=.44+.16*sin(19.*a+.28*time)+.14*cos(31.*a-.193*time)+.1*sin(61.*a+.194*time);
      blade+=.12*sin(93.*a)+.07*sin(138.*a-time*.24);
      float sun=1.-smoothstep(3.72,3.81,r);
      vec3 gold=vec3(1.,.61,.18);
      sky+=gold*(1.25*exp(-r*r*.071)+.75*blade*exp(-r*.153))*(.16+.84*light);
      sky=mix(sky, vec3(1.36,.89,.46)+.16*blade,light*sun);
      float edge=thread(r-3.87)+thread(r-4.02)+thread(r-5.23)+thread(r-5.31);
      float petal=pow(.5+.5*cos(24.*a+.46*time),.55);
      edge+=thread(r-4.04-1.17*petal)+thread(r-4.07-.77*petal);
      edge+=thread(r-4.05-.56*pow(1.-petal,.7));
      float ticks=pow(.5+.5*cos(108.*a-time*.35),7.);
      edge+=ticks*smoothstep(5.36,5.41,r)*(1.-smoothstep(5.43,5.60,r));
      sky+=vec3(1.,.87,.49)*edge*1.6*light;
      gl_FragColor=vec4(sky,coverage);
      #include <colorspace_fragment>
    }`,
    }),
  );
  glory.renderOrder = -8;
  root.add(glory);
  // 在云底和云顶之间做前向积分。采样区止于殿前，中央留出玉阶。
  const mist = new T.Mesh(
    new T.BoxGeometry(90, 54, 68),
    new T.ShaderMaterial({
      uniforms,
      vertexShader,
      side: T.BackSide,
      depthTest: false,
      depthWrite: false,
      blending: T.NoBlending,
      fragmentShader:
        common +
        `
    float density(vec3 p){
      vec3 wind=vec3(.29*time,.0,-.19*time);
      vec3 q=(p+wind)*vec3(.079,.093,.067);
      float billow=fbm(q)+.35*fbm(q*3.57-wind*.085)+.095*fbm(q*11.6);
      float aisle=(1.-smoothstep(1.07,1.85,abs(p.x)))*(1.-smoothstep(6.,11.,p.z));
      float bank=smoothstep(3.,9.,abs(p.x));
      float h=p.y+.06+.155*p.z-1.2*bank+2.85*aisle;
      float passage=smoothstep(7.,15.,p.z)*(1.-smoothstep(2.,5.,abs(p.x)));
      h+=passage*3.2;
      h-=1.48*smoothstep(2.35,5.8,abs(p.x))*(1.-smoothstep(4.,8.,p.z));
      return clamp((billow-.426-.149*abs(h)) * 3.77,0.,1.);
    }
    void main(){
      vec3 d=normalize(ray);
      float dy=abs(d.y)<.001?.001:d.y;
      float lo=(-7.-eye.y)/dy, hi=(4.6-eye.y)/dy;
      float start=max(1.48,min(lo,hi));
      float end=min(max(lo,hi),(eye.z-.45)/max(.001,-d.z));
      if(end<=start){ gl_FragColor=vec4(0.);return; }
      float stride=(end-start)/30.;
      float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      float dist=start+(.21+.58*jitter)*stride;
      vec3 col=vec3(0.);
      float trans=1.;
      for(int i=0;i<30;i++){
        vec3 p=eye+d*dist;
        float rho=density(p);
        if(rho>.005){
          float scatter=clamp(.87*(rho-density(p+vec3(-.24,.69,-.6)))+.11,0.,1.);
          float height=smoothstep(-1.85,3.36,p.y+.148*p.z);
          vec3 shade=mix(vec3(.054,.082,.195),vec3(.76,.57,.54),height);
          vec3 sun=mix(vec3(.88,.53,.32),vec3(1.14,.84,.57),light);
          vec3 c=shade+sun*scatter*(.58+.42*height);
          float phase=exp(-.063*p.x*p.x);
          c+=sun*(.34*phase+.076)*(1.-rho*.72);
          float absorb=1.-exp(-rho*stride*.92*coverage);
          col+=trans*absorb*c;
          trans*=1.-absorb;
          if(trans<.016)break;
        }
        dist+=stride;
      }
      gl_FragColor=vec4(col/max(1.-trans,.001),1.-trans);
      #include <colorspace_fragment>
    }`,
    }),
  );
  // 只对云层限制采样分辨率，宫殿、光环和文字仍以原生像素渲染。
  const target = new T.WebGLRenderTarget(640, 360, { depthBuffer: false });
  const veil = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { clouds: { value: target.texture } },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      vertexShader: `
      varying vec2 coord;
      void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
      uniform sampler2D clouds;
      varying vec2 coord;
      void main(){
        gl_FragColor=texture2D(clouds,coord);
        #include <colorspace_fragment>
      }`,
    }),
  );
  veil.frustumCulled = false;
  veil.renderOrder = 3;
  root.add(veil);
  return {
    renderClouds(renderer: T.WebGLRenderer, camera: T.PerspectiveCamera) {
      if (!veil.visible) return;
      const previous = renderer.getRenderTarget();
      const portrait = camera.aspect < 1;
      target.setSize(portrait ? 360 : 640, portrait ? 640 : 360);
      mist.position.copy(root.position);
      try {
        renderer.setRenderTarget(target);
        renderer.render(mist, camera);
      } finally {
        renderer.setRenderTarget(previous);
      }
    },
    update(seconds: number, ascent: number) {
      uniforms.time.value = seconds;
      uniforms.light.value = smooth(ascent, 0.56, 0.93);
      uniforms.coverage.value = smooth(ascent, 0.04, 0.46);
      glory.visible = veil.visible = uniforms.coverage.value > 0;
    },
    dispose() {
      noise.dispose();
      mist.geometry.dispose();
      mist.material.dispose();
      target.dispose();
    },
  };
}
