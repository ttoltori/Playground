/**
 * Shared graphics kit: procedural PBR surfaces (colour + normal + roughness maps generated on a
 * canvas, no downloads), image-based lighting, sky, and geometry helpers that take the "boxy" edge
 * off primitive shapes. Every game should build its look from here so the playground reads as one world.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// ---------------------------------------------------------------- noise

function hash(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const smooth = (t: number) => t * t * (3 - 2 * t);

/** tileable value noise, period `p` cells, coords in cells */
function vnoise(x: number, y: number, p: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = smooth(x - xi), fy = smooth(y - yi);
  const w = (n: number) => ((n % p) + p) % p;
  const a = hash(w(xi), w(yi), seed), b = hash(w(xi + 1), w(yi), seed);
  const c = hash(w(xi), w(yi + 1), seed), d = hash(w(xi + 1), w(yi + 1), seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** tileable fractal noise in 0..1; u,v in 0..1 */
export function fbm(u: number, v: number, cells = 4, octaves = 5, seed = 1) {
  let sum = 0, amp = 0.5, norm = 0, p = cells;
  for (let o = 0; o < octaves; o++) {
    sum += amp * vnoise(u * p, v * p, p, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

// ---------------------------------------------------------------- surface generator

export interface Texel {
  /** colour 0..255 */
  r: number; g: number; b: number;
  /** height 0..1 (drives the normal map) */
  h: number;
  /** roughness 0..1 */
  rough: number;
  /** metalness 0..1 (optional, default 0) */
  metal?: number;
}
export interface SurfaceMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  /** G = roughness, B = metalness (three's ORM layout) */
  ormMap: THREE.CanvasTexture;
}

let maxAniso = 4;
let lowSpec = false;

function finish(c: HTMLCanvasElement, srgb: boolean) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/**
 * Build tileable colour/normal/ORM maps from a per-texel function. `fn(u, v)` gets 0..1 coords and
 * MUST be tileable (use `fbm`, or periodic functions of u,v). `bump` scales the normal strength.
 */
export function makeSurface(size: number, fn: (u: number, v: number) => Texel, bump = 2): SurfaceMaps {
  const n = lowSpec ? Math.max(64, size >> 1) : size;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = n;
    return c;
  };
  const cc = mk(), cn = mk(), co = mk();
  const gc = cc.getContext('2d')!, gn = cn.getContext('2d')!, go = co.getContext('2d')!;
  const ic = gc.createImageData(n, n), inn = gn.createImageData(n, n), io = go.createImageData(n, n);
  const hgt = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const t = fn(x / n, y / n);
      const i = (y * n + x) * 4;
      ic.data[i] = t.r; ic.data[i + 1] = t.g; ic.data[i + 2] = t.b; ic.data[i + 3] = 255;
      io.data[i] = 255;
      io.data[i + 1] = Math.max(0, Math.min(255, t.rough * 255));
      io.data[i + 2] = Math.max(0, Math.min(255, (t.metal ?? 0) * 255));
      io.data[i + 3] = 255;
      hgt[y * n + x] = t.h;
    }
  }
  const k = bump * (n / 256);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const xl = hgt[y * n + ((x + n - 1) % n)], xr = hgt[y * n + ((x + 1) % n)];
      const yu = hgt[((y + n - 1) % n) * n + x], yd = hgt[((y + 1) % n) * n + x];
      let nx = (xl - xr) * k, ny = (yd - yu) * k;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      nx *= inv; ny *= inv;
      const i = (y * n + x) * 4;
      inn.data[i] = nx * 127 + 128; inn.data[i + 1] = ny * 127 + 128; inn.data[i + 2] = inv * 127 + 128; inn.data[i + 3] = 255;
    }
  }
  gc.putImageData(ic, 0, 0);
  gn.putImageData(inn, 0, 0);
  go.putImageData(io, 0, 0);
  return { map: finish(cc, true), normalMap: finish(cn, false), ormMap: finish(co, false) };
}

const surfCache = new Map<string, SurfaceMaps>();
function surf(key: string, make: () => SurfaceMaps) {
  let s = surfCache.get(key);
  if (!s) surfCache.set(key, (s = make()));
  return s;
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));
const step = (e0: number, e1: number, x: number) => Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
const grey = (v: number, h: number, rough: number, metal = 0): Texel => ({ r: v, g: v, b: v, h, rough, metal });

