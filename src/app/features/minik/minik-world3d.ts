import * as THREE from 'three';
import { MinikOption, MinikRound, ShapeId } from '../../core/minik';
import { HeroId } from '../../games/adventure3d';
import { Hero3D, Particles, addLights } from '../games/adventure3d/heroes3d';
import { CONFETTI, GameStage, cloud, ease, sign, tree } from '../games/adventure3d/worlds3d';

/**
 * Minik 3B oyunları: Balon Çiftliği, Renk Bahçesi ve Hayvan Treni. The play
 * page owns the rules; this only shows a round and reacts to answers.
 */
export type MinikWorldKind = 'balon' | 'bahce' | 'tren';

interface Tween {
  t: number;
  dur: number;
  fn: (p: number) => void;
  done: () => void;
}

function mat(color: number | string, flat = true) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.6, flatShading: flat });
}

function shapeOutline(id: ShapeId): THREE.Shape {
  const s = new THREE.Shape();
  switch (id) {
    case 'daire':
      s.absarc(0, 0, 0.6, 0, Math.PI * 2, false);
      break;
    case 'kare':
      s.moveTo(-0.55, -0.55).lineTo(0.55, -0.55).lineTo(0.55, 0.55).lineTo(-0.55, 0.55).closePath();
      break;
    case 'dikdortgen':
      s.moveTo(-0.8, -0.42).lineTo(0.8, -0.42).lineTo(0.8, 0.42).lineTo(-0.8, 0.42).closePath();
      break;
    case 'ucgen':
      s.moveTo(-0.65, -0.55).lineTo(0.65, -0.55).lineTo(0, 0.65).closePath();
      break;
    case 'yildiz':
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.3 : 0.7;
        const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      s.closePath();
      break;
    case 'kalp':
      s.moveTo(0, -0.6);
      s.bezierCurveTo(-0.2, -0.4, -0.7, -0.1, -0.7, 0.25);
      s.bezierCurveTo(-0.7, 0.6, -0.25, 0.7, 0, 0.4);
      s.bezierCurveTo(0.25, 0.7, 0.7, 0.6, 0.7, 0.25);
      s.bezierCurveTo(0.7, -0.1, 0.2, -0.4, 0, -0.6);
      break;
  }
  return s;
}

/** A chunky 3D version of a Minik shape. */
function solidShape(id: ShapeId, color: string): THREE.Mesh {
  const g = new THREE.ExtrudeGeometry(shapeOutline(id), { depth: 0.32, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 3, curveSegments: 24 });
  g.center();
  const m = new THREE.Mesh(g, mat(color, false));
  m.castShadow = true;
  return m;
}

const BALLOON_COLORS = [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xf97316, 0xa855f7, 0xf472b6, 0x14b8a6];

export class MinikWorld {
  private stage: GameStage;
  private hero: Hero3D;
  private particles!: Particles;
  private tweens: Tween[] = [];
  /** The current round's objects; pickables carry userData.option. */
  private items: THREE.Object3D[] = [];
  private pickables: THREE.Object3D[] = [];
  private train: THREE.Group | null = null;
  private clouds: THREE.Object3D[] = [];
  private t = 0;

  constructor(
    canvas: HTMLCanvasElement,
    host: HTMLElement,
    private kind: MinikWorldKind,
    heroId: HeroId = 'pamuk'
  ) {
    this.stage = new GameStage(canvas, host);
    this.hero = new Hero3D(heroId);
  }

