/** Canvas textures and shared materials of the rocket game (everything procedural). */
import * as THREE from 'three';
import { decalTexture, fbm, makeSurface, pbr } from '../../platform/gfx';
import { mulberry } from './levels';

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number]) {
  const t = decalTexture(w, h, draw);
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

export function labelSprite(text: string, color = '#fff', size = 3) {
  const t = canvasTex(256, 128, (g) => {
    g.font = 'bold 76px "Black Han Sans", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 12;
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.strokeText(text, 128, 64);
    g.fillStyle = color;
    g.fillText(text, 128, 64);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  s.scale.set(size, size / 2, 1);
  return s;
}

/** knock random specks of alpha out of a canvas: makes paint look like powdered lime on sand */
function speckle(g: CanvasRenderingContext2D, w: number, h: number, count: number, size: number, alpha: number, seed: number) {
  const r = mulberry(seed);
  g.save();
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < count; i++) {
    g.globalAlpha = alpha * (0.3 + r() * 0.7);
    const s = size * (0.4 + r());
    g.fillRect(r() * w, r() * h, s, s);
  }
  g.restore();
}

/** the six scoring rings, painted with field chalk (radius fractions match RINGS in physics.ts) */
export function bullseyeTexture(size: number) {
  return canvasTex(size, size, (g) => {
    const c = size / 2;
    const rings: [number, string][] = [[1, '#e9e6dc'], [0.667, '#2476c8'], [0.417, '#d23a32'], [0.25, '#eeeae0'], [0.133, '#d23a32'], [0.067, '#f7c600']];
    for (const [f, col] of rings) {
      g.fillStyle = col;
      g.beginPath();
      g.arc(c, c, c * f - 2, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.95)';
      g.lineWidth = Math.max(2, size / 220);
      g.stroke();
    }
    // uneven brushing
    const r = mulberry(41);
    for (let i = 0; i < 520; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * c * 0.99;
      g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(120,95,60,0.09)';
      g.beginPath();
      g.ellipse(c + Math.cos(a) * d, c + Math.sin(a) * d, 4 + r() * size * 0.03, 2 + r() * size * 0.012, a + 1.57, 0, Math.PI * 2);
      g.fill();
    }
    speckle(g, size, size, size * 16, size / 340, 0.75, 7);
  });
}

/** grainy white line of lime powder (tiles along U) */
export function chalkTexture() {
  return canvasTex(256, 32, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.3, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.95)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 1500, 2, 0.95, 11);
  });
}

