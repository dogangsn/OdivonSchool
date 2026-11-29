import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, signal } from '@angular/core';
import { circuitState } from '../../../core/simulations';
import { SIM_STYLES } from './svg-drag';
import { stickyTasks } from './sticky-tasks';

@Component({
  selector: 'app-circuit-sim',
  template: `
    <div class="sim">
      <svg viewBox="0 0 340 240" role="img" [attr.aria-label]="'Devre: ' + batteries() + ' pil, ' + bulbs() + ' ampul, ' + (parallel() ? 'paralel' : 'seri')">
        <!-- wires -->
        <path d="M 40 200 L 40 40 L 300 40 L 300 200 L 210 200" fill="none" stroke="#334155" stroke-width="3" />
        <path d="M 150 200 L 40 200" fill="none" stroke="#334155" stroke-width="3" />
        <!-- switch -->
        <circle cx="150" cy="200" r="4" fill="#334155" /><circle cx="210" cy="200" r="4" fill="#334155" />
        <line x1="150" y1="200" [attr.x2]="closed() ? 210 : 200" [attr.y2]="closed() ? 200 : 172" stroke="#334155" stroke-width="4" stroke-linecap="round" class="handle" (click)="closed.set(!closed())" />
        <text x="180" y="228" font-size="11" text-anchor="middle" fill="#64748b">Anahtar ({{ closed() ? 'kapalı' : 'açık' }})</text>
        <!-- batteries on the left wire -->
        @for (b of range(batteries()); track b) {
          <g [attr.transform]="'translate(40,' + (70 + b * 30) + ')'">
            <rect x="-11" y="-12" width="22" height="24" fill="#f8fafc" />
            <line x1="-12" y1="-6" x2="12" y2="-6" stroke="#0f172a" stroke-width="3" />
            <line x1="-7" y1="6" x2="7" y2="6" stroke="#0f172a" stroke-width="5" />
            <text x="18" y="4" font-size="10" fill="#64748b">1,5 V</text>
          </g>
        }
        <!-- bulbs -->
        @if (parallel()) {
          @for (b of range(bulbs()); track b) {
            <line [attr.x1]="100 + b * 55" y1="40" [attr.x2]="100 + b * 55" y2="200" stroke="#334155" stroke-width="2" />
            <ng-container *ngTemplateOutlet="bulb; context: { x: 100 + b * 55, y: 120 }" />
          }
        } @else {
          @for (b of range(bulbs()); track b) {
            <ng-container *ngTemplateOutlet="bulb; context: { x: 100 + b * 55, y: 40 }" />
          }
        }
        <ng-template #bulb let-x="x" let-y="y">
          <circle [attr.cx]="x" [attr.cy]="y" r="26" [attr.fill]="'rgba(250,204,21,' + glow() + ')'" />
          <circle [attr.cx]="x" [attr.cy]="y" r="13" [attr.fill]="state().brightness ? '#fde047' : '#e2e8f0'" stroke="#0f172a" stroke-width="2" />
          <path [attr.d]="'M ' + (x - 6) + ' ' + (y + 4) + ' L ' + (x - 2) + ' ' + (y - 4) + ' L ' + (x + 2) + ' ' + (y + 4) + ' L ' + (x + 6) + ' ' + (y - 4)" fill="none" stroke="#0f172a" stroke-width="1.5" />
        </ng-template>
      </svg>
      <div class="panel">
        <div class="readout">{{ label() }}</div>
        <p>Gerilim <b>{{ state().voltage }} V</b> · Devreden geçen akım <b>{{ state().current }} A</b></p>
        <div class="row">
          <span>Pil:</span>
          <span class="stepper"><button type="button" (click)="batteries.set(clamp(batteries() - 1))" aria-label="Pil azalt">−</button><b>{{ batteries() }}</b><button type="button" (click)="batteries.set(clamp(batteries() + 1))" aria-label="Pil ekle">+</button></span>
          <span>Ampul:</span>
          <span class="stepper"><button type="button" (click)="bulbs.set(clamp(bulbs() - 1))" aria-label="Ampul azalt">−</button><b>{{ bulbs() }}</b><button type="button" (click)="bulbs.set(clamp(bulbs() + 1))" aria-label="Ampul ekle">+</button></span>
        </div>
        <div class="row">
          <button type="button" class="btn sm" [class.primary]="!parallel()" (click)="parallel.set(false)">Seri bağla</button>
          <button type="button" class="btn sm" [class.primary]="parallel()" (click)="parallel.set(true)">Paralel bağla</button>
          <button type="button" class="btn sm outline" (click)="closed.set(!closed())">{{ closed() ? 'Anahtarı aç' : 'Anahtarı kapat' }}</button>
        </div>
        <p class="hint">Seri bağlı ampuller arttıkça her biri sönükleşir. Paralel bağlıysa her ampul pilin gerilimini alır, parlaklık değişmez ama pil daha çabuk biter. Pil sayısı artınca ampuller parlaklaşır.</p>
        <ul class="tasks">
          @for (t of tasks; track t.text) { <li [class.done]="t.done()">{{ t.text }}</li> }
        </ul>
      </div>
    </div>
  `,
  styles: SIM_STYLES,
  imports: [NgTemplateOutlet],
})
export class CircuitSim {
  batteries = signal(1);
  bulbs = signal(1);
  parallel = signal(false);
  closed = signal(true);
  state = computed(() => circuitState({ batteries: this.batteries(), bulbs: this.bulbs(), parallel: this.parallel(), closed: this.closed() }));
  glow = computed(() => Math.min(0.9, this.state().brightness * 0.22).toFixed(2));
  label = computed(() => {
    const b = this.state().brightness;
    if (!b) return 'Ampuller sönük: devre açık';
    if (b >= 9) return 'Çok parlak! Gerçekte ampul yanabilir';
    if (b > 1) return `Daha parlak (×${b})`;
    if (b < 1) return `Daha sönük (×${b})`;
    return 'Normal parlaklık';
  });
  tasks = stickyTasks([
    { text: 'Ampulü söndür ama hiçbir şeyi çıkarma', test: () => !this.closed() },
    { text: 'İki ampulü seri bağla: ne oldu?', test: () => this.closed() && !this.parallel() && this.bulbs() === 2 },
    { text: 'Üç ampulü de normal parlaklıkta yak', test: () => this.bulbs() === 3 && this.state().brightness === 1 },
    { text: 'Tek ampulü daha parlak yak', test: () => this.bulbs() === 1 && this.state().brightness > 1 },
  ]);
  range(n: number) {
    return Array.from({ length: n }, (_, i) => i);
  }
  clamp(n: number) {
    return Math.max(1, Math.min(4, n));
  }
}
