import * as THREE from 'three';
import { decal, decalTexture, mat, pbr, worldUV } from '../../platform/gfx';
import { Batch, heapGeo, slab, soilMat } from './kit';

/** Excavator geometry (meters) and joint limits. Planar arm in the cab's forward/up plane. */
export const DIM = { pivotR: 0.9, pivotY: 1.9, L1: 5.0, L2: 2.7, L3: 1.35 };
export const LIM = {
  boom: [-0.65, 1.15] as [number, number],
  phi: [0.35, 2.6] as [number, number],
  curl: [-0.5, 2.3] as [number, number],
};
/** boom angle up, stick fold (0 = straight), bucket curl (+ = curl in) */
export interface Joints { boom: number; phi: number; curl: number }
export const TRAVEL_POSE: Joints = { boom: 0.5, phi: 1.7, curl: 1.2 };

export interface Pose2 {
  boomEnd: [number, number]; // [r, y]
  stickEnd: [number, number];
  tip: [number, number];
  mouth: [number, number];
  a3: number;
  /** sin of bucket opening direction: >0.32 holds dirt, <0 dumps */
  open: number;
}

export function fk(j: Joints): Pose2 {
  const a1 = j.boom;
  const a2 = a1 - j.phi;
  const a3 = a2 - j.curl;
  const b: [number, number] = [DIM.pivotR + DIM.L1 * Math.cos(a1), DIM.pivotY + DIM.L1 * Math.sin(a1)];
  const s: [number, number] = [b[0] + DIM.L2 * Math.cos(a2), b[1] + DIM.L2 * Math.sin(a2)];
  const t: [number, number] = [s[0] + DIM.L3 * Math.cos(a3), s[1] + DIM.L3 * Math.sin(a3)];
  const o = a3 - Math.PI / 2;
  const m: [number, number] = [s[0] + 0.65 * Math.cos(a3) + 0.1 * Math.cos(o), s[1] + 0.65 * Math.sin(a3) + 0.1 * Math.sin(o)];
  return { boomEnd: b, stickEnd: s, tip: t, mouth: m, a3, open: Math.sin(o) };
}

export interface MachineMesh {
  root: THREE.Group;
  cab: THREE.Group;
  boomG: THREE.Group;
  stickG: THREE.Group;
  bucketG: THREE.Group;
  bucketDirt: THREE.Mesh;
  beacon: THREE.Mesh;
  headlight: THREE.SpotLight | null;
  /** advance the crawler pads and sprockets (metres travelled per track) */
  roll: (left: number, right: number) => void;
  /** re-aim hydraulic cylinders, linkage and hoses after the joint groups were rotated */
  rig: () => void;
}

/** Cylinder barrel (fixed length) + sliding chrome rod between two moving points. No per-frame allocations. */
function ram(parent: THREE.Object3D, barrelR: number, barrelLen: number, body: THREE.Material, rodM: THREE.Material, eye: THREE.Material) {
  const barrelGeo = new THREE.CylinderGeometry(barrelR, barrelR, 1, 14);
  barrelGeo.translate(0, 0.5, 0);
  const barrel = new THREE.Mesh(barrelGeo, body);
  const gland = new THREE.Mesh(new THREE.CylinderGeometry(barrelR * 1.14, barrelR * 1.14, 0.1, 14), eye);
  const rodGeo = new THREE.CylinderGeometry(barrelR * 0.55, barrelR * 0.55, 1, 12);
  rodGeo.translate(0, -0.5, 0);
  const rod = new THREE.Mesh(rodGeo, rodM);
  const eyeGeo = new THREE.CylinderGeometry(barrelR * 1.05, barrelR * 1.05, barrelR * 2.6, 12);
  eyeGeo.rotateZ(Math.PI / 2);
  const e1 = new THREE.Mesh(eyeGeo, eye);
  const e2 = new THREE.Mesh(eyeGeo, eye);
  parent.add(barrel, gland, rod, e1, e2);
  const up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3();
  return (a: THREE.Vector3, b: THREE.Vector3) => {
    d.subVectors(b, a);
    const len = d.length() || 1e-3;
    d.divideScalar(len);
    const bl = Math.min(barrelLen, len - 0.08);
    barrel.quaternion.setFromUnitVectors(up, d);
    barrel.position.copy(a);
    barrel.scale.y = bl;
    gland.quaternion.copy(barrel.quaternion);
    gland.position.copy(a).addScaledVector(d, bl - 0.05);
    rod.quaternion.copy(barrel.quaternion);
    rod.position.copy(b);
    rod.scale.y = Math.max(0.02, len - bl + 0.1);
    e1.position.copy(a);
    e2.position.copy(b);
  };
}

