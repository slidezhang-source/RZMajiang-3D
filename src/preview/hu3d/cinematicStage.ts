import * as T from 'three';
import type { Hu3DMaterials } from './materials';

function createBlackoutVeilTex() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(256, 256, 48, 256, 256, 246);
  // 中央完全透明留给聚光大牌，紧贴外圈迅速压暗弃牌、牌墙与四家手牌
  g.addColorStop(0, 'rgba(2, 8, 7, 0)');
  g.addColorStop(0.24, 'rgba(2, 8, 7, 0.56)');
  g.addColorStop(0.52, 'rgba(1, 5, 4, 0.86)');
  g.addColorStop(0.8, 'rgba(1, 4, 4, 0.93)');
  g.addColorStop(1, 'rgba(1, 3, 3, 0.96)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

/**
 * 3D 剧场舞台控制器：
 * 管理全桌压暗黑幕、中央高光聚光灯与体积光束、地面光晕、以及牌型楷书悬浮铭牌
 */
export class CinematicStage {
  readonly group = new T.Group();
  private readonly beam: T.Mesh<T.ConeGeometry, T.ShaderMaterial>;
  private readonly floorAura: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  private readonly blackoutVeil: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  private readonly blackoutTex: T.CanvasTexture;
  private readonly centerSpot: T.SpotLight;
  private readonly centerFill: T.PointLight;
  private readonly titleSprite: T.Sprite;
  private readonly titleCanvas: HTMLCanvasElement;
  private readonly titleTex: T.CanvasTexture;
  private lastTitleKey = '';

  constructor(mats: Hu3DMaterials) {
    const beamAngle = 0.48;
    const beamHeight = 8.4;
    const beamGeo = new T.ConeGeometry(Math.tan(beamAngle) * beamHeight, beamHeight, 48, 1, true);
    beamGeo.translate(0, -beamHeight * 0.5, 0);
    this.beam = new T.Mesh(
      beamGeo,
      new T.ShaderMaterial({
        uniforms: {
          strength: { value: 0 },
          beamColor: { value: new T.Color(0xffe9b5) },
        },
        vertexShader: `
          varying vec3 normalVS;
          varying vec3 positionVS;
          varying float alongBeam;
          void main() {
            vec4 viewPosition = modelViewMatrix * vec4(position, 1.);
            normalVS = normalize(normalMatrix * normal);
            positionVS = viewPosition.xyz;
            alongBeam = 1. - uv.y;
            gl_Position = projectionMatrix * viewPosition;
          }`,
        fragmentShader: `
          uniform float strength;
          uniform vec3 beamColor;
          varying vec3 normalVS;
          varying vec3 positionVS;
          varying float alongBeam;
          void main() {
            float edge = abs(dot(normalize(normalVS), normalize(positionVS)));
            float fade = smoothstep(0.03, 0.26, alongBeam) * (1. - smoothstep(0.72, 1., alongBeam));
            gl_FragColor = vec4(beamColor, strength * pow(edge, 1.35) * fade);
            #include <colorspace_fragment>
          }`,
        side: T.BackSide,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.beam.position.set(0, beamHeight + 0.04, 0);

    this.blackoutTex = createBlackoutVeilTex();
    this.blackoutVeil = new T.Mesh(
      new T.PlaneGeometry(18, 18),
      new T.MeshBasicMaterial({
        map: this.blackoutTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.blackoutVeil.rotation.x = -Math.PI / 2;
    this.blackoutVeil.position.y = 0.68;
    this.blackoutVeil.renderOrder = 3;

    this.centerSpot = new T.SpotLight(0xfff1cf, 0, 22, 0.5, 0.65, 1.15);
    this.centerSpot.position.set(0, 8.2, 1.8);
    this.centerSpot.target.position.set(0, 1.1, 0);

    this.centerFill = new T.PointLight(0xfff4db, 0, 9, 1.1);
    this.centerFill.position.set(0, 2.5, 2.1);

    const auraMat = new T.MeshBasicMaterial({
      map: mats.glowTex,
      color: 0xffdf99,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    this.floorAura = new T.Mesh(new T.PlaneGeometry(6.6, 6.6), auraMat);
    this.floorAura.rotation.x = -Math.PI / 2;
    this.floorAura.position.y = 0.03;

    this.titleCanvas = document.createElement('canvas');
    this.titleCanvas.width = 640;
    this.titleCanvas.height = 160;
    this.titleTex = new T.CanvasTexture(this.titleCanvas);
    this.titleTex.colorSpace = T.SRGBColorSpace;
    this.titleSprite = new T.Sprite(
      new T.SpriteMaterial({ map: this.titleTex, transparent: true, depthTest: false }),
    );
    this.titleSprite.scale.set(2.85, 0.72, 1);
    this.titleSprite.renderOrder = 14;

    this.group.add(
      this.blackoutVeil,
      this.beam,
      this.floorAura,
      this.centerSpot,
      this.centerSpot.target,
      this.centerFill,
      this.titleSprite,
    );
  }

  private drawTitle(text: string, tone: 'gold' | 'jade' | 'pink' | 'ember') {
    const key = `${text}|${tone}`;
    if (this.lastTitleKey === key) return;
    this.lastTitleKey = key;

    const ctx = this.titleCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 640, 160);

    const bg = ctx.createRadialGradient(320, 80, 24, 320, 80, 250);
    bg.addColorStop(0, 'rgba(6, 20, 17, 0.78)');
    bg.addColorStop(0.68, 'rgba(6, 20, 17, 0.42)');
    bg.addColorStop(1, 'rgba(6, 20, 17, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 640, 160);

    const palette =
      tone === 'jade'
        ? ['#f4fffb', '#98f2d0']
        : tone === 'pink'
          ? ['#fff4f7', '#ebb2c5']
          : tone === 'ember'
            ? ['#fff4d8', '#ee885f']
            : ['#fff7dc', '#dcb566'];

    const grad = ctx.createLinearGradient(0, 32, 0, 128);
    grad.addColorStop(0, palette[0]);
    grad.addColorStop(1, palette[1]);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = grad;
    ctx.font = '600 66px STKaiti, KaiTi, "Songti SC", serif';
    ctx.fillText(text.split('').join(' '), 320, 82);

    ctx.shadowBlur = 0;
    ctx.font = '400 28px Georgia, serif';
    ctx.fillStyle = palette[1];
    const span = Math.min(220, text.length * 46 + 44);
    ctx.fillText('❧', 320 - span, 82);
    ctx.fillText('❧', 320 + span, 82);

    this.titleTex.needsUpdate = true;
  }

  /**
   * 更新剧场照明与题字，返回环境压暗系数 (0 = 原亮度, ~0.94 = 全桌暗场)
   */
  update(opts: {
    visible: boolean;
    cinematic: boolean;
    t: number;
    anchor: T.Vector3;
    title: string;
    tone: 'gold' | 'jade' | 'pink' | 'ember';
    titleHeight?: number;
    hideBeamAndAura?: boolean;
    flash?: { position: T.Vector3; intensity: number };
  }): number {
    this.group.visible = opts.visible;
    if (!opts.visible) return 0;

    const smooth = T.MathUtils.smoothstep;
    const enter = smooth(opts.t, 0.04, 0.22);
    const exit = 1 - smooth(opts.t, 0.85, 1);
    const envelope = enter * exit;

    const dim = opts.cinematic
      ? 0.94 * smooth(opts.t, 0.02, 0.14) * (1 - smooth(opts.t, 0.86, 1))
      : 0;

    const beamColor =
      opts.tone === 'jade'
        ? 0x9ef6d8
        : opts.tone === 'pink'
          ? 0xf7c5d7
          : opts.tone === 'ember'
            ? 0xffae7a
            : 0xffe9b5;

    this.blackoutVeil.visible = opts.cinematic && dim > 0.01;
    this.blackoutVeil.material.opacity = dim;

    this.beam.visible = !opts.hideBeamAndAura && (opts.cinematic || envelope > 0.02);
    this.beam.position.x = opts.anchor.x;
    this.beam.position.z = opts.anchor.z;
    this.beam.material.uniforms.beamColor.value.setHex(beamColor);
    this.beam.material.uniforms.strength.value = (opts.cinematic ? 0.44 : 0.12) * envelope;

    this.centerSpot.color.setHex(beamColor);
    this.centerSpot.position.set(opts.anchor.x, 8.2, opts.anchor.z + 1.8);
    this.centerSpot.target.position.set(opts.anchor.x, 1.1, opts.anchor.z);
    this.centerSpot.intensity = (opts.cinematic ? 58 : 10) * envelope;

    this.centerFill.color.setHex(beamColor);
    this.centerFill.position.set(opts.anchor.x, 2.6, opts.anchor.z + 2.1);
    this.centerFill.intensity = (opts.cinematic ? 10 : 1.8) * envelope;
    if (opts.flash) {
      this.centerFill.position.copy(opts.flash.position);
      this.centerFill.intensity = opts.flash.intensity + 0.42 * envelope;
    }

    this.floorAura.visible = !opts.hideBeamAndAura;
    this.floorAura.position.set(opts.anchor.x, 0.03, opts.anchor.z);
    this.floorAura.scale.setScalar(opts.cinematic ? 1.55 : 0.84);
    this.floorAura.material.color.setHex(beamColor);
    this.floorAura.material.opacity = (opts.cinematic ? 0.68 : 0.16) * envelope;

    this.drawTitle(opts.title, opts.tone);
    const titleIn = smooth(opts.t, 0.26, 0.44) * exit;
    this.titleSprite.visible = titleIn > 0.01;
    this.titleSprite.scale.set(opts.cinematic ? 3.1 : 2.65, opts.cinematic ? 0.78 : 0.66, 1);
    this.titleSprite.position.set(
      opts.anchor.x,
      (opts.titleHeight ?? 0.56) + (1 - titleIn) * 0.14,
      opts.anchor.z + (opts.cinematic ? 2.18 : 0.78),
    );
    this.titleSprite.material.opacity = titleIn;

    return dim;
  }

  dispose() {
    this.beam.geometry.dispose();
    this.beam.material.dispose();
    this.floorAura.geometry.dispose();
    this.floorAura.material.dispose();
    this.blackoutVeil.geometry.dispose();
    this.blackoutVeil.material.dispose();
    this.blackoutTex.dispose();
    this.centerSpot.dispose();
    this.centerFill.dispose();
    this.titleTex.dispose();
    this.titleSprite.material.dispose();
  }
}
