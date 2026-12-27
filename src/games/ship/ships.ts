/** Wind-up plastic model warships: lofted hulls with a waterline colour split, planked decks and kit detail. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pbr, rbox, worldUV } from '../../platform/gfx';
import type { ShipKind } from './level';
import { canvasTex, deckPlanks } from './tex';

export interface ShipModel {
  root: THREE.Group; // positioned & yawed
  body: THREE.Group; // rolled / pitched / sunk
  mats: THREE.MeshStandardMaterial[]; // for hit flash
  turrets: THREE.Group[];
  flag: THREE.Mesh | null;
  funnel: THREE.Vector3;
  up?: THREE.Group; // sub: tower+periscope
  key?: THREE.Object3D; // wind-up key (player)
  prop?: THREE.Object3D;
  hl: number;
  hb: number;
}

export interface ShipOpts { hull: number; deck: number; accent: number; boss?: boolean; player?: boolean; low?: boolean }

// ------------------------------------------------------------------ geometry bucket
type G = THREE.BufferGeometry;
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const mtx = new THREE.Matrix4();
const one = new THREE.Vector3(1, 1, 1);

/** a colour on a shared vertex-coloured material: many "paints" still merge into one draw call */
export interface Paint { m: THREE.Material; c: THREE.Color }
export const paint = (m: THREE.Material, c: THREE.ColorRepresentation): Paint => ({ m, c: new THREE.Color(c) });

/** collects parts per material and merges them, so a richly detailed ship stays a handful of draw calls */
export class Kit {
  private lists = new Map<THREE.Material, G[]>();
  add(pm: THREE.Material | Paint, geo: G, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    mtx.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one);
    g.applyMatrix4(mtx);
    g = worldUV(g, 1);
    let mat: THREE.Material;
    if (pm instanceof THREE.Material) mat = pm;
    else {
      mat = pm.m;
      const col = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < col.length; i += 3) pm.c.toArray(col, i);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    let l = this.lists.get(mat);
    if (!l) this.lists.set(mat, (l = []));
    l.push(g);
  }
  box(mat: THREE.Material | Paint, w: number, h: number, d: number, x: number, y: number, z: number, r = 0.015, ry = 0) {
    this.add(mat, rbox(w, h, d, r, 1), x, y, z, 0, ry);
  }
  cyl(mat: THREE.Material | Paint, rt: number, rb: number, h: number, x: number, y: number, z: number, seg = 10, rx = 0, ry = 0, rz = 0) {
    this.add(mat, new THREE.CylinderGeometry(rt, rb, h, seg), x, y, z, rx, ry, rz);
  }
  /** thin rod between two points */
  rod(mat: THREE.Material | Paint, a: [number, number, number], b: [number, number, number], r = 0.008, seg = 4) {
    const va = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(va);
    const len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, seg, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate(va.x + (d.x * len) / 2, va.y + (d.y * len) / 2, va.z + (d.z * len) / 2);
    this.add(mat, g);
  }
  build(into: THREE.Object3D) {
    for (const [mat, list] of this.lists) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      into.add(new THREE.Mesh(merged, mat));
    }
    this.lists.clear();
    return into;
  }
}

// ------------------------------------------------------------------ materials
function palette(o: ShipOpts) {
  const planks = deckPlanks();
  const shell = pbr('plastic', 0xffffff, { roughness: 1.5, metalness: 0, bump: 0.6, envMapIntensity: 0.9, transparent: false });
  shell.vertexColors = true;
  const metal = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.24, vertexColors: true, envMapIntensity: 1.3 });
  const deckM = new THREE.MeshStandardMaterial({ color: o.deck, map: planks.map, normalMap: planks.normalMap, roughness: 0.62, envMapIntensity: 0.7 });
  /** every material of this ship, for the hit flash */
  const mats: THREE.MeshStandardMaterial[] = [shell, metal, deckM];
  const plastic = (c: THREE.ColorRepresentation) => paint(shell, c);
  return {
    mats,
    hull: plastic(o.hull),
    upper: plastic(new THREE.Color(o.hull).offsetHSL(0, 0, 0.07)),
    red: plastic(0x93291f),
    dark: plastic(0x34383e),
    black: plastic(0x15171a),
    accent: plastic(o.accent),
    white: plastic(0xe6e2d4),
    deck: deckM as THREE.Material,
    brass: paint(metal, 0xd9a93c),
    steel: paint(metal, 0x9aa0a8),
    glass: paint(metal, 0x1c3a4e),
  };
}
type Pal = ReturnType<typeof palette>;

