import * as THREE from 'three';
import { fwdOf, rightOf, type OBB } from './collide';
import { contactShadow, decalTexture, hydraulic, mat, wheel } from '../../platform/gfx';
import { bake, bx, cached, checkerM, chromeM, cyl, flat, glow, hazardM, hose, label, labelM, paint, profile, rb, rod, rubberM, steelM } from './look';

export const FK = {
  bodyHalfW: 0.62,
  bodyFront: 1.0, // local z of body front / mast
  bodyRear: -1.45,
  forkLen: 1.15,
  forkX: 0.3, // tine offset from the centerline
  palletOffset: 1.68, // local z of a carried pallet's center
  pivot: 0.55, // front axle (forklifts steer with the REAR wheels, the tail swings!)
  wheelbase: 1.55,
  maxFork: 3.2,
  height: 2.3,
};

export class Forklift {
  x = 0; z = 0; y = 0; yaw = 0;
  vx = 0; vz = 0; vy = 0;
  steer = 0;
  forkH = 0.05;
  airborne = false;
  airTime = 0;
  turbo = 1; // 0..1 gauge
  carrying = -1; // pallet id
  carryYaw = 0; // pallet yaw relative to forklift
  tipRisk = 0; // 0..1+
  roll = 0;
  pitch = 0;
  wobble = 0;
  readonly mesh = new THREE.Group();
  private carriage = new THREE.Group();
  private innerMast = new THREE.Group();
  private mast = new THREE.Group();
  tilt = 0; // mast tilt back (rad)
  tiltTarget = 0;
  private rearWheels: THREE.Object3D[] = [];
  private allWheels: THREE.Object3D[] = [];
  private beacon!: THREE.Group;
  private beaconMat!: THREE.MeshStandardMaterial;
  private liftRods: THREE.Mesh[] = [];
  private chains: THREE.Mesh[] = [];
  private tiltRams: { h: ReturnType<typeof hydraulic>; a: THREE.Vector3; b: THREE.Vector3; tip: THREE.Vector3 }[] = [];
  private blob!: THREE.Mesh;
  private body = new THREE.Group();
  private guard = new THREE.Group();
  readonly cabAnchor = new THREE.Object3D();
  headlight?: THREE.SpotLight;
  private wheelSpin = 0;

  constructor(public color: number, public name: string) {
    this.buildMesh();
  }

  get fwd() { return fwdOf(this.yaw); }
  get right() { return rightOf(this.yaw); }
  get speed() {
    const [fx, fz] = this.fwd;
    return this.vx * fx + this.vz * fz;
  }

  bodyObb(): OBB {
    const c = (FK.bodyFront + FK.bodyRear) / 2;
    const [fx, fz] = this.fwd;
    return { x: this.x + fx * c, z: this.z + fz * c, hw: FK.bodyHalfW, hd: (FK.bodyFront - FK.bodyRear) / 2, yaw: this.yaw };
  }

  palletObb(): OBB {
    const [fx, fz] = this.fwd;
    return { x: this.x + fx * FK.palletOffset, z: this.z + fz * FK.palletOffset, hw: 0.6, hd: 0.6, yaw: this.yaw + this.carryYaw };
  }

  /** footprints of the two fork tines */
  forkObbs(): OBB[] {
    const [fx, fz] = this.fwd;
    const [rx, rz] = this.right;
    const c = FK.bodyFront + 0.2 + FK.forkLen / 2;
    return [-FK.forkX, FK.forkX].map((sx) => ({
      x: this.x + fx * c + rx * sx, z: this.z + fz * c + rz * sx, hw: 0.06, hd: FK.forkLen / 2, yaw: this.yaw,
    }));
  }

  forkTip(): [number, number] {
    const [fx, fz] = this.fwd;
    const d = FK.bodyFront + FK.forkLen * 0.55;
    return [this.x + fx * d, this.z + fz * d];
  }

