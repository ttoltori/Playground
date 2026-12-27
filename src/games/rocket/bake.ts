/**
 * Static-mesh batching for the rocket game: collect many small painted parts, then emit ONE mesh
 * per material. Colours go into vertex attributes so a whole person / car / fence is a draw call or two.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldUV } from '../../platform/gfx';

export interface PartOpts {
  at?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
  color?: THREE.ColorRepresentation;
  /** re-project UVs in metres after placing (for tiling surfaces) */
  wuv?: boolean;
}

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Baker {
  private bins = new Map<THREE.Material, THREE.BufferGeometry[]>();

  /** `geo` is consumed (copied), so the same template may be added many times */
  add(material: THREE.Material, geo: THREE.BufferGeometry, o: PartOpts = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    E.set(...(o.rot ?? [0, 0, 0]));
    M.compose(P.set(...(o.at ?? [0, 0, 0])), Q.setFromEuler(E), S.set(...(o.scale ?? [1, 1, 1])));
    g.applyMatrix4(M);
    if (o.wuv) worldUV(g);
    const vc = (material as THREE.MeshStandardMaterial).vertexColors;
    if (vc) {
      const c = new THREE.Color(o.color ?? 0xffffff);
      const n = g.attributes.position!.count;
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    }
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && !(vc && k === 'color')) g.deleteAttribute(k);
    g.morphAttributes = {};
    let bin = this.bins.get(material);
    if (!bin) this.bins.set(material, (bin = []));
    bin.push(g);
    return this;
  }

  /** a cylinder rod between two points */
  rod(material: THREE.Material, a: [number, number, number], b: [number, number, number], r: number, color?: THREE.ColorRepresentation, seg = 8) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = d.length() || 1e-3;
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    E.setFromQuaternion(Q.setFromUnitVectors(UP, d.multiplyScalar(1 / len)));
    this.add(material, g, { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], rot: [E.x, E.y, E.z], color });
    g.dispose();
    return this;
  }

  build(parent: THREE.Object3D, shadows: { cast?: boolean; receive?: boolean } = {}) {
    const out: THREE.Mesh[] = [];
    for (const [material, list] of this.bins) {
      const geo = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (!geo) continue;
      const m = new THREE.Mesh(geo, material);
      m.castShadow = shadows.cast ?? true;
      m.receiveShadow = shadows.receive ?? true;
      parent.add(m);
      out.push(m);
    }
    this.bins.clear();
    return out;
  }
}
