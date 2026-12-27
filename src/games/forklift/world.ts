import * as THREE from 'three';
import type { Collider, OBB } from './collide';
import type { LevelDef } from './levels';
import { mulberry32, range, shuffle, type Rng } from './rng';
import { tex } from './textures';
import { decalTexture, pbr, rbox, wheel, worldUV } from '../../platform/gfx';
import {
  asphaltM, bake, bx, cached, cartonM, checkerM, concreteM, crateM, cyl, darkSteelM, epoxyM, flat, glow, groundM, hazardM, label, labelM,
  meshDeckM, paint, profile, rb, rod, rubberM, sheet, steelM, uprightM, woodM, worn, wrapM,
} from './look';

export const PALLET_H = 1.15; // pallet + cargo height
export const MAP = { x0: -48, x1: 48, z0: -30, z1: 30 };

export interface Pallet {
  id: number;
  x: number; z: number; y: number; yaw: number;
  carriedBy: number; // -1 = none
  delivered: boolean;
  fragile: boolean;
  home: { x: number; z: number; y: number; yaw: number };
  mesh: THREE.Group;
}
export interface Zone {
  id: number; x: number; z: number; hw: number; hd: number; h: number;
  filled: boolean; truck: boolean; mesh: THREE.Mesh; label: string;
}
export interface Cone { x: number; z: number; y: number; vx: number; vy: number; vz: number; knocked: boolean; spin: number; mesh: THREE.Object3D }
export interface Oil { x: number; z: number; r: number }
export interface Agv {
  ax: number; az: number; bx: number; bz: number; speed: number; phase: number;
  x: number; z: number; yaw: number; vx: number; vz: number; mesh: THREE.Group; nearCd: number[];
}
export interface BarrelLane { x: number; speed: number; interval: number; offset: number; meshes: THREE.Mesh[]; pos: { z: number; active: boolean }[] }
export interface Door { x: number; zc: number; period: number; phase: number; bottom: number; mesh: THREE.Mesh }
export interface Crane { px: number; pz: number; amp: number; period: number; phase: number; x: number; z: number; vx: number; vz: number; load: THREE.Mesh; cable: THREE.Mesh }
export interface Ramp { x0: number; x1: number; z0: number; z1: number; h: number; dir: 1 | -1 }

const cableTop = new THREE.Vector3();
const cableBot = new THREE.Vector3();

/** heavy commercial wheel for the trailers (lies along X) */
function truckWheel() {
  return wheel(0.5, 0.35, 0xb9bec6, 18);
}

/** 20 ft-style shipping container section: corrugated skin, frame rails, corner castings, doors */
function container(len: number, color: number, n: number) {
  const g = new THREE.Group();
  const skin = paint(color, 1.25);
  const rail = paint(color, 1.2);
  const cast = darkSteelM();
  g.add(bx(2.24, 2.4, len - 0.1, skin, 0, 1.3, 0));
  for (const s of [-1, 1]) {
    g.add(sheet(len - 0.2, 2.34, skin, s * 1.12, 1.3, 0, (s * Math.PI) / 2, 0.32, 0.07));
    for (const y of [0.08, 2.52]) g.add(rb(0.14, 0.16, len, rail, s * 1.13, y, 0, 0.02));
    for (const z of [-1, 1]) {
      g.add(rb(0.14, 2.6, 0.14, rail, s * 1.13, 1.3, z * (len / 2 - 0.07), 0.02));
      for (const y of [0.08, 2.52]) g.add(bx(0.17, 0.17, 0.17, cast, s * 1.118, y, z * (len / 2 - 0.085)));
    }
    g.add(label(labelM('cont' + (n % 2), 512, 128, (c) => {
      c.fillStyle = 'rgba(255,255,255,0.88)';
      c.font = 'bold 54px monospace';
      c.fillText(n % 2 ? 'DJLU 420697' : 'PGND 420-69', 10, 56);
      c.font = 'bold 26px monospace';
      c.fillText('MAX GROSS 30,480 KG', 10, 92);
      c.fillText("22G1  TARE 2,230 KG", 10, 122);
    }), 1.9, 0.48, s * 1.197, 1.95, s * len * 0.16, (s * Math.PI) / 2));
    // end doors with locking rods
    const z = s * (len / 2 - 0.02);
    for (const y of [0.08, 2.52]) g.add(rb(2.4, 0.16, 0.08, rail, 0, y, z, 0.02));
    g.add(bx(0.03, 2.3, 0.03, cast, 0, 1.3, z));
    for (const x of [-0.75, -0.3, 0.3, 0.75]) {
      g.add(cyl(0.022, 2.36, steelM(), x, 1.3, z + s * 0.02, 'y', 6));
      g.add(bx(0.22, 0.04, 0.04, steelM(), x, 1.1, z + s * 0.03));
    }
  }
  for (let z = -len / 2 + 0.5; z < len / 2 - 0.3; z += 0.55) g.add(rb(2.1, 0.05, 0.3, rail, 0, 2.53, z, 0.02));
  return g;
}

export function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** shared per-type pallet geometry (merged per material), cloned for every pallet */
function palletBody(fragile: boolean): THREE.Group {
  return cached(`pallet${fragile}`, () => {
    const g = new THREE.Group();
    const nail = darkSteelM();
    // top deck slats
    for (let i = 0; i < 5; i++) g.add(rb(1.2, 0.03, 0.18, woodM(i % 2), 0, 0.135, -0.5 + i * 0.25, 0.005));
    // stringer blocks: 3 rows of blocks leaving fork pockets
    // 9 blocks -> two fork pockets on every side (4-way pallet). Pocket: 0.05..0.50 from center, 2.5..12cm high
    for (const x of [-0.55, 0, 0.55]) for (const z of [-0.55, 0, 0.55]) g.add(rb(0.1, 0.1, 0.1, woodM(2), x, 0.07, z, 0.006));
    for (const x of [-0.55, 0, 0.55]) g.add(rb(0.1, 0.02, 1.2, woodM(1), x, 0.01, 0, 0.004));
    for (const x of [-0.55, 0, 0.55]) for (let i = 0; i < 5; i++) for (const dx of [-0.025, 0.025]) g.add(cyl(0.007, 0.004, nail, x + dx, 0.151, -0.5 + i * 0.25, 'y', 6));
    // cargo
    if (fragile) {
      g.add(rb(1.08, 0.98, 1.08, crateM(true), 0, 0.65, 0, 0.012));
      for (const x of [-0.525, 0.525]) for (const z of [-0.525, 0.525]) g.add(rb(0.07, 1.0, 0.07, woodM(2), x, 0.65, z, 0.008));
      for (const y of [0.185, 1.115]) {
        for (const z of [-0.525, 0.525]) g.add(rb(1.1, 0.07, 0.07, woodM(2), 0, y, z, 0.008));
        for (const x of [-0.525, 0.525]) g.add(rb(0.07, 0.07, 1.1, woodM(2), x, y, 0, 0.008));
      }
      for (const x of [-0.3, 0.3]) g.add(bx(0.035, 0.012, 1.12, nail, x, 1.152, 0));
    } else {
      const s = 0.53;
      let n = 0;
      for (const x of [-0.27, 0.27]) for (const z of [-0.27, 0.27]) for (const y of [0.4, 0.92]) {
        const c = new THREE.Mesh(rbox(s, 0.5, s, 0.018, 1), cartonM(n));
        c.position.set(x, y, z);
        c.rotation.y = Math.sin(n++ * 7.3) * 0.03;
        c.castShadow = c.receiveShadow = true;
        g.add(c);
      }
      const wrap = new THREE.Mesh(rbox(1.12, 1.02, 1.12, 0.04, 2), wrapM());
      wrap.position.y = 0.66;
      g.add(wrap);
    }
    return bake(g);
  });
}

