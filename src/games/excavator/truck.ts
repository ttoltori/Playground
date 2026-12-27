import * as THREE from 'three';
import { contactShadow, decal, decalTexture, mat, pbr, wheel, worldUV } from '../../platform/gfx';
import { Batch, heapGeo, slab, soilMat } from './kit';
import type { Box3 } from './levels';

export const TRUCK = {
  bedCenterZ: -1.3,
  bedHalfX: 1.0,
  bedZ0: -3.7,
  bedZ1: 1.1,
  floorY: 1.3,
};

/** local-space collision boxes of the dump truck */
export const TRUCK_BOXES: Box3[] = [
  { x0: -1.2, x1: 1.2, z0: -3.9, z1: 3.9, y0: 0, y1: 1.1 },
  { x0: -1.2, x1: 1.2, z0: -3.9, z1: 1.3, y0: 1.1, y1: 1.3 },
  { x0: 1.05, x1: 1.2, z0: -3.9, z1: 1.3, y0: 1.1, y1: 2.7 },
  { x0: -1.2, x1: -1.05, z0: -3.9, z1: 1.3, y0: 1.1, y1: 2.7 },
  { x0: -1.2, x1: 1.2, z0: 1.15, z1: 1.3, y0: 1.1, y1: 3.0 },
  { x0: -1.2, x1: 1.2, z0: -3.9, z1: -3.75, y0: 1.1, y1: 2.6 },
  { x0: -1.2, x1: 1.2, z0: 1.5, z1: 3.9, y0: 1.1, y1: 3.1 },
];

export interface Truck {
  group: THREE.Group;
  dirt: THREE.Mesh;
  /** axle groups, spun while the truck drives */
  axles: THREE.Object3D[];
  x: number; z: number; yaw: number; cap: number; loaded: number;
  px: number; pz: number; // park position
  state: 'arriving' | 'parked' | 'leaving' | 'gone';
  speed: number;
}

