import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { Auth } from '@angular/fire/auth';
import { App } from './app';
import { AuthService } from './core/services/auth';
import { FirestoreService } from './core/services/firestore';
import { SupportService } from './core/services/support';
import { signal } from '@angular/core';
import { ReferralService } from './core/services/referral';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        // AppVersionService (sürüm modalı) signs out on a new build; the app shell only needs the token.
        { provide: Auth, useValue: {} },
        { provide: AuthService, useValue: { appUser$: of(null), logout: () => Promise.resolve() } },
        // Yeni ders yılı modalı writes the chosen grade through FirestoreService.
        { provide: FirestoreService, useValue: { updateUserProfile: () => Promise.resolve() } },
        // Canlı destek balonu: kapalı balon yalnızca bu sinyalleri okur.
        // Davet ödülü: kutlama penceresi yalnızca bu sinyali okur.
        { provide: ReferralService, useValue: { reward: signal(null) } },
        { provide: SupportService, useValue: { isOpen: signal(false), unread: signal(false), chat: signal(null), open: () => {} } },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render the brand name', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand-name')?.textContent).toContain('OdivonSchool');
  });
});
