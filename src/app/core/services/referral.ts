import { Injectable, inject, signal } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { Firestore, collection, doc, getDoc, getDocs, limit, query, updateDoc, where } from '@angular/fire/firestore';
import { Functions, httpsCallableFromURL } from '@angular/fire/functions';
import { apiUrl } from '../utils/api-url';
import { AuthService } from './auth';
import { AppUser } from '../../models/user';
import { INVITE_CODE_RE, clearStoredInvite, normalizeInviteCode, storedInvite } from '../referral';

export interface ReferralStats {
  code: string;
  count: number;
  xp: number;
  proDays: number;
}

export interface ReferralRow {
  inviteeName: string;
  inviterXp: number;
  inviterProDays: number;
  createdAt: number;
}

export interface ClaimResult {
  status: 'ok' | 'already' | 'none';
  xp?: number;
  proDays?: number;
  inviterName?: string;
}

/** Hata kodları: tekrar denemenin anlamı yok, bekleyen daveti bırak. */
const FINAL_ERRORS = ['functions/not-found', 'functions/invalid-argument', 'functions/failed-precondition'];

/**
 * Arkadaşını davet et. Kod üretme ve ödül yazma sunucuda
 * (cloudflare/src/referral.ts); burası çağırır ve ekrana taşır.
 */
@Injectable({ providedIn: 'root' })
export class ReferralService {
  private firestore = inject(Firestore);
  private functions = inject(Functions);
  private fbAuth = inject(Auth);
  private auth = inject(AuthService);

  /** Davet ödülü yeni yazıldıysa kutlama penceresi bunu gösterir. */
  readonly reward = signal<ClaimResult | null>(null);
  private claimedFor = new Set<string>();

  constructor() {
    this.auth.appUser$.subscribe((u) => void this.autoClaim(u));
  }

  async myStats(): Promise<ReferralStats> {
    const call = httpsCallableFromURL<null, ReferralStats>(this.functions, apiUrl('davetKodum'));
    return (await call(null)).data;
  }

  async myReferrals(uid: string): Promise<ReferralRow[]> {
    const snap = await getDocs(query(collection(this.firestore, 'referrals'), where('inviterUid', '==', uid), limit(100)));
    return snap.docs.map((d) => d.data() as ReferralRow).sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Kayıt sayfası için: "Ayşe seni davet etti". */
  async inviterName(code: string): Promise<string | null> {
    if (!INVITE_CODE_RE.test(code)) return null;
    try {
      const snap = await getDoc(doc(this.firestore, `referralCodes/${code}`));
      return snap.exists() ? String(snap.data()['name'] ?? '') || null : null;
    } catch {
      return null;
    }
  }

  async claim(code?: string): Promise<ClaimResult> {
    const call = httpsCallableFromURL<{ code?: string }, ClaimResult>(this.functions, apiUrl('davetKullan'));
    return (await call(code ? { code } : {})).data;
  }

  /**
   * Davet linkiyle gelen kişi e-postasını doğruladığında ödülü bir kez ister.
   * Linke tıklayıp sonradan giriş yapan (kayıtta kod yazılmamış) yeni
   * hesaplarda da tarayıcıdaki kodu profiline yazar.
   */
  private async autoClaim(u: AppUser | null) {
    if (!u || u.referredBy || u.role === 'admin') return;
    const fb = this.fbAuth.currentUser;
    if (!fb || fb.uid !== u.uid) return;
    let code = normalizeInviteCode(u.pendingInvite);
    if (!code) {
      const stored = storedInvite();
      const fresh = Date.now() - (u.createdAt ?? 0) < 14 * 24 * 60 * 60 * 1000;
      if (!stored || !fresh || u.referralCode === stored) return;
      code = stored;
      await updateDoc(doc(this.firestore, `users/${u.uid}`), { pendingInvite: code }).catch(() => undefined);
      return; // the doc update re-emits appUser$
    }
    if (!fb.emailVerified && u.emailConfirmed !== true) return;
    const key = `${u.uid}:${code}`;
    if (this.claimedFor.has(key)) return;
    this.claimedFor.add(key);
    try {
      // The ID token must carry email_verified=true for the server check.
      if (fb.emailVerified) await fb.getIdToken(true);
      const res = await this.claim();
      clearStoredInvite();
      if (res.status === 'ok') this.reward.set(res);
    } catch (err) {
      const errCode = (err as { code?: string })?.code ?? '';
      if (FINAL_ERRORS.includes(errCode)) {
        clearStoredInvite();
        await updateDoc(doc(this.firestore, `users/${u.uid}`), { pendingInvite: null }).catch(() => undefined);
      } else {
        // Ağ hatası vb.: bu oturumda bir sonraki değişiklikte tekrar dene.
        this.claimedFor.delete(key);
        console.warn('[Referral] claim failed:', errCode || err);
      }
    }
  }
}