// ------------------------------------------------------------------ hull
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** half beam along the hull, zn in -1 (stern) .. 1 (bow) — same outline as the collision footprint */
const OUTLINE: [number, number][] = [[-1, 0.76], [-0.94, 0.86], [-0.6, 0.99], [-0.1, 1], [0.3, 0.92], [0.55, 0.73], [0.72, 0.52], [0.88, 0.26], [1, 0.015]];
function beamAt(zn: number) {
  for (let i = 1; i < OUTLINE.length; i++) {
    if (zn <= OUTLINE[i][0]) {
      const [a, va] = OUTLINE[i - 1], [b, vb] = OUTLINE[i];
      return va + ((zn - a) / (b - a)) * (vb - va);
    }
  }
  return OUTLINE[OUTLINE.length - 1][1];
}

interface Hull { hl: number; hb: number; top: number; draft: number; sheer: (zn: number) => number; half: (z: number) => number }

function buildHull(kit: Kit, P: Pal, hl: number, hb: number, top: number, draft: number, low: boolean): Hull {
  const nz = low ? 18 : 30;
  const sheer = (zn: number) => top + top * 0.42 * smooth(0.55, 1, zn) ** 1.5;
  // vertical stations: [kind, fraction]; widths relative to deck beam
  const stations = (zn: number): [number, number][] => {
    const d = sheer(zn);
    const keel = -draft * (1 - 0.75 * smooth(0.7, 1, zn));
    const flare = smooth(0.2, 1, zn);
    return [
      [d, 1], [d * 0.5, 0.985 - flare * 0.1], [0.055, 0.965 - flare * 0.2], [-0.02, 0.955 - flare * 0.22],
      [keel * 0.55, 0.88 - flare * 0.3], [keel * 0.9, 0.6 - flare * 0.25], [keel, 0.03],
    ];
  };
  const bands: [Paint, number, number][] = [[P.hull, 0, 2], [P.black, 2, 3], [P.red, 3, 6]];
  const point = (i: number, j: number, s: number): [number, number, number] => {
    const zn = (i / nz) * 2 - 1;
    const [y, w] = stations(zn)[j];
    // stem rake: the lower bow sits further aft than the deck tip
    const z = zn * hl - smooth(0.75, 1, zn) * Math.max(0, sheer(zn) - y) * 0.55;
    return [s * beamAt(zn) * w * hb, y, z];
  };
  const grid = (mat: THREE.Material | Paint, nu: number, nv: number, f: (i: number, j: number) => [number, number, number], flip: boolean) => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { pos.push(...f(i, j)); uv.push(0, 0); }
    const v = (i: number, j: number) => i * (nv + 1) + j;
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = v(i, j), b = v(i + 1, j), c = v(i, j + 1), d = v(i + 1, j + 1);
        if (flip) idx.push(a, c, b, c, d, b);
        else idx.push(a, b, c, c, b, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    kit.add(mat, g);
  };
  for (const [mat, j0, j1] of bands) {
    for (const s of [1, -1]) grid(mat, nz, j1 - j0, (i, j) => point(i, j0 + j, s), s < 0);
    // transom
    grid(mat, 1, j1 - j0, (i, j) => point(0, j0 + j, i === 0 ? 1 : -1), false);
  }
  // planked deck
  grid(P.deck, nz, 2, (i, j) => {
    const zn = (i / nz) * 2 - 1;
    return [(j - 1) * beamAt(zn) * hb * 0.985, sheer(zn) - 0.004 + (j === 1 ? 0.012 : 0), zn * hl];
  }, false);
  // rubbing strake / moulded parting line, gunwale and railing
  const railH = Math.min(0.13, top * 0.55);
  for (const s of [-1, 1]) {
    for (let i = 0; i < nz; i++) {
      const a = point(i, 0, s), b = point(i + 1, 0, s);
      kit.rod(P.upper, a, b, 0.024, 4);
      kit.rod(P.dark, point(i, 1, s).map((v, k) => (k === 0 ? v * 1.008 : v)) as [number, number, number], point(i + 1, 1, s).map((v, k) => (k === 0 ? v * 1.008 : v)) as [number, number, number], 0.007, 3);
      if (i > 0 && i < nz - 1 && !low) {
        kit.rod(P.steel, [a[0] * 0.97, a[1] + railH, a[2]], [b[0] * 0.97, b[1] + railH, b[2]], 0.006, 3);
        if (i % 2 === 0) kit.rod(P.steel, [a[0] * 0.97, a[1], a[2]], [a[0] * 0.97, a[1] + railH, a[2]], 0.007, 3);
      }
    }
  }
  const half = (z: number) => beamAt(Math.max(-1, Math.min(1, z / hl))) * hb;
  return { hl, hb, top, draft, sheer, half };
}

