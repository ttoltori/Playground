/** The two places: a Korean school sports ground and the Han river park. Static dressing is batched. */
import * as THREE from 'three';
import { contactShadow, pbr, rbox, worldUV } from '../../platform/gfx';
import { Baker } from './bake';
import { type LevelCfg, mulberry } from './levels';
import {
  bannerTexture, bladeTexture, canvasTex, chalkTexture, facadeMats, leafTexture, markMat, meshFenceTexture, netTexture, rippleMaps, taegukTexture, type BakedMats,
} from './textures';

export interface SceneryKit { g: THREE.Group; m: BakedMats; mobile: boolean }
export type SceneryUpdate = (time: number) => void;

/** flat ground sheet with slow colour patches so the tiling does not read from a distance */
function ground(kit: SceneryKit, mat: THREE.MeshStandardMaterial, x0: number, x1: number, z0: number, z1: number, y: number, amp = 0.14) {
  const w = x1 - x0;
  const d = z1 - z0;
  const step = kit.mobile ? 8 : 4;
  const geo = new THREE.PlaneGeometry(w, d, Math.min(120, Math.ceil(w / step)), Math.min(120, Math.ceil(d / step)));
  geo.rotateX(-Math.PI / 2);
  geo.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  worldUV(geo);
  const p = geo.attributes.position!;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const n = Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) * Math.sin(z * 0.093 + Math.sin(x * 0.05) * 2.4);
    const n2 = Math.sin(x * 0.31 + z * 0.17) * Math.sin(z * 0.27 - x * 0.13);
    const v = 1 + (n * 0.7 + n2 * 0.3) * amp;
    col.set([v, v, v * (1 - n * amp * 0.25)], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  mat.vertexColors = true;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  kit.g.add(mesh);
  return mesh;
}

function surface(name: 'grass' | 'sand' | 'asphalt', color: number, repeat: number, bump = 1) {
  const m = pbr(name, color, { repeat, bump, metalness: 0 });
  m.metalnessMap = null;
  m.envMapIntensity = 0.35;
  return m;
}

function chalkLine(kit: SceneryKit, mat: THREE.MeshStandardMaterial, x: number, z: number, len: number, w: number, rot = 0, y = 0.022) {
  const geo = new THREE.PlaneGeometry(len, w);
  const uv = geo.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (len / 4));
  const m = new THREE.Mesh(geo, mat);
  m.rotation.set(-Math.PI / 2, 0, rot);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  m.renderOrder = -8;
  kit.g.add(m);
  return m;
}

// ------------------------------------------------------------------ plants
interface TreeSpec { x: number; z: number; h: number; r: number; tone: number }

function trees(kit: SceneryKit, list: TreeSpec[], hue: number) {
  const r = mulberry(77);
  const quads = kit.mobile ? 16 : 34;
  // one foliage clump: many leaf cards scattered in a unit ball, lit as if it were round
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const base = new THREE.PlaneGeometry(0.95, 0.95);
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < quads; i++) {
    c.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize().multiplyScalar(0.35 + r() * 0.55);
    e.set(r() * 6.3, r() * 6.3, r() * 6.3);
    for (let k = 0; k < 4; k++) {
      v.fromBufferAttribute(base.attributes.position!, k).applyEuler(e).add(c);
      pos.push(v.x, v.y, v.z);
      v.normalize();
      v.y += 0.35;
      v.normalize();
      nor.push(v.x, v.y, v.z);
      uv.push(base.attributes.uv!.getX(k), base.attributes.uv!.getY(k));
    }
    for (let k = 0; k < 6; k++) idx.push(base.index!.getX(k) + i * 4);
  }
  base.dispose();
  const clump = new THREE.BufferGeometry();
  clump.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  clump.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  clump.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  clump.setIndex(idx);
  const leaf = new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.5, emissive: 0x0c1806 });
  leaf.onBeforeCompile = (s) => {
    // back faces keep the outward clump normal, otherwise half the leaves go black
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  const per = kit.mobile ? 5 : 9;
  const crowns = new THREE.InstancedMesh(clump, leaf, list.length * per);
  const bark = pbr('wood', 0x8a6f58, { repeat: [3, 1], bump: 2.5, metalness: 0 });
  bark.metalnessMap = null;
  const trunkGeo = new THREE.CylinderGeometry(0.7, 1, 1, kit.mobile ? 6 : 9);
  trunkGeo.translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, bark, list.length * 3);
  const d = new THREE.Object3D();
  const col = new THREE.Color();
  let ci = 0;
  let ti = 0;
  for (const t of list) {
    const put = (x: number, y: number, z: number, sx: number, sy: number, rz: number, ry: number) => {
      d.position.set(x, y, z);
      d.rotation.set(0, ry, rz);
      d.scale.set(sx, sy, sx);
      d.updateMatrix();
      trunks.setMatrixAt(ti++, d.matrix);
    };
    put(t.x, 0, t.z, 0.34, t.h * 0.85, 0, r() * 6);
    put(t.x, t.h * 0.5, t.z, 0.16, t.r * 0.95, 0.75, r() * 6);
    put(t.x, t.h * 0.62, t.z, 0.13, t.r * 0.85, -0.8, r() * 6);
    for (let i = 0; i < per; i++) {
      const a = i * 2.4 + r();
      const rad = i === 0 ? 0 : t.r * (0.35 + r() * 0.35);
      const y = t.h + (i === 0 ? t.r * 0.55 : (r() - 0.35) * t.r * 0.9);
      d.position.set(t.x + Math.cos(a) * rad, y, t.z + Math.sin(a) * rad);
      d.rotation.set(0, r() * 6.3, 0);
      d.scale.setScalar(t.r * (0.52 + r() * 0.2) * (kit.mobile ? 1.15 : 1));
      d.updateMatrix();
      crowns.setMatrixAt(ci, d.matrix);
      col.setHSL(hue + (t.tone - 1) * 0.025 + (r() - 0.5) * 0.03, 0.2, 0.72 + r() * 0.24);
      crowns.setColorAt(ci++, col);
    }
  }
  crowns.castShadow = trunks.castShadow = true;
  trunks.receiveShadow = true;
  crowns.computeBoundingSphere();
  trunks.computeBoundingSphere();
  kit.g.add(crowns, trunks);
}

