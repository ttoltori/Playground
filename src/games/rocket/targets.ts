/** Landing targets: chalk bullseyes, the assembly stage, a rubber basin, a handcart, a roof and a float ring. */
import * as THREE from 'three';
import { contactShadow, rbox, worldUV } from '../../platform/gfx';
import { Baker } from './bake';
import { type Target, targetPos } from './physics';
import { bannerTexture, facadeMats, markMat, type BakedMats } from './textures';

export interface TargetObj { group: THREE.Group; update(t: number): void }

export interface TargetKit { m: BakedMats; mobile: boolean; bull: THREE.Texture }

/** `order` keeps overlapping paint from different targets from fighting: later targets lie on top */
function bullseye(kit: TargetKit, radius: number, y: number, order: number) {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, kit.mobile ? 36 : 64), markMat(kit.bull, 0.97));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y + order * 0.004;
  mesh.renderOrder = -6 + order;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildTarget(t: Target, kit: TargetKit, order: number): TargetObj {
  const g = new THREE.Group();
  const { m, mobile } = kit;
  let update = (_: number) => {};
  const b = new Baker();
  const unit = rbox(1, 1, 1, 0.02);
  const box = (mm: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, color?: number, wuv = false) =>
    b.add(mm, unit, { at: [x, y, z], scale: [w, h, d], color, wuv });
  const blob = (w: number, d: number, o = 0.45) => {
    const s = contactShadow(w, d, o);
    s.position.y = 0.06;
    g.add(s);
  };
  switch (t.kind) {
    case 'ground':
      g.add(bullseye(kit, 12, 0.035, order));
      break;
    case 'stage': {
      g.add(bullseye(kit, 12, 0.035, order));
      blob(10, 10);
      box(m.concrete, 6.9, t.top, 6.9, 0, t.top / 2, 0, 0xd8d2c4, true);
      box(m.concrete, 7.4, 0.14, 7.4, 0, t.top + 0.05, 0, 0xb4ab98, true);
      for (let i = 0; i < 6; i++) box(m.concrete, 0.3, t.top - i * 0.26, 2.2, 3.6 + i * 0.3, (t.top - i * 0.26) / 2, -1.6, 0xc4bdac, true);
      for (const sx of [-3.3, -1.1, 1.1, 3.3]) box(m.concrete, 0.35, t.top, 0.12, sx, t.top / 2, 3.48, 0xe6e0d0, true);
      g.add(bullseye(kit, 3.2, t.top + 0.13, order + 1));
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 0.82), new THREE.MeshStandardMaterial({ map: bannerTexture('구령대 · 과학의 날'), roughness: 0.8 }));
      banner.position.set(0, 0.85, 3.57);
      g.add(banner);
      break;
    }
    case 'basin': {
      g.add(bullseye(kit, 7, 0.035, order));
      blob(2.4, 2.4, 0.55);
      const h = t.top;
      const prof = [[0.01, 0.03], [0.6, 0.03], [0.66, 0.06], [0.83, h - 0.04], [0.9, h - 0.02], [0.92, h + 0.02], [0.87, h + 0.03], [0.82, h - 0.01], [0.63, 0.09], [0.01, 0.08]].map(([x, y]) => new THREE.Vector2(x!, y!));
      const tub = new THREE.Mesh(new THREE.LatheGeometry(prof, mobile ? 24 : 40), new THREE.MeshStandardMaterial({ color: 0xc8342c, roughness: 0.34, side: THREE.DoubleSide }));
      tub.castShadow = tub.receiveShadow = true;
      const water = new THREE.Mesh(new THREE.CircleGeometry(0.8, mobile ? 24 : 40), new THREE.MeshStandardMaterial({ color: 0x5fc0e8, roughness: 0.04, metalness: 0.4, envMapIntensity: 1.8 }));
      water.rotation.x = -Math.PI / 2;
      water.position.y = h - 0.07;
      g.add(tub, water);
      for (const s of [-1, 1]) b.add(m.gloss, new THREE.TorusGeometry(0.15, 0.035, 8, 16, Math.PI), { at: [s * 0.9, h - 0.03, 0], rot: [-Math.PI / 2, 0, -s * Math.PI / 2], color: 0xc8342c });
      break;
    }
    case 'cart': {
      const c = new THREE.Group();
      const y = t.top;
      for (let i = 0; i < 5; i++) box(m.wood, 0.29, 0.07, 2.4, -0.6 + i * 0.3, y - 0.01, 0, i % 2 ? 0xc59a6a : 0xb58a5c, true);
      for (const s of [-1, 1]) {
        for (let k = 0; k < 2; k++) box(m.wood, 0.06, 0.13, 2.4, s * 0.76, y + 0.11 + k * 0.17, 0, 0xa87c50, true);
        for (const z of [-1.15, 0, 1.15]) box(m.metal, 0.07, 0.42, 0.06, s * 0.79, y + 0.18, z, 0x4f6f8f);
      }
      for (let k = 0; k < 2; k++) box(m.wood, 1.5, 0.13, 0.06, 0, y + 0.11 + k * 0.17, -1.2, 0xa87c50, true);
      // frame, axle, pull handle
      for (const s of [-1, 1]) {
        b.rod(m.metal, [s * 0.6, y - 0.09, -1.2], [s * 0.6, y - 0.09, 1.25], 0.04, 0x3f6286);
        b.rod(m.metal, [s * 0.6, y - 0.09, 1.25], [s * 0.55, y, 2.3], 0.04, 0x3f6286);
        b.rod(m.metal, [s * 0.6, y - 0.1, 0.2], [s * 0.7, 0.45, 0.2], 0.035, 0x3f6286);
        b.rod(m.metal, [s * 0.6, y - 0.1, -1.0], [s * 0.6, 0.12, -1.0], 0.03, 0x3f6286);
      }
      b.rod(m.metal, [-0.55, y, 2.3], [0.55, y, 2.3], 0.04, 0x3f6286);
      b.rod(m.metal, [-0.9, 0.45, 0.2], [0.9, 0.45, 0.2], 0.035, 0x80858c);
      const tyre = new THREE.TorusGeometry(0.39, 0.055, 8, mobile ? 20 : 32);
      const rim = new THREE.TorusGeometry(0.335, 0.018, 6, mobile ? 20 : 32);
      for (const s of [-1, 1]) {
        const at: [number, number, number] = [s * 0.86, 0.45, 0.2];
        b.add(m.matte, tyre, { at, rot: [0, Math.PI / 2, 0], color: 0x1b1c1e });
        b.add(m.chrome, rim, { at, rot: [0, Math.PI / 2, 0], color: 0xc4c9cf });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI;
          const dy = Math.cos(a) * 0.33;
          const dz = Math.sin(a) * 0.33;
          b.rod(m.chrome, [at[0], 0.45 - dy, 0.2 - dz], [at[0], 0.45 + dy, 0.2 + dz], 0.008, 0xb8bdc4, 4);
        }
        b.add(m.metal, new THREE.CylinderGeometry(0.07, 0.07, 0.14, 12), { at, rot: [0, 0, Math.PI / 2], color: 0x55595f });
      }
      b.build(c);
      const mark = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.7, 40), new THREE.MeshBasicMaterial({ color: 0xffd600, transparent: true, opacity: 0.6, depthWrite: false }));
      mark.rotation.x = -Math.PI / 2;
      mark.position.y = 0.05;
      const sh = contactShadow(2.2, 3.4, 0.45);
      sh.position.y = 0.04;
      c.add(mark, sh);
      g.add(c);
      update = (time) => {
        const [x] = targetPos(t, time);
        g.position.x = x;
        // face travel direction a bit
        const v = Math.cos((2 * Math.PI * time) / t.mov!.period + t.mov!.phase);
        c.rotation.y = v > 0 ? -Math.PI / 2 : Math.PI / 2;
      };
      break;
    }
    case 'roof': {
      blob(10, 10);
      const wh = t.top - 0.3;
      const geo = new THREE.BoxGeometry(7, wh, 7);
      const brick = facadeMats('house');
      const bm = new THREE.Mesh(geo, brick);
      bm.position.y = wh / 2;
      bm.castShadow = bm.receiveShadow = true;
      g.add(bm);
      // flat roof slab whose top is exactly the landing height
      const slab = new THREE.Mesh(worldUV(new THREE.BoxGeometry(7.4, 0.3, 7.4)), m.concrete);
      slab.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(slab.geometry.attributes.position!.count * 3).fill(0.42), 3));
      slab.position.y = t.top - 0.15;
      slab.castShadow = slab.receiveShadow = true;
      g.add(slab);
      for (const s of [-1, 1]) {
        box(m.concrete, 7.4, 0.14, 0.18, 0, t.top + 0.04, s * 3.61, 0x8f8a80, true);
        box(m.concrete, 0.18, 0.14, 7.4, s * 3.61, t.top + 0.04, 0, 0x8f8a80, true);
      }
      box(m.matte, 1.5, 2.3, 0.1, -1.6, 1.15, 3.55, 0x3d4a52);
      box(m.gloss, 1.3, 0.9, 0.06, -1.6, 1.7, 3.6, 0x8fb4c8);
      b.rod(m.metal, [3.56, 0.1, 3.0], [3.56, t.top - 0.2, 3.0], 0.08, 0x9aa0a6);
      g.add(bullseye(kit, 2.4, t.top + 0.015, order));
      // rooftop water tank on its stand
      const tx = 3.0;
      const tz = -2.6;
      for (const sx of [-0.6, 0.6]) for (const sz of [-0.6, 0.6]) b.rod(m.metal, [tx + sx, t.top, tz + sz], [tx + sx, t.top + 0.35, tz + sz], 0.06, 0x5c6066);
      b.add(m.gloss, new THREE.CylinderGeometry(0.98, 0.98, 1.6, mobile ? 18 : 30), { at: [tx, t.top + 1.15, tz], color: 0x3f7fb8 });
      for (const y of [0.55, 1.0, 1.45]) b.add(m.gloss, new THREE.TorusGeometry(0.99, 0.035, 6, 30), { at: [tx, t.top + y, tz], rot: [Math.PI / 2, 0, 0], color: 0x35709f });
      b.add(m.gloss, new THREE.SphereGeometry(0.98, 24, 6, 0, Math.PI * 2, 0, Math.PI / 2), { at: [tx, t.top + 1.95, tz], scale: [1, 0.25, 1], color: 0x3f7fb8 });
      b.add(m.gloss, new THREE.CylinderGeometry(0.22, 0.22, 0.14, 14), { at: [tx, t.top + 2.22, tz], color: 0xe8e8e4 });
      break;
    }
    case 'ring': {
      const hold = new THREE.Group();
      const n = 8;
      const hb = new Baker();
      for (let i = 0; i < n; i++) {
        hb.add(m.gloss, new THREE.TorusGeometry(t.hr * 0.9, 0.22, mobile ? 8 : 14, mobile ? 5 : 9, (Math.PI * 2) / n), { rot: [-Math.PI / 2, 0, (i * Math.PI * 2) / n], color: i % 2 ? 0xf4f4f0 : 0xff6a10 });
      }
      for (let i = 0; i < n; i++) hb.add(m.cloth, new THREE.TorusGeometry(0.235, 0.03, 6, 14), { at: [Math.cos((i / n) * 6.283) * t.hr * 0.9, 0, Math.sin((i / n) * 6.283) * t.hr * 0.9], rot: [0, -(i / n) * 6.283, 0], color: 0xd9c9a0 });
      hb.build(hold);
      hold.position.y = 0.1;
      g.add(hold);
      const rips: THREE.Mesh[] = [1.35, 2.4, 3.8].map((k, i) => {
        const r = new THREE.Mesh(new THREE.RingGeometry(t.hr * k, t.hr * k + 0.14, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 - i * 0.08, depthWrite: false }));
        r.rotation.x = -Math.PI / 2;
        r.position.y = -0.04;
        g.add(r);
        return r;
      });
      update = (time) => {
        hold.position.y = 0.1 + Math.sin(time * 2 + t.x) * 0.06;
        hold.rotation.z = Math.sin(time * 1.3) * 0.08;
        for (let i = 0; i < rips.length; i++) rips[i]!.scale.setScalar(1 + Math.sin(time * 1.7 - i * 1.4) * 0.05);
      };
      break;
    }
  }
  b.build(g);
  unit.dispose();
  g.position.set(t.x, 0, t.z);
  return { group: g, update };
}
