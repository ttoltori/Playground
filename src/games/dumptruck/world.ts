import * as THREE from 'three';
import { decalTexture, fbm, mat, pbr, rbox, skyDome, worldUV } from '../../platform/gfx';
import { fwdOf, rightOf, type Collider, type OBB } from '../forklift/collide';
import { groundSurface, hazardMat, Kit, machineMats, roadSurface, rockSurface, signTex, spoilSurface, surfMat, wuv, type MachineMats } from './kit';
import type { LevelDef, MoverDef, Rect } from './levels';
import { coneGeo, excavatorMesh, heapGeo, loaderMesh, pickupMesh, rockGeo, workerMesh } from './props';

export interface DCol extends Collider {
  clear?: number; // overhead obstacle: lowest underside (m above ground)
  label?: string;
  pen?: number; // seconds penalty on a hard hit
}

export interface Cone {
  x: number; z: number; mesh: THREE.Mesh; knocked: boolean; vx: number; vz: number; t: number;
}

export interface Mover {
  def: MoverDef;
  a: [number, number]; b: [number, number];
  x: number; z: number; yaw: number; vx: number; vz: number;
  phase: number; timer: number;
  mesh: THREE.Group;
  col: DCol;
  down: number; // >0: knocked down (worker)
  hw: number; hd: number;
}

export interface Hint { x: number; z: number; text: string; r: number }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (t: number) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  return decalTexture(w, h, (g) => draw(g));
}

/** speckled holes so painted ground markings look worn into the gravel */
function wear(c: CanvasRenderingContext2D, w: number, h: number, n: number) {
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < n; i++) {
    c.fillStyle = `rgba(0,0,0,${0.25 + Math.random() * 0.6})`;
    c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 4, 1 + Math.random() * 3);
  }
  c.globalCompositeOperation = 'source-over';
}

/** irregular soft-edged blob for puddles and potholes */
function blobTexture(seed: number, core: string, edge: string) {
  return canvasTexture(128, 128, (c) => {
    c.translate(64, 64);
    for (let ring = 0; ring < 6; ring++) {
      c.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const r = (60 - ring * 3) * (0.62 + 0.38 * fbm((i % 40) / 40, 0.3, 7, 3, seed));
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.fillStyle = ring < 3 ? edge : core;
      c.fill();
    }
  });
}

// ------------------------------------------------------------------ route
export interface Near { i: number; d: number; x: number; z: number; y: number; s: number; tx: number; tz: number; lat: number }

export class Route {
  n = 0;
  x: number[] = [];
  z: number[] = [];
  y: number[] = [];
  s: number[] = [];
  tx: number[] = [];
  tz: number[] = [];
  length = 0;

  constructor(ctrl: [number, number][], private elev: [number, number][]) {
    let pts = ctrl;
    for (let k = 0; k < 3; k++) pts = Route.chaikin(pts);
    // resample every 2 m
    const raw: [number, number][] = [pts[0]];
    let carry = 0;
    const step = 2;
    for (let i = 1; i < pts.length; i++) {
      let [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      let seg = Math.hypot(bx - ax, bz - az);
      while (carry + seg >= step) {
        const t = (step - carry) / seg;
        ax += (bx - ax) * t;
        az += (bz - az) * t;
        raw.push([ax, az]);
        seg = Math.hypot(bx - ax, bz - az);
        carry = 0;
      }
      carry += seg;
    }
    const last = pts[pts.length - 1];
    const lp = raw[raw.length - 1];
    if (Math.hypot(last[0] - lp[0], last[1] - lp[1]) > 0.5) raw.push(last);
    this.n = raw.length;
    let s = 0;
    for (let i = 0; i < this.n; i++) {
      if (i > 0) s += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]);
      this.x.push(raw[i][0]);
      this.z.push(raw[i][1]);
      this.s.push(s);
    }
    this.length = s;
    for (let i = 0; i < this.n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(this.n - 1, i + 1);
      const dx = this.x[b] - this.x[a];
      const dz = this.z[b] - this.z[a];
      const l = Math.hypot(dx, dz) || 1;
      this.tx.push(dx / l);
      this.tz.push(dz / l);
      this.y.push(this.elevAt(this.s[i]));
    }
  }

  private static chaikin(p: [number, number][]): [number, number][] {
    const out: [number, number][] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i];
      const [bx, bz] = p[i + 1];
      out.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    out.push(p[p.length - 1]);
    return out;
  }

  elevAt(s: number) {
    const f = clamp(s / this.length, 0, 1);
    const e = this.elev;
    if (f <= e[0][0]) return e[0][1];
    for (let i = 1; i < e.length; i++) {
      if (f <= e[i][0]) {
        const t = (f - e[i - 1][0]) / (e[i][0] - e[i - 1][0]);
        const k = (1 - Math.cos(t * Math.PI)) / 2;
        return e[i - 1][1] + (e[i][1] - e[i - 1][1]) * k;
      }
    }
    return e[e.length - 1][1];
  }

  /** nearest point on the polyline. */
  nearest(px: number, pz: number, out: Near = { i: 0, d: 0, x: 0, z: 0, y: 0, s: 0, tx: 0, tz: 1, lat: 0 }): Near {
    let best = Infinity;
    for (let i = 0; i < this.n - 1; i++) {
      const ax = this.x[i];
      const az = this.z[i];
      const dx = this.x[i + 1] - ax;
      const dz = this.z[i + 1] - az;
      const l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
      t = clamp(t, 0, 1);
      const qx = ax + dx * t;
      const qz = az + dz * t;
      const d2 = (px - qx) ** 2 + (pz - qz) ** 2;
      if (d2 < best) {
        best = d2;
        out.i = i;
        out.x = qx;
        out.z = qz;
        out.s = this.s[i] + (this.s[i + 1] - this.s[i]) * t;
        out.y = this.y[i] + (this.y[i + 1] - this.y[i]) * t;
        out.tx = this.tx[i];
        out.tz = this.tz[i];
      }
    }
    out.d = Math.sqrt(best);
    out.lat = (px - out.x) * out.tz - (pz - out.z) * out.tx;
    return out;
  }

  at(s: number) {
    s = clamp(s, 0, this.length);
    let i = 0;
    while (i < this.n - 2 && this.s[i + 1] < s) i++;
    const t = (s - this.s[i]) / Math.max(1e-6, this.s[i + 1] - this.s[i]);
    const tx = this.tx[i] + (this.tx[i + 1] - this.tx[i]) * t;
    const tz = this.tz[i] + (this.tz[i + 1] - this.tz[i]) * t;
    const l = Math.hypot(tx, tz) || 1;
    return {
      x: this.x[i] + (this.x[i + 1] - this.x[i]) * t,
      z: this.z[i] + (this.z[i + 1] - this.z[i]) * t,
      y: this.y[i] + (this.y[i + 1] - this.y[i]) * t,
      tx: tx / l, tz: tz / l,
    };
  }
  atF(f: number) {
    return this.at(f * this.length);
  }
}

// ------------------------------------------------------------------ world
export const CELL = 3;

