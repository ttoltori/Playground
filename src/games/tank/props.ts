/** Obstacles (textbooks, toy blocks, enamel pot, kettle, baduk board, floor lamp), pickups and marbles. */
import * as THREE from 'three';
import { contactShadow, pbr, surfaces, worldUV } from '../../platform/gfx';
import { Bag, cached, lathe, quality, sm, std, textured } from './kit';
import { BOOK_COLORS, type Obs } from './level';
import { badukBoard, canvasTex, coverTex, labelTex, pageEdges, spineTex } from './textures';

const blob = (g: THREE.Group, w: number, d: number, o = 0.5) => {
  const s = contactShadow(w, d, quality.shadows ? o * 0.7 : o);
  s.position.y = 0.025;
  s.name = 'blob';
  g.add(s);
};

function books(g: THREE.Group, o: Obs) {
  const comic = o.type === 'comics';
  const b = new Bag();
  const pages = textured('pages', pageEdges, { roughness: 0.92 });
  const W = o.hx * 2 - 0.1, D = o.hz * 2 - 0.1;
  const n = o.spec.length / 5;
  let y = 0;
  for (let i = 0; i < n; i++) {
    const [t, color, ox, oz, ry] = o.spec.slice(i * 5, i * 5 + 5);
    const idx = (Math.max(0, BOOK_COLORS.indexOf(color)) + i) % 8;
    const cover = std(color, comic ? 0.35 : 0.6);
    const th = Math.min(0.05, t * 0.18);
    const c = Math.cos(ry), s = Math.sin(ry);
    const at = (lx: number, ly: number, lz: number, extra: { rx?: number; ry?: number } = {}) =>
      ({ x: ox + lx * c + lz * s, y: y + ly, z: oz - lx * s + lz * c, rx: extra.rx, ry: ry + (extra.ry ?? 0) });
    b.box(cover, W, th, D, at(0, th / 2, 0), 0.015);
    b.box(cover, W, th, D, at(0, t - th / 2, 0), 0.015);
    b.box(cover, W, t, 0.09, at(0, t / 2, -D / 2 + 0.045), 0.04);
    b.add(pages, worldUV(new THREE.BoxGeometry(W - 0.14, t - th * 2, D - 0.17), 0.3), at(0, t / 2, 0.015));
    // printed cover and spine (the top cover is the one that shows, lower ones peek out)
    const top = new THREE.PlaneGeometry(W - 0.04, D - 0.04);
    top.rotateX(-Math.PI / 2);
    b.add(textured(`c${color}|${idx}|${comic}`, () => coverTex(color, idx, comic), { roughness: comic ? 0.3 : 0.55 }), top, at(0, t + 0.003 + i * 0.0001, 0));
    if (t > 0.14) b.add(textured(`s${color}|${idx}|${comic}`, () => spineTex(color, idx, comic), { roughness: 0.55 }), new THREE.PlaneGeometry(W - 0.2, t - 0.05), at(0, t / 2, -D / 2 - 0.006, { ry: Math.PI }));
    y += t;
  }
  b.build(g);
  blob(g, W * 1.35, D * 1.4);
}

function blocks(g: THREE.Group, o: Obs) {
  const c = o.spec[0];
  const other = BOOK_COLORS[(BOOK_COLORS.indexOf(c) + 2) % 4];
  const main = sm('plastic', c, { roughness: 1.3 }), alt = sm('plastic', other, { roughness: 1.3 });
  const b = new Bag();
  const W = o.hx * 2, D = o.hz * 2, gap = 0.02;
  const brick = (m: THREE.Material, x0: number, x1: number, y0: number) => b.box(m, x1 - x0 - gap, 0.54, D - gap, { x: (x0 + x1) / 2, y: y0 + 0.28 }, 0.045);
  brick(alt, -W / 2, 0, 0); brick(main, 0, W / 2, 0);
  brick(main, -W / 2, -W / 4, 0.55); brick(main, -W / 4, W / 4, 0.55); brick(alt, W / 4, W / 2, 0.55);
  const stud = () => lathe([[0.001, 0.2], [0.17, 0.2], [0.21, 0.195], [0.235, 0.165], [0.24, 0], [0.001, 0]], 20);
  for (let i = -1; i <= 2; i++) for (let j = 0; j < 2; j++) b.add(i === 2 ? alt : main, stud(), { x: -1.2 + i * 0.8 + 0.8, y: 1.09, z: -0.4 + j * 0.8 });
  b.build(g);
  blob(g, W * 1.3, D * 1.6);
}

