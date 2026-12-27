/** Geometry batching helpers + the material library shared by everything in the crane scene. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mat, pbr, rbox, worldUV } from '../../platform/gfx';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

/** Collects static geometry per material and merges it into one mesh (one draw call) each. */
export class Batch {
  private lists = new Map<THREE.Material, THREE.BufferGeometry[]>();

  /** takes ownership of `geo` */
  add(m: THREE.Material, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    let g = geo;
    if (geo.index) {
      g = geo.toNonIndexed();
      geo.dispose();
    }
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    let l = this.lists.get(m);
    if (!l) this.lists.set(m, (l = []));
    l.push(g);
  }
  /** box with 1 m = 1 UV unit; `r` > 0 bevels it */
  box(m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, r = 0, rx = 0, ry = 0, rz = 0) {
    this.add(m, worldUV(r > 0 ? rbox(w, h, d, r, 1) : new THREE.BoxGeometry(w, h, d)), x, y, z, rx, ry, rz);
  }
  cyl(m: THREE.Material, rt: number, rb: number, h: number, x: number, y: number, z: number, seg = 12, rx = 0, ry = 0, rz = 0) {
    this.add(m, worldUV(new THREE.CylinderGeometry(rt, rb, h, seg)), x, y, z, rx, ry, rz);
  }
  /** round bar from a to b */
  rod(m: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 6) {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
    this.add(m, g, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  }
  build(parent: THREE.Object3D, cast: boolean, receive = true) {
    for (const [m, list] of this.lists) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, m);
      mesh.castShadow = cast && !m.transparent;
      mesh.receiveShadow = receive;
      parent.add(mesh);
    }
    this.lists.clear();
  }
}

/** Instanced lattice members: square tubes and round bars between two points. */
export class Lattice {
  private tubes: THREE.Matrix4[] = [];
  private bars: THREE.Matrix4[] = [];
  private q = new THREE.Quaternion();
  private make(a: THREE.Vector3, b: THREE.Vector3, t: number) {
    const d = b.clone().sub(a);
    const len = d.length();
    this.q.setFromUnitVectors(UP, d.divideScalar(len));
    return new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), this.q, V(t, len, t));
  }
  tube(a: THREE.Vector3, b: THREE.Vector3, t: number) {
    this.tubes.push(this.make(a, b, t));
  }
  bar(a: THREE.Vector3, b: THREE.Vector3, t: number) {
    this.bars.push(this.make(a, b, t));
  }
  build(parent: THREE.Object3D, m: THREE.Material, cast: boolean) {
    const sets: [THREE.Matrix4[], THREE.BufferGeometry][] = [
      [this.tubes, new THREE.BoxGeometry(1, 1, 1)],
      [this.bars, new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1, true)],
    ];
    for (const [list, geo] of sets) {
      if (!list.length) {
        geo.dispose();
        continue;
      }
      const im = new THREE.InstancedMesh(geo, m, list.length);
      list.forEach((mx, i) => im.setMatrixAt(i, mx));
      im.castShadow = cast;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      parent.add(im);
    }
  }
}

const make = () => ({
  steel: mat.steel(0x8d949c, { roughness: 1 }),
  darkSteel: mat.steel(0x3c4148, { roughness: 1.1 }),
  galv: mat.steel(0xbfc6cc, { roughness: 1.2 }),
  chrome: mat.chrome(),
  rubber: mat.rubber(),
  rust: mat.rust(),
  dark: mat.paint(0x25282d),
  white: mat.paint(0xe6e8ea),
  red: mat.paint(0xc22a1e),
  orange: mat.wornPaint(0xe8741c, { repeat: 1.6, envMapIntensity: 1.8 }),
  orangeClean: mat.paint(0xef7d17),
  yellow: mat.paint(0xf0b414),
  blue: mat.paint(0x2a5fae),
  green: mat.paint(0x3c7d52),
  concrete: pbr('concrete', 0xc9c4bb, { repeat: 0.6, bump: 0.45 }),
  concreteDark: pbr('concrete', 0x77736d, { repeat: 0.5, bump: 0.5 }),
  concreteWarm: pbr('concrete', 0xb4ab9c, { repeat: 0.6, bump: 0.5 }),
  wood: mat.wood(0xcfa877),
  plywood: mat.wood(0xc08a4e, { repeat: 0.7 }),
  glass: mat.glass(0x9fc8dc, 0.34),
});
export type Mats = ReturnType<typeof make>;
let lib: Mats | null = null;
/** shared materials for the running game (create after applyLook) */
export const M = (): Mats => (lib ??= make());
export const resetMats = () => {
  lib = null;
};
