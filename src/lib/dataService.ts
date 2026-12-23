import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import {
  ASSETS,
  DEFAULT_SETTINGS_ID,
  getTodayDateKey,
  sanitizeId,
  type BarcodeToken,
  type CollegeSettings,
  type Department,
  type FaceRecord,
  type MealSchedule,
  type MealTransaction,
  type NotificationItem,
  type OperatorRecord,
  type PersonRecord,
  type UserAccount,
  type UserRole,
  type VerificationMethod,
} from '../types/canteen.ts';

export const DEFAULT_SETTINGS: CollegeSettings = {
  collegeName: 'ATITC Institute of Technology',
  collegeAddress: 'ATITC Smart Campus Road, Sector 12, Main Dining Pavilion',
  collegeTagline: 'Smart Food Canteen Management System',
  canteenLat: 12.971599,
  canteenLng: 77.594566,
  allowedRadiusMeters: 100,
  barcodePrefix: 'ATITC',
  barcodeExpiryHour: 22,
  soundAlertsEnabled: true,
  requireFaceForBarcode: true,
  requireGpsForBarcode: true,
};

export async function logAudit(params: {
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details: string;
}): Promise<void> {
  const id = `LOG_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'logs', id), {
      actorUid: params.actorUid,
      actorName: params.actorName.slice(0, 120),
      actorRole: params.actorRole.slice(0, 40),
      action: params.action.slice(0, 80),
      targetType: (params.targetType ?? 'system').slice(0, 60),
      targetId: (params.targetId ?? '').slice(0, 160),
      details: params.details.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `logs/${id}`);
  }
}

export async function ensureUserAccount(params: {
  uid: string;
  email: string;
  displayName: string;
  photoUrl?: string;
  isBootstrappedAdmin: boolean;
}): Promise<UserAccount> {
  const userRef = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserAccount;
    }
    const role: UserRole = params.isBootstrappedAdmin ? 'super_admin' : 'student';
    const record = {
      uid: params.uid,
      email: params.email,
      displayName: params.displayName || params.email.split('@')[0] || 'Campus User',
      role,
      status: 'active' as const,
      photoUrl: params.photoUrl || '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, record);
    return { ...record, role };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function saveSettings(settings: CollegeSettings, actor: UserAccount): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', DEFAULT_SETTINGS_ID), {
      collegeName: settings.collegeName.trim(),
      collegeAddress: (settings.collegeAddress || '').trim(),
      collegeTagline: (settings.collegeTagline || '').trim(),
      canteenLat: Number(settings.canteenLat),
      canteenLng: Number(settings.canteenLng),
      allowedRadiusMeters: Math.max(10, Math.min(50000, Math.round(Number(settings.allowedRadiusMeters)))),
      barcodePrefix: settings.barcodePrefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'ATITC',
      barcodeExpiryHour: Math.max(0, Math.min(23, Math.round(Number(settings.barcodeExpiryHour)))),
      soundAlertsEnabled: Boolean(settings.soundAlertsEnabled),
      requireFaceForBarcode: Boolean(settings.requireFaceForBarcode),
      requireGpsForBarcode: Boolean(settings.requireGpsForBarcode),
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'SETTINGS_UPDATED',
      targetType: 'settings',
      targetId: DEFAULT_SETTINGS_ID,
      details: `Updated campus settings (radius ${settings.allowedRadiusMeters}m, prefix ${settings.barcodePrefix}).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `settings/${DEFAULT_SETTINGS_ID}`);
  }
}

export async function saveDepartment(dept: Omit<Department, 'id' | 'createdAt'>, id?: string): Promise<string> {
  const deptId = id ? sanitizeId(id) : `DEPT_${dept.code.toUpperCase().replace(/[^A-Z0-9_\-]/g, '_')}`;
  try {
    const ref = doc(db, 'departments', deptId);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      name: dept.name.trim(),
      code: dept.code.toUpperCase().replace(/[^A-Z0-9_\-]/g, '').slice(0, 20),
      hodName: (dept.hodName || '').trim(),
      trades: (dept.trades || '').trim(),
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
    });
    return deptId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `departments/${deptId}`);
  }
}

