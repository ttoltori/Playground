/** Floating props, pickups and torpedoes. Ships live in ships.ts, the bathhouse in room.ts. */
import * as THREE from 'three';
import { mat, rbox, worldUV } from '../../platform/gfx';
import { Kit } from './ships';
import { bubbleDisc, canvasTex, terry } from './tex';

export { buildShip, type ShipModel, type ShipOpts } from './ships';
export { buildRoom, lampName, type Room } from './room';

const gloss = (color: number, o: { roughness?: number; emissive?: number } = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: o.roughness ?? 0.22, emissive: o.emissive ?? 0, envMapIntensity: 1 });

const ball = (m: THREE.Material, r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, seg = 22) => {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)), m);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  return mesh;
};

export function buildDuck(): THREE.Group {
  const g = new THREE.Group();
  const y = gloss(0xffc90e, { roughness: 0.2 });
  const orange = gloss(0xf2660f);
  const white = gloss(0xffffff, { roughness: 0.15 });
  const black = gloss(0x0c0c0c, { roughness: 0.1 });
  g.add(ball(y, 1, 0.95, 0.7, 1.2, 0, 0.55, 0, 28));
  g.add(ball(y, 0.42, 1, 0.8, 1.4, 0, 0.95, 0.45)); // chest/neck
  g.add(ball(y, 0.56, 1, 0.96, 1, 0, 1.36, 0.7, 28));
  g.add(ball(orange, 0.24, 1.05, 0.34, 1.25, 0, 1.3, 1.24));
  g.add(ball(orange, 0.2, 1, 0.28, 1.15, 0, 1.19, 1.2));
  for (const s of [-1, 1]) {
    g.add(ball(white, 0.12, 1, 1, 0.6, s * 0.26, 1.52, 1.12, 12));
    g.add(ball(black, 0.075, 1, 1, 0.6, s * 0.27, 1.52, 1.18, 10));
    const wing = ball(y, 0.5, 0.3, 0.72, 1.35, s * 0.86, 0.68, -0.12);
    wing.rotation.x = -0.2;
    g.add(wing);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.7, 14), y);
  tail.rotation.x = -1.0;
  tail.position.set(0, 0.95, -1.12);
  g.add(tail);
  g.scale.setScalar(1.1);
  return g;
}

export function buildSoap(): THREE.Group {
  const g = new THREE.Group();
  const soap = new THREE.Mesh(rbox(1.9, 0.6, 1.2, 0.28, 4), gloss(0xf29cb2, { roughness: 0.3 }));
  soap.position.y = 0.12;
  const t = canvasTex(256, 128, (c) => {
    c.strokeStyle = c.fillStyle = 'rgba(150,50,80,0.6)';
    c.lineWidth = 6;
    c.beginPath();
    c.ellipse(128, 64, 116, 52, 0, 0, 7);
    c.stroke();
    c.font = 'bold 50px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('장미비누', 128, 67);
  });
  const stamp = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.62), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.4 }));
  stamp.rotation.x = -Math.PI / 2;
  stamp.position.y = 0.425;
  g.add(soap, stamp);
  return g;
}

export function buildFoamPatch(r: number): THREE.Mesh {
  const tex = bubbleDisc(512, 520);
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 36), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.88, depthWrite: false, color: 0xf4fbff }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

export function buildTowel(w: number, d: number): THREE.Mesh {
  const s = terry();
  const geo = new THREE.BoxGeometry(w, 0.14, d, 20, 1, 14);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, p.getY(i) + Math.sin(x * 2.3 + z) * 0.035 + Math.sin(z * 3.7 - x * 0.8) * 0.028);
  }
  geo.computeVertexNormals();
  const cloth = (color: number) => new THREE.MeshStandardMaterial({ color, map: s.map, normalMap: s.normalMap, roughness: 1 });
  const m = new THREE.Mesh(geo, cloth(0x3f9e54));
  m.position.y = 0.02;
  // woven stripes of a bathhouse towel, following the folds
  const stripeMat = cloth(0xf1e6b8);
  for (const off of [-0.36, -0.27, 0.27, 0.36]) {
    const g = new THREE.PlaneGeometry(w * 0.04, d, 1, 14);
    g.rotateX(-Math.PI / 2);
    g.translate(off * w, 0, 0);
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const x = q.getX(i), z = q.getZ(i);
      q.setY(i, 0.078 + Math.sin(x * 2.3 + z) * 0.035 + Math.sin(z * 3.7 - x * 0.8) * 0.028);
    }
    g.computeVertexNormals();
    m.add(new THREE.Mesh(g, stripeMat));
  }
  return m;
}

