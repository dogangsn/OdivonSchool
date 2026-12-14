import { AfterViewInit, Component, ElementRef, NgZone, OnDestroy, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CircuitMode, ELEMENTS, MOLECULES_3D, MoleculeId, SOLIDS, SURFACES_3D, Surface3dId, WAVE_MODES, WaveMode, anim3d } from '../../core/animations3d';
import { Stage, webglAvailable } from './stage';
import { SCENES, SceneController } from './scenes';

/** /canlandirma/:slug — tek bir 3B sahne, yan panel ve kontroller. */
@Component({
  selector: 'app-anim-page',
  imports: [RouterLink],
  templateUrl: './anim-page.html',
  styleUrl: './anim-page.scss',
})
export class AnimPage implements AfterViewInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private zone = inject(NgZone);
  private canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private host = viewChild<ElementRef<HTMLElement>>('host');

  readonly slug = this.route.snapshot.paramMap.get('slug') ?? '';
  readonly info = anim3d(this.slug);
  readonly solids = SOLIDS;
  readonly elements = ELEMENTS;
  readonly waveModes = WAVE_MODES;
  readonly surfaces = SURFACES_3D;
  readonly molecules = MOLECULES_3D;
  readonly supported = webglAvailable();

  title = signal('');
  text = signal('');
  extra = signal<string[]>([]);
  status = signal('');

  // Controls state
  speed = signal(30);
  labels = signal(true);
  tilt = signal(23.5);
  orbitSpeed = signal(0.25);
  playing = signal(true);
  membrane = signal(true);
  solid = signal('kup');
  wire = signal(false);
  z = signal(6);
  // DNA / Dalga / 3B Yüzey kontrolleri
  dnaSpeed = signal(0.45);
  dnaUnzip = signal(0);
  waveMode = signal<WaveMode>('interference');
  waveFreq = signal(1.6);
  waveAmp = signal(1.1);
  surface = signal<Surface3dId>('saddle');
  paramA = signal(1.2);
  autoRotate = signal(true);
  // Manyetik Alan / Molekül / Dünya / Fraktal kontrolleri
  magStrength = signal(1.0);
  compassDeg = signal(60);
  molecule = signal<MoleculeId>('h2o');
  electronCloud = signal(true);
  earthExplode = signal(0);
  earthAtmo = signal(true);
  fractalMode = signal<'tree' | 'spiral'>('tree');
  fractalDepth = signal(4);
  fractalAngle = signal(28);
  // Kalp / Devre / Prizma / Ay kontrolleri
  bpm = signal(75);
  circuitMode = signal<CircuitMode>('series');
  voltage = signal(12);
  resistance = signal(4);
  prismAngle = signal(22);
  prismIor = signal(1.52);
  moonAngle = signal(90);
  moonPlaying = signal(true);

  private stage: Stage | null = null;
  private ctrl: SceneController | null = null;
  private lastStatus = '';

  ngAfterViewInit() {
    const factory = SCENES[this.slug];
    const c = this.canvas()?.nativeElement;
    const h = this.host()?.nativeElement;
    if (!factory || !c || !h || !this.supported) return;
    // The render loop runs outside Angular; only panel updates re-enter the zone.
    this.zone.runOutsideAngular(() => {
      this.stage = new Stage(c, h);
      this.ctrl = factory(this.stage, {
        info: (title, text, extra = []) =>
          this.zone.run(() => {
            this.title.set(title);
            this.text.set(text);
            this.extra.set(extra);
          }),
        status: (s) => {
          if (s === this.lastStatus) return;
          this.lastStatus = s;
          this.zone.run(() => this.status.set(s));
        },
      });
      this.stage.start((dt, t) => this.ctrl?.update(dt, t));
    });
  }

  ngOnDestroy() {
    this.stage?.dispose();
  }

  onPick(ev: PointerEvent) {
    if (!this.stage || !this.ctrl?.pick) return;
    const o = this.stage.pick(ev);
    if (o) this.ctrl.pick(o);
  }

  set(key: string, value: number | string | boolean) {
    this.ctrl?.set?.(key, value);
  }

  num(ev: Event): number {
    return Number((ev.target as HTMLInputElement).value);
  }

  checked(ev: Event): boolean {
    return (ev.target as HTMLInputElement).checked;
  }

  // Click vs drag: only treat a short, still press as a pick.
  private down: { x: number; y: number; t: number } | null = null;
  pointerDown(ev: PointerEvent) {
    this.down = { x: ev.clientX, y: ev.clientY, t: Date.now() };
  }
  pointerUp(ev: PointerEvent) {
    const d = this.down;
    this.down = null;
    if (d && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 6 && Date.now() - d.t < 400) this.onPick(ev);
  }

  async fullscreen() {
    const h = this.host()?.nativeElement;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await h?.requestFullscreen?.();
    } catch {
      /* optional */
    }
  }
}
