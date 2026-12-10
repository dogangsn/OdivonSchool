import * as THREE from 'three';
import { Racer, heroForUid } from '../../../games/class-race';
import { Hero3D, Particles, addLights } from './heroes3d';
import { CONFETTI, GameStage, cloud, sign, tree } from './worlds3d';

/**
 * 3B yarış pisti: every player's hero runs in its own lane; how far it gets is
 * the player's progress. Used by the düello room and the canlı sınıf koşusu.
 */

const TRACK = 14;
const LANE = 1.5;
const LANE_COLORS = [0xfca5a5, 0xfde68a, 0xbbf7d0, 0xbae6fd, 0xc7d2fe, 0xfbcfe8, 0xfed7aa, 0xd9f99d];

interface Lane {
  racer: Racer;
  hero: Hero3D;
  label: THREE.Mesh;
  x: number;
  target: number;
  cheered: boolean;
  group: THREE.Group;
}

export class RaceTrack {
  private stage: GameStage;
  private particles: Particles;
  private lanes: Lane[] = [];
  private laneGroup = new THREE.Group();
  private key = '';
  private clouds: THREE.Object3D[] = [];

  constructor(canvas: HTMLCanvasElement, host: HTMLElement, private meId: string | null = null) {
    this.stage = new GameStage(canvas, host);
    this.particles = new Particles(this.stage.scene);
  }

  init(): this {
    const s = this.stage.scene;
    s.background = new THREE.Color(0xbae6fd);
    s.fog = new THREE.Fog(0xbae6fd, 22, 50);
    addLights(s, 14);
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(80, 60), new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 1 }));
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    s.add(grass);
    for (let i = 0; i < 8; i++) {
      const t = tree(1 + (i % 3) * 0.2);
      t.position.set(-12 + i * 3.6, 0, -9 - (i % 2) * 2);
      s.add(t);
    }
    for (let i = 0; i < 3; i++) {
      const c = cloud();
      c.position.set(-10 + i * 9, 7 + (i % 2), -14);
      this.clouds.push(c);
      s.add(c);
    }
    s.add(this.laneGroup);
    this.frame(1);
    this.stage.start((dt) => this.update(dt));
    return this;
  }

  /** Camera that fits all lanes. */
  private lanesCount = 1;

  private frame(n: number) {
    this.lanesCount = Math.max(1, n);
    const depth = this.lanesCount * LANE;
    const cam = this.stage.camera;
    const halfTan = Math.tan(((cam.fov / 2) * Math.PI) / 180);
    // Far enough that the whole track (and all lanes) fit, as close as possible.
    const dist = Math.max(((TRACK + 3) / 2 / (halfTan * Math.max(0.5, cam.aspect))) * 0.95, depth * 1.25, 6);
    const center = new THREE.Vector3(0.5, 0.4, -depth / 2 + LANE / 2);
    const dir = new THREE.Vector3(0, 0.62, 0.78).normalize();
    cam.position.copy(center).addScaledVector(dir, dist);
    cam.lookAt(center);
  }

  setRacers(racers: Racer[]) {
    const key = racers.map((r) => `${r.id}:${r.name}`).join('|');
    if (key !== this.key) this.rebuild(racers);
    this.key = key;
    for (const l of this.lanes) {
      const r = racers.find((x) => x.id === l.racer.id);
      if (!r) continue;
      l.racer = r;
      l.target = -TRACK / 2 + Math.max(0, Math.min(1, r.progress)) * TRACK;
    }
  }

  private rebuild(racers: Racer[]) {
    const old = new Map(this.lanes.map((l) => [l.racer.id, l.x]));
    this.laneGroup.clear();
    this.lanes = [];
    const n = racers.length;
    racers.forEach((r, i) => {
      const z = -i * LANE;
      const g = new THREE.Group();
      const strip = new THREE.Mesh(new THREE.BoxGeometry(TRACK + 2, 0.06, LANE - 0.12), new THREE.MeshStandardMaterial({ color: LANE_COLORS[i % LANE_COLORS.length] }));
      strip.position.set(0, 0.03, z);
      strip.receiveShadow = true;
      g.add(strip);
      // Start and finish lines.
      const start = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.07, LANE - 0.12), new THREE.MeshStandardMaterial({ color: 0xffffff }));
      start.position.set(-TRACK / 2, 0.04, z);
      g.add(start);
      for (let k = 0; k < 4; k++) {
        const sq = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, (LANE - 0.12) / 4), new THREE.MeshStandardMaterial({ color: k % 2 ? 0x0f172a : 0xffffff }));
        sq.position.set(TRACK / 2, 0.05, z - (LANE - 0.12) / 2 + ((k + 0.5) * (LANE - 0.12)) / 4);
        g.add(sq);
      }
      const hero = new Hero3D(heroForUid(r.id));
      hero.root.scale.setScalar(0.6);
      const x = old.get(r.id) ?? -TRACK / 2;
      hero.root.position.set(x, 0.06, z);
      hero.root.rotation.y = Math.PI / 2;
      g.add(hero.root);
      const me = r.id === this.meId;
      const label = sign(me ? `${r.name} (sen)` : r.name, 0.55, me ? '#4f46e5' : '#ffffff', me ? '#ffffff' : '#0f172a', 2.4);
      label.position.set(x, 1.75, z);
      g.add(label);
      this.laneGroup.add(g);
      this.lanes.push({ racer: r, hero, label, x, target: x, cheered: false, group: g });
    });
    // Finish arch over all lanes.
    const depth = n * LANE;
    const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
    for (const z of [LANE / 2, -depth + LANE / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.16), postMat);
      post.position.set(TRACK / 2, 1.3, z);
      this.laneGroup.add(post);
    }
    const banner = sign('BİTİŞ', 0.5, '#ef4444', '#ffffff', 3);
    banner.position.set(TRACK / 2, 2.6, -depth / 2 + LANE / 2);
    banner.rotation.y = -0.15;
    this.laneGroup.add(banner);
    this.frame(n);
  }

  private aspect = 0;

  private update(dt: number) {
    if (this.stage.camera.aspect !== this.aspect) {
      this.aspect = this.stage.camera.aspect;
      this.frame(this.lanesCount);
    }
    this.particles.update(dt);
    for (const c of this.clouds) {
      c.position.x += dt * 0.3;
      if (c.position.x > 18) c.position.x = -18;
    }
    for (const l of this.lanes) {
      const d = l.target - l.x;
      const moving = Math.abs(d) > 0.02;
      if (moving) l.x += Math.sign(d) * Math.min(Math.abs(d), dt * 3.2);
      l.hero.root.position.x = l.x;
      l.label.position.x = l.x;
      l.label.lookAt(this.stage.camera.position);
      if (l.racer.done && !moving) {
        if (!l.cheered) {
          l.cheered = true;
          this.particles.burst(new THREE.Vector3(l.x, 1.2, l.hero.root.position.z), CONFETTI, 24, 4);
        }
        l.hero.setPose('cheer');
      } else {
        l.hero.setPose(moving ? 'run' : 'idle');
      }
      l.hero.update(dt);
    }
  }

  dispose() {
    this.stage.dispose();
  }
}