/** instanced grass blades (or reeds) */
function tufts(kit: SceneryKit, n: number, h: number, color: number, place: (i: number, r: () => number) => [number, number], clear: LevelCfg['shots'] = []) {
  const a = new THREE.PlaneGeometry(1, 1);
  a.translate(0, 0.5, 0);
  const b = a.clone().rotateY(Math.PI / 2);
  const geo = new THREE.BufferGeometry();
  const join = (name: 'position' | 'uv') => {
    const x = a.attributes[name]!.array;
    const y = b.attributes[name]!.array;
    return new THREE.BufferAttribute(new Float32Array([...x, ...y]), a.attributes[name]!.itemSize);
  };
  geo.setAttribute('position', join('position'));
  geo.setAttribute('uv', join('uv'));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(Array.from({ length: 8 }, () => [0, 1, 0]).flat()), 3));
  const ai = Array.from(a.index!.array);
  geo.setIndex([...ai, ...ai.map((i) => i + 4)]);
  a.dispose();
  b.dispose();
  const m = new THREE.MeshStandardMaterial({ map: bladeTexture(), color, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.35 });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  const im = new THREE.InstancedMesh(geo, m, n);
  const r = mulberry(n * 31 + 1);
  const d = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const [x, z] = place(i, r);
    // no blades poking through the painted targets
    const painted = clear.some((s) => Math.hypot(x - s.target.x, z - s.target.z) < 13);
    d.position.set(x, painted ? -5 : 0, z);
    d.rotation.set(0, r() * 6.3, 0);
    const s = 0.6 + r() * 0.8;
    d.scale.set(h * 1.4 * s, h * s, h * 1.4 * s);
    d.updateMatrix();
    im.setMatrixAt(i, d.matrix);
  }
  im.receiveShadow = true;
  im.computeBoundingSphere();
  kit.g.add(im);
}

/** distant wooded ridge so the horizon is not a ruler line */
function mountains(kit: SceneryKit, radius: number, height: number, color: number, haze: number, seed: number) {
  const seg = 160;
  const geo = new THREE.CylinderGeometry(radius, radius, 1, seg, 1, true);
  const p = geo.attributes.position!;
  const col = new Float32Array(p.count * 3);
  const top = new THREE.Color(color);
  const bot = new THREE.Color(haze);
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const up = p.getY(i) > 0;
    const h = height * (0.55 + 0.25 * Math.sin(a * 5 + seed) + 0.14 * Math.sin(a * 13 + seed * 2.3) + 0.06 * Math.sin(a * 37));
    p.setY(i, up ? h : -2);
    const c = up ? top : bot;
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  kit.g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, toneMapped: false })));
}

