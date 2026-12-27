/**
 * Where the course is set up: a stationery-shop front yard, a rooftop, a hobby shop. Plus the
 * garage workbench shown behind the setup screen. 1 unit is roughly 14 cm (the car is a 16 cm kit).
 */
import * as THREE from 'three';
import { makeSurface, fbm, mat, pbr, skyDome, tuneSun, worldUV, contactShadow } from '../../platform/gfx';
import { Batch, canvasTex, loft, shared, std, type Station } from './kit';
import { THEMES } from './scene';
import type { Track } from './track';

export interface World {
  group: THREE.Group;
  center: THREE.Vector3;
  radius: number;
  sky: number;
  fog: number;
  bench: THREE.Vector3; // garage turntable position
  sun: THREE.DirectionalLight;
}

interface Ctx {
  g: THREE.Group;
  b: Batch;
  cx: number;
  cz: number;
  R: number;
  low: boolean;
  rnd: () => number;
  /** clear spots near the course for small props */
  spots: THREE.Vector2[];
}

const paint = (c: number, rough = 0.6) => shared(`env_p${c}_${rough}`, () => std({ color: c, roughness: rough }));
const gloss = (c: number) => paint(c, 0.25);
const plastic = (c: number) => shared(`env_pl${c}`, () => mat.plastic(c, { transparent: false, repeat: 0.6 }));
const steel = () => shared('env_steel', () => std({ color: 0xc3c8ce, metalness: 1, roughness: 0.35 }));
const wood = (c: number) => shared(`env_w${c}`, () => mat.wood(c, { transparent: false, repeat: 0.3 }));
const fabric = (c: number) => shared(`env_f${c}`, () => mat.fabric(c, { transparent: false, repeat: 1.5 }));
const concrete = (c: number) => shared(`env_c${c}`, () => pbr('concrete', c, { transparent: false, repeat: 0.18 }));
const brick = () => shared('env_brick', () => pbr('brick', 0xffffff, { transparent: false, repeat: 0.35 }));
const glass = () => shared('env_glass', () => std({ color: 0xcfe8f5, metalness: 0.6, roughness: 0.04, transparent: true, opacity: 0.22, envMapIntensity: 1.8, depthWrite: false }));

/** textured flat quad facing +z (before rotation) */
function quad(b: Batch, w: number, h: number, m: THREE.Material, x: number, y: number, z: number, ry = 0, rx = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  b.add(g, m, x, y, z, rx, ry, 0);
  g.dispose();
}

const picture = (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, rough = 0.5) =>
  shared(`pic_${key}`, () => std({ map: canvasTex(w, h, draw), roughness: rough }));

