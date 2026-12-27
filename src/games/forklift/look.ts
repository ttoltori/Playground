/**
 * Forklift-game visual kit: shared materials, forklift-only surfaces (epoxy floor, checker plate,
 * cartons, crates) and geometry helpers that keep the draw-call count low (`bake`).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { decalTexture, fbm, makeSurface, mat, pbr, rbox, worldUV } from '../../platform/gfx';

const once = new Map<string, unknown>();
/** build-once cache (materials / textures are shared by every mesh and every restart) */
export function cached<T>(key: string, make: () => T): T {
  if (!once.has(key)) once.set(key, make());
  return once.get(key) as T;
}

const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);

/** painted steel in any colour, cached */
export const paint = (c: number, rough = 1) => cached(`paint${c}/${rough}`, () => mat.paint(c, { repeat: 0.7, roughness: rough }));
export const worn = (c: number) => cached(`worn${c}`, () => mat.wornPaint(c, { repeat: 0.45 }));
export const flat = (c: number, roughness = 0.6, metalness = 0) => cached(`flat${c}/${roughness}/${metalness}`, () => std({ color: c, roughness, metalness }));
export const glow = (c: number, i = 1.5) => cached(`glow${c}/${i}`, () => mat.lamp(c, i));
export const rubberM = () => cached('rubber', () => mat.rubber());
export const steelM = () => cached('steel', () => mat.steel(0xa9aeb5));
export const darkSteelM = () => cached('darksteel', () => mat.steel(0x565b63, { roughness: 1.15 }));
export const chromeM = () => cached('chrome', () => mat.chrome());
export const concreteM = () => cached('concrete', () => pbr('concrete', 0xc9c6bf, { repeat: 0.35 }));
export const woodM = (tone = 0) => cached(`wood${tone}`, () => mat.wood([0xd9b888, 0xc7a272, 0xb39268][tone], { repeat: 0.9 }));
export const glassM = () => cached('glass', () => mat.glass(0x8fb6c8, 0.55));

// ---------------------------------------------------------------- textures

const mix = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));

/** sealed warehouse floor: mottled epoxy over concrete with scuffs and saw-cut joints (one tile = 6 m) */
export const epoxyM = () => cached('epoxy', () => {
  const s = makeSurface(512, (u, v) => {
    const big = fbm(u, v, 3, 5, 201), fine = fbm(u, v, 90, 2, 202);
    const scuff = Math.max(0, fbm(u, v, 8, 4, 203) - 0.55) * 3;
    const joint = Math.min(u, 1 - u, v, 1 - v) < 0.0035 ? 1 : 0;
    const val = 0.82 + big * 0.34 + (fine - 0.5) * 0.14 - scuff * 0.14 - joint * 0.42;
    return { r: 96 * val, g: 112 * val, b: 106 * val, h: fine * 0.12 - joint, rough: mix(0.36, 0.75, scuff + big * 0.25 + joint) };
  }, 1.5);
  for (const t of [s.map, s.normalMap, s.ormMap]) t.repeat.set(1 / 6, 1 / 6);
  return std({ map: s.map, normalMap: s.normalMap, roughnessMap: s.ormMap, roughness: 1, metalness: 0, envMapIntensity: 0.7 });
});

export const asphaltM = () => cached('asphalt', () => pbr('asphalt', 0xb4b6ba, { repeat: 0.22, bump: 0.8 }));
export const groundM = () => cached('outer', () => pbr('dirt', 0x8d8a7e, { repeat: 0.12 }));

