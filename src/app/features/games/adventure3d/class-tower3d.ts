import * as THREE from 'three';
import { Hero3D, Particles, addLights } from './heroes3d';
import { CONFETTI, GameStage, cloud, ease, sign, tree } from './worlds3d';

/**
 * Sınıf Kulesi: every 100 XP the class earns this week adds a floor. The tower
 * is scaled so the weekly goal always fits the view; a flag marks the goal.
 */

const HEIGHT = 5.2;
const COLORS = [0xf87171, 0xfbbf24, 0x34d399, 0x60a5fa, 0xa78bfa, 0xf472b6, 0x2dd4bf, 0xfb923c];

export class ClassTowerScene {
  private stage: GameStage;
  private particles: Particles;
  private hero = new Hero3D('odi');
  private tower = new THREE.Group();
  private goalGroup = new THREE.Group();
  private shown = 0;
  private goal = 10;
  private tweens: { t: number; dur: number; fn: (p: number) => void }[] = [];

  constructor(canvas: HTMLCanvasElement, host: HTMLElement) {
    this.stage = new GameStage(canvas, host);
    this.particles = new Particles(this.stage.scene);
  }

  init(): this {
    const s = this.stage.scene;
    s.background = new THREE.Color(0xdbeafe);
    addLights(s, 10);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), new THREE.MeshStandardMaterial({ color: 0x86efac, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    s.add(ground);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 0.3, 32), new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
    base.position.y = 0.15;
    base.receiveShadow = true;
    s.add(base, this.tower, this.goalGroup);
    for (const [x, z] of [[-4, -2], [4.2, -2.5], [-5.5, 1], [5.6, 0.5]]) {
      const t = tree(1.2);
      t.position.set(x, 0, z);
      s.add(t);
    }
    const c = cloud();
    c.position.set(-7, 7.5, -8);
    s.add(c);
    this.hero.root.scale.setScalar(0.55);
    s.add(this.hero.root);
    this.stage.camera.position.set(0, 4.2, 10.5);
    this.stage.camera.lookAt(0, 3, 0);
    this.stage.start((dt) => {
      this.tweens = this.tweens.filter((tw) => {
        tw.t += dt;
        const p = Math.min(1, Math.max(0, tw.t / tw.dur));
        tw.fn(p);
        return p < 1;
      });
      this.hero.update(dt);
      this.particles.update(dt);
      this.tower.rotation.y += dt * 0.15;
    });
    return this;
  }

  private floorH() {
    return HEIGHT / Math.max(1, this.goal);
  }

  /** Shows `floors` floors (beyond the goal the tower keeps growing a little). */
  setState(floors: number, goal: number) {
    if (goal !== this.goal || floors < this.shown) {
      this.goal = goal;
      this.tower.clear();
      this.shown = 0;
      this.drawGoal();
    }
    const cap = Math.min(floors, Math.round(goal * 1.3));
    const h = this.floorH();
    for (let i = this.shown; i < cap; i++) {
      const w = 1.9 - (i % 2) * 0.12;
      const block = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.92, w), new THREE.MeshStandardMaterial({ color: COLORS[i % COLORS.length], roughness: 0.5 }));
      block.castShadow = true;
      const y = 0.3 + h * i + h / 2;
      block.position.y = y + 4;
      block.rotation.y = (i % 4) * 0.2;
      this.tower.add(block);
      const delay = (i - this.shown) * 0.06;
      this.tweens.push({ t: -delay, dur: 0.5, fn: (p) => (block.position.y = y + 4 * (1 - ease(p))) });
    }
    const added = cap > this.shown && this.shown > 0;
    this.shown = Math.max(this.shown, cap);
    const top = 0.3 + h * this.shown;
    this.hero.root.position.set(0, top, 0.3);
    if (floors >= goal) {
      this.hero.setPose('cheer');
      this.particles.burst(new THREE.Vector3(0, top + 1, 0), CONFETTI, 50, 6);
    } else {
      this.hero.setPose(added ? 'cheer' : 'idle');
    }
  }

  private drawGoal() {
    this.goalGroup.clear();
    const y = 0.3 + HEIGHT;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, y + 0.6, 8), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    pole.position.set(1.9, (y + 0.6) / 2, 0);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.04), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
    flag.position.set(2.3, y + 0.35, 0);
    const line = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.03, 0.03), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    line.position.set(0.2, y, 0);
    const label = sign(`Hedef: ${this.goal} kat`, 0.55, '#ffffff', '#b91c1c', 2.6);
    label.position.set(-2.6, y + 0.15, 0);
    this.goalGroup.add(pole, flag, line, label);
  }

  dispose() {
    this.stage.dispose();
  }
}
