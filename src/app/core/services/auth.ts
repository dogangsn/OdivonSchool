import { schoolYearOf } from '../grade-promotion';
import { Injectable, inject } from '@angular/core';
import {
  Auth,
  GoogleAuthProvider,
  authState,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  User,
} from '@angular/fire/auth';
import { Functions, httpsCallableFromURL } from '@angular/fire/functions';
import { apiUrl } from '../utils/api-url';
import { Firestore, doc, docData, setDoc, getDoc, updateDoc } from '@angular/fire/firestore';
import { Observable, switchMap, of, firstValueFrom, filter, take, tap, combineLatest, map, catchError, distinctUntilChanged } from 'rxjs';
import type { SchoolSeat } from '../../models/school';
import { AppUser, SignupProfile } from '../../models/user';
import { isStudentAccountEmail } from '../student-accounts';

/**
 * Accounts created before e-mail verification was introduced keep working
 * without it; everyone who signs up after this moment must verify.
 */
export const EMAIL_VERIFICATION_CUTOFF = Date.parse('2026-10-25T01:00:00Z');

const LAST_SEEN_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * True when this signed-in user must confirm their e-mail before using the app.
 * `profile` is the users/{uid} doc: an admin can mark the e-mail as confirmed
 * there (emailConfirmed) from the admin panel instead of the user clicking the link.
 */
export function needsEmailVerification(user: User | null | undefined, profile?: Pick<AppUser, 'emailConfirmed'> | null): boolean {
  if (!user || user.emailVerified) return false;
  if (profile?.emailConfirmed === true) return false;
  // Teacher-made student accounts use an address nobody receives mail at.
  if (isStudentAccountEmail(user.email)) return false;
  const created = Date.parse(user.metadata?.creationTime ?? '');
  if (Number.isFinite(created) && created < EMAIL_VERIFICATION_CUTOFF) return false;
  return true;
}

