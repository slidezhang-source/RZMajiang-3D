import * as THREE from 'three';
import { TILE_H } from './RoundedTileFactory';

export const WALL_RADIUS = 3.92;
export const WALL_STEP_GAP = 0.018;
export const INTAKE_HALF_WIDTH = 1.22;
export const WALL_LIFT_DEPTH = 0.77;

const SLOT_HALF_DEPTH = (TILE_H + 0.13) / 2;

function rectangle(path: THREE.Path, x: number, z: number, halfWidth: number, halfDepth: number) {
  path.moveTo(x - halfWidth, -z - halfDepth);
  path.lineTo(x + halfWidth, -z - halfDepth);
  path.lineTo(x + halfWidth, -z + halfDepth);
  path.lineTo(x - halfWidth, -z + halfDepth);
  path.closePath();
}

/** 可见的升降台面、进牌斜边和四边出牌缝。 */
export class MachineDeck {
  readonly group = new THREE.Group();
  private readonly center = new THREE.Group();
  private readonly wallPlatforms: THREE.Mesh[] = [];
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly recess = new THREE.MeshBasicMaterial({ color: 0x040a09, side: THREE.BackSide });
  private readonly bevel = new THREE.MeshStandardMaterial({
    color: 0x34473e, roughness: 0.83, side: THREE.DoubleSide,
  });

  constructor(size: number, felt: THREE.Material, wallWidths: readonly number[], console: THREE.Group) {
    const top = new THREE.Shape();
    rectangle(top, 0, 0, size / 2, size / 2);
    const centerHole = new THREE.Path();
    rectangle(centerHole, 0, 0, INTAKE_HALF_WIDTH, INTAKE_HALF_WIDTH);
    top.holes.push(centerHole);

    wallWidths.forEach((width, side) => {
      const pivot = new THREE.Group();
      pivot.rotation.y = side * Math.PI / 2;
      this.group.add(pivot);
      const even = side % 2 === 0;
      const axis = new THREE.Vector3(0, 0, WALL_RADIUS).applyAxisAngle(
        new THREE.Vector3(0, 1, 0), pivot.rotation.y,
      );
      const slot = new THREE.Path();
      rectangle(slot, axis.x, axis.z, even ? width / 2 : SLOT_HALF_DEPTH,
        even ? SLOT_HALF_DEPTH : width / 2);
      top.holes.push(slot);

      const well = this.mesh(new THREE.BoxGeometry(width, 1.16, SLOT_HALF_DEPTH * 2), this.recess, pivot);
      well.position.set(0, -0.586, WALL_RADIUS);
      const platform = this.mesh(
        new THREE.BoxGeometry(width - 0.05, 0.1, SLOT_HALF_DEPTH * 2 - 0.05), felt, pivot,
      );
      platform.position.z = WALL_RADIUS;
      this.wallPlatforms.push(platform);
    });

    const surface = new THREE.ShapeGeometry(top);
    const uv = surface.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / size + 0.5, uv.getY(i) / size + 0.5);
    this.mesh(surface, felt).rotation.x = -Math.PI / 2;

    const intake = this.mesh(
      new THREE.BoxGeometry(INTAKE_HALF_WIDTH * 2, 1.26, INTAKE_HALF_WIDTH * 2), this.recess,
    );
    intake.position.y = -0.64;

    // A narrow sloped lip casts a shadow into the opening while the disc is lowered.
    const outer = INTAKE_HALF_WIDTH;
    const inner = outer - 0.17;
    const rim = new THREE.BufferGeometry();
    const positions = [];
    for (let side = 0; side < 4; side++) {
      const angle = side * Math.PI / 2;
      const axis = new THREE.Vector3(0, 1, 0);
      const corners = [
        new THREE.Vector3(-outer, 0, outer), new THREE.Vector3(outer, 0, outer),
        new THREE.Vector3(inner, -0.21, inner), new THREE.Vector3(-inner, -0.21, inner),
      ].map((corner) => corner.applyAxisAngle(axis, angle));
      for (const index of [0, 1, 2, 0, 2, 3]) positions.push(...corners[index].toArray());
    }
    rim.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    rim.computeVertexNormals();
    this.mesh(rim, this.bevel);

    this.group.add(this.center);
    const plate = this.mesh(
      new THREE.BoxGeometry((outer - 0.035) * 2, 0.14, (outer - 0.035) * 2), felt, this.center,
    );
    plate.position.y = -0.07;
    plate.castShadow = true;
    this.center.add(console);
    this.update(0, 0, false, 0);
  }

  update(plateOffset: number, wallRise: number, slotsOpen: boolean, vibration: number) {
    this.center.position.y = plateOffset + vibration;
    const y = slotsOpen ? -WALL_LIFT_DEPTH * (1 - wallRise) : 0;
    for (const platform of this.wallPlatforms) platform.position.y = y - 0.05;
  }

  dispose() {
    this.group.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    this.recess.dispose();
    this.bevel.dispose();
  }

  private mesh(geometry: THREE.BufferGeometry, material: THREE.Material, parent = this.group) {
    this.geometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}
