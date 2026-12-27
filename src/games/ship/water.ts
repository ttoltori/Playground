/**
 * The water surface. One mesh, one draw call, no extra render passes: the reflection of the tub wall and
 * the tiled room is computed analytically in the shader, wakes are painted into a small canvas texture,
 * and ship ripples / impact rings are uniforms. Purely visual: wave heights still come from `Water.h`.
 */
import * as THREE from 'three';
import type { LevelCfg } from './level';
import { foamNoise, waterNormals } from './tex';

export interface WaterShip { x: number; z: number; h: number; vx: number; vz: number; hl: number; hb: number; alive: boolean; sinkT: number; dive: number }

const NSHIP = 8;
const NRIP = 10;

const vert = /* glsl */ `
varying vec3 vPos; varying vec3 vNor;
#include <fog_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPos = wp.xyz; vNor = normal;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const frag = /* glsl */ `
varying vec3 vPos; varying vec3 vNor;
uniform float time, choppy;
uniform vec2 basin, hall;
uniform vec3 sunDir, sunCol, tint, deep, tubCol, tileCol, upperCol, ceilCol, lampCol;
uniform sampler2D tNormal, tWake, tFoam;
uniform vec4 ships[${NSHIP}];
uniform vec2 shipSize[${NSHIP}];
uniform vec4 rips[${NRIP}];
uniform vec4 drain;
#include <fog_pars_fragment>

vec3 room(vec3 p, vec3 r) {
  // 1) the red tub wall
  vec2 o = p.xz / basin, d = r.xz / basin;
  float A = dot(d, d) + 1e-6, B = dot(o, d), C = dot(o, o) - 1.0;
  float t = (-B + sqrt(max(B * B - A * C, 0.0))) / A;
  float y = p.y + r.y * t;
  vec2 q = p.xz + r.xz * t;
  float rib = 0.9 + 0.1 * sin(atan(q.y / basin.y, q.x / basin.x) * 90.0);
  vec3 wall = tubCol * (0.45 + 0.6 * smoothstep(0.0, 2.6, y)) * rib;
  wall += vec3(0.4) * smoothstep(2.0, 2.6, y) * (1.0 - smoothstep(2.6, 3.0, y));
  wall = mix(wall, tint, 0.22);
  float over = smoothstep(2.2, 3.4, y);
  if (over <= 0.0) return wall;
  // 2) the tiled hall behind it
  float tx = (hall.x * sign(r.x) - p.x) / (abs(r.x) < 1e-4 ? 1e-4 : r.x);
  float tz = (hall.y * sign(r.z) - p.z) / (abs(r.z) < 1e-4 ? 1e-4 : r.z);
  float th = min(tx, tz);
  vec3 h = p + r * th;
  float along = tx < tz ? h.z : h.x;
  if (h.y > 40.0) return mix(wall, ceilCol, over);
  vec3 c = mix(tileCol, upperCol, smoothstep(14.0, 26.0, h.y));
  vec2 g = abs(fract(vec2(along, h.y) / 2.2) - 0.5);
  float line = smoothstep(0.42, 0.5, max(g.x, g.y));
  c *= 1.0 - 0.3 * line * step(h.y, 20.0);
  c = mix(c, tint * 1.3, 0.3 * smoothstep(17.0, 20.0, h.y) * (1.0 - smoothstep(20.0, 23.0, h.y)));
  // mirrors / windows: bright panels
  float win = (1.0 - smoothstep(0.2, 0.36, abs(fract(along / 16.0) - 0.5))) * smoothstep(6.0, 10.0, h.y) * (1.0 - smoothstep(15.0, 19.0, h.y));
  c = mix(c, upperCol * 1.25, win * 0.6);
  return mix(wall, c, over);
}

