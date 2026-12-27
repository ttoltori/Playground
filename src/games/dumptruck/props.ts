/** Visual meshes for the machines, people and loose material on the site. No gameplay here. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, mat } from '../../platform/gfx';
import { Kit, wuv, type MachineMats } from './kit';

// ------------------------------------------------------------------ wheels
export interface WheelGeo {
  tyre: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  hub: THREE.BufferGeometry;
}

/**
 * Treaded truck wheel on the X axis, total width `width`; `dual` = two tyres side by side.
 * `side` (+1/-1) is the outer face that gets the dish, hub and nuts.
 */
export function wheelGeo(radius: number, width: number, side: number, dual: boolean, low: boolean): WheelGeo {
  const tyres: THREE.BufferGeometry[] = [];
  const tw = dual ? width * 0.46 : width;
  const offs = dual ? [-(width - tw) / 2, (width - tw) / 2] : [0];
  const R = radius - 0.03, rimR = radius * 0.6, hw = tw / 2, sh = tw * 0.2;
  const prof = [[rimR, -hw * 0.8], [rimR + 0.05, -hw], [R - sh, -hw * 1.02], [R - sh * 0.35, -hw * 0.94], [R, -hw + sh * 0.7], [R, hw - sh * 0.7], [R - sh * 0.35, hw * 0.94], [R - sh, hw * 1.02], [rimR + 0.05, hw], [rimR, hw * 0.8]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const m4 = new THREE.Matrix4();
  for (const o of offs) {
    const t = new THREE.LatheGeometry(prof, low ? 18 : 30).toNonIndexed();
    t.rotateZ(-Math.PI / 2);
    t.translate(o, 0, 0);
    tyres.push(t);
    const n = low ? 16 : 26;
    for (let i = 0; i < n; i++) {
      for (const k of [-1, 1]) {
        const b = new THREE.BoxGeometry(tw * 0.4, 0.05, ((Math.PI * 2 * R) / n) * 0.55).toNonIndexed();
        b.applyMatrix4(m4.makeRotationY(k * 0.35));
        b.translate(o + k * tw * 0.21, R + 0.005, 0);
        b.applyMatrix4(m4.makeRotationX(((i + (k > 0 ? 0.5 : 0)) / n) * Math.PI * 2));
        tyres.push(b);
      }
    }
  }
  const rims: THREE.BufferGeometry[] = [];
  const hubs: THREE.BufferGeometry[] = [];
  const cyl = (list: THREE.BufferGeometry[], r0: number, r1: number, h: number, x: number, seg: number, y = 0, z = 0) => {
    const g = new THREE.CylinderGeometry(r0, r1, h, seg).toNonIndexed();
    g.rotateZ((-side * Math.PI) / 2); // +Y -> outward
    g.translate(x, y, z);
    list.push(g);
  };
  const out = side * (width / 2);
  cyl(rims, rimR, rimR, width * 0.86, 0, low ? 14 : 24);
  cyl(rims, rimR * 0.96, rimR * 1.04, 0.05, out - side * 0.02, low ? 14 : 24);
  cyl(hubs, rimR * 0.78, rimR * 0.82, 0.03, out, low ? 14 : 24);
  cyl(rims, rimR * 0.34, rimR * 0.6, 0.09, out + side * 0.03, 16);
  cyl(hubs, rimR * 0.16, rimR * 0.24, 0.14, out + side * 0.08, 10);
  for (let i = 0; i < (low ? 6 : 10); i++) {
    const a = (i / (low ? 6 : 10)) * Math.PI * 2;
    cyl(rims, 0.028, 0.028, 0.07, out + side * 0.04, 6, Math.cos(a) * rimR * 0.66, Math.sin(a) * rimR * 0.66);
    if (!low) cyl(hubs, 0.05, 0.05, 0.02, out + side * 0.01, 8, Math.cos(a + 0.31) * rimR * 0.5, Math.sin(a + 0.31) * rimR * 0.5);
  }
  const merge = (l: THREE.BufferGeometry[]) => {
    for (const g of l) g.clearGroups();
    const out2 = mergeGeometries(l, false)!;
    for (const g of l) g.dispose();
    return out2;
  };
  return { tyre: merge(tyres), rim: merge(rims), hub: merge(hubs) };
}

export function addWheel(kit: Kit, m: MachineMats, w: WheelGeo, x: number, y: number, z: number) {
  kit.add(m.rubber, w.tyre, x, y, z).add(m.steel, w.rim, x, y, z).add(m.frame, w.hub, x, y, z);
}

// ------------------------------------------------------------------ loose material
/**
 * Lumpy conical heap, radius ~1, height 1 centred on the origin (same transform as a ConeGeometry(1,1)).
 */
export function heapGeo(seed: number, segs = 40, rings = 14): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings; // 0 apex -> 1 base
    for (let i = 0; i <= segs; i++) {
      const a = ((i % segs) / segs) * Math.PI * 2;
      const lump = fbm((i % segs) / segs, t * 0.7, 9, 4, seed) - 0.5;
      const r = t * (1 + lump * 0.55);
      const y = 0.5 - Math.pow(t, 1.15) + lump * 0.28 * Math.sin(Math.PI * Math.min(1, t * 1.1)) - (t < 0.15 ? (0.15 - t) * 0.5 : 0);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      pos.push(x, j === rings ? -0.52 : y, z);
      uv.push(x, z);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * (segs + 1) + i, b = a + segs + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Soil mounded in the truck bed: fills a unit box (-0.5..0.5), crown along the middle. */
export function loadGeo(): THREE.BufferGeometry {
  const nx = 22, nz = 40;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nz; j++) {
    const v = j / nz;
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      const cx = 1 - Math.pow(Math.abs(u * 2 - 1), 2.2);
      const cz = 1 - Math.pow(Math.abs(v * 2 - 1), 4);
      const humps = 0.86 + 0.14 * Math.cos((v - 0.5) * Math.PI * 4.4);
      const n = fbm(u * 0.5, v, 12, 4, 33) - 0.5;
      const h = 0.45 + 0.5 * cx * cz * humps + n * 0.42;
      pos.push(u - 0.5, Math.min(1.04, h) - 0.5, v - 0.5);
      uv.push(u * 2, v * 4);
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + nx + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** irregular boulder, radius ~1 */
export function rockGeo(seed: number, detail = 2): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // deterministic per position so shared corners stay welded
    const k = Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 2.7 + seed * 2) + Math.sin(v.z * 4.3 + seed * 3) * 0.7;
    const k2 = Math.sin((v.x + v.z) * 7.3 + seed) * Math.sin(v.y * 6.1 - seed) * 0.35;
    v.multiplyScalar(1 + 0.2 * k + 0.2 * k2);
    p.setXYZ(i, v.x, v.y, v.z);
    uv.setXY(i, (v.x + v.z) * 0.45, v.y * 0.6 + v.z * 0.2);
  }
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ traffic cone
export function coneGeo(): THREE.BufferGeometry {
  const orange = new THREE.Color(0xff5a0a), white = new THREE.Color(0xf2f2ec), black = new THREE.Color(0x1a1a1a);
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, c: THREE.Color, y: number) => {
    const n = g.index ? g.toNonIndexed() : g;
    n.translate(0, y, 0);
    n.clearGroups();
    const col = new Float32Array(n.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
    n.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(n);
  };
  const rad = (y: number) => 0.24 - (0.19 * (y + 0.3)) / 0.66;
  const band = (y0: number, y1: number, c: THREE.Color) => add(new THREE.CylinderGeometry(rad(y1), rad(y0), y1 - y0, 14, 1, true), c, (y0 + y1) / 2);
  add(new THREE.BoxGeometry(0.58, 0.06, 0.58), black, -0.33);
  band(-0.3, -0.1, orange);
  band(-0.1, 0.02, white);
  band(0.02, 0.14, orange);
  band(0.14, 0.22, white);
  band(0.22, 0.36, orange);
  add(new THREE.CircleGeometry(rad(0.36), 14).rotateX(-Math.PI / 2), orange, 0.36);
  return mergeGeometries(parts, false)!;
}

// ------------------------------------------------------------------ site vehicles and people
/** wheel loader; footprint about 3.2 x 6.8 m, +Z = bucket */
export function loaderMesh(m: MachineMats, low: boolean): THREE.Group {
  const g = new THREE.Group();
  const k = new Kit();
  // frame halves and articulation joint
  k.box(m.frame, 1.5, 0.55, 2.2, 0, 1.05, -1.25, 0.08).box(m.frame, 1.2, 0.5, 1.6, 0, 1.05, 1.2, 0.08);
  k.cyl(m.steel, 0.14, 0.14, 0.9, 0, 1.05, 0.15);
  // engine hood + counterweight
  k.profile(m.yellow, [[-2.95, 1.2], [-1.1, 1.2], [-1.1, 2.35], [-2.2, 2.3], [-2.9, 2.0]], -1.0, 1.0, 0.1);
  k.box(m.yellowDk, 2.3, 0.75, 0.55, 0, 1.3, -2.95, 0.22);
  for (let i = 0; i < 7; i++) k.box(m.black, 0.03, 0.55, 0.05, -0.6 + i * 0.2, 1.75, -2.97, 0.01);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.box(m.black, 0.02, 0.05, 0.8, s * 1.01, 1.55 + i * 0.12, -2.0, 0.005);
  k.cyl(m.black, 0.11, 0.11, 0.9, 0.6, 2.75, -1.6).cyl(m.steel, 0.13, 0.13, 0.12, 0.6, 3.22, -1.6);
  // cab: posts, glass, roof
  k.box(m.yellow, 1.7, 0.5, 1.45, 0, 1.75, -0.35, 0.08);
  for (const x of [-0.8, 0.8]) for (const z of [-1.0, 0.3]) k.box(m.frame, 0.09, 1.2, 0.09, x, 2.55, z);
  k.box(m.glass, 1.52, 1.08, 0.03, 0, 2.55, 0.31).box(m.glass, 1.52, 1.08, 0.03, 0, 2.55, -1.01);
  k.box(m.glass, 0.03, 1.08, 1.22, 0.81, 2.55, -0.35).box(m.glass, 0.03, 1.08, 1.22, -0.81, 2.55, -0.35);
  k.box(m.yellow, 1.95, 0.18, 1.65, 0, 3.22, -0.35, 0.08);
  k.box(m.black, 0.5, 0.1, 0.5, 0, 2.05, -0.6).box(m.black, 0.5, 0.6, 0.12, 0, 2.35, -0.85);
  k.cyl(m.lampA, 0.1, 0.11, 0.14, -0.6, 3.4, -0.6);
  for (const x of [-0.65, 0.65]) k.box(m.black, 0.22, 0.14, 0.1, x, 3.16, 0.52).box(m.lampW, 0.17, 0.09, 0.02, x, 3.16, 0.58);
  // steps and rails
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) k.box(m.steel, 0.3, 0.04, 0.45, s * 1.05, 0.62 + i * 0.36, -0.15, 0.01);
    k.rod(m.steel, 0.025, [s * 1.15, 1.4, 0.25], [s * 0.98, 2.7, 0.3]);
    // fenders
    k.box(m.yellow, 0.62, 0.09, 1.5, s * 1.3, 1.95, -1.6, 0.04).box(m.black, 0.62, 0.07, 1.3, s * 1.3, 1.92, 1.5, 0.03);
    // boom arms, rams
    k.rod(m.yellow, 0.14, [s * 0.62, 1.75, 0.6], [s * 0.72, 1.15, 2.85], 8);
    k.rod(m.frame, 0.09, [s * 0.45, 1.0, 0.95], [s * 0.55, 1.25, 1.7]).rod(m.chrome, 0.055, [s * 0.55, 1.25, 1.7], [s * 0.64, 1.45, 2.35]);
    k.rod(m.black, 0.022, [s * 0.5, 1.9, 0.45], [s * 0.66, 1.55, 2.1], 5);
    k.box(m.yellowDk, 0.14, 0.7, 0.3, s * 0.62, 1.5, 0.65, 0.04);
  }
  // bucket
  const bucket: [number, number][] = [[2.72, 1.45], [2.84, 1.45], [2.84, 0.62], [3.05, 0.42], [3.8, 0.36], [3.8, 0.28], [3.0, 0.28], [2.72, 0.55]];
  k.profile(m.bare, bucket, -1.5, 1.5, 0);
  for (const s of [-1, 1]) k.profile(m.bare, [[2.72, 1.45], [3.0, 1.45], [3.8, 0.34], [3.0, 0.28], [2.72, 0.55]], s * 1.5 - 0.04, s * 1.5 + 0.04, 0);
  for (let i = 0; i < 7; i++) k.box(m.steel, 0.14, 0.07, 0.26, -1.32 + i * 0.44, 0.31, 3.9, 0.02);
  const wg = wheelGeo(0.9, 0.7, 1, false, low), wg2 = wheelGeo(0.9, 0.7, -1, false, low);
  for (const s of [-1, 1]) for (const z of [-1.6, 1.5]) addWheel(k, m, s > 0 ? wg : wg2, s * 1.3, 0.9, z);
  k.build(g);
  return g;
}

