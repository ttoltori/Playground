/** The 1980s living room: lino floor over the terrain, quilts, the wooden door sill, walls, window, furniture, litter. */
import * as THREE from 'three';
import { fbm, surfaces, worldUV, rbox } from '../../platform/gfx';
import { mulberry32 } from '../forklift/rng';
import { Bag, cached, quality, sm, std, textured } from './kit';
import { pointInObs, type HillDef, type Level, type RidgeDef } from './level';
import { calendarTex, jagaeTex, lightPatch, LINO_TILE, linoColor, linoRelief, manualSheet, quiltColor, quiltRelief, wallpaper, windowView } from './textures';

/** grid following the terrain: at(i/nu, j/nv) gives the world x,z and a lift above the ground */
function drape(level: Level, nu: number, nv: number, uvScale: number, at: (u: number, v: number) => [number, number, number]) {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3);
  const uv = new Float32Array((nu + 1) * (nv + 1) * 2);
  let k = 0, m = 0;
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const [x, z, lift] = at(i / nu, j / nv);
      pos[k++] = x; pos[k++] = level.terrain.h(x, z) + lift; pos[k++] = z;
      uv[m++] = x / uvScale; uv[m++] = -z / uvScale;
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // make sure the sheet faces up whichever way the parametrisation runs
  if (geo.attributes.normal.getY(Math.floor((nv / 2)) * (nu + 1) + Math.floor(nu / 2)) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  return geo;
}

function addSheet(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material) {
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = quality.shadows;
  parent.add(m);
  return m;
}

const quiltMat = (pal: number, dim: boolean) => cached(`quilt${pal}`, () => {
  const rel = quiltRelief();
  return new THREE.MeshStandardMaterial({
    map: quiltColor(pal % 3), normalMap: rel.normalMap, roughness: 0.94, color: dim ? 0xd8d0d0 : 0xffffff, envMapIntensity: 0.6,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1,
  });
});
const HEM = [0x7c1f3a, 0x164d52, 0x3e2a62];

function hem(parent: THREE.Object3D, level: Level, pts: [number, number][], pal: number) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, level.terrain.h(x, z) + 0.06, z)), true);
  const m = addSheet(parent, new THREE.TubeGeometry(curve, pts.length * 2, 0.11, 6, true), std(HEM[pal % 3], 0.8));
  m.castShadow = quality.shadows;
}

/** a blanket heaped into a hill (or pooled into a hollow); footprint = the terrain's soft circle */
function hillQuilt(parent: THREE.Object3D, level: Level, a: HillDef) {
  const rings = quality.mobile ? 16 : 30, around = quality.mobile ? 48 : 96;
  const radius = (ang: number) => a.r * (1.005 + 0.012 * Math.sin(ang * 7 + a.x) + 0.008 * Math.sin(ang * 17));
  const geo = drape(level, around, rings, 3, (u, v) => {
    const ang = u * Math.PI * 2, d = v * radius(ang);
    const x = a.x + Math.cos(ang) * d, z = a.z + Math.sin(ang) * d;
    const wr = fbm((x + 60) / 120, (z + 60) / 120, 48, 3, 12);
    const lift = v > 0.999 ? 0.025 : 0.06 + wr * 0.12 * Math.min(1, (1 - v) * 5);
    return [x, z, lift];
  });
  addSheet(parent, geo, quiltMat(a.pal, level.cfg.dim));
  const pts: [number, number][] = [];
  for (let i = 0; i < 64; i++) { const ang = (i / 64) * Math.PI * 2, d = radius(ang); pts.push([a.x + Math.cos(ang) * d, a.z + Math.sin(ang) * d]); }
  hem(parent, level, pts, a.pal);
}

