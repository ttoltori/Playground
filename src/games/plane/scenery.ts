/** Yard scenery for the plane game: buildings, street furniture, plane trees, people, hills. */
import * as THREE from 'three';
import { mat, pbr, rbox } from '../../platform/gfx';
import { Batch, V, barkSurface, canvasTex, facadeSurface, labelTex, rod, surfMat, tint } from './art';
import { mulberry, type Solid, type Tree } from './levels';

export function yardMaterials() {
  return {
    school: surfMat(facadeSurface('school')),
    apt: surfMat(facadeSurface('apt')),
    house: [0xe8c9a0, 0xc4d2c0, 0xf0ece0, 0xb9c8d8].map((c) => surfMat(facadeSurface('house'), [1, 1], { color: c })),
    brick: pbr('brick', 0xffffff, { repeat: 0.9 }),
    concrete: pbr('concrete', 0xd8d4ca, { repeat: 0.45 }),
    coping: pbr('concrete', 0xaaa79f, { repeat: 0.8 }),
    roof: pbr('concrete', 0x8fa89a, { repeat: 0.25 }),
    cornice: mat.paint(0xe9e2cf),
    redTrim: mat.paint(0xb4533a),
    white: mat.paint(0xf4f4f0),
    red: mat.paint(0xb71c1c),
    steel: mat.steel(0xc6cad0),
    darkSteel: mat.steel(0x6d737c),
    chrome: mat.chrome(),
    gold: new THREE.MeshStandardMaterial({ color: 0xe8b830, metalness: 1, roughness: 0.22 }),
    wood: mat.wood(0xc99a62, { repeat: 0.8 }),
    tank: mat.plastic(0x1f7fa8, { repeat: 0.5 }),
    door: mat.wornPaint(0x7b8c6a),
    awning: mat.fabric(0x2a6fc4, { side: THREE.DoubleSide }),
    awningW: mat.fabric(0xf2f0e8, { side: THREE.DoubleSide }),
    glass: new THREE.MeshStandardMaterial({ color: 0x5d7f95, metalness: 0.8, roughness: 0.08 }),
    toys: [0xff7043, 0x66bb6a, 0x42a5f5, 0xffee58, 0xab47bc].map((c) => mat.plastic(c)),
  };
}
export type YardMats = ReturnType<typeof yardMaterials>;

/** building shell: walls with whole bays / storeys of the facade texture, a roof slab */
function shell(b: Batch, s: Solid, wall: THREE.Material, roof: THREE.Material, bay: number, storey: number) {
  const w = s.x1 - s.x0;
  const h = s.y1 - s.y0;
  const d = s.z1 - s.z0;
  const cx = (s.x0 + s.x1) / 2;
  const cz = (s.z0 + s.z1) / 2;
  const floors = Math.max(1, Math.round(h / storey));
  const face = (len: number, x: number, z: number, ry: number) => {
    const g = new THREE.PlaneGeometry(len, h);
    const uv = g.attributes.uv!;
    const bays = Math.max(1, Math.round(len / bay));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * bays, uv.getY(i) * floors);
    b.add(g, wall, x, h / 2, z, 0, ry);
    g.dispose();
  };
  face(d, s.x1, cz, Math.PI / 2);
  face(d, s.x0, cz, -Math.PI / 2);
  face(w, cx, s.z1, 0);
  face(w, cx, s.z0, Math.PI);
  b.add(new THREE.PlaneGeometry(w, d), roof, cx, h, cz, -Math.PI / 2, 0, 0, 1);
  return { w, h, d, cx, cz, floors };
}

function parapet(b: Batch, s: Solid, m: THREE.Material, hh = 0.5, t = 0.3) {
  const cx = (s.x0 + s.x1) / 2;
  const cz = (s.z0 + s.z1) / 2;
  const w = s.x1 - s.x0;
  const d = s.z1 - s.z0;
  for (const z of [s.z0, s.z1]) b.add(rbox(w + t, hh, t, 0.04), m, cx, s.y1 + hh / 2, z, 0, 0, 0, 1);
  for (const x of [s.x0, s.x1]) b.add(rbox(t, hh, d, 0.04), m, x, s.y1 + hh / 2, cz, 0, 0, 0, 1);
}

