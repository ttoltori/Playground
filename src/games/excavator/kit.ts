/** Geometry batching and excavator-only surfaces (soil, dirt heaps) on top of the shared gfx kit. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, makeSurface, rbox, worldUV, type SurfaceMaps } from '../../platform/gfx';

type V3 = [number, number, number];

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const ONE = new THREE.Vector3(1, 1, 1);

/**
 * Collects static parts and merges them into one mesh per material, so a detailed rigid body costs
 * only a handful of draw calls.
 */
export class Batch {
  private map = new Map<THREE.Material, THREE.BufferGeometry[]>();

  /** takes ownership of `geo` */
  add(geo: THREE.BufferGeometry, m: THREE.Material, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]) {
    tmpM.compose(tmpP.set(...pos), tmpQ.setFromEuler(tmpE.set(...rot)), ONE);
    return this.addM(geo, m, tmpM);
  }
  addM(geo: THREE.BufferGeometry, m: THREE.Material, matrix: THREE.Matrix4) {
    let g = geo;
    if (g.index) {
      g = g.toNonIndexed();
      geo.dispose();
    }
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    g.clearGroups();
    g.applyMatrix4(matrix);
    let l = this.map.get(m);
    if (!l) this.map.set(m, (l = []));
    l.push(g);
    return this;
  }
  /** bevelled, world-UV'd box */
  box(w: number, h: number, d: number, m: THREE.Material, pos: V3, rot: V3 = [0, 0, 0], r = 0.03) {
    return this.add(worldUV(rbox(w, h, d, r, 1)), m, pos, rot);
  }
  cyl(r: number, len: number, m: THREE.Material, pos: V3, axis: 'x' | 'y' | 'z' = 'y', seg = 14, r2 = r) {
    const rot: V3 = axis === 'x' ? [0, 0, -Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
    return this.add(worldUV(new THREE.CylinderGeometry(r2, r, len, seg)), m, pos, rot);
  }
  /** round tube through points (hoses, handrails) */
  tube(pts: V3[], r: number, m: THREE.Material, seg = 6, tension = 0.5) {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', tension);
    return this.add(new THREE.TubeGeometry(c, Math.max(8, pts.length * 6), r, seg, false), m);
  }
  build(parent: THREE.Object3D, cast = true, receive = true) {
    const out: THREE.Mesh[] = [];
    for (const [m, list] of this.map) {
      const geo = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = cast && !m.transparent;
      mesh.receiveShadow = receive;
      parent.add(mesh);
      out.push(mesh);
    }
    this.map.clear();
    return out;
  }
}

/** Side profile (z, y) extruded across x, centred; for boom, stick, counterweight etc. */
export function slab(pts: [number, number][], width: number, bevel = 0.025) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const b = Math.min(bevel, width * 0.3);
  const geo = new THREE.ExtrudeGeometry(s, { depth: width - b * 2, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 8 });
  geo.translate(0, 0, -(width - b * 2) / 2);
  geo.rotateY(-Math.PI / 2);
  return worldUV(geo);
}

let soilMaps: SurfaceMaps | null = null;
/** Crumbly excavated soil: lumps of clay, pebbles, damp patches. */
function soil(size: number) {
  if (!soilMaps) {
    soilMaps = makeSurface(size, (u, v) => {
      const big = fbm(u, v, 5, 4, 101);
      const clod = Math.abs(fbm(u, v, 18, 3, 57) - 0.5) * 2;
      const fine = fbm(u, v, 90, 2, 11);
      const peb = Math.max(0, Math.min(1, (fbm(u, v, 40, 2, 203) - 0.69) * 14));
      const t = big * 0.45 + clod * 0.3 + fine * 0.25;
      return {
        r: 92 + t * 135 + peb * 38, g: 64 + t * 108 + peb * 42, b: 40 + t * 78 + peb * 46,
        h: clod * 0.8 + fine * 0.35 + peb * 0.6 + big * 0.3,
        rough: 0.96 - peb * 0.15,
      };
    }, 5);
  }
  return soilMaps;
}