void main() {
  vec2 p = vPos.xz;
  vec3 V = normalize(cameraPosition - vPos);
  float dist = length(cameraPosition - vPos);
  vec2 n1 = texture2D(tNormal, p / 11.0 + vec2(time * 0.018, time * 0.011)).xy * 2.0 - 1.0;
  vec2 n2 = texture2D(tNormal, p.yx / 4.3 + vec2(-time * 0.031, time * 0.022)).xy * 2.0 - 1.0;
  float calm = 1.0 / (1.0 + dist * 0.012);
  vec2 slope = (n1 * 0.075 + n2 * 0.045) * choppy * calm;
  float foam = 0.0;
  float shade = 0.0;

  for (int i = 0; i < ${NSHIP}; i++) {
    vec4 s = ships[i];
    vec2 sz = shipSize[i];
    if (sz.x <= 0.0) continue;
    vec2 d = p - s.xy;
    if (dot(d, d) > 400.0) continue;
    vec2 f = vec2(sin(s.z), cos(s.z)), rt = vec2(-f.y, f.x);
    float al = dot(d, f), lat = dot(d, rt);
    float e = length(vec2(lat / (sz.y * 1.15), al / (sz.x * 1.04)));
    shade = max(shade, 1.0 - smoothstep(0.75, 1.55, e));
    // small ripples lapping round the hull
    float ring = exp(-max(e - 1.0, 0.0) * 2.2) * step(0.9, e);
    vec2 out2 = normalize(f * al / (sz.x * sz.x) + rt * lat / (sz.y * sz.y) + 1e-5);
    slope += out2 * sin(e * 13.0 - time * 7.0) * ring * (0.07 + 0.03 * s.w);
    float collar = smoothstep(0.93, 1.05, e) * (1.0 - smoothstep(1.08, 1.45, e));
    foam = max(foam, collar * clamp(s.w * 0.16, 0.0, 0.55) * (0.4 + 0.6 * smoothstep(-sz.x, sz.x, al)));
    // Kelvin wake arms
    float back = sz.x * 0.9 - al;
    if (back > 0.0 && s.w > 0.3) {
      float arm = sz.y + back * 0.34;
      float q = abs(lat) - arm;
      float env = exp(-q * q * 1.3) * exp(-back * 0.11) * min(s.w / 3.0, 1.0);
      slope += rt * sign(lat) * sin(q * 4.5 - time * 3.0) * env * 0.42;
      float inner = exp(-lat * lat / (arm * arm * 0.5 + 0.1)) * exp(-back * 0.14);
      slope += f * sin(back * 3.4) * inner * 0.09 * min(s.w / 3.0, 1.0);
      foam = max(foam, smoothstep(0.55, 1.0, env) * 0.35);
    }
  }
  for (int i = 0; i < ${NRIP}; i++) {
    vec4 r = rips[i];
    float age = time - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 2.6) continue;
    vec2 d = p - r.xy;
    float len = length(d) + 1e-4;
    float q = len - (0.5 + age * (1.8 + r.w * 4.5));
    float env = exp(-q * q * 0.55) * exp(-age * (2.4 - r.w)) * r.w * r.w * 1.3;
    slope += d / len * sin(q * 4.0) * env * 0.26;
    foam = max(foam, smoothstep(0.75, 1.0, cos(q * 4.0)) * env * 0.35);
    foam = max(foam, exp(-len * len / (1.0 + r.w * 5.0)) * exp(-age * 1.8) * r.w * 0.7);
  }
  float swirl = 0.0;
  if (drain.w > 0.001) {
    vec2 d = p - drain.xy;
    float len = length(d) + 1e-4, k = max(1.0 - len / drain.z, 0.0) * drain.w;
    float a = atan(d.y, d.x) * 3.0 + len * 0.9 + time * 5.0;
    slope += vec2(-d.y, d.x) / len * sin(a) * k * 0.55 + d / len * k * 0.7 * smoothstep(0.0, 2.5, len);
    swirl = k;
    foam = max(foam, smoothstep(0.65, 1.0, sin(a)) * k * 0.6);
  }
  vec3 base = normalize(vNor);
  vec3 N = normalize(vec3(base.x - slope.x, base.y, base.z - slope.y));
  float ndv = max(dot(N, V), 0.0);
  float F = 0.025 + 0.975 * pow(1.0 - ndv, 4.0);
  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.015);
  R = normalize(R);
  vec3 refl = room(vPos, R);
  float e2 = length(p / basin);
  // body colour: deeper towards the middle, shadowed by hulls and the tub wall
  vec3 body = mix(deep, tint, 0.35 + 0.65 * smoothstep(0.2, 1.0, e2));
  body *= (0.8 + 0.25 * max(dot(N, sunDir), 0.0)) * (1.0 - 0.45 * shade) * (1.0 - 0.6 * swirl);
  float kr = clamp(F * 0.75 + 0.025, 0.0, 0.72) * (1.0 - 0.35 * shade);
  vec3 col = mix(body, refl, kr);
  float alpha = clamp(mix(0.8, 0.98, F * 1.8) + 0.28 * shade + 0.3 * swirl, 0.0, 1.0);
  // glints: sun and the ceiling lamps
  float spec = pow(max(dot(R, sunDir), 0.0), 420.0) * 1.6;
  for (int i = 0; i < 3; i++) {
    vec3 lp = vec3(float(i - 1) * basin.x * 0.9, 34.0, -basin.y * 0.6 + float(i == 1) * basin.y * 1.4);
    float m = max(dot(R, normalize(lp - vPos)), 0.0);
    spec += pow(m, 900.0) * 2.0 + pow(m, 160.0) * 0.05;
  }
  col += sunCol * spec;
  alpha = min(1.0, alpha + spec);
  // foam: painted wake trails + the analytic bits above, broken up into bubbles
  vec2 wuv = p / (basin * 2.0) + 0.5;
  float trail = smoothstep(0.07, 0.9, texture2D(tWake, vec2(wuv.x, 1.0 - wuv.y)).r);
  float fn = texture2D(tFoam, p / 3.6 + vec2(time * 0.02, 0.0)).r;
  float fn2 = texture2D(tFoam, p / 7.3 - vec2(0.0, time * 0.015)).r;
  float f = clamp(max(trail, foam) * (0.35 + fn * 1.3 + fn2 * 0.5), 0.0, 1.0);
  vec3 foamCol = vec3(0.86, 0.92, 0.94) * (0.45 + 0.55 * upperCol.g);
  col = mix(col, foamCol, f * 0.9);
  alpha = max(alpha, f * 0.95);
  // meniscus where the water meets the tub
  float edge = smoothstep(0.975, 1.0, e2);
  col = mix(col, foamCol * 0.8, edge * 0.45);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class WaterFx {
  material: THREE.ShaderMaterial;
  private wake: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private wakeTex: THREE.CanvasTexture;
  private dot: HTMLCanvasElement;
  private acc = 0;
  private rip = 0;
  private time = 0;
  private rx: number;
  private rz: number;

  constructor(cfg: LevelCfg, mobile: boolean, hall: [number, number]) {
    const { rx, rz, dim } = cfg;
    this.rx = rx;
    this.rz = rz;
    this.wake = document.createElement('canvas');
    this.wake.width = mobile ? 256 : 512;
    this.wake.height = Math.round((this.wake.width * rz) / rx);
    this.g = this.wake.getContext('2d')!;
    this.g.fillStyle = '#000';
    this.g.fillRect(0, 0, this.wake.width, this.wake.height);
    this.wakeTex = new THREE.CanvasTexture(this.wake);
    this.wakeTex.generateMipmaps = false;
    this.wakeTex.minFilter = THREE.LinearFilter;
    this.dot = document.createElement('canvas');
    this.dot.width = this.dot.height = 32;
    const d = this.dot.getContext('2d')!;
    const gr = d.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.6)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    d.fillStyle = gr;
    d.fillRect(0, 0, 32, 32);

    const normals = waterNormals().normalMap;
    const col = (a: number, b: number) => new THREE.Color(dim ? b : a);
    this.material = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      fog: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        time: { value: 0 }, choppy: { value: 1 },
        basin: { value: new THREE.Vector2(rx + 0.2, rz + 0.2) }, hall: { value: new THREE.Vector2(...hall) },
        sunDir: { value: new THREE.Vector3(18, 40, -12).normalize() },
        sunCol: { value: col(0xfff0cc, 0xffb266) },
        tint: { value: col(0x2f8c9c, 0x1a5668) }, deep: { value: col(0x0b4a60, 0x07263a) },
        tubCol: { value: col(0xc23428, 0x70201c) },
        tileCol: { value: col(0xc2cfca, 0x66737c) }, upperCol: { value: col(0xd8d2c0, 0x8a7460) },
        ceilCol: { value: col(0xfff4da, 0x3a2c28) }, lampCol: { value: col(0xfff3c8, 0xffb066) },
        tNormal: { value: normals }, tWake: { value: this.wakeTex }, tFoam: { value: foamNoise() },
        ships: { value: Array.from({ length: NSHIP }, () => new THREE.Vector4()) },
        shipSize: { value: Array.from({ length: NSHIP }, () => new THREE.Vector2()) },
        rips: { value: Array.from({ length: NRIP }, () => new THREE.Vector4()) },
        drain: { value: new THREE.Vector4() },
      },
    });
  }

  /** an impact / drip / splash: a travelling ring plus a foam burst */
  ripple(x: number, z: number, strength: number) {
    const v = (this.material.uniforms.rips.value as THREE.Vector4[])[this.rip++ % NRIP];
    v.set(x, z, this.time, Math.min(1, strength));
    if (strength > 0.55) this.stamp(x, z, 1 + strength * 1.4, 0.75);
  }

  private stamp(x: number, z: number, radius: number, alpha: number) {
    const k = this.wake.width / (this.rx * 2);
    const r = radius * k;
    this.g.globalAlpha = Math.max(0, Math.min(1, alpha));
    this.g.drawImage(this.dot, (x + this.rx) * k - r, (z + this.rz) * k - r, r * 2, r * 2);
    this.g.globalAlpha = 1;
  }

  update(t: number, dt: number, choppy: number, ships: WaterShip[], drain: { x: number; z: number; rad: number } | null, ds: number) {
    this.time = t;
    const u = this.material.uniforms;
    u.time.value = t;
    u.choppy.value = choppy;
    const sv = u.ships.value as THREE.Vector4[];
    const ss = u.shipSize.value as THREE.Vector2[];
    for (let i = 0; i < NSHIP; i++) {
      const s = ships[i];
      if (!s || s.sinkT >= 0.6 || s.dive > 0.5) {
        ss[i].set(0, 0);
        continue;
      }
      sv[i].set(s.x, s.z, s.h, Math.hypot(s.vx, s.vz));
      ss[i].set(s.hl, s.hb);
    }
    if (drain) (u.drain.value as THREE.Vector4).set(drain.x, drain.z, drain.rad, ds);

    this.acc += dt;
    if (this.acc < 0.05) return;
    const step = Math.min(this.acc, 0.2);
    this.acc = 0;
    this.g.fillStyle = `rgba(0,0,0,${Math.min(0.2, step * 0.75)})`;
    this.g.fillRect(0, 0, this.wake.width, this.wake.height);
    for (const s of ships) {
      if (s.sinkT >= 1 || s.dive > 0.7) continue;
      const sp = Math.hypot(s.vx, s.vz);
      const fx = Math.sin(s.h), fz = Math.cos(s.h);
      if (!s.alive) {
        this.stamp(s.x + (Math.random() - 0.5) * s.hl, s.z + (Math.random() - 0.5) * s.hl, 0.9, 0.35);
        continue;
      }
      if (sp < 0.5) continue;
      const a = Math.min(0.6, (sp - 0.4) * 0.16);
      const j = (Math.random() - 0.5) * s.hb * 0.6;
      this.stamp(s.x - fx * s.hl * 0.98 - fz * j, s.z - fz * s.hl * 0.98 + fx * j, s.hb * 0.95, a);
      for (const side of [-1, 1]) {
        this.stamp(s.x + fx * s.hl * 0.62 + fz * side * s.hb * 0.75, s.z + fz * s.hl * 0.62 - fx * side * s.hb * 0.75, s.hb * 0.45, a * 0.6);
      }
    }
    this.wakeTex.needsUpdate = true;
  }

  dispose() {
    this.wakeTex.dispose();
    this.material.dispose();
  }
}