/** sagging rubber hose between two moving points */
function hose(parent: THREE.Object3D, r: number, m: THREE.Material, sag: number) {
  const N = 10;
  const geo = new THREE.CylinderGeometry(r, r, 1, 6);
  const segs = new THREE.InstancedMesh(geo, m, N);
  segs.frustumCulled = false;
  parent.add(segs);
  const up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), q = new THREE.Vector3(), d = new THREE.Vector3(), c = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
  const rot = new THREE.Quaternion(), mtx = new THREE.Matrix4();
  const at = (a: THREE.Vector3, b: THREE.Vector3, t: number, out: THREE.Vector3) => {
    out.lerpVectors(a, b, t);
    out.y += Math.sin(t * Math.PI) * sag;
  };
  return (a: THREE.Vector3, b: THREE.Vector3) => {
    for (let i = 0; i < N; i++) {
      at(a, b, i / N, p);
      at(a, b, (i + 1) / N, q);
      d.subVectors(q, p);
      const len = d.length() || 1e-3;
      rot.setFromUnitVectors(up, d.divideScalar(len));
      c.addVectors(p, q).multiplyScalar(0.5);
      s.y = len * 1.08;
      segs.setMatrixAt(i, mtx.compose(c, rot, s));
    }
    segs.instanceMatrix.needsUpdate = true;
  };
}