// ------------------------------------------------------------------ small props
function bench(b: Baker, m: BakedMats, unit: THREE.BufferGeometry, x: number, z: number, ry: number) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  const at = (lx: number, y: number, lz: number): [number, number, number] => [x + lx * c + lz * s, y, z - lx * s + lz * c];
  for (let i = 0; i < 3; i++) b.add(m.wood, unit, { at: at(0, 0.46, -0.16 + i * 0.16), rot: [0, ry, 0], scale: [1.9, 0.05, 0.13], color: 0xb8854f, wuv: true });
  for (let i = 0; i < 2; i++) b.add(m.wood, unit, { at: at(0, 0.66 + i * 0.17, -0.29), rot: [0, ry, 0], scale: [1.9, 0.12, 0.045], color: 0xb8854f, wuv: true });
  for (const sx of [-0.8, 0.8]) {
    b.rod(m.metal, at(sx, 0, -0.29), at(sx, 0.9, -0.29), 0.04, 0x3c5a48);
    b.rod(m.metal, at(sx, 0, 0.18), at(sx, 0.44, 0.18), 0.04, 0x3c5a48);
    b.rod(m.metal, at(sx, 0.42, -0.29), at(sx, 0.42, 0.2), 0.035, 0x3c5a48);
  }
}

function cone(b: Baker, m: BakedMats, x: number, z: number, mobile: boolean) {
  const seg = mobile ? 10 : 18;
  b.add(m.gloss, rbox(0.34, 0.04, 0.34, 0.012), { at: [x, 0.02, z], color: 0xe2591a });
  b.add(m.gloss, new THREE.CylinderGeometry(0.03, 0.13, 0.42, seg), { at: [x, 0.25, z], color: 0xf26a1b });
  b.add(m.matte, new THREE.CylinderGeometry(0.064, 0.089, 0.1, seg), { at: [x, 0.27, z], scale: [1.05, 1, 1.05], color: 0xf2f2ee });
}

/** launch-prep corner: folding table with spare bottles, tape and scissors, plus a water bucket */
function prepTable(kit: SceneryKit, b: Baker, unit: THREE.BufferGeometry, x: number, z: number) {
  const { m, mobile } = kit;
  const seg = mobile ? 10 : 18;
  b.add(m.wood, unit, { at: [x, 0.62, z], scale: [1.3, 0.05, 0.7], color: 0xcaa574, wuv: true });
  for (const sx of [-0.58, 0.58]) for (const sz of [-0.28, 0.28]) b.rod(m.metal, [x + sx, 0, z + sz], [x + sx, 0.6, z + sz], 0.022, 0x9aa2aa);
  const pet = new THREE.MeshStandardMaterial({ color: 0xbfe6f0, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.45, envMapIntensity: 2 });
  const bottle = new THREE.LatheGeometry([[0, 0], [0.072, 0.01], [0.08, 0.05], [0.074, 0.14], [0.08, 0.2], [0.08, 0.3], [0.03, 0.37], [0.028, 0.4]].map(([r, y]) => new THREE.Vector2(r!, y!)), seg);
  [[-0.46, -0.15], [-0.28, 0.12], [-0.12, -0.2]].forEach(([dx, dz], i) => {
    b.add(pet, bottle, { at: [x + dx!, 0.645, z + dz!] });
    b.add(m.gloss, new THREE.CylinderGeometry(0.033, 0.033, 0.035, seg), { at: [x + dx!, 1.055, z + dz!], color: [0xd32f2f, 0x2e7d32, 0xf9a825][i]! });
  });
  b.add(m.gloss, new THREE.TorusGeometry(0.075, 0.028, 8, seg), { at: [x + 0.18, 0.675, z + 0.1], rot: [Math.PI / 2, 0, 0], color: 0x9ea7b0 });
  b.add(m.gloss, new THREE.TorusGeometry(0.06, 0.022, 8, seg), { at: [x + 0.36, 0.67, z - 0.12], rot: [Math.PI / 2, 0, 0], color: 0xf2c418 });
  for (const s of [-1, 1]) {
    b.add(m.chrome, unit, { at: [x + 0.42, 0.652, z + 0.16], rot: [0, s * 0.3, 0], scale: [0.2, 0.008, 0.016], color: 0xd5d9de });
    b.add(m.gloss, new THREE.TorusGeometry(0.028, 0.008, 6, 12), { at: [x + 0.54, 0.655, z + 0.16 + s * 0.04], rot: [Math.PI / 2, 0, 0], color: 0xc62828 });
  }
  b.add(m.gloss, new THREE.CylinderGeometry(0.22, 0.17, 0.34, seg, 1, true), { at: [x - 0.95, 0.17, z + 0.1], color: 0x2a6fc0 });
  b.add(m.gloss, new THREE.CylinderGeometry(0.19, 0.17, 0.02, seg), { at: [x - 0.95, 0.27, z + 0.1], color: 0x8fd4f0 });
  b.add(m.gloss, new THREE.TorusGeometry(0.22, 0.012, 6, seg * 2), { at: [x - 0.95, 0.34, z + 0.1], rot: [Math.PI / 2, 0, 0], color: 0x3f86d6 });
  bottle.dispose();
  const sh = contactShadow(1.6, 1.0, 0.35);
  sh.position.set(x, 0.035, z);
  kit.g.add(sh);
}