  private buildMesh() {
    const body = paint(this.color);
    const dark = paint(0x2b2e33, 1.3);
    const black = flat(0x141518, 0.75);
    const steel = steelM(), mastM = paint(0x34373d, 0.8), chrome = chromeM(), rubber = rubberM();
    const b = this.body;
    const guard = this.guard;
    const st = new THREE.Group(); // static body parts, merged at the end
    const M = FK.bodyFront;
    const rearZ = FK.pivot - FK.wheelbase;

    // ---- chassis core between the wheels
    st.add(profile([[-1.25, 0.2], [0.95, 0.2], [0.95, 0.82], [0.62, 0.95], [-1.25, 0.95]], -0.39, 0.39, dark));
    // ---- side shells with real wheel arches
    for (const s of [-1, 1]) {
      const pts: [number, number][] = [[FK.bodyRear + 0.06, 0.3], [rearZ - 0.31, 0.3]];
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI - (i / 8) * Math.PI;
        pts.push([rearZ + Math.cos(a) * 0.31, 0.3 + Math.sin(a) * 0.31]);
      }
      pts.push([rearZ + 0.31, 0.24], [0.13, 0.24]);
      for (let i = 0; i <= 8; i++) {
        const a = Math.PI - (i / 8) * Math.PI;
        pts.push([FK.pivot + Math.cos(a) * 0.42, 0.34 + Math.sin(a) * 0.42]);
      }
      pts.push([0.99, 0.34], [0.99, 0.82], [0.8, 0.95], [-0.82, 0.95], [-0.9, 1.0], [FK.bodyRear + 0.06, 1.0]);
      st.add(profile(pts, s < 0 ? -0.62 : 0.39, s < 0 ? -0.39 : 0.62, body, 0.035));
      // front fender flare, entry step, grab handle
      const arc = (rad: number) => Array.from({ length: 11 }, (_, i): [number, number] => {
        const a = (i / 10) * Math.PI;
        return [FK.pivot + Math.cos(a) * rad, 0.34 + Math.sin(a) * rad];
      });
      st.add(profile([...arc(0.45), ...arc(0.41).reverse()], s < 0 ? -0.76 : 0.56, s < 0 ? -0.56 : 0.76, black, 0.01));
      st.add(bx(0.1, 0.035, 0.34, checkerM(), s * 0.62, 0.42, -0.2));
      st.add(rod([s * 0.63, 0.96, -0.6], [s * 0.63, 1.12, -0.6], 0.018, black));
      st.add(rod([s * 0.63, 1.12, -0.6], [s * 0.63, 1.12, -0.25], 0.018, black));
      st.add(rod([s * 0.63, 1.12, -0.25], [s * 0.63, 0.96, -0.25], 0.018, black));
      // decals
      st.add(label(labelM('brand', 256, 64, (g) => {
        g.fillStyle = '#14161a';
        g.font = 'italic bold 44px sans-serif';
        g.textAlign = 'center';
        g.fillText('DAEJI 25', 128, 48);
      }), 0.56, 0.14, s * 0.624, 0.72, -0.2, (s * Math.PI) / 2));
      st.add(label(labelM('pinch', 128, 64, (g) => {
        g.fillStyle = '#ffd21f';
        g.fillRect(0, 0, 128, 64);
        g.fillStyle = '#111';
        g.font = 'bold 30px sans-serif';
        g.textAlign = 'center';
        g.fillText('⚠ 협착', 64, 42);
      }), 0.17, 0.085, s * 0.624, 0.8, -0.66, (s * Math.PI) / 2));
    }
    // ---- counterweight: heavy casting with a rounded tail
    const cw: [number, number][] = [[FK.bodyRear + 0.1, 0.3], [-1.22, 0.3], [-1.22, 0.6], [-0.95, 0.66], [-0.95, 1.18], [-1.22, 1.22]];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI / 2);
      cw.push([FK.bodyRear + 0.2 - Math.sin(a) * 0.2, 1.02 + Math.cos(a) * 0.2]);
    }
    cw.push([FK.bodyRear, 0.42]);
    st.add(profile(cw, -0.6, 0.6, body, 0.05));
    // engine hood under the seat
    st.add(rb(0.84, 0.2, 0.62, body, 0, 1.03, -0.62, 0.07));
    // radiator grille, lamps, plate, tow pin and warning chevrons on the tail
    for (let i = 0; i < 6; i++) st.add(bx(0.62, 0.025, 0.02, black, 0, 0.72 + i * 0.055, FK.bodyRear - 0.004));
    st.add(bx(1.04, 0.14, 0.012, hazardM(), 0, 0.5, FK.bodyRear - 0.004));
    for (const s of [-1, 1]) {
      st.add(rb(0.13, 0.09, 0.03, black, s * 0.45, 0.98, FK.bodyRear, 0.01));
      st.add(bx(0.06, 0.06, 0.012, glow(0xd4101c, 0.9), s * 0.48, 0.98, FK.bodyRear - 0.018));
      st.add(bx(0.04, 0.06, 0.012, glow(0xffffff, 0.35), s * 0.42, 0.98, FK.bodyRear - 0.018));
    }
    st.add(label(labelM('plate' + this.color, 128, 48, (g) => {
      g.fillStyle = '#f5f5f0';
      g.fillRect(0, 0, 128, 48);
      g.strokeStyle = '#111';
      g.lineWidth = 3;
      g.strokeRect(2, 2, 124, 44);
      g.fillStyle = '#111';
      g.font = 'bold 26px sans-serif';
      g.textAlign = 'center';
      g.fillText('지 2025', 64, 34);
    }), 0.34, 0.12, 0, 0.62, FK.bodyRear - 0.008, Math.PI));
    st.add(cyl(0.045, 0.12, mastM, 0, 0.36, FK.bodyRear + 0.02, 'y'));
    // exhaust
    st.add(cyl(0.045, 0.22, mastM, -0.45, 0.34, FK.bodyRear + 0.06, 'z'));
    // ---- operator deck: chequer floor, cowl, dash, levers, seat
    st.add(bx(0.8, 0.02, 0.72, checkerM(), 0, 0.96, 0.02));
    st.add(profile([[0.36, 0.95], [0.9, 0.95], [0.9, 1.14], [0.62, 1.28], [0.42, 1.24]], -0.54, 0.54, body, 0.03));
    st.add(rb(0.4, 0.05, 0.14, black, -0.02, 1.27, 0.5, 0.015));
    const gauges = label(labelM('gauges', 256, 96, (g) => {
      g.fillStyle = '#16181c';
      g.fillRect(0, 0, 256, 96);
      for (const [x, r] of [[52, 34], [132, 34]] as const) {
        g.strokeStyle = '#d8dde4';
        g.lineWidth = 4;
        g.beginPath();
        g.arc(x, 50, r, 0.75 * Math.PI, 2.25 * Math.PI);
        g.stroke();
        g.strokeStyle = '#ff5030';
        g.beginPath();
        g.moveTo(x, 50);
        g.lineTo(x - 14, 30);
        g.stroke();
      }
      ['#2ee66b', '#ffb000', '#ff3b3b'].forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(186 + i * 22, 36, 14, 14);
      });
    }), 0.34, 0.12, -0.02, 1.302, 0.5);
    gauges.rotation.set(-Math.PI / 2, 0, Math.PI);
    st.add(gauges);
    // hydraulic levers
    for (let i = 0; i < 3; i++) {
      const x = -0.27 - i * 0.075;
      st.add(rod([x, 1.2, 0.42], [x, 1.4, 0.33], 0.012, steel));
      st.add(cyl(0.028, 0.05, flat([0x151515, 0xc0232b, 0x151515][i], 0.35), x, 1.415, 0.323, 'y', 10));
    }
    st.add(rod([0, 1.0, 0.46], [0, 1.36, 0.22], 0.035, black, 10));
    // seat
    const vinyl = cached('seat', () => mat.fabric(0x2a2d33));
    st.add(rb(0.42, 0.08, 0.34, black, 0, 1.14, -0.55));
    st.add(rb(0.52, 0.12, 0.48, vinyl, 0, 1.2, -0.55, 0.05));
    const back = rb(0.5, 0.56, 0.12, vinyl, 0, 1.52, -0.82, 0.055);
    back.rotation.x = -0.12;
    st.add(back);
    st.add(rb(0.3, 0.16, 0.09, vinyl, 0, 1.88, -0.87, 0.04));
    for (const s of [-1, 1]) st.add(rb(0.07, 0.05, 0.3, black, s * 0.31, 1.38, -0.62, 0.02));
    // fire extinguisher behind the seat
    st.add(cyl(0.065, 0.32, paint(0xc2141b, 0.6), 0.44, 1.36, -0.98));
    st.add(cyl(0.025, 0.06, black, 0.44, 1.55, -0.98));
    // hydraulic hoses to the mast
    for (const x of [-0.16, -0.1]) st.add(hose([[x, 0.9, 0.55], [x, 1.02, 0.86], [x * 1.6, 0.72, 0.96], [x * 2, 0.5, 0.9]], 0.016, rubber));
    b.add(bake(st));

    // steering wheel (spins about its own axis in syncMesh)
    const sw = new THREE.Group();
    sw.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.024, 8, 24), black));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      sw.add(rod([0, 0, 0], [Math.cos(a) * 0.165, Math.sin(a) * 0.165, 0], 0.011, black));
    }
    sw.add(cyl(0.04, 0.035, mastM, 0, 0, 0, 'z'));
    sw.add(cyl(0.022, 0.07, chrome, 0.12, 0.12, -0.035, 'z')); // spinner knob
    bake(sw);
    sw.position.set(0, 1.42, 0.2);
    sw.rotation.x = -1.1;
    sw.name = 'steeringWheel';
    b.add(sw);

    // ---- overhead guard (hidden from the driver's own 1st-person camera via layers)
    for (const x of [-0.55, 0.55]) {
      guard.add(rod([x, 0.92, 0.66], [x, 2.28, 0.52], 0.038, dark, 8));
      guard.add(rod([x, 0.95, -0.95], [x, 2.28, -0.95], 0.038, dark, 8));
      guard.add(rb(0.075, 0.075, 1.55, dark, x, 2.29, -0.2, 0.025));
    }
    for (let i = 0; i < 6; i++) guard.add(rb(1.1, 0.045, 0.075, dark, 0, 2.29, -0.9 + i * 0.29, 0.015));
    // rain canopy
    guard.add(rb(1.2, 0.045, 1.6, body, 0, 2.34, -0.2, 0.02));
    for (const x of [-0.3, 0, 0.3]) guard.add(rb(0.07, 0.02, 1.4, body, x, 2.37, -0.2, 0.008));
    // work lamps with lenses
    for (const x of [-0.45, 0.45]) {
      guard.add(rb(0.19, 0.14, 0.11, black, x, 2.17, 0.58, 0.03));
      guard.add(cyl(0.055, 0.02, glow(0xfff1c0, 1.4), x, 2.17, 0.645, 'z', 14));
      guard.add(rod([x, 2.24, 0.55], [x, 2.3, 0.53], 0.015, black));
      guard.add(rb(0.1, 0.09, 0.05, black, x * 1.1, 2.18, -0.97, 0.01));
      guard.add(bx(0.07, 0.05, 0.012, glow(0xff8a00, 0.8), x * 1.1, 2.18, -1.0));
      // mirrors on the front posts
      guard.add(rod([x * 1.22, 1.85, 0.57], [x * 1.55, 1.9, 0.6], 0.012, black));
      guard.add(rb(0.1, 0.18, 0.04, black, x * 1.56, 1.9, 0.6, 0.015));
      guard.add(bx(0.08, 0.155, 0.006, chrome, x * 1.56, 1.9, 0.577));
    }
    bake(guard);
    // rotating beacon
    this.beaconMat = new THREE.MeshStandardMaterial({ color: 0xff9a10, emissive: 0xff8000, emissiveIntensity: 1.5, roughness: 0.2, transparent: true, opacity: 0.85 });
    this.beacon = new THREE.Group();
    this.beacon.position.set(0, 2.45, -0.6);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.beaconMat);
    dome.scale.y = 1.4;
    this.beacon.add(dome, bx(0.13, 0.05, 0.015, chrome, 0, 0.04, 0));
    guard.add(this.beacon, cyl(0.1, 0.07, black, 0, 2.4, -0.6, 'y', 16));
    b.add(guard);

    // ---- wheels
    const front = bake(wheel(0.34, 0.3, this.color === 0xf2c200 ? 0xdadde2 : 0xf0c030));
    const rear = bake(wheel(0.26, 0.24, this.color === 0xf2c200 ? 0xdadde2 : 0xf0c030));
    for (const s of [-1, 1]) {
      const w = front.clone();
      w.position.set(s * 0.6, 0.34, FK.pivot);
      b.add(w);
      this.allWheels.push(w);
      const pivot = new THREE.Object3D();
      pivot.position.set(s * 0.52, 0.26, rearZ);
      const r = rear.clone();
      pivot.add(r);
      b.add(pivot);
      this.rearWheels.push(pivot);
      this.allWheels.push(r);
    }

    // ---- mast (outer). Everything on the mast tilts around a pivot near the front axle
    const mi = new THREE.Group();
    mi.position.set(0, -0.3, -M);
    this.mast.position.set(0, 0.3, M);
    this.mast.add(mi);
    b.add(this.mast);
    const outer = new THREE.Group();
    for (const s of [-1, 1]) {
      // C-channel: web + two flanges
      outer.add(bx(0.03, 2.2, 0.12, mastM, s * 0.455, 1.2, M));
      for (const dz of [-0.048, 0.048]) outer.add(bx(0.07, 2.2, 0.024, mastM, s * 0.42, 1.2, M + dz));
      outer.add(rb(0.12, 0.16, 0.16, mastM, s * 0.44, 0.34, M - 0.02));
    }
    outer.add(rb(0.98, 0.1, 0.05, mastM, 0, 2.27, M - 0.07));
    outer.add(rb(0.9, 0.12, 0.05, mastM, 0, 0.55, M - 0.07));
    outer.add(rb(0.9, 0.08, 0.05, mastM, 0, 1.45, M - 0.07));
    // twin lift cylinders tucked behind the channels, so the driver keeps a clear view down the middle
    for (const sd of [-1, 1]) {
      outer.add(cyl(0.04, 1.2, paint(0x1d1f23, 0.7), sd * 0.39, 0.82, M - 0.08, 'y', 12));
      outer.add(cyl(0.048, 0.06, steel, sd * 0.39, 1.43, M - 0.08, 'y', 12));
    }
    outer.add(hose([[0.14, 0.3, M - 0.06], [0.28, 0.5, M - 0.1], [0.37, 0.3, M - 0.09]], 0.015, rubber));
    mi.add(bake(outer));
    // lift rods (stretch with the inner mast)
    this.liftRods = [-0.39, 0.39].map((x) => {
      const r = cyl(0.023, 1, chrome, x, 0, M - 0.08, 'y', 10);
      mi.add(r);
      return r;
    });
    // inner mast (telescopes)
    const inner = new THREE.Group();
    for (const s of [-1, 1]) {
      inner.add(bx(0.06, 2.2, 0.07, mastM, s * 0.35, 1.2, M + 0.03));
      inner.add(bx(0.015, 2.1, 0.012, chrome, s * 0.35, 1.2, M + 0.072));
    }
    inner.add(rb(0.76, 0.09, 0.08, mastM, 0, 2.3, M + 0.02));
    for (const s of [-1, 1]) inner.add(cyl(0.06, 0.035, black, s * 0.17, 2.28, M + 0.09, 'x', 16));
    this.innerMast.add(bake(inner));
    mi.add(this.innerMast);
    // lift chains: from the outer mast crosshead, over the sprockets, down to the carriage
    const chainTex = cached('chain', () => {
      const t = decalTexture(16, 32, (g) => {
        g.fillStyle = '#23252a';
        g.fillRect(0, 0, 16, 32);
        g.fillStyle = '#8d939c';
        g.fillRect(2, 2, 12, 12);
        g.fillRect(5, 16, 6, 14);
      });
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, 14);
      return new THREE.MeshStandardMaterial({ map: t, metalness: 0.7, roughness: 0.45 });
    });
    this.chains = [-0.17, 0.17].map((x) => {
      const c = bx(0.035, 1, 0.02, chainTex, x, 0, M + 0.115);
      mi.add(c);
      return c;
    });
    // tilt cylinders (chassis -> mast)
    this.tiltRams = [-0.3, 0.3].map((x) => {
      const h = hydraulic(0.04, 0x1d1f23);
      b.add(h.group);
      return { h, a: new THREE.Vector3(x, 0.98, 0.56), b: new THREE.Vector3(x, 1.12, M - 0.06), tip: new THREE.Vector3() };
    });

    // ---- carriage + forks
    const c = this.carriage;
    const cs = new THREE.Group();
    for (const y of [0.2, 0.48]) cs.add(rb(1.02, 0.1, 0.05, black, 0, y, M + 0.15, 0.012));
    for (const x of [-0.46, -0.16, 0.16, 0.46]) cs.add(bx(0.06, 0.44, 0.03, black, x, 0.34, M + 0.14));
    // load backrest
    for (let i = 0; i < 5; i++) cs.add(bx(0.035, 0.74, 0.03, dark, -0.4 + i * 0.2, 0.9, M + 0.155));
    for (const x of [-0.5, 0.5]) cs.add(rb(0.05, 0.82, 0.05, dark, x, 0.9, M + 0.155, 0.014));
    for (const y of [0.9, 1.29]) cs.add(rb(1.05, 0.045, 0.05, dark, 0, y, M + 0.155, 0.014));
    const forged = cached('forkSteel', () => mat.steel(0x6d737c, { roughness: 1.1 }));
    const z0 = M + 0.175;
    const tipZ = M + 0.2 + FK.forkLen;
    for (const x of [-FK.forkX, FK.forkX]) {
      // forged L-shaped tine with a tapered tip
      cs.add(profile([[z0, 0.02], [tipZ - 0.22, 0.02], [tipZ, 0.038], [tipZ, 0.05], [tipZ - 0.02, 0.06], [z0 + 0.075, 0.06], [z0 + 0.05, 0.09], [z0 + 0.05, 0.56], [z0, 0.56]], x - 0.06, x + 0.06, forged, 0.008));
      cs.add(rb(0.14, 0.07, 0.08, black, x, 0.5, M + 0.19, 0.012));
    }
    c.add(bake(cs));
    mi.add(c);
    // soft contact shadow
    this.blob = contactShadow(1.9, 3.1, 0.4);
    this.blob.position.set(0, 0.014, -0.25);
    this.mesh.add(this.blob);

    this.cabAnchor.position.set(0, 1.9, -0.3);
    b.add(this.cabAnchor);
    this.mesh.add(b);
  }

  /** put the overhead guard on its own render layer so a cab camera can skip it */
  setGuardLayer(layer: number) {
    this.guard.traverse((o) => o.layers.set(layer));
  }

  addHeadlight() {
    const l = new THREE.SpotLight(0xfff2cc, 140, 40, 0.6, 0.55, 1.25);
    l.position.set(0, 2.1, 0.6);
    const tgt = new THREE.Object3D();
    tgt.position.set(0, 0, 10);
    this.body.add(tgt);
    l.target = tgt;
    this.body.add(l);
    this.headlight = l;
  }

  syncMesh(dt: number, t: number) {
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.set(0, this.yaw, 0);
    this.body.rotation.z = THREE.MathUtils.lerp(this.body.rotation.z, this.roll, 0.2);
    this.body.rotation.x = THREE.MathUtils.lerp(this.body.rotation.x, this.pitch, 0.2);
    this.carriage.position.y = this.forkH;
    this.mast.rotation.x = -this.tilt;
    this.innerMast.position.y = Math.max(0, this.forkH - 1.0);
    for (const w of this.rearWheels) w.rotation.y = -this.steer;
    this.wheelSpin += (this.speed * dt) / 0.3;
    for (const w of this.allWheels) w.rotation.x = this.wheelSpin;
    this.beacon.rotation.y = t * 8;
    this.beaconMat.emissiveIntensity = Math.sin(t * 8) > 0 ? 2.2 : 0.35;
    // lift ram, chains and tilt cylinders follow the mast
    const rise = this.innerMast.position.y;
    const rodTop = 2.27 + rise;
    for (const r of this.liftRods) {
      r.scale.y = rodTop - 1.4;
      r.position.y = (rodTop + 1.4) / 2;
    }
    const top = 2.3 + rise;
    const bottom = Math.min(top - 0.05, this.forkH + 0.5);
    for (const ch of this.chains) {
      ch.scale.y = top - bottom;
      ch.position.y = (top + bottom) / 2;
    }
    const sin = Math.sin(this.mast.rotation.x), cos = Math.cos(this.mast.rotation.x);
    for (const r of this.tiltRams) {
      const y = r.b.y - 0.3, z = r.b.z - FK.bodyFront;
      r.tip.set(r.b.x, 0.3 + y * cos - z * sin, FK.bodyFront + y * sin + z * cos);
      r.h.update(r.a, r.tip);
    }
    this.blob.visible = !this.airborne;
    const sw = this.body.getObjectByName('steeringWheel');
    if (sw) sw.rotation.z = this.steer * 3;
  }

  /** world transform where a carried pallet sits */
  carriedPose(): { x: number; y: number; z: number; yaw: number } {
    const [fx, fz] = this.fwd;
    return {
      x: this.x + fx * FK.palletOffset,
      z: this.z + fz * FK.palletOffset,
      y: this.y + this.forkH,
      yaw: this.yaw + this.carryYaw,
    };
  }
}