function sign(parent: THREE.Object3D, text: string, bg: string, w: number, h: number, x: number, y: number, z: number, ry: number) {
  const t = labelTex(text, '#fff', 'bold 76px "Black Han Sans", sans-serif', Math.round((128 * w) / h), 128, bg);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.12 }));
  m.position.set(x, y, z);
  m.rotation.y = ry;
  parent.add(m);
}

function goalNet(parent: THREE.Object3D, b: Batch, M: YardMats) {
  const t = canvasTex(64, 64, (g) => {
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 6;
    g.strokeRect(0, 0, 64, 64);
  }, [1, 1]);
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false, emissive: 0x555555, emissiveMap: t });
  const net = (w: number, h: number, x: number, y: number, z: number, rx: number, ry: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 0.22, (uv.getY(i) * h) / 0.22);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, 0);
    parent.add(mesh);
  };
  // goal mouth faces +z (the thrower); the net hangs behind, toward -z
  net(7.3, 1.5, 0, 2.37, -63.75, -Math.PI / 2, 0);
  net(7.3, 2.63, 0, 1.2, -64.9, -0.33, 0);
  for (const sx of [-1, 1]) {
    net(1.5, 2.4, sx * 3.65, 1.2, -63.75, 0, Math.PI / 2);
    b.add(rod(V(sx * 3.65, 2.37, -63), V(sx * 3.65, 2.37, -64.5), 0.04), M.white);
    b.add(rod(V(sx * 3.65, 2.37, -64.5), V(sx * 3.65, 0, -65.35), 0.04), M.white);
  }
  b.add(rod(V(-3.65, 2.37, -64.5), V(3.65, 2.37, -64.5), 0.04), M.white);
}

