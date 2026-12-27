/** Tower crane model. Gameplay reference points: jib axis along +X, trolley origin on the jib centreline,
 *  hoist sheaves 1.5 m below it; the operator's eye sits at (2.9, -2.35, -2.1) inside the cab. */
import * as THREE from 'three';
import { decal, mat } from '../../platform/gfx';
import { Batch, Lattice, M, V } from './build';
import { hazardTexture, signTexture } from './textures';

export interface CraneRig {
  group: THREE.Group;
  slew: THREE.Group;
  trolley: THREE.Group;
  /** hidden in first-person view */
  cab: THREE.Group;
  /** red obstruction lights (shared material, blinked by the game) */
  beacon: THREE.MeshStandardMaterial;
}

export interface CraneOpts { mastH: number; jibY: number; jibLen: number; backLen: number; cab: boolean; low: boolean }

export function buildCrane(accent: number, o: CraneOpts, shadows: boolean): CraneRig {
  const m = M();
  const paint = mat.paint(accent, { roughness: 0.95 });
  const beacon = mat.lamp(0xff2a1a, 2);
  const group = new THREE.Group();
  const slew = new THREE.Group();
  slew.position.y = o.jibY;
  group.add(slew);
  const mh = o.mastH;
  const low = o.low;

  // ---------------------------------------------------------------- base + mast
  const lm = new Lattice();
  const base = new Batch();
  base.box(m.concreteWarm, 5, 0.9, 5, 0, 0.45, 0, 0.06);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      base.box(m.concrete, 1.2, 1.1, 1.2, sx * 1.8, 1.4, sz * 1.8, 0.07);
      base.box(m.darkSteel, 0.5, 0.06, 0.5, sx, 0.93, sz);
      base.add(m.darkSteel, new THREE.TorusGeometry(0.13, 0.03, 5, 10), sx * 1.8, 2.03, sz * 1.8);
      for (const bx of [-0.18, 0.18]) for (const bz of [-0.18, 0.18]) base.cyl(m.steel, 0.035, 0.035, 0.14, sx + bx, 1.0, sz + bz, 6);
    }
  }
  const n = Math.round((mh - 0.9) / 2);
  const sh = (mh - 0.9) / n;
  const corners = [V(-1, 0, -1), V(1, 0, -1), V(1, 0, 1), V(-1, 0, 1)];
  for (let i = 0; i < n; i++) {
    const y0 = 0.9 + i * sh, y1 = y0 + sh;
    for (let c = 0; c < 4; c++) {
      const a = corners[c], b = corners[(c + 1) % 4];
      lm.tube(V(a.x, y0, a.z), V(a.x, y1, a.z), 0.24);
      lm.bar(V(a.x, y1, a.z), V(b.x, y1, b.z), 0.1);
      const flip = (i + c) % 2 === 0;
      lm.bar(V(a.x, flip ? y0 : y1, a.z), V(b.x, flip ? y1 : y0, b.z), 0.09);
      // bolted section joint
      if (i % 3 === 0 && i > 0) {
        base.box(m.darkSteel, 0.36, 0.07, 0.36, a.x, y0, a.z);
        if (!low) base.box(m.darkSteel, 0.34, 0.5, 0.06, a.x * 0.92, y0, a.z * 1.12);
      }
    }
    if (i % 4 === 2) {
      // rest platform with toe board
      base.box(m.darkSteel, 1.0, 0.05, 1.7, -0.35, y0, 0);
      base.box(m.yellow, 0.05, 0.14, 1.7, 0.16, y0 + 0.08, 0);
    }
  }
  if (!low) {
    // access ladder inside the mast
    for (const z of [-0.25, 0.25]) lm.bar(V(0.72, 1, z), V(0.72, mh - 0.2, z), 0.05);
    for (let y = 1.2; y < mh - 0.3; y += 0.32) lm.bar(V(0.72, y, -0.25), V(0.72, y, 0.25), 0.03);
  }
  lm.build(group, paint, shadows);
  base.build(group, shadows);

  // ---------------------------------------------------------------- slewing unit + tower head
  const ls = new Lattice();
  const b = new Batch();
  b.cyl(m.darkSteel, 1.38, 1.38, 0.2, 0, -1.3, 0, low ? 20 : 36);
  b.cyl(m.steel, 1.46, 1.46, 0.1, 0, -1.15, 0, low ? 20 : 36);
  if (!low) for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    b.box(m.steel, 0.09, 0.1, 0.07, Math.cos(a) * 1.49, -1.15, Math.sin(a) * 1.49, 0, 0, -a, 0);
  }
  b.box(paint, 2.6, 0.3, 2.4, 0, -0.95, 0, 0.08);
  for (const z of [-0.85, 0.85]) {
    b.cyl(m.darkSteel, 0.22, 0.22, 0.6, -0.9, -0.55, z, 12);
    b.cyl(m.blue, 0.17, 0.17, 0.3, -0.9, -0.12, z, 12);
  }
  // A-frame
  for (const z of [-0.65, 0.65]) {
    ls.tube(V(0.85, -0.85, z), V(0.1, 7.5, z * 0.2), 0.2);
    ls.tube(V(-0.85, -0.85, z), V(-0.1, 7.5, z * 0.2), 0.2);
  }
  const headAt = (y: number) => {
    const k = (y + 0.85) / 8.35;
    return { x: 0.85 - 0.75 * k, z: 0.65 - 0.52 * k };
  };
  for (let i = 0; i < 5; i++) {
    const y0 = -0.85 + i * 1.65, y1 = y0 + 1.65;
    const p = headAt(y0), q = headAt(Math.min(7.4, y1));
    for (const s of [-1, 1]) {
      ls.bar(V(p.x, y0, p.z * s), V(-q.x, Math.min(7.4, y1), q.z * s), 0.08);
      ls.bar(V(s * q.x, Math.min(7.4, y1), -q.z), V(s * q.x, Math.min(7.4, y1), q.z), 0.08);
    }
  }
  b.box(paint, 0.55, 0.35, 0.55, 0, 7.6, 0, 0.06);
  for (const z of [-0.2, 0.2]) b.cyl(m.darkSteel, 0.24, 0.24, 0.08, 0, 7.82, z, 14, Math.PI / 2);
  // anemometer + lightning rod
  b.rod(m.steel, V(0, 7.7, 0), V(0, 9.0, 0), 0.025);
  b.rod(m.steel, V(-0.35, 8.6, 0), V(0.35, 8.6, 0), 0.02);
  for (const x of [-0.35, 0.35]) b.add(m.dark, new THREE.SphereGeometry(0.07, 8, 6), x, 8.66, 0);
  b.add(beacon, new THREE.SphereGeometry(0.16, 10, 8), 0, 9.1, 0);

  // ---------------------------------------------------------------- jib (triangular section)
  const jl = o.jibLen;
  const panels = Math.round(jl / 1.8);
  const pl = jl / panels;
  for (let i = 0; i < panels; i++) {
    const x0 = i * pl, x1 = x0 + pl, xm = x0 + pl / 2;
    for (const z of [-0.7, 0.7]) {
      ls.tube(V(x0, -0.9, z), V(x1, -0.9, z), 0.18);
      ls.bar(V(x0, -0.9, z), V(xm, 0.9, 0), 0.085);
      ls.bar(V(xm, 0.9, 0), V(x1, -0.9, z), 0.085);
    }
    ls.bar(V(x0, -0.9, -0.7), V(x0, -0.9, 0.7), 0.08);
    ls.bar(V(x0, -0.9, i % 2 ? 0.7 : -0.7), V(x1, -0.9, i % 2 ? -0.7 : 0.7), 0.06);
    if (i < panels - 1) ls.tube(V(xm, 0.9, 0), V(xm + pl, 0.9, 0), 0.2);
    if (i % 5 === 0 && i > 0) for (const z of [-0.7, 0.7]) b.box(m.darkSteel, 0.3, 0.26, 0.26, x0, -0.9, z);
  }
  // jib nose: end frame, rope sheave, buffer and light
  b.box(paint, 0.2, 0.2, 1.6, jl, -0.9, 0, 0.03);
  b.cyl(m.darkSteel, 0.3, 0.3, 0.1, jl - 0.1, -0.62, 0, 16, Math.PI / 2);
  ls.tube(V(jl - pl / 2, 0.9, 0), V(jl, -0.55, 0), 0.14);
  b.box(m.rubber, 0.2, 0.2, 0.3, jl - 0.4, -1.12, 0, 0.05);
  b.add(beacon, new THREE.SphereGeometry(0.13, 10, 8), jl + 0.1, -0.55, 0);
  // hoist rope: winch -> tower head -> trolley line -> jib nose
  const drumX = -o.backLen * 0.42;
  b.rod(m.darkSteel, V(drumX, -0.2, 0), V(0, 7.95, 0), 0.025);
  b.rod(m.darkSteel, V(0, 7.95, 0), V(1.6, -0.6, 0), 0.025);
  b.rod(m.darkSteel, V(1.6, -0.62, 0), V(jl - 0.1, -0.32, 0), 0.025);
  // trolley travel rope
  b.rod(m.darkSteel, V(1.6, -1.02, 0.25), V(jl - 0.6, -1.02, 0.25), 0.015);

  // ---------------------------------------------------------------- counter jib
  const bl = o.backLen;
  for (const z of [-0.8, 0.8]) {
    b.box(paint, bl, 0.3, 0.18, -bl / 2, -0.9, z, 0.03);
    for (let x = 0.4; x <= bl; x += 1.5) ls.bar(V(-x, -0.75, z), V(-x, 0.25, z), 0.055);
    for (const y of [-0.25, 0.25]) ls.bar(V(-0.4, y, z), V(-bl + 0.1, y, z), 0.055);
  }
  for (let x = 0.2; x < bl; x += 0.3) b.box(m.darkSteel, 0.22, 0.04, 1.5, -x, -0.76, 0);
  // winch: drum, wound rope, motor, gearbox
  b.cyl(m.darkSteel, 0.42, 0.42, 1.0, drumX, -0.25, 0, 18, Math.PI / 2);
  for (let i = 0; i < (low ? 4 : 9); i++) b.add(m.steel, new THREE.TorusGeometry(0.43, 0.035, 4, 18), drumX, -0.25, -0.4 + i * (low ? 0.26 : 0.1));
  for (const z of [-0.55, 0.55]) {
    b.cyl(paint, 0.55, 0.55, 0.07, drumX, -0.25, z, 18, Math.PI / 2);
    b.box(m.darkSteel, 0.5, 0.6, 0.12, drumX, -0.55, z * 1.12);
  }
  b.cyl(m.blue, 0.26, 0.26, 0.6, drumX + 0.8, -0.45, 0.25, 14, Math.PI / 2);
  // electrics cabinet
  b.box(m.white, 1.1, 1.0, 0.6, -bl * 0.62, -0.25, -0.4, 0.05);
  b.box(m.dark, 0.04, 0.8, 0.03, -bl * 0.62, -0.25, -0.71);
  // concrete counterweights on hanger bars
  for (let i = 0; i < 3; i++) {
    const x = -bl + 1.0 + i * 1.25;
    b.box(m.concrete, 1.17, 1.1, 2.1, x, -1.7, 0, 0.07);
    for (const z of [-0.7, 0.7]) b.box(m.darkSteel, 0.14, 0.5, 0.16, x, -1.0, z);
    for (const z of [-0.8, 0.8]) b.add(m.rust, new THREE.TorusGeometry(0.1, 0.025, 4, 8), x, -1.15, z);
  }
  b.add(beacon, new THREE.SphereGeometry(0.11, 10, 8), -bl - 0.05, 0.35, 0.8);
  // ties (pendant bars with link joints)
  const tie = (x: number, y: number, z: number) => {
    const end = V(x, y, z);
    const st = V(0, 7.55, z * 0.25);
    ls.bar(st, end, 0.09);
    for (let k = 1; k < 4; k++) {
      const p = st.clone().lerp(end, k / 4);
      b.add(m.darkSteel, new THREE.SphereGeometry(0.09, 6, 5), p.x, p.y, p.z);
    }
    b.box(m.darkSteel, 0.3, 0.3, 0.12, x, y, z);
  };
  tie(jl * 0.55, 0.95, 0);
  tie(jl * 0.93, 0.95, 0);
  tie(-bl * 0.92, -0.7, -0.75);
  tie(-bl * 0.92, -0.7, 0.75);
  ls.build(slew, paint, shadows);
  b.build(slew, shadows);

  // signs on the counter jib and a warning band at the jib nose
  for (const s of [-1, 1]) {
    const sign = decal(signTexture('brand', 512, 96, '#f4f2ea', '#173a73', ['한빛타워 HT-40'], '#173a73'), Math.min(5.4, bl * 0.6), 0.9);
    sign.position.set(-bl * 0.55, -0.1, s * 0.9);
    sign.rotation.y = s > 0 ? 0 : Math.PI;
    slew.add(sign);
    for (let k = 1; k * 10 <= jl; k++) {
      const x = Math.min(jl - 0.8, k * 10);
      const plate = decal(signTexture('r' + k, 128, 64, '#ffffff', '#111', [`${k * 10}m`], '#111'), 0.8, 0.4);
      plate.position.set(x, -1.12, s * 0.8);
      plate.rotation.y = s > 0 ? 0 : Math.PI;
      slew.add(plate);
    }
  }

  // ---------------------------------------------------------------- operator cab
  const cab = new THREE.Group();
  slew.add(cab);
  if (o.cab) {
    const c = new Batch();
    const cx = 2.7, cy = -2.7, cz = -2.1;
    const w = 2.2, h = 2.0, d = 1.9;
    c.box(paint, w, 0.55, d, cx, cy - h / 2 + 0.275, cz, 0.12);
    c.box(paint, w + 0.3, 0.2, d + 0.25, cx - 0.05, cy + h / 2 - 0.05, cz, 0.09);
    c.box(m.dark, w + 0.5, 0.05, d + 0.1, cx + 0.05, cy + h / 2 + 0.07, cz, 0.02);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) c.box(paint, 0.11, h - 0.6, 0.11, cx + sx * (w / 2 - 0.07), cy + 0.2, cz + sz * (d / 2 - 0.07), 0.03);
    c.box(paint, 0.55, h - 0.6, d - 0.05, cx - w / 2 + 0.3, cy + 0.2, cz, 0.05); // rear wall
    c.box(paint, 0.06, h - 0.6, 0.06, cx + 0.2, cy + 0.2, cz - d / 2 + 0.03);
    // glazing
    c.box(m.glass, 0.03, h - 0.65, d - 0.2, cx + w / 2 - 0.06, cy + 0.2, cz);
    for (const s of [-1, 1]) c.box(m.glass, w - 0.7, h - 0.65, 0.03, cx + 0.25, cy + 0.2, cz + s * (d / 2 - 0.05));
    // wiper, door handle, work lamps
    c.rod(m.rubber, V(cx + w / 2, cy - 0.4, cz - 0.3), V(cx + w / 2, cy + 0.35, cz + 0.15), 0.02);
    c.box(m.chrome, 0.2, 0.05, 0.05, cx - 0.2, cy - 0.3, cz - d / 2 - 0.02);
    const lamp = mat.lamp(0xfff2c8, 1.2);
    for (const z of [-0.6, 0.6]) {
      c.box(m.dark, 0.2, 0.18, 0.28, cx + w / 2 + 0.12, cy + h / 2 - 0.2, cz + z, 0.04);
      c.box(lamp, 0.03, 0.12, 0.22, cx + w / 2 + 0.23, cy + h / 2 - 0.2, cz + z);
    }
    // interior: seat, operator, consoles
    c.box(m.dark, 0.5, 0.14, 0.55, cx - 0.25, cy - 0.35, cz, 0.05);
    c.box(m.dark, 0.14, 0.75, 0.55, cx - 0.55, cy, cz, 0.05);
    for (const z of [-0.45, 0.45]) {
      c.box(m.steel, 0.55, 0.35, 0.2, cx - 0.05, cy - 0.3, cz + z, 0.04);
      c.rod(m.dark, V(cx + 0.1, cy - 0.15, cz + z), V(cx + 0.14, cy + 0.08, cz + z), 0.025);
    }
    // gantry walkway with handrail, hanging from the slew platform
    c.box(m.darkSteel, w + 1.3, 0.07, 0.8, cx - 0.2, cy - h / 2 - 0.05, cz - d / 2 - 0.4);
    for (let x = -1.9; x <= 1.5; x += 0.85) c.rod(m.yellow, V(cx + x, cy - h / 2, cz - d / 2 - 0.77), V(cx + x, cy - h / 2 + 1.0, cz - d / 2 - 0.77), 0.028);
    for (const y of [0.55, 1.0]) c.rod(m.yellow, V(cx - 1.9, cy - h / 2 + y, cz - d / 2 - 0.77), V(cx + 1.5, cy - h / 2 + y, cz - d / 2 - 0.77), 0.028);
    for (const x of [-0.8, 0.8]) {
      c.box(paint, 0.14, 0.5, 0.14, cx + x, cy + h / 2 + 0.25, cz + 0.6);
      c.box(paint, 0.14, 0.14, 1.6, cx + x, cy + h / 2 + 0.5, cz + 1.3);
    }
    c.build(cab, shadows);
  }

  // ---------------------------------------------------------------- trolley
  const trolley = new THREE.Group();
  const t = new Batch();
  for (const z of [-0.88, 0.88]) {
    t.box(m.red, 1.7, 0.16, 0.14, 0, -1.08, z, 0.03);
    for (const x of [-0.7, 0.7]) {
      t.cyl(m.darkSteel, 0.14, 0.14, 0.12, x, -0.86, z, 14, Math.PI / 2);
      t.box(m.red, 0.14, 0.3, 0.06, x, -0.98, z * 1.09);
    }
  }
  for (const x of [-0.75, 0.75]) t.box(m.red, 0.14, 0.14, 1.75, x, -1.14, 0, 0.03);
  t.box(m.dark, 0.9, 0.18, 0.55, 0, -1.2, 0, 0.04);
  for (const x of [-0.16, 0.16]) {
    t.cyl(m.steel, 0.17, 0.17, 0.1, x * 1.7, -1.42, 0, 16, Math.PI / 2);
    for (const z of [-0.1, 0.1]) t.box(m.dark, 0.1, 0.34, 0.04, x * 1.7, -1.34, z);
  }
  t.box(new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.6 }), 1.7, 0.12, 0.02, 0, -1.08, -0.96);
  t.build(trolley, shadows);
  slew.add(trolley);
  return { group, slew, trolley, cab, beacon };
}