/**
 * Greyscale/neutral detail surfaces. Their colour map is near-white so `material.color` tints them;
 * that way one cached texture set serves every paint colour.
 */
export const surfaces = {
  /** factory paint: orange-peel micro bumps, a few scratches and grime blotches */
  paint: () => surf('paint', () => makeSurface(256, (u, v) => {
    const peel = fbm(u, v, 32, 2, 3);
    const grime = fbm(u, v, 3, 4, 9);
    const dust = step(0.5, 0.85, grime);
    const scratch = step(0.78, 0.8, fbm(u * 0.15 + v * 0.03, v, 28, 2, 21));
    return grey(255 * (1 - dust * 0.14 - scratch * 0.08), peel * 0.12 - scratch * 0.3, 0.3 + dust * 0.35 + scratch * 0.25);
  }, 0.5)),
  /** worn painted steel: paint chipped to bare metal + rust at blotches */
  wornPaint: () => surf('wornPaint', () => makeSurface(256, (u, v) => {
    const peel = fbm(u, v, 32, 2, 3) * 0.5;
    const chip = step(0.66, 0.7, fbm(u, v, 9, 5, 31));
    const rust = step(0.55, 0.75, fbm(u, v, 4, 5, 77)) * (0.4 + 0.6 * fbm(u, v, 30, 2, 5));
    const base = 255 * (1 - rust * 0.3);
    return {
      r: lerp(lerp(base, 150, rust * 0.6), 150, chip), g: lerp(lerp(base, 95, rust * 0.6), 150, chip), b: lerp(lerp(base, 60, rust * 0.6), 155, chip),
      h: peel * 0.2 - chip * 0.6 + rust * 0.3, rough: lerp(0.5 + rust * 0.4, 0.35, chip), metal: chip,
    };
  }, 2)),
  /** brushed / galvanised bare metal */
  metal: () => surf('metal', () => makeSurface(256, (u, v) => {
    const brush = fbm(u * 0.08, v, 64, 3, 12);
    const blot = fbm(u, v, 5, 4, 40);
    return grey(200 + brush * 40 + blot * 15, brush * 0.3, 0.28 + brush * 0.2 + blot * 0.15, 1);
  }, 1.5)),
  /** flaky orange-brown rust */
  rust: () => surf('rust', () => makeSurface(256, (u, v) => {
    const a = fbm(u, v, 6, 6, 51), b = fbm(u, v, 24, 3, 8);
    const t = a * 0.7 + b * 0.3;
    return { r: lerp(90, 190, t), g: lerp(45, 100, t), b: lerp(25, 50, t), h: t, rough: 0.85 + b * 0.15, metal: 0.15 };
  }, 4)),
  /** tyre / track rubber, fine grain */
  rubber: () => surf('rubber', () => makeSurface(128, (u, v) => {
    const g = fbm(u, v, 40, 3, 4), d = fbm(u, v, 4, 3, 19);
    return grey(215 + g * 40 - d * 30, g * 0.5, 0.82 + g * 0.15);
  }, 2)),
  /** poured concrete with pores, stains and hairline cracks */
  concrete: () => surf('concrete', () => makeSurface(512, (u, v) => {
    const big = fbm(u, v, 4, 5, 2), fine = fbm(u, v, 64, 3, 7);
    const pore = step(0.72, 0.8, fbm(u, v, 90, 2, 33));
    const crack = 1 - step(0, 0.012, Math.abs(fbm(u, v, 5, 4, 91) - 0.5));
    const val = 150 + big * 70 + fine * 25 - pore * 50 - crack * 70;
    return grey(val, big * 0.3 + fine * 0.3 - pore * 0.6 - crack, 0.78 + fine * 0.2);
  }, 3)),
  /** asphalt: coarse aggregate */
  asphalt: () => surf('asphalt', () => makeSurface(512, (u, v) => {
    const agg = fbm(u, v, 100, 2, 6), big = fbm(u, v, 5, 4, 14);
    const stone = step(0.62, 0.72, agg);
    const val = 58 + big * 30 + stone * 28 + agg * 22;
    return grey(val, agg, 0.82 + agg * 0.18 - stone * 0.12);
  }, 2.5)),
  /** packed dirt / gravel yard */
  dirt: () => surf('dirt', () => makeSurface(512, (u, v) => {
    const a = fbm(u, v, 5, 6, 23), b = fbm(u, v, 60, 3, 41);
    const peb = step(0.68, 0.76, fbm(u, v, 45, 2, 62));
    const t = a * 0.6 + b * 0.4;
    return { r: lerp(95, 175, t) + peb * 30, g: lerp(70, 135, t) + peb * 30, b: lerp(45, 95, t) + peb * 32, h: t * 0.7 + peb * 0.5, rough: 0.92 };
  }, 5)),
  /** mown grass */
  grass: () => surf('grass', () => makeSurface(512, (u, v) => {
    const a = fbm(u, v, 6, 5, 71), b = fbm(u * 3, v, 120, 2, 13);
    const dry = step(0.6, 0.85, fbm(u, v, 3, 4, 88));
    const t = a * 0.5 + b * 0.5;
    return { r: lerp(45, 105, t) + dry * 45, g: lerp(85, 150, t) + dry * 15, b: lerp(30, 60, t), h: b, rough: 0.9 };
  }, 4)),
  /** sawn timber planks running along U (tint with material.color) */
  wood: () => surf('wood', () => makeSurface(512, (u, v) => {
    const plank = Math.floor(v * 4);
    const pv = (v * 4) % 1;
    const grain = fbm(u * 0.12 + plank * 0.37, v * 3, 80, 4, 5 + plank);
    const ring = 0.5 + 0.5 * Math.sin((fbm(u * 0.3 + plank * 0.5, v, 6, 3, 60) * 14 + pv * 3) * 6.283);
    const gap = 1 - step(0, 0.035, Math.min(pv, 1 - pv));
    const t = grain * 0.6 + ring * 0.25 + hash(plank, 3, 9) * 0.25;
    return { r: lerp(150, 245, t) * (1 - gap * 0.7), g: lerp(118, 215, t) * (1 - gap * 0.7), b: lerp(80, 165, t) * (1 - gap * 0.7), h: grain * 0.5 - gap, rough: 0.72 + grain * 0.2 };
  }, 3)),
  /** corrugated sheet (ribs along V): warehouse walls, containers, roofs */
  corrugated: () => surf('corrugated', () => makeSurface(256, (u, v) => {
    const rib = 0.5 + 0.5 * Math.sin(u * 6.283 * 8);
    const grime = fbm(u, v, 4, 4, 15);
    const streak = step(0.6, 0.9, fbm(u * 3, v * 0.15, 30, 3, 28));
    const val = 255 * (0.8 + rib * 0.2) * (1 - streak * 0.25 - step(0.6, 0.85, grime) * 0.15);
    return grey(val, rib, 0.5 + streak * 0.3);
  }, 6)),
  /** woven fabric / canvas / blanket */
  fabric: () => surf('fabric', () => makeSurface(256, (u, v) => {
    const wx = 0.5 + 0.5 * Math.sin(u * 6.283 * 64), wy = 0.5 + 0.5 * Math.sin(v * 6.283 * 64);
    const weave = Math.max(wx, wy), fuzz = fbm(u, v, 50, 2, 44);
    return grey(215 + weave * 30 + fuzz * 10, weave * 0.8 + fuzz * 0.2, 0.95);
  }, 3)),
  /** injection-moulded toy plastic: glossy, faint flow marks and scuffs */
  plastic: () => surf('plastic', () => makeSurface(256, (u, v) => {
    const flow = fbm(u * 0.3, v, 10, 3, 66);
    const scuff = step(0.8, 0.83, fbm(u, v * 0.2, 36, 2, 27));
    return grey(255 - scuff * 14 - flow * 8, flow * 0.1 - scuff * 0.2, 0.2 + scuff * 0.35 + flow * 0.08);
  }, 0.35)),
  /** ceramic tiles with grout (bathhouse, kitchen); 4x4 tiles per repeat */
  tile: () => surf('tile', () => makeSurface(512, (u, v) => {
    const tu = (u * 4) % 1, tv = (v * 4) % 1;
    const edge = Math.min(tu, 1 - tu, tv, 1 - tv);
    const grout = 1 - step(0.02, 0.045, edge);
    const tone = hash(Math.floor(u * 4), Math.floor(v * 4), 5) * 14;
    const stain = fbm(u, v, 5, 4, 37);
    const val = lerp(238 + tone - stain * 18, 140 + stain * 30, grout);
    return grey(val, (1 - grout) * (0.9 + step(0.02, 0.09, edge) * 0.1), lerp(0.12, 0.9, grout));
  }, 4)),
  /** brick wall, running bond; 4 courses x 2 bricks per repeat (tint-free: red brick) */
  brick: () => surf('brick', () => makeSurface(512, (u, v) => {
    const row = Math.floor(v * 4);
    const bu = (u * 2 + (row % 2) * 0.5) % 1, bv = (v * 4) % 1;
    const edge = Math.min(bu * 2, (1 - bu) * 2, bv, 1 - bv);
    const mortar = 1 - step(0.04, 0.08, edge);
    const tone = hash(Math.floor(u * 2 + (row % 2) * 0.5), row, 3);
    const n = fbm(u, v, 40, 3, 52);
    return {
      r: lerp(150 + tone * 50 + n * 25, 185, mortar), g: lerp(72 + tone * 25 + n * 20, 180, mortar), b: lerp(55 + tone * 15 + n * 15, 170, mortar),
      h: (1 - mortar) * (0.7 + n * 0.3), rough: 0.88,
    };
  }, 4)),
  /** old linoleum / vinyl floor sheet (장판) with printed wood-ish pattern; tintable */
  lino: () => surf('lino', () => makeSurface(512, (u, v) => {
    const band = fbm(u * 0.1, v, 30, 3, 73);
    const wear = step(0.6, 0.85, fbm(u, v, 3, 4, 49));
    const val = 235 - band * 45 - wear * 25;
    return grey(val, band * 0.08, 0.3 + wear * 0.35);
  }, 0.6)),
  /** sand / playground dirt */
  sand: () => surf('sand', () => makeSurface(512, (u, v) => {
    const a = fbm(u, v, 4, 4, 83), g = fbm(u, v, 128, 2, 29);
    const t = a * 0.5 + g * 0.5;
    return { r: lerp(170, 225, t), g: lerp(145, 200, t), b: lerp(100, 150, t), h: g * 0.6 + a * 0.4, rough: 0.95 };
  }, 3)),
};
export type SurfaceName = keyof typeof surfaces;

