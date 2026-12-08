import * as THREE from 'three';
import type { TableSide } from '../core/types';
import { SIDE_ROTATIONS } from './TableEnvironment';
import { OPPONENT_HAND_RADIUS, SELF_HAND_RADIUS } from './TableLayoutEngine';

export interface BaoTingCue {
  id: number;
  side: TableSide;
  duration: number;
}

const SOURCE_HEIGHT = 6.5;
const BEAM_ANGLE = 0.43;
const LIGHT_COLOR = 0xffebbc;

export class BaoTingSpotlight {
  readonly group = new THREE.Group();
  private readonly light = new THREE.SpotLight(LIGHT_COLOR, 0, 16, BEAM_ANGLE, 0.52, 2);
  private readonly beam = new THREE.Mesh(
    new THREE.ConeGeometry(Math.tan(BEAM_ANGLE), 1, 48, 1, true),
    new THREE.ShaderMaterial({
      uniforms: {
        strength: { value: 0 },
        beamColor: { value: new THREE.Color(LIGHT_COLOR) },
      },
      vertexShader: `
        varying vec3 normalVS;
        varying vec3 positionVS;
        varying float heightWS;
        varying float alongBeam;
        void main() {
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.);
          normalVS = normalize(normalMatrix * normal);
          positionVS = viewPosition.xyz;
          heightWS = (modelMatrix * vec4(position, 1.)).y;
          alongBeam = 1. - uv.y;
          gl_Position = projectionMatrix * viewPosition;
        }`,
      fragmentShader: `
        uniform float strength;
        uniform vec3 beamColor;
        varying vec3 normalVS;
        varying vec3 positionVS;
        varying float heightWS;
        varying float alongBeam;
        void main() {
          float edge = abs(dot(normalize(normalVS), normalize(positionVS)));
          float aboveTable = smoothstep(0., .3, heightWS);
          float fade = smoothstep(.02, .2, alongBeam) * (1. - smoothstep(.73, 1., alongBeam));
          gl_FragColor = vec4(beamColor, strength * pow(edge, 1.45) * fade * aboveTable);
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  private cue: BaoTingCue | null = null;
  private started = 0;

  constructor() {
    this.light.position.set(0, SOURCE_HEIGHT, 0);
    this.group.add(this.light, this.light.target, this.beam);
    this.group.visible = false;
  }

  setCue(cue: BaoTingCue | null, elapsed: number) {
    if (this.cue?.id === cue?.id && this.cue?.side === cue?.side) return;
    this.cue = cue;
    if (!cue) {
      this.group.visible = false;
      return;
    }

    this.started = elapsed;
    const angle = SIDE_ROTATIONS[cue.side];
    const radius = cue.side === 0 ? SELF_HAND_RADIUS : OPPONENT_HAND_RADIUS;
    this.light.target.position.set(radius * Math.sin(angle), 0.2, radius * Math.cos(angle));

    const toSource = new THREE.Vector3().subVectors(this.light.position, this.light.target.position);
    this.beam.position.lerpVectors(this.light.position, this.light.target.position, 0.5);
    this.beam.scale.setScalar(toSource.length());
    this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), toSource.normalize());
    this.tick(elapsed);
  }

  tick(elapsed: number) {
    if (!this.cue) return false;
    const t = elapsed - this.started;
    const smooth = THREE.MathUtils.smoothstep;
    const strength = smooth(t, 0, 0.16) * (1 - smooth(t, this.cue.duration - 0.3, this.cue.duration));
    this.group.visible = strength > 0;
    this.light.intensity = 69 * strength;
    this.beam.material.uniforms.strength.value = 0.19 * strength;
    return t < this.cue.duration;
  }

  dispose() {
    this.group.removeFromParent();
    this.light.dispose();
    this.beam.geometry.dispose();
    this.beam.material.dispose();
  }
}
