/** Load models and ground crew. Every load stays inside its KINDS w x h x d envelope, centred on the origin. */
import * as THREE from 'three';
import { decal, decalTexture, mat, part, pbr } from '../../platform/gfx';
import { Batch, M, V } from './build';
import { KINDS, type KindId } from './levels';
import { gaugePanelTexture, hazardTexture, louvreTexture, rebarSurface, signTexture } from './textures';

function sticker(g: THREE.Group, tex: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry = 0) {
  const d = decal(tex, w, h);
  d.position.set(x, y, z);
  d.rotation.y = ry;
  g.add(d);
  return d;
}

function pallet(b: Batch, w: number, d: number, y: number) {
  const m = M();
  for (let i = 0; i < 7; i++) b.box(m.wood, w / 7 - 0.035, 0.035, d, -w / 2 + (i + 0.5) * (w / 7), y + 0.13, 0, 0.006);
  for (const x of [-w / 2 + 0.07, 0, w / 2 - 0.07]) for (const z of [-d / 2 + 0.07, 0, d / 2 - 0.07]) b.box(m.wood, 0.14, 0.09, 0.14, x, y + 0.068, z, 0.01);
  for (const z of [-d / 2 + 0.07, 0, d / 2 - 0.07]) b.box(m.wood, w, 0.025, 0.14, 0, y + 0.012, z);
}