function words(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, fill: string, stroke?: string) {
  c.font = `900 ${size}px sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if (stroke) {
    c.lineWidth = size * 0.14;
    c.strokeStyle = stroke;
    c.strokeText(text, x, y);
  }
  c.fillStyle = fill;
  c.fillText(text, x, y);
}

// ---------------------------------------------------------------- small props
function sneaker(ctx: Ctx, x: number, z: number, ry: number, color: number) {
  const g = new THREE.Group();
  const b = new Batch();
  const S = (px: number, w: number, y0: number, y1: number): Station => ({ x: px, w, y0, y1 });
  const sole = loft([S(-0.8, 0.22, 0, 0.16), S(-0.6, 0.34, 0, 0.18), S(0.1, 0.33, 0, 0.16), S(0.5, 0.38, 0, 0.16), S(0.78, 0.28, 0.02, 0.17), S(0.88, 0.1, 0.06, 0.18)], 0.25, 14);
  b.add(sole, plastic(0xf2f1ec));
  const upper = loft([S(-0.76, 0.2, 0.15, 0.7), S(-0.55, 0.3, 0.15, 0.78), S(-0.28, 0.29, 0.15, 0.56), S(0.05, 0.3, 0.15, 0.68), S(0.42, 0.33, 0.15, 0.48), S(0.72, 0.24, 0.15, 0.36), S(0.82, 0.08, 0.16, 0.24)], 0.6, 16);
  b.add(upper, fabric(color));
  sole.dispose();
  upper.dispose();
  const hole = new THREE.TorusGeometry(0.17, 0.05, 6, 16);
  b.add(hole, paint(0x2b2d33, 0.9), -0.46, 0.76, 0, Math.PI / 2, 0, 0, [1.3, 1, 1]);
  hole.dispose();
  for (let i = 0; i < 4; i++) b.box(0.05, 0.04, 0.36 - i * 0.02, paint(0xffffff), -0.08 + i * 0.13, 0.66 - i * 0.045, 0, 0, i % 2 ? 0.25 : -0.25, -0.3, 0.012);
  b.build(g, true, true);
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  ctx.g.add(g);
}

function backpack(ctx: Ctx, x: number, z: number, ry: number, color: number) {
  const g = new THREE.Group();
  const b = new Batch();
  b.box(1.9, 2.3, 1.1, fabric(color), 0, 1.15, 0, -0.08, 0, 0, 0.45, 3);
  b.box(1.45, 1.15, 0.4, fabric(0x2c3342), 0, 0.75, 0.62, -0.08, 0, 0, 0.18, 2);
  b.box(1.3, 0.05, 0.03, steel(), 0, 1.2, 0.84, -0.08, 0, 0, 0.01);
  b.box(0.08, 0.3, 0.05, paint(0xffd23a), 0.45, 1.06, 0.87, 0, 0, 0.3, 0.02);
  const strap = new THREE.TorusGeometry(0.38, 0.07, 6, 16, Math.PI);
  b.add(strap, paint(0x2c3342, 0.9), 0, 2.28, -0.1);
  strap.dispose();
  for (const s of [-0.5, 0.5]) b.box(0.3, 1.8, 0.12, fabric(0x2c3342), s, 1.1, -0.62, -0.08, 0, s * 0.12, 0.05);
  b.build(g, true, true);
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  ctx.g.add(g);
}

/** open pit box with spare rollers, tyres, cells and a screwdriver */
function pitBox(ctx: Ctx, x: number, z: number, ry: number) {
  const g = new THREE.Group();
  const b = new Batch();
  const blue = plastic(0x1e63c4);
  b.box(2.4, 0.14, 1.5, blue, 0, 0.07, 0, 0, 0, 0, 0.05);
  for (const s of [-1, 1]) {
    b.box(2.4, 0.42, 0.1, blue, 0, 0.3, s * 0.72, 0, 0, 0, 0.04);
    b.box(0.1, 0.42, 1.5, blue, s * 1.16, 0.3, 0, 0, 0, 0, 0.04);
  }
  for (const s of [-0.4, 0.4]) b.box(0.05, 0.3, 1.4, blue, s, 0.25, 0, 0, 0, 0, 0.015);
  b.box(2.4, 1.5, 0.12, blue, 0, 1.14, -0.9, -0.28, 0, 0, 0.05);
  quad(b, 1.8, 0.9, picture('pitlid', 256, 128, (c) => {
    c.fillStyle = '#f7f4ea';
    c.fillRect(0, 0, 256, 128);
    words(c, 'PIT BOX', 128, 46, 46, '#c41730');
    words(c, '★ 미니카 ★', 128, 96, 30, '#1b3f8f');
  }), 0, 1.16, -0.82, 0, -0.28);
  const tyre = new THREE.TorusGeometry(0.17, 0.08, 8, 18);
  for (let i = 0; i < 3; i++) b.add(tyre, paint(0x1c1d20, 0.85), -0.8, 0.22 + i * 0.13, -0.2 + i * 0.12, Math.PI / 2, 0, 0);
  tyre.dispose();
  for (let i = 0; i < 4; i++) b.cyl(0.09, 0.09, 0.08, i % 2 ? steel() : plastic(0xff7a1a), -0.15 + (i % 2) * 0.3, 0.19, -0.35 + Math.floor(i / 2) * 0.35);
  for (let i = 0; i < 3; i++) {
    b.cyl(0.09, 0.09, 0.62, gloss(i === 2 ? 0x2f9e5a : 0x1a1b20), 0.62 + i * 0.2, 0.24, 0, Math.PI / 2);
    b.cyl(0.035, 0.035, 0.06, steel(), 0.62 + i * 0.2, 0.24, 0.34, Math.PI / 2);
  }
  b.cyl(0.13, 0.13, 0.75, gloss(0xe7b81c), -0.3, 0.16, 1.2, 0, 0, Math.PI / 2, 12);
  b.cyl(0.045, 0.045, 0.8, steel(), 0.45, 0.16, 1.2, 0, 0, Math.PI / 2, 8);
  b.build(g, true, true);
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  ctx.g.add(g);
}

function kitArt(i: number) {
  const pal = [['#c81e2c', '#ffd23a'], ['#1748a8', '#7be0ff'], ['#141519', '#ff8a1f'], ['#12804a', '#f4f4ee']][i % 4];
  const names = ['썬더 대시', '블루 소닉', '블랙 타이거', '그린 코브라'];
  return picture(`kit${i % 4}`, 256, 192, (c, W, H) => {
    const gr = c.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, pal[0]);
    gr.addColorStop(1, '#111');
    c.fillStyle = gr;
    c.fillRect(0, 0, W, H);
    c.strokeStyle = pal[1];
    c.lineWidth = 5;
    for (let k = 0; k < 6; k++) {
      c.beginPath();
      c.moveTo(0, 150 - k * 14);
      c.lineTo(110 - k * 8, 120 - k * 10);
      c.stroke();
    }
    // the model on the box art
    c.fillStyle = pal[1];
    c.beginPath();
    c.moveTo(52, 128);
    c.quadraticCurveTo(100, 62, 150, 92);
    c.lineTo(226, 122);
    c.lineTo(220, 142);
    c.lineTo(60, 146);
    c.fill();
    c.fillStyle = '#111';
    for (const x of [88, 190]) {
      c.beginPath();
      c.arc(x, 145, 24, 0, 7);
      c.fill();
      c.fillStyle = '#ddd';
      c.beginPath();
      c.arc(x, 145, 10, 0, 7);
      c.fill();
      c.fillStyle = '#111';
    }
    words(c, names[i % 4], W / 2, 34, 36, '#fff', '#111');
    words(c, '1/32 · 4WD KIT', 184, 178, 17, '#fff');
  });
}

/** stacked model boxes; `n` boxes starting at x, along +x (or along +z if `alongZ`) */
function kitRow(b: Batch, x: number, y: number, z: number, n: number, ry: number, seed: number) {
  const dx = Math.cos(ry), dz = -Math.sin(ry);
  for (let i = 0; i < n; i++) {
    const k = (i * 5 + seed * 3 + (i >> 2)) % 4;
    const px = x + dx * i * 2.1, pz = z + dz * i * 2.1;
    const h = 1.45 + (((i + seed) * 7) % 3) * 0.14;
    b.box(1.9, h, 0.75, paint([0x8e1c28, 0x17386f, 0x222329, 0x125c3a][k], 0.4), px, y + h / 2, pz, 0, ry, 0, 0.03);
    quad(b, 1.84, h - 0.06, kitArt(k), px + Math.sin(ry) * 0.378, y + h / 2, pz + Math.cos(ry) * 0.378, ry);
  }
}

function soda(b: Batch, x: number, z: number) {
  b.cyl(0.24, 0.24, 0.85, gloss(0xd3202c), x, 0.425, z);
  b.cyl(0.245, 0.245, 0.25, gloss(0xf4f4f0), x, 0.45, z);
  b.cyl(0.2, 0.23, 0.06, steel(), x, 0.875, z);
  b.cyl(0.23, 0.2, 0.04, steel(), x, 0.02, z);
}

function crate(b: Batch, x: number, y: number, z: number, color: number, ry = 0) {
  const m = plastic(color);
  const c = Math.cos(ry), s = Math.sin(ry);
  const at = (lx: number, ly: number, lz: number, w: number, h: number, d: number) => b.box(w, h, d, m, x + lx * c + lz * s, y + ly, z - lx * s + lz * c, 0, ry, 0, 0.04);
  at(0, 0.08, 0, 2.8, 0.16, 2);
  for (const k of [-1, 1]) {
    for (const h of [0.55, 1.1]) {
      at(0, h, k * 0.95, 2.8, 0.22, 0.1);
      at(k * 1.35, h, 0, 0.1, 0.22, 2);
    }
    for (const j of [-1, 1]) at(k * 1.34, 0.62, j * 0.94, 0.16, 1.2, 0.16);
  }
  for (let i = 0; i < 12; i++) {
    const lx = -0.99 + (i % 4) * 0.66, lz = -0.6 + Math.floor(i / 4) * 0.6;
    const px = x + lx * c + lz * s, pz = z - lx * s + lz * c;
    b.cyl(0.24, 0.24, 1.1, gloss(0x2c5a34), px, y + 0.71, pz, 0, 0, 0, 10);
    b.cyl(0.09, 0.22, 0.4, gloss(0x2c5a34), px, y + 1.46, pz, 0, 0, 0, 10);
    b.cyl(0.1, 0.1, 0.1, steel(), px, y + 1.7, pz, 0, 0, 0, 8);
  }
}

function tree(ctx: Ctx, x: number, z: number, s: number) {
  const trunk = shared('bark', () => mat.wood(0x6b5138, { transparent: false, repeat: 0.4 }));
  const leaf = [0x3f7a34, 0x55913d].map((c) => shared(`leaf${c}`, () => pbr('grass', new THREE.Color(c).multiplyScalar(1.7), { transparent: false, repeat: 1 })));
  ctx.b.cyl(0.6 * s, 0.95 * s, 9 * s, trunk, x, 4.5 * s, z, 0, 0, 0, 9);
  const ball = new THREE.IcosahedronGeometry(1, ctx.low ? 1 : 2);
  const p = ball.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const k = 1 + 0.22 * Math.sin(v.x * 9 + v.y * 7) * Math.sin(v.z * 8);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  ball.computeVertexNormals();
  worldUV(ball, 0.6);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, d = i ? 2.6 * s : 0;
    const r = (i ? 2.2 : 3.2) * s;
    ctx.b.add(ball, leaf[i % 2], x + Math.cos(a) * d, (10 + (i % 3) * 1.1) * s, z + Math.sin(a) * d, 0, a, 0, [r, r * 0.85, r]);
  }
  ball.dispose();
}

// ---------------------------------------------------------------- themes
function paverMat() {
  return shared('pavers', () => {
    const s = makeSurface(512, (u, v) => {
      const row = Math.floor(v * 4);
      const uu = u * 2 + (row % 2) * 0.5;
      const bu = uu % 1, bv = (v * 4) % 1;
      const edge = Math.min(bu * 2, (1 - bu) * 2, bv, 1 - bv);
      const gap = Math.max(0, Math.min(1, (0.06 - edge) / 0.03));
      const id = (Math.floor(uu) % 2) * 7 + row * 3;
      const tone = ((id * 37) % 11) / 11;
      const grit = fbm(u, v, 80, 3, 11), stain = fbm(u, v, 4, 4, 5);
      const val = 128 + tone * 34 + grit * 46 - stain * 30 - gap * 75;
      const red = id % 5 === 0 ? 1 : 0;
      return { r: val + red * 26, g: val - red * 4, b: val - 4 - red * 12, h: (1 - gap) * 0.8 + grit * 0.2 + Math.min(edge, 0.15), rough: 0.88 };
    }, 3);
    return std({ map: s.map, normalMap: s.normalMap, roughness: 0.9, color: 0xd8d4cc });
  });
}

function ground(ctx: Ctx, m: THREE.Material, shadows: boolean, repeatM = 1) {
  const geo = worldUV(new THREE.PlaneGeometry(360, 360), repeatM);
  const gm = new THREE.Mesh(geo, m);
  gm.rotation.x = -Math.PI / 2;
  gm.position.set(ctx.cx, 0, ctx.cz);
  gm.receiveShadow = shadows;
  ctx.g.add(gm);
}

function gumball(ctx: Ctx, x: number, z: number, color: number) {
  const b = ctx.b;
  const body = plastic(color);
  b.box(2.6, 0.5, 2.3, paint(0x2b2d33), x, 0.25, z, 0, 0, 0, 0.1);
  for (const [dy] of [[0], [3.4]]) {
    const y = 0.5 + dy;
    b.box(2.5, 1.2, 2.1, body, x, y + 0.6, z, 0, 0, 0, 0.2, 2);
    b.box(1.6, 0.5, 0.12, steel(), x, y + 0.6, z + 1.06, 0, 0, 0, 0.05);
    b.cyl(0.22, 0.22, 0.18, gloss(0xf4f4f0), x - 0.45, y + 0.6, z + 1.16, Math.PI / 2);
    b.box(0.5, 0.09, 0.08, gloss(0xd12b2b), x - 0.45, y + 0.6, z + 1.27, 0, 0, 0.6, 0.02);
    // clear tank of capsules
    b.box(2.3, 1.7, 1.9, glass(), x, y + 2.05, z, 0, 0, 0, 0.3, 2);
    b.box(2.4, 0.22, 2, body, x, y + 3, z, 0, 0, 0, 0.1);
    for (let i = 0; i < (ctx.low ? 14 : 26); i++) {
      const cx = x - 0.75 + (i % 5) * 0.37 + ctx.rnd() * 0.08, cz = z - 0.45 + (Math.floor(i / 5) % 3) * 0.42;
      const cy = y + 1.45 + Math.floor(i / 15) * 0.4 + ctx.rnd() * 0.12;
      const s = new THREE.SphereGeometry(0.21, 10, 8);
      b.add(s, gloss([0xffd23a, 0xe94b4b, 0x3f8fe9, 0x3dbb6e, 0xf4f4f0][(i * 3) % 5]), cx, cy, cz);
      s.dispose();
    }
    quad(b, 2, 0.5, picture('gacha', 256, 64, (c) => {
      c.fillStyle = '#fff6c8';
      c.fillRect(0, 0, 256, 64);
      words(c, '뽑기 100원', 128, 34, 38, '#c41730');
    }), x, y + 2.85, z + 0.97);
  }
}

function shopTheme(ctx: Ctx, shadows: boolean) {
  const { b, cx, cz, R } = ctx;
  ground(ctx, paverMat(), shadows, 2.8);
  const bz = cz - R;
  const fz = bz - 3.2; // shop front plane
  // concrete step along the shop front
  b.box(48, 0.35, 5, concrete(0xd6d2c8), cx, 0.17, fz + 2.2, 0, 0, 0, 0.08);
  // building
  const plaster = concrete(0xead9b4);
  b.box(46, 8, 3, plaster, cx, 15.5, fz - 1.6, 0, 0, 0, 0.1);
  for (const s of [-1, 1]) b.box(9, 11.6, 3, brick(), cx + s * 18.5, 5.8, fz - 1.6, 0, 0, 0, 0.1);
  b.box(48, 0.7, 4, concrete(0x8c877e), cx, 19.8, fz - 1.4, 0, 0, 0, 0.1);
  // lit shop interior behind the sliding doors
  const interior = picture('interior', 1024, 384, (c, W, H) => {
    c.fillStyle = '#6a513a';
    c.fillRect(0, 0, W, H);
    for (let r = 0; r < 4; r++) {
      const y = 70 + r * 80;
      for (let x = 8; x < W - 20; ) {
        const w = 18 + ctx.rnd() * 44, h = 26 + ctx.rnd() * 34;
        c.fillStyle = ['#d9413c', '#2f6fd0', '#f0c030', '#2f9e5a', '#e9e4d6', '#9a5ac8', '#f08030'][Math.floor(ctx.rnd() * 7)];
        c.fillRect(x, y - h, w, h);
        c.fillStyle = 'rgba(255,255,255,.55)';
        c.fillRect(x + 3, y - h * 0.65, w - 6, h * 0.22);
        x += w + 4;
      }
      c.fillStyle = '#3b2a1c';
      c.fillRect(0, y, W, 9);
    }
  });
  quad(b, 28, 10.6, interior, cx, 6, fz - 1.4);
  const alu = shared('env_alu', () => std({ color: 0x8b6a44, roughness: 0.5 }));
  for (let i = 0; i <= 4; i++) b.box(0.3, 10.8, 0.3, alu, cx - 14 + i * 7, 5.8, fz - 0.15 - (i % 2) * 0.2, 0, 0, 0, 0.06);
  for (const y of [0.7, 4.4, 11.2]) b.box(28.3, y === 4.4 ? 0.22 : 0.5, 0.3, alu, cx, y, fz - 0.25, 0, 0, 0, 0.06);
  for (let i = 0; i < 4; i++) {
    quad(b, 6.7, 10.2, glass(), cx - 10.5 + i * 7, 6, fz - 0.2 - (i % 2) * 0.2);
    b.box(0.16, 1.2, 0.14, steel(), cx - 10.5 + i * 7 + (i % 2 ? -2.9 : 2.9), 5.2, fz - 0.05, 0, 0, 0, 0.05);
  }
  // striped canvas awning with scalloped valance
  const awn = picture('awning', 512, 128, (c, W, H) => {
    for (let i = 0; i < 16; i++) {
      c.fillStyle = i % 2 ? '#f3efe4' : '#c8302c';
      c.fillRect(i * 32, 0, 32, H);
    }
    for (let i = 0; i < 2000; i++) {
      c.fillStyle = `rgba(0,0,0,${ctx.rnd() * 0.08})`;
      c.fillRect(ctx.rnd() * W, ctx.rnd() * H, 3, 3);
    }
  }, 0.85);
  b.box(30, 0.14, 4.4, awn, cx, 11.55, fz + 1.7, 0.26, 0, 0, 0.04);
  for (let i = 0; i < 32; i++) {
    const s = new THREE.CircleGeometry(0.46, 10, Math.PI, Math.PI);
    b.add(s, paint(i % 2 ? 0xf3efe4 : 0xc8302c, 0.85), cx - 14.53 + i * 0.9375, 10.55, fz + 3.85);
    s.dispose();
    b.box(0.94, 0.45, 0.04, paint(i % 2 ? 0xf3efe4 : 0xc8302c, 0.85), cx - 14.53 + i * 0.9375, 10.76, fz + 3.83, 0, 0, 0, 0.01);
  }
  // signboard
  b.box(24.6, 4.2, 0.5, paint(0x2a3140), cx, 15.2, fz + 0.05, 0, 0, 0, 0.12);
  quad(b, 24, 3.7, picture('sign', 1024, 160, (c, W, H) => {
    c.fillStyle = '#1b4fb5';
    c.fillRect(0, 0, W, H);
    words(c, '행복 문 방 구', W / 2, 84, 112, '#ffe14a', '#0d2150');
    words(c, '학용품·완구', 128, 120, 30, '#fff');
    words(c, '미니카·조립식', W - 140, 120, 30, '#fff');
  }), cx, 15.2, fz + 0.32);
  for (const s of [-1, 1]) {
    // upper windows
    const x = cx + s * 18;
    b.box(6, 4.6, 0.3, paint(0x6d4c2f), x, 15.4, fz, 0, 0, 0, 0.08);
    quad(b, 5.4, 4, gloss(0x22303c), x, 15.4, fz + 0.17);
    b.box(0.16, 4, 0.12, paint(0x6d4c2f), x, 15.4, fz + 0.22);
    b.box(5.4, 0.16, 0.12, paint(0x6d4c2f), x, 15.4, fz + 0.22);
    // posters on the brick piers
    quad(b, 4.6, 6, picture(`poster${s}`, 256, 320, (c, W, H) => {
      c.fillStyle = s < 0 ? '#ffe27a' : '#bfe6ff';
      c.fillRect(0, 0, W, H);
      words(c, s < 0 ? '미니카' : '아이스크림', W / 2, 60, 46, '#c41730');
      words(c, s < 0 ? '대 회' : '시원해요!', W / 2, 130, 52, '#15316b');
      words(c, s < 0 ? '이번 일요일 2시' : '쭈쭈바 100원', W / 2, 220, 28, '#222');
      words(c, s < 0 ? '우승상품: 쫀드기' : '문방구 백', W / 2, 265, 24, '#444');
    }, 0.9), cx + s * 18.5, 5.8, fz - 0.06);
  }
  // gumball machines, soda crates, bench (평상), arcade cabinet
  gumball(ctx, cx - 17, fz + 2.3, 0xd5262e);
  gumball(ctx, cx - 13.8, fz + 2.3, 0x2b63c9);
  crate(b, cx + 17.5, 0.35, fz + 2.2, 0xd9a520, 0.1);
  crate(b, cx + 17.4, 1.6, fz + 2.2, 0x2f7ec9, -0.06);
  crate(b, cx + 14.4, 0.35, fz + 2.6, 0xc8332c, -0.2);
  const bench = wood(0xc9a173);
  const px = cx - R - 3, pz = cz + 2;
  for (let i = 0; i < 7; i++) b.box(0.8, 0.22, 11, bench, px - 2.6 + i * 0.86, 2.6, pz, 0, 0, 0, 0.05);
  for (const dx of [-2.5, 2.5]) for (const dz of [-5, 0, 5]) b.box(0.4, 2.5, 0.4, bench, px + dx, 1.25, pz + dz, 0, 0, 0, 0.06);
  soda(b, px + 0.5, pz - 2);
  soda(b, px - 0.8, pz - 1.3);
  const ax = cx + R + 2.5, az = cz - 8;
  b.box(4, 9, 4, plastic(0x2e3f8f), ax, 4.5, az, 0, -0.5, 0, 0.25, 2);
  quad(b, 3, 2.8, shared('screen', () => std({
    color: 0x000000, roughness: 0.15, emissive: 0xffffff, emissiveIntensity: 0.7,
    emissiveMap: canvasTex(128, 128, (c) => {
      c.fillStyle = '#05102a';
      c.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 40; i++) {
        c.fillStyle = ['#ff5a5a', '#5aff9a', '#ffe14a', '#5ab4ff'][i % 4];
        c.fillRect(ctx.rnd() * 120, ctx.rnd() * 90, 7, 5);
      }
      words(c, '갤러그', 64, 110, 22, '#fff');
    }),
  })), ax - Math.sin(0.5) * 2.02, 6.4, az + Math.cos(0.5) * 2.02, -0.5);
  b.box(3.6, 0.4, 1.4, paint(0x20232b), ax - Math.sin(0.5) * 2.4, 4.3, az + Math.cos(0.5) * 2.4, 0.2, -0.5, 0, 0.1);
  // yard walls, neighbours, poles and trees
  for (const s of [-1, 1]) {
    const x = cx + s * (R + 13);
    b.box(1.2, 6, R * 2 + 16, brick(), x, 3, cz + 2, 0, 0, 0, 0.08);
    b.box(1.6, 0.4, R * 2 + 16, concrete(0x8c877e), x, 6.2, cz + 2, 0, 0, 0, 0.1);
    for (let i = 0; i < 3; i++) {
      const hz = cz - R + 8 + i * 24, h = 13 + ((i + (s > 0 ? 1 : 0)) % 3) * 4;
      b.box(12, h, 17, concrete([0xd9cbb0, 0xb9c4c8, 0xd4b3a0][i]), x + s * 10, h / 2, hz, 0, 0, 0, 0.2);
      for (const k of [-1, 1]) b.box(7.2, 0.5, 18, paint([0x8a3b2e, 0x3b4a66, 0x55504a][i], 0.7), x + s * 10 + k * 3.1, h + 1.5, hz, 0, 0, -k * 0.45, 0.1);
      for (let w = 0; w < 3; w++) {
        b.box(0.2, 3, 3.2, paint(0x5b4a3a), x + s * 3.95, h - 3.2, hz - 5 + w * 5, 0, 0, 0, 0.04);
        b.box(0.1, 2.6, 2.8, gloss(0x263542), x + s * 3.84, h - 3.2, hz - 5 + w * 5, 0, 0, 0, 0.02);
      }
    }
    tree(ctx, cx + s * (R + 8), cz - R + 3, 1);
  }
  const pole = concrete(0xa9a49a);
  b.cyl(0.5, 0.7, 30, pole, cx + R + 9, 15, cz + 8, 0, 0, 0, 10);
  b.box(5, 0.35, 0.35, pole, cx + R + 9, 28, cz + 8);
  for (const dx of [-2.2, 2.2]) b.cyl(0.05, 0.05, 70, paint(0x1b1c1f), cx + R + 9 + dx, 28.4, cz - 16, Math.PI / 2 - 0.04, 0, 0, 5);
  // kids' things around the course
  const props = [
    (x: number, z: number) => backpack(ctx, x, z, 0.4, 0xc8332c),
    (x: number, z: number) => pitBox(ctx, x, z, -0.3),
    (x: number, z: number) => {
      sneaker(ctx, x - 0.6, z, 0.3, 0x2b63c9);
      sneaker(ctx, x + 0.5, z + 0.3, 0.05, 0x2b63c9);
    },
    (x: number, z: number) => backpack(ctx, x, z, -0.8, 0x2b63c9),
    (x: number, z: number) => {
      soda(b, x, z);
      soda(b, x + 0.8, z + 0.4);
    },
    (x: number, z: number) => {
      kitRow(b, x - 1, 0, z, 2, 0.15, 1);
      kitRow(b, x, 1.6, z, 1, -0.1, 2);
    },
    (x: number, z: number) => {
      sneaker(ctx, x - 0.5, z, -2.2, 0xd6336c);
      sneaker(ctx, x + 0.6, z - 0.2, -1.9, 0xd6336c);
    },
  ];
  ctx.spots.forEach((p, i) => props[i % props.length](p.x, p.y));
}

function onggi(b: Batch, x: number, z: number, s: number) {
  const m = shared('onggi', () => std({ color: 0x4a2a1a, roughness: 0.28 }));
  const g = new THREE.LatheGeometry([[0, 0], [0.8, 0], [1.25, 0.7], [1.4, 1.5], [1.2, 2.3], [0.8, 2.7], [0.9, 2.9], [0, 2.9]].map(([a, y]) => new THREE.Vector2(a, y)), 20);
  b.add(g, m, x, 0, z, 0, 0, 0, [s, s, s]);
  g.dispose();
  b.cyl(0.25 * s, 1.05 * s, 0.35 * s, m, x, 3.05 * s, z, 0, 0, 0, 20);
  b.cyl(0.18 * s, 0.22 * s, 0.25 * s, m, x, 3.3 * s, z, 0, 0, 0, 10);
}

function roofTheme(ctx: Ctx, shadows: boolean) {
  const { b, cx, cz, R } = ctx;
  // green waterproofing coat over the slab
  ground(ctx, shared('roofpaint', () => {
    const s = makeSurface(512, (u, v) => {
      const big = fbm(u, v, 4, 5, 12), fine = fbm(u, v, 96, 2, 8);
      const worn = Math.max(0, Math.min(1, (fbm(u, v, 6, 5, 33) - 0.66) * 4));
      const k = 0.86 + big * 0.22 + fine * 0.08;
      return { r: 78 * k + worn * 28, g: 128 * k + worn * 4, b: 102 * k + worn * 10, h: fine * 0.5 - worn * 0.3, rough: 0.62 + worn * 0.3 };
    }, 1.6);
    return std({ map: s.map, normalMap: s.normalMap, roughness: 0.75 });
  }), shadows, 16);
  const cap = concrete(0xc9c3b6);
  const rail = steel();
  const ex = R + 10, ez = R + 2;
  const wall = (x: number, z: number, w: number, d: number) => {
    b.box(w, 3.2, d, brick(), x, 1.6, z, 0, 0, 0, 0.08);
    b.box(w + 0.4, 0.45, d + 0.4, cap, x, 3.4, z, 0, 0, 0, 0.1);
    const along = w > d;
    const len = along ? w : d;
    for (let u = -len / 2 + 1; u < len / 2; u += 3.4) b.cyl(0.09, 0.09, 1.6, rail, x + (along ? u : 0), 4.3, z + (along ? 0 : u), 0, 0, 0, 8);
    b.cyl(0.11, 0.11, len, rail, x, 5.1, z, along ? 0 : Math.PI / 2, 0, along ? Math.PI / 2 : 0, 8);
  };
  wall(cx, cz - ez, ex * 2, 1);
  wall(cx, cz + ez, ex * 2, 1);
  wall(cx - ex, cz, 1, ez * 2);
  wall(cx + ex, cz, 1, ez * 2);
  // FRP water tank on a steel stand
  const tx = cx - R + 1, tz = cz - R + 5;
  for (const dx of [-2.6, 2.6]) for (const dz of [-2.6, 2.6]) b.box(0.35, 3.4, 0.35, rail, tx + dx, 1.7, tz + dz);
  b.box(6.4, 0.35, 6.4, rail, tx, 3.5, tz);
  const tank = plastic(0x3f86c4);
  b.cyl(3.2, 3.2, 5.6, tank, tx, 6.5, tz, 0, 0, 0, 28);
  for (const y of [4.6, 6.4, 8.2]) b.cyl(3.32, 3.32, 0.22, tank, tx, y, tz, 0, 0, 0, 28);
  b.cyl(1, 3.2, 1.1, tank, tx, 9.85, tz, 0, 0, 0, 28);
  b.cyl(1, 1, 0.45, plastic(0xf2c200), tx, 10.6, tz);
  b.cyl(0.18, 0.18, 6, rail, tx + 3.45, 3.3, tz, 0, 0, 0, 8);
  // stair house with a steel door
  const sx = cx + 8, sz = cz - R - 0.2;
  b.box(11, 11, 4, concrete(0xd8cdb8), sx, 5.5, sz - 0.6, 0, 0, 0, 0.12);
  b.box(11.8, 0.6, 4.8, concrete(0x7e786d), sx, 11.3, sz - 0.6, 0, 0, 0, 0.1);
  b.box(4.4, 7.6, 0.25, paint(0x3f6e68, 0.45), sx - 1.5, 3.8, sz + 1.45, 0, 0, 0, 0.06);
  b.box(0.18, 0.8, 0.18, steel(), sx + 0.2, 3.8, sz + 1.68, 0, 0, 0, 0.05);
  b.box(1.1, 0.7, 0.4, shared('rooflamp', () => std({ color: 0xffd9a0, emissive: 0xffc070, emissiveIntensity: 1.4 })), sx - 1.5, 8.6, sz + 1.55, 0, 0, 0, 0.15);
  // AC outdoor units
  for (const [x, z] of [[cx + R + 6, cz - 6], [cx + R + 6, cz - 1]]) {
    b.box(2.4, 3.4, 4.4, plastic(0xe6e3da), x, 1.9, z, 0, 0, 0, 0.25, 2);
    b.cyl(1.35, 1.35, 0.1, paint(0x23252a), x - 1.22, 1.9, z - 0.3, 0, 0, Math.PI / 2, 24);
    for (let i = 0; i < 7; i++) b.box(0.06, 0.07, 2.7 - Math.abs(i - 3) * 0.3, rail, x - 1.3, 0.9 + i * 0.34, z - 0.3, 0, 0, 0, 0.01);
    for (const k of [-1.5, 1.5]) b.box(2.6, 0.25, 0.4, paint(0x444850), x, 0.12, z + k);
  }
  // jangdok terrace
  for (let i = 0; i < 9; i++) onggi(b, cx - R - 5 + (i % 3) * 2.9, cz + 1 + Math.floor(i / 3) * 3, 0.75 + ((i * 3) % 4) * 0.12);
  // TV antenna
  const ax = cx + R - 3, az = cz - R + 3;
  b.cyl(0.14, 0.18, 14, rail, ax, 7, az, 0, 0, 0, 8);
  for (let i = 0; i < 5; i++) b.cyl(0.05, 0.05, 3.6 - i * 0.4, rail, ax, 13.6 - i * 0.8, az, 0, 0, Math.PI / 2, 6);
  // laundry line with pegged, rippled cloths
  const ly = 7.5, lz = cz + R - 1;
  for (const x of [cx + R - 14, cx + R + 3]) b.cyl(0.14, 0.14, ly, rail, x, ly / 2, lz - 6, 0, 0, 0, 8);
  b.cyl(0.03, 0.03, 17, paint(0x222), cx + R - 5.5, ly - 0.1, lz - 6, 0, 0, Math.PI / 2, 5);
  [0xfff1b0, 0xb0d8ff, 0xf2f0ea, 0xf3a0a8].forEach((col, i) => {
    const m = shared(`cloth${col}`, () => mat.fabric(col, { transparent: false, repeat: 4, side: THREE.DoubleSide }));
    const h = 2.6 + (i % 2) * 0.8;
    const g = new THREE.PlaneGeometry(3, h, 12, 6);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(p.getX(k) * 4 + i) * 0.22 * (0.5 - p.getY(k) / h));
    g.computeVertexNormals();
    const x = cx + R - 11.5 + i * 3.8;
    b.add(g, m, x, ly - 0.15 - h / 2, lz - 6);
    g.dispose();
    for (const k of [-1.2, 1.2]) b.box(0.14, 0.45, 0.2, wood(0xd9b27a), x + k, ly - 0.1, lz - 6);
  });
  // city below and around
  const facade = [0xc9b8a0, 0xa9786a, 0x8fa0ae].map((col, i) =>
    shared(`bld${i}`, () => {
      const t = canvasTex(128, 128, (c) => {
        c.fillStyle = '#' + col.toString(16).padStart(6, '0');
        c.fillRect(0, 0, 128, 128);
        for (let x = 0; x < 2; x++)
          for (let y = 0; y < 2; y++) {
            c.fillStyle = (x + y * 2 + i) % 3 === 0 ? '#ffd58a' : '#34404f';
            c.fillRect(12 + x * 64, 16 + y * 64, 40, 30);
            c.fillStyle = 'rgba(255,255,255,.5)';
            c.fillRect(31 + x * 64, 16 + y * 64, 3, 30);
          }
      }, true);
      t.repeat.set(0.13, 0.13);
      return std({ map: t, roughness: 0.8 });
    }),
  );
  for (let i = 0; i < (ctx.low ? 18 : 34); i++) {
    const a = (i / (ctx.low ? 18 : 34)) * Math.PI * 2, d = R + 42 + (i % 3) * 15;
    const h = 8 + ((i * 37) % 26), w = 9 + (i % 4) * 2.5;
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    b.box(w, h, 10, facade[i % 3], x, h / 2 - 4, z, 0, -a + Math.PI / 2, 0, 0.15);
    b.box(w + 0.8, 0.8, 10.8, paint(0x6a5f58, 0.9), x, h - 3.8, z, 0, -a + Math.PI / 2, 0, 0.1);
    if (i % 3 === 0) b.cyl(1.6, 1.6, 2.4, tank, x, h - 2.2, z, 0, 0, 0, 12);
  }
  const props = [
    (x: number, z: number) => pitBox(ctx, x, z, 0.2),
    (x: number, z: number) => backpack(ctx, x, z, -0.4, 0x2f8a5a),
    (x: number, z: number) => {
      // flower pots
      for (let i = 0; i < 3; i++) {
        const px = x - 1.2 + i * 1.2, pz = z + (i % 2) * 0.5;
        b.cyl(0.5, 0.36, 0.8, paint(0xb5593a, 0.85), px, 0.4, pz);
        b.cyl(0.55, 0.55, 0.14, paint(0xb5593a, 0.85), px, 0.83, pz);
        const s = new THREE.IcosahedronGeometry(0.55, 1);
        worldUV(s, 0.5);
        b.add(s, shared('potleaf', () => pbr('grass', 0x9fd07a, { transparent: false })), px, 1.3, pz, 0, i, 0, [1, 0.85, 1]);
        s.dispose();
      }
    },
    (x: number, z: number) => {
      sneaker(ctx, x - 0.5, z, 0.7, 0xe8a81f);
      sneaker(ctx, x + 0.6, z + 0.2, 0.3, 0xe8a81f);
    },
    (x: number, z: number) => {
      soda(b, x, z);
      soda(b, x + 0.7, z - 0.4);
    },
  ];
  ctx.spots.forEach((p, i) => props[i % props.length](p.x, p.y));
}

function kid(b: Batch, x: number, z: number, ry: number, shirt: number, seed: number) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const cap = (r: number, len: number, m: THREE.Material, lx: number, y: number, rz = 0, scale?: [number, number, number]) => {
    const g = new THREE.CapsuleGeometry(r, len, 5, 12);
    worldUV(g, 1);
    b.add(g, m, x + lx * c, y, z - lx * s, 0, ry, rz, scale);
    g.dispose();
  };
  const skin = paint([0xe8b58e, 0xd9a078, 0xf0c29c][seed % 3], 0.7);
  for (const k of [-0.55, 0.55]) {
    cap(0.43, 2.6, fabric(0x35507a), k, 2.1);
    b.box(0.85, 0.5, 1.45, plastic(seed % 2 ? 0xf2f1ec : 0x2b2d33), x + k * c + 0.25 * s, 0.25, z - k * s + 0.25 * c, 0, ry, 0, 0.22, 2);
  }
  cap(0.95, 1.5, fabric(shirt), 0, 5.2, 0, [1.05, 1, 0.75]);
  for (const k of [-1, 1]) {
    cap(0.33, 0.8, fabric(shirt), k * 1.2, 5.55, k * 0.25);
    cap(0.25, 1.3, skin, k * 1.45, 4.4, k * 0.1);
  }
  cap(0.3, 0.2, skin, 0, 6.85);
  const head = new THREE.SphereGeometry(0.98, 20, 16);
  b.add(head, skin, x, 7.85, z);
  head.dispose();
  const hair = new THREE.SphereGeometry(1.06, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  b.add(hair, paint(0x231b17, 0.55), x - 0.04 * s, 7.93, z - 0.04 * c, -0.35, ry, 0);
  hair.dispose();
  for (const k of [-0.34, 0.34]) b.cyl(0.09, 0.09, 0.05, paint(0x1c1412, 0.3), x + k * c + 0.93 * s, 7.85, z - k * s + 0.93 * c, Math.PI / 2, ry, 0, 8);
}

function hobbyTheme(ctx: Ctx, shadows: boolean) {
  const { b, cx, cz, R } = ctx;
  ground(ctx, shared('planks', () => pbr('wood', 0xb98a5e, { transparent: false, repeat: 0.22, roughness: 0.75 })), shadows);
  const bz = cz - R;
  const wz = bz - 6;
  const wallM = shared('hobbywall', () => mat.paint(0xdccfae, { transparent: false, repeat: 0.12, roughness: 2 }));
  const wainscot = wood(0x8a5d38);
  b.box(R * 2 + 32, 36, 1, wallM, cx, 18, wz - 0.6, 0, 0, 0, 0.05);
  for (const s of [-1, 1]) b.box(1, 36, R * 2 + 22, wallM, cx + s * (R + 16), 18, cz + 4, 0, 0, 0, 0.05);
  // shop-front wall behind the player, with the street windows
  const front = cz + R + 15;
  b.box(R * 2 + 32, 36, 1, wallM, cx, 18, front, 0, 0, 0, 0.05);
  b.box(R * 2 + 30, 3.4, 0.3, wainscot, cx, 1.7, front - 0.6);
  for (let i = -2; i <= 2; i++) {
    b.box(11, 13, 0.3, wainscot, cx + i * 14, 10, front - 0.55, 0, 0, 0, 0.08);
    quad(b, 10, 12, shared('street', () => std({ color: 0x9fc0d8, emissive: 0x5a7890, roughness: 0.1 })), cx + i * 14, 10, front - 0.75, Math.PI);
  }
  for (const s of [-1, 1]) b.box(0.3, 3.4, R * 2 + 22, wainscot, cx + s * (R + 15.4), 1.7, cz + 4);
  // wooden wall shelves full of kits
  const shelf = wood(0xa77448);
  const cols = Math.floor((R * 2 - 4) / 2.1);
  const x0 = cx - ((cols - 1) * 2.1) / 2;
  for (let r = 0; r < 4; r++) {
    const y = 1.6 + r * 2.5;
    b.box(cols * 2.1 + 1.2, 0.2, 1.5, shelf, cx, y - 0.1, wz + 0.5, 0, 0, 0, 0.04);
    kitRow(b, x0, y, wz + 0.55, cols, 0, r);
  }
  for (let i = 0; i <= 4; i++) b.box(0.25, 10.4, 1.55, shelf, cx - (cols * 2.1 + 1.2) / 2 + (i * (cols * 2.1 + 1.2)) / 4, 5.2, wz + 0.52, 0, 0, 0, 0.04);
  // side shelves
  for (const s of [-1, 1]) {
    const x = cx + s * (R + 14.6);
    for (let r = 0; r < 3; r++) {
      const y = 3.8 + r * 2.5;
      b.box(1.5, 0.2, 24, shelf, x, y - 0.1, cz - 4, 0, 0, 0, 0.04);
      kitRow(b, x, y, cz - 4 + s * 10.5, 11, (-s * Math.PI) / 2, r + 2);
    }
  }
  // banner
  quad(b, 30, 4.4, picture('banner', 1024, 152, (c, W, H) => {
    c.fillStyle = '#b3122f';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff';
    c.fillRect(0, 10, W, 6);
    c.fillRect(0, H - 16, W, 6);
    words(c, '🏁 미니카 전국대회 결승 🏁', W / 2, H / 2 + 4, 80, '#fff', '#5a0614');
  }, 0.85), cx, 14.6, wz + 0.05);
  for (const s of [-1, 1]) {
    // posters and daylight windows
    const x = cx + s * 24;
    b.box(8.6, 6.6, 0.3, wainscot, x, 15, wz + 0.02, 0, 0, 0, 0.08);
    quad(b, 8, 6, shared('window', () => std({
      color: 0x000000, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.1,
      emissiveMap: canvasTex(128, 96, (c) => {
        const gr = c.createLinearGradient(0, 0, 0, 96);
        gr.addColorStop(0, '#8fc4f0');
        gr.addColorStop(1, '#f2e6c8');
        c.fillStyle = gr;
        c.fillRect(0, 0, 128, 96);
        c.fillStyle = '#7c8a70';
        for (let i = 0; i < 5; i++) c.fillRect(i * 28, 62 + (i % 2) * 8, 22, 40);
      }),
    })), x, 15, wz + 0.19);
    b.box(0.2, 6, 0.2, wainscot, x, 15, wz + 0.25);
    b.box(8, 0.2, 0.2, wainscot, x, 15, wz + 0.25);
  }
  // glass display counter with a trophy
  const dx = cx - R - 6, dz = cz - 6;
  b.box(4.4, 3.6, 16, wainscot, dx, 1.8, dz, 0, 0, 0, 0.15);
  b.box(4.2, 2.4, 15.8, glass(), dx, 4.85, dz, 0, 0, 0, 0.08);
  b.box(4.5, 0.18, 16.1, steel(), dx, 6.1, dz, 0, 0, 0, 0.04);
  kitRow(b, dx + 0.4, 3.6, dz + 6, 6, Math.PI / 2, 3);
  const gold = shared('gold', () => std({ color: 0xe8b83a, metalness: 1, roughness: 0.22 }));
  const cup = new THREE.LatheGeometry([[0, 0], [0.8, 0], [0.7, 0.25], [0.18, 0.5], [0.15, 1.2], [0.5, 1.5], [1, 2.2], [1.1, 3], [0.98, 3], [0.85, 2.25], [0, 1.7]].map(([a, y]) => new THREE.Vector2(a, y)), 24);
  b.add(cup, gold, dx, 6.2, dz);
  cup.dispose();
  const handle = new THREE.TorusGeometry(0.55, 0.11, 6, 16);
  for (const k of [-1.15, 1.15]) b.add(handle, gold, dx + k, 8.6, dz);
  handle.dispose();
  // workbench with parts on the other side
  const tx = cx + R + 6;
  b.box(5, 0.3, 14, shelf, tx, 4, cz - 4, 0, 0, 0, 0.1);
  for (const x of [-2, 2]) for (const z of [-6.5, 6.5]) b.box(0.4, 3.9, 0.4, paint(0x3a3d45), tx + x, 1.95, cz - 4 + z);
  kitRow(b, tx - 1, 4.15, cz - 9, 2, -0.4, 5);
  soda(b, tx, cz - 2);
  // kids watching, and stools
  [0xe94b4b, 0x4b8fe9, 0xf2c200, 0x3dbb6e, 0x9a6ad8, 0xf08030].forEach((col, i) => {
    const left = i < 3;
    const x = cx + (left ? -1 : 1) * (R + 1 + (i % 3) * 0.7), z = cz + 5 + (i % 3) * 4.5;
    kid(b, x, z, left ? Math.PI / 2 - 0.3 * (i % 3) : -Math.PI / 2 + 0.3 * (i % 3), col, i);
  });
  for (const s of [-1, 1]) {
    const x = cx + s * (R + 6);
    b.cyl(1.2, 1.2, 0.35, plastic(s < 0 ? 0xc8332c : 0x2b63c9), x, 3, cz + 18);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      b.cyl(0.13, 0.13, 3, steel(), x + Math.cos(a) * 0.75, 1.5, cz + 18 + Math.sin(a) * 0.75, Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12, 8);
    }
  }
  const props = [
    (x: number, z: number) => pitBox(ctx, x, z, -0.4),
    (x: number, z: number) => backpack(ctx, x, z, 0.6, 0x7a4ac0),
    (x: number, z: number) => {
      kitRow(b, x - 1, 0, z, 2, -0.2, 2);
      kitRow(b, x - 0.2, 1.75, z, 1, 0.2, 3);
    },
    (x: number, z: number) => {
      sneaker(ctx, x - 0.5, z, 1.2, 0x22262d);
      sneaker(ctx, x + 0.6, z + 0.2, 1.0, 0x22262d);
    },
    (x: number, z: number) => soda(b, x, z),
    (x: number, z: number) => pitBox(ctx, x, z, 2.6),
  ];
  ctx.spots.forEach((p, i) => props[i % props.length](p.x, p.y));
}

// ---------------------------------------------------------------- garage workbench
function garage(ctx: Ctx, bench: THREE.Vector3, accent: number, shadows: boolean) {
  const g = new THREE.Group();
  g.position.copy(bench);
  const b = new Batch();
  const top = new THREE.Mesh(worldUV(new THREE.CircleGeometry(14, 40), 1), shared('benchwood', () => pbr('wood', 0xa9764a, { transparent: false, repeat: 0.3, roughness: 0.65 })));
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.01;
  top.receiveShadow = shadows;
  g.add(top);
  // turntable with a cutting mat
  b.cyl(2.75, 2.9, 0.26, gloss(0x23262e), 0, 0.14, 0, 0, 0, 0, 48);
  const mat_ = picture('cutmat', 512, 512, (c) => {
    c.fillStyle = '#1f6b4e';
    c.fillRect(0, 0, 512, 512);
    c.strokeStyle = 'rgba(235,255,240,.35)';
    for (let i = 0; i <= 512; i += 32) {
      c.lineWidth = i % 160 === 96 ? 3 : 1;
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i, 512);
      c.moveTo(0, i);
      c.lineTo(512, i);
      c.stroke();
    }
    c.lineWidth = 3;
    c.beginPath();
    c.arc(256, 256, 190, 0, 7);
    c.stroke();
    words(c, 'CUTTING MAT  A2', 256, 462, 22, 'rgba(235,255,240,.7)');
  }, 0.75);
  const disc = new THREE.CircleGeometry(2.55, 48);
  b.add(disc, mat_, 0, 0.285, 0, -Math.PI / 2, 0, 0);
  disc.dispose();
  const ring = new THREE.TorusGeometry(2.66, 0.045, 8, 64);
  b.add(ring, shared('ring', () => std({ color: accent, emissive: accent, emissiveIntensity: 0.55, roughness: 0.3 })), 0, 0.28, 0, Math.PI / 2, 0, 0);
  ring.dispose();
  // runner (sprue) with parts still attached
  const sp = plastic(0x9aa0aa);
  const sx = -3.9, sz = 1.6;
  for (const x of [-1.2, 0, 1.2]) b.box(0.07, 0.07, 2.2, sp, sx + x, 0.06, sz, 0, 0, 0, 0.03);
  for (const z of [-1.1, 0, 1.1]) b.box(2.47, 0.07, 0.07, sp, sx, 0.06, sz + z, 0, 0, 0, 0.03);
  const tor = new THREE.TorusGeometry(0.24, 0.07, 8, 20);
  for (let i = 0; i < 4; i++) {
    const x = sx - 0.6 + (i % 2) * 1.2, z = sz - 0.55 + Math.floor(i / 2) * 1.1;
    b.add(tor, i < 2 ? sp : plastic(0xff7a1a), x, 0.07, z, Math.PI / 2, 0, 0);
    b.box(0.34, 0.04, 0.04, sp, x - 0.42, 0.06, z);
  }
  // spare tyres
  for (let i = 0; i < 4; i++) b.add(tor, paint([0x1c1d20, 0x1c1d20, 0xd9b866, 0xd9b866][i], 0.85), 3.4 + (i % 2) * 0.62, 0.09, -2.4 - Math.floor(i / 2) * 0.62, Math.PI / 2, 0, 0, [1.05, 1.05, 2]);
  tor.dispose();
  b.build(g, shadows, shadows);
  const shadow = contactShadow(2.6, 1.9, 0.4);
  shadow.position.y = 0.292;
  g.add(shadow);
  // things lying around the mat (kept clear of the camera side)
  const inner: Ctx = { ...ctx, g, b };
  pitBox(inner, -0.8, -4.6, 0.25);
  kitRow(b, -6.4, 0, -3.2, 2, 0.6, 0);
  kitRow(b, -5.6, 1.75, -3.5, 1, 0.45, 2);
  for (let i = 0; i < 2; i++) {
    b.cyl(0.14, 0.14, 1, gloss(i ? 0x2f9e5a : 0x1a1b20), 3.9 + i * 0.35, 0.14, -0.9 + i * 0.1, Math.PI / 2, 0, 0.2);
    b.cyl(0.05, 0.05, 0.1, steel(), 3.9 + i * 0.35 + 0.1, 0.14, -0.4 + i * 0.1, Math.PI / 2, 0, 0.2);
  }
  soda(b, 2.6, -4.3);
  b.build(g, shadows, shadows);
  // soft shop interior far behind
  const back = new THREE.Mesh(
    new THREE.CylinderGeometry(14, 14, 16, 48, 1, true),
    shared('garageback', () =>
      new THREE.MeshBasicMaterial({
        side: THREE.BackSide,
        fog: false,
        map: canvasTex(1024, 256, (c, W, H) => {
          c.fillStyle = '#2b2521';
          c.fillRect(0, 0, W, H);
          c.filter = 'blur(3px)';
          for (let r = 0; r < 5; r++) {
            const y = H - 34 - r * 38;
            for (let x = 0; x < W; ) {
              const w = 18 + ctx.rnd() * 30, h = 18 + ctx.rnd() * 14;
              c.fillStyle = `hsl(${ctx.rnd() * 360},38%,${16 + ctx.rnd() * 18}%)`;
              c.fillRect(x, y - h, w, h);
              x += w + 3;
            }
            c.fillStyle = '#4a3525';
            c.fillRect(0, y, W, 5);
          }
          const gr = c.createLinearGradient(0, 0, 0, H);
          gr.addColorStop(0, '#171a24');
          gr.addColorStop(0.45, 'rgba(23,26,36,0)');
          c.fillStyle = gr;
          c.fillRect(0, 0, W, H);
        }),
      }),
    ),
  );
  back.position.y = 7;
  g.add(back);
  const spot = new THREE.PointLight(0xfff1dd, 30, 18);
  spot.position.set(2, 5, 4);
  g.add(spot);
  ctx.g.add(g);
}

/** greedy far-apart spots that keep clear of the course */
function propSpots(track: Track, n: number) {
  const xs = track.samples.map((s) => s.x), zs = track.samples.map((s) => -s.z);
  const x0 = Math.min(...xs) - 8, x1 = Math.max(...xs) + 8, z0 = Math.min(...zs) - 4, z1 = Math.max(...zs) + 10;
  const cand: THREE.Vector2[] = [];
  for (let x = x0; x <= x1; x += 1.5)
    for (let z = z0; z <= z1; z += 1.5) {
      let d = Infinity;
      for (let i = 0; i < track.samples.length; i += 2) d = Math.min(d, Math.hypot(x - xs[i], z - zs[i]));
      // close enough to be seen from the car, far enough never to touch the deck
      if (d > 4.4 && d < 7.5) cand.push(new THREE.Vector2(x, z));
    }
  const out: THREE.Vector2[] = [];
  let k = 7;
  while (out.length < n && cand.length) {
    let best = cand[k % cand.length], score = -1;
    if (out.length)
      for (const c of cand) {
        const d = Math.min(...out.map((o) => o.distanceTo(c)));
        if (d > score) (score = d), (best = c);
      }
    if (out.length && score < 5) break;
    out.push(best);
    k += 13;
  }
  return out;
}

export function buildWorld(track: Track, shadows: boolean): World {
  const theme = track.def.theme;
  const th = THEMES[theme];
  const g = new THREE.Group();
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const s of track.samples) {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minZ = Math.min(minZ, -s.z); maxZ = Math.max(maxZ, -s.z);
  }
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const radius = Math.max(maxX - minX, maxZ - minZ) / 2 + 3;
  const R = radius + 10;
  let seed = theme.length * 977;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const low = !shadows;
  const ctx: Ctx = { g, b: new Batch(), cx, cz, R, low, rnd, spots: propSpots(track, low ? 6 : 11) };

  const sunOff = theme === 'roof' ? new THREE.Vector3(-0.75, 0.55, 0.45) : theme === 'shop' ? new THREE.Vector3(-0.4, 0.8, 0.45) : new THREE.Vector3(-0.25, 0.9, 0.35);
  if (theme === 'shop') {
    g.add(skyDome({ top: 0x3b7fd4, horizon: 0xd3e4ee, ground: 0x9a958a, sunDir: sunOff }));
    shopTheme(ctx, shadows);
  } else if (theme === 'roof') {
    g.add(skyDome({ top: 0x54689c, horizon: 0xf6b58c, ground: 0x8a6a5c, sunDir: new THREE.Vector3(-0.8, 0.22, -0.55), sunColor: 0xffc07a }));
    roofTheme(ctx, shadows);
  } else hobbyTheme(ctx, shadows);
  ctx.b.build(g, shadows, shadows);

  // lights
  const [skyC, gndC, hemiI, sunC, sunI] = theme === 'shop' ? [0xdcecff, 0x8a7a66, 0.55, 0xfff1da, 2.1]
    : theme === 'roof' ? [0xcdd4ff, 0x8a6650, 0.55, 0xffbd84, 2.3]
    : [0xfff0dc, 0x6a5040, 0.55, 0xfff0d8, 1.7];
  g.add(new THREE.HemisphereLight(skyC, gndC, hemiI));
  const sun = new THREE.DirectionalLight(sunC, sunI);
  const ext = radius + 8;
  sun.position.copy(sunOff).normalize().multiplyScalar(ext * 2.4).add(new THREE.Vector3(cx, 0, cz));
  sun.target.position.set(cx, 0, cz);
  if (shadows) tuneSun(sun, ext);
  g.add(sun, sun.target);

  // garage workbench, far off to the side so it never shows in race views
  const bench = new THREE.Vector3(cx, 0, cz + R * 6 + 60);
  garage(ctx, bench, th.accent, shadows);

  return { group: g, center: new THREE.Vector3(cx, 0, cz), radius, sky: th.sky, fog: th.fog, bench, sun };
}