/** raised block with a slightly overhanging roof and rows of portholes / windows */
function deckHouse(kit: Kit, P: Pal, w: number, h: number, d: number, y: number, z: number, windows = false) {
  kit.box(P.upper, w, h, d, 0, y + h / 2, z, 0.05);
  kit.box(P.hull, w + 0.06, 0.035, d + 0.05, 0, y + h + 0.012, z, 0.012);
  const n = Math.max(2, Math.round(d / 0.17));
  for (let i = 0; i < n; i++) {
    const pz = z - d / 2 + ((i + 0.5) / n) * d;
    for (const s of [-1, 1]) {
      if (windows) kit.box(P.glass, 0.012, h * 0.3, (d / n) * 0.72, s * (w / 2 + 0.002), y + h * 0.66, pz, 0.003);
      else {
        kit.cyl(P.brass, 0.038, 0.038, 0.012, s * (w / 2 + 0.002), y + h * 0.55, pz, 10, 0, 0, Math.PI / 2);
        kit.cyl(P.glass, 0.027, 0.027, 0.016, s * (w / 2 + 0.003), y + h * 0.55, pz, 10, 0, 0, Math.PI / 2);
      }
    }
  }
  if (windows) {
    const nw = Math.max(2, Math.round(w / 0.13));
    for (let i = 0; i < nw; i++) kit.box(P.glass, (w / nw) * 0.74, h * 0.3, 0.012, -w / 2 + ((i + 0.5) / nw) * w, y + h * 0.66, z + d / 2 + 0.002, 0.003);
  } else kit.box(P.dark, w * 0.2, h * 0.6, 0.014, 0, y + h * 0.33, z - d / 2 - 0.002);
}

function funnelAt(kit: Kit, P: Pal, r: number, h: number, y: number, z: number) {
  const rake = -0.1;
  const at = (k: number): [number, number] => [y + k * h * Math.cos(rake), z + k * h * Math.sin(rake)];
  const ring = (mat: Paint, rr: number, hh: number, k: number) => {
    const [py, pz] = at(k);
    kit.cyl(mat, rr, rr, hh, 0, py, pz, 18, rake);
  };
  const [py, pz] = at(0.5);
  kit.cyl(P.upper, r, r * 1.12, h, 0, py, pz, 18, rake);
  ring(P.accent, r * 1.035, h * 0.14, 0.68);
  ring(P.black, r * 1.06, h * 0.16, 0.95);
  const [ty, tz] = at(1.035);
  kit.cyl(P.dark, r * 0.72, r * 0.72, 0.02, 0, ty, tz, 14, rake);
  ring(P.hull, r * 1.14, 0.03, 0.05);
  for (const s of [-1, 1]) kit.rod(P.dark, [s * r * 1.15, y, z + r * 0.8], [s * r * 1.1, at(0.95)[0], at(0.95)[1] + r * 0.7], 0.012);
}

function mast(kit: Kit, P: Pal, y: number, z: number, h: number, hl: number, deckY: number) {
  kit.cyl(P.dark, 0.016, 0.032, h, 0, y + h / 2, z, 6);
  kit.cyl(P.dark, 0.07, 0.05, 0.07, 0, y + h * 0.62, z, 10);
  for (const [k, w] of [[0.76, 0.5], [0.9, 0.28]]) kit.rod(P.dark, [-w / 2, y + h * k, z], [w / 2, y + h * k, z], 0.012);
  // rigging lines
  kit.rod(P.black, [0, y + h, z], [0, deckY + 0.2, hl * 0.93], 0.004, 3);
  kit.rod(P.black, [0, y + h * 0.9, z], [0, deckY + 0.14, -hl * 0.95], 0.004, 3);
  kit.box(P.steel, 0.2, 0.05, 0.025, 0, y + h * 0.69, z + 0.02, 0.005);
}

