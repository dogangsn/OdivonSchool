import { Injectable, inject } from '@angular/core';
import { Firestore, collection, collectionData, deleteDoc, doc, docData, query, setDoc, where } from '@angular/fire/firestore';
import { Observable, catchError, map, of } from 'rxjs';
import { AnalysisRecord, AnalysisReport, AnalysisTemplate, sortRecords } from '../analysis-report';

/** Firestore undefined kabul etmez; boş alanları temizler. */
const clean = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/**
 * Bireysel Analiz Formu verisi:
 *  - teacherAnalysisTemplates/{id}            öğretmenin şablonları (ownerId)
 *  - classes/{classId}/analysisRecords/{id}   sınıfa girilen sonuçlar
 *  - classes/{classId}/analysisReports/{id}   rapor ayarları ve öğretmen görüşleri
 * Hepsini yalnız şablonun sahibi / sınıfın öğretmeni okur ve yazar.
 */
@Injectable({ providedIn: 'root' })
export class AnalysisService {
  private fs = inject(Firestore);

  // Şablonlar
  templates(uid: string): Observable<AnalysisTemplate[]> {
    if (!uid) return of([]);
    return (collectionData(query(collection(this.fs, 'teacherAnalysisTemplates'), where('ownerId', '==', uid))) as Observable<AnalysisTemplate[]>).pipe(
      map((l) => [...l].sort((a, b) => a.createdAt - b.createdAt)),
      catchError(() => of([] as AnalysisTemplate[]))
    );
  }

  newTemplateId(): string {
    return doc(collection(this.fs, 'teacherAnalysisTemplates')).id;
  }

  async saveTemplate(t: AnalysisTemplate): Promise<void> {
    await setDoc(doc(this.fs, `teacherAnalysisTemplates/${t.id}`), clean({ ...t, updatedAt: Date.now() }));
  }

  async deleteTemplate(id: string): Promise<void> {
    await deleteDoc(doc(this.fs, `teacherAnalysisTemplates/${id}`));
  }

  // Kayıtlar
  records(classId: string): Observable<AnalysisRecord[]> {
    return (collectionData(collection(this.fs, `classes/${classId}/analysisRecords`)) as Observable<AnalysisRecord[]>).pipe(
      map((l) => sortRecords(l)),
      catchError(() => of([] as AnalysisRecord[]))
    );
  }

  record(classId: string, id: string): Observable<AnalysisRecord | undefined> {
    return (docData(doc(this.fs, `classes/${classId}/analysisRecords/${id}`)) as Observable<AnalysisRecord | undefined>).pipe(
      catchError(() => of(undefined))
    );
  }

  newRecordId(classId: string): string {
    return doc(collection(this.fs, `classes/${classId}/analysisRecords`)).id;
  }

  async saveRecord(classId: string, r: AnalysisRecord): Promise<void> {
    await setDoc(doc(this.fs, `classes/${classId}/analysisRecords/${r.id}`), clean({ ...r, updatedAt: Date.now() }));
  }

  async deleteRecord(classId: string, id: string): Promise<void> {
    await deleteDoc(doc(this.fs, `classes/${classId}/analysisRecords/${id}`));
  }

  // Raporlar
  reports(classId: string): Observable<AnalysisReport[]> {
    return (collectionData(collection(this.fs, `classes/${classId}/analysisReports`)) as Observable<AnalysisReport[]>).pipe(
      map((l) => [...l].sort((a, b) => b.updatedAt - a.updatedAt)),
      catchError(() => of([] as AnalysisReport[]))
    );
  }

  report(classId: string, id: string): Observable<AnalysisReport | undefined> {
    return (docData(doc(this.fs, `classes/${classId}/analysisReports/${id}`)) as Observable<AnalysisReport | undefined>).pipe(
      catchError(() => of(undefined))
    );
  }

  newReportId(classId: string): string {
    return doc(collection(this.fs, `classes/${classId}/analysisReports`)).id;
  }

  async saveReport(classId: string, r: AnalysisReport): Promise<void> {
    await setDoc(doc(this.fs, `classes/${classId}/analysisReports/${r.id}`), clean({ ...r, updatedAt: Date.now() }));
  }

  async deleteReport(classId: string, id: string): Promise<void> {
    await deleteDoc(doc(this.fs, `classes/${classId}/analysisReports/${id}`));
  }
}
