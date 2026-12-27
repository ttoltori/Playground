/** The hero: a 1.5 L PET bottle water rocket (neck = nozzle at the bottom, taped fins, ogive nose). */
import * as THREE from 'three';
import { mat, pbr } from '../../platform/gfx';
import { canvasTex } from './textures';
import { mulberry } from './levels';

/** visual scale of the rocket (the real one is a 30 cm bottle; a bigger model reads better on a phone) */
export const VS = 2.4;
const UP = new THREE.Vector3(0, 1, 0);

/** bottle outline, [radius, height] in unscaled metres */
const PROFILE: [number, number][] = (() => {
  const p: [number, number][] = [[0.0145, 0.0], [0.0145, 0.012], [0.0185, 0.014], [0.0185, 0.017], [0.015, 0.019], [0.016, 0.026], [0.022, 0.037], [0.033, 0.052], [0.042, 0.07], [0.0455, 0.085]];
  // moulded ribs around the lower and upper body
  for (let i = 0; i < 4; i++) {
    const y = 0.095 + i * 0.016;
    p.push([0.0455, y], [0.0428, y + 0.005], [0.0455, y + 0.01]);
  }
  p.push([0.0455, 0.162], [0.043, 0.178], [0.043, 0.205], [0.0455, 0.22]);
  p.push([0.0455, 0.296], [0.0428, 0.301], [0.0455, 0.306], [0.0455, 0.318], [0.042, 0.33], [0.03, 0.338]);
  return p;
})();
function radiusAt(y: number) {
  for (let i = 1; i < PROFILE.length; i++) {
    const [r1, y1] = PROFILE[i]!;
    const [r0, y0] = PROFILE[i - 1]!;
    if (y <= y1) return y1 === y0 ? r1 : r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return PROFILE[PROFILE.length - 1]![0];
}
const lathe = (shrink: number, seg: number) => new THREE.LatheGeometry(PROFILE.map(([r, y]) => new THREE.Vector2(r * shrink * VS, y * VS)), seg);

export class RocketModel {
  readonly root = new THREE.Group();
  readonly rig = new THREE.Group();
  private water: THREE.Mesh;
  private surface: THREE.Mesh;
  private level = { value: 1 };
  private tmp = new THREE.Vector3();
  fill = 0.3;

  constructor(color: number, mobile = false) {
    const seg = mobile ? 18 : 32;
    // clear PET: nearly invisible face-on, bright and dense toward the silhouette
    const pet = new THREE.MeshStandardMaterial({ color: 0xcfeaf5, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2.2 });
    pet.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);
         diffuseColor.a = clamp(diffuseColor.a + rim * 0.62 + dot(totalSpecular, vec3(0.5)), 0.0, 1.0);
         outgoingLight += rim * vec3(0.35, 0.45, 0.5);
         #include <opaque_fragment>`,
      );
    };
    const body = new THREE.Mesh(lathe(1, seg), pet);
    body.renderOrder = 2;

    const waterMat = new THREE.MeshStandardMaterial({ color: 0x2f9be8, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.68, emissive: 0x0b3a66, emissiveIntensity: 0.55, side: THREE.DoubleSide });
    waterMat.onBeforeCompile = (s) => {
      s.uniforms.uLevel = this.level;
      s.vertexShader = 'varying float vH;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vH = position.y;');
      s.fragmentShader = 'varying float vH;\nuniform float uLevel;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', 'if (vH > uLevel) discard;\n#include <clipping_planes_fragment>');
    };
    this.water = new THREE.Mesh(lathe(0.93, seg), waterMat);
    this.water.renderOrder = 1;
    this.surface = new THREE.Mesh(new THREE.CircleGeometry(1, seg), new THREE.MeshStandardMaterial({ color: 0x9fdcff, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.85, emissive: 0x2a6f9c, side: THREE.DoubleSide }));
    this.surface.rotation.x = -Math.PI / 2;
    this.surface.renderOrder = 1;
    this.rig.add(this.water, this.surface, body);

    const white = mat.plastic(0xeef1f4);
    const paint = mat.plastic(color, { repeat: 2 });
    const tape = pbr('fabric', 0xc4c9cf, { repeat: 6, bump: 0.4, roughness: 0.45, metalness: 0.45 });
    const yellowTape = pbr('plastic', 0xf2c418, { roughness: 1.3 });

    // nozzle: threaded neck collar
    for (let i = 0; i < 3; i++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.0155 * VS, 0.0016 * VS, 6, seg), white);
      t.rotation.x = Math.PI / 2;
      t.position.y = (0.002 + i * 0.0045) * VS;
      this.rig.add(t);
    }

    // ogive nose with a soft tip
    const nose: THREE.Vector2[] = [];
    const NY = 0.318;
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      nose.push(new THREE.Vector2(Math.max(0.0001, 0.047 * Math.sqrt(1 - t * t * 0.93) * (1 - t * 0.45)) * VS, (NY + t * 0.172) * VS));
    }
    const cone = new THREE.Mesh(new THREE.LatheGeometry(nose, seg), paint);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.0125 * VS, 14, 10), mat.rubber());
    tip.position.y = 0.491 * VS;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0485 * VS, 0.0478 * VS, 0.02 * VS, seg, 1, true), tape);
    band.position.y = 0.318 * VS;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.0342 * VS, 0.0385 * VS, 0.014 * VS, seg, 1, true), white);
    stripe.position.y = 0.4 * VS;
    this.rig.add(cone, tip, band, stripe);

    // peeled remnant of the drink label on the far side
    const label = canvasTex(512, 128, (g, w, h) => {
      const r = mulberry(23);
      g.beginPath();
      g.moveTo(14, 6);
      for (let x = 14; x <= w - 30; x += 40) g.lineTo(x, 3 + r() * 9);
      for (let y = 8; y <= h - 8; y += 14) g.lineTo(w - 8 - r() * 46, y);
      for (let x = w - 40; x >= 20; x -= 34) g.lineTo(x, h - 4 - r() * 14);
      for (let y = h - 12; y > 6; y -= 16) g.lineTo(4 + r() * 26, y);
      g.closePath();
      g.fillStyle = '#1f9a58';
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = '#eafaf0';
      g.fillRect(0, h * 0.62, w, 12);
      g.fillStyle = '#fff';
      g.font = 'bold 62px "Black Han Sans", sans-serif';
      g.textBaseline = 'middle';
      g.fillText('칠성 소다 1.5L', 60, h * 0.36);
      g.fillStyle = 'rgba(255,255,255,0.75)';
      for (let i = 0; i < 26; i++) g.fillRect(380 + i * 4, 84, i % 3 ? 2 : 3, 30);
      g.restore();
    });
    const lab = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0462 * VS, 0.0462 * VS, 0.052 * VS, seg, 1, true, Math.PI * 0.85, Math.PI * 1.05),
      new THREE.MeshStandardMaterial({ map: label, alphaTest: 0.5, roughness: 0.55, side: THREE.DoubleSide }),
    );
    lab.position.y = 0.266 * VS;
    this.rig.add(lab);

    // marker-pen water scale stuck on the side
    const scale = canvasTex(64, 512, (g, w, h) => {
      g.strokeStyle = '#10161c';
      g.fillStyle = '#10161c';
      g.lineWidth = 6;
      g.font = 'bold 22px sans-serif';
      for (let p = 10; p <= 80; p += 10) {
        const y = h - (p / 100) * h;
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(p % 20 ? 14 : 24, y);
        g.stroke();
        if (p % 20 === 0) g.fillText(String(p), 28, y + 8);
      }
    });
    const marks = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0462 * VS, 0.0462 * VS, 0.28 * VS, 8, 1, true, 0.3, 0.4),
      new THREE.MeshStandardMaterial({ map: scale, transparent: true, depthWrite: false, roughness: 0.5 }),
    );
    marks.position.y = 0.19 * VS;
    marks.renderOrder = 2;
    this.rig.add(marks);

    // four corrugated-board fins, each taped to the bottle
    const s = new THREE.Shape();
    s.moveTo(0.043, 0.055);
    s.lineTo(0.118, 0.028);
    s.quadraticCurveTo(0.124, 0.027, 0.124, 0.035);
    s.lineTo(0.116, 0.082);
    s.lineTo(0.045, 0.17);
    s.closePath();
    const finGeo = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0012, bevelSegments: 1, curveSegments: 4 });
    finGeo.translate(0, 0, -0.002);
    finGeo.scale(VS, VS, VS);
    const fin = pbr('corrugated', color, { repeat: 1.2, bump: 0.35, roughness: 0.8 });
    const edge = mat.plastic(new THREE.Color(color).multiplyScalar(0.55));
    const tapeGeo = new THREE.BoxGeometry(0.014 * VS, 0.105 * VS, 0.0085 * VS);
    const crossGeo = new THREE.BoxGeometry(0.03 * VS, 0.012 * VS, 0.008 * VS);
    for (let i = 0; i < 4; i++) {
      const a = new THREE.Group();
      a.rotation.y = (i * Math.PI) / 2;
      const f = new THREE.Mesh(finGeo, [fin, edge]);
      f.rotation.y = -Math.PI / 2;
      const t = new THREE.Mesh(tapeGeo, tape);
      t.position.set(0, 0.108 * VS, 0.049 * VS);
      t.rotation.y = Math.PI / 2;
      const t2 = new THREE.Mesh(crossGeo, yellowTape);
      t2.position.set(0, 0.078 * VS, 0.058 * VS);
      t2.rotation.set(0, Math.PI / 2, 0.3);
      a.add(f, t, t2);
      this.rig.add(a);
    }
    this.rig.position.y = -0.25 * VS;
    this.rig.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !(m.material as THREE.Material).transparent) m.castShadow = true;
    });
    this.root.add(this.rig);
    this.setFill(0.3);
  }
  /** fraction of the bottle volume that is water (0..1) */
  setFill(f: number) {
    this.fill = f;
    const y = 0.05 + f * 0.28;
    this.level.value = y * VS;
    this.surface.position.y = y * VS;
    this.surface.scale.setScalar(radiusAt(y) * 0.93 * VS);
    this.water.visible = this.surface.visible = f > 0.004;
  }
  orient(dx: number, dy: number, dz: number) {
    this.root.quaternion.setFromUnitVectors(UP, this.tmp.set(dx, dy, dz).normalize());
  }
}