function lifeboat(kit: Kit, P: Pal, x: number, y: number, z: number, len: number) {
  const g = new THREE.SphereGeometry(1, 10, 6);
  g.scale(0.075, 0.06, len / 2);
  kit.add(P.white, g, x, y, z);
  kit.box(P.deck, 0.11, 0.015, len * 0.75, x, y + 0.05, z, 0.005);
  for (const d of [-len * 0.28, len * 0.28]) kit.rod(P.dark, [x * 0.82, y - 0.14, z + d], [x, y + 0.02, z + d], 0.01);
}

/** gun turret: armoured house + barrels with muzzle collars, merged into two meshes */
function turret(P: Pal, barrels: number, len: number, w: number) {
  const g = new THREE.Group();
  const kit = new Kit();
  kit.cyl(P.dark, w * 0.95, w * 1.02, 0.05, 0, 0.025, 0, 18);
  const shape = new THREE.Shape();
  const d = w * 1.15;
  // plan view (x, -z): pointed face, flat rear
  shape.moveTo(-w * 0.85, -d * 0.35);
  shape.lineTo(-w * 0.5, -d * 0.82);
  shape.lineTo(w * 0.5, -d * 0.82);
  shape.lineTo(w * 0.85, -d * 0.35);
  shape.lineTo(w * 0.72, d * 0.72);
  shape.lineTo(-w * 0.72, d * 0.72);
  shape.closePath();
  const house = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 });
  house.rotateX(-Math.PI / 2);
  kit.add(P.upper, house, 0, 0.075, 0);
  kit.box(P.hull, w * 0.34, 0.035, w * 0.3, -w * 0.34, 0.215, -w * 0.35, 0.012);
  kit.cyl(P.dark, 0.035, 0.035, 0.03, w * 0.3, 0.21, -w * 0.25, 8);
  for (const s of [-1, 1]) kit.cyl(P.black, 0.014, 0.014, 0.012, s * w * 0.62, 0.2, w * 0.15, 6);
  for (let i = 0; i < barrels; i++) {
    const off = (i - (barrels - 1) / 2) * w * 0.42;
    const z0 = d * 0.7;
    kit.cyl(P.dark, 0.042, 0.05, 0.11, off, 0.15, z0 + 0.04, 10, Math.PI / 2);
    kit.cyl(P.dark, 0.022, 0.03, len, off, 0.16, z0 + len / 2 + 0.05, 8, Math.PI / 2);
    kit.cyl(P.black, 0.031, 0.031, 0.07, off, 0.16, z0 + len + 0.05, 10, Math.PI / 2);
  }
  kit.build(g);
  return g;
}

function aaGun(kit: Kit, P: Pal, x: number, y: number, z: number) {
  kit.cyl(P.hull, 0.075, 0.085, 0.07, x, y + 0.035, z, 10);
  for (const d of [-0.025, 0.025]) kit.cyl(P.black, 0.009, 0.009, 0.24, x + d, y + 0.13, z + 0.07, 5, 1.05);
  kit.box(P.dark, 0.09, 0.05, 0.06, x, y + 0.085, z, 0.01);
}

const bitts = (kit: Kit, P: Pal, H: Hull, z: number) => {
  for (const s of [-1, 1]) {
    const x = s * H.half(z) * 0.72;
    for (const dz of [-0.04, 0.04]) kit.cyl(P.black, 0.018, 0.022, 0.07, x, H.sheer(z / H.hl) + 0.035, z + dz, 6);
  }
};

const decalMat = (tex: THREE.Texture) =>
  new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -3, depthWrite: false });

