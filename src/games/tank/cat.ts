/** The sleeping tabby: rounded body with painted fur pattern, ears, whiskers, curling tail and a swiping paw. */
import * as THREE from 'three';
import { contactShadow, fbm } from '../../platform/gfx';
import { Bag, cached, quality, std } from './kit';
import { canvasTex, furColor, furRelief } from './textures';

export interface CatModel { root: THREE.Group; paw: THREE.Group; eyesOpen: THREE.Object3D; eyesShut: THREE.Object3D; zzz: THREE.Sprite; tail: THREE.Group }

const ORANGE = new THREE.Color(0xe0933f), STRIPE = new THREE.Color(0x9a4f18), CREAM = new THREE.Color(0xf6e8cc);
const tmp = new THREE.Color();

/** vertex colours from the final position: tabby stripes on the back, cream belly / muzzle / paws */
function paintFur(geo: THREE.BufferGeometry, pick: (x: number, y: number, z: number) => { stripe: number; cream: number }, uvScale: [number, number]) {
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const { stripe, cream } = pick(p.getX(i), p.getY(i), p.getZ(i));
    tmp.copy(ORANGE).lerp(STRIPE, stripe).lerp(CREAM, cream);
    col.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvScale[0], uv.getY(i) * uvScale[1]);
  return geo;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const wob = (x: number, z: number) => fbm((x + 8) / 16, (z + 8) / 16, 12, 2, 4) - 0.5;
/** 0..1 stripe strength for bands crossing axis value a */
const bands = (a: number) => clamp01((Math.sin(a) - 0.25) * 2.4);

