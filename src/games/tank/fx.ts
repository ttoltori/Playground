/** Particles: small moulded-plastic chips, and soft round puffs for smoke, dust and muzzle flash. */
import * as THREE from 'three';
import { canvasTex } from './textures';

interface P {
  o: THREE.Object3D;
  vx: number; vy: number; vz: number;
  life: number; max: number; grav: number; grow: number;
}

export class Particles {
  private chips: P[] = [];
  private puffs: P[] = [];
  private geo = new THREE.TetrahedronGeometry(0.75);
  private mats = new Map<number, THREE.MeshStandardMaterial>();
  private ic = 0;
  private ip = 0;

  constructor(scene: THREE.Scene, size = 160) {
    const make = (o: THREE.Object3D): P => {
      o.visible = false;
      scene.add(o);
      return { o, vx: 0, vy: 0, vz: 0, life: 0, max: 1, grav: 0, grow: 0 };
    };
    for (let k = 0; k < size; k++) this.chips.push(make(new THREE.Mesh(this.geo, this.mat(0xffffff))));
    const soft = canvasTex('puff', 64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0.6)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
    });
    for (let k = 0; k < size >> 2; k++) this.puffs.push(make(new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, transparent: true, depthWrite: false }))));
  }

  private mat(color: number) {
    let m = this.mats.get(color);
    if (!m) {
      // a little self-light so sparks stay readable in the evening level
      m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, roughness: 0.35 });
      this.mats.set(color, m);
    }
    return m;
  }

  /** things that grow are puffs, everything else is a chip */
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, life: number, size: number, grav = 20, grow = 0) {
    const puff = grow > 0 || grav === 0;
    const p = puff ? this.puffs[this.ip++ % this.puffs.length] : this.chips[this.ic++ % this.chips.length];
    if (puff) {
      (p.o as THREE.Sprite).material.color.setHex(color);
      p.o.scale.setScalar(size * 2);
    } else {
      (p.o as THREE.Mesh).material = this.mat(color);
      p.o.scale.setScalar(size);
      p.o.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    }
    p.o.position.set(x, y, z);
    p.o.visible = true;
    p.vx = vx; p.vy = vy; p.vz = vz; p.life = p.max = life; p.grav = grav; p.grow = grow;
  }

  burst(x: number, y: number, z: number, n: number, color: number, speed: number, size = 0.15, life = 0.9) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.spawn(x, y, z, Math.cos(a) * s, 2 + Math.random() * speed, Math.sin(a) * s, color, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8));
    }
  }

  update(dt: number) {
    for (const list of [this.chips, this.puffs]) {
      for (const p of list) {
        if (!p.o.visible) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.o.visible = false;
          continue;
        }
        p.vy -= p.grav * dt;
        p.o.position.x += p.vx * dt;
        p.o.position.y += p.vy * dt;
        p.o.position.z += p.vz * dt;
        if (p.o.position.y < 0.03) {
          p.o.position.y = 0.03;
          p.vy = -p.vy * 0.3;
          p.vx *= 0.6;
          p.vz *= 0.6;
        }
        if (list === this.puffs) (p.o as THREE.Sprite).material.opacity = Math.min(0.75, (p.life / p.max) * 1.2);
        else p.o.rotation.x += dt * 5;
        if (p.grow) p.o.scale.multiplyScalar(1 + p.grow * dt);
      }
    }
  }
}
