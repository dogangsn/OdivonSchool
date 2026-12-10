import * as THREE from 'three';
import { AdventureId, AdventureRound, CostumeId, HeroId } from '../../../games/adventure3d';
import { Hero3D, Particles, addLights } from './heroes3d';

/**
 * The three 3D worlds of the Macera oyunları. The Angular component owns the
 * game rules; a world only shows the current round and plays the animations.
 */

// ------------------------------------------------------------------ stage

class GameStage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  private clock = new THREE.Clock();
  private frame = 0;
  private resizeObs: ResizeObserver;
  private disposed = false;
  private raycaster = new THREE.Raycaster();

  constructor(
    readonly canvas: HTMLCanvasElement,
    private host: HTMLElement
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(host);
    this.resize();
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Narrow (phone) screens: widen the view so all three choices fit.
    this.camera.fov = w / h < 0.9 ? 68 : 50;
    this.camera.updateProjectionMatrix();
  }

  start(update: (dt: number, t: number) => void) {
    const loop = () => {
      if (this.disposed) return;
      const dt = Math.min(0.05, this.clock.getDelta());
      update(dt, this.clock.elapsedTime);
      this.renderer.render(this.scene, this.camera);
      this.frame = requestAnimationFrame(loop);
    };
    loop();
  }

  pick(ev: PointerEvent | MouseEvent, targets: THREE.Object3D[]): THREE.Object3D | null {
    const r = this.canvas.getBoundingClientRect();
    const p = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(p, this.camera);
    const hits = this.raycaster.intersectObjects(targets, true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && !targets.includes(o)) o = o.parent;
      if (o) return o;
    }
    return null;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObs.disconnect();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
      for (const x of list) {
        (x as THREE.MeshStandardMaterial).map?.dispose();
        x.dispose();
      }
    });
    this.renderer.dispose();
  }
}

// ------------------------------------------------------------------ helpers

const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);

/** A sign: rounded board with big text, drawn on a canvas. */
function signTexture(text: string, bg: string, fg: string): { tex: THREE.CanvasTexture; aspect: number } {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  let size = 96;
  const font = (s: number) => `800 ${s}px Lexend, system-ui, sans-serif`;
  ctx.font = font(size);
  const maxW = 900;
  while (ctx.measureText(text).width > maxW && size > 40) {
    size -= 4;
    ctx.font = font(size);
  }
  const w = Math.max(220, Math.ceil(ctx.measureText(text).width) + 80);
  const h = Math.round(size * 1.7);
  c.width = w;
  c.height = h;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, h * 0.28);
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(15,23,42,0.18)';
  ctx.stroke();
  ctx.font = font(size);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + size * 0.05);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, aspect: w / h };
}

function sign(text: string, height: number, bg = '#ffffff', fg = '#1e293b', maxWidth = 3): THREE.Mesh {
  const { tex, aspect } = signTexture(text, bg, fg);
  let h = height;
  let w = h * aspect;
  if (w > maxWidth) {
    w = maxWidth;
    h = w / aspect;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }));
  return m;
}

function tree(scale = 1, color = 0x16a34a): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.8, 8), new THREE.MeshStandardMaterial({ color: 0x92400e }));
  trunk.position.y = 0.4;
  trunk.castShadow = true;
  g.add(trunk);
  const leaves = new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true });
  [[0, 1.1, 0.7], [0, 1.6, 0.55], [0, 2.0, 0.38]].forEach(([x, y, r]) => {
    const c = new THREE.Mesh(new THREE.ConeGeometry(r, 0.8, 8), leaves);
    c.position.set(x, y, 0);
    c.castShadow = true;
    g.add(c);
  });
  g.scale.setScalar(scale);
  return g;
}

function cloud(): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6 + Math.random() * 0.5, 0), m);
    s.position.set(i * 0.7 - 1.4, Math.random() * 0.3, Math.random() * 0.4);
    g.add(s);
  }
  return g;
}

interface Tween {
  t: number;
  dur: number;
  fn: (p: number) => void;
  done: () => void;
}

const CONFETTI = [0xfbbf24, 0x34d399, 0x38bdf8, 0xfb7185, 0xa78bfa];

// ------------------------------------------------------------------ base

export abstract class AdventureWorld {
  protected stage: GameStage;
  protected hero: Hero3D;
  protected particles: Particles;
  protected pickables: THREE.Object3D[] = [];
  private tweens: Tween[] = [];

