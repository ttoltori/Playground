/** The 1980s neighbourhood bathhouse: red rubber basin, tiled hall with washing stations, taps and steam. */
import * as THREE from 'three';
import { contactShadow, mat, pbr, rbox, worldUV } from '../../platform/gfx';
import type { LevelCfg } from './level';
import { Kit, paint } from './ships';
import { canvasTex, ceramic, radialTex, signTex, streamTexture, terry } from './tex';
import { WaterFx } from './water';

export interface Room {
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  waterGeo: THREE.BufferGeometry;
  water: WaterFx;
  spiral: THREE.Mesh;
  plug: THREE.Mesh;
  scoop: THREE.Group;
  scoopStream: THREE.Mesh;
  warn: THREE.Mesh;
  stream: THREE.Mesh | null;
  streamTex: THREE.Texture | null;
  faucetPos: { x: number; z: number };
  waterRings: number;
  waterSegs: number;
}

export const lampName = 'ceil-lamp';
const FLOOR = -4.4;
const RIM = 2.7;
/** height of the tiled washing ledge along the walls */
const LEDGE = 3.6;

function ceramicMat(key: string, n: number, cols: number[], grout: number, metres: number, color = 0xffffff) {
  const s = ceramic(key, n, cols, grout);
  const m = new THREE.MeshStandardMaterial({ color, map: s.map, normalMap: s.normalMap, roughnessMap: s.ormMap, envMapIntensity: 0.6 });
  m.userData.metres = metres;
  return m;
}

/** plane with world-scaled UVs for a tiled surface */
function tiled(w: number, h: number, m: THREE.MeshStandardMaterial) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  const k = m.userData.metres as number;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / k, (uv.getY(i) * h) / k);
  return new THREE.Mesh(g, m);
}

/** bottles / jars / bowls as smooth lathe shapes; profile points are [radius, height] */
function lathe(pts: [number, number][], seg = 16) {
  return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}
const BOTTLE: [number, number][] = [[0, 0], [0.5, 0], [0.58, 0.12], [0.58, 1.7], [0.5, 2.0], [0.24, 2.3], [0.2, 2.55], [0, 2.55]];
const BASIN: [number, number][] = [[0, 0], [1.15, 0], [1.3, 0.1], [1.65, 0.95], [1.85, 1.02], [1.8, 1.14], [1.55, 1.08], [1.2, 0.25], [0, 0.18]];
const STOOL: [number, number][] = [[1.55, 0], [1.6, 0.15], [1.28, 1.5], [1.45, 1.75], [1.35, 1.95], [0.5, 2.0], [0, 1.9]];