export interface MatOpts {
  /** texture repeats per UV unit. With `worldUV` geometry this is repeats per metre. */
  repeat?: number | [number, number];
  roughness?: number;
  metalness?: number;
  /** normal map strength multiplier */
  bump?: number;
  envMapIntensity?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
}

/** A PBR material from a named surface, tinted with `color`. */
export function pbr(surface: SurfaceName, color: THREE.ColorRepresentation = 0xffffff, o: MatOpts = {}) {
  const s = surfaces[surface]();
  const rep = o.repeat ?? 1;
  const [ru, rv] = Array.isArray(rep) ? rep : [rep, rep];
  let { map, normalMap, ormMap } = s;
  if (ru !== 1 || rv !== 1) {
    map = map.clone(); normalMap = normalMap.clone(); ormMap = ormMap.clone();
    for (const t of [map, normalMap, ormMap]) { t.repeat.set(ru, rv); t.needsUpdate = true; }
  }
  const m = new THREE.MeshStandardMaterial({
    color, map, normalMap, roughnessMap: ormMap, metalnessMap: ormMap,
    roughness: o.roughness ?? 1, metalness: o.metalness ?? 1,
    envMapIntensity: o.envMapIntensity ?? 1,
    transparent: !!o.transparent, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide,
  });
  if (surface === 'paint' || surface === 'plastic' || surface === 'fabric' || surface === 'lino' || surface === 'rubber' || surface === 'corrugated') {
    // dielectrics: the ORM blue channel is 0 so metalness stays 0 unless the caller forces a value
    if (o.metalness !== undefined) { m.metalnessMap = null; m.metalness = o.metalness; }
  }
  m.normalScale.setScalar(o.bump ?? 1);
  if (o.emissive !== undefined) { m.emissive.set(o.emissive); m.emissiveIntensity = o.emissiveIntensity ?? 1; }
  return m;
}

