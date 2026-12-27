/** Small in-game helpers on top of the shared gfx kit: shared material cache, static mesh batching, lofts. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rbox, worldUV } from '../../platform/gfx';

const mats = new Map<string, THREE.Material>();
const geos = new Map<string, THREE.BufferGeometry>();

/** one material per key, shared by every mesh (and marked so per-rig disposal skips it) */
export function shared<T extends THREE.Material>(key: string, make: () => T): T {
  let m = mats.get(key);
  if (!m) {
    m = make();
    m.userData.shared = true;
    mats.set(key, m);
  }
  return m as T;
}

export function sharedGeo(key: string, make: () => THREE.BufferGeometry) {
  let g = geos.get(key);
  if (!g) {
    g = make();
    g.userData.shared = true;
    geos.set(key, g);
  }
  return g;
}

export function disposeShared() {
  for (const m of mats.values()) {
    const s = m as THREE.MeshStandardMaterial;
    s.map?.dispose();
    s.normalMap?.dispose();
    s.roughnessMap?.dispose();
    m.dispose();
  }
  for (const g of geos.values()) g.dispose();
  mats.clear();
  geos.clear();
}

/** canvas -> sRGB texture */
export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);

/** Collects static geometry and emits one mesh per material, keeping draw calls low. */
export class Batch {
  private map = new Map<THREE.Material, THREE.BufferGeometry[]>();

  /** `geo` is consumed (cloned as needed), placed at x,y,z with XYZ euler rotation */
  add(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, scale?: [number, number, number]) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    g.morphAttributes = {};
    _e.set(rx, ry, rz);
    _s.set(1, 1, 1);
    if (scale) _s.set(...scale);
    g.applyMatrix4(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s));
    let l = this.map.get(material);
    if (!l) this.map.set(material, (l = []));
    l.push(g);
    return this;
  }

  /** bevelled box with world-scale UVs */
  box(w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, r = 0.04, seg = 1) {
    // thin trim and seams: a bevel is invisible there and costs ~9x the triangles
    const g = worldUV(r <= 0.02 || Math.min(w, h, d) <= 0.06 ? new THREE.BoxGeometry(w, h, d) : rbox(w, h, d, r, seg));
    this.add(g, material, x, y, z, rx, ry, rz);
    g.dispose();
    return this;
  }

  cyl(rt: number, rb: number, h: number, material: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sides = 16) {
    const g = new THREE.CylinderGeometry(rt, rb, h, sides);
    this.add(g, material, x, y, z, rx, ry, rz);
    g.dispose();
    return this;
  }

  build(parent: THREE.Object3D, cast: boolean, receive: boolean) {
    for (const [material, list] of this.map) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const m = new THREE.Mesh(merged, material);
      m.castShadow = cast && !material.transparent;
      m.receiveShadow = receive;
      parent.add(m);
    }
    this.map.clear();
  }
}

export interface Station {
  x: number;
  /** half width */
  w: number;
  y0: number;
  y1: number;
}

/**
 * Smooth moulded shell lofted through cross-sections along X. UV: u = along x (0 first station .. 1
 * last), v = around the section (0 = +z skirt, 0.5 = top centre, 1 = -z skirt). `e` < 1 = boxier.
 */
export function loft(st: Station[], e = 0.55, around = 24): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const x0 = st[0].x, x1 = st[st.length - 1].x;
  const P = around + 1;
  for (const s of st)
    for (let j = 0; j < P; j++) {
      const a = (j / around) * Math.PI;
      const c = Math.cos(a), sn = Math.max(0, Math.sin(a));
      pos.push(s.x, s.y0 + (s.y1 - s.y0) * Math.pow(sn, e), s.w * Math.sign(c) * Math.pow(Math.abs(c), e));
      uv.push((s.x - x0) / (x1 - x0), j / around);
    }
  for (let i = 0; i < st.length - 1; i++)
    for (let j = 0; j < around; j++) {
      const a = i * P + j, b = a + 1, c = a + P, d = c + 1;
      // stations run towards +x; wind so normals face outwards
      idx.push(a, c, b, b, c, d);
    }
  // end caps + underside (duplicated vertices so edges stay crisp)
  const dup = (i: number) => {
    pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    uv.push(uv[i * 2], uv[i * 2 + 1]);
    return pos.length / 3 - 1;
  };
  for (const [ring, front] of [[0, false], [st.length - 1, true]] as const) {
    const v = Array.from({ length: P }, (_, j) => dup(ring * P + j));
    for (let j = 1; j < around; j++) idx.push(v[0], front ? v[j + 1] : v[j], front ? v[j] : v[j + 1]);
  }
  for (let i = 0; i < st.length - 1; i++) {
    const a = dup(i * P), b = dup(i * P + around), c = dup((i + 1) * P), d = dup((i + 1) * P + around);
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** flat plate from a top-view outline [x, z] (mirrored halves given explicitly), thickness t, bevelled */
export function plate(outline: [number, number][], t: number, bevel = 0.008): THREE.BufferGeometry {
  const s = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: t - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 6 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -(t - bevel * 2) / 2, 0);
  return g;
}
