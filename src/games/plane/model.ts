/** The rubber-band model plane kit (balsa stick, tissue wings, red prop, wire gear) and the hand holding it. */
import * as THREE from 'three';
import { mat, rbox } from '../../platform/gfx';
import { Batch, V, balsaSurface, canvasTex, rod, surfMat } from './art';
import { mulberry } from './levels';
import type { PlaneSpec } from './physics';

export interface PlaneModel {
  root: THREE.Group;
  prop: THREE.Group;
  bandMesh: THREE.Mesh;
  /** show the rubber band with the twist for this tension (0..~1.2) */
  setBand(tension: number): void;
}

const BAND_LEN = 0.435;
const BAND_TWISTS = [0.5, 2, 4, 6.5, 9, 12, 15, 18];
let bandGeos: THREE.BufferGeometry[] | null = null;
function bandGeometries() {
  if (bandGeos) return bandGeos;
  bandGeos = BAND_TWISTS.map((tw, lvl) => {
    const parts: THREE.BufferGeometry[] = [];
    const knot = Math.max(0, lvl - 4) / 3; // the band starts to ball up when wound hard
    for (const ph of [0, Math.PI]) {
      const pts: THREE.Vector3[] = [];
      const n = 40 + Math.round(tw * 10);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const ends = Math.min(1, t * 14, (1 - t) * 14);
        const r = (0.0036 + knot * 0.0035 * Math.abs(Math.sin(t * Math.PI * 13))) * ends;
        const a = ph + t * tw * Math.PI * 2;
        pts.push(V(Math.cos(a) * r, Math.sin(a) * r, (t - 0.5) * BAND_LEN));
      }
      parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, 0.0018, 5).toNonIndexed());
    }
    const b = new Batch();
    const m = new THREE.MeshBasicMaterial();
    parts.forEach((p) => b.add(p, m));
    const holder = new THREE.Group();
    const g = b.flush(holder)[0]!.geometry;
    m.dispose();
    return g;
  });
  return bandGeos;
}

/** tissue paper: fibres, crinkles, coloured tips, a star sticker. u = root..tip, v = leading..trailing edge */
function tissueTex(color: number) {
  const hex = `#${color.toString(16).padStart(6, '0')}`;
  return canvasTex(256, 128, (g) => {
    const r = mulberry(color + 3);
    g.fillStyle = '#f6f2e6';
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = hex;
    g.fillRect(186, 0, 70, 128);
    g.fillRect(172, 0, 7, 128);
    // fibres
    for (let i = 0; i < 700; i++) {
      g.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,0.28)' : 'rgba(120,105,80,0.14)';
      const x = r() * 256;
      const y = r() * 128;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 14, y + (r() - 0.5) * 6);
      g.stroke();
    }
    // glue shading along each rib
    for (let i = 0; i <= 8; i++) {
      g.fillStyle = 'rgba(150,110,50,0.22)';
      g.fillRect(i * 32 - 2, 0, 4, 128);
    }
    // sticker
    g.fillStyle = hex;
    g.beginPath();
    g.arc(112, 64, 17, 0, 7);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const k = i % 2 ? 5 : 13;
      g.lineTo(112 + Math.cos(a) * k, 64 + Math.sin(a) * k);
    }
    g.fill();
  });
}

interface Panel {
  span: number; // root..tip length
  chord: number;
  camber: number;
  ribs: number;
  tipStart: number; // fraction where the tip starts to round off
  u0: number; // texture range along span
  u1: number;
}

/** point on a framed tissue panel in panel space: x = span, y = camber, z = chord (centred) */
function panelPoint(p: Panel, a: number, c: number, sag = 0) {
  const t = Math.max(0, (a - p.tipStart) / (1 - p.tipStart));
  const ch = p.chord * Math.max(0.06, Math.sqrt(Math.max(0, 1 - t * t * 0.94)));
  const bow = Math.sin(Math.PI * Math.pow(c, 0.7));
  return V(a * p.span, p.camber * bow - sag * bow * Math.abs(Math.sin(a * p.ribs * Math.PI)), -ch / 2 + (p.chord - ch) * 0.3 + ch * c);
}