function baduk(g: THREE.Group, o: Obs) {
  const W = o.hx * 2, D = o.hz * 2;
  const wood = sm('wood', 0xe0ae66, { repeat: 0.4, roughness: 0.6 });
  const b = new Bag();
  b.box(wood, W, 0.62, D, { y: 0.59 }, 0.08, 1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.add(sm('wood', 0x8a5a2c, { repeat: 1 }), lathe([[0.001, 0], [0.28, 0], [0.36, 0.08], [0.22, 0.17], [0.34, 0.3], [0.001, 0.3]], 16), { x: sx * (o.hx - 0.55), z: sz * (o.hz - 0.55) });
  }
  const top = new THREE.PlaneGeometry(W - 0.4, D - 0.4);
  top.rotateX(-Math.PI / 2);
  b.add(textured('badukTop', badukBoard, { roughness: 0.38 }), top, { y: 0.903 });
  const black = std(0x101012, 0.18, 0.1), white = std(0xf2efe4, 0.2);
  for (let i = 0; i < 7; i++) {
    b.add(i % 2 ? black : white, new THREE.SphereGeometry(0.16, 16, 8), { x: -1.8 + ((i * 0.9) % 3.4), y: 0.945, z: -1.5 + ((i * 1.3) % 3), sy: 0.42 });
  }
  b.build(g);
  blob(g, W * 1.25, D * 1.25);
}