/** Hoist hook block; origin = hook centre used by the simulation (rope enters at y = +0.3). */
export function buildHookBlock(low: boolean): THREE.Group {
  const m = M();
  const g = new THREE.Group();
  const b = new Batch();
  const yellow = mat.paint(0xf2ae10);
  const shape = new THREE.Shape();
  shape.moveTo(-0.24, -0.2);
  shape.lineTo(0.24, -0.2);
  shape.lineTo(0.36, 0.02);
  shape.quadraticCurveTo(0.34, 0.32, 0, 0.33);
  shape.quadraticCurveTo(-0.34, 0.32, -0.36, 0.02);
  shape.closePath();
  const plate = () => new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1, curveSegments: low ? 4 : 8 });
  b.add(yellow, plate(), 0, 0, 0.13);
  b.add(yellow, plate(), 0, 0, -0.2);
  for (const x of [-0.16, 0.16]) {
    b.cyl(m.steel, 0.17, 0.17, 0.09, x, 0.09, 0, 18, Math.PI / 2);
    b.cyl(m.darkSteel, 0.12, 0.12, 0.11, x, 0.09, 0, 14, Math.PI / 2);
  }
  b.cyl(m.darkSteel, 0.035, 0.035, 0.52, 0, 0.09, 0, 10, Math.PI / 2);
  for (const z of [-0.27, 0.27]) b.cyl(m.chrome, 0.065, 0.065, 0.05, 0, 0.09, z, 6, Math.PI / 2);
  const haz = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.55 });
  for (const s of [-1, 1]) b.box(haz, 0.5, 0.13, 0.012, 0, -0.1, s * 0.226);
  b.box(m.darkSteel, 0.3, 0.08, 0.34, 0, -0.22, 0, 0.02);
  // swivel + forged hook + safety latch
  b.cyl(m.steel, 0.09, 0.11, 0.1, 0, -0.3, 0, 12);
  const curve = new THREE.CatmullRomCurve3([V(0, -0.32, 0), V(0, -0.46, 0), V(0.14, -0.57, 0), V(0.11, -0.72, 0), V(-0.05, -0.74, 0), V(-0.15, -0.63, 0), V(-0.14, -0.55, 0)]);
  b.add(m.red, new THREE.TubeGeometry(curve, low ? 14 : 26, 0.05, 8), 0, 0, 0);
  b.add(m.red, new THREE.SphereGeometry(0.05, 8, 6), -0.14, -0.55, 0);
  b.rod(m.chrome, V(0.02, -0.43, 0), V(-0.14, -0.56, 0), 0.016);
  b.build(g, false, false);
  return g;
}
