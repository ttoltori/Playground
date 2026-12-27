/** Procedural textures of the 1980s room: lino, wallpaper, quilts, book covers, cat fur, decals... */
import * as THREE from 'three';
import { fbm, makeSurface, type SurfaceMaps } from '../../platform/gfx';
import { mulberry32 } from '../forklift/rng';

const texCache = new Map<string, THREE.CanvasTexture>();

export function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, wrap = false): THREE.CanvasTexture {
  let t = texCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  texCache.set(key, t);
  return t;
}

const surfCache = new Map<string, SurfaceMaps>();
function surface(key: string, size: number, fn: Parameters<typeof makeSurface>[1], bump: number): SurfaceMaps {
  let s = surfCache.get(key);
  if (!s) surfCache.set(key, (s = makeSurface(size, fn, bump)));
  return s;
}

const css = (c: number, k = 1) => `rgb(${Math.min(255, ((c >> 16) & 255) * k) | 0},${Math.min(255, ((c >> 8) & 255) * k) | 0},${Math.min(255, (c & 255) * k) | 0})`;

/** draw a shape repeated so that it tiles across the canvas edges */
function tiled(size: number, x: number, y: number, r: number, f: (x: number, y: number) => void) {
  for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
    if (x + dx + r > 0 && x + dx - r < size && y + dy + r > 0 && y + dy - r < size) f(x + dx, y + dy);
  }
}

// ---------------------------------------------------------------- 장판 (yellow oil-paper style vinyl)
/** one repeat = LINO_TILE world units (2x2 printed panels) */
export const LINO_TILE = 5.2;
export function linoColor() {
  return canvasTex('lino', 1024, 1024, (g, W) => {
    const rnd = mulberry32(7);
    g.fillStyle = '#c2903a';
    g.fillRect(0, 0, W, W);
    // mottled oil-paper tone
    for (let i = 0; i < 520; i++) {
      const x = rnd() * W, y = rnd() * W, r = 14 + rnd() * 70;
      const col = rnd() < 0.5 ? '255,226,150' : '150,92,24';
      tiled(W, x, y, r, (px, py) => {
        const gr = g.createRadialGradient(px, py, 0, px, py, r);
        gr.addColorStop(0, `rgba(${col},${0.09})`);
        gr.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = gr;
        g.fillRect(px - r, py - r, r * 2, r * 2);
      });
    }
    const C = W / 2;
    for (let cx = 0; cx < 2; cx++) for (let cy = 0; cy < 2; cy++) {
      const x = cx * C, y = cy * C, m = x + C / 2, n = y + C / 2;
      // panel borders: double printed line
      g.strokeStyle = 'rgba(122,66,18,0.55)';
      g.lineWidth = 4;
      g.strokeRect(x + 3, y + 3, C - 6, C - 6);
      g.lineWidth = 1.5;
      g.strokeStyle = 'rgba(122,66,18,0.45)';
      g.strokeRect(x + 16, y + 16, C - 32, C - 32);
      g.strokeStyle = 'rgba(255,232,170,0.5)';
      g.strokeRect(x + 19, y + 19, C - 38, C - 38);
      // central medallion
      g.strokeStyle = 'rgba(130,70,20,0.42)';
      g.fillStyle = 'rgba(150,82,22,0.16)';
      g.lineWidth = 2.5;
      for (let k = 0; k < 8; k++) {
        g.save();
        g.translate(m, n);
        g.rotate((k * Math.PI) / 4);
        g.beginPath();
        g.ellipse(0, -40, k % 2 ? 9 : 14, k % 2 ? 24 : 34, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.restore();
      }
      g.beginPath();
      g.arc(m, n, 11, 0, 7);
      g.fillStyle = 'rgba(120,56,14,0.45)';
      g.fill();
      g.beginPath();
      g.moveTo(m, n - 112); g.lineTo(m + 112, n); g.lineTo(m, n + 112); g.lineTo(m - 112, n); g.closePath();
      g.lineWidth = 1.5;
      g.stroke();
      // corner flourishes
      for (const [ox, oy, a] of [[34, 34, 0], [C - 34, 34, 1], [C - 34, C - 34, 2], [34, C - 34, 3]]) {
        g.save();
        g.translate(x + ox, y + oy);
        g.rotate((a * Math.PI) / 2);
        g.lineWidth = 2.5;
        for (const r of [18, 34]) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI / 2); g.stroke(); }
        g.beginPath(); g.arc(20, 20, 6, 0, 7); g.fill();
        g.restore();
      }
    }
    // printed speckle, scuffs, hairs
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,236,180,0.22)' : 'rgba(96,54,12,0.18)';
      g.fillRect(rnd() * W, rnd() * W, 1 + rnd() * 2.5, 1 + rnd() * 1.5);
    }
    g.lineWidth = 1;
    for (let i = 0; i < 90; i++) {
      g.strokeStyle = rnd() < 0.6 ? 'rgba(255,240,200,0.35)' : 'rgba(80,46,12,0.3)';
      const x = rnd() * W, y = rnd() * W, a = rnd() * 7, l = 8 + rnd() * 30;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  }, true);
}
/** embossed grain + pressed grooves of the vinyl sheet, with a waxy roughness */
export function linoRelief() {
  return surface('tk-lino', 512, (u, v) => {
    const grain = fbm(u, v, 96, 2, 5), wave = fbm(u, v, 7, 3, 9);
    const eu = Math.min((u * 2) % 1, 1 - ((u * 2) % 1)), ev = Math.min((v * 2) % 1, 1 - ((v * 2) % 1));
    const groove = Math.min(eu, ev) < 0.012 ? 1 : 0;
    return { r: 128, g: 128, b: 128, h: grain * 0.22 + wave * 0.6 - groove * 0.45, rough: 0.3 + wave * 0.22 + grain * 0.06 };
  }, 1.6);
}