  constructor(canvas: HTMLCanvasElement, host: HTMLElement, heroId: HeroId, costume: CostumeId = 'yok') {
    this.stage = new GameStage(canvas, host);
    this.particles = new Particles(this.stage.scene);
    this.hero = new Hero3D(heroId, costume);
  }

  /** Builds the scene and starts the render loop (after subclass fields exist). */
  init(): this {
    this.build();
    this.placeHero();
    this.stage.start((dt, t) => {
      this.tweens = this.tweens.filter((tw) => {
        tw.t += dt;
        const p = Math.min(1, tw.t / tw.dur);
        tw.fn(p);
        if (p >= 1) tw.done();
        return p < 1;
      });
      this.hero.update(dt);
      this.particles.update(dt);
      this.tick(dt, t);
    });
    return this;
  }

  /** Swaps the hero (intro screen). */
  setHero(id: HeroId) {
    if (id === this.hero.id) return;
    const old = this.hero.root;
    const parent = old.parent ?? this.stage.scene;
    this.hero = new Hero3D(id, this.hero.costume);
    this.hero.root.position.copy(old.position);
    this.hero.root.rotation.copy(old.rotation);
    parent.remove(old);
    parent.add(this.hero.root);
    this.hero.setPose('cheer');
    this.after(0.9, () => this.hero.setPose(this.restPose()));
  }

  setCostume(c: CostumeId) {
    this.hero.setCostume(c);
    this.hero.setPose('cheer');
    this.after(0.9, () => this.hero.setPose(this.restPose()));
  }

  /** Index of the option under the pointer, if the world shows clickable choices. */
  pickOption(ev: PointerEvent | MouseEvent): number | null {
    const o = this.stage.pick(ev, this.pickables);
    const i = o?.userData['option'];
    return typeof i === 'number' ? i : null;
  }

  dispose() {
    this.stage.dispose();
  }

  protected tween(dur: number, fn: (p: number) => void): Promise<void> {
    return new Promise((done) => this.tweens.push({ t: 0, dur: Math.max(0.001, dur), fn, done }));
  }

  protected after(sec: number, fn: () => void) {
    void this.tween(sec, () => {}).then(fn);
  }

  protected wait(sec: number): Promise<void> {
    return this.tween(sec, () => {});
  }

  /** Jump the hero along an arc to a point. */
  protected async jumpTo(to: THREE.Vector3, dur = 0.6, height = 1.6) {
    const from = this.hero.root.position.clone();
    this.hero.setPose('jump');
    await this.tween(dur, (p) => {
      this.hero.root.position.lerpVectors(from, to, p);
      this.hero.root.position.y += Math.sin(p * Math.PI) * height;
    });
    this.hero.setPose('idle');
  }

  protected restPose(): 'idle' | 'run' {
    return 'idle';
  }

  protected abstract build(): void;
  protected abstract placeHero(): void;
  protected abstract tick(dt: number, t: number): void;
  /** Shows a new question's choices. */
  abstract showRound(round: AdventureRound, index: number): void;
  /** Plays the answer. Resolves when the animation is over. */
  abstract playAnswer(pick: number, correct: boolean, correctIndex: number): Promise<void>;
  /** The victory moment on the result screen. */
  abstract celebrate(): Promise<void>;
}

// ------------------------------------------------------------------ Sayı Koşusu

const LANES = [-2.4, 0, 2.4];
const GATE_COLORS = ['#fde68a', '#bae6fd', '#fbcfe8'];

export class RunnerWorld extends AdventureWorld {
  private roadTex!: THREE.CanvasTexture;
  private scenery: THREE.Object3D[] = [];
  private gate: THREE.Group | null = null;
  private gateArches: THREE.Group[] = [];
  private speed = 0;
  private targetSpeed = 6;
  private waitingZ = -6.5;

  protected override restPose(): 'run' {
    return 'run';
  }