/** a long rolled fold of blanket along a ridge */
function ridgeQuilt(parent: THREE.Object3D, level: Level, r: RidgeDef) {
  const dx = r.x2 - r.x1, dz = r.z2 - r.z1, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  const at = (s: number, c: number): [number, number] => {
    // clamp the rectangle into the capsule around the ridge line
    const t = Math.max(0, Math.min(len, s));
    let ex = s - t, ey = c;
    const d = Math.hypot(ex, ey);
    if (d > r.w) { ex *= r.w / d; ey *= r.w / d; }
    return [r.x1 + ux * (t + ex) - uz * ey, r.z1 + uz * (t + ex) + ux * ey];
  };
  const geo = drape(level, Math.ceil((len + r.w * 2) / 0.45), quality.mobile ? 10 : 16, 3, (u, v) => {
    const [x, z] = at(-r.w + u * (len + r.w * 2), (v - 0.5) * 2 * r.w);
    const wr = fbm((x + 60) / 120, (z + 60) / 120, 56, 3, 25);
    return [x, z, v === 0 || v === 1 ? 0.025 : 0.06 + wr * 0.13];
  });
  addSheet(parent, geo, quiltMat(r.pal, level.cfg.dim));
  const pts: [number, number][] = [];
  const n = 16;
  for (let i = 0; i <= n; i++) pts.push(at((i / n) * len, -r.w));
  for (let i = 1; i < 8; i++) { const a = -Math.PI / 2 + (i / 8) * Math.PI; pts.push(at(len + Math.cos(a) * r.w, Math.sin(a) * r.w)); }
  for (let i = n; i >= 0; i--) pts.push(at((i / n) * len, r.w));
  for (let i = 1; i < 8; i++) { const a = Math.PI / 2 + (i / 8) * Math.PI; pts.push(at(Math.cos(a) * r.w, Math.sin(a) * r.w)); }
  hem(parent, level, pts, r.pal);
}

/** 문지방: a varnished timber sill */
function sill(parent: THREE.Object3D, level: Level, r: RidgeDef) {
  const dx = r.x2 - r.x1, dz = r.z2 - r.z1, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  const geo = drape(level, Math.ceil(len / 0.4), 18, 1, (u, v) => {
    const s = u * len, c = (v - 0.5) * 2 * r.w;
    return [r.x1 + ux * s - uz * c, r.z1 + uz * s + ux * c, v === 0 || v === 1 ? 0.004 : 0.03];
  });
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 22, uv.getY(i) / 8);
  const wood = sm('wood', level.cfg.dim ? 0x9a6436 : 0xac7440, { roughness: 0.5, bump: 0.3 });
  wood.polygonOffset = true;
  wood.polygonOffsetFactor = -2;
  addSheet(parent, geo, wood);
  // grooves where the sliding door runs
  for (const c of [-0.22, 0.22]) {
    const g = drape(level, Math.ceil(len / 0.4), 1, 1, (u, v) => {
      const s = u * len, cc = c + (v - 0.5) * 0.08;
      return [r.x1 + ux * s - uz * cc, r.z1 + uz * s + ux * cc, 0.042];
    });
    addSheet(parent, g, std(0x3a2414, 0.45));
  }
}

