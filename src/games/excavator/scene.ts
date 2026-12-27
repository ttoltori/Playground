import * as THREE from 'three';
import { contactShadow, decal, decalTexture, mat, pbr, skyDome, tuneSun, worldUV } from '../../platform/gfx';
import { Batch, heapGeo, noiseColors, scatter, soilMat } from './kit';
import type { Box3, LevelCfg, PropCfg } from './levels';

export { TRUCK, TRUCK_BOXES, buildTruck, truckToLocal, truckWorldBoxes, type Truck } from './truck';

export interface Pile { x: number; z: number; R: number; H: number; v: number; v0: number; mesh: THREE.Mesh }
export interface GasZone { x: number; z: number; r: number; cool: number; flags: THREE.Group }
export interface Worker { mesh: THREE.Group; x: number; z: number; a: [number, number]; b: [number, number]; speed: number; toB: boolean; wait: number; stun: number; legs: THREE.Object3D[] }

export interface Site {
  group: THREE.Group;
  boxes: Box3[]; // static obstacles
  piles: Pile[];
  gas: GasZone[];
  workers: Worker[];
  rain: THREE.LineSegments | null;
  lights: THREE.Light[];
  sun: THREE.DirectionalLight;
  marker: THREE.Mesh;
  /** sun position relative to the point it lights (it follows the machine for crisp shadows) */
  sunOffset: THREE.Vector3;
}

/** canvas texture cache shared across restarts */
const texCache = new Map<string, THREE.Texture>();
function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  let t = texCache.get(key);
  if (!t) texCache.set(key, (t = decalTexture(w, h, draw)));
  return t;
}

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** materials for one site instance */
function siteMats(night: boolean) {
  return {
    galv: mat.steel(0xaab0b8, { roughness: 1.3 }),
    dark: mat.wornPaint(0x3a3f46),
    black: mat.plastic(0x1c1e22, { roughness: 1.6 }),
    white: mat.paint(0xe4e2da),
    green: mat.paint(0x2f7d55),
    red: mat.plastic(0xd0261c),
    orange: mat.plastic(0xff5a08),
    yellow: mat.paint(0xf2b705),
    reflect: mat.plastic(0xf4f6f8, { emissive: 0x9aa0a8, emissiveIntensity: night ? 0.45 : 0.05 }),
    hoard: pbr('corrugated', 0xc9ced3, { repeat: 0.5, roughness: 0.9, metalness: 0.35 }),
    concrete: pbr('concrete', 0xb9b6ae, { repeat: 0.5 }),
    wood: mat.wood(0xb08a5a, { repeat: 0.8 }),
    rust: mat.rust(),
    hdpe: mat.plastic(0x30343c, { roughness: 1.4 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x2b4054, metalness: 0.8, roughness: 0.08, emissive: night ? 0xffd590 : 0x000000, emissiveIntensity: night ? 0.55 : 0 }),
    lens: mat.lamp(0xfff2c0, night ? 4 : 0.15),
  };
}
type Mats = ReturnType<typeof siteMats>;