function markings(body: THREE.Group, H: Hull, num: string, light: boolean) {
  const t = canvasTex(128, 64, (g) => {
    g.font = 'bold 50px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 6;
    g.strokeStyle = light ? '#f4f1e6' : '#14161a';
    g.fillStyle = light ? '#1b1e24' : '#f4f1e6';
    g.strokeText(num, 64, 34);
    g.fillText(num, 64, 34);
  });
  const m = decalMat(t);
  const geo = new THREE.PlaneGeometry(H.top * 1.5, H.top * 0.75);
  const z = H.hl * 0.46;
  const slopeA = Math.atan2(H.half(z - 0.2) - H.half(z + 0.2), 0.4);
  for (const s of [-1, 1]) {
    const d = new THREE.Mesh(geo, m);
    d.position.set(s * (H.half(z) + 0.012), H.top * 0.57, z);
    d.rotation.y = s * (Math.PI / 2 + slopeA);
    body.add(d);
  }
}

function makeFlag(o: ShipOpts) {
  const t = canvasTex(128, 80, (g) => {
    g.fillStyle = '#' + o.accent.toString(16).padStart(6, '0');
    g.fillRect(0, 0, 128, 80);
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 11 : 26;
      g.lineTo(64 + Math.cos(a) * r, 40 + Math.sin(a) * r);
    }
    g.fill();
    g.fillRect(0, 0, 8, 80);
  });
  const geo = new THREE.PlaneGeometry(0.5, 0.3, 8, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) + 0.25) * 15) * 0.045 * (p.getX(i) + 0.25) * 2);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.75 }));
}

function propeller(P: Pal, r: number) {
  const g = new THREE.Group();
  const kit = new Kit();
  kit.cyl(P.brass, r * 0.22, r * 0.14, r * 0.55, 0, 0, 0, 10, -Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const b = new THREE.SphereGeometry(1, 8, 6);
    b.scale(r * 0.26, r * 0.5, r * 0.05);
    b.rotateY(0.55);
    b.translate(0, r * 0.55, 0);
    b.rotateZ(a);
    kit.add(P.brass, b);
  }
  kit.build(g);
  return g;
}

