/**
 * Visual-only helpers for the dump truck game: a geometry batcher (one mesh per material), the
 * game's own procedural surfaces (haul road, quarry ground, rock face, spoil) and small decals.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { decalTexture, fbm, makeSurface, mat, pbr, rbox, worldUV, type SurfaceMaps } from '../../platform/gfx';

type V3 = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);

/** mark a material so batched geometry gets metre-scaled box UVs */
export function wuv<T extends THREE.Material>(m: T): T {
  m.userData.wuv = true;
  return m;
}

/** Collects static parts and merges them into one mesh per material (keeps draw calls low). */
export class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(m: THREE.Material, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    g.translate(x, y, z);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') g.deleteAttribute(k);
    g.morphAttributes = {};
    g.clearGroups();
    if (m.userData.wuv) worldUV(g, 1);
    let list = this.parts.get(m);
    if (!list) this.parts.set(m, (list = []));
    list.push(g);
    return this;
  }

  /** bevelled box */
  box(m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, r = 0.02, rx = 0, ry = 0, rz = 0) {
    // thin trim doesn't need bevels (saves a lot of triangles)
    const g = Math.min(w, h, d) < 0.07 ? new THREE.BoxGeometry(w, h, d) : rbox(w, h, d, r, 1);
    return this.add(m, g, x, y, z, rx, ry, rz);
  }

  cyl(m: THREE.Material, rTop: number, rBot: number, h: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, seg = 12) {
    return this.add(m, new THREE.CylinderGeometry(rTop, rBot, h, seg), x, y, z, rx, ry, rz);
  }

  /** round bar between two points */
  rod(m: THREE.Material, r: number, a: V3, b: V3, seg = 8) {
    const va = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(va);
    const len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
    const mid = va.addScaledVector(d, len / 2);
    return this.add(m, g, mid.x, mid.y, mid.z);
  }

  /** extrude a side profile given in (z, y) across x0..x1 */
  profile(m: THREE.Material, pts: [number, number][], x0: number, x1: number, bevel = 0.03) {
    const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: x1 - x0 - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: 6 });
    g.rotateY(Math.PI / 2); // shape x -> -z, depth -> +x
    g.translate(x0 + bevel, 0, 0);
    return this.add(m, g);
  }

  build(parent: THREE.Object3D, shadows = true) {
    const out: THREE.Mesh[] = [];
    for (const [m, list] of this.parts) {
      const g = mergeGeometries(list, false);
      for (const p of list) p.dispose();
      if (!g) continue;
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = shadows && !m.transparent;
      mesh.receiveShadow = shadows;
      parent.add(mesh);
      out.push(mesh);
    }
    this.parts.clear();
    return out;
  }
}

// ------------------------------------------------------------------ machine materials
export interface MachineMats {
  yellow: THREE.MeshStandardMaterial;
  yellowDk: THREE.MeshStandardMaterial;
  frame: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  bare: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  lampW: THREE.MeshStandardMaterial;
  lampA: THREE.MeshStandardMaterial;
  lampR: THREE.MeshStandardMaterial;
}

export function machineMats(night = false): MachineMats {
  const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, ...o });
  return {
    yellow: wuv(mat.paint(0xe6a912, { repeat: 0.55, roughness: 0.9 })),
    yellowDk: wuv(mat.wornPaint(0xc28d0e, { repeat: 1.3, bump: 0.6 })),
    frame: wuv(mat.paint(0x2c2f34, { repeat: 1 })),
    black: wuv(mat.plastic(0x16181b, { repeat: 2, roughness: 1.8 })),
    steel: wuv(mat.steel(0x868b92, { repeat: 1.5 })),
    bare: wuv(pbr('metal', 0x67615a, { repeat: 0.45, metalness: 0.45, roughness: 1.6 })),
    chrome: mat.chrome(),
    rubber: wuv(mat.rubber({ repeat: 3 })),
    glass: mat.glass(0x41627a, 0.5),
    white: wuv(mat.paint(0xe9e7e0, { repeat: 1 })),
    lampW: std(0xf4f6ff, { emissive: 0xfff0c8, emissiveIntensity: night ? 2.6 : 0.25, roughness: 0.08, metalness: 0.4 }),
    lampA: std(0xff9a10, { emissive: 0xff8a00, emissiveIntensity: night ? 0.9 : 0.25, roughness: 0.15 }),
    lampR: std(0xa01010, { emissive: 0x9a0808, emissiveIntensity: night ? 0.8 : 0.3, roughness: 0.15 }),
  };
}