/** Shorthand materials used everywhere. */
export const mat = {
  /** clean machine paint (construction yellow, etc.) */
  paint: (c: THREE.ColorRepresentation, o: MatOpts = {}) => pbr('paint', c, { repeat: 0.6, ...o }),
  /** chipped / rusty paint for hard-worked steel */
  wornPaint: (c: THREE.ColorRepresentation, o: MatOpts = {}) => pbr('wornPaint', c, { repeat: 0.5, ...o }),
  steel: (c: THREE.ColorRepresentation = 0xc8ccd2, o: MatOpts = {}) => pbr('metal', c, { repeat: 1, ...o }),
  /** polished hydraulic rod / chrome */
  chrome: () => new THREE.MeshStandardMaterial({ color: 0xf2f4f7, metalness: 1, roughness: 0.08 }),
  rust: (o: MatOpts = {}) => pbr('rust', 0xffffff, { repeat: 1, ...o }),
  rubber: (o: MatOpts = {}) => pbr('rubber', 0x1c1d20, { repeat: 2, ...o }),
  plastic: (c: THREE.ColorRepresentation, o: MatOpts = {}) => pbr('plastic', c, { repeat: 1, ...o }),
  fabric: (c: THREE.ColorRepresentation, o: MatOpts = {}) => pbr('fabric', c, { repeat: 2, ...o }),
  wood: (c: THREE.ColorRepresentation = 0xd8b78a, o: MatOpts = {}) => pbr('wood', c, { repeat: 0.5, ...o }),
  /** cab / window glass: dark, mirror-like, slightly see-through */
  glass: (c: THREE.ColorRepresentation = 0x9fc4d8, opacity = 0.45) =>
    new THREE.MeshStandardMaterial({ color: c, metalness: 0.9, roughness: 0.05, transparent: true, opacity, envMapIntensity: 1.6 }),
  /** lamp lens that glows */
  lamp: (c: THREE.ColorRepresentation, intensity = 2) =>
    new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: intensity, roughness: 0.3 }),
};

