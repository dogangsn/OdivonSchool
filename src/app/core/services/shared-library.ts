import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from '@angular/fire/firestore';
import { AppUser } from '../../models/user';
import { TeacherContent } from '../../models/classroom';
import { Presentation } from '../../models/presentation';
import { SharedContent, SharedKind } from '../../models/shared-content';
import { sharedId } from '../shared-library';
import { ClassroomService } from './classroom';
import { PresentationService } from './presentation';

@Injectable({ providedIn: 'root' })
export class SharedLibraryService {
  private fs = inject(Firestore);
  private classroom = inject(ClassroomService);
  private decks = inject(PresentationService);

  /** Latest 300 shared items; filtered in the browser (small catalogue). */
  async latest(): Promise<SharedContent[]> {
    const snap = await getDocs(query(collection(this.fs, 'sharedContent'), orderBy('createdAt', 'desc'), limit(300)));
    return snap.docs.map((d) => d.data() as SharedContent);
  }

  async mine(uid: string): Promise<SharedContent[]> {
    const snap = await getDocs(query(collection(this.fs, 'sharedContent'), where('ownerId', '==', uid)));
    return snap.docs.map((d) => d.data() as SharedContent);
  }

  async isShared(kind: SharedKind, sourceId: string): Promise<boolean> {
    const s = await getDoc(doc(this.fs, `sharedContent/${sharedId(kind, sourceId)}`)).catch(() => null);
    return !!s?.exists();
  }

  /** Shares (or refreshes) a teacher's test, matching set or deck. */
  async share(user: AppUser, src: { kind: 'quiz' | 'match'; content: TeacherContent } | { kind: 'deck'; deck: Presentation }, description: string) {
    const now = Date.now();
    const base = {
      ownerId: user.uid,
      ownerName: (user.displayName || 'Öğretmen').slice(0, 80),
      school: (user.school || '').slice(0, 120),
      description: description.trim().slice(0, 500),
      updatedAt: now,
    };
    let data: SharedContent;
    if (src.kind === 'deck') {
      const d = src.deck;
      data = { ...base, id: sharedId('deck', d.id), kind: 'deck', sourceId: d.id, title: d.title, subject: d.subject, grade: d.grade, slides: d.slides, itemCount: d.slides.length, copies: 0, createdAt: now };
    } else {
      const c = src.content;
      data = {
        ...base,
        id: sharedId(src.kind, c.id),
        kind: src.kind,
        sourceId: c.id,
        title: c.title,
        subject: c.subject,
        grade: c.grade,
        ...(src.kind === 'quiz' ? { quizItems: c.quizItems ?? [] } : { pairs: c.pairs ?? [] }),
        itemCount: (src.kind === 'quiz' ? c.quizItems?.length : c.pairs?.length) ?? 0,
        copies: 0,
        createdAt: now,
      };
    }
    const ref = doc(this.fs, `sharedContent/${data.id}`);
    const prev = await getDoc(ref).catch(() => null);
    if (prev?.exists()) {
      const p = prev.data() as SharedContent;
      data = { ...data, copies: p.copies, createdAt: p.createdAt };
    }
    await setDoc(ref, data);
  }

  async unshare(id: string) {
    await deleteDoc(doc(this.fs, `sharedContent/${id}`));
  }

  /** Copies a shared item into my own tests / decks; returns the new doc id. */
  async copy(user: AppUser, item: SharedContent): Promise<{ kind: SharedKind; id: string }> {
    let id: string;
    if (item.kind === 'deck') {
      id = await this.decks.saveDeck(user.uid, { title: item.title, subject: item.subject, grade: item.grade, slides: item.slides ?? [] });
    } else {
      id = await this.classroom.saveContent({
        type: item.kind,
        title: item.title,
        subject: item.subject,
        grade: item.grade,
        ...(item.kind === 'quiz' ? { quizItems: item.quizItems ?? [] } : { pairs: item.pairs ?? [] }),
      });
    }
    if (item.ownerId !== user.uid) await updateDoc(doc(this.fs, `sharedContent/${item.id}`), { copies: increment(1) }).catch(() => undefined);
    return { kind: item.kind, id };
  }
}