// ------------------------------------------------------------------ surfaces
const cache = new Map<string, SurfaceMaps>();
const surf = (k: string, make: () => SurfaceMaps) => {
  let s = cache.get(k);
  if (!s) cache.set(k, (s = make()));
  return s;
};
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const step = (a: number, b: number, x: number) => clamp01((x - a) / (b - a));

/** per cell: [keep roll, x, y, radius, squash, tone], computed once */
const stoneCells = new Map<string, Float32Array>();
function stoneGrid(cells: number, seed: number) {
  const key = `${cells}:${seed}`;
  let a = stoneCells.get(key);
  if (a) return a;
  stoneCells.set(key, (a = new Float32Array(cells * cells * 6)));
  for (let wy = 0; wy < cells; wy++) {
    for (let wx = 0; wx < cells; wx++) {
      let h = Math.imul(wx * 374761393 + wy * 668265263 + seed * 1442695041, 1274126177) >>> 0;
      const r = () => ((h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 4294967296);
      const i = (wy * cells + wx) * 6;
      a[i] = r(); a[i + 1] = r(); a[i + 2] = r();
      const q = r();
      a[i + 3] = 0.2 + q * r() * 0.55;
      a[i + 4] = 0.7 + r() * 0.6;
      a[i + 5] = r();
    }
  }
  return a;
}

/** tileable scattered stones: returns [height 0..1, per-stone tone] */
function stones(u: number, v: number, cells: number, density: number, seed: number): [number, number] {
  const g = stoneGrid(cells, seed);
  const x = u * cells, y = v * cells;
  const xi = Math.floor(x), yi = Math.floor(y);
  let best = 0, tone = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx, cy = yi + dy;
      const i = ((((cy % cells) + cells) % cells) * cells + (((cx % cells) + cells) % cells)) * 6;
      if (g[i] > density) continue;
      const ex = (x - cx - g[i + 1]) * g[i + 4], ey = (y - cy - g[i + 2]) / g[i + 4];
      const d2 = (ex * ex + ey * ey) / (g[i + 3] * g[i + 3]);
      if (d2 < 1) {
        const k = Math.sqrt(1 - d2);
        if (k > best) {
          best = k;
          tone = g[i + 5];
        }
      }
    }
  }
  return [best, tone];
}

/** quarry ground: compacted earth with loose stones. Neutral warm grey, tinted by vertex colour. */
export const groundSurface = () => surf('ground', () => makeSurface(384, (u, v) => {
  const a = fbm(u, v, 5, 5, 101), b = fbm(u, v, 48, 3, 7);
  const [s1, t1] = stones(u, v, 26, 0.45, 3);
  const [s2, t2] = stones(u, v, 80, 0.5, 9);
  const val = 196 + (a - 0.5) * 80 + (b - 0.5) * 70 + (s1 > 0 ? (t1 - 0.45) * 70 : 0) + (s2 > 0 ? (t2 - 0.5) * 50 : 0);
  return { r: clamp01(val / 255) * 255, g: clamp01((val - 6) / 255) * 255, b: clamp01((val - 16) / 255) * 255, h: a * 0.5 + b * 0.35 + s1 * 0.8 + s2 * 0.3, rough: 0.94 };
}, 3.5));