// ---------------------------------------------------------------- geometry

/** Box with bevelled edges. Use instead of BoxGeometry for anything bigger than a bolt. */
export function rbox(w: number, h: number, d: number, r = 0.04, seg = 2): THREE.BufferGeometry {
  const rr = Math.min(r, Math.min(w, h, d) * 0.49);
  return new RoundedBoxGeometry(w, h, d, lowSpec ? 1 : seg, rr);
}

/**
 * Re-project UVs from object-space position (box mapping) so 1 UV unit = `metres`. Textures then
 * keep a constant real-world scale on any size of part instead of stretching per face.
 */
export function worldUV<T extends THREE.BufferGeometry>(geo: T, metres = 1): T {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  if (!nor) geo.computeVertexNormals();
  const n = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (ay >= ax && ay >= az) { u = pos.getX(i); v = pos.getZ(i); }
    else if (ax >= az) { u = pos.getZ(i); v = pos.getY(i); }
    else { u = pos.getX(i); v = pos.getY(i); }
    uv[i * 2] = u / metres; uv[i * 2 + 1] = v / metres;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** Bevelled, world-UV'd box mesh in one call. */
export function part(w: number, h: number, d: number, material: THREE.Material, r = 0.04, shadows = true) {
  const m = new THREE.Mesh(worldUV(rbox(w, h, d, r)), material);
  m.castShadow = m.receiveShadow = shadows;
  return m;
}

let treadMaps: SurfaceMaps | null = null;
/**
 * A wheel lying along the X axis: lathe-profiled tyre with rounded shoulders and tread blocks
 * (normal-mapped), dished steel rim, hub and lug nuts.
 */
export function wheel(radius: number, width: number, rimColor: THREE.ColorRepresentation = 0xd9dce0, treadRepeat = 14) {
  const g = new THREE.Group();
  const hw = width / 2, sh = Math.min(width * 0.28, radius * 0.22), rimR = radius * 0.62;
  const prof = [
    new THREE.Vector2(rimR, -hw), new THREE.Vector2(radius - sh, -hw), new THREE.Vector2(radius - sh * 0.3, -hw + sh * 0.3),
    new THREE.Vector2(radius, -hw + sh), new THREE.Vector2(radius, hw - sh), new THREE.Vector2(radius - sh * 0.3, hw - sh * 0.3),
    new THREE.Vector2(radius - sh, hw), new THREE.Vector2(rimR, hw),
  ];
  if (!treadMaps) {
    treadMaps = makeSurface(128, (u, v) => {
      // chevron blocks across the crown (v ~ 0.3..0.7 of the profile), ribs on the sidewall
      const crown = step(0.26, 0.3, v) * (1 - step(0.7, 0.74, v));
      const zig = (u * 2 + Math.abs(v - 0.5) * 1.5) % 1;
      const block = step(0.12, 0.2, zig) * (1 - step(0.82, 0.9, zig));
      const side = 0.5 + 0.5 * Math.sin(v * 6.283 * 10);
      const h = crown * block + (1 - crown) * side * 0.15;
      const val = 200 + h * 45;
      return grey(val, h, 0.85);
    }, 6);
  }
  const tm = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, map: treadMaps.map.clone(), normalMap: treadMaps.normalMap.clone(), roughness: 0.9 });
  for (const t of [tm.map!, tm.normalMap!]) { t.repeat.set(treadRepeat, 1); t.needsUpdate = true; }
  const tyre = new THREE.Mesh(new THREE.LatheGeometry(prof, lowSpec ? 18 : 28), tm);
  tyre.rotation.z = -Math.PI / 2;
  tyre.castShadow = true;
  g.add(tyre);
  const rimM = pbr('metal', rimColor, { roughness: 0.9 });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, width * 0.92, lowSpec ? 14 : 22), rimM);
  rim.rotation.z = Math.PI / 2;
  g.add(rim);
  for (const s of [-1, 1]) {
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.55, rimR * 0.92, width * 0.12, 18), rimM);
    dish.rotation.z = (s * Math.PI) / 2;
    dish.position.x = s * (hw - width * 0.02);
    g.add(dish);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.2, rimR * 0.26, width * 0.14, 12), mat.steel(0x55595f));
    hub.rotation.z = (s * Math.PI) / 2;
    hub.position.x = s * (hw + width * 0.05);
    g.add(hub);
    if (!lowSpec) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const nut = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.05, rimR * 0.05, width * 0.06, 6), mat.steel(0x8a8f96));
        nut.rotation.z = Math.PI / 2;
        nut.position.set(s * (hw + width * 0.04), Math.cos(a) * rimR * 0.42, Math.sin(a) * rimR * 0.42);
        g.add(nut);
      }
    }
  }
  return g;
}

