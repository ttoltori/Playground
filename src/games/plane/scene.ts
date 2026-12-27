import * as THREE from 'three';
import { contactShadow, mat, pbr, rbox, skyDome, surfaces } from '../../platform/gfx';
import { Batch, V, canvasTex, chalkLineTex, chalkTextTex, labelTex, rod, sandSurface, surfMat } from './art';
import { fbm } from '../../platform/gfx';
import { makeSolids, makeTrees, type LevelCfg, type Solid, type ThrowEnv, type Tree } from './levels';
import type { Hazard } from './physics';
import { addSolid, buildHills, buildTrees, figure, newPeopleMaterial, yardMaterials, type Kid } from './scenery';

export { buildHand, buildPlane, type PlaneModel } from './model';
export type { Kid } from './scenery';

/** plane silhouette used as its soft shadow */
function planeShadowTex() {
  return canvasTex(128, 128, (g) => {
    g.filter = 'blur(4px)';
    g.fillStyle = '#000';
    g.fillRect(8, 42, 112, 24);
    g.fillRect(40, 96, 48, 14);
    g.fillRect(60, 12, 8, 100);
  });
}

/** bird with flappable wings: children[0]/[1] are the wings, named 'wl'/'wr' */
function bird(body: number, wing: number, span: number) {
  const g = new THREE.Group();
  const bm = new THREE.MeshStandardMaterial({ color: body, roughness: 0.7, map: surfaces.fabric().map });
  const wm = new THREE.MeshStandardMaterial({ color: wing, roughness: 0.7, side: THREE.DoubleSide, map: surfaces.fabric().map });
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.14);
  shape.quadraticCurveTo(span * 0.6, -0.2, span, -0.02);
  for (let i = 0; i < 4; i++) {
    shape.lineTo(span * (0.94 - i * 0.17), 0.08 + i * 0.035);
    shape.lineTo(span * (0.82 - i * 0.17), 0.08 + i * 0.03);
  }
  shape.lineTo(0, 0.16);
  const wg = new THREE.ShapeGeometry(shape, 8);
  wg.rotateX(Math.PI / 2);
  for (const s of [-1, 1]) {
    const w = new THREE.Group();
    const m = new THREE.Mesh(wg, wm);
    m.scale.x = s;
    w.add(m);
    w.name = s < 0 ? 'wl' : 'wr';
    g.add(w);
  }
  const b = new Batch();
  b.add(new THREE.SphereGeometry(0.13, 16, 12).scale(0.9, 0.85, 2), bm);
  b.add(new THREE.SphereGeometry(0.085, 14, 10), bm, 0, 0.07, -0.27);
  b.add(new THREE.ConeGeometry(0.03, 0.09, 8), bm, 0, 0.06, -0.38, -Math.PI / 2);
  b.add(rbox(0.16, 0.02, 0.22, 0.008), bm, 0, 0, 0.3);
  b.flush(g);
  return g;
}

export class SchoolWorld {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  private kids: Kid[] = [];
  private teacher: Kid;
  private teacherTape: THREE.Group;
  private tape: THREE.Mesh;
  private distLabel: THREE.Sprite;
  private flagCloth: THREE.Mesh;
  private sockPivot: THREE.Group;
  private sock: THREE.Mesh;
  private dust: THREE.Points;
  private dustPos: Float32Array;
  private dustSeed: Float32Array;
  private envGroup = new THREE.Group();
  private thermalViz: { mesh: THREE.Mesh; tex: THREE.Texture; birds: THREE.Group[]; r: number; x: number; z: number; up: boolean }[] = [];
  private ballMeshes = new Map<number, THREE.Object3D>();
  private cheerT = 0;
  private tapeT = 0;
  private tapeLen = 0;
  readonly solids: Solid[];
  readonly trees: Tree[];
  private shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private ballGeo!: THREE.BufferGeometry;
  private ballMat: THREE.Material;
  private pigeonProto: THREE.Group;
  private soarer: THREE.Group;

