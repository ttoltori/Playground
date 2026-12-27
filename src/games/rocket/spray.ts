/**
 * Water droplets, mist and dust: one instanced draw call of soft camera-facing quads that stretch
 * along their velocity. Same spawn/burst/update surface as the old cube particles.
 */
import * as THREE from 'three';

export class Spray {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private pos: THREE.InstancedBufferAttribute;
  private vel: THREE.InstancedBufferAttribute;
  private col: THREE.InstancedBufferAttribute;
  private dat: THREE.InstancedBufferAttribute; // radius, alpha, softness
  private life: Float32Array;
  private max: Float32Array;
  private grav: Float32Array;
  private grow: Float32Array;
  private base: Float32Array;
  private i = 0;
  private c = new THREE.Color();

  constructor(scene: THREE.Scene, private size = 300) {
    const q = new THREE.PlaneGeometry(2, 2);
    this.geo.index = q.index;
    this.geo.setAttribute('position', q.attributes.position!);
    const attr = (name: string, n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(size * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      return a;
    };
    this.pos = attr('aPos', 3);
    this.vel = attr('aVel', 3);
    this.col = attr('aCol', 3);
    this.dat = attr('aDat', 3);
    this.geo.instanceCount = size;
    this.life = new Float32Array(size);
    this.max = new Float32Array(size);
    this.grav = new Float32Array(size);
    this.grow = new Float32Array(size);
    this.base = new Float32Array(size);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec3 aPos, aVel, aCol, aDat; varying vec2 q; varying vec3 c; varying float al, soft;
        void main(){
          vec4 mv = viewMatrix * vec4(aPos, 1.0);
          vec3 v = mat3(viewMatrix) * aVel;
          float sp = length(v.xy);
          vec2 dir = sp > 1e-4 ? v.xy / sp : vec2(0.0, 1.0);
          float stretch = 1.0 + (1.0 - aDat.z) * min(sp * 0.16, 2.2);
          vec2 o = dir * position.y * stretch + vec2(dir.y, -dir.x) * position.x;
          mv.xy += o * aDat.x;
          q = position.xy; c = aCol; al = aDat.y; soft = aDat.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec2 q; varying vec3 c; varying float al, soft;
        void main(){
          float r = length(q);
          if (r > 1.0) discard;
          float drop = smoothstep(1.0, 0.55, r) * (0.65 + 0.35 * r);
          float puff = (1.0 - r) * (1.0 - r);
          float a = mix(drop, puff, soft) * al;
          float glint = (1.0 - soft) * smoothstep(0.45, 0.0, length(q - vec2(-0.25, 0.3)));
          gl_FragColor = vec4(c + glint * 0.9, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    scene.add(this.mesh);
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, life: number, size: number, grav = 20, grow = 0) {
    const i = this.i++ % this.size;
    const dust = color === 0xb59a6a;
    const soft = dust || grav === 0 ? 1 : 0;
    this.c.set(color);
    this.pos.setXYZ(i, x, y, z);
    this.vel.setXYZ(i, vx, vy, vz);
    this.col.setXYZ(i, this.c.r, this.c.g, this.c.b);
    this.base[i] = dust ? 0.85 : soft ? 0.55 : 0.9;
    this.dat.setXYZ(i, size * (dust ? 2.8 : soft ? 1.3 : 0.48), this.base[i]!, soft);
    this.life[i] = this.max[i] = life;
    this.grav[i] = dust ? 3 : grav;
    this.grow[i] = dust ? 1.8 : grow;
  }

  burst(x: number, y: number, z: number, n: number, color: number, speed: number, size = 0.15, life = 0.9) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.spawn(x, y, z, Math.cos(a) * s, 2 + Math.random() * speed, Math.sin(a) * s, color, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8));
    }
  }

  update(dt: number) {
    const p = this.pos.array as Float32Array;
    const v = this.vel.array as Float32Array;
    const d = this.dat.array as Float32Array;
    for (let i = 0; i < this.size; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i]! -= dt;
      const j = i * 3;
      if (this.life[i]! <= 0) {
        d[j] = 0;
        continue;
      }
      v[j + 1]! -= this.grav[i]! * dt;
      p[j]! += v[j]! * dt;
      p[j + 1]! += v[j + 1]! * dt;
      p[j + 2]! += v[j + 2]! * dt;
      if (p[j + 1]! < 0.03) {
        p[j + 1] = 0.03;
        v[j + 1] = -v[j + 1]! * 0.2;
        v[j]! *= 0.6;
        v[j + 2]! *= 0.6;
      }
      if (this.grow[i]) d[j]! *= 1 + this.grow[i]! * dt;
      d[j + 1] = this.base[i]! * Math.min(1, (this.life[i]! / this.max[i]!) * 2);
    }
    this.pos.needsUpdate = this.vel.needsUpdate = this.col.needsUpdate = this.dat.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