  protected build() {
    const s = this.stage.scene;
    s.background = new THREE.Color(0xbae6fd);
    s.fog = new THREE.Fog(0xbae6fd, 30, 80);
    addLights(s, 16);
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x86efac }));
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    s.add(grass);
    // Road with lane markings (scrolls via texture offset).
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fcd9a8';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 0, 14, 256);
    ctx.fillRect(242, 0, 14, 256);
    ctx.fillStyle = '#ffffff';
    [85, 171].forEach((x) => ctx.fillRect(x - 4, 0, 8, 120));
    this.roadTex = new THREE.CanvasTexture(c);
    this.roadTex.wrapS = this.roadTex.wrapT = THREE.RepeatWrapping;
    this.roadTex.repeat.set(1, 20);
    this.roadTex.colorSpace = THREE.SRGBColorSpace;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 200), new THREE.MeshStandardMaterial({ map: this.roadTex }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.01, -80);
    road.receiveShadow = true;
    s.add(road);
    // Scenery that loops past.
    const flowerColors = [0xf472b6, 0xfacc15, 0xffffff, 0xa78bfa];
    for (let i = 0; i < 26; i++) {
      const side = i % 2 ? 1 : -1;
      const o = i % 3 === 0 ? this.flower(flowerColors[i % 4]) : tree(0.8 + Math.random() * 0.6, i % 4 ? 0x16a34a : 0x65a30d);
      o.position.set(side * (5 + Math.random() * 6), 0, -i * 3.6 + 8);
      this.scenery.push(o);
      s.add(o);
    }
    for (let i = 0; i < 5; i++) {
      const cl = cloud();
      cl.position.set(-14 + i * 7, 9 + Math.random() * 3, -40 - Math.random() * 10);
      s.add(cl);
    }
    this.stage.camera.position.set(0, 4.4, 7.2);
    this.stage.camera.lookAt(0, 1.2, -6);
  }

  private flower(color: number): THREE.Group {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), new THREE.MeshStandardMaterial({ color: 0x15803d }));
    stem.position.y = 0.25;
    g.add(stem);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshStandardMaterial({ color }));
    head.position.y = 0.55;
    g.add(head);
    g.scale.setScalar(1.6);
    return g;
  }

  protected placeHero() {
    this.hero.root.position.set(LANES[1], 0, 0);
    this.hero.root.rotation.y = Math.PI;
    this.stage.scene.add(this.hero.root);
    this.hero.setPose('run');
  }

  showRound(round: AdventureRound) {
    if (this.gate) this.stage.scene.remove(this.gate);
    const g = new THREE.Group();
    this.gateArches = [];
    this.pickables = [];
    round.options.forEach((text, i) => {
      const arch = new THREE.Group();
      arch.position.x = LANES[i];
      const postMat = new THREE.MeshStandardMaterial({ color: 0x6366f1 });
      [-0.95, 0.95].forEach((x) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.8, 10), postMat);
        post.position.set(x, 1.4, 0);
        post.castShadow = true;
        arch.add(post);
      });
      const board = sign(text, 1.05, GATE_COLORS[i], '#1e293b', 2.3);
      board.position.set(0, 3.05, 0);
      arch.add(board);
      // A see-through "doorway" so the whole gate is clickable.
      const door = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18 }));
      door.position.y = 1.3;
      arch.add(door);
      arch.userData['option'] = i;
      arch.userData['door'] = door;
      arch.userData['board'] = board;
      this.pickables.push(arch);
      this.gateArches.push(arch);
      g.add(arch);
    });
    g.position.z = -45;
    this.gate = g;
    this.stage.scene.add(g);
    this.targetSpeed = 16;
  }

  async playAnswer(pick: number, correct: boolean) {
    const gate = this.gate;
    if (!gate) return;
    // Change lane.
    const fromX = this.hero.root.position.x;
    const toX = LANES[pick];
    this.targetSpeed = 9;
    await this.tween(0.3, (p) => (this.hero.root.position.x = fromX + (toX - fromX) * ease(p)));
    // Run through the gate.
    const startZ = gate.position.z;
    await this.tween(0.45 + Math.abs(startZ) * 0.012, (p) => (gate.position.z = startZ + (0.2 - startZ) * p));
    const door = this.gateArches[pick].userData['door'] as THREE.Mesh;
    const doorMat = door.material as THREE.MeshBasicMaterial;
    doorMat.opacity = 0.55;
    if (correct) {
      doorMat.color.set(0x22c55e);
      this.particles.burst(new THREE.Vector3(toX, 2, 0), CONFETTI, 30, 6);
      this.hero.setPose('cheer');
      await this.wait(0.8);
    } else {
      doorMat.color.set(0xef4444);
      this.particles.burst(new THREE.Vector3(toX, 1, 0), [0x94a3b8, 0xef4444], 14, 3);
      this.hero.setPose('fall');
      this.targetSpeed = 0;
      await this.wait(0.9);
    }
    this.hero.setPose('run');
    this.targetSpeed = 6;
    // Let the gate fly past.
    const z0 = gate.position.z;
    await this.tween(0.5, (p) => (gate.position.z = z0 + 10 * p));
    this.stage.scene.remove(gate);
    this.gate = null;
  }

  async celebrate() {
    this.targetSpeed = 0;
    this.hero.setPose('cheer');
    this.particles.burst(new THREE.Vector3(this.hero.root.position.x, 2, 0), CONFETTI, 60, 7);
    await this.wait(1);
  }

  protected tick(dt: number, t: number) {
    // Gate approaches, then waits for an answer.
    if (this.gate && this.gate.position.z < this.waitingZ && this.targetSpeed > 0) {
      this.gate.position.z = Math.min(this.waitingZ, this.gate.position.z + this.speed * dt);
      if (this.gate.position.z >= this.waitingZ) this.targetSpeed = 3;
    }
    this.speed += (this.targetSpeed - this.speed) * Math.min(1, dt * 3);
    const move = this.speed * dt;
    this.roadTex.offset.y += move / 10;
    for (const o of this.scenery) {
      o.position.z += move;
      if (o.position.z > 10) o.position.z -= 94;
    }
    // Gentle bob of the waiting gate signs.
    for (const a of this.gateArches) (a.userData['board'] as THREE.Object3D).position.y = 3.05 + Math.sin(t * 3 + a.position.x) * 0.06;
    if (this.hero.currentPose === 'run' && this.speed < 1) this.hero.setPose('idle');
    else if (this.hero.currentPose === 'idle' && this.speed > 2) this.hero.setPose('run');
  }
}

