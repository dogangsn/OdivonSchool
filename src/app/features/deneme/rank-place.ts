import { Component, inject, input, output, signal } from '@angular/core';
import { Firestore, doc, updateDoc } from '@angular/fire/firestore';
import { AppUser } from '../../models/user';

let cache: Promise<Record<string, string[]>> | null = null;

/** public/data/il-ilce.json: 81 il, 973 ilçe. */
export function loadIlIlce(): Promise<Record<string, string[]>> {
  cache ??= fetch('/data/il-ilce.json')
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => {
      cache = null;
      return {};
    });
  return cache;
}

/** İl / ilçe seçimi (deneme sıralaması için), users/{uid}.city|district'e yazar. */
@Component({
  selector: 'app-rank-place',
  template: `
    <div class="rp">
      <span class="lbl">📍 Sıralaman için:</span>
      <select [value]="city()" (change)="pickCity($any($event.target).value)" aria-label="İl">
        <option value="">İl seç</option>
        @for (c of cities(); track c) { <option [value]="c" [selected]="c === city()">{{ c }}</option> }
      </select>
      <select [value]="district()" (change)="pickDistrict($any($event.target).value)" [disabled]="!city()" aria-label="İlçe">
        <option value="">İlçe seç</option>
        @for (d of districts(); track d) { <option [value]="d" [selected]="d === district()">{{ d }}</option> }
      </select>
      @if (saving()) { <small>Kaydediliyor…</small> } @else if (saved()) { <small class="ok">✓ Kaydedildi</small> }
    </div>
  `,
  styles: `
    .rp { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 0.9rem; }
    .lbl { font-weight: 600; }
    select { padding: 7px 10px; border-radius: 10px; border: 1px solid var(--border, #e2e8f0); font: inherit; background: var(--bg, #fff); color: inherit; }
    small { color: var(--text-secondary, #64748b); }
    .ok { color: #16a34a; }
  `,
})
export class RankPlacePicker {
  private firestore = inject(Firestore);
  user = input.required<AppUser>();
  changed = output<{ city: string | null; district: string | null }>();

  data = signal<Record<string, string[]>>({});
  cities = signal<string[]>([]);
  districts = signal<string[]>([]);
  city = signal('');
  district = signal('');
  saving = signal(false);
  saved = signal(false);

  async ngOnInit() {
    this.city.set(this.user().city ?? '');
    this.district.set(this.user().district ?? '');
    const data = await loadIlIlce();
    this.data.set(data);
    this.cities.set(Object.keys(data).sort((a, b) => a.localeCompare(b, 'tr')));
    this.districts.set(this.sorted(data[this.city()] ?? []));
  }

  private sorted(list: string[]) {
    return [...list].sort((a, b) => a.localeCompare(b, 'tr'));
  }

  pickCity(c: string) {
    this.city.set(c);
    this.district.set('');
    this.districts.set(this.sorted(this.data()[c] ?? []));
    void this.save();
  }

  pickDistrict(d: string) {
    this.district.set(d);
    void this.save();
  }

  private async save() {
    const city = this.city() || null;
    const district = this.district() || null;
    this.saving.set(true);
    this.saved.set(false);
    try {
      await updateDoc(doc(this.firestore, `users/${this.user().uid}`), { city, district });
      this.saved.set(true);
      this.changed.emit({ city, district });
    } catch (err) {
      console.warn('[RankPlace] save failed:', err);
    } finally {
      this.saving.set(false);
    }
  }
}