// ---------------------------------------------------------------- wallpaper
/** one repeat = 6 world units */
export function wallpaper(dim: boolean) {
  return canvasTex(`wall${dim}`, 512, 512, (g, W) => {
    const rnd = mulberry32(3);
    g.fillStyle = '#e9dfc4';
    g.fillRect(0, 0, W, W);
    for (let x = 0; x < W; x += 128) {
      g.fillStyle = 'rgba(190,168,120,0.22)';
      g.fillRect(x + 4, 0, 40, W);
      g.fillStyle = 'rgba(160,130,80,0.28)';
      g.fillRect(x, 0, 3, W);
      g.fillRect(x + 48, 0, 3, W);
    }
    const flower = (x: number, y: number, s: number) => {
      g.fillStyle = 'rgba(120,140,90,0.55)';
      for (const a of [2.3, 4.0]) { g.beginPath(); g.ellipse(x + Math.cos(a) * s, y + s * 0.9, s * 0.75, s * 0.3, a, 0, 7); g.fill(); }
      g.fillStyle = 'rgba(196,110,104,0.62)';
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        g.beginPath(); g.arc(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * 0.45, 0, 7); g.fill();
      }
      g.fillStyle = 'rgba(226,184,90,0.9)';
      g.beginPath(); g.arc(x, y, s * 0.3, 0, 7); g.fill();
    };
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) flower(i * 128 + 88, j * 128 + 40 + (i % 2) * 64, 15);
    for (let i = 0; i < 14000; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(110,90,60,0.10)';
      g.fillRect(rnd() * W, rnd() * W, 2, 2);
    }
    if (dim) { g.fillStyle = 'rgba(70,40,30,0.16)'; g.fillRect(0, 0, W, W); }
  }, true);
}

