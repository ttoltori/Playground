/** Ground, the concrete frame buildings, site dressing and the city around the site (all static). */
import * as THREE from 'three';
import { contactShadow, decal, fbm, mat, pbr } from '../../platform/gfx';
import { Batch, Lattice, M, V } from './build';
import { KINDS, type BlockSpec, type LevelDef } from './levels';
import { blotchTexture, facade, netTexture, signTexture, stagingTexture, trackTexture } from './textures';

const rand = (i: number) => {
  const s = Math.sin(i * 127.1 + 31.7) * 43758.5453;
  return s - Math.floor(s);
};

function flat(parent: THREE.Object3D, m: THREE.Material, w: number, d: number, x: number, z: number, y: number, ry = 0) {
  const q = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
  q.rotation.set(-Math.PI / 2, 0, ry);
  q.position.set(x, y, z);
  q.receiveShadow = true;
  parent.add(q);
  return q;
}
const decalMat = (map: THREE.Texture, color: number, opacity = 1, order = -1) =>
  new THREE.MeshStandardMaterial({ map, color, opacity, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: order, polygonOffsetUnits: order });

// ------------------------------------------------------------------ ground
export function buildGround(parent: THREE.Group, level: LevelDef, low: boolean) {
  const seg = low ? 50 : 120;
  const geo = new THREE.PlaneGeometry(500, 500, seg, seg);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / 500 + 0.5, v = pos.getY(i) / 500 + 0.5;
    const big = fbm(u, v, 24, 3, 5), mid = fbm(u, v, 60, 2, 9);
    const k = 0.62 + big * 0.55 + mid * 0.22;
    col[i * 3] = k;
    col[i * 3 + 1] = k * (0.97 + mid * 0.06);
    col[i * 3 + 2] = k * (0.95 + mid * 0.1);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const dirt = pbr('dirt', 0xd9d2c8, { repeat: 500 / 9, bump: 0.6 });
  dirt.vertexColors = true;
  const ground = new THREE.Mesh(geo, dirt);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  parent.add(ground);

  const blot = blotchTexture();
  const gravel = decalMat(blot, 0x8d857a, 0.5);
  const mud = decalMat(blot, 0x5a4330, 0.4);
  const pale = decalMat(blot, 0xc4b397, 0.35);
  const water = new THREE.MeshStandardMaterial({ map: blot, color: 0x3a3630, transparent: true, opacity: 0.8, roughness: 0.04, metalness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (let i = 0; i < (low ? 24 : 60); i++) {
    const a = rand(i) * Math.PI * 2, d = 4 + rand(i + 99) * 46;
    const s = 4 + rand(i + 7) * 11;
    const m = i % 9 === 8 ? water : [gravel, mud, pale][i % 3];
    const sz = m === water ? s * 0.45 : s;
    flat(parent, m, sz, sz * (0.5 + rand(i + 3) * 0.6), Math.cos(a) * d, Math.sin(a) * d, 0.006 + (i % 5) * 0.001, rand(i + 5) * 6);
  }
  // haul road ruts
  const track = trackTexture();
  const ruts: [number, number, number, number][] = [[-4, 36, 70, 0.06], [-31, -4, 62, 1.62], [6, -36, 66, -0.05], [-20, -22, 30, -0.75], [33, 24, 30, -1.1]];
  for (const [x, z, len, ry] of ruts) {
    const t = track.clone();
    t.repeat.set(len / 9, 1);
    t.needsUpdate = true;
    flat(parent, decalMat(t, 0xffffff, 0.9, -2), len, 2.6, x, z, 0.013, ry);
  }
  // cast slab around the crane foundation
  const slab = pbr('concrete', 0xaaa49a, { repeat: 9 / 3 });
  slab.polygonOffset = true;
  slab.polygonOffsetFactor = -3;
  flat(parent, slab, 9, 9, 0, 0, 0.02);
  for (const b of level.blocks) {
    flat(parent, decalMat(blot, 0x8b857b, 0.95, -3), b.w * 1.7, b.d * 1.7, b.x, b.z, 0.018);
    if (low) {
      const c = contactShadow(b.w * 1.25, b.d * 1.25, 0.5);
      c.position.set(b.x, 0.03, b.z);
      parent.add(c);
    }
  }
}

export function buildStaging(parent: THREE.Group, level: LevelDef, shadows: boolean) {
  const paint = decalMat(stagingTexture(), 0xffffff, 0.95, -4);
  for (const l of level.loads) {
    const k = KINDS[l.kind];
    const s = Math.max(k.w, k.d) + 1.4;
    flat(parent, paint, s, s, l.x, l.z, 0.025);
    if (!shadows) {
      const c = contactShadow(k.w * 1.4, k.d * 1.6 + 0.4, 0.35);
      c.position.set(l.x, 0.035, l.z);
      c.rotation.z = l.yaw * -1;
      parent.add(c);
    }
  }
}

// ------------------------------------------------------------------ concrete frame under construction
export function buildBuilding(parent: THREE.Group, bl: BlockSpec, all: BlockSpec[], shadows: boolean, low: boolean) {
  const m = M();
  const b = new Batch();
  const lat = new Lattice();
  const { x, z, w, d, h } = bl;
  // start above any lower block this one stands inside of
  let y0 = 0;
  for (const o of all) {
    if (o !== bl && o.kind === 'building' && o.h < h && Math.abs(o.x - x) <= (o.w - w) / 2 + 1e-3 && Math.abs(o.z - z) <= (o.d - d) / 2 + 1e-3) y0 = Math.max(y0, o.h);
  }
  const floors = Math.max(1, Math.round((h - y0) / 3.2));
  const fh = (h - y0) / floors;
  // the face toward the crane carries the scaffold, inside the collision footprint
  const alongX = Math.abs(z) > Math.abs(x); // scaffold face normal is +-Z
  const s = alongX ? -Math.sign(z) || 1 : -Math.sign(x) || 1;
  const rec = 0.85;
  const fw = w - (alongX ? 0 : rec), fd = d - (alongX ? rec : 0);
  const fx = x - (alongX ? 0 : (s * rec) / 2), fz = z - (alongX ? (s * rec) / 2 : 0);

  for (let i = 1; i <= floors; i++) {
    const y = y0 + i * fh;
    if (i === floors) {
      b.box(m.concrete, w, 0.32, d, x, y - 0.16, z);
    } else b.box(m.concrete, fw, 0.28, fd, fx, y - 0.14, fz);
  }
  if (y0 === 0) b.box(m.concreteDark, w, 0.1, d, x, 0.05, z);
  // columns on a ~4 m grid around the perimeter
  const nx = Math.max(1, Math.round(fw / 4)), nz = Math.max(1, Math.round(fd / 4));
  const cw = 0.45;
  const cols: [number, number][] = [];
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    if (i > 0 && i < nx && j > 0 && j < nz) continue;
    cols.push([fx - fw / 2 + cw / 2 + (i / nx) * (fw - cw), fz - fd / 2 + cw / 2 + (j / nz) * (fd - cw)]);
  }
  for (const [cx, cz] of cols) b.box(m.concrete, cw, h - y0 - 0.3, cw, cx, y0 + (h - y0 - 0.3) / 2, cz);
  // inner core walls (keeps the floors from being see-through) with openings
  const iw = Math.max(0.8, fw - 3), id = Math.max(0.8, fd - 3);
  b.box(m.concreteDark, iw, h - y0 - 0.3, id, fx, y0 + (h - y0 - 0.3) / 2, fz);
  const hole = mat.paint(0x14161a);
  for (let f = 0; f < floors; f++) {
    const y = y0 + f * fh + fh * 0.44;
    for (let i = 0; i < Math.floor(iw / 2.4); i++) for (const sd of [-1, 1]) b.box(hole, 1.0, fh * 0.6, 0.04, fx - iw / 2 + 1.3 + i * 2.4, y, fz + sd * (id / 2 + 0.01));
    for (let j = 0; j < Math.floor(id / 2.4); j++) for (const sd of [-1, 1]) b.box(hole, 0.04, fh * 0.6, 1.0, fx + sd * (iw / 2 + 0.01), y, fz - id / 2 + 1.3 + j * 2.4);
    // perimeter bays: block infill, plywood forms or guard rails
    const bays: [number, number, number, boolean][] = [];
    for (let i = 0; i < nx; i++) for (const sd of [-1, 1]) bays.push([fx - fw / 2 + ((i + 0.5) / nx) * fw, fz + sd * (fd / 2 - 0.12), fw / nx - cw, true]);
    for (let j = 0; j < nz; j++) for (const sd of [-1, 1]) bays.push([fx + sd * (fw / 2 - 0.12), fz - fd / 2 + ((j + 0.5) / nz) * fd, fd / nz - cw, false]);
    bays.forEach(([bx, bz, len, xAxis], k) => {
      const r = rand(k * 13 + f * 71 + x * 3 + z);
      const base = y0 + f * fh;
      const box = (mm: THREE.Material, hh: number, yy: number, th: number, frac = 1) =>
        b.box(mm, xAxis ? len * frac : th, hh, xAxis ? th : len * frac, bx, base + yy, bz);
      const clear = fh - 0.3;
      if (r < 0.28) {
        box(m.concreteWarm, clear * 0.36, clear * 0.18, 0.18);
        box(m.concreteWarm, clear, clear / 2, 0.18, 0.22);
      } else if (r < 0.42) {
        box(m.plywood, clear * 0.9, clear * 0.45, 0.06, 0.92);
        for (const yy of [0.2, 0.55, 0.8]) box(m.steel, 0.09, clear * yy, 0.14, 0.96);
      } else {
        for (const yy of [0.55, 1.05]) box(m.orangeClean, 0.05, yy, 0.05);
        if (r > 0.75) {
          // steel shores propping the slab above
          for (const q of [-0.3, 0, 0.3]) {
            const px = bx + (xAxis ? q * len : -Math.sign(bx - fx) * 0.5), pz = bz + (xAxis ? -Math.sign(bz - fz) * 0.5 : q * len);
            lat.bar(V(px, base, pz), V(px, base + clear, pz), 0.08);
          }
        }
      }
    });
  }

  // scaffold on the crane-facing side
  const len = alongX ? w : d;
  const face = (alongX ? z + (s * d) / 2 : x + (s * w) / 2);
  const P = (u: number, y: number, depth: number) => (alongX ? V(x + u, y, face - s * depth) : V(face - s * depth, y, z + u));
  const bays = Math.max(1, Math.round(len / 2));
  const top = h - 0.36;
  for (let i = 0; i <= bays; i++) {
    const u = -len / 2 + 0.06 + (i / bays) * (len - 0.12);
    for (const dp of [0.05, 0.75]) lat.bar(P(u, y0, dp), P(u, top, dp), 0.065);
    for (let f = 0; f < floors; f++) lat.bar(P(u, y0 + f * fh + 0.12, 0.05), P(u, y0 + f * fh + 0.12, 0.75), 0.05);
  }
  for (let f = 0; f < floors; f++) {
    const base = y0 + f * fh;
    for (const yy of [0.12, 1.1]) lat.bar(P(-len / 2, base + yy, 0.05), P(len / 2, base + yy, 0.05), 0.05);
    const mid = P(0, base + 0.16, 0.4);
    b.box(m.galv, alongX ? len - 0.1 : 0.62, 0.06, alongX ? 0.62 : len - 0.1, mid.x, mid.y, mid.z);
    for (let i = f % 2; i < bays; i += 2) {
      const u0 = -len / 2 + (i / bays) * len, u1 = u0 + len / bays;
      lat.bar(P(u0, base + 0.12, 0.06), P(u1, Math.min(top, base + fh), 0.06), 0.04);
      lat.bar(P(u1, base + 0.12, 0.06), P(u0, Math.min(top, base + fh), 0.06), 0.04);
    }
  }
  // debris netting over part of the scaffold
  const netH = Math.max(1.4, (h - y0) * 0.45);
  const netW = len * 0.55;
  const tex = netTexture();
  tex.repeat.set(netW * 2.5, netH * 2.5);
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(netW, netH),
    new THREE.MeshStandardMaterial({ map: tex, color: 0x2f8a63, transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide, roughness: 0.9 }),
  );
  const np = P(-len * 0.2, top - netH / 2, 0.01);
  net.position.copy(np);
  net.rotation.y = alongX ? (s > 0 ? 0 : Math.PI) : (s > 0 ? Math.PI / 2 : -Math.PI / 2);
  parent.add(net);
  const banner = decal(signTexture('safety', 512, 96, '#f6f4ee', '#c02418', ['안전제일 · 추락주의'], '#1a7a3c'), Math.min(6, len * 0.6), Math.min(1.1, len * 0.11), 0.8);
  banner.position.copy(P(len * 0.12, top - netH * 0.5, -0.0));
  banner.rotation.y = net.rotation.y;
  banner.position.x += alongX ? 0 : s * 0.02;
  banner.position.z += alongX ? s * 0.02 : 0;
  parent.add(banner);

  // rebar starter bars sticking out of the column heads (clear of taller blocks)
  for (const [cx, cz] of cols) {
    const px = cx + Math.sign(x - cx) * 0.06, pz = cz + Math.sign(z - cz) * 0.06;
    if (all.some((o) => o !== bl && o.h > h && Math.abs(px - o.x) < o.w / 2 + 0.2 && Math.abs(pz - o.z) < o.d / 2 + 0.2)) continue;
    for (let k = 0; k < 4; k++) {
      const ox = (k % 2 ? 1 : -1) * 0.11, oz = (k < 2 ? 1 : -1) * 0.11;
      const hh = 0.7 + rand(k + cx * 5 + cz) * 0.7;
      b.rod(m.rust, V(px + ox, h, pz + oz), V(px + ox * 1.3, h + hh, pz + oz * 1.3), 0.022, 5);
    }
    if (!low) b.box(m.rust, 0.3, 0.02, 0.3, px, h + 0.3, pz);
  }
  // edge form board along the roof slab
  for (const sd of [-1, 1]) {
    b.box(m.plywood, w, 0.2, 0.03, x, h - 0.13, z + sd * (d / 2 + 0.012));
    b.box(m.plywood, 0.03, 0.2, d, x + sd * (w / 2 + 0.012), h - 0.13, z);
  }
  lat.build(parent, m.galv, shadows);
  b.build(parent, shadows);
}

