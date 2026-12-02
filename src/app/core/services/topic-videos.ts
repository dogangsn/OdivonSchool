import { Injectable, inject } from '@angular/core';
import { Firestore, addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, where } from '@angular/fire/firestore';
import { TopicVideo, TopicVideoDoc, TopicVideoSuggestion } from '../topic-videos';

@Injectable({ providedIn: 'root' })
export class TopicVideoService {
  private firestore = inject(Firestore);

  async videos(slug: string): Promise<TopicVideo[]> {
    const snap = await getDoc(doc(this.firestore, `topicVideos/${slug}`));
    return snap.exists() ? ((snap.data() as TopicVideoDoc).videos ?? []) : [];
  }

  /** Admin only (rules). */
  async save(slug: string, videos: TopicVideo[]): Promise<void> {
    await setDoc(doc(this.firestore, `topicVideos/${slug}`), { videos, updatedAt: Date.now() });
  }

  /** Teacher: suggest a video for the tema; an admin approves it. */
  async suggest(slug: string, video: TopicVideo, note: string, uid: string, name: string): Promise<void> {
    await addDoc(collection(this.firestore, 'topicVideoSuggestions'), {
      slug,
      video,
      note: note.trim().slice(0, 300),
      uid,
      name: name.slice(0, 80),
      createdAt: Date.now(),
    });
  }

  /** Admin: pending suggestions for one tema. */
  async suggestions(slug: string): Promise<TopicVideoSuggestion[]> {
    const snap = await getDocs(query(collection(this.firestore, 'topicVideoSuggestions'), where('slug', '==', slug)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TopicVideoSuggestion, 'id'>) }));
  }

  async dismiss(id: string): Promise<void> {
    await deleteDoc(doc(this.firestore, `topicVideoSuggestions/${id}`));
  }
}
