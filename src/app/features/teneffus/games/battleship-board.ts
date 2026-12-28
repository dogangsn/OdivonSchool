import { Component, HostListener, computed, effect, input, output, signal } from '@angular/core';
import type { BattleshipShipSpec, BattleshipView, PlacedShip } from '../../../models/teneffus/games';
import type { TeneffusPlayerView } from '../../../models/teneffus/protocol';
import { BattleshipAudio } from './battleship-audio';

interface LocalShip {
  id: string;
  name: string;
  length: number;
  row: number;
  col: number;
  horiz: boolean;
}

const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

@Component({
  selector: 'app-battleship-board',
  template: `
    <div class="naval-stage">
      <!-- Üst Komuta Şeridi -->
      <div class="naval-topbar">
        <div class="fleet-stat">
          <span class="dot own"></span>
          <span>{{ nameOf(view().players[0]) }}</span>
          <strong>{{ view().shipsLeft[0] }} 🚢</strong>
        </div>

        <div class="cmd-title" [class.alert]="canFire()">
          @if (view().phase === 'placement') {
            FİLONU YERLEŞTİR
          } @else if (canFire()) {
            🎯 ATEŞ SIRASI SENDE!
          } @else {
            🛡️ RAKİP ATEŞ EDİYOR...
          }
        </div>

        <div class="top-right">
          <div class="fleet-stat">
            <span class="dot enemy"></span>
            <span>{{ nameOf(view().players[1]) }}</span>
            <strong>{{ view().shipsLeft[1] }} 🚢</strong>
          </div>
          <button type="button" class="mute-btn" (click)="toggleMute()" [title]="muted() ? 'Sesi Aç' : 'Sesi Kapat'">
            {{ muted() ? '🔇' : '🔊' }}
          </button>
        </div>
      </div>

      <!-- ==================== FAZ 1: SÜRÜKLE-BIRAK YERLEŞTİRME ==================== -->
      @if (view().phase === 'placement') {
        <div class="placement-layout">
          <!-- Sol / Üst Gemi Dock & Kontroller -->
          <aside class="ship-dock">
            <h4>⚓ Filon ({{ localShips().length }} Gemi)</h4>
            <p class="dock-hint">
              Gemiyi <strong>sürükle-bırak</strong> ile taşı, üzerine <strong>tıklayıp</strong> seç veya <strong>Döndür (R)</strong> ile yönünü çevir.
            </p>

            <div class="dock-list">
              @for (sh of localShips(); track sh.id) {
                <div
                  class="dock-item"
                  [class.selected]="selectedShipId() === sh.id"
                  draggable="true"
                  (click)="selectShip(sh.id)"
                  (dragstart)="onDragStart($event, sh.id)"
                  (dragend)="onDragEnd()"
                >
                  <div class="dock-name">
                    <strong>{{ sh.name }}</strong>
                    <small>{{ sh.horiz ? 'Yatay ↔' : 'Dikey ↕' }}</small>
                  </div>
                  <div class="mini-bars">
                    @for (k of range(sh.length); track k) {
                      <span></span>
                    }
                  </div>
                </div>
              }
            </div>

            <div class="dock-actions">
              <button type="button" class="btn-naval" [disabled]="!selectedShipId() || isMyReady()" (click)="rotateSelected()">
                🔄 Döndür (R)
              </button>
              <button type="button" class="btn-naval" [disabled]="isMyReady()" (click)="shuffleLocal()">
                🎲 Rastgele Diz
              </button>
              <button type="button" class="btn-gold" [disabled]="isMyReady()" (click)="confirmFleet()">
                {{ isMyReady() ? '✅ Hazır — Rakip Bekleniyor...' : '⚔️ HAZIRIM — SAVAŞA BAŞLA' }}
              </button>
            </div>
          </aside>

          <!-- Tek Büyük Deniz Tahtası -->
          <div class="sea-frame">
            <div class="col-headers" [style.grid-template-columns]="'repeat(' + view().size + ', 1fr)'">
              @for (lbl of colHeaders(); track lbl) {
                <span>{{ lbl }}</span>
              }
            </div>

            <div class="board-body">
              <div class="row-headers" [style.grid-template-rows]="'repeat(' + view().size + ', 1fr)'">
                @for (n of rowHeaders(); track n) {
                  <span>{{ n }}</span>
                }
              </div>

              <div
                class="ocean-grid"
                [style.--n]="view().size"
                (dragover)="onGridDragOver($event)"
                (dragleave)="hoverCell.set(null)"
                (drop)="onGridDrop($event)"
              >
                <!-- Hücreler -->
                @for (idx of cells(); track idx) {
                  <button
                    type="button"
                    class="ocean-cell"
                    [class.preview-ok]="isPreviewOk(idx)"
                    [class.preview-bad]="isPreviewBad(idx)"
                    [disabled]="isMyReady()"
                    (click)="onPlacementCellClick(idx)"
                    (dragover)="onCellDragOver($event, idx)"
                    (drop)="onCellDrop($event, idx)"
                  ></button>
                }

                <!-- Üstten Görünümlü SVG Savaş Gemileri (Sürüklenebilir Katman) -->
                @for (sh of localShips(); track sh.id) {
                  <div
                    class="ship-overlay"
                    [class.selected]="selectedShipId() === sh.id"
                    [class.dragging]="draggingShipId() === sh.id"
                    [style.left.%]="(sh.col / view().size) * 100"
                    [style.top.%]="(sh.row / view().size) * 100"
                    [style.width.%]="((sh.horiz ? sh.length : 1) / view().size) * 100"
                    [style.height.%]="((sh.horiz ? 1 : sh.length) / view().size) * 100"
                    [attr.draggable]="!isMyReady()"
                    (click)="onShipClick($event, sh.id)"
                    (dblclick)="rotateShip(sh.id)"
                    (dragstart)="onDragStart($event, sh.id)"
                    (dragend)="onDragEnd()"
                    title="Taşımak için sürükle, döndürmek için çift tıkla"
                  >
                    <svg
                      [attr.viewBox]="sh.horiz ? '0 0 ' + sh.length * 100 + ' 100' : '0 0 100 ' + sh.length * 100"
                      class="ship-svg"
                      preserveAspectRatio="none"
                    >
                      <g [attr.transform]="sh.horiz ? '' : 'translate(100,0) rotate(90)'">
                        @if (sh.length >= 4) {
                          <!-- Uçak Gemisi / Amiral -->
                          <path
                            [attr.d]="'M 10,16 L ' + (sh.length * 100 - 52) + ',16 Q ' + (sh.length * 100 - 12) + ',18 ' + (sh.length * 100 - 8) + ',50 Q ' + (sh.length * 100 - 12) + ',82 ' + (sh.length * 100 - 52) + ',84 L 10,84 Q 4,84 4,76 L 4,24 Q 4,16 10,16 Z'"
                            fill="url(#hullDark)"
                            stroke="#0f172a"
                            stroke-width="4"
                          />
                          <line x1="22" y1="50" [attr.x2]="sh.length * 100 - 45" y2="50" stroke="#e2e8f0" stroke-width="3" stroke-dasharray="14,10" opacity="0.7" />
                          <line x1="26" y1="68" [attr.x2]="sh.length * 100 - 120" y2="34" stroke="#facc15" stroke-width="2.5" opacity="0.65" />
                          <rect [attr.x]="sh.length * 100 - 145" y="18" width="52" height="16" rx="4" fill="#cbd5e1" stroke="#334155" stroke-width="2" />
                        } @else if (sh.id === 'sub') {
                          <!-- Denizaltı -->
                          <path
                            [attr.d]="'M 14,50 Q 14,22 52,22 L ' + (sh.length * 100 - 55) + ',22 Q ' + (sh.length * 100 - 8) + ',24 ' + (sh.length * 100 - 8) + ',50 Q ' + (sh.length * 100 - 8) + ',76 ' + (sh.length * 100 - 55) + ',78 L 52,78 Q 14,78 14,50 Z'"
                            fill="url(#hullSub)"
                            stroke="#020617"
                            stroke-width="4"
                          />
                          <rect [attr.x]="sh.length * 50 - 22" y="34" width="44" height="32" rx="12" fill="#475569" stroke="#0f172a" stroke-width="3" />
                          <circle [attr.cx]="sh.length * 50" cy="50" r="6" fill="#94a3b8" />
                        } @else {
                          <!-- Kruvazör / Hücumbot -->
                          <path
                            [attr.d]="'M 10,20 L ' + (sh.length * 100 - 58) + ',20 Q ' + (sh.length * 100 - 10) + ',26 ' + (sh.length * 100 - 6) + ',50 Q ' + (sh.length * 100 - 10) + ',74 ' + (sh.length * 100 - 58) + ',80 L 10,80 Q 4,80 4,72 L 4,28 Q 4,20 10,20 Z'"
                            fill="url(#hullSteel)"
                            stroke="#1e293b"
                            stroke-width="4"
                          />
                          <rect [attr.x]="sh.length * 50 - 26" y="30" width="46" height="40" rx="6" fill="#e2e8f0" stroke="#475569" stroke-width="3" />
                          <rect [attr.x]="sh.length * 50 - 12" y="38" width="16" height="24" rx="3" fill="#7dd3fc" />
                          <circle cx="32" cy="50" r="10" fill="#64748b" stroke="#0f172a" stroke-width="2.5" />
                          <line x1="32" y1="50" x2="14" y2="50" stroke="#0f172a" stroke-width="4" />
                          <circle [attr.cx]="sh.length * 100 - 56" cy="50" r="9" fill="#64748b" stroke="#0f172a" stroke-width="2.5" />
                          <line [attr.x1]="sh.length * 100 - 56" y1="50" [attr.x2]="sh.length * 100 - 34" y2="50" stroke="#0f172a" stroke-width="4" />
                        }
                      </g>
                      <defs>
                        <linearGradient id="hullDark" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="#64748b" />
                          <stop offset="50%" stop-color="#475569" />
                          <stop offset="100%" stop-color="#334155" />
                        </linearGradient>
                        <linearGradient id="hullSteel" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="#cbd5e1" />
                          <stop offset="50%" stop-color="#94a3b8" />
                          <stop offset="100%" stop-color="#64748b" />
                        </linearGradient>
                        <linearGradient id="hullSub" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="#475569" />
                          <stop offset="50%" stop-color="#334155" />
                          <stop offset="100%" stop-color="#1e293b" />
                        </linearGradient>
                      </defs>
                    </svg>
                  </div>
                }
              </div>
            </div>
          </div>
        </div>
      }

      <!-- ==================== FAZ 2: SAVAŞ (TEK ODAKLI EKRAN + SEKME) ==================== -->
      @if (view().phase !== 'placement') {
        <div class="battle-tabs">
          <button type="button" [class.active]="activeTab() === 'radar'" (click)="setTab('radar')">
            🎯 Rakip Radarı (Saldırı)
          </button>
          <button type="button" [class.active]="activeTab() === 'fleet'" (click)="setTab('fleet')">
            🛡️ Senin Filon (Savunma)
          </button>
        </div>

        <div class="sea-frame battle-frame" [class.fire-glow]="activeTab() === 'radar' && canFire()">
          <div class="col-headers" [style.grid-template-columns]="'repeat(' + view().size + ', 1fr)'">
            @for (lbl of colHeaders(); track lbl) {
              <span>{{ lbl }}</span>
            }
          </div>

          <div class="board-body">
            <div class="row-headers" [style.grid-template-rows]="'repeat(' + view().size + ', 1fr)'">
              @for (n of rowHeaders(); track n) {
                <span>{{ n }}</span>
              }
            </div>

            @if (activeTab() === 'radar') {
              <!-- SALDIRI RADARI -->
              <div class="ocean-grid radar-mode" [style.--n]="view().size">
                @for (idx of cells(); track idx) {
                  <button
                    type="button"
                    class="ocean-cell target"
                    [class.hit]="view().outgoingShots[idx] === 'hit'"
                    [class.miss]="view().outgoingShots[idx] === 'miss'"
                    [class.sunk]="isEnemySunk(idx)"
                    [disabled]="!canFire() || !!view().outgoingShots[idx]"
                    (click)="fire(idx)"
                  >
                    @if (isEnemySunk(idx)) {
                      <span class="fx fx-sunk">☠️</span>
                    } @else if (view().outgoingShots[idx] === 'hit') {
                      <span class="fx fx-boom">💥</span>
                    } @else if (view().outgoingShots[idx] === 'miss') {
                      <span class="fx fx-splash"></span>
                    }
                  </button>
                }
              </div>
            } @else {
              <!-- KENDİ FİLON (SAVUNMA) -->
              <div class="ocean-grid" [style.--n]="view().size">
                @for (idx of cells(); track idx) {
                  <div
                    class="ocean-cell"
                    [class.hit]="view().incomingShots[idx] === 'hit'"
                    [class.miss]="view().incomingShots[idx] === 'miss'"
                  ></div>
                }

                @for (sh of renderedMyShips(); track sh.id) {
                  <div
                    class="ship-overlay readonly"
                    [class.sunk-ship]="sh.sunk"
                    [style.left.%]="(sh.col / view().size) * 100"
                    [style.top.%]="(sh.row / view().size) * 100"
                    [style.width.%]="((sh.horiz ? sh.length : 1) / view().size) * 100"
                    [style.height.%]="((sh.horiz ? 1 : sh.length) / view().size) * 100"
                  >
                    <div class="ship-pill-body" [class.vert]="!sh.horiz"></div>
                  </div>
                }

                @for (idx of cells(); track idx) {
                  @if (view().incomingShots[idx]) {
                    <div
                      class="shot-pin"
                      [style.left.%]="((idx % view().size) / view().size) * 100"
                      [style.top.%]="(floor(idx / view().size) / view().size) * 100"
                      [style.width.%]="100 / view().size"
                      [style.height.%]="100 / view().size"
                    >
                      @if (view().incomingShots[idx] === 'hit') {
                        <span class="fx fx-boom">💥</span>
                      } @else {
                        <span class="fx fx-splash"></span>
                      }
                    </div>
                  }
                }
              </div>
            }
          </div>
        </div>

        <p class="battle-hint">
          @if (activeTab() === 'radar' && canFire()) {
            ⚡ Bir koordinata tıkla ve ateş et! İsabet edersen tekrar ateş hakkı kazanırsın.
          } @else if (activeTab() === 'radar') {
            ⏳ Rakibin hamlesi bekleniyor... İstersen <strong>Senin Filon</strong> sekmesinden gemilerini kontrol edebilirsin.
          } @else {
            🛡️ Kendi filonu izliyorsun. Saldırmak için <strong>Rakip Radarı</strong> sekmesine geç.
          }
        </p>
      }
    </div>
  `,
  styles: `
    .naval-stage {
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 1rem;
      background: radial-gradient(circle at top, #172a45 0%, #0a192f 100%);
      color: #e2e8f0;
      padding: 1.25rem;
      border-radius: 22px;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
    }

    .naval-topbar {
      width: 100%;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
    }

    .top-right {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }

    .fleet-stat {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      background: rgba(15, 23, 42, 0.72);
      border: 1px solid rgba(148, 163, 184, 0.25);
      padding: 0.4rem 0.85rem;
      border-radius: 12px;
      font-size: 0.88rem;
      font-weight: 700;
    }

    .dot { width: 9px; height: 9px; border-radius: 50%; }
    .dot.own { background: #38bdf8; }
    .dot.enemy { background: #f43f5e; }

    .cmd-title {
      background: linear-gradient(180deg, #1e3a5f, #0f223d);
      border: 1.5px solid #c9a24b;
      color: #f8fafc;
      padding: 0.45rem 1.35rem;
      border-radius: 12px;
      font-weight: 900;
      letter-spacing: 0.08em;
      font-size: 0.95rem;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
    }

    .cmd-title.alert {
      border-color: #facc15;
      background: linear-gradient(135deg, #b91c1c, #ea580c);
      box-shadow: 0 0 22px rgba(234, 88, 12, 0.55);
    }

    .mute-btn {
      width: 38px;
      height: 38px;
      border-radius: 11px;
      border: 1px solid rgba(148, 163, 184, 0.3);
      background: rgba(15, 23, 42, 0.75);
      color: #fff;
      font-size: 1.1rem;
      cursor: pointer;
    }

    /* Yerleştirme Düzeni */
    .placement-layout {
      display: grid;
      grid-template-columns: 245px minmax(280px, 470px);
      gap: 1.25rem;
      width: 100%;
      justify-content: center;
      align-items: start;

      @media (max-width: 780px) {
        grid-template-columns: 1fr;
        justify-items: center;
      }
    }

    .ship-dock {
      width: 100%;
      background: rgba(15, 23, 42, 0.65);
      border: 1.5px solid rgba(148, 163, 184, 0.25);
      border-radius: 18px;
      padding: 1rem;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;

      h4 { margin: 0; font-size: 1rem; color: #f8fafc; }
    }

    .dock-hint {
      margin: 0;
      font-size: 0.78rem;
      color: #94a3b8;
      line-height: 1.45;
    }

    .dock-list {
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }

    .dock-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0.5rem 0.7rem;
      border-radius: 11px;
      background: rgba(30, 58, 95, 0.55);
      border: 1.5px solid rgba(148, 163, 184, 0.2);
      cursor: grab;
      transition: border-color 0.15s, background 0.15s;

      &:hover { border-color: #c9a24b; }
      &.selected { border-color: #facc15; background: rgba(202, 138, 4, 0.22); }
    }

    .dock-name {
      display: flex;
      flex-direction: column;
      font-size: 0.82rem;
      small { color: #94a3b8; font-size: 0.7rem; }
    }

    .mini-bars {
      display: flex;
      gap: 3px;
      span {
        width: 11px;
        height: 11px;
        border-radius: 3px;
        background: #cbd5e1;
      }
    }

    .dock-actions {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin-top: 0.25rem;
    }

    .btn-naval {
      padding: 0.6rem 0.85rem;
      border-radius: 11px;
      border: 1px solid rgba(148, 163, 184, 0.35);
      background: #1e293b;
      color: #e2e8f0;
      font-weight: 800;
      cursor: pointer;
      &:disabled { opacity: 0.5; cursor: not-allowed; }
    }

    .btn-gold {
      padding: 0.75rem 0.9rem;
      border-radius: 12px;
      border: none;
      background: linear-gradient(180deg, #fbbf24, #d97706);
      color: #1c0a00;
      font-weight: 900;
      cursor: pointer;
      box-shadow: 0 4px 0 #92400e;
      &:active:not(:disabled) { transform: translateY(2px); }
      &:disabled { opacity: 0.65; cursor: not-allowed; }
    }

    /* Deniz Tahtası Çerçevesi (Görseldeki Altın Çizgili Lacivert Çerçeve) */
    .sea-frame {
      width: min(470px, 92vw);
      background: linear-gradient(180deg, #334e70 0%, #1d3557 100%);
      border: 2px solid #4c6c94;
      border-radius: 16px;
      padding: 0.65rem 0.85rem 0.85rem 0.5rem;
      box-shadow: 0 22px 48px rgba(0, 0, 0, 0.48);
    }

    .sea-frame.battle-frame {
      width: min(500px, 94vw);
    }

    .sea-frame.fire-glow {
      box-shadow: 0 0 0 2px #facc15, 0 22px 48px rgba(0, 0, 0, 0.5);
    }

    .col-headers {
      display: grid;
      margin-left: 26px;
      margin-bottom: 4px;
      text-align: center;
      font-size: 0.78rem;
      font-weight: 800;
      color: #cbd5e1;
    }

    .board-body {
      display: flex;
      align-items: stretch;
    }

    .row-headers {
      width: 26px;
      display: grid;
      align-items: center;
      justify-items: center;
      font-size: 0.78rem;
      font-weight: 800;
      color: #cbd5e1;
      flex-shrink: 0;
    }

    .ocean-grid {
      position: relative;
      flex: 1;
      aspect-ratio: 1;
      display: grid;
      grid-template-columns: repeat(var(--n), 1fr);
      grid-template-rows: repeat(var(--n), 1fr);
      border: 2.5px solid #c9a24b;
      border-radius: 6px;
      overflow: hidden;
      background-color: #133b63;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='32' viewBox='0 0 64 32'%3E%3Cpath d='M0 16 Q 16 8, 32 16 T 64 16' fill='none' stroke='%23ffffff' stroke-opacity='0.07' stroke-width='2'/%3E%3C/svg%3E");
      animation: wave-drift 9s linear infinite;
    }

    @keyframes wave-drift {
      from { background-position: 0 0; }
      to { background-position: 64px 0; }
    }

    .ocean-cell {
      border: 1px solid rgba(148, 197, 255, 0.16);
      background: transparent;
      padding: 0;
      display: grid;
      place-items: center;
      cursor: pointer;
      transition: background 0.12s;
    }

    .ocean-cell.target { cursor: crosshair; }
    .ocean-cell.target:hover:not(:disabled) { background: rgba(56, 189, 248, 0.28); }
    .ocean-cell.preview-ok { background: rgba(34, 197, 94, 0.42) !important; }
    .ocean-cell.preview-bad { background: rgba(239, 68, 68, 0.48) !important; }
    .ocean-cell.hit { background: rgba(239, 68, 68, 0.35); }
    .ocean-cell.sunk { background: rgba(153, 27, 27, 0.65); }
    .ocean-cell.miss { background: rgba(15, 23, 42, 0.38); }

    .ship-overlay {
      position: absolute;
      z-index: 3;
      padding: 3px;
      cursor: grab;
      transition: left 0.16s ease, top 0.16s ease, filter 0.15s;
      box-sizing: border-box;

      &:active { cursor: grabbing; }
      &.selected { filter: drop-shadow(0 0 8px #facc15); z-index: 4; }
      &.dragging { opacity: 0.4; }
      &.readonly { pointer-events: none; }
      &.sunk-ship { opacity: 0.55; filter: grayscale(0.7); }
    }

    .ship-svg {
      width: 100%;
      height: 100%;
      display: block;
      filter: drop-shadow(0 4px 6px rgba(0, 0, 0, 0.55));
    }

    .ship-pill-body {
      width: 100%;
      height: 100%;
      border-radius: 999px;
      background: linear-gradient(180deg, #94a3b8, #475569);
      border: 2px solid #0f172a;
      box-shadow: 0 3px 8px rgba(0, 0, 0, 0.45);
    }

    .shot-pin {
      position: absolute;
      z-index: 5;
      pointer-events: none;
      display: grid;
      place-items: center;
    }

    .fx { display: grid; place-items: center; }
    .fx-boom, .fx-sunk {
      font-size: 1.35rem;
      animation: boom-pop 0.38s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    @keyframes boom-pop {
      0% { transform: scale(0.2); opacity: 0.4; }
      60% { transform: scale(1.3); }
      100% { transform: scale(1); opacity: 1; }
    }

    .fx-splash {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      border: 2.5px solid #bae6fd;
      background: rgba(186, 230, 253, 0.45);
      animation: splash-ring 0.45s ease-out;
    }
    @keyframes splash-ring {
      from { transform: scale(0.3); opacity: 1; }
      to { transform: scale(1.15); opacity: 0.9; }
    }

    /* Savaş Sekmeleri */
    .battle-tabs {
      display: flex;
      gap: 0.55rem;
      background: rgba(15, 23, 42, 0.7);
      padding: 0.35rem;
      border-radius: 14px;
      border: 1px solid rgba(148, 163, 184, 0.25);

      button {
        padding: 0.55rem 1.15rem;
        border-radius: 10px;
        border: none;
        background: transparent;
        color: #94a3b8;
        font-weight: 800;
        cursor: pointer;
        transition: all 0.18s;

        &.active {
          background: linear-gradient(135deg, #0284c7, #2563eb);
          color: #fff;
          box-shadow: 0 4px 14px rgba(37, 99, 235, 0.4);
        }
      }
    }

    .battle-hint {
      margin: 0;
      font-size: 0.88rem;
      color: #cbd5e1;
      text-align: center;
    }
  `,
})
export class BattleshipBoard {
  readonly view = input.required<BattleshipView>();
  readonly myUid = input<string | null>(null);
  readonly players = input<TeneffusPlayerView[]>([]);
  readonly act = output<unknown>();