export async function savePerson(
  person: Partial<PersonRecord> & {
    regNumber: string;
    fullName: string;
    category: 'student' | 'staff';
    departmentName: string;
  },
  actor: UserAccount,
  existingId?: string,
): Promise<string> {
  const personId = existingId ? sanitizeId(existingId) : sanitizeId(person.regNumber.toUpperCase());
  const ref = doc(db, 'people', personId);
  try {
    const snap = await getDoc(ref);
    const payload = {
      regNumber: person.regNumber.toUpperCase().replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 40),
      fullName: person.fullName.trim().slice(0, 120),
      category: person.category,
      departmentId: person.departmentId || '',
      departmentName: person.departmentName.trim().slice(0, 100),
      trade: (person.trade || '').trim().slice(0, 100),
      mobile: (person.mobile || '').trim().slice(0, 20),
      email: (person.email || '').trim().slice(0, 180),
      photoUrl: person.photoUrl || (person.category === 'staff' ? ASSETS.avatarStaff : ASSETS.avatarStudentMale),
      ownerUid: person.ownerUid || (snap.exists() ? snap.data().ownerUid || '' : ''),
      faceRegistered: snap.exists() ? Boolean(person.faceRegistered ?? snap.data().faceRegistered) : Boolean(person.faceRegistered ?? false),
      faceConsentGiven: snap.exists() ? Boolean(person.faceConsentGiven ?? snap.data().faceConsentGiven) : Boolean(person.faceConsentGiven ?? false),
      accountStatus: person.accountStatus || 'active',
      ...(person.accessibilityPinHash ? { accessibilityPinHash: person.accessibilityPinHash } : {}),
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    await logAudit({
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: snap.exists() ? 'PERSON_UPDATED' : 'PERSON_CREATED',
      targetType: 'people',
      targetId: personId,
      details: `${snap.exists() ? 'Updated' : 'Added'} ${person.category} ${person.fullName} (${payload.regNumber}).`,
    });
    return personId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `people/${personId}`);
  }
}

