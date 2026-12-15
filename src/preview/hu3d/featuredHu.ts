import * as T from 'three';
import type { Hu3DMaterials } from './materials';
import { group, palette, smooth, tau } from './carving';
import { buildBigHand, seatCues, titles, type BigHandCueId } from './bigHandEffects';
import { TILE_H, TILE_D, type RoundedTileFactory } from '../../world/RoundedTileFactory';
import { SELF_HAND_RADIUS, OPPONENT_HAND_RADIUS } from '../../world/TableLayoutEngine';
import type { Card } from '@engine/types/card';

const local = (id: BigHandCueId) => id === 'ready' || Object.hasOwn(seatCues, id);
const cool = (id: BigHandCueId) =>
  id.startsWith('pure') ||
  id === 'ready' ||
  id === 'readyHu' ||
  id === 'breakBell' ||
  id === 'earth';

function inscription(text: string, jade: boolean, small: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 224;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(640, 112);
  if (small) {
    ctx.save();
    ctx.scale(1, 0.24);
    const shade = ctx.createRadialGradient(0, 0, 120, 0, 0, 499);
    shade.addColorStop(0, 'rgba(0,10,12,.98)');
    shade.addColorStop(0.66, 'rgba(0,10,12,.87)');
    shade.addColorStop(1, 'rgba(0,10,12,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(-520, -465, 1040, 930);
    ctx.restore();
  }
  const gradient = ctx.createLinearGradient(0, -72, 0, 73);
  gradient.addColorStop(0, '#ffffed');
  gradient.addColorStop(0.48, jade ? '#ddffee' : '#fff4bb');
  gradient.addColorStop(1, jade ? '#66ebcc' : '#ffad36');
  ctx.fillStyle = gradient;
  ctx.font = 'bold 148px STKaiti, KaiTi, "Songti SC", serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.shadowColor = jade ? '#009d91' : '#cc5508';
  ctx.shadowBlur = 23;
  [...text].forEach((ch, i) => ctx.fillText(ch, (i - (text.length - 1) / 2) * 178, 6));
  ctx.shadowBlur = 0;
  for (let i = 0; i < 2; i++) {
    ctx.scale(-1, 1);
    const x = text.length * 89 + 41;
    ctx.beginPath();
    ctx.moveTo(x - 15, 0);
    ctx.lineTo(x, -13);
    ctx.lineTo(x + 15, 0);
    ctx.lineTo(x, 13);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + 23, 0);
    ctx.lineTo(x + 41, -3);
    ctx.lineTo(564, 0);
    ctx.lineTo(x + 41, 3);
    ctx.fill();
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  const title = new T.Sprite(
    new T.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, toneMapped: false }),
  );
  title.scale.set(5.8, 1.015, 1);
  if (small) title.scale.multiplyScalar(1.62);
  title.renderOrder = 15;
  return title;
}