/** 10 m ... 80 m: chalk line across the range and a sign on a striped post to the left */
function distanceMarks(kit: SceneryKit, cfg: LevelCfg, chalk: THREE.MeshStandardMaterial) {
  const { g, m, mobile } = kit;
  const b = new Baker();
  const unit = rbox(1, 1, 1, 0.05);
  const face = new THREE.PlaneGeometry(2.1, 1.05);
  for (let d = 10; d <= 80; d += 10) {
    for (let k = 0; k < 4; k++) b.add(m.gloss, new THREE.CylinderGeometry(0.07, 0.07, 0.4, mobile ? 6 : 10), { at: [-17, 0.2 + k * 0.4, -d], color: k % 2 ? 0xd8392f : 0xf2f2ee });
    b.add(m.gloss, unit, { at: [-17, 2.1, -d - 0.05], scale: [2.3, 1.2, 0.08], color: 0x24466e });
    const tex = canvasTex(256, 128, (c) => {
      c.fillStyle = '#fbfbf4';
      c.fillRect(0, 0, 256, 128);
      c.strokeStyle = '#24466e';
      c.lineWidth = 8;
      c.strokeRect(8, 8, 240, 112);
      c.fillStyle = '#17202c';
      c.font = 'bold 80px "Black Han Sans", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(d + 'm', 128, 68);
    });
    const s = new THREE.Mesh(face, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28 }));
    s.position.set(-17, 2.1, -d + 0.005);
    g.add(s);
    if (!(cfg.riverZ && d > cfg.riverZ)) chalkLine(kit, chalk, 0, -d, 34, 0.24);
  }
  b.build(g);
  unit.dispose();
}

function padArea(kit: SceneryKit, chalk: THREE.MeshStandardMaterial) {
  const { g, m, mobile } = kit;
  const b = new Baker();
  const unit = rbox(1, 1, 1, 0.05);
  chalkLine(kit, chalk, 0, -2.2, 9, 0.12);
  for (const s of [-1, 1]) chalkLine(kit, chalk, s * 4.5, 1.2, 6.8, 0.12, Math.PI / 2);
  for (const sx of [-4.5, 4.5]) for (const z of [-2.2, 1.2, 4.6]) cone(b, m, sx, z, mobile);
  prepTable(kit, b, unit, 3.3, -0.7);
  b.build(g);
  unit.dispose();
}