// ------------------------------------------------------------------ Kule Ustası

const BLOCK_H = 0.7;
const BLOCK_COLORS = [0xf87171, 0xfbbf24, 0x34d399, 0x60a5fa, 0xa78bfa, 0xf472b6, 0x2dd4bf, 0xfb923c];

export class TowerWorld extends AdventureWorld {
  private top = 0.6;
  private floors = 0;
  private hook: THREE.Group | null = null;
  private block: THREE.Mesh | null = null;
  private camY = 0;
  private swingT = 0;
  private clouds: THREE.Group[] = [];

  protected build() {
    const s = this.stage.scene;
    s.background = new THREE.Color(0xe0f2fe);
    addLights(s, 10);
    const ground = new THREE.Mesh(new THREE.CylinderGeometry(7, 7.4, 1, 40), new THREE.MeshStandardMaterial({ color: 0x86efac }));
    ground.position.y = -0.5;
    ground.receiveShadow = true;
    s.add(ground);
    const sea = new THREE.Mesh(new THREE.CircleGeometry(80, 40), new THREE.MeshStandardMaterial({ color: 0x7dd3fc }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.8;
    s.add(sea);
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 2.2), new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
    base.position.y = 0.3;
    base.castShadow = base.receiveShadow = true;
    s.add(base);
    [[-4, -2], [4.5, -1], [-3.5, 3], [3.8, 3.2], [0, -5]].forEach(([x, z], i) => {
      const t = tree(0.9 + (i % 3) * 0.25);
      t.position.set(x, 0, z);
      s.add(t);
    });
    for (let i = 0; i < 8; i++) {
      const c = cloud();
      c.position.set(-12 + (i % 4) * 8, 3 + i * 2.2, -8 - (i % 3) * 3);
      this.clouds.push(c);
      s.add(c);
    }
    this.updateCamera(1);
  }

  protected placeHero() {
    this.hero.root.position.set(0, this.top, 0);
    this.stage.scene.add(this.hero.root);
  }

  private updateCamera(k: number) {
    this.camY += (this.top - this.camY) * k;
    this.stage.camera.position.set(0, this.camY + 2.6, 9.6);
    this.stage.camera.lookAt(0, this.camY + 2.1, 0);
  }

  showRound(_: AdventureRound, index: number) {
    if (this.hook) this.stage.scene.remove(this.hook);
    const hook = new THREE.Group();
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3, 6), new THREE.MeshStandardMaterial({ color: 0x334155 }));
    rope.position.y = 1.5;
    hook.add(rope);
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, BLOCK_H, 1.8),
      new THREE.MeshStandardMaterial({ color: BLOCK_COLORS[index % BLOCK_COLORS.length], roughness: 0.5 })
    );
    block.castShadow = true;
    // Windows so the floors look like a building.
    const win = new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfde047, emissiveIntensity: 0.25 });
    [-0.45, 0.45].forEach((x) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.32, 0.05), win);
      w.position.set(x, 0, 0.91);
      block.add(w);
    });
    hook.add(block);
    hook.position.set(0, this.top + 2.7, 0);
    hook.scale.setScalar(0.01);
    this.stage.scene.add(hook);
    this.hook = hook;
    this.block = block;
    void this.tween(0.4, (p) => hook.scale.setScalar(Math.max(0.01, ease(p))));
  }

  async playAnswer(_: number, correct: boolean) {
    const hook = this.hook;
    const block = this.block;
    if (!hook || !block) return;
    // Detach the block from the swinging hook into the world.
    block.getWorldPosition(block.position);
    block.rotation.set(0, 0, 0);
    hook.remove(block);
    this.stage.scene.add(block);
    this.stage.scene.remove(hook);
    this.hook = null;
    if (correct) {
      const from = block.position.clone();
      const landY = this.top + BLOCK_H / 2;
      const heroFrom = this.hero.root.position.clone();
      this.hero.setPose('jump');
      await this.tween(0.55, (p) => {
        block.position.set(from.x * (1 - p), from.y + (landY - from.y) * ease(p), 0);
        this.hero.root.position.y = heroFrom.y + Math.sin(p * Math.PI) * 2.0 + (BLOCK_H * p);
      });
      block.position.set(0, landY, 0);
      block.receiveShadow = true;
      this.top += BLOCK_H;
      this.floors++;
      this.hero.root.position.y = this.top;
      this.particles.burst(new THREE.Vector3(0, this.top, 0), CONFETTI, 26, 5);
      this.hero.setPose('cheer');
      await this.wait(0.9);
      this.hero.setPose('idle');
    } else {
      // The block misses and tumbles down beside the tower.
      const from = block.position.clone();
      const side = Math.random() < 0.5 ? -1 : 1;
      this.hero.setPose('sad');
      await this.tween(0.9, (p) => {
        block.position.set(from.x + side * 2.6 * p, from.y - (from.y + 0.4) * p * p, from.z + 0.8 * p);
        block.rotation.z = side * p * 2.2;
        block.rotation.x = p * 1.3;
      });
      this.particles.burst(block.position.clone(), [0x94a3b8, 0xcbd5e1], 16, 3);
      this.stage.scene.remove(block);
      await this.wait(0.3);
      this.hero.setPose('idle');
    }
    this.block = null;
  }

  async celebrate() {
    // A flag on top of the finished tower.
    const flag = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 8), new THREE.MeshStandardMaterial({ color: 0x475569 }));
    pole.position.y = 0.7;
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.38), new THREE.MeshStandardMaterial({ color: 0xef4444, side: THREE.DoubleSide }));
    cloth.position.set(0.3, 1.2, 0);
    flag.add(pole, cloth);
    flag.position.set(-0.6, this.top, 0.4);
    this.stage.scene.add(flag);
    this.hero.setPose('cheer');
    this.particles.burst(new THREE.Vector3(0, this.top + 1, 0), CONFETTI, 60, 7);
    await this.wait(1);
  }

  protected tick(dt: number, t: number) {
    this.updateCamera(Math.min(1, dt * 2.5));
    if (this.hook) {
      this.swingT += dt;
      this.hook.rotation.z = Math.sin(this.swingT * 2.2) * 0.12;
      this.hook.position.y = this.top + 2.7 + Math.sin(t * 2) * 0.05;
    }
    for (const c of this.clouds) {
      c.position.x += dt * 0.4;
      if (c.position.x > 16) c.position.x = -16;
    }
  }

  get height(): number {
    return this.floors;
  }
}