/** enamel chamber pot */
function yogang(g: THREE.Group, o: Obs) {
  const r = o.r;
  const enamel = std(0xf2f1e8, 0.12, 0.05);
  const blue = std(0x22529e, 0.15, 0.1);
  const b = new Bag();
  b.add(enamel, lathe([
    [0.001, 0.02], [r * 0.74, 0.02], [r * 0.8, 0.12], [r * 0.95, 0.5], [r, 0.95], [r * 0.96, 1.4], [r * 0.93, 1.66], [r * 0.99, 1.72],
    [r * 0.9, 1.74], [r * 0.86, 1.62], [r * 0.82, 0.5], [0.001, 0.3],
  ], 36));
  const ring = (rad: number, y: number, tube: number) => b.add(blue, new THREE.TorusGeometry(rad, tube, 8, 40), { y, rx: Math.PI / 2 });
  ring(r * 0.95, 1.72, 0.065);
  ring(r * 0.99, 1.14, 0.025);
  ring(r * 0.79, 0.09, 0.05);
  b.add(enamel, new THREE.TorusGeometry(0.46, 0.085, 10, 18, Math.PI), { x: r * 0.95, y: 1.12, rz: -Math.PI / 2 });
  // lid resting crooked
  const lid = lathe([[0.001, 0.32], [r * 0.2, 0.3], [r * 0.55, 0.22], [r * 0.98, 0.05], [r * 1.0, 0], [0.001, 0]], 36);
  b.add(enamel, lid, { x: 0.1, y: 1.76, rz: 0.12 });
  b.add(blue, new THREE.TorusGeometry(r * 0.98, 0.03, 8, 40).rotateX(Math.PI / 2), { x: 0.1, y: 1.765, rz: 0.12 });
  b.add(blue, new THREE.SphereGeometry(0.15, 14, 10), { x: 0.06, y: 2.1 });
  // painted peony on the belly
  const flower = textured('peony', () => canvasTex('peonyT', 128, 128, (c) => {
    for (const [col, rad, d, n] of [['#3d7a46', 20, 34, 3], ['#d2425a', 20, 18, 6], ['#f08a92', 13, 9, 5], ['#f3c64a', 10, 0, 1]] as const) {
      c.fillStyle = col;
      for (let k = 0; k < n; k++) { const a = (k / n) * 6.283 + rad; c.beginPath(); c.ellipse(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, rad, rad * 0.65, a, 0, 7); c.fill(); }
    }
  }), { transparent: true, roughness: 0.14, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const a of [0.3, 0.3 + Math.PI, 2.0]) b.add(flower, new THREE.CylinderGeometry(r * 1.005, r * 0.975, 0.66, 14, 1, true, a - 0.4, 0.8), { y: 0.72 });
  b.build(g);
  blob(g, r * 3.2, r * 3.2, 0.6);
}

/** dented yellow aluminium kettle */
function kettle(g: THREE.Group, o: Obs) {
  const r = o.r;
  const brass = cached('brass', () => pbr('metal', 0xe9bd45, { roughness: 0.95, repeat: 2, bump: 0.4, transparent: false }));
  const dark = std(0x231d18, 0.35);
  const b = new Bag();
  b.add(brass, lathe([
    [0.001, 0.04], [r * 0.82, 0.02], [r * 0.9, 0.1], [r * 0.99, 0.3], [r, 0.8], [r * 0.93, 1.45], [r * 0.82, 1.68], [r * 0.6, 1.86], [r * 0.45, 1.9],
    [r * 0.46, 1.98], [r * 0.36, 2.08], [r * 0.14, 2.17], [0.001, 2.19],
  ], 40));
  for (const [rad, y] of [[r * 0.885, 0.09], [r * 0.985, 1.12], [r * 0.47, 1.92]]) b.add(brass, new THREE.TorusGeometry(rad, 0.035, 8, 40), { y, rx: Math.PI / 2 });
  b.add(dark, lathe([[0.001, 0], [0.1, 0], [0.09, 0.08], [0.17, 0.17], [0.12, 0.24], [0.001, 0.25]], 16), { y: 2.15 });
  // tapered swan-neck spout
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-r * 0.86, 0.75, 0), new THREE.Vector3(-r - 0.35, 1.05, 0), new THREE.Vector3(-r - 0.5, 1.65, 0), new THREE.Vector3(-r - 0.86, 2.02, 0)]);
  const sp = new THREE.TubeGeometry(curve, 18, 1, 14, false);
  const p = sp.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i <= 18; i++) {
    curve.getPointAt(i / 18, c);
    const k = 0.26 - (i / 18) * 0.15;
    for (let j = 0; j <= 14; j++) {
      const n = i * 15 + j;
      v.fromBufferAttribute(p, n).sub(c).multiplyScalar(k).add(c);
      p.setXYZ(n, v.x, v.y, v.z);
    }
  }
  sp.computeVertexNormals();
  b.add(brass, sp);
  b.add(brass, new THREE.TorusGeometry(r * 0.8, 0.055, 10, 32, Math.PI), { y: 1.7 });
  b.add(dark, new THREE.CylinderGeometry(0.11, 0.11, r * 0.8, 14), { y: 1.7 + r * 0.8, rz: Math.PI / 2 });
  for (const s of [-1, 1]) b.add(brass, new THREE.SphereGeometry(0.1, 10, 8), { x: s * r * 0.8, y: 1.7 });
  b.build(g);
  blob(g, r * 3.3, r * 3.3, 0.6);
}