/** black louvres / hazard stripes / model stencil, shared by every excavator instance */
let texCache: ReturnType<typeof makeDecals> | null = null;
function makeDecals() {
  const hazard = decalTexture(512, 64, (g, w, h) => {
    g.fillStyle = '#f4c20d';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#17181a';
    for (let x = -h; x < w; x += 64) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + h, 0);
      g.lineTo(x + h + 32, 0);
      g.lineTo(x + 32, h);
      g.fill();
    }
  });
  const grille = decalTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#1b1c1f';
    g.fillRect(0, 0, w, h);
    for (let y = 8; y < h - 8; y += 12) {
      g.fillStyle = '#05060a';
      g.fillRect(10, y, w - 20, 6);
      g.fillStyle = '#4a4d52';
      g.fillRect(10, y + 6, w - 20, 2);
    }
  });
  const label = (text: string, color: string, size: number) =>
    decalTexture(512, 128, (g, w, h) => {
      g.fillStyle = color;
      g.font = `italic 900 ${size}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, w / 2, h / 2);
    });
  const warn = decalTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#f4c20d';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#111';
    g.lineWidth = 8;
    g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#111';
    g.font = 'bold 40px sans-serif';
    g.textAlign = 'center';
    g.fillText('⚠ 접근금지', w / 2, 56);
    g.font = 'bold 28px sans-serif';
    g.fillText('선회 반경 주의', w / 2, 98);
  });
  return { hazard, grille, model: label('HX-220', '#17181a', 92), tons: label('22t', '#17181a', 100), warn };
}

export function buildExcavator(color: number, headlight: boolean): MachineMesh {
  const T = (texCache ??= makeDecals());
  const paint = mat.paint(color, { roughness: 0.9 });
  const paintDark = mat.paint(new THREE.Color(color).multiplyScalar(0.72), { roughness: 0.95 });
  const black = mat.paint(0x222428, { roughness: 1.1 });
  const frame = mat.wornPaint(0x34373c);
  const steel = mat.steel(0x8b9097);
  const darkSteel = mat.steel(0x55585e, { roughness: 1.4 });
  const trackSteel = pbr('wornPaint', 0x4a443e, { repeat: 1.6, roughness: 1.1, metalness: 0.55 });
  const chrome = mat.chrome();
  const rubber = mat.rubber();
  const glass = mat.glass(0xa9cfe0, 0.22);
  const bucketM = pbr('wornPaint', 0x5d5a56, { repeat: 1.2, bump: 0.8, metalness: 0.3, roughness: 0.9 });
  const lens = mat.lamp(0xfff1c4, headlight ? 3 : 0.25);
  const red = mat.lamp(0xd8231a, 0.5);

  const root = new THREE.Group();
  const quad = (tex: THREE.Texture, w: number, h: number, parent: THREE.Object3D, x: number, y: number, z: number, ry = 0, rx = 0) => {
    const d = decal(tex, w, h, 0.5);
    d.position.set(x, y, z);
    d.rotation.set(rx, ry, 0, 'YXZ');
    d.userData.noShadow = true;
    parent.add(d);
    return d;
  };

  // ------------------------------------------------------------ undercarriage
  const under = new Batch();
  const WZ = 1.82; // sprocket / idler centre
  const WY = 0.48;
  const PR = 0.42; // pad centre radius around the end wheels
  const STRAIGHT = WZ * 2;
  const PERIM = STRAIGHT * 2 + Math.PI * 2 * PR;
  const spinners: { m: THREE.Object3D; side: number; r: number }[] = [];
  for (const sx of [1, -1]) {
    const x = sx * 1.37;
    under.add(slab([[-1.4, 0.3], [1.4, 0.3], [1.55, 0.45], [1.3, 0.66], [-1.3, 0.7], [-1.55, 0.45]], 0.42), frame, [x, 0, 0]);
    for (const z of [-1.05, -0.35, 0.35, 1.05]) under.cyl(0.14, 0.62, darkSteel, [x, 0.22, z], 'x', 12);
    for (const z of [-0.7, 0.7]) under.cyl(0.09, 0.5, darkSteel, [x, 0.79, z], 'x', 10);
    // track guide plates + recoil spring cover
    for (const z of [-0.75, 0.75]) under.box(0.56, 0.14, 0.2, frame, [x, 0.22, z]);
    under.box(0.44, 0.06, 1.0, black, [x, 0.72, 0]);
  }
  // end wheels (rotate)
  const wheelSet = (side: number, z: number, sprocket: boolean) => {
    const g = new THREE.Group();
    g.position.set(side * 1.37, WY, z);
    const b = new Batch();
    b.cyl(sprocket ? 0.33 : 0.37, 0.3, darkSteel, [0, 0, 0], 'x', 24);
    b.cyl(0.17, 0.56, frame, [0, 0, 0], 'x', 14);
    b.cyl(0.09, 0.64, steel, [0, 0, 0], 'x', 8);
    for (let i = 0; i < (sprocket ? 16 : 6); i++) {
      const a = (i / (sprocket ? 16 : 6)) * Math.PI * 2;
      if (sprocket) b.box(0.12, 0.11, 0.09, steel, [0, Math.cos(a) * 0.355, Math.sin(a) * 0.355], [a, 0, 0], 0.015);
      else b.cyl(0.035, 0.62, black, [0, Math.cos(a) * 0.25, Math.sin(a) * 0.25], 'x', 6);
    }
    b.build(g);
    root.add(g);
    spinners.push({ m: g, side, r: PR });
  };
  for (const sx of [1, -1]) {
    wheelSet(sx, -WZ, true);
    wheelSet(sx, WZ, false);
  }
  // crawler pads: triple-grouser shoes + chain links
  const N = 46;
  const PITCH = PERIM / N;
  const padBatch = new Batch();
  padBatch.box(0.82, 0.055, PITCH * 0.92, trackSteel, [0, 0, 0], [0, 0, 0], 0.012);
  padBatch.box(0.82, 0.045, 0.035, trackSteel, [0, 0.045, 0.055], [0, 0, 0], 0.008);
  padBatch.box(0.82, 0.025, 0.025, trackSteel, [0, 0.033, -0.04], [0, 0, 0], 0.006);
  for (const lx of [-0.17, 0.17]) padBatch.box(0.07, 0.09, PITCH * 0.8, trackSteel, [lx, -0.055, 0], [0, 0, 0], 0.012);
  const tmpG = new THREE.Group();
  const padGeo = padBatch.build(tmpG)[0].geometry;
  const pads = new THREE.InstancedMesh(padGeo, trackSteel, N * 2);
  pads.castShadow = pads.receiveShadow = true;
  pads.frustumCulled = false;
  root.add(pads);
  const travel = [0, 0];
  const pq = new THREE.Quaternion(), pe = new THREE.Euler(), pp = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), pm = new THREE.Matrix4();
  const layPads = () => {
    for (let side = 0; side < 2; side++) {
      const x = side === 0 ? 1.37 : -1.37;
      for (let i = 0; i < N; i++) {
        let s = (i * PITCH + travel[side]) % PERIM;
        if (s < 0) s += PERIM;
        let y: number, z: number, a: number; // a = rotation about x, pad +y points outward
        if (s < STRAIGHT) {
          z = -WZ + s; y = WY + PR; a = 0;
        } else if (s < STRAIGHT + Math.PI * PR) {
          a = (s - STRAIGHT) / PR; z = WZ + Math.sin(a) * PR; y = WY + Math.cos(a) * PR;
        } else if (s < STRAIGHT * 2 + Math.PI * PR) {
          z = WZ - (s - STRAIGHT - Math.PI * PR); y = WY - PR; a = Math.PI;
        } else {
          a = Math.PI + (s - STRAIGHT * 2 - Math.PI * PR) / PR; z = -WZ + Math.sin(a) * PR; y = WY + Math.cos(a) * PR;
        }
        pq.setFromEuler(pe.set(a, 0, 0));
        pads.setMatrixAt(side * N + i, pm.compose(pp.set(x, y, z), pq, one));
      }
    }
    pads.instanceMatrix.needsUpdate = true;
  };
  const roll = (l: number, r: number) => {
    travel[0] += l;
    travel[1] += r;
    for (const s of spinners) s.m.rotation.x += (s.side > 0 ? l : r) / s.r;
    layPads();
  };
  layPads();
  // car body and slew ring
  under.box(1.9, 0.42, 1.5, frame, [0, 0.72, 0], [0, 0, 0], 0.08);
  for (const z of [-0.95, 0.95]) under.box(2.0, 0.26, 0.45, frame, [0, 0.62, z], [0, 0, 0], 0.06);
  under.cyl(0.98, 0.14, darkSteel, [0, 0.99, 0], 'y', 32);
  under.cyl(1.06, 0.08, steel, [0, 1.09, 0], 'y', 32);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    under.cyl(0.028, 0.05, black, [Math.cos(a) * 1.0, 1.15, Math.sin(a) * 1.0], 'y', 6);
  }
  under.build(root);

  // ------------------------------------------------------------ upper structure
  const cab = new THREE.Group();
  root.add(cab);
  const up = new Batch();
  // revolving deck
  up.box(2.96, 0.24, 3.55, frame, [0, 1.25, -0.3], [0, 0, 0], 0.05);
  up.box(1.0, 0.2, 0.55, frame, [0, 1.42, 1.5], [0, 0, 0], 0.04);
  for (const sx of [-1, 1]) {
    // boom foot brackets
    up.add(slab([[0.35, 1.35], [1.3, 1.35], [1.15, 2.0], [0.9, 2.16], [0.65, 2.02]], 0.08), frame, [sx * 0.3, 0, 0]);
    // boom ram brackets
    up.box(0.16, 0.22, 0.24, frame, [sx * 0.36, 1.46, 1.66]);
    // side skirts
    up.box(0.06, 0.34, 2.3, paintDark, [sx * 1.47, 1.52, -0.75]);
  }
  up.cyl(0.08, 0.74, steel, [0, 1.9, 0.9], 'x', 12);
  // right-hand house: hydraulic tank, fuel tank, service doors
  up.box(1.02, 0.95, 1.5, paint, [-0.95, 1.82, -1.12], [0, 0, 0], 0.1);
  up.box(1.0, 0.62, 0.85, paint, [-0.95, 1.66, 0.08], [0, 0, 0], 0.1);
  up.box(0.98, 0.34, 0.72, paintDark, [-0.95, 1.52, 0.92], [0, 0, 0], 0.08);
  up.box(0.86, 0.04, 0.3, black, [-0.95, 1.71, 1.0]); // step treads
  up.box(0.86, 0.04, 0.3, black, [-0.95, 1.99, 0.3]);
  up.cyl(0.07, 0.07, black, [-1.15, 2.0, -0.05], 'y', 12); // filler cap
  for (const z of [-1.55, -0.85]) {
    up.box(0.02, 0.62, 0.62, paintDark, [-1.465, 1.82, z], [0, 0, 0], 0.01);
    up.box(0.03, 0.04, 0.14, black, [-1.485, 1.95, z + 0.18], [0, 0, 0], 0.01);
  }
  // engine compartment behind the cab
  up.box(1.04, 0.88, 1.36, paint, [0.95, 1.8, -1.18], [0, 0, 0], 0.1);
  up.box(0.92, 0.05, 0.9, black, [-0.93, 2.31, -1.15]);
  for (let i = 0; i < 6; i++) up.box(0.8, 0.025, 0.05, darkSteel, [-0.93, 2.345, -1.5 + i * 0.14], [0, 0, 0], 0.005);
  // centre deck behind boom
  up.box(0.86, 0.5, 1.6, paintDark, [0, 1.6, -1.05], [0, 0, 0], 0.06);
  // counterweight: rounded cast block (plan profile extruded upward)
  const cwShape = new THREE.Shape();
  cwShape.moveTo(-1.47, 1.82);
  cwShape.lineTo(1.47, 1.82);
  cwShape.lineTo(1.47, 2.2);
  cwShape.bezierCurveTo(1.4, 2.6, 0.9, 2.72, 0, 2.72);
  cwShape.bezierCurveTo(-0.9, 2.72, -1.4, 2.6, -1.47, 2.2);
  cwShape.closePath();
  const cw = new THREE.ExtrudeGeometry(cwShape, { depth: 1.04, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelOffset: -0.07, bevelSegments: 3, curveSegments: 10 });
  cw.rotateX(-Math.PI / 2); // shape y -> -z, extrusion -> +y
  up.add(worldUV(cw), paint, [0, 1.3, 0]);
  for (const sx of [-0.55, 0.55]) up.add(new THREE.TorusGeometry(0.09, 0.03, 6, 12), darkSteel, [sx, 2.43, -2.3], [0, Math.PI / 2, 0]);
  // exhaust + intake
  up.cyl(0.16, 0.45, darkSteel, [-1.12, 2.5, -1.5], 'y', 14);
  up.cyl(0.085, 0.7, black, [-1.12, 3.0, -1.5], 'y', 12);
  up.add(new THREE.TorusGeometry(0.14, 0.085, 8, 8, Math.PI / 2), black, [-1.12, 3.35, -1.64], [0, -Math.PI / 2, 0]);
  up.cyl(0.11, 0.2, black, [-0.62, 2.42, -0.6], 'y', 12);
  up.cyl(0.14, 0.05, black, [-0.62, 2.54, -0.6], 'y', 12);
  // handrails
  for (const pts of [
    [[-1.42, 1.95, 0.45], [-1.42, 2.55, 0.42], [-1.42, 2.55, -0.3], [-1.42, 2.3, -0.36]],
    [[-1.42, 2.28, -0.55], [-1.42, 2.72, -0.62], [-1.42, 2.72, -1.75], [-1.42, 2.28, -1.85]],
    [[-0.47, 1.98, 0.45], [-0.47, 2.62, 0.4], [-0.47, 2.62, -0.45], [-0.47, 2.0, -0.5]],
    [[1.6, 1.65, -0.5], [1.63, 2.5, -0.52], [1.6, 2.9, -0.5]],
  ] as [number, number, number][][]) up.tube(pts, 0.022, black, 6, 0.15);
  // step under the cab door
  up.box(0.22, 0.05, 0.7, black, [1.6, 1.25, 0.3]);
  // glass, mirrors and wiper are hidden in the first-person view
  const glassB = new Batch();
  for (const [x, z] of [[-1.55, 1.05], [1.66, 1.12]]) {
    glassB.tube([[x < 0 ? -1.42 : 1.52, 2.0, z], [x, 2.15, z + 0.04], [x, 2.45, z + 0.05]], 0.018, black);
    glassB.box(0.16, 0.26, 0.06, black, [x, 2.55, z + 0.05]);
    glassB.box(0.13, 0.22, 0.012, chrome, [x, 2.55, z + 0.015]);
  }
  // work lamps and tail lamps
  up.box(0.2, 0.16, 0.14, black, [-0.95, 1.86, 0.55]);
  up.box(0.15, 0.11, 0.02, lens, [-0.95, 1.86, 0.625]);
  for (const sx of [-1.15, 1.15]) up.box(0.18, 0.09, 0.04, red, [sx, 1.5, -2.64]);

  // ---- operator cab
  const CX = 0.985, CW = 1.13, Z0 = -0.5, Z1 = 1.17, Y0 = 1.37, SILL = 2.2, TOP = 3.42;
  const x0 = CX - CW / 2, x1 = CX + CW / 2;
  up.box(CW, 0.09, Z1 - Z0, black, [CX, Y0 + 0.05, (Z0 + Z1) / 2]); // floor
  up.box(CW, SILL - Y0, 0.07, paint, [CX, (Y0 + SILL) / 2, Z1 - 0.035]); // front lower
  up.box(0.07, SILL - Y0, Z1 - Z0, paint, [x1 - 0.035, (Y0 + SILL) / 2, (Z0 + Z1) / 2]); // door lower
  up.box(0.06, SILL - Y0, Z1 - Z0, paintDark, [x0 + 0.03, (Y0 + SILL) / 2, (Z0 + Z1) / 2]);
  up.box(CW, SILL - Y0 + 0.2, 0.07, paint, [CX, (Y0 + SILL + 0.2) / 2, Z0 + 0.035]);
  for (const x of [x0 + 0.035, x1 - 0.035]) {
    for (const z of [Z0 + 0.035, Z1 - 0.035]) up.box(0.07, TOP - SILL, 0.07, black, [x, (SILL + TOP) / 2, z], [0, 0, 0], 0.02);
  }
  up.box(0.055, TOP - SILL, 0.05, black, [x1 - 0.03, (SILL + TOP) / 2, 0.35]); // door pillar
  for (const z of [Z0 + 0.035, Z1 - 0.035]) {
    up.box(CW, 0.08, 0.07, black, [CX, TOP - 0.02, z]);
    up.box(CW, 0.05, 0.075, black, [CX, SILL + 0.02, z]);
  }
  for (const x of [x0 + 0.035, x1 - 0.035]) {
    up.box(0.07, 0.08, Z1 - Z0, black, [x, TOP - 0.02, (Z0 + Z1) / 2]);
    up.box(0.075, 0.05, Z1 - Z0, black, [x, SILL + 0.02, (Z0 + Z1) / 2]);
  }
  up.box(CW + 0.1, 0.13, Z1 - Z0 + 0.1, paint, [CX, TOP + 0.08, (Z0 + Z1) / 2], [0, 0, 0], 0.06);
  up.box(CW - 0.3, 0.04, 0.8, black, [CX, TOP + 0.155, 0.2]);
  up.box(0.03, 0.2, 0.04, black, [x1 + 0.02, 2.35, 0.12]); // door handle
  glassB.box(0.012, 0.95, 0.012, black, [1.25, 2.75, Z1 + 0.012], [0, 0, 0.45], 0.003); // wiper
  // roof work lamps
  for (const x of [x0 + 0.17, x1 - 0.17]) {
    up.box(0.2, 0.11, 0.14, black, [x, TOP + 0.19, Z1 - 0.02]);
    up.box(0.15, 0.08, 0.02, lens, [x, TOP + 0.19, Z1 + 0.055]);
  }
  // interior: seat, consoles, levers, monitor
  const seatM = mat.fabric(0x2a2d34);
  up.box(0.42, 0.3, 0.4, black, [1.02, 1.6, -0.1]);
  up.box(0.5, 0.12, 0.46, seatM, [1.02, 1.82, -0.08], [0, 0, 0], 0.05);
  up.box(0.48, 0.66, 0.12, seatM, [1.02, 2.2, -0.34], [-0.12, 0, 0], 0.05);
  for (const x of [0.62, 1.4]) {
    up.box(0.17, 0.5, 0.62, black, [x, 1.72, 0.14], [0, 0, 0], 0.04);
    up.cyl(0.018, 0.26, steel, [x, 2.07, 0.4], 'y', 8);
    up.add(new THREE.SphereGeometry(0.048, 10, 8), rubber, [x, 2.22, 0.4]);
  }
  for (const x of [0.88, 1.12]) {
    up.cyl(0.015, 0.45, steel, [x, 1.66, 0.82], 'y', 6);
    up.box(0.1, 0.05, 0.18, black, [x, 1.44, 0.82]);
  }
  up.box(0.22, 0.16, 0.05, black, [1.36, 2.28, 0.94], [0, -0.35, 0]);
  up.box(CW - 0.1, 0.02, Z1 - Z0 - 0.1, black, [CX, TOP + 0.005, (Z0 + Z1) / 2], [0, 0, 0], 0.005); // headliner
  // window panes
  const gh = TOP - SILL - 0.06, gy = (SILL + TOP) / 2;
  glassB.box(CW - 0.12, gh, 0.014, glass, [CX, gy, Z1 - 0.035], [0, 0, 0], 0.004);
  glassB.box(CW - 0.12, gh - 0.2, 0.014, glass, [CX, gy + 0.1, Z0 + 0.035], [0, 0, 0], 0.004);
  for (const x of [x0 + 0.035, x1 - 0.035]) glassB.box(0.014, gh, Z1 - Z0 - 0.12, glass, [x, gy, (Z0 + Z1) / 2], [0, 0, 0], 0.004);
  for (const g of glassB.build(cab, false, false)) g.name = 'glass';

  up.build(cab);
  quad(T.grille, 0.86, 0.5, cab, 1.474, 1.85, -1.2, Math.PI / 2);
  quad(T.grille, 0.8, 0.5, cab, 0.95, 1.85, -1.866, Math.PI);
  quad(T.hazard, 2.3, 0.17, cab, 0, 1.45, -2.727, Math.PI);
  quad(T.model, 1.5, 0.38, cab, 0, 1.95, -2.727, Math.PI);
  quad(T.model, 1.0, 0.25, cab, 1.552, 1.95, 0.35, Math.PI / 2);
  quad(T.tons, 0.6, 0.15, cab, -1.468, 2.14, -1.2, -Math.PI / 2);
  quad(T.warn, 0.42, 0.21, cab, -1.468, 1.66, 0.08, -Math.PI / 2);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat.lamp(0xff8a10, 3));
  beacon.scale.y = 1.4;
  beacon.position.set(CX, TOP + 0.2, -0.2);
  cab.add(beacon);
  const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.06, 14), black);
  beaconBase.position.set(CX, TOP + 0.175, -0.2);
  cab.add(beaconBase);

  // ------------------------------------------------------------ boom
  const boomG = new THREE.Group();
  boomG.position.set(0, DIM.pivotY, DIM.pivotR);
  cab.add(boomG);
  const bb = new Batch();
  // gooseneck box section; pivots at z=0 and z=L1
  bb.add(slab([[-0.22, -0.12], [0.05, -0.24], [0.7, -0.2], [2.0, 0.1], [2.75, 0.16], [4.1, -0.08], [5.0, -0.17], [5.17, 0], [5.02, 0.17], [4.3, 0.34], [2.9, 0.72], [2.35, 0.76], [1.6, 0.6], [0.05, 0.24], [-0.22, 0.12]], 0.42, 0.04), paint);
  for (const sx of [-1, 1]) {
    bb.cyl(0.17, 0.05, paintDark, [sx * 0.22, 0, 0], 'x', 16);
    bb.cyl(0.15, 0.05, paintDark, [sx * 0.22, 0, DIM.L1], 'x', 16);
    bb.cyl(0.07, 0.06, steel, [sx * 0.25, 0, DIM.L1], 'x', 10);
    bb.cyl(0.13, 0.05, paintDark, [sx * 0.22, 0.36, 2.3], 'x', 14);
    // steel pipe runs along the top plate
    bb.tube([[sx * 0.11, 0.3, 0.2], [sx * 0.11, 0.66, 1.6], [sx * 0.11, 0.82, 2.4], [sx * 0.11, 0.78, 3.0], [sx * 0.11, 0.42, 4.2]], 0.028, darkSteel, 6, 0.3);
  }
  bb.cyl(0.05, 0.84, steel, [0, 0.36, 2.3], 'x', 10);
  bb.box(0.2, 0.2, 0.3, paintDark, [0, 0.84, 2.45]); // stick ram bracket
  bb.box(0.34, 0.05, 0.1, darkSteel, [0, 0.82, 2.85]);
  bb.box(0.14, 0.12, 0.1, black, [0.28, 0.25, 1.7]); // boom lamp
  bb.box(0.1, 0.08, 0.02, lens, [0.28, 0.25, 1.76]);
  bb.build(boomG);
  quad(T.model, 1.2, 0.3, boomG, 0.214, 0.4, 2.75, Math.PI / 2);
  quad(T.model, 1.2, 0.3, boomG, -0.214, 0.4, 2.75, -Math.PI / 2);

  // ------------------------------------------------------------ stick
  const stickG = new THREE.Group();
  stickG.position.z = DIM.L1;
  boomG.add(stickG);
  const sb = new Batch();
  sb.add(slab([[-0.62, 0.3], [-0.5, 0.45], [0.35, 0.34], [2.66, 0.11], [2.82, 0], [2.68, -0.11], [0.15, -0.24], [-0.14, -0.14]], 0.3, 0.035), paint);
  for (const sx of [-1, 1]) {
    sb.cyl(0.12, 0.04, paintDark, [sx * 0.16, 0, 0], 'x', 14);
    sb.cyl(0.1, 0.04, paintDark, [sx * 0.16, 0, DIM.L2], 'x', 14);
    sb.cyl(0.055, 0.05, steel, [sx * 0.19, 0, DIM.L2], 'x', 10);
    sb.tube([[sx * 0.08, 0.42, -0.1], [sx * 0.09, 0.4, 0.6], [sx * 0.09, 0.26, 1.7], [sx * 0.09, 0.19, 2.2]], 0.022, darkSteel);
  }
  sb.box(0.16, 0.2, 0.22, paintDark, [0, 0.46, 0.47]); // bucket ram bracket
  sb.cyl(0.05, 0.4, steel, [0, 0.05, 2.2], 'x', 10);
  sb.build(stickG);

  // ------------------------------------------------------------ bucket
  const bucketG = new THREE.Group();
  bucketG.position.z = DIM.L2;
  stickG.add(bucketG);
  const kb = new Batch();
  // wrapper plate (z, y); opening faces -y
  const outer: [number, number][] = [[1.3, -0.22], [1.2, 0.08], [0.98, 0.38], [0.66, 0.58], [0.34, 0.62], [0.1, 0.5], [0.0, 0.26], [0.1, -0.22]];
  const inner: [number, number][] = [[0.16, -0.22], [0.07, 0.24], [0.15, 0.45], [0.35, 0.55], [0.65, 0.52], [0.93, 0.33], [1.14, 0.05], [1.23, -0.22]];
  kb.add(slab([...outer, ...inner], 1.36, 0), bucketM);
  for (const sx of [-1, 1]) {
    kb.add(slab([...outer], 0.07, 0.012), bucketM, [sx * 0.71, 0, 0]);
    kb.box(0.09, 0.08, 1.16, darkSteel, [sx * 0.71, -0.21, 0.72]); // side cutter edge
    // ears for the stick pin and the link pin
    kb.add(slab([[-0.13, -0.08], [0.06, -0.14], [0.42, 0.3], [0.4, 0.58], [0.18, 0.56], [-0.1, 0.12]], 0.06), bucketM, [sx * 0.21, 0, 0]);
  }
  kb.cyl(0.06, 0.5, steel, [0, 0, 0], 'x', 10);
  kb.cyl(0.045, 0.52, steel, [0, 0.4, 0.12], 'x', 10);
  kb.box(1.46, 0.07, 0.2, darkSteel, [0, -0.205, 1.24]); // cutting edge
  for (const z of [0.6, 0.95]) kb.box(1.42, 0.035, 0.07, darkSteel, [0, z === 0.6 ? 0.61 : 0.43, z], [z === 0.6 ? 0.4 : 0.9, 0, 0]);
  for (let i = -2; i <= 2; i++) {
    kb.box(0.14, 0.11, 0.14, darkSteel, [i * 0.31, -0.2, 1.34]);
    kb.add(slab([[1.38, -0.25], [1.58, -0.2], [1.58, -0.185], [1.38, -0.14]], 0.09, 0.008), steel, [i * 0.31, 0, 0]);
  }
  kb.build(bucketG);

  const dirtGeo = heapGeo(0.66, 0.54, 0.55, 41, 8, 24);
  const bucketDirt = new THREE.Mesh(dirtGeo, soilMat(1.1, 0xc9b9a8));
  bucketDirt.position.set(0, 0.5, 0.66);
  bucketDirt.scale.y = 0.001;
  bucketDirt.rotation.x = Math.PI; // grows from the back plate toward the opening
  bucketG.add(bucketDirt);

  // ------------------------------------------------------------ hydraulics that follow the joints
  const boomRams = [-1, 1].map((sx) => ({
    a: new THREE.Vector3(sx * 0.36, 1.46, 1.68),
    b: new THREE.Vector3(),
    local: new THREE.Vector3(sx * 0.36, 0.36, 2.3),
    set: ram(cab, 0.085, 1.3, black, chrome, darkSteel),
  }));
  const stickA = new THREE.Vector3(), stickB = new THREE.Vector3();
  const stickRam = ram(cab, 0.095, 1.85, black, chrome, darkSteel);
  const bA = new THREE.Vector3(), bJ = new THREE.Vector3();
  const bucketRam = ram(stickG, 0.075, 1.3, black, chrome, darkSteel);
  // rocker + link (4-bar) in stick coordinates
  const linkGeo = new THREE.BoxGeometry(0.055, 0.1, 1);
  const bars = [0, 1, 2, 3].map(() => {
    const m = new THREE.Mesh(linkGeo, paintDark);
    m.castShadow = true;
    stickG.add(m);
    return m;
  });
  const linkPin = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.58, 10), steel);
  linkPin.rotation.z = Math.PI / 2;
  stickG.add(linkPin);
  const bar = (m: THREE.Mesh, x: number, y0: number, z0: number, y1: number, z1: number) => {
    const dy = y1 - y0, dz = z1 - z0;
    m.position.set(x, (y0 + y1) / 2, (z0 + z1) / 2);
    m.rotation.x = Math.atan2(-dy, dz);
    m.scale.z = Math.hypot(dy, dz) + 0.08;
  };
  const hoses = [-1, 1].map((sx) => ({
    a: new THREE.Vector3(sx * 0.11, 0.42, 4.2),
    b: new THREE.Vector3(sx * 0.08, 0.42, -0.1),
    pa: new THREE.Vector3(),
    pb: new THREE.Vector3(),
    set: hose(boomG, 0.026, rubber, 0.3),
  }));
  const footHoses = [-1, 1].map((sx) => ({
    a: new THREE.Vector3(sx * 0.14, 1.7, 0.45),
    local: new THREE.Vector3(sx * 0.11, 0.3, 0.2),
    b: new THREE.Vector3(),
    set: hose(cab, 0.03, rubber, 0.22),
  }));

  const rig = () => {
    boomG.updateMatrix();
    stickG.updateMatrix();
    for (const r of boomRams) r.set(r.a, r.b.copy(r.local).applyMatrix4(boomG.matrix));
    stickRam(stickA.set(0, 0.92, 2.45).applyMatrix4(boomG.matrix), stickB.set(0, 0.36, -0.52).applyMatrix4(stickG.matrix).applyMatrix4(boomG.matrix));
    // bucket linkage: joint J at distance R from the rocker pivot P and LL from the bucket ear E
    const c = Math.cos(bucketG.rotation.x), s = Math.sin(bucketG.rotation.x);
    const py = 0.05, pz = 2.2, R = 0.55, LL = 0.6;
    const ey = 0.4 * c - 0.12 * s, ez = DIM.L2 + 0.4 * s + 0.12 * c;
    const dy = ey - py, dz = ez - pz;
    const d = Math.min(R + LL - 1e-3, Math.hypot(dy, dz));
    const along = (R * R - LL * LL + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, R * R - along * along));
    const uy = dy / d, uz = dz / d;
    const jy = py + uy * along + uz * h, jz = pz + uz * along - uy * h;
    bar(bars[0], 0.2, py, pz, jy, jz);
    bar(bars[1], -0.2, py, pz, jy, jz);
    bar(bars[2], 0.27, jy, jz, ey, ez);
    bar(bars[3], -0.27, jy, jz, ey, ez);
    linkPin.position.set(0, jy, jz);
    bucketRam(bA.set(0, 0.52, 0.47), bJ.set(0, jy, jz));
    for (const hs of hoses) hs.set(hs.pa.copy(hs.a), hs.pb.copy(hs.b).applyMatrix4(stickG.matrix));
    for (const f of footHoses) f.set(f.a, f.b.copy(f.local).applyMatrix4(boomG.matrix));
  };

  let spot: THREE.SpotLight | null = null;
  if (headlight) {
    spot = new THREE.SpotLight(0xfff2cc, 160, 40, 0.55, 0.5, 1.2);
    spot.position.set(CX, TOP + 0.2, Z1 + 0.15);
    spot.target.position.set(0.8, 0, 12);
    cab.add(spot);
    cab.add(spot.target);
  }
  return { root, cab, boomG, stickG, bucketG, bucketDirt, beacon, headlight: spot, roll, rig };
}