/** visuals for one collision box; static geometry goes into `b` */
export function addSolid(parent: THREE.Object3D, b: Batch, M: YardMats, solid: Solid) {
  // the side "fences" are stored inverted (never collided, never visible): leave them out
  if (solid.kind === 'fence' && solid.z0 > solid.z1) return;
  // some big blocks are stored with z0 > z1: build the visuals from ordered bounds
  const s: Solid = { ...solid, z0: Math.min(solid.z0, solid.z1), z1: Math.max(solid.z0, solid.z1) };
  const w = s.x1 - s.x0;
  const h = s.y1 - s.y0;
  const d = s.z1 - s.z0;
  const cx = (s.x0 + s.x1) / 2;
  const cy = (s.y0 + s.y1) / 2;
  const cz = (s.z0 + s.z1) / 2;
  switch (s.kind) {
    case 'bar': {
      // 철봉: chrome-worn steel tube on concrete footings
      if (h > w) {
        b.add(new THREE.CylinderGeometry(0.075, 0.08, h, 14), M.darkSteel, cx, cy, cz);
        b.add(new THREE.SphereGeometry(0.095, 12, 8), M.red, cx, s.y1, cz);
        b.add(new THREE.CylinderGeometry(0.2, 0.26, 0.12, 14), M.coping, cx, 0.06, cz, 0, 0, 0, 1);
      } else {
        b.add(new THREE.CylinderGeometry(0.045, 0.045, w, 14), M.chrome, cx, cy, cz, 0, 0, Math.PI / 2);
        for (const x of [s.x0, s.x1]) b.add(new THREE.CylinderGeometry(0.095, 0.095, 0.16, 12), M.darkSteel, x, cy, cz, 0, 0, Math.PI / 2);
        // sand pit border underneath
        for (const z of [-1.2, 1.2]) b.add(rbox(w + 1.4, 0.1, 0.18, 0.04), M.wood, cx, 0.05, cz + z, 0, 0, 0, 1);
        for (const sx of [-1, 1]) b.add(rbox(0.18, 0.1, 2.58, 0.04), M.wood, cx + sx * (w / 2 + 0.7), 0.05, cz, 0, 0, 0, 1);
      }
      break;
    }
    case 'stand': {
      // 구령대: concrete platform, steps, railing and a microphone
      b.add(rbox(w, h, d, 0.05), M.concrete, cx, cy, cz, 0, 0, 0, 1);
      b.add(rbox(w + 0.12, 0.12, d + 0.12, 0.04), M.coping, cx, h + 0.03, cz, 0, 0, 0, 1);
      b.add(rbox(w, 0.5, 0.07, 0.02), M.red, cx, h + 0.34, s.z0 + 0.1);
      for (let i = 0; i < 4; i++) b.add(rbox(0.35, h - i * 0.32, 2, 0.03), M.concrete, s.x0 - 0.18 - i * 0.35, (h - i * 0.32) / 2, cz, 0, 0, 0, 1);
      for (let x = s.x0 + 0.1; x <= s.x1; x += (w - 0.2) / 6) b.add(rod(V(x, h, s.z1 - 0.1), V(x, h + 0.5, s.z1 - 0.1), 0.025), M.chrome);
      b.add(rod(V(s.x0 + 0.1, h + 0.5, s.z1 - 0.1), V(s.x1 - 0.1, h + 0.5, s.z1 - 0.1), 0.035), M.chrome);
      b.add(rod(V(cx, h, cz), V(cx, h + 0.75, cz + 0.05), 0.02), M.darkSteel);
      b.add(new THREE.SphereGeometry(0.07, 10, 8), M.darkSteel, cx, h + 0.8, cz + 0.06);
      break;
    }
    case 'goal': {
      if (h > w) b.add(new THREE.CylinderGeometry(0.075, 0.075, h, 16), M.white, cx, cy, cz);
      else {
        b.add(new THREE.CylinderGeometry(0.07, 0.07, w, 16), M.white, cx, cy, cz, 0, 0, Math.PI / 2);
        goalNet(parent, b, M);
      }
      break;
    }
    case 'pole': {
      b.add(new THREE.CylinderGeometry(0.07, 0.15, h, 18), M.steel, cx, cy, cz);
      b.add(new THREE.SphereGeometry(0.2, 18, 14), M.gold, cx, h + 0.18, cz);
      b.add(rod(V(cx + 0.15, 1.2, cz), V(cx + 0.09, h - 0.2, cz), 0.008, 4), M.white);
      for (let i = 0; i < 3; i++) b.add(rbox(1.6 - i * 0.4, 0.18, 1.6 - i * 0.4, 0.04), M.coping, cx, 0.09 + i * 0.18, cz, 0, 0, 0, 1);
      break;
    }
    case 'building': {
      const r = shell(b, s, M.school, M.roof, 3, 4);
      for (let f = 1; f <= r.floors; f++) b.add(rbox(0.5, 0.22, d + 0.3, 0.05), M.cornice, s.x1, (f * h) / r.floors, cz);
      for (let z = s.z0; z <= s.z1 + 0.1; z += d / Math.round(d / 12)) b.add(rbox(0.4, h, 0.55, 0.05), M.cornice, s.x1 + 0.06, h / 2, z);
      parapet(b, s, M.redTrim, 0.8, 0.5);
      // rooftop stair house + water tank
      b.add(rbox(5, 2.6, 7, 0.1), M.concrete, cx, h + 1.3, cz + 10, 0, 0, 0, 1);
      b.add(new THREE.CylinderGeometry(1.5, 1.5, 2, 20), M.tank, cx, h + 1.4, cz - 12);
      // entrance porch with clock
      const ez = cz + 24;
      b.add(rbox(3, 0.3, 9, 0.08), M.cornice, s.x1 + 1.4, 3.9, ez);
      for (const dz of [-4, -1.4, 1.4, 4]) b.add(new THREE.CylinderGeometry(0.18, 0.2, 3.9, 16), M.white, s.x1 + 2.6, 1.95, ez + dz);
      for (let i = 0; i < 3; i++) b.add(rbox(3.6 - i * 0.5, 0.16, 9.6 - i * 0.5, 0.03), M.coping, s.x1 + 1.5, 0.08 + i * 0.14, ez, 0, 0, 0, 1);
      for (const dz of [-1.3, 1.3]) b.add(rbox(0.1, 3, 2.4, 0.03), M.glass, s.x1 + 0.08, 1.9, ez + dz);
      const clock = canvasTex(128, 128, (g) => {
        g.fillStyle = '#fbfaf4';
        g.beginPath();
        g.arc(64, 64, 60, 0, 7);
        g.fill();
        g.strokeStyle = '#333';
        g.lineWidth = 7;
        g.stroke();
        g.lineWidth = 5;
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6;
          g.beginPath();
          g.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46);
          g.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54);
          g.stroke();
        }
        g.beginPath();
        g.moveTo(40, 50);
        g.lineTo(64, 64);
        g.lineTo(64, 24);
        g.stroke();
      });
      const cm = new THREE.Mesh(new THREE.CircleGeometry(1.1, 32), new THREE.MeshStandardMaterial({ map: clock, roughness: 0.2 }));
      cm.position.set(s.x1 + 0.3, h - 1.8, ez - 9.5);
      cm.rotation.y = Math.PI / 2;
      parent.add(cm);
      sign(parent, '명랑초등학교', '#2e5aa8', 13, 2, s.x1 + 0.35, h - 1.8, ez, Math.PI / 2);
      break;
    }
    case 'apt': {
      const r = shell(b, s, M.apt, M.roof, 4.2, 2.8);
      parapet(b, s, M.cornice, 0.9, 0.4);
      b.add(rbox(6, 3, Math.min(8, d * 0.6), 0.1), M.concrete, cx, h + 1.5, cz, 0, 0, 0, 1);
      if (s.x0 > 0) {
        for (let f = 1; f < r.floors; f++) b.add(rbox(0.35, 0.16, d, 0.04), M.cornice, s.x0 - 0.1, (f * h) / r.floors, cz);
        sign(parent, `${105 + (Math.round(Math.abs(cz)) % 9)}동`, '#1565c0', 6, 2.4, s.x0 - 0.35, h - 3, cz, -Math.PI / 2);
      }
      break;
    }
    case 'fence': {
      const len = Math.max(w, d);
      const alongZ = d > w;
      const t = canvasTex(64, 64, (g) => {
        g.strokeStyle = '#8fae94';
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(64, 64);
        g.moveTo(64, 0);
        g.lineTo(0, 64);
        g.stroke();
      }, [len / 0.28, h / 0.28]);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, h - 0.2), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.12, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.45 }));
      m.position.set(cx, cy, cz);
      if (alongZ) m.rotation.y = Math.PI / 2;
      parent.add(m);
      const n = Math.round(len / 3);
      for (let i = 0; i <= n; i++) {
        const o = -len / 2 + (len * i) / n;
        const x = alongZ ? cx : cx + o;
        const z = alongZ ? cz + o : cz;
        b.add(new THREE.CylinderGeometry(0.06, 0.06, h, 8), M.door, x, h / 2, z);
        b.add(new THREE.SphereGeometry(0.085, 8, 6), M.door, x, h, z);
      }
      for (const y of [h - 0.08, 0.2]) b.add(new THREE.CylinderGeometry(0.04, 0.04, len, 8), M.door, cx, y, cz, alongZ ? Math.PI / 2 : 0, 0, alongZ ? 0 : Math.PI / 2);
      break;
    }
    case 'wall': {
      b.add(rbox(w, h - 0.14, d, 0.03), M.brick, cx, (h - 0.14) / 2, cz, 0, 0, 0, 1);
      b.add(rbox(w + 0.1, 0.16, d + 0.16, 0.05), M.coping, cx, h - 0.07, cz, 0, 0, 0, 1);
      for (let x = s.x0; x <= s.x1; x += 4) b.add(rbox(0.5, h, d + 0.2, 0.05), M.concrete, x, h / 2, cz, 0, 0, 0, 1);
      break;
    }
    case 'shop': {
      b.add(rbox(w, h, d, 0.06), M.brick, cx, cy, cz, 0, 0, 0, 1);
      parapet(b, s, M.coping, 0.35, 0.3);
      sign(parent, '문방구', '#d32f2f', 7, 1.4, cx, h - 0.75, s.z1 + 0.06, 0);
      b.add(rbox(w - 0.8, 2.6, 0.08, 0.02), M.glass, cx, 1.45, s.z1 + 0.04);
      for (let i = 0; i <= 4; i++) b.add(rbox(0.12, 2.7, 0.16, 0.02), M.cornice, s.x0 + 0.4 + (i * (w - 0.8)) / 4, 1.45, s.z1 + 0.08);
      for (let i = 0; i < 10; i++) b.add(rbox(w / 10, 0.07, 1.5, 0.02), i % 2 ? M.awningW : M.awning, s.x0 + (i + 0.5) * (w / 10), 3.2, s.z1 + 0.7, 0.28);
      b.add(rbox(w - 1, 0.1, 0.8, 0.02), M.wood, cx, 0.75, s.z1 + 0.6, 0, 0, 0, 1);
      for (let i = 0; i < 24; i++) {
        const x = s.x0 + 0.8 + (i % 12) * ((w - 1.6) / 11);
        b.add(rbox(0.36, 0.22 + (i % 3) * 0.1, 0.3, 0.05), M.toys[i % M.toys.length]!, x, 0.92 + (i % 3) * 0.05, s.z1 + 0.4 + Math.floor(i / 12) * 0.35);
      }
      break;
    }
    case 'house': {
      const k = Math.floor(Math.abs(cx + cz) * 3) % 4;
      shell(b, s, M.house[k]!, M.roof, 3.2, 3);
      parapet(b, s, k % 2 ? M.redTrim : M.coping, 0.45, 0.3);
      b.add(new THREE.CylinderGeometry(0.8, 0.8, 1.2, 18), M.tank, cx + w * 0.25, h + 1, cz);
      for (const y of [0.55, 1.0, 1.45]) b.add(new THREE.TorusGeometry(0.81, 0.04, 6, 24), M.tank, cx + w * 0.25, h + y, cz, Math.PI / 2);
      b.add(new THREE.SphereGeometry(0.8, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.tank, cx + w * 0.25, h + 1.6, cz);
      b.add(rbox(1.2, 2.1, 0.1, 0.03), M.door, cx - w * 0.2, 1.05, s.z1 + 0.03);
      break;
    }
  }
}