// ------------------------------------------------------------------ shipping containers
function container(parent: THREE.Group, color: number, w: number, h: number, d: number, x: number, y: number, z: number, shadows: boolean, low: boolean) {
  const m = M();
  const b = new Batch();
  const skin = pbr('corrugated', color, { repeat: 0.5, bump: 1.4, roughness: 1 });
  const frame = mat.paint(color, { repeat: 1.2, roughness: 1.2 });
  b.box(skin, w - 0.16, h - 0.2, d - 0.08, x, y + h / 2, z);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box(frame, 0.14, h, 0.14, x + sx * (w / 2 - 0.07), y + h / 2, z + sz * (d / 2 - 0.07), 0.02);
      for (const yy of [0.08, h - 0.08]) b.box(m.darkSteel, 0.18, 0.16, 0.18, x + sx * (w / 2 - 0.085), y + yy, z + sz * (d / 2 - 0.085));
    }
    for (const yy of [0.07, h - 0.07]) {
      b.box(frame, w - 0.2, 0.14, 0.1, x, y + yy, z + sx * (d / 2 - 0.06));
      b.box(frame, 0.1, 0.14, d - 0.2, x + sx * (w / 2 - 0.06), y + yy, z);
    }
  }
  b.box(frame, w - 0.1, 0.05, d - 0.1, x, y + h - 0.025, z);
  // doors with locking rods on the -X end
  const ex = x - w / 2 + 0.05;
  b.box(frame, 0.05, h - 0.24, d - 0.2, ex, y + h / 2, z);
  for (const q of [-0.75, -0.2, 0.2, 0.75]) {
    const pz = z + (q * d) / 2;
    b.rod(m.galv, V(ex - 0.05, y + 0.1, pz), V(ex - 0.05, y + h - 0.1, pz), 0.022);
    if (!low) b.box(m.darkSteel, 0.05, 0.05, 0.22, ex - 0.07, y + h * 0.42, pz + 0.08);
  }
  b.build(parent, shadows);
  for (const sz of [-1, 1]) {
    const t = decal(signTexture('cont', 512, 96, 'rgba(0,0,0,0)', '#f4efe4', ['HANBIT  LOGIS']), w * 0.55, w * 0.1);
    t.position.set(x + 0.4, y + h * 0.62, z + sz * (d / 2 - 0.02));
    t.rotation.y = sz > 0 ? 0 : Math.PI;
    parent.add(t);
  }
}

