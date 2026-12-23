export type UserRole = 'super_admin' | 'operator' | 'staff' | 'student';
export type AccountStatus = 'active' | 'inactive';
export type PersonCategory = 'student' | 'staff';
export type MealCategoryName = 'Breakfast' | 'Lunch' | 'Evening Snacks' | 'Dinner';
export type VerificationMethod = 'face_ai' | 'accessibility_pin' | 'admin_reprint';
export type ScanMethod = 'usb_hid' | 'camera' | 'manual';

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  personId?: string;
  status: AccountStatus;
  photoUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  hodName?: string;
  trades?: string;
  createdAt?: unknown;
}

export interface PersonRecord {
  id: string;
  regNumber: string;
  fullName: string;
  category: PersonCategory;
  departmentId?: string;
  departmentName: string;
  trade?: string;
  mobile?: string;
  email?: string;
  photoUrl?: string;
  ownerUid?: string;
  faceRegistered: boolean;
  faceConsentGiven: boolean;
  accountStatus: AccountStatus;
  accessibilityPinHash?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FaceRecord {
  personId: string;
  ownerUid?: string;
  consentGiven: boolean;
  consentTimestamp?: unknown;
  referenceImageData?: string;
  faceSummary?: string;
  fingerprintHash: string;
  updatedAt?: unknown;
}

export interface OperatorRecord {
  id: string;
  operatorCode: string;
  fullName: string;
  counterName: string;
  email?: string;
  mobile?: string;
  ownerUid?: string;
  status: AccountStatus;
  createdAt?: unknown;
}

export interface MealSchedule {
  id: string;
  name: MealCategoryName;
  enabled: boolean;
  studentStart: string;
  studentEnd: string;
  staffStart: string;
  staffEnd: string;
  studentEligible: boolean;
  staffEligible: boolean;
  dailyQuota: number;
  sortOrder: number;
  updatedAt?: unknown;
}

export interface BarcodeToken {
  id: string;
  barcodeValue: string;
  personId: string;
  regNumber: string;
  personName: string;
  category: PersonCategory;
  departmentName: string;
  dateKey: string;
  expiresAtIso: string;
  verificationMethod: VerificationMethod;
  gpsDistanceMeters?: number;
  gpsAccuracyMeters?: number;
  gpsVerified: boolean;
  status: 'active' | 'expired' | 'revoked';
  reprintCount: number;
  ownerUid: string;
  createdAt?: unknown;
}

export interface MealTransaction {
  id: string;
  barcodeValue: string;
  tokenId?: string;
  personId?: string;
  regNumber?: string;
  personName: string;
  category: PersonCategory | 'unknown';
  departmentName?: string;
  mealId?: string;
  mealName: string;
  dateKey: string;
  timeLabel: string;
  operatorUid: string;
  operatorName: string;
  status: 'served' | 'rejected';
  rejectionReason?: string;
  scanMethod: ScanMethod;
  createdAt?: unknown;
}

export interface CollegeSettings {
  collegeName: string;
  collegeAddress: string;
  collegeTagline: string;
  canteenLat: number;
  canteenLng: number;
  allowedRadiusMeters: number;
  barcodePrefix: string;
  barcodeExpiryHour: number;
  soundAlertsEnabled: boolean;
  requireFaceForBarcode: boolean;
  requireGpsForBarcode: boolean;
  updatedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  targetUid?: string;
  targetRole: 'all' | UserRole;
  title: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details: string;
  createdAt?: unknown;
}

export const ASSETS = {
  campusCanteen: '/src/assets/images/atitc_campus_canteen_1798001476262.jpg',
  collegeCrest: '/src/assets/images/atitc_college_crest_1798001473177.jpg',
  avatarStudentMale: '/src/assets/images/avatar_student_male_1798001476263.jpg',
  avatarStudentFemale: '/src/assets/images/avatar_student_female_1798001475580.jpg',
  avatarStaff: '/src/assets/images/avatar_staff_member_1798001477446.jpg',
  avatarOperator: '/src/assets/images/avatar_canteen_operator_1798001478010.jpg',
} as const;

export const BOOTSTRAPPED_ADMIN_EMAIL = 'qteampacll@gmail.com';
export const DEFAULT_SETTINGS_ID = 'college_config';

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatTimeLabel(date: Date = new Date()): string {
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function sanitizeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
}

export function currentMinutesSinceMidnight(date: Date = new Date()): number {
  return date.getHours() * 60 + date.getMinutes();
}

export function parseHHMM(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((part) => Number(part));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}