export async function deletePerson(personId: string, actor: UserAccount, label: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'people', personId));
    await logAudit({
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'PERSON_DELETED',
      targetType: 'people',
      targetId: personId,
      details: `Removed record ${label}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `people/${personId}`);
  }
}

export async function saveOperator(op: Omit<OperatorRecord, 'id' | 'createdAt'>, existingId?: string): Promise<void> {
  const id = existingId ? sanitizeId(existingId) : sanitizeId(`OP_${op.operatorCode.toUpperCase()}`);
  try {
    const ref = doc(db, 'operators', id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      operatorCode: op.operatorCode.toUpperCase().replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 40),
      fullName: op.fullName.trim().slice(0, 120),
      counterName: op.counterName.trim().slice(0, 80),
      email: (op.email || '').trim().slice(0, 180),
      mobile: (op.mobile || '').trim().slice(0, 20),
      ownerUid: op.ownerUid || '',
      status: op.status,
      createdAt: snap.exists() ? snap.data().createdAt : serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `operators/${id}`);
  }
}

export async function saveMealSchedule(meal: MealSchedule): Promise<void> {
  try {
    await setDoc(doc(db, 'meals', meal.id), {
      name: meal.name,
      enabled: Boolean(meal.enabled),
      studentStart: meal.studentStart,
      studentEnd: meal.studentEnd,
      staffStart: meal.staffStart,
      staffEnd: meal.staffEnd,
      studentEligible: Boolean(meal.studentEligible),
      staffEligible: Boolean(meal.staffEligible),
      dailyQuota: Math.max(0, Math.round(Number(meal.dailyQuota))),
      sortOrder: meal.sortOrder,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `meals/${meal.id}`);
  }
}

export async function saveFaceRecord(params: {
  personId: string;
  ownerUid: string;
  referenceImageData: string;
  faceSummary: string;
  fingerprintHash: string;
}): Promise<void> {
  const faceRef = doc(db, 'face_records', params.personId);
  const personRef = doc(db, 'people', params.personId);
  try {
    const record: Omit<FaceRecord, 'updatedAt' | 'consentTimestamp'> & { consentTimestamp: unknown; updatedAt: unknown } = {
      personId: params.personId,
      ownerUid: params.ownerUid,
      consentGiven: true,
      consentTimestamp: serverTimestamp(),
      referenceImageData: params.referenceImageData.slice(0, 219000),
      faceSummary: params.faceSummary.slice(0, 500),
      fingerprintHash: params.fingerprintHash.slice(0, 128),
      updatedAt: serverTimestamp(),
    };
    await setDoc(faceRef, record);
    await updateDoc(personRef, {
      faceRegistered: true,
      faceConsentGiven: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `face_records/${params.personId}`);
  }
}

export async function getFaceRecord(personId: string): Promise<FaceRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'face_records', personId));
    return snap.exists() ? (snap.data() as FaceRecord) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `face_records/${personId}`);
  }
}

export async function issueDailyToken(params: {
  person: PersonRecord;
  settings: CollegeSettings;
  ownerUid: string;
  verificationMethod: VerificationMethod;
  gpsDistanceMeters?: number;
  gpsAccuracyMeters?: number;
  gpsVerified: boolean;
  actor: UserAccount;
}): Promise<{ token: BarcodeToken; alreadyExisted: boolean }> {
  const dateKey = getTodayDateKey();
  const tokenId = `${sanitizeId(params.person.id)}_${dateKey}`;
  const ref = doc(db, 'tokens', tokenId);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = { id: existingSnap.id, ...(existingSnap.data() as Omit<BarcodeToken, 'id'>) };
      if (params.verificationMethod === 'admin_reprint') {
        const nextCount = (existingData.reprintCount || 0) + 1;
        await updateDoc(ref, {
          reprintCount: nextCount,
          status: 'active',
        });
        await logAudit({
          actorUid: params.actor.uid,
          actorName: params.actor.displayName,
          actorRole: params.actor.role,
          action: 'BARCODE_REPRINTED',
          targetType: 'tokens',
          targetId: tokenId,
          details: `Reprinted barcode pass ${existingData.barcodeValue} (#${nextCount}).`,
        });
        return { token: { ...existingData, reprintCount: nextCount, status: 'active' }, alreadyExisted: true };
      }
      return { token: existingData, alreadyExisted: true };
    }

    const compactDate = dateKey.replace(/-/g, '');
    const suffix = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, 'X');
    const cleanReg = params.person.regNumber.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-6);
    const barcodeValue = `${params.settings.barcodePrefix}-${compactDate.slice(2)}-${cleanReg}-${suffix}`;
    const expiry = new Date();
    expiry.setHours(params.settings.barcodeExpiryHour, 59, 59, 999);

    const payload = {
      barcodeValue,
      personId: params.person.id,
      regNumber: params.person.regNumber,
      personName: params.person.fullName,
      category: params.person.category,
      departmentName: params.person.departmentName,
      dateKey,
      expiresAtIso: expiry.toISOString(),
      verificationMethod: params.verificationMethod,
      ...(typeof params.gpsDistanceMeters === 'number' ? { gpsDistanceMeters: params.gpsDistanceMeters } : {}),
      ...(typeof params.gpsAccuracyMeters === 'number' ? { gpsAccuracyMeters: params.gpsAccuracyMeters } : {}),
      gpsVerified: params.gpsVerified,
      status: 'active' as const,
      reprintCount: 0,
      ownerUid: params.ownerUid,
      createdAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    await logAudit({
      actorUid: params.actor.uid,
      actorName: params.actor.displayName,
      actorRole: params.actor.role,
      action: 'BARCODE_GENERATED',
      targetType: 'tokens',
      targetId: tokenId,
      details: `Issued ${barcodeValue} for ${params.person.fullName} via ${params.verificationMethod}.`,
    });
    return { token: { id: tokenId, ...payload }, alreadyExisted: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tokens/${tokenId}`);
  }
}

export async function recordNotification(params: {
  targetRole: NotificationItem['targetRole'];
  targetUid?: string;
  title: string;
  message: string;
  severity: NotificationItem['severity'];
}): Promise<void> {
  const id = `NOTIF_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'notifications', id), {
      ...(params.targetUid ? { targetUid: params.targetUid } : {}),
      targetRole: params.targetRole,
      title: params.title.slice(0, 120),
      message: params.message.slice(0, 400),
      severity: params.severity,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export async function recordMealTransaction(tx: Omit<MealTransaction, 'id' | 'createdAt'>): Promise<{ saved: boolean; id: string }> {
  const id =
    tx.status === 'served' && tx.personId && tx.mealId
      ? `SERVED_${sanitizeId(tx.personId)}_${tx.dateKey}_${sanitizeId(tx.mealId)}`
      : `REJ_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const ref = doc(db, 'transactions', id);
  try {
    if (tx.status === 'served') {
      const existsSnap = await getDoc(ref);
      if (existsSnap.exists()) {
        return { saved: false, id };
      }
    }
    await setDoc(ref, {
      ...tx,
      createdAt: serverTimestamp(),
    });
    return { saved: true, id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `transactions/${id}`);
  }
}

export async function findTokenByBarcode(barcodeValue: string): Promise<BarcodeToken | null> {
  const clean = barcodeValue.trim().toUpperCase();
  if (!clean) return null;
  try {
    const q = query(collection(db, 'tokens'), where('barcodeValue', '==', clean), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...(d.data() as Omit<BarcodeToken, 'id'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tokens');
  }
}

export async function seedInitialCampusData(actor: UserAccount): Promise<void> {
  const batch = writeBatch(db);
  const dateKey = getTodayDateKey();

  batch.set(doc(db, 'settings', DEFAULT_SETTINGS_ID), {
    ...DEFAULT_SETTINGS,
    updatedAt: serverTimestamp(),
  });

  const departments = [
    { id: 'DEPT_CS', name: 'Computer Science', code: 'CS', hodName: 'Dr. Arvind Nair', trades: 'Software Engineering, AI & Data' },
    { id: 'DEPT_MECH', name: 'Mechanical Engineering', code: 'MECH', hodName: 'Prof. Rajesh Kulkarni', trades: 'CAD/CAM, CNC Robotics' },
    { id: 'DEPT_ECE', name: 'Electronics & Comm', code: 'ECE', hodName: 'Dr. Meera Krishnan', trades: 'Embedded Systems, IoT' },
    { id: 'DEPT_ADMIN', name: 'Administration & Faculty', code: 'ADMIN', hodName: 'Dr. Kavita Rao', trades: 'Academic Office, Accounts' },
  ];
  for (const d of departments) {
    batch.set(doc(db, 'departments', d.id), {
      name: d.name,
      code: d.code,
      hodName: d.hodName,
      trades: d.trades,
      createdAt: serverTimestamp(),
    });
  }

  const meals = [
    { id: 'breakfast', name: 'Breakfast', enabled: true, studentStart: '07:00', studentEnd: '09:30', staffStart: '07:30', staffEnd: '10:00', studentEligible: true, staffEligible: true, dailyQuota: 600, sortOrder: 1 },
    { id: 'lunch', name: 'Lunch', enabled: true, studentStart: '12:00', studentEnd: '14:45', staffStart: '12:15', staffEnd: '15:15', studentEligible: true, staffEligible: true, dailyQuota: 850, sortOrder: 2 },
    { id: 'evening_snacks', name: 'Evening Snacks', enabled: true, studentStart: '16:30', studentEnd: '18:00', staffStart: '16:00', staffEnd: '18:15', studentEligible: true, staffEligible: true, dailyQuota: 500, sortOrder: 3 },
    { id: 'dinner', name: 'Dinner', enabled: true, studentStart: '19:30', studentEnd: '22:00', staffStart: '19:00', staffEnd: '22:30', studentEligible: true, staffEligible: false, dailyQuota: 450, sortOrder: 4 },
  ];
  for (const m of meals) {
    batch.set(doc(db, 'meals', m.id), {
      ...m,
      updatedAt: serverTimestamp(),
    });
  }

  const samplePeople: Omit<PersonRecord, 'id' | 'createdAt' | 'updatedAt'>[] = [
    {
      regNumber: 'ATITC-ST-101',
      fullName: 'Rohan Deshmukh',
      category: 'student',
      departmentId: 'DEPT_CS',
      departmentName: 'Computer Science',
      trade: 'Software Engineering',
      mobile: '9876543210',
      email: 'rohan.d@atitc.edu',
      photoUrl: ASSETS.avatarStudentMale,
      ownerUid: actor.uid,
      faceRegistered: false,
      faceConsentGiven: false,
      accountStatus: 'active',
    },
    {
      regNumber: 'ATITC-ST-102',
      fullName: 'Ananya Sharma',
      category: 'student',
      departmentId: 'DEPT_ECE',
      departmentName: 'Electronics & Comm',
      trade: 'Embedded Systems',
      mobile: '9876543211',
      email: 'ananya.s@atitc.edu',
      photoUrl: ASSETS.avatarStudentFemale,
      ownerUid: '',
      faceRegistered: true,
      faceConsentGiven: true,
      accountStatus: 'active',
    },
    {
      regNumber: 'ATITC-ST-103',
      fullName: 'Vikram Patel',
      category: 'student',
      departmentId: 'DEPT_MECH',
      departmentName: 'Mechanical Engineering',
      trade: 'CNC Robotics',
      mobile: '9876543212',
      email: 'vikram.p@atitc.edu',
      photoUrl: ASSETS.avatarStudentMale,
      ownerUid: '',
      faceRegistered: true,
      faceConsentGiven: true,
      accountStatus: 'inactive',
    },
    {
      regNumber: 'ATITC-SF-201',
      fullName: 'Dr. Arvind Nair',
      category: 'staff',
      departmentId: 'DEPT_CS',
      departmentName: 'Computer Science',
      trade: 'Professor & HOD',
      mobile: '9876500101',
      email: 'arvind.nair@atitc.edu',
      photoUrl: ASSETS.avatarStaff,
      ownerUid: '',
      faceRegistered: true,
      faceConsentGiven: true,
      accountStatus: 'active',
    },
  ];
  for (const p of samplePeople) {
    batch.set(doc(db, 'people', p.regNumber), {
      ...p,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'operators', 'OP_COUNTER_1'), {
    operatorCode: 'OP-01',
    fullName: 'Sunita Sawant',
    counterName: 'Main Dining Counter 1',
    email: 'sunita.canteen@atitc.edu',
    mobile: '9876511223',
    ownerUid: actor.uid,
    status: 'active',
    createdAt: serverTimestamp(),
  });

  // Seed 2 active daily barcode passes so Scanner can be tested right away
  const expiry = new Date();
  expiry.setHours(22, 59, 59, 999);
  const compactDate = dateKey.replace(/-/g, '').slice(2);
  batch.set(doc(db, 'tokens', `ATITC-ST-102_${dateKey}`), {
    barcodeValue: `ATITC-${compactDate}-ST102-A1`,
    personId: 'ATITC-ST-102',
    regNumber: 'ATITC-ST-102',
    personName: 'Ananya Sharma',
    category: 'student',
    departmentName: 'Electronics & Comm',
    dateKey,
    expiresAtIso: expiry.toISOString(),
    verificationMethod: 'face_ai',
    gpsDistanceMeters: 34.2,
    gpsAccuracyMeters: 12,
    gpsVerified: true,
    status: 'active',
    reprintCount: 0,
    ownerUid: actor.uid,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', 'NOTIF_WELCOME'), {
    targetRole: 'all',
    title: 'Welcome to ATITC Smart Canteen',
    message: 'Daily meal barcodes require verification within 100m of the campus dining hall.',
    severity: 'info',
    read: false,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await logAudit({
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      action: 'CAMPUS_INITIALIZED',
      targetType: 'system',
      targetId: 'bootstrap',
      details: 'Initialized departments, meal timings, campus settings, sample people, and operator.',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_seed');
  }
}