/** flat ground marking material */
export function markMat(map: THREE.Texture, opacity = 1) {
  return new THREE.MeshStandardMaterial({ map, transparent: true, opacity, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

/** school / apartment facade: colour + roughness (glass shines, plaster does not) */
export function facadeMats(kind: 'school' | 'apt' | 'house') {
  const school = kind === 'school';
  const W = school ? 1024 : 256;
  const H = 512;
  const cols = school ? 12 : kind === 'apt' ? 5 : 3;
  const rows = school ? 4 : kind === 'apt' ? 12 : 3;
  const rough = document.createElement('canvas');
  rough.width = W;
  rough.height = H;
  const rg = rough.getContext('2d')!;
  rg.fillStyle = 'rgb(255,225,0)';
  rg.fillRect(0, 0, W, H);
  const r = mulberry(kind.length * 97);
  const map = canvasTex(W, H, (g) => {
    g.fillStyle = school ? '#e9dfc4' : kind === 'apt' ? '#dcdcd6' : '#b9664a';
    g.fillRect(0, 0, W, H);
    if (kind === 'house') {
      g.strokeStyle = 'rgba(235,220,205,0.55)';
      for (let y = 0; y < H; y += 14) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(W, y);
        g.stroke();
        for (let x = (y / 14) % 2 ? 0 : 16; x < W; x += 32) {
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x, y + 14);
          g.stroke();
        }
      }
    }
    // dirt streaks
    for (let i = 0; i < 160; i++) {
      g.fillStyle = `rgba(90,75,55,${0.02 + r() * 0.05})`;
      g.fillRect(r() * W, r() * H, 1 + r() * 5, 20 + r() * 90);
    }
    const cw = W / cols;
    const rh = H / rows;
    for (let y = 0; y < rows; y++) {
      if (school) {
        g.fillStyle = '#c9b48a';
        g.fillRect(0, (y + 1) * rh - rh * 0.14, W, rh * 0.14);
      }
      for (let x = 0; x < cols; x++) {
        const wx = x * cw + cw * 0.1;
        const wy = y * rh + rh * (school ? 0.16 : 0.2);
        const ww = cw * 0.8;
        const wh = rh * (school ? 0.56 : 0.6);
        g.fillStyle = '#f4f2ea';
        g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        const sky = g.createLinearGradient(wx, wy, wx + ww * 0.4, wy + wh);
        sky.addColorStop(0, '#9fc0da');
        sky.addColorStop(0.45, '#4f728f');
        sky.addColorStop(1, '#24384c');
        g.fillStyle = sky;
        g.fillRect(wx, wy, ww, wh);
        if (r() < 0.35) {
          g.fillStyle = 'rgba(240,225,190,0.65)';
          g.fillRect(wx + (r() < 0.5 ? 0 : ww * 0.6), wy, ww * 0.4, wh * (0.4 + r() * 0.6));
        }
        g.strokeStyle = '#e8e6de';
        g.lineWidth = school ? 4 : 2;
        const panes = school ? 4 : 2;
        for (let p = 1; p < panes; p++) {
          g.beginPath();
          g.moveTo(wx + (ww * p) / panes, wy);
          g.lineTo(wx + (ww * p) / panes, wy + wh);
          g.stroke();
        }
        g.beginPath();
        g.moveTo(wx, wy + wh * 0.3);
        g.lineTo(wx + ww, wy + wh * 0.3);
        g.stroke();
        g.fillStyle = 'rgba(60,50,35,0.35)';
        g.fillRect(wx - 5, wy + wh + 3, ww + 10, 4);
        rg.fillStyle = 'rgb(255,45,0)';
        rg.fillRect(wx, wy, ww, wh);
      }
    }
    if (kind === 'apt') {
      g.fillStyle = 'rgba(80,120,160,0.55)';
      g.fillRect(cw * 2 - 5, 0, 10, H);
      g.fillRect(0, 0, W, 16);
    }
  });
  const rt = new THREE.CanvasTexture(rough);
  return new THREE.MeshStandardMaterial({ map, roughnessMap: rt, roughness: 1, metalness: 0, envMapIntensity: school ? 1.2 : 0.8 });
}

/** a tuft of small leaves with holes between them */
export function leafTexture() {
  return canvasTex(256, 256, (g) => {
    const r = mulberry(5);
    for (let i = 0; i < 260; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 112;
      const x = 128 + Math.cos(a) * d;
      const y = 128 + Math.sin(a) * d;
      const l = 30 + r() * 30;
      g.fillStyle = `hsl(${82 + r() * 34}, ${38 + r() * 24}%, ${l}%)`;
      g.save();
      g.translate(x, y);
      g.rotate(r() * Math.PI * 2);
      g.beginPath();
      g.ellipse(0, 0, 13 + r() * 5, 6 + r() * 3, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = `hsla(90,30%,${l + 16}%,0.8)`;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-12, 0);
      g.lineTo(12, 0);
      g.stroke();
      g.restore();
    }
  });
}

export function bladeTexture() {
  return canvasTex(128, 128, (g) => {
    const r = mulberry(9);
    for (let i = 0; i < 46; i++) {
      const x = 14 + r() * 100;
      const h = 40 + r() * 84;
      const lean = (r() - 0.5) * 36;
      g.fillStyle = `hsl(${72 + r() * 30}, ${40 + r() * 20}%, ${32 + r() * 24}%)`;
      g.beginPath();
      g.moveTo(x - 4, 128);
      g.quadraticCurveTo(x + lean * 0.2, 128 - h * 0.6, x + lean, 128 - h);
      g.quadraticCurveTo(x + lean * 0.4 + 2, 128 - h * 0.6, x + 4, 128);
      g.fill();
    }
  });
}

export function meshFenceTexture() {
  return canvasTex(128, 128, (g) => {
    g.strokeStyle = '#8fa79a';
    g.lineWidth = 5;
    for (let i = -128; i <= 256; i += 32) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + 128, 128);
      g.moveTo(i, 128);
      g.lineTo(i + 128, 0);
      g.stroke();
    }
  });
}