// ---------------------------------------------------------------- quilts (이불)
const QUILTS: [number, number, number, number][] = [
  // ground, flower, leaf, stitch
  [0xc4365a, 0xffe7a8, 0x2f7d6a, 0xffd9df],
  [0x2b7f86, 0xf6f0d8, 0xe79a4a, 0xbfeee4],
  [0x6a48a0, 0xffc4dc, 0x6fae8a, 0xe4d4ff],
];
/** one repeat = 3 world units */
export function quiltColor(pal: number) {
  const [base, fl, leaf, st] = QUILTS[pal % QUILTS.length];
  return canvasTex(`quilt${pal}`, 512, 512, (g, W) => {
    const rnd = mulberry32(31 + pal);
    g.fillStyle = css(base);
    g.fillRect(0, 0, W, W);
    for (let i = 0; i < 26; i++) {
      const x = rnd() * W, y = rnd() * W, s = 16 + rnd() * 22, a0 = rnd() * 7;
      tiled(W, x, y, s * 2, (px, py) => {
        g.fillStyle = css(leaf);
        for (const a of [a0 + 1, a0 + 4]) { g.beginPath(); g.ellipse(px + Math.cos(a) * s * 1.1, py + Math.sin(a) * s * 1.1, s * 0.7, s * 0.3, a, 0, 7); g.fill(); }
        g.fillStyle = css(fl);
        for (let k = 0; k < 6; k++) {
          const a = a0 + (k / 6) * Math.PI * 2;
          g.beginPath(); g.ellipse(px + Math.cos(a) * s * 0.6, py + Math.sin(a) * s * 0.6, s * 0.48, s * 0.3, a, 0, 7); g.fill();
        }
        g.fillStyle = css(leaf, 1.2);
        g.beginPath(); g.arc(px, py, s * 0.26, 0, 7); g.fill();
      });
    }
    // dashed quilting stitches along the diamond grooves
    g.strokeStyle = css(st);
    g.lineWidth = 3;
    g.setLineDash([9, 8]);
    for (let k = -2; k <= 4; k++) {
      g.beginPath(); g.moveTo((k * W) / 2, 0); g.lineTo((k * W) / 2 + W, W); g.stroke();
      g.beginPath(); g.moveTo((k * W) / 2, 0); g.lineTo((k * W) / 2 - W, W); g.stroke();
    }
    g.setLineDash([]);
    for (let y = 0; y < W; y += 4) { g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(0, y, W, 1.5); }
    for (let x = 0; x < W; x += 4) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x, 0, 1.5, W); }
  }, true);
}
/** puffed diamonds between stitched grooves + weave */
export function quiltRelief() {
  return surface('tk-quilt', 256, (u, v) => {
    const a = Math.sin((u + v) * Math.PI * 2), b = Math.sin((u - v) * Math.PI * 2);
    const puff = Math.pow(Math.abs(a * b), 0.4);
    const weave = Math.max(Math.sin(u * 402), Math.sin(v * 402)) * 0.5 + 0.5;
    const fold = fbm(u, v, 5, 4, 61);
    return { r: 128, g: 128, b: 128, h: puff * 0.9 + weave * 0.08 + fold * 0.55, rough: 0.92 };
  }, 7);
}

// ---------------------------------------------------------------- cat fur
export function furRelief() {
  return surface('tk-fur', 256, (u, v) => {
    const s = fbm(u * 0.18 + fbm(u, v, 5, 2, 3) * 0.06, v, 64, 3, 17);
    return { r: 128, g: 128, b: 128, h: s, rough: 0.95 };
  }, 5);
}
/** greyscale strands to multiply over the cat's vertex colours */
export function furColor() {
  return canvasTex('furc', 256, 256, (g, W) => {
    const rnd = mulberry32(19);
    g.fillStyle = '#e8e8e8';
    g.fillRect(0, 0, W, W);
    g.lineWidth = 1;
    for (let i = 0; i < 5200; i++) {
      const v = rnd();
      g.strokeStyle = v < 0.5 ? `rgba(255,255,255,${0.3 + rnd() * 0.4})` : `rgba(90,70,50,${0.12 + rnd() * 0.2})`;
      const x = rnd() * W, y = rnd() * W;
      tiled(W, x, y, 14, (px, py) => { g.beginPath(); g.moveTo(px, py); g.lineTo(px + 3 + rnd() * 2, py + 9); g.stroke(); });
    }
  }, true);
}