/** Hydraulic cylinder between two points (local to `parent`): painted barrel + chrome rod. Call `update` when ends move. */
export function hydraulic(barrelR: number, color: THREE.ColorRepresentation = 0x2a2c30) {
  const g = new THREE.Group();
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(barrelR, barrelR, 1, 14), mat.paint(color));
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(barrelR * 0.55, barrelR * 0.55, 1, 12), mat.chrome());
  const capA = new THREE.Mesh(new THREE.SphereGeometry(barrelR * 1.25, 10, 8), mat.steel(0x4a4d52));
  const capB = capA.clone();
  barrel.castShadow = rod.castShadow = true;
  g.add(barrel, rod, capA, capB);
  const up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), q = new THREE.Quaternion();
  const update = (a: THREE.Vector3, b: THREE.Vector3, barrelFrac = 0.55) => {
    d.subVectors(b, a);
    const len = d.length() || 1e-3;
    q.setFromUnitVectors(up, d.clone().multiplyScalar(1 / len));
    const bl = Math.min(len * 0.95, Math.max(len * barrelFrac, 0.05));
    barrel.scale.set(1, bl, 1);
    barrel.quaternion.copy(q);
    barrel.position.copy(a).addScaledVector(d, bl / 2 / len);
    rod.scale.set(1, len, 1);
    rod.quaternion.copy(q);
    rod.position.copy(a).addScaledVector(d, 0.5);
    capA.position.copy(a);
    capB.position.copy(b);
  };
  return { group: g, update };
}

/** Text / stripe decal as a texture (transparent background) for plates, stencils and warning labels. */
export function decalTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

/** Flat decal quad; place it ~2 mm off the surface. */
export function decal(tex: THREE.Texture, w: number, h: number, roughness = 0.6) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  return m;
}

