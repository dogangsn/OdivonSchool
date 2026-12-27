import { Component, input, output } from '@angular/core';
import type { TurkeyMapView } from '../../../models/teneffus/games';

@Component({
  selector: 'app-turkey-map-board',
  template: `
    <div class="tm-wrap">
      <div class="tm-head">
        <span class="round">🗺️ Tur {{ view().round }} / {{ view().maxRounds }}</span>
        <h3>📍 {{ view().cityName }}</h3>
        <p>{{ view().hint }}</p>
      </div>

      <div class="map-box" (click)="onMapClick($event)">
        <svg viewBox="0 0 1000 450" class="tr-svg">
          <defs>
            <linearGradient id="seaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#0284c7" />
              <stop offset="100%" stop-color="#0c4a6e" />
            </linearGradient>
            <linearGradient id="landGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#fef3c7" />
              <stop offset="100%" stop-color="#fde68a" />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="1000" height="450" fill="url(#seaGrad)" rx="18" />
          <path
            d="M 55,105 L 145,85 L 210,100 L 320,82 L 460,72 L 600,82 L 760,92 L 895,112 L 945,165 L 930,275 L 870,320 L 760,335 L 650,355 L 550,355 L 480,380 L 360,365 L 260,360 L 155,345 L 95,295 L 75,215 L 48,155 Z"
            fill="url(#landGrad)"
            stroke="#b45309"
            stroke-width="4"
          />
          <text x="150" y="135" fill="#78350f" opacity="0.32" font-size="18" font-weight="800">MARMARA</text>
          <text x="115" y="255" fill="#78350f" opacity="0.32" font-size="18" font-weight="800">EGE</text>
          <text x="380" y="220" fill="#78350f" opacity="0.32" font-size="18" font-weight="800">İÇ ANADOLU</text>
          <text x="560" y="125" fill="#78350f" opacity="0.32" font-size="18" font-weight="800">KARADENİZ</text>
          <text x="300" y="340" fill="#78350f" opacity="0.32" font-size="18" font-weight="800">AKDENİZ</text>
          <text x="760" y="205" fill="#78350f" opacity="0.32" font-size="18" font-weight="800">DOĞU ANADOLU</text>
          <text x="680" y="315" fill="#78350f" opacity="0.32" font-size="16" font-weight="800">G.DOĞU</text>

          @if (view().myPin; as mp) {
            <circle class="ping" [attr.cx]="mp.x * 1000" [attr.cy]="mp.y * 450" r="18" fill="none" stroke="#38bdf8" stroke-width="3" />
            <circle [attr.cx]="mp.x * 1000" [attr.cy]="mp.y * 450" r="10" fill="#2563eb" stroke="#fff" stroke-width="3" />
          }

          @if (view().target; as tgt) {
            @for (pin of view().pins; track pin.uid) {
              <line [attr.x1]="pin.x * 1000" [attr.y1]="pin.y * 450" [attr.x2]="tgt.x * 1000" [attr.y2]="tgt.y * 450" stroke="#0f172a" stroke-dasharray="6,5" stroke-width="2.5" />
              <circle [attr.cx]="pin.x * 1000" [attr.cy]="pin.y * 450" r="8" fill="#4f46e5" stroke="#fff" stroke-width="2.5" />
            }
            <circle class="ping" [attr.cx]="tgt.x * 1000" [attr.cy]="tgt.y * 450" r="22" fill="none" stroke="#ef4444" stroke-width="4" />
            <circle [attr.cx]="tgt.x * 1000" [attr.cy]="tgt.y * 450" r="13" fill="#dc2626" stroke="#fff" stroke-width="3" />
          }
        </svg>
      </div>

      @if (view().phase === 'guessing') {
        <p class="hint">{{ view().myPin ? '✅ Konumun işaretlendi! Diğerleri bekleniyor...' : '🎯 Haritada şehrin bulunduğu yere tıkla!' }} ({{ view().submittedCount }} kişi)</p>
      } @else {
        <div class="pin-results">
          @for (p of view().pins; track p.uid) {
            <span class="pr">📍 {{ p.name }}: {{ p.km }} km (<strong>+{{ p.points }}p</strong>)</span>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .tm-wrap { display: flex; flex-direction: column; align-items: center; gap: 0.95rem; width: 100%; }
    .tm-head { text-align: center; }
    .tm-head h3 { margin: 0.3rem 0; font-size: 1.75rem; font-weight: 900; color: #be123c; }
    .tm-head p { margin: 0; color: #475569; font-weight: 700; }
    .round { background: #ffe4e6; color: #9f1239; padding: 0.25rem 0.85rem; border-radius: 999px; font-weight: 900; font-size: 0.84rem; }
    .map-box { width: min(780px, 100%); cursor: crosshair; border-radius: 20px; overflow: hidden; box-shadow: 0 20px 44px rgba(12, 74, 110, 0.3); }
    .tr-svg { width: 100%; height: auto; display: block; }
    .ping { animation: tm-ping 1.4s ease-out infinite; transform-box: fill-box; transform-origin: center; }
    @keyframes tm-ping { from { transform: scale(0.6); opacity: 0.9; } to { transform: scale(1.8); opacity: 0; } }
    .hint { margin: 0; font-weight: 800; color: #334155; padding: 0.45rem 1rem; border-radius: 999px; background: #f1f5f9; }
    .pin-results { display: flex; flex-wrap: wrap; gap: 0.5rem; justify-content: center; }
    .pr { background: #0f172a; color: #fff; padding: 0.4rem 0.85rem; border-radius: 999px; font-size: 0.88rem; }
  `,
})
export class TurkeyMapBoard {
  readonly view = input.required<TurkeyMapView>();
  readonly isBoard = input(false);
  readonly act = output<unknown>();

  onMapClick(ev: MouseEvent): void {
    if (this.isBoard() || this.view().phase !== 'guessing') return;
    const el = ev.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
    this.act.emit({ kind: 'pin', x, y });
  }
}
