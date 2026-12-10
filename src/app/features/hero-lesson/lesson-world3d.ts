import * as THREE from 'three';
import type { LessonPose, LessonScene } from '../../core/hero-lessons';
import type { AdventureRound } from '../../games/adventure3d';
import { BakeryWorld, CONFETTI, ease, sign } from '../games/adventure3d/worlds3d';

const TABLE_Y = 1.33;
const CAKE_X = 0.6;
const COMPARE_X = [-0.4, 2.4];

/** A cake cut into slices of any size (`shares` sum to 1); the first `filled` slices are strawberry. */
export function slicedCake(shares: number[], filled = 0, radius = 1.3): THREE.Group {
  const g = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.25, radius * 1.25, 0.08, 40), new THREE.MeshStandardMaterial({ color: 0xffffff }));
  plate.receiveShadow = true;
  g.add(plate);
  const sponge = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.8 });
  const straw = new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.5 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xfff7ed, roughness: 0.6 });
  const berryMat = new THREE.MeshStandardMaterial({ color: 0xdc2626 });
  const gap = shares.length > 1 ? 0.035 : 0;
  let a = 0;
  shares.forEach((share, i) => {
    const len = share * Math.PI * 2;
    const a0 = a + gap / 2;
    const span = Math.max(0.01, len - gap);
    a += len;
    const segs = Math.max(4, Math.round(48 * share));
    const slice = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.6, segs, 1, false, a0, span), sponge);
    body.position.y = 0.34;
    body.castShadow = true;
    slice.add(body);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.14, segs, 1, false, a0, span), i < filled ? straw : cream);
    top.position.y = 0.71;
    slice.add(top);
    const mid = a0 + span / 2;
    if (i < filled) {
      const berries = Math.max(1, Math.round(share * 6));
      for (let k = 0; k < berries; k++) {
        const ang = a0 + (span * (k + 0.5)) / berries;
        const berry = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), berryMat);
        berry.position.set(Math.sin(ang) * radius * 0.65, 0.84, Math.cos(ang) * radius * 0.65);
        slice.add(berry);
      }
    }
    slice.userData['mid'] = mid;
    slice.position.set(Math.sin(mid) * 0.04, 0, Math.cos(mid) * 0.04);
    g.add(slice);
  });
  return g;
}

/**
 * The Kahramanla Ders stage: Odivon Pastanesi with the hero standing on the
 * counter, explaining, cutting cakes and pointing at slices. The practice
 * rounds reuse the bakery game's own rounds.
 */
export class LessonWorld extends BakeryWorld {
  private sceneKey = '';
  private spinning = true;

  protected override placeHero() {
    this.hero.root.position.set(-3.1, TABLE_Y, -1.1);
    this.hero.root.rotation.y = 0.55;
    this.stage.scene.add(this.hero.root);
  }

  pose(p: LessonPose) {
    this.hero.setPose(p);
  }

  private clear() {
    this.cakes.forEach((c) => this.stage.scene.remove(c));
    this.cakes = [];
    this.pickables = [];
  }

  private place(obj: THREE.Object3D, x: number, grow = true) {
    obj.position.set(x, TABLE_Y, -1);
    this.stage.scene.add(obj);
    this.cakes.push(obj);
    if (grow) {
      obj.scale.setScalar(0.01);
      void this.tween(0.45, (k) => obj.scale.setScalar(Math.max(0.01, ease(k))));
    }
  }

  /** Shows a lesson scene; the same scene twice in a row is left as it is. */
  showScene(scene: LessonScene) {
    const key = JSON.stringify(scene);
    if (key === this.sceneKey) return;
    this.sceneKey = key;
    this.clear();
    this.spinning = scene.kind !== 'compare';
    if (scene.kind === 'cake') {
      this.place(slicedCake(scene.shares, scene.filled ?? 0), CAKE_X);
    } else if (scene.kind === 'compare') {
      [scene.left, scene.right].forEach((side, i) => {
        const c = slicedCake(side.shares, side.filled, 1.05);
        // Turn the strawberry slice toward the camera so both are easy to compare.
        const mid = (c.children[1]?.userData['mid'] as number) ?? 0;
        c.rotation.y = -mid;
        c.userData['option'] = i;
        this.place(c, COMPARE_X[i]);
        this.pickables.push(c);
        const label = sign(side.label, 0.5, '#ffffff', '#0f172a', 1.6);
        label.position.set(COMPARE_X[i], TABLE_Y + 0.3, 0.45);
        label.userData['label'] = true;
        this.stage.scene.add(label);
        this.cakes.push(label);
      });
    }
  }

