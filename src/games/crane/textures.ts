/** Canvas-authored textures specific to the crane site (signs, facades, ground decals). */
import * as THREE from 'three';
import { decalTexture, fbm, makeSurface, type SurfaceMaps } from '../../platform/gfx';

const rnd = (() => {
  let a = 91;
  return () => ((a = (a * 16807) % 2147483647) / 2147483647);
})();

const canvases = new Map<string, HTMLCanvasElement>();
/** canvases are cached; textures are new per game so dispose() stays simple */
function cached(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat = false) {
  let c = canvases.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d')!, w, h);
    canvases.set(key, c);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function grime(g: CanvasRenderingContext2D, w: number, h: number, n: number, a: number) {
  for (let i = 0; i < n; i++) {
    const v = rnd() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${a * rnd()})`;
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3);
  }
}

export function signTexture(key: string, w: number, h: number, bg: string, fg: string, lines: string[], border = '') {
  return cached('sign:' + key, w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    if (border) {
      g.strokeStyle = border;
      g.lineWidth = h * 0.08;
      g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
    }
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const fs = (h * 0.72) / lines.length;
    lines.forEach((s, i) => {
      g.font = `bold ${fs}px sans-serif`;
      g.fillText(s, w / 2, h * 0.14 + fs * (i + 0.5), w * 0.9);
    });
    grime(g, w, h, (w * h) / 250, 0.18);
  });
}

/** worn yellow/black diagonal stripes (also the staging-area floor paint) */
export function hazardTexture(worn = true) {
  return cached('hazard' + worn, 128, 128, (g) => {
    g.fillStyle = '#e8b21c';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#1d1d1f';
    for (let i = -128; i < 256; i += 32) {
      g.beginPath();
      g.moveTo(i, 128);
      g.lineTo(i + 16, 128);
      g.lineTo(i + 144, 0);
      g.lineTo(i + 128, 0);
      g.fill();
    }
    if (worn) grime(g, 128, 128, 700, 0.35);
  }, true);
}

/** painted staging square: hazard border, bare dirt showing through the middle */
export function stagingTexture() {
  return cached('staging', 256, 256, (g) => {
    g.save();
    g.beginPath();
    g.rect(0, 0, 256, 256);
    g.rect(226, 30, -196, 196);
    g.clip('evenodd');
    g.fillStyle = '#dba91f';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#26241f';
    for (let i = -256; i < 512; i += 52) {
      g.beginPath();
      g.moveTo(i, 256);
      g.lineTo(i + 26, 256);
      g.lineTo(i + 282, 0);
      g.lineTo(i + 256, 0);
      g.fill();
    }
    g.restore();
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(0,0,0,${0.3 + rnd() * 0.5})`;
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 5, 1 + rnd() * 4);
    }
  });
}

/** soft-edged ground patch (mud, gravel, spilt concrete) */
export function blotchTexture() {
  return cached('blotch', 128, 128, (g) => {
    const img = g.createImageData(128, 128);
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const n = fbm(x / 128, y / 128, 6, 5, 33);
        const d = Math.hypot(x - 64, y - 64) / 64;
        const a = Math.max(0, Math.min(1, (1 - d - (n - 0.5) * 1.4) * 2.2));
        const i = (y * 128 + x) * 4;
        const v = 190 + (fbm(x / 128, y / 128, 40, 2, 5) - 0.5) * 220;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = a * 255;
      }
    }
    g.putImageData(img, 0, 0);
  });
}

/** a pair of tyre ruts with tread bars, along U */
export function trackTexture() {
  return cached('tracks', 256, 64, (g) => {
    for (const y of [6, 44]) {
      g.fillStyle = 'rgba(52,38,26,0.35)';
      g.fillRect(0, y, 256, 14);
      g.fillStyle = 'rgba(38,28,18,0.45)';
      for (let x = 0; x < 256; x += 10) g.fillRect(x, y + 1, 4, 12);
    }
  }, true);
}

/** debris netting / mesh sheet (alpha-tested) */
export function netTexture() {
  return cached('net', 64, 64, (g) => {
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    for (let i = 0; i <= 64; i += 8) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 64);
      g.moveTo(0, i);
      g.lineTo(64, i);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.6)';
    for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 64, 3);
  }, true);
}

/** louvred vent panel */
export function louvreTexture() {
  return cached('louvre', 128, 128, (g) => {
    g.fillStyle = '#3a3d40';
    g.fillRect(0, 0, 128, 128);
    for (let y = 6; y < 122; y += 11) {
      g.fillStyle = '#0c0d0e';
      g.fillRect(8, y, 112, 6);
      g.fillStyle = '#8a8f93';
      g.fillRect(8, y + 6, 112, 2);
    }
    grime(g, 128, 128, 200, 0.2);
  });
}

