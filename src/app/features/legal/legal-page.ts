import { Component, computed, inject } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { DATA_CATEGORIES, LEGAL, LEGAL_DOCS, LegalDoc, PROCESSORS, legalValue } from '../../core/legal';
import { AnalyticsService } from '../../core/services/analytics';

/** /kvkk, /gizlilik, /cerez-politikasi, /hesap-silme — yasal metinler. */
@Component({
  selector: 'app-legal-page',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './legal-page.html',
  styleUrl: './legal-page.scss',
})
export class LegalPage {
  private route = inject(ActivatedRoute);
  analytics = inject(AnalyticsService);

  doc = toSignal(this.route.data.pipe(map((d) => (d['doc'] as LegalDoc) ?? 'kvkk')), { initialValue: 'kvkk' as LegalDoc });
  title = computed(() => LEGAL_DOCS.find((d) => d.doc === this.doc())?.title ?? '');

  readonly docs = LEGAL_DOCS;
  readonly categories = DATA_CATEGORIES;
  readonly processors = PROCESSORS;
  readonly updated = LEGAL.updated;
  readonly controller = legalValue(LEGAL.controller, 'Veri sorumlusu unvanı');
  readonly address = legalValue(LEGAL.address, 'Adres');
  readonly email = legalValue(LEGAL.email, 'İletişim e-postası');
  readonly kep = LEGAL.kep.trim();
  readonly hasEmail = !!LEGAL.email.trim();

  print() {
    window.print();
  }
}