export function buildShip(kind: ShipKind, o: ShipOpts): ShipModel {
  if (kind === 'sub') return buildSub(o);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const P = palette(o);
  const low = !!o.low;
  const D = {
    hl: kind === 'battleship' ? 3.3 : kind === 'gunboat' ? 1.45 : kind === 'player' ? 2.45 : 2.2,
    hb: kind === 'battleship' ? 0.85 : kind === 'gunboat' ? 0.4 : kind === 'player' ? 0.58 : 0.5,
    h: kind === 'battleship' ? 0.55 : kind === 'gunboat' ? 0.3 : 0.42,
  };
  const draft = D.h * 0.45;
  const deckY = D.h - draft;
  const kit = new Kit();
  const H = buildHull(kit, P, D.hl, D.hb, deckY, draft, low);
  const turrets: THREE.Group[] = [];
  const addTurret = (z: number, y: number, barrels: number, len: number, w: number) => {
    const t = turret(P, barrels, len, w);
    t.position.set(0, y, z);
    body.add(t);
    turrets.push(t);
    if (y > deckY + 0.05) kit.cyl(P.upper, w * 0.8, w * 0.9, y - deckY, 0, (y + deckY) / 2, z, 18);
  };
  let funnel: THREE.Vector3;
  let mastZ: number, mastBase: number, mastH: number;
  const hl = D.hl;

  if (kind === 'battleship') {
    addTurret(hl * 0.57, deckY, 3, 0.6, 0.34);
    addTurret(hl * 0.33, deckY + 0.2, 3, 0.6, 0.34);
    addTurret(-hl * 0.58, deckY, 3, 0.62, 0.34);
    deckHouse(kit, P, 1.0, 0.3, 1.9, deckY, -0.25);
    deckHouse(kit, P, 0.7, 0.34, 0.8, deckY + 0.33, 0.2);
    deckHouse(kit, P, 0.55, 0.24, 0.5, deckY + 0.68, 0.26, true);
    deckHouse(kit, P, 0.34, 0.2, 0.3, deckY + 0.95, 0.2, true);
    // rangefinder
    kit.cyl(P.dark, 0.06, 0.06, 0.66, 0, deckY + 1.23, 0.2, 10, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) kit.cyl(P.glass, 0.045, 0.045, 0.02, s * 0.34, deckY + 1.23, 0.2, 10, 0, 0, Math.PI / 2);
    funnelAt(kit, P, 0.2, 0.75, deckY + 0.3, -0.62);
    funnelAt(kit, P, 0.16, 0.55, deckY + 0.3, -1.08);
    funnel = new THREE.Vector3(0, deckY + 1.15, -0.68);
    mastZ = 0.08; mastBase = deckY + 1.15; mastH = 0.95;
    for (const s of [-1, 1]) {
      lifeboat(kit, P, s * 0.66, deckY + 0.2, -0.8, 0.6);
      for (const z of [-1.0, -0.2, 0.6]) aaGun(kit, P, s * 0.62, deckY, z);
      aaGun(kit, P, s * 0.3, deckY + 0.34, -0.1);
    }
    bitts(kit, P, H, hl * 0.76);
    bitts(kit, P, H, -hl * 0.86);
  } else if (kind === 'gunboat') {
    addTurret(hl * 0.42, deckY, 1, 0.34, 0.2);
    deckHouse(kit, P, 0.44, 0.26, 0.6, deckY, -0.2, true);
    deckHouse(kit, P, 0.3, 0.14, 0.3, deckY + 0.28, -0.12, true);
    funnelAt(kit, P, 0.085, 0.34, deckY + 0.24, -0.52);
    funnel = new THREE.Vector3(0, deckY + 0.6, -0.55);
    mastZ = -0.3; mastBase = deckY + 0.4; mastH = 0.6;
    aaGun(kit, P, 0, deckY, -hl * 0.64);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) kit.cyl(P.dark, 0.04, 0.04, 0.1, s * 0.22, deckY + 0.045, -hl * 0.72 - i * 0.09, 8, 0, 0, Math.PI / 2);
    bitts(kit, P, H, hl * 0.7);
  } else {
    addTurret(hl * 0.56, deckY, 2, 0.4, 0.24);
    addTurret(-hl * 0.56, deckY, 2, 0.4, 0.24);
    addTurret(-hl * 0.3, deckY + 0.2, 1, 0.3, 0.19);
    deckHouse(kit, P, 0.58, 0.26, 0.85, deckY, hl * 0.14);
    deckHouse(kit, P, 0.44, 0.22, 0.45, deckY + 0.29, hl * 0.2, true);
    kit.cyl(P.dark, 0.09, 0.11, 0.07, 0, deckY + 0.57, hl * 0.2, 12);
    funnelAt(kit, P, 0.13, 0.62, deckY + 0.05, -0.27);
    funnel = new THREE.Vector3(0, deckY + 0.75, -0.32);
    mastZ = hl * 0.1; mastBase = deckY + 0.5; mastH = 1.05;
    // triple torpedo tubes amidships
    kit.cyl(P.dark, 0.16, 0.18, 0.06, 0, deckY + 0.03, 0.02, 12);
    for (const d of [-0.085, 0, 0.085]) {
      kit.cyl(P.hull, 0.038, 0.038, 0.56, 0, deckY + 0.1, 0.02 + d, 10, 0, 0, Math.PI / 2);
      for (const s of [-1, 1]) kit.cyl(P.accent, 0.03, 0.03, 0.02, s * 0.285, deckY + 0.1, 0.02 + d, 10, 0, 0, Math.PI / 2);
    }
    for (const s of [-1, 1]) {
      lifeboat(kit, P, s * (D.hb * 0.72), deckY + 0.17, -0.24, 0.46);
      aaGun(kit, P, s * D.hb * 0.66, deckY, hl * 0.36);
      for (let i = 0; i < 3; i++) kit.cyl(P.dark, 0.042, 0.042, 0.11, s * 0.17, deckY + 0.045, -hl * 0.78 - i * 0.1, 8, 0, 0, Math.PI / 2);
    }
    bitts(kit, P, H, hl * 0.76);
    bitts(kit, P, H, -hl * 0.72);
  }
  mast(kit, P, mastBase, mastZ, mastH, hl, deckY);

  // foredeck fittings: breakwater, capstan, anchor chains, hawse pipes and anchors
  const bz = hl * 0.72;
  for (const s of [-1, 1]) {
    kit.box(P.upper, H.half(bz) * 0.95, 0.07, 0.025, s * H.half(bz) * 0.4, H.sheer(0.72) + 0.03, bz - 0.06, 0.008, s * 0.55);
    kit.rod(P.black, [s * 0.04, H.sheer(0.8) + 0.012, hl * 0.78], [s * H.half(hl * 0.89) * 0.85, H.sheer(0.89) + 0.012, hl * 0.89], 0.012, 4);
    const ax = s * (H.half(hl * 0.84) * 0.93 + 0.012), ay = H.sheer(0.84) * 0.62;
    kit.rod(P.black, [ax, ay + 0.08, hl * 0.84], [ax, ay - 0.09, hl * 0.84], 0.017);
    kit.rod(P.black, [ax, ay - 0.08, hl * 0.84 - 0.07], [ax, ay - 0.08, hl * 0.84 + 0.07], 0.017);
  }
  kit.cyl(P.dark, 0.05, 0.065, 0.08, 0, H.sheer(0.79) + 0.04, hl * 0.78, 10);
  // hull portholes
  if (!low) {
    for (let i = 0; i < 9; i++) {
      const z = -hl * 0.55 + i * hl * 0.11;
      for (const s of [-1, 1]) kit.cyl(P.black, 0.022, 0.022, 0.012, s * (H.half(z) * 0.992 + 0.002), deckY * 0.6, z, 8, 0, 0, Math.PI / 2);
    }
  }
  // rudder + keel
  kit.box(P.red, 0.035, draft * 0.9, hl * 0.09, 0, -draft * 0.85, -hl * 0.93, 0.012);
  kit.box(P.red, 0.03, 0.05, hl * 1.3, 0, -draft - 0.01, -hl * 0.1, 0.008);

  let key: THREE.Object3D | undefined;
  if (o.player) {
    // the wind-up key: brass butterfly on a shaft at the stern, plus screw heads of the toy
    const kz = -hl * 0.8;
    kit.cyl(P.brass, 0.085, 0.1, 0.05, 0, deckY + 0.025, kz, 14);
    const g = new THREE.Group();
    g.position.set(0, deckY + 0.05, kz);
    const k = new Kit();
    k.cyl(P.brass, 0.038, 0.038, 0.26, 0, 0.13, 0, 10);
    for (const s of [-1, 1]) {
      const loop = new THREE.TorusGeometry(0.115, 0.038, 8, 18);
      loop.scale(1.1, 0.95, 1);
      k.add(P.brass, loop, s * 0.135, 0.33, 0);
    }
    k.cyl(P.brass, 0.055, 0.055, 0.1, 0, 0.3, 0, 12);
    k.build(g);
    body.add(g);
    key = g;
    for (const z of [hl * 0.3, -hl * 0.42]) kit.cyl(P.steel, 0.032, 0.032, 0.012, H.half(z) * 0.62, deckY + 0.006, z, 8);
  }
  const prop = propeller(P, draft * 0.7);
  prop.position.set(0, -draft * 0.72, -hl - 0.03);
  body.add(prop);
  kit.build(body);

  const num = o.player ? '17' : kind === 'battleship' ? '01' : kind === 'gunboat' ? 'P-8' : String(20 + Math.floor(Math.random() * 70));
  markings(body, H, num, new THREE.Color(o.hull).getHSL({ h: 0, s: 0, l: 0 }).l > 0.4);
  const flag = makeFlag(o);
  flag.position.set(0, mastBase + mastH - 0.15, mastZ - 0.27);
  flag.rotation.y = Math.PI / 2;
  body.add(flag);
  return { root, body, mats: P.mats, turrets, flag, funnel, key, prop, hl: D.hl, hb: D.hb };
}