function lamp(g: THREE.Group) {
  const metal = std(0x2a2622, 0.3, 0.8), brass = std(0xc79c4a, 0.25, 0.9);
  const b = new Bag();
  b.add(metal, lathe([[0.001, 0], [1.2, 0], [1.2, 0.1], [1.05, 0.24], [0.45, 0.34], [0.2, 0.6], [0.001, 0.6]], 32));
  b.cyl(metal, 0.1, 0.1, 13, { y: 6.5 }, 10);
  for (const y of [0.9, 7, 11.6]) b.add(brass, new THREE.TorusGeometry(0.14, 0.07, 8, 16), { y, rx: Math.PI / 2 });
  b.add(brass, new THREE.TorusGeometry(2.6, 0.07, 6, 40), { y: 12.1, rx: Math.PI / 2 });
  b.add(brass, new THREE.TorusGeometry(1.3, 0.06, 6, 32), { y: 14.3, rx: Math.PI / 2 });
  b.build(g);
  const pleat = canvasTex('pleat', 256, 64, (c) => {
    for (let x = 0; x < 256; x += 8) { const gr = c.createLinearGradient(x, 0, x + 8, 0); gr.addColorStop(0, '#c99a5a'); gr.addColorStop(0.5, '#ffe9bc'); gr.addColorStop(1, '#c99a5a'); c.fillStyle = gr; c.fillRect(x, 0, 8, 64); }
    c.fillStyle = 'rgba(140,60,30,0.5)'; c.fillRect(0, 6, 256, 3); c.fillRect(0, 55, 256, 3);
  });
  const shade = new THREE.Mesh(
    new THREE.CylinderGeometry(1.3, 2.6, 2.2, 40, 1, true),
    cached('shade', () => new THREE.MeshStandardMaterial({ map: pleat, emissive: 0xffc680, emissiveMap: pleat, emissiveIntensity: 0.85, side: THREE.DoubleSide, roughness: 0.9 })),
  );
  shade.position.y = 13.2;
  shade.name = 'shade';
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), cached('bulb', () => new THREE.MeshBasicMaterial({ color: 0xfff4d0 })));
  bulb.position.y = 12.9;
  g.add(shade, bulb);
  blob(g, 3.6, 3.6);
}

export function buildProp(o: Obs): THREE.Group {
  const g = new THREE.Group();
  g.position.set(o.x, 0, o.z);
  g.rotation.y = -o.rot;
  switch (o.type) {
    case 'books':
    case 'comics': books(g, o); break;
    case 'lego': blocks(g, o); break;
    case 'baduk': baduk(g, o); break;
    case 'yogang': yogang(g, o); break;
    case 'kettle': kettle(g, o); break;
    case 'lamp': lamp(g); break;
  }
  return g;
}

// ---------------------------------------------------------------- pickups
const wrapped = (key: string, tex: THREE.Texture, r: number, h: number, copies: number) => {
  const geo = new THREE.CylinderGeometry(r, r, h, 24, 1, true);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * copies);
  tex.wrapS = THREE.RepeatWrapping;
  return new THREE.Mesh(geo, textured(key, () => tex, { roughness: 0.3, metalness: 0.15 }));
};

