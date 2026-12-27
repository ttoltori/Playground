/** The plastic mini 4WD course: 3 lanes, side walls, section joints, lane-change bridge, supports. */
import * as THREE from 'three';
import { mat } from '../../platform/gfx';
import { Batch, canvasTex, shared, std } from './kit';
import { DS, LANE_W, deckY, type Seg, type Track } from './track';

interface Pt {
  x: number;
  y: number;
  z: number; // world coords
  nx: number;
  nz: number; // left normal in world xz
}

/** centreline samples between two lap distances as world points */
function pts(track: Track, s0: number, s1: number): Pt[] {
  const out: Pt[] = [];
  const i0 = Math.floor(s0 / DS), i1 = Math.min(track.samples.length - 1, Math.ceil(s1 / DS));
  for (let i = i0; i <= i1; i++) {
    const sm = track.samples[i];
    const sLap = Math.min(track.length, i * DS);
    const nxm = -Math.sin(sm.h), nzm = Math.cos(sm.h); // math left normal
    out.push({ x: sm.x, y: deckY(track, sLap), z: -sm.z, nx: nxm, nz: -nzm });
  }
  return out;
}

function ptAt(track: Track, sLap: number): Pt & { yaw: number } {
  const i = Math.max(0, Math.min(track.samples.length - 1, Math.round(sLap / DS)));
  const sm = track.samples[i];
  return { x: sm.x, y: deckY(track, sLap), z: -sm.z, nx: -Math.sin(sm.h), nz: -Math.cos(sm.h), yaw: sm.h };
}

type Profile = [number, number][];

/**
 * Extrudes a cross-section ([lateral, y] pairs, lateral + = left) along points. Each profile edge
 * gets its own vertices so corners stay crisp; UVs are in metres. `lat` offsets per point.
 */