/** haul road: u across the road, v along it (tileable in v). Two wheel ruts, loose gravel crown and shoulders. */
export const roadSurface = () => surf('road', () => makeSurface(448, (u, v) => {
  const wob = (fbm(v, 0.5, 4, 3, 55) - 0.5) * 0.05;
  const x = u + wob;
  const rut = Math.max(...[0.19, 0.39, 0.61, 0.81].map((c) => Math.exp(-(((x - c) / 0.045) ** 2))));
  const loose = clamp01(1 - rut * 1.3);
  const a = fbm(u, v, 6, 5, 11), b = fbm(u, v, 80, 2, 31);
  const [s1, t1] = stones(u, v, 44, 0.55 * loose + 0.04, 17);
  const [s2, t2] = stones(u, v, 120, 0.6 * loose + 0.12, 23);
  // chevron tyre prints pressed into the ruts
  const chev = step(0.55, 0.75, 0.5 + 0.5 * Math.sin((v * 34 + Math.abs(((u * 10) % 1) - 0.5) * 1.6) * 6.283)) * step(0.45, 0.8, rut);
  const val = 190 + (a - 0.5) * 75 + (b - 0.5) * 55 - rut * 42 - chev * 16 + (s1 > 0 ? (t1 - 0.4) * 95 : 0) + (s2 > 0 ? (t2 - 0.45) * 75 : 0);
  return {
    r: clamp01(val / 255) * 255, g: clamp01((val - 5) / 255) * 255, b: clamp01((val - 12) / 255) * 255,
    h: a * 0.4 + b * 0.2 + s1 * 0.8 + s2 * 0.4 - rut * 0.9 - chev * 0.25, rough: 0.96 - rut * 0.12,
  };
}, 3.5));

/** blasted rock face: strata bands, blocky fractures */
export const rockSurface = () => surf('rock', () => makeSurface(384, (u, v) => {
  const warp = fbm(u, v, 4, 4, 61);
  const strata = fbm(0.3, v + warp * 0.12, 14, 3, 5);
  const crack = 1 - step(0, 0.03, Math.abs(fbm(u, v, 6, 4, 71) - 0.5));
  const bed = 1 - step(0, 0.05, Math.abs(((v * 7 + warp * 2.2) % 1) - 0.5));
  const n = fbm(u, v, 40, 3, 81), big = fbm(u, v, 9, 4, 91);
  const val = 120 + (strata - 0.5) * 150 + (big - 0.5) * 110 + (n - 0.5) * 60 - crack * 55 - bed * 35;
  const warm = step(0.45, 0.7, fbm(u, v, 3, 3, 14));
  return {
    r: clamp01((val + 12 + warm * 18) / 255) * 255, g: clamp01(val / 255) * 255, b: clamp01((val - 14 - warm * 14) / 255) * 255,
    h: big * 1.2 + n * 0.3 - crack * 0.5 - bed * 0.35 + strata * 0.4, rough: 0.92,
  };
}, 4));

/** loose excavated soil and gravel (bed load, heaps) */
export const spoilSurface = () => surf('spoil', () => makeSurface(256, (u, v) => {
  const a = fbm(u, v, 6, 5, 201), b = fbm(u, v, 40, 3, 203);
  const [s1, t1] = stones(u, v, 12, 0.6, 205);
  const [s2, t2] = stones(u, v, 34, 0.7, 207);
  const val = 165 + (a - 0.5) * 120 + (b - 0.5) * 80 + (s1 > 0 ? (t1 - 0.35) * 110 : 0) + (s2 > 0 ? (t2 - 0.4) * 80 : 0);
  return { r: clamp01(val / 255) * 255, g: clamp01((val - 10) / 255) * 255, b: clamp01((val - 24) / 255) * 255, h: a * 0.8 + b * 0.5 + s1 * 0.9 + s2 * 0.5, rough: 0.97 };
}, 5));

/** standard material from a SurfaceMaps with a private texture repeat */
export function surfMat(s: SurfaceMaps, color: THREE.ColorRepresentation, repeat = 1, o: THREE.MeshStandardMaterialParameters = {}) {
  let { map, normalMap, ormMap } = s;
  if (repeat !== 1) {
    map = map.clone(); normalMap = normalMap.clone(); ormMap = ormMap.clone();
    for (const t of [map, normalMap, ormMap]) { t.repeat.set(repeat, repeat); t.needsUpdate = true; }
  }
  return new THREE.MeshStandardMaterial({ color, map, normalMap, roughnessMap: ormMap, roughness: 1, metalness: 0, envMapIntensity: 0.5, ...o });
}