// ---------------------------------------------------------------- books
const TEXT_TITLES = ['국어', '산수', '자연', '사회', '도덕', '음악', '미술', '실과'];
const COMIC_TITLES = ['우주 소년', '보물별', '로봇 대장', '태권 왕'];
export function coverTex(color: number, idx: number, comic: boolean) {
  const title = comic ? COMIC_TITLES[idx % COMIC_TITLES.length] : TEXT_TITLES[idx % TEXT_TITLES.length];
  return canvasTex(`cover${color}|${title}`, 384, 272, (g, W, H) => {
    const rnd = mulberry32(color + idx);
    g.fillStyle = css(color);
    g.fillRect(0, 0, W, H);
    if (comic) {
      g.fillStyle = '#ffe14a';
      for (let k = 0; k < 16; k += 2) { g.beginPath(); g.moveTo(W / 2, H * 0.62); g.arc(W / 2, H * 0.62, W, (k / 16) * 6.283, ((k + 1) / 16) * 6.283); g.fill(); }
      // a plain toy robot
      g.fillStyle = '#3459b8'; g.fillRect(150, 140, 84, 84);
      g.fillStyle = '#d8dde6'; g.fillRect(164, 100, 56, 40);
      g.fillStyle = '#c22f2f'; g.fillRect(122, 144, 26, 60); g.fillRect(236, 144, 26, 60); g.fillRect(178, 166, 28, 26);
      g.fillStyle = '#ffd400'; g.fillRect(174, 112, 12, 8); g.fillRect(198, 112, 12, 8);
      g.font = '900 62px sans-serif'; g.textAlign = 'center';
      g.lineWidth = 10; g.strokeStyle = '#fff'; g.strokeText(title, W / 2, 74);
      g.fillStyle = '#c21f2f'; g.fillText(title, W / 2, 74);
    } else {
      g.fillStyle = '#f4ecd6';
      g.fillRect(26, 22, W - 52, 92);
      g.fillStyle = '#26221c';
      g.font = 'bold 58px serif'; g.textAlign = 'center';
      g.fillText(title, W / 2, 86);
      g.font = '18px sans-serif'; g.fillText('5 - 2', W / 2, 109);
      // printed illustration: hills, sun, school
      g.fillStyle = '#bfe0ee'; g.fillRect(26, 130, W - 52, 110);
      g.fillStyle = '#f2b23a'; g.beginPath(); g.arc(300, 162, 18, 0, 7); g.fill();
      g.fillStyle = '#5f9d4c'; g.beginPath(); g.ellipse(120, 244, 130, 66, 0, Math.PI, 0); g.fill();
      g.fillStyle = '#3f7d45'; g.beginPath(); g.ellipse(270, 248, 120, 50, 0, Math.PI, 0); g.fill();
      g.fillStyle = '#efe6d0'; g.fillRect(170, 182, 84, 40);
      g.fillStyle = '#b4503c'; g.beginPath(); g.moveTo(162, 182); g.lineTo(212, 156); g.lineTo(262, 182); g.fill();
      g.fillStyle = '#4a5a70'; for (let k = 0; k < 4; k++) g.fillRect(177 + k * 19, 192, 11, 12);
      g.fillStyle = '#fff'; g.font = '16px sans-serif'; g.fillText('문 교 부', W / 2, 262);
    }
    // handling wear
    for (let i = 0; i < 1100; i++) {
      g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.10)';
      const edge = rnd() < 0.45;
      g.fillRect(edge ? (rnd() < 0.5 ? rnd() * 10 : W - rnd() * 10) : rnd() * W, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 2);
    }
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(14, 0, 3, H);
  });
}
export function spineTex(color: number, idx: number, comic: boolean) {
  const title = comic ? COMIC_TITLES[idx % COMIC_TITLES.length] : TEXT_TITLES[idx % TEXT_TITLES.length];
  return canvasTex(`spine${color}|${title}`, 384, 48, (g, W, H) => {
    g.fillStyle = css(color, 0.82);
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#f2e8ce';
    g.fillRect(24, 4, 8, H - 8); g.fillRect(W - 32, 4, 8, H - 8);
    g.font = 'bold 30px sans-serif'; g.textAlign = 'center';
    g.fillText(`${title}  5-2`, W / 2, 35);
  });
}
/** stacked paper edges; one repeat = 0.25 world units vertically */
export function pageEdges() {
  return canvasTex('pages', 128, 64, (g, W, H) => {
    const rnd = mulberry32(5);
    g.fillStyle = '#efe5c8';
    g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 4) {
      g.fillStyle = `rgba(130,104,60,${0.22 + rnd() * 0.4})`;
      g.fillRect(0, y, W, 1.4);
    }
    for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(150,120,70,0.18)'; g.fillRect(rnd() * W, rnd() * H, 4, 1); }
  }, true);
}

