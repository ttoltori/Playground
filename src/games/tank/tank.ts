/** The 1/35 battery-motor plastic kit tank: moulded hull and turret, rubber-band tracks, decals, stowage. */
import * as THREE from 'three';
import { contactShadow, pbr, rbox, worldUV } from '../../platform/gfx';
import { Bag, cached, lathe, quality, std, xform } from './kit';
import { numberDecal } from './textures';

export interface TankModel {
  root: THREE.Group;
  turret: THREE.Group;
  barrel: THREE.Group;
  muzzle: THREE.Object3D;
  wheels: THREE.Mesh[][]; // [left, right]
  tintable: THREE.MeshStandardMaterial[];
  flag: THREE.Object3D;
  /** advance the rubber track of one side (0 left, 1 right) by a distance in model units */
  rollTrack(side: number, dist: number): void;
  blob: THREE.Object3D;
}

// ---------------------------------------------------------------- tracks
const END_Z = 1.24;
const CY = 0.35;
const R = 0.29;
const RUN = END_Z * 2;
const LOOP = RUN * 2 + Math.PI * 2 * R;
const PADS = 46;
const ROAD_R = 0.235;

/** position (z, y) and tangent pitch of the track loop at arc length s; bottom run goes front to rear */
function track(s: number, out: { z: number; y: number; rx: number }) {
  s = ((s % LOOP) + LOOP) % LOOP;
  const arc = Math.PI * R;
  if (s < RUN) { out.z = -END_Z + s; out.y = CY - R; out.rx = 0; return; }
  s -= RUN;
  if (s < arc) { const a = -Math.PI / 2 + s / R; out.z = END_Z + Math.cos(a) * R; out.y = CY + Math.sin(a) * R; out.rx = -s / R; return; }
  s -= arc;
  if (s < RUN) { out.z = END_Z - s; out.y = CY + R; out.rx = Math.PI; return; }
  s -= RUN;
  const a = Math.PI / 2 + s / R;
  out.z = -END_Z + Math.cos(a) * R; out.y = CY + Math.sin(a) * R; out.rx = Math.PI - s / R;
}

function bandGeometry(width: number) {
  const n = 72;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const p = { z: 0, y: 0, rx: 0 };
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * LOOP;
    track(i === n ? 0 : s, p);
    pos.push(-width / 2, p.y, p.z, width / 2, p.y, p.z);
    uv.push(0, s, width, s);
    if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function padGeometry() {
  const b = new Bag();
  const m = std(0xffffff);
  b.add(m, rbox(0.43, 0.05, 0.085, 0.012, 1), { y: -0.012 });
  b.add(m, new THREE.BoxGeometry(0.05, 0.07, 0.05), { y: 0.04 });
  for (const x of [-0.13, 0.13]) b.add(m, new THREE.BoxGeometry(0.1, 0.018, 0.035), { x, y: -0.044 });
  const g = new THREE.Group();
  return b.build(g)[0].geometry;
}

// ---------------------------------------------------------------- wheels
/** road wheel / sprocket lying along X, vertex-coloured (black tyre, hull-coloured disc) */
function wheelGeometry(r: number, kind: 'road' | 'sprocket' | 'idler', side: number) {
  const parts: THREE.BufferGeometry[] = [];
  const tint = (geo: THREE.BufferGeometry, v: number) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(v), 3));
    parts.push(g);
  };
  const seg = quality.mobile ? 12 : 20;
  const lay = (g: THREE.BufferGeometry, x = 0) => xform(g, { x: x * side, rz: -(side * Math.PI) / 2 });
  if (kind === 'road') {
    tint(lay(lathe([[r * 0.74, -0.07], [r * 0.95, -0.07], [r, -0.045], [r, 0.045], [r * 0.95, 0.07], [r * 0.74, 0.07]], seg)), 0.1);
  } else {
    tint(lay(lathe([[r * 0.74, -0.05], [r * 0.9, -0.05], [r * 0.9, 0.05], [r * 0.74, 0.05]], seg)), 0.8);
  }
  if (kind === 'sprocket') {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      tint(xform(new THREE.BoxGeometry(0.08, 0.075, 0.055), { x: side * 0.02, y: Math.cos(a) * r * 0.94, z: Math.sin(a) * r * 0.94, rx: a }), 0.75);
    }
  }
  // dished disc + hub cap (outer face points along +side*X)
  tint(lay(lathe([[r * 0.78, 0.075], [r * 0.7, 0.04], [r * 0.34, 0.055], [r * 0.3, 0.1], [r * 0.14, 0.12], [0.001, 0.125]], seg)), 1);
  tint(lay(new THREE.CircleGeometry(r * 0.78, seg).rotateX(Math.PI / 2), -0.04), 0.5);
  const holes = kind === 'road' ? 5 : 6;
  for (let i = 0; i < holes; i++) {
    const a = (i / holes) * Math.PI * 2;
    const at = (k: number, x: number) => ({ x: side * x, y: Math.cos(a) * r * k, z: Math.sin(a) * r * k, rz: -Math.PI / 2 });
    tint(xform(new THREE.CylinderGeometry(r * 0.1, r * 0.1, 0.01, 8), at(0.52, 0.056)), 0.22);
    tint(xform(new THREE.CylinderGeometry(r * 0.035, r * 0.035, 0.03, 6), at(0.24, 0.11)), 0.6);
  }
  const b = new Bag();
  const m = std(0xffffff);
  for (const p of parts) {
    let l = p;
    if (!l.attributes.uv) l = worldUV(l, 1);
    b.add(m, l);
  }
  return b.build(new THREE.Group())[0].geometry;
}

