/** Classmates, the teacher and the vice principal's Pony: each baked to a few meshes. */
import * as THREE from 'three';
import { contactShadow, mat, rbox, wheel } from '../../platform/gfx';
import { Baker } from './bake';
import { canvasTex, type BakedMats } from './textures';

export function person(m: BakedMats, mobile: boolean, shirt: number, tall: number, tie = false): THREE.Group {
  const g = new THREE.Group();
  const b = new Baker();
  const seg = mobile ? 6 : 10;
  const cap = new THREE.CapsuleGeometry(1, 1, 3, seg);
  const ball = new THREE.SphereGeometry(1, mobile ? 10 : 18, mobile ? 8 : 12);
  const box = rbox(1, 1, 1, 0.3);
  const skin = 0xeab894;
  const pants = tie ? 0x2e3440 : 0x2b3f66;
  const k = tall;
  /** capsule from y0 to y1 with radius r */
  const limb = (mm: THREE.Material, x: number, y: number, z: number, r: number, len: number, color: number, rz = 0, rx = 0) =>
    b.add(mm, cap, { at: [x * k, y * k, z * k], scale: [r * k, (len / 3) * k, r * k], rot: [rx, 0, rz], color });
  for (const s of [-1, 1]) {
    limb(m.cloth, s * 0.1, 0.46, 0, 0.082, 0.8, pants);
    b.add(m.gloss, box, { at: [s * 0.1 * k, 0.05 * k, 0.04 * k], scale: [0.14 * k, 0.1 * k, 0.28 * k], color: tie ? 0x2a1c14 : 0xf0f0ee });
    limb(m.cloth, s * 0.265, 1.2, 0, 0.062, 0.38, shirt, s * 0.14);
    limb(m.matte, s * 0.31, 0.94, 0.01, 0.042, 0.3, tie ? shirt : skin, s * 0.08);
    b.add(m.matte, ball, { at: [s * 0.325 * k, 0.79 * k, 0.015 * k], scale: [0.045 * k, 0.06 * k, 0.038 * k], color: skin });
  }
  b.add(m.cloth, box, { at: [0, 0.87 * k, 0], scale: [0.36 * k, 0.18 * k, 0.23 * k], color: pants });
  limb(m.cloth, 0, 1.15, 0, 0.19, 0.56, shirt);
  b.add(m.cloth, box, { at: [0, 1.29 * k, 0], scale: [0.46 * k, 0.17 * k, 0.24 * k], color: shirt });
  limb(m.matte, 0, 1.43, 0, 0.055, 0.14, skin);
  b.add(m.matte, ball, { at: [0, 1.6 * k, 0], scale: [0.145 * k, 0.165 * k, 0.15 * k], color: skin });
  b.add(m.matte, new THREE.SphereGeometry(1, mobile ? 10 : 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.56), {
    at: [0, 1.625 * k, -0.012 * k], scale: [0.158 * k, 0.168 * k, 0.166 * k], rot: [-0.34, 0, 0], color: tie ? 0x3a3734 : 0x1c1612,
  });
  for (const s of [-1, 1]) {
    b.add(m.gloss, ball, { at: [s * 0.052 * k, 1.615 * k, 0.14 * k], scale: [0.017 * k, 0.019 * k, 0.01 * k], color: 0x17120f });
    b.add(m.matte, ball, { at: [s * 0.145 * k, 1.595 * k, 0], scale: [0.022 * k, 0.035 * k, 0.025 * k], color: skin });
  }
  b.add(m.matte, ball, { at: [0, 1.578 * k, 0.15 * k], scale: [0.022 * k, 0.03 * k, 0.022 * k], color: 0xdfa582 });
  b.add(m.matte, box, { at: [0, 1.525 * k, 0.137 * k], scale: [0.055 * k, 0.012 * k, 0.012 * k], color: 0x9a4f45 });
  if (tie) {
    b.add(m.cloth, box, { at: [0, 1.17 * k, 0.19 * k], scale: [0.07 * k, 0.4 * k, 0.015], color: 0xb3261e });
    for (const s of [-1, 1]) {
      b.add(m.matte, box, { at: [s * 0.065 * k, 1.37 * k, 0.13 * k], rot: [0, 0, s * 0.6], scale: [0.11 * k, 0.04 * k, 0.03], color: 0xf2f0e8 });
      b.add(m.chrome, new THREE.TorusGeometry(0.038 * k, 0.006 * k, 6, 14), { at: [s * 0.055 * k, 1.615 * k, 0.156 * k], color: 0x50545a });
    }
  } else {
    // gym-uniform stripes and a name tag
    b.add(m.matte, box, { at: [0, 1.24 * k, 0.186 * k], scale: [0.34 * k, 0.035 * k, 0.015], color: 0xf4f4f0 });
    b.add(m.matte, box, { at: [-0.08 * k, 1.31 * k, 0.122 * k], scale: [0.09 * k, 0.035 * k, 0.012], color: 0xffffff });
  }
  b.build(g);
  cap.dispose();
  ball.dispose();
  box.dispose();
  const sh = contactShadow(0.9 * k, 0.7 * k, 0.4);
  sh.position.y = 0.045;
  g.add(sh);
  return g;
}