export function buildTruck(cfg: { x: number; z: number; yaw: number; cap: number }, shadows: boolean, night = false): Truck {
  const grp = new THREE.Group();
  const white = mat.paint(0xeef0f2);
  const bed = mat.paint(0xe89f12, { roughness: 1.15 });
  const bedIn = pbr('paint', 0x8a765a, { repeat: 0.9, roughness: 1.9, bump: 2 });
  const dark = mat.wornPaint(0x303338);
  const black = mat.plastic(0x1b1d20, { roughness: 1.6 });
  const chrome = mat.chrome();
  const glass = new THREE.MeshStandardMaterial({ color: 0x25384a, metalness: 0.85, roughness: 0.08, envMapIntensity: 1.4 });
  const lens = mat.lamp(0xfff0c0, night ? 3 : 0.25);
  const red = mat.lamp(0xd01a12, night ? 1.6 : 0.35);
  const amber = mat.lamp(0xff9a10, night ? 1.6 : 0.35);

  const b = new Batch();
  // ladder frame, tanks, mudguards
  for (const sx of [-0.55, 0.55]) b.box(0.18, 0.36, 7.6, dark, [sx, 0.85, 0]);
  for (const z of [-3.6, -2.55, -0.6, 1.2, 3.4]) b.box(1.3, 0.18, 0.16, dark, [0, 0.85, z]);
  b.cyl(0.34, 1.2, mat.steel(0xb6bbc2), [0.82, 0.74, 0.5], 'z', 20);
  for (const z of [0.1, 0.9]) b.cyl(0.355, 0.06, black, [0.82, 0.74, z], 'z', 20);
  b.box(0.55, 0.55, 0.9, black, [-0.85, 0.75, 0.4], [0, 0, 0], 0.08);
  b.cyl(0.12, 2.0, mat.steel(0x6b6f75), [-0.75, 1.9, 1.4], 'y', 12); // exhaust stack
  for (const sx of [-1, 1]) {
    for (const z of [-3.2, -1.9, 2.8]) b.add(new THREE.TorusGeometry(0.66, 0.05, 6, 14, Math.PI), black, [sx * 1.12, 0.55, z], [0, Math.PI / 2, 0]);
    b.box(0.04, 0.5, 0.34, black, [sx * 0.98, 0.6, -3.88]); // mud flaps
    b.box(0.28, 0.14, 0.05, red, [sx * 0.85, 0.98, -3.88]);
    b.box(0.12, 0.14, 0.05, amber, [sx * 1.1, 0.98, -3.88]);
  }
  b.box(2.3, 0.14, 0.14, dark, [0, 0.62, -3.84]);

  // cab: rounded shell
  b.add(slab([[1.52, 1.12], [3.86, 1.12], [3.9, 2.1], [3.72, 3.02], [3.45, 3.1], [1.6, 3.1], [1.52, 3.0]], 2.38, 0.11), white);
  b.box(2.06, 0.82, 0.04, black, [0, 2.53, 3.815], [-0.19, 0, 0]);
  b.box(1.94, 0.72, 0.04, glass, [0, 2.53, 3.832], [-0.19, 0, 0]);
  b.box(0.04, 0.72, 0.03, black, [0, 2.53, 3.86], [-0.19, 0, 0]);
  for (const sx of [-1, 1]) {
    b.box(0.02, 0.68, 1.1, black, [sx * 1.19, 2.5, 2.95]);
    b.box(0.02, 0.6, 1.0, glass, [sx * 1.2, 2.5, 2.95]);
    b.box(0.012, 1.75, 0.02, black, [sx * 1.192, 2.0, 2.3]);
    b.box(0.012, 1.75, 0.02, black, [sx * 1.192, 2.0, 3.55]);
    b.box(0.05, 0.05, 0.18, black, [sx * 1.215, 2.02, 2.45]);
    b.tube([[sx * 1.18, 2.9, 3.7], [sx * 1.4, 2.85, 3.95], [sx * 1.42, 2.3, 3.97], [sx * 1.18, 2.2, 3.78]], 0.02, black);
    b.box(0.12, 0.4, 0.06, black, [sx * 1.42, 2.55, 3.98]);
    b.box(0.18, 0.06, 0.6, dark, [sx * 1.14, 1.02, 3.3]); // step
    b.box(0.34, 0.2, 0.05, lens, [sx * 0.82, 1.3, 3.93]);
    b.box(0.14, 0.2, 0.05, amber, [sx * 1.1, 1.3, 3.91]);
    b.box(0.3, 0.09, 0.12, amber, [sx * 0.75, 3.14, 3.4]);
  }
  b.box(2.42, 0.34, 0.2, dark, [0, 1.05, 3.84], [0, 0, 0], 0.07); // bumper
  b.box(1.18, 0.44, 0.03, black, [0, 1.62, 3.9]);
  for (let i = 0; i < 5; i++) b.box(1.08, 0.03, 0.03, chrome, [0, 1.47 + i * 0.075, 3.915], [0, 0, 0], 0.008);
  b.box(1.7, 0.05, 0.05, black, [0, 2.13, 3.93]); // wiper bar
  b.box(1.5, 0.06, 1.0, white, [0, 3.14, 2.4]);

  // dump body
  b.box(2.3, 0.18, 5.2, bedIn, [0, 1.2, -1.3], [0, 0, 0], 0.02);
  for (const sx of [-1, 1]) {
    b.box(0.09, 1.5, 5.2, bed, [sx * 1.11, 1.95, -1.3]);
    b.box(0.02, 1.4, 5.0, bedIn, [sx * 1.055, 1.93, -1.3], [0, 0, 0], 0.005);
    b.box(0.17, 0.13, 5.26, bed, [sx * 1.115, 2.66, -1.3], [0, 0, 0], 0.04);
    b.box(0.14, 0.12, 5.2, bed, [sx * 1.13, 1.28, -1.3]);
    for (let i = 0; i < 6; i++) b.box(0.07, 1.3, 0.13, bed, [sx * 1.17, 1.95, -3.6 + i * 0.92], [0, 0, 0], 0.025);
    b.box(0.08, 0.2, 0.14, dark, [sx * 1.15, 2.55, -3.84]);
  }
  b.box(2.4, 1.72, 0.13, bed, [0, 2.14, 1.22]); // headboard
  b.box(2.3, 1.6, 0.02, bedIn, [0, 2.1, 1.145], [0, 0, 0], 0.005);
  b.box(2.36, 0.09, 0.75, bed, [0, 3.04, 1.55], [0, 0, 0], 0.03); // cab protector
  b.box(2.34, 1.36, 0.11, bed, [0, 1.92, -3.82]); // tailgate
  b.box(2.2, 1.24, 0.02, bedIn, [0, 1.92, -3.755], [0, 0, 0], 0.005);
  for (const y of [1.55, 2.25]) b.box(2.2, 0.1, 0.05, bed, [0, y, -3.89]);
  // tipping ram behind the cab
  b.cyl(0.1, 0.8, dark, [0, 1.0, 0.75], 'z', 12);
  b.build(grp, shadows, shadows);

  const tex = truckTex();
  const stick = (t: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry: number) => {
    const d = decal(t, w, h, 0.45);
    d.position.set(x, y, z);
    d.rotation.y = ry;
    grp.add(d);
  };
  stick(tex.plate, 0.62, 0.17, 0, 1.05, 3.945, 0);
  stick(tex.plate, 0.62, 0.17, 0, 1.0, -3.92, Math.PI);
  stick(tex.name, 1.0, 0.25, 1.198, 1.62, 2.92, Math.PI / 2);
  stick(tex.name, 1.0, 0.25, -1.198, 1.62, 2.92, -Math.PI / 2);
  stick(tex.stripes, 2.2, 0.16, 0, 1.36, -3.882, Math.PI);

  // wheels: one tyre + rim template, merged per axle
  const template = wheel(0.55, 0.4, 0xc9ccd1);
  template.updateMatrixWorld(true);
  const parts = template.children as THREE.Mesh[];
  const tyreM = parts[0].material as THREE.Material;
  const rimM = parts[1].material as THREE.Material;
  const hubM = mat.steel(0x6a6e75);
  const axles: THREE.Object3D[] = [];
  const off = new THREE.Matrix4(), m = new THREE.Matrix4();
  for (const z of [-3.2, -1.9, 2.8]) {
    const axle = new THREE.Group();
    axle.position.set(0, 0.55, z);
    const wb = new Batch();
    for (const sx of [-1, 1]) {
      off.makeTranslation(sx * 1.04, 0, 0);
      parts.forEach((p, i) => wb.addM(p.geometry.clone(), i === 0 ? tyreM : p.material === rimM ? rimM : hubM, m.multiplyMatrices(off, p.matrix)));
    }
    wb.cyl(0.09, 2.0, dark, [0, 0, 0], 'x', 8);
    wb.build(axle, shadows, false);
    grp.add(axle);
    axles.push(axle);
  }
  for (const p of parts) p.geometry.dispose();

  const dirt = new THREE.Mesh(worldUV(heapGeo(1.04, 2.45, 0.45, 23, 14, 48)), soilMat(0.55, 0xc4b4a2));
  dirt.position.set(0, 1.3, -1.3);
  dirt.scale.y = 0.001;
  dirt.castShadow = dirt.receiveShadow = shadows;
  grp.add(dirt);
  if (!shadows) {
    const blob = contactShadow(3.6, 9.4, 0.55);
    blob.position.y = 0.02;
    grp.add(blob);
  }
  grp.rotation.y = cfg.yaw;
  grp.position.set(cfg.x, 0, cfg.z);
  return { group: grp, dirt, axles, x: cfg.x, z: cfg.z, yaw: cfg.yaw, cap: cfg.cap, loaded: 0, px: cfg.x, pz: cfg.z, state: 'parked', speed: 0 };
}