// ------------------------------------------------------------------ decals
const texCache = new Map<string, THREE.CanvasTexture>();
function cachedTex(k: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, tile = false) {
  let t = texCache.get(k);
  if (!t) {
    t = decalTexture(w, h, (g) => draw(g));
    if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    texCache.set(k, t);
  }
  return t;
}

export const hazardTex = () => cachedTex('hazard', 128, 128, (g) => {
  g.fillStyle = '#f0b800';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#17181a';
  for (let x = -128; x < 256; x += 64) {
    g.beginPath();
    g.moveTo(x, 128);
    g.lineTo(x + 32, 128);
    g.lineTo(x + 160, 0);
    g.lineTo(x + 128, 0);
    g.fill();
  }
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(95,75,50,${Math.random() * 0.45})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 5, 1 + Math.random() * 3);
  }
}, true);

/** hazard paint: apply to geometry with world UVs (stripes repeat every 0.6 m) */
export function hazardMat() {
  const t = hazardTex().clone();
  t.repeat.set(1.6, 1.6);
  t.needsUpdate = true;
  return wuv(new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0.1 }));
}

/** red/white retro-reflective tape strip */
export function tapeMat(length: number) {
  const t = cachedTex('tape', 128, 16, (g) => {
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? '#eef0f2' : '#d8141c';
      g.fillRect(i * 32, 0, 32, 16);
    }
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let x = 0; x < 128; x += 6) g.fillRect(x, 0, 2, 16);
  }, true).clone();
  t.repeat.set(length / 1.2, 1);
  t.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.18, roughness: 0.25, metalness: 0.2 });
}

/** instrument face: ticks and numbers on black */
export const dialTex = () => cachedTex('dial', 128, 128, (g) => {
  g.fillStyle = '#07100d';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#8dffc8';
  g.fillStyle = '#8dffc8';
  g.font = 'bold 13px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i <= 24; i++) {
    const a = Math.PI * (0.75 + (i / 24) * 1.5), big = i % 4 === 0;
    g.lineWidth = big ? 4 : 1.5;
    g.beginPath();
    g.moveTo(64 + Math.cos(a) * (big ? 46 : 52), 64 + Math.sin(a) * (big ? 46 : 52));
    g.lineTo(64 + Math.cos(a) * 59, 64 + Math.sin(a) * 59);
    g.stroke();
    if (big) g.fillText(String(i * 5), 64 + Math.cos(a) * 34, 64 + Math.sin(a) * 34);
  }
});

export function plateTex(text: string) {
  return cachedTex('plate' + text, 256, 80, (g) => {
    g.fillStyle = '#f7c619';
    g.fillRect(0, 0, 256, 80);
    g.strokeStyle = '#111';
    g.lineWidth = 6;
    g.strokeRect(5, 5, 246, 70);
    g.fillStyle = '#111';
    g.font = 'bold 40px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 128, 43);
  });
}

export function signTex(text: string, bg: string) {
  return cachedTex('sign' + text + bg, 512, 144, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 144);
    g.strokeStyle = '#f4f4ee';
    g.lineWidth = 8;
    g.strokeRect(10, 10, 492, 124);
    g.fillStyle = '#fff';
    let size = 70;
    do g.font = `bold ${size}px sans-serif`;
    while (g.measureText(text).width > 456 && (size -= 4) > 30);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 76);
    for (let i = 0; i < 500; i++) {
      g.fillStyle = `rgba(110,90,60,${Math.random() * 0.22})`;
      g.fillRect(Math.random() * 512, 144 - Math.random() * Math.random() * 144, 2 + Math.random() * 6, 2 + Math.random() * 4);
    }
  });
}