function hBeam(len: number, h: number, w: number) {
  const t = 0.05, hw = w / 2, hh = h / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh);
  s.lineTo(hw, -hh);
  s.lineTo(hw, -hh + t);
  s.lineTo(t / 2, -hh + t);
  s.lineTo(t / 2, hh - t);
  s.lineTo(hw, hh - t);
  s.lineTo(hw, hh);
  s.lineTo(-hw, hh);
  s.lineTo(-hw, hh - t);
  s.lineTo(-t / 2, hh - t);
  s.lineTo(-t / 2, -hh + t);
  s.lineTo(-hw, -hh + t);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  g.translate(0, 0, -len / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

export function buildLoadMesh(kind: KindId): THREE.Group {
  const m = M();
  const g = new THREE.Group();
  const k = KINDS[kind];
  const b = new Batch();
  switch (kind) {
    case 'rebar': {
      const s = rebarSurface();
      const bar = new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughnessMap: s.ormMap, metalnessMap: s.ormMap, roughness: 1, metalness: 1 });
      for (let row = 0; row < 4; row++) {
        const n = 6 - (row === 3 ? 1 : 0);
        for (let i = 0; i < n; i++) {
          const z = (i - (n - 1) / 2) * 0.085 + Math.sin(row * 7 + i * 3) * 0.008;
          const len = 2.9 + Math.sin(row * 3 + i * 5) * 0.09;
          const rod = new THREE.CylinderGeometry(0.038, 0.038, len, 8);
          const uv = rod.attributes.uv;
          for (let j = 0; j < uv.count; j++) uv.setY(j, uv.getY(j) * len * 2);
          b.add(bar, rod, Math.sin(i * 11 + row) * 0.04, -0.17 + row * 0.095, z, 0, 0, Math.PI / 2);
        }
      }
      for (const x of [-1.1, 0, 1.1]) {
        for (const z of [-0.29, 0.29]) b.box(m.orangeClean, 0.08, 0.46, 0.035, x, 0, z, 0.01);
        for (const y of [-0.225, 0.2]) b.box(m.orangeClean, 0.08, 0.035, 0.6, x, y, 0, 0.01);
      }
      for (const x of [-0.8, 0.8]) b.box(m.wood, 0.18, 0.05, 0.6, x, -0.23, 0, 0.008);
      sticker(g, signTexture('tag', 128, 64, '#f4f4ee', '#111', ['SD400', 'D13 · 2.9m']), 0.3, 0.15, 0.55, 0.02, 0.265);
      break;
    }
    case 'bucket': {
      const prof = [[0.2, -0.42], [0.24, -0.3], [0.5, -0.2], [0.65, 0.58], [0.6, 0.58], [0.47, -0.14], [0.2, -0.24]].map(([x, y]) => new THREE.Vector2(x, y));
      const paint = mat.wornPaint(0xe0701a, { side: THREE.DoubleSide, repeat: 2.2, envMapIntensity: 1.8 });
      const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), paint);
      body.castShadow = body.receiveShadow = true;
      g.add(body);
      const wet = pbr('concrete', 0x8d8b85, { repeat: 2, roughness: 0.45 });
      b.cyl(wet, 0.57, 0.55, 0.05, 0, 0.42, 0, 24);
      b.add(m.darkSteel, new THREE.TorusGeometry(0.625, 0.028, 6, 28), 0, 0.575, 0, Math.PI / 2);
      b.add(m.darkSteel, new THREE.TorusGeometry(0.515, 0.02, 6, 28), 0, -0.19, 0, Math.PI / 2);
      b.cyl(m.darkSteel, 0.23, 0.2, 0.18, 0, -0.5, 0, 16);
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
        b.rod(m.darkSteel, V(c * 0.54, -0.02, s * 0.54), V(c * 0.55, -0.62, s * 0.55), 0.035);
        b.cyl(m.darkSteel, 0.08, 0.08, 0.04, c * 0.55, -0.63, s * 0.55, 10);
      }
      b.rod(m.darkSteel, V(0.2, -0.48, 0), V(0.62, -0.36, 0), 0.025);
      b.add(m.red, new THREE.SphereGeometry(0.05, 8, 6), 0.62, -0.36, 0);
      b.add(m.darkSteel, new THREE.TorusGeometry(0.62, 0.035, 6, 22, Math.PI), 0, 0.32, 0, 0, 0, 0);
      for (const x of [-0.62, 0.62]) b.cyl(m.steel, 0.06, 0.06, 0.1, x, 0.32, 0, 10, 0, 0, Math.PI / 2);
      sticker(g, signTexture('bucket', 256, 96, '#f4f2ea', '#111', ['1.0 m³', '적재 2.0t'], '#111'), 0.42, 0.16, 0, 0.2, 0.6);
      break;
    }
    case 'toilet': {
      const shell = mat.plastic(0x2568c8, { roughness: 1.3 });
      const trim = mat.plastic(0x174a94);
      const roof = mat.plastic(0xdfe6ee, { roughness: 1.4 });
      b.box(m.dark, 1.1, 0.14, 1.1, 0, -1.08, 0, 0.03);
      b.box(shell, 1.04, 2.1, 1.04, 0, 0.04, 0, 0.06);
      for (const sx of [-0.52, 0.52]) for (const sz of [-0.52, 0.52]) b.box(trim, 0.1, 2.14, 0.1, sx, 0.04, sz, 0.035);
      for (let i = -2; i <= 2; i++) {
        for (const s of [-1, 1]) b.box(shell, 0.025, 1.7, 0.09, s * 0.525, -0.05, i * 0.18, 0.01);
        b.box(shell, 0.09, 1.7, 0.025, i * 0.18, -0.05, -0.525, 0.01);
      }
      b.box(roof, 1.1, 0.12, 1.1, 0, 1.08, 0, 0.055);
      b.cyl(m.white, 0.06, 0.06, 0.35, -0.3, 0.98, -0.45, 10);
      // door
      b.box(trim, 0.86, 1.92, 0.03, 0, -0.03, 0.525, 0.012);
      b.box(shell, 0.76, 1.82, 0.03, 0, -0.03, 0.535, 0.012);
      for (const y of [-0.65, 0.0, 0.6]) b.cyl(m.galv, 0.018, 0.018, 0.16, -0.4, y, 0.55, 8);
      b.box(m.chrome, 0.05, 0.14, 0.04, 0.29, -0.05, 0.565, 0.012);
      for (let i = 0; i < 4; i++) b.box(m.dark, 0.34, 0.025, 0.012, 0, 0.72 + i * 0.05, 0.553);
      sticker(g, signTexture('wc', 128, 160, '#f4f6fa', '#174a94', ['🚻', '화장실']), 0.34, 0.42, 0, 0.36, 0.556);
      sticker(g, signTexture('use', 96, 32, '#3aa655', '#fff', ['비어있음']), 0.2, 0.07, 0.24, 0.08, 0.556);
      break;
    }
    case 'bricks': {
      pallet(b, 1.5, 1.2, -0.55);
      // individual bricks (only the visible shell of the stack)
      const nx = 6, ny = 9, nz = 9;
      const geo = part(0.232, 0.096, 0.118, M().white, 0.008).geometry;
      const clay = pbr('concrete', 0xffffff, { repeat: 1.6, bump: 0.7 });
      const places: [number, number, number][] = [];
      for (let y = 0; y < ny; y++) {
        for (let x = 0; x < nx; x++) {
          for (let z = 0; z < nz; z++) {
            if (y < ny - 1 && x > 0 && x < nx - 1 && z > 0 && z < nz - 1) continue;
            const off = y % 2 ? 0.012 : -0.012;
            places.push([(x - (nx - 1) / 2) * 0.238 + off, -0.352 + y * 0.102, (z - (nz - 1) / 2) * 0.125]);
          }
        }
      }
      const im = new THREE.InstancedMesh(geo, clay, places.length);
      const mx = new THREE.Matrix4(), col = new THREE.Color();
      places.forEach((p, i) => {
        im.setMatrixAt(i, mx.makeTranslation(p[0], p[1], p[2]));
        const n = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
        im.setColorAt(i, col.setHSL(0.028 + n * 0.022, 0.55 + n * 0.12, 0.3 + n * 0.14));
      });
      im.castShadow = im.receiveShadow = true;
      im.computeBoundingSphere();
      g.add(im);
      b.box(mat.paint(0x8a3a24), 1.34, 0.84, 1.04, 0, -0.01, 0); // fills the joints
      for (const x of [-0.45, 0.45]) {
        b.box(m.dark, 0.05, 0.012, 1.15, x, 0.522, 0);
        for (const z of [-0.578, 0.578]) b.box(m.dark, 0.05, 0.92, 0.012, x, 0.065, z);
      }
      break;
    }
    case 'glass': {
      const fm = m.orangeClean;
      const pane = new THREE.Mesh(new THREE.BoxGeometry(2.18, 2.72, 0.06), mat.glass(0xa8e4f2, 0.42));
      pane.position.y = 0.02;
      g.add(pane);
      for (const y of [1.42, -1.42]) b.box(fm, 2.4, 0.12, y > 0 ? 0.2 : 0.25, 0, y, 0, 0.025);
      for (const x of [-1.15, 1.15]) b.box(fm, 0.1, 2.96, 0.2, x, 0, 0, 0.025);
      for (const x of [-1.08, 1.08]) {
        for (const y of [-1.32, 1.34]) b.box(m.rubber, 0.16, 0.16, 0.12, x, y, 0, 0.02);
        b.add(m.darkSteel, new THREE.TorusGeometry(0.07, 0.022, 5, 10), x * 0.9, 1.44, 0);
      }
      const tape = decalTexture(256, 320, (c) => {
        c.strokeStyle = 'rgba(245,240,215,0.85)';
        c.lineWidth = 9;
        c.beginPath();
        c.moveTo(20, 20);
        c.lineTo(236, 300);
        c.moveTo(236, 20);
        c.lineTo(20, 300);
        c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.45)';
        c.lineWidth = 22;
        c.beginPath();
        c.moveTo(30, 150);
        c.lineTo(120, 30);
        c.stroke();
      });
      for (const s of [-1, 1]) {
        sticker(g, tape, 2.15, 2.68, 0, 0.02, s * 0.036, s > 0 ? 0 : Math.PI);
        sticker(g, signTexture('fragile', 256, 96, '#d92a1c', '#fff', ['⚠ 파손주의', 'FRAGILE'], '#fff'), 0.8, 0.3, 0, 0.02, s * 0.042, s > 0 ? 0 : Math.PI);
      }
      break;
    }
    case 'generator': {
      const paint = mat.paint(0xf0b21a, { repeat: 1.2, roughness: 1.1 });
      for (const z of [-0.55, 0.55]) b.box(m.dark, 2.4, 0.16, 0.16, 0, -0.82, z, 0.03);
      for (const x of [-1.05, 0, 1.05]) b.box(m.dark, 0.16, 0.1, 1.2, x, -0.78, 0);
      b.box(paint, 2.2, 1.42, 1.18, 0, -0.04, 0, 0.09);
      b.box(m.dark, 2.28, 0.09, 1.24, 0, 0.71, 0, 0.035);
      b.cyl(m.darkSteel, 0.1, 0.1, 0.16, -0.7, 0.8, 0, 14);
      b.cyl(m.rust, 0.12, 0.12, 0.05, -0.7, 0.875, 0, 14);
      b.add(m.darkSteel, new THREE.TorusGeometry(0.11, 0.03, 6, 12), 0.1, 0.83, 0);
      b.cyl(m.red, 0.07, 0.07, 0.06, 0.75, 0.78, 0.3, 10);
      const louvre = new THREE.MeshStandardMaterial({ map: louvreTexture(), roughness: 0.5, metalness: 0.4 });
      for (const [x, z, ry] of [[0.55, 0.596, 0], [-0.55, -0.596, Math.PI], [0.55, -0.596, Math.PI]]) {
        const q = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.95), louvre);
        q.position.set(x, -0.04, z);
        q.rotation.y = ry;
        g.add(q);
      }
      sticker(g, gaugePanelTexture(), 0.6, 0.6, -0.55, 0.05, 0.597);
      sticker(g, signTexture('gen', 256, 64, '#1b1d20', '#ffd23a', ['발전기 100kVA']), 0.75, 0.18, -0.55, 0.52, 0.597);
      for (const x of [-1.104, 1.104]) sticker(g, louvre.map!, 0.8, 0.8, x, -0.05, 0, x > 0 ? Math.PI / 2 : -Math.PI / 2);
      b.box(new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.6 }), 2.21, 0.1, 1.19, 0, -0.68, 0);
      for (const x of [-0.03, 0.03]) b.box(m.dark, 0.012, 1.3, 1.19, x, -0.04, 0);
      break;
    }
    case 'beam': {
      const st = pbr('rust', 0xffffff, { repeat: 0.8, metalness: 0.3, bump: 0.6 });
      for (const z of [-0.21, 0.21]) b.add(st, hBeam(4.6, 0.68, 0.36), 0, 0, z);
      for (const x of [-1.5, 1.5]) {
        for (const z of [-0.412, 0.412]) b.box(m.orangeClean, 0.09, 0.8, 0.025, x, 0, z);
        for (const y of [-0.375, 0.36]) b.box(m.orangeClean, 0.09, 0.03, 0.84, x, y, 0);
      }
      for (const x of [-0.9, 0.9]) for (const z of [-0.21, 0.21]) b.box(m.wood, 0.14, 0.06, 0.34, x, -0.37, z, 0.008);
      sticker(g, signTexture('hbeam', 256, 48, 'rgba(0,0,0,0)', '#f2eee2', ['SS275  H-300']), 1.0, 0.19, 0.4, 0, 0.392);
      break;
    }
  }
  b.build(g, true);
  g.userData.size = [k.w, k.h, k.d];
  return g;
}