/** tracked excavator for the background, +Z = arm */
export function excavatorMesh(m: MachineMats): THREE.Group {
  const g = new THREE.Group();
  const k = new Kit();
  for (const s of [-1, 1]) {
    k.box(m.rubber, 0.6, 0.85, 4.4, s * 1.15, 0.45, 0, 0.4);
    for (let i = 0; i < 18; i++) k.box(m.black, 0.64, 0.05, 0.12, s * 1.15, 0.9, -1.9 + i * 0.22, 0.01);
    for (const z of [-1.7, -0.55, 0.55, 1.7]) k.cyl(m.frame, 0.28, 0.28, 0.64, s * 1.15, 0.42, z, 0, 0, Math.PI / 2);
  }
  k.box(m.frame, 1.8, 0.4, 1.8, 0, 0.8, 0).cyl(m.steel, 0.8, 0.8, 0.25, 0, 1.05, 0, 0, 0, 0, 20);
  k.box(m.yellow, 2.7, 1.0, 2.9, 0, 1.7, -0.5, 0.25).box(m.yellowDk, 2.75, 0.8, 0.8, 0, 1.6, -2.1, 0.35);
  for (const x of [0.4, 1.3]) for (const z of [0, 1.2]) k.box(m.frame, 0.07, 1.25, 0.07, x, 2.8, z);
  k.box(m.glass, 0.85, 1.15, 0.03, 0.85, 2.8, 1.22).box(m.glass, 0.03, 1.15, 1.15, 1.33, 2.8, 0.6).box(m.yellow, 1.05, 0.14, 1.35, 0.85, 3.45, 0.6, 0.06);
  k.rod(m.yellow, 0.22, [-0.3, 1.7, 0.6], [-0.3, 4.4, 2.9], 8).rod(m.yellow, 0.16, [-0.3, 4.4, 2.9], [-0.3, 1.6, 4.8], 8);
  k.rod(m.frame, 0.11, [-0.3, 1.5, 1.4], [-0.3, 2.7, 1.9]).rod(m.chrome, 0.07, [-0.3, 2.7, 1.9], [-0.3, 3.4, 2.2]);
  k.rod(m.frame, 0.09, [-0.3, 4.6, 2.4], [-0.3, 4.3, 3.6]).rod(m.chrome, 0.06, [-0.3, 4.3, 3.6], [-0.3, 3.2, 4.3]);
  k.profile(m.bare, [[4.3, 1.8], [5.3, 1.7], [5.6, 0.7], [5.0, 0.5], [4.3, 1.0]], -0.9, 0.3, 0.04);
  for (let i = 0; i < 4; i++) k.box(m.steel, 0.1, 0.28, 0.08, -0.72 + i * 0.3, 0.45, 5.1, 0.01);
  k.build(g);
  return g;
}

