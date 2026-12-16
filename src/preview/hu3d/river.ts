import { ParametricGeometry } from 'three/examples/jsm/geometries/ParametricGeometry.js';
import * as T from 'three';
import { tableReveal } from './tableSurface';
import { Carving, group, smooth, type Palette } from './carving';

const { sin, cos, abs } = Math;
const bend = (z: number) => 1.32 * sin(0.245 * z) + 0.69 * cos(0.39 * z);
function landHeight(x: number, z: number) {
  const channel = abs(x - bend(z)) - (0.66 + 0.48 * smooth(-z, 0, 13) + 7.1 * smooth(-z, 12, 29));
  const branch = abs(x - bend(z) - 0.89 * (z + 12) - 0.7 * sin(0.86 * z)) - 0.51;
  const fork = abs(x - bend(z) + 0.65 * (z + 7) + 0.43 * cos(z)) - 0.37;
  const shore = Math.min(channel, branch, fork) + 0.16 * sin(2 * x + z) + 0.09 * cos(4 * z - x);
  const cliff =
    sin(x * 1.22 + 0.65 * sin(z)) * cos(0.76 * z) +
    0.38 * cos(x * 3.7 + z * 2.3) +
    0.14 * sin(9 * z + 6 * x);
  const peaks =
    (2.78 + 1.26 * sin(0.72 * x + 0.44 * z) + 0.78 * cos(1.23 * z) + cliff) *
    smooth(shore, 0, 3.85);
  const coast = 1 - smooth(-z, 21, 34);
  const island = (cx: number, cz: number, w: number) =>
    Math.exp(-(((x - cx) / w) ** 2 + ((z - cz) / (w * 0.54)) ** 2));
  const islands =
    2.5 * island(-8, -33, 3.35) +
    1.6 * island(4.6, -31, 2) +
    3.1 * island(12, -37, 4.2) +
    2 * island(-2, -44, 3.7);
  return -0.18 + coast * (0.55 * smooth(shore, -0.23, 0.71) + peaks) + islands * (1 + 0.26 * cliff);
}

function mountainRange(root: T.Group, reveal: T.IUniform<number>) {
  const terrain = new T.PlaneGeometry(51, 70, 260, 350).rotateX(-Math.PI / 2).translate(0, 0, -20);
  const pos = terrain.attributes.position;
  const color = new T.Color(),
    colors = new Float32Array(pos.count * 3);
  const stone = new T.Color(0x335a54),
    peak = new T.Color(0x9abf64),
    sand = new T.Color(0xf6d68d);
  const green = new T.Color(0x14634c);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      y = landHeight(x, z);
    pos.setY(i, y);
    color
      .copy(sand)
      .lerp(green, smooth(y, 0.01, 0.28))
      .lerp(stone, smooth(y, 0.5, 2.5))
      .lerp(peak, smooth(y, 2, 4));
    color.multiplyScalar(0.9 + 0.13 * sin(x * 29 + z * 14) + 0.14 * cos(x * 4 + z * 2));
    color.toArray(colors, i * 3);
  }
  terrain.setAttribute('color', new T.BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  const mountains = new T.Mesh(
    terrain,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }),
  );
  // 地形和江面共用桌面边界，起始的平面只改变颜色，山脊随后抬起。
  mountains.material.transparent = true;
  mountains.material.onBeforeCompile = (shader) => {
    shader.uniforms.reveal = reveal;
    shader.vertexShader =
      'varying vec2 groundXZ;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n groundXZ=position.xz;',
      );
    shader.fragmentShader =
      tableReveal +
      '\nvarying vec2 groundXZ;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'diffuseColor.a*=deskCoverage(groundXZ)*(1.-smoothstep(35.,49.,-groundXZ.y))*(1.-smoothstep(20.,25.,abs(groundXZ.x)));\n #include <opaque_fragment>',
      );
  };
  mountains.renderOrder = -5;
  root.add(mountains);
  const trees = new T.InstancedMesh(
    new T.ConeGeometry(1, 1, 7).translate(0, 0.5, 0),
    new T.MeshStandardMaterial({ flatShading: true }),
    4200,
  );
  const tree = new T.Object3D();
  let count = 0;
  for (let i = 1; i < 6200 && count < trees.count; i++) {
    const x = sin(i * 17.536) * 14,
      z = cos(i * 13.9384) * 22 - 13,
      y = landHeight(x, z);
    if (y < 0.21 || y > 2.9 || abs(landHeight(x + 0.13, z) - y) > 0.17) continue;
    const h = 0.15 + 0.38 * cos(i * 461) ** 2;
    tree.position.set(x, y - 0.09, z);
    tree.scale.set(h * 0.31, h, h * 0.31);
    tree.rotation.y = i;
    tree.updateMatrix();
    trees.setMatrixAt(count, tree.matrix);
    trees.setColorAt(
      count,
      color.setHSL(0.212 + 0.2 * sin(i) ** 2, 0.48, 0.18 + 0.17 * cos(i * 19) ** 2),
    );
    count++;
  }
  trees.count = count;
  root.add(trees);
  return { mountains, trees };
}