function backdrop(id: BigHandCueId) {
  // The vignette and light shafts sit behind the relief, with the table
  // showing through at the perimeter.
  const tint =
    id === 'seven' ? 0xd62362 : cool(id) ? 0x087e78 : id === 'earthDragon' ? 0xc72d0a : 0xba5211;
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    defines: {
      EARTH: Number(id === 'earthDragon' || id === 'pureEarth'),
      LOCAL: Number(local(id)),
      JADE: Number(id === 'pureEarth'),
    },
    uniforms: { time: { value: 0 }, fade: { value: 0 }, tint: { value: new T.Color(tint) } },
    vertexShader: `
      varying vec2 xy;
      void main(){
        xy = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 xy;
      uniform float time,fade;
      uniform vec3 tint;
      void main(){
        vec2 p = xy*.813 - vec2(0.,.42);
        float r = length(p);
        float a = atan(p.y,p.x);
        float ray = .48+.19*cos(19.*a+time*5.)+.14*sin(35.*a-time*9.)+.095*cos(74.*a);
        ray *= smoothstep(.4,2.3,r);
        float glow = exp(-r*r*.195) + .37*exp(-pow(abs(r-2.18),2.)*2.);
        vec3 c = vec3(.001,.002,.0025)+tint*glow*(.25+ray*.47);
        c += tint * .22 * exp(-abs(r-2.58)*9.);
        #if EARTH
          // Two ranges rise at slightly different speeds. Only the upper
          // edges catch the amber light, leaving the title in shadow.
          for(int i=0; i<2; ++i){
            float layer = float(i);
            float x = p.x*(1.+.32*layer)+layer*4.7+time*(.45-.7*layer);
            float peak = .38*sin(x*2.1)+.16*cos(x*5.3)+.065*sin(x*14.)+.026*sin(x*39.);
            float h = p.y+1.82+layer*.62-peak-.28*abs(p.x)+1.8*(1.-smoothstep(.03,.35+layer*.09,time));
            float haze = (1.-smoothstep(3.,5.9,r))*smoothstep(.3,1.95,abs(p.x));
            vec3 rock = mix(vec3(.013,.003,.004),vec3(.28,.038,.007),exp(-abs(h)*2.4));
            rock += vec3(.88,.27,.036) * exp(-abs(h)*32.);
            #if JADE
              rock = rock.brg*vec3(1.,.92,2.) + vec3(.0,.0,rock.r*.69);
            #endif
            c = mix(c,rock,haze*(1.-smoothstep(0.,.042,h)));
          }
        #endif
        float opacity = .51+.49*(1.-smoothstep(2.9,6.,r));
        #if LOCAL
          opacity = .93*(1.-smoothstep(1.59,4.24,r));
          c *= .62;
        #endif
        gl_FragColor = vec4(c,opacity*fade);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(
    local(id) ? new T.PlaneGeometry(12, 12) : new T.PlaneGeometry(96, 96),
    mat,
  );
  mesh.position.z = -2.6;
  mesh.renderOrder = 5;
  return mesh;
}

function aureole(parent: T.Group, id: BigHandCueId) {
  const jade = cool(id);
  const wheel = group(parent, 0, 0.42, -1.45);
  const mat = new T.LineBasicMaterial({
    color: jade ? 0x98ffdd : 0xffc351,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    toneMapped: false,
  });
  const vertices: number[] = [];
  function point(r: number, a: number) {
    vertices.push(r * Math.cos(a), r * Math.sin(a), 0);
  }
  const lotus = id === 'pureSeven' || id === 'seven';
  if (lotus) {
    // Fourteen lobes in two staggered rows track the seven pairs of buds.
    for (let i = 0; i < 14; i++) {
      for (const sign of [-1, 1]) {
        const a = (tau * i) / 14;
        const edge = (u: number) =>
          point(2.43 + u * (i % 2 ? 0.88 : 1.05), a + sign * 0.173 * Math.sin(Math.PI * u));
        for (let j = 0; j < 32; j++) {
          edge(j / 32);
          edge((j + 1) / 32);
        }
      }
    }
  }
  for (let i = 0; i < 360; i++) {
    const a = (tau * i) / 360,
      b = (tau * (i + 1)) / 360;
    for (const r of [2.96, 3.025, 3.22]) {
      if (r === 3.22 && (i % 60 > 38 || lotus)) continue;
      point(r, a);
      point(r, b);
    }
    if (lotus) continue;
    if (i % 3 === 0) {
      point(3.07, a);
      point(i % 15 === 0 ? 3.18 : 3.11, a);
    }
    if (i % 30 === 0) {
      for (const side of [-1, 1]) {
        point(3.23, a);
        point(3.32, a + side * 0.024);
        point(3.32, a + side * 0.024);
        point(3.46, a);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  const rings = new T.LineSegments(geo, mat);
  rings.renderOrder = 6;
  wheel.add(rings);
  return (t: number, fade: number) => {
    wheel.scale.setScalar(0.48 + 0.52 * smooth(t, 0, 0.32) + 0.035 * Math.sin(t * 10));
    wheel.rotation.z = lotus ? Math.PI / 2 + t * 0.34 : t * 0.4;
    mat.opacity = fade * (jade ? 0.49 : 0.57);
  };
}

function motes(parent: T.Group, mats: Hu3DMaterials, id: BigHandCueId) {
  const jade = cool(id);
  const small = local(id);
  const count = small ? 52 : 168;
  const pos = new T.BufferAttribute(new Float32Array(count * 3), 3);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', pos);
  const mat = new T.ShaderMaterial({
    uniforms: {
      star: { value: mats.starTex },
      tint: { value: new T.Color(jade ? 0xa8fff1 : 0xffcd68) },
      fade: { value: 0 },
      time: { value: 0 },
    },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      uniform float time;
      varying float intensity;
      void main(){
        float seed=float(gl_VertexID);
        intensity = .19+.81*pow(abs(sin(seed*7.1+time*9.)),4.);
        gl_PointSize=(3.+12.*intensity)*(.55+.52*fract(seed*.347));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D star;
      uniform vec3 tint;
      uniform float fade;
      varying float intensity;
      void main(){
        gl_FragColor=vec4(tint,texture2D(star,gl_PointCoord).a*fade*intensity);
        #include <colorspace_fragment>
      }`,
  });
  const dust = new T.Points(geo, mat);
  dust.frustumCulled = false;
  dust.renderOrder = 9;
  parent.add(dust);
  return (t: number, fade: number, target: T.Vector3) => {
    const burst = smooth(t, 0.26, 0.57);
    for (let i = 0; i < count; i++) {
      if ((id === 'dragon' || id === 'pureDragon') && i < 42) {
        // Seven pairs, each trailed by two sparks, sweep into the pearl.
        const pair = Math.floor(i / 6);
        const u = smooth(t - 0.009 * (i % 3), 0.025 * pair, 0.34 + 0.022 * pair);
        const theta = (pair * tau) / 7 + (i % 2 ? 0.06 : -0.06) + u * 3;
        const r = (1 - u) * 3.47;
        pos.setXYZ(
          i,
          r * Math.cos(theta) + (id === 'pureDragon' ? -1 : 1) * target.x * u,
          r * Math.sin(theta) + 0.42 + target.y * u,
          0.82,
        );
        continue;
      }
      const a = i * 2.39996 + t * (0.16 + (i % 7) * 0.071);
      const r = small
        ? 1.8 + (i % 13) * 0.137 + burst * 0.22
        : i % 3 === 0
          ? 1.3 + burst * (1 + (i % 23) * 0.19)
          : 1.74 + (i % 37) * 0.094;
      pos.setXYZ(
        i,
        r * Math.cos(a),
        r * Math.sin(a) + 0.4 + (t - 0.5) * (i % 5) * 0.36,
        Math.sin(i * 48 + t * 8) * 1.37,
      );
    }
    if (id === 'dragon' || id === 'pureDragon') {
      const first = 6 * Math.min(7, Math.max(0, Math.ceil((t - 0.36) / 0.022)));
      geo.setDrawRange(first, count - first);
    }
    pos.needsUpdate = true;
    mat.uniforms.fade.value = fade;
    mat.uniforms.time.value = t;
  };
}