// ------------------------------------------------------------------ school
export function buildSchool(kit: SceneryKit, cfg: LevelCfg): SceneryUpdate {
  const { g, m, mobile } = kit;
  const chalk = markMat(chalkTexture(), 0.9);
  ground(kit, surface('grass', 0xc9d6b0, 0.22, 0.8), -450, 450, -450, 450, -0.02, 0.18);
  ground(kit, surface('sand', 0xcdb79a, 0.3, 0.8), -36, 36, -138, 38, 0.005, 0.11);
  distanceMarks(kit, cfg, chalk);
  padArea(kit, chalk);

  const b = new Baker();
  const unit = rbox(1, 1, 1, 0.02);

  // ---- school building: the wall faces +z at z = -160
  const plaster = 0xe4d8bc;
  b.add(m.concrete, unit, { at: [0, 8, -170.3], scale: [150, 16, 19.6], color: plaster, wuv: true });
  const facade = facadeMats('school');
  facade.map!.wrapS = facade.roughnessMap!.wrapS = THREE.RepeatWrapping;
  facade.map!.repeat.set(5, 1);
  facade.roughnessMap!.repeat.set(5, 1);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(150, 16), facade);
  front.position.set(0, 8, -160.4);
  g.add(front);
  for (let f = 0; f <= 4; f++) b.add(m.concrete, unit, { at: [0, f * 4 + 0.1, -160.1], scale: [150.6, 0.35, 0.8], color: f === 4 ? 0xa8553c : 0xcdbf9d, wuv: true });
  b.add(m.concrete, unit, { at: [0, 16.9, -170], scale: [151, 1.2, 20.6], color: 0xb5654a, wuv: true });
  for (let x = -75; x <= 75; x += 12.5) b.add(m.concrete, unit, { at: [x, 8, -160.15], scale: [0.7, 16, 0.6], color: 0xd8caa6, wuv: true });
  // central tower with clock and entrance
  b.add(m.concrete, unit, { at: [40, 13, -160], scale: [14, 26, 14], color: 0xddd0b0, wuv: true });
  b.add(m.concrete, unit, { at: [40, 26.6, -160], scale: [15, 1.4, 15], color: 0xb5654a, wuv: true });
  const clock = new THREE.Mesh(new THREE.CircleGeometry(2.6, 36), new THREE.MeshStandardMaterial({
    roughness: 0.3,
    map: canvasTex(256, 256, (c) => {
      c.fillStyle = '#f8f6ee';
      c.fillRect(0, 0, 256, 256);
      c.strokeStyle = '#2b2b2b';
      c.lineWidth = 10;
      c.beginPath();
      c.arc(128, 128, 120, 0, 6.3);
      c.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.283;
        c.beginPath();
        c.moveTo(128 + Math.sin(a) * 92, 128 - Math.cos(a) * 92);
        c.lineTo(128 + Math.sin(a) * 110, 128 - Math.cos(a) * 110);
        c.stroke();
      }
      c.beginPath();
      c.moveTo(128, 128);
      c.lineTo(178, 100);
      c.moveTo(128, 128);
      c.lineTo(128, 40);
      c.stroke();
    }),
  }));
  clock.position.set(40, 21.5, -152.9);
  g.add(clock);
  for (let y = 4; y < 18; y += 4) b.add(m.gloss, unit, { at: [40, y, -153], scale: [9, 2.2, 0.15], color: 0x3c5a74 });
  b.add(m.concrete, unit, { at: [0, 4.3, -157.5], scale: [18, 0.6, 6], color: 0xb5654a, wuv: true });
  for (const x of [-8, -3, 3, 8]) b.rod(m.concrete, [x, 0, -155], [x, 4.2, -155], 0.35, 0xe8e0cc, 10);
  b.add(m.gloss, unit, { at: [0, 1.8, -160.2], scale: [8, 3.6, 0.2], color: 0x2e4356 });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(40, 3), new THREE.MeshStandardMaterial({ map: bannerTexture('🚀 제38회 과학의 날 물로켓 대회', '#b3261e'), roughness: 0.8 }));
  banner.position.set(-30, 12, -159.4);
  g.add(banner);
  // stone walkway and flower bed in front
  b.add(m.concrete, unit, { at: [0, 0.03, -150], scale: [150, 0.06, 8], color: 0xb7b2a6, wuv: true });
  b.add(m.concrete, unit, { at: [0, 0.2, -141], scale: [72, 0.4, 2.4], color: 0x9d968a, wuv: true });
  b.add(m.matte, unit, { at: [0, 0.42, -141], scale: [71.4, 0.08, 1.9], color: 0x4a3626 });

  // ---- flagpole
  b.add(m.concrete, unit, { at: [-50, 0.3, -120], scale: [2.4, 0.6, 2.4], color: 0xbdb7aa, wuv: true });
  b.rod(m.chrome, [-50, 0, -120], [-50, 12, -120], 0.12, 0xd8dde2, 10);
  b.add(m.chrome, new THREE.SphereGeometry(0.25, 12, 8), { at: [-50, 12.15, -120], color: 0xe8c35a });
  const flagGeo = new THREE.PlaneGeometry(4, 2.6, 16, 6);
  const flag = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ map: taegukTexture(), side: THREE.DoubleSide, roughness: 0.85 }));
  flag.position.set(-47.9, 10.5, -120);
  g.add(flag);

  // ---- soccer goals
  const net = netTexture();
  net.wrapS = net.wrapT = THREE.RepeatWrapping;
  const netMat = (rx: number, ry: number) => {
    const t = net.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, roughness: 0.8 });
  };
  const back = netMat(16, 6);
  const sideN = netMat(4, 6);
  for (const gx of [-30, 30]) {
    for (const s of [-1, 1]) {
      b.rod(m.gloss, [gx + s * 3.6, 0, -112], [gx + s * 3.6, 2.4, -112], 0.08, 0xf4f4f0, 10);
      b.rod(m.gloss, [gx + s * 3.6, 2.4, -112], [gx + s * 3.6, 1.9, -114], 0.05, 0xf4f4f0);
      b.rod(m.gloss, [gx + s * 3.6, 1.9, -114], [gx + s * 3.6, 0, -114.4], 0.05, 0xf4f4f0);
      const side = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.15), sideN);
      side.position.set(gx + s * 3.6, 1.07, -113.1);
      side.rotation.y = Math.PI / 2;
      g.add(side);
    }
    b.rod(m.gloss, [gx - 3.68, 2.4, -112], [gx + 3.68, 2.4, -112], 0.08, 0xf4f4f0, 10);
    const n = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.1), back);
    n.position.set(gx, 1.03, -114.2);
    g.add(n);
    chalkLine(kit, chalk, gx, -105, 14, 0.2);
    for (const s of [-1, 1]) chalkLine(kit, chalk, gx + s * 7, -108.5, 7, 0.2, Math.PI / 2);
  }

  // ---- fence, benches, horizontal bars
  for (const sx of [-1, 1]) {
    for (let z = 40; z >= -160; z -= 4) b.rod(m.metal, [sx * 36, 0, z], [sx * 36, 1.65, z], 0.05, 0x5f7a6c, 6);
    for (const y of [0.25, 1.6]) b.rod(m.metal, [sx * 36, y, 40], [sx * 36, y, -160], 0.04, 0x6f8a7c, 6);
    const t = meshFenceTexture();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(330, 2.2);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(200, 1.35), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }));
    panel.rotation.y = Math.PI / 2;
    panel.position.set(sx * 36, 0.92, -60);
    g.add(panel);
    for (let i = 0; i < (mobile ? 3 : 6); i++) bench(b, m, unit, sx * 32, 4 - i * 17, -sx * Math.PI / 2);
  }
  for (let i = 0; i < 3; i++) {
    const x = 24 + i * 2.2;
    const h = 1.2 + i * 0.4;
    for (const dx of [0, 2.2]) b.rod(m.metal, [x + dx, 0, -6], [x + dx, h + 0.1, -6], 0.06, 0x3566a8, 8);
    b.rod(m.chrome, [x, h, -6], [x + 2.2, h, -6], 0.035, 0xd5d9de, 8);
  }
  b.build(g);
  unit.dispose();

  // ---- trees, shrubs, grass
  const list: TreeSpec[] = [];
  const n = mobile ? 24 : 46;
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1;
    list.push({ x: side * (40 + ((i * 37) % 48)), z: 30 - ((i * 53) % 190), h: 3.6 + ((i * 7) % 5) * 0.6, r: 2.4 + (i % 3) * 0.5, tone: i % 3 });
  }
  for (let i = 0; i < (mobile ? 8 : 16); i++) list.push({ x: -95 + i * (190 / (mobile ? 8 : 16)), z: -190 - (i % 3) * 8, h: 14 + (i % 4) * 2, r: 5, tone: i % 3 });
  trees(kit, list, 0.27);
  tufts(kit, mobile ? 120 : 420, 0.6, 0x3f7a2c, (_i, r) => [-35 + r() * 70, -141 + (r() - 0.5) * 1.6]);
  tufts(kit, mobile ? 300 : 1100, 0.38, 0xc4d69a, (i, r) => [(i % 2 ? 1 : -1) * (36.3 + r() * r() * 22), 40 - r() * 190]);
  tufts(kit, mobile ? 60 : 200, 0.16, 0xc9cf8e, (i, r) => [(i % 2 ? 1 : -1) * (13 + r() * 22), 25 - r() * 60]);
  mountains(kit, 370, 52, 0x6f8fa6, cfg.fog, 1.3);

  const p = flagGeo.attributes.position!;
  return (time) => {
    for (let i = 0; i < p.count; i++) {
      const k = (p.getX(i) + 2) / 4;
      p.setZ(i, Math.sin(p.getX(i) * 2.2 - time * 4) * 0.28 * k);
    }
    p.needsUpdate = true;
    flagGeo.computeVertexNormals();
  };
}