  /** True when the pointer is on a cake (the "cut" beats accept a tap on the cake). */
  hitsCake(ev: PointerEvent | MouseEvent): boolean {
    return !!this.stage.pick(ev, this.cakes.filter((c) => !c.userData['label']));
  }

  /** Knife comes down along each cut line, then the cake opens into equal slices. */
  async cut(parts: number, filled = 0) {
    const old = this.cakes.find((c) => !c.userData['label']);
    if (!old) return;
    this.spinning = false;
    const knife = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 2.9), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.25 }));
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.7), new THREE.MeshStandardMaterial({ color: 0x92400e }));
    handle.position.set(0, 0.12, 1.75);
    knife.add(blade, handle);
    old.add(knife);
    this.hero.setPose('point');
    // Cut lines run through the centre: parts/2 lines (an odd count still needs ceil).
    const lines = Math.max(1, Math.ceil(parts / 2));
    for (let i = 0; i < lines; i++) {
      knife.rotation.y = (i * Math.PI) / lines;
      await this.tween(0.25, (k) => (knife.position.y = 2.2 - ease(k) * 0.3));
      await this.tween(0.35, (k) => (knife.position.y = 1.9 - ease(k) * 1.5));
      await this.tween(0.25, (k) => (knife.position.y = 0.4 + ease(k) * 1.8));
    }
    old.remove(knife);
    const rot = old.rotation.y;
    this.clear();
    const fresh = slicedCake(Array(parts).fill(1 / parts), filled);
    fresh.rotation.y = rot;
    this.place(fresh, CAKE_X, false);
    this.sceneKey = JSON.stringify({ kind: 'cake', shares: Array(parts).fill(1 / parts), filled });
    // Slices open out so the equal parts are easy to see, then settle.
    await this.tween(0.8, (k) => {
      const d = 0.04 + Math.sin(k * Math.PI) * 0.35;
      for (const s of fresh.children) {
        const mid = s.userData['mid'];
        if (typeof mid === 'number') s.position.set(Math.sin(mid) * d, 0, Math.cos(mid) * d);
      }
    });
    this.particles.burst(new THREE.Vector3(CAKE_X, TABLE_Y + 1.1, -1), CONFETTI, 18, 3.5);
    this.spinning = true;
    this.hero.setPose('talk');
  }

  /** Bounces one of the compared cakes (the answer, after a second wrong try). */
  async highlight(option: number) {
    const c = this.pickables.find((p) => p.userData['option'] === option);
    if (!c) return;
    this.hero.setPose('point');
    await this.tween(0.9, (k) => (c.position.y = TABLE_Y + Math.abs(Math.sin(k * Math.PI * 3)) * 0.35));
  }

  async react(correct: boolean) {
    this.hero.setPose(correct ? 'cheer' : 'sad');
    if (correct) this.particles.burst(new THREE.Vector3(CAKE_X, TABLE_Y + 1.4, -1), CONFETTI, 26, 5);
    await this.wait(0.9);
    this.hero.setPose(correct ? 'talk' : 'think');
  }

  /** Practice rounds: the bakery game's own round, moved clear of the hero. */
  override showRound(round: AdventureRound) {
    this.sceneKey = '';
    this.spinning = true;
    super.showRound(round);
    for (const c of this.cakes) c.position.x += 1;
    this.hero.setPose('idle');
  }

  private narrow: boolean | null = null;

  protected override tick(dt: number) {
    if (this.spinning) super.tick(dt);
    // Phones: step back so the hero and the cakes both fit the tall view.
    const narrow = this.stage.camera.aspect < 0.9;
    if (narrow !== this.narrow) {
      this.narrow = narrow;
      const cam = this.stage.camera;
      if (narrow) {
        cam.position.set(-0.4, 6.6, 10.8);
        cam.lookAt(-0.4, 1.1, -1);
      } else {
        cam.position.set(0, 4.6, 6.2);
        cam.lookAt(0, 1.3, -1);
      }
    }
  }
}
