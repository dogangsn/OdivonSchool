import * as THREE from 'three';
import { Hero3D, Particles, addLights } from '../games/adventure3d/heroes3d';
import { CONFETTI, GameStage, cloud, ease, sign, tree } from '../games/adventure3d/worlds3d';
import { FLOWER_COLORS, GardenPlant } from '../../games/review-garden';

/** Tekrar Bahçesi scene: a raised garden bed; each plant is one review card. */

const LEAF = 0x22c55e;
const DRY_LEAF = 0xa3a34a;

function mat(color: number) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
}

function leaf(color: number, angle: number, y: number, size: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(size, 10, 8), mat(color));
  m.scale.set(1, 0.35, 0.6);
  m.position.set(Math.cos(angle) * size * 0.9, y, Math.sin(angle) * size * 0.9);
  m.rotation.y = -angle;
  m.rotation.z = 0.35;
  m.castShadow = true;
  return m;
}

function plantMesh(p: GardenPlant): THREE.Group {
  const g = new THREE.Group();
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.14, 16), mat(p.thirsty ? 0xa16207 : 0x78350f));
  soil.position.y = 0.07;
  soil.receiveShadow = true;
  g.add(soil);
  const body = new THREE.Group();
  g.add(body);
  const green = p.thirsty ? DRY_LEAF : LEAF;
  const stemH = [0.35, 0.6, 0.85, 1.05, 1.2][p.stage - 1];
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, stemH, 8), mat(p.thirsty ? 0x84823a : 0x15803d));
  stem.position.y = stemH / 2 + 0.1;
  stem.castShadow = true;
  body.add(stem);
  const leaves = p.stage === 1 ? 2 : 4;
  for (let i = 0; i < leaves; i++) body.add(leaf(green, (i / leaves) * Math.PI * 2, 0.2 + (stemH * 0.5 * (i % 2)), 0.16 + p.stage * 0.03));
  const top = stemH + 0.1;
  if (p.stage >= 3) {
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22 + p.stage * 0.03, 0), mat(green));
    bush.position.y = top - 0.1;
    bush.castShadow = true;
    body.add(bush);
  }
  const petal = FLOWER_COLORS[p.color];
  if (p.stage === 4) {
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), mat(petal));
    bud.scale.y = 1.4;
    bud.position.y = top + 0.12;
    body.add(bud);
  }
  if (p.stage === 5) {
    const flower = new THREE.Group();
    flower.position.y = top + 0.12;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const pm = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat(petal));
      pm.scale.set(1, 0.4, 0.6);
      pm.position.set(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17);
      pm.rotation.y = -a;
      flower.add(pm);
    }
    const centre = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), mat(0xfde047));
    flower.add(centre);
    flower.rotation.x = 0.5;
    body.add(flower);
  }
  if (p.thirsty) {
    body.rotation.z = 0.45;
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.3 }));
    drop.scale.y = 1.3;
    drop.position.y = top + 0.55;
    drop.userData['drop'] = true;
    g.add(drop);
  }
  g.position.set(p.x, 0.3, p.z);
  g.userData['plant'] = p;
  return g;
}

export class ReviewGardenScene {
  private stage: GameStage;
  private particles: Particles;
  private hero = new Hero3D('odi');
  private bed = new THREE.Group();
  private plants = new THREE.Group();
  private drops: THREE.Object3D[] = [];
  private tweens: { t: number; dur: number; fn: (p: number) => void }[] = [];
  private time = 0;
  private key = '';

  constructor(canvas: HTMLCanvasElement, host: HTMLElement) {
    this.stage = new GameStage(canvas, host);
    this.particles = new Particles(this.stage.scene);
  }