function seatAura(root: T.Group, id: BigHandCueId, mats: Hu3DMaterials) {
  const stage = backdrop(id);
  root.add(stage);
  const wheel = aureole(root, id);
  const particles = motes(root, mats, id);
  return (t: number, fade: number, target: T.Vector3) => {
    stage.material.uniforms.fade.value = fade;
    stage.material.uniforms.time.value = t;
    wheel(t, fade);
    particles(t, fade, target);
  };
}

function createScene(
  id: BigHandCueId,
  mats: Hu3DMaterials,
  p: ReturnType<typeof palette>,
  tiles: RoundedTileFactory,
) {
  const root = new T.Group();
  const jade = cool(id);
  const aura = seatAura(root, id, mats);
  const title = inscription(titles[id], jade, local(id));
  root.add(title);
  const art = group(root, 0, 0.42);
  const rig = buildBigHand(id, art, p, tiles);
  const departure = rig.origin ? group(root) : undefined;

  const light = new T.Sprite(
    new T.SpriteMaterial({
      map: mats.glowTex,
      depthWrite: false,
      color: jade ? 0xffed93 : 0xff8707,
      blending: T.AdditiveBlending,
      toneMapped: false,
    }),
  );
  light.renderOrder = 10;
  const emitter = rig.pearl ?? rig.center ?? art;
  emitter.add(light);
  light.position.z = emitter === art ? -1.5 : 0.32;
  light.scale.setScalar(emitter === art ? 6 : 1.8);

  const departAura = departure && seatAura(departure, id, mats);
  const departureLight = departure && new T.Sprite(light.material.clone());
  if (departureLight && departure) {
    departure.add(departureLight);
    departureLight.position.set(0, 0.42, -1.5);
    departureLight.scale.copy(light.scale);
    departureLight.renderOrder = light.renderOrder;
  }

  return {
    root,
    origin: rig.origin,
    update(t: number, card: Card, dropHeight: number) {
      const exit = 1 - smooth(t, rig.origin ? 0.91 : 0.84, 1);
      const declaration = id === 'ready';
      const fade =
        (declaration
          ? smooth(t, 0.42, 0.66)
          : rig.origin
            ? smooth(t, 0.33, 0.61)
            : smooth(t, 0, 0.17)) * exit;
      root.visible = t > 0 && t < 1;
      if (rig.origin && departure && departAura && departureLight) {
        const { x, y, z: ratio } = rig.origin;
        departure.position.set(x, y, 0);
        departure.scale.setScalar(ratio);
        const strength = smooth(t, 0, 0.1) * (1 - smooth(t, 0.33, 0.59));
        departure.visible = strength > 0;
        departureLight.material.opacity =
          strength *
          (0.51 + 0.13 * Math.sin(t * 24) + 0.48 * Math.sin(Math.PI * smooth(t, 0.16, 0.32)));
        departAura(t * 1.9, strength, art.position);
      }
      art.scale.setScalar((rig.origin ? 1 : smooth(t, 0, 0.18)) * exit);
      art.rotation.z = (jade ? 1 : 0.26) * (1 - exit);
      art.position.y = 0.42 - (id === 'earthDragon' || id === 'pureEarth' ? 1.6 : 0) * (1 - exit);
      if (declaration) {
        // 从屏幕上沿入场，落稳后摇铃。光环和题字留在报听者面前。
        const descent = 1 - smooth(t, -0.1, 0.67);
        const swing = Math.max(0, t - 0.57);
        art.position.y =
          0.42 + dropHeight * descent - 0.16 * Math.sin(swing * 24) * Math.exp(-swing * 7);
        art.scale.setScalar((1 - 0.18 * descent) * exit);
        art.rotation.z = 0.065 * Math.sin(t * 9) * descent;
        rig.update(swing * 1.94, card);
      } else rig.update(t, card);
      aura(t, fade, emitter.position);
      light.material.opacity = fade * (0.51 + 0.13 * Math.sin(t * 24));
      if (rig.origin) light.material.opacity += 0.47 * Math.sin(Math.PI * smooth(t, 0.665, 0.817));
      title.material.opacity = declaration
        ? fade
        : (rig.origin
            ? smooth(t, 0.55, 0.73)
            : local(id)
              ? smooth(t, 0.1, 0.26)
              : smooth(t, 0.26, 0.43)) * exit;
      title.position.set(0, -3.11 - 0.35 * (1 - title.material.opacity), 0);
      return local(id) ? 0 : 0.81 * fade;
    },
    dispose(materials: Set<T.Material>) {
      title.material.map!.dispose();
      const geometries = new Set<T.BufferGeometry>();
      root.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Line || o instanceof T.Points) {
          geometries.add(o.geometry);
          if (Array.isArray(o.material)) o.material.forEach((m: T.Material) => materials.add(m));
          else materials.add(o.material);
        } else if (o instanceof T.Sprite) materials.add(o.material);
      });
      geometries.forEach((g) => g.dispose());
    },
  };
}

