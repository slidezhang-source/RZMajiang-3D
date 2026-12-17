import * as T from 'three';
import type { Card } from '@engine/types/card';
import type { RoundedTileFactory } from '../../world/RoundedTileFactory';
import type { Palette } from './carving';

// 只借用牌池的牌面纹理。演出结束时，模型和材质随舞台释放。
export function winningCharm(parent: T.Group, p: Palette, tiles: RoundedTileFactory) {
  const face = new T.MeshBasicMaterial({ toneMapped: false });
  const geometry = tiles.geometry.clone();
  geometry.groups[1].materialIndex = 1;
  geometry.groups[2].materialIndex = 2;
  const tile = new T.Mesh(geometry, [p.ivory, face, p.deepJade]);
  parent.add(tile);
  return {
    tile,
    show(card: Card) {
      face.map = (tiles.getMaterials(card)[4] as T.MeshLambertMaterial).map;
    },
  };
}

export const noise = `
  float hash(vec2 p){
    vec3 s=fract(p.xyx*vec3(.1031,.103,.0973));
    s+=dot(s,s.yzx+33.33);
    return fract((s.x+s.y)*s.z);
  }
  float mist(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  float cloud(vec2 p){
    return .54*mist(p)+.26*mist(p*2.1)+.13*mist(p*4.3)+.07*mist(p*8.7);
  }
`;

// 所有时间参数均为演出进度，暂停、倒放时光晕与模型保持同步。
export function lightPlane(
  parent: T.Group,
  size: number | T.PlaneGeometry,
  z: number,
  fragment: string,
  additive = false,
) {
  const uniforms = { time: { value: 0 }, fade: { value: 0 } };
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    blending: additive ? T.AdditiveBlending : T.NormalBlending,
    vertexShader: `
      varying vec2 xy;
      void main(){
        xy=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 xy;
      uniform float time,fade;
      ${noise}
      void main(){
        ${fragment}
        gl_FragColor=vec4(c,alpha*fade);
        #include <colorspace_fragment>
      }`,
  });
  const plane = typeof size === 'number' ? new T.PlaneGeometry(size, size) : size;
  const mesh = new T.Mesh(plane, mat);
  mesh.position.z = z;
  mesh.renderOrder = additive ? 8 : 3;
  parent.add(mesh);
  return (time: number, fade: number) => {
    uniforms.time.value = time;
    uniforms.fade.value = fade;
  };
}