  init(): this {
    const s = this.stage.scene;
    s.background = new THREE.Color(0xe0f2fe);
    addLights(s, 14);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x86efac, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    s.add(ground, this.bed, this.plants);
    for (const [x, z, sc] of [[-7.5, -4, 1.4], [7.8, -4.5, 1.5], [-9, 1.5, 1.1], [9.2, 1, 1.2], [-3, -7, 1.3], [3.5, -7.5, 1.2]]) {
      const t = tree(sc);
      t.position.set(x, 0, z);
      s.add(t);
    }
    const c1 = cloud();
    c1.position.set(-6, 8, -12);
    const c2 = cloud();
    c2.position.set(7, 9, -14);
    s.add(c1, c2);
    this.hero.root.scale.setScalar(0.55);
    s.add(this.hero.root);
    this.stage.start((dt) => {
      this.time += dt;
      this.tweens = this.tweens.filter((tw) => {
        tw.t += dt;
        const p = Math.min(1, Math.max(0, tw.t / tw.dur));
        tw.fn(p);
        return p < 1;
      });
      this.drops.forEach((d, i) => (d.position.y = d.userData['baseY'] + Math.sin(this.time * 3 + i) * 0.08));
      this.plants.children.forEach((g, i) => {
        const p = g.userData['plant'] as GardenPlant;
        if (!p.thirsty) g.rotation.z = Math.sin(this.time * 1.4 + i) * 0.04;
      });
      this.hero.update(dt);
      this.particles.update(dt);
    });
    return this;
  }

  setPlants(plants: GardenPlant[]) {
    const key = plants.map((p) => `${p.id}:${p.stage}:${p.thirsty ? 1 : 0}`).join('|');
    if (key === this.key) return;
    this.key = key;
    this.plants.clear();
    this.bed.clear();
    this.drops = [];
    const xs = plants.map((p) => p.x);
    const zs = plants.map((p) => p.z);
    const w = (plants.length ? Math.max(...xs) - Math.min(...xs) : 0) + 1.6;
    const d = (plants.length ? Math.max(...zs) - Math.min(...zs) : 0) + 1.6;
    const box = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.3, d + 0.4), mat(0x92400e));
    box.position.y = 0.15;
    box.receiveShadow = true;
    const dirt = new THREE.Mesh(new THREE.BoxGeometry(w, 0.32, d), mat(0x713f12));
    dirt.position.y = 0.16;
    dirt.receiveShadow = true;
    this.bed.add(box, dirt);
    plants.forEach((p, i) => {
      const g = plantMesh(p);
      g.scale.setScalar(0.01);
      this.plants.add(g);
      this.tweens.push({ t: -i * 0.04, dur: 0.5, fn: (k) => g.scale.setScalar(0.01 + 0.99 * ease(k)) });
      g.children.filter((c) => c.userData['drop']).forEach((dr) => {
        dr.userData['baseY'] = dr.position.y;
        this.drops.push(dr);
      });
    });
    if (!plants.length) {
      const label = sign('Bahçen tohum bekliyor 🌱', 0.5, '#ffffff', '#166534', 4);
      label.position.set(0, 1.1, 0);
      this.bed.add(label);
    }
    // Hero stands at the front edge; cheers when nothing is thirsty.
    this.hero.root.position.set(-w / 2 - 1.0, 0, d / 2 - 0.4);
    this.hero.root.rotation.y = 0.9;
    const thirsty = plants.some((p) => p.thirsty);
    this.hero.setPose(thirsty || !plants.length ? 'idle' : 'cheer');
    if (plants.length && !thirsty) this.particles.burst(new THREE.Vector3(0, 2, 0), CONFETTI, 30, 4);
    this.frame(w, d);
  }

  private frame(w: number, d: number) {
    const cam = this.stage.camera;
    const aspect = cam.aspect || 1.6;
    const span = Math.max(w + 4.4, (d + 2) * 1.6 / Math.max(1, aspect / 1.6));
    const dist = Math.max(6.5, (span / 2 / Math.tan((cam.fov * Math.PI) / 360)) / Math.min(aspect, 2.2) * 1.05);
    cam.position.set(0, dist * 0.5, dist * 0.88);
    cam.lookAt(0, 0.4, 0);
  }

  dispose() {
    this.stage.dispose();
  }
}