/** a cream 1980s Hyundai Pony; nose toward -z, 1.7 x 4.0 m like the collision footprint */
export function ponyCar(m: BakedMats, mobile: boolean): THREE.Group {
  const g = new THREE.Group();
  const b = new Baker();
  const PAINT = 0xe6cf66;
  const lacquer = mat.paint(PAINT, { roughness: 0.55, envMapIntensity: 1.3 });
  /** extrude a side outline [z, y] across the car's width */
  const side = (pts: [number, number][], width: number, bevel: number) => {
    const s = new THREE.Shape();
    pts.forEach(([z, y], i) => (i ? s.lineTo(-z, y) : s.moveTo(-z, y)));
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: mobile ? 1 : 3 });
    geo.translate(0, 0, -(width - bevel * 2) / 2);
    geo.rotateY(Math.PI / 2);
    return geo;
  };
  const arch = (z0: number): [number, number][] => [[z0 - 0.42, 0.34], [z0 - 0.34, 0.6], [z0 - 0.14, 0.72], [z0 + 0.14, 0.72], [z0 + 0.34, 0.6], [z0 + 0.42, 0.34]];
  b.add(lacquer, side([[-2.0, 0.42], [-1.98, 0.74], [-1.85, 0.82], [-0.75, 0.93], [1.55, 0.95], [1.98, 0.86], [2.0, 0.4], ...arch(1.3).reverse(), ...arch(-1.3).reverse(), [-1.95, 0.34]], 1.7, 0.09), { wuv: true });
  b.add(lacquer, side([[-0.78, 0.9], [-0.2, 1.38], [0.0, 1.44], [0.9, 1.42], [1.72, 0.93]], 1.52, 0.07), { wuv: true });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1d2b36, roughness: 0.05, metalness: 0.85, envMapIntensity: 2 });
  const quad = (pts: [number, number][]) => side(pts, 1.535, 0.006);
  b.add(glass, quad([[-0.62, 0.97], [-0.17, 1.34], [0.36, 1.35], [0.36, 0.98]]));
  b.add(glass, quad([[0.45, 0.98], [0.45, 1.35], [0.9, 1.35], [1.42, 1.0]]));
  const pane = new THREE.BoxGeometry(1.36, 0.02, 1);
  b.add(glass, pane, { at: [0, 1.17, -0.497], rot: [-0.69, 0, 0], scale: [1, 1, 0.66] });
  b.add(glass, pane, { at: [0, 1.19, 1.325], rot: [0.54, 0, 0], scale: [1, 1, 0.82] });
  const bx = rbox(1, 1, 1, 0.12);
  for (const z of [-2.02, 2.02]) b.add(m.chrome, bx, { at: [0, 0.45, z], scale: [1.74, 0.13, 0.12], color: 0xd7dbe0 });
  b.add(m.matte, bx, { at: [0, 0.64, -2.0], scale: [0.72, 0.17, 0.05], color: 0x16181b });
  for (let i = 0; i < 4; i++) b.add(m.chrome, bx, { at: [0, 0.58 + i * 0.04, -2.03], scale: [0.7, 0.012, 0.015], color: 0xc9ced4 });
  const lens = new THREE.CylinderGeometry(0.1, 0.1, 0.05, 16);
  for (const s of [-1, 1]) {
    b.add(m.chrome, lens, { at: [s * 0.56, 0.64, -2.0], rot: [Math.PI / 2, 0, 0], scale: [1.18, 1, 1.18], color: 0xd7dbe0 });
    b.add(m.gloss, lens, { at: [s * 0.56, 0.64, -2.025], rot: [Math.PI / 2, 0, 0], color: 0xfff4c4 });
    b.add(m.gloss, bx, { at: [s * 0.66, 0.66, 2.0], scale: [0.26, 0.2, 0.05], color: 0xc81e1e });
    b.add(m.gloss, bx, { at: [s * 0.45, 0.66, 2.0], scale: [0.13, 0.2, 0.05], color: 0xff9800 });
    b.add(m.chrome, bx, { at: [s * 0.92, 1.0, -0.62], scale: [0.14, 0.1, 0.07], color: 0xd7dbe0 });
    b.rod(m.chrome, [s * 0.82, 0.93, -0.6], [s * 0.9, 0.99, -0.62], 0.015, 0xc9ced4);
    b.add(m.chrome, bx, { at: [s * 0.855, 0.82, 0.55], scale: [0.02, 0.035, 0.16], color: 0xd7dbe0 });
    b.add(m.matte, bx, { at: [s * 0.853, 0.6, 0], scale: [0.012, 0.05, 1.75], color: 0x222428 });
    b.add(m.matte, bx, { at: [s * 0.853, 0.66, 0.4], scale: [0.008, 0.52, 0.014], color: 0x6e6230 });
  }
  b.build(g);
  const plate = canvasTex(256, 96, (c, w, h) => {
    c.fillStyle = '#1f7a44';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.font = 'bold 26px sans-serif';
    c.fillText('서울 1', w / 2, 30);
    c.font = 'bold 48px sans-serif';
    c.fillText('가 1985', w / 2, 80);
  });
  const pm = new THREE.MeshStandardMaterial({ map: plate, roughness: 0.5 });
  for (const z of [-2.09, 2.09]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.17), pm);
    p.position.set(0, 0.45, z);
    if (z < 0) p.rotation.y = Math.PI;
    g.add(p);
  }
  for (const sx of [-1, 1]) for (const sz of [-1.3, 1.3]) {
    const w = wheel(0.33, 0.22, 0xd9dce0);
    w.position.set(sx * 0.76, 0.33, sz);
    g.add(w);
  }
  const sh = contactShadow(2.5, 4.9, 0.55);
  sh.position.y = 0.04;
  g.add(sh);
  lens.dispose();
  bx.dispose();
  pane.dispose();
  return g;
}
