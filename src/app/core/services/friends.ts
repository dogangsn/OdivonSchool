import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  collection,
  collectionData,
  deleteDoc,
  doc,
  documentId,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from '@angular/fire/firestore';
import { Functions, httpsCallableFromURL } from '@angular/fire/functions';
import { Observable, catchError, map, of } from 'rxjs';
import { apiUrl } from '../utils/api-url';
import {
  DuelHistoryEntry,
  DuelInvite,
  DuelStats,
  FriendEntry,
  FriendRequest,
  istanbulWeek,
} from '../../models/duel-live';

export interface Classmate {
  uid: string;
  name: string;
  classId: string;
  className: string;
}

export interface LeagueRow {
  uid: string;
  name: string;
  avatar: DuelStats['avatar'];
  weekWins: number;
  weekPoints: number;
  me: boolean;
  place: number;
}

/** Arkadaş ligi: bu haftanın galibiyetleri, sonra puan. */
export function rankLeague(stats: DuelStats[], myUid: string, week = istanbulWeek(Date.now())): LeagueRow[] {
  const rows = stats.map((s) => ({
    uid: s.uid,
    name: s.name,
    avatar: s.avatar ?? null,
    weekWins: s.week === week ? s.weekWins : 0,
    weekPoints: s.week === week ? s.weekPoints : 0,
    me: s.uid === myUid,
    place: 0,
  }));
  rows.sort((a, b) => b.weekWins - a.weekWins || b.weekPoints - a.weekPoints || a.name.localeCompare(b.name, 'tr'));
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.place = prev && prev.weekWins === r.weekWins && prev.weekPoints === r.weekPoints ? prev.place : i + 1;
  });
  return rows;
}

/** Arkadaşlar, istekler, davetler, düello geçmişi (Düello 2.0). */
@Injectable({ providedIn: 'root' })
export class FriendsService {
  private firestore = inject(Firestore);
  private functions = inject(Functions);

  private call<I, O>(name: string) {
    return httpsCallableFromURL<I, O>(this.functions, apiUrl(name));
  }

  friends(uid: string): Observable<FriendEntry[]> {
    return (collectionData(collection(this.firestore, `users/${uid}/friends`), { idField: 'uid' }) as Observable<FriendEntry[]>).pipe(
      map((l) => [...l].sort((a, b) => a.name.localeCompare(b.name, 'tr'))),
      catchError(() => of([]))
    );
  }

  incoming(uid: string): Observable<FriendRequest[]> {
    const q = query(collection(this.firestore, 'friendRequests'), where('to', '==', uid), where('status', '==', 'pending'));
    return (collectionData(q, { idField: 'id' }) as Observable<FriendRequest[]>).pipe(catchError(() => of([])));
  }

  outgoing(uid: string): Observable<FriendRequest[]> {
    const q = query(collection(this.firestore, 'friendRequests'), where('from', '==', uid), where('status', '==', 'pending'));
    return (collectionData(q, { idField: 'id' }) as Observable<FriendRequest[]>).pipe(catchError(() => of([])));
  }

  blocks(uid: string): Observable<{ uid: string; at: number }[]> {
    return (collectionData(collection(this.firestore, `users/${uid}/blocks`), { idField: 'uid' }) as Observable<
      { uid: string; at: number }[]
    >).pipe(catchError(() => of([])));
  }

  /** Süresi dolmamış düello davetleri. */
  invites(uid: string): Observable<DuelInvite[]> {
    const q = query(collection(this.firestore, `users/${uid}/duelInvites`), where('expiresAt', '>', Date.now()));
    return (collectionData(q, { idField: 'id' }) as Observable<DuelInvite[]>).pipe(catchError(() => of([])));
  }

  async dismissInvite(uid: string, id: string): Promise<void> {
    await deleteDoc(doc(this.firestore, `users/${uid}/duelInvites/${id}`)).catch(() => undefined);
  }

  history(uid: string, n = 20): Observable<DuelHistoryEntry[]> {
    const q = query(collection(this.firestore, `users/${uid}/duelHistory`), orderBy('at', 'desc'), limit(n));
    return (collectionData(q) as Observable<DuelHistoryEntry[]>).pipe(catchError(() => of([])));
  }

  /** Arkadaşların ve benim düello istatistiklerim (lig için; 30'arlı okuma). */
  async stats(uids: string[]): Promise<DuelStats[]> {
    const out: DuelStats[] = [];
    const unique = [...new Set(uids)].slice(0, 120);
    for (let i = 0; i < unique.length; i += 30) {
      const part = unique.slice(i, i + 30);
      const snap = await getDocs(query(collection(this.firestore, 'duelStats'), where(documentId(), 'in', part))).catch(() => null);
      snap?.forEach((d) => out.push(d.data() as DuelStats));
    }
    return out;
  }

  async myCode(): Promise<string> {
    return (await this.call<Record<string, never>, { code: string }>('arkadasKodum')({})).data.code;
  }

  async add(by: { code?: string; uid?: string }): Promise<'sent' | 'friends'> {
    return (await this.call<typeof by, { status: 'sent' | 'friends' }>('arkadasEkle')(by)).data.status;
  }

  async respond(from: string, accept: boolean): Promise<void> {
    await this.call<{ from: string; accept: boolean }, unknown>('arkadasYanit')({ from, accept });
  }

  async remove(uid: string, block = false): Promise<void> {
    await this.call<{ uid: string; block: boolean }, unknown>('arkadasSil')({ uid, block });
  }

  async unblock(uid: string): Promise<void> {
    await this.call<{ uid: string }, unknown>('engelKaldir')({ uid });
  }

  private classmatesCache: Promise<Classmate[]> | null = null;

  classmates(): Promise<Classmate[]> {
    this.classmatesCache ??= this.call<Record<string, never>, { classmates: Classmate[] }>('sinifArkadaslari')({})
      .then((r) => r.data.classmates)
      .catch(() => {
        this.classmatesCache = null;
        return [];
      });
    return this.classmatesCache;
  }
}
