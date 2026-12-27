/** Procedural textures, materials and geometry batching used only by the plane game. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, makeSurface, worldUV, type SurfaceMaps } from '../../platform/gfx';
import { mulberry } from './levels';

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

export function labelTex(text: string, color = '#fff', font = 'bold 84px "Black Han Sans", sans-serif', w = 384, h = 160, bg = '') {
  return canvasTex(w, h, (g) => {
    if (bg) {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
    }
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 10;
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.strokeText(text, w / 2, h / 2);
    g.fillStyle = color;
    g.fillText(text, w / 2, h / 2);
  });
}

/** eat random grains out of whatever is drawn, so paint reads as chalk on sand */
function grain(g: CanvasRenderingContext2D, w: number, h: number, n: number, seed: number) {
  const r = mulberry(seed);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(0,0,0,${0.25 + r() * 0.75})`;
    const s = 1 + r() * 2.5;
    g.fillRect(r() * w, r() * h, s, s);
  }
  g.globalCompositeOperation = 'source-over';
}

export function chalkTextTex(text: string, color = '#fbfbf4') {
  return canvasTex(256, 128, (g) => {
    g.font = 'bold 84px "Black Han Sans", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(text, 128, 66);
    grain(g, 256, 128, 1400, text.length * 31 + 7);
  });
}

export function chalkLineTex(color: string, repeat: number) {
  return canvasTex(256, 32, (g) => {
    const r = mulberry(91);
    g.fillStyle = color;
    for (let x = 0; x < 256; x += 3) {
      const a = 4 + r() * 4;
      g.globalAlpha = 0.75 + r() * 0.25;
      g.fillRect(x, a, 3, 32 - a - 4 - r() * 4);
    }
    g.globalAlpha = 1;
    grain(g, 256, 32, 420, 5);
  }, [repeat, 1]);
}

/** std material from a generated surface; `repeat` multiplies the mesh UVs */
export function surfMat(s: SurfaceMaps, repeat: [number, number] = [1, 1], o: THREE.MeshStandardMaterialParameters = {}) {
  const m = s.map.clone();
  const n = s.normalMap.clone();
  const r = s.ormMap.clone();
  for (const t of [m, n, r]) {
    t.repeat.set(repeat[0], repeat[1]);
    t.needsUpdate = true;
  }
  return new THREE.MeshStandardMaterial({ map: m, normalMap: n, roughnessMap: r, metalnessMap: r, roughness: 1, metalness: 1, ...o });
}

const cache = new Map<string, SurfaceMaps>();
function cached(k: string, make: () => SurfaceMaps) {
  let s = cache.get(k);
  if (!s) cache.set(k, (s = make()));
  return s;
}
const mix = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));
const ramp = (a: number, b: number, x: number) => Math.max(0, Math.min(1, (x - a) / (b - a)));

/** packed school-yard sand (마사토): fine grit, scattered pebbles, scuffed patches */
export const sandSurface = () => cached('sand', () => makeSurface(512, (u, v) => {
  const big = fbm(u, v, 4, 4, 83);
  const grit = fbm(u, v, 128, 2, 29);
  const peb = ramp(0.72, 0.79, fbm(u, v, 56, 2, 61));
  const scuff = ramp(0.52, 0.72, fbm(u, v, 9, 4, 17));
  const t = big * 0.45 + grit * 0.55;
  const dk = peb * (fbm(u, v, 20, 1, 3) > 0.5 ? 46 : -30);
  return {
    r: mix(166, 224, t) - dk - scuff * 9,
    g: mix(137, 192, t) - dk - scuff * 10,
    b: mix(98, 146, t) - dk - scuff * 10,
    h: grit * 0.5 + big * 0.2 + peb * 0.6 - scuff * 0.15,
    rough: 0.95,
  };
}, 2.6));

export const barkSurface = () => cached('bark', () => makeSurface(256, (u, v) => {
  // plane tree (플라타너스): peeling patches of cream, olive and grey-brown
  const a = fbm(u, v, 5, 4, 12);
  const b = fbm(u, v, 9, 3, 44);
  const fur = fbm(u * 6, v, 36, 2, 8);
  const p1 = ramp(0.52, 0.56, a);
  const p2 = ramp(0.57, 0.61, b);
  return {
    r: mix(mix(132, 196, p1), 118, p2) + fur * 22,
    g: mix(mix(114, 184, p1), 118, p2) + fur * 20,
    b: mix(mix(92, 146, p1), 82, p2) + fur * 16,
    h: fur * 0.6 - p1 * 0.3 + p2 * 0.2,
    rough: 0.9,
  };
}, 3));

export const balsaSurface = () => cached('balsa', () => makeSurface(256, (u, v) => {
  const grain_ = fbm(u * 0.12, v, 48, 3, 5);
  const fleck = ramp(0.68, 0.76, fbm(u * 0.5, v, 64, 2, 77));
  const t = fbm(u * 0.2, v, 8, 3, 31) * 0.5 + grain_ * 0.5;
  return { r: mix(196, 248, t) - fleck * 40, g: mix(150, 208, t) - fleck * 40, b: mix(92, 146, t) - fleck * 34, h: grain_ * 0.6 - fleck * 0.3, rough: 0.68 };
}, 1.5));

/** one classroom bay (u) x one storey (v, 0 = floor level): wall, recessed glazed window, frames */
export const facadeSurface = (kind: 'school' | 'apt' | 'house') => cached('facade-' + kind, () => makeSurface(256, (u, vv) => {
  const v = 1 - vv; // canvas rows run top-down; v up
  const dirt = fbm(u, vv, 5, 4, kind === 'apt' ? 3 : 19);
  const streak = ramp(0.55, 0.8, fbm(u * 4, vv * 0.2, 24, 3, 55));
  let wall = kind === 'school' ? [226, 213, 184] : kind === 'apt' ? [218, 214, 203] : [236, 230, 220];
  const shade = 1 - dirt * 0.14 - streak * 0.1;
  const win = kind === 'school' ? { x0: 0.09, x1: 0.91, y0: 0.3, y1: 0.82, panes: 4 } : kind === 'apt' ? { x0: 0.1, x1: 0.9, y0: 0.34, y1: 0.86, panes: 3 } : { x0: 0.24, x1: 0.76, y0: 0.3, y1: 0.74, panes: 2 };
  if (kind === 'school' && v < 0.1) wall = [172, 112, 92]; // painted band at each floor
  if (kind === 'apt' && v < 0.26) wall = v > 0.22 ? [150, 160, 170] : [188, 196, 200]; // balcony front
  const inX = u > win.x0 && u < win.x1;
  const inY = v > win.y0 && v < win.y1;
  if (inX && inY) {
    const f = Math.min(u - win.x0, win.x1 - u, v - win.y0, win.y1 - v);
    const pu = (((u - win.x0) / (win.x1 - win.x0)) * win.panes) % 1;
    const frame = f < 0.022 || Math.min(pu, 1 - pu) * ((win.x1 - win.x0) / win.panes) < 0.011 || Math.abs(v - (win.y0 + (win.y1 - win.y0) * 0.7)) < 0.008;
    if (frame) return { r: 232, g: 236, b: 236, h: 0.45, rough: 0.45 };
    const refl = fbm(u * 0.7 + v * 0.5, vv, 4, 3, 66);
    const curtain = pu < 0.16 && fbm(Math.floor(u * 8) / 8, 0.3, 7, 1, 4) > 0.5 ? 40 : 0;
    return { r: 52 + refl * 60 + curtain, g: 74 + refl * 74 + curtain, b: 96 + refl * 88 + curtain * 0.6, h: 0.1, rough: 0.08, metal: 0.55 };
  }
  // sill and lintel shadow
  if (inX && v <= win.y0 && v > win.y0 - 0.045) return { r: 205, g: 200, b: 190, h: 1, rough: 0.7 };
  const sh = inX && v >= win.y1 && v < win.y1 + 0.03 ? 0.72 : 1;
  return { r: wall[0]! * shade * sh, g: wall[1]! * shade * sh, b: wall[2]! * shade * sh, h: 0.75 + dirt * 0.08, rough: 0.85 };
}, 3));

// ------------------------------------------------------------------ geometry batching

/** Collects static geometry per material and emits one mesh per material. */
export class Batch {
  private map = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);

  /** `uvm` > 0 re-projects UVs so one UV unit = uvm metres */
  add(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, uvm = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    this.m4.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.one);
    g.applyMatrix4(this.m4);
    if (uvm > 0) worldUV(g, uvm);
    let l = this.map.get(mat);
    if (!l) this.map.set(mat, (l = []));
    l.push(g);
    return this;
  }
  flush(parent: THREE.Object3D) {
    const out: THREE.Mesh[] = [];
    for (const [mat, list] of this.map) {
      const g = mergeGeometries(list, false);
      list.forEach((x) => x.dispose());
      if (!g) continue;
      const mesh = new THREE.Mesh(g, mat);
      parent.add(mesh);
      out.push(mesh);
    }
    this.map.clear();
    return out;
  }
}

/** bake a single colour into the vertex colours of a (non-indexed copy of a) geometry */
export function tint(geo: THREE.BufferGeometry, color: number) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const n = g.attributes.position!.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** straight round stick between two points */
export function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 8) {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
