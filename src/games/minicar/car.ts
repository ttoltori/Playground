/**
 * The mini 4WD kit: moulded chassis with motor, gears and AA cells, glossy body shell with stickers,
 * plastic wheels with the chosen tyres, guide rollers on stays and the optional weights / brake.
 * Local frame: x forward, y up (0 = tyre contact), z lateral.
 */
import * as THREE from 'three';
import { mat, pbr } from '../../platform/gfx';
import { Batch, canvasTex, loft, plate, shared, sharedGeo, std, type Station } from './kit';
import type { Setup } from './parts';

export interface CarRig {
  group: THREE.Group;
  spin: THREE.Object3D[];
  tireR: number;
}

const plastic = (c: number) => shared(`pl${c}`, () => mat.plastic(c, { repeat: 1.5, bump: 0.5, transparent: false }));
const gloss = (c: number) => shared(`gl${c}`, () => std({ color: c, roughness: 0.22 }));
const metal = (c: number, rough = 0.3) => shared(`me${c}_${rough}`, () => std({ color: c, metalness: 1, roughness: rough }));
const rubber = (c: number, rough: number) => shared(`ru${c}_${rough}`, () => pbr('rubber', c, { transparent: false, repeat: 4, roughness: rough, bump: 0.6 }));

/** body shell stickers, painted in loft UV space (x: tail->nose, y: left skirt / top / right skirt) */
function liveryTex(color: number) {
  return canvasTex(512, 512, (g, W, H) => {
    const base = '#' + color.toString(16).padStart(6, '0');
    const lum = ((color >> 16) & 255) * 0.3 + ((color >> 8) & 255) * 0.59 + (color & 255) * 0.11;
    const ink = lum > 150 ? '#15171c' : '#f7f7f2';
    const alt = ((color >> 16) & 255) > 170 && ((color >> 8) & 255) < 120 ? '#1a4fd0' : '#e0262e';
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);
    const X = (u: number) => u * W, Y = (v: number) => (1 - v) * H;
    // twin centre stripes
    g.fillStyle = ink;
    g.fillRect(0, Y(0.545), W, H * 0.03);
    g.fillRect(0, Y(0.485), W, H * 0.03);
    // side flashes (both flanks)
    for (const side of [0, 1]) {
      g.save();
      if (side) {
        g.translate(0, H);
        g.scale(1, -1);
      }
      // canvas bottom = skirt
      g.fillStyle = alt;
      g.beginPath();
      g.moveTo(X(0.02), Y(0.03));
      g.lineTo(X(0.98), Y(0.09));
      g.lineTo(X(0.62), Y(0.13));
      g.lineTo(X(0.7), Y(0.16));
      g.lineTo(X(0.34), Y(0.2));
      g.lineTo(X(0.42), Y(0.23));
      g.lineTo(X(0.02), Y(0.29));
      g.closePath();
      g.fill();
      g.strokeStyle = ink;
      g.lineWidth = 6;
      g.stroke();
      g.restore();
    }
    const num = String((color % 89) + 7);
    const label = (u: number, v: number, rot: number, draw: () => void) => {
      g.save();
      g.translate(X(u), Y(v));
      g.rotate(rot);
      // loft UVs are stretched: compensate so stickers look square on the shell
      g.scale(0.82, 1);
      draw();
      g.restore();
    };
    const text = (s: string, size: number, fill: string, bg?: string) => {
      g.font = `italic 900 ${size}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const tw = g.measureText(s).width;
      if (bg) {
        g.fillStyle = bg;
        g.fillRect(-tw / 2 - 6, -size * 0.6, tw + 12, size * 1.2);
      }
      g.fillStyle = fill;
      g.fillText(s, 0, 2);
    };
    const roundel = () => {
      g.fillStyle = '#fbfbf7';
      g.beginPath();
      g.arc(0, 0, 42, 0, 7);
      g.fill();
      g.lineWidth = 6;
      g.strokeStyle = '#15171c';
      g.stroke();
      text(num, 50, '#15171c');
    };
    // number roundels on both flanks + nose
    label(0.34, 0.17, 0, roundel);
    label(0.34, 0.83, Math.PI, roundel);
    label(0.8, 0.5, Math.PI / 2, roundel);
    // sponsor stickers
    label(0.72, 0.2, 0, () => text('DASH-4', 34, '#fff', '#15171c'));
    label(0.72, 0.8, Math.PI, () => text('DASH-4', 34, '#fff', '#15171c'));
    label(0.11, 0.33, 0, () => text('★TURBO', 28, '#15171c', '#ffd923'));
    label(0.11, 0.67, Math.PI, () => text('★TURBO', 28, '#15171c', '#ffd923'));
    // moulded panel lines
    g.strokeStyle = 'rgba(0,0,0,.35)';
    g.lineWidth = 3;
    for (const u of [0.22, 0.63]) {
      g.beginPath();
      g.moveTo(X(u), 0);
      g.lineTo(X(u), H);
      g.stroke();
    }
  });
}

const S = (x: number, w: number, y0: number, y1: number): Station => ({ x, w, y0, y1 });

const geoShell = () =>
  sharedGeo('shell', () =>
    loft([S(-0.37, 0.15, 0.3, 0.43), S(-0.3, 0.17, 0.29, 0.47), S(-0.16, 0.155, 0.29, 0.5), S(0, 0.145, 0.29, 0.49), S(0.12, 0.155, 0.29, 0.47),
      S(0.24, 0.175, 0.29, 0.45), S(0.36, 0.165, 0.285, 0.42), S(0.46, 0.14, 0.28, 0.39), S(0.54, 0.1, 0.275, 0.355), S(0.575, 0.06, 0.28, 0.32)], 0.5),
  );
const geoCanopy = () =>
  sharedGeo('canopy', () =>
    loft([S(-0.2, 0.09, 0.47, 0.52), S(-0.14, 0.11, 0.47, 0.6), S(-0.05, 0.11, 0.47, 0.63), S(0.06, 0.105, 0.45, 0.61), S(0.16, 0.09, 0.44, 0.54), S(0.24, 0.05, 0.43, 0.46)], 0.7, 16),
  );

/** toothed gear disc in the XY plane */
function gearGeo(r: number, teeth: number) {
  const s = new THREE.Shape();
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2;
    const rr = i % 4 < 2 ? r : r * 0.84;
    if (i === 0) s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  for (let k = 0; k < 4; k++) {
    const h = new THREE.Path();
    const a = (k / 4) * Math.PI * 2 + 0.4;
    h.absarc(Math.cos(a) * r * 0.48, Math.sin(a) * r * 0.48, r * 0.17, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: false, curveSegments: 4 });
  g.translate(0, 0, -0.0175);
  return g;
}

/** one wheel centred on its axle (axle along z); outer face towards `side` */
function buildWheel(s: Setup, r: number, side: number) {
  const g = new THREE.Group();
  const b = new Batch();
  const hw = 0.08;
  const rim = r * [0.56, 0.62, 0.7][s.tire];
  const lathe = (pts: [number, number][], m: THREE.Material, seg = 32) => {
    const geo = new THREE.LatheGeometry(pts.map(([a, y]) => new THREE.Vector2(a, y)), seg);
    b.add(geo, m, 0, 0, 0, Math.PI / 2);
    geo.dispose();
  };
  if (s.tire === 0) {
    // fat porous sponge tyre, square shoulders
    const sponge = shared('sponge', () => pbr('rubber', 0xd9b866, { transparent: false, repeat: 7, roughness: 1.1, bump: 2.2 }));
    lathe([[rim, -hw], [r - 0.02, -hw], [r, -hw + 0.02], [r, hw - 0.02], [r - 0.02, hw], [rim, hw]], sponge);
  } else if (s.tire === 1) {
    // rubber tyre with tread blocks
    const rb = rubber(0x26272b, 0.95);
    const core = r - 0.018;
    lathe([[rim, -hw * 0.9], [core - 0.03, -hw], [core, -hw + 0.02], [core, hw - 0.02], [core - 0.03, hw], [rim, hw * 0.9]], rb);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      for (const k of [-1, 1]) {
        const aa = a + (k > 0 ? Math.PI / 18 : 0);
        b.box(0.036, 0.022, 0.062, rb, Math.cos(aa) * (r - 0.011), Math.sin(aa) * (r - 0.011), k * 0.036, 0, 0, aa + Math.PI / 2, 0.006);
      }
    }
  } else {
    // large low-profile slick with sidewall lettering ring
    const rb = rubber(0x17181b, 0.55);
    lathe([[rim, -hw * 0.9], [r - 0.045, -hw], [r - 0.014, -hw + 0.012], [r, -hw + 0.035], [r, hw - 0.035], [r - 0.014, hw - 0.012], [r - 0.045, hw], [rim, hw * 0.9]], rb, 40);
    const ring = new THREE.RingGeometry(r * 0.8, r * 0.84, 40, 1, 0.3, Math.PI * 0.6);
    for (const off of [0, Math.PI]) b.add(ring, gloss(0xf2d23a), 0, 0, side * (hw + 0.002), side < 0 ? Math.PI : 0, 0, off);
    ring.dispose();
  }
  // plastic wheel: rim barrel, lip, five spokes, axle nut
  const white = plastic(0xf0f0ea);
  const barrel = new THREE.CylinderGeometry(rim, rim, hw * 1.9, 28, 1, true);
  b.add(barrel, white, 0, 0, 0, Math.PI / 2);
  barrel.dispose();
  const lip = new THREE.TorusGeometry(rim * 0.93, rim * 0.09, 6, 28);
  b.add(lip, white, 0, 0, side * hw * 0.93);
  lip.dispose();
  b.cyl(rim * 0.92, rim * 0.92, 0.02, gloss(0x3a3d44), 0, 0, side * hw * 0.35, Math.PI / 2, 0, 0, 24);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.box(rim * 0.88, rim * 0.26, 0.028, white, Math.cos(a) * rim * 0.45, Math.sin(a) * rim * 0.45, side * hw * 0.8, 0, 0, a, 0.008);
  }
  b.cyl(rim * 0.3, rim * 0.34, 0.04, white, 0, 0, side * hw * 0.85, Math.PI / 2, 0, 0, 14);
  b.cyl(0.022, 0.022, 0.03, metal(0xd8dce2, 0.2), 0, 0, side * (hw + 0.012), Math.PI / 2, 0, 0, 6);
  b.build(g, true, false);
  return g;
}

export function buildCar(color: number, s: Setup, ghost = false): CarRig {
  const g = new THREE.Group();
  const spin: THREE.Object3D[] = [];
  const b = new Batch();
  const tireR = [0.2, 0.235, 0.275][s.tire];
  const chassis = plastic(0x33373f);
  const frp = shared('frp', () => pbr('fabric', 0x3a3d45, { transparent: false, repeat: 8, roughness: 0.45 }));
  const black = gloss(0x141519);
  const steel = metal(0xd5d9df, 0.25);
  const brass = metal(0xd9a94a, 0.3);
  const screw = (x: number, y: number, z: number) => {
    b.cyl(0.017, 0.019, 0.016, steel, x, y, z, 0, 0, 0, 10);
    b.box(0.022, 0.004, 0.005, black, x, y + 0.009, z, 0, 0.7, 0, 0.001);
  };

  // ---- chassis: tray, side guards, front and rear bumpers
  const tray = plate([[0.56, 0.1], [0.5, 0.17], [0.2, 0.19], [0.14, 0.25], [-0.14, 0.25], [-0.2, 0.19], [-0.5, 0.17], [-0.56, 0.1],
    [-0.56, -0.1], [-0.5, -0.17], [-0.2, -0.19], [-0.14, -0.25], [0.14, -0.25], [0.2, -0.19], [0.5, -0.17], [0.56, -0.1]], 0.08, 0.015);
  b.add(tray, chassis, 0, 0.2, 0);
  tray.dispose();
  for (const z of [0.19, -0.19]) b.box(0.3, 0.03, 0.014, chassis, 0, 0.245, z + Math.sign(z) * 0.055);
  // axles
  for (const x of [0.38, -0.38]) {
    b.cyl(0.018, 0.018, 0.56, steel, x, tireR, 0, Math.PI / 2, 0, 0, 8);
    // axle carriers
    for (const z of [0.14, -0.14]) b.box(0.09, Math.max(0.05, tireR - 0.17), 0.05, chassis, x, (tireR + 0.2) / 2, z);
  }

  // ---- AA cells on both flanks (chemistry = sleeve colour)
  const cell = [
    { body: 0x17181c, band: 0xd8862a, ink: '#ffd9a0', name: 'ALKALINE' },
    { body: 0xc23b2e, band: 0xf1e7d0, ink: '#8c1f16', name: 'MANGAN' },
    { body: 0x2f9e5a, band: 0xf4f4f0, ink: '#12603a', name: 'Ni-MH' },
  ][s.battery];
  const label = shared(`cell${s.battery}`, () =>
    std({
      roughness: 0.3,
      map: canvasTex(256, 128, (c, W, H) => {
        c.fillStyle = '#' + cell.body.toString(16).padStart(6, '0');
        c.fillRect(0, 0, W, H);
        c.fillStyle = '#' + cell.band.toString(16).padStart(6, '0');
        c.fillRect(0, 0, W, H * 0.28);
        c.fillStyle = '#fff';
        c.font = 'bold 30px sans-serif';
        c.textAlign = 'center';
        // cylinder side UV: u around, v along the cell -> write along the cell
        for (const u of [0.25, 0.75]) {
          c.save();
          c.translate(u * W, H * 0.62);
          c.rotate(Math.PI / 2);
          c.scale(0.55, 1);
          c.fillText(cell.name, 0, 10);
          c.restore();
        }
      }),
    }),
  );
  for (const z of [0.19, -0.19]) {
    const dir = z > 0 ? 1 : -1;
    const sleeve = new THREE.CylinderGeometry(0.052, 0.052, 0.32, 18, 1, true);
    b.add(sleeve, label, 0, 0.285, z, 0, 0, -dir * Math.PI / 2);
    sleeve.dispose();
    for (const k of [-1, 1]) b.cyl(0.05, 0.05, 0.012, steel, k * 0.164, 0.285, z, 0, 0, Math.PI / 2, 16);
    b.cyl(0.018, 0.018, 0.02, steel, dir * 0.178, 0.285, z, 0, 0, Math.PI / 2, 10);
    for (const x of [0.19, -0.19]) b.box(0.025, 0.09, 0.07, brass, x, 0.27, z);
  }

  // ---- motor: silver can across the rear, end bell coloured by tune
  const bell = [0xf2c71d, 0xff7d14, 0x1f6fe0, 0xe81f2e][s.motor];
  b.cyl(0.082, 0.082, 0.2, metal(s.motor === 3 ? 0x2b2e35 : 0xc9ced6, 0.3), -0.45, 0.325, -0.01, Math.PI / 2, 0, 0, 20);
  b.cyl(0.085, 0.085, 0.045, gloss(bell), -0.45, 0.325, 0.11, Math.PI / 2, 0, 0, 20);
  b.cyl(0.028, 0.028, 0.025, brass, -0.45, 0.325, 0.14, Math.PI / 2, 0, 0, 10);
  b.cyl(0.086, 0.086, 0.035, gloss(bell), -0.45, 0.325, -0.06, Math.PI / 2, 0, 0, 20);
  if (s.motor === 3) for (let i = 0; i < 4; i++) b.cyl(0.108, 0.108, 0.01, metal(0xe0303c, 0.35), -0.45, 0.325, -0.03 + i * 0.028, Math.PI / 2, 0, 0, 20);
  b.box(0.13, 0.05, 0.25, chassis, -0.45, 0.255, 0);
  // ---- gear train: ratio = spur size and colour
  const spurR = [0.092, 0.078, 0.063][s.gear];
  const spur = gearGeo(spurR, [20, 16, 12][s.gear]);
  b.add(spur, plastic([0x35c46a, 0xf2f2ee, 0xe2473c][s.gear]), -0.38, tireR + 0.02, -0.165);
  spur.dispose();
  const pinion = gearGeo(0.04, 8);
  b.add(pinion, brass, -0.45, 0.325, -0.165);
  pinion.dispose();
  b.cyl(0.016, 0.016, 0.075, steel, -0.45, 0.325, -0.135, Math.PI / 2, 0, 0, 8);

  // ---- body shell + canopy
  const livery = shared(`livery${color}`, () => new THREE.MeshPhysicalMaterial({ map: liveryTex(color), roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 }));
  b.add(geoShell(), livery);
  b.add(geoCanopy(), shared('canopy', () => new THREE.MeshPhysicalMaterial({ color: 0x4aa8e8, metalness: 0.55, roughness: 0.08, clearcoat: 1 })));
  b.box(0.12, 0.012, 0.022, black, -0.07, 0.632, 0);
  // headlight stickers
  for (const z of [0.06, -0.06]) b.box(0.05, 0.016, 0.042, shared('lamp', () => std({ color: 0xfff7d0, emissive: 0xffe9a0, emissiveIntensity: 0.5, roughness: 0.15 })), 0.515, 0.368, z, z * 3, 0, -0.45, 0.006);

  // ---- rear wing on two stays
  const wingM = gloss(0x202229);
  const wing = plate([[0.11, 0.25], [-0.09, 0.26], [-0.1, 0], [-0.09, -0.26], [0.11, -0.25], [0.13, 0]], 0.028, 0.01);
  b.add(wing, wingM, -0.52, 0.615, 0, 0, 0, -0.12);
  wing.dispose();
  b.box(0.035, 0.01, 0.5, gloss(color), -0.605, 0.637, 0, 0, 0, -0.12, 0.003);
  for (const z of [0.255, -0.255]) b.box(0.21, 0.09, 0.018, gloss(color), -0.525, 0.625, z, 0, 0, -0.12, 0.006);
  for (const z of [0.12, -0.12]) b.box(0.035, 0.24, 0.022, wingM, -0.5, 0.49, z, 0, 0, 0.1, 0.006);

  // ---- guide rollers on FRP stays
  const wide = s.roller === 1 || s.roller === 3;
  const bearing = s.roller >= 2;
  const rz = wide ? 0.52 : 0.44;
  const rh = wide ? 0.09 : 0.07;
  for (const x of [0.52, -0.52]) {
    const stay = plate([[0.055, rz + 0.04], [-0.055, rz + 0.04], [-0.05, 0.12], [-0.035, -0.12], [-0.055, -rz - 0.04], [0.055, -rz - 0.04], [0.035, -0.12], [0.05, 0.12]], 0.025, 0.006);
    b.add(stay, frp, x, 0.235, 0);
    stay.dispose();
    for (const z of [rz, -rz]) {
      b.cyl(0.026, 0.03, 0.05, brass, x, 0.262, z, 0, 0, 0, 10);
      if (bearing) {
        const ring = new THREE.LatheGeometry([[0.062, -rh / 2], [0.092, -rh / 2], [0.1, -rh / 4], [0.1, rh / 4], [0.092, rh / 2], [0.062, rh / 2], [0.062, -rh / 2]].map(([a, y]) => new THREE.Vector2(a, y)), 24);
        b.add(ring, metal(0xe6e9ee, 0.12), x, 0.3, z);
        ring.dispose();
        b.cyl(0.062, 0.062, rh * 0.45, black, x, 0.3, z, 0, 0, 0, 20);
        b.cyl(0.028, 0.028, rh * 0.8, steel, x, 0.3, z, 0, 0, 0, 12);
        for (let i = 0; i < 6; i++) b.cyl(0.011, 0.011, rh * 0.55, steel, x + Math.cos(i) * 0.046, 0.3, z + Math.sin(i) * 0.046, 0, 0, 0, 6);
      } else {
        const rr = new THREE.LatheGeometry([[0.02, -rh / 2], [0.092, -rh / 2], [0.1, -rh * 0.3], [0.078, 0], [0.1, rh * 0.3], [0.092, rh / 2], [0.02, rh / 2]].map(([a, y]) => new THREE.Vector2(a, y)), 20);
        b.add(rr, plastic(0xff7a1a), x, 0.3, z);
        rr.dispose();
      }
      screw(x, 0.305 + rh / 2, z);
    }
    for (const z of [0.07, -0.07]) screw(x * 0.96, 0.255, z);
  }

  // ---- weights / slope brake
  const lead = metal(0x8d939d, 0.45);
  if (s.weight === 1) {
    b.box(0.2, 0.05, 0.3, frp, 0.4, 0.46, 0, 0, 0, 0, 0.01);
    for (const z of [0.085, -0.085]) {
      b.cyl(0.066, 0.066, 0.1, lead, 0.4, 0.535, z, 0, 0, 0, 16);
      screw(0.4, 0.593, z);
    }
  }
  if (s.weight === 3) {
    b.box(0.16, 0.05, 0.24, lead, 0.42, 0.45, 0, 0, 0, 0, 0.012);
    screw(0.42, 0.482, 0.07);
    screw(0.42, 0.482, -0.07);
  }
  if (s.weight === 2 || s.weight === 3) {
    const bw = s.weight === 2 ? 0.46 : 0.34;
    const sponge = shared('brake', () => pbr('rubber', s.weight === 2 ? 0x2a2b30 : 0x2a2b30, { transparent: false, repeat: 9, bump: 2.5 }));
    b.box(0.26, 0.05, bw, sponge, -0.7, 0.19, 0, 0, 0, -0.08, 0.012);
    b.box(0.22, 0.018, bw + 0.03, frp, -0.69, 0.224, 0, 0, 0, -0.08, 0.004);
    b.box(0.03, 0.012, bw, gloss(0x2f7fe0), -0.79, 0.245, 0, 0, 0, -0.08, 0.003);
    for (const z of [bw * 0.3, -bw * 0.3]) screw(-0.66, 0.238, z);
  }
  b.build(g, true, false);

  // ---- wheels
  for (const [x, z] of [[0.38, 0.33], [0.38, -0.33], [-0.38, 0.33], [-0.38, -0.33]]) {
    const w = buildWheel(s, tireR, Math.sign(z));
    w.position.set(x, tireR, z);
    g.add(w);
    spin.push(w);
  }

  if (ghost) {
    const gm = shared('ghost', () => new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.22, depthWrite: false }));
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = gm;
      m.castShadow = false;
    });
  }
  return { group: g, spin, tireR };
}