/** tissue skin + bamboo frame of one panel, placed by `m` */
function addPanel(b: Batch, tissue: THREE.Material, wood: THREE.Material, p: Panel, m: THREE.Matrix4) {
  const na = p.ribs * 4;
  const nc = 8;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= na; i++) {
    for (let j = 0; j <= nc; j++) {
      const v = panelPoint(p, i / na, j / nc, 0.0016);
      pos.push(v.x, v.y, v.z);
      uv.push(p.u0 + (p.u1 - p.u0) * (i / na), j / nc);
    }
  }
  for (let i = 0; i < na; i++) {
    for (let j = 0; j < nc; j++) {
      const a = i * (nc + 1) + j;
      const c = a + nc + 1;
      idx.push(a, a + 1, c, c, a + 1, c + 1);
    }
  }
  const skin = new THREE.BufferGeometry();
  skin.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  skin.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  skin.setIndex(idx);
  skin.computeVertexNormals();
  skin.applyMatrix4(m);
  b.add(skin, tissue);

  const tube = (pts: THREE.Vector3[], r: number) => {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 3, r, 5);
    g.applyMatrix4(m);
    b.add(g, wood);
  };
  const edge = (c: number) => Array.from({ length: 17 }, (_, i) => panelPoint(p, i / 16, c));
  tube(edge(0), 0.0036);
  tube(edge(1), 0.0022);
  tube([0, 0.25, 0.5, 0.75, 1].map((c) => panelPoint(p, 1, c)), 0.0024);
  for (let i = 0; i <= p.ribs - 1; i++) {
    const a = i / p.ribs;
    tube([0, 0.12, 0.3, 0.5, 0.75, 1].map((c) => panelPoint(p, a, c).add(V(0, 0.0006, 0))), 0.0017);
  }
}

function propGeometry() {
  // one blade outline along +x, then twisted about x so it has pitch
  const s = new THREE.Shape();
  s.moveTo(0.008, -0.004);
  s.bezierCurveTo(0.04, -0.008, 0.07, -0.022, 0.1, -0.019);
  s.bezierCurveTo(0.122, -0.015, 0.12, 0.012, 0.096, 0.016);
  s.bezierCurveTo(0.06, 0.02, 0.035, 0.007, 0.008, 0.005);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.0022, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 2, curveSegments: 14 });
  g.translate(0, 0, -0.0011);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const a = 0.75 - 0.45 * Math.min(1, Math.max(0, x / 0.115));
    const y = p.getY(i);
    const z = p.getZ(i);
    p.setXYZ(i, x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a));
  }
  g.computeVertexNormals();
  return g;
}

export function buildPlane(color: number, spec: PlaneSpec): PlaneModel {
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const inner = new THREE.Group();
  root.add(inner);

  const balsa = surfMat(balsaSurface(), [1, 1], { envMapIntensity: 0.6 });
  const tex = tissueTex(color);
  const tissue = new THREE.MeshStandardMaterial({
    map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.16,
    roughness: 0.55, side: THREE.DoubleSide, transparent: true, opacity: 0.88,
  });
  const wire = mat.steel(0xaeb4bc);
  const red = mat.plastic(0xd8221c, { envMapIntensity: 1.1 });
  const tyre = mat.rubber();
  const thread = mat.fabric(color);

  const sx = spec.id === 'gull' ? 1.3 : spec.id === 'bolt' ? 0.82 : 1;
  const chord = spec.id === 'gull' ? 0.12 : spec.id === 'bolt' ? 0.15 : 0.13;
  const b = new Batch();

  // fuselage stick (grain runs along z) with glued-on wing seat blocks
  b.add(rbox(0.013, 0.015, 0.5, 0.003), balsa, 0, 0, 0, 0, 0, 0, 0.09);
  for (const z of [-0.09, -0.01]) {
    b.add(rbox(0.03, 0.01, 0.012, 0.002), balsa, 0, 0.012, z, 0, 0, 0, 0.09);
    // rubber ring strapping the wing to the stick
    b.add(new THREE.TorusGeometry(0.014, 0.0016, 5, 16), thread, 0, 0.005, z);
  }

  // main wings with dihedral
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const s of [-1, 1]) {
    const m = new THREE.Matrix4().compose(V(s * 0.006, 0.019, -0.05), q.setFromEuler(e.set(0, 0, s * 0.13)), V(1, 1, 1));
    m.multiply(new THREE.Matrix4().makeScale(s, 1, 1));
    addPanel(b, tissue, balsa, { span: 0.28 * sx, chord, camber: 0.012, ribs: spec.id === 'gull' ? 8 : 6, tipStart: 0.72, u0: 0, u1: 1 }, m);
    // tailplane
    const t = new THREE.Matrix4().makeTranslation(0, 0.009, 0.215).multiply(new THREE.Matrix4().makeScale(s, 1, 1));
    addPanel(b, tissue, balsa, { span: 0.11, chord: 0.072, camber: 0.002, ribs: 3, tipStart: 0.5, u0: 0.3, u1: 1 }, t);
  }
  // fin: a panel stood upright
  const fin = new THREE.Matrix4().makeTranslation(0, 0.009, 0.232).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  addPanel(b, tissue, balsa, { span: 0.08, chord: 0.07, camber: 0, ribs: 2, tipStart: 0.45, u0: 0.74, u1: 1 }, fin);

  // nose bearing, shaft guides and the rear rubber hook
  b.add(rbox(0.022, 0.034, 0.028, 0.006), red, 0, -0.005, -0.255);
  b.add(rod(V(0, -0.003, -0.287), V(0, -0.003, -0.24), 0.0022), wire);
  b.add(rod(V(0, -0.003, -0.24), V(0, -0.017, -0.228), 0.0022), wire);
  b.add(rod(V(0, -0.006, 0.205), V(0, -0.022, 0.2), 0.0022), wire);
  b.add(rod(V(0, -0.022, 0.2), V(0, -0.018, 0.188), 0.0022), wire);
  // wire landing gear with small wheels + tail skid
  for (const s of [-1, 1]) {
    const hub = V(s * 0.045, -0.032, -0.175);
    b.add(rod(V(s * 0.005, -0.006, -0.19), hub, 0.002), wire);
    b.add(rod(V(s * 0.005, -0.006, -0.15), hub, 0.002), wire);
    b.add(rod(hub, V(s * 0.056, -0.032, -0.175), 0.0018), wire);
    b.add(new THREE.TorusGeometry(0.0095, 0.0042, 8, 18), tyre, s * 0.052, -0.032, -0.175, 0, Math.PI / 2, 0);
    b.add(new THREE.CylinderGeometry(0.0075, 0.0075, 0.005, 14), red, s * 0.052, -0.032, -0.175, 0, 0, Math.PI / 2);
  }
  b.add(rod(V(0, -0.006, 0.228), V(0, -0.028, 0.25), 0.0018), wire);
  b.flush(inner);

  // rubber band: its own material (the game reddens it near the limit)
  const geos = bandGeometries();
  const band = new THREE.Mesh(geos[0], new THREE.MeshStandardMaterial({ color: 0xd8a23a, roughness: 0.55 }));
  band.position.set(0, -0.017, -0.018);
  inner.add(band);

  // red plastic propeller with spinner and wire hook
  const prop = new THREE.Group();
  prop.position.set(0, -0.003, -0.285);
  const pb = new Batch();
  const blade = propGeometry();
  pb.add(blade, red);
  pb.add(blade, red, 0, 0, 0, 0, 0, Math.PI);
  blade.dispose();
  pb.add(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 16), red, 0, 0, 0, Math.PI / 2);
  pb.add(new THREE.SphereGeometry(0.008, 14, 10), mat.plastic(0xffc828), 0, 0, -0.008);
  pb.add(new THREE.TorusGeometry(0.0045, 0.0017, 6, 12, Math.PI * 1.5), wire, 0, 0, -0.019, 0, Math.PI / 2, 0);
  pb.flush(prop);
  inner.add(prop);
  inner.scale.setScalar(3);

  return {
    root,
    prop,
    bandMesh: band,
    setBand(t: number) {
      const i = Math.max(0, Math.min(geos.length - 1, Math.round(t * (geos.length - 1))));
      if (band.geometry !== geos[i]) band.geometry = geos[i]!;
    },
  };
}