export function netTexture() {
  return canvasTex(128, 128, (g) => {
    g.strokeStyle = 'rgba(245,245,245,0.9)';
    g.lineWidth = 4;
    for (let i = 0; i <= 128; i += 32) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 128);
      g.moveTo(0, i);
      g.lineTo(128, i);
      g.stroke();
    }
  });
}

export function taegukTexture() {
  return canvasTex(300, 200, (g) => {
    g.fillStyle = '#f7f7f4';
    g.fillRect(0, 0, 300, 200);
    g.save();
    g.translate(150, 100);
    g.rotate(Math.atan2(2, 3));
    const half = (c: string, a0: number, a1: number) => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(0, 0, 50, a0, a1);
      g.fill();
    };
    half('#cd2e3a', Math.PI, Math.PI * 2);
    half('#0047a0', 0, Math.PI);
    g.fillStyle = '#cd2e3a';
    g.beginPath();
    g.arc(-25, 0, 25, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#0047a0';
    g.beginPath();
    g.arc(25, 0, 25, 0, Math.PI * 2);
    g.fill();
    g.restore();
    const gua = (x: number, y: number, a: number, broken: boolean[]) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = '#111';
      broken.forEach((b, i) => {
        const yy = -15 + i * 12;
        if (b) {
          g.fillRect(-24, yy, 22, 8);
          g.fillRect(2, yy, 22, 8);
        } else g.fillRect(-24, yy, 48, 8);
      });
      g.restore();
    };
    const d = Math.atan2(2, 3);
    gua(62, 42, d - Math.PI / 2, [false, false, false]);
    gua(238, 42, -d + Math.PI / 2, [true, false, true]);
    gua(62, 158, -d + Math.PI / 2, [false, true, false]);
    gua(238, 158, d - Math.PI / 2, [true, true, true]);
  });
}

export function bannerTexture(text: string, bg = '#1c5fb0') {
  return canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffffffaa';
    g.lineWidth = 6;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#fff';
    g.font = 'bold 70px "Black Han Sans", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4, w - 60);
  });
}

/** shared vertex-coloured materials used with Baker */
export function bakedMats() {
  const std = (roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness });
  const cloth = pbr('fabric', 0xffffff, { repeat: 4, bump: 0.6 });
  cloth.vertexColors = true;
  const paint = pbr('paint', 0xffffff, { repeat: 0.8 });
  paint.vertexColors = true;
  const concrete = pbr('concrete', 0xffffff, { repeat: 0.35, metalness: 0 });
  concrete.metalnessMap = null;
  concrete.vertexColors = true;
  const wood = pbr('wood', 0xffffff, { repeat: 1, metalness: 0 });
  wood.metalnessMap = null;
  wood.vertexColors = true;
  const metal = pbr('metal', 0xffffff, { repeat: 1, roughness: 0.9 });
  metal.vertexColors = true;
  return { matte: std(0.85), gloss: std(0.28), chrome: std(0.14, 1), cloth, paint, concrete, wood, metal };
}
export type BakedMats = ReturnType<typeof bakedMats>;

/** tileable ripple normal map for the river */
export function rippleMaps() {
  return makeSurface(256, (u, v) => {
    const h = fbm(u, v, 8, 4, 61) * 0.7 + fbm(u, v, 24, 2, 17) * 0.3;
    return { r: 255, g: 255, b: 255, h, rough: 0.1 };
  }, 5);
}