export function gaugePanelTexture() {
  return cached('gauges', 128, 128, (g) => {
    g.fillStyle = '#cfd2d4';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#222';
    g.fillRect(10, 10, 108, 40);
    g.fillStyle = '#6f6';
    g.font = 'bold 22px monospace';
    g.fillText('380V 60Hz', 14, 37);
    for (const [x, c] of [[30, '#d22'], [64, '#2a2'], [98, '#e8b21c']] as const) {
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, 76, 11, 0, 7);
      g.fill();
    }
    g.fillStyle = '#e8b21c';
    g.fillRect(20, 98, 88, 22);
    g.fillStyle = '#111';
    g.font = 'bold 16px sans-serif';
    g.textAlign = 'center';
    g.fillText('⚡ 감전주의', 64, 114);
  });
}

export interface Facade { map: THREE.Texture; emissive: THREE.Texture }
/** city facades: one tile = 4 bays x 4 floors = 12.8 m */
export function facade(kind: 0 | 1 | 2): Facade {
  const lit: [number, number, number, number][] = [];
  const draw = (g: CanvasRenderingContext2D) => {
    const base = ['#8fa0ad', '#cfc3ae', '#9c8173'][kind];
    g.fillStyle = base;
    g.fillRect(0, 0, 256, 256);
    grime(g, 256, 256, 1400, 0.14);
    for (let fy = 0; fy < 4; fy++) {
      for (let fx = 0; fx < 4; fx++) {
        const x = fx * 64, y = fy * 64;
        const gr = g.createLinearGradient(x, y, x + 40, y + 64);
        const l = rnd() * 22;
        gr.addColorStop(0, `rgb(${70 + l},${100 + l},${128 + l})`);
        gr.addColorStop(1, `rgb(${30 + l},${46 + l},${62 + l})`);
        g.fillStyle = gr;
        const r: [number, number, number, number] =
          kind === 0 ? [x + 2, y + 3, 60, 50] : kind === 1 ? [x + 9, y + 12, 46, 34] : [x + 16, y + 12, 32, 40];
        g.fillRect(...r);
        g.fillStyle = 'rgba(230,235,240,0.55)';
        g.fillRect(r[0] + r[2] / 2 - 1, r[1], 2, r[3]);
        if (kind === 1) {
          g.fillStyle = '#8e8577';
          g.fillRect(x + 3, y + 46, 58, 9); // balcony
          g.fillStyle = '#e6dfd0';
          g.fillRect(x + 3, y + 44, 58, 3);
          if (rnd() < 0.35) {
            g.fillStyle = '#d9dcdf';
            g.fillRect(x + 40, y + 36, 14, 9); // aircon unit
          }
        } else if (kind === 2) {
          g.fillStyle = '#d8cfc2';
          g.fillRect(x + 13, y + 52, 38, 4); // sill
        } else {
          g.fillStyle = '#c3ccd3';
          g.fillRect(x, y + 56, 64, 6); // spandrel band
        }
        if (rnd() < 0.3) lit.push(r);
      }
    }
  };
  const map = cached('facade' + kind, 256, 256, draw, true);
  const emissive = cached('facadeE' + kind, 256, 256, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 256, 256);
    for (const r of lit) {
      g.fillStyle = rnd() < 0.7 ? '#ffc56b' : '#cfe4ff';
      g.fillRect(r[0] + 2, r[1] + 2, r[2] - 4, r[3] - 4);
    }
  }, true);
  return { map, emissive };
}

let ribbed: SurfaceMaps | null = null;
/** deformed reinforcing bar: mill-scale with rust bloom and transverse ribs along the bar (V) */
export function rebarSurface() {
  return (ribbed ??= makeSurface(128, (u, v) => {
    const n = fbm(u, v, 6, 4, 61);
    const rib = Math.max(0, Math.sin((v * 8 + u) * Math.PI * 2));
    const rust = Math.max(0, Math.min(1, (n - 0.45) * 4));
    return { r: 92 + rust * 75 + rib * 18, g: 80 + rust * 22 + rib * 16, b: 74 - rust * 14 + rib * 14, h: rib, rough: 0.55 + rust * 0.35, metal: 0.55 - rust * 0.4 };
  }, 3));
}

export function labelTexture(text: string, color: string) {
  return decalTexture(128, 128, (g) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(64, 64, 58, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = '#000c';
    g.stroke();
    g.fillStyle = '#000';
    g.font = 'bold 76px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 64, 70);
  });
}
