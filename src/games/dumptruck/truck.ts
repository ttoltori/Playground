import * as THREE from 'three';
import { contactShadow, decal, mat } from '../../platform/gfx';
import { fwdOf, rightOf, type OBB } from '../forklift/collide';
import { dialTex, Kit, machineMats, plateTex, spoilSurface, surfMat, tapeMat, wuv, type MachineMats } from './kit';
import { loadGeo, rockGeo, wheelGeo } from './props';

/** Dimensions (m). Local frame: origin = rear drive axle on the ground, +Z forward, +X = the truck's left. */
export const TK = {
  wheelbase: 4.6, // rear axle -> front axle
  rear: -2.4, // tail end
  front: 6.1, // bumper
  hw: 1.45,
  bedLen: 5.8,
  hinge: { y: 1.4, z: -2.3 },
  maxBed: (52 * Math.PI) / 180,
  height: 3.4,
  eye: { x: 0.55, y: 2.95, z: 4.5 },
};

/** highest point of the raised bed (m above the rear axle's ground level). */
export function bedPeak(a: number): number {
  return TK.hinge.y + 1.6 * Math.cos(a) + TK.bedLen * Math.sin(a);
}

/** same test as the game's low-quality switch: trims segment counts on phones */
const isLow = () => 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 800;

export class DumpTruck {
  readonly group = new THREE.Group();
  readonly body = new THREE.Group(); // pitch / roll applied here? (group takes yaw+pitch+roll)
  // physics state
  x = 0;
  z = 0;
  yaw = 0;
  vx = 0;
  vz = 0;
  y = 0;
  steer = 0; // wheel angle (rad), + = yaw increases
  bed = 0; // bed angle (rad)
  load = 0; // 0..1
  gear: 'D' | 'R' = 'D';
  // visual smoothing
  vy = 0;
  pitch = 0;
  roll = 0;
  rollOver = 0; // 0..1 flip animation
  rollSign = 1;
  spin = 0;
  // parts
  private bed3 = new THREE.Group();
  private heap!: THREE.Mesh;
  private gate = new THREE.Group();
  private stages: THREE.Mesh[] = [];
  private strutEnds: THREE.Mesh[] = [];
  private wheels: THREE.Group[] = [];
  private steerWheels: THREE.Group[] = [];
  cabOuter = new THREE.Group();
  cabInside = new THREE.Group();
  readonly rearCam = new THREE.PerspectiveCamera(70, 1.7, 0.2, 200);
  readonly headlight: THREE.SpotLight;
  private brakeMat = new THREE.MeshStandardMaterial({ color: 0x8a0d0d, emissive: 0xff1408, emissiveIntensity: 0.15, roughness: 0.2 });
  private mats: MachineMats;
  private readonly strutA = new THREE.Vector3();
  private readonly strutD = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  readonly eyeAnchor = new THREE.Object3D();

  constructor(color: number, night: boolean) {
    const low = isLow();
    const M = (this.mats = machineMats(night));
    const paint = wuv(mat.paint(color, { repeat: 0.55, roughness: 0.75, envMapIntensity: 0.9 }));
    const g = this.body;
    this.group.add(g);
    this.group.rotation.order = 'YXZ';

    const k = new Kit();
    this.buildChassis(k, M, paint);
    this.buildNose(k, M, paint);
    k.build(g);
    this.buildWheels(g, M, low);
    this.buildCab(M, paint);
    this.buildInterior(M, paint);
    this.buildBed(M, low);

    // telescopic hoist: nested stages, outer one first
    const stageGeo = [0.17, 0.135, 0.105, 0.075].map((r) => new THREE.CylinderGeometry(r, r, 1, low ? 10 : 16));
    stageGeo.forEach((geo, i) => {
      const s = new THREE.Mesh(geo, i === 0 ? M.frame : M.chrome);
      s.castShadow = true;
      this.stages.push(s);
      g.add(s);
    });
    const eye = new THREE.CylinderGeometry(0.13, 0.13, 0.5, 12).rotateZ(Math.PI / 2);
    for (let i = 0; i < 2; i++) {
      const e = new THREE.Mesh(eye, M.steel);
      this.strutEnds.push(e);
      g.add(e);
    }

    this.eyeAnchor.position.set(TK.eye.x, TK.eye.y, TK.eye.z);
    g.add(this.eyeAnchor);

    // rear camera (on the chassis, looking backwards and down)
    this.rearCam.position.set(0, 2.0, TK.rear - 0.3);
    this.rearCam.rotation.order = 'YXZ';
    this.rearCam.rotation.set(-0.32, 0, 0);
    g.add(this.rearCam);

    // headlight
    this.headlight = new THREE.SpotLight(0xfff0cc, night ? 60 : 0, 70, 0.55, 0.5, 1.2);
    this.headlight.position.set(0, 2.0, 6.25);
    this.headlight.target.position.set(0, 0.5, 30);
    g.add(this.headlight, this.headlight.target);

    // soft occlusion under the chassis
    const blob = contactShadow(3.6, 9.4, low ? 0.6 : 0.3);
    blob.position.set(0, 0.11, 1.8);
    this.group.add(blob);
    this.updateBed();
  }

