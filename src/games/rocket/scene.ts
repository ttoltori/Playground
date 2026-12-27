/** RocketWorld: lights, sky, launcher, pump, windsock, spectators and in-world overlays. */
import * as THREE from 'three';
import { contactShadow, mat, rbox, skyDome, tuneSun } from '../../platform/gfx';
import { Baker } from './bake';
import { type LevelCfg, isWaterFn } from './levels';
import { person, ponyCar } from './people';
import { type Hazard, type Target } from './physics';
import { RocketModel, VS } from './rocketModel';
import { buildRiver, buildSchool, type SceneryUpdate } from './scenery';
import { buildTarget, type TargetKit, type TargetObj } from './targets';
import { bakedMats, bullseyeTexture, canvasTex, labelSprite, type BakedMats } from './textures';

export { RocketModel, VS };
export type { TargetObj };

export const FLAG_COLORS = [0xff5252, 0xffc107, 0x40c4ff, 0xb388ff, 0xff80ab];

const SUN = new THREE.Vector3(-0.42, 0.72, 0.55).normalize();
const PIVOT_Y = 0.9;
const PUMP = new THREE.Vector3(1.15, 0, 0.9);
/** distance of the frame's clamp below the pivot, measured along the launch tube */
const CLAMP = 0.75;

// ------------------------------------------------------------------ world
export class RocketWorld {
  readonly group = new THREE.Group();
  readonly rocket: RocketModel;
  readonly chute = new THREE.Group();
  private m: BakedMats;
  private kit: TargetKit;
  private sun: THREE.DirectionalLight;
  private launcher = new THREE.Group();
  private yoke = new THREE.Group();
  private yokeLegs = new THREE.Group();
  private yokeHead = new THREE.Group();
  private tube = new THREE.Group();
  private protractorNeedle = new THREE.Group();
  private hose: THREE.Mesh;
  private pumpHandle = new THREE.Group();
  private needle = new THREE.Group();
  private gaugeShown = 0;
  private cordLine: THREE.Line;
  private cordHandle = new THREE.Group();
  private sock = new THREE.Group();
  private sockCone = new THREE.Group();
  private targets: (TargetObj | null)[] = [];
  private hazards: THREE.Group[][] = [];
  private beacon: THREE.Mesh;
  private arrow: THREE.Mesh;
  readonly flags = new THREE.Group();
  readonly arc: THREE.Line;
  private arcN = 0;
  private arcMark: THREE.Mesh;
  readonly trail: THREE.Line;
  private trailN = 0;
  private aimLine: THREE.Line;
  private crowd: THREE.Group[] = [];
  private sceneryUpdate: SceneryUpdate;
  private marks: { wet: THREE.Mesh; ring: THREE.Mesh; t: number }[] = [];
  private markN = 0;
  private lastTime = 0;
  private flagPole = new THREE.CylinderGeometry(0.035, 0.045, 3, 8);
  private flagKnob = new THREE.SphereGeometry(0.09, 10, 8);
  private flagCloth = new THREE.PlaneGeometry(1.1, 0.7, 10, 3);
  private flagMats: THREE.Material[];
  private flagPoleMat = new THREE.MeshStandardMaterial({ color: 0xe8ebee, roughness: 0.25, metalness: 0.6 });
  private cur = -1;
  readonly water: (x: number, z: number) => boolean;
  private dir = new THREE.Vector3(0, 1, 0);
  private aimKey = '';