// ------------------------------------------------------------------ Ada Atlama

const ISLAND_X = [-3.2, 0, 3.2];
const ISLAND_GAP = 5.6;

export class IslandWorld extends AdventureWorld {
  private water!: THREE.Mesh;
  private waterBase!: Float32Array;
  private here!: THREE.Group;
  private ahead: THREE.Group[] = [];
  private camZ = 0;
  private z = 0;

  protected build() {
    const s = this.stage.scene;
    s.background = new THREE.Color(0xbfe9ff);
    s.fog = new THREE.Fog(0xbfe9ff, 25, 70);
    const sun = addLights(s, 14);
    sun.position.set(5, 14, 6);
    const geo = new THREE.PlaneGeometry(140, 140, 70, 70);
    geo.rotateX(-Math.PI / 2);
    this.waterBase = Float32Array.from(geo.attributes['position'].array as ArrayLike<number>);
    this.water = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.25, metalness: 0.1, flatShading: true, transparent: true, opacity: 0.92 }));
    this.water.position.y = -0.25;
    this.water.receiveShadow = true;
    s.add(this.water);
    this.here = this.island(null, 1.6);
    s.add(this.here);
    for (let i = 0; i < 4; i++) {
      const c = cloud();
      c.position.set(-12 + i * 8, 8 + Math.random() * 2, -30);
      s.add(c);
    }
    this.updateCamera(1);
  }

  private island(text: string | null, radius = 1.25): THREE.Group {
    const g = new THREE.Group();
    const sand = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.2, 0.8, 24), new THREE.MeshStandardMaterial({ color: 0xfde68a, flatShading: true }));
    sand.position.y = -0.2;
    sand.receiveShadow = sand.castShadow = true;
    g.add(sand);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.88, radius * 0.95, 0.14, 24), new THREE.MeshStandardMaterial({ color: 0x4ade80 }));
    top.position.y = 0.25;
    top.receiveShadow = true;
    g.add(top);
    g.userData['top'] = top;
    if (Math.random() < 0.5) {
      const palm = tree(0.55, 0x22c55e);
      palm.position.set(-radius * 0.55, 0.3, -radius * 0.4);
      g.add(palm);
    }
    if (text) {
      const board = sign(text, 1.0, '#ffffff', '#0f172a', 2.9);
      board.position.set(0, 2.25, 0.3);
      g.add(board);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6), new THREE.MeshStandardMaterial({ color: 0x92400e }));
      post.position.set(0, 1.0, 0.2);
      g.add(post);
    }
    return g;
  }

  protected placeHero() {
    this.hero.root.position.set(0, 0.32, 0);
    this.hero.root.rotation.y = Math.PI;
    this.stage.scene.add(this.hero.root);
  }

  private updateCamera(k: number) {
    this.camZ += (this.z - this.camZ) * k;
    this.stage.camera.position.set(0, 5.4, this.camZ + 6.8);
    this.stage.camera.lookAt(0, 0.9, this.camZ - 3.6);
  }

  showRound(round: AdventureRound) {
    this.ahead.forEach((a) => this.stage.scene.remove(a));
    this.ahead = [];
    this.pickables = [];
    const z = this.z - ISLAND_GAP;
    round.options.forEach((text, i) => {
      const isl = this.island(text);
      isl.position.set(ISLAND_X[i], -2.5, z);
      isl.userData['option'] = i;
      this.stage.scene.add(isl);
      this.ahead.push(isl);
      this.pickables.push(isl);
      void this.tween(0.6 + i * 0.12, (p) => (isl.position.y = -2.5 + 2.5 * ease(p)));
    });
    this.hero.root.rotation.y = Math.PI;
  }

  async playAnswer(pick: number, correct: boolean, correctIndex: number) {
    const target = this.ahead[pick];
    if (!target) return;
    this.pickables = [];
    const landing = new THREE.Vector3(target.position.x, 0.32, target.position.z);
    await this.jumpTo(landing, 0.7, 2);
    const old = this.here;
    if (correct) {
      ((target.userData['top'] as THREE.Mesh).material as THREE.MeshStandardMaterial).emissive.set(0x16a34a);
      this.particles.burst(new THREE.Vector3(landing.x, 1.4, landing.z), CONFETTI, 30, 5);
      this.hero.setPose('cheer');
      await this.wait(0.8);
      this.hero.setPose('idle');
    } else {
      // The wrong island sinks, splash, the hero swims to the right one.
      this.hero.setPose('fall');
      const heroY = this.hero.root.position.y;
      await this.tween(0.7, (p) => {
        target.position.y = -2.4 * p;
        this.hero.root.position.y = heroY - 1.3 * p;
      });
      this.particles.burst(new THREE.Vector3(landing.x, 0.1, landing.z), [0xe0f2fe, 0x7dd3fc, 0xffffff], 34, 4);
      await this.wait(0.3);
      const right = this.ahead[correctIndex];
      this.hero.setPose('jump');
      await this.jumpTo(new THREE.Vector3(right.position.x, 0.32, right.position.z), 0.8, 2.4);
      this.hero.setPose('sad');
      await this.wait(0.6);
      this.hero.setPose('idle');
    }
    const keep = correct ? target : this.ahead[correctIndex];
    const sink = this.ahead.filter((a) => a !== keep && a.position.y > -2);
    await this.tween(0.5, (p) => sink.forEach((a) => (a.position.y = -2.4 * p)));
    sink.forEach((a) => this.stage.scene.remove(a));
    this.stage.scene.remove(old);
    this.ahead = [];
    this.here = keep;
    this.z = keep.position.z;
    // Re-centre: slide the world so the next islands line up in front.
    const dx = keep.position.x;
    await this.tween(0.5, (p) => {
      const k = ease(p);
      keep.position.x = dx * (1 - k);
      this.hero.root.position.x = dx * (1 - k);
    });
  }

  async celebrate() {
    this.hero.setPose('cheer');
    this.particles.burst(new THREE.Vector3(0, 1.6, this.z), CONFETTI, 60, 7);
    await this.wait(1);
  }

  protected tick(dt: number, t: number) {
    this.updateCamera(Math.min(1, dt * 2));
    const pos = this.water.geometry.attributes['position'];
    const arr = pos.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const x = this.waterBase[i];
      const z = this.waterBase[i + 2];
      arr[i + 1] = Math.sin(x * 0.6 + t * 1.6) * 0.08 + Math.cos(z * 0.5 + t * 1.2) * 0.08;
    }
    pos.needsUpdate = true;
    // Keep the sea under the camera as we travel.
    this.water.position.z = Math.round(this.camZ / 10) * 10;
    for (const a of this.ahead) a.rotation.y = Math.sin(t * 0.8 + a.position.x) * 0.04;
  }
}