function ribbon(points: Pt[], profile: Profile, lat?: (i: number) => number): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let across = 0;
  for (let j = 0; j < profile.length - 1; j++) {
    const e = [profile[j], profile[j + 1]];
    const len = Math.hypot(e[1][0] - e[0][0], e[1][1] - e[0][1]);
    const base = pos.length / 3;
    let along = 0;
    points.forEach((p, i) => {
      if (i) along += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
      const off = lat ? lat(i) : 0;
      e.forEach(([l, y], k) => {
        pos.push(p.x + p.nx * (l + off), p.y + y, p.z + p.nz * (l + off));
        uv.push(along, across + k * len);
      });
      if (i) {
        const a = base + (i - 1) * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, b, c, b, d, c);
      }
    });
    across += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildTrack3d(track: Track, shadows: boolean, halfW: number, wallH: number, accent: number, deckColor: number): THREE.Group {
  const g = new THREE.Group();
  const b = new Batch();
  const moulded = (key: string, c: number, rough = 0.6) =>
    shared(`trk_${key}_${c}`, () => mat.plastic(c, { transparent: false, repeat: 0.7, bump: 1, roughness: rough * 2, side: THREE.DoubleSide, envMapIntensity: 0.7 }));
  const floorM = moulded('deck', 0x878e99);
  const rampM = moulded('ramp', 0xee7a1c);
  const lcM = moulded('lc', accent);
  const waveM = moulded('wave', 0x58b863);
  const wallM = moulded('wall', 0xdfe2de, 0.45);
  const trimM = moulded('trim', deckColor, 0.45);
  const legM = moulded('leg', 0x8b919c);
  const jointM = shared('joint', () => std({ color: 0x3c4048, roughness: 0.6 }));
  const paintM = (c: number) => shared(`paint${c}`, () => std({ color: c, roughness: 0.35 }));

  const add = (geo: THREE.BufferGeometry | null, m: THREE.Material) => {
    if (!geo) return;
    b.add(geo, m);
    geo.dispose();
  };

  const hw = halfW + 0.15;
  const deck: Profile = [[hw, -0.12], [hw, 0], [-hw, 0], [-hw, -0.12]];
  const deckSegs: Seg[] = track.segs.filter((s) => s.k !== 'gap');
  const matFor = (s: Seg) => (s.k === 'lc' ? lcM : s.k === 'rampUp' || s.k === 'rampDown' ? rampM : s.k === 'wave' ? waveM : floorM);
  for (const s of deckSegs) {
    if (s.len <= 0.01) continue;
    const P = pts(track, s.s0, s.s1);
    add(ribbon(P, deck), matFor(s));
    for (const sd of [1, -1]) {
      const i = sd * (halfW - 0.02), o = sd * (halfW + 0.14);
      // side wall with a rounded lip and a moulded foot flange
      add(ribbon(P, [[i, 0], [i, wallH - 0.035], [i + sd * 0.035, wallH], [o - sd * 0.035, wallH], [o, wallH - 0.035], [o, 0.07], [o + sd * 0.06, 0.04], [o + sd * 0.06, -0.02]]), wallM);
      add(ribbon(P, [[i + sd * 0.04, wallH + 0.003], [o - sd * 0.04, wallH + 0.003]]), trimM);
      // coloured band on the outside face
      add(ribbon(P, [[o + sd * 0.003, wallH * 0.42], [o + sd * 0.003, wallH * 0.72]]), trimM);
    }
    if (s.k !== 'lc') {
      // low lane dividers
      for (const l of [-0.5, 0.5]) {
        const c = l * LANE_W;
        add(ribbon(P, [[c + 0.028, 0], [c + 0.016, 0.13], [c - 0.016, 0.13], [c - 0.028, 0]]), wallM);
      }
    } else {
      // S-shaped crossing guides painted on the lane-change piece
      const paths: [number, number, number][] = [[0, 1, 0xd92a2a], [1, 0, 0x1d5fd0], [0, -1, 0x22262d]];
      paths.forEach(([a, c, col], n) => {
        const off = (i: number) => (a + ((c - a) * (1 - Math.cos((Math.PI * i) / (P.length - 1)))) / 2) * LANE_W;
        for (const d of [-0.3, 0.3]) add(ribbon(P, [[d + 0.028, 0.006 + n * 0.002], [d - 0.028, 0.006 + n * 0.002]], off), paintM(col));
      });
      for (const l of [-1.5, 1.5]) add(ribbon(P, [[l + 0.03, 0.005], [l - 0.03, 0.005]]), paintM(0xffffff));
    }
    // section joints: seam across the deck and a clip on the outside of each wall
    const n = Math.max(1, Math.round(s.len / 3));
    for (let k = 0; k < n; k++) {
      const p = ptAt(track, s.s0 + (s.len * k) / n);
      const yaw = p.yaw;
      b.box(0.03, 0.006, halfW * 2 - 0.04, jointM, p.x, p.y + 0.003, p.z, 0, yaw, 0, 0.002);
      for (const sd of [1, -1]) {
        const off = sd * (halfW + 0.175);
        b.box(0.22, 0.2, 0.06, legM, p.x + p.nx * off, p.y + 0.06, p.z + p.nz * off, 0, yaw, 0, 0.02);
        b.box(0.035, wallH, 0.01, jointM, p.x + p.nx * sd * (halfW - 0.024), p.y + wallH / 2, p.z + p.nz * sd * (halfW - 0.024), 0, yaw, 0, 0.002);
      }
    }
    // support frames for elevated sections
    if (s.k === 'rampUp' || s.k === 'rampDown' || s.k === 'hill') {
      for (let u = 0.8; u < s.len; u += 2.6) {
        const p = ptAt(track, s.s0 + u);
        if (p.y > 0.3) support(p, 0.22);
      }
    }
  }

  function support(p: Pt & { yaw: number }, thick: number) {
    const h = p.y - 0.12;
    if (h <= 0.05) return;
    for (const sd of [1, -1]) {
      const off = sd * (halfW - 0.1);
      const x = p.x + p.nx * off, z = p.z + p.nz * off;
      b.box(thick, h, thick, legM, x, h / 2, z, 0, p.yaw, 0, 0.03);
      b.box(thick * 2.4, 0.05, thick * 2.4, legM, x, 0.025, z, 0, p.yaw, 0, 0.015);
    }
    b.box(thick * 0.7, 0.08, halfW * 2, legM, p.x, p.y - 0.16, p.z, 0, p.yaw, 0, 0.02);
    if (h > 0.5) {
      const diag = Math.hypot(h * 0.8, halfW * 2 - 0.3);
      for (const k of [1, -1]) b.box(0.05, 0.05, diag, legM, p.x, h * 0.5, p.z, k * Math.atan2(h * 0.8, halfW * 2 - 0.3), Math.atan2(p.nx, p.nz), 0, 0.01);
    }
  }

  // elevated plateaus around the gap, with hazard lips
  const hazard = shared('hazard', () =>
    std({
      roughness: 0.4,
      map: canvasTex(256, 32, (c, W, H) => {
        c.fillStyle = '#ffd21f';
        c.fillRect(0, 0, W, H);
        c.fillStyle = '#17181b';
        for (let x = -H; x < W; x += 32) {
          c.beginPath();
          c.moveTo(x, H);
          c.lineTo(x + 16, H);
          c.lineTo(x + 16 + H, 0);
          c.lineTo(x + H, 0);
          c.fill();
        }
      }),
    }),
  );
  for (const s of track.segs.filter((q) => q.k === 'gap')) {
    for (const [sl, dir] of [[s.s0, -1], [s.s1, 1]]) {
      const p = ptAt(track, sl);
      support(p, 0.3);
      b.box(0.06, 0.14, halfW * 2 + 0.3, hazard, p.x + Math.cos(p.yaw) * 0.03 * dir, p.y - 0.07, p.z - Math.sin(p.yaw) * 0.03 * dir, 0, p.yaw, 0, 0.01);
    }
  }

  // lane-change bridge: a gate high above the crossing piece
  const banner = (key: string, text: string, bg: string, fg: string) =>
    shared(`banner_${key}`, () =>
      std({
        roughness: 0.45,
        map: canvasTex(512, 96, (c, W, H) => {
          c.fillStyle = bg;
          c.fillRect(0, 0, W, H);
          c.strokeStyle = fg;
          c.lineWidth = 6;
          c.strokeRect(8, 8, W - 16, H - 16);
          c.fillStyle = fg;
          c.font = 'italic 900 52px sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(text, W / 2, H / 2 + 3);
        }),
      }),
    );
  const gate = (sl: number, material: THREE.Material, height: number) => {
    const p = ptAt(track, sl);
    for (const sd of [1, -1]) {
      const off = sd * (halfW + 0.85);
      const x = p.x + p.nx * off, z = p.z + p.nz * off;
      b.box(0.11, p.y + height, 0.11, legM, x, (p.y + height) / 2, z, 0, p.yaw, 0, 0.05);
      b.box(0.34, 0.1, 0.34, trimM, x, 0.05, z, 0, p.yaw, 0, 0.03);
    }
    const w = halfW * 2 + 1.82;
    b.box(0.12, 0.66, w, legM, p.x, p.y + height, p.z, 0, p.yaw, 0, 0.04);
    for (const k of [1, -1]) {
      const face = new THREE.PlaneGeometry(halfW * 2, 0.56);
      b.add(face, material, p.x + Math.cos(p.yaw) * 0.063 * k, p.y + height, p.z - Math.sin(p.yaw) * 0.063 * k, 0, p.yaw + (k * Math.PI) / 2, 0);
      face.dispose();
    }
  };
  if (track.lc) gate(track.lc.s0 + 0.2, banner('lc', 'LANE CHANGE ⇄', '#10336e', '#ffffff'), 3.7);

  // start line (chequered, across the track) and start gate
  const chk = shared('checker', () =>
    std({
      roughness: 0.35,
      map: canvasTex(64, 256, (c) => {
        c.fillStyle = '#f4f4f0';
        c.fillRect(0, 0, 64, 256);
        c.fillStyle = '#111';
        for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) c.fillRect(j * 32, i * 32, 32, 32);
      }),
    }),
  );
  const sm = track.samples[2];
  const sl = new THREE.PlaneGeometry(0.5, halfW * 2 - 0.04);
  sl.rotateX(-Math.PI / 2);
  add(sl.rotateY(sm.h).translate(sm.x, deckY(track, 0.5) + 0.012, -sm.z), chk);
  gate(1.6, banner('start', '★ START / GOAL ★', '#c41730', '#fff1b0'), 4.4);

  // corner number signs outside the walls
  for (const s of track.segs) {
    if (s.k !== 'arc') continue;
    const mid = (s.s0 + s.s1) / 2;
    const sm2 = track.samples[Math.round(mid / DS)];
    const side = Math.sign(s.R!); // + = left turn -> centre on left, so outside is right
    const off = -side * (halfW + 1.0);
    const nxm = -Math.sin(sm2.h), nzm = Math.cos(sm2.h);
    const x = sm2.x + nxm * off, z = -(sm2.z + nzm * off);
    const tex = canvasTex(128, 128, (c) => {
      c.fillStyle = '#ffd23a';
      c.beginPath();
      c.arc(64, 64, 60, 0, 7);
      c.fill();
      c.lineWidth = 8;
      c.strokeStyle = '#23252b';
      c.stroke();
      c.fillStyle = '#23252b';
      c.font = '900 76px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(s.corner), 64, 68);
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true }));
    sp.scale.set(1.3, 1.3, 1);
    sp.position.set(x, sm2.y + 1.6, z);
    g.add(sp);
    b.cyl(0.05, 0.05, sm2.y + 1.1, legM, x, (sm2.y + 1.1) / 2, z, 0, 0, 0, 8);
    b.cyl(0.3, 0.36, 0.1, legM, x, 0.05, z, 0, 0, 0, 12);
  }
  b.build(g, shadows, shadows);
  return g;
}
