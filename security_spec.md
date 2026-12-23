# ATITC Smart Food Canteen — Firestore Security Specification

## 1. Data Invariants
1. **Identity & Privilege**: Only the verified bootstrapped admin (`qteampacll@gmail.com` with `email_verified == true`) or accounts listed in `/admins/{uid}` possess `isAdmin()`. Normal users can never self-assign `super_admin` or `operator` roles during registration or update.
2. **PII Isolation**: `/users/{uid}`, `/people/{personId}`, and `/face_records/{personId}` restrict reads strictly to the record owner, verified operators (for `/people` lookup during scanning only), or admins.
3. **Biometric Protection**: `/face_records/{personId}` requires explicit `consentGiven == true` and restricts reads/writes strictly to the owning user (`ownerUid == request.auth.uid`) or `isAdmin()`.
4. **Unique Daily Barcode**: Daily barcode tokens use deterministic document IDs (`${personId}_${dateKey}`) and immutable `personId`, `dateKey`, `barcodeValue`, `ownerUid`, and `createdAt`.
5. **Prevent Duplicate Meal Serving**: Served meal transactions use deterministic document IDs (`SERVED_${personId}_${dateKey}_${mealId}`), preventing concurrent double-serving at the database level. Transactions are immutable once written (no client updates or deletes except admin).
6. **Temporal Integrity & Strict Keys**: Every write validates required & allowed keys (`hasAll` + `hasOnly`), size bounds on strings, valid ID regex (`^[a-zA-Z0-9_\-]+$`), and server timestamp matching on `createdAt`/`updatedAt` (`request.time`).
7. **Immutable Audit Logs**: `/logs/{logId}` supports append-only creation by authenticated users with `actorUid == request.auth.uid`; updates and deletes are forbidden.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Role Self-Elevation on Signup**: `POST /users/u1` with `{ role: "super_admin" }` by non-admin -> `PERMISSION_DENIED`.
2. **Email Spoofing**: Token with `email: "qteampacll@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: `POST /tokens/p1_2026-12-22` with extra `isBypassed: true` -> `PERMISSION_DENIED`.
4. **Cross-User Biometric Read**: Student A `GET /face_records/student_b` -> `PERMISSION_DENIED`.
5. **Biometric Consent Bypass**: `POST /face_records/p1` with `consentGiven: false` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: `GET /people/<2000-char-invalid-id>` -> `PERMISSION_DENIED`.
7. **Fake Timestamp Injection**: `POST /logs/l1` with client `createdAt` in 1999 -> `PERMISSION_DENIED`.
8. **Transaction Overwrite / Replay**: `UPDATE /transactions/SERVED_p1_2026-12-22_lunch` by operator -> `PERMISSION_DENIED`.
9. **Audit Log Deletion**: `DELETE /logs/l1` by admin or student -> `PERMISSION_DENIED`.
10. **Non-Admin Settings Tampering**: `UPDATE /settings/college_config` (`allowedRadiusMeters: 999999`) by student -> `PERMISSION_DENIED`.
11. **Blanket User List Scraping**: Non-admin `LIST /users` without owning filter -> `PERMISSION_DENIED`.
12. **Immutability Violation on Token**: Updating `barcodeValue` or `dateKey` on an existing `/tokens/{id}` -> `PERMISSION_DENIED`.