export function buildSite(cfg: LevelCfg, shadows: boolean): Site {
  seed = 7;
  const g = new THREE.Group();
  const boxes: Box3[] = [];
  const lights: THREE.Light[] = [];
  const { x0, x1, z0, z1 } = cfg.size;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const W = x1 - x0;
  const D = z1 - z0;
  const night = cfg.night;
  const sunset = !night && cfg.sky === 0xf0b98a;
  const M = siteMats(night);

  // lights
  const hemi = new THREE.HemisphereLight(night ? 0x7f96c8 : sunset ? 0xffd9bd : 0xcfe2ff, night ? 0x20242e : 0x8a6f52, night ? 0.8 : 0.75);
  g.add(hemi);
  lights.push(hemi);
  const sun = new THREE.DirectionalLight(night ? 0x93abe0 : sunset ? 0xffb676 : 0xfff0d4, night ? 0.75 : sunset ? 2.8 : 2.7);
  const sunOffset = sunset ? new THREE.Vector3(30, 20, -16) : new THREE.Vector3(18, 32, -14);
  sun.position.copy(sunOffset);
  g.add(sun, sun.target);
  if (shadows) tuneSun(sun, 24);
  if (!night) {
    g.add(skyDome({
      top: sunset ? 0x4a6fae : 0x3b7fd0, horizon: cfg.fog, ground: sunset ? 0x9a7a62 : 0x8f8a7a,
      sunDir: sunOffset, sunColor: sunset ? 0xffc27a : 0xfff3d6, radius: 320,
    }));
  }

  // ------------------------------------------------------------ ground
  // churned soil inside the fence, tinted per vertex so the tile never reads as a pattern
  const gw = W + 6, gd = D + 6;
  const inner = new THREE.PlaneGeometry(gw, gd, Math.ceil(gw / 0.9), Math.ceil(gd / 0.9));
  inner.rotateX(-Math.PI / 2);
  inner.translate(cx, 0, cz);
  noiseColors(inner, 23, 0.62, 1.12, 8, (x, _y, z) => {
    let k = 1;
    for (const p of cfg.piles) k *= 1 - 0.3 * Math.max(0, 1 - Math.hypot(x - p.x, z - p.z) / (p.R * 1.9));
    for (const t of cfg.trucks) if (Math.abs(Math.abs((x - t.x) * Math.cos(t.yaw) - (z - t.z) * Math.sin(t.yaw)) - 1.05) < 0.6) k *= 0.93;
    return k;
  });
  worldUV(inner);
  const ground = soilMat(0.24, night ? 0x8f8a86 : sunset ? 0xbfb6ac : 0xc4bbac, { vertexColors: true, roughness: night ? 0.62 : 0.97 });
  const innerM = new THREE.Mesh(inner, ground);
  innerM.receiveShadow = true;
  g.add(innerM);

  const outer = new THREE.PlaneGeometry(400, 400, 100, 100);
  outer.rotateX(-Math.PI / 2);
  outer.translate(cx, -0.03, cz);
  noiseColors(outer, 90, 0.65, 1.15, 31);
  const outerM = new THREE.Mesh(outer, pbr('grass', night ? 0x5c6a58 : 0xb9bd90, { repeat: 110, roughness: 1 }));
  outerM.receiveShadow = true;
  g.add(outerM);
  // gravel access road past the fence
  const road = new THREE.Mesh(worldUV(new THREE.PlaneGeometry(9, 260).rotateX(-Math.PI / 2)), pbr('asphalt', 0x9c968c, { repeat: 0.25 }));
  road.position.set(x1 + 10, -0.015, cz);
  road.receiveShadow = true;
  g.add(road);

  // loose stones and clods (too small to matter for driving)
  const stoneM = mat.plastic(0x8a7a66, { roughness: 3 });
  const clodM = soilMat(1, 0xb39a80);
  g.add(scatter(shadows ? 420 : 160, stoneM, () => [x0 + rnd() * W, 0.015, z0 + rnd() * D, 0.025 + rnd() * rnd() * 0.07]));
  g.add(scatter(shadows ? 260 : 90, clodM, (i) => {
    const p = cfg.piles[i % cfg.piles.length];
    const a = rnd() * Math.PI * 2, r = p.R * (1.05 + rnd() * rnd() * 0.9);
    return [p.x + Math.cos(a) * r, 0.02, p.z + Math.sin(a) * r, 0.04 + rnd() * rnd() * 0.13];
  }));

  // crawler and tyre tracks pressed into the soil
  const trackT = canvasTex('crawl', 128, 512, (c) => {
    for (const x of [6, 92]) {
      // soft rut with grouser imprints, fading out at both ends
      c.fillStyle = 'rgba(55,35,18,0.16)';
      c.fillRect(x, 0, 30, 512);
      for (let y = 0; y < 512; y += 11) {
        c.fillStyle = `rgba(45,28,12,${0.2 + rnd() * 0.2})`;
        c.fillRect(x + 1, y, 28, 4);
        c.fillStyle = 'rgba(255,230,190,0.12)';
        c.fillRect(x + 1, y + 4, 28, 2);
      }
    }
    c.globalCompositeOperation = 'destination-in';
    const fade = c.createLinearGradient(0, 0, 0, 512);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(0.25, '#000');
    fade.addColorStop(0.75, '#000');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = fade;
    c.fillRect(0, 0, 128, 512);
  });
  const trackM = new THREE.MeshStandardMaterial({ map: trackT, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
  const tracks = new Batch();
  const trail = (x: number, z: number, yaw: number, len: number, w: number) => {
    tracks.add(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2), trackM, [x, 0.008 + rnd() * 0.004, z], [0, yaw, 0]);
  };
  trail(cfg.start.x, cfg.start.z - 4.5, 0, 9, 3.6);
  for (const t of cfg.trucks.slice(0, 1)) trail(t.x - Math.sin(t.yaw) * 12, t.z - Math.cos(t.yaw) * 12, t.yaw, 17, 2.6);
  for (let i = 0; i < 9; i++) trail(x0 + 5 + rnd() * (W - 10), z0 + 5 + rnd() * (D - 10), rnd() * 6.3, 4 + rnd() * 8, 3.4);
  tracks.build(g, false);

  // puddles on rainy nights
  if (cfg.rain) {
    const puddleT = canvasTex('puddle', 128, 128, (c) => {
      c.fillStyle = '#fff';
      for (let i = 0; i < 14; i++) {
        c.beginPath();
        c.ellipse(64 + (rnd() - 0.5) * 60, 64 + (rnd() - 0.5) * 36, 8 + rnd() * 24, 6 + rnd() * 16, rnd() * 3, 0, 7);
        c.fill();
      }
    });
    const water = new THREE.MeshStandardMaterial({ color: 0x56688a, emissive: 0x0c1322, alphaMap: puddleT, transparent: true, opacity: 0.55, roughness: 0.04, metalness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    const pb = new Batch();
    for (let i = 0; i < 26; i++) {
      const s = 1.5 + rnd() * 3.5;
      pb.add(new THREE.PlaneGeometry(s, s).rotateX(-Math.PI / 2), water, [x0 + rnd() * W, 0.012, z0 + rnd() * D], [0, rnd() * 6.3, 0]);
    }
    pb.build(g, false, false);
  }

  // ------------------------------------------------------------ fence (site hoarding)
  const fence = new Batch();
  const rail = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const yaw = -Math.atan2(bz - az, bx - ax);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    fence.box(len, 1.25, 0.05, M.hoard, [mx, 0.85, mz], [0, yaw, 0], 0.01);
    fence.box(len, 0.2, 0.075, M.green, [mx, 1.52, mz], [0, yaw, 0]);
    fence.box(len, 0.08, 0.09, M.galv, [mx, 0.22, mz], [0, yaw, 0]);
    const n = Math.floor(len / 4);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
      fence.cyl(0.055, 1.7, M.galv, [px, 0.85, pz], 'y', 8);
      fence.box(0.34, 0.14, 0.34, M.concrete, [px, 0.07, pz]);
    }
  };
  const m = 1.2;
  rail(x0 - m, z0 - m, x1 + m, z0 - m);
  rail(x0 - m, z1 + m, x1 + m, z1 + m);
  rail(x0 - m, z0 - m, x0 - m, z1 + m);
  rail(x1 + m, z0 - m, x1 + m, z1 + m);
  fence.build(g);
  boxes.push({ x0: x0 - m - 0.2, x1: x1 + m + 0.2, z0: z0 - m - 0.4, z1: z0 - m + 0.2, y0: 0, y1: 1.7 });
  boxes.push({ x0: x0 - m - 0.2, x1: x1 + m + 0.2, z0: z1 + m - 0.2, z1: z1 + m + 0.4, y0: 0, y1: 1.7 });
  boxes.push({ x0: x0 - m - 0.4, x1: x0 - m + 0.2, z0: z0 - m, z1: z1 + m, y0: 0, y1: 1.7 });
  boxes.push({ x0: x1 + m - 0.2, x1: x1 + m + 0.4, z0: z0 - m, z1: z1 + m, y0: 0, y1: 1.7 });
  // safety slogan banners on the far hoarding
  const banner = (text: string, bg: string, x: number) => {
    const t = canvasTex('banner' + text, 1024, 128, (c) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, 1024, 128);
      c.fillStyle = '#fff';
      c.font = 'bold 72px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, 512, 68);
    });
    const d = decal(t, 8, 1, 0.8);
    d.position.set(x, 0.92, z1 + m - 0.05);
    d.rotation.y = Math.PI;
    g.add(d);
  };
  banner('안전제일  SAFETY FIRST', '#177245', cx - 9);
  banner('⚠ 지하매설물 확인 후 굴착', '#b3261c', cx + 9);

  dressOutside(g, cfg, M, shadows);

  // ------------------------------------------------------------ props
  const props = new Batch();
  for (const p of cfg.props) {
    addProp(props, g, boxes, p, M, night);
    if (!shadows && p.kind !== 'lamp') {
      const blob = contactShadow(p.w * 1.5, p.d * 1.5, 0.5);
      blob.position.set(p.x, 0.02, p.z);
      g.add(blob);
    }
  }
  props.build(g);

  // ------------------------------------------------------------ piles
  const pileM = soilMat(0.55, night ? 0xb2a49a : 0xcdb9a2, { vertexColors: true, bump: 1.6 });
  const piles: Pile[] = cfg.piles.map((p, n) => {
    const geo = heapGeo(p.R, p.R, 0, 5 + n * 13, shadows ? 22 : 12, shadows ? 56 : 30);
    geo.scale(1, p.H, 1);
    geo.computeVertexNormals();
    // damp dark base, drier crumbs toward the crest
    noiseColors(geo, 7, 0.7, 1.15, 17 + n, (_x, y) => 0.8 + 0.3 * (y / p.H));
    const mesh = new THREE.Mesh(geo, pileM);
    mesh.position.set(p.x, 0, p.z);
    mesh.castShadow = mesh.receiveShadow = shadows;
    const lumps = scatter(shadows ? 170 : 60, clodM, () => {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 1.02;
      return [Math.cos(a) * p.R * d, Math.max(0.02, p.H * (1 - d) - 0.02), Math.sin(a) * p.R * d, 0.04 + rnd() * rnd() * 0.17];
    });
    lumps.castShadow = lumps.receiveShadow = shadows;
    mesh.add(lumps);
    g.add(mesh);
    if (!shadows) {
      const blob = contactShadow(p.R * 2.6, p.R * 2.6, 0.45);
      blob.position.set(p.x, 0.015, p.z);
      g.add(blob);
    }
    return { ...p, v0: p.v, mesh };
  });

  // ------------------------------------------------------------ gas pipe zones with flags
  const gas: GasZone[] = cfg.gas.map((z) => {
    const fl = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.CircleGeometry(z.r, 40), new THREE.MeshBasicMaterial({
      map: canvasTex('gas', 256, 256, (c) => {
        c.fillStyle = 'rgba(255,40,30,0.28)';
        c.beginPath();
        c.arc(128, 128, 126, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#ffd400';
        c.lineWidth = 12;
        c.setLineDash([26, 16]);
        c.beginPath();
        c.arc(128, 128, 116, 0, Math.PI * 2);
        c.stroke();
        c.setLineDash([]);
        c.fillStyle = '#ffd400';
        c.font = 'bold 84px sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('⚠', 128, 120);
        c.font = 'bold 30px sans-serif';
        c.fillText('가스관', 128, 190);
      }),
      transparent: true,
      depthWrite: false,
    }));
    ring.rotation.set(-Math.PI / 2, 0, Math.PI);
    ring.position.y = 0.03;
    fl.add(ring);
    const fb = new Batch();
    const clothR = mat.fabric(0xff2a1f, { side: THREE.DoubleSide, emissive: 0x551008 });
    const clothY = mat.fabric(0xffcc00, { side: THREE.DoubleSide, emissive: 0x4a3800 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const px = Math.cos(a) * (z.r + 0.2);
      const pz = Math.sin(a) * (z.r + 0.2);
      fb.cyl(0.022, 1.55, M.galv, [px, 0.77, pz], 'y', 6);
      fb.add(new THREE.SphereGeometry(0.04, 8, 6), M.yellow, [px, 1.56, pz]);
      // waving pennant
      const flag = new THREE.PlaneGeometry(0.55, 0.34, 8, 1);
      const pos = flag.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const u = pos.getX(k) / 0.55 + 0.5;
        pos.setXYZ(k, pos.getX(k) + 0.28, pos.getY(k) * (1 - u * 0.7), Math.sin(u * 7 + i) * 0.05 * u);
      }
      flag.computeVertexNormals();
      fb.add(flag, i % 2 ? clothR : clothY, [px, 1.33, pz], [0, i * 0.4, 0]);
    }
    // buried-pipe marker post
    fb.box(0.14, 0.6, 0.14, M.yellow, [z.r + 0.55, 0.3, 0]);
    fb.box(0.16, 0.12, 0.16, M.red, [z.r + 0.55, 0.64, 0]);
    fb.build(fl, shadows);
    fl.position.set(z.x, 0, z.z);
    g.add(fl);
    return { x: z.x, z: z.z, r: z.r, cool: 0, flags: fl };
  });

  // ------------------------------------------------------------ workers
  const skin = mat.plastic(0xe0ab80, { roughness: 2.5 });
  const trousers = mat.fabric(0x2b3a55);
  const jacket = mat.fabric(0x46525f);
  const vestM = mat.fabric(0xff6a00, { emissive: 0x7a2c00, emissiveIntensity: night ? 0.8 : 0.1 });
  const helmetM = mat.plastic(0xffd800);
  const workers: Worker[] = cfg.workers.map((w) => {
    const grp = new THREE.Group();
    const wb = new Batch();
    wb.cyl(0.19, 0.6, jacket, [0, 1.12, 0], 'y', 12, 0.23);
    wb.cyl(0.215, 0.46, vestM, [0, 1.14, 0], 'y', 12, 0.25);
    wb.cyl(0.235, 0.06, M.reflect, [0, 1.05, 0], 'y', 12);
    for (const sx of [-1, 1]) {
      wb.box(0.06, 0.4, 0.02, M.reflect, [sx * 0.1, 1.22, 0.225]);
      wb.add(new THREE.CapsuleGeometry(0.072, 0.5, 3, 8), jacket, [sx * 0.31, 1.1, 0], [0, 0, sx * 0.14]);
      wb.add(new THREE.SphereGeometry(0.065, 8, 6), M.black, [sx * 0.36, 0.76, 0]);
    }
    wb.add(new THREE.SphereGeometry(0.155, 14, 10), skin, [0, 1.6, 0]);
    wb.add(new THREE.SphereGeometry(0.19, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), helmetM, [0, 1.63, 0]);
    wb.cyl(0.215, 0.025, helmetM, [0, 1.635, 0.02], 'y', 16);
    wb.cyl(0.2, 0.09, M.black, [0, 0.82, 0], 'y', 12);
    wb.build(grp, shadows);
    const legs = [-1, 1].map((sx) => {
      const leg = new THREE.Group();
      leg.position.set(sx * 0.11, 0.82, 0);
      const lb = new Batch();
      lb.add(new THREE.CapsuleGeometry(0.09, 0.55, 3, 8), trousers, [0, -0.36, 0]);
      lb.box(0.17, 0.14, 0.28, M.black, [0, -0.75, 0.05], [0, 0, 0], 0.05);
      lb.build(leg, shadows);
      grp.add(leg);
      return leg;
    });
    if (!shadows) {
      const blob = contactShadow(0.9, 0.9, 0.5);
      blob.position.y = 0.02;
      grp.add(blob);
    }
    grp.position.set(w.a[0], 0, w.a[1]);
    g.add(grp);
    return { mesh: grp, x: w.a[0], z: w.a[1], a: w.a, b: w.b, speed: w.speed, toB: true, wait: 0, stun: 0, legs };
  });

  // rain
  let rain: THREE.LineSegments | null = null;
  if (cfg.rain) {
    const n = 650;
    const arr = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const x = (Math.random() - 0.5) * 50;
      const y = Math.random() * 25;
      const z = (Math.random() - 0.5) * 50;
      arr.set([x, y, z, x - 0.12, y - 0.9, z], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x9fb8e0, transparent: true, opacity: 0.45 }));
    rain.frustumCulled = false;
    g.add(rain);
  }

  // guidance marker (bobbing arrow)
  const marker = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.1, 4), new THREE.MeshBasicMaterial({ color: 0xffd400, toneMapped: false }));
  marker.rotation.x = Math.PI;
  g.add(marker);

  return { group: g, boxes, piles, gas, workers, rain, lights, sun, sunOffset, marker };
}