  init(): this {
    const s = this.stage.scene;
    s.background = new THREE.Color(this.kind === 'bahce' ? 0xbbf7d0 : 0xbae6fd);
    s.fog = new THREE.Fog(s.background as THREE.Color, 18, 40);
    addLights(s, 10);
    this.particles = new Particles(s);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), mat(this.kind === 'bahce' ? 0x86efac : 0x4ade80));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    s.add(ground);
    for (let i = 0; i < 3; i++) {
      const c = cloud();
      c.position.set(-8 + i * 7, 6 + (i % 2), -12);
      this.clouds.push(c);
      s.add(c);
    }
    if (this.kind === 'balon') this.buildFarm();
    if (this.kind === 'bahce') this.buildGarden();
    if (this.kind === 'tren') this.buildRails();
    const spot = { balon: [3.9, 1.2], bahce: [4.6, 2.2], tren: [-4.9, 2.6] }[this.kind];
    this.hero.root.position.set(spot[0], 0, spot[1]);
    this.hero.root.rotation.y = this.kind === 'tren' ? 0.6 : -0.6;
    this.hero.root.scale.setScalar(0.85);
    s.add(this.hero.root);
    this.stage.camera.position.set(0, 3.6, 8.4);
    this.stage.camera.lookAt(0, 1.6, 0);
    this.stage.start((dt) => this.update(dt));
    return this;
  }

  // ---------------------------------------------------------------- scenery

  private buildFarm() {
    const s = this.stage.scene;
    const barn = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(3, 2.2, 2.4), mat(0xdc2626));
    body.position.y = 1.1;
    body.castShadow = true;
    const tri = new THREE.Shape();
    tri.moveTo(-1.75, 0).lineTo(1.75, 0).lineTo(0, 1.3).closePath();
    const roofGeo = new THREE.ExtrudeGeometry(tri, { depth: 2.6, bevelEnabled: false });
    roofGeo.translate(0, 0, -1.3);
    const roof = new THREE.Mesh(roofGeo, mat(0x7c2d12));
    roof.position.y = 2.2;
    roof.castShadow = true;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1, 1.4, 0.06), mat(0xffffff));
    door.position.set(0, 0.7, 1.22);
    barn.add(body, roof, door);
    barn.position.set(-5.4, 0, -4);
    barn.rotation.y = 0.35;
    s.add(barn);
    // Fence where the balloons are tied.
    for (let i = 0; i < 11; i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.9, 0.16), mat(0xfef3c7));
      post.position.set(-5 + i, 0.45, -0.6);
      post.castShadow = true;
      s.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.12, 0.08), mat(0xfef3c7));
    rail.position.set(0, 0.7, -0.6);
    s.add(rail);
    for (const [x, z] of [[5.8, -3.5], [6.8, -2], [-7, -1]]) {
      const t = tree(1.1);
      t.position.set(x, 0, z);
      s.add(t);
    }
  }

  private buildGarden() {
    const s = this.stage.scene;
    const petal = [0xf472b6, 0xfacc15, 0xf97316, 0xa855f7, 0xef4444, 0x60a5fa];
    for (let i = 0; i < 26; i++) {
      const f = new THREE.Group();
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 5), mat(0x15803d));
      stem.position.y = 0.25;
      const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), mat(petal[i % petal.length]));
      head.position.y = 0.55;
      f.add(stem, head);
      const a = i * 2.4;
      f.position.set(Math.cos(a) * (4 + (i % 4)), 0, -2.5 + Math.sin(a) * 2.5);
      s.add(f);
    }
    for (const [x, z] of [[-6, -4], [6, -4], [-7.5, 0], [7.5, 0]]) {
      const t = tree(1.2, 0x16a34a);
      t.position.set(x, 0, z);
      s.add(t);
    }
  }

  private buildRails() {
    const s = this.stage.scene;
    const wood = mat(0x92400e);
    for (let i = 0; i < 30; i++) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.06, 1.6), wood);
      tie.position.set(-15 + i, 0.03, 0);
      tie.receiveShadow = true;
      s.add(tie);
    }
    for (const z of [-0.55, 0.55]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(30, 0.08, 0.08), mat(0x64748b));
      rail.position.set(0, 0.1, z);
      s.add(rail);
    }
    for (const [x, z] of [[-6, -4], [-2, -5], [3, -4.5], [7, -3.5]]) {
      const t = tree(1 + (x % 2) * 0.1);
      t.position.set(x, 0, z);
      s.add(t);
    }
  }

  // ---------------------------------------------------------------- rounds

  show(round: MinikRound) {
    this.clear();
    if (this.kind === 'balon') this.showBalloons(round);
    else if (this.kind === 'bahce') this.showShapes(round.options);
    else this.showTrain(round.options);
    this.hero.setPose('idle');
  }

  private clear() {
    for (const o of this.items) o.parent?.remove(o);
    this.items = [];
    this.pickables = [];
  }

  private showBalloons(round: MinikRound) {
    const n = round.visual?.kind === 'items' ? round.visual.items.length : 0;
    // Spread along the fence, in one or two rows.
    const perRow = n > 5 ? Math.ceil(n / 2) : n;
    for (let i = 0; i < n; i++) {
      const row = i < perRow ? 0 : 1;
      const k = row ? i - perRow : i;
      const cnt = row ? n - perRow : perRow;
      const x = (k - (cnt - 1) / 2) * 1.35;
      const b = new THREE.Group();
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16), new THREE.MeshStandardMaterial({ color: BALLOON_COLORS[i % BALLOON_COLORS.length], roughness: 0.25 }));
      ball.scale.y = 1.15;
      ball.castShadow = true;
      const knot = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.14, 8), ball.material);
      knot.position.y = -0.52;
      knot.rotation.x = Math.PI;
      const h = row ? 2.1 : 1.5;
      const string = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, h, 4), mat(0x475569));
      string.position.y = -0.55 - h / 2;
      b.add(ball, knot, string);
      b.position.set(x, 0.7 + h + 0.55 + row * 0.9, -0.6 - row * 0.4);
      b.userData['baseY'] = b.position.y;
      b.userData['phase'] = i * 0.7;
      b.scale.setScalar(0.01);
      this.stage.scene.add(b);
      this.items.push(b);
      void this.tween(0.4, (p) => b.scale.setScalar(Math.max(0.01, ease(p))), i * 0.08);
    }
  }

  private showShapes(options: MinikOption[]) {
    const gap = options.length > 3 ? 2.3 : 2.8;
    options.forEach((o, i) => {
      if (o.kind !== 'shape') return;
      const g = new THREE.Group();
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.42, 0.7, 16), mat(0xc2410c));
      pot.position.y = 0.35;
      pot.castShadow = true;
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 16), mat(0x78350f));
      soil.position.y = 0.7;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), mat(0x16a34a));
      stem.position.y = 1.15;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), mat(0x22c55e));
      leaf.scale.set(1.6, 0.4, 0.8);
      leaf.position.set(0.18, 1.0, 0);
      const shape = solidShape(o.shape, o.color);
      shape.position.y = 2.05;
      shape.userData['spin'] = true;
      g.add(pot, soil, stem, leaf, shape);
      g.position.set((i - (options.length - 1) / 2) * gap, 0, 0);
      g.userData['option'] = i;
      g.scale.setScalar(0.01);
      this.stage.scene.add(g);
      this.items.push(g);
      this.pickables.push(g);
      void this.tween(0.45, (p) => g.scale.setScalar(Math.max(0.01, ease(p))), i * 0.1);
    });
  }

  private showTrain(options: MinikOption[]) {
    const train = new THREE.Group();
    // Locomotive at the front (right side).
    const loco = new THREE.Group();
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.3, 1.3), mat(0x2563eb));
    cab.position.set(-0.5, 1.05, 0);
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.5, 16), mat(0xef4444));
    boiler.rotation.z = Math.PI / 2;
    boiler.position.set(0.7, 0.85, 0);
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.6, 10), mat(0x1e293b));
    chimney.position.set(1.1, 1.55, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.14, 1.5), mat(0x1e293b));
    roof.position.set(-0.5, 1.77, 0);
    loco.add(cab, boiler, chimney, roof);
    this.wheels(loco, [-0.6, 0.6]);
    loco.position.x = ((options.length) * 2.1) / 2 + 0.4;
    train.add(loco);
    const colors = [0xfacc15, 0x22c55e, 0xf472b6, 0xa855f7];
    options.forEach((o, i) => {
      if (o.kind !== 'emoji') return;
      const w = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 1.3), mat(colors[i % colors.length]));
      box.position.y = 0.75;
      box.castShadow = true;
      w.add(box);
      this.wheels(w, [-0.55, 0.55]);
      const card = sign(o.value, 1.1, '#ffffff', '#0f172a', 1.5);
      card.position.set(0, 1.75, 0.2);
      w.add(card);
      w.position.x = loco.position.x - 1.9 - (options.length - 1 - i) * 2.1;
      w.userData['option'] = i;
      train.add(w);
      this.pickables.push(w);
    });
    train.position.x = -18;
    this.stage.scene.add(train);
    this.items.push(train);
    this.train = train;
    const left = loco.position.x - 1.9 - (options.length - 1) * 2.1;
    const center = -(left + loco.position.x) / 2;
    void this.tween(1.4, (p) => (train.position.x = -18 + (18 + center) * ease(p)));
  }

  private wheels(g: THREE.Group, xs: number[]) {
    for (const x of xs) {
      for (const z of [-0.62, 0.62]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.12, 14), mat(0x1e293b));
        w.rotation.x = Math.PI / 2;
        w.position.set(x, 0.3, z);
        w.userData['wheel'] = true;
        g.add(w);
      }
    }
  }

  // ---------------------------------------------------------------- answers

  /** The option under the pointer (Renk Bahçesi and Hayvan Treni). */
  pick(ev: MouseEvent): number | null {
    const hit = this.stage.pick(ev, this.pickables);
    const v = hit?.userData['option'];
    return typeof v === 'number' ? v : null;
  }

  react(correct: boolean, index: number) {
    if (correct) {
      this.hero.setPose('cheer');
      setTimeout(() => this.hero.setPose('idle'), 1300);
      if (this.kind === 'balon') {
        this.items.forEach((b, i) => void this.tween(1.6, (p) => (b.position.y = (b.userData['baseY'] as number) + p * p * 9), i * 0.05));
        this.particles.burst(new THREE.Vector3(0, 3, 0), CONFETTI, 40, 6);
      } else if (this.kind === 'bahce') {
        const g = this.pickables[index];
        if (g) {
          this.particles.burst(g.position.clone().add(new THREE.Vector3(0, 2.2, 0)), CONFETTI, 36, 5);
          void this.tween(0.6, (p) => g.scale.setScalar(1 + Math.sin(p * Math.PI) * 0.3));
        }
      } else if (this.train) {
        const t = this.train;
        const w = this.pickables[index];
        if (w) this.particles.burst(new THREE.Vector3(t.position.x + w.position.x, 2.4, 0.5), CONFETTI, 36, 5);
        const x0 = t.position.x;
        void this.tween(1.4, (p) => (t.position.x = x0 + p * p * 20), 0.5);
      }
    } else {
      this.hero.setPose('sad');
      setTimeout(() => this.hero.setPose('idle'), 900);
      const g = this.pickables[index];
      if (g) {
        const x0 = g.position.x;
        void this.tween(0.5, (p) => (g.position.x = x0 + Math.sin(p * Math.PI * 6) * 0.15 * (1 - p)));
      }
    }
  }

  // ---------------------------------------------------------------- loop

  private tween(dur: number, fn: (p: number) => void, delay = 0): Promise<void> {
    return new Promise((done) => {
      const tw: Tween = { t: -delay, dur, fn, done };
      this.tweens.push(tw);
    });
  }

  private update(dt: number) {
    this.t += dt;
    this.hero.update(dt);
    this.particles.update(dt);
    for (const tw of this.tweens.slice()) {
      tw.t += dt;
      if (tw.t < 0) continue;
      const p = Math.min(1, tw.t / tw.dur);
      tw.fn(p);
      if (p >= 1) {
        this.tweens.splice(this.tweens.indexOf(tw), 1);
        tw.done();
      }
    }
    for (const c of this.clouds) {
      c.position.x += dt * 0.3;
      if (c.position.x > 14) c.position.x = -14;
    }
    for (const o of this.items) {
      if (this.kind === 'balon' && o.userData['baseY'] !== undefined && !this.tweens.length) {
        o.position.y = (o.userData['baseY'] as number) + Math.sin(this.t * 1.6 + (o.userData['phase'] as number)) * 0.08;
      }
      o.traverse((c) => {
        if (c.userData['spin']) c.rotation.y = Math.sin(this.t * 1.2) * 0.22;
        if (c.userData['wheel'] && this.tweens.length) c.rotation.y += dt * 6;
      });
    }
  }

  dispose() {
    this.stage.dispose();
  }
}