export function buildPickup(kind: 'wind' | 'glue' | 'torp'): THREE.Group {
  const g = new THREE.Group();
  const kit = new Kit();
  if (kind === 'wind') {
    const brass = new THREE.MeshStandardMaterial({ color: 0xffc232, metalness: 0.95, roughness: 0.2, emissive: 0x4a2c00 });
    const chrome = mat.chrome();
    for (const s of [-1, 1]) {
      const loop = new THREE.TorusGeometry(0.3, 0.1, 10, 24);
      kit.add(brass, loop, s * 0.34, 0.3, 0);
    }
    kit.cyl(brass, 0.17, 0.17, 0.3, 0, 0.2, 0, 16);
    kit.cyl(chrome, 0.09, 0.09, 0.62, 0, -0.22, 0, 12);
    kit.box(chrome, 0.26, 0.2, 0.1, 0, -0.5, 0, 0.03);
  } else if (kind === 'glue') {
    const yellow = gloss(0xf2cc10, { emissive: 0x2a2200 });
    const blue = gloss(0x2458c8);
    kit.add(yellow, new THREE.CapsuleGeometry(0.3, 0.45, 6, 18), 0, -0.06, 0);
    kit.cyl(blue, 0.13, 0.26, 0.26, 0, 0.55, 0, 18);
    kit.cyl(blue, 0.06, 0.09, 0.2, 0, 0.77, 0, 12);
    const label = canvasTex(256, 96, (c) => {
      c.fillStyle = '#d0262a';
      c.fillRect(0, 0, 256, 96);
      c.fillStyle = '#fff';
      c.font = 'bold 44px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (const x of [64, 192]) c.fillText('본드', x, 50);
    });
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.306, 0.306, 0.36, 24, 1, true), new THREE.MeshStandardMaterial({ map: label, roughness: 0.5 })));
  } else {
    const red = gloss(0xc22a24, { roughness: 0.55, emissive: 0x2a0806 });
    const wood = mat.wood(0xf0cc90, { transparent: false });
    const head = gloss(0x8a1a10, { roughness: 0.8 });
    kit.box(red, 1.0, 0.36, 0.7, 0, 0, 0, 0.04);
    kit.box(mat.rubber({ transparent: false }), 0.96, 0.24, 0.02, 0, 0, 0.352, 0.005);
    for (let i = 0; i < 3; i++) {
      kit.cyl(wood, 0.035, 0.035, 1.0, -0.05, 0.22, (i - 1) * 0.17, 8, 0, 0, Math.PI / 2);
      kit.add(head, new THREE.SphereGeometry(0.075, 10, 8), 0.46, 0.22, (i - 1) * 0.17);
    }
    const label = canvasTex(256, 128, (c) => {
      c.fillStyle = '#f1e3c0';
      c.fillRect(0, 0, 256, 128);
      c.fillStyle = '#b32018';
      c.font = 'bold 56px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('UN 성냥', 128, 68);
    });
    const top = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.4), new THREE.MeshStandardMaterial({ map: label, roughness: 0.6 }));
    top.rotation.x = -Math.PI / 2;
    top.position.set(0, 0.182, 0);
    g.add(top);
  }
  kit.build(g);
  g.scale.setScalar(1.15);
  return g;
}

export function buildTorpedo(enemy: boolean): THREE.Group {
  const g = new THREE.Group();
  const wood = mat.wood(enemy ? 0x9a7444 : 0xf0cc90, { transparent: false });
  const stick = new THREE.Mesh(worldUV(rbox(0.09, 0.09, 1.2, 0.02), 0.6), wood);
  const head = ball(gloss(enemy ? 0x4a1a1a : 0xd8261a, { roughness: 0.6 }), 0.1, 1, 1, 1.45, 0, 0, -0.62, 14);
  g.add(stick, head);
  return g;
}