export function makePalletMesh(fragile: boolean, label: string): THREE.Group {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  g.add(palletBody(fragile).clone());
  // floating label sprite
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.sign(label, fragile ? '#d1131f' : '#1f6feb'), depthTest: false }));
  sp.scale.set(1.2, 0.3, 1);
  sp.position.y = 1.7;
  sp.name = 'label';
  sp.renderOrder = 10;
  g.add(sp);
  return g;
}

export class World {
  readonly group = new THREE.Group();
  statics: Collider[] = [];
  pallets: Pallet[] = [];
  zones: Zone[] = [];
  cones: Cone[] = [];
  oils: Oil[] = [];
  agvs: Agv[] = [];
  barrels: BarrelLane[] = [];
  doors: Door[] = [];
  cranes: Crane[] = [];
  ramps: Ramp[] = [];
  /** lines drawn on the minimap */
  mapRects: { x: number; z: number; hw: number; hd: number; color: string }[] = [];
  spawns: { x: number; z: number; yaw: number }[] = [];
  private rng: Rng;

  constructor(public level: LevelDef, public seed: number, public quality: 'high' | 'low') {
    this.rng = mulberry32(seed * 7919 + level.id * 104729);
    this.buildGround();
    this.buildBuildings();
    this.buildYard();
    this.buildPallets();
    this.buildZones();
    this.buildHazards();
  }

  private addStatic(x: number, z: number, hw: number, hd: number, yMax: number, kind: string, mesh?: THREE.Object3D, mapColor = '#777', yaw = 0) {
    const obb: OBB = { x, z, hw, hd, yaw };
    this.statics.push({ obb, yMin: 0, yMax, kind });
    if (mesh) this.group.add(mesh);
    if (mapColor) this.mapRects.push({ x, z, hw, hd, color: mapColor });
  }

  /** precast perimeter wall or corrugated-steel hall wall; the collider is the same plain box */
  private wall(x0: number, z0: number, x1: number, z1: number, h: number, kind: 'fence' | number, into: THREE.Group) {
    const t = 0.6;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const w = Math.max(Math.abs(x1 - x0), t);
    const d = Math.max(Math.abs(z1 - z0), t);
    const alongX = w >= d;
    const len = alongX ? w : d;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = alongX ? 0 : Math.PI / 2;
    const conc = concreteM();
    if (kind === 'fence') {
      const n = Math.max(1, Math.round(len / 4));
      for (let i = 0; i < n; i++) {
        const x = -len / 2 + (len / n) * (i + 0.5);
        g.add(rb(len / n - 0.05, h - 0.12, 0.34, conc, x, (h - 0.12) / 2, 0, 0.03));
        g.add(rb(0.34, h, t, conc, x - len / n / 2 + 0.17, h / 2, 0, 0.03));
        g.add(rb(len / n, 0.12, 0.46, conc, x, h - 0.06, 0, 0.02));
      }
    } else {
      const sheetM = paint(kind, 1.15);
      const trim = paint(0x4b525b);
      g.add(rb(len, 0.7, t, conc, 0, 0.35, 0, 0.03));
      g.add(bx(len - 0.04, h - 0.7, t - 0.14, sheetM, 0, 0.7 + (h - 0.7) / 2, 0));
      for (const s of [-1, 1]) {
        g.add(sheet(len - 0.04, h - 0.82, sheetM, 0, 0.7 + (h - 0.82) / 2, s * 0.23, s > 0 ? 0 : Math.PI, 0.32, 0.05));
        g.add(bx(len, 0.1, 0.05, trim, 0, 1.9, s * 0.285));
      }
      g.add(rb(len + 0.04, 0.14, t + 0.04, trim, 0, h - 0.06, 0, 0.03));
      const n = Math.max(1, Math.round(len / 6));
      for (let i = 0; i <= n; i++) {
        const x = THREE.MathUtils.clamp(-len / 2 + (len / n) * i, -len / 2 + 0.12, len / 2 - 0.12);
        g.add(bx(0.2, h, t + 0.02, trim, x, h / 2, 0));
      }
    }
    into.add(g);
    this.addStatic(cx, cz, w / 2, d / 2, h, 'wall', undefined, '#9aa3ad');
  }