  private audio = new BattleshipAudio();
  readonly muted = signal(false);

  // Yerleştirme durumu
  readonly localShips = signal<LocalShip[]>([]);
  readonly selectedShipId = signal<string | null>(null);
  readonly draggingShipId = signal<string | null>(null);
  readonly hoverCell = signal<number | null>(null);

  // Savaş sekmesi (tek odaklı tahta)
  readonly activeTab = signal<'radar' | 'fleet'>('radar');
  private manualTabLock = false;

  // Ses tetikleme sayaçları
  private prevOutCount = 0;
  private prevInCount = 0;
  private prevSunkTotal = 0;
  private shipsInitialized = false;

  readonly cells = computed(() => Array.from({ length: this.view().size * this.view().size }, (_, i) => i));
  readonly colHeaders = computed(() => COL_LABELS.slice(0, this.view().size));
  readonly rowHeaders = computed(() => Array.from({ length: this.view().size }, (_, i) => i + 1));
  readonly myIndex = computed(() => this.view().players.indexOf(this.myUid() ?? ''));
  readonly isMyReady = computed(() => {
    const i = this.myIndex();
    return i !== -1 && this.view().ready[i];
  });
  readonly canFire = computed(() => {
    const v = this.view();
    return v.phase === 'battle' && v.players[v.turnIdx] === this.myUid();
  });