export function buildContainer(parent: THREE.Group, b: BlockSpec, shadows: boolean, low: boolean) {
  // a tall prop block is the upper tier of the stack
  const hh = Math.min(2.6, b.h);
  const color = b.h > 3 ? 0x2c6a8c : (b.color ?? 0xc4521c);
  container(parent, color, b.w, hh, b.d, b.x, b.h - hh, b.z, shadows, low);
}

// ------------------------------------------------------------------ surroundings
/** perimeter hoarding, yard equipment just outside crane reach, roads and the city */
export function buildSurroundings(parent: THREE.Group, level: LevelDef, low: boolean, rngf: () => number) {
  const m = M();
  const b = new Batch();
  const shadows = !low;
  const F = 49;

  // hoarding fence
  const panel = pbr('corrugated', 0xe4e6e2, { repeat: 0.6 });
  const stripe = mat.paint(0x1f7a55);
  for (let side = 0; side < 4; side++) {
    const c = Math.cos((side * Math.PI) / 2), s = Math.sin((side * Math.PI) / 2);
    const at = (u: number, depth: number): [number, number] => [u * c + depth * s, -u * s + depth * c];
    const ry = (side * Math.PI) / 2;
    for (let u = -F + 1.2; u < F; u += 2.4) {
      if (side === 0 && Math.abs(u) < 5) continue; // gate
      let [px, pz] = at(u, F);
      b.box(panel, 2.36, 2.2, 0.06, px, 1.1, pz, 0, 0, ry);
      b.box(stripe, 2.38, 0.4, 0.09, px, 2.3, pz, 0, 0, ry);
      [px, pz] = at(u - 1.2, F - 0.12);
      b.box(m.galv, 0.1, 2.6, 0.1, px, 1.3, pz);
    }
  }
  const signs = ['안전제일', '작업중 출입금지', '안전모 착용'];
  for (let i = 0; i < 9; i++) {
    const side = i % 4;
    const ry = (side * Math.PI) / 2 + Math.PI;
    const u = -30 + (i % 3) * 30 + 7;
    const c = Math.cos((side * Math.PI) / 2), s = Math.sin((side * Math.PI) / 2);
    const depth = F - 0.1;
    const q = decal(signTexture('f' + (i % 3), 384, 96, i % 3 === 1 ? '#ffd21f' : '#1d6b45', i % 3 === 1 ? '#151515' : '#fff', [signs[i % 3]], '#fff'), 4.4, 1.1);
    q.position.set(u * c + depth * s, 1.2, -u * s + depth * c);
    q.rotation.y = ry;
    parent.add(q);
  }

  // barrels and cones (same scatter rule as the layout expects: clear of loads and blocks)
  for (let i = 0; i < 10; i++) {
    const a = rngf() * Math.PI * 2;
    const d = 8 + rngf() * 26;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    if (level.loads.some((l) => Math.hypot(l.x - x, l.z - z) < 5) || level.blocks.some((k) => Math.abs(k.x - x) < k.w / 2 + 3 && Math.abs(k.z - z) < k.d / 2 + 3)) continue;
    if (i % 2) {
      b.cyl(m.blue, 0.3, 0.3, 0.9, x, 0.45, z, 16);
      for (const y of [0.04, 0.3, 0.6, 0.87]) b.add(m.darkSteel, new THREE.TorusGeometry(0.305, 0.018, 4, 16), x, y, z, Math.PI / 2);
    } else {
      b.box(m.dark, 0.5, 0.05, 0.5, x, 0.025, z, 0.02);
      b.cyl(m.orangeClean, 0.045, 0.19, 0.68, x, 0.39, z, 14);
      b.cyl(m.white, 0.098, 0.128, 0.14, x, 0.45, z, 14);
    }
  }

  // site offices (two-storey cabins)
  for (const [x, z, col] of [[-42, 26, 0xd9d6cc], [-42, 19.4, 0xd9d6cc]] as const) {
    container(parent, col, 6, 2.6, 2.6, x, 0, z, shadows, low);
    container(parent, 0x2d5f8f, 6, 2.6, 2.6, x, 2.6, z, shadows, low);
    for (const y of [1.4, 4.0]) for (const dx of [-1.6, 0.2, 1.8]) {
      b.box(m.white, 1.1, 0.9, 0.04, x + dx, y, z - 1.32);
      b.box(m.glass, 0.96, 0.76, 0.02, x + dx, y, z - 1.35);
    }
  }
  // sand and gravel heaps
  const sand = pbr('sand', 0xe0c9a0, { repeat: 4 });
  const stone = pbr('asphalt', 0xd5d2cc, { repeat: 3 });
  const heap = (x: number, z: number, r: number, h: number, mm: THREE.Material) => {
    const g = new THREE.ConeGeometry(r, h, low ? 18 : 30, 6);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 0.82 + fbm((Math.atan2(p.getZ(i), p.getX(i)) / 6.283 + 1) % 1, (p.getY(i) / h + 1) % 1, 7, 3, 4) * 0.4;
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    g.computeVertexNormals();
    b.add(mm, g, x, h / 2, z);
  };
  heap(-43, -14, 4, 2.6, sand);
  heap(-42, -22, 3.2, 2.0, stone);
  heap(14, 44, 3.6, 2.3, sand);
  // pipe stack, lumber stacks, rebar racks
  for (let row = 0; row < 3; row++) for (let i = 0; i < 5 - row; i++) b.cyl(m.galv, 0.32, 0.32, 6, -20 + 0, 0.34 + row * 0.56, 42 + (i + row * 0.5) * 0.66, 14, 0, 0, Math.PI / 2);
  for (const [x, z] of [[-10, 43.5], [42, 18], [42, 21]]) {
    for (let row = 0; row < 4; row++) for (let i = 0; i < 4; i++) b.box(m.wood, 4.2, 0.16, 0.32, x + rand(row * 7 + i) * 0.2, 0.2 + row * 0.19, z + i * 0.36, 0.015);
    for (const dx of [-1.6, 1.6]) b.box(m.darkSteel, 0.15, 0.12, 1.6, x + dx, 0.06, z + 0.55);
  }
  for (let i = 0; i < 40; i++) {
    const z = -43 + (i % 10) * 0.14, y = 0.3 + Math.floor(i / 10) * 0.12;
    b.rod(m.rust, V(-22 + rand(i) * 0.4, y, z), V(-14 + rand(i + 3) * 0.4, y, z), 0.045, 5);
  }
  for (const x of [-21, -18, -15]) b.box(m.wood, 0.2, 0.24, 1.8, x, 0.12, -42.4);

  // parked vehicles: concrete mixer, dump truck, excavator
  const wheels = (x: number, z: number, xs: number[]) => {
    for (const dx of xs) for (const dz of [-1.15, 1.15]) {
      b.cyl(m.rubber, 0.55, 0.55, 0.42, x + dx, 0.55, z + dz, 20, Math.PI / 2);
      b.cyl(m.galv, 0.26, 0.26, 0.46, x + dx, 0.55, z + dz, 12, Math.PI / 2);
    }
  };
  const truck = (x: number, z: number, cabM: THREE.Material, mixer: boolean) => {
    b.box(m.dark, 7, 0.35, 1.5, x, 0.85, z, 0.05);
    wheels(x, z, [-2.6, -1.3, 2.5]);
    b.box(cabM, 2.0, 1.9, 2.5, x + 2.6, 2.0, z, 0.25);
    b.box(m.glass, 0.04, 0.75, 2.2, x + 3.62, 2.4, z);
    for (const s of [-1, 1]) {
      b.box(m.glass, 1.2, 0.7, 0.04, x + 2.7, 2.4, z + s * 1.26);
      b.box(m.white, 0.05, 0.18, 0.35, x + 3.62, 1.35, z + s * 0.85);
      b.box(m.dark, 0.1, 0.45, 0.22, x + 3.5, 2.4, z + s * 1.45);
    }
    b.box(m.dark, 0.3, 0.35, 2.5, x + 3.65, 0.95, z, 0.08);
    if (mixer) {
      b.add(m.white, new THREE.LatheGeometry([[0.01, -2.3], [0.75, -2.2], [1.3, -0.7], [1.3, 0.3], [0.55, 1.9], [0.42, 2.0]].map(([r, y]) => new THREE.Vector2(r, y)), 22), x - 1.1, 2.55, z, 0, 0, Math.PI / 2 + 0.16);
      for (const q of [-1.7, -0.3]) b.add(m.red, new THREE.TorusGeometry(q < -1 ? 1.2 : 1.31, 0.07, 5, 24), x + q, 2.55 + (q + 1.1) * -0.16, z, 0, Math.PI / 2);
    } else {
      b.box(m.orange, 4.4, 0.15, 2.5, x - 1.2, 1.25, z);
      for (const s of [-1, 1]) {
        b.box(m.orange, 4.4, 1.1, 0.12, x - 1.2, 1.85, z + s * 1.2, 0.03);
        for (const dx of [-2.8, -1.2, 0.4]) b.box(m.orange, 0.12, 1.1, 0.08, x + dx, 1.85, z + s * 1.3);
      }
      for (const dx of [-3.35, 0.95]) b.box(m.orange, 0.12, 1.3, 2.4, x + dx, 1.95, z);
    }
  };
  truck(8, -44, m.blue, true);
  truck(-41, 2, m.green, false);
  {
    const x = 43, z = -22;
    for (const dz of [-1, 1]) {
      b.box(m.rubber, 4, 0.8, 0.55, x, 0.42, z + dz, 0.38);
      for (const dx of [-1.6, 0, 1.6]) b.cyl(m.darkSteel, 0.3, 0.3, 0.6, x + dx, 0.42, z + dz, 12, Math.PI / 2);
    }
    b.box(m.yellow, 3, 1.0, 2.3, x + 0.3, 1.45, z, 0.25);
    b.box(m.yellow, 1.2, 1.3, 1.0, x - 0.4, 2.55, z - 0.6, 0.15);
    b.box(m.glass, 0.04, 0.9, 0.85, x - 1.03, 2.65, z - 0.6);
    b.box(m.yellow, 3.4, 0.35, 0.35, x - 2.2, 2.9, z + 0.3, 0.08, 0, 0, -0.45);
    b.box(m.yellow, 0.28, 2.7, 0.28, x - 3.7, 2.35, z + 0.3, 0.08, 0, 0, -0.12);
    b.box(m.darkSteel, 1.0, 0.7, 1.1, x - 3.95, 0.75, z + 0.3, 0.18);
    b.rod(m.chrome, V(x - 0.9, 1.9, z + 0.3), V(x - 2.3, 2.7, z + 0.3), 0.08);
  }
  // portable floodlight towers
  const lamp = mat.lamp(0xfff0c0, level.dusk ? 3 : 0.3);
  for (const [x, z] of [[44, 44], [-44, -44], [44, -44], [-44, 44]]) {
    b.box(m.yellow, 1.4, 0.8, 0.9, x, 0.6, z, 0.12);
    b.rod(m.galv, V(x, 1, z), V(x, 8, z), 0.09, 8);
    b.box(m.dark, 1.6, 0.1, 0.1, x, 8, z, 0, 0, Math.atan2(x, z));
    const yaw = Math.atan2(-x, -z);
    for (const q of [-0.55, 0.55]) {
      const px = x + Math.cos(yaw) * q, pz = z - Math.sin(yaw) * q;
      b.box(m.dark, 0.6, 0.45, 0.2, px, 8.25, pz, 0.05, 0, yaw);
      b.box(lamp, 0.5, 0.35, 0.02, px + Math.sin(yaw) * 0.11, 8.25, pz + Math.cos(yaw) * 0.11, 0, 0, yaw);
    }
  }
  b.build(parent, shadows);
  buildCity(parent, level, low, rngf);
}