/** extrude a top-view outline [x,z] upward from y0 with bevelled edges */
function slab(outline: [number, number][], y0: number, h: number, bevel = 0.04) {
  const s = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0 + bevel, 0);
  return worldUV(g, 2);
}
/** extrude a side-view outline [z,y] across the width with bevelled edges */
function sideSlab(outline: [number, number][], width: number, bevel = 0.04) {
  const s = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(-z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 });
  g.rotateY(Math.PI / 2);
  g.translate(-width / 2 + bevel, 0, 0);
  return worldUV(g, 2);
}

// ---------------------------------------------------------------- tank
export function buildTank(hull: number, accent: number, scale: number, opt: { boss?: boolean; player?: boolean } = {}): TankModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(scale);
  root.add(body);
  const tintable: THREE.MeshStandardMaterial[] = [];
  const keep = <T extends THREE.MeshStandardMaterial>(m: T) => { tintable.push(m); return m; };
  const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();
  const own = (c: number, rough = 1.75) => keep(pbr('plastic', c, { roughness: rough, envMapIntensity: 0.9, transparent: false }));
  const solid = (c: number, roughness: number, metalness = 0) => keep(new THREE.MeshStandardMaterial({ color: c, roughness, metalness }));

  const hullM = own(hull);
  const turM = own(shade(hull, 1.1), 1.6);
  const darkM = own(shade(hull, 0.62), 2.1);
  const accM = own(accent, 1.3);
  const wheelM = own(shade(hull, 0.92), 2);
  wheelM.vertexColors = true;
  const rubberM = keep(pbr('rubber', 0x2b2925, { roughness: 0.85, repeat: 4, transparent: false }));
  rubberM.side = THREE.DoubleSide;
  // all the small bits share one vertex-coloured material per tank (one draw call per assembly)
  const bitsM = solid(0xffffff, 0.4, 0.42);
  bitsM.vertexColors = true;
  const swatch = (c: number) => cached(`swatch${c}`, () => {
    const m = new THREE.MeshStandardMaterial();
    m.userData = { tint: new THREE.Color(c), into: bitsM };
    return m;
  });
  // the cache is shared by all tanks, so point each swatch at this tank's material
  const bit = (c: number) => { const m = swatch(c); m.userData.into = bitsM; return m; };
  const gunM = bit(0x50564e);
  const steelM = bit(0xc4c8cc);
  const blackM = bit(0x1a1b1d);
  const woodM = bit(0x9a6a38);
  const redM = bit(0xc22a22);
  const lensM = cached('lens', () => new THREE.MeshStandardMaterial({ color: 0xfff1c4, roughness: 0.04, metalness: 0.4, emissive: 0x554422 }));
  const num = opt.player ? '07' : opt.boss ? '99' : hull === 0x8c939b ? '214' : '35';
  const decalM = keep(new THREE.MeshStandardMaterial({ map: numberDecal(num), transparent: true, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }));
  const fine = !quality.mobile;

  const b = new Bag();
  const screw = (x: number, y: number, z: number) => {
    if (!fine) return;
    b.cyl(steelM, 0.028, 0.03, 0.016, { x, y, z }, 10);
    b.add(blackM, new THREE.BoxGeometry(0.036, 0.006, 0.008), { x, y: y + 0.008, z, ry: 0.6 });
    b.add(blackM, new THREE.BoxGeometry(0.008, 0.006, 0.036), { x, y: y + 0.008, z, ry: 0.6 });
  };

  // ---- hull: tub between the tracks, upper hull with sloped glacis, panel seams
  b.add(darkM, sideSlab([[-1.2, 0.2], [1.2, 0.2], [1.3, 0.5], [-1.3, 0.5]], 1.5));
  b.add(hullM, sideSlab([[-1.44, 0.62], [-1.42, 0.72], [-0.74, 0.9], [1.24, 0.9], [1.4, 0.78], [1.38, 0.46], [-1.24, 0.46]], 1.56));
  const glA = Math.atan2(0.18, 0.68); // glacis slope
  const onGlacis = (z: number, off = 0.052) => ({ y: 0.72 + ((z + 1.42) / 0.68) * 0.18 + off, z, rx: -glA });
  // driver hatch, vision slit, hull machine gun ball, spare track links on the nose
  b.box(darkM, 0.36, 0.035, 0.3, { x: -0.36, ...onGlacis(-0.96) }, 0.012);
  b.box(blackM, 0.2, 0.035, 0.045, { x: -0.36, ...onGlacis(-1.12, 0.065) }, 0.008);
  b.add(hullM, new THREE.SphereGeometry(0.085, 12, 8), { x: 0.4, ...onGlacis(-1.02, 0.035) });
  b.cyl(gunM, 0.02, 0.026, 0.22, { x: 0.4, y: 0.87, z: -1.14, rx: Math.PI / 2 }, 8);
  for (let i = 0; i < 5; i++) b.box(gunM, 0.13, 0.05, 0.1, { x: -0.3 + i * 0.15, ...onGlacis(-1.3, 0.06) }, 0.012);
  // deck seams
  for (const z of [-0.62, 0.72]) b.add(blackM, new THREE.BoxGeometry(1.46, 0.006, 0.012), { y: 0.942, z });
  // engine deck: grilles and hatches
  for (const x of [-0.42, 0.42]) {
    b.box(darkM, 0.5, 0.035, 0.5, { x, y: 0.95, z: 0.96 }, 0.012);
    for (let i = 0; i < (fine ? 6 : 3); i++) b.add(blackM, new THREE.BoxGeometry(0.4, 0.012, 0.028), { x, y: 0.972, z: 0.77 + i * (fine ? 0.074 : 0.148) });
  }
  for (const [x, z] of [[-0.68, -0.66], [0.68, -0.66], [-0.68, 1.22], [0.68, 1.22]]) screw(x, 0.945, z);
  // rear plate: exhausts, tow eyes, number
  for (const x of [-0.42, 0.42]) {
    b.cyl(darkM, 0.085, 0.085, 0.34, { x, y: 0.79, z: 1.46, rz: Math.PI / 2 }, 14);
    for (const dx of [-0.11, 0.11]) b.add(gunM, new THREE.TorusGeometry(0.088, 0.012, 6, 16), { x: x + dx, y: 0.79, z: 1.46, ry: Math.PI / 2 });
    b.cyl(gunM, 0.04, 0.04, 0.12, { x, y: 0.67, z: 1.48 }, 10);
    b.cyl(blackM, 0.028, 0.028, 0.01, { x, y: 0.608, z: 1.48 }, 10);
  }
  for (const x of [-0.55, 0.55]) for (const z of [-1.4, 1.4]) b.add(gunM, new THREE.TorusGeometry(0.055, 0.018, 6, 10), { x, y: 0.54, z, ry: Math.PI / 2 });
  b.add(decalM, new THREE.PlaneGeometry(0.4, 0.2), { y: 0.66, z: 1.425 });
  // identification stripes in the owner's colour
  if (opt.player) {
    for (const x of [0.12, 0.26]) b.add(accM, new THREE.BoxGeometry(0.08, 0.012, 0.66), { x, ...onGlacis(-1.06, 0.046) });
    for (const s of [-1, 1]) b.add(accM, new THREE.BoxGeometry(0.012, 0.07, 2.2), { x: s * 0.787, y: 0.79, z: 0.08 });
  }

  // ---- battery box with rocker switch and leads (the motor kit part)
  b.box(blackM, 0.52, 0.16, 0.3, { y: 1.0, z: 1.19 }, 0.035);
  b.box(darkM, 0.44, 0.022, 0.24, { y: 1.088, z: 1.19 }, 0.01);
  screw(0.17, 1.1, 1.19);
  b.box(steelM, 0.13, 0.02, 0.09, { x: -0.1, y: 1.102, z: 1.19 }, 0.006);
  b.box(redM, 0.08, 0.045, 0.06, { x: -0.1, y: 1.125, z: 1.19, rz: 0.28 }, 0.012);
  b.tube(redM, [[0.24, 1.0, 1.14], [0.42, 1.08, 0.96], [0.36, 0.99, 0.74], [0.3, 0.9, 0.62]], 0.017);
  b.tube(blackM, [[0.24, 0.96, 1.22], [0.5, 1.02, 1.02], [0.46, 0.97, 0.78], [0.42, 0.9, 0.66]], 0.017);

  // ---- tracks side: fenders with stowage, headlights
  for (const s of [-1, 1]) {
    b.box(hullM, 0.46, 0.045, 2.86, { x: s * 1.0, y: 0.715, z: 0 }, 0.016);
    b.box(hullM, 0.46, 0.035, 0.26, { x: s * 1.0, y: 0.675, z: -1.52, rx: -0.42 }, 0.012);
    b.box(hullM, 0.46, 0.035, 0.2, { x: s * 1.0, y: 0.68, z: 1.49, rx: 0.42 }, 0.012);
    b.box(darkM, 0.03, 0.09, 2.86, { x: s * 0.79, y: 0.76, z: 0 }, 0.008);
    for (let i = 0; i < 6; i++) b.box(darkM, 0.4, 0.008, 0.022, { x: s * 1.01, y: 0.742, z: -1.2 + i * 0.48 }, 0.003);
    for (const z of [-1.3, -0.3, 0.7, 1.3]) screw(s * 1.18, 0.744, z);
    // headlight with lens and guard
    b.cyl(darkM, 0.075, 0.06, 0.11, { x: s * 0.9, y: 0.83, z: -1.34, rx: Math.PI / 2 }, 14);
    b.add(lensM, new THREE.SphereGeometry(0.062, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), { x: s * 0.9, y: 0.83, z: -1.395, rx: -Math.PI / 2, sy: 0.4 });
    b.tube(gunM, [[s * 0.8, 0.74, -1.4], [s * 0.82, 0.93, -1.41], [s * 0.98, 0.93, -1.41], [s * 1.0, 0.74, -1.4]], 0.012, 12);
  }
  // left fender: shovel and axe held by clips, tool box
  b.cyl(woodM, 0.022, 0.022, 0.86, { x: -0.9, y: 0.765, z: -0.56, rx: Math.PI / 2 }, 8);
  b.box(gunM, 0.15, 0.025, 0.24, { x: -0.9, y: 0.758, z: -0.04 }, 0.05);
  b.cyl(woodM, 0.02, 0.02, 0.64, { x: -1.08, y: 0.764, z: -0.62, rx: Math.PI / 2 }, 8);
  b.box(gunM, 0.14, 0.035, 0.07, { x: -1.1, y: 0.77, z: -0.95 }, 0.012);
  for (const z of [-0.86, -0.3]) b.box(steelM, 0.3, 0.014, 0.028, { x: -0.99, y: 0.792, z }, 0.004);
  b.box(hullM, 0.34, 0.16, 0.56, { x: -0.99, y: 0.815, z: 0.68 }, 0.035);
  b.box(darkM, 0.36, 0.024, 0.58, { x: -0.99, y: 0.89, z: 0.68 }, 0.01);
  for (const z of [0.54, 0.82]) b.box(steelM, 0.02, 0.07, 0.05, { x: -1.175, y: 0.85, z }, 0.005);
  // right fender: tow cable, two jerry cans, rolled tarpaulin
  b.tube(gunM, [[0.92, 0.755, -1.2], [1.12, 0.76, -0.8], [0.9, 0.757, -0.3], [1.1, 0.76, 0.1], [0.96, 0.755, 0.34]], 0.022, 28);
  for (const z of [-1.2, 0.34]) b.add(gunM, new THREE.TorusGeometry(0.05, 0.018, 6, 10), { x: z < 0 ? 0.92 : 0.96, y: 0.757, z, rx: Math.PI / 2 });
  for (const z of [0.66, 0.9]) {
    b.box(darkM, 0.3, 0.28, 0.17, { x: 1.0, y: 0.875, z }, 0.04);
    b.box(blackM, 0.11, 0.035, 0.05, { x: 1.0, y: 1.03, z }, 0.012);
    for (const r of [-0.7, 0.7]) b.add(hullM, new THREE.BoxGeometry(0.012, 0.022, 0.26), { x: 1.152, y: 0.875, z, rx: r * 0.6 });
  }
  b.cyl(bit(0x7d7552), 0.1, 0.1, 0.44, { x: 1.0, y: 0.84, z: 1.24, rz: Math.PI / 2 }, 12);
  for (const x of [0.88, 1.12]) b.add(blackM, new THREE.TorusGeometry(0.103, 0.012, 5, 14), { x, y: 0.84, z: 1.24, ry: Math.PI / 2 });
  for (const m of b.build(body)) if (m.material === decalM || m.material === lensM) m.userData.noCast = true;

  // ---- running gear
  const wheels: THREE.Mesh[][] = [[], []];
  const band = bandGeometry(0.38);
  const padGeo = padGeometry();
  const tracks: THREE.InstancedMesh[] = [];
  const dist = [0, 0];
  for (let s = 0; s < 2; s++) {
    const sx = s === 0 ? -1 : 1;
    const road = wheelGeometry(ROAD_R, 'road', sx);
    const place = (geo: THREE.BufferGeometry, y: number, z: number) => {
      const w = new THREE.Mesh(geo, wheelM);
      w.position.set(sx * 1.09, y, z);
      w.castShadow = false; // the track around it already throws the shadow
      w.userData.noCast = true;
      w.receiveShadow = quality.shadows;
      body.add(w);
      wheels[s].push(w);
    };
    for (let i = 0; i < 5; i++) place(road, CY - R + 0.03 + ROAD_R, -0.82 + i * 0.41);
    place(wheelGeometry(0.255, 'sprocket', sx), CY, -END_Z);
    place(wheelGeometry(0.255, 'idler', sx), CY, END_Z);
    const bm = new THREE.Mesh(band, rubberM);
    bm.position.x = sx * 1.0;
    body.add(bm);
    const inst = new THREE.InstancedMesh(padGeo, rubberM, PADS);
    inst.position.x = sx * 1.0;
    inst.castShadow = inst.receiveShadow = quality.shadows;
    inst.frustumCulled = false;
    body.add(inst);
    tracks.push(inst);
  }
  const P = { z: 0, y: 0, rx: 0 };
  const dummy = new THREE.Object3D();
  const layPads = (s: number) => {
    const inst = tracks[s];
    for (let i = 0; i < PADS; i++) {
      track((i / PADS) * LOOP + dist[s], P);
      dummy.position.set(0, P.y, P.z);
      dummy.rotation.x = P.rx;
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  };
  layPads(0);
  layPads(1);
  const rollTrack = (s: number, d: number) => {
    if (Math.abs(d) < 1e-5) return;
    dist[s] = (dist[s] + d) % LOOP;
    layPads(s);
  };

  // ---- turret
  const turret = new THREE.Group();
  turret.position.set(0, 0.9, 0.1);
  body.add(turret);
  const t = new Bag();
  t.cyl(darkM, 0.56, 0.58, 0.08, { y: 0.06 }, 28);
  t.add(turM, slab([[-0.3, -0.62], [0.3, -0.62], [0.54, -0.3], [0.54, 0.36], [0.4, 0.62], [-0.4, 0.62], [-0.54, 0.36], [-0.54, -0.3]], 0.08, 0.36, 0.055));
  // mantlet
  t.add(turM, worldUV(rbox(0.5, 0.3, 0.2, 0.09, 3), 2), { y: 0.23, z: -0.66 });
  t.cyl(gunM, 0.135, 0.15, 0.14, { y: 0.22, z: -0.77, rx: -Math.PI / 2 }, 18);
  for (const x of [-0.19, 0.19]) t.cyl(steelM, 0.022, 0.022, 0.02, { x, y: 0.3, z: -0.765, rx: Math.PI / 2 }, 8);
  t.cyl(gunM, 0.018, 0.018, 0.22, { x: 0.18, y: 0.2, z: -0.83, rx: Math.PI / 2 }, 8);
  // commander's cupola with periscopes and open-able lid
  t.cyl(turM, 0.2, 0.22, 0.12, { x: -0.22, y: 0.49, z: 0.14 }, 20);
  t.cyl(darkM, 0.155, 0.165, 0.045, { x: -0.22, y: 0.572, z: 0.14 }, 20);
  t.box(gunM, 0.07, 0.03, 0.03, { x: -0.22, y: 0.6, z: 0.29 }, 0.008);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    t.box(blackM, 0.075, 0.045, 0.028, { x: -0.22 + Math.sin(a) * 0.212, y: 0.515, z: 0.14 + Math.cos(a) * 0.212, ry: a }, 0.006);
  }
  // loader hatch in the team colour
  t.cyl(accM, 0.17, 0.18, 0.05, { x: 0.25, y: 0.46, z: 0.2 }, 18);
  t.box(gunM, 0.1, 0.03, 0.03, { x: 0.25, y: 0.5, z: 0.2 }, 0.008);
  t.cyl(darkM, 0.08, 0.1, 0.06, { x: 0.22, y: 0.45, z: -0.26 }, 14);
  // machine gun on the cupola
  if (!opt.boss) {
    t.cyl(gunM, 0.014, 0.014, 0.14, { x: -0.22, y: 0.66, z: -0.02 }, 6);
    t.box(gunM, 0.07, 0.07, 0.24, { x: -0.22, y: 0.74, z: -0.02 }, 0.012);
    t.cyl(gunM, 0.016, 0.02, 0.4, { x: -0.22, y: 0.745, z: -0.32, rx: Math.PI / 2 }, 8);
    t.box(darkM, 0.1, 0.09, 0.09, { x: -0.31, y: 0.72, z: 0.0 }, 0.012);
  }
  // grab rails, smoke dischargers, stowage basket with bedroll
  for (const s of [-1, 1]) {
    t.tube(gunM, [[s * 0.585, 0.33, -0.18], [s * 0.65, 0.35, -0.12], [s * 0.65, 0.35, 0.3], [s * 0.585, 0.33, 0.36]], 0.012, 12);
    for (let i = 0; i < 3; i++) t.cyl(darkM, 0.038, 0.038, 0.15, { x: s * (0.5 + i * 0.035), y: 0.35, z: -0.48 + i * 0.085, rx: -0.7, rz: -s * 0.7 }, 10);
    t.add(decalM, new THREE.PlaneGeometry(0.52, 0.26), { x: s * 0.597, y: 0.215, z: 0.08, ry: (s * Math.PI) / 2 });
    for (const x of [0.58]) t.add(gunM, new THREE.BoxGeometry(0.018, 0.2, 0.018), { x: s * x * 0.8, y: 0.3, z: 0.84 });
  }
  t.tube(gunM, [[-0.47, 0.39, 0.66], [-0.46, 0.39, 0.86], [0.46, 0.39, 0.86], [0.47, 0.39, 0.66]], 0.014, 24);
  t.tube(gunM, [[-0.47, 0.22, 0.66], [-0.46, 0.22, 0.86], [0.46, 0.22, 0.86], [0.47, 0.22, 0.66]], 0.014, 24);
  t.box(darkM, 0.88, 0.025, 0.2, { y: 0.21, z: 0.76 }, 0.008);
  t.box(bit(0x6d6a48), 0.56, 0.16, 0.16, { x: -0.08, y: 0.31, z: 0.76 }, 0.07);
  t.box(redM, 0.16, 0.13, 0.14, { x: 0.32, y: 0.29, z: 0.76 }, 0.025);
  screw(0, 0.445, 0.45);
  for (const m of t.build(turret)) if (m.material === decalM) m.userData.noCast = true;

  // antenna with pennant
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 1.05, 6), darkM);
  flagPole.position.set(-0.42, 0.94, 0.5);
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.08, 0, 0, -0.08, 0, 0.3, 0.0, 0.02], 3));
  fg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0.5], 2));
  fg.computeVertexNormals();
  const flagM = own(accent, 2.6);
  flagM.side = THREE.DoubleSide;
  const flag = new THREE.Mesh(fg, flagM);
  flag.position.set(-0.41, 1.38, 0.5);
  turret.add(flagPole, flag);

  // ---- gun barrel with muzzle brake
  const barrel = new THREE.Group();
  barrel.position.set(0, 0.22, -0.55);
  turret.add(barrel);
  const g = new Bag();
  g.add(gunM, lathe([
    [0.001, 0.02], [0.105, 0.02], [0.105, 0.36], [0.082, 0.4], [0.072, 0.92], [0.088, 0.94], [0.088, 1.03], [0.068, 1.05], [0.064, 1.43],
    [0.1, 1.45], [0.122, 1.47], [0.122, 1.52], [0.082, 1.53], [0.082, 1.59], [0.122, 1.6], [0.122, 1.66], [0.1, 1.69], [0.05, 1.69], [0.048, 1.62], [0.001, 1.62],
  ], 18), { rx: -Math.PI / 2 });
  for (const s of [-1, 1]) g.box(gunM, 0.035, 0.1, 0.08, { x: s * 0.1, y: 0, z: -1.56 }, 0.012);
  g.build(barrel);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -1.7);
  barrel.add(muzzle);

  if (opt.boss) {
    // a toy robot torso bolted on top of the turret
    const blue = own(0x3b4c86, 1.3), white = own(0xd9dde3, 1.2), gold = own(0xe6c13a, 1.1), red = own(0xc03030, 1.3);
    const eye = cached('eye', () => new THREE.MeshBasicMaterial({ color: 0xffe14a }));
    const r = new Bag();
    r.box(blue, 0.9, 0.5, 0.6, { y: 0.74, z: 0.15 }, 0.1);
    r.box(red, 0.34, 0.26, 0.05, { y: 0.78, z: -0.165 }, 0.03);
    for (let i = 0; i < 4; i++) r.add(blackM, new THREE.BoxGeometry(0.26, 0.022, 0.02), { y: 0.69 + i * 0.058, z: -0.195 });
    r.cyl(steelM, 0.12, 0.14, 0.12, { y: 1.03, z: 0.15 }, 14);
    r.box(white, 0.7, 0.38, 0.5, { y: 1.24, z: 0.15 }, 0.12);
    r.box(blackM, 0.56, 0.16, 0.04, { y: 1.26, z: -0.1 }, 0.04);
    for (const s of [-1, 1]) {
      r.box(eye, 0.16, 0.08, 0.02, { x: s * 0.14, y: 1.265, z: -0.125 }, 0.02);
      r.add(gold, new THREE.ConeGeometry(0.06, 0.58, 4), { x: s * 0.24, y: 1.62, z: 0.02, rz: -s * 0.62 });
      r.cyl(steelM, 0.08, 0.08, 0.08, { x: s * 0.38, y: 1.24, z: 0.15, rz: Math.PI / 2 }, 12);
      r.box(red, 0.3, 0.46, 0.36, { x: s * 0.64, y: 0.78, z: 0.15 }, 0.09);
      for (const [dx, dy] of [[-0.06, -0.09], [0.06, -0.09], [-0.06, 0.09], [0.06, 0.09]]) r.cyl(blackM, 0.045, 0.045, 0.04, { x: s * 0.64 + dx, y: 0.78 + dy, z: -0.04, rx: Math.PI / 2 }, 10);
      for (const y of [0.56, 0.92]) r.cyl(steelM, 0.02, 0.02, 0.02, { x: s * 0.36, y, z: -0.16, rx: Math.PI / 2 }, 8);
    }
    r.add(gold, new THREE.OctahedronGeometry(0.08), { y: 1.47, z: -0.08 });
    r.build(turret);
    flagPole.visible = false;
    flag.visible = false;
  }

  const blob = contactShadow(3.1 * scale, 3.9 * scale, quality.shadows ? 0.3 : 0.55);
  blob.position.y = 0.035;
  root.add(blob);

  return { root, turret, barrel, muzzle, wheels, tintable, flag, rollTrack, blob };
}

/** the wired remote-control lead, drawn as a string of thin cylinders */
export function buildWire(segments: number) {
  const mesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.022, 0.022, 1, 6, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.35 }),
    segments,
  );
  mesh.frustumCulled = false;
  mesh.receiveShadow = quality.shadows;
  const up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), dummy = new THREE.Object3D();
  const set = (i: number, a: THREE.Vector3, b: THREE.Vector3) => {
    d.subVectors(b, a);
    const len = d.length() || 1e-4;
    dummy.position.addVectors(a, b).multiplyScalar(0.5);
    dummy.quaternion.setFromUnitVectors(up, d.divideScalar(len));
    dummy.scale.set(1, len * 1.08, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  };
  return { mesh, set };
}