/** scenery beyond the hoarding: apartment blocks going up, a tower crane, trees, stacked materials */
function dressOutside(g: THREE.Group, cfg: LevelCfg, M: Mats, shadows: boolean) {
  const { x0, x1, z0, z1 } = cfg.size;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const W = x1 - x0, D = z1 - z0;
  const night = cfg.night;

  // apartment facades: 4 window bays x 4 floors per texture tile
  const facade = canvasTex('facade' + night, 256, 256, (c) => {
    c.fillStyle = night ? '#232936' : '#d9d4c8';
    c.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 4; j++) {
      c.fillStyle = night ? '#1b202b' : '#bdb6a8';
      c.fillRect(0, j * 64 + 58, 256, 6);
      for (let i = 0; i < 4; i++) {
        const lit = night && (i * 7 + j * 5) % 6 === 1;
        c.fillStyle = lit ? '#ffd58a' : night ? '#10141d' : '#5c7386';
        c.fillRect(i * 64 + 9, j * 64 + 14, 46, 36);
        c.fillStyle = night ? '#2a3140' : '#e9e6de';
        c.fillRect(i * 64 + 31, j * 64 + 14, 3, 36);
      }
    }
  });
  facade.wrapS = facade.wrapT = THREE.RepeatWrapping;
  const facadeM = new THREE.MeshStandardMaterial({ map: facade, roughness: 0.75, emissive: night ? 0xffffff : 0, emissiveMap: night ? facade : null, emissiveIntensity: night ? 0.35 : 0 });
  const roofM = M.concrete;
  const city = new Batch();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const r = Math.max(W, D) * 0.5 + 45 + (i % 3) * 8;
    const h = 14 + ((i * 37) % 30);
    const w = 10 + (i % 4) * 3;
    const px = cx + Math.cos(a) * r * 1.15, pz = cz + Math.sin(a) * r;
    const geo = new THREE.BoxGeometry(w, h, 9);
    const uv = geo.attributes.uv, nor = geo.attributes.normal;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (uv.getX(k) * (Math.abs(nor.getX(k)) > 0.5 ? 9 : w)) / 9, (uv.getY(k) * h) / 11.5);
    const yaw = Math.atan2(cx - px, cz - pz);
    city.add(geo, facadeM, [px, h / 2, pz], [0, yaw, 0]);
    city.box(w + 0.4, 0.5, 9.4, roofM, [px, h + 0.25, pz], [0, yaw, 0]);
    city.box(3, 1.8, 3, roofM, [px, h + 1.3, pz], [0, yaw, 0]);
  }
  city.build(g, false, false);

  // tower crane
  const crane = new Batch();
  const tx = x0 - 17, tz = z1 + 14, H = 34;
  for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) crane.box(0.16, H, 0.16, M.yellow, [tx + dx, H / 2, tz + dz]);
  for (let y = 1; y < H; y += 1.9) {
    for (const s of [-0.8, 0.8]) {
      crane.box(2.2, 0.08, 0.08, M.yellow, [tx, y, tz + s], [0, 0, 0.72]);
      crane.box(0.08, 0.08, 2.2, M.yellow, [tx + s, y, tz], [0.72, 0, 0]);
    }
  }
  crane.box(2.2, 1.8, 2.2, M.white, [tx + 0.4, H + 0.9, tz]);
  for (const y of [H + 2, H + 3.2]) crane.box(36, 0.14, 0.14, M.yellow, [tx + 11, y, tz]);
  for (let x = -6; x < 29; x += 1.6) crane.box(0.08, 1.7, 0.08, M.yellow, [tx + x, H + 2.6, tz], [0, 0, x % 3.2 === 0 ? 0.6 : -0.6]);
  crane.box(3.4, 1.4, 1.6, M.concrete, [tx - 6, H + 2, tz]);
  crane.box(0.05, 12, 0.05, M.black, [tx + 24, H - 4, tz]);
  crane.box(0.5, 0.6, 0.3, M.red, [tx + 24, H - 10, tz]);
  crane.box(0.6, 0.3, 0.6, M.lens, [tx, H + 4.2, tz]);
  crane.build(g, false, false);

  // trees
  const trunkM = mat.wood(0x6a4c33);
  const leafT = canvasTex('leaves', 256, 256, (c) => {
    for (let i = 0; i < 420; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 112;
      const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
      const l = 24 + rnd() * 22 - (y - 128) * 0.08;
      c.fillStyle = `hsl(${78 + rnd() * 35},${38 + rnd() * 18}%,${l}%)`;
      c.beginPath();
      c.ellipse(x, y, 13, 6, rnd() * 6.283, 0, 7);
      c.fill();
    }
  });
  const leafM = new THREE.MeshStandardMaterial({ color: night ? 0x8aa090 : 0xffffff, map: leafT, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 });
  const spots: [number, number, number][] = [];
  for (let i = 0; i < (shadows ? 46 : 20); i++) {
    const side = i % 3;
    const t = rnd();
    const px = side === 0 ? x0 - 7 - rnd() * 12 : side === 1 ? x1 + 18 + rnd() * 12 : x0 + t * W;
    const pz = side === 2 ? z0 - 8 - rnd() * 14 : z0 + t * D;
    spots.push([px, pz, 0.8 + rnd() * 0.7]);
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.22, 2.2, 7), trunkM, spots.length);
  // canopy: leaf cards with normals pointing out from the centre so it shades like one soft volume
  const crownB = new Batch();
  for (let i = 0; i < 34; i++) {
    const y = 1 - (2 * (i + 0.5)) / 34, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    const k = 0.55 + rnd() * 0.55;
    const card = new THREE.PlaneGeometry(1.5, 1.5);
    card.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rnd() - 0.5, a + rnd(), rnd() * 6)));
    card.translate(Math.cos(a) * r * k * 1.35, y * k * 1.2, Math.sin(a) * r * k * 1.35);
    const pos = card.attributes.position, nor = card.attributes.normal;
    const n = new THREE.Vector3();
    for (let v = 0; v < pos.count; v++) {
      n.fromBufferAttribute(pos, v).normalize();
      nor.setXYZ(v, n.x, n.y * 0.7 + 0.5, n.z);
    }
    crownB.add(card, leafM);
  }
  const crownGeo = crownB.build(new THREE.Group())[0].geometry;
  const crown = new THREE.InstancedMesh(crownGeo, leafM, spots.length);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
  spots.forEach(([px, pz, k], i) => {
    q.setFromAxisAngle(v.set(0, 1, 0), i * 2.4);
    trunk.setMatrixAt(i, mtx.compose(v.set(px, 1.1 * k, pz), q, s.setScalar(k)));
    crown.setMatrixAt(i, mtx.compose(v.set(px, 2.9 * k, pz), q, s.set(k, k * 1.15, k)));
  });
  g.add(trunk, crown);

  // stockpiles and materials just past the hoarding
  const yard = new Batch();
  const spoil = soilMat(0.4, 0xc2ac92);
  for (const [px, pz, r, h] of [[x0 - 8, cz + 6, 5, 2.8], [x0 - 9, cz - 3, 3.5, 2], [cx + 14, z1 + 10, 6, 3.4], [cx + 5, z1 + 11, 4, 2.2]]) {
    const geo = heapGeo(r, r, 0, (px * 3 + 200) | 0, 10, 28);
    geo.scale(1, h, 1);
    geo.computeVertexNormals();
    yard.add(geo, spoil, [px, -0.02, pz]);
  }
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4 - i; j++) yard.cyl(0.45, 2.4, M.concrete, [cx - 14 + j * 0.95 + i * 0.47, 0.45 + i * 0.8, z1 + 6], 'z', 16);
  }
  for (let i = 0; i < 9; i++) yard.box(5, 0.09, 0.09, M.rust, [cx - 4, 0.15 + (i % 3) * 0.1, z1 + 5 + (i % 5) * 0.16]);
  for (const x of [cx - 1, cx - 7]) yard.box(0.18, 0.12, 1.2, M.wood, [x, 0.06, z1 + 5.3]);
  for (let i = 0; i < 5; i++) yard.box(2.4, 0.08, 1.2, M.wood, [x0 - 4.5, 0.1 + i * 0.13, z0 + 7], [0, i * 0.06, 0]);
  // portable toilets
  for (let i = 0; i < 2; i++) {
    yard.box(1.1, 2.2, 1.1, M.green, [x1 + 3.4, 1.1, z0 + 6 + i * 1.3], [0, 0, 0], 0.07);
    yard.box(1.2, 0.1, 1.2, M.white, [x1 + 3.4, 2.25, z0 + 6 + i * 1.3]);
    yard.box(0.04, 1.8, 0.75, M.white, [x1 + 2.83, 1.0, z0 + 6 + i * 1.3]);
  }
  yard.build(g, false, true);
}

