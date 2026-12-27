/** Procedural textures used only by the bathhouse fleet game. Surfaces are built lazily and cached. */
import * as THREE from 'three';
import { fbm, makeSurface, type SurfaceMaps } from '../../platform/gfx';

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

const cache = new Map<string, SurfaceMaps>();
const cached = (key: string, make: () => SurfaceMaps) => {
  let s = cache.get(key);
  if (!s) cache.set(key, (s = make()));
  return s;
};
const rnd = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const sm = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** glazed square ceramic tiles with grout; `n` tiles per repeat, colours picked per tile */
export function ceramic(key: string, n: number, cols: number[], grout: number): SurfaceMaps {
  return cached('cer-' + key, () => makeSurface(512, (u, v) => {
    const tx = Math.floor(u * n), ty = Math.floor(v * n);
    const fu = (u * n) % 1, fv = (v * n) % 1;
    const edge = Math.min(fu, 1 - fu, fv, 1 - fv);
    const g = 1 - sm(0.025, 0.05, edge);
    const pick = rnd(tx, ty);
    const c = cols[Math.floor(rnd(ty + 7, tx + 3) * cols.length)];
    const stain = fbm(u, v, 5, 4, 37);
    const tone = 0.93 + pick * 0.1 - sm(0.55, 0.8, stain) * 0.09 + (fbm(u, v, 40, 2, 8) - 0.5) * 0.05;
    const gt = 0.8 + stain * 0.35;
    return {
      r: g > 0.5 ? ((grout >> 16) & 255) * gt : Math.min(255, ((c >> 16) & 255) * tone),
      g: g > 0.5 ? ((grout >> 8) & 255) * gt : Math.min(255, ((c >> 8) & 255) * tone),
      b: g > 0.5 ? (grout & 255) * gt : Math.min(255, (c & 255) * tone),
      h: (1 - g) * (0.82 + sm(0.04, 0.13, edge) * 0.18) + fbm(u, v, 9, 3, 5) * 0.08,
      rough: g > 0.5 ? 0.92 : 0.1 + sm(0.5, 0.8, stain) * 0.18,
    };
  }, 3.5));
}

/** narrow planks running along V, for model-ship decks */
export const deckPlanks = () => cached('deck', () => makeSurface(256, (u, v) => {
  const n = 10;
  const p = Math.floor(u * n), f = (u * n) % 1;
  const seam = 1 - sm(0.04, 0.11, Math.min(f, 1 - f));
  const butt = (v * 2 + rnd(p, 1)) % 1 < 0.012 ? 1 : 0;
  const grain = fbm(u * 3, v * 0.18, 48, 3, 11 + p);
  const t = 0.72 + grain * 0.35 + rnd(p, 9) * 0.12 - seam * 0.45 - butt * 0.4;
  const c = Math.max(0, Math.min(255, 255 * t));
  return { r: c, g: c, b: c, h: (1 - seam) * 0.8 + grain * 0.2 - butt * 0.5, rough: 0.55 + grain * 0.2 };
}, 2.5));

/** ripple normal map for the water (colour channel unused) */
export const waterNormals = () => cached('water', () => makeSurface(256, (u, v) => {
  const a = fbm(u, v, 6, 3, 101);
  const b = fbm(u, v, 13, 2, 57);
  const ridge = 1 - Math.abs(fbm(u, v, 5, 3, 7) * 2 - 1);
  return { r: 128, g: 128, b: 128, h: a * 0.8 + b * 0.3 + ridge * 0.2, rough: 0 };
}, 9));

/** terry cloth loops */
export const terry = () => cached('terry', () => makeSurface(256, (u, v) => {
  const loop = fbm(u, v, 64, 2, 91);
  const rib = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 3);
  const c = 190 + loop * 65;
  const band = v > 0.08 && v < 0.2 ? 1 : 0;
  return { r: c, g: c - band * 10, b: c - band * 40, h: loop + rib * 0.1, rough: 1 };
}, 5));

let foamT: THREE.Texture | null = null;
/** tileable bubbly foam (white on black) used by the water shader */
export function foamNoise() {
  if (foamT) return foamT;
  foamT = canvasTex(256, 256, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 700; i++) {
      const x = Math.random() * 256, y = Math.random() * 256, r = 1.5 + Math.random() ** 3 * 9;
      g.strokeStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.55})`;
      g.fillStyle = `rgba(255,255,255,${0.08 + Math.random() * 0.2})`;
      g.lineWidth = 1 + r * 0.14;
      for (const ox of [-256, 0, 256]) {
        for (const oy of [-256, 0, 256]) {
          if (x + ox < -12 || x + ox > 268 || y + oy < -12 || y + oy > 268) continue;
          g.beginPath();
          g.arc(x + ox, y + oy, r, 0, 7);
          g.fill();
          g.stroke();
        }
      }
    }
  }, [1, 1]);
  foamT.colorSpace = THREE.NoColorSpace;
  return foamT;
}

/** bubbly disc with a soft ragged edge (alpha) */
export const bubbleDisc = (size = 128, density = 130) => canvasTex(size, size, (g, w) => {
  const k = w / 128;
  for (let i = 0; i < density; i++) {
    const a = Math.random() * 6.283;
    const d = Math.sqrt(Math.random()) * 54 * k;
    const r = (1.5 + Math.random() ** 2 * 7) * k * (1.2 - d / (80 * k));
    const x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d;
    g.fillStyle = `rgba(255,255,255,${0.18 + Math.random() * 0.35})`;
    g.strokeStyle = `rgba(255,255,255,${0.55 + Math.random() * 0.45})`;
    g.lineWidth = 1.2 * k;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
    g.stroke();
  }
});

export const radialTex = (stops: [number, string][], size = 128) => canvasTex(size, size, (g, w) => {
  const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  for (const [s, c] of stops) gr.addColorStop(s, c);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, w);
});

/** vertical streaks of falling water (alpha) */
export const streamTexture = () => canvasTex(64, 128, (g) => {
  g.fillStyle = 'rgba(200,232,245,0.35)';
  g.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.6})`;
    const x = Math.random() * 64, y = Math.random() * 128, h = 10 + Math.random() * 40, w = 0.8 + Math.random() * 2.5;
    g.fillRect(x, y, w, h);
    g.fillRect(x, y - 128, w, h);
  }
}, [1, 1]);

export function signTex(lines: string[], bg: string, fg: string, w = 512, h = 256) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 8;
    g.strokeRect(14, 14, w - 28, h - 28);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const lh = (h - 50) / lines.length;
    lines.forEach((t, i) => {
      g.font = `bold ${Math.min(lh * (i === 0 ? 0.82 : 0.62), (w - 70) / Math.max(3, t.length) * 1.25)}px sans-serif`;
      g.fillText(t, w / 2, 28 + lh * (i + 0.5));
    });
    // age: stains and faded corners
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(120,95,50,${Math.random() * 0.07})`;
      g.beginPath();
      g.arc(Math.random() * w, Math.random() * h, 3 + Math.random() * 22, 0, 7);
      g.fill();
    }
  });
}