/** Site worker facing +Z; `userData.legs` are swung by the game while walking. */
export function buildWorker(): THREE.Group {
  const g = new THREE.Group();
  const trousers = mat.fabric(0x2b3a5e);
  const shirt = mat.fabric(0x4a5058);
  const vest = mat.fabric(0xff7410, { emissive: 0x401800 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9a47c, roughness: 0.75 });
  const hat = mat.plastic(0xffd61f);
  const tape = new THREE.MeshStandardMaterial({ color: 0xe8ecec, roughness: 0.25, metalness: 0.5, emissive: 0x333333 });
  const boot = mat.rubber();
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.11, 0.82, 0);
    const lb = new Batch();
    lb.add(trousers, new THREE.CapsuleGeometry(0.085, 0.56, 3, 8), 0, -0.37, 0);
    lb.box(boot, 0.17, 0.13, 0.27, 0, -0.755, 0.04, 0.05);
    lb.build(leg, false);
    g.add(leg);
    legs.push(leg);
  }
  const b = new Batch();
  b.box(shirt, 0.42, 0.56, 0.24, 0, 1.12, 0, 0.1);
  b.box(vest, 0.44, 0.44, 0.26, 0, 1.13, 0, 0.09);
  b.box(tape, 0.45, 0.04, 0.27, 0, 1.02, 0, 0.012);
  for (const x of [-0.12, 0.12]) b.box(tape, 0.04, 0.3, 0.272, x, 1.19, 0, 0.012);
  b.box(M().dark, 0.44, 0.07, 0.26, 0, 0.87, 0, 0.02);
  for (const s of [-1, 1]) {
    b.add(shirt, new THREE.CapsuleGeometry(0.063, 0.46, 3, 8), s * 0.29, 1.11, 0, 0, 0, s * 0.13);
    b.add(skin, new THREE.SphereGeometry(0.058, 8, 6), s * 0.33, 0.79, 0);
  }
  b.add(skin, new THREE.SphereGeometry(0.15, 12, 10), 0, 1.55, 0);
  b.add(hat, new THREE.SphereGeometry(0.19, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, 1.6, 0);
  b.cyl(hat, 0.21, 0.215, 0.025, 0, 1.6, 0.015, 16);
  b.box(hat, 0.05, 0.03, 0.34, 0, 1.775, 0, 0.012);
  b.build(g, false);
  g.userData.legs = legs;
  return g;
}