function addProp(b: Batch, g: THREE.Group, boxes: Box3[], p: PropCfg, M: Mats, night: boolean) {
  const hx = p.w / 2;
  const hz = p.d / 2;
  const add = (o: Partial<Box3> = {}) => boxes.push({ x0: p.x - hx, x1: p.x + hx, z0: p.z - hz, z1: p.z + hz, y0: 0, y1: p.h, ...o });
  const stick = (t: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry: number) => {
    const d = decal(t, w, h, 0.6);
    d.position.set(x, y, z);
    d.rotation.y = ry;
    g.add(d);
  };
  switch (p.kind) {
    case 'container': {
      const color = p.color ?? 0x888888;
      const skin = pbr('corrugated', color, { repeat: 0.45, roughness: 0.85, metalness: 0.25, bump: 1.5 });
      const edge = mat.wornPaint(new THREE.Color(color).multiplyScalar(0.75));
      const long = p.w >= p.d;
      const L = long ? p.w : p.d, S = long ? p.d : p.w;
      // local frame: length along u
      const at = (u: number, y: number, v: number): [number, number, number] => (long ? [p.x + u, y, p.z + v] : [p.x + v, y, p.z - u]);
      const ry: [number, number, number] = [0, long ? 0 : Math.PI / 2, 0];
      b.box(L - 0.16, p.h - 0.2, S - 0.1, skin, at(0, p.h / 2, 0), ry, 0.01);
      for (const v of [-1, 1]) {
        for (const y of [0.09, p.h - 0.09]) b.box(L, 0.18, 0.14, edge, at(0, y, v * (S / 2 - 0.07)), ry);
        for (const u of [-1, 1]) {
          b.box(0.16, p.h, 0.14, edge, at(u * (L / 2 - 0.08), p.h / 2, v * (S / 2 - 0.07)), ry);
          for (const y of [0.09, p.h - 0.09]) b.box(0.19, 0.2, 0.17, M.dark, at(u * (L / 2 - 0.09), y, v * (S / 2 - 0.08)), ry);
        }
      }
      // doors with locking bars at one end
      b.box(0.06, p.h - 0.34, S - 0.3, edge, at(L / 2 - 0.05, p.h / 2, 0), ry);
      for (const v of [-0.75, -0.25, 0.25, 0.75]) {
        b.cyl(0.022, p.h - 0.3, M.galv, at(L / 2 - 0.005, p.h / 2, v * (S / 2 - 0.2)), 'y', 6);
        b.box(0.04, 0.05, 0.22, M.galv, at(L / 2 - 0.005, p.h * 0.42, v * (S / 2 - 0.2)), ry);
      }
      const t = canvasTex('cnum' + color, 512, 128, (c) => {
        c.fillStyle = '#fff';
        c.font = 'bold 60px sans-serif';
        c.textAlign = 'center';
        c.fillText('DSCU 204518 3', 256, 80);
      });
      for (const v of [-1, 1]) {
        const pos = at(0, p.h * 0.72, v * (S / 2 - 0.038));
        stick(t, 2.2, 0.55, ...pos, (long ? 0 : Math.PI / 2) + (v < 0 ? Math.PI : 0));
      }
      add();
      break;
    }
    case 'cabin': {
      const front = p.z - hz;
      b.box(p.w, p.h - 0.2, p.d, M.white, [p.x, p.h / 2 + 0.1, p.z], [0, 0, 0], 0.03);
      b.box(p.w + 0.04, 0.2, p.d + 0.04, M.dark, [p.x, 0.1, p.z]);
      b.box(p.w + 0.3, 0.2, p.d + 0.3, M.hdpe, [p.x, p.h + 0.1, p.z]);
      for (let i = 0; i <= 5; i++) {
        for (const s of [-1, 1]) b.box(0.07, p.h - 0.2, 0.03, M.galv, [p.x - hx + (i * p.w) / 5, p.h / 2 + 0.1, p.z + s * (hz + 0.005)]);
      }
      for (const s of [-1, 1]) {
        for (const x of [-1.2, 1.2]) {
          if (s < 0 && x > 0) continue;
          b.box(1.5, 1.1, 0.06, M.galv, [p.x + x, 1.7, p.z + s * (hz + 0.02)]);
          b.box(1.36, 0.96, 0.02, M.glass, [p.x + x, 1.7, p.z + s * (hz + 0.05)]);
          b.box(0.05, 0.96, 0.02, M.galv, [p.x + x, 1.7, p.z + s * (hz + 0.065)]);
        }
      }
      b.box(0.95, 2.05, 0.06, M.dark, [p.x + 1.4, 1.22, front - 0.02]);
      b.box(0.05, 0.14, 0.05, M.galv, [p.x + 1.05, 1.2, front - 0.07]);
      b.box(1.3, 0.16, 0.45, M.concrete, [p.x + 1.4, 0.08, front - 0.2]);
      b.box(1.4, 0.08, 0.6, M.green, [p.x + 1.4, 2.42, front - 0.25], [-0.12, 0, 0]);
      b.box(0.9, 0.55, 0.32, M.white, [p.x + hx + 0.02, 1.9, p.z], [0, Math.PI / 2, 0], 0.06);
      const sign = canvasTex('office', 512, 96, (c) => {
        c.fillStyle = '#14407a';
        c.fillRect(0, 0, 512, 96);
        c.fillStyle = '#fff';
        c.font = 'bold 56px sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('현 장 사 무 소', 256, 52);
      });
      stick(sign, 2.6, 0.48, p.x - 1.1, 2.52, front - 0.03, Math.PI);
      add({ y1: p.h + 0.2 });
      break;
    }
    case 'barrel': {
      const drum = [M.red, M.green, M.yellow][Math.abs(Math.round(p.x)) % 3];
      b.cyl(0.3, 0.93, drum, [p.x, 0.47, p.z], 'y', 20);
      for (const y of [0.02, 0.32, 0.63, 0.93]) b.add(new THREE.TorusGeometry(0.305, 0.018, 5, 20), drum, [p.x, y, p.z], [Math.PI / 2, 0, 0]);
      b.cyl(0.28, 0.02, M.dark, [p.x, 0.945, p.z], 'y', 20);
      b.cyl(0.045, 0.03, M.galv, [p.x + 0.14, 0.96, p.z + 0.05], 'y', 8);
      add({ y1: 0.95 });
      break;
    }
    case 'cone': {
      b.box(0.48, 0.06, 0.48, M.black, [p.x, 0.03, p.z], [0, 0, 0], 0.02);
      b.cyl(0.19, 0.64, M.orange, [p.x, 0.38, p.z], 'y', 18, 0.04);
      b.cyl(0.14, 0.12, M.reflect, [p.x, 0.36, p.z], 'y', 18, 0.112);
      b.cyl(0.095, 0.07, M.reflect, [p.x, 0.54, p.z], 'y', 18, 0.08);
      add();
      break;
    }
    case 'lamp': {
      // lighting mast on a ballast base
      b.box(0.5, 0.4, 0.5, M.yellow, [p.x, 0.2, p.z], [0, 0, 0], 0.08);
      b.cyl(0.1, p.h * 0.55, M.galv, [p.x, 0.4 + p.h * 0.27, p.z], 'y', 10);
      b.cyl(0.065, p.h * 0.45, M.galv, [p.x, p.h * 0.78, p.z], 'y', 10);
      b.box(1.2, 0.08, 0.08, M.dark, [p.x, p.h, p.z]);
      for (const x of [-0.42, 0, 0.42]) {
        b.box(0.34, 0.28, 0.22, M.black, [p.x + x, p.h + 0.04, p.z], [0.45, 0, 0], 0.04);
        b.box(0.28, 0.22, 0.03, M.lens, [p.x + x, p.h - 0.01, p.z - 0.11], [0.45, 0, 0], 0.01);
      }
      if (night) {
        const l = new THREE.PointLight(0xffe9b0, 120, 30, 1.6);
        l.position.set(p.x, p.h - 0.5, p.z - 0.3);
        g.add(l);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffe2a0, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
        glow.position.set(p.x, p.h, p.z - 0.2);
        glow.scale.setScalar(3.2);
        g.add(glow);
      }
      add({ x0: p.x - 0.25, x1: p.x + 0.25, z0: p.z - 0.25, z1: p.z + 0.25 });
      break;
    }
    case 'pipes':
      for (let i = 0; i < 3; i++) {
        const y = 0.4 + (i === 2 ? 0.65 : 0);
        const z = p.z + (i === 0 ? -0.4 : i === 1 ? 0.4 : 0);
        b.add(worldUV(new THREE.CylinderGeometry(0.4, 0.4, p.w, 20, 1, true)), M.hdpe, [p.x, y, z], [0, 0, Math.PI / 2]);
        for (const e of [-1, 1]) {
          b.add(new THREE.RingGeometry(0.31, 0.4, 20), M.hdpe, [p.x + (e * p.w) / 2, y, z], [0, (e * Math.PI) / 2, 0]);
          b.add(new THREE.CircleGeometry(0.31, 20), M.black, [p.x + e * (p.w / 2 - 0.25), y, z], [0, (e * Math.PI) / 2, 0]);
          b.add(new THREE.TorusGeometry(0.405, 0.03, 5, 20), M.hdpe, [p.x + e * (p.w / 2 - 0.3), y, z], [0, Math.PI / 2, 0]);
        }
      }
      for (const x of [-hx * 0.6, hx * 0.6]) b.box(0.14, 0.1, p.d, M.wood, [p.x + x, 0.04, p.z]);
      add();
      break;
  }
}

function glowTex() {
  return canvasTex('glow', 64, 64, (c) => {
    const gr = c.createRadialGradient(32, 32, 1, 32, 32, 31);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr;
    c.fillRect(0, 0, 64, 64);
  });
}
