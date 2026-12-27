import * as THREE from 'three';
import { JIB_Y, KINDS, type BlockSpec, type Crane2Spec, type KindId, type LevelDef } from './levels';
import { buildCrane, type CraneRig } from './crane';
import { labelTexture } from './textures';
import { buildBuilding, buildContainer, buildGround, buildStaging, buildSurroundings } from './site';

export { buildHookBlock, type CraneRig } from './crane';
export { buildLoadMesh, buildWorker } from './loads';

export interface Solid { minx: number; maxx: number; miny: number; maxy: number; minz: number; maxz: number }

export const PAD_COLORS = [0xff5a5a, 0x4fc3ff, 0xffd24a, 0x6dff7a, 0xd98cff, 0xff9a3c];
export const cssHex = (c: number) => '#' + c.toString(16).padStart(6, '0');

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function loadHalf(kind: KindId, yaw: number) {
  const k = KINDS[kind];
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  return V((c * k.w + s * k.d) / 2, k.h / 2, (s * k.w + c * k.d) / 2);
}

// ------------------------------------------------------------------ world
export interface PadVis { group: THREE.Group; ring: THREE.Mesh; disc: THREE.Mesh; beam: THREE.Mesh; mats: THREE.Material[] }

export class CraneWorld {
  group = new THREE.Group();
  solids: Solid[] = [];
  rig!: CraneRig;
  pads: PadVis[] = [];
  crane2Rig?: CraneRig;
  blockSolid = new Map<BlockSpec, Solid>();

  constructor(readonly level: LevelDef, accent: number, quality: 'low' | 'high', rngf: () => number) {
    const shadows = quality === 'high';
    const low = !shadows;
    buildGround(this.group, level, low);
    buildSurroundings(this.group, level, low, rngf);
    // player crane
    this.rig = buildCrane(accent, { mastH: JIB_Y - 1.2, jibY: JIB_Y, jibLen: 40, backLen: 13, cab: true, low }, shadows);
    this.group.add(this.rig.group);
    this.solids.push({ minx: -1.3, maxx: 1.3, miny: 0, maxy: JIB_Y - 1, minz: -1.3, maxz: 1.3 });

    // buildings & containers
    for (const b of level.blocks) {
      if (b.kind === 'building') buildBuilding(this.group, b, level.blocks, shadows, low);
      else buildContainer(this.group, b, shadows, low);
      const s: Solid = { minx: b.x - b.w / 2, maxx: b.x + b.w / 2, miny: 0, maxy: b.h, minz: b.z - b.d / 2, maxz: b.z + b.d / 2 };
      this.solids.push(s);
      this.blockSolid.set(b, s);
    }
    // second (static) crane
    const c2 = level.crane2;
    if (c2) this.buildCrane2(c2, accent, shadows);

    // pads
    level.loads.forEach((l) => {
      const p = level.pads[l.pad];
      const color = PAD_COLORS[level.loads.indexOf(l) % PAD_COLORS.length];
      const g = new THREE.Group();
      g.position.set(p.x, p.y + 0.04, p.z);
      const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(level.tol - 0.18, level.tol, 40), ringMat);
      ring.rotation.x = -Math.PI / 2;
      const discMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
      const disc = new THREE.Mesh(new THREE.CircleGeometry(level.tol - 0.18, 32), discMat);
      disc.rotation.x = -Math.PI / 2;
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 10), ringMat);
      dot.rotation.x = -Math.PI / 2;
      dot.position.y = 0.01;
      const beamMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 40, 6, 1, true), beamMat);
      beam.position.y = 20;
      g.add(ring, disc, dot, beam);
      this.group.add(g);
      this.pads.push({ group: g, ring, disc, beam, mats: [ringMat, discMat, beamMat] });
    });
    buildStaging(this.group, level, shadows);
  }

  private buildCrane2(c2: Crane2Spec, accent: number, shadows: boolean) {
    const col = accent === 0xf2c200 ? 0xd8d8d0 : 0xf2c200;
    const jy = c2.mastH + 1.2;
    const rig = buildCrane(col, { mastH: c2.mastH, jibY: jy, jibLen: c2.jibLen, backLen: c2.backLen, cab: false, low: !shadows }, shadows);
    rig.group.position.set(c2.x, 0, c2.z);
    rig.slew.rotation.y = 0; // jib along +x
    rig.trolley.position.x = c2.jibLen * 0.7;
    this.group.add(rig.group);
    this.crane2Rig = rig;
    this.solids.push({ minx: c2.x - 1.3, maxx: c2.x + 1.3, miny: 0, maxy: jy, minz: c2.z - 1.3, maxz: c2.z + 1.3 });
    this.solids.push({ minx: c2.x - c2.backLen, maxx: c2.x + c2.jibLen, miny: jy - 2.2, maxy: jy + 1.2, minz: c2.z - 1.0, maxz: c2.z + 1.0 });
  }
}

export function makeLabelSprite(text: string, color: number, size: number) {
  const mat = new THREE.SpriteMaterial({ map: labelTexture(text, cssHex(color)), depthTest: false, transparent: true, toneMapped: false });
  const s = new THREE.Sprite(mat);
  s.scale.set(size, size, 1);
  s.renderOrder = 10;
  return s;
}
