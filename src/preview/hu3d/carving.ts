import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const tau = Math.PI * 2;
export const smooth = T.MathUtils.smoothstep;
export const group = (parent: T.Object3D, x = 0, y = 0, z = 0) => {
  const node = new T.Group();
  node.position.set(x, y, z);
  parent.add(node);
  return node;
};

// Carved surfaces share a view-space studio light, independent of the table's
// exposure. Each finish has its own shadow, midtone and polished edge.
export function finish(shadow: number, mid: number, highlight: number, gloss = 1, surface = '') {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      dark: { value: new T.Color(shadow) },
      body: { value: new T.Color(mid) },
      light: { value: new T.Color(highlight) },
      gloss: { value: gloss },
    },
    vertexShader: `
      varying vec3 N;
      varying vec2 vUv;
      void main(){
        vUv = uv;
        vec4 point = vec4(position, 1.);
        vec3 direction = normal;
        #ifdef USE_INSTANCING
          point = instanceMatrix * point;
          mat3 axes = mat3(instanceMatrix);
          vec3 lengths = vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]));
          direction = axes * (normal / max(lengths, vec3(1e-9)));
        #endif
        N = normalMatrix * direction;
        gl_Position = projectionMatrix * modelViewMatrix * point;
      }`,
    fragmentShader: `
      varying vec3 N;
      varying vec2 vUv;
      uniform vec3 dark, body, light;
      uniform float gloss;
      void main(){
        vec3 n = normalize(N) * (gl_FrontFacing ? 1. : -1.);
        float sun = dot(n, normalize(vec3(-.48,.81,.38)));
        float edge = pow(1.-abs(n.z), 2.3);
        float strip = pow(max(0.,dot(n,normalize(vec3(.68,.32,.67)))),18.);
        float shine = pow(max(0.,dot(n,normalize(vec3(-.32,.56,.76)))),12.);
        vec3 c = mix(dark,body,smoothstep(-.44,.85,sun));
        c = mix(c, light, clamp((strip*.62+shine*.93+edge*.62)*gloss,0.,1.));
        ${surface}
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
}

export function palette() {
  return {
    gold: finish(0x682408, 0xffb32e, 0xfff8c8),
    ivory: finish(0xbb6524, 0xffe3a2, 0xffffff),
    bronze: finish(0x280b09, 0xcd4811, 0xffbf47, 0.8),
    red: finish(0x200708, 0xae2010, 0xff6b24, 0.7),
    ink: finish(0x0d0307, 0x3f1012, 0xa43e14, 0.5),
    jade: finish(0x023238, 0x16cead, 0xe2ffff),
    deepJade: finish(0x00191d, 0x037167, 0x68ffd7, 0.74),
    celadon: finish(0x087b80, 0x94ffdc, 0xfaffff),
    pearl: finish(0x7c90af, 0xfff8e5, 0xffffff),
    ruby: finish(0x5d0416, 0xff2749, 0xffcea1),
    fire: finish(0xff6a04, 0xfff387, 0xffffff),
  };
}
export type Palette = ReturnType<typeof palette>;

type Point = [number, number, number];
type Station = [...Point, number];

// Sweep an elliptical section along the stroke. The fourth coordinate is
// interpolated radius, so tips can taper or fork without cone joins.
export function stroke(path: Station[], depth = 1, steps = 28, sides = 10) {
  const curve = new T.CatmullRomCurve3(
    path.map(([x, y, z]) => new T.Vector3(x, y, z)),
    false,
    'catmullrom',
  );
  const pos: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps,
      k = u * (path.length - 1);
    const j = Math.min(Math.floor(k), path.length - 2);
    const radius = Math.max(0.0001, T.MathUtils.lerp(path[j][3], path[j + 1][3], k - j));
    const p = curve.getPoint(u),
      tangent = curve.getTangent(u);
    const cross = new T.Vector3(-tangent.y, tangent.x, 0).normalize();
    const normal = new T.Vector3().crossVectors(tangent, cross);
    for (let s = 0; s < sides; s++) {
      const a = (s * tau) / sides;
      const v = p
        .clone()
        .addScaledVector(cross, radius * Math.cos(a))
        .addScaledVector(normal, radius * depth * Math.sin(a));
      pos.push(v.x, v.y, v.z);
      uv.push(u, s / sides);
      if (i) {
        const b = i * sides + s,
          c = i * sides + ((s + 1) % sides);
        indices.push(b - sides, c - sides, b, b, c - sides, c);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

// Batch fixed details by finish. Animated parts use separate pivots.
export class Carving {
  private parts = new Map<T.Material, T.BufferGeometry[]>();

  add(mat: T.Material, geometry: T.BufferGeometry) {
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat)!.push(geometry);
  }

  line(mat: T.Material, points: Station[], depth = 1) {
    this.add(mat, stroke(points, depth, Math.max(12, (points.length - 1) * 6)));
  }

  oval(mat: T.Material, at: Point, size: Point, angle = 0) {
    this.add(
      mat,
      new T.SphereGeometry(1, 28, 18)
        .scale(...size)
        .rotateZ(angle)
        .translate(...at),
    );
  }

  ring(mat: T.Material, r: number, width: number, x = 0, y = 0, z = 0) {
    this.add(mat, new T.TorusGeometry(r, width, 8, 80).translate(x, y, z));
  }

  mount(parent: T.Object3D) {
    for (const [mat, parts] of this.parts) {
      parent.add(new T.Mesh(mergeGeometries(parts), mat));
      parts.forEach((p) => p.dispose());
    }
    this.parts.clear();
  }
}