// ------------------------------------------------------------------ river
export function buildRiver(kit: SceneryKit, cfg: LevelCfg): SceneryUpdate {
  const { g, m, mobile } = kit;
  const zr = cfg.riverZ ?? 57;
  const chalk = markMat(chalkTexture(), 0.9);
  ground(kit, surface('grass', 0xd4ddb8, 0.24, 0.8), -450, 450, -zr, 130, 0, 0.2);
  ground(kit, surface('asphalt', 0xc8c4bc, 0.3, 0.7), -450, 450, 11.5, 16.5, 0.012, 0.06);
  ground(kit, surface('sand', 0xc9b394, 0.3, 0.8), -7, 7, -3, 8, 0.008, 0.1);
  distanceMarks(kit, cfg, chalk);
  padArea(kit, chalk);
  const yellow = markMat(chalk.map!, 0.9);
  yellow.color.set(0xf5b800);
  chalkLine(kit, yellow, 0, 14, 300, 0.16, 0, 0.03);

  // water
  const maps = rippleMaps();
  maps.normalMap.repeat.set(70, 28);
  const water = new THREE.MeshStandardMaterial({ color: 0x2c5f74, roughness: 0.16, metalness: 0.35, normalMap: maps.normalMap, envMapIntensity: 1.3, emissive: 0x0d2a3a });
  water.normalScale.setScalar(0.45);
  maps.map.dispose();
  maps.ormMap.dispose();
  const river = new THREE.Mesh(new THREE.PlaneGeometry(900, 360), water);
  river.rotation.x = -Math.PI / 2;
  river.position.set(0, -0.12, -zr - 180);
  river.receiveShadow = true;
  g.add(river);
  ground(kit, surface('grass', 0xb8c8a0, 0.1, 0.5), -600, 600, -zr - 480, -zr - 360, 0.05, 0.2);

  const b = new Baker();
  const unit = rbox(1, 1, 1, 0.06);
  // embankment: a row of dressed stones
  for (let x = -150; x < 150; x += 2) b.add(m.concrete, unit, { at: [x + 1, 0.06, -zr + 0.7], scale: [1.94, 0.5, 1.4], color: (x / 2) % 2 ? 0xb4b1a8 : 0xa6a39a, wuv: true });
  for (let x = -150; x < 150; x += 3.3) b.add(m.concrete, new THREE.DodecahedronGeometry(0.55, 0), { at: [x, -0.1, -zr - 0.4 - ((x * 7) % 3) * 0.2], scale: [1.5, 0.6, 1], rot: [x, x * 2, 0], color: 0x84827a, wuv: true });
  for (let i = 0; i < (mobile ? 4 : 8); i++) bench(b, m, unit, -52 + i * 15, 18.2, Math.PI);
  // far embankment
  b.add(m.concrete, unit, { at: [0, 1, -zr - 361], scale: [900, 3, 3], color: 0xb8b4aa, wuv: true });

  // bridge: deck, girder, piers and railing
  const bz = -zr - 160;
  b.add(m.concrete, unit, { at: [0, 16.4, bz], scale: [700, 1.2, 16], color: 0xc4c8cc, wuv: true });
  b.add(m.paint, unit, { at: [0, 15, bz + 6], scale: [700, 1.8, 0.8], color: 0x8faab4, wuv: true });
  for (let x = -300; x <= 300; x += 75) {
    b.add(m.concrete, new THREE.CylinderGeometry(2.6, 3.2, 14, mobile ? 10 : 16), { at: [x, 7, bz], scale: [0.9, 1, 1.5], color: 0xaaaeb2, wuv: true });
    b.add(m.concrete, unit, { at: [x, 14, bz], scale: [8, 1.6, 14], color: 0xb6babd, wuv: true });
  }
  for (let x = -340; x <= 340; x += mobile ? 14 : 7) for (const sz of [-7.6, 7.6]) b.rod(m.metal, [x, 17, bz + sz], [x, 18.3, bz + sz], 0.14, 0xdfe4e8, 4);
  for (const sz of [-7.6, 7.6]) b.rod(m.metal, [-350, 18.3, bz + sz], [350, 18.3, bz + sz], 0.18, 0xdfe4e8, 5);
  for (let x = -300; x <= 300; x += 50) {
    b.rod(m.metal, [x, 17, bz + 7], [x, 23, bz + 7], 0.16, 0x9aa4ac, 5);
    b.add(m.gloss, unit, { at: [x, 23, bz + 6], scale: [0.7, 0.3, 2], color: 0xe8ecef });
  }

  // apartment blocks across the river
  const apt = facadeMats('apt');
  apt.color.set(0xf2f4f8);
  const n = mobile ? 10 : 18;
  for (let i = 0; i < n; i++) {
    const h = 34 + ((i * 29) % 46);
    const x = -190 + i * (380 / n) + ((i * 13) % 9);
    const z = -zr - 385 - ((i * 17) % 36);
    const geo = new THREE.BoxGeometry(17, h, 13);
    b.add(apt, geo, { at: [x, h / 2, z] });
    b.add(m.matte, unit, { at: [x, h + 1.2, z], scale: [6, 2.4, 5], color: 0xb9bcc0 });
    b.add(m.matte, unit, { at: [x, h + 0.3, z], scale: [17.6, 0.6, 13.6], color: 0x9fa4ac });
    geo.dispose();
  }

  // duck pedal boats and a small cruiser
  const duck = (x: number, z: number, ry: number) => {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const at = (lx: number, y: number, lz: number): [number, number, number] => [x + lx * c + lz * s, y, z - lx * s + lz * c];
    const ball = new THREE.SphereGeometry(1, mobile ? 12 : 20, mobile ? 8 : 14);
    b.add(m.gloss, ball, { at: at(0, 0.35, 0), rot: [0, ry, 0], scale: [1.3, 0.75, 2.2], color: 0xffcf1f });
    for (const sx of [-1, 1]) b.add(m.gloss, ball, { at: at(sx * 1.15, 0.6, 0.3), rot: [0, ry, 0], scale: [0.25, 0.45, 1.1], color: 0xf2bd10 });
    b.add(m.gloss, ball, { at: at(0, 1.3, -1.4), rot: [0, ry, 0], scale: [0.5, 1, 0.5], color: 0xffcf1f });
    b.add(m.gloss, ball, { at: at(0, 2.25, -1.6), rot: [0, ry, 0], scale: [0.75, 0.68, 0.75], color: 0xffd633 });
    b.add(m.gloss, ball, { at: at(0, 2.1, -2.35), rot: [0, ry, 0], scale: [0.36, 0.14, 0.45], color: 0xf47b12 });
    for (const sx of [-1, 1]) b.add(m.gloss, ball, { at: at(sx * 0.42, 2.45, -2.12), scale: [0.11, 0.13, 0.11], color: 0x141414 });
    ball.dispose();
    // passenger canopy that makes it a pedal boat
    for (const sx of [-0.8, 0.8]) for (const sz of [-0.3, 1.4]) b.rod(m.chrome, at(sx, 0.7, sz), at(sx, 2.0, sz), 0.05, 0xd5d9de, 6);
    b.add(m.gloss, unit, { at: at(0, 2.05, 0.55), rot: [0, ry, 0], scale: [2.1, 0.14, 2.3], color: 0x2f7fd0 });
  };
  duck(24, -zr - 40, 0.9);
  duck(-34, -zr - 70, -1.3);
  b.add(m.gloss, unit, { at: [-70, 0.7, -zr - 110], scale: [14, 1.6, 4.4], color: 0xf2f2ee });
  b.add(m.gloss, unit, { at: [-71, 2.2, -zr - 110], scale: [8, 1.5, 3.6], color: 0xdfe6ea });
  b.add(m.gloss, unit, { at: [-71, 2.3, -zr - 110], scale: [8.1, 0.7, 3.7], color: 0x2e4a62 });
  b.add(m.gloss, unit, { at: [-70, 0.4, -zr - 110], scale: [14.1, 0.35, 4.5], color: 0xb3261e });
  b.build(g, { cast: true });
  unit.dispose();

  // park trees, willows at the water and reeds
  const list: TreeSpec[] = [];
  for (let i = 0; i < (mobile ? 12 : 24); i++) {
    const side = i % 2 ? 1 : -1;
    list.push({ x: side * (30 + ((i * 41) % 60)), z: 30 - ((i * 23) % 70), h: 2.8 + (i % 3) * 0.5, r: 2.1 + (i % 2) * 0.4, tone: i % 3 });
  }
  trees(kit, list, 0.25);
  const far: TreeSpec[] = [];
  for (let i = 0; i < (mobile ? 16 : 40); i++) far.push({ x: -240 + i * (480 / (mobile ? 16 : 40)), z: -zr - 368 - (i % 3) * 3, h: 3.5, r: 3.4, tone: i % 3 });
  trees(kit, far, 0.29);
  tufts(kit, mobile ? 260 : 900, 1.0, 0xc9bd7a, (i, r) => {
    const x = -90 + r() * 180;
    return [Math.abs(x) < 16 ? x + (i % 2 ? 24 : -24) : x, -zr + 1.6 + r() * r() * 3];
  });
  tufts(kit, mobile ? 320 : 1200, 0.28, 0xb8d48c, (i, r) => [(i % 2 ? 1 : -1) * (8 + r() * r() * 55), 40 - r() * (zr + 36)], cfg.shots);
  mountains(kit, 640, 110, 0x88a2b8, cfg.fog, 4.1);

  return (time) => {
    maps.normalMap.offset.set((time * 0.06) % 1, (time * 0.11) % 1);
  };
}