// ------------------------------------------------------------------ trees

function leafTex() {
  return canvasTex(256, 256, (g) => {
    const r = mulberry(4242);
    for (let i = 0; i < 90; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 100;
      const x = 128 + Math.cos(a) * d;
      const y = 128 + Math.sin(a) * d;
      const s = 14 + r() * 16;
      const l = 26 + r() * 24;
      g.save();
      g.translate(x, y);
      g.rotate(r() * 7);
      g.fillStyle = `hsl(${82 + r() * 30},${46 + r() * 18}%,${l}%)`;
      // broad, five-pointed plane-tree leaf
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const t = (k / 10) * Math.PI * 2;
        const rr = k % 2 ? s * 0.55 : s;
        g.lineTo(Math.cos(t) * rr, Math.sin(t) * rr);
      }
      g.fill();
      g.strokeStyle = `hsla(75,50%,${l + 16}%,0.8)`;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(-s * 0.7, 0);
      g.lineTo(s * 0.8, 0);
      g.stroke();
      g.restore();
    }
  });
}

/** unit-radius clump of leaf cards with outward normals (soft, volumetric shading) */
function crownGeometry(cards: number, size: number) {
  const r = mulberry(99);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (let i = 0; i < cards; i++) {
    // even-ish directions, mostly on the shell
    const y = 1 - (2 * (i + 0.5)) / cards;
    const a = i * 2.399963;
    const rad = 0.55 + 0.33 * Math.sqrt(r());
    const c = V(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)).multiplyScalar(rad);
    q.setFromEuler(e.set((r() - 0.5) * 2.4, r() * 6.3, (r() - 0.5) * 2.4));
    const s = size * (0.8 + r() * 0.45);
    const n = c.clone().normalize().add(V(0, 0.35, 0)).normalize();
    const shade = 0.6 + 0.4 * Math.max(0, Math.min(1, c.y * 0.6 + rad - 0.2)) + (r() - 0.5) * 0.16;
    const quad = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const;
    for (const [qx, qy] of quad) {
      const p = V(qx * s, qy * s, 0).applyQuaternion(q).add(c);
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      uv.push((qx + 1) / 2, (qy + 1) / 2);
      col.push(shade, shade, shade);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** trunk from y=0 to 1 with a flared root and a few limbs; instance-scaled by trunk height */
function trunkGeometry() {
  const b = new Batch();
  const m = new THREE.MeshBasicMaterial();
  const prof = [[0.52, 0], [0.38, 0.05], [0.33, 0.16], [0.29, 0.55], [0.22, 0.85], [0.1, 1.08]].map(([x, y]) => new THREE.Vector2(x, y));
  b.add(new THREE.LatheGeometry(prof, 12), m);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7;
    b.add(rod(V(0, 0.68 + i * 0.05, 0), V(Math.cos(a) * 1.7, 0.98 + (i % 2) * 0.1, Math.sin(a) * 1.7), 0.09, 6), m);
  }
  const holder = new THREE.Group();
  const g = b.flush(holder)[0]!.geometry;
  const uv = g.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 4);
  m.dispose();
  return g;
}