/** site pickup, footprint 2.0 x 4.8 m, +Z = front */
export function pickupMesh(m: MachineMats, low: boolean): THREE.Group {
  const g = new THREE.Group();
  const k = new Kit();
  const stripe = wuv(mat.paint(0xff6f00, { repeat: 1 }));
  k.box(m.frame, 1.7, 0.25, 4.5, 0, 0.62, 0);
  // nose and cab
  k.profile(m.white, [[-0.2, 0.7], [2.38, 0.7], [2.38, 1.25], [2.2, 1.42], [1.45, 1.52], [-0.2, 1.52]], -0.98, 0.98, 0.08);
  k.profile(m.glass, [[-0.15, 1.52], [1.42, 1.52], [0.95, 2.1], [-0.1, 2.1]], -0.9, 0.9, 0.02);
  k.box(m.white, 1.86, 0.1, 1.2, 0, 2.14, 0.42, 0.04);
  for (const s of [-1, 1]) {
    k.rod(m.white, 0.045, [s * 0.9, 1.5, 1.45], [s * 0.9, 2.12, 0.95]).rod(m.white, 0.05, [s * 0.9, 1.5, 0.35], [s * 0.9, 2.12, 0.35]).rod(m.white, 0.06, [s * 0.9, 1.5, -0.14], [s * 0.9, 2.12, -0.12]);
    // bed sides
    k.box(m.white, 0.12, 0.62, 2.1, s * 0.93, 1.08, -1.3, 0.05);
    k.box(stripe, 0.02, 0.16, 4.5, s * 1.0, 1.05, 0.02, 0.005);
    k.box(m.black, 0.18, 0.16, 0.24, s * 1.08, 1.58, 1.35, 0.04);
    k.box(m.lampW, 0.34, 0.18, 0.03, s * 0.66, 1.16, 2.4, 0.01).box(m.lampR, 0.18, 0.3, 0.03, s * 0.84, 1.15, -2.38, 0.01);
    k.box(m.black, 0.02, 0.04, 0.18, s * 0.995, 1.36, 0.6, 0.005);
  }
  k.box(m.white, 1.86, 0.62, 0.12, 0, 1.08, -2.33, 0.05).box(m.bare, 1.8, 0.08, 2.1, 0, 0.8, -1.3);
  k.box(m.black, 2.0, 0.24, 0.2, 0, 0.66, 2.36, 0.06).box(m.black, 2.0, 0.18, 0.2, 0, 0.66, -2.34, 0.05);
  for (let i = 0; i < 4; i++) k.box(m.chrome, 0.8, 0.03, 0.02, 0, 0.98 + i * 0.09, 2.42, 0.005);
  k.box(m.black, 0.62, 0.08, 0.3, 0, 2.23, 0.42).box(m.lampA, 0.5, 0.14, 0.24, 0, 2.3, 0.42, 0.05);
  const wg = wheelGeo(0.45, 0.3, 1, false, low), wg2 = wheelGeo(0.45, 0.3, -1, false, low);
  for (const s of [-1, 1]) for (const z of [-1.5, 1.5]) {
    addWheel(k, m, s > 0 ? wg : wg2, s * 0.9, 0.45, z);
    k.add(m.black, new THREE.TorusGeometry(0.52, 0.06, 6, 14, Math.PI), s * 0.98, 0.47, z, 0, Math.PI / 2, 0);
  }
  k.build(g);
  return g;
}

