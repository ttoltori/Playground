import * as THREE from 'three';

interface P {
  obj: THREE.Mesh | THREE.Sprite;
  vx: number; vy: number; vz: number;
  life: number; max: number; grav: number; grow: number;
}

/**
 * Site particles with the same calls as the forklift ones: falling dirt is lumpy lit stones, slow
 * "floating" spawns (no gravity) are soft dust puffs, bright spawns are glowing sparks.
 */
export class Particles {
  private chunks: P[] = [];
  private puffs: P[] = [];
  private geo = new THREE.IcosahedronGeometry(0.62, 0);
  private solid = new Map<number, THREE.MeshStandardMaterial>();
  private glow = new Map<number, THREE.MeshBasicMaterial>();
  private dust: THREE.CanvasTexture;
  private i = 0;
  private j = 0;

  constructor(private scene: THREE.Scene, size = 160) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    for (let k = 0; k < 14; k++) {
      const x = 32 + Math.cos(k * 2.4) * (k % 5) * 3.5, y = 32 + Math.sin(k * 2.4) * (k % 5) * 3.5;
      const gr = g.createRadialGradient(x, y, 0, x, y, 16);
      gr.addColorStop(0, 'rgba(255,255,255,0.28)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
    }
    this.dust = new THREE.CanvasTexture(c);
    this.dust.colorSpace = THREE.SRGBColorSpace;
    for (let k = 0; k < size; k++) {
      const m = new THREE.Mesh(this.geo, this.solidMat(0x7b6249));
      m.visible = false;
      scene.add(m);
      this.chunks.push({ obj: m, vx: 0, vy: 0, vz: 0, life: 0, max: 1, grav: 0, grow: 0 });
    }
    for (let k = 0; k < 48; k++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.dust, transparent: true, depthWrite: false }));
      s.visible = false;
      scene.add(s);
      this.puffs.push({ obj: s, vx: 0, vy: 0, vz: 0, life: 0, max: 1, grav: 0, grow: 0 });
    }
  }

  private solidMat(color: number) {
    let m = this.solid.get(color);
    if (!m) this.solid.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true })));
    return m;
  }

  private glowMat(color: number) {
    let m = this.glow.get(color);
    if (!m) this.glow.set(color, (m = new THREE.MeshBasicMaterial({ color })));
    return m;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, life: number, size: number, grav = 20, grow = 0) {
    let p: P;
    if (grav <= 0) {
      p = this.puffs[this.j++ % this.puffs.length];
      (p.obj as THREE.Sprite).material.color.setHex(color);
      p.obj.scale.setScalar(size * 2.6);
    } else {
      p = this.chunks[this.i++ % this.chunks.length];
      // gold / orange bursts are sparks, earth tones are stones
      const spark = color === 0xffcc33 || color === 0xffc94a || color === 0xff7a1a;
      (p.obj as THREE.Mesh).material = spark ? this.glowMat(color) : this.solidMat(color);
      p.obj.scale.set(size, size * (0.6 + Math.random() * 0.5), size);
      p.obj.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    }
    p.obj.position.set(x, y, z);
    p.obj.visible = true;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = p.max = life;
    p.grav = grav; p.grow = grow;
  }

  burst(x: number, y: number, z: number, n: number, color: number, speed: number, size = 0.15, life = 0.9) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.spawn(x, y, z, Math.cos(a) * s, 2 + Math.random() * speed, Math.sin(a) * s, color, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8));
    }
  }

  private step(list: P[], dt: number, puff: boolean) {
    for (const p of list) {
      const o = p.obj;
      if (!o.visible) continue;
      p.life -= dt;
      if (p.life <= 0) {
        o.visible = false;
        continue;
      }
      p.vy -= p.grav * dt;
      o.position.x += p.vx * dt;
      o.position.y += p.vy * dt;
      o.position.z += p.vz * dt;
      if (o.position.y < 0.03) {
        o.position.y = 0.03;
        p.vy = -p.vy * 0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      if (p.grow) o.scale.multiplyScalar(1 + p.grow * dt);
      if (puff) (o as THREE.Sprite).material.opacity = Math.min(1, (p.life / p.max) * 1.4);
      else o.rotation.x += dt * 5;
    }
  }

  update(dt: number) {
    this.step(this.chunks, dt, false);
    this.step(this.puffs, dt, true);
  }

  dispose() {
    for (const p of this.puffs) {
      (p.obj as THREE.Sprite).material.dispose();
      this.scene.remove(p.obj);
    }
    for (const p of this.chunks) this.scene.remove(p.obj);
    for (const m of this.solid.values()) m.dispose();
    for (const m of this.glow.values()) m.dispose();
    this.dust.dispose();
    this.geo.dispose();
  }
}