export function buildTrees(parent: THREE.Object3D, trees: Tree[], storm: boolean, mobile: boolean) {
  const leaves = leafTex();
  const lm = new THREE.MeshStandardMaterial({
    map: leaves, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.75,
    emissiveMap: leaves, emissive: 0xffffff, emissiveIntensity: storm ? 0.1 : 0.16, envMapIntensity: 0.4,
  });
  // cards share the crown's outward normal on both faces
  lm.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal); nonPerturbedNormal = normal;');
  };
  const crownG = crownGeometry(mobile ? 70 : 150, mobile ? 0.34 : 0.27);
  const coreG = new THREE.IcosahedronGeometry(0.5, 2);
  const core = pbr('grass', 0x9ab87a, { repeat: 2 });
  const trunks = new THREE.InstancedMesh(trunkGeometry(), surfMat(barkSurface()), trees.length);
  const crowns = new THREE.InstancedMesh(crownG, lm, trees.length);
  const cores = new THREE.InstancedMesh(coreG, core, trees.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  const r = mulberry(5);
  const up = V(0, 1, 0);
  trees.forEach((t, i) => {
    q.setFromAxisAngle(up, r() * 6.3);
    m4.compose(V(t.x, 0, t.z), q, V(1, t.crownY, 1));
    trunks.setMatrixAt(i, m4);
    const c = V(t.x, t.crownY + t.crownH * 0.08, t.z);
    m4.compose(c, q, V(t.r, t.crownH * 0.92, t.r));
    crowns.setMatrixAt(i, m4);
    cores.setMatrixAt(i, m4);
    col.setHSL(0.24 + r() * 0.05, 0.25, storm ? 0.62 : 0.72 + r() * 0.12);
    crowns.setColorAt(i, col);
  });
  for (const im of [trunks, crowns, cores]) {
    im.computeBoundingSphere();
    parent.add(im);
  }
}