function buildHall(g: THREE.Group, cfg: LevelCfg, HX: number, HZ: number, mobile: boolean) {
  const { dim } = cfg;
  const tint = dim ? 0x8e8a9c : 0xffffff;
  const wallM = ceramicMat('wall', 8, [0xe6f2ee, 0xdcefea, 0xeef6f0], 0x8fa6a4, 17.6, tint);
  const bandM = ceramicMat('band', 8, [0x2f8d9c, 0x237585, 0x3f9fa8, 0xd9e8e4], 0x6d8688, 8, tint);
  const floorM = ceramicMat('floor', 8, [0x9fc3c8, 0xc9dcd8, 0x86b0ba, 0xdfe8e2], 0x6d7e80, 18, dim ? 0x807a8c : 0xdddddd);
  const plaster = pbr('paint', dim ? 0x6e5f5c : 0xe9ddc0, { repeat: 1 / 26, bump: 0.6, roughness: 2, metalness: 0, transparent: false });

  const floor = tiled(HX * 2, HZ * 2, floorM);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = FLOOR;
  g.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, HZ * 2), new THREE.MeshBasicMaterial({ color: dim ? 0x2a2224 : 0xf2ead6 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 44;
  ceil.name = lampName;
  g.add(ceil);

  const shelfM = ceramicMat('shelf', 8, [0xf4efe2, 0xeae6da], 0x9a958a, 6, tint);
  const chrome = mat.chrome();
  const glint = canvasTex(128, 128, (c) => {
    const gr = c.createLinearGradient(0, 0, 128, 128);
    for (const [s, col] of [[0, '#dfeaec'], [0.3, '#aebfc4'], [0.42, '#ffffff'], [0.48, '#b4c6ca'], [0.62, '#e8f0f0'], [0.66, '#a8bbc0'], [1, '#8ea2a8']] as const) gr.addColorStop(s, col);
    c.fillStyle = gr;
    c.fillRect(0, 0, 128, 128);
  });
  const mirrorM = new THREE.MeshStandardMaterial({ map: glint, emissiveMap: glint, color: dim ? 0xc0aa98 : 0xffffff, metalness: 1, roughness: 0.04, envMapIntensity: 2.4, emissive: dim ? 0x2a1c14 : 0x3a4446 });
  const frameM = mat.wood(dim ? 0x6b4630 : 0xb0784a, { transparent: false });
  const sky = canvasTex(128, 128, (c) => {
    const gr = c.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, dim ? '#1b2350' : '#cfeaff');
    gr.addColorStop(1, dim ? '#d8713a' : '#fffbe8');
    c.fillStyle = gr;
    c.fillRect(0, 0, 128, 128);
    // glass blocks
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const rg = c.createRadialGradient(x * 32 + 14, y * 32 + 12, 2, x * 32 + 16, y * 32 + 16, 24);
        rg.addColorStop(0, 'rgba(255,255,255,0.35)');
        rg.addColorStop(1, 'rgba(70,110,120,0.22)');
        c.fillStyle = rg;
        c.fillRect(x * 32 + 2, y * 32 + 2, 28, 28);
      }
    }
    c.strokeStyle = dim ? '#4a4038' : '#b9c4c0';
    c.lineWidth = 4;
    for (let i = 0; i <= 4; i++) {
      c.strokeRect(i * 32, 0, 0, 128);
      c.strokeRect(0, i * 32, 128, 0);
    }
  });
  const winM = new THREE.MeshBasicMaterial({ map: sky, color: dim ? 0xbbaaaa : 0xffffff });
  const plasticM = mat.plastic(0xffffff, { transparent: false });
  plasticM.vertexColors = true;
  plasticM.side = THREE.DoubleSide;
  const bottleMats = [0xe86aa0, 0x4aa0e8, 0xf5d04a, 0x58b868, 0xf08a3a, 0xf1ede2].map((c) => paint(plasticM, c));
  const basinMats = [0xf3a6b8, 0x58a6e0, 0x6cc48a, 0xf4cf52].map((c) => paint(plasticM, c));
  const towelMats = [0x58b06a, 0xf0e6cc, 0xe8808a].map((c) => {
    const s = terry();
    return new THREE.MeshStandardMaterial({ color: c, map: s.map, normalMap: s.normalMap, roughness: 1 });
  });

  let seed = cfg.seed;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // four walls, each built in local space (x along the wall, z towards the room)
  const walls: [number, number, number, number][] = [
    [0, -HZ, 0, HX * 2], [HX, 0, -Math.PI / 2, HZ * 2], [0, HZ, Math.PI, HX * 2], [-HX, 0, Math.PI / 2, HZ * 2],
  ];
  walls.forEach(([x, z, ry, len], wi) => {
    const w = new THREE.Group();
    w.position.set(x, 0, z);
    w.rotation.y = ry;
    g.add(w);
    const lower = tiled(len, 24, wallM);
    lower.position.y = FLOOR + 12;
    w.add(lower);
    const upper = new THREE.Mesh(worldUV(new THREE.PlaneGeometry(len, 25), 1), plaster);
    upper.position.y = FLOOR + 24 + 12.5;
    w.add(upper);
    for (const [y, h] of [[LEDGE + 2.6, 1.6], [FLOOR + 24, 2]]) {
      const band = tiled(len, h, bandM);
      band.position.set(0, y, 0.06);
      w.add(band);
    }
    const kit = new Kit();
    // tiled ledge with a skirt: the washing station counter
    const top = new THREE.Mesh(worldUV(rbox(len, 0.7, 4.2, 0.25), 6), shelfM);
    top.position.set(0, LEDGE - 0.35, 2.1);
    w.add(top);
    const skirt = tiled(len, LEDGE - 0.7 - FLOOR, bandM);
    skirt.position.set(0, (LEDGE - 0.7 + FLOOR) / 2, 3.2);
    w.add(skirt);
    const bays = Math.floor(len / 13);
    const bw = len / bays;
    for (let i = 0; i < bays; i++) {
      const cx = -len / 2 + (i + 0.5) * bw;
      const window_ = (i + wi) % 4 === 1;
      if (window_) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(bw * 0.72, 10), winM);
        win.position.set(cx, 13, 0.1);
        w.add(win);
        kit.box(frameM, bw * 0.72 + 0.8, 0.45, 0.6, cx, 18.2, 0.2, 0.1);
        kit.box(shelfM, bw * 0.72 + 1.2, 0.5, 1.2, cx, 7.8, 0.4, 0.1);
      } else {
        const mir = new THREE.Mesh(new THREE.PlaneGeometry(bw * 0.62, 7), mirrorM);
        mir.position.set(cx, 12, 0.14);
        w.add(mir);
        for (const s of [-1, 1]) {
          kit.box(frameM, bw * 0.62 + 0.7, 0.4, 0.35, cx, 12 + s * 3.65, 0.18, 0.1);
          kit.box(frameM, 0.4, 7.2, 0.35, cx + s * (bw * 0.31 + 0.15), 12, 0.18, 0.1);
        }
      }
      // pair of taps: hot (red) and cold (blue) over the ledge
      for (const [dx, cap] of [[-1.3, bottleMats[0]], [1.3, bottleMats[1]]] as const) {
        kit.cyl(chrome, 0.55, 0.62, 0.3, cx + dx, 5.3, 0.15, 14, Math.PI / 2);
        kit.cyl(chrome, 0.26, 0.26, 1.7, cx + dx, 5.3, 0.95, 10, Math.PI / 2);
        kit.add(chrome, new THREE.SphereGeometry(0.34, 12, 8), cx + dx, 5.3, 1.75);
        kit.cyl(chrome, 0.2, 0.18, 0.8, cx + dx, 4.85, 1.85, 10, -0.25);
        kit.cyl(chrome, 0.12, 0.12, 0.55, cx + dx, 5.75, 1.75, 8);
        kit.box(chrome, 1.0, 0.16, 0.2, cx + dx, 6.05, 1.75, 0.07);
        kit.cyl(cap, 0.18, 0.18, 0.12, cx + dx, 6.18, 1.75, 10);
      }
      // things left on the ledge
      let px = cx - bw * 0.34;
      while (px < cx + bw * 0.4) {
        const r = rnd();
        const pz = 2.3 + rnd() * 0.9;
        if (r < 0.3) {
          const s = 0.7 + rnd() * 0.45;
          const geo = lathe(BOTTLE, mobile ? 10 : 16);
          geo.scale(s, s * (0.9 + rnd() * 0.5), s);
          const bm = bottleMats[Math.floor(rnd() * bottleMats.length)];
          kit.add(bm, geo, px, LEDGE, pz);
          px += 1.5;
        } else if (r < 0.5) {
          const bm = basinMats[Math.floor(rnd() * basinMats.length)];
          const n = 1 + Math.floor(rnd() * 3);
          for (let k = 0; k < n; k++) kit.add(bm, lathe(BASIN, mobile ? 14 : 22), px + 0.6, LEDGE + k * 0.42, pz);
          px += 4;
        } else if (r < 0.62) {
          kit.box(shelfM, 1.9, 0.18, 1.3, px, LEDGE + 0.09, pz, 0.08);
          kit.box(bottleMats[rnd() < 0.5 ? 0 : 3], 1.35, 0.55, 0.85, px, LEDGE + 0.45, pz, 0.26, rnd() - 0.5);
          px += 2.6;
        } else if (r < 0.74) {
          const tm = towelMats[Math.floor(rnd() * towelMats.length)];
          for (let k = 0; k < 3; k++) kit.box(tm, 2.4 - k * 0.1, 0.34, 1.7, px + 0.3, LEDGE + 0.17 + k * 0.34, pz, 0.16, (rnd() - 0.5) * 0.15);
          px += 3.4;
        } else px += 2.2;
      }
      // stools and a basin on the floor in front
      if (!mobile || i % 2 === 0) {
        const sm = basinMats[Math.floor(rnd() * basinMats.length)];
        const sx = cx + (rnd() - 0.5) * 5, sz = 7 + rnd() * 3;
        kit.add(sm, lathe(STOOL, mobile ? 10 : 18), sx, FLOOR, sz);
        if (rnd() < 0.4) kit.add(sm, lathe(STOOL, 14), sx, FLOOR + 0.55, sz);
        const bm = basinMats[Math.floor(rnd() * basinMats.length)];
        kit.add(bm, lathe(BASIN, 18), sx + 3.6, FLOOR, sz - 1);
        const blob = contactShadow(5, 5, 0.35);
        blob.position.set(sx, FLOOR + 0.04, sz);
        w.add(blob);
      }
    }
    kit.build(w);
  });

  // signs
  const sign = (wi: number, x: number, y: number, sw: number, sh: number, tex: THREE.Texture) => {
    const [wx, wz, ry] = walls[wi];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, color: dim ? 0xbbaaaa : 0xffffff }));
    const h = new THREE.Group();
    h.position.set(wx, 0, wz);
    h.rotation.y = ry;
    m.position.set(x, y, 0.55);
    h.add(m);
    const back = new THREE.Mesh(worldUV(rbox(sw + 0.6, sh + 0.6, 0.35, 0.15), 3), frameM);
    back.position.set(x, y, 0.3);
    h.add(back);
    g.add(h);
  };
  sign(0, -13, 20.5, 15, 7, signTex(['♨ 목욕탕', '장수탕 since 1983'], '#2a5fa8', '#ffffff'));
  sign(0, 17, 18.5, 8, 9, signTex(['요금표', '어른 1,500원', '아이 800원', '때밀이 2,000원'], '#f3ead2', '#43301c', 256, 288));
  sign(1, 6, 20, 13, 6, signTex(['때밀이 환영', '친절 · 청결'], '#d8a21a', '#3a2200'));
  sign(2, -8, 20, 12, 7, signTex(['1989', '새해 복 많이 받으세요'], '#f4ecd8', '#b52a2a'));
  sign(3, 4, 20, 13, 5, signTex(['탕 안에서 배 띄우지 마시오', '— 주인 백 —'], '#f6f1e4', '#a1261e'));

  // ceiling lamps: fluorescent tubes (day) / warm globes (evening)
  const glow = radialTex([[0, dim ? 'rgba(255,190,120,0.9)' : 'rgba(255,250,225,0.8)'], [0.35, dim ? 'rgba(255,150,80,0.25)' : 'rgba(255,245,210,0.2)'], [1, 'rgba(255,200,140,0)']]);
  const glowM = new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const bulb = new THREE.MeshBasicMaterial({ color: dim ? 0xffc890 : 0xfffbe6, fog: false });
  for (const [lx, lz] of [[-0.55, -0.5], [0.55, -0.5], [-0.55, 0.55], [0.55, 0.55]]) {
    const l = new THREE.Group();
    l.name = lampName;
    l.position.set(lx * HX, 30, lz * HZ);
    const b = new THREE.Mesh(dim ? new THREE.SphereGeometry(1.8, 16, 10) : new THREE.CapsuleGeometry(0.45, 9, 4, 10), bulb);
    if (!dim) b.rotation.z = Math.PI / 2;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 14, 6), chrome);
    rod.position.y = 7.5;
    const hood = new THREE.Mesh(dim ? new THREE.ConeGeometry(2.6, 1.6, 18, 1, true) : rbox(11.5, 0.7, 2.6, 0.3), mat.paint(dim ? 0x2f4a40 : 0xe8e4d6, { transparent: false }));
    (hood.material as THREE.Material).side = THREE.DoubleSide;
    hood.position.y = dim ? 1.9 : 0.8;
    const s = new THREE.Sprite(glowM);
    s.scale.setScalar(dim ? 16 : 20);
    l.add(b, rod, hood, s);
    g.add(l);
  }

  // drifting steam
  const steam = radialTex([[0, 'rgba(255,255,255,0.75)'], [0.45, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);
  const steamM = new THREE.SpriteMaterial({ map: steam, transparent: true, opacity: dim ? 0.1 : 0.16, depthWrite: false, color: dim ? 0xc8b0a8 : 0xffffff });
  const n = mobile ? 7 : 18;
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(steamM);
    const a = (i / n) * Math.PI * 2 + rnd();
    const rr = 1.08 + rnd() * 0.3;
    const bx = Math.cos(a) * cfg.rx * rr, bz = Math.sin(a) * cfg.rz * rr, by = 3 + rnd() * 6, ph = rnd() * 20;
    s.scale.set(14 + rnd() * 12, 8 + rnd() * 6, 1);
    s.position.set(bx, by, bz);
    s.name = lampName;
    s.onBeforeRender = () => {
      const t = performance.now() / 1000 + ph;
      s.position.set(bx + Math.sin(t * 0.11) * 3, by + Math.sin(t * 0.17) * 1.4, bz + Math.cos(t * 0.13) * 3);
      s.updateMatrixWorld();
    };
    g.add(s);
  }
}