function buildCity(parent: THREE.Group, level: LevelDef, low: boolean, rngf: () => number) {
  const m = M();
  // pavement beyond the fence, then a ring road
  const ringShape = new THREE.Shape([[-250, -250], [250, -250], [250, 250], [-250, 250]].map(([x, y]) => new THREE.Vector2(x, y)));
  ringShape.holes.push(new THREE.Path([[-50, -50], [-50, 50], [50, 50], [50, -50]].map(([x, y]) => new THREE.Vector2(x, y))));
  const paving = new THREE.Mesh(new THREE.ShapeGeometry(ringShape), pbr('concrete', 0x8f8b83, { repeat: 0.16 }));
  paving.rotation.x = -Math.PI / 2;
  paving.position.y = 0.03;
  paving.receiveShadow = true;
  parent.add(paving);

  const road = new Batch();
  const asphalt = pbr('asphalt', 0xffffff, { repeat: 0.2 });
  const line = mat.paint(0xe8e4d8);
  const kerb = m.concrete;
  for (let side = 0; side < 4; side++) {
    const ry = (side * Math.PI) / 2;
    const c = Math.cos(ry), s = Math.sin(ry);
    const put = (mm: THREE.Material, w: number, h: number, d: number, u: number, depth: number, y: number) =>
      road.box(mm, w, h, d, u * c + depth * s, y, -u * s + depth * c, 0, 0, ry);
    const off = side % 2 ? 0.002 : 0;
    put(asphalt, 135, 0.02, 11, 5.5, 60, 0.045 + off);
    put(kerb, 109, 0.18, 0.35, 0, 54.4, 0.09);
    put(kerb, 131, 0.18, 0.35, 0, 65.6, 0.09);
    for (let u = -50; u <= 50; u += 7) put(line, 3, 0.01, 0.18, u, 60, 0.065);
    for (let i = -4; i <= 4; i++) put(line, 0.55, 0.01, 4.5, i * 1.1 + 32, 60, 0.066);
  }
  // cars on the ring road
  const paints = [m.white, m.red, m.blue, m.dark, m.yellow];
  for (let i = 0; i < (low ? 8 : 18); i++) {
    const side = i % 4, ry = (side * Math.PI) / 2;
    const u = -44 + rand(i + 40) * 88, depth = 60 + (i % 2 ? 2.6 : -2.6);
    const c = Math.cos(ry), s = Math.sin(ry);
    const x = u * c + depth * s, z = -u * s + depth * c;
    road.box(paints[i % paints.length], 4.3, 0.65, 1.8, x, 0.7, z, 0.25, 0, ry);
    road.box(m.dark, 2.3, 0.6, 1.7, x, 1.3, z, 0.25, 0, ry);
    for (const du of [-1.35, 1.35]) road.box(m.rubber, 0.7, 0.66, 1.9, x + du * c, 0.38, z - du * s, 0.25, 0, ry);
  }
  // street trees
  const leaf = pbr('grass', 0x9fb98a, { repeat: 1.5 });
  for (let i = 0; i < (low ? 24 : 60); i++) {
    const side = i % 4, ry = (side * Math.PI) / 2;
    const u = -52 + ((i >> 2) / (low ? 6 : 15)) * 104, depth = 70;
    const x = u * Math.cos(ry) + depth * Math.sin(ry), z = -u * Math.sin(ry) + depth * Math.cos(ry);
    road.cyl(m.wood, 0.18, 0.24, 2.4, x, 1.2, z, 6);
    road.add(leaf, new THREE.IcosahedronGeometry(1.7 + rand(i) * 0.6, 1), x, 3.4, z, 0, rand(i) * 6);
  }
  road.build(parent, false);

  // buildings
  const city = new Batch();
  const fac = ([0, 1, 2] as const).map((k) => {
    const f = facade(k);
    return new THREE.MeshStandardMaterial({
      map: f.map, roughness: k === 0 ? 0.18 : 0.85, metalness: k === 0 ? 0.55 : 0,
      emissive: 0xffffff, emissiveMap: f.emissive, emissiveIntensity: level.dusk ? 1.3 : 0,
    });
  });
  const roof = m.concreteDark;
  const tower = (cx: number, cz: number, w: number, d: number, h: number, mm: THREE.Material, yaw: number) => {
    const faces: [number, number, number][] = [[w, d / 2, 0], [d, w / 2, Math.PI / 2], [w, d / 2, Math.PI], [d, w / 2, -Math.PI / 2]];
    for (const [fw, out, a] of faces) {
      const g = new THREE.PlaneGeometry(fw, h);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round(fw / 3.2) / 4, uv.getY(i) * Math.round(h / 3.2) / 4);
      g.translate(0, 0, out);
      g.rotateY(a + yaw);
      city.add(mm, g, cx, h / 2, cz);
    }
    city.box(roof, w, 0.3, d, cx, h, cz, 0, 0, yaw);
    city.box(m.concrete, w + 0.3, 0.8, d + 0.3, cx, 0.4, cz, 0, 0, yaw);
    for (const s of [-1, 1]) {
      city.box(m.concrete, w * 0.98, 0.7, 0.25, cx + s * Math.sin(yaw) * (d / 2), h + 0.35, cz + s * Math.cos(yaw) * (d / 2), 0, 0, yaw);
    }
    city.box(m.concreteWarm, w * 0.3, 2.4, d * 0.3, cx + 1, h + 1.2, cz, 0, 0, yaw);
    city.cyl(m.galv, 1.1, 1.1, 1.6, cx - w * 0.25, h + 1.1, cz + d * 0.2, 10);
    if (h > 45) city.rod(m.red, V(cx, h, cz), V(cx, h + 9, cz), 0.15);
  };
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + rngf() * 0.1;
    const d = 95 + rngf() * 70;
    const h = 12 + rngf() * 60;
    const w = 10 + rngf() * 14;
    tower(Math.cos(a) * d, Math.sin(a) * d, w, w * (0.6 + rand(i) * 0.4), h, fac[i % 3], rand(i + 11) * 0.3 - 0.15);
  }
  // low-rise street blocks and a far skyline layer
  for (let i = 0; i < (low ? 14 : 30); i++) {
    const a = ((i + 0.5) / (low ? 14 : 30)) * Math.PI * 2;
    const d = 80 + rand(i + 3) * 8;
    tower(Math.cos(a) * d, Math.sin(a) * d, 7 + rand(i) * 6, 6 + rand(i + 1) * 4, 5 + rand(i + 2) * 8, fac[(i + 2) % 3 === 0 ? 1 : 2], -a + Math.PI / 2);
  }
  if (!low) {
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2 + rand(i) * 0.1;
      const d = 190 + rand(i + 60) * 35;
      tower(Math.cos(a) * d, Math.sin(a) * d, 12 + rand(i + 2) * 12, 12, 20 + rand(i + 8) * 55, fac[(i + 1) % 3], -a);
    }
  }
  city.build(parent, false, false);
}