  /** flat, world-UV'd ground rectangle */
  private slab(w: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    g.translate(x, y, z);
    const mesh = new THREE.Mesh(worldUV(g), m);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  /** transparent painted-markings / tyre-mark layer, drawn in metres with (0,0) at the rectangle centre */
  private markings(w: number, d: number, pxPerM: number, x: number, y: number, z: number, draw: (g: CanvasRenderingContext2D) => void) {
    const k = this.quality === 'high' ? pxPerM : pxPerM / 2;
    const map = decalTexture(Math.round(w * k), Math.round(d * k), (g, cw, ch) => {
      g.translate(cw / 2, ch / 2);
      g.scale(k, k);
      draw(g);
    });
    const mesh = this.slab(w, d, new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -1 }), x, y, z);
    const uv = mesh.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - x) / w + 0.5, 0.5 - (uv.getY(i) - z) / d);
  }

  private buildGround() {
    const dr = mulberry32(this.seed + 4242);
    this.slab(420, 340, groundM(), 0, -0.04, 0);
    this.slab(MAP.x1 - MAP.x0 + 4, MAP.z1 - MAP.z0 + 4, asphaltM(), 0, 0, 0);
    for (const sx of [-1, 1]) this.slab(30, 48, epoxyM(), sx * 31, 0.008, 0);

    const tyres = (g: CanvasRenderingContext2D, n: number, w: number, d: number) => {
      g.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const x = range(dr, -w / 2, w / 2), z = range(dr, -d / 2, d / 2);
        const r = range(dr, 2, 7), a0 = dr() * 6.28, a1 = a0 + range(dr, 0.5, 2.2);
        g.strokeStyle = `rgba(12,12,14,${range(dr, 0.1, 0.32)})`;
        g.lineWidth = range(dr, 0.14, 0.22);
        for (const off of [0, 1.0]) {
          g.beginPath();
          g.arc(x, z, r + off, a0, a1);
          g.stroke();
        }
      }
    };
    const stains = (g: CanvasRenderingContext2D, n: number, w: number, d: number) => {
      for (let i = 0; i < n; i++) {
        const x = range(dr, -w / 2, w / 2), z = range(dr, -d / 2, d / 2), r = range(dr, 0.2, 1.3);
        const gr = g.createRadialGradient(x, z, 0, x, z, r);
        gr.addColorStop(0, `rgba(20,16,10,${range(dr, 0.1, 0.35)})`);
        gr.addColorStop(1, 'rgba(20,16,10,0)');
        g.fillStyle = gr;
        g.fillRect(x - r, z - r, r * 2, r * 2);
      }
    };
    // hall floors: aisle lines, walkway, rack bay outlines
    for (const sx of [-1, 1]) {
      this.markings(30, 48, 26, sx * 31, 0.016, 0, (g) => {
        stains(g, 35, 30, 48);
        tyres(g, 26, 30, 48);
        g.strokeStyle = 'rgba(240,190,20,0.9)';
        g.lineWidth = 0.13;
        const racks = sx < 0 ? [-41, -33, -25] : [25];
        for (const rx of racks) for (const zc of [-12, 12]) g.strokeRect(rx - sx * 31 - 0.95, zc - 9.3, 1.9, 18.6);
        // main aisle from the doors
        g.strokeStyle = 'rgba(235,238,240,0.75)';
        for (const z of [-2.6, 2.6]) {
          g.beginPath();
          g.moveTo(-14.6, z);
          g.lineTo(14.6, z);
          g.stroke();
        }
        // zebra crossing at the doors
        g.fillStyle = 'rgba(240,190,20,0.8)';
        for (const z of [-7, 7]) for (let i = -2.6; i < 2.6; i += 0.8) g.fillRect(-sx * 14.6 - 0.7, z + i, 1.4, 0.4);
        // wear
        g.globalCompositeOperation = 'destination-out';
        for (let i = 0; i < 2600; i++) {
          g.fillStyle = `rgba(0,0,0,${range(dr, 0.2, 0.7)})`;
          g.fillRect(range(dr, -15, 15), range(dr, -24, 24), range(dr, 0.03, 0.16), 0.05);
        }
      });
    }
    // yard: lane lines, stop bars, stains, drain covers
    this.markings(32, 60, 20, 0, 0.012, 0, (g) => {
      stains(g, 45, 32, 60);
      tyres(g, 30, 32, 60);
      g.fillStyle = 'rgba(242,194,0,0.95)';
      for (const z of [-7, 7]) for (let x = -15; x < 15; x += 3) if (Math.abs(x + 0.75) >= 7) g.fillRect(x, z - 0.08, 1.5, 0.16);
      g.fillStyle = 'rgba(235,235,230,0.7)';
      for (const x of [-15.3, 15.15]) for (let z = -29; z < 29; z += 2.4) g.fillRect(x, z, 0.15, 1.4);
      for (const [x, z] of [[-8, 18], [8, -18], [12, 24], [-12, -22]]) {
        g.fillStyle = 'rgba(25,26,28,0.85)';
        g.beginPath();
        g.arc(x, z, 0.55, 0, 7);
        g.fill();
        g.strokeStyle = 'rgba(150,150,155,0.7)';
        g.lineWidth = 0.06;
        for (let i = -0.36; i <= 0.36; i += 0.18) {
          g.beginPath();
          g.moveTo(x - 0.4, z + i);
          g.lineTo(x + 0.4, z + i);
          g.stroke();
        }
      }
    });
  }

  private buildBuildings() {
    const hazard = hazardM();
    const column = paint(0x4b525b);
    // outer fence
    const fence = new THREE.Group();
    this.wall(MAP.x0, MAP.z0, MAP.x1, MAP.z0, 2, 'fence', fence);
    this.wall(MAP.x0, MAP.z1, MAP.x1, MAP.z1, 2, 'fence', fence);
    this.wall(MAP.x0, MAP.z0, MAP.x0, MAP.z1, 2, 'fence', fence);
    this.wall(MAP.x1, MAP.z0, MAP.x1, MAP.z1, 2, 'fence', fence);
    this.group.add(bake(fence));

    const night = this.level.night;
    for (const side of [-1, 1] as const) {
      const back = side * 46;
      const front = side * 16;
      const tone = side < 0 ? 0x8d9aab : 0x93a595;
      const hall = new THREE.Group();
      this.wall(back, -24, back, 24, 4, tone, hall);
      this.wall(Math.min(back, front), -24, Math.max(back, front), -24, 4, tone, hall);
      this.wall(Math.min(back, front), 24, Math.max(back, front), 24, 4, tone, hall);
      this.wall(front, -24, front, -10, 4, tone, hall);
      this.wall(front, -4, front, 4, 4, tone, hall);
      this.wall(front, 10, front, 24, 4, tone, hall);
      // door frames: steel columns with chevron guards
      for (const z of [-10, -4, 4, 10]) {
        hall.add(rb(0.62, 4.05, 0.62, column, front, 2.02, z, 0.04));
        hall.add(rb(0.7, 1.5, 0.7, hazard, front, 0.75, z, 0.05));
      }
      // wall-mounted fittings, all above head height or flush to the wall
      for (let z = -20; z <= 20; z += 8) {
        const x = back - side * 0.42;
        hall.add(rb(0.3, 0.18, 0.7, column, x, 3.55, z, 0.04));
        hall.add(bx(0.2, 0.03, 0.56, glow(night ? 0xd8e8ff : 0xfff4dc, night ? 2.4 : 0.6), x, 3.45, z));
        hall.add(rb(0.12, 0.55, 0.22, paint(0xc2141b, 0.6), back - side * 0.36, 1.25, z + 3.2, 0.05));
      }
      for (const z of [-23.6, 23.6]) {
        hall.add(cyl(0.16, 29, steelM(), side * 31, 3.45, z - Math.sign(z) * 0.06, 'x', 10));
        for (let x = 19; x < 44; x += 5) hall.add(bx(0.06, 0.42, 0.36, column, side * x, 3.45, z));
      }
      hall.add(cyl(0.05, 47, paint(0xc2141b, 0.7), back - side * 0.36, 3.05, 0, 'z', 8));
      // building sign on a steel gantry
      // slim carrier beam: the chase camera sometimes sits just behind the sign and must see over it
      hall.add(rb(0.3, 0.18, 8.2, paint(0x2c3036), front, 4.08, 0, 0.03));
      for (const y of [4.02, 5.98]) hall.add(rb(0.12, 0.09, 8.2, column, front - side * 0.24, y, 0, 0.02));
      for (const z of [-3, 3]) hall.add(bx(0.14, 2.1, 0.14, column, front - side * 0.22, 5, z));
      this.group.add(bake(hall));
      const name = side < 0 ? 'A동 출고창고' : 'B동 입고창고';
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(8, 2),
        new THREE.MeshStandardMaterial({ map: tex.sign(name, side < 0 ? '#1f5fc4' : '#23803f'), roughness: 0.4 }),
      );
      sign.material.emissiveMap = sign.material.map;
      sign.material.emissive.set(0xffffff);
      sign.material.emissiveIntensity = night ? 0.6 : 0.12;
      sign.position.set(front - side * 0.3, 5, 0);
      sign.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      this.group.add(sign);
    }

    // racks: A at x = -41,-33,-25 ; B at x = 25
    const frame = uprightM();
    const beamM = paint(0xf07c00, 0.9);
    const galv = steelM();
    const dr = mulberry32(this.seed + 99);
    const rackLines = [-41, -33, -25, 25];
    for (const rx of rackLines) {
      for (const zc of [-12, 12]) {
        const g = new THREE.Group();
        // uprights with base plates and frame bracing
        for (let z = -9; z <= 9; z += 3) {
          for (const dx of [-0.6, 0.6]) {
            g.add(bx(0.1, 3.4, 0.12, frame, dx, 1.7, z));
            g.add(bx(0.18, 0.02, 0.18, galv, dx, 0.01, z));
          }
          for (let k = 0; k < 3; k++) {
            g.add(rod([-0.57, 0.3 + k, z], [0.57, 1.1 + k, z], 0.018, frame, 5));
            g.add(rod([-0.57, 0.3 + k, z], [0.57, 0.3 + k, z], 0.018, frame, 5));
          }
        }
        // beams + end connectors + wire decks
        for (const y of [0.15, 1.35, 2.55]) {
          for (const dx of [-0.6, 0.6]) {
            g.add(rb(0.07, 0.15, 18, beamM, dx, y, 0, 0.012));
            for (let z = -9; z <= 9; z += 3) g.add(bx(0.11, 0.22, 0.17, beamM, dx, y, THREE.MathUtils.clamp(z, -8.93, 8.93)));
          }
          if (y > 1) {
            const deck = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 17.9), meshDeckM());
            const uv = deck.geometry.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 16);
            deck.rotation.x = -Math.PI / 2;
            deck.position.y = y + 0.078;
            deck.receiveShadow = true;
            g.add(deck);
          }
        }
        // shelf goods: cartons on skids, some wrapped, some crated
        for (const y of [1.45, 2.65]) for (let z = -8; z <= 8; z += 2) {
          if (this.rng() < 0.25) continue;
          const h = 0.8 + this.rng() * 0.3;
          const floor = y - 0.02;
          for (const sz of [-0.55, 0, 0.55]) g.add(bx(1.0, 0.07, 0.12, woodM(2), 0, floor + 0.035, z + sz));
          g.add(bx(1.02, 0.025, 1.3, woodM(1), 0, floor + 0.082, z));
          const base = floor + 0.095;
          const kind = dr();
          const carton = (w: number, ch: number, d: number, x: number, cy: number, cz: number) => {
            const c = new THREE.Mesh(rbox(w, ch, d, 0.02, 1), cartonM(Math.floor(dr() * 3)));
            c.position.set(x, cy, cz);
            c.rotation.y = range(dr, -0.03, 0.03);
            c.castShadow = c.receiveShadow = true;
            g.add(c);
          };
          if (kind < 0.35) for (const oz of [-0.34, 0.34]) for (const oy of [0, 1]) carton(0.94, h / 2 - 0.01, 0.64, 0, base + h / 4 + (oy * h) / 2, z + oz);
          else if (kind < 0.55) for (const oz of [-0.43, 0, 0.43]) carton(0.96, h * range(dr, 0.75, 1), 0.41, 0, base + h * 0.42, z + oz);
          else if (kind < 0.85) carton(0.96, h, 1.3, 0, base + h / 2, z);
          else g.add(rb(0.92, h * 0.85, 1.22, crateM(false), 0, base + h * 0.425, z, 0.015));
        }
        // end-of-aisle column protectors and load sign
        for (const ez of [-9, 9]) {
          for (const dx of [-0.6, 0.6]) g.add(rb(0.18, 0.55, 0.18, paint(0xf2c200), dx, 0.28, ez, 0.03));
          g.add(label(labelM('load', 128, 96, (c) => {
            c.fillStyle = '#f4f4ee';
            c.fillRect(0, 0, 128, 96);
            c.fillStyle = '#c2141b';
            c.fillRect(0, 0, 128, 26);
            c.fillStyle = '#fff';
            c.font = 'bold 20px sans-serif';
            c.textAlign = 'center';
            c.fillText('최대 적재하중', 64, 20);
            c.fillStyle = '#111';
            c.font = 'bold 38px sans-serif';
            c.fillText('1,000kg', 64, 70);
          }), 0.6, 0.45, 0, 2.0, ez * 1.012, ez > 0 ? 0 : Math.PI));
        }
        g.position.set(rx, 0, zc);
        bake(g);
        this.addStatic(rx, zc, 0.7, 9, 3.4, 'rack', g, '#2f6fd6');
      }
    }

    // trucks inside B (decor + optional raised delivery targets)
    for (const tz of [-14, 0, 14]) this.buildTruck(tz);
    this.buildSurroundings();
  }

  /** scenery beyond the perimeter wall: neighbouring sheds, silos, trees, light masts */
  private buildSurroundings() {
    const dr = mulberry32(this.seed + 7);
    const g = new THREE.Group();
    const tones = [0x8fa0ae, 0xa8a395, 0x97a89a, 0xb08a74, 0xb9bec6];
    const roof = paint(0x5c6470, 1.2);
    const shed = (x: number, z: number, w: number, d: number, h: number, c: number) => {
      const m = paint(c, 1.2);
      g.add(bx(w - 0.1, h, d - 0.1, m, x, h / 2, z));
      g.add(sheet(w, h, m, x, h / 2, z + d / 2, 0, 0.9, 0.12), sheet(w, h, m, x, h / 2, z - d / 2, Math.PI, 0.9, 0.12));
      g.add(sheet(d, h, m, x + w / 2, h / 2, z, Math.PI / 2, 0.9, 0.12), sheet(d, h, m, x - w / 2, h / 2, z, -Math.PI / 2, 0.9, 0.12));
      g.add(profile([[z - d / 2 - 0.5, h], [z + d / 2 + 0.5, h], [z, h + d * 0.16]], x - w / 2 - 0.3, x + w / 2 + 0.3, roof, 0));
      for (let wx = -w / 2 + 2; wx < w / 2 - 1; wx += 3.4) {
        for (const s of [-1, 1]) g.add(bx(1.6, 0.8, 0.1, this.level.night && dr() < 0.3 ? glow(0xffd890, 1) : flat(0x25323f, 0.15, 0.7), x + wx, h * 0.68, z + s * (d / 2 + 0.14)));
      }
    };
    for (let x = -66; x <= 66; x += 26) for (const s of [-1, 1]) shed(x + range(dr, -4, 4), s * range(dr, 46, 56), range(dr, 14, 21), range(dr, 10, 16), range(dr, 5, 9), tones[Math.floor(dr() * tones.length)]);
    for (const s of [-1, 1]) for (let z = -26; z <= 26; z += 26) shed(s * range(dr, 66, 74), z, 13, 17, range(dr, 6, 10), tones[Math.floor(dr() * tones.length)]);
    for (const [x, z] of [[-60, -34], [-56, -36], [62, 36]]) {
      g.add(cyl(2, 13, paint(0xc9ced6, 0.8), x, 6.5, z, 'y', 18));
      g.add(cyl(0.2, 1.6, paint(0xc9ced6, 0.8), x, 13.7, z, 'y', 18, 2));
    }
    const leaf = [cached('leafA', () => pbr('grass', 0xa9c48c, { repeat: 0.5 })), cached('leafB', () => pbr('grass', 0x86a878, { repeat: 0.5 }))];
    const crown = worldUV(new THREE.IcosahedronGeometry(1, 1));
    const count = this.quality === 'high' ? 70 : 28;
    for (let i = 0; i < count; i++) {
      const s = dr() < 0.5 ? -1 : 1;
      const [x, z] = i % 2 ? [range(dr, -52, 52), s * range(dr, 33, 39)] : [s * range(dr, 52, 59), range(dr, -34, 34)];
      const k = range(dr, 1, 2);
      g.add(cyl(0.12 * k, 1.8 * k, woodM(2), x, 0.9 * k, z, 'y', 7));
      for (let j = 0; j < 3; j++) {
        const c = new THREE.Mesh(crown, leaf[i % 2]);
        c.position.set(x + range(dr, -0.5, 0.5) * k, (2.1 + j * 0.45) * k, z + range(dr, -0.5, 0.5) * k);
        c.scale.setScalar(range(dr, 0.6, 1.05) * k);
        c.rotation.set(dr() * 3, dr() * 3, 0);
        g.add(c);
      }
    }
    for (const x of [-32, 0, 32]) for (const s of [-1, 1]) {
      g.add(cyl(0.12, 9, steelM(), x, 4.5, s * 31.6, 'y', 8, 0.18));
      g.add(rb(0.6, 0.25, 1.4, paint(0x2c3036), x, 9, s * 31, 0.06));
      g.add(bx(0.45, 0.04, 0.5, glow(0xfff2d0, this.level.night ? 3 : 0.2), x, 8.86, s * 30.5));
    }
    g.traverse((o) => (o.castShadow = false));
    this.group.add(bake(g));
  }

  private buildTruck(tz: number) {
    const bedH = 1.2;
    const x0 = 36;
    const x1 = 44;
    const cx = (x0 + x1) / 2;
    const g = new THREE.Group();
    const body = paint(0xd9dde3, 0.8);
    const alu = steelM();
    const chassis = paint(0x2a2d31, 1.2);
    const black = flat(0x131416, 0.8);
    g.add(rb(8, 0.25, 2.6, chassis, cx, bedH - 0.125, tz, 0.03));
    g.add(bx(8, 0.06, 2.4, woodM(2), cx, bedH + 0.03, tz));
    for (const s of [-1, 1]) {
      // side walls: aluminium ribbed outside, ply lining and rails inside
      g.add(bx(8, 2.6, 0.06, body, cx, bedH + 1.3, tz + s * 1.3));
      g.add(sheet(7.9, 2.4, body, cx, bedH + 1.3, tz + s * 1.33, s > 0 ? 0 : Math.PI, 0.3, 0.025));
      for (const y of [0.5, 1.4]) g.add(bx(7.9, 0.1, 0.02, alu, cx, bedH + y, tz + s * 1.26));
      g.add(rb(0.12, 2.7, 0.14, alu, x0 + 0.06, bedH + 1.33, tz + s * 1.3, 0.02));
      g.add(rb(8, 0.14, 0.14, alu, cx, bedH - 0.02, tz + s * 1.31, 0.02));
      g.add(rb(8, 0.12, 0.14, alu, cx, bedH + 2.6, tz + s * 1.31, 0.02));
      for (let x = x0 + 0.5; x < x1; x += 1.4) g.add(bx(0.16, 0.06, 0.02, glow(0xff9500, 0.7), x, bedH - 0.02, tz + s * 1.385));
      g.add(label(labelM('haul', 512, 128, (c) => {
        c.fillStyle = '#c2261c';
        c.font = 'italic bold 80px sans-serif';
        c.textAlign = 'center';
        c.fillText('대지로지스', 256, 82);
        c.fillStyle = '#1c3f7a';
        c.fillRect(20, 100, 472, 14);
      }), 4, 1, cx, bedH + 1.5, tz + s * 1.362, s > 0 ? 0 : Math.PI));
      // rear lamps and mud flaps
      g.add(rb(0.06, 0.14, 0.34, black, x0 - 0.02, 0.86, tz + s * 1.05, 0.015));
      g.add(bx(0.02, 0.09, 0.14, glow(0xd4101c, 0.9), x0 - 0.06, 0.86, tz + s * 1.13));
      g.add(bx(0.02, 0.09, 0.1, glow(0xff9500, 0.7), x0 - 0.06, 0.86, tz + s * 0.99));
      g.add(bx(0.04, 0.6, 0.45, black, 39.75, 0.55, tz + s * 1.12));
      // fuel tank and side guard
      g.add(cyl(0.3, 1.2, alu, 41.2, 0.72, tz + s * 0.95, 'x', 16));
      for (const y of [0.45, 0.72]) g.add(bx(2.0, 0.07, 0.04, alu, 41.0, y, tz + s * 1.29));
    }
    g.add(bx(0.12, 2.6, 2.6, body, x1, bedH + 1.3, tz));
    g.add(rb(8, 0.12, 2.72, body, cx, bedH + 2.66, tz, 0.04));
    // rear bumper hazard
    g.add(rb(0.15, 0.2, 2.6, hazardM(), x0 - 0.05, 0.55, tz, 0.02));
    for (const s of [-0.7, 0.7]) g.add(bx(0.1, 0.5, 0.12, chassis, x0 + 0.05, 0.78, tz + s));
    // cab
    const red = paint(0xc0392b, 0.6);
    g.add(profile([[-1.3, 0.55], [1.3, 0.55], [1.3, 3.0], [-1.3, 3.0]], 44.1, 45.15, red, 0.08).translateZ(tz));
    const nose = new THREE.Shape([[45.1, 0.55], [45.95, 0.55], [45.95, 1.75], [45.62, 2.9], [45.1, 3.0]].map(([x, y]) => new THREE.Vector2(x, y)));
    const noseGeo = new THREE.ExtrudeGeometry(nose, { depth: 2.48, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelOffset: -0.06, bevelSegments: 2 });
    noseGeo.translate(0, 0, tz - 1.24);
    g.add(new THREE.Mesh(worldUV(noseGeo), red));
    const glass = flat(0x1b2a36, 0.06, 0.85);
    const wind = bx(0.04, 1.06, 2.2, glass, 45.79, 2.32, tz);
    wind.rotation.z = Math.atan2(0.33, 1.15);
    g.add(wind);
    for (const s of [-1, 1]) {
      g.add(bx(0.85, 0.85, 0.03, glass, 44.7, 2.35, tz + s * 1.31));
      g.add(bx(0.02, 1.9, 0.02, black, 45.2, 1.75, tz + s * 1.315));
      g.add(bx(0.18, 0.05, 0.03, black, 44.4, 1.7, tz + s * 1.32));
      g.add(rod([45.6, 2.5, tz + s * 1.28], [45.85, 2.5, tz + s * 1.52], 0.025, black));
      g.add(rb(0.08, 0.45, 0.18, black, 45.87, 2.35, tz + s * 1.54, 0.03));
      g.add(bx(0.04, 0.16, 0.34, glow(0xfff2cc, this.level.night ? 1.6 : 0.3), 45.96, 1.0, tz + s * 0.9));
    }
    for (let i = 0; i < 5; i++) g.add(bx(0.03, 0.06, 1.2, black, 45.955, 0.95 + i * 0.13, tz));
    g.add(rb(0.22, 0.32, 2.62, chassis, 45.9, 0.55, tz, 0.08));
    g.add(rb(0.5, 0.18, 2.3, red, 44.6, 3.1, tz, 0.08));
    g.add(cyl(0.09, 2.6, alu, 44.0, 2.2, tz + 1.1, 'y', 12));
    // wheels
    const tyre = cached('truckWheel', () => bake(truckWheel()));
    for (const wx of [37.5, 39, 45.1]) for (const s of [-1, 1]) {
      const w = tyre.clone();
      w.rotation.y = Math.PI / 2;
      w.position.set(wx, 0.5, tz + s * 1.15);
      g.add(w);
    }
    this.group.add(bake(g));
    // colliders: bed (low) + walls + cab
    this.statics.push({ obb: { x: cx, z: tz, hw: 4, hd: 1.2, yaw: 0 }, yMin: 0, yMax: bedH, kind: 'truckbed' });
    for (const s of [-1, 1]) this.statics.push({ obb: { x: cx, z: tz + s * 1.3, hw: 4, hd: 0.08, yaw: 0 }, yMin: 0, yMax: 4, kind: 'wall' });
    this.statics.push({ obb: { x: x1 + 1, z: tz, hw: 1, hd: 1.35, yaw: 0 }, yMin: 0, yMax: 4, kind: 'wall' });
    this.mapRects.push({ x: cx + 1, z: tz, hw: 5, hd: 1.4, color: '#c0392b' });
  }

  private buildYard() {
    // container barrier in the middle with a jumpable low section
    const colors = [0xa93226, 0x1d5fc0, 0x23844a, 0xc96a18, 0x7a3a94, 0x128a74];
    for (const [z0, z1] of [[-24, -2], [2, 24]]) {
      const len = z1 - z0;
      const n = Math.round(len / 6);
      const g = new THREE.Group();
      for (let i = 0; i < n; i++) {
        const segLen = len / n;
        const zc = z0 + segLen * (i + 0.5);
        const c = colors[Math.floor(this.rng() * colors.length)];
        g.add(container(segLen - 0.1, c, i).translateY(0).translateZ(zc));
        if (this.rng() < 0.4) {
          const top = container(segLen - 0.1, c, i + 3);
          top.position.set(0, 2.6, zc);
          g.add(top);
        }
      }
      bake(g);
      this.addStatic(0, (z0 + z1) / 2, 1.2, len / 2, 6, 'container', g, '#b35c00');
    }
    // low crate barrier (jump over it!)
    const crateG = new THREE.Group();
    for (const z of [-1.5, -0.5, 0.5, 1.5]) for (const x of [-0.6, 0.6]) {
      crateG.add(rb(1.04, 0.8, 0.89, crateM(false), x, 0.425, z, 0.012));
      for (const dx of [-0.515, 0.515]) for (const dz of [-0.44, 0.44]) crateG.add(rb(0.07, 0.85, 0.07, woodM(1), x + dx, 0.425, z + dz, 0.008));
      for (const y of [0.04, 0.81]) {
        for (const dz of [-0.44, 0.44]) crateG.add(rb(1.1, 0.07, 0.07, woodM(1), x, y, z + dz, 0.008));
        for (const dx of [-0.515, 0.515]) crateG.add(rb(0.07, 0.07, 0.95, woodM(1), x + dx, y, z, 0.008));
      }
    }
    bake(crateG);
    this.addStatic(0, 0, 1.2, 2, 0.85, 'crates', crateG, '#a0763f');
    // ramps
    const ramps = new THREE.Group();
    const frame = paint(0x44484f);
    for (const dir of [1, -1] as const) {
      const x0 = dir === 1 ? -6.2 : 2.2;
      const x1 = dir === 1 ? -2.2 : 6.2;
      const h = 1.2;
      this.ramps.push({ x0, x1, z0: -2, z1: 2, h, dir });
      const len = Math.hypot(x1 - x0, h);
      const ang = Math.atan2(h, x1 - x0);
      const top = new THREE.Group();
      top.position.set((x0 + x1) / 2, h / 2, 0);
      top.rotation.z = dir === 1 ? ang : -ang;
      top.add(bx(len, 0.1, 3.6, checkerM(), 0, 0, 0));
      for (const z of [-1.9, 1.9]) top.add(bx(len, 0.11, 0.2, hazardM(), 0, 0.001, z));
      for (let k = -len / 2 + 0.5; k < len / 2; k += 0.6) top.add(bx(0.05, 0.02, 3.55, frame, k, 0.05, 0));
      ramps.add(top);
      // supports
      const hi = dir === 1 ? x1 - 0.1 : x0 + 0.1;
      ramps.add(bx(0.14, h - 0.06, 3.9, frame, hi, h / 2 - 0.03, 0));
      for (const z of [-1.9, 1.9]) {
        const mid = (x0 + x1) / 2;
        ramps.add(rod([x0, 0.04, z], [x1, 0.04, z], 0.05, frame));
        ramps.add(rod([mid, 0, z], [mid, h / 2 - 0.05, z], 0.05, frame));
        ramps.add(rod([mid, 0.05, z], [hi, h - 0.12, z], 0.035, frame));
      }
      this.mapRects.push({ x: (x0 + x1) / 2, z: 0, hw: 2, hd: 2, color: '#f2c200' });
    }
    this.group.add(bake(ramps));
    // jump sign
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.sign('🔥 JUMP 🔥', '#d1131f') }));
    sign.scale.set(4, 1, 1);
    sign.position.set(0, 4.2, 0);
    this.group.add(sign);
  }

  private buildPallets() {
    const slots: { x: number; z: number }[] = [];
    for (const rx of [-41, -33, -25]) {
      for (const seg of [-1, 1]) for (let i = 0; i < 9; i++) {
        slots.push({ x: rx + 0.7 + 0.1 + 0.6, z: seg * (4 + i * 2) });
      }
    }
    const chosen = shuffle(this.rng, slots).slice(0, this.level.pallets + (this.level.pallets % 2 === 0 ? 1 : 0));
    // use exactly level.pallets (an extra spare slot keeps randomness stable)
    for (let i = 0; i < this.level.pallets; i++) {
      const s = chosen[i];
      const fragile = i < this.level.fragile;
      const yaw = Math.PI / 2 + (this.rng() - 0.5) * 0.12;
      const label = fragile ? `🥃 ${i + 1}` : `📦 ${i + 1}`;
      const mesh = makePalletMesh(fragile, label);
      const p: Pallet = {
        id: i, x: s.x, z: s.z, y: 0, yaw, carriedBy: -1, delivered: false, fragile,
        home: { x: s.x, z: s.z, y: 0, yaw }, mesh,
      };
      mesh.position.set(p.x, 0, p.z);
      mesh.rotation.y = yaw;
      this.group.add(mesh);
      this.pallets.push(p);
    }
    this.spawns = [
      { x: -20, z: -6, yaw: Math.PI / 2 },
      { x: -20, z: 6, yaw: Math.PI / 2 },
    ];
  }

  private buildZones() {
    const n = this.level.pallets;
    const truckCount = Math.min(this.level.trucks, n);
    const truckZ = shuffle(this.rng, [-14, 0, 14]).slice(0, truckCount);
    const ground: { x: number; z: number }[] = [];
    for (const z of [-20, -16, -12, -8, -4.5, 4.5, 8, 12, 16, 20]) ground.push({ x: 28.6, z });
    for (const z of [-20, -16, 16, 20]) ground.push({ x: 21.5, z });
    const gsel = shuffle(this.rng, ground).slice(0, n - truckCount);
    let id = 0;
    const mk = (x: number, z: number, h: number, truck: boolean) => {
      const label = String.fromCharCode(65 + id);
      const color = truck ? '#ff4fd8' : '#2ee66b';
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.MeshBasicMaterial({ map: tex.zone(label, color), transparent: true, depthWrite: false, toneMapped: false }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = Math.PI / 2;
      mesh.position.set(x, h + 0.04, z);
      this.group.add(mesh);
      this.zones.push({ id: id++, x, z, hw: 1, hd: 1, h, filled: false, truck, mesh, label });
    };
    for (const tz of truckZ) mk(37.1, tz, 1.2, true);
    for (const g of gsel) mk(g.x, g.z, 0, false);
  }

  private buildHazards() {
    const L = this.level;
    const r = this.rng;
    // cones
    const coneGeo = new THREE.LatheGeometry([[0.25, 0], [0.235, 0.03], [0.05, 0.66], [0.042, 0.69], [0.028, 0.7], [0, 0.7]].map(([x, y]) => new THREE.Vector2(x, y)), 18);
    const coneMat = cached('cone', () => {
      const map = decalTexture(16, 128, (c) => {
        // v runs along the profile points: row 0 = tip
        c.fillStyle = '#ff5a08';
        c.fillRect(0, 0, 16, 128);
        c.fillStyle = '#eef0f2';
        c.fillRect(0, 62, 16, 17);
        c.fillRect(0, 88, 16, 9);
      });
      return new THREE.MeshStandardMaterial({ map, roughness: 0.45 });
    });
    const baseGeo = rbox(0.5, 0.05, 0.5, 0.02, 1);
    for (let i = 0; i < L.cones; i++) {
      let x = 0;
      let z = 0;
      for (let k = 0; k < 30; k++) {
        const inYard = r() < 0.75;
        x = inYard ? range(r, -14.5, 14.5) : range(r, -22.5, -17) * (r() < 0.5 ? 1 : -1);
        z = inYard ? range(r, -28, 28) : range(r, -22, 22);
        if (Math.abs(x) < 2.2 || (Math.abs(x) < 7 && Math.abs(z) < 3)) continue;
        break;
      }
      const g = new THREE.Group();
      const c = new THREE.Mesh(coneGeo, coneMat);
      c.position.y = 0.02;
      c.castShadow = true;
      const base = new THREE.Mesh(baseGeo, flat(0x1c1c1e, 0.8));
      base.position.y = 0.025;
      base.receiveShadow = true;
      g.add(c, base);
      g.position.set(x, 0, z);
      this.group.add(g);
      this.cones.push({ x, z, y: 0, vx: 0, vy: 0, vz: 0, knocked: false, spin: 0, mesh: g });
    }
    // oil
    const oilMat = cached('oil', () => {
      // irregular puddle with a thin rainbow film towards the edge
      const map = decalTexture(256, 256, (c) => {
        const blob = (r: number, fill: string | CanvasGradient) => {
          c.fillStyle = fill;
          c.beginPath();
          for (let i = 0; i <= 60; i++) {
            const a = (i / 60) * Math.PI * 2;
            const k = r * (1 + 0.07 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7) + 0.03 * Math.sin(a * 13));
            c.lineTo(128 + Math.cos(a) * k, 128 + Math.sin(a) * k);
          }
          c.fill();
        };
        const film = c.createRadialGradient(128, 128, 60, 128, 128, 126);
        ['rgba(10,9,14,0.95)', 'rgba(60,30,100,0.9)', 'rgba(20,110,120,0.85)', 'rgba(150,130,30,0.75)', 'rgba(20,16,10,0.6)'].forEach((col, i) => film.addColorStop(i / 4, col));
        blob(112, film);
        blob(72, 'rgba(6,6,10,0.85)');
      });
      return new THREE.MeshStandardMaterial({ map, roughness: 0.04, metalness: 0.55, transparent: true, depthWrite: false, envMapIntensity: 2.2 });
    });
    for (let i = 0; i < L.oil; i++) {
      const inYard = r() < 0.6;
      const x = inYard ? range(r, -13, 13) : (r() < 0.5 ? range(r, -23, -18) : range(r, 18, 23));
      const z = range(r, -22, 22);
      if (Math.abs(x) < 3) { i--; continue; }
      const rad = range(r, 1.4, 2.4);
      const m = new THREE.Mesh(new THREE.CircleGeometry(rad, 24), oilMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.025, z);
      m.scale.set(1, range(r, 0.6, 1), 1);
      this.group.add(m);
      this.oils.push({ x, z, r: rad * 0.9 });
    }
    // AGVs
    const paths: [number, number, number, number][] = [
      [-9, -26, -9, 26], [9, 26, 9, -26], [-44, 0, -18, 0], [18, 0, 33, 0],
      [-19.5, -22, -19.5, 22], [19.5, 22, 19.5, -22], [33, -22, 33, 22], [-12, -26, -12, 26],
    ];
    for (let i = 0; i < L.agvs; i++) {
      const [ax, az, bx, bz] = paths[i % paths.length];
      const mesh = this.makeAgvMesh();
      this.group.add(mesh);
      this.agvs.push({
        ax, az, bx, bz, speed: L.agvSpeed * range(r, 0.85, 1.15), phase: r() * 100,
        x: ax, z: az, yaw: 0, vx: 0, vz: 0, mesh, nearCd: [0, 0],
      });
    }
    // barrels
    const lanes = [-12.5, 12.5, 5.5];
    // steel drum: rolled rims and two rolling hoops
    const drum = [[0, -0.47], [0.41, -0.47], [0.43, -0.5], [0.45, -0.48], [0.43, -0.45], [0.43, -0.19], [0.45, -0.17], [0.45, -0.15], [0.43, -0.13], [0.43, 0.13], [0.45, 0.15], [0.45, 0.17], [0.43, 0.19], [0.43, 0.45], [0.45, 0.48], [0.43, 0.5], [0.41, 0.47], [0, 0.47]];
    const barrelGeo = worldUV(new THREE.LatheGeometry(drum.map(([x, y]) => new THREE.Vector2(x, y)), 20));
    const barrelMats = [worn(0x2a72d8), worn(0xc0392b), worn(0x2f9a50)];
    for (let i = 0; i < L.barrelLanes; i++) {
      const lane: BarrelLane = { x: lanes[i], speed: range(r, 5, 7), interval: range(r, 3.5, 5), offset: r() * 5, meshes: [], pos: [] };
      const maxN = Math.ceil(60 / lane.speed / lane.interval) + 1;
      for (let k = 0; k < maxN; k++) {
        const m = new THREE.Mesh(barrelGeo, barrelMats[(i + k) % 3]);
        m.rotation.z = Math.PI / 2;
        m.rotation.order = 'ZXY';
        m.castShadow = true;
        m.visible = false;
        this.group.add(m);
        lane.meshes.push(m);
        lane.pos.push({ z: 0, active: false });
      }
      this.barrels.push(lane);
      // spawn chute decoration
      const chute = new THREE.Group();
      chute.add(rb(1.6, 0.25, 1.2, hazardM(), lane.x, 1.28, 29.2, 0.04));
      for (const s of [-0.7, 0.7]) chute.add(rb(0.2, 1.4, 1.2, paint(0x44484f), lane.x + s, 0.7, 29.2, 0.03));
      chute.add(bx(1.2, 1.2, 0.08, flat(0x0c0d0f, 0.9), lane.x, 0.6, 29.7));
      for (let i = 0; i < 3; i++) chute.add(cyl(0.06, 1.2, steelM(), lane.x, 0.08, 28.8 + i * 0.35, 'x', 10));
      this.group.add(bake(chute));
    }
    // shutter doors
    if (L.doors) {
      // one shared slatted curtain, in the door's local space
      const curtain = new THREE.Group();
      const slat = steelM();
      for (let i = 0; i < 19; i++) curtain.add(rb(0.12, 0.196, 5.9, slat, 0, -1.8 + i * 0.2, 0, 0.045));
      curtain.add(rb(0.18, 0.2, 5.96, hazardM(), 0, -1.8, 0, 0.02));
      bake(curtain);
      const frames = new THREE.Group();
      for (const fx of [-16, 16]) for (const zc of [-7, 7]) {
        const m = new THREE.Group() as unknown as THREE.Mesh;
        m.add(curtain.clone());
        m.position.set(fx, 1.9, zc);
        this.group.add(m);
        this.doors.push({ x: fx, zc, period: L.doorPeriod * range(r, 0.9, 1.1), phase: r() * 10, bottom: 4, mesh: m });
        for (const s of [-1, 1]) frames.add(bx(0.2, 3.9, 0.1, paint(0x2c3036), fx, 5.95, zc + s * 3.02));
        frames.add(rb(0.5, 0.45, 6.3, paint(0x2c3036), fx, 8.1, zc, 0.12));
      }
      this.group.add(bake(frames));
    }
    // cranes
    const pivots: [number, number][] = shuffle(r, [[-11, 7], [11, -7], [-11, -7], [11, 7]]);
    const yellow = paint(0xf2c200);
    const dark = paint(0x2c3036);
    const cableGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 6);
    for (let i = 0; i < L.cranes; i++) {
      const [px, pz] = pivots[i];
      // concrete counterweight block slung in a chevron-marked steel cradle
      const load = rb(1.4, 1.2, 1.4, concreteM(), px, 1.2, pz, 0.08);
      load.add(rb(1.45, 0.2, 1.45, hazardM(), 0, 0.42, 0, 0.02));
      load.add(rb(1.45, 0.1, 1.45, dark, 0, -0.5, 0, 0.02));
      for (const s of [-0.5, 0.5]) load.add(rod([s, 0.6, 0], [0, 0.95, 0], 0.025, dark), cyl(0.09, 0.05, dark, s, 0.63, 0, 'z'));
      load.add(cyl(0.1, 0.12, yellow, 0, 0.98, 0, 'z'));
      this.group.add(load);
      const cable = new THREE.Mesh(cableGeo, darkSteelM());
      this.group.add(cable);
      // gantry
      const g = new THREE.Group();
      for (const s of [-6, 6]) {
        g.add(rb(0.4, 9, 0.4, yellow, px, 4.5, pz + s, 0.03));
        g.add(rb(0.46, 1.2, 0.46, hazardM(), px, 0.6, pz + s, 0.03));
        g.add(bx(0.7, 0.05, 0.7, dark, px, 0.025, pz + s));
        g.add(rod([px, 7.2, pz + s], [px, 8.8, pz + s - Math.sign(s) * 1.6], 0.09, yellow));
      }
      g.add(rb(0.5, 0.5, 12.4, yellow, px, 9, pz, 0.03));
      g.add(rb(0.62, 0.09, 12.4, yellow, px, 9.28, pz, 0.015), rb(0.62, 0.09, 12.4, yellow, px, 8.72, pz, 0.015));
      g.add(rb(0.75, 0.4, 0.9, dark, px, 8.55, pz, 0.08));
      g.add(cyl(0.22, 0.6, steelM(), px, 8.45, pz, 'x', 14));
      this.group.add(bake(g));
      this.cranes.push({ px, pz, amp: 4.2, period: range(r, 3.5, 4.5), phase: r() * 10, x: px, z: pz, vx: 0, vz: 0, load, cable });
      this.statics.push({ obb: { x: px, z: pz - 6, hw: 0.2, hd: 0.2, yaw: 0 }, yMin: 0, yMax: 9, kind: 'wall' });
      this.statics.push({ obb: { x: px, z: pz + 6, hw: 0.2, hd: 0.2, yaw: 0 }, yMin: 0, yMax: 9, kind: 'wall' });
    }
  }

  private makeAgvMesh() {
    const body = cached('agv', () => {
      const g = new THREE.Group();
      const white = paint(0xeef0f2, 0.7);
      const black = flat(0x141518, 0.7);
      g.add(rb(1.2, 0.36, 1.8, white, 0, 0.36, 0, 0.12));
      g.add(rb(1.22, 0.1, 1.82, hazardM(), 0, 0.14, 0, 0.03));
      g.add(rb(1.0, 0.08, 1.45, checkerM(), 0, 0.57, -0.08, 0.02));
      g.add(rb(0.9, 0.16, 0.08, black, 0, 0.42, 0.9, 0.03));
      g.add(cyl(0.11, 0.1, black, 0, 0.62, 0.68, 'y', 16), cyl(0.09, 0.04, glow(0x00c8ff, 0.8), 0, 0.69, 0.68, 'y', 16));
      g.add(cyl(0.025, 0.14, steelM(), 0, 0.66, 0));
      for (const s of [-1, 1]) {
        for (const z of [-0.6, 0.6]) g.add(cyl(0.15, 0.1, rubberM(), s * 0.56, 0.15, z, 'x', 16), cyl(0.06, 0.11, steelM(), s * 0.565, 0.15, z, 'x', 10));
        g.add(cyl(0.05, 0.03, glow(0xd4101c, 0.8), s * 0.4, 0.42, -0.9, 'z', 12));
        g.add(label(labelM('agv', 256, 64, (c) => {
          c.fillStyle = '#1c3f7a';
          c.font = 'bold 44px sans-serif';
          c.textAlign = 'center';
          c.fillText('AGV ▶ 07', 128, 48);
        }), 0.8, 0.2, s * 0.605, 0.38, 0, (s * Math.PI) / 2));
      }
      g.add(bx(0.8, 0.07, 0.02, glow(0x00e5ff, 1.6), 0, 0.44, 0.945));
      return bake(g);
    });
    const g = new THREE.Group();
    g.add(body.clone());
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff8800, toneMapped: false }));
    lamp.position.set(0, 0.78, 0);
    lamp.name = 'lamp';
    g.add(lamp);
    return g;
  }

  groundHeight(x: number, z: number): number {
    for (const r of this.ramps) {
      if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) {
        const u = (x - r.x0) / (r.x1 - r.x0);
        return r.h * (r.dir === 1 ? u : 1 - u);
      }
    }
    return 0;
  }

  gripAt(x: number, z: number): number {
    for (const o of this.oils) if ((x - o.x) ** 2 + (z - o.z) ** 2 < o.r * o.r) return 0.9;
    return 1;
  }

  /** Advance kinematic hazards. All are pure functions of time so online peers agree. */
  update(t: number, dt: number) {
    for (const a of this.agvs) {
      const len = Math.hypot(a.bx - a.ax, a.bz - a.az);
      const s = (t * a.speed + a.phase * a.speed) % (2 * len);
      const fwd = s < len;
      const d = fwd ? s : 2 * len - s;
      const ux = (a.bx - a.ax) / len;
      const uz = (a.bz - a.az) / len;
      const nx = a.ax + ux * d;
      const nz = a.az + uz * d;
      a.vx = (fwd ? ux : -ux) * a.speed;
      a.vz = (fwd ? uz : -uz) * a.speed;
      a.x = nx;
      a.z = nz;
      a.yaw = Math.atan2(a.vx, a.vz);
      a.mesh.position.set(nx, 0, nz);
      a.mesh.rotation.y = a.yaw;
      const lamp = a.mesh.getObjectByName('lamp') as THREE.Mesh;
      (lamp.material as THREE.MeshBasicMaterial).color.setHex(Math.floor(t * 4) % 2 ? 0xff8800 : 0x552200);
      a.nearCd[0] = Math.max(0, a.nearCd[0] - dt);
      a.nearCd[1] = Math.max(0, a.nearCd[1] - dt);
    }
    for (const lane of this.barrels) {
      const travel = 60;
      const life = travel / lane.speed;
      const n = lane.meshes.length;
      const tt = t + lane.offset;
      const kNow = Math.floor(tt / lane.interval);
      for (let i = 0; i < n; i++) {
        const k = kNow - i;
        const age = tt - k * lane.interval;
        const m = lane.meshes[((k % n) + n) % n];
        const st = lane.pos[((k % n) + n) % n];
        if (k < 0 || age > life) {
          m.visible = false;
          st.active = false;
          continue;
        }
        const z = 29 - age * lane.speed;
        st.z = z;
        st.active = true;
        m.visible = true;
        m.position.set(lane.x, 0.45, z);
        m.rotation.x = -age * lane.speed / 0.45;
      }
    }
    for (const d of this.doors) {
      const u = (((t + d.phase) % d.period) + d.period) % d.period / d.period;
      let b: number;
      if (u < 0.55) b = 4;
      else if (u < 0.68) b = 4 * (1 - (u - 0.55) / 0.13);
      else if (u < 0.85) b = 0;
      else b = 4 * ((u - 0.85) / 0.15);
      d.bottom = b;
      d.mesh.position.y = b + 1.9;
      d.mesh.scale.y = 1;
    }
    for (const c of this.cranes) {
      const w = (Math.PI * 2) / c.period;
      const ph = (t + c.phase) * w;
      const nz = c.pz + Math.sin(ph) * c.amp;
      c.vz = Math.cos(ph) * c.amp * w;
      c.vx = 0;
      c.x = c.px;
      c.z = nz;
      const y = 1.2 + (1 - Math.cos(Math.sin(ph) * 0.6)) * 2;
      c.load.position.set(c.x, y, c.z);
      c.load.rotation.x = Math.sin(ph) * 0.5;
      const top = cableTop.set(c.px, 8.5, c.pz);
      const bot = cableBot.set(c.x, y + 0.95, c.z);
      c.cable.position.copy(top).add(bot).multiplyScalar(0.5);
      c.cable.scale.y = top.distanceTo(bot);
      c.cable.lookAt(top);
      c.cable.rotateX(Math.PI / 2);
    }
  }

  /** Colliders for moving hazards + resting pallets (rebuilt every step). */
  dynamicColliders(): Collider[] {
    const out: Collider[] = [];
    for (const p of this.pallets) {
      if (p.carriedBy !== -1) continue;
      out.push({ obb: { x: p.x, z: p.z, hw: 0.6, hd: 0.6, yaw: p.yaw }, yMin: p.y, yMax: p.y + PALLET_H, kind: 'pallet', ref: p });
    }
    for (const a of this.agvs) out.push({ obb: { x: a.x, z: a.z, hw: 0.6, hd: 0.9, yaw: a.yaw }, yMin: 0, yMax: 0.9, vx: a.vx, vz: a.vz, kind: 'agv', ref: a });
    for (const lane of this.barrels) for (const p of lane.pos) if (p.active) {
      out.push({ circle: { x: lane.x, z: p.z, r: 0.5 }, yMin: 0, yMax: 0.95, vx: 0, vz: -lane.speed, kind: 'barrel' });
    }
    for (const d of this.doors) if (d.bottom < 3.95) {
      out.push({ obb: { x: d.x, z: d.zc, hw: 0.2, hd: 3, yaw: 0 }, yMin: d.bottom, yMax: 4, kind: 'door' });
    }
    for (const c of this.cranes) {
      const y = c.load.position.y;
      out.push({ circle: { x: c.x, z: c.z, r: 0.85 }, yMin: y - 0.6, yMax: y + 0.6, vx: c.vx, vz: c.vz, kind: 'crane' });
    }
    return out;
  }

  updateCones(dt: number) {
    for (const c of this.cones) {
      if (!c.knocked) continue;
      if (c.y > 0 || c.vy > 0) {
        c.vy -= 20 * dt;
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        c.y += c.vy * dt;
        c.spin += dt * 12;
        if (c.y < 0) {
          c.y = 0;
          c.vy = Math.abs(c.vy) > 2 ? -c.vy * 0.3 : 0;
          c.vx *= 0.5;
          c.vz *= 0.5;
        }
      } else {
        c.vx *= 0.9;
        c.vz *= 0.9;
        c.x += c.vx * dt;
        c.z += c.vz * dt;
      }
      c.mesh.position.set(c.x, c.y + (c.y > 0 ? 0 : 0.0), c.z);
      c.mesh.rotation.x = c.y > 0 ? c.spin : Math.PI / 2;
    }
  }
}