/** pale tub bottom: moulded rings plus dancing caustics */
function bottomMaterial(dim: boolean, time: { value: number }) {
  const tex = canvasTex(1024, 1024, (c) => {
    c.fillStyle = '#e4eeec';
    c.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 1800; i++) {
      c.fillStyle = `rgba(${Math.random() < 0.5 ? '80,120,130' : '255,255,255'},${Math.random() * 0.08})`;
      c.beginPath();
      c.arc(Math.random() * 1024, Math.random() * 1024, 2 + Math.random() * 16, 0, 7);
      c.fill();
    }
    for (let r = 70; r < 512; r += 74) {
      for (const [dr, col] of [[0, 'rgba(70,110,125,0.35)'], [7, 'rgba(255,255,255,0.8)']] as const) {
        c.strokeStyle = col;
        c.lineWidth = 7;
        c.beginPath();
        c.arc(512, 512, r + dr, 0, 7);
        c.stroke();
      }
    }
    // printed goldfish, a classic of old basins
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, r = 150 + (i % 3) * 110;
      c.save();
      c.translate(512 + Math.cos(a) * r, 512 + Math.sin(a) * r);
      c.rotate(a + 1.7);
      c.fillStyle = 'rgba(232,110,60,0.75)';
      c.beginPath();
      c.ellipse(0, 0, 30, 15, 0, 0, 7);
      c.moveTo(-24, 0);
      c.lineTo(-54, -18);
      c.lineTo(-46, 0);
      c.lineTo(-54, 18);
      c.fill();
      c.fillStyle = '#222';
      c.beginPath();
      c.arc(17, -4, 3.4, 0, 7);
      c.fill();
      c.restore();
    }
  });
  const m = new THREE.MeshStandardMaterial({ color: dim ? 0x4f7680 : 0x5c94a2, map: tex, roughness: 0.3, envMapIntensity: 0.4 });
  m.onBeforeCompile = (s) => {
    s.uniforms.cTime = time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vW; uniform float cTime;
float caustic(vec2 p, float t) {
  vec2 i = p; float c = 1.0;
  for (int n = 0; n < 3; n++) {
    float tt = t * (1.0 - 3.0 / float(n + 4));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / 0.005), p.y / (cos(i.y + tt) / 0.005)));
  }
  c = 1.17 - pow(c / 3.0, 1.4);
  return pow(abs(c), 8.0);
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += vec3(${dim ? '0.55, 0.36, 0.2' : '0.55, 0.72, 0.68'}) * min(caustic(mod(vW * 0.55, 6.28318) - 250.0, cTime * 0.55), 1.0) * 0.28;`);
  };
  return m;
}

export function buildRoom(cfg: LevelCfg, mobile: boolean): Room {
  const g = new THREE.Group();
  const { rx, rz, dim } = cfg;
  const HX = rx + 26, HZ = rz + 28;
  const water = new WaterFx(cfg, mobile, [HX, HZ]);
  const time = water.material.uniforms.time as { value: number };

  // tub: moulded red rubber-plastic basin
  const tubMat = pbr('plastic', dim ? 0x96281f : 0xc9302a, { repeat: 1, roughness: 1.15, metalness: 0, bump: 1.5, envMapIntensity: 0.6, transparent: false });
  tubMat.side = THREE.DoubleSide;
  const segW = mobile ? 72 : 128;
  // wall profile follows the original slant, with moulded stiffening hoops
  const prof: [number, number][] = [
    [0.9, FLOOR], [0.945, -2.0], [0.962, -0.85], [0.972, -0.75], [0.968, -0.6], [0.985, 0.4],
    [0.999, 1.25], [1.009, 1.38], [1.004, 1.55], [1.014, 2.05], [1.022, 2.3], [1.03, RIM],
  ];
  const wallGeo = lathe(prof, segW);
  wallGeo.scale(rx + 0.2, 1, rz + 0.2);
  wallGeo.computeVertexNormals();
  {
    const uv = wallGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round(rx * 0.5), uv.getY(i) * 3);
  }
  g.add(new THREE.Mesh(wallGeo, tubMat));
  const ellipse = (a: number, b: number, y: number) =>
    new THREE.CatmullRomCurve3(Array.from({ length: 48 }, (_, i) => {
      const t = (i / 48) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(t) * a, y, Math.sin(t) * b);
    }), true);
  for (const [off, y, r] of [[0.1, RIM, 0.52], [0.55, RIM - 0.62, 0.2]]) {
    g.add(new THREE.Mesh(new THREE.TubeGeometry(ellipse((rx + 0.2) * 1.03 + off, (rz + 0.2) * 1.03 + off, y), segW, r, mobile ? 8 : 12, true), tubMat));
  }
  // carry handles
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.42, 8, 20, Math.PI), tubMat);
    h.rotation.set(Math.PI / 2, 0, -s * Math.PI / 2);
    h.position.set(s * ((rx + 0.2) * 1.03 + 0.3), RIM - 0.2, 0);
    g.add(h);
  }
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.91, 72), bottomMaterial(dim, time));
  bottom.rotation.x = -Math.PI / 2;
  bottom.scale.set(rx + 0.2, rz + 0.2, 1);
  bottom.position.y = FLOOR + 0.05;
  g.add(bottom);
  const shadow = contactShadow((rx + 2) * 2.3, (rz + 2) * 2.3, 0.55);
  shadow.position.y = FLOOR + 0.03;
  g.add(shadow);

  // water: polar grid, vertices displaced each frame
  const rings = mobile ? 14 : 22;
  const segs = mobile ? 52 : 80;
  const wx = (rx + 0.2) * 0.982, wz = (rz + 0.2) * 0.982;
  const pos = new Float32Array((rings * segs + 1) * 3);
  for (let i = 0; i <= rings; i++) {
    const r = i === 0 ? 0 : (i / rings) ** 0.85;
    const cnt = i === 0 ? 1 : segs;
    for (let j = 0; j < cnt; j++) {
      const idx = i === 0 ? 0 : 1 + (i - 1) * segs + j;
      const a = (j / segs) * Math.PI * 2;
      pos[idx * 3] = Math.cos(a) * r * wx;
      pos[idx * 3 + 2] = Math.sin(a) * r * wz;
    }
  }
  const index: number[] = [];
  const vi = (i: number, j: number) => (i === 0 ? 0 : 1 + (i - 1) * segs + (j % segs));
  for (let j = 0; j < segs; j++) index.push(0, vi(1, j + 1), vi(1, j));
  for (let i = 1; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      index.push(vi(i, j), vi(i, j + 1), vi(i + 1, j));
      index.push(vi(i, j + 1), vi(i + 1, j + 1), vi(i + 1, j));
    }
  }
  const waterGeo = new THREE.BufferGeometry();
  waterGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  waterGeo.setIndex(index);
  waterGeo.computeVertexNormals();
  const waterMesh = new THREE.Mesh(waterGeo, water.material);
  waterMesh.frustumCulled = false;
  g.add(waterMesh);

  buildHall(g, cfg, HX, HZ, mobile);

  // faucet: chrome stand-pipe over the rim + dripping/streaming spout at cfg.faucet
  const f = cfg.faucet!;
  const chrome = mat.chrome();
  const len = Math.hypot(f.x, f.z) || 1;
  const ox = f.x / len;
  const oz = f.z / len;
  let s = 0;
  while (s < 40 && ((f.x + ox * s) / (rx + 0.2)) ** 2 + ((f.z + oz * s) / (rz + 0.2)) ** 2 < 1) s += 0.5;
  const sx = f.x + ox * (s + 3.5);
  const sz = f.z + oz * (s + 3.5);
  const path = new THREE.CurvePath<THREE.Vector3>();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  path.add(new THREE.LineCurve3(V(sx, FLOOR, sz), V(sx, 11.5, sz)));
  path.add(new THREE.QuadraticBezierCurve3(V(sx, 11.5, sz), V(sx, 14, sz), V(sx - ox * 2.5, 14, sz - oz * 2.5)));
  path.add(new THREE.LineCurve3(V(sx - ox * 2.5, 14, sz - oz * 2.5), V(f.x + ox * 1.6, 14, f.z + oz * 1.6)));
  path.add(new THREE.QuadraticBezierCurve3(V(f.x + ox * 1.6, 14, f.z + oz * 1.6), V(f.x, 14, f.z), V(f.x, 12.6, f.z)));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(path, 90, 0.6, 12), chrome));
  const fk = new Kit();
  fk.cyl(chrome, 0.78, 0.78, 0.9, f.x, 12.8, f.z, 18);
  fk.cyl(chrome, 1.3, 1.5, 0.6, sx, FLOOR + 0.3, sz, 18);
  for (const y of [2, 9]) fk.cyl(chrome, 0.82, 0.82, 0.55, sx, y, sz, 14);
  fk.cyl(chrome, 0.3, 0.3, 2, sx, 10.2, sz, 10);
  fk.add(chrome, new THREE.TorusGeometry(1.25, 0.2, 8, 24), sx, 11.3, sz, Math.PI / 2);
  fk.box(chrome, 2.4, 0.18, 0.28, sx, 11.3, sz, 0.08);
  fk.box(chrome, 0.28, 0.18, 2.4, sx, 11.3, sz, 0.08);
  fk.cyl(mat.plastic(0xc8302a, { transparent: false }), 0.42, 0.42, 0.25, sx, 11.5, sz, 12);
  fk.build(g);

  let stream: THREE.Mesh | null = null;
  let streamTex: THREE.Texture | null = null;
  if (f.force > 0) {
    streamTex = streamTexture();
    streamTex.repeat.set(1, 2);
    stream = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.24, 12.6, 14, 8, true), new THREE.MeshBasicMaterial({ map: streamTex, transparent: true, opacity: 0.8, depthWrite: false }));
    stream.position.set(f.x, 6.1, f.z);
    g.add(stream);
  }

  // drain: rubber plug on the bottom + whirlpool disc
  const dr = cfg.drain;
  const spiralTex = canvasTex(512, 512, (c) => {
    const gr = c.createRadialGradient(256, 256, 8, 256, 256, 256);
    gr.addColorStop(0, 'rgba(2,14,24,0.92)');
    gr.addColorStop(0.22, 'rgba(10,52,72,0.6)');
    gr.addColorStop(0.7, 'rgba(60,140,165,0.12)');
    gr.addColorStop(1, 'rgba(120,190,210,0)');
    c.fillStyle = gr;
    c.fillRect(0, 0, 512, 512);
    c.lineCap = 'round';
    for (let a = 0; a < 7; a++) {
      for (let i = 0; i < 90; i++) {
        const p = (k: number): [number, number] => {
          const r = 14 + k * 2.5, ang = a * 0.897 + k * 0.075;
          return [256 + Math.cos(ang) * r, 256 + Math.sin(ang) * r];
        };
        c.strokeStyle = `rgba(230,248,255,${0.5 * Math.sin((i / 90) * Math.PI) * (0.4 + Math.random() * 0.6)})`;
        c.lineWidth = 1.5 + (i / 90) * 5 * Math.random();
        c.beginPath();
        c.moveTo(...p(i));
        c.lineTo(...p(i + 1));
        c.stroke();
      }
    }
  });
  const spiral = new THREE.Mesh(new THREE.CircleGeometry(dr ? dr.rad : 1, 48), new THREE.MeshBasicMaterial({ map: spiralTex, transparent: true, opacity: 0, depthWrite: false }));
  spiral.rotation.x = -Math.PI / 2;
  spiral.visible = !!dr;
  if (dr) spiral.position.set(dr.x, 0.12, dr.z);
  g.add(spiral);
  const rubber = mat.rubber({ transparent: false });
  const plug = new THREE.Mesh(lathe([[0, -0.25], [0.7, -0.25], [0.9, 0.18], [0.82, 0.3], [0.3, 0.26], [0.22, 0.42], [0, 0.42]], 24), rubber);
  plug.add(new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.07, 8, 20), chrome));
  plug.children[0].position.y = 0.66;
  plug.visible = !!dr;
  if (dr) plug.position.set(dr.x, FLOOR + 0.3, dr.z);
  g.add(plug);
  if (dr) {
    const hole = new Kit();
    hole.cyl(chrome, 1.25, 1.25, 0.08, dr.x, FLOOR + 0.08, dr.z, 28);
    hole.cyl(rubber, 0.95, 0.95, 0.1, dr.x, FLOOR + 0.09, dr.z, 28);
    hole.build(g);
  }

  // 바가지 (the pour) + warning shadow
  const scoop = new THREE.Group();
  const bowlMat = mat.plastic(0x3a74d8, { transparent: false });
  bowlMat.side = THREE.DoubleSide;
  const bowl = new THREE.Mesh(lathe([
    [0, -3.0], [1.4, -2.8], [2.5, -2.0], [3.05, -0.9], [3.2, 0], [3.42, 0.08], [3.4, 0.28], [3.08, 0.24], [2.9, -0.8], [2.35, -1.85], [1.3, -2.6], [0, -2.8],
  ], 28), bowlMat);
  scoop.add(bowl);
  const handle = new THREE.Mesh(worldUV(rbox(0.9, 0.5, 4.4, 0.24), 1), bowlMat);
  handle.position.set(0, 0.1, -5.3);
  scoop.add(handle);
  scoop.visible = false;
  g.add(scoop);
  const pourTex = streamTexture();
  pourTex.repeat.set(4, 2);
  const scoopStream = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.2, 1, 20, 1, true), new THREE.MeshBasicMaterial({ map: pourTex, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  scoopStream.onBeforeRender = () => {
    pourTex.offset.y = -(performance.now() / 260) % 1;
  };
  scoopStream.visible = false;
  g.add(scoopStream);
  const warn = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 48), new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false }));
  warn.rotation.x = -Math.PI / 2;
  warn.renderOrder = 10;
  warn.visible = false;
  const shade = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthTest: false, depthWrite: false }));
  shade.renderOrder = 9;
  warn.add(shade);
  g.add(warn);

  return {
    group: g, waterMesh, waterGeo, water, spiral, plug, scoop, scoopStream, warn, stream, streamTex,
    faucetPos: { x: f.x, z: f.z }, waterRings: rings, waterSegs: segs,
  };
}