  private buildChassis(k: Kit, M: MachineMats, paint: THREE.Material) {
    // ladder frame: two C rails and cross members
    for (const s of [-1, 1]) {
      k.box(M.frame, 0.1, 0.34, 8.2, s * 0.55, 0.95, 1.8).box(M.frame, 0.2, 0.05, 8.2, s * 0.5, 1.12, 1.8, 0.01).box(M.frame, 0.2, 0.05, 8.2, s * 0.5, 0.78, 1.8, 0.01);
      for (let z = -1.9; z < 5.6; z += 0.55) k.cyl(M.steel, 0.028, 0.028, 0.03, s * 0.61, 0.95, z, 0, 0, Math.PI / 2, 6);
    }
    for (const z of [-2.2, -0.75, 0.75, 1.6, 2.9, 4.0, 5.6]) k.box(M.frame, 1.1, 0.14, 0.16, 0, 0.93, z);
    k.box(M.frame, 1.3, 0.22, 0.4, 0, 1.12, -2.1); // hinge saddle
    k.cyl(M.steel, 0.09, 0.09, 2.5, 0, TK.hinge.y - 0.16, TK.hinge.z, 0, 0, Math.PI / 2);
    // axles, differentials, leaf springs, prop shaft
    for (const z of [TK.wheelbase, 0, -1.5]) {
      k.cyl(M.frame, 0.1, 0.1, 2.0, 0, 0.66, z, 0, 0, Math.PI / 2);
      if (z !== TK.wheelbase) k.add(M.frame, new THREE.SphereGeometry(0.3, 12, 8), 0, 0.66, z);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.box(M.black, 0.12, 0.035, 1.1 - i * 0.25, s * 0.66, 0.8 - i * 0.04, z, 0.008);
    }
    k.rod(M.steel, 0.07, [0, 0.66, 0.2], [0, 0.85, 3.3]).rod(M.steel, 0.07, [0, 0.66, -1.3], [0, 0.66, -0.2]);
    // fuel tank (right) with straps and cap
    k.cyl(M.steel, 0.4, 0.4, 1.35, -0.98, 0.9, 2.55, Math.PI / 2, 0, 0, 22);
    for (const z of [2.1, 3.0]) k.cyl(M.frame, 0.415, 0.415, 0.07, -0.98, 0.9, z, Math.PI / 2, 0, 0, 22);
    k.cyl(M.chrome, 0.07, 0.07, 0.07, -1.2, 1.29, 2.85);
    // battery box, air tanks and spare bracket (left)
    k.box(M.frame, 0.6, 0.55, 0.75, 1.0, 0.86, 2.9, 0.08).box(M.black, 0.62, 0.06, 0.77, 1.0, 1.16, 2.9);
    for (const y of [0.72, 1.0]) k.cyl(M.frame, 0.13, 0.13, 1.0, 0.85, y, 1.85, Math.PI / 2, 0, 0, 14);
    k.rod(M.black, 0.025, [0.85, 1.0, 1.35], [0.6, 0.9, 0.6], 5).rod(M.black, 0.025, [0.3, 0.95, 2.2], [0.25, 1.0, 1.65], 5).rod(M.black, 0.025, [-0.3, 0.95, 2.2], [-0.2, 1.0, 1.65], 5);
    // rear mud guards and flaps
    for (const s of [-1, 1]) {
      k.box(M.frame, 0.56, 0.05, 1.25, s * 1.18, 1.39, -0.02, 0.01).box(M.frame, 0.56, 0.05, 1.3, s * 1.18, 1.39, -1.45, 0.01);
      k.box(M.frame, 0.56, 0.05, 0.3, s * 1.18, 1.31, 0.7, 0.01, 0.55);
      k.box(M.rubber, 0.58, 0.82, 0.04, s * 1.18, 0.66, -2.3, 0.01);
      k.box(M.chrome, 0.58, 0.06, 0.05, s * 1.18, 0.34, -2.3, 0.01);
      k.box(M.frame, 0.56, 0.05, 0.1, s * 1.18, 1.09, -2.3, 0.01);
    }
    // under-run bar with lamp clusters
    k.box(M.frame, 2.5, 0.14, 0.1, 0, 1.12, -2.36);
    for (const s of [-1, 1]) {
      k.box(M.black, 0.56, 0.24, 0.06, s * 0.9, 1.12, -2.39, 0.02);
      k.box(this.brakeMat, 0.2, 0.17, 0.03, s * 1.05, 1.12, -2.425, 0.01);
      k.box(M.lampA, 0.13, 0.17, 0.03, s * 0.87, 1.12, -2.425, 0.01);
      k.box(M.lampW, 0.11, 0.17, 0.03, s * 0.73, 1.12, -2.425, 0.01);
    }
    // exhaust stack with heat shield behind the cab
    k.cyl(M.steel, 0.09, 0.09, 2.3, 1.12, 2.55, 3.56).cyl(M.bare, 0.125, 0.125, 1.1, 1.12, 2.5, 3.56, 0, 0, 0, 14);
    k.cyl(M.chrome, 0.1, 0.1, 0.22, 1.12, 3.8, 3.54, -0.35);
    for (let y = 2.1; y < 3.0; y += 0.22) k.cyl(M.black, 0.13, 0.13, 0.035, 1.12, y, 3.56, 0, 0, 0, 14);
    // cab mounts and side steps
    for (const s of [-1, 1]) {
      k.box(paint, 0.34, 0.1, 0.95, s * 1.27, 0.55, 4.0, 0.03).box(M.steel, 0.36, 0.03, 0.9, s * 1.28, 0.62, 4.0, 0.008);
      k.box(M.steel, 0.3, 0.04, 0.8, s * 1.27, 0.92, 4.0, 0.01);
      for (const z of [3.6, 4.4]) k.box(M.frame, 0.05, 0.6, 0.06, s * 1.12, 0.85, z);
    }
  }