/** things lying flat on the floor: model-kit sprues, the instruction sheet, ddakji, screws */
function litter(floor: THREE.Object3D, level: Level) {
  const { hx, hz, seed, start } = level.cfg;
  const rnd = mulberry32(seed * 13 + 5);
  const spot = (r: number): [number, number] | null => {
    for (let k = 0; k < 40; k++) {
      const x = (rnd() - 0.5) * (hx * 2 - 6), z = (rnd() - 0.5) * (hz * 2 - 6);
      if (Math.hypot(x - start.x, z - start.z) < 4) continue;
      if (level.obstacles.some((o) => pointInObs(x, z, o, r + 0.5))) continue;
      if (level.cfg.cat && Math.hypot(x - level.cfg.cat.x, z - level.cfg.cat.z) < 5) continue;
      const flat = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].every(([ax, az]) => Math.abs(level.terrain.h(x + ax, z + az)) < 0.005 && level.terrain.palAt(x + ax, z + az) === -1);
      if (flat) return [x, z];
    }
    return null;
  };
  const b = new Bag();
  const sprueCols = [0x6a7a3a, 0x8c939b, 0x9a8f6a];
  for (let n = 0; n < (quality.mobile ? 2 : 5); n++) {
    const at = spot(2);
    if (!at) continue;
    const [x, z] = at, ry = rnd() * 6.28, m = sm('plastic', sprueCols[n % 3], { roughness: 1.5 });
    const c = Math.cos(ry), s = Math.sin(ry);
    const put = (lx: number, lz: number, w: number, d: number, h = 0.07) => b.box(m, w, h, d, { x: x + lx * c + lz * s, y: h / 2, z: z - lx * s + lz * c, ry }, 0.025);
    for (const lz of [-1.1, 0, 1.1]) put(0, lz, 3, 0.09);
    for (const lx of [-1.5, 1.5]) put(lx, 0, 0.09, 2.3);
    for (let i = 0; i < 9; i++) {
      const lx = -1.2 + (i % 5) * 0.6, lz = (i < 5 ? -0.55 : 0.55);
      put(lx, lz + (i < 5 ? -0.3 : 0.3), 0.04, 0.42, 0.04);
      if (rnd() < 0.72) {
        if (rnd() < 0.5) b.add(m, new THREE.TorusGeometry(0.2, 0.045, 6, 18), { x: x + lx * c + lz * s, y: 0.05, z: z - lx * s + lz * c, rx: Math.PI / 2 });
        else put(lx, lz, 0.18 + rnd() * 0.22, 0.3 + rnd() * 0.18, 0.1);
      }
    }
    put(1.28, 1.24, 0.34, 0.22, 0.08);
  }
  // 딱지
  const paper = [0x2f5aa8, 0xb8352c, 0xe0b020, 0x2e8b57, 0xcbb98e];
  for (let n = 0; n < (quality.mobile ? 4 : 9); n++) {
    const at = spot(0.8);
    if (!at) continue;
    const [x, z] = at, ry = rnd() * 6.28, col = paper[n % paper.length];
    b.box(std(col, 0.75), 1.1, 0.09, 1.1, { x, y: 0.05, z, ry }, 0.02);
    for (let i = 0; i < 4; i++) {
      const a = ry + (i * Math.PI) / 2 + Math.PI / 4;
      b.add(std(paper[(n + 1 + (i % 2)) % paper.length], 0.75), new THREE.CircleGeometry(0.37, 3), { x: x + Math.sin(a) * 0.23, y: 0.097 + i * 0.001, z: z + Math.cos(a) * 0.23, rx: -Math.PI / 2 });
    }
  }
  const steel = std(0xaeb2b6, 0.3, 0.95);
  for (let n = 0; n < (quality.mobile ? 6 : 24); n++) {
    const at = spot(0.3);
    if (!at) continue;
    const ry = rnd() * 6.28;
    b.cyl(steel, 0.045, 0.045, 0.3, { x: at[0], y: 0.045, z: at[1], rz: Math.PI / 2, ry }, 8);
    b.cyl(steel, 0.1, 0.1, 0.05, { x: at[0] + Math.cos(ry) * 0.16, y: 0.1, z: at[1] - Math.sin(ry) * 0.16, rz: Math.PI / 2, ry }, 10);
  }
  const at = spot(3);
  if (at) {
    const sheet = new THREE.PlaneGeometry(3.6, 4.8);
    sheet.rotateX(-Math.PI / 2);
    b.add(textured('manual', manualSheet, { roughness: 0.85 }), sheet, { x: at[0], y: 0.014, z: at[1], ry: rnd() - 0.5 });
  }
  b.build(floor, false, true);
}

export function buildFloor(level: Level): THREE.Mesh {
  const { hx, hz, dim } = level.cfg;
  const cs = 0.7;
  const geo = drape(level, Math.ceil((hx * 2) / cs), Math.ceil((hz * 2) / cs), LINO_TILE, (u, v) => [-hx + u * hx * 2, -hz + v * hz * 2, 0]);
  const rel = linoRelief();
  const lino = cached('lino', () => new THREE.MeshStandardMaterial({
    map: linoColor(), normalMap: rel.normalMap, normalScale: new THREE.Vector2(0.65, 0.65), roughnessMap: rel.ormMap, roughness: 1, color: dim ? 0xcdb8a0 : 0xffffff, envMapIntensity: 0.55,
  }));
  const floor = new THREE.Mesh(geo, lino);
  floor.receiveShadow = quality.shadows;

  // the floor carries on behind the player's edge of the room (the chase camera can look back over it)
  const apron = new THREE.PlaneGeometry(hx * 2, 12);
  apron.rotateX(-Math.PI / 2);
  apron.translate(0, -0.004, hz + 6);
  const uv = apron.attributes.uv, p = apron.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / LINO_TILE, -p.getZ(i) / LINO_TILE);
  addSheet(floor, apron, lino);

  // welded seams where the vinyl sheets overlap
  const seam = cached('seam', () => new THREE.MeshStandardMaterial({ color: 0x7a5220, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -1 }));
  const lip = cached('lip', () => new THREE.MeshStandardMaterial({ color: 0xe8c57e, roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -1 }));
  for (const sx of [-hx * 0.34, hx * 0.42]) {
    for (const [off, w, m] of [[0, 0.07, seam], [0.08, 0.06, lip]] as const) {
      addSheet(floor, drape(level, 1, Math.ceil((hz * 2) / cs), 1, (u, v) => [sx + off + (u - 0.5) * w, -hz + v * hz * 2, 0.008]), m);
    }
  }

  for (const a of level.terrain.hills) hillQuilt(floor, level, a);
  for (const r of level.terrain.ridges) (r.mat === 'wood' ? sill : ridgeQuilt)(floor, level, r);
  litter(floor, level);
  return floor;
}

