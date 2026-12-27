import * as THREE from 'three';

interface P {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  rx: number; size: number;
  life: number; max: number; grav: number; grow: number;
  puff: THREE.Sprite | null;
}

const PALE = 0xf4f4f4; // gas / steam

/** Soil clods (one instanced draw call) and soft gas/dust puffs. */
export class Debris {
  private pool: P[] = [];
  private clods: THREE.InstancedMesh;
  private puffs: THREE.Sprite[] = [];
  private i = 0;
  private j = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private col = new THREE.Color();

  constructor(scene: THREE.Scene, size = 160) {
    this.clods = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.6, 0), new THREE.MeshStandardMaterial({ roughness: 1 }), size);
    this.clods.frustumCulled = false;
    this.m.makeScale(0, 0, 0);
    for (let k = 0; k < size; k++) {
      this.clods.setMatrixAt(k, this.m);
      this.clods.setColorAt(k, this.col.set(0x7a5230));
      this.pool.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, size: 0, life: 0, max: 1, grav: 0, grow: 0, puff: null });
    }
    scene.add(this.clods);
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.35)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(c);
    for (let k = 0; k < 40; k++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
      sp.visible = false;
      scene.add(sp);
      this.puffs.push(sp);
    }
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, life: number, size: number, grav = 20, grow = 0) {
    const k = this.i++ % this.pool.length;
    const p = this.pool[k];
    p.puff = null;
    if (color === PALE) {
      p.puff = this.puffs[this.j++ % this.puffs.length];
      p.puff.visible = true;
      this.clods.setMatrixAt(k, this.m.makeScale(0, 0, 0));
    } else {
      this.clods.setColorAt(k, this.col.set(color).multiplyScalar(0.7 + Math.random() * 0.6));
      this.clods.instanceColor!.needsUpdate = true;
    }
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.rx = Math.random() * 6; p.size = size * (0.55 + Math.random() * 0.8);
    p.life = life; p.max = life; p.grav = grav; p.grow = grow;
  }

  update(dt: number) {
    for (let k = 0; k < this.pool.length; k++) {
      const p = this.pool[k];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        if (p.puff) p.puff.visible = false;
        else this.clods.setMatrixAt(k, this.m.makeScale(0, 0, 0));
        continue;
      }
      p.vy -= p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.03) {
        p.y = 0.03;
        p.vy = -p.vy * 0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      p.rx += dt * 5;
      if (p.grow) p.size *= 1 + p.grow * dt;
      if (p.puff) {
        p.puff.position.set(p.x, p.y, p.z);
        p.puff.scale.setScalar(p.size * 3);
        (p.puff.material as THREE.SpriteMaterial).opacity = Math.min(1, (p.life / p.max) * 1.4) * 0.7;
      } else {
        this.q.setFromEuler(this.e.set(p.rx, p.rx * 0.7, 0));
        this.clods.setMatrixAt(k, this.m.compose(this.v.set(p.x, p.y, p.z), this.q, this.s.setScalar(p.size)));
      }
    }
    this.clods.instanceMatrix.needsUpdate = true;
  }
}