function buildSub(o: ShipOpts): ShipModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const P = palette(o);
  const sc = o.boss ? 1.5 : 1;
  const rx = 0.5 * sc, ry = 0.45 * sc, len = 2.6 * sc;
  const kit = new Kit();
  // cigar hull, upper half painted, lower half anti-fouling red
  for (const [mat, a0, a1] of [[P.hull, -0.62 * Math.PI, 1.24 * Math.PI], [P.red, 0.62 * Math.PI, 0.76 * Math.PI]] as const) {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 26; i++) {
      const t = -Math.cos((i / 26) * Math.PI);
      pts.push(new THREE.Vector2(Math.max(0.001, Math.sqrt(Math.max(0, 1 - t * t)) ** 0.85), t));
    }
    const g = new THREE.LatheGeometry(pts, o.low ? 14 : 22, a0, a1);
    g.rotateX(Math.PI / 2);
    g.scale(rx, ry, len);
    g.computeVertexNormals();
    kit.add(mat, g);
  }
  const radius = (z: number) => Math.max(0.02, (1 - (z / len) ** 2) ** 0.42);
  // deck casing and railings
  kit.box(P.dark, rx * 0.62, 0.07, len * 1.35, 0, ry * 0.95, 0, 0.02);
  for (const s of [-1, 1]) {
    for (let i = -5; i <= 5; i++) {
      const z = (i / 5) * len * 0.62;
      kit.rod(P.steel, [s * rx * 0.3, ry, z], [s * rx * 0.3, ry + 0.16, z], 0.008, 3);
      if (i < 5) kit.rod(P.steel, [s * rx * 0.3, ry + 0.16, z], [s * rx * 0.3, ry + 0.16, z + len * 0.124], 0.006, 3);
    }
    // limber holes and bow planes
    for (let i = -6; i <= 6; i++) {
      const z = (i / 6) * len * 0.6;
      kit.box(P.black, 0.02, 0.06 * sc, 0.12 * sc, s * rx * radius(z) * 0.93, ry * 0.3 * radius(z), z, 0.006);
    }
    kit.box(P.hull, 0.42 * sc, 0.035, 0.24 * sc, s * rx * 0.95, 0.02, len * 0.62, 0.012);
    kit.box(P.hull, 0.46 * sc, 0.035, 0.28 * sc, s * rx * 0.6, 0, -len * 0.84, 0.012);
  }
  kit.box(P.hull, 0.06, 0.55 * sc, 0.4 * sc, 0, 0.22 * sc, -len * 0.9, 0.02);
  kit.box(P.accent, 0.07, 0.12 * sc, 0.3 * sc, 0, 0.42 * sc, -len * 0.9, 0.02);
  // accent identification ring
  const ring = new THREE.CylinderGeometry(1, 1, 0.14, 22, 1, true);
  ring.rotateX(Math.PI / 2);
  ring.scale(rx * radius(-len * 0.45) * 1.012, ry * radius(-len * 0.45) * 1.012, 1);
  kit.add(P.accent, ring, 0, 0, -len * 0.45);
  kit.build(body);
  const prop = propeller(P, 0.26 * sc);
  prop.position.set(0, 0, -len - 0.08);
  body.add(prop);

  const up = new THREE.Group();
  const k = new Kit();
  const sail = new THREE.CylinderGeometry(0.22 * sc, 0.25 * sc, 0.46 * sc, 18);
  sail.scale(1, 1, 2.1);
  k.add(P.upper, sail, 0, 0.58 * sc, 0.2 * sc);
  const lip = new THREE.CylinderGeometry(0.245 * sc, 0.245 * sc, 0.05, 18);
  lip.scale(1, 1, 2.05);
  k.add(P.dark, lip, 0, 0.81 * sc, 0.2 * sc);
  for (let i = 0; i < 4; i++) k.cyl(P.glass, 0.035 * sc, 0.035 * sc, 0.02, 0.225 * sc, 0.68 * sc, (-0.05 + i * 0.17) * sc, 8, 0, 0, Math.PI / 2);
  k.cyl(P.steel, 0.022, 0.026, 0.75, 0, 1.12 * sc, 0.38 * sc, 8);
  k.box(P.dark, 0.08, 0.07, 0.17, 0, 1.5 * sc, 0.42 * sc, 0.02);
  k.cyl(P.glass, 0.025, 0.025, 0.02, 0, 1.5 * sc, 0.42 * sc + 0.09, 8, Math.PI / 2);
  k.cyl(P.dark, 0.012, 0.012, 0.55, 0.06, 1.0 * sc, 0.08 * sc, 5);
  k.box(P.accent, 0.012, 0.16 * sc, 0.34 * sc, 0.25 * sc, 0.5 * sc, 0.2 * sc, 0.004);
  k.box(P.accent, 0.012, 0.16 * sc, 0.34 * sc, -0.25 * sc, 0.5 * sc, 0.2 * sc, 0.004);
  k.build(up);
  const gun = turret(P, 1, 0.3, 0.15);
  gun.position.set(0, 0.45 * sc, -0.6 * sc);
  up.add(gun);
  body.add(up);
  return { root, body, mats: P.mats, turrets: [gun], flag: null, funnel: new THREE.Vector3(0, 1, -0.3), up, prop, hl: 2.4 * sc, hb: 0.5 * sc };
}