// ---------------------------------------------------------------- misc printed things
export function badukBoard() {
  return canvasTex('baduk', 512, 512, (g, W) => {
    const rnd = mulberry32(41);
    g.fillStyle = '#d9a656';
    g.fillRect(0, 0, W, W);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = `rgba(140,88,32,${0.08 + rnd() * 0.16})`;
      g.lineWidth = 1 + rnd() * 3;
      const y = rnd() * W;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(W * 0.3, y + rnd() * 24 - 12, W * 0.7, y + rnd() * 24 - 12, W, y + rnd() * 16 - 8); g.stroke();
    }
    g.strokeStyle = '#33240f';
    g.lineWidth = 2;
    for (let i = 0; i < 19; i++) {
      const p = 22 + (i * (W - 44)) / 18;
      g.beginPath(); g.moveTo(22, p); g.lineTo(W - 22, p); g.moveTo(p, 22); g.lineTo(p, W - 22); g.stroke();
    }
    g.fillStyle = '#33240f';
    for (const i of [3, 9, 15]) for (const j of [3, 9, 15]) {
      g.beginPath(); g.arc(22 + (i * (W - 44)) / 18, 22 + (j * (W - 44)) / 18, 5, 0, 7); g.fill();
    }
  });
}

/** tank markings: a big white-edged number and two bars */
export function numberDecal(num: string, color = '#f4f0e0') {
  return canvasTex(`num${num}${color}`, 256, 128, (g) => {
    g.font = '900 92px sans-serif';
    g.textAlign = 'center';
    g.lineWidth = 10;
    g.strokeStyle = 'rgba(20,20,16,0.85)';
    g.strokeText(num, 112, 96);
    g.fillStyle = color;
    g.fillText(num, 112, 96);
    g.fillRect(212, 26, 12, 76);
    g.fillRect(232, 26, 12, 76);
    // worn print
    g.globalCompositeOperation = 'destination-out';
    const rnd = mulberry32(num.length * 97 + num.charCodeAt(0));
    for (let i = 0; i < 160; i++) g.fillRect(rnd() * 256, rnd() * 128, 1 + rnd() * 3, 1 + rnd() * 2);
  });
}

export function labelTex(key: string, bg: string, fg: string, big: string, small: string) {
  return canvasTex(`label${key}`, 256, 128, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, 256, 128);
    g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(8, 8, 240, 112);
    g.fillStyle = fg; g.textAlign = 'center';
    g.font = '900 52px sans-serif'; g.fillText(big, 128, 72);
    g.font = 'bold 20px sans-serif'; g.fillText(small, 128, 104);
  });
}

export function manualSheet() {
  return canvasTex('manual', 384, 512, (g, W, H) => {
    g.fillStyle = '#efe9d6'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#222'; g.font = 'bold 32px sans-serif'; g.fillText('조립 설명서', 24, 46);
    g.font = '18px sans-serif'; g.fillText('1/35 모터 전차  (건전지 별매)', 24, 76);
    g.strokeStyle = '#333'; g.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      const y = 100 + k * 134;
      g.strokeRect(20, y, W - 40, 120);
      g.fillText(`${k + 1}`, 32, y + 24);
      g.strokeRect(96, y + 58, 190, 34);
      for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(114 + i * 39, y + 92, 15, 0, 7); g.stroke(); }
      g.strokeRect(150, y + 30, 80, 28);
      g.beginPath(); g.moveTo(230, y + 42); g.lineTo(336, y + 30); g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(W / 2, 0, 3, H);
  });
}

export function windowView(dim: boolean) {
  return canvasTex(`view${dim}`, 512, 376, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    if (dim) { gr.addColorStop(0, '#2b2f66'); gr.addColorStop(0.65, '#d9705a'); gr.addColorStop(1, '#f2a05a'); }
    else { gr.addColorStop(0, '#8cc4f2'); gr.addColorStop(0.7, '#f4ecd6'); gr.addColorStop(1, '#ffe2b0'); }
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const rnd = mulberry32(11);
    // neighbours' tiled roofs, a persimmon tree, a power line
    let x = -20;
    while (x < W) {
      const w = 90 + rnd() * 90, h = 60 + rnd() * 60;
      g.fillStyle = dim ? '#3a2c34' : '#b89a80'; g.fillRect(x + 8, H - h, w - 16, h);
      g.fillStyle = dim ? '#221a26' : '#6d6a72';
      g.beginPath(); g.moveTo(x, H - h); g.lineTo(x + 20, H - h - 30); g.lineTo(x + w - 20, H - h - 30); g.lineTo(x + w, H - h); g.fill();
      g.fillStyle = dim ? '#ffd07a' : '#6f8796';
      if (rnd() < 0.8) g.fillRect(x + 26, H - h + 16, 26, 22);
      x += w;
    }
    g.fillStyle = dim ? '#1c2420' : '#5c7d4a';
    for (let i = 0; i < 70; i++) { g.beginPath(); g.arc(70 + rnd() * 90 - 45, H - 130 + rnd() * 70 - 35, 10 + rnd() * 12, 0, 7); g.fill(); }
    g.fillStyle = '#e8802a';
    for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(40 + rnd() * 70, H - 160 + rnd() * 60, 5, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(30,26,30,0.7)'; g.lineWidth = 2;
    for (const y of [86, 112]) { g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(W / 2, y + 34, W, y - 8); g.stroke(); }
  });
}

