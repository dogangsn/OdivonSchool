import { Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { ClassroomService } from '../../../core/services/classroom';
import { AnswerCardService } from '../../../core/services/answer-cards';
import { CARD_MAX, assignCards, cardPattern } from '../../../core/answer-cards';
import { ClassMember } from '../../../models/classroom';

interface PrintCard {
  n: number;
  name: string;
  cells: { x: number; y: number }[];
}

const ORIGIN = 18;
const CELL = 64 / 7;

/** /ogretmen/sinif/:classId/cevap-kartlari: one answer card per student, 4 per A4 page. */
@Component({
  selector: 'app-card-print',
  imports: [RouterLink],
  templateUrl: './card-print.html',
  styleUrl: './card-print.scss',
})
export class CardPrint {
  private route = inject(ActivatedRoute);
  private classroom = inject(ClassroomService);
  private cards = inject(AnswerCardService);

  readonly classId = this.route.snapshot.paramMap.get('classId') ?? '';
  readonly cell = CELL;
  readonly max = CARD_MAX;

  cls = toSignal(this.classroom.classById(this.classId).pipe(catchError(() => of(undefined))));
  members = toSignal(this.classroom.members(this.classId).pipe(catchError(() => of([] as ClassMember[]))));
  map = toSignal(this.cards.cardMap(this.classId));
  blank = signal(false);
  blankCount = signal(40);
  error = signal<string | null>(null);

  sorted = computed(() => [...(this.members() ?? [])].sort((a, b) => a.displayName.localeCompare(b.displayName, 'tr')));
  assign = computed(() => assignCards(this.map() ?? {}, this.sorted().map((m) => m.uid)));
  list = computed<PrintCard[]>(() => {
    if (this.blank()) return Array.from({ length: Math.min(CARD_MAX, this.blankCount()) }, (_, i) => this.card(i + 1, ''));
    const a = this.assign();
    return this.sorted()
      .filter((m) => a[m.uid])
      .map((m) => this.card(a[m.uid], m.displayName))
      .sort((x, y) => x.n - y.n);
  });
  overflow = computed(() => this.sorted().length > CARD_MAX);

  constructor() {
    // Save new card numbers once, so a reprint keeps everyone's card.
    effect(() => {
      const m = this.map();
      const members = this.members();
      if (m === undefined || members === undefined || !members.length) return;
      const a = this.assign();
      const same = Object.keys(a).length === Object.keys(m).length && Object.entries(a).every(([u, n]) => m[u] === n);
      if (!same) this.cards.saveMap(this.classId, a).catch(() => this.error.set('Kart numaraları kaydedilemedi; yazdırmadan önce sayfayı yenileyin.'));
    });
  }

  private card(n: number, name: string): PrintCard {
    const cells: { x: number; y: number }[] = [];
    cardPattern(n).forEach((row, r) => row.forEach((v, k) => v && cells.push({ x: ORIGIN + k * CELL, y: ORIGIN + r * CELL })));
    return { n, name, cells };
  }

  print() {
    window.print();
  }
}