/** site worker in hi-vis; about 1.9 m tall, faces +Z */
export function workerMesh(): THREE.Group {
  const g = new THREE.Group();
  const k = new Kit();
  const vest = wuv(mat.fabric(0xff6a00, { repeat: 4 })), shirt = wuv(mat.fabric(0x5b6b7c, { repeat: 4 })), pants = wuv(mat.fabric(0x2c3a52, { repeat: 4 }));
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9a07a, roughness: 0.6 });
  const hat = wuv(mat.plastic(0xffd400));
  const boot = wuv(mat.plastic(0x3a2b1e, { roughness: 1.8 }));
  const refl = new THREE.MeshStandardMaterial({ color: 0xe8efe8, emissive: 0x8a948a, roughness: 0.2, metalness: 0.5 });
  const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 3, 10);
  for (const s of [-1, 1]) {
    k.add(pants, cap(0.11, 0.6), s * 0.13, 0.5, 0);
    k.box(boot, 0.2, 0.14, 0.34, s * 0.13, 0.08, 0.05, 0.06);
    k.add(shirt, cap(0.075, 0.5), s * 0.34, 1.12, 0, 0, 0, s * 0.14);
    k.add(skin, new THREE.SphereGeometry(0.07, 8, 6), s * 0.39, 0.78, 0);
  }
  k.add(vest, cap(0.22, 0.34), 0, 1.16, 0);
  k.add(refl, new THREE.CylinderGeometry(0.228, 0.228, 0.06, 14, 1, true), 0, 1.08, 0);
  k.add(refl, new THREE.CylinderGeometry(0.228, 0.228, 0.05, 14, 1, true), 0, 1.24, 0);
  k.add(skin, new THREE.SphereGeometry(0.16, 14, 10), 0, 1.6, 0);
  k.add(hat, new THREE.SphereGeometry(0.19, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), 0, 1.66, 0);
  k.cyl(hat, 0.22, 0.22, 0.025, 0, 1.665, 0.02, 0, 0, 0, 16);
  k.build(g);
  return g;
}