// ------------------------------------------------------------------ people

export interface Kid { g: THREE.Group; armL: THREE.Mesh; armR: THREE.Mesh; baseY: number; phase: number }

let peopleMat: THREE.MeshStandardMaterial | null = null;
export function newPeopleMaterial() {
  peopleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, envMapIntensity: 0.45 });
}

export function figure(shirt: number, pants: number, h: number, cap: number | null, tall = false): Kid {
  const m = peopleMat!;
  const g = new THREE.Group();
  const sc = h / 1.25;
  const b = new Batch();
  const add = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0) => {
    geo.scale(sc * sx, sc * sy, sc * sz);
    const t = tint(geo, color);
    b.add(t, m, x * sc, y * sc, z * sc, rx);
    if (t !== geo) t.dispose();
    geo.dispose();
  };
  const SKIN = 0xeeb98f;
  const HAIR = 0x1c1512;
  // torso, hips, neck
  add(new THREE.CapsuleGeometry(0.15, 0.22, 5, 14), shirt, 0, 0.77, 0, 1.1, 1, 0.72);
  add(new THREE.SphereGeometry(0.15, 14, 10), pants, 0, 0.57, 0, 1.05, 0.7, 0.75);
  add(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 10), SKIN, 0, 1.0, 0);
  add(new THREE.TorusGeometry(0.06, 0.016, 6, 16), 0xf6f6f0, 0, 0.99, 0, 1, 1, 1, Math.PI / 2);
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.068, 0.4, 4, 10), pants, s * 0.085, 0.32, 0);
    add(new THREE.SphereGeometry(0.078, 12, 8), 0xf0f0ea, s * 0.085, 0.052, -0.03, 1, 0.62, 1.55);
    add(new THREE.SphereGeometry(0.079, 12, 4), 0x39404c, s * 0.085, 0.026, -0.03, 1.02, 0.35, 1.58);
    // face (the figure looks toward -z)
    add(new THREE.SphereGeometry(0.02, 8, 6), 0x211a18, s * 0.055, 1.17, -0.138);
    add(new THREE.SphereGeometry(0.032, 8, 6), SKIN, s * 0.148, 1.15, 0, 0.6, 1, 1);
  }
  add(new THREE.SphereGeometry(0.15, 20, 16), SKIN, 0, 1.15, 0);
  add(new THREE.SphereGeometry(0.02, 8, 6), 0xd99a74, 0, 1.135, -0.15);
  add(new THREE.TorusGeometry(0.035, 0.007, 4, 10, Math.PI), 0x8c4a40, 0, 1.095, -0.138, 1, 1, 1, Math.PI);
  add(new THREE.SphereGeometry(0.162, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), HAIR, 0, 1.17, 0.012, 1, 1, 1, 0.3);
  if (cap !== null) {
    add(new THREE.SphereGeometry(0.17, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.44), cap, 0, 1.19, 0.005);
    add(new THREE.CylinderGeometry(0.1, 0.1, 0.018, 16), cap, 0, 1.243, -0.15, 1, 1, 0.9);
  }
  b.flush(g);
  const mkArm = (s: number) => {
    const piv = new THREE.Group();
    piv.position.set(s * 0.175 * sc, 0.94 * sc, 0);
    const parts: [THREE.BufferGeometry, number, number][] = [
      [new THREE.CapsuleGeometry(0.052, 0.12, 4, 10), shirt, -0.07],
      [new THREE.CapsuleGeometry(0.038, 0.2, 4, 10), tall ? shirt : SKIN, -0.25],
      [new THREE.SphereGeometry(0.047, 10, 8), SKIN, -0.4],
    ];
    const holder = new THREE.Group();
    for (const [geo, color, y] of parts) {
      geo.scale(sc, sc, sc);
      const t = tint(geo, color);
      b.add(t, m, s * 0.025 * sc, y * sc, 0);
      if (t !== geo) t.dispose();
      geo.dispose();
    }
    const a = b.flush(holder)[0]!;
    piv.add(a);
    g.add(piv);
    return a;
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);
  return { g, armL, armR, baseY: 0, phase: Math.random() * 6 };
}