export function riverJourney(root: T.Group, p: Palette) {
  const land = group(root);
  const reveal = { value: 0 };
  const { mountains, trees } = mountainRange(land, reveal);
  const treeCount = trees.count;
  const earth = mountains.material as T.MeshStandardMaterial;
  const foliageMat = trees.material as T.MeshStandardMaterial;
  // 树冠与山体一起淡出，避免雾里只剩悬空的树影。
  foliageMat.transparent = true;
  const surface = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, reveal, fade: { value: 1 } },
    transparent: true,
    vertexShader: `
      varying vec3 pt;
      uniform float time,reveal;
      void main(){
        pt=position;
        pt.y+=.032*smoothstep(.69,1.,reveal)*sin(pt.x*5.+time*16.)*cos(pt.z*6.-time*22.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(pt,1.);
      }`,
    fragmentShader: `
      varying vec3 pt;
      ${tableReveal}
      uniform float time, fade;
      void main(){
        vec2 q=pt.xz;
        float sea=smoothstep(9.,28.,-q.y);
        float ripple=sin(19.*q.y+2.4*sin(q.x*4.+time*11.)+time*34.)+.46*sin(31.*q.y+6.*q.x+time*49.);
        float depth=length(cameraPosition-pt);
        vec3 c=mix(vec3(.014,.34,.296),vec3(.015,.28,.48),sea);
        c+=vec3(.19,.32,.39)*smoothstep(3.,24.,depth);
        c+=vec3(.023,.053,.06)*ripple;
        float path=exp(-abs(q.x-1.7+sin(q.y*9.)*.4)*.64);
        float light=smoothstep(.77,1.46,ripple);
        c+=vec3(1.,.65,.25)*path*(.3+light*1.4)+vec3(.065,.093,.121)*light;
        c=mix(c,vec3(1.,.804,.587),smoothstep(12.,41.,depth));
        gl_FragColor=vec4(c,deskCoverage(q)*(1.-smoothstep(35.,48.,depth))*fade);
        #include <colorspace_fragment>
      }`,
  });
  const water = new T.Mesh(
    new T.PlaneGeometry(90, 92, 128, 214).rotateX(-Math.PI / 2).translate(0, 0, -29),
    surface,
  );
  water.renderOrder = -2;
  root.add(water);
  const sun = new T.Mesh(
    new T.SphereGeometry(2.42, 48, 24),
    new T.MeshBasicMaterial({ color: 0xfff3bf, fog: false, toneMapped: false }),
  );
  sun.position.set(3, 4.5, -53);
  root.add(sun);
  const ship = group(root);
  const c = new Carving();
  c.oval(p.ink, [0, 0, 0], [0.41, 0.09, 0.135]);
  c.line(p.gold, [
    [0, 0, 0, 0.021],
    [0, 0.85, 0, 0.012],
  ]);
  c.add(
    p.red,
    new ParametricGeometry(
      (u, v, o) => {
        o.set((u - 0.5) * (0.6 - 0.28 * v), 0.18 + 0.61 * v, 0.12 * sin(Math.PI * u));
      },
      10,
      6,
    ),
  );
  for (let i = 1; i < 5; i++)
    c.line(p.bronze, [
      [-0.3 + 0.028 * i, 0.18 + i * 0.122, 0, 0.012],
      [0, 0.18 + i * 0.122, 0.12, 0.013],
      [0.3 - 0.028 * i, 0.18 + i * 0.122, 0, 0.012],
    ]);
  c.mount(ship);
  const boats = [ship, ship.clone(), ship.clone(), ship.clone()];
  root.add(...boats.slice(1));
  return (t: number, fade: number, ascent: number) => {
    surface.uniforms.time.value = t;
    reveal.value = fade;
    const lift = smooth(fade, 0.69, 1);
    // 天胡升空时先把山河整体融进暖雾，再让云海与宫阙升起，
    // 这样山脊不会在云层里露出硬边，也不会与宫阙的平台相交。
    const vanish = smooth(ascent, 0.2, 0.32);
    const keep = 1 - vanish;
    land.visible = keep > 0;
    surface.uniforms.fade.value = keep;
    land.scale.y = 0.003 + 0.997 * lift;
    const foliage = smooth(fade, 0.81, 1);
    trees.visible = foliage > 0 && keep > 0;
    trees.count = Math.floor(treeCount * foliage);
    earth.opacity = keep;
    foliageMat.opacity = keep;
    sun.scale.setScalar(foliage * (1 - smooth(ascent, 0, 0.24)));
    const sail = foliage * (1 - smooth(ascent, 0.02, 0.18));
    boats.forEach((boat, i) => {
      const z = [-4, -13, -23, -29][i] - t * 1.2;
      boat.scale.setScalar(sail);
      boat.position.set(bend(z) + (i > 1 ? i * 1.83 - 4 : 0), 0.07 + 0.024 * sin(17 * t + i), z);
      boat.rotation.set(0.04 * cos(t * 14), 0.62 + 0.31 * cos(z), 0.07 * sin(20 * t));
    });
  };
}