/** soft pool of window light (additive) */
export function lightPatch(dim: boolean) {
  return canvasTex(`patch${dim}`, 256, 256, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
    g.shadowColor = dim ? '#ff8a40' : '#ffdc98';
    g.shadowBlur = 16;
    g.fillStyle = dim ? '#d87038' : '#e8c488';
    for (const [x, y] of [[26, 26], [134, 26], [26, 134], [134, 134]]) g.fillRect(x, y, 96, 96);
  });
}

export function calendarTex() {
  return canvasTex('cal', 256, 384, (g) => {
    g.fillStyle = '#f7f3e8'; g.fillRect(0, 0, 256, 384);
    g.fillStyle = '#9fc8e8'; g.fillRect(12, 12, 232, 150);
    g.fillStyle = '#4f7f52'; g.beginPath(); g.moveTo(12, 162); g.lineTo(90, 70); g.lineTo(150, 140); g.lineTo(190, 100); g.lineTo(244, 162); g.fill();
    g.fillStyle = '#c22'; g.font = 'bold 48px sans-serif'; g.fillText('11월', 20, 214);
    g.fillStyle = '#333'; g.font = 'bold 14px sans-serif'; g.fillText('1984  대한상회', 140, 210);
    g.font = '22px sans-serif';
    for (let i = 0; i < 30; i++) {
      g.fillStyle = i % 7 === 0 ? '#c22' : '#2a2a2a';
      g.fillText(String(i + 1), 18 + (i % 7) * 33, 248 + Math.floor(i / 7) * 30);
    }
    g.strokeStyle = '#c22'; g.lineWidth = 3; g.beginPath(); g.arc(126, 270, 17, 0, 7); g.stroke();
  });
}

/** black lacquer with mother-of-pearl inlay (자개) */
export function jagaeTex() {
  return canvasTex('jagae', 256, 512, (g, W, H) => {
    const rnd = mulberry32(88);
    g.fillStyle = '#1c100c'; g.fillRect(0, 0, W, H);
    const pearl = () => `hsl(${140 + rnd() * 190},${35 + rnd() * 35}%,${66 + rnd() * 24}%)`;
    const bit = (x: number, y: number, rx: number, ry: number, a: number) => { g.fillStyle = pearl(); g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, 7); g.fill(); };
    g.strokeStyle = '#8a9a90'; g.lineWidth = 3; g.strokeRect(16, 16, W - 32, H - 32);
    for (let i = 0; i < 44; i++) { bit(28 + i * 4.6, 28, 2, 2, 0); bit(28 + i * 4.6, H - 28, 2, 2, 0); }
    g.strokeStyle = '#a89a80'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(40, H - 50); g.bezierCurveTo(150, H - 160, 40, 260, 170, 90); g.stroke();
    for (let i = 0; i < 14; i++) {
      const t = i / 13, x = 60 + Math.sin(t * 7) * 60 + t * 80, y = H - 80 - t * 360;
      if (i % 3 === 0) for (let k = 0; k < 6; k++) bit(x + Math.cos(k) * 12, y + Math.sin(k) * 12, 9, 5, k);
      else bit(x + rnd() * 30 - 15, y + rnd() * 20, 14, 5, rnd() * 3);
    }
    // a crane
    bit(150, 190, 34, 13, -0.4); bit(182, 164, 24, 6, -0.9); bit(120, 204, 28, 6, 0.3); bit(196, 140, 8, 7, 0);
  });
}