  private buildNose(k: Kit, M: MachineMats, paint: THREE.Material) {
    // bonnet with raised centre, seams and side vents
    k.profile(paint, [[5.0, 1.22], [6.05, 1.22], [6.05, 2.1], [5.9, 2.25], [5.0, 2.4]], -1.02, 1.02, 0.1);
    k.profile(paint, [[5.0, 2.38], [5.85, 2.24], [5.85, 2.29], [5.0, 2.45]], -0.5, 0.5, 0.02);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) k.box(M.black, 0.02, 0.045, 0.5, s * 1.022, 1.55 + i * 0.11, 5.45, 0.005);
      k.box(M.black, 0.012, 0.9, 0.015, s * 1.023, 1.75, 5.05, 0.003);
      // arched front mud guards
      const arch: [number, number][] = [];
      for (let i = 0; i <= 8; i++) { const a = Math.PI * (0.12 + (0.76 * i) / 8); arch.push([4.6 + Math.cos(a) * 0.88, 0.66 + Math.sin(a) * 0.88]); }
      for (let i = 8; i >= 0; i--) { const a = Math.PI * (0.12 + (0.76 * i) / 8); arch.push([4.6 + Math.cos(a) * 0.76, 0.66 + Math.sin(a) * 0.76]); }
      k.profile(M.black, arch, s * 1.19 - 0.27, s * 1.19 + 0.27, 0.02);
      // headlights: housing, chrome bezel, lens, indicator
      k.box(M.black, 0.5, 0.32, 0.14, s * 0.92, 1.28, 6.08, 0.05);
      k.cyl(M.chrome, 0.125, 0.125, 0.05, s * 1.0, 1.28, 6.16, Math.PI / 2, 0, 0, 18);
      k.add(M.lampW, new THREE.SphereGeometry(0.1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), s * 1.0, 1.28, 6.165, Math.PI / 2);
      k.box(M.lampA, 0.12, 0.2, 0.05, s * 0.76, 1.28, 6.16, 0.02);
    }
    // grille
    k.box(M.chrome, 1.3, 0.78, 0.04, 0, 1.68, 6.06, 0.02).box(M.black, 1.22, 0.7, 0.04, 0, 1.68, 6.08, 0.01);
    for (let i = 0; i < 6; i++) k.box(M.chrome, 1.2, 0.035, 0.04, 0, 1.43 + i * 0.1, 6.11, 0.01);
    k.cyl(M.chrome, 0.11, 0.11, 0.03, 0, 2.11, 6.075, Math.PI / 2, 0, 0, 20).cyl(paint, 0.07, 0.07, 0.035, 0, 2.11, 6.08, Math.PI / 2, 0, 0, 20);
    // heavy steel bumper
    k.box(M.frame, 2.62, 0.4, 0.24, 0, 0.82, 6.02, 0.09).box(M.steel, 2.3, 0.08, 0.04, 0, 0.96, 6.14, 0.02);
    for (const s of [-1, 1]) {
      k.add(M.chrome, new THREE.TorusGeometry(0.08, 0.028, 6, 12), s * 0.6, 0.72, 6.16);
      k.box(M.lampW, 0.22, 0.09, 0.03, s * 1.05, 0.76, 6.15, 0.01);
      k.rod(M.chrome, 0.018, [s * 1.27, 1.0, 6.05], [s * 1.27, 1.75, 6.05], 6).add(M.lampA, new THREE.SphereGeometry(0.045, 8, 6), s * 1.27, 1.78, 6.05);
    }
  }

  private buildWheels(g: THREE.Group, M: MachineMats, low: boolean) {
    const geo = new Map<string, ReturnType<typeof wheelGeo>>();
    const mkWheel = (sx: number, z: number, steerable: boolean) => {
      const key = `${sx}${steerable}`;
      let w = geo.get(key);
      if (!w) geo.set(key, (w = wheelGeo(0.66, steerable ? 0.46 : 0.62, sx, !steerable, low)));
      const spinner = new THREE.Group();
      for (const [gm, m] of [[w.tyre, M.rubber], [w.rim, M.steel], [w.hub, M.frame]] as const) {
        const mesh = new THREE.Mesh(gm, m);
        mesh.castShadow = mesh.receiveShadow = true;
        spinner.add(mesh);
      }
      const pivot = new THREE.Group();
      pivot.position.set(sx * 1.2, 0.66, z);
      pivot.add(spinner);
      g.add(pivot);
      this.wheels.push(spinner);
      if (steerable) this.steerWheels.push(pivot);
    };
    for (const sx of [-1, 1]) {
      mkWheel(sx, TK.wheelbase, true);
      mkWheel(sx, 0, false);
      mkWheel(sx, -1.5, false);
    }
  }

  private buildCab(M: MachineMats, paint: THREE.Material) {
    const k = new Kit();
    const seat = wuv(mat.fabric(0x33363c));
    // lower shell, back wall, roof
    k.profile(paint, [[3.62, 1.2], [5.04, 1.2], [5.04, 2.46], [3.62, 2.46]], -1.29, 1.29, 0.09);
    k.box(paint, 2.56, 0.92, 0.12, 0, 2.9, 3.68, 0.05);
    k.box(M.glass, 1.2, 0.45, 0.02, 0, 2.95, 3.61, 0.005);
    k.profile(paint, [[3.62, 3.28], [4.95, 3.28], [4.82, 3.46], [4.66, 3.52], [3.62, 3.52]], -1.29, 1.29, 0.07);
    k.box(M.black, 2.55, 0.07, 0.32, 0, 3.31, 5.0, 0.03, 0.22); // sun visor
    for (const s of [-1, 1]) {
      // pillars
      k.rod(paint, 0.07, [s * 1.21, 2.42, 4.98], [s * 1.21, 3.34, 4.82]).box(paint, 0.09, 0.9, 0.12, s * 1.235, 2.88, 3.8);
      // side windows with rubber surround
      k.profile(M.glass, [[3.84, 2.48], [4.93, 2.48], [4.78, 3.27], [3.84, 3.27]], s * 1.245 - 0.008, s * 1.245 + 0.008, 0);
      k.box(M.black, 0.04, 0.06, 1.14, s * 1.265, 2.47, 4.38, 0.01).box(M.black, 0.04, 0.05, 1.0, s * 1.265, 3.28, 4.3, 0.01);
      // door seams, handle, hinge line, grab rail
      for (const z of [3.82, 4.96]) k.box(M.black, 0.015, 1.15, 0.018, s * 1.292, 1.86, z, 0.003);
      k.box(M.black, 0.015, 0.018, 1.14, s * 1.292, 1.3, 4.39, 0.003);
      k.box(M.chrome, 0.035, 0.05, 0.2, s * 1.305, 2.2, 3.98, 0.01);
      k.rod(M.chrome, 0.022, [s * 1.34, 1.5, 3.74], [s * 1.34, 2.7, 3.74]);
      // mirrors on tube arms
      k.rod(M.black, 0.022, [s * 1.24, 3.1, 4.9], [s * 1.6, 3.05, 5.14]).rod(M.black, 0.022, [s * 1.28, 2.45, 5.0], [s * 1.6, 2.55, 5.14]).rod(M.black, 0.022, [s * 1.6, 2.55, 5.14], [s * 1.6, 3.05, 5.14]);
      k.box(M.black, 0.2, 0.48, 0.1, s * 1.6, 2.8, 5.14, 0.04).box(M.chrome, 0.16, 0.42, 0.01, s * 1.6, 2.8, 5.084, 0.003);
      k.box(M.black, 0.18, 0.16, 0.1, s * 1.6, 2.44, 5.14, 0.04);
      // roof clearance lamps
      k.box(M.lampA, 0.14, 0.07, 0.07, s * 0.95, 3.55, 4.62, 0.025);
    }
    // windscreen (tilted), centre seal, wipers
    k.box(M.glass, 2.34, 0.9, 0.02, 0, 2.89, 4.92, 0.005, -0.17);
    k.box(M.black, 2.4, 0.07, 0.06, 0, 2.47, 5.01, 0.01, -0.17).box(M.black, 2.4, 0.06, 0.06, 0, 3.32, 4.86, 0.01, -0.17);
    for (const s of [-1, 1]) k.rod(M.black, 0.012, [s * 0.75, 2.5, 5.04], [s * 0.2, 2.78, 5.0], 5);
    // roof furniture: air horns, beacon, marker lamps
    for (const [x, l] of [[-0.55, 0.75], [-0.33, 0.55]]) {
      k.add(M.chrome, new THREE.CylinderGeometry(0.1, 0.028, l, 14), x, 3.67, 4.3, Math.PI / 2);
      k.cyl(M.steel, 0.025, 0.025, 0.14, x, 3.57, 4.2);
    }
    k.cyl(M.black, 0.15, 0.16, 0.06, 0.45, 3.55, 4.1).add(M.lampA, new THREE.CylinderGeometry(0.1, 0.12, 0.15, 14), 0.45, 3.65, 4.1);
    k.cyl(M.black, 0.008, 0.008, 0.55, -1.1, 3.8, 3.75);
    for (const x of [-0.25, 0, 0.25]) k.box(M.lampA, 0.1, 0.05, 0.05, x, 3.53, 4.66, 0.015);
    // seats and driver (seen through the glass)
    for (const x of [-0.55, 0.55]) k.box(seat, 0.6, 0.85, 0.16, x, 2.65, 4.0, 0.07).box(seat, 0.26, 0.22, 0.12, x, 3.13, 4.0, 0.05);
    k.box(wuv(mat.fabric(0xff6a00)), 0.52, 0.55, 0.3, 0.55, 2.62, 4.2, 0.13);
    k.add(wuv(mat.fabric(0xd9a07a)), new THREE.SphereGeometry(0.15, 12, 10), 0.55, 3.0, 4.24);
    k.add(wuv(mat.plastic(0xf4f4f0)), new THREE.SphereGeometry(0.17, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0.55, 3.06, 4.24);
    k.box(M.black, 2.3, 0.14, 0.3, 0, 2.5, 4.78, 0.05);
    k.build(this.cabOuter);
    // number plates
    const plate = plateTex('서울 06 바 2577');
    const front = decal(plate, 0.74, 0.23, 0.4);
    front.position.set(0, 0.8, 6.165);
    const rear = decal(plate, 0.6, 0.19, 0.4);
    rear.position.set(0, 1.12, -2.425);
    rear.rotation.y = Math.PI;
    this.body.add(this.cabOuter, front, rear);
  }

  /** first-person cab: only visible from the driver's seat */
  private buildInterior(M: MachineMats, paint: THREE.Material) {
    const ci = this.cabInside;
    const trim = wuv(mat.plastic(0x2a2d33, { repeat: 2, roughness: 2 }));
    const k = new Kit();
    k.box(trim, 2.45, 0.3, 0.26, 0, 2.37, 5.04, 0.04).box(M.black, 2.4, 0.02, 0.24, 0, 2.53, 5.05, 0.004);
    k.box(trim, 0.46, 0.17, 0.1, 0.55, 2.595, 5.0, 0.025).box(trim, 0.5, 0.025, 0.16, 0.55, 2.69, 4.97, 0.008);
    k.box(M.black, 0.5, 0.2, 0.2, -0.45, 2.56, 4.99, 0.05);
    for (const x of [-0.5, -0.2]) k.cyl(M.chrome, 0.03, 0.03, 0.04, x, 2.56, 4.87, Math.PI / 2);
    for (const s of [-1, 1]) {
      k.rod(trim, 0.04, [s * 1.25, 2.4, 5.08], [s * 1.23, 3.4, 4.94]);
      k.box(trim, 0.12, 0.16, 1.2, s * 1.24, 2.42, 4.45, 0.05).box(paint, 0.04, 0.1, 1.2, s * 1.31, 2.48, 4.45, 0.015);
      k.rod(M.black, 0.012, [s * 0.75, 2.5, 5.12], [s * 0.2, 2.72, 5.08], 5);
      // wing mirrors
      k.rod(M.black, 0.02, [s * 1.22, 3.0, 4.98], [s * 1.55, 3.0, 4.95]);
      k.box(M.black, 0.3, 0.52, 0.06, s * 1.55, 2.8, 4.97, 0.03, 0, -s * 0.6);
      k.box(M.chrome, 0.26, 0.46, 0.01, s * 1.55 - s * 0.018, 2.8, 4.944, 0.003, 0, -s * 0.6);
    }
    k.box(trim, 2.5, 0.12, 0.16, 0, 3.43, 4.98, 0.05).box(M.black, 0.34, 0.12, 0.04, 0, 3.32, 4.9, 0.03);
    k.build(ci, false);
    // instruments
    const dial = new THREE.MeshStandardMaterial({ map: dialTex(), emissive: 0xffffff, emissiveMap: dialTex(), emissiveIntensity: 0.7, roughness: 0.15 });
    const needle = new THREE.MeshBasicMaterial({ color: 0xff5a2a });
    for (const [x, r] of [[0.45, 0.052], [0.65, 0.052]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.011, 8, 24), M.chrome);
      const face = new THREE.Mesh(new THREE.CircleGeometry(r, 24), dial);
      const nd = new THREE.Mesh(new THREE.PlaneGeometry(0.008, r * 0.8).translate(0, r * 0.35, 0), needle);
      ring.position.set(x, 2.612, 4.944);
      face.position.set(x, 2.612, 4.942);
      nd.position.set(x, 2.612, 4.938);
      face.rotation.y = nd.rotation.y = Math.PI;
      nd.rotation.z = x < 0.5 ? 0.8 : -0.4;
      ci.add(ring, face, nd);
    }
    const column = new THREE.Group();
    column.position.set(0.55, 2.47, 4.8);
    column.rotation.x = 0.65;
    const wheel = new THREE.Group();
    wheel.name = 'swheel';
    const wk = new Kit();
    wk.add(M.black, new THREE.TorusGeometry(0.22, 0.026, 10, 36));
    wk.cyl(trim, 0.07, 0.08, 0.05, 0, 0, 0, Math.PI / 2, 0, 0, 16);
    for (const a of [-Math.PI / 2, Math.PI / 6, (Math.PI * 5) / 6]) wk.rod(trim, 0.018, [0, 0, 0], [Math.cos(a) * 0.21, Math.sin(a) * 0.21, 0]);
    wk.build(wheel, false);
    column.add(wheel);
    ci.add(column);
    ci.visible = false;
    this.body.add(ci);
  }

  private buildBed(M: MachineMats, low: boolean) {
    const bed = this.bed3;
    bed.position.set(0, TK.hinge.y, TK.hinge.z);
    const L = TK.bedLen;
    const k = new Kit();
    k.box(M.yellow, 2.85, 0.14, L, 0, 0, L / 2, 0.04);
    k.box(M.bare, 2.56, 0.04, L - 0.3, 0, 0.085, L / 2 - 0.05, 0.01); // scuffed floor liner
    for (const sx of [-1, 1]) {
      k.box(M.yellow, 0.09, 1.32, L - 0.1, sx * 1.34, 0.68, L / 2, 0.02);
      k.box(M.bare, 0.02, 1.2, L - 0.3, sx * 1.285, 0.68, L / 2, 0.005);
      // pressed vertical ribs, top rail and bottom sill
      for (let i = 0; i < 7; i++) k.box(M.yellow, 0.08, 1.2, 0.14, sx * 1.405, 0.68, 0.2 + (i * (L - 0.45)) / 6, 0.03);
      k.box(M.yellowDk, 0.2, 0.15, L + 0.08, sx * 1.37, 1.37, L / 2, 0.05).box(M.yellowDk, 0.14, 0.16, L, sx * 1.39, 0.06, L / 2, 0.04);
      for (let z = 0.5; z < L; z += 0.48) k.cyl(M.steel, 0.02, 0.02, 0.02, sx * 1.466, 0.06, z, 0, 0, Math.PI / 2, 6);
      // tailgate hinge ears and lower latch
      k.box(M.frame, 0.12, 0.26, 0.24, sx * 1.42, 1.3, 0.1, 0.04).cyl(M.steel, 0.055, 0.055, 0.22, sx * 1.44, 1.27, 0.02, 0, 0, Math.PI / 2);
      k.box(M.frame, 0.08, 0.2, 0.14, sx * 1.42, 0.2, 0.05, 0.02);
    }
    // headboard with cab guard
    k.box(M.yellow, 2.85, 1.66, 0.12, 0, 0.82, L - 0.08, 0.03).box(M.bare, 2.56, 1.45, 0.02, 0, 0.82, L - 0.15, 0.005);
    k.box(M.yellowDk, 2.92, 0.18, 0.26, 0, 1.64, L - 0.1, 0.05);
    for (const x of [-0.9, -0.3, 0.3, 0.9]) k.box(M.yellowDk, 0.12, 1.4, 0.06, x, 0.84, L + 0.0, 0.02);
    // underside: longitudinal beams and cross bearers
    for (const x of [-0.62, 0.62]) k.box(M.frame, 0.14, 0.2, L - 0.3, x, -0.14, L / 2, 0.02);
    for (let z = 0.4; z < L; z += 0.75) k.box(M.frame, 2.7, 0.12, 0.1, 0, -0.1, z, 0.02);
    k.box(M.frame, 0.7, 0.14, 0.35, 0, -0.12, 3.4, 0.03);
    k.build(bed);
    // reflective tape along both sides
    const tape = tapeMat(L);
    for (const sx of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.2, 0.09), tape);
      t.position.set(sx * 1.463, 0.075, L / 2);
      t.rotation.y = (sx * Math.PI) / 2;
      bed.add(t);
    }
    // tailgate (hinged at the top)
    const gt = this.gate;
    gt.position.set(0, 1.25, 0.02);
    const gk = new Kit();
    gk.box(M.yellow, 2.72, 1.1, 0.09, 0, -0.55, 0, 0.02);
    for (const y of [-0.06, -0.55, -1.05]) gk.box(M.yellowDk, 2.76, 0.11, 0.07, 0, y, -0.06, 0.025);
    for (const x of [-1.3, -0.45, 0.45, 1.3]) gk.box(M.yellowDk, 0.1, 1.06, 0.06, x, -0.55, -0.055, 0.02);
    gk.cyl(M.steel, 0.04, 0.04, 2.8, 0, 0.01, 0, 0, 0, Math.PI / 2);
    gk.build(gt);
    const gtape = tapeMat(2.5);
    const t = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.09), gtape);
    t.position.set(0, -1.05, -0.1);
    t.rotation.y = Math.PI;
    gt.add(t);
    bed.add(gt);
    // load: mounded soil with a few rocks on top
    this.heap = new THREE.Mesh(loadGeo(), surfMat(spoilSurface(), 0xa4835c));
    this.heap.castShadow = this.heap.receiveShadow = true;
    const rockM = surfMat(spoilSurface(), 0x8d7860);
    const rocks = new THREE.InstancedMesh(rockGeo(4, 1), rockM, low ? 10 : 26);
    const m4 = new THREE.Matrix4(), s4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), e = new THREE.Euler();
    for (let i = 0; i < rocks.count; i++) {
      const u = ((i * 0.618) % 1) - 0.5, v = ((i * 0.754 + 0.13) % 1) - 0.5;
      const r = 0.035 + ((i * 7) % 10) * 0.006;
      // unit-heap coordinates: the parent's scale is divided back out so stones stay round
      p.set(u * 0.7, (1 - Math.abs(u * 1.4) ** 2.2) * (1 - Math.abs(v * 1.64) ** 4) * 0.5 - 0.05, v * 0.82);
      q.setFromEuler(e.set(i, i * 2.1, i * 0.7));
      m4.makeRotationFromQuaternion(q).premultiply(s4.makeScale((r * 2) / 2.55, r * 1.3, (r * 2) / 5.4)).setPosition(p);
      rocks.setMatrixAt(i, m4);
    }
    this.heap.add(rocks);
    bed.add(this.heap);
    this.body.add(bed);
  }

  get fwd(): [number, number] {
    return fwdOf(this.yaw);
  }
  get left(): [number, number] {
    return rightOf(this.yaw);
  }
  get speed() {
    const [fx, fz] = this.fwd;
    return this.vx * fx + this.vz * fz;
  }
  bodyObb(): OBB {
    const [fx, fz] = this.fwd;
    const c = (TK.rear + TK.front) / 2;
    return { x: this.x + fx * c, z: this.z + fz * c, hw: TK.hw, hd: (TK.front - TK.rear) / 2, yaw: this.yaw };
  }
  /** centre of the bed floor (world xz) */
  bedCenter(): [number, number] {
    const [fx, fz] = this.fwd;
    const c = TK.hinge.z + TK.bedLen / 2;
    return [this.x + fx * c, this.z + fz * c];
  }
  /** world position of the tail edge */
  tail(): [number, number] {
    const [fx, fz] = this.fwd;
    return [this.x + fx * (TK.hinge.z - 0.3), this.z + fz * (TK.hinge.z - 0.3)];
  }
  /** a point on the bed rim, local (lx, lz) */
  bedPoint(lx: number, lz: number): [number, number, number] {
    const [fx, fz] = this.fwd;
    const [lfx, lfz] = this.left;
    const a = this.bed;
    // bed-local z -> truck z with the tilt, height from tilt
    const zz = TK.hinge.z + lz * Math.cos(a);
    const yy = this.y + TK.hinge.y + lz * Math.sin(a) + 1.3 * Math.cos(a);
    return [this.x + fx * zz + lfx * lx, yy, this.z + fz * zz + lfz * lx];
  }

  setBrake(on: boolean) {
    this.brakeMat.emissiveIntensity = on ? 2.4 : 0.15;
  }

  setView(cab: boolean) {
    this.cabOuter.visible = !cab;
    this.cabInside.visible = cab;
  }

  private updateBed() {
    const a = this.bed;
    this.bed3.rotation.x = -a;
    const lf = Math.max(0.0001, this.load);
    const h = lf * 1.75;
    this.heap.visible = this.load > 0.004;
    this.heap.scale.set(2.55, Math.max(0.02, h), TK.bedLen - 0.4);
    this.heap.position.set(0, 0.1 + h / 2, TK.bedLen / 2 - 0.05);
    this.gate.rotation.x = Math.min(1.2, Math.max(0, (a - 0.38) * 3.2));
    // telescopic hoist from the chassis (0,0.95,1.6) to the bed underside (z=3.4 along the bed)
    const bz = 3.4;
    const by = TK.hinge.y + bz * Math.sin(a) - 0.1 * Math.cos(a);
    const bzw = TK.hinge.z + bz * Math.cos(a) + 0.1 * Math.sin(a);
    const from = this.strutA.set(0, 0.95, 1.6);
    const d = this.strutD.set(0, by, bzw).sub(from);
    const len = d.length();
    d.divideScalar(len);
    const base = Math.min(len, 0.58);
    for (let i = 0; i < this.stages.length; i++) {
      const st = this.stages[i];
      const l = base + ((len - base) * i) / (this.stages.length - 1);
      st.scale.y = l;
      st.quaternion.setFromUnitVectors(this.up, d);
      st.position.copy(from).addScaledVector(d, l / 2);
    }
    this.strutEnds[0].position.copy(from);
    this.strutEnds[1].position.copy(from).addScaledVector(d, len);
  }

  /** copy state to the meshes */
  sync(dt: number, steerWheelAngle: number) {
    const g = this.group;
    g.position.set(this.x, this.vy, this.z);
    g.rotation.y = this.yaw;
    g.rotation.x = -this.pitch;
    const flip = Math.sin(this.rollOver * Math.PI * 0.5) * 1.45 * this.rollSign;
    g.rotation.z = this.roll + flip;
    this.updateBed();
    const sp = this.speed;
    this.spin += (sp * dt) / 0.66;
    for (const w of this.wheels) w.rotation.x = this.spin;
    for (const s of this.steerWheels) s.rotation.y = this.steer;
    const sw = this.cabInside.getObjectByName('swheel');
    if (sw) sw.rotation.z = -steerWheelAngle * 2.4;
  }

  dispose() {
    this.headlight.dispose();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const list = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const x of list) x.dispose();
    });
    for (const x of Object.values(this.mats)) x.dispose();
  }
}
