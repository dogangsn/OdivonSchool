import { ApplicationConfig, LOCALE_ID, inject, provideAppInitializer, provideBrowserGlobalErrorListeners, provideZoneChangeDetection } from '@angular/core';
import { registerLocaleData } from '@angular/common';
import localeTr from '@angular/common/locales/tr';
import { provideRouter } from '@angular/router';
import { InstallService } from './core/services/install';
import { getApp, initializeApp, provideFirebaseApp } from '@angular/fire/app';
import { getAuth, provideAuth } from '@angular/fire/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, provideFirestore } from '@angular/fire/firestore';
import { getFunctions, provideFunctions } from '@angular/fire/functions';

import { routes } from './app.routes';
import { AppVersionService } from './core/services/app-version';
import { environment } from '../environments/environment';
import { PushService } from './core/services/push';
import { SeoService } from './core/services/seo';

registerLocaleData(localeTr);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    { provide: LOCALE_ID, useValue: 'tr' },
    provideRouter(routes),
    provideFirebaseApp(() => initializeApp(environment.firebase)),
    provideAuth(() => getAuth()),
    // IndexedDB önbelleği: read-cache.ts sık okunan sorguları buradan ücretsiz okur
    // (Spark planında günlük okuma kotası var). Tarayıcı desteklemezse bellek önbelleğine düşer.
    provideFirestore(() =>
      initializeFirestore(getApp(), { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
    ),
    provideFunctions(() => getFunctions()),
    // Yeni sürüm yayınlandıysa depolamayı temizle ve oturumu kapat.
    provideAppInitializer(() => inject(AppVersionService).init()),
    // Browser notifications: no-op unless configured, supported and opted in (non-blocking).
    provideAppInitializer(() => inject(PushService).init()),
    // Sayfa başlığı/description/canonical + GA page_view her rota değişiminde.
    provideAppInitializer(() => inject(SeoService).init()),
    // PWA: service worker + "ana ekrana ekle" (non-blocking).
    provideAppInitializer(() => inject(InstallService).init()),
  ]
};