export function buildRoom(level: Level): THREE.Group {
  const { hx, hz, dim } = level.cfg;
  const g = new THREE.Group();
  const H = 32, back = 12;
  const paperM = cached('wall', () => new THREE.MeshStandardMaterial({ map: wallpaper(dim), normalMap: surfaces.paint().normalMap, roughness: 0.93, envMapIntensity: 0.55 }));
  const wood = sm('wood', dim ? 0x6a4224 : 0x8a5a30, { roughness: 0.45 });
  // [x, z, yaw, width]; side walls run on behind the south edge
  const walls: [number, number, number, number][] = [
    [0, -hz, 0, hx * 2], [0, hz + back, Math.PI, hx * 2], [hx, back / 2, -Math.PI / 2, hz * 2 + back], [-hx, back / 2, Math.PI / 2, hz * 2 + back],
  ];
  const b = new Bag();
  for (const [x, z, ry, w] of walls) {
    const p = new THREE.PlaneGeometry(w, H);
    const uv = p.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 6), uv.getY(i) * (H / 6));
    b.add(paperM, p, { x, y: H / 2, z, ry });
    // skirting board and dado rail: thin, so the tanks never sink into it
    const nx = Math.sin(ry), nz = Math.cos(ry);
    const strip = (y: number, h: number, d: number) => {
      const face = new THREE.PlaneGeometry(w, h);
      b.add(wood, worldUV(face, 2), { x: x + nx * d, y, z: z + nz * d, ry });
      const top = new THREE.PlaneGeometry(w, d);
      top.rotateX(-Math.PI / 2);
      b.add(wood, worldUV(top, 2), { x: x + nx * d * 0.5, y: y + h / 2, z: z + nz * d * 0.5, ry });
    };
    strip(0.65, 1.3, 0.12);
    strip(1.38, 0.16, 0.2);
  }
  const ceil = new THREE.PlaneGeometry(hx * 2, hz * 2 + back);
  ceil.rotateX(Math.PI / 2);
  b.add(std(dim ? 0x8a7a68 : 0xf4ecd8, 0.95), ceil, { y: H, z: back / 2 });

  // ---- window on the north wall, wooden frame, glass and curtains
  const wx = hx * 0.35, wz = -hz;
  const view = new THREE.Mesh(new THREE.PlaneGeometry(15, 11), cached('view', () => new THREE.MeshBasicMaterial({ map: windowView(dim) })));
  view.position.set(wx, 12, wz + 0.04);
  g.add(view);
  const frame = (w: number, h: number, x: number, y: number, d = 0.3) => b.add(wood, worldUV(rbox(w, h, d, 0.08), 2), { x: wx + x, y, z: wz + d / 2 });
  frame(16.2, 0.6, 0, 17.8); frame(16.2, 0.6, 0, 6.2); frame(0.6, 12.2, -7.8, 12); frame(0.6, 12.2, 7.8, 12);
  frame(0.4, 11, 0, 12, 0.22); frame(15, 0.25, 0, 14.6, 0.14); frame(0.14, 11, -3.8, 12, 0.14); frame(0.14, 11, 3.8, 12, 0.14);
  frame(17.4, 0.3, 0, 5.75, 0.45);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(15, 11), cached('pane', () => new THREE.MeshStandardMaterial({ color: 0xbfd8e8, transparent: true, opacity: 0.12, roughness: 0.03, metalness: 0.8, envMapIntensity: 1.5, depthWrite: false })));
  pane.position.set(wx, 12, wz + 0.2);
  g.add(pane);
  const curtainM = cached('curtain', () => new THREE.MeshStandardMaterial({ color: dim ? 0x8a4a3c : 0xc9745a, normalMap: surfaces.fabric().normalMap, roughness: 0.95, side: THREE.DoubleSide }));
  for (const s of [-1, 1]) {
    const c = new THREE.PlaneGeometry(4.6, 15, 40, 8);
    const p = c.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      const gather = 1 - 0.3 * Math.exp(-(((y + 2.5) / 2.2) ** 2));
      p.setXYZ(i, x * gather + s * (1 - gather) * 2, y, Math.sin(x * 5.2 + y * 0.12) * 0.17);
    }
    c.computeVertexNormals();
    b.add(curtainM, c, { x: wx + s * 9.4, y: 11.4, z: wz + 0.45 });
    b.add(std(0xd8b25a, 0.3, 0.7), new THREE.TorusGeometry(1.5, 0.09, 6, 16, Math.PI), { x: wx + s * 9.7, y: 9, z: wz + 0.45, rx: Math.PI / 2 });
  }
  b.cyl(std(0xc7a050, 0.25, 0.9), 0.16, 0.16, 23, { x: wx, y: 19.1, z: wz + 0.45, rz: Math.PI / 2 }, 10);
  for (const s of [-1, 1]) b.add(std(0xc7a050, 0.25, 0.9), new THREE.SphereGeometry(0.34, 12, 8), { x: wx + s * 11.6, y: 19.1, z: wz + 0.45 });

  // warm light falling through the window, draped over whatever is on the floor
  const patch = drape(level, 24, 20, 1, (u, v) => {
    const lx = (u - 0.5) * 15, lz = (v - 0.5) * 11, c = Math.cos(0.25), s = Math.sin(0.25);
    return [wx - 4 + lx * c - lz * s, -hz + 13 + lx * s + lz * c, 0.22];
  });
  const puv = patch.attributes.uv;
  for (let j = 0, n = 0; j <= 20; j++) for (let i = 0; i <= 24; i++, n++) puv.setXY(n, i / 24, j / 20);
  const beam = new THREE.Mesh(patch, cached('beam', () => new THREE.MeshBasicMaterial({ map: lightPatch(dim), transparent: true, opacity: dim ? 0.12 : 0.2, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  beam.renderOrder = 2;
  g.add(beam);

  // ---- 자개장 along the west wall (a shallow relief, inside the wall margin)
  const lacquer = std(0x1d0f0a, 0.16, 0.2), brass = std(0xd0a548, 0.28, 0.95);
  const cz = -hz * 0.15, X = -hx;
  b.box(lacquer, 0.3, 21, 20, { x: X + 0.15, y: 11.6, z: cz }, 0.06);
  b.box(lacquer, 0.45, 0.8, 20.8, { x: X + 0.22, y: 22.4, z: cz }, 0.12);
  b.box(lacquer, 0.45, 1.2, 20.6, { x: X + 0.22, y: 0.6, z: cz }, 0.12);
  const inlay = textured('jagae', jagaeTex, { roughness: 0.2, metalness: 0.1, emissive: 0xffffff, emissiveMap: jagaeTex(), emissiveIntensity: dim ? 0.12 : 0.22 });
  for (let i = 0; i < 4; i++) {
    const z = cz - 7.35 + i * 4.9;
    b.box(lacquer, 0.1, 14.4, 4.5, { x: X + 0.34, y: 13.9, z }, 0.04);
    b.add(inlay, new THREE.PlaneGeometry(3.9, 13.4), { x: X + 0.4, y: 13.9, z, ry: Math.PI / 2 });
    const side = i % 2 ? -1 : 1;
    b.cyl(brass, 0.55, 0.55, 0.06, { x: X + 0.43, y: 13, z: z + side * 1.95, rz: Math.PI / 2 }, 20);
    b.add(brass, new THREE.TorusGeometry(0.4, 0.07, 8, 20), { x: X + 0.52, y: 12.6, z: z + side * 1.95, ry: Math.PI / 2 });
    b.box(lacquer, 0.1, 4.4, 4.5, { x: X + 0.34, y: 4.2, z }, 0.04);
    b.box(brass, 0.08, 0.25, 1.4, { x: X + 0.42, y: 4.9, z }, 0.03);
    for (const [dy, dz] of [[-1.9, -2], [-1.9, 2], [1.9, -2], [1.9, 2]]) b.box(brass, 0.05, 0.5, 0.5, { x: X + 0.4, y: 4.2 + dy, z: z + dz }, 0.02);
  }

  // ---- folding meal table stood against the north wall
  const tx = -hx * 0.45;
  const varnish = sm('wood', 0x9c5a2a, { repeat: 0.3, roughness: 0.35 });
  b.cyl(varnish, 4.6, 4.6, 0.22, { x: tx, y: 4.65, z: wz + 0.12, rx: Math.PI / 2 }, 48);
  b.add(varnish, new THREE.TorusGeometry(4.6, 0.14, 8, 64), { x: tx, y: 4.65, z: wz + 0.24 });
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) b.cyl(wood, 0.2, 0.26, 5.6, { x: tx + k * 2.1, y: 4.65 + s * 0.3, z: wz + 0.42, rz: k * 0.06 * s }, 12);
    b.box(wood, 5, 0.45, 0.2, { x: tx, y: 4.65 + s * 2.6, z: wz + 0.34 }, 0.08);
  }
  // 방석 propped against the walls
  const cushion = (x: number, z: number, ry: number, pal: number) => {
    const geo = new THREE.BoxGeometry(5, 5, 0.34, 16, 16, 1);
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / 2.5, v = p.getY(i) / 2.5;
      const puff = Math.max(0, (1 - u ** 6) * (1 - v ** 6)) * (1 - 0.7 * Math.exp(-(u * u + v * v) * 30));
      p.setZ(i, p.getZ(i) * (0.25 + puff * 0.95));
      uv.setXY(i, p.getX(i) / 3, p.getY(i) / 3);
    }
    geo.computeVertexNormals();
    b.add(quiltMat(pal, dim), geo, { x: x + Math.sin(ry) * 0.2, y: 2.5, z: z + Math.cos(ry) * 0.2, ry });
  };
  cushion(hx * 0.72, wz, 0, 0);
  cushion(hx * 0.72 + 5.3, wz, 0, 2);
  cushion(hx, hz * 0.3, -Math.PI / 2, 1);
  cushion(-hx, hz * 0.68, Math.PI / 2, 0);

  // ---- calendar, clock, switch, socket with its cord
  b.add(textured('cal', calendarTex, { roughness: 0.8 }), new THREE.PlaneGeometry(4, 6), { x: hx - 0.06, y: 9, z: -hz * 0.3, ry: -Math.PI / 2 });
  const clock = textured('clock', () => clockFace(), { roughness: 0.25 });
  const cx = -hx * 0.02;
  b.cyl(varnish, 2.4, 2.4, 0.4, { x: cx, y: 17, z: wz + 0.2, rx: Math.PI / 2 }, 40);
  b.add(clock, new THREE.CircleGeometry(2.05, 40), { x: cx, y: 17, z: wz + 0.41 });
  b.add(std(0xd0a548, 0.28, 0.95), new THREE.TorusGeometry(2.1, 0.12, 8, 48), { x: cx, y: 17, z: wz + 0.42 });
  const white = std(0xf0ead8, 0.35);
  b.box(white, 0.14, 1.5, 1.5, { x: hx - 0.07, y: 3.4, z: -hz * 0.55 }, 0.06);
  for (const dz of [-0.25, 0.25]) b.add(std(0x2a2620, 0.6), new THREE.CircleGeometry(0.11, 10), { x: hx - 0.145, y: 3.4, z: -hz * 0.55 + dz, ry: -Math.PI / 2 });
  b.box(white, 0.3, 0.8, 0.9, { x: hx - 0.28, y: 3.4, z: -hz * 0.55 }, 0.14);
  b.tube(white, [[hx - 0.4, 3.2, -hz * 0.55], [hx - 0.35, 1.7, -hz * 0.55 + 0.6], [hx - 0.3, 0.3, -hz * 0.55 + 1.6], [hx - 0.3, 0.09, -hz * 0.55 + 5]], 0.09, 40);
  b.box(white, 0.14, 1.6, 1.1, { x: -hx + 0.07, y: 10, z: hz * 0.42 }, 0.05);
  b.box(std(0xd8d0bc, 0.3), 0.14, 0.6, 0.4, { x: -hx + 0.16, y: 10, z: hz * 0.42 }, 0.05);

  b.build(g, false, true);
  return g;
}

function clockFace() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f6f0de'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#222'; g.font = 'bold 26px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; g.fillText(String(i), 128 + Math.sin(a) * 100, 128 - Math.cos(a) * 100); }
  g.strokeStyle = '#222'; g.lineCap = 'round';
  for (const [a, l, w] of [[-1.05, 56, 9], [1.9, 82, 5]]) { g.lineWidth = w; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.sin(a) * l, 128 - Math.cos(a) * l); g.stroke(); }
  g.beginPath(); g.arc(128, 128, 8, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