export function createFeaturedHu(
  camera: T.PerspectiveCamera,
  mats: Hu3DMaterials,
  tiles: RoundedTileFactory,
) {
  const root = new T.Group();
  const p = palette();
  const table = new T.Vector3();
  function projectSeat(seat: number, width: number, height: number, depth: number, out: T.Vector3) {
    const angle = (seat * Math.PI) / 2;
    // Reserve room for the inscription and halo in front of each revealed hand.
    const radius = (seat === 0 ? SELF_HAND_RADIUS : OPPONENT_HAND_RADIUS) - TILE_H * 0.75;
    out.set(radius * Math.sin(angle), TILE_D * 0.5, radius * Math.cos(angle)).project(camera);
    const dx = (out.x - table.x) * width * 0.5;
    const dy = (out.y - table.y) * height * 0.5;
    const gap = Math.max(0.001, Math.hypot(dx, dy));
    const scale = Math.min(height * 0.039, width * 0.054, Math.max(gap / 8.1, height * 0.026));
    const inset = (3.59 * scale) / gap;
    const x = width * 0.5 - 4.13 * scale,
      y = height * 0.5 - 3.94 * scale;
    out.set(
      T.MathUtils.clamp(out.x * width * 0.5 - dx * inset, -x, x),
      T.MathUtils.clamp(out.y * height * 0.5 - dy * inset, -y, y),
      -depth,
    );
    return scale;
  }
  const scenes = new Map<BigHandCueId, ReturnType<typeof createScene>>();
  return {
    root,
    update(id: BigHandCueId, t: number, actor: number, source: number, card: Card) {
      let scene = scenes.get(id);
      if (!scene) {
        scene = createScene(id, mats, p, tiles);
        scenes.set(id, scene);
        root.add(scene.root);
      }
      for (const [key, item] of scenes) item.root.visible = key === id;
      // Keep the full crest inside both the play and overhead camera frusta.
      const depth = camera.position.length() * 0.53;
      const height = 2 * depth * Math.tan(T.MathUtils.degToRad(camera.getEffectiveFOV() * 0.5));
      root.quaternion.copy(camera.quaternion);
      const width = height * camera.aspect;
      if (local(id)) {
        camera.updateMatrixWorld();
        table.set(0, TILE_D * 0.5, 0).project(camera);
        const scale = projectSeat(actor, width, height, depth, root.position);
        root.scale.setScalar(scale);
        if (scene.origin) {
          const fromScale = projectSeat(source, width, height, depth, scene.origin);
          scene.origin.sub(root.position).divideScalar(scale);
          scene.origin.z = fromScale / scale;
        }
      } else {
        root.position.set(0, 0, -depth);
        root.scale.setScalar(Math.min(height, width * 1.22) / 9.6);
      }
      const dropHeight = (height * 0.5 - root.position.y) / root.scale.x + 3.4;
      root.position.applyQuaternion(root.quaternion).add(camera.position);
      return scene.update(t, card, dropHeight);
    },
    dispose() {
      const materials = new Set<T.Material>(Object.values(p));
      scenes.forEach((s) => s.dispose(materials));
      materials.forEach((m) => m.dispose());
    },
  };
}