export class World {
  readonly group = new THREE.Group();
  readonly route: Route;
  readonly statics: DCol[] = [];
  readonly cones: Cone[] = [];
  readonly movers: Mover[] = [];
  readonly hints: Hint[] = [];
  readonly bounds = { x0: 0, x1: 0, z0: 0, z1: 0 };
  // bay frame
  readonly bayM: [number, number];
  readonly bayU: [number, number];
  readonly bayL: [number, number];
  readonly bayC: [number, number];
  readonly bayObb: OBB;
  // gantry
  readonly chute: [number, number];
  weighZone: OBB | null = null;
  mudS: [number, number][] = [];
  gate: { bar: THREE.Mesh; col: DCol; broken: boolean; fall: number }[] = [];
  lamp: THREE.Mesh | null = null;
  pile: THREE.Mesh;
  pileT = 0; // seconds since the pile started to disappear
  pileSize = 0;
  private H!: Float32Array;
  private gx0 = 0;
  private gz0 = 0;
  private gnx = 0;
  private gnz = 0;
  private bumpsAt: { x: number; z: number; tx: number; tz: number }[] = [];
  private holes: { x: number; z: number }[] = [];
  private nearTmp: Near = { i: 0, d: 0, x: 0, z: 0, y: 0, s: 0, tx: 0, tz: 1, lat: 0 };
  private rng: () => number;
  private lampMats = {
    red: new THREE.MeshStandardMaterial({ color: 0xff3b3b, emissive: 0xff2020, emissiveIntensity: 2.2, roughness: 0.25 }),
    amber: new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xff9a00, emissiveIntensity: 1.8, roughness: 0.25 }),
    green: new THREE.MeshStandardMaterial({ color: 0x3bff6b, emissive: 0x18ff50, emissiveIntensity: 1.8, roughness: 0.25 }),
  };
  private std: Record<string, THREE.MeshStandardMaterial> = {};
  private M!: MachineMats;
  private low = false;

  private dusk: boolean;

  constructor(readonly level: LevelDef, quality: 'high' | 'low') {
    this.low = quality === 'low';
    this.rng = mulberry(1234 + level.loads);
    this.dusk = level.look === 'dusk';
    this.M = machineMats(this.dusk);
    this.route = new Route(level.route, level.elev);
    const b = level.bay;
    this.bayM = [b.x, b.z];
    this.bayU = [Math.sin(b.yaw), Math.cos(b.yaw)];
    this.bayL = [Math.cos(b.yaw), -Math.sin(b.yaw)];
    this.bayC = [b.x - this.bayU[0] * b.d / 2, b.z - this.bayU[1] * b.d / 2];
    this.bayObb = { x: this.bayC[0], z: this.bayC[1], hw: b.w / 2, hd: b.d / 2, yaw: b.yaw };
    this.chute = [level.gantry.x, level.gantry.z];
    this.mudS = level.mud.map(([a, c]) => [a * this.route.length, c * this.route.length]);

    this.computeBounds();
    this.buildGrid();
    this.buildTerrain();
    this.buildRoad();
    this.buildFeatures();
    this.buildGantry();
    this.buildBay();
    this.buildWeigh();
    this.buildBarriers();
    this.buildMovers();
    this.buildDecor(quality);

    const pg = new THREE.Mesh(heapGeo(7), this.shared('pileSoil', () => surfMat(spoilSurface(), 0xa4835c, 1.4)));
    pg.visible = false;
    pg.castShadow = pg.receiveShadow = true;
    this.pile = pg;
    this.group.add(pg);
  }

  // ---- materials
  private shared(key: string, make: () => THREE.MeshStandardMaterial) {
    return (this.std[key] ??= make());
  }
  private paintM(key: string, color: number, repeat = 0.7) {
    return this.shared(key, () => wuv(mat.paint(color, { repeat })));
  }
  private get concreteM() {
    return this.shared('concrete', () => wuv(pbr('concrete', 0xc4c0b4, { repeat: 0.4, envMapIntensity: 0.5 })));
  }
  private get hazardM() {
    return this.shared('hazard', hazardMat);
  }

  // ---- terrain ------------------------------------------------------------
  private computeBounds() {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const grow = (x: number, z: number) => {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    };
    for (const r of [this.level.loadYard, this.level.dumpYard]) {
      grow(r.x - r.hw, r.z - r.hd);
      grow(r.x + r.hw, r.z + r.hd);
    }
    for (let i = 0; i < this.route.n; i++) grow(this.route.x[i], this.route.z[i]);
    const m = 26;
    this.bounds.x0 = x0 - m; this.bounds.x1 = x1 + m; this.bounds.z0 = z0 - m; this.bounds.z1 = z1 + m;
  }

  private rawHeight(px: number, pz: number): number {
    const L = this.level;
    const near = this.route.nearest(px, pz, this.nearTmp);
    const edge = L.roadW / 2 + 1.2;
    let h: number;
    if (near.d <= edge) h = near.y;
    else {
      const e = near.d - edge;
      if (L.cliff) {
        const dot = (px - near.x) * L.cliff[0] + (pz - near.z) * L.cliff[1];
        h = dot >= 0 ? near.y - Math.min(14, e * 1.15) : near.y + Math.min(9, e * 0.75);
      } else {
        h = near.y * (1 - smooth(e / L.bankW));
      }
    }
    const flat = (r: Rect, y: number) => {
      const o = Math.max(0, Math.abs(px - r.x) - r.hw, Math.abs(pz - r.z) - r.hd);
      const w = 1 - smooth(o / 7);
      h += (y - h) * w;
    };
    flat(L.loadYard, this.route.y[0]);
    flat(L.dumpYard, this.route.y[this.route.n - 1]);
    // side slope across the bay
    const dx = px - this.bayC[0];
    const dz = pz - this.bayC[1];
    const lat = dx * this.bayL[0] + dz * this.bayL[1];
    const lon = dx * this.bayU[0] + dz * this.bayU[1];
    const b = L.bay;
    if (b.cross) {
      const ex = Math.max(0, Math.abs(lat) - (b.w / 2 + 3));
      const ey = Math.max(0, lon - (b.d / 2 + 14), -b.d / 2 - 3 - lon);
      h += b.cross * lat * (1 - smooth(Math.hypot(ex, ey) / 4));
    }
    return h;
  }

  private buildGrid() {
    const { x0, x1, z0, z1 } = this.bounds;
    this.gx0 = x0;
    this.gz0 = z0;
    this.gnx = Math.ceil((x1 - x0) / CELL) + 1;
    this.gnz = Math.ceil((z1 - z0) / CELL) + 1;
    this.H = new Float32Array(this.gnx * this.gnz);
    for (let j = 0; j < this.gnz; j++) for (let i = 0; i < this.gnx; i++) this.H[j * this.gnx + i] = this.rawHeight(x0 + i * CELL, z0 + j * CELL);
  }

  /** smooth terrain only (no bumps / potholes) */
  terrainAt(x: number, z: number): number {
    let fx = (x - this.gx0) / CELL;
    let fz = (z - this.gz0) / CELL;
    fx = clamp(fx, 0, this.gnx - 1.001);
    fz = clamp(fz, 0, this.gnz - 1.001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const H = this.H;
    const n = this.gnx;
    const h00 = H[j * n + i];
    const h10 = H[j * n + i + 1];
    const h01 = H[(j + 1) * n + i];
    const h11 = H[(j + 1) * n + i + 1];
    return h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v;
  }

  /** speed bumps (+) and potholes (-) */
  featureAt(x: number, z: number): number {
    let h = 0;
    for (const b of this.bumpsAt) {
      const dx = x - b.x;
      const dz = z - b.z;
      if (Math.abs(dx) > 5.5 || Math.abs(dz) > 5.5) continue;
      const u = dx * b.tx + dz * b.tz;
      const v = dx * b.tz - dz * b.tx;
      if (Math.abs(u) < 0.9 && Math.abs(v) < this.level.roadW / 2) {
        const c = Math.cos((Math.PI * u) / 1.8);
        h += 0.15 * c * c;
      }
    }
    for (const p of this.holes) {
      const r2 = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (r2 < 6) h -= 0.17 * Math.exp(-r2 / 0.8);
    }
    return h;
  }

  groundAt(x: number, z: number) {
    return this.terrainAt(x, z) + this.featureAt(x, z);
  }

  mudAt(x: number, z: number): boolean {
    if (!this.mudS.length) return false;
    const n = this.route.nearest(x, z, this.nearTmp);
    if (n.d > this.level.roadW / 2 + 1) return false;
    return this.mudS.some(([a, b]) => n.s >= a && n.s <= b);
  }

  private buildTerrain() {
    const L = this.level;
    const sub = this.low ? 1 : 2;
    const step = CELL / sub;
    const nx = (this.gnx - 1) * sub + 1;
    const nz = (this.gnz - 1) * sub + 1;
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const rockW: number[] = [];
    const base = new THREE.Color(L.soil).lerp(new THREE.Color(0x857a6c), 0.4);
    const yardCol = base.clone().lerp(new THREE.Color(0x968e82), 0.6);
    const damp = base.clone().multiplyScalar(0.55);
    const tmp = new THREE.Color();
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = this.gx0 + i * step;
        const z = this.gz0 + j * step;
        let h = this.terrainAt(x, z);
        const hx = this.terrainAt(x + CELL, z) - this.terrainAt(x - CELL, z);
        const hz = this.terrainAt(x, z + CELL) - this.terrainAt(x, z - CELL);
        const slope = Math.hypot(hx, hz) / (2 * CELL);
        const d = this.route.nearest(x, z, this.nearTmp).d;
        const away = smooth((d - L.roadW / 2 - 1.6) / 3);
        let rock = smooth((slope - 0.3) / 0.45) * away;
        // break up blasted faces (visual only, well clear of the road)
        if (rock > 0 && !this.insideRect(L.loadYard, x, z, 3) && !this.insideRect(L.dumpYard, x, z, 3)) {
          const n = fbm((x * 0.021 + 7) % 1, (z * 0.021 + 3) % 1, 6, 4, 19) - 0.5;
          h += n * 3.2 * rock * smooth((d - L.roadW / 2 - 3) / 4);
        }
        pos.push(x, h, z);
        uv.push(x / 5, z / 5);
        const n = fbm(((x * 0.009) % 1 + 1) % 1, ((z * 0.009) % 1 + 1) % 1, 5, 4, 47);
        tmp.copy(base).multiplyScalar(0.7 + n * 0.65);
        tmp.lerp(damp, smooth((0.42 - n) * 5) * 0.4 * away);
        for (const y of [L.loadYard, L.dumpYard]) {
          const o = Math.max(0, Math.abs(x - y.x) - y.hw, Math.abs(z - y.z) - y.hd);
          const w = 1 - smooth(o / 4);
          if (w > 0) tmp.lerp(yardCol, w * 0.8);
        }
        col.push(tmp.r * 1.18, tmp.g * 1.18, tmp.b * 1.18);
        rockW.push(rock);
      }
    }
    const idx: number[] = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i;
        idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
      }
    }
    // skirt down to the quarry floor so the edge of the world never shows a gap
    const floorY = (L.cliff ? Math.min(...this.H) : 0) - 0.12;
    const edge: number[] = [];
    for (let i = 0; i < nx; i++) edge.push(i);
    for (let j = 1; j < nz; j++) edge.push(j * nx + nx - 1);
    for (let i = nx - 2; i >= 0; i--) edge.push((nz - 1) * nx + i);
    for (let j = nz - 2; j >= 0; j--) edge.push(j * nx);
    let prevTop = -1, prevLow = -1;
    for (const k of edge) {
      const at = pos.length / 3;
      pos.push(pos[k * 3], floorY, pos[k * 3 + 2]);
      uv.push(uv[k * 2], uv[k * 2 + 1]);
      col.push(col[k * 3] * 0.7, col[k * 3 + 1] * 0.7, col[k * 3 + 2] * 0.7);
      rockW.push(1);
      if (prevTop >= 0) idx.push(prevTop, k, prevLow, k, at, prevLow);
      prevTop = k;
      prevLow = at;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aRock', new THREE.Float32BufferAttribute(rockW, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    const ground = surfMat(groundSurface(), 0xffffff, 1, { vertexColors: true, side: THREE.DoubleSide });
    this.splatRock(ground);
    const m = new THREE.Mesh(g, ground);
    m.receiveShadow = true;
    this.group.add(m);

    // the land beyond the site
    const far = new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2);
    const fuv = far.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < fuv.count; i++) fuv.setXY(i, fuv.getX(i) * 140, fuv.getY(i) * 140);
    const fm = surfMat(groundSurface(), base.clone().multiplyScalar(1.05).getHex(), 1);
    const plane = new THREE.Mesh(far, fm);
    plane.position.set((this.bounds.x0 + this.bounds.x1) / 2, floorY, (this.bounds.z0 + this.bounds.z1) / 2);
    plane.receiveShadow = true;
    this.group.add(plane);
  }

  /** steep parts of the ground get the rock-face texture, projected from the sides */
  private splatRock(m: THREE.MeshStandardMaterial) {
    const rock = rockSurface().map;
    const tint = new THREE.Color(this.dusk ? 0xd8b8a0 : 0xd6ccbc);
    m.onBeforeCompile = (sh) => {
      sh.uniforms.rockMap = { value: rock };
      sh.uniforms.rockTint = { value: tint };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aRock; varying float vRock; varying vec3 vWp; varying vec3 vWn;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvRock = aRock; vWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vWn = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D rockMap; uniform vec3 rockTint; varying float vRock; varying vec3 vWp; varying vec3 vWn;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          // second, larger sample of the ground hides the tile repeat
          diffuseColor.rgb *= 0.55 + 0.85 * texture2D(map, vMapUv * 0.137).r;
          vec2 sw = abs(vWn.xz) + 0.001; sw /= sw.x + sw.y;
          vec3 rk = texture2D(rockMap, vWp.zy * vec2(0.09, 0.12)).rgb * sw.x + texture2D(rockMap, vWp.xy * vec2(0.09, 0.12)).rgb * sw.y;
          float rockAmt = smoothstep(0.25, 0.7, vRock + (rk.g - 0.2) * 0.5) * step(0.001, vRock);
          diffuseColor.rgb = mix(diffuseColor.rgb, rk * rockTint * 1.35, rockAmt);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            float hh = rk.g * rockAmt * 1.6;
            vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
            vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
            float det = dot(sx, r1);
            normal = normalize(abs(det) * normal - sign(det) * (dFdx(hh) * r1 + dFdy(hh) * r2));
          }`);
    };
  }

  // ---- road ---------------------------------------------------------------
  private buildRoad() {
    const L = this.level;
    const R = this.route;
    const mudC = new THREE.Color(0x5a4636);
    const white = new THREE.Color(1, 1, 1);
    const tmp = new THREE.Color();
    const mudAmt = (s: number) => {
      let a = 0;
      for (const [s0, s1] of this.mudS) a = Math.max(a, smooth((s - s0 + 3) / 3) * (1 - smooth((s - s1) / 3)));
      return a;
    };
    const W = L.roadW;
    // across the road: soft outer edge blends into the site
    const across = [-W / 2 - 0.8, -W / 2 + 0.3, -W / 4, 0, W / 4, W / 2 - 0.3, W / 2 + 0.8];
    const pos: number[] = [], uv: number[] = [], cols: number[] = [], idx: number[] = [];
    const n = across.length;
    for (let i = 0; i < R.n; i++) {
      tmp.copy(white).lerp(mudC, mudAmt(R.s[i]) * 0.9);
      for (let k = 0; k < n; k++) {
        const o = across[k];
        const x = R.x[i] + R.tz[i] * o;
        const z = R.z[i] - R.tx[i] * o;
        pos.push(x, this.terrainAt(x, z) + 0.07, z);
        uv.push(clamp((o + W / 2) / W, 0, 1), R.s[i] / W);
        cols.push(tmp.r, tmp.g, tmp.b, k === 0 || k === n - 1 ? 0 : 1);
        if (i < R.n - 1 && k < n - 1) {
          const a = i * n + k;
          idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    const roadCol = new THREE.Color(L.roadCol).multiplyScalar(1.35);
    const rm = surfMat(roadSurface(), 0xffffff, 1, { vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
    rm.color.copy(roadCol);
    const road = new THREE.Mesh(g, rm);
    road.name = 'road';
    road.receiveShadow = true;
    road.renderOrder = -1;
    this.group.add(road);
    this.buildBerms();
    this.buildPuddles();
  }

  /** low ridges of pushed-aside spoil along the haul road, plus reflective marker posts */
  private buildBerms() {
    const L = this.level;
    const R = this.route;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const posts: [number, number][] = [];
    const gapsF = [L.weigh, L.gate?.f, L.rack?.f, ...L.movers.filter((m) => m.space === 'route').map((m) => m.f)].filter((f): f is number => f !== undefined);
    for (const sd of [-1, 1]) {
      let prevOk = false;
      for (let i = 0; i < R.n; i++) {
        const off = L.roadW / 2 + 1.25;
        const cx = R.x[i] + R.tz[i] * off * sd;
        const cz = R.z[i] - R.tx[i] * off * sd;
        let ok = !this.insideRect(L.loadYard, cx, cz, 2) && !this.insideRect(L.dumpYard, cx, cz, 2);
        if (gapsF.some((f) => Math.abs(R.s[i] - f * R.length) < 7)) ok = false;
        if (L.cliff && (R.tz[i] * L.cliff[0] - R.tx[i] * L.cliff[1]) * sd > 0.3) ok = false; // barrier side
        // inside of tight bends would fold over the road
        if (ok && this.route.nearest(cx, cz, this.nearTmp).d < off - 0.35) ok = false;
        const h = ok ? 0.22 + 0.3 * fbm((i * 0.061) % 1, sd > 0 ? 0.2 : 0.7, 11, 3, 5) : 0;
        const at = pos.length / 3;
        for (const [o, y] of [[-0.55, -0.02], [-0.2, h * 0.8], [0.1, h], [0.6, -0.02]]) {
          const x = R.x[i] + R.tz[i] * (off + o) * sd;
          const z = R.z[i] - R.tx[i] * (off + o) * sd;
          pos.push(x, this.terrainAt(x, z) + y, z);
          uv.push(x / 1.6, z / 1.6);
        }
        if (ok && prevOk) {
          for (let k = 0; k < 3; k++) {
            const a = at - 4 + k, b = at + k;
            if (sd > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
            else idx.push(a, a + 1, b, a + 1, b + 1, b);
          }
        }
        if (ok && i % 6 === 3) posts.push([R.x[i] + R.tz[i] * (off + 0.7) * sd, R.z[i] - R.tx[i] * (off + 0.7) * sd]);
        prevOk = ok;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const c = new THREE.Color(L.soil).lerp(new THREE.Color(0x7c6a58), 0.5).multiplyScalar(1.15);
    const m = new THREE.Mesh(g, surfMat(spoilSurface(), c.getHex(), 1, { side: THREE.DoubleSide }));
    m.receiveShadow = m.castShadow = true;
    this.group.add(m);

    const post = new THREE.CylinderGeometry(0.045, 0.055, 0.9, 6).translate(0, 0.45, 0);
    const refl = new THREE.CylinderGeometry(0.056, 0.056, 0.14, 8).translate(0, 0.76, 0);
    const pm = new THREE.InstancedMesh(post, new THREE.MeshStandardMaterial({ color: 0xe8e6de, roughness: 0.5 }), posts.length);
    const rm = new THREE.InstancedMesh(refl, new THREE.MeshStandardMaterial({ color: 0xff7a10, emissive: 0xff6a00, emissiveIntensity: this.dusk ? 1.4 : 0.35, roughness: 0.2 }), posts.length);
    const m4 = new THREE.Matrix4();
    posts.forEach(([x, z], i) => {
      m4.makeTranslation(x, this.terrainAt(x, z), z);
      pm.setMatrixAt(i, m4);
      rm.setMatrixAt(i, m4);
    });
    pm.castShadow = !this.low;
    this.group.add(pm, rm);
  }

  private buildPuddles() {
    const L = this.level;
    const R = this.route;
    const water = new THREE.MeshStandardMaterial({ color: this.dusk ? 0x5a3c30 : 0x4a4438, map: blobTexture(3, 'rgba(255,255,255,0.93)', 'rgba(150,120,95,0.28)'), transparent: true, depthWrite: false, roughness: 0.06, metalness: 0.35, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    const geo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
    const spots: [number, number, number, number][] = []; // x, z, rx, rz
    const rnd = mulberry(77 + L.loads);
    for (const [s0, s1] of this.mudS) {
      for (let s = s0 + 1.5; s < s1; s += 3.2) {
        const p = R.at(s);
        const lat = (rnd() - 0.5) * L.roadW * 0.65;
        spots.push([p.x + p.tz * lat, p.z - p.tx * lat, 0.7 + rnd() * 0.9, 0.5 + rnd() * 0.7]);
      }
    }
    for (let i = 0; i < 14; i++) {
      const p = R.at(rnd() * R.length);
      const lat = (rnd() < 0.5 ? -1 : 1) * (L.roadW / 2 + 0.2 + rnd() * 0.5);
      spots.push([p.x + p.tz * lat, p.z - p.tx * lat, 0.5 + rnd() * 0.7, 0.35 + rnd() * 0.5]);
    }
    for (const [x, z, rx, rz] of spots) {
      const m = new THREE.Mesh(geo, water);
      m.position.set(x, this.terrainAt(x, z) + 0.095, z);
      m.scale.set(rx, 1, rz);
      m.rotation.y = rnd() * 6.28;
      this.group.add(m);
    }
  }

  // ---- decals -------------------------------------------------------------
  private decal(cx: number, cz: number, yaw: number, hw: number, hd: number, map: THREE.Texture, opts: { lift?: number; segs?: number; color?: number } = {}) {
    const segs = opts.segs ?? 8;
    const g = new THREE.PlaneGeometry(hw * 2, hd * 2, segs, segs);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position as THREE.BufferAttribute;
    const [fx, fz] = fwdOf(yaw);
    const [rx, rz] = rightOf(yaw);
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i);
      const lz = p.getZ(i);
      // local +Z = forward, local +X = right; the texture's top edge (v=1) faces local -Z -> flip
      const x = cx + rx * lx + fx * lz;
      const z = cz + rz * lx + fz * lz;
      p.setXYZ(i, x, this.terrainAt(x, z) + (opts.lift ?? 0.1), z);
    }
    g.computeVertexNormals();
    const tint = opts.color ?? (this.dusk ? 0xd8c8b8 : 0xe8e4dc);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12, roughness: 0.75, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, color: tint }));
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  // ---- features: bumps, potholes, gate, rack ------------------------------
  private addBox(cx: number, cz: number, yaw: number, hw: number, hd: number, h: number, mat: THREE.Material, kind: string, pen = 2, label = '', y0 = 0): THREE.Mesh {
    const y = this.terrainAt(cx, cz);
    const geo = rbox(hw * 2, h, hd * 2, 0.06, 1);
    if (mat.userData.wuv) worldUV(geo, 1);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    m.position.set(cx, y + y0 + h / 2, cz);
    m.rotation.y = yaw;
    this.group.add(m);
    this.statics.push({ obb: { x: cx, z: cz, hw, hd, yaw }, yMin: 0, yMax: h, kind, pen, label });
    return m;
  }

  private buildFeatures() {
    const L = this.level;
    const R = this.route;
    const hazard = this.hazardM;
    const M = this.M;
    // speed bumps: moulded rubber sections with reflective stripes
    const bumpGeo = new THREE.CylinderGeometry(0.9, 0.9, L.roadW, 16, 1, false, 0, Math.PI);
    bumpGeo.rotateZ(Math.PI / 2); // axis along X, half faces +Y
    bumpGeo.scale(1, 0.17, 1);
    worldUV(bumpGeo, 1);
    for (const f of L.bumps) {
      const p = R.atF(f);
      this.bumpsAt.push({ x: p.x, z: p.z, tx: p.tx, tz: p.tz });
      const m = new THREE.Mesh(bumpGeo, hazard);
      m.position.set(p.x, this.terrainAt(p.x, p.z) + 0.02, p.z);
      m.rotation.y = Math.atan2(p.tx, p.tz); // local +Z along the road; the bump axis (X) spans the road
      m.castShadow = false;
      m.receiveShadow = true;
      this.group.add(m);
      this.hints.push({ x: p.x, z: p.z, text: '⚠ 과속방지턱 — 감속! (흙이 튀어요)', r: 26 });
    }
    // potholes: broken dark hollow with water in the bottom
    if (L.potholes.length) {
      const holeGeo = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
      const holeMat = new THREE.MeshStandardMaterial({ map: blobTexture(11, 'rgba(32,24,16,0.96)', 'rgba(40,30,20,0.45)'), transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
      const wet = new THREE.MeshStandardMaterial({ color: 0x2a241c, map: blobTexture(5, 'rgba(255,255,255,0.95)', 'rgba(255,255,255,0.3)'), transparent: true, depthWrite: false, roughness: 0.06, metalness: 0.35, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 });
      for (const h of L.potholes) {
        const p = R.atF(h.f);
        const x = p.x + p.tz * h.lat;
        const z = p.z - p.tx * h.lat;
        this.holes.push({ x, z });
        const y = this.terrainAt(x, z);
        const m = new THREE.Mesh(holeGeo, holeMat);
        m.position.set(x, y + 0.1, z);
        m.scale.setScalar(1.25);
        const w = new THREE.Mesh(holeGeo, wet);
        w.position.set(x, y + 0.11, z);
        w.scale.setScalar(0.65);
        this.group.add(m, w);
      }
      const p = R.atF(L.potholes[0].f);
      this.hints.push({ x: p.x, z: p.z, text: '⚠ 패인 구간 — 구덩이를 피해서!', r: 26 });
    }
    // mud
    for (const [a] of L.mud) {
      const p = R.atF(a);
      this.hints.push({ x: p.x, z: p.z, text: '⚠ 진흙길! 미끄러워요 — 급핸들 금지', r: 26 });
    }
    // gate with height bar
    if (L.gate) {
      const g = L.gate;
      const p = R.atF(g.f);
      const yaw = Math.atan2(p.tx, p.tz);
      const off = g.gap / 2 + 0.65;
      for (const sd of [-1, 1]) {
        const x = p.x + p.tz * off * sd;
        const z = p.z - p.tx * off * sd;
        const pil = this.addBox(x, z, yaw, 0.65, 0.65, 5.6, this.concreteM, 'pillar', 4, '기둥');
        const k = new Kit();
        k.box(hazard, 1.34, 1.6, 1.34, 0, -2.0, 0, 0.06);
        k.box(this.concreteM, 1.5, 0.22, 1.5, 0, 2.85, 0, 0.06).box(M.black, 1.32, 0.04, 1.32, 0, 0.3, 0, 0.005);
        k.cyl(M.frame, 0.13, 0.15, 0.12, 0, 3.02, 0).add(M.lampA, new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 3.07, 0);
        k.build(pil);
        // cones at the mouth
        this.addCone(p.x + p.tz * (g.gap / 2 - 0.35) * sd - p.tx * 3.2, p.z - p.tx * (g.gap / 2 - 0.35) * sd - p.tz * 3.2);
      }
      const barW = g.gap + 2.6;
      const grp = new THREE.Group();
      grp.position.set(p.x, this.terrainAt(p.x, p.z) + g.clear + 0.2, p.z);
      grp.rotation.y = yaw;
      const k = new Kit();
      k.box(hazard, barW, 0.4, 0.5, 0, 0, 0, 0.08);
      for (const sx of [-1, 1]) {
        k.box(M.frame, 0.12, 0.56, 0.62, (sx * barW) / 2, 0, 0, 0.03);
        for (const x of [1.4, 2.4]) k.cyl(M.steel, 0.02, 0.02, 0.45, sx * x, -0.4, 0).box(M.lampR, 0.16, 0.16, 0.08, sx * x, -0.68, 0, 0.03);
      }
      k.build(grp);
      this.group.add(grp);
      const col: DCol = { obb: { x: p.x, z: p.z, hw: barW / 2, hd: 0.45, yaw }, yMin: g.clear, yMax: g.clear + 0.4, kind: 'bar', clear: g.clear + this.terrainAt(p.x, p.z), label: '높이제한 바', pen: 10 };
      this.gate.push({ bar: grp as unknown as THREE.Mesh, col, broken: false, fall: 0 });
      // sign
      this.sign(p.x + p.tz * (L.roadW / 2 + 1.4) , p.z - p.tx * (L.roadW / 2 + 1.4) , yaw, `높이 ${g.clear.toFixed(1)}m`, '#d8141c', 5);
      this.hints.push({ x: p.x - p.tx * 18, z: p.z - p.tz * 18, text: `⚠ 좁은 게이트 + 높이제한 ${g.clear.toFixed(1)}m — 침대 내리고!`, r: 22 });
    }
    // overhead conveyor rack
    if (L.rack) {
      const k = L.rack;
      const p = R.atF(k.f);
      const yaw = Math.atan2(p.tx, p.tz);
      const steel = this.paintM('rackSteel', 0x4f7190);
      const off = L.roadW / 2 + 1.1;
      const y0 = this.terrainAt(p.x, p.z);
      for (const sd of [-1, 1]) {
        const x = p.x + p.tz * off * sd;
        const z = p.z - p.tx * off * sd;
        const col = this.addBox(x, z, yaw, 0.5, 0.5, k.clear + 0.6, steel, 'pillar', 4, '지지대');
        const trim = new Kit();
        const half = (k.clear + 0.6) / 2;
        trim.box(hazard, 1.04, 1.3, 1.04, 0, -half + 0.65, 0, 0.05);
        for (let y = -half + 1.6; y < half - 0.6; y += 0.9) trim.box(M.frame, 1.03, 0.08, 1.03, 0, y, 0, 0.01).rod(M.frame, 0.035, [-0.52, y, 0.51], [0.52, y + 0.9, 0.51]).rod(M.frame, 0.035, [-0.52, y, -0.51], [0.52, y + 0.9, -0.51]);
        trim.build(col);
      }
      const W = L.roadW + 3.6;
      const grp = new THREE.Group();
      grp.position.set(p.x, y0 + k.clear + 0.55, p.z);
      grp.rotation.y = yaw;
      const t = new Kit();
      // lattice girder, rollers and belt
      for (const z of [-0.82, 0.82]) {
        for (const y of [-0.46, 0.46]) t.box(steel, W, 0.18, 0.16, 0, y, z, 0.03);
        for (let x = -W / 2; x < W / 2 - 0.5; x += 0.95) t.rod(steel, 0.05, [x, -0.45, z], [x + 0.47, 0.45, z]).rod(steel, 0.05, [x + 0.47, 0.45, z], [x + 0.95, -0.45, z]);
      }
      for (let x = -W / 2 + 0.3; x < W / 2; x += 0.8) t.cyl(M.steel, 0.09, 0.09, 1.3, x, 0.55, 0, Math.PI / 2);
      t.box(M.rubber, W, 0.07, 1.1, 0, 0.67, 0, 0.02).box(hazard, W, 0.24, 0.06, 0, -0.46, -0.93, 0.01);
      t.build(grp);
      const soil = new THREE.Mesh(heapGeo(12, 16, 5), this.shared('pileSoil', () => surfMat(spoilSurface(), 0xa4835c, 1.4)));
      soil.scale.set(W * 0.42, 0.28, 0.42);
      soil.position.y = 0.84;
      grp.add(soil);
      this.group.add(grp);
      const col: DCol = { obb: { x: p.x, z: p.z, hw: (L.roadW + 3.6) / 2, hd: 0.9, yaw }, yMin: k.clear, yMax: k.clear + 1.2, kind: 'bar', clear: k.clear + y0, label: '컨베이어 구조물', pen: 10 };
      this.gate.push({ bar: grp as unknown as THREE.Mesh, col, broken: false, fall: 0 });
      this.sign(p.x + p.tz * (L.roadW / 2 + 2.6), p.z - p.tx * (L.roadW / 2 + 2.6), yaw, `높이 ${k.clear.toFixed(1)}m`, '#d8141c', 5);
      this.hints.push({ x: p.x - p.tx * 18, z: p.z - p.tz * 18, text: `⚠ 컨베이어 아래 높이제한 ${k.clear.toFixed(1)}m — 침대 내리고!`, r: 22 });
    }
  }

  private signBoard(text: string, bg: string, w: number, h: number): THREE.Group {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(rbox(w + 0.08, h + 0.08, 0.07, 0.03, 1), this.M.steel);
    frame.castShadow = true;
    const map = signTex(text, bg);
    const face = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.22, roughness: 0.4 });
    const geo = new THREE.PlaneGeometry(w, h);
    const a = new THREE.Mesh(geo, face);
    a.position.z = 0.04;
    const b = new THREE.Mesh(geo, face);
    b.position.z = -0.04;
    b.rotation.y = Math.PI;
    g.add(frame, a, b);
    return g;
  }

  sign(x: number, z: number, yaw: number, text: string, bg: string, h: number) {
    const y = this.terrainAt(x, z);
    const g = this.signBoard(text, bg, 2.4, 0.68);
    g.position.set(x, y + h, z);
    g.rotation.y = yaw + Math.PI;
    const k = new Kit();
    for (const sx of [-0.8, 0.8]) k.cyl(this.M.steel, 0.045, 0.045, h, sx, -h / 2, -0.07).cyl(this.concreteM, 0.16, 0.2, 0.14, sx, -h + 0.05, -0.07);
    k.build(g);
    this.group.add(g);
  }

  // ---- cones --------------------------------------------------------------
  private coneShape = coneGeo();
  private coneSkin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
  addCone(x: number, z: number) {
    const m = new THREE.Mesh(this.coneShape, this.coneSkin);
    m.position.set(x, this.terrainAt(x, z) + 0.36, z);
    m.castShadow = true;
    this.group.add(m);
    this.cones.push({ x, z, mesh: m, knocked: false, vx: 0, vz: 0, t: 0 });
  }

  knockCone(c: Cone, vx: number, vz: number) {
    c.knocked = true;
    c.vx = vx;
    c.vz = vz;
    c.t = 0;
  }

  // ---- gantry hopper ------------------------------------------------------
  private buildGantry() {
    const L = this.level;
    const M = this.M;
    const gnt = L.gantry;
    const g = new THREE.Group();
    const y0 = this.terrainAt(gnt.x, gnt.z);
    g.position.set(gnt.x, y0, gnt.z);
    g.rotation.y = gnt.yaw;
    const steel = this.paintM('hopper', 0x3f76ad);
    const bin = this.shared('hopperBin', () => wuv(mat.wornPaint(0x4d82b6, { repeat: 0.35 })));
    const hazard = this.hazardM;
    const [rx, rz] = rightOf(gnt.yaw);
    const k = new Kit();
    for (const sd of [-1, 1]) {
      const cx = sd * 5.0;
      // braced box column inside the 1.3 m footprint
      for (const x of [-0.55, 0.55]) for (const z of [-0.55, 0.55]) k.box(steel, 0.2, 7.4, 0.2, cx + x, 3.7, z, 0.03);
      for (let y = 1.3; y < 7; y += 1.35) {
        for (const z of [-0.55, 0.55]) k.box(steel, 1.1, 0.1, 0.1, cx, y, z).rod(steel, 0.04, [cx - 0.55, y, z], [cx + 0.55, y + 1.35, z]);
        for (const x of [-0.55, 0.55]) k.box(steel, 0.1, 0.1, 1.1, cx + x, y, 0).rod(steel, 0.04, [cx + x, y, -0.55], [cx + x, y + 1.35, 0.55]);
      }
      k.box(hazard, 1.34, 1.2, 1.34, cx, 0.6, 0, 0.08).box(M.steel, 1.36, 0.08, 1.36, cx, 1.24, 0, 0.02);
      this.statics.push({ obb: { x: gnt.x + rx * 5.0 * sd, z: gnt.z + rz * 5.0 * sd, hw: 0.65, hd: 0.65, yaw: gnt.yaw }, yMin: 0, yMax: 7.4, kind: 'pillar', pen: 4, label: '호퍼 기둥' });
    }
    // main girders, deck, storage bin
    for (const z of [-2.6, 2.6]) k.box(steel, 11.6, 0.55, 0.3, 0, 7.55, z, 0.05);
    for (const x of [-5.3, -2.9, 2.9, 5.3]) k.box(steel, 0.3, 0.45, 5.4, x, 7.6, 0, 0.05);
    for (const x of [-5.3, 5.3]) k.rod(steel, 0.1, [x, 6.2, 0], [x, 7.4, -2.5]).rod(steel, 0.1, [x, 6.2, 0], [x, 7.4, 2.5]);
    k.box(bin, 6, 1.5, 5, 0, 8.15, 0, 0.1);
    for (let x = -2.6; x <= 2.7; x += 1.3) for (const z of [-2.55, 2.55]) k.box(steel, 0.14, 1.5, 0.12, x, 8.15, z, 0.02);
    // open deck: walkway round the bin, so the truck stays visible from the top view
    for (const z of [-2.95, 2.95]) k.box(hazard, 12.2, 0.14, 0.5, 0, 8.95, z, 0.02);
    for (const x of [-5.85, -3.25, 3.25, 5.85]) k.box(M.frame, 0.5, 0.1, 5.4, x, 8.93, 0, 0.02);
    for (let x = -6; x <= 6; x += 1.5) for (const z of [-3.1, 3.1]) k.cyl(M.yellow, 0.035, 0.035, 1.0, x, 9.5, z);
    for (const z of [-3.1, 3.1]) k.rod(M.yellow, 0.035, [-6, 10, z], [6, 10, z]).rod(M.yellow, 0.025, [-6, 9.55, z], [6, 9.55, z]);
    // ladder
    for (const x of [5.75, 6.2]) k.rod(M.yellow, 0.035, [x, 0, 0.9], [x, 10, 0.9]);
    for (let y = 0.4; y < 9; y += 0.35) k.rod(M.steel, 0.02, [5.75, y, 0.9], [6.2, y, 0.9], 5);
    // funnel, chute and its rams
    k.add(bin, new THREE.CylinderGeometry(2.8, 0.8, 2.2, 4, 1, true), 0, 6.3, 0, 0, Math.PI / 4, 0);
    k.add(M.black, new THREE.CylinderGeometry(0.78, 2.75, 2.15, 4, 1, true).scale(-1, 1, 1), 0, 6.32, 0, 0, Math.PI / 4, 0);
    k.box(M.frame, 1.4, 0.9, 1.4, 0, 5.1, 0, 0.08).box(M.rubber, 1.2, 0.5, 1.2, 0, 4.6, 0, 0.05);
    for (const s of [-1, 1]) {
      k.box(steel, 4.1, 0.14, 0.14, 0, 7.35, s * 1.98).box(steel, 0.14, 0.14, 4.1, s * 1.98, 7.35, 0);
      k.rod(M.frame, 0.09, [s * 1.5, 5.9, 0], [s * 1.0, 5.45, 0]).rod(M.chrome, 0.05, [s * 1.0, 5.45, 0], [s * 0.72, 5.2, 0]);
    }
    // traffic lamp
    k.cyl(M.frame, 0.09, 0.11, 3.4, 5.2, 1.7, -2.6).box(M.black, 0.6, 0.62, 0.45, 5.2, 3.6, -2.36, 0.1);
    k.build(g);
    const fill = new THREE.Mesh(heapGeo(21, 32, 8), this.shared('pileSoil', () => surfMat(spoilSurface(), 0xa4835c, 1.4)));
    fill.scale.set(2.5, 0.7, 2.1);
    fill.position.y = 9.2;
    fill.castShadow = true;
    g.add(fill);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), this.lampMats.red);
    lamp.position.set(5.2, 3.6, -2.6);
    g.add(lamp);
    this.lamp = lamp;
    for (const sd of [-1, 1]) {
      const board = this.signBoard('⛰ 상차장 · 여기 정차', '#12703a', 4.4, 1.0);
      board.position.set(0, 10.6, sd * 3.15);
      if (sd < 0) board.rotation.y = Math.PI;
      g.add(board);
    }
    this.group.add(g);
    this.buildConveyor(gnt.x - 14.6, gnt.z + 9.6, gnt.x - 2.6, gnt.z + 1.6, y0);
    // loading zone marking
    const zoneTex = canvasTexture(256, 256, (c) => {
      c.clearRect(0, 0, 256, 256);
      c.fillStyle = 'rgba(46,230,107,0.16)';
      c.fillRect(0, 0, 256, 256);
      c.strokeStyle = '#2ee66b';
      c.lineWidth = 12;
      c.setLineDash([36, 20]);
      c.strokeRect(8, 8, 240, 240);
      c.setLineDash([]);
      c.fillStyle = '#2ee66b';
      c.font = 'bold 54px sans-serif';
      c.textAlign = 'center';
      c.fillText('STOP', 128, 138);
      wear(c, 256, 256, 700);
    });
    this.decal(gnt.x, gnt.z, gnt.yaw, 2.8, 4.6, zoneTex);
    // a parked wheel loader for flavour
    this.parkedLoader(gnt.x + 13, gnt.z - 3, -0.6);
    this.stockPile(gnt.x - 15, gnt.z + 10, 4.5);
    this.stockPile(gnt.x + 16, gnt.z + 12, 3.2);
    this.sign(gnt.x - 6.5, gnt.z - 18, 0, '상차장 ▶', '#12703a', 3.2);
    this.hints.push({ x: gnt.x, z: gnt.z, text: '🟢 호퍼 아래에 정차 + 침대 내림 → 상차 시작', r: 18 });
  }

  /** inclined belt feeding the hopper bin from the stock pile */
  private buildConveyor(x0: number, z0: number, x1: number, z1: number, y0: number) {
    const M = this.M;
    const dx = x1 - x0, dz = z1 - z0;
    const run = Math.hypot(dx, dz);
    const g = new THREE.Group();
    g.position.set(x0, y0, z0);
    g.rotation.y = Math.atan2(dx, dz);
    const lo = 1.2, hi = 9.6;
    const at = (t: number): number => lo + (hi - lo) * t;
    const frame = this.paintM('conveyor', 0x3f76ad);
    const k = new Kit();
    for (const s of [-0.55, 0.55]) {
      k.rod(frame, 0.09, [s, lo, 0], [s, hi, run]).rod(frame, 0.05, [s, lo + 0.45, 0], [s, hi + 0.45, run]);
      for (let i = 0; i < 12; i++) k.rod(frame, 0.035, [s, at(i / 12), (run * i) / 12], [s, at((i + 0.5) / 12) + 0.45, (run * (i + 0.5)) / 12]);
    }
    for (let i = 0; i <= 14; i++) k.cyl(M.steel, 0.08, 0.08, 1.15, 0, at(i / 14) + 0.2, (run * i) / 14, 0, 0, Math.PI / 2);
    k.rod(M.rubber, 0.07, [-0.25, lo + 0.3, 0], [-0.25, hi + 0.3, run]).rod(M.rubber, 0.07, [0.25, lo + 0.3, 0], [0.25, hi + 0.3, run]);
    const tilt = -Math.atan2(hi - lo, run);
    k.box(M.rubber, 0.9, 0.05, Math.hypot(run, hi - lo), 0, at(0.5) + 0.29, run / 2, 0.01, tilt);
    for (const t of [0.3, 0.68]) for (const s of [-1, 1]) k.rod(M.frame, 0.08, [s * 0.9, 0, run * t], [s * 0.55, at(t), run * t]);
    k.cyl(M.frame, 0.2, 0.2, 1.3, 0, hi + 0.15, run, 0, 0, Math.PI / 2);
    k.build(g);
    this.group.add(g);
  }

  private parkedLoader(x: number, z: number, yaw: number) {
    const g = loaderMesh(this.M, this.low);
    g.position.set(x, this.terrainAt(x, z), z);
    g.rotation.y = yaw;
    this.group.add(g);
    this.statics.push({ obb: { x, z, hw: 1.6, hd: 3.4, yaw }, yMin: 0, yMax: 3, kind: 'prop', pen: 2, label: '휠로더' });
  }

  private stockPile(x: number, z: number, r: number) {
    const y = this.terrainAt(x, z);
    const soil = this.shared('stock', () => surfMat(spoilSurface(), 0x9c8468, 4));
    const m = new THREE.Mesh(heapGeo(Math.round(r * 10), 48, 16), soil);
    m.scale.set(r, r * 0.7, r);
    m.position.set(x, y + r * 0.3, z);
    m.castShadow = true;
    m.receiveShadow = true;
    this.group.add(m);
    const rocks = new THREE.InstancedMesh(rockGeo(9, 1), this.rockMat, 22);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    for (let i = 0; i < rocks.count; i++) {
      const a = i * 2.4, d = r * (0.85 + ((i * 37) % 10) * 0.035), s = 0.08 + ((i * 13) % 9) * 0.028;
      p.set(x + Math.cos(a) * d, y + s * 0.3, z + Math.sin(a) * d);
      rocks.setMatrixAt(i, m4.compose(p, q.setFromEuler(e.set(i, a, 0)), sc.set(s, s * 0.7, s)));
    }
    rocks.castShadow = true;
    this.group.add(rocks);
  }

  private get rockMat() {
    return this.shared('rock', () => surfMat(rockSurface(), this.dusk ? 0xc8a890 : 0xc4bcae, 1));
  }

  // ---- dump bay -----------------------------------------------------------
  private buildBay() {
    const L = this.level;
    const b = L.bay;
    const [cx, cz] = this.bayC;
    const [ux, uz] = this.bayU;
    const [lx, lz] = this.bayL;
    const concrete = this.concreteM;
    const hazard = this.hazardM;
    const M = this.M;
    const T = 0.9;
    // side walls: precast blocks with joints and lifting eyes
    for (const sd of [-1, 1]) {
      const x = cx + lx * (b.w / 2 + T / 2) * sd;
      const z = cz + lz * (b.w / 2 + T / 2) * sd;
      const m = this.addBox(x, z, b.yaw, T / 2, b.d / 2, 1.5, concrete, 'wall', 3, '벽');
      const k = new Kit();
      k.box(hazard, T + 0.02, 0.25, b.d + 0.02, 0, 0.6, 0, 0.02);
      for (let zz = -b.d / 2 + 1.55; zz < b.d / 2 - 0.5; zz += 1.6) k.box(M.black, T + 0.012, 1.46, 0.025, 0, -0.02, zz, 0.003);
      k.box(M.black, T + 0.012, 0.02, b.d - 0.1, 0, -0.05, 0, 0.003);
      for (let zz = -b.d / 2 + 0.8; zz < b.d / 2; zz += 1.6) k.add(M.steel, new THREE.TorusGeometry(0.09, 0.022, 6, 10, Math.PI), 0, 0.74, zz, 0, Math.PI / 2, 0);
      k.build(m);
    }
    // back wall
    {
      const x = cx - ux * (b.d / 2 + T / 2);
      const z = cz - uz * (b.d / 2 + T / 2);
      const m = this.addBox(x, z, b.yaw, b.w / 2 + T, T / 2, 1.9, concrete, 'wall', 3, '뒷벽');
      const k = new Kit();
      k.box(hazard, b.w + 2 * T + 0.02, 0.3, T + 0.02, 0, 0.75, 0, 0.02);
      for (let xx = -b.w / 2 + 1; xx < b.w / 2; xx += 1.6) k.box(M.black, 0.025, 1.86, T + 0.012, xx, -0.02, 0, 0.003);
      for (const xx of [-b.w / 4, b.w / 4]) k.box(M.rubber, 0.5, 0.55, 0.08, xx, 0.05, T / 2 + 0.03, 0.03);
      k.build(m);
    }
    // floor markings
    const W = b.w;
    const D = b.d;
    const mark = canvasTexture(256, 512, (c) => {
      c.clearRect(0, 0, 256, 512);
      c.fillStyle = 'rgba(255,200,40,0.10)';
      c.fillRect(0, 0, 256, 512);
      c.strokeStyle = '#ffd23a';
      c.lineWidth = 10;
      c.strokeRect(5, 5, 246, 502);
      c.setLineDash([34, 22]);
      c.strokeStyle = '#ffffff';
      c.lineWidth = 7;
      c.beginPath();
      c.moveTo(128, 20);
      c.lineTo(128, 500);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = '#ff4b3a';
      c.fillRect(20, 20, 216, 14);
      c.fillStyle = '#ffd23a';
      c.font = 'bold 52px sans-serif';
      c.textAlign = 'center';
      c.fillText('DUMP', 128, 100);
      c.font = 'bold 44px sans-serif';
      c.fillText('▲ ▲ ▲', 128, 440);
      wear(c, 256, 512, 1100);
    });
    // texture top edge faces local -Z (back of the bay); decal forward (+Z local) = out of the bay
    this.decal(cx, cz, b.yaw, W / 2, D / 2, mark, { segs: 10 });
    // guide lane extension outward
    const lane = canvasTexture(128, 512, (c) => {
      c.clearRect(0, 0, 128, 512);
      c.strokeStyle = '#ffffffcc';
      c.lineWidth = 6;
      c.setLineDash([30, 30]);
      c.beginPath();
      c.moveTo(64, 0);
      c.lineTo(64, 512);
      c.stroke();
    });
    this.decal(cx + ux * (D / 2 + 12), cz + uz * (D / 2 + 12), b.yaw, 0.5, 12, lane, { segs: 8 });
    // mouth flags + cones
    const poleMat = this.M.white;
    const flagMat = this.shared('flag', () => new THREE.MeshStandardMaterial({ color: 0xff4b1a, roughness: 0.8, side: THREE.DoubleSide }));
    const flagGeo = new THREE.PlaneGeometry(0.75, 0.46, 6, 1);
    const fp = flagGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) fp.setZ(i, Math.sin((fp.getX(i) + 0.375) * 9) * 0.07 * (fp.getX(i) + 0.375));
    flagGeo.translate(0.4, 0, 0);
    flagGeo.computeVertexNormals();
    for (const sd of [-1, 1]) {
      const x = b.x + lx * (b.w / 2 + T / 2) * sd;
      const z = b.z + lz * (b.w / 2 + T / 2) * sd;
      const y = this.terrainAt(x, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 3.4, 8), poleMat);
      pole.position.set(x + ux * 0.3, y + 1.7, z + uz * 0.3);
      pole.castShadow = true;
      const flag = new THREE.Mesh(flagGeo, flagMat);
      flag.position.y = 1.4;
      pole.add(flag);
      this.group.add(pole);
      this.addCone(b.x + lx * (b.w / 2 - 0.45) * sd + ux * 0.9, b.z + lz * (b.w / 2 - 0.45) * sd + uz * 0.9);
    }
    this.sign(b.x + lx * (b.w / 2 + 3.2), b.z + lz * (b.w / 2 + 3.2), b.yaw, '덤프장 ◀ 후진!', '#b3260c', 3.4);
    this.hints.push({ x: b.x + ux * 14, z: b.z + uz * 14, text: '↩ 덤프 베이 — 후진(S/아래)으로 뒷문부터 진입!', r: 30 });
  }

  // ---- weighbridge --------------------------------------------------------
  private buildWeigh() {
    const L = this.level;
    if (L.weigh === undefined) return;
    const M = this.M;
    const p = this.route.atF(L.weigh);
    const yaw = Math.atan2(p.tx, p.tz);
    const plate = canvasTexture(256, 512, (c) => {
      c.fillStyle = '#69727a';
      c.fillRect(0, 0, 256, 512);
      // checker-plate lugs
      for (let y = 6; y < 512; y += 18) {
        for (let x = 6 + ((y / 18) % 2) * 9; x < 256; x += 18) {
          c.save();
          c.translate(x, y);
          c.rotate(((x + y) / 18) % 2 < 1 ? 0.7 : -0.7);
          c.fillStyle = '#8b949c';
          c.fillRect(-6, -2, 12, 4);
          c.restore();
        }
      }
      c.strokeStyle = '#2f363d';
      c.lineWidth = 5;
      for (let y = 0; y <= 512; y += 128) { c.beginPath(); c.moveTo(0, y); c.lineTo(256, y); c.stroke(); }
      c.fillStyle = '#ffd23a';
      c.fillRect(10, 0, 12, 512);
      c.fillRect(234, 0, 12, 512);
      c.fillStyle = '#fff';
      c.font = 'bold 56px sans-serif';
      c.textAlign = 'center';
      c.fillText('계량대', 128, 276);
      for (let i = 0; i < 1400; i++) {
        c.fillStyle = `rgba(105,85,60,${Math.random() * 0.5})`;
        c.fillRect(Math.random() * 256, Math.random() * 512, 2 + Math.random() * 5, 2 + Math.random() * 4);
      }
    });
    const deck = this.decal(p.x, p.z, yaw, L.roadW / 2 - 0.5, 5, plate, { lift: 0.14, color: this.dusk ? 0xd8c8b8 : 0xffffff });
    const dm = deck.material as THREE.MeshStandardMaterial;
    dm.metalness = 0.4;
    dm.roughness = 0.45;
    this.weighZone = { x: p.x, z: p.z, hw: L.roadW / 2, hd: 5, yaw };
    const off = L.roadW / 2 + 2.5;
    const x = p.x + p.tz * off;
    const z = p.z - p.tx * off;
    const cabin = this.addBox(x, z, yaw, 1.4, 2.0, 2.6, this.paintM('cabin', 0xe8e4da), 'prop', 2, '계량 사무소');
    const k = new Kit();
    k.box(M.frame, 3.05, 0.14, 4.25, 0, 1.36, 0, 0.04).box(M.frame, 2.84, 0.16, 4.04, 0, -1.24, 0, 0.02);
    for (const sx of [-1, 1]) {
      for (let zz = -1.9; zz <= 1.9; zz += 0.54) k.box(M.white, 0.03, 2.4, 0.06, sx * 1.405, 0.02, zz, 0.008);
      for (const zz of [-0.8, 0.9]) k.box(M.frame, 0.06, 0.92, 1.12, sx * 1.42, 0.25, zz, 0.01).box(M.glass, 0.02, 0.8, 1.0, sx * 1.455, 0.25, zz, 0.003).box(M.frame, 0.02, 0.8, 0.04, sx * 1.47, 0.25, zz, 0.003);
    }
    k.box(M.frame, 0.9, 1.9, 0.05, 0.3, -0.33, -2.02, 0.01).box(M.chrome, 0.05, 0.14, 0.04, 0.62, -0.35, -2.06, 0.01);
    k.box(M.white, 0.7, 0.45, 0.3, -0.7, 0.3, 2.12, 0.04);
    k.build(cabin);
    this.sign(p.x - p.tz * (L.roadW / 2 + 1.2) - p.tx * 7, p.z + p.tx * (L.roadW / 2 + 1.2) - p.tz * 7, yaw, '⚖ 계량 — 정차!', '#c2810a', 3.4);
    this.hints.push({ x: p.x - p.tx * 14, z: p.z - p.tz * 14, text: '⚖ 계량대 — 올라가서 잠깐 정차!', r: 20 });
  }

  // ---- barriers (instanced) -----------------------------------------------
  private buildBarriers() {
    const L = this.level;
    const R = this.route;
    const items: { x: number; z: number; yaw: number }[] = [];
    if (L.cliff) {
      const off = L.roadW / 2 + 0.55;
      for (let i = 0; i < R.n; i += 2) {
        const lx = R.tz[i];
        const lz = -R.tx[i];
        const d = lx * L.cliff[0] + lz * L.cliff[1];
        const yaw = Math.atan2(R.tx[i], R.tz[i]);
        const sides = Math.abs(d) < 0.3 ? [-1, 1] : [Math.sign(d)];
        for (const sd of sides) {
          const x = R.x[i] + lx * off * sd;
          const z = R.z[i] + lz * off * sd;
          // skip where the barrier would block the yard entrances
          if (this.insideRect(this.level.loadYard, x, z, 4) || this.insideRect(this.level.dumpYard, x, z, 4)) continue;
          items.push({ x, z, yaw });
        }
      }
    }
    if (L.edgeBarriers) {
      const r = L.dumpYard;
      const gapAt = [R.x[R.n - 1], R.z[R.n - 1]];
      const perim: [number, number][] = [];
      for (let t = -r.hw; t <= r.hw; t += 4) { perim.push([r.x + t, r.z - r.hd + 0.6], [r.x + t, r.z + r.hd - 0.6]); }
      for (let t = -r.hd; t <= r.hd; t += 4) { perim.push([r.x - r.hw + 0.6, r.z + t], [r.x + r.hw - 0.6, r.z + t]); }
      for (const [x, z] of perim) {
        if (Math.hypot(x - gapAt[0], z - gapAt[1]) < 9) continue;
        const dxb = x - this.bayC[0];
        const dzb = z - this.bayC[1];
        if (Math.hypot(dxb, dzb) < 11) continue;
        const horiz = Math.abs(z - r.z) > r.hd - 1;
        items.push({ x, z, yaw: horiz ? Math.PI / 2 : 0 });
      }
    }
    if (!items.length) return;
    const prof = [[-0.4, -0.475], [0.4, -0.475], [0.4, -0.3], [0.2, -0.12], [0.14, 0.475], [-0.14, 0.475], [-0.2, -0.12], [-0.4, -0.3]];
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(prof.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 3.98, bevelEnabled: false });
    geo.translate(0, 0, -1.99);
    worldUV(geo, 1);
    const im = new THREE.InstancedMesh(geo, this.concreteM, items.length);
    const rg = new THREE.BoxGeometry(0.3, 0.11, 0.3).translate(0, 0.27, 0);
    const refl = new THREE.InstancedMesh(rg, new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xd81808, emissiveIntensity: this.dusk ? 1.2 : 0.3, roughness: 0.2 }), items.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const pv = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    items.forEach((it, i) => {
      q.setFromEuler(e.set(0, it.yaw, 0));
      m4.compose(pv.set(it.x, this.terrainAt(it.x, it.z) + 0.47, it.z), q, one);
      im.setMatrixAt(i, m4);
      refl.setMatrixAt(i, m4);
      this.statics.push({ obb: { x: it.x, z: it.z, hw: 0.4, hd: 2.05, yaw: it.yaw }, yMin: 0, yMax: 0.95, kind: 'barrier', pen: 2, label: '방호벽' });
    });
    im.castShadow = true;
    im.receiveShadow = true;
    this.group.add(im, refl);
  }

  private insideRect(r: Rect, x: number, z: number, m = 0) {
    return Math.abs(x - r.x) < r.hw + m && Math.abs(z - r.z) < r.hd + m;
  }

  // ---- movers -------------------------------------------------------------
  private buildMovers() {
    const R = this.route;
    for (const d of this.level.movers) {
      let a: [number, number];
      let b: [number, number];
      if (d.space === 'route') {
        const p = R.atF(d.f ?? 0.5);
        const pt = (lat: number): [number, number] => [p.x + p.tz * lat, p.z - p.tx * lat];
        a = pt(d.p0[0]);
        b = pt(d.p1[0]);
      } else {
        const pt = (lat: number, out: number): [number, number] => [this.bayM[0] + this.bayL[0] * lat + this.bayU[0] * out, this.bayM[1] + this.bayL[1] * lat + this.bayU[1] * out];
        a = pt(d.p0[0], d.p0[1]);
        b = pt(d.p1[0], d.p1[1]);
      }
      let g: THREE.Group;
      let hw: number;
      let hd: number;
      if (d.kind === 'vehicle') {
        hw = 1.0; hd = 2.4;
        g = pickupMesh(this.M, this.low);
      } else {
        hw = 0.35; hd = 0.35;
        g = workerMesh();
      }
      this.group.add(g);
      const col: DCol = { obb: { x: a[0], z: a[1], hw, hd, yaw: 0 }, yMin: 0, yMax: d.kind === 'vehicle' ? 2.3 : 1.8, kind: d.kind === 'vehicle' ? 'vehicle' : 'worker', pen: d.kind === 'vehicle' ? 5 : 10, label: d.kind === 'vehicle' ? '현장 차량' : '작업자' };
      this.movers.push({ def: d, a, b, x: a[0], z: a[1], yaw: 0, vx: 0, vz: 0, phase: 0, timer: d.pause * 0.5, mesh: g, col, down: 0, hw, hd });
    }
  }

  // ---- decor --------------------------------------------------------------
  private buildDecor(quality: 'high' | 'low') {
    const L = this.level;
    const rnd = this.rng;
    const nRocks = quality === 'high' ? 90 : 50;
    const variants = [rockGeo(1, quality === 'high' ? 2 : 1), rockGeo(5, 1)].map((g) => new THREE.InstancedMesh(g, this.rockMat, nRocks));
    for (const v of variants) v.count = 0;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    let k = 0;
    let guard = 0;
    while (k < nRocks && guard++ < 2000) {
      const x = this.bounds.x0 + rnd() * (this.bounds.x1 - this.bounds.x0);
      const z = this.bounds.z0 + rnd() * (this.bounds.z1 - this.bounds.z0);
      const n = this.route.nearest(x, z, this.nearTmp);
      if (n.d < L.roadW / 2 + 6) continue;
      if (this.insideRect(L.loadYard, x, z, 6) || this.insideRect(L.dumpYard, x, z, 6)) continue;
      const s = 0.4 + rnd() * rnd() * 1.8;
      q.setFromEuler(e.set(rnd() * 0.5, rnd() * 6, rnd() * 0.5));
      const v = variants[k % 2];
      v.setMatrixAt(v.count++, m4.compose(p.set(x, this.terrainAt(x, z) + s * 0.25, z), q, sc.set(s, s * 0.65, s)));
      k++;
    }
    for (const v of variants) {
      v.castShadow = v.receiveShadow = true;
      this.group.add(v);
    }
    this.scatter(quality === 'high');
    this.backdrop();

    // site props near the dump yard + light poles
    const y = L.dumpYard;
    for (const [dz, color] of [[7, 0x2b6cb0], [11, 0xb04a2b]]) {
      const skin = this.shared('box' + color, () => wuv(pbr('corrugated', color, { repeat: 0.55, metalness: 0.25 })));
      const c = this.addBox(y.x - y.hw + 6, y.z + y.hd - dz, 0, 3.0, 1.3, 2.7, skin, 'prop', 2, '컨테이너');
      const t = new Kit();
      for (const yy of [-1.32, 1.32]) t.box(this.M.frame, 6.06, 0.12, 2.66, 0, yy, 0, 0.02);
      for (const x of [-2.98, 2.98]) for (const z of [-1.28, 1.28]) t.box(this.M.frame, 0.12, 2.72, 0.12, x, 0, z, 0.02);
      for (const z of [-0.75, -0.25, 0.25, 0.75]) t.cyl(this.M.steel, 0.025, 0.025, 2.4, 3.03, 0, z);
      t.box(this.M.black, 0.01, 2.5, 0.03, 3.005, 0, 0, 0.002);
      t.build(c);
    }
    const bulb = new THREE.MeshStandardMaterial({ color: 0xf4f0e4, emissive: this.dusk ? 0xffd090 : 0x444444, emissiveIntensity: this.dusk ? 3 : 0.3, roughness: 0.2 });
    const poles: [number, number][] = [[L.loadYard.x - 19, L.loadYard.z + 14], [L.loadYard.x + 19, L.loadYard.z + 14], [y.x - 18, y.z - 16], [y.x + 22, y.z - 16]];
    for (const [px, pz] of poles) {
      const g = new THREE.Group();
      g.position.set(px, this.terrainAt(px, pz), pz);
      const t = new Kit();
      t.cyl(this.M.steel, 0.09, 0.16, 9, 0, 4.5, 0).cyl(this.concreteM, 0.35, 0.4, 0.3, 0, 0.15, 0).box(this.M.frame, 1.5, 0.09, 0.09, 0, 8.95, 0);
      for (const sx of [-0.55, 0.55]) t.box(this.M.black, 0.5, 0.32, 0.4, sx, 9.1, 0, 0.08).box(bulb, 0.4, 0.22, 0.02, sx, 9.1, 0.21, 0.004).box(bulb, 0.4, 0.22, 0.02, sx, 9.1, -0.21, 0.004);
      t.build(g);
      this.group.add(g);
    }
  }

  /** loose gravel beside the road, dry weeds, and a few things standing about off the site */
  private scatter(high: boolean) {
    const L = this.level;
    const R = this.route;
    const rnd = mulberry(901 + L.loads);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const nP = high ? 1400 : 300;
    const peb = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), this.shared('pebble', () => new THREE.MeshStandardMaterial({ color: this.dusk ? 0x8a6e5c : 0x968b7b, roughness: 1, flatShading: true })), nP);
    for (let i = 0; i < nP; i++) {
      const at = R.at(rnd() * R.length);
      const lat = (rnd() < 0.5 ? -1 : 1) * (L.roadW / 2 - 0.6 + rnd() * rnd() * 5);
      const x = at.x + at.tz * lat, z = at.z - at.tx * lat;
      const s = 0.035 + rnd() * rnd() * 0.13;
      peb.setMatrixAt(i, m4.compose(p.set(x, this.terrainAt(x, z) + s * 0.4 + 0.04, z), q.setFromEuler(e.set(rnd() * 3, rnd() * 3, 0)), sc.set(s, s * 0.6, s)));
    }
    peb.receiveShadow = true;
    this.group.add(peb);

    const tuft = canvasTexture(128, 96, (c) => {
      for (let i = 0; i < 90; i++) {
        const x = 64 + (Math.random() - 0.5) * 50;
        c.strokeStyle = ['#8a8146', '#a5955a', '#6f7438', '#b7a86c'][i % 4];
        c.lineWidth = 1.5 + Math.random() * 1.5;
        c.beginPath();
        c.moveTo(x, 96);
        c.quadraticCurveTo(x + (x - 64) * 0.4, 60, x + (x - 64) * 1.3 + (Math.random() - 0.5) * 20, 10 + Math.random() * 60);
        c.stroke();
      }
    });
    const quad = new THREE.PlaneGeometry(1, 0.75).translate(0, 0.37, 0);
    const crossed = new THREE.BufferGeometry();
    const P: number[] = [], U: number[] = [], N: number[] = [];
    for (let i = 0; i < 3; i++) {
      const g = quad.clone().rotateY((i * Math.PI) / 3).toNonIndexed();
      P.push(...g.attributes.position.array);
      U.push(...g.attributes.uv.array);
      for (let k = 0; k < g.attributes.position.count; k++) N.push(0, 1, 0);
    }
    crossed.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    crossed.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    crossed.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    const nT = high ? 650 : 200;
    const weeds = new THREE.InstancedMesh(crossed, new THREE.MeshStandardMaterial({ map: tuft, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 }), nT);
    let k = 0, guard = 0;
    while (k < nT && guard++ < 5000) {
      const x = this.bounds.x0 + rnd() * (this.bounds.x1 - this.bounds.x0);
      const z = this.bounds.z0 + rnd() * (this.bounds.z1 - this.bounds.z0);
      if (this.route.nearest(x, z, this.nearTmp).d < L.roadW / 2 + 2.2) continue;
      if (this.insideRect(L.loadYard, x, z, 1) || this.insideRect(L.dumpYard, x, z, 1)) continue;
      // weeds grow in clumps
      for (let j = 0; j < 3 && k < nT; j++) {
        const cx = x + (rnd() - 0.5) * 2.4, cz = z + (rnd() - 0.5) * 2.4, s = 0.5 + rnd() * 0.8;
        weeds.setMatrixAt(k++, m4.compose(p.set(cx, this.terrainAt(cx, cz) - 0.03, cz), q.setFromEuler(e.set(0, rnd() * 6, 0)), sc.setScalar(s)));
      }
    }
    weeds.count = k;
    weeds.receiveShadow = true;
    this.group.add(weeds);

    // excavator on a spoil bank and pipe stacks, well away from where the truck can go
    const free = (x: number, z: number) => this.route.nearest(x, z, this.nearTmp).d > L.roadW / 2 + 9 && !this.insideRect(L.loadYard, x, z, 4) && !this.insideRect(L.dumpYard, x, z, 4);
    const y = L.dumpYard;
    for (const [x, z, yaw] of [[-29, 4, 1.9], [-28, 30, 2.3], [y.x + y.hw + 9, y.z + 4, -1.8], [y.x - 6, y.z + y.hd + 10, 3.0]]) {
      if (!free(x, z)) continue;
      const g = excavatorMesh(this.M);
      g.position.set(x, this.terrainAt(x, z), z);
      g.rotation.y = yaw;
      this.group.add(g);
      this.stockPile(x + Math.sin(yaw) * 8, z + Math.cos(yaw) * 8, 2.6);
    }
    const pipes = new Kit();
    const concrete = this.concreteM;
    for (const [x, z] of [[y.x - y.hw - 8, y.z - 6], [30, -12], [y.x + 10, y.z + y.hd + 8]]) {
      if (!free(x, z)) continue;
      const gy = this.terrainAt(x, z);
      for (const [dx, dy] of [[-1.3, 0.6], [0, 0.6], [1.3, 0.6], [-0.65, 1.7], [0.65, 1.7]]) {
        pipes.add(concrete, new THREE.CylinderGeometry(0.62, 0.62, 2.4, 20, 1, true), x + dx, gy + dy, z, Math.PI / 2);
        pipes.add(this.M.black, new THREE.CylinderGeometry(0.5, 0.5, 2.38, 20, 1, true).scale(-1, 1, 1), x + dx, gy + dy, z, Math.PI / 2);
        for (const end of [-1.2, 1.2]) pipes.add(concrete, new THREE.RingGeometry(0.5, 0.62, 20), x + dx, gy + dy, z + end, 0, end < 0 ? Math.PI : 0, 0);
      }
    }
    pipes.build(this.group);
  }

  /** ridge lines of the surrounding hills */
  private backdrop() {
    const cx = (this.bounds.x0 + this.bounds.x1) / 2;
    const cz = (this.bounds.z0 + this.bounds.z1) / 2;
    const R = Math.max(this.bounds.x1 - this.bounds.x0, this.bounds.z1 - this.bounds.z0) * 0.5 + 130;
    const na = 160, nr = 8;
    const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    const rock = new THREE.Color(this.dusk ? 0x8c685c : 0xaaa294);
    const green = new THREE.Color(this.dusk ? 0x68584a : 0x818c64);
    const tmp = new THREE.Color();
    const floorY = (this.level.cliff ? Math.min(...this.H) : 0) - 0.2;
    for (let j = 0; j <= nr; j++) {
      const t = j / nr;
      for (let i = 0; i <= na; i++) {
        const u = (i % na) / na;
        const a = u * Math.PI * 2;
        const n = fbm(u, t * 0.6, 11, 5, 63);
        const ridge = Math.sin(Math.PI * Math.min(1, t * 1.05));
        const h = ridge * (8 + Math.pow(fbm(u, 0.4, 7, 4, 9), 2) * 110) * (0.55 + n * 0.9);
        const r = R + t * 90 + (n - 0.5) * 26;
        pos.push(cx + Math.cos(a) * r, floorY + h, cz + Math.sin(a) * r);
        uv.push(u * 40, t * 6);
        tmp.copy(rock).lerp(green, smooth((fbm(u, t, 23, 3, 29) - 0.44) * 6)).multiplyScalar(0.8 + n * 0.55);
        col.push(tmp.r * 1.5, tmp.g * 1.5, tmp.b * 1.5);
        if (j < nr && i < na) {
          const k = j * (na + 1) + i;
          idx.push(k, k + 1, k + na + 1, k + 1, k + na + 2, k + na + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.group.add(new THREE.Mesh(g, surfMat(rockSurface(), 0xffffff, 1, { vertexColors: true, side: THREE.DoubleSide })));
  }

  /** gradient sky matching the fog at the horizon */
  sky(sunDir: THREE.Vector3): THREE.Mesh {
    return this.dusk
      ? skyDome({ top: 0x4d5f96, horizon: 0xdfa274, ground: 0x6a4a3c, sunDir, sunColor: 0xffb070 })
      : skyDome({ top: 0x3f78c4, horizon: 0xc6d5de, ground: 0x8d8577, sunDir });
  }

  // ---- gantry lamp --------------------------------------------------------
  setLamp(state: 'red' | 'amber' | 'green') {
    if (this.lamp) this.lamp.material = this.lampMats[state];
  }

  // ---- dynamic ------------------------------------------------------------
  update(dt: number, t: number) {
    for (const m of this.movers) {
      const d = m.def;
      if (m.down > 0) {
        m.down -= dt;
        m.mesh.rotation.z = Math.min(Math.PI / 2, m.mesh.rotation.z + dt * 6);
        m.vx = 0;
        m.vz = 0;
        if (m.down <= 0) m.mesh.rotation.z = 0;
        m.col.obb = { x: m.x, z: m.z, hw: 0, hd: 0, yaw: 0 };
        continue;
      }
      const target = m.phase === 1 ? m.b : m.a;
      if (m.phase === 0 || m.phase === 2) {
        m.timer -= dt;
        m.vx = 0;
        m.vz = 0;
        if (m.timer <= 0) m.phase = m.phase === 0 ? 1 : 3;
      } else {
        const tgt = m.phase === 1 ? m.b : m.a;
        const dx = tgt[0] - m.x;
        const dz = tgt[1] - m.z;
        const l = Math.hypot(dx, dz);
        if (l < 0.15) {
          m.phase = m.phase === 1 ? 2 : 0;
          m.timer = d.pause;
          m.vx = 0;
          m.vz = 0;
        } else {
          m.vx = (dx / l) * d.speed;
          m.vz = (dz / l) * d.speed;
          m.x += m.vx * dt;
          m.z += m.vz * dt;
          m.yaw = Math.atan2(dx, dz);
        }
      }
      void target;
      void t;
      m.mesh.position.set(m.x, this.terrainAt(m.x, m.z), m.z);
      m.mesh.rotation.y = m.yaw;
      m.col.obb = { x: m.x, z: m.z, hw: m.hw, hd: m.hd, yaw: m.yaw };
      m.col.vx = m.vx;
      m.col.vz = m.vz;
    }
    for (const c of this.cones) {
      if (!c.knocked) continue;
      c.t += dt;
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      c.vx *= Math.exp(-2.2 * dt);
      c.vz *= Math.exp(-2.2 * dt);
      const f = Math.min(1, c.t * 4);
      c.mesh.position.set(c.x, this.terrainAt(c.x, c.z) + 0.3 - 0.1 * f, c.z);
      c.mesh.rotation.set(0, 0, Math.PI / 2 * f);
      c.mesh.rotation.y = Math.atan2(c.vx, c.vz);
    }
    for (const g of this.gate) {
      if (g.broken && g.fall < 1) {
        g.fall = Math.min(1, g.fall + dt * 2);
        g.bar.rotation.z = g.fall * 0.5;
        g.bar.position.y -= dt * 2.2 * (1 - g.fall);
      }
    }
    if (this.pile.visible && this.pileT > 0) {
      this.pileT += dt;
      const k = Math.max(0, 1 - (this.pileT - 3) / 3);
      this.pile.scale.setScalar(Math.max(0.001, k));
      if (k <= 0) {
        this.pile.visible = false;
        this.pileT = 0;
      }
    }
  }

  dispose() {
    this.coneShape.dispose();
    const mats = new Set<THREE.Material>([...Object.values(this.std), ...Object.values(this.lampMats), ...Object.values(this.M)]);
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      const list = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const x of list) mats.add(x);
    });
    for (const x of mats) {
      const mm = x as THREE.MeshStandardMaterial;
      mm.map?.dispose();
      mm.normalMap?.dispose();
      mm.roughnessMap?.dispose();
      x.dispose();
    }
  }
}