  constructor(private cfg: LevelCfg, private mobile: boolean, color: number) {
    const g = this.group;
    this.water = isWaterFn(cfg);
    const m = (this.m = bakedMats());
    this.kit = { m, mobile, bull: bullseyeTexture(mobile ? 512 : 1024) };

    // lights and sky
    g.add(new THREE.HemisphereLight(0xcfe4ff, 0x8a7a5c, 0.65));
    const sun = (this.sun = new THREE.DirectionalLight(0xfff0d4, 2.3));
    sun.position.copy(SUN).multiplyScalar(60);
    if (!mobile) tuneSun(sun, 22);
    g.add(sun, sun.target);
    const river = cfg.scenery === 'river';
    g.add(skyDome({ top: river ? 0x5d8fc4 : 0x2f74cc, horizon: cfg.fog, ground: 0x8d8a72, sunDir: SUN }));

    const kit = { g, m, mobile };
    this.sceneryUpdate = river ? buildRiver(kit, cfg) : buildSchool(kit, cfg);

    // launcher ---------------------------------------------------------------
    this.rocket = new RocketModel(color, mobile);
    this.buildLauncher();
    g.add(this.rocket.root);
    this.buildPump();
    this.hose = new THREE.Mesh(new THREE.BufferGeometry(), mat.rubber());
    this.hose.frustumCulled = false;
    this.hose.castShadow = true;
    g.add(this.hose);
    // release cord
    this.cordLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffd21e }));
    this.cordLine.frustumCulled = false;
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.18, 4, 10), mat.plastic(0xffd21e));
    grip.rotation.z = Math.PI / 2;
    grip.castShadow = true;
    this.cordHandle.add(grip);
    g.add(this.cordLine, this.cordHandle);
    this.pull(0);

    this.buildChute();
    this.buildWindsock();

    // pad crowd: classmates cheering on both sides
    const shirts = [0xe57373, 0x64b5f6, 0x81c784, 0xffd54f, 0xba68c8, 0x4db6ac];
    for (let i = 0; i < 6; i++) {
      const p = person(m, mobile, shirts[i]!, 0.78);
      p.position.set((i < 3 ? -1 : 1) * (6 + (i % 3) * 1.4), 0, 2 + (i % 2) * 1.5);
      p.rotation.y = Math.PI + (i < 3 ? 0.3 : -0.3);
      g.add(p);
      this.crowd.push(p);
    }
    const teacher = person(m, mobile, 0x8a6a52, 1.0, true);
    teacher.position.set(-9.5, 0, 3.5);
    teacher.rotation.y = Math.PI + 0.4;
    g.add(teacher, labelSpriteAt('선생님', -9.5, 2.5, 3.5));
    this.crowd.push(teacher);

    // aim line, arc, trail, markers
    this.aimLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0, 0.05, -90)]), new THREE.LineDashedMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, dashSize: 1, gapSize: 1.2 }));
    this.aimLine.computeLineDistances();
    this.aimLine.frustumCulled = false;
    g.add(this.aimLine);
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(200 * 3), 3));
    this.arc = new THREE.Line(arcGeo, new THREE.LineDashedMaterial({ color: 0xfff176, transparent: true, opacity: 0.85, dashSize: 0.7, gapSize: 0.5, toneMapped: false }));
    this.arc.frustumCulled = false;
    this.arc.visible = false;
    g.add(this.arc);
    this.arcMark = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.8, 28), new THREE.MeshBasicMaterial({ color: 0xfff176, side: THREE.DoubleSide, transparent: true, opacity: 0.85, toneMapped: false }));
    this.arcMark.rotation.x = -Math.PI / 2;
    this.arcMark.visible = false;
    g.add(this.arcMark);
    const trGeo = new THREE.BufferGeometry();
    trGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(900 * 3), 3));
    this.trail = new THREE.Line(trGeo, new THREE.LineBasicMaterial({ color: 0xd8f1ff, transparent: true, opacity: 0.45 }));
    this.trail.frustumCulled = false;
    g.add(this.trail);
    g.add(this.flags);
    this.flagCloth.translate(0.55, 0, 0);
    this.flagMats = FLAG_COLORS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, side: THREE.DoubleSide, emissive: c, emissiveIntensity: 0.12 }));
    this.buildImpactMarks();

    // beacon on the current target
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 40, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffeb3b, transparent: true, opacity: 0.22, depthWrite: false, fog: false, toneMapped: false }));
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.6, 20), new THREE.MeshBasicMaterial({ color: 0xffd814, toneMapped: false }));
    this.arrow.rotation.x = Math.PI;
    g.add(this.beacon, this.arrow);
    this.setAim(0, Math.PI / 4);
  }

  // -------------------------------------------------------------- props
  /** PVC pipe launcher: ground frame, adjustable clamp, release collar and a protractor */
  private buildLauncher() {
    const { m, mobile } = this;
    const seg = mobile ? 10 : 18;
    const PVC = 0xdfe3e6;
    const FIT = 0xaab2ba;
    const L = this.launcher;
    this.group.add(L);
    const b = new Baker();
    const knuckle = new THREE.SphereGeometry(0.052, seg, 8);
    for (const x of [-0.34, 0.34]) {
      b.rod(m.gloss, [x, 0.045, -0.45], [x, 0.045, 1.05], 0.038, PVC, seg);
      for (const z of [-0.45, 0.35, 1.05]) b.add(m.gloss, knuckle, { at: [x, 0.045, z], color: FIT });
    }
    for (const z of [-0.45, 0.35, 1.05]) b.rod(m.gloss, [-0.34, 0.045, z], [0.34, 0.045, z], 0.038, PVC, seg);
    for (const x of [-0.34, 0.34]) for (const z of [-0.45, 1.05]) b.rod(m.metal, [x, 0.1, z], [x * 1.15, -0.02, z], 0.012, 0x8a9098, 6);
    // protractor post
    b.rod(m.gloss, [-0.4, 0, 0], [-0.4, PIVOT_Y, 0], 0.022, PVC, seg);
    b.add(m.chrome, new THREE.CylinderGeometry(0.03, 0.03, 0.06, 12), { at: [-0.39, PIVOT_Y, 0], rot: [0, 0, Math.PI / 2], color: 0xd5d9de });
    b.build(L);
    knuckle.dispose();

    const face = canvasTex(256, 256, (c) => {
      c.translate(16, 240);
      c.fillStyle = '#f6f1de';
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 224, -Math.PI / 2, 0);
      c.fill();
      c.strokeStyle = c.fillStyle = '#1c2630';
      c.lineWidth = 3;
      c.font = 'bold 22px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (let d = 0; d <= 90; d += 5) {
        const a = (-d * Math.PI) / 180;
        const r0 = d % 15 ? 205 : 188;
        c.beginPath();
        c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        c.lineTo(Math.cos(a) * 222, Math.sin(a) * 222);
        c.stroke();
        if (d % 15 === 0 && d > 0 && d < 90) c.fillText(String(d), Math.cos(a) * 160, Math.sin(a) * 160);
      }
      c.strokeStyle = '#c62828';
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(Math.cos(-Math.PI / 4) * 130, Math.sin(-Math.PI / 4) * 130);
      c.stroke();
    });
    const R = 0.36;
    const pro = new THREE.Group();
    pro.position.set(-0.42, PIVOT_Y, 0);
    pro.rotation.y = 0.55;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(R * (256 / 224), R * (256 / 224)), new THREE.MeshStandardMaterial({ map: face, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.45 }));
    const half = R * (256 / 224) / 2;
    const off = R * (16 / 224);
    plate.rotation.y = Math.PI / 2;
    plate.position.set(0, half - off, -half + off);
    plate.castShadow = true;
    pro.add(plate);
    const needle = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.014, R * 0.92), mat.paint(0x111418));
    needle.position.set(0.008, 0, -R * 0.46);
    this.protractorNeedle.add(needle);
    pro.add(this.protractorNeedle);
    L.add(pro);

    // tube (local +y = launch direction, origin 0.5 m below the pivot)
    const t = new Baker();
    const along = (r: number, y0: number, y1: number, mm: THREE.Material, color: number) => t.rod(mm, [0, y0, 0], [0, y1, 0], r, color, seg);
    along(0.026, -0.12, 0.45, m.gloss, PVC);
    along(0.046, -0.45, -0.17, m.gloss, PVC);
    along(0.056, -0.46, -0.41, m.gloss, FIT);
    along(0.052, -0.17, -0.11, m.chrome, 0xc9a552);
    along(0.06, -0.135, -0.12, m.chrome, 0xb89344);
    along(0.053, -0.3, -0.26, m.chrome, 0xd5d9de);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      t.rod(m.gloss, [Math.cos(a) * 0.05, -0.17, Math.sin(a) * 0.05], [Math.cos(a) * 0.044, -0.07, Math.sin(a) * 0.044], 0.006, 0xf2f2ee, 5);
    }
    t.add(m.chrome, new THREE.TorusGeometry(0.035, 0.007, 6, 14), { at: [-0.075, -0.14, 0], rot: [Math.PI / 2, 0, 0], color: 0xd5d9de });
    t.add(m.gloss, new THREE.SphereGeometry(0.055, seg, 10), { at: [0, -0.45, 0], color: FIT });
    t.build(this.tube);
    L.add(this.tube);

    // yoke: two adjustable legs and the clamp head
    const legs = new Baker();
    for (const x of [-0.2, 0.2]) legs.rod(m.gloss, [x, 0, 0], [x, 1, 0], 0.03, PVC, seg);
    legs.build(this.yokeLegs);
    const head = new Baker();
    head.rod(m.gloss, [-0.22, 0, 0], [0.22, 0, 0], 0.032, FIT, seg);
    for (const x of [-0.2, 0.2]) head.add(m.chrome, new THREE.CylinderGeometry(0.038, 0.038, 0.03, 10), { at: [x * 1.14, 0, 0], rot: [0, 0, Math.PI / 2], color: 0xd5d9de });
    head.add(m.gloss, new THREE.TorusGeometry(0.052, 0.018, 8, seg), { rot: [Math.PI / 2, 0, 0], color: 0x2a2e33 });
    head.build(this.yokeHead);
    this.yoke.add(this.yokeLegs, this.yokeHead);
    L.add(this.yoke);

    const sh = contactShadow(1.3, 2.1, 0.4);
    sh.position.set(0, 0.03, 0.3);
    L.add(sh);
  }

  /** bicycle pump with a working pressure gauge */
  private buildPump() {
    const { m, mobile, cfg } = this;
    const seg = mobile ? 12 : 20;
    const pump = new THREE.Group();
    pump.position.copy(PUMP);
    const b = new Baker();
    const plate = rbox(1, 1, 1, 0.2);
    b.add(m.metal, plate, { at: [0, 0.02, 0], scale: [0.56, 0.035, 0.12], color: 0x30363c });
    for (const s of [-1, 1]) {
      b.add(m.matte, plate, { at: [s * 0.2, 0.045, 0.02], scale: [0.16, 0.02, 0.17], color: 0x1b1d20 });
      b.rod(m.metal, [s * 0.14, 0.04, 0], [0, 0.22, 0], 0.014, 0x30363c, 6);
    }
    b.add(m.gloss, new THREE.CylinderGeometry(0.062, 0.062, 0.68, seg), { at: [0, 0.38, 0], color: 0xc6282c });
    b.add(m.matte, new THREE.CylinderGeometry(0.072, 0.072, 0.07, seg), { at: [0, 0.07, 0], color: 0x202327 });
    b.add(m.matte, new THREE.CylinderGeometry(0.074, 0.068, 0.07, seg), { at: [0, 0.74, 0], color: 0x202327 });
    for (const y of [0.16, 0.66]) b.add(m.chrome, new THREE.CylinderGeometry(0.066, 0.066, 0.015, seg), { at: [0, y, 0], color: 0xd5d9de });
    b.add(m.chrome, new THREE.CylinderGeometry(0.022, 0.022, 0.09, 8), { at: [-0.085, 0.09, 0], rot: [0, 0, Math.PI / 2], color: 0xc9a552 });
    b.rod(m.metal, [0, 0.45, 0.05], [0, 0.56, 0.11], 0.015, 0x30363c, 8);
    b.build(pump);

    const h = new Baker();
    h.rod(m.chrome, [0, 0, 0], [0, 0.6, 0], 0.017, 0xe0e4e8, 10);
    h.rod(m.metal, [-0.17, 0.62, 0], [0.17, 0.62, 0], 0.024, 0x30363c, 10);
    for (const s of [-1, 1]) h.add(m.matte, new THREE.CapsuleGeometry(0.035, 0.09, 4, 10), { at: [s * 0.14, 0.62, 0], rot: [0, 0, Math.PI / 2], color: 0x16181a });
    h.build(this.pumpHandle);
    this.pumpHandle.position.y = 0.75;
    pump.add(this.pumpHandle);
    plate.dispose();

    const max = cfg.gaugeMax;
    const dial = canvasTex(256, 256, (c) => {
      c.translate(128, 128);
      c.fillStyle = '#f7f6f0';
      c.beginPath();
      c.arc(0, 0, 128, 0, 6.3);
      c.fill();
      const ang = (v: number) => Math.PI * 0.75 + (v / max) * Math.PI * 1.5;
      c.strokeStyle = '#d32f2f';
      c.lineWidth = 16;
      c.beginPath();
      c.arc(0, 0, 108, ang(cfg.red), ang(max));
      c.stroke();
      c.strokeStyle = c.fillStyle = '#161b20';
      c.font = 'bold 24px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (let v = 0; v <= max; v += 5) {
        const a = ang(v);
        c.lineWidth = v % 20 ? 3 : 6;
        const r0 = v % 20 ? 102 : 92;
        c.beginPath();
        c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        c.lineTo(Math.cos(a) * 114, Math.sin(a) * 114);
        c.stroke();
        if (v % 20 === 0) c.fillText(String(v), Math.cos(a) * 70, Math.sin(a) * 70);
      }
      c.fillText('psi', 0, 46);
    });
    const gauge = new THREE.Group();
    gauge.position.set(0, 0.57, 0.13);
    gauge.rotation.x = -0.35;
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.05, 28), mat.plastic(0x23272b));
    can.rotation.x = Math.PI / 2;
    can.castShadow = true;
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.11, 32), new THREE.MeshStandardMaterial({ map: dial, roughness: 0.35, emissive: 0xffffff, emissiveMap: dial, emissiveIntensity: 0.18 }));
    face.position.z = 0.027;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.117, 0.011, 8, 32), mat.chrome());
    rim.position.z = 0.028;
    const nm = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.11, 0.004), mat.paint(0xc21d1d));
    nm.position.y = 0.035;
    this.needle.add(nm);
    this.needle.position.z = 0.032;
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), mat.chrome());
    pin.position.z = 0.032;
    gauge.add(can, face, rim, this.needle, pin);
    pump.add(gauge);
    const sh = contactShadow(0.8, 0.45, 0.4);
    sh.position.y = 0.032;
    pump.add(sh);
    this.group.add(pump);
    this.setGauge(0);
  }

  private buildChute() {
    const { mobile } = this;
    const gores = canvasTex(256, 64, (c) => {
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i % 2 ? '#f4f1ea' : '#f2622d';
        c.fillRect(i * 32, 0, 32, 64);
        c.fillStyle = 'rgba(60,30,20,0.35)';
        c.fillRect(i * 32, 0, 2, 64);
      }
      c.fillStyle = 'rgba(60,30,20,0.3)';
      c.fillRect(0, 56, 256, 3);
    });
    const geo = new THREE.SphereGeometry(1.0, mobile ? 24 : 48, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      // scalloped hem and bulging gores
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const low = 1 - p.getY(i);
      const k = 1 + Math.abs(Math.sin(a * 4)) * 0.09 * low;
      p.setXYZ(i, p.getX(i) * k, p.getY(i) + Math.abs(Math.sin(a * 4)) * 0.08 * low * low, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    const canopy = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: gores, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x3a1a10 }));
    canopy.castShadow = true;
    this.chute.add(canopy);
    const lines = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(Array.from({ length: 8 }, (_, i) => [new THREE.Vector3(Math.cos((i * Math.PI) / 4), 0, Math.sin((i * Math.PI) / 4)), new THREE.Vector3(0, -1.6, 0)]).flat()),
      new THREE.LineBasicMaterial({ color: 0xf0f0f0 }),
    );
    this.chute.add(lines);
    this.chute.visible = false;
    this.group.add(this.chute);
  }

  private buildWindsock() {
    const { m, mobile, group: g } = this;
    const b = new Baker();
    b.rod(m.metal, [-5, 0, 1.5], [-5, 4.25, 1.5], 0.05, 0xd8dce0, 10);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      b.rod(m.metal, [-5 + Math.cos(a) * 1.1, 0, 1.5 + Math.sin(a) * 1.1], [-5, 2.8, 1.5], 0.008, 0x6a7078, 4);
    }
    b.add(m.concrete, new THREE.CylinderGeometry(0.25, 0.3, 0.12, 16), { at: [-5, 0.06, 1.5], color: 0x9a968c, wuv: true });
    b.build(g);
    this.sock.position.set(-5, 4.2, 1.5);
    const stripe = [0xff5722, 0xffffff, 0xff5722, 0xffffff];
    stripe.forEach((c, i) => {
      const fabric = mat.fabric(c, { side: THREE.DoubleSide, repeat: 4 });
      fabric.emissive.set(c).multiplyScalar(0.18);
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.42 - i * 0.07, 0.5 - i * 0.07, 0.55, mobile ? 10 : 18, 1, true), fabric);
      seg.position.y = 0.28 + i * 0.55;
      seg.castShadow = true;
      this.sockCone.add(seg);
    });
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 6, 24), mat.chrome());
    mouth.rotation.x = Math.PI / 2;
    this.sockCone.add(mouth);
    this.sockCone.rotation.z = -Math.PI / 2;
    this.sock.add(this.sockCone);
    g.add(this.sock);
  }

  private buildImpactMarks() {
    const blot = canvasTex(128, 128, (c) => {
      for (let i = 0; i < 70; i++) {
        const a = i * 2.39996;
        const d = Math.sqrt(i / 70) * 52;
        const r = 4 + ((i * 7) % 11);
        c.fillStyle = 'rgba(255,255,255,0.45)';
        c.beginPath();
        c.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, r, 0, 6.3);
        c.fill();
      }
    });
    for (let i = 0; i < 6; i++) {
      const wet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: blot, color: 0x3c2f22, transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 36), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      wet.rotation.x = ring.rotation.x = -Math.PI / 2;
      wet.visible = ring.visible = false;
      wet.renderOrder = 2;
      this.group.add(wet, ring);
      this.marks.push({ wet, ring, t: 9 });
    }
  }

  /** impact: a spreading ripple and, on land, a damp patch that stays */
  splash(x: number, y: number, z: number, size: number, wet = true) {
    const m = this.marks[this.markN++ % this.marks.length]!;
    m.t = 0;
    m.wet.position.set(x, y + 0.07, z);
    m.wet.scale.set(size, size, 1);
    m.wet.visible = wet;
    m.ring.position.set(x, y + 0.09, z);
    m.ring.visible = true;
  }

  // -------------------------------------------------------------- targets
  ensureTarget(i: number, t: Target, hazards: Hazard[]) {
    if (this.targets[i]) return;
    const o = buildTarget(t, this.kit, i);
    this.targets[i] = o;
    this.group.add(o.group);
    this.hazards[i] = hazards.map((h) => {
      const m = h.kind === 'pony' ? ponyCar(this.m, this.mobile) : h.kind === 'teacher' ? person(this.m, this.mobile, 0x7a5a48, 1.05, true) : person(this.m, this.mobile, 0xef5350, 0.8);
      m.position.set(h.x, 0, h.z);
      m.rotation.y = h.kind === 'pony' ? Math.PI / 2 + 0.2 : Math.PI;
      m.visible = false;
      this.group.add(m);
      return m;
    });
  }
  setCurrent(i: number, t: Target) {
    this.cur = i;
    this.targets.forEach((o, k) => {
      if (o) o.group.visible = k <= i;
    });
    this.hazards.forEach((hs, k) => hs.forEach((m) => (m.visible = k === i)));
    this.beacon.position.set(t.x, 20, t.z);
    this.arrow.position.set(t.x, t.top + 5, t.z);
  }
  hazardMesh(i: number, k: number) {
    return this.hazards[i]?.[k];
  }
  updateTargets(time: number) {
    this.targets.forEach((o) => o?.update(time));
    const t = this.cur;
    if (t >= 0 && this.targets[t]) {
      const p = this.targets[t]!.group.position;
      this.beacon.position.x = p.x;
      this.arrow.position.x = p.x;
      this.arrow.position.y = (this.arrow.position.y * 0 + 5.2) + Math.sin(time * 4) * 0.5;
    }
    const dt = Math.min(0.1, Math.max(0, time - this.lastTime));
    this.lastTime = time;
    this.sceneryUpdate(time);
    const cp = this.flagCloth.attributes.position!;
    for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 5 - time * 7) * 0.09 * (cp.getX(i) / 1.1));
    cp.needsUpdate = true;
    this.flagCloth.computeVertexNormals();
    for (const k of this.marks) {
      if (!k.ring.visible) continue;
      k.t += dt;
      const s = k.wet.scale.x * (0.3 + k.t * 1.8);
      k.ring.scale.set(s, s, 1);
      (k.ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.7 - k.t * 0.8);
      if (k.t > 0.9) k.ring.visible = false;
    }
  }
  currentGroup() {
    return this.targets[this.cur]?.group ?? null;
  }
  showBeacon(v: boolean) {
    this.beacon.visible = v;
    this.arrow.visible = v;
  }

  // -------------------------------------------------------------- launcher
  setAim(yaw: number, pitch: number) {
    const key = yaw + ',' + pitch;
    if (key !== this.aimKey) {
      this.aimKey = key;
      this.applyAim(yaw, pitch);
    }
    if (this.rocketOnPad) this.restRocketOnPad();
  }
  private applyAim(yaw: number, pitch: number) {
    const c = Math.cos(pitch);
    const sn = Math.sin(pitch);
    const d = this.dir.set(Math.sin(yaw) * c, sn, -Math.cos(yaw) * c);
    this.launcher.rotation.y = -yaw;
    this.tube.position.set(0, PIVOT_Y - sn * 0.5, c * 0.5);
    this.tube.rotation.x = pitch - Math.PI / 2;
    const clampY = PIVOT_Y - sn * CLAMP;
    this.yoke.position.z = c * CLAMP;
    this.yokeLegs.scale.y = Math.max(0.05, clampY);
    this.yokeHead.position.y = clampY;
    this.yokeHead.rotation.x = pitch - Math.PI / 2;
    this.protractorNeedle.rotation.x = pitch;
    // cord from the release collar to a handle at the camera side
    this.cordBase.set(0, PIVOT_Y, 0).addScaledVector(d, -0.64);
    this.updateCord();
    // hose from the pump to the foot of the tube
    const a = new THREE.Vector3(PUMP.x - 0.13, 0.09, PUMP.z);
    const end = new THREE.Vector3(0, PIVOT_Y, 0).addScaledVector(d, -0.96);
    end.y = Math.max(0.05, end.y);
    const curve = new THREE.CatmullRomCurve3([
      a,
      new THREE.Vector3(a.x - 0.25, 0.03, a.z + 0.12),
      new THREE.Vector3((a.x + end.x) / 2, 0.03, Math.max(a.z, end.z) + 0.3),
      new THREE.Vector3(end.x + 0.16, 0.04, end.z + 0.14),
      end,
    ]);
    this.hose.geometry.dispose();
    this.hose.geometry = new THREE.TubeGeometry(curve, this.mobile ? 24 : 48, 0.019, this.mobile ? 5 : 8);
    this.aimLine.rotation.y = -yaw;
  }
  private cordBase = new THREE.Vector3();
  private cordPull = 0;
  rocketOnPad = true;
  private updateCord() {
    const h = this.cordHandle.position.set(-0.9, 0.06, 3.2 + this.cordPull);
    const a = this.cordLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    a.setXYZ(0, this.cordBase.x, this.cordBase.y, this.cordBase.z);
    a.setXYZ(1, h.x, h.y, h.z);
    a.needsUpdate = true;
  }
  pull(v: number) {
    this.cordPull = v;
    this.updateCord();
  }
  restRocketOnPad() {
    this.rocketOnPad = true;
    this.rocket.root.position.set(0, PIVOT_Y, 0);
    this.rocket.orient(this.dir.x, this.dir.y, this.dir.z);
    this.rocket.root.visible = true;
  }
  /** move the pump gauge needle toward `psi` */
  setGauge(psi: number) {
    this.gaugeShown += (psi - this.gaugeShown) * 0.25;
    const f = Math.max(0, Math.min(1, this.gaugeShown / this.cfg.gaugeMax));
    this.needle.rotation.z = Math.PI * 0.75 - f * Math.PI * 1.5;
  }
  /** keep the (small, sharp) shadow map centred on what the camera looks at */
  focus(x: number, z: number) {
    if (this.mobile) return;
    const sx = Math.round(x * 2) / 2;
    const sz = Math.round(z * 2) / 2;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.copy(SUN).multiplyScalar(60).add(this.sun.target.position);
  }
  get aimDir() {
    return this.dir;
  }
  setPump(phase: number) {
    this.pumpHandle.position.y = 0.75 - 0.3 * (0.5 + 0.5 * Math.sin(phase));
  }
  setWind(wx: number, wz: number) {
    const s = Math.hypot(wx, wz);
    this.sock.rotation.y = Math.atan2(-wz, wx);
    const lift = Math.min(1, s / 6);
    this.sockCone.rotation.z = -Math.PI / 2 - (1 - lift) * 1.15 + Math.sin(performance.now() / 120) * 0.04 * lift;
  }
  setChute(on: boolean, open: number, x: number, y: number, z: number) {
    this.chute.visible = on;
    if (!on) return;
    const s = 0.2 + 0.8 * open;
    this.chute.scale.set(s * 1.1, s * (0.6 + 0.4 * open), s * 1.1);
    this.chute.position.set(x, y + 1.6 * s * VS * 0.55, z);
  }

  // -------------------------------------------------------------- overlays
  setArc(points: number[] | null, landing: [number, number] | null) {
    if (!points || points.length < 6) {
      this.arc.visible = false;
      this.arcMark.visible = false;
      return;
    }
    const n = Math.min(200, points.length / 3);
    const a = this.arc.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) a.setXYZ(i, points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!);
    this.arc.geometry.setDrawRange(0, n);
    a.needsUpdate = true;
    this.arc.computeLineDistances();
    this.arcN = n;
    this.arc.visible = true;
    if (landing) {
      this.arcMark.position.set(landing[0], 0.08, landing[1]);
      this.arcMark.visible = true;
    }
  }
  get arcCount() {
    return this.arcN;
  }
  showAim(v: boolean) {
    this.aimLine.visible = v;
  }
  clearTrail() {
    this.trailN = 0;
    this.trail.geometry.setDrawRange(0, 0);
  }
  pushTrail(x: number, y: number, z: number) {
    if (this.trailN >= 900) return;
    const a = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
    a.setXYZ(this.trailN++, x, y, z);
    a.needsUpdate = true;
    this.trail.geometry.setDrawRange(0, this.trailN);
  }
  addFlag(n: number, x: number, z: number, y = 0, burst = false) {
    const f = new THREE.Group();
    const pole = new THREE.Mesh(this.flagPole, this.flagPoleMat);
    pole.position.y = 1.5;
    const knob = new THREE.Mesh(this.flagKnob, this.flagPoleMat);
    knob.position.y = 3.05;
    const cloth = new THREE.Mesh(this.flagCloth, this.flagMats[(n - 1) % FLAG_COLORS.length]!);
    cloth.position.set(0, 2.6, 0);
    pole.castShadow = cloth.castShadow = true;
    f.add(pole, knob, cloth);
    const s = labelSprite(burst ? '펑' : String(n), '#fff', 1.7);
    s.position.set(0.55, 3.5, 0);
    f.add(s);
    f.position.set(x, y, z);
    // the burst marker would stand right in front of the pad camera: draw it small and off to the side
    if (burst) {
      f.scale.setScalar(0.45);
      f.position.set(x - 1.3, y, z - 1.8);
    }
    this.flags.add(f);
    return f;
  }
  clearFlags() {
    while (this.flags.children.length) this.flags.remove(this.flags.children[0]!);
  }
  crowdHop(t: number) {
    this.crowd.forEach((p, i) => (p.position.y = Math.max(0, Math.sin(t * 9 + i * 1.7)) * 0.25));
  }
  crowdRest() {
    this.crowd.forEach((p) => (p.position.y = 0));
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      for (const mm of Array.isArray(mat) ? mat : mat ? [mat] : []) {
        const t = mm as THREE.MeshStandardMaterial;
        for (const tex of [t.map, t.normalMap, t.roughnessMap, t.metalnessMap, t.emissiveMap]) tex?.dispose();
        mm.dispose();
      }
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
    });
    this.sun.shadow.dispose();
    this.flagPole.dispose();
    this.flagKnob.dispose();
    this.flagCloth.dispose();
    this.flagPoleMat.dispose();
    this.flagMats.forEach((m) => m.dispose());
    this.kit.bull.dispose();
    Object.values(this.m).forEach((m) => m.dispose());
  }
}

function labelSpriteAt(text: string, x: number, y: number, z: number) {
  const s = labelSprite(text, '#ffe9a8', 2.2);
  s.position.set(x, y, z);
  return s;
}