let cache: { plate: THREE.Texture; name: THREE.Texture; stripes: THREE.Texture } | null = null;
function truckTex() {
  const text = (w: number, h: number, bg: string, fg: string, s: string, size: number) =>
    decalTexture(w, h, (g) => {
      if (bg) {
        g.fillStyle = bg;
        g.fillRect(0, 0, w, h);
        g.strokeStyle = fg;
        g.lineWidth = 4;
        g.strokeRect(3, 3, w - 6, h - 6);
      }
      g.fillStyle = fg;
      g.font = `bold ${size}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(s, w / 2, h / 2 + 2);
    });
  return (cache ??= {
    plate: text(256, 70, '#f3c218', '#141518', '서울 06 가 2471', 34),
    name: text(512, 128, '', '#1d3f78', '대성건설중기', 72),
    stripes: decalTexture(512, 40, (g, w, h) => {
      for (let i = 0; i < 16; i++) {
        g.fillStyle = i % 2 ? '#e9ebee' : '#d22a20';
        g.fillRect((i * w) / 16, 0, w / 16, h);
      }
    }),
  });
}

export function truckToLocal(t: Truck, wx: number, wz: number): [number, number] {
  const c = Math.cos(t.yaw);
  const s = Math.sin(t.yaw);
  const dx = wx - t.x;
  const dz = wz - t.z;
  return [dx * c - dz * s, dx * s + dz * c];
}

export function truckWorldBoxes(t: Truck, out: Box3[]) {
  const c = Math.round(Math.cos(t.yaw));
  const s = Math.round(Math.sin(t.yaw));
  for (const b of TRUCK_BOXES) {
    const pts = [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]].map(([lx, lz]) => [t.x + lx * c + lz * s, t.z - lx * s + lz * c]);
    out.push({
      x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])),
      z0: Math.min(...pts.map((p) => p[1])), z1: Math.max(...pts.map((p) => p[1])),
      y0: b.y0, y1: b.y1,
    });
  }
}