export function buildCat(): CatModel {
  const root = new THREE.Group();
  const fur = cached('fur', () => {
    const rel = furRelief();
    return new THREE.MeshStandardMaterial({ vertexColors: true, map: furColor(), normalMap: rel.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.96, envMapIntensity: 0.6, emissive: 0x1a0c04 });
  });
  const seg = quality.mobile ? 28 : 56;
  const add = (geo: THREE.BufferGeometry, parent: THREE.Object3D = root) => {
    const m = new THREE.Mesh(geo, fur);
    m.castShadow = m.receiveShadow = quality.shadows;
    parent.add(m);
    return m;
  };
  const ball = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const g = new THREE.SphereGeometry(r, seg >> 1, seg >> 2);
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    return g;
  };

  // ---- body: a loaf with haunches, shoulders and a dip in the back
  const bg = new THREE.SphereGeometry(1, seg, seg >> 1);
  const p = bg.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) * 2.05 - 0.15, y = p.getY(i) * 1.3, z = p.getZ(i) * 1.5;
    const haunch = Math.exp(-(((x + 1.1) / 0.9) ** 2)), shoulder = Math.exp(-(((x - 1.3) / 0.7) ** 2)), waist = Math.exp(-((x / 0.6) ** 2));
    const k = 1 + haunch * 0.13 + shoulder * 0.04 - waist * 0.05;
    z *= k;
    if (y > 0) y *= k;
    if (y < -0.75) y = -0.75 + (y + 0.75) * 0.35; // flattened where it rests
    p.setXYZ(i, x, y + 1.15, z);
  }
  bg.computeVertexNormals();
  add(paintFur(bg, (x, y, z) => ({
    stripe: bands(x * 4.6 + wob(x, z) * 5 + Math.abs(z) * 0.6) * clamp01((y - 0.9) * 1.6),
    cream: clamp01((0.75 - y + wob(x, z) * 0.5) * 2.2),
  }), [6, 3]));
  // folded hind leg
  add(paintFur(ball(0.8, 1.15, 0.85, 0.55, -1.15, 0.78, 1.12), (x, y) => ({ stripe: bands(x * 5 + y * 3) * clamp01((y - 0.6) * 2), cream: clamp01((0.4 - y) * 3) }), [3, 2]));
  add(paintFur(ball(0.8, 1.15, 0.85, 0.55, -1.15, 0.78, -1.12), (x, y) => ({ stripe: bands(x * 5 + y * 3) * clamp01((y - 0.6) * 2), cream: clamp01((0.4 - y) * 3) }), [3, 2]));

  // ---- head
  const head = new THREE.Group();
  head.position.set(0.22, 0.22, 0);
  root.add(head);
  const headPick = (x: number, y: number, z: number) => ({
    stripe: clamp01(bands(z * 13 + wob(x, y) * 3 + 1.6) * clamp01((y - 1.7) * 3) + bands(y * 14) * clamp01((Math.abs(z) - 0.55) * 4) * (y < 1.7 ? 1 : 0)),
    cream: clamp01((1.12 - y - Math.abs(z) * 0.2 + wob(x, z) * 0.3) * 3.5) * (x > 2.2 ? 1 : 0.3),
  });
  add(paintFur(ball(0.9, 0.95, 0.92, 1.1, 2.2, 1.38, 0), headPick, [4, 2.5]), head);
  const cream = () => ({ stripe: 0, cream: 1 });
  for (const s of [-1, 1]) add(paintFur(ball(0.27, 0.9, 0.72, 1, 2.9, 1.16, s * 0.17), cream, [2, 1]), head);
  add(paintFur(ball(0.2, 1, 0.7, 1, 2.78, 0.94, 0), cream, [1.5, 1]), head);
  for (const s of [-1, 1]) add(paintFur(ball(0.44, 0.8, 0.8, 0.8, 2.36, 1.06, s * 0.52), headPick, [2, 1.5]), head);

  // ---- ears: cupped cones with a pink inside
  const pink = std(0xdd8a80, 0.8);
  const b = new Bag();
  for (const s of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.42, 0.8, 18);
    ear.scale(0.55, 1, 1);
    ear.rotateX(s * 0.42);
    ear.translate(2.1, 2.18, s * 0.53);
    add(paintFur(ear, (_x, y) => ({ stripe: clamp01((y - 2.3) * 3), cream: 0 }), [2, 1]), head);
    const inner = new THREE.ConeGeometry(0.28, 0.56, 14);
    inner.scale(0.35, 1, 1);
    b.add(pink, inner, { x: 2.245, y: 2.13, z: s * 0.53, rx: s * 0.42 });
  }
  // nose, mouth, whiskers
  b.add(std(0xc9605c, 0.45), new THREE.SphereGeometry(0.1, 10, 8), { x: 3.13, y: 1.27, sx: 0.7, sy: 0.65, sz: 1.1 });
  const line = std(0x4a2c1a, 0.8);
  b.tube(line, [[3.155, 1.22, 0], [3.16, 1.1, 0], [3.12, 1.03, 0.09], [3.07, 1.05, 0.17]], 0.013, 10);
  b.tube(line, [[3.16, 1.1, 0], [3.12, 1.03, -0.09], [3.07, 1.05, -0.17]], 0.013, 8);
  const whisker = std(0xfff8ea, 0.3);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    b.tube(whisker, [[3.04, 1.18 - i * 0.055, s * 0.26], [3.15, 1.2 - i * 0.1, s * 0.8], [2.98, 1.16 - i * 0.2, s * 1.35]], 0.008, 10);
  }
  b.build(head, false, false);

  // ---- front paws tucked under the chin
  for (const s of [-1, 1]) {
    add(paintFur(ball(0.4, 1.5, 0.66, 0.85, 2.05, 0.3, s * 0.55), (x, y) => ({ stripe: bands(y * 16) * clamp01((2.1 - x) * 2) * 0.6, cream: clamp01((x - 2.1) * 2.5) }), [2, 1.5]));
    for (const dz of [-0.1, 0.1]) {
      const toe = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.012, 5, 8, Math.PI * 0.55), line);
      toe.position.set(2.45, 0.3, s * 0.55 + dz);
      root.add(toe);
    }
  }

  // ---- eyes
  const eyesOpen = new THREE.Group();
  const eyesShut = new THREE.Group();
  const iris = cached('iris', () => new THREE.MeshStandardMaterial({ color: 0xd8d93a, emissive: 0x8a8010, roughness: 0.08 }));
  const pupil = std(0x0c0a06, 0.05);
  const glint = cached('glint', () => new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const open = new Bag(), shut = new Bag();
  for (const s of [-1, 1]) {
    const z = s * 0.34, x = 2.925;
    open.add(iris, new THREE.SphereGeometry(0.16, 16, 12), { x, y: 1.53, z, sx: 0.75 });
    open.add(pupil, new THREE.SphereGeometry(0.1, 10, 10), { x: x + 0.095, y: 1.53, z, sx: 0.4, sy: 1.25, sz: 0.38 });
    open.add(glint, new THREE.SphereGeometry(0.025, 6, 5), { x: x + 0.135, y: 1.59, z: z + 0.035 });
    const lid = new THREE.TorusGeometry(0.15, 0.024, 6, 14, Math.PI * 0.85);
    lid.rotateZ(Math.PI * 1.075);
    lid.rotateY(Math.PI / 2);
    shut.add(line, lid, { x: x + 0.085, y: 1.55, z });
  }
  open.build(eyesOpen, false, false);
  shut.build(eyesShut, false, false);
  eyesOpen.visible = false;
  head.add(eyesOpen, eyesShut);

  // ---- tail curling around the hip
  const tail = new THREE.Group();
  tail.position.set(-2.1, 1.0, 0);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.1, 0, 0), new THREE.Vector3(-0.55, -0.3, 0.3), new THREE.Vector3(-0.75, -0.65, 1.05),
    new THREE.Vector3(-0.15, -0.74, 1.7), new THREE.Vector3(0.9, -0.76, 1.85),
  ]);
  const TS = quality.mobile ? 20 : 36, RS = 12;
  const tg = new THREE.TubeGeometry(curve, TS, 1, RS, false);
  const tp = tg.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  const along = new Float32Array(tp.count);
  for (let i = 0; i <= TS; i++) {
    curve.getPointAt(i / TS, c);
    const k = 0.32 - (i / TS) * 0.12;
    for (let j = 0; j <= RS; j++) {
      const n = i * (RS + 1) + j;
      v.fromBufferAttribute(tp, n).sub(c).multiplyScalar(k).add(c);
      tp.setXYZ(n, v.x, v.y, v.z);
      along[n] = i / TS;
    }
  }
  tg.computeVertexNormals();
  let n = 0;
  add(paintFur(tg, () => { const a = along[n++]; return { stripe: a > 0.86 ? 1 : bands(a * 40), cream: 0 }; }, [6, 1]), tail);
  const end = curve.getPointAt(1);
  add(paintFur(ball(0.2, 1, 1, 1, end.x, end.y, end.z), () => ({ stripe: 1, cream: 0 }), [1, 1]), tail);
  root.add(tail);

  // ---- the swiping paw
  const paw = new THREE.Group();
  paw.position.set(1.4, 0.6, -0.9);
  const arm = new THREE.CapsuleGeometry(0.3, 3.3, 6, 14);
  arm.rotateZ(-Math.PI / 2);
  arm.translate(1.95, 0, 0);
  add(paintFur(arm, (x) => ({ stripe: bands(x * 5.5) * 0.9, cream: clamp01((x - 2.9) * 2) }), [2, 4]), paw);
  add(paintFur(ball(0.45, 1.1, 0.65, 1, 3.9, 0, 0), () => ({ stripe: 0, cream: 1 }), [2, 1.5]), paw);
  const claws = new Bag();
  for (const z of [-0.25, -0.08, 0.09, 0.26]) claws.add(whisker, new THREE.ConeGeometry(0.045, 0.24, 6), { x: 4.43, y: -0.05, z, rz: -Math.PI / 2 - 0.3 });
  claws.build(paw, false, false);
  paw.visible = false;
  root.add(paw);

  const blob = contactShadow(6.4, 4.8, quality.shadows ? 0.35 : 0.55);
  blob.position.set(0.3, 0.03, 0.2);
  root.add(blob);

  const tex = canvasTex('zzz', 128, 64, (g) => {
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#3a3050';
    g.lineWidth = 6;
    g.font = 'bold 44px sans-serif';
    g.strokeText('Zzz', 10, 48);
    g.fillText('Zzz', 10, 48);
  });
  const zzz = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  zzz.scale.set(3, 1.5, 1);
  zzz.position.set(2.2, 3.6, 0);
  root.add(zzz);
  return { root, paw, eyesOpen, eyesShut, zzz, tail };
}