  constructor(readonly cfg: LevelCfg, mobile: boolean) {
    const g = this.group;
    this.solids = makeSolids(cfg);
    this.trees = makeTrees(cfg);
    const tz = cfg.treeZ;
    const storm = cfg.stormy;
    const M = yardMaterials();
    const batch = new Batch();

    // lights
    g.add(new THREE.HemisphereLight(storm ? 0xaab4cc : 0xcfe6ff, storm ? 0x6d6458 : 0xa88a5c, storm ? 0.75 : 0.55));
    this.sun = new THREE.DirectionalLight(storm ? 0xdde2ee : 0xffefce, storm ? 1.2 : 2.0);
    this.sun.position.set(-30, 60, 25);
    g.add(this.sun);

    // sky dome with clouds, distant hills
    const sky = skyDome({ top: storm ? 0x3f4862 : 0x2f74d0, horizon: cfg.fog, ground: 0x8f8a78, sunDir: this.sun.position, sunColor: storm ? 0x333333 : 0xfff0d0, radius: 520 });
    if (storm) {
      // heavy overcast: darker, denser clouds
      const sm = sky.material as THREE.ShaderMaterial;
      sm.fragmentShader = sm.fragmentShader.replace('vec3(1.0), smoothstep(0.55, 0.8, cl) * 0.75', 'vec3(0.3, 0.32, 0.4), smoothstep(0.32, 0.7, cl) * 0.9');
    }
    g.add(sky);
    buildHills(g, cfg.fog);

    // ground: grass, packed sand yard, road
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), pbr('grass', storm ? 0xb8c4a8 : 0xffffff, { repeat: 300 }));
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.03;
    g.add(grass);
    const ylen = 22 + Math.abs(tz) + 10;
    // subdivided so vertex colours can break up the texture tiling
    const yg = new THREE.PlaneGeometry(72, ylen, 48, Math.round(ylen / 1.6));
    const yp = yg.attributes.position!;
    const yuv = yg.attributes.uv!;
    const yc = new Float32Array(yp.count * 3);
    for (let i = 0; i < yp.count; i++) {
      const x = yp.getX(i);
      const y = yp.getY(i);
      yuv.setXY(i, x / 3.2, y / 3.2);
      const u = (x + 200) / 97;
      const v = (y + 200) / 97;
      const n = fbm(u, v, 9, 4, 5);
      const worn = Math.max(0, 1 - Math.abs(x) / 9) * 0.04;
      const k = 0.8 + n * 0.4 + worn;
      yc.set([k, k * (0.99 + n * 0.01), k * 0.98], i * 3);
    }
    yg.setAttribute('color', new THREE.BufferAttribute(yc, 3));
    const yard = new THREE.Mesh(yg, surfMat(sandSurface(), [1, 1], { vertexColors: true, color: storm ? 0xc4bcb0 : 0xe6ddd0, envMapIntensity: 0.45, normalScale: new THREE.Vector2(0.65, 0.65) }));
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(0, 0, 18 - ylen / 2);
    g.add(yard);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(500, 300), pbr('asphalt', 0xffffff, { repeat: [120, 72] }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, -0.015, tz - 7 - 150);
    g.add(road);

    // chalk lines + distance labels
    const chalk = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, envMapIntensity: 0.4, emissive: 0x555555, emissiveMap: map });
    const flat = (w: number, h: number, m: THREE.Material, x: number, y: number, z: number) => {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      t.rotation.x = -Math.PI / 2;
      t.position.set(x, y, z);
      g.add(t);
      return t;
    };
    const lineMat = chalk(chalkLineTex('#f6f4ea', 14));
    for (let d = 10; d < Math.abs(tz) - 4; d += 10) {
      flat(68, 0.24, lineMat, 0, 0.012, -d);
      const num = chalk(chalkTextTex(`${d}m`));
      for (const sx of [-1, 1]) flat(5, 2.5, num, sx * 13, 0.016, -d + 1.6);
    }
    flat(68, 0.5, chalk(chalkLineTex('#e23c32', 10)), 0, 0.02, 0);
    flat(6, 3, chalk(chalkTextTex('출발선', '#ffe640')), 5, 0.025, 1.9);

    // static solids
    for (const s of this.solids) addSolid(g, batch, M, s);

    // trees
    buildTrees(g, this.trees, storm, mobile);

    // banner + festival bunting behind the thrower
    const bt = labelTex('제32회 과학의 날 · 고무동력기 대회', '#fff', 'bold 54px "Black Han Sans", sans-serif', 1024, 150, '#c62828');
    const bg_ = new THREE.PlaneGeometry(22, 3.2, 44, 4);
    const bp = bg_.attributes.position!;
    for (let i = 0; i < bp.count; i++) bp.setZ(i, Math.sin(bp.getX(i) * 1.7) * 0.09 + Math.sin(bp.getX(i) * 0.6 + bp.getY(i)) * 0.07);
    bg_.computeVertexNormals();
    const banner = new THREE.Mesh(bg_, new THREE.MeshStandardMaterial({ map: bt, side: THREE.DoubleSide, roughness: 0.8, emissiveMap: bt, emissive: 0xffffff, emissiveIntensity: 0.18 }));
    banner.position.set(0, 4.2, 16.8);
    banner.rotation.y = Math.PI;
    g.add(banner);
    for (const sx of [-1, 1]) {
      batch.add(new THREE.CylinderGeometry(0.07, 0.09, 6.2, 12), M.steel, sx * 11.3, 3.1, 16.9);
      for (const y of [2.7, 5.7]) batch.add(rod(V(sx * 11.3, y, 16.9), V(sx * 10.9, y > 4 ? 5.75 : 2.65, 16.8), 0.015, 5), M.white);
    }
    const flagCols = [0xe53935, 0xfdd835, 0x1e88e5, 0x43a047, 0xffffff, 0xfb8c00];
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute([-0.4, 0, 0, 0.4, 0, 0, 0, -0.9, 0.08], 3));
    fg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0.5, 0], 2));
    fg.computeVertexNormals();
    const flags = new THREE.InstancedMesh(fg, mat.fabric(0xffffff, { side: THREE.DoubleSide }), 30);
    const fm = new THREE.Matrix4();
    const col = new THREE.Color();
    const fy = (x: number) => 7.05 - 0.9 * Math.cos((x / 26) * 1.5);
    for (let i = 0; i < 30; i++) {
      const x = -26 + i * 1.8;
      fm.makeTranslation(x, fy(x), 14);
      flags.setMatrixAt(i, fm);
      flags.setColorAt(i, col.set(flagCols[i % flagCols.length]!));
      batch.add(rod(V(x - 0.9, fy(x - 0.9), 14), V(x + 0.9, fy(x + 0.9), 14), 0.012, 4), M.white);
    }
    g.add(flags);
    for (const x of [-27, 27]) batch.add(new THREE.CylinderGeometry(0.06, 0.08, fy(x), 10), M.steel, x, fy(x) / 2, 14);

    // science-day table with spare kits, benches, water tap station (all clear of the flight line)
    const tx = -8.6;
    batch.add(rbox(2.4, 0.07, 0.9, 0.02), M.wood, tx, 0.72, 3, 0, 0, 0, 1);
    for (const dx of [-1.1, 1.1]) for (const dz of [-0.36, 0.36]) batch.add(rod(V(tx + dx, 0, 3 + dz), V(tx + dx, 0.72, 3 + dz), 0.025), M.darkSteel);
    for (let i = 0; i < 4; i++) {
      batch.add(rbox(0.42, 0.06, 0.16, 0.01), M.toys[i]!, tx - 0.8 + i * 0.5, 0.79, 3.1, 0, i * 0.3);
      batch.add(rod(V(tx - 0.9 + i * 0.5, 0.77, 2.7), V(tx - 0.6 + i * 0.5, 0.77, 2.9), 0.008, 5), M.wood);
    }
    for (const [bx, bz] of [[-20, 6], [-20, -26], [19, -22], [19, 4]] as const) {
      for (let k = 0; k < 3; k++) batch.add(rbox(0.13, 0.05, 2.2, 0.015), M.wood, bx - 0.15 + k * 0.15, 0.46, bz, 0, 0, 0, 1);
      for (const dz of [-0.9, 0.9]) batch.add(rbox(0.44, 0.44, 0.09, 0.02), M.darkSteel, bx, 0.22, bz + dz);
    }
    batch.add(rbox(1.1, 0.75, 6, 0.06), M.concrete, -29, 0.375, -24, 0, 0, 0, 1);
    batch.add(rbox(0.8, 0.05, 5.7, 0.02), M.darkSteel, -29, 0.76, -24);
    batch.add(rbox(0.2, 0.55, 6, 0.04), M.concrete, -29, 1.0, -24, 0, 0, 0, 1);
    for (let i = 0; i < 6; i++) {
      const z = -26.4 + i * 0.96;
      batch.add(rod(V(-28.95, 1.15, z), V(-28.68, 1.15, z), 0.028), M.chrome);
      batch.add(rod(V(-28.68, 1.16, z), V(-28.68, 1.05, z), 0.024), M.chrome);
    }
    // soccer balls left by the goal
    this.ballGeo = new THREE.SphereGeometry(0.28, 24, 18);

    // 국기게양대 flag
    const taegeuk = canvasTex(192, 128, (c) => {
      c.fillStyle = '#fff';
      c.fillRect(0, 0, 192, 128);
      c.save();
      c.translate(96, 64);
      c.rotate(0.588);
      c.fillStyle = '#cd2e3a';
      c.beginPath();
      c.arc(0, 0, 32, Math.PI, 0);
      c.fill();
      c.fillStyle = '#0047a0';
      c.beginPath();
      c.arc(0, 0, 32, 0, Math.PI);
      c.fill();
      c.fillStyle = '#cd2e3a';
      c.beginPath();
      c.arc(-16, 0, 16, 0, Math.PI);
      c.fill();
      c.fillStyle = '#0047a0';
      c.beginPath();
      c.arc(16, 0, 16, Math.PI, 0);
      c.fill();
      c.restore();
      c.fillStyle = '#161616';
      for (const [x, y, a] of [[36, 26, -0.98], [156, 102, -0.98], [156, 26, 0.98], [36, 102, 0.98]] as const) {
        c.save();
        c.translate(x, y);
        c.rotate(a);
        for (let i = -1; i <= 1; i++) c.fillRect(-16, i * 8 - 3, 32, 5);
        c.restore();
      }
    });
    const flagGeo = new THREE.PlaneGeometry(2.4, 1.6, 20, 6);
    const flp = flagGeo.attributes.position!;
    for (let i = 0; i < flp.count; i++) {
      const u = (flp.getX(i) + 1.2) / 2.4;
      flp.setZ(i, Math.sin(u * 9) * 0.14 * u);
    }
    flagGeo.computeVertexNormals();
    flagGeo.translate(1.2, 0, 0);
    this.flagCloth = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, map: taegeuk, roughness: 0.8, emissiveMap: taegeuk, emissive: 0xffffff, emissiveIntensity: 0.22 }));
    this.flagCloth.position.set(-16, 11, -40);
    g.add(this.flagCloth);
    // windsock near the start
    batch.add(new THREE.CylinderGeometry(0.03, 0.045, 3, 12), M.steel, 4.5, 1.5, -6);
    batch.add(new THREE.CylinderGeometry(0.22, 0.28, 0.12, 16), M.coping, 4.5, 0.06, -6, 0, 0, 0, 1);
    this.sockPivot = new THREE.Group();
    this.sockPivot.position.set(4.5, 3, -6);
    this.sockPivot.rotation.order = 'YXZ';
    const sockGeo = new THREE.CylinderGeometry(0.34, 0.12, 1.5, 20, 8, true);
    sockGeo.rotateX(Math.PI / 2);
    sockGeo.translate(0, 0, -0.75);
    const stripes = canvasTex(8, 64, (c) => {
      for (let i = 0; i < 4; i++) {
        c.fillStyle = i % 2 ? '#fff' : '#ff6d00';
        c.fillRect(0, i * 16, 8, 16);
      }
    });
    this.sock = new THREE.Mesh(sockGeo, mat.fabric(0xffffff, { side: THREE.DoubleSide }));
    const sm_ = this.sock.material as THREE.MeshStandardMaterial;
    sm_.map = stripes;
    this.sockPivot.add(this.sock);
    this.sockPivot.add(new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 6, 24), M.steel));
    g.add(this.sockPivot);

    // people
    newPeopleMaterial();
    const pal = [0xf4f4ee, 0xf2cc3a, 0x4fa8e0, 0xe0706c, 0x74b878, 0xf29b4a];
    const spots: [number, number][] = [[-3.4, 2.2], [-4.4, -0.8], [-5.4, 1.4], [-3.0, -3.6], [3.5, 1.8], [4.6, -1.0], [5.6, 2.5], [3.1, -4.2], [-6.4, -3], [6.6, -3.2]];
    spots.forEach(([x, z], i) => {
      const k = figure(pal[i % pal.length]!, i % 3 ? 0x25316e : 0x3b4a52, 1.2 + (i % 4) * 0.05, i % 2 ? 0xfdd835 : null);
      k.g.position.set(x, 0, z);
      k.g.rotation.y = x < 0 ? -0.8 : 0.8;
      g.add(k.g);
      this.kids.push(k);
    });
    // soft contact shadows: people, trees, poles, furniture
    const blob = contactShadow(1, 1, storm ? 0.3 : 0.42);
    blob.geometry.rotateX(-Math.PI / 2);
    const blobs: [number, number, number, number][] = [
      ...spots.map(([x, z]): [number, number, number, number] => [x, z, 0.75, 0.65]),
      ...this.trees.map((t): [number, number, number, number] => [t.x + 1.6, t.z - 1.2, t.r * 2.4, t.r * 2.2]),
      ...this.trees.map((t): [number, number, number, number] => [t.x, t.z, 1.8, 1.8]),
      [tx, 3, 3, 1.5], [4.5, -6, 0.9, 0.9], [-12, -17, 0.8, 0.8], [-8, -17, 0.8, 0.8], [-16, -40, 3, 3],
      [8.5, -30, 7, 5.5], [-29, -24, 2, 7], [-20, 6, 1, 2.8], [-20, -26, 1, 2.8], [19, -22, 1, 2.8], [19, 4, 1, 2.8],
    ];
    const shadows = new THREE.InstancedMesh(blob.geometry, blob.material, blobs.length);
    blobs.forEach(([x, z, w, d], i) => {
      fm.makeScale(w, 1, d).setPosition(x, 0.008 + (i % 7) * 0.0004, z);
      shadows.setMatrixAt(i, fm);
    });
    shadows.computeBoundingSphere();
    g.add(shadows);
    batch.flush(g);

    this.teacher = figure(0x1565c0, 0x263238, 1.78, null, true);
    this.teacher.g.visible = false;
    g.add(this.teacher.g);
    this.teacherTape = new THREE.Group();
    const tapeMat = mat.plastic(0xffd600);
    const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 24), tapeMat);
    reel.rotation.x = Math.PI / 2;
    this.teacherTape.add(reel);
    this.teacherTape.position.set(-0.3, 1.0, -0.25);
    this.teacher.g.add(this.teacherTape);
    this.tape = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 1), tapeMat);
    this.tape.visible = false;
    g.add(this.tape);
    const ls = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex('', '#fff'), transparent: true, depthTest: false }));
    ls.scale.set(8, 3, 1);
    ls.visible = false;
    ls.renderOrder = 10;
    this.distLabel = ls;
    g.add(ls);

    // soft shadow under the plane, shaped like it
    this.shadow = contactShadow(2.1, 2.1, 0.5);
    this.shadow.material.map = planeShadowTex();
    this.shadow.rotation.order = 'YXZ';
    this.shadow.visible = false;
    g.add(this.shadow);

    // dust / leaves
    const nd = mobile ? 90 : 170;
    this.dustPos = new Float32Array(nd * 3);
    this.dustSeed = new Float32Array(nd * 3);
    for (let i = 0; i < nd; i++) {
      this.dustSeed[i * 3] = Math.random();
      this.dustSeed[i * 3 + 1] = Math.random();
      this.dustSeed[i * 3 + 2] = Math.random();
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3));
    const dot = canvasTex(32, 32, (c) => {
      c.fillStyle = '#fff';
      c.beginPath();
      c.ellipse(16, 16, 15, 10, 0.5, 0, 7);
      c.fill();
    });
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: dot, alphaTest: 0.3, color: storm ? 0xd6e0a8 : 0xf0e2c0, size: storm ? 0.22 : 0.16, transparent: true, opacity: 0.8, depthWrite: false }));
    this.dust.frustumCulled = false;
    g.add(this.dust);

    g.add(this.envGroup);
    const ball = canvasTex(256, 128, (c) => {
      c.fillStyle = '#f4f2ec';
      c.fillRect(0, 0, 256, 128);
      const patch = (x: number, y: number, r: number) => {
        c.fillStyle = '#1c1c1e';
        c.beginPath();
        for (let i = 0; i < 5; i++) c.lineTo(x + Math.cos((i / 5) * 6.283) * r * (y < 30 || y > 98 ? 1.5 : 1), y + Math.sin((i / 5) * 6.283) * r);
        c.fill();
      };
      for (let i = 0; i < 6; i++) {
        patch(i * 43 + 20, 44, 13);
        patch(i * 43 + 41, 84, 13);
      }
      patch(64, 8, 10);
      patch(192, 120, 10);
    });
    this.ballMat = new THREE.MeshStandardMaterial({ map: ball, roughness: 0.4 });
    this.pigeonProto = bird(0x8a8f9c, 0x5f6674, 0.6);
    this.soarer = bird(0x6a4a34, 0x452f22, 0.8);
  }

  /** build the throw-specific visuals: thermals / downdrafts */
  setEnv(env: ThrowEnv) {
    for (const v of this.thermalViz) {
      this.envGroup.remove(v.mesh);
      v.mesh.geometry.dispose();
      (v.mesh.material as THREE.Material).dispose();
      v.tex.dispose();
      v.birds.forEach((b) => this.envGroup.remove(b));
    }
    this.thermalViz = [];
    for (const [list, up] of [[env.thermals, true], [env.downs, false]] as const) {
      for (const t of list) {
        const tex = canvasTex(64, 128, (c) => {
          const gr = c.createLinearGradient(0, 0, 0, 128);
          gr.addColorStop(0, 'rgba(255,255,255,0)');
          gr.addColorStop(0.2, 'rgba(255,255,255,0.9)');
          gr.addColorStop(0.8, 'rgba(255,255,255,0.9)');
          gr.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = gr;
          for (let i = 0; i < 6; i++) c.fillRect(i * 11 + 2, 0, 4, 128);
        }, [3, 2]);
        const mat = new THREE.MeshBasicMaterial({ map: tex, color: up ? 0xffd27a : 0x9fb6d8, transparent: true, opacity: up ? 0.17 : 0.2, side: THREE.DoubleSide, depthWrite: false });
        const h = up ? Math.min(t.top, 26) : 18;
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 0.8, t.r * 0.95, h, 18, 1, true), mat);
        cyl.position.set(t.x, h / 2, t.z);
        this.envGroup.add(cyl);
        const patch = new THREE.Mesh(new THREE.CircleGeometry(t.r * 0.9, 20), new THREE.MeshBasicMaterial({ color: up ? 0xf2a65a : 0x7f98b8, transparent: true, opacity: 0.35, depthWrite: false }));
        patch.rotation.x = -Math.PI / 2;
        patch.position.set(t.x, 0.03, t.z);
        cyl.add(patch);
        patch.position.set(0, -h / 2 + 0.03, 0);
        const birds: THREE.Group[] = [];
        if (up) {
          for (let i = 0; i < 3; i++) {
            const b = this.soarer.clone();
            b.userData = { phase: i * 2.1, h: 9 + i * 3.5 };
            this.envGroup.add(b);
            birds.push(b);
          }
        }
        this.thermalViz.push({ mesh: cyl, tex, birds, r: t.r, x: t.x, z: t.z, up });
      }
    }
  }

  /** set live hazards (balls, pigeons) */
  setHazards(hs: Hazard[], t: number) {
    const seen = new Set<number>();
    for (const h of hs) {
      seen.add(h.id);
      let o = this.ballMeshes.get(h.id);
      if (!o) {
        o = h.kind === 'ball' ? new THREE.Mesh(this.ballGeo, this.ballMat) : this.pigeonProto.clone();
        this.envGroup.add(o);
        this.ballMeshes.set(h.id, o);
      }
      o.position.set(h.x, h.y, h.z);
      if (h.kind === 'ball') o.rotation.x = t * 8;
      else {
        const f = Math.sin(t * 22 + h.id) * 0.6;
        o.rotation.y = h.x > 0 ? Math.PI / 2 : -Math.PI / 2;
        o.getObjectByName('wl')!.rotation.z = f;
        o.getObjectByName('wr')!.rotation.z = -f;
      }
    }
    for (const [id, o] of this.ballMeshes) {
      if (!seen.has(id)) {
        this.envGroup.remove(o);
        this.ballMeshes.delete(id);
      }
    }
  }

  cheer(sec = 2.2) {
    this.cheerT = sec;
  }

  showMeasure(x: number, z: number, text: string) {
    this.teacher.g.visible = true;
    this.teacher.g.position.set(x + 1.2, 0, z + 0.8);
    this.teacher.g.rotation.y = Math.atan2(-(0 - x), -(0 - z)) + Math.PI;
    this.tapeLen = Math.hypot(x, z);
    this.tapeT = 0.0001;
    this.tape.visible = true;
    this.tape.position.set(x / 2, 0.04, z / 2);
    this.tape.rotation.y = Math.atan2(-x, -z) + Math.PI;
    this.tape.scale.z = 0.001;
    const tex = labelTex(text, '#ffeb3b', 'bold 92px "Black Han Sans", sans-serif', 512, 192);
    (this.distLabel.material as THREE.SpriteMaterial).map?.dispose();
    (this.distLabel.material as THREE.SpriteMaterial).map = tex;
    (this.distLabel.material as THREE.SpriteMaterial).needsUpdate = true;
    this.distLabel.position.set(x, 3.4, z);
    this.distLabel.visible = true;
  }
  hideMeasure() {
    this.teacher.g.visible = false;
    this.tape.visible = false;
    this.distLabel.visible = false;
    this.tapeT = 0;
  }

  setShadow(x: number, y: number, z: number, on: boolean, heading = 0, size = 1) {
    this.shadow.visible = on;
    this.shadow.position.set(x, 0.035, z);
    this.shadow.rotation.y = heading;
    const s = Math.max(0.5, 1.15 - y * 0.03) * size;
    this.shadow.scale.set(s, s, 1);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.1, 0.55 - y * 0.016);
  }

  update(dt: number, time: number, wind: { x: number; z: number }, focus: THREE.Vector3) {
    const sp = Math.hypot(wind.x, wind.z);
    const psi = Math.atan2(wind.x, -wind.z);
    // flag + sock. Cloth extends along local +x; rotation.y = pi/2 - psi points it downwind.
    this.flagCloth.rotation.y = Math.PI / 2 - psi;
    this.flagCloth.rotation.z = -Math.max(0, 1.2 - sp * 0.4) + Math.sin(time * (4 + sp)) * 0.08 * Math.min(1, sp);
    this.flagCloth.rotation.x = Math.sin(time * (6 + sp * 2)) * 0.1 * Math.min(1, sp);
    this.sockPivot.rotation.y = -psi;
    this.sockPivot.rotation.x = -(Math.max(0, 1 - sp / 3.2) * 1.15) + Math.sin(time * 5) * 0.04 * Math.min(1, sp);
    // kids
    this.cheerT = Math.max(0, this.cheerT - dt);
    const cheering = this.cheerT > 0;
    for (const k of this.kids) {
      const p = k.phase;
      k.g.position.y = cheering ? Math.abs(Math.sin(time * 9 + p)) * 0.22 : 0;
      const ar = cheering ? 2.6 + Math.sin(time * 14 + p) * 0.35 : Math.sin(time * 1.5 + p) * 0.06;
      (k.armL.parent as THREE.Object3D).rotation.z = ar;
      (k.armR.parent as THREE.Object3D).rotation.z = -ar;
    }
    // tape unrolls
    if (this.tapeT > 0) {
      this.tapeT += dt;
      const f = Math.min(1, this.tapeT / 1.1);
      this.tape.scale.z = Math.max(0.001, this.tapeLen * f);
    }
    // thermals
    for (const v of this.thermalViz) {
      v.tex.offset.y -= (v.up ? -1 : 1) * dt * 0.35;
      v.birds.forEach((b) => {
        const a = time * 0.7 + (b.userData.phase as number);
        b.position.set(v.x + Math.cos(a) * v.r * 0.55, (b.userData.h as number) + Math.sin(time * 0.5 + (b.userData.phase as number)) * 1.2, v.z + Math.sin(a) * v.r * 0.55);
        b.rotation.y = -a;
        b.rotation.z = -0.3;
        const fl = Math.sin(time * 6 + (b.userData.phase as number)) * 0.18;
        b.children[0]!.rotation.z = -0.2 - fl;
        b.children[1]!.rotation.z = 0.2 + fl;
      });
    }
    // dust: drift with wind, wrapped around the focus
    const n = this.dustPos.length / 3;
    const R = 34;
    const mod = (v: number) => ((v % (2 * R)) + 2 * R) % (2 * R);
    for (let i = 0; i < n; i++) {
      const sx = this.dustSeed[i * 3]!;
      const sy = this.dustSeed[i * 3 + 1]!;
      const sz = this.dustSeed[i * 3 + 2]!;
      const rx = sx * 2 * R + time * (wind.x * 1.1 + 0.25);
      const rz = sz * 2 * R + time * wind.z * 1.1;
      this.dustPos[i * 3] = focus.x - R + mod(rx - (focus.x - R));
      this.dustPos[i * 3 + 1] = 0.3 + sy * 9 + Math.sin(time * 1.3 + sx * 40) * 0.4;
      this.dustPos[i * 3 + 2] = focus.z - R + mod(rz - (focus.z - R));
    }
    this.dust.geometry.attributes.position!.needsUpdate = true;
  }
}