/** steel chequer plate (ramps, floor boards) */
export const checkerM = () => cached('checker', () => {
  const s = makeSurface(256, (u, v) => {
    const cu = (u * 6) % 1, cv = (v * 6) % 1;
    const odd = (Math.floor(u * 6) + Math.floor(v * 6)) % 2;
    const a = odd ? cu - 0.5 : cv - 0.5, b = odd ? cv - 0.5 : cu - 0.5;
    const bar = (a / 0.36) ** 2 + (b / 0.11) ** 2 < 1 ? 1 : 0;
    const dirt = fbm(u, v, 4, 4, 210);
    const val = 120 + bar * 55 + dirt * 60;
    return { r: val, g: val, b: val + 4, h: bar, rough: 0.55 - bar * 0.2 + dirt * 0.2, metal: 0.8 };
  }, 3);
  return std({ map: s.map, normalMap: s.normalMap, roughnessMap: s.ormMap, metalnessMap: s.ormMap, roughness: 1, metalness: 1 });
});

function noiseDots(g: CanvasRenderingContext2D, w: number, h: number, n: number, a: number) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${a * Math.random()})` : `rgba(255,255,255,${a * Math.random()})`;
    g.fillRect(Math.random() * w, Math.random() * h, 2, 1 + Math.random() * 2);
  }
}

function barcode(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.fillStyle = '#111';
  for (let i = x; i < x + w; i += 2 + Math.random() * 4) g.fillRect(i, y, 1 + Math.random() * 2, h);
}

/** printed corrugated-cardboard carton faces */
export const cartonM = (variant: number) => cached(`carton${variant % 3}`, () => {
  const v = variant % 3;
  const map = decalTexture(256, 256, (g) => {
    g.fillStyle = ['#bc8b53', '#a97c4a', '#c89c66'][v];
    g.fillRect(0, 0, 256, 256);
    noiseDots(g, 256, 256, 1600, 0.09);
    // edges / flaps
    g.strokeStyle = 'rgba(70,40,10,0.45)';
    g.lineWidth = 5;
    g.strokeRect(2, 2, 252, 252);
    g.fillStyle = 'rgba(70,40,10,0.35)';
    g.fillRect(0, 30, 256, 2);
    // packing tape
    g.fillStyle = v === 2 ? 'rgba(40,90,170,0.7)' : 'rgba(226,203,150,0.85)';
    g.fillRect(108, 0, 40, 76);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(112, 0, 6, 76);
    // shipping label
    g.fillStyle = '#f4f1e8';
    g.fillRect(26, 138, 108, 76);
    g.fillStyle = '#222';
    g.font = 'bold 14px sans-serif';
    g.fillText(['대지물류 DJ-42', '한빛상사 HB-07', '금강식품 GG-19'][v], 32, 156);
    g.fillRect(32, 162, 90, 2);
    barcode(g, 32, 172, 94, 32);
    // handling marks
    g.strokeStyle = g.fillStyle = 'rgba(30,20,10,0.75)';
    g.lineWidth = 5;
    for (const x of [172, 206]) {
      g.beginPath();
      g.moveTo(x, 205);
      g.lineTo(x, 165);
      g.stroke();
      g.beginPath();
      g.moveTo(x - 11, 172);
      g.lineTo(x, 154);
      g.lineTo(x + 11, 172);
      g.fill();
    }
    g.fillRect(160, 210, 60, 5);
    g.font = 'bold 20px sans-serif';
    g.fillText(['취급주의', '적재 4단', 'KEEP DRY'][v], 150, 112);
  });
  return std({ map, roughness: 0.86 });
});

/** stencilled plywood crate (the whisky) */
export const crateM = (stencil: boolean) => cached(`crate${stencil}`, () => {
  const map = decalTexture(256, 256, (g) => {
    for (let i = 0; i < 5; i++) {
      g.fillStyle = ['#a8753f', '#9a6a37', '#b07d46'][i % 3];
      g.fillRect(0, i * 52, 256, 52);
      g.fillStyle = 'rgba(40,20,5,0.7)';
      g.fillRect(0, i * 52, 256, 3);
    }
    g.strokeStyle = 'rgba(70,35,5,0.28)';
    for (let i = 0; i < 130; i++) {
      const y = Math.random() * 256, x = Math.random() * 256;
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x + 30, y - 3, x + 60, y + 3, x + 90, y);
      g.stroke();
    }
    noiseDots(g, 256, 256, 900, 0.1);
    if (!stencil) return;
    g.fillStyle = 'rgba(190,20,25,0.92)';
    g.textAlign = 'center';
    g.font = 'bold 46px sans-serif';
    g.fillText('깨짐주의', 128, 96);
    g.font = 'bold 28px sans-serif';
    g.fillText('PREMIUM WHISKY', 128, 144);
    g.fillText('FRAGILE ▲▲', 128, 190);
    g.lineWidth = 6;
    g.strokeStyle = g.fillStyle;
    g.strokeRect(22, 44, 212, 170);
  });
  return std({ map, roughness: 0.75 });
});

/** stretch film: barely-there, glossy, wrinkled */
export const wrapM = () => cached('wrap', () => {
  const s = makeSurface(256, (u, v) => {
    const h = fbm(u * 0.4, v * 3, 12, 4, 230) + 0.3 * fbm(u, v, 30, 2, 231);
    return { r: 235, g: 244, b: 255, h, rough: 0.12 };
  }, 4);
  return std({ color: 0xdfeeff, normalMap: s.normalMap, roughness: 0.14, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.8 });
});

/** black/yellow chevrons, 1 repeat = 0.5 m, slightly scuffed */
export const hazardM = () => cached('hazard', () => {
  const map = decalTexture(128, 128, (g) => {
    g.fillStyle = '#e8b800';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#16161a';
    for (let x = -128; x < 256; x += 64) {
      g.beginPath();
      g.moveTo(x, 128);
      g.lineTo(x + 32, 128);
      g.lineTo(x + 160, 0);
      g.lineTo(x + 128, 0);
      g.fill();
    }
    noiseDots(g, 128, 128, 700, 0.25);
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  return std({ map, roughness: 0.55 });
});

/** slotted rack upright paint */
export const uprightM = () => cached('upright', () => {
  const map = decalTexture(64, 64, (g) => {
    g.fillStyle = '#2458b4';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#0a1733';
    for (const x of [14, 42]) {
      g.fillRect(x, 8, 7, 14);
      g.fillRect(x, 40, 7, 14);
    }
    noiseDots(g, 64, 64, 200, 0.12);
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(10, 10);
  return std({ map, roughness: 0.45, metalness: 0.35 });
});

/** galvanised wire-mesh shelf deck (cut-out) */
export const meshDeckM = () => cached('meshdeck', () => {
  const map = decalTexture(64, 64, (g) => {
    g.strokeStyle = '#b9bec6';
    g.lineWidth = 6;
    g.strokeRect(0, 0, 64, 64);
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(32, 0);
    g.lineTo(32, 64);
    g.stroke();
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(7, 7);
  return std({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.6 });
});

/** text plate / stencil material */
export function labelM(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  return cached('label/' + key, () => std({ map: decalTexture(w, h, draw), transparent: true, roughness: 0.45, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 }));
}

export function label(m: THREE.Material, w: number, h: number, x: number, y: number, z: number, ry = 0) {
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  p.position.set(x, y, z);
  p.rotation.y = ry;
  p.receiveShadow = true;
  return p;
}

// ---------------------------------------------------------------- geometry

function place(m: THREE.Mesh, x: number, y: number, z: number) {
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** bevelled, world-UV'd block */
export function rb(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, r = 0.02) {
  return place(new THREE.Mesh(worldUV(rbox(w, h, d, r, 1)), m), x, y, z);
}
/** sharp world-UV'd block, for thin stock where a bevel would be invisible */
export function bx(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  return place(new THREE.Mesh(worldUV(new THREE.BoxGeometry(w, h, d)), m), x, y, z);
}
/** cylinder; axis 'x' | 'y' | 'z' */
export function cyl(r: number, len: number, m: THREE.Material, x = 0, y = 0, z = 0, axis: 'x' | 'y' | 'z' = 'y', seg = 12, r2 = r) {
  const g = new THREE.CylinderGeometry(r, r2, len, seg);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  else if (axis === 'z') g.rotateX(Math.PI / 2);
  return place(new THREE.Mesh(g, m), x, y, z);
}
/** straight round bar between two points */
export function rod(a: [number, number, number], b: [number, number, number], r: number, m: THREE.Material, seg = 6) {
  const va = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(va);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  const mesh = new THREE.Mesh(g, m);
  return place(mesh, va.x + (d.x * len) / 2, va.y + (d.y * len) / 2, va.z + (d.z * len) / 2);
}
export function hose(pts: [number, number, number][], r: number, m: THREE.Material) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  return place(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, r, 6), m), 0, 0, 0);
}

/**
 * Side-view profile (points are [z, y]) extruded across X from x0 to x1, with a small bevel.
 */
export function profile(pts: [number, number][], x0: number, x1: number, m: THREE.Material, bevel = 0.025) {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, {
    depth: x1 - x0 - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 10,
  });
  // shape x -> world z, extrude z -> world x
  g.rotateY(-Math.PI / 2);
  g.translate(x1 - bevel, 0, 0);
  return place(new THREE.Mesh(worldUV(g), m), 0, 0, 0);
}

/** trapezoid-corrugated sheet in the XY plane, ribs vertical, facing +Z */
export function ribbed(len: number, h: number, pitch = 0.3, depth = 0.04) {
  const n = Math.max(1, Math.round(len / pitch));
  const p = len / n;
  const xs: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + i * p;
    xs.push([x, 0], [x + p * 0.3, 0], [x + p * 0.45, depth], [x + p * 0.85, depth]);
  }
  xs.push([len / 2, 0]);
  const pos: number[] = [], uv: number[] = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const [ax, az] = xs[i], [bx_, bz] = xs[i + 1];
    const v = [[ax, -h / 2, az], [bx_, -h / 2, bz], [bx_, h / 2, bz], [ax, -h / 2, az], [bx_, h / 2, bz], [ax, h / 2, az]];
    for (const [x, y, z] of v) {
      pos.push(x, y, z);
      uv.push(x, y);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function sheet(len: number, h: number, m: THREE.Material, x: number, y: number, z: number, ry = 0, pitch = 0.3, depth = 0.04) {
  const mesh = place(new THREE.Mesh(ribbed(len, h, pitch, depth), m), x, y, z);
  mesh.rotation.y = ry;
  return mesh;
}

const matKey = (m: THREE.Material) => {
  const s = m as THREE.MeshStandardMaterial;
  return [m.type, s.color?.getHex(), s.map?.source.uuid, s.map?.repeat.x, s.roughness, s.metalness, s.emissive?.getHex(), s.opacity].join();
};

/**
 * Merge every mesh under `root` that shares a material into one mesh (in root space). Call on parts
 * that never move relative to each other; meshes with `userData.keep` are left alone.
 */
export function bake<T extends THREE.Object3D>(root: T): T {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const buckets = new Map<string, { m: THREE.Material; cast: boolean; geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh === (root as THREE.Object3D) || mesh.userData.keep || Array.isArray(mesh.material)) return;
    const m = mesh.material as THREE.Material;
    const key = matKey(m) + mesh.castShadow;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { m, cast: mesh.castShadow, geos: [], meshes: [] }));
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    g.clearGroups();
    g.applyMatrix4(inv.clone().multiply(mesh.matrixWorld));
    b.geos.push(g);
    b.meshes.push(mesh);
  });
  for (const b of buckets.values()) {
    for (const mesh of b.meshes) mesh.removeFromParent();
    const merged = new THREE.Mesh(mergeGeometries(b.geos), b.m);
    merged.castShadow = b.cast;
    merged.receiveShadow = true;
    root.add(merged);
    for (const g of b.geos) g.dispose();
  }
  return root;
}