export function buildPickup(kind: 'bat' | 'glue' | 'pow'): THREE.Group {
  const g = new THREE.Group();
  const color = kind === 'bat' ? 0xffd400 : kind === 'glue' ? 0x2ee66b : 0xff7a1f;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.045, 8, 48), cached(`ring${kind}`, () => new THREE.MeshBasicMaterial({ color })));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.08;
  g.add(ring);
  const item = new THREE.Group();
  item.position.y = 0.9;
  item.name = 'item';
  g.add(item);
  const b = new Bag();
  const steel = std(0xd4d8dc, 0.25, 0.95);
  if (kind === 'bat') {
    item.add(wrapped('batL', labelTex('bat', '#c8922c', '#1a1612', '건전지', 'D · 1.5V  로켓표'), 0.27, 0.92, 2));
    b.add(steel, lathe([[0.001, -0.5], [0.26, -0.5], [0.275, -0.46], [0.001, -0.46]], 24));
    b.add(std(0x141414, 0.4), lathe([[0.001, 0.46], [0.275, 0.46], [0.25, 0.49], [0.001, 0.49]], 24));
    b.add(steel, lathe([[0.001, 0.48], [0.11, 0.48], [0.1, 0.6], [0.07, 0.62], [0.001, 0.62]], 16));
  } else if (kind === 'glue') {
    const tube = wrapped('glueL', labelTex('glue', '#f3d23a', '#c02a22', '본 드', '모형 접착제 20g'), 0.26, 0.82, 2);
    tube.scale.z = 0.72;
    item.add(tube);
    b.add(std(0xf3d23a, 0.3, 0.2), lathe([[0.001, 0.41], [0.26, 0.41], [0.09, 0.56], [0.001, 0.56]], 24), { sz: 0.72 });
    b.cyl(std(0xc22a22, 0.3), 0.09, 0.11, 0.26, { y: 0.68 }, 12);
    b.box(std(0xd8b62e, 0.35, 0.3), 0.54, 0.14, 0.06, { y: -0.48 }, 0.02);
  } else {
    item.add(wrapped('powL', labelTex('pow', '#c92b2b', '#fff3da', '화 약', '딱총용 100발'), 0.42, 0.44, 2));
    b.add(steel, lathe([[0.001, -0.25], [0.43, -0.25], [0.43, -0.21], [0.001, -0.21]], 24));
    b.add(steel, lathe([[0.001, 0.25], [0.44, 0.25], [0.44, 0.19], [0.415, 0.19]], 24));
    const paper = std(0xd8463a, 0.85);
    for (let i = 0; i < 4; i++) b.add(paper, new THREE.TorusGeometry(0.08 + i * 0.07, 0.033, 6, 28), { y: 0.28, rx: Math.PI / 2 });
    b.tube(paper, [[0.3, 0.28, 0], [0.42, 0.36, 0.16], [0.36, 0.5, 0.32]], 0.03, 8);
  }
  b.build(item);
  item.traverse((c) => { if ((c as THREE.Mesh).isMesh) (c as THREE.Mesh).castShadow = quality.shadows; });
  return g;
}

// ---------------------------------------------------------------- marbles
const MARBLE_COLS = [0x3aa0ff, 0x35d07f, 0xff8c2b, 0xb05cff, 0xf4f4f4, 0xff4f6a];

/** the twisted colour ribbons inside a glass marble */
function swirlGeometry(r: number, phase: number) {
  const n = 18;
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, y = (t - 0.5) * 1.65 * r, a = phase + t * 5.2;
    const w = Math.sin(t * Math.PI) * 0.48 * r;
    pos.push(0, y, 0, Math.cos(a) * w, y, Math.sin(a) * w);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildMarble(i: number, r: number): THREE.Mesh {
  const col = MARBLE_COLS[i % MARBLE_COLS.length], second = MARBLE_COLS[(i + 3) % MARBLE_COLS.length];
  const glass = cached(`glass${col}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(col).lerp(new THREE.Color(0xffffff), 0.3), transparent: true, opacity: 0.56, roughness: 0.02, metalness: 0.35, envMapIntensity: 2.6, depthWrite: false,
  }));
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, quality.mobile ? 16 : 28, quality.mobile ? 12 : 20), glass);
  const ink = (c: number) => cached(`ink${c}`, () => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.22, roughness: 0.25, side: THREE.DoubleSide, normalMap: surfaces.plastic().normalMap }));
  for (let k = 0; k < 3; k++) {
    const s = new THREE.Mesh(swirlGeometry(r, (k * Math.PI * 2) / 3 + i), ink(k === 2 ? second : col));
    s.castShadow = quality.shadows;
    s.rotation.z = 0.5;
    m.add(s);
  }
  return m;
}