  readonly renderedMyShips = computed(() => this.toRenderShips(this.view().myShips, this.view().size));

  readonly previewInfo = computed<{ cells: number[]; valid: boolean } | null>(() => {
    const shipId = this.draggingShipId() ?? this.selectedShipId();
    const cell = this.hoverCell();
    if (!shipId || cell === null) return null;
    const sh = this.localShips().find((s) => s.id === shipId);
    if (!sh) return null;
    const size = this.view().size;
    const row = Math.floor(cell / size);
    const col = cell % size;
    const cells = this.cellsFor(row, col, sh.length, sh.horiz, size);
    if (!cells) return { cells: [cell], valid: false };
    const valid = this.canPlace(sh.id, cells);
    return { cells, valid };
  });

  constructor() {
    // Sunucudan gelen ilk filo konumunu yerel sürükle-bırak tahtasına yükle
    effect(() => {
      const v = this.view();
      if (v.phase === 'placement' && !this.shipsInitialized && v.myShips.length > 0) {
        this.shipsInitialized = true;
        this.localShips.set(this.fromServerShips(v.myShips, v.shipSpecs, v.size));
        this.selectedShipId.set(v.shipSpecs[0]?.id ?? null);
      }
      if (v.phase !== 'placement') {
        this.shipsInitialized = false;
      }
    });

    // Sıra bize geldiğinde otomatik olarak Rakip Radarı'na odaklan
    effect(() => {
      const myTurn = this.canFire();
      if (myTurn && !this.manualTabLock) {
        this.activeTab.set('radar');
      }
    });

    // Yeni patlama / su sıçrama / gemi batma seslerini otomatik çal
    effect(() => {
      const v = this.view();
      if (v.phase === 'placement') {
        this.prevOutCount = 0;
        this.prevInCount = 0;
        this.prevSunkTotal = 0;
        return;
      }
      const outKeys = Object.keys(v.outgoingShots);
      const inKeys = Object.keys(v.incomingShots);
      const sunkTotal = v.enemySunkShips.length + v.myShips.filter((s) => s.sunk).length;

      if (sunkTotal > this.prevSunkTotal) {
        this.audio.playSunk();
      } else if (outKeys.length > this.prevOutCount) {
        const lastVal = Object.values(v.outgoingShots)[outKeys.length - 1];
        if (lastVal === 'hit') this.audio.playExplosion();
        else this.audio.playSplash();
      } else if (inKeys.length > this.prevInCount) {
        const lastVal = Object.values(v.incomingShots)[inKeys.length - 1];
        if (lastVal === 'hit') this.audio.playExplosion();
        else this.audio.playSplash();
      }

      this.prevOutCount = outKeys.length;
      this.prevInCount = inKeys.length;
      this.prevSunkTotal = sunkTotal;
    });
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(ev: KeyboardEvent): void {
    if (this.view().phase === 'placement' && !this.isMyReady() && (ev.key === 'r' || ev.key === 'R')) {
      this.rotateSelected();
    }
  }

  floor = Math.floor;

  range(n: number): number[] {
    return Array.from({ length: n }, (_, i) => i);
  }

  nameOf(uid: string): string {
    return this.players().find((p) => p.uid === uid)?.name ?? 'Oyuncu';
  }

  toggleMute(): void {
    this.muted.update((m) => !m);
    this.audio.muted = this.muted();
  }

  setTab(tab: 'radar' | 'fleet'): void {
    this.activeTab.set(tab);
    this.manualTabLock = tab === 'fleet';
  }

  selectShip(id: string): void {
    this.selectedShipId.set(id);
  }

  onShipClick(ev: MouseEvent, id: string): void {
    ev.stopPropagation();
    if (this.isMyReady()) return;
    if (this.selectedShipId() === id) {
      this.rotateShip(id);
    } else {
      this.selectedShipId.set(id);
    }
  }

  onDragStart(ev: DragEvent, id: string): void {
    if (this.isMyReady()) return;
    this.selectedShipId.set(id);
    this.draggingShipId.set(id);
    ev.dataTransfer?.setData('text/plain', id);
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
  }

  onDragEnd(): void {
    this.draggingShipId.set(null);
    this.hoverCell.set(null);
  }

  onGridDragOver(ev: DragEvent): void {
    ev.preventDefault();
  }

  onCellDragOver(ev: DragEvent, idx: number): void {
    ev.preventDefault();
    this.hoverCell.set(idx);
  }

  onGridDrop(ev: DragEvent): void {
    ev.preventDefault();
    this.draggingShipId.set(null);
    this.hoverCell.set(null);
  }

  onCellDrop(ev: DragEvent, idx: number): void {
    ev.preventDefault();
    ev.stopPropagation();
    const id = this.draggingShipId() || ev.dataTransfer?.getData('text/plain');
    this.draggingShipId.set(null);
    this.hoverCell.set(null);
    if (id) this.moveShipTo(id, idx);
  }

  onPlacementCellClick(idx: number): void {
    if (this.isMyReady()) return;
    const id = this.selectedShipId();
    if (id) this.moveShipTo(id, idx);
  }

  isPreviewOk(idx: number): boolean {
    const p = this.previewInfo();
    return Boolean(p && p.valid && p.cells.includes(idx));
  }

  isPreviewBad(idx: number): boolean {
    const p = this.previewInfo();
    return Boolean(p && !p.valid && p.cells.includes(idx));
  }

  rotateSelected(): void {
    const id = this.selectedShipId();
    if (id) this.rotateShip(id);
  }

  rotateShip(id: string): void {
    if (this.isMyReady()) return;
    const sh = this.localShips().find((s) => s.id === id);
    if (!sh) return;
    const size = this.view().size;
    const nextHoriz = !sh.horiz;
    const maxR = nextHoriz ? size - 1 : size - sh.length;
    const maxC = nextHoriz ? size - sh.length : size - 1;
    const row = Math.min(sh.row, maxR);
    const col = Math.min(sh.col, maxC);
    const cells = this.cellsFor(row, col, sh.length, nextHoriz, size);
    if (!cells || !this.canPlace(id, cells)) return;
    this.localShips.update((list) => list.map((x) => (x.id === id ? { ...x, row, col, horiz: nextHoriz } : x)));
    this.audio.playPlace();
  }

  private moveShipTo(id: string, cell: number): void {
    const sh = this.localShips().find((s) => s.id === id);
    if (!sh) return;
    const size = this.view().size;
    const row = Math.floor(cell / size);
    const col = cell % size;
    const cells = this.cellsFor(row, col, sh.length, sh.horiz, size);
    if (!cells || !this.canPlace(id, cells)) return;
    this.localShips.update((list) => list.map((x) => (x.id === id ? { ...x, row, col } : x)));
    this.audio.playPlace();
  }

  shuffleLocal(): void {
    if (this.isMyReady()) return;
    const size = this.view().size;
    const specs = this.view().shipSpecs;
    const used = new Set<number>();
    const placed: LocalShip[] = [];
    for (const sp of specs) {
      for (let tries = 0; tries < 200; tries++) {
        const horiz = Math.random() < 0.5;
        const row = Math.floor(Math.random() * (horiz ? size : size - sp.length + 1));
        const col = Math.floor(Math.random() * (horiz ? size - sp.length + 1 : size));
        const cells = this.cellsFor(row, col, sp.length, horiz, size);
        if (cells && cells.every((c) => !used.has(c))) {
          cells.forEach((c) => used.add(c));
          placed.push({ id: sp.id, name: sp.name, length: sp.length, row, col, horiz });
          break;
        }
      }
    }
    if (placed.length === specs.length) {
      this.localShips.set(placed);
      this.audio.playPlace();
    }
  }

  confirmFleet(): void {
    const size = this.view().size;
    const ships = this.localShips().map((sh) => ({
      id: sh.id,
      cells: this.cellsFor(sh.row, sh.col, sh.length, sh.horiz, size) ?? [],
    }));
    this.audio.playPlace();
    this.act.emit({ kind: 'place_ships', ships });
  }

  isEnemySunk(idx: number): boolean {
    return this.view().enemySunkShips.some((s) => s.cells.includes(idx));
  }

  fire(cell: number): void {
    if (!this.canFire()) return;
    this.act.emit({ kind: 'fire', cell });
  }

  private cellsFor(row: number, col: number, length: number, horiz: boolean, size: number): number[] | null {
    if (horiz && col + length > size) return null;
    if (!horiz && row + length > size) return null;
    const out: number[] = [];
    for (let k = 0; k < length; k++) {
      out.push((horiz ? row : row + k) * size + (horiz ? col + k : col));
    }
    return out;
  }

  private canPlace(shipId: string, candidateCells: number[]): boolean {
    const size = this.view().size;
    const occupied = new Set<number>();
    for (const other of this.localShips()) {
      if (other.id === shipId) continue;
      const cs = this.cellsFor(other.row, other.col, other.length, other.horiz, size) ?? [];
      cs.forEach((c) => occupied.add(c));
    }
    return candidateCells.every((c) => !occupied.has(c));
  }

  private fromServerShips(ships: PlacedShip[], specs: BattleshipShipSpec[], size: number): LocalShip[] {
    return ships.map((s) => {
      const sorted = [...s.cells].sort((a, b) => a - b);
      const first = sorted[0] ?? 0;
      const horiz = sorted.length <= 1 || sorted[1] - sorted[0] === 1;
      const spec = specs.find((sp) => sp.id === s.id);
      return {
        id: s.id,
        name: spec?.name ?? s.id,
        length: sorted.length,
        row: Math.floor(first / size),
        col: first % size,
        horiz,
      };
    });
  }

  private toRenderShips(ships: PlacedShip[], size: number): { id: string; row: number; col: number; length: number; horiz: boolean; sunk: boolean }[] {
    return ships.map((s) => {
      const sorted = [...s.cells].sort((a, b) => a - b);
      const first = sorted[0] ?? 0;
      const horiz = sorted.length <= 1 || sorted[1] - sorted[0] === 1;
      return { id: s.id, row: Math.floor(first / size), col: first % size, length: sorted.length, horiz, sunk: s.sunk };
    });
  }
}