/** Soft round contact shadow to ground objects when real shadow maps are off (or to add ambient occlusion). */
let blobTex: THREE.Texture | null = null;
export function contactShadow(w: number, d: number, opacity = 0.45) {
  if (!blobTex) {
    blobTex = decalTexture(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,1)');
      gr.addColorStop(0.6, 'rgba(0,0,0,0.55)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
    });
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false, toneMapped: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

// ---------------------------------------------------------------- lighting / renderer

export interface LookOpts {
  mobile?: boolean;
  shadows?: boolean;
  /** tone-mapping exposure (default 1) */
  exposure?: number;
  /** strength of image-based reflections/ambient (default 0.6; use ~0.15 for night) */
  envIntensity?: number;
  /** 'outdoor' = sky-lit, 'indoor' = warm room, 'night' */
  mood?: 'outdoor' | 'indoor' | 'night';
}

/**
 * One call per game after creating renderer + scene: filmic tone mapping, soft shadows and an
 * environment map so metal, glass and glossy paint actually reflect something.
 * Returns a dispose function.
 */
export function applyLook(renderer: THREE.WebGLRenderer, scene: THREE.Scene, o: LookOpts = {}) {
  lowSpec = !!o.mobile;
  maxAniso = Math.min(o.mobile ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = o.exposure ?? 1;
  if (o.shadows !== undefined) renderer.shadowMap.enabled = o.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  scene.environment = env;
  scene.environmentIntensity = o.envIntensity ?? (o.mood === 'night' ? 0.15 : o.mood === 'indoor' ? 0.5 : 0.6);
  return () => { env.dispose(); if (scene.environment === env) scene.environment = null; };
}

/** Tune a directional "sun" for soft, tight shadows over an area of `extent` metres around its target. */
export function tuneSun(sun: THREE.DirectionalLight, extent: number, mapSize = 2048) {
  sun.castShadow = true;
  const c = sun.shadow.camera;
  c.left = c.bottom = -extent; c.right = c.top = extent;
  c.near = 1; c.far = extent * 6;
  c.updateProjectionMatrix();
  sun.shadow.mapSize.setScalar(lowSpec ? Math.min(1024, mapSize) : mapSize);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
}

/** Gradient sky dome with a sun glow and soft horizon haze; follows the camera. Returns the mesh (add to scene). */
export function skyDome(o: { top?: THREE.ColorRepresentation; horizon?: THREE.ColorRepresentation; ground?: THREE.ColorRepresentation; sunDir?: THREE.Vector3; sunColor?: THREE.ColorRepresentation; stars?: boolean; radius?: number } = {}) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(o.top ?? 0x2f6fc8) }, hor: { value: new THREE.Color(o.horizon ?? 0xbfd9ee) },
      gnd: { value: new THREE.Color(o.ground ?? 0x8f8a80) }, sunDir: { value: (o.sunDir ?? new THREE.Vector3(0.4, 0.7, 0.3)).clone().normalize() },
      sunCol: { value: new THREE.Color(o.sunColor ?? 0xfff3d6) }, stars: { value: o.stars ? 1 : 0 },
    },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader: `varying vec3 d; uniform vec3 top, hor, gnd, sunDir, sunCol; uniform float stars;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec3 n = normalize(d); float y = n.y;
        vec3 c = y > 0.0 ? mix(hor, top, pow(y, 0.42)) : mix(hor, gnd, pow(min(1.0, -y * 6.0), 0.6));
        float s = max(0.0, dot(n, sunDir));
        c += sunCol * (pow(s, 600.0) * 3.0 + pow(s, 12.0) * 0.18);
        if (y > 0.02 && stars < 0.5) { vec2 q = n.xz / (y + 0.25) * 1.6;
          float cl = vn(q) * 0.55 + vn(q * 2.3 + 7.0) * 0.3 + vn(q * 5.1) * 0.15;
          c = mix(c, vec3(1.0), smoothstep(0.55, 0.8, cl) * 0.75 * smoothstep(0.02, 0.25, y)); }
        if (stars > 0.5 && y > 0.0) { vec2 q = floor(n.xz / (y + 0.3) * 140.0); c += vec3(step(0.9965, h21(q))) * y; }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(o.radius ?? 400, 24, 16), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.onBeforeRender = (_r, _s, cam) => { mesh.position.setFromMatrixPosition(cam.matrixWorld); };
  return mesh;
}
