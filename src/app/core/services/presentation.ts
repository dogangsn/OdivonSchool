import { SKETCH_MAX } from '../sketch';
import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  collection,
  collectionData,
  deleteDoc,
  doc,
  docData,
  getDoc,
  query,
  setDoc,
  updateDoc,
  where,
} from '@angular/fire/firestore';
import { Observable, catchError, map, of } from 'rxjs';
import { DeckResponse, DeckSession, Presentation, Slide } from '../../models/presentation';
import { OPEN_ANSWER_MAX, cleanSlide, publicSlide, responseId } from '../presentation';

const LIVE_FOR_MS = 4 * 60 * 60 * 1000;

@Injectable({ providedIn: 'root' })
export class PresentationService {
  private fs = inject(Firestore);

  // ------------------------------------------------------------ decks
  myDecks(uid: string): Observable<Presentation[]> {
    const q = query(collection(this.fs, 'presentations'), where('ownerId', '==', uid));
    return (collectionData(q) as Observable<Presentation[]>).pipe(
      map((list) => [...list].sort((a, b) => b.updatedAt - a.updatedAt)),
      catchError(() => of([] as Presentation[]))
    );
  }

  async deck(id: string): Promise<Presentation | null> {
    const snap = await getDoc(doc(this.fs, `presentations/${id}`));
    return snap.exists() ? (snap.data() as Presentation) : null;
  }

  async saveDeck(ownerId: string, data: { title: string; subject: string; grade: number; slides: Slide[] }, id?: string): Promise<string> {
    const ref = id ? doc(this.fs, `presentations/${id}`) : doc(collection(this.fs, 'presentations'));
    const now = Date.now();
    const prev = id ? await this.deck(id) : null;
    const deck: Presentation = {
      id: ref.id,
      ownerId,
      title: data.title.trim().slice(0, 120),
      subject: data.subject,
      grade: data.grade,
      slides: data.slides.map(cleanSlide),
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
    };
    await setDoc(ref, deck);
    return ref.id;
  }

  async deleteDeck(id: string) {
    await deleteDoc(doc(this.fs, `presentations/${id}`));
  }

  // ---------------------------------------------------------- session
  private base(classId: string, sessionId: string) {
    return `classes/${classId}/decks/${sessionId}`;
  }

  async start(classId: string, teacherId: string, deck: Presentation): Promise<string> {
    const ref = doc(collection(this.fs, `classes/${classId}/decks`));
    const s: DeckSession = {
      id: ref.id,
      classId,
      teacherId,
      deckId: deck.id,
      title: deck.title,
      status: 'live',
      slideIndex: 0,
      slideCount: deck.slides.length,
      slide: publicSlide(deck.slides[0]),
      revealIndex: null,
      locked: false,
      createdAt: Date.now(),
      endedAt: null,
    };
    await setDoc(ref, s);
    return ref.id;
  }

  session(classId: string, sessionId: string): Observable<DeckSession | null> {
    return (docData(doc(this.fs, this.base(classId, sessionId))) as Observable<DeckSession | undefined>).pipe(
      map((x) => x ?? null),
      catchError(() => of(null))
    );
  }

  activeSessions(classId: string): Observable<DeckSession[]> {
    const q = query(collection(this.fs, `classes/${classId}/decks`), where('status', '==', 'live'));
    return (collectionData(q) as Observable<DeckSession[]>).pipe(
      map((list) => list.filter((s) => Date.now() - s.createdAt < LIVE_FOR_MS)),
      catchError(() => of([] as DeckSession[]))
    );
  }

  async goTo(classId: string, sessionId: string, index: number, slide: Slide) {
    await updateDoc(doc(this.fs, this.base(classId, sessionId)), {
      slideIndex: index,
      slide: publicSlide(slide),
      revealIndex: null,
      locked: false,
    });
  }

  async reveal(classId: string, sessionId: string, correctIndex: number | null) {
    await updateDoc(doc(this.fs, this.base(classId, sessionId)), { revealIndex: correctIndex, locked: correctIndex !== null });
  }

  async setLocked(classId: string, sessionId: string, locked: boolean) {
    await updateDoc(doc(this.fs, this.base(classId, sessionId)), { locked });
  }

  async end(classId: string, sessionId: string) {
    await updateDoc(doc(this.fs, this.base(classId, sessionId)), { status: 'ended', endedAt: Date.now() });
  }

  responses(classId: string, sessionId: string): Observable<DeckResponse[]> {
    return (collectionData(collection(this.fs, `${this.base(classId, sessionId)}/responses`)) as Observable<DeckResponse[]>).pipe(
      catchError(() => of([] as DeckResponse[]))
    );
  }

  myResponse(classId: string, sessionId: string, slide: number, uid: string): Observable<DeckResponse | null> {
    return (docData(doc(this.fs, `${this.base(classId, sessionId)}/responses/${responseId(slide, uid)}`)) as Observable<
      DeckResponse | undefined
    >).pipe(
      map((x) => x ?? null),
      catchError(() => of(null))
    );
  }

  async answer(classId: string, sessionId: string, slide: number, user: { uid: string; displayName: string }, choice: number | null, text: string | null, drawing: string | null = null) {
    const r: DeckResponse = {
      uid: user.uid,
      name: (user.displayName || 'Öğrenci').slice(0, 80),
      slide,
      choice,
      text: text ? text.trim().slice(0, OPEN_ANSWER_MAX) : null,
      at: Date.now(),
    };
    if (drawing) r.drawing = drawing.slice(0, SKETCH_MAX);
    await setDoc(doc(this.fs, `${this.base(classId, sessionId)}/responses/${responseId(slide, user.uid)}`), r);
  }
}