/** A child's hand pinching the stick plus a sleeve. Both parts are named 'hand' so the game can hide them. */
export function buildHand(): THREE.Object3D[] {
  const skin = new THREE.MeshStandardMaterial({ color: 0xe9b48c, roughness: 0.6, envMapIntensity: 0.5 });
  const cloth = mat.fabric(0x7fb0e0);
  const cuff = mat.fabric(0xf2f4f8);
  const b = new Batch();
  const hand = new THREE.Group();
  const cap = (a: THREE.Vector3, c: THREE.Vector3, r: number) => {
    b.add(rod(a, c, r, 10), skin);
    b.add(new THREE.SphereGeometry(r, 10, 8), skin, a.x, a.y, a.z);
    b.add(new THREE.SphereGeometry(r, 10, 8), skin, c.x, c.y, c.z);
  };
  b.add(rbox(0.07, 0.055, 0.1, 0.026), skin, 0.012, -0.082, 0.05, 0.25, 0, -0.1);
  // three curled fingers under the stick, index and thumb pinching it
  for (let i = 0; i < 4; i++) {
    const z = -0.008 + i * 0.026;
    const y = i === 0 ? 0 : -0.02;
    cap(V(0.03, -0.08, z), V(-0.035, -0.06 + y * 0.3, z - 0.004), 0.0135);
    cap(V(-0.035, -0.06 + y * 0.3, z - 0.004), V(-0.027, -0.024 + y, z - 0.008), 0.0115);
  }
  cap(V(0.042, -0.08, 0.05), V(0.035, -0.035, 0.012), 0.017);
  cap(V(0.035, -0.035, 0.012), V(0.024, -0.004, -0.004), 0.013);
  const sleeve = new THREE.Group();
  cap(V(0.018, -0.095, 0.09), V(0.035, -0.17, 0.25), 0.031);
  b.flush(hand);
  b.add(rod(V(0.035, -0.17, 0.25), V(0.11, -0.45, 0.82), 0.055, 16), cloth);
  b.add(new THREE.SphereGeometry(0.055, 14, 10), cloth, 0.035, -0.17, 0.25);
  b.add(rod(V(0.031, -0.155, 0.218), V(0.043, -0.2, 0.31), 0.06, 16), cuff);
  b.flush(sleeve);
  hand.name = sleeve.name = 'hand';
  return [hand, sleeve];
}

