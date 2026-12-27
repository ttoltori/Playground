/** Small shared helpers for the tank game's visuals: quality flag, material cache, geometry merging. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pbr, rbox, worldUV, type MatOpts, type SurfaceName } from '../../platform/gfx';

export const quality = { mobile: false, shadows: true };

let cache = new Map<string, THREE.Material>();
export function resetMats(mobile = false, shadows = true) {
  cache = new Map();
  quality.mobile = mobile;
  quality.shadows = shadows;
}
export function cached<T extends THREE.Material>(key: string, make: () => T): T {
  let m = cache.get(key) as T | undefined;
  if (!m) cache.set(key, (m = make()));
  return m;
}
/** cached PBR surface material */
export const sm = (surface: SurfaceName, color: number, o: MatOpts = {}) =>
  cached(`${surface}|${color}|${JSON.stringify(o)}`, () => pbr(surface, color, { transparent: false, ...o }));
/** cached injection-moulded plastic */
export const plastic = (color: number, rough = 1.5) => sm('plastic', color, { roughness: rough });
/** cached plain standard material (small metal bits etc.) */
export const std = (color: number, roughness = 0.5, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  cached(`std|${color}|${roughness}|${metalness}|${JSON.stringify(extra)}`, () => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra }));
/** cached textured standard material */
export const textured = (key: string, map: () => THREE.Texture, p: THREE.MeshStandardMaterialParameters = {}) =>
  cached(`tex|${key}`, () => new THREE.MeshStandardMaterial({ map: map(), ...p }));

export interface Xf { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number }

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();

export function xform<T extends THREE.BufferGeometry>(g: T, t: Xf): T {
  E.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
  M.compose(P.set(t.x ?? 0, t.y ?? 0, t.z ?? 0), Q.setFromEuler(E), S.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1));
  g.applyMatrix4(M);
  return g;
}

/** Collects static geometry per material and emits one merged mesh for each (few draw calls). */
export class Bag {
  private map = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(mat: THREE.Material, geo: THREE.BufferGeometry, t: Xf = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    xform(g, t);
    // "swatch" materials are never rendered: their colour is baked into vertices of one shared material
    const tint = mat.userData.tint as THREE.Color | undefined;
    if (tint) {
      const col = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < col.length; i += 3) col.set([tint.r, tint.g, tint.b], i);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      mat = mat.userData.into as THREE.Material;
    }
    let l = this.map.get(mat);
    if (!l) this.map.set(mat, (l = []));
    l.push(g);
    return this;
  }
  /** bevelled box with world-scale UVs */
  box(mat: THREE.Material, w: number, h: number, d: number, t: Xf = {}, r = 0.02, metres = 2): this {
    return this.add(mat, worldUV(rbox(w, h, d, r, 1), metres), t);
  }
  /** cylinder along Y (rotate with t) */
  cyl(mat: THREE.Material, rt: number, rb: number, h: number, t: Xf = {}, seg = 12, open = false): this {
    return this.add(mat, new THREE.CylinderGeometry(rt, rb, h, quality.mobile ? Math.max(6, seg >> 1) : seg, 1, open), t);
  }
  tube(mat: THREE.Material, pts: [number, number, number][], r: number, seg = 16): this {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    return this.add(mat, new THREE.TubeGeometry(curve, quality.mobile ? seg >> 1 : seg, r, quality.mobile ? 4 : 6, false));
  }
  build(parent: THREE.Object3D, cast = true, receive = true): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [mat, list] of this.map) {
      const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!geo) continue;
      if (list.length > 1) for (const g of list) g.dispose();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = cast && quality.shadows;
      mesh.receiveShadow = receive && quality.shadows;
      parent.add(mesh);
      out.push(mesh);
    }
    this.map.clear();
    return out;
  }
}

/** lathe around Y from [radius, y] pairs */
export function lathe(prof: [number, number][], seg = 28) {
  return new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), quality.mobile ? Math.max(10, seg >> 1) : seg);
}