/** Soil material. With `worldUV` geometry, `repeat` = tiles per metre. */
export function soilMat(repeat: number, color: THREE.ColorRepresentation = 0xffffff, o: { roughness?: number; vertexColors?: boolean; bump?: number; size?: number } = {}) {
  const s = soil(o.size ?? 512);
  const [map, normalMap] = [s.map.clone(), s.normalMap.clone()];
  for (const t of [map, normalMap]) {
    t.repeat.set(repeat, repeat);
    t.needsUpdate = true;
  }
  const m = new THREE.MeshStandardMaterial({ color, map, normalMap, roughness: o.roughness ?? 0.95, metalness: 0, vertexColors: o.vertexColors });
  m.normalScale.setScalar(o.bump ?? 1);
  return m;
}

/** Per-vertex tint from world-space noise: breaks up texture tiling on big or lumpy surfaces. */
export function noiseColors(geo: THREE.BufferGeometry, scale: number, lo: number, hi: number, seed = 5, shade?: (x: number, y: number, z: number) => number) {
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const wrap = (v: number) => v - Math.floor(v);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = fbm(wrap(x / scale), wrap((z + y * 0.7) / scale), 6, 4, seed);
    let k = lo + (hi - lo) * Math.max(0, Math.min(1, (n - 0.3) * 2.5));
    if (shade) k *= shade(x, y, z);
    col[i * 3] = k;
    col[i * 3 + 1] = k * (0.985 + (k - 1) * 0.04);
    col[i * 3 + 2] = k * (0.97 + (k - 1) * 0.08);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/**
 * A lumpy mound of soil, base at y=0, height 1 (scale it). Elliptical plan `rx` x `rz`; `flat` widens
 * the top (heaped load) while 0 gives a free-standing spoil pile at its angle of repose.
 */
export function heapGeo(rx: number, rz: number, flat: number, seed: number, rings = 14, segs = 36) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const n = (a: number, b: number, s: number) => fbm((a + 10) / 16 % 1, (b + 10) / 16 % 1, 16, 3, s) - 0.5;
  for (let j = 0; j <= rings; j++) {
    const d = j / rings;
    for (let i = 0; i <= segs; i++) {
      const a = ((i % segs) / segs) * Math.PI * 2;
      const rim = 1 + n(Math.cos(a) * 2, Math.sin(a) * 2, seed) * 0.28 * d;
      let x = Math.cos(a) * d * rim, z = Math.sin(a) * d * rim;
      if (flat > 0) {
        // square off toward the walls of a bed or bucket
        const k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
        x = Math.cos(a) * d * k;
        z = Math.sin(a) * d * k;
      }
      const e = Math.max(Math.abs(x), Math.abs(z));
      const base = flat > 0 ? 1 - Math.pow(e, 4) * flat : 1 - Math.sqrt(d * d + 0.012) / Math.sqrt(1.012);
      const bumpy = n(x * 3.1, z * 3.1, seed + 3) * 0.3 + n(x * 7.3, z * 7.3, seed + 9) * 0.16;
      const y = Math.max(0, base + bumpy * Math.min(1, (1 - d) * 2.5 + flat * 0.4));
      pos.push(x * rx, j === rings && flat === 0 ? 0 : y, z * rz);
      uv.push(x * rx, z * rz);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * (segs + 1) + i, b = a + segs + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(idx);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Scatter clods/pebbles; `place(i)` returns position and size. */
export function scatter(n: number, m: THREE.Material, place: (i: number) => [number, number, number, number], squash = 0.7) {
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const mesh = new THREE.InstancedMesh(geo, m, n);
  const s = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const [x, y, z, r] = place(i);
    tmpQ.setFromEuler(tmpE.set(i * 2.1, i * 3.7, i * 1.3));
    tmpM.compose(tmpP.set(x, y, z), tmpQ, s.set(r, r * squash, r));
    mesh.setMatrixAt(i, tmpM);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}