// ------------------------------------------------------------------ hills

/** two ridges of wooded hills around the yard; colours already include aerial haze (no fog) */
export function buildHills(parent: THREE.Object3D, horizon: number) {
  const haze = new THREE.Color(horizon);
  const r = mulberry(31);
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide });
  for (const [radius, height, base, mixK] of [[490, 72, 0x44635f, 0.6], [430, 44, 0x3f6440, 0.34]] as const) {
    const N = 220;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const ph = [r() * 9, r() * 9, r() * 9];
    const top = new THREE.Color(base).lerp(haze, mixK);
    const bot = new THREE.Color(base).lerp(haze, Math.min(1, mixK + 0.38));
    const c = new THREE.Color();
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const hh = height * (0.55 + 0.25 * Math.sin(a * 5 + ph[0]!) + 0.14 * Math.sin(a * 13 + ph[1]!) + 0.06 * Math.sin(a * 37 + ph[2]!));
      const x = Math.sin(a) * radius;
      const z = Math.cos(a) * radius - 60;
      for (let j = 0; j <= 3; j++) {
        const t = j / 3;
        pos.push(x, -3 + (hh + 3) * t * (1 - (j === 3 ? r() * 0.05 : 0)), z);
        c.copy(bot).lerp(top, t).multiplyScalar(0.92 + r() * 0.16);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < 3; j++) {
        const a = i * 4 + j;
        idx.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    parent.add(new THREE.Mesh(g, m));
  }
}