/** Builds the Firestore user document for a new account. */
export function newUserDoc(
  uid: string,
  email: string,
  displayName: string,
  profile?: SignupProfile
): AppUser {
  const user: AppUser = {
    uid,
    email,
    displayName,
    role: profile?.role ?? 'student',
    gradeLevel: profile?.gradeLevel ?? 'ortaokul',
    createdAt: Date.now(),
    subscriptionStatus: 'none',
    lastNotifSeenAt: Date.now(),
    xp: 0,
    streakDays: 0,
    badges: [],
  };
  if (profile?.grade) {
    user.grade = profile.grade;
    user.gradeYear = schoolYearOf(Date.now());
  }
  if (profile?.gradeLevel === 'okuloncesi' && profile.preschoolAge) {
    user.preschoolAge = profile.preschoolAge;
    user.gradeYear = schoolYearOf(Date.now());
  }
  if (profile?.role === 'teacher') {
    if (profile.school?.trim()) user.school = profile.school.trim();
    if (profile.branch?.trim()) user.branch = profile.branch.trim();
  }
  return user;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private auth = inject(Auth);
  private firestore = inject(Firestore);
  private functions = inject(Functions);

  /** Firebase auth user (or null) as an observable. */
  readonly authState$ = authState(this.auth);

  /** App-level user document (role, subscription status, etc). */
  readonly appUser$: Observable<AppUser | null> = this.authState$.pipe(
    switchMap((fbUser) => {
      if (!fbUser) return of(null);
      const ref = doc(this.firestore, `users/${fbUser.uid}`);
      const seat$ = (docData(doc(this.firestore, `schoolSeats/${fbUser.uid}`)) as Observable<SchoolSeat | undefined>).pipe(
        catchError(() => of(undefined))
      );
      return combineLatest([(docData(ref) as Observable<AppUser>).pipe(tap((u) => this.stampLastSeen(fbUser.uid, u))), seat$]).pipe(
        map(([u, seat]) =>
          u && seat ? { ...u, schoolLicense: { schoolId: seat.schoolId, schoolName: seat.schoolName, expiresAt: seat.expiresAt } } : u
        ),
        distinctUntilChanged((a, b) => a === b || (!!a && !!b && JSON.stringify(a) === JSON.stringify(b)))
      );
    })
  );

  /** uid whose lastSeenAt this tab already handled. */
  private lastSeenUid: string | null = null;

  /**
   * "Aktif kullanıcı" metrics in the admin console: once per tab, refresh lastSeenAt
   * when it is older than 6 hours.
   */
  private stampLastSeen(uid: string, u: AppUser | undefined) {
    if (!u) return;
    this.mirrorEmailVerified(uid, u);
    if (this.lastSeenUid === uid) return;
    this.lastSeenUid = uid;
    const now = Date.now();
    if (u.lastSeenAt && now - u.lastSeenAt < LAST_SEEN_EVERY_MS) return;
    updateDoc(doc(this.firestore, `users/${uid}`), { lastSeenAt: now }).catch(() => {
      // Metrics only; never bother the user.
    });
  }

  /** Lets the admin panel see who clicked the verification link (rules check the token). */
  private mirrorEmailVerified(uid: string, u: AppUser) {
    const fb = this.auth.currentUser;
    if (u.emailVerified || !fb || fb.uid !== uid || !fb.emailVerified) return;
    updateDoc(doc(this.firestore, `users/${uid}`), { emailVerified: true }).catch(() => {});
  }

  /** The signed-in Firebase user, if any. */
  currentUser(): User | null {
    return this.auth.currentUser;
  }

  /** Reads users/{uid}.emailConfirmed (set by an admin). */
  private async adminConfirmed(uid: string): Promise<boolean> {
    try {
      const snap = await getDoc(doc(this.firestore, `users/${uid}`));
      return snap.data()?.['emailConfirmed'] === true;
    } catch {
      return false;
    }
  }

  async register(
    email: string,
    password: string,
    displayName: string,
    profile: SignupProfile
  ) {
    const cleanEmail = email.trim();
    const cleanName = displayName.trim();
    const cred = await createUserWithEmailAndPassword(this.auth, cleanEmail, password);

    if (cleanName) {
      try {
        await updateProfile(cred.user, { displayName: cleanName });
      } catch (err) {
        console.warn('[AuthService] updateProfile displayName error:', err);
      }
    }

    const fallbackName = profile.role === 'teacher' ? 'Öğretmen' : profile.role === 'parent' ? 'Veli' : 'Öğrenci';
    const newUser = newUserDoc(cred.user.uid, cleanEmail, cleanName || fallbackName, profile);
    await setDoc(doc(this.firestore, `users/${cred.user.uid}`), newUser);
    try {
      await this.sendVerificationEmail();
    } catch (err) {
      // The verify page offers a resend button, so sign-up still succeeds.
      console.warn('[AuthService] sendEmailVerification error:', err);
    }
    return cred;
  }

  async login(email: string, password: string) {
    const cleanEmail = email.trim();
    const cred = await signInWithEmailAndPassword(this.auth, cleanEmail, password);

    // Self-healing: if Firestore doc is missing for any reason, initialize it
    try {
      const userDocRef = doc(this.firestore, `users/${cred.user.uid}`);
      const snap = await getDoc(userDocRef);
      if (!snap.exists()) {
        const newUser = newUserDoc(
          cred.user.uid,
          cred.user.email ?? cleanEmail,
          cred.user.displayName || 'Öğrenci'
        );
        await setDoc(userDocRef, newUser);
      }
    } catch (err) {
      console.warn('[AuthService] Ensure user doc exists on login failed:', err);
    }

    return cred;
  }

  /** Tek tıkla Google ile giriş (ilk girişte users/{uid} belgesini oluşturur). */
  async loginWithGoogle() {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(this.auth, provider);
    try {
      const userDocRef = doc(this.firestore, `users/${cred.user.uid}`);
      const snap = await getDoc(userDocRef);
      if (!snap.exists()) {
        const newUser = newUserDoc(
          cred.user.uid,
          cred.user.email ?? '',
          cred.user.displayName || 'Öğrenci'
        );
        await setDoc(userDocRef, newUser);
      }
    } catch (err) {
      console.warn('[AuthService] Ensure user doc exists on Google login failed:', err);
    }
    return cred;
  }

  /**
   * Sends (or re-sends) the verification e-mail to the signed-in user.
   * First choice: Odivon's branded Turkish HTML mail from info@odivon.com
   * (Worker /api/dogrulamaMaili). If that isn't available (SMTP secrets not
   * set, mail server down), falls back to Firebase's own mail in Turkish.
   */
  async sendVerificationEmail() {
    const user = this.auth.currentUser;
    if (!user) throw new Error('not-signed-in');
    try {
      const call = httpsCallableFromURL<null, { sent: boolean; alreadyVerified?: boolean }>(
        this.functions,
        apiUrl('dogrulamaMaili'),
      );
      const res = await call(null);
      if (res.data?.sent || res.data?.alreadyVerified) return;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      // Rate limit: tell the user instead of sending a second mail another way.
      if (code === 'functions/resource-exhausted') throw { code: 'auth/too-many-requests' };
      console.warn('[AuthService] branded verification mail failed, using Firebase mail:', code || err);
    }
    await this.sendFirebaseVerificationEmail(user);
  }

  private async sendFirebaseVerificationEmail(user: User) {
    this.auth.languageCode = 'tr';
    try {
      await sendEmailVerification(user, {
        url: `${location.origin}/eposta-dogrula`,
      });
    } catch (err) {
      // If this domain (e.g. school.odivon.com) isn't in Firebase Auth's
      // authorized domains, the continue URL is rejected and NO mail goes out.
      // Fall back to a plain verification mail so the user still gets one.
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
        console.warn('[AuthService] continue URL not authorized, sending without it:', code);
        await sendEmailVerification(user);
      } else {
        throw err;
      }
    }
  }

  /**
   * Refreshes the Firebase user so a link clicked in another tab is seen.
   * Returns true once the e-mail is verified (or verification isn't needed).
   */
  async refreshVerification(): Promise<boolean> {
    const user = this.auth.currentUser;
    if (!user) return false;
    await user.reload();
    if (user.emailVerified) await user.getIdToken(true);
    return !(await this.needsVerification());
  }

  /** Whether the current Firebase user still has to verify their e-mail (or have an admin confirm it). */
  async needsVerification(): Promise<boolean> {
    const user = this.auth.currentUser;
    if (!needsEmailVerification(user)) return false;
    return !(await this.adminConfirmed(user!.uid));
  }

  /** Landing page for the signed-in user's role (waits for the user doc). */
  async homeUrl(): Promise<string> {
    if (await this.needsVerification()) return '/eposta-dogrula';
    const user = await firstValueFrom(
      this.appUser$.pipe(
        filter((u) => u !== undefined),
        take(1)
      )
    );
    if (user?.role === 'teacher') return '/ogretmen';
    if (user?.role === 'parent') return '/veli';
    return '/panel';
  }

  logout() {
    return signOut(this.auth);
  }

  sendPasswordReset(email: string) {
    this.auth.languageCode = 'tr';
    return sendPasswordResetEmail(this.auth, email.trim());
  }
}
