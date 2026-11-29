import { Injectable, inject } from '@angular/core';
import {
  Firestore,
  collection,
  collectionData,
  deleteDoc,
  doc,
  docData,
  getCountFromServer,
  getDoc,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from '@angular/fire/firestore';
import { Observable, catchError, map, of } from 'rxjs';
import { AppUser } from '../../models/user';
import { Classroom, ClassMember } from '../../models/classroom';
import { School, SchoolBilling, SchoolInvoice, SchoolSeat, SchoolStaff } from '../../models/school';
import { normalizeJoinCode } from './classroom';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPRSTUVYZ23456789';

export function makeSchoolCode(rng: () => number = Math.random): string {
  let c = '';
  for (let i = 0; i < 8; i++) c += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  return c;
}

export interface SchoolApplication {
  name: string;
  city: string;
  district: string;
  studentCount: number;
  contactName: string;
  contactPhone: string;
  billing: SchoolBilling;
}

/** Okul lisansı: başvuru, öğretmen daveti, koltuk (lisanslı öğrenci) ve faturalar. */
@Injectable({ providedIn: 'root' })
export class SchoolService {
  private fs = inject(Firestore);

  school(id: string): Observable<School | null> {
    return (docData(doc(this.fs, `schools/${id}`), { idField: 'id' }) as Observable<School | undefined>).pipe(
      map((s) => s ?? null),
      catchError(() => of(null))
    );
  }

  staff(id: string): Observable<SchoolStaff[]> {
    return (collectionData(collection(this.fs, `schools/${id}/staff`)) as Observable<SchoolStaff[]>).pipe(catchError(() => of([])));
  }

  invoices(id: string): Observable<SchoolInvoice[]> {
    return (
      collectionData(query(collection(this.fs, `schools/${id}/invoices`), orderBy('issuedAt', 'desc')), { idField: 'id' }) as Observable<
        SchoolInvoice[]
      >
    ).pipe(catchError(() => of([])));
  }

  seats(id: string): Observable<(SchoolSeat & { uid: string })[]> {
    return (
      collectionData(query(collection(this.fs, 'schoolSeats'), where('schoolId', '==', id), orderBy('createdAt', 'desc')), {
        idField: 'uid',
      }) as Observable<(SchoolSeat & { uid: string })[]>
    ).pipe(catchError(() => of([])));
  }

  async seatCount(id: string): Promise<number> {
    const snap = await getCountFromServer(query(collection(this.fs, 'schoolSeats'), where('schoolId', '==', id)));
    return snap.data().count;
  }

  async apply(me: AppUser, a: SchoolApplication): Promise<string> {
    const ref = doc(collection(this.fs, 'schools'));
    const now = Date.now();
    const school: Omit<School, 'id'> = {
      name: a.name.trim().slice(0, 120),
      city: a.city.trim().slice(0, 40),
      district: a.district.trim().slice(0, 60),
      studentCount: Math.max(0, Math.min(20000, Math.round(a.studentCount || 0))),
      contactName: a.contactName.trim().slice(0, 80),
      contactPhone: a.contactPhone.trim().slice(0, 30),
      billing: cleanBilling(a.billing),
      adminUids: [me.uid],
      status: 'pending',
      seats: 0,
      expiresAt: 0,
      unitPrice: 0,
      createdAt: now,
      updatedAt: now,
    };
    const batch = writeBatch(this.fs);
    batch.set(ref, school);
    batch.update(doc(this.fs, `users/${me.uid}`), { schoolId: ref.id });
    await batch.commit();
    return ref.id;
  }

  async updateProfile(id: string, a: SchoolApplication) {
    await updateDoc(doc(this.fs, `schools/${id}`), {
      name: a.name.trim().slice(0, 120),
      city: a.city.trim().slice(0, 40),
      district: a.district.trim().slice(0, 60),
      studentCount: Math.max(0, Math.min(20000, Math.round(a.studentCount || 0))),
      contactName: a.contactName.trim().slice(0, 80),
      contactPhone: a.contactPhone.trim().slice(0, 30),
      billing: cleanBilling(a.billing),
      updatedAt: Date.now(),
    });
  }

  async createTeacherCode(schoolId: string, me: AppUser): Promise<string> {
    for (let i = 0; i < 5; i++) {
      const code = makeSchoolCode();
      try {
        await setDoc(doc(this.fs, `schoolCodes/${code}`), { schoolId, createdBy: me.uid, createdAt: Date.now() });
        return code;
      } catch (e: any) {
        if (e?.code !== 'permission-denied' || i === 4) throw e;
      }
    }
    throw new Error('Kod üretilemedi.');
  }

  deleteTeacherCode(code: string) {
    return deleteDoc(doc(this.fs, `schoolCodes/${code}`));
  }

  /** A teacher joins a school with its 8-character code. Returns the school name. */
  async join(me: AppUser, raw: string): Promise<string> {
    const code = normalizeJoinCode(raw);
    const snap = await getDoc(doc(this.fs, `schoolCodes/${code}`));
    if (!snap.exists()) throw new Error('Kod bulunamadı. Okul yöneticinizden kodu tekrar isteyin.');
    const schoolId = (snap.data() as { schoolId: string }).schoolId;
    const staff: SchoolStaff = {
      uid: me.uid,
      name: (me.displayName || 'Öğretmen').slice(0, 80),
      email: (me.email || '').slice(0, 120),
      role: 'teacher',
      code,
      joinedAt: Date.now(),
    };
    const batch = writeBatch(this.fs);
    batch.set(doc(this.fs, `schools/${schoolId}/staff/${me.uid}`), staff);
    batch.update(doc(this.fs, `users/${me.uid}`), { schoolId });
    await batch.commit();
    const school = await getDoc(doc(this.fs, `schools/${schoolId}`)).catch(() => null);
    return (school?.data() as School | undefined)?.name ?? 'Okul';
  }

  async leave(me: AppUser, schoolId: string) {
    const batch = writeBatch(this.fs);
    batch.delete(doc(this.fs, `schools/${schoolId}/staff/${me.uid}`));
    batch.update(doc(this.fs, `users/${me.uid}`), { schoolId: '' });
    await batch.commit();
  }

  removeStaff(schoolId: string, uid: string) {
    return deleteDoc(doc(this.fs, `schools/${schoolId}/staff/${uid}`));
  }

  /** Seats members of one of my classes (only those not yet covered). Returns how many were added. */
  async seatClass(school: School, classroom: Classroom, members: Pick<ClassMember, 'uid'>[], grantedBy: string, already: Set<string>, freeSeats: number): Promise<number> {
    const todo = members.filter((m) => !already.has(m.uid)).slice(0, Math.max(0, freeSeats));
    const now = Date.now();
    // Each seat costs one rules lookup (its members doc); a batch may use 20.
    for (let i = 0; i < todo.length; i += 15) {
      const batch = writeBatch(this.fs);
      for (const m of todo.slice(i, i + 15)) {
        const seat: SchoolSeat = {
          schoolId: school.id,
          schoolName: school.name,
          classId: classroom.id,
          expiresAt: school.expiresAt,
          grantedBy,
          createdAt: now,
        };
        batch.set(doc(this.fs, `schoolSeats/${m.uid}`), seat);
      }
      await batch.commit();
    }
    return todo.length;
  }

  removeSeat(uid: string) {
    return deleteDoc(doc(this.fs, `schoolSeats/${uid}`));
  }
}

function cleanBilling(b: SchoolBilling): SchoolBilling {
  return {
    title: (b.title || '').trim().slice(0, 200),
    taxOffice: (b.taxOffice || '').trim().slice(0, 80),
    taxNo: (b.taxNo || '').replace(/\D/g, '').slice(0, 11),
    address: (b.address || '').trim().slice(0, 400),
    email: (b.email || '').trim().slice(0, 120),
  };
}