// ------------------------------------------------------------------ Labirent Kaçışı

const ROOM = 9;
const DOOR_X = [-2.7, 0, 2.7];
const DOOR_COLORS = ['#fde68a', '#bae6fd', '#fbcfe8'];

export class MazeWorld extends AdventureWorld {
  private hedge = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.9, flatShading: true });
  private rooms: THREE.Group[] = [];
  private doors: THREE.Group[] = [];
  private z = 0;
  private camZ = 0;

  protected build() {
    const s = this.stage.scene;
    s.background = new THREE.Color(0xc7f9cc);
    s.fog = new THREE.Fog(0xc7f9cc, 14, 40);
    addLights(s, 14);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 400), new THREE.MeshStandardMaterial({ color: 0xa3e635 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.z = -150;
    ground.receiveShadow = true;
    s.add(ground);
    this.addCorridor(0);
    this.updateCamera(1);
  }

  private wall(w: number, x: number, z: number, depth = 0.6): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, depth), this.hedge);
    m.position.set(x, 1.1, z);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  /** Side hedges and a path from z0 forward one room. */
  private addCorridor(z0: number) {
    const g = new THREE.Group();
    const path = new THREE.Mesh(new THREE.PlaneGeometry(8.4, ROOM), new THREE.MeshStandardMaterial({ color: 0xfde68a }));
    path.rotation.x = -Math.PI / 2;
    path.position.set(0, 0.01, z0 - ROOM / 2 + 1);
    path.receiveShadow = true;
    g.add(path);
    g.add(this.wall(0.6, -4.5, z0 - ROOM / 2 + 1, ROOM));
    g.add(this.wall(0.6, 4.5, z0 - ROOM / 2 + 1, ROOM));
    // A few flowers on the hedges.
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshStandardMaterial({ color: [0xf472b6, 0xfacc15, 0xffffff, 0xa78bfa][i] }));
      f.position.set(i % 2 ? 4.2 : -4.2, 1.4 + (i % 3) * 0.3, z0 - 1 - i * 1.6);
      g.add(f);
    }
    this.stage.scene.add(g);
    this.rooms.push(g);
  }

  protected placeHero() {
    this.hero.root.position.set(0, 0, 0);
    this.hero.root.rotation.y = Math.PI;
    this.stage.scene.add(this.hero.root);
  }

  private updateCamera(k: number) {
    this.camZ += (this.hero.root.position.z - this.camZ) * k;
    this.stage.camera.position.set(0, 6.6, this.camZ + 4.2);
    this.stage.camera.lookAt(0, 0, this.camZ - 4.2);
  }

  showRound(round: AdventureRound) {
    const wallZ = this.z - ROOM + 2;
    const g = new THREE.Group();
    this.doors = [];
    this.pickables = [];
    // Front hedge with three doorways.
    const gaps = DOOR_X.map((x) => [x - 0.85, x + 0.85]);
    let from = -4.8;
    for (const [a, b] of gaps) {
      if (a > from) g.add(this.wall(a - from, (a + from) / 2, wallZ));
      from = b;
    }
    g.add(this.wall(4.8 - from, (4.8 + from) / 2, wallZ));
    round.options.forEach((text, i) => {
      const door = new THREE.Group();
      door.position.set(DOOR_X[i], 0, wallZ);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.1, 0.2), new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.7 }));
      panel.position.y = 1.05;
      panel.castShadow = true;
      door.add(panel);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.6 }));
      knob.position.set(0.55, 1, 0.14);
      door.add(knob);
      const board = sign(text, 0.7, DOOR_COLORS[i], '#1e293b', 1.65);
      board.position.set(0, 1.45, 0.13);
      board.position.y -= 1.05;
      panel.add(board);
      door.userData['option'] = i;
      door.userData['panel'] = panel;
      this.doors.push(door);
      this.pickables.push(door);
      g.add(door);
    });
    this.stage.scene.add(g);
    this.rooms.push(g);
    this.addCorridor(wallZ);
    // Drop rooms far behind.
    while (this.rooms.length > 8) this.stage.scene.remove(this.rooms.shift()!);
  }

  private async walkTo(x: number, z: number, dur: number) {
    const from = this.hero.root.position.clone();
    this.hero.setPose('run');
    if (Math.abs(x - from.x) + Math.abs(z - from.z) > 0.01) this.hero.root.rotation.y = Math.atan2(x - from.x, z - from.z);
    await this.tween(dur, (p) => this.hero.root.position.set(from.x + (x - from.x) * p, 0, from.z + (z - from.z) * p));
    this.hero.root.rotation.y = Math.PI;
    this.hero.setPose('idle');
  }

  private async openDoor(i: number, color: number) {
    const panel = this.doors[i].userData['panel'] as THREE.Mesh;
    (panel.material as THREE.MeshStandardMaterial).color.set(color);
    await this.tween(0.45, (p) => (panel.position.y = 1.05 + 2.4 * ease(p)));
  }

  async playAnswer(pick: number, correct: boolean, correctIndex: number) {
    this.pickables = [];
    const wallZ = this.z - ROOM + 2;
    await this.walkTo(DOOR_X[pick], wallZ + 1.2, 0.7);
    if (correct) {
      await this.openDoor(pick, 0x22c55e);
      this.particles.burst(new THREE.Vector3(DOOR_X[pick], 2, wallZ), CONFETTI, 26, 5);
      this.hero.setPose('cheer');
      await this.wait(0.7);
    } else {
      const panel = this.doors[pick].userData['panel'] as THREE.Mesh;
      (panel.material as THREE.MeshStandardMaterial).color.set(0xef4444);
      this.hero.setPose('fall');
      const x0 = this.doors[pick].position.x;
      await this.tween(0.5, (p) => (this.doors[pick].position.x = x0 + Math.sin(p * Math.PI * 6) * 0.08 * (1 - p)));
      this.hero.setPose('sad');
      await this.wait(0.4);
      await this.walkTo(DOOR_X[correctIndex], wallZ + 1.2, 0.5);
      await this.openDoor(correctIndex, 0x22c55e);
    }
    const door = correct ? pick : correctIndex;
    await this.walkTo(DOOR_X[door], wallZ - 1, 0.45);
    this.z = wallZ - 3;
    await this.walkTo(0, this.z, 0.5);
  }

  async celebrate() {
    // Treasure chest at the exit.
    const chest = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x92400e });
    const gold = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.6, roughness: 0.3, emissive: 0xb45309, emissiveIntensity: 0.3 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 0.8), wood);
    box.position.y = 0.3;
    const lid = new THREE.Group();
    lid.position.set(0, 0.6, -0.4);
    const lidM = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.25, 0.8), wood);
    lidM.position.set(0, 0.12, 0.4);
    lid.add(lidM);
    const coins = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold);
    coins.position.y = 0.55;
    coins.scale.set(1.2, 0.5, 0.8);
    chest.add(box, lid, coins);
    chest.position.set(0, 0, this.z - 2.5);
    this.stage.scene.add(chest);
    await this.tween(0.6, (p) => (lid.rotation.x = -1.6 * ease(p)));
    this.particles.burst(new THREE.Vector3(0, 1.2, this.z - 2.5), [0xfacc15, 0xfde047, 0xf59e0b], 50, 6);
    this.hero.setPose('cheer');
    await this.wait(1);
  }

  protected tick(dt: number) {
    this.updateCamera(Math.min(1, dt * 3));
  }
}

const WORLDS: Record<AdventureId, new (c: HTMLCanvasElement, h: HTMLElement, hero: HeroId, costume: CostumeId) => AdventureWorld> = {
  kosu: RunnerWorld,
  kule: TowerWorld,
  ada: IslandWorld,
  labirent: MazeWorld,
};

export function createWorld(id: AdventureId, canvas: HTMLCanvasElement, host: HTMLElement, hero: HeroId, costume: CostumeId = 'yok'): AdventureWorld {
  return new WORLDS[id](canvas, host, hero, costume).init();
}
