import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);
const GPS_SIGNING_SECRET =
  process.env.GPS_SIGNING_SECRET && process.env.GPS_SIGNING_SECRET.trim().length > 0
    ? process.env.GPS_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

app.use(express.json({ limit: '8mb' }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function extractDataUrlParts(dataUrl: string): { mimeType: string; data: string } | null {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  return { mimeType, data: match[3] };
}

function haversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function mapGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 503,
      message:
        'AI face verification is not available right now. Please check the API key in Settings > Secrets, or use your accessibility PIN.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'AI verification rate limit reached. Please wait a moment and try again, or use your accessibility PIN.',
    };
  }
  return {
    status: 500,
    message: 'Face verification service encountered an error. Please retry or use your accessibility PIN.',
  };
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'ATITC Smart Food Canteen API',
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/gps/validate', (req, res) => {
  const { userLat, userLng, accuracyMeters, canteenLat, canteenLng, allowedRadiusMeters } = req.body ?? {};
  if (
    typeof userLat !== 'number' ||
    typeof userLng !== 'number' ||
    typeof canteenLat !== 'number' ||
    typeof canteenLng !== 'number' ||
    typeof allowedRadiusMeters !== 'number' ||
    !Number.isFinite(userLat) ||
    !Number.isFinite(userLng) ||
    !Number.isFinite(canteenLat) ||
    !Number.isFinite(canteenLng) ||
    Math.abs(userLat) > 90 ||
    Math.abs(userLng) > 180 ||
    Math.abs(canteenLat) > 90 ||
    Math.abs(canteenLng) > 180
  ) {
    return res.status(400).json({ error: 'Invalid GPS coordinates supplied.' });
  }

  const radius = Math.max(10, Math.min(50000, allowedRadiusMeters));
  const accuracy = typeof accuracyMeters === 'number' && Number.isFinite(accuracyMeters) ? accuracyMeters : 999;
  const distanceMeters = haversineDistanceMeters(userLat, userLng, canteenLat, canteenLng);
  const accuracyAcceptable = accuracy <= Math.max(150, radius * 1.5);
  const withinRadius = distanceMeters <= radius;
  const verified = withinRadius && accuracyAcceptable;
  const timestamp = Date.now();
  const signature = crypto
    .createHmac('sha256', GPS_SIGNING_SECRET)
    .update(`${userLat.toFixed(5)}:${userLng.toFixed(5)}:${distanceMeters}:${verified}:${timestamp}`)
    .digest('hex')
    .slice(0, 24);

  return res.json({
    verified,
    withinRadius,
    accuracyAcceptable,
    distanceMeters,
    allowedRadiusMeters: radius,
    accuracyMeters: Math.round(accuracy * 10) / 10,
    reason: !withinRadius
      ? `You are ${distanceMeters}m away from the canteen (allowed radius: ${radius}m).`
      : !accuracyAcceptable
        ? `GPS accuracy is too low (±${Math.round(accuracy)}m). Move outdoors or enable high-accuracy location.`
        : `Verified inside campus canteen zone (${distanceMeters}m away).`,
    signature,
    verifiedAt: new Date(timestamp).toISOString(),
  });
});

app.post('/api/pin/hash', (req, res) => {
  const { pin } = req.body ?? {};
  if (typeof pin !== 'string' || !/^[0-9]{4,8}$/.test(pin)) {
    return res.status(400).json({ error: 'PIN must be 4 to 8 digits.' });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pin, salt, 32).toString('hex');
  return res.json({ hash: `${salt}:${hash}` });
});

app.post('/api/pin/verify', (req, res) => {
  const { pin, storedHash } = req.body ?? {};
  if (typeof pin !== 'string' || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return res.status(400).json({ verified: false, error: 'Invalid PIN verification request.' });
  }
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) {
    return res.status(400).json({ verified: false, error: 'Stored PIN hash is invalid.' });
  }
  const actualBuf = crypto.scryptSync(pin, salt, 32);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) {
    return res.json({ verified: false });
  }
  const verified = crypto.timingSafeEqual(actualBuf, expectedBuf);
  return res.json({ verified });
});

app.post('/api/face/detect', async (req, res) => {
  try {
    const { imageData } = req.body ?? {};
    const parsed = extractDataUrlParts(imageData);
    if (!parsed) {
      return res.status(400).json({ error: 'Valid JPEG, PNG, or WebP image snapshot is required.' });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'Gemini API key is not configured. Please check Settings > Secrets or use the accessibility PIN fallback.',
      });
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a biometric face enrollment quality checker for a college canteen portal. Inspect the supplied camera snapshot strictly for enrollment quality and liveness cues. Be concise, objective, and safety-minded.',
      input: [
        {
          type: 'image',
          mime_type: parsed.mimeType,
          data: parsed.data,
        },
        {
          type: 'text',
          text: 'Check whether this photo contains exactly one clear, front-facing human face suitable for canteen verification enrollment. Note any obvious spoofing indicators (like a photo of a phone screen or printed poster) and summarize lighting and framing in one short sentence.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            faceDetected: { type: 'boolean' },
            faceCount: { type: 'integer' },
            suitableForEnrollment: { type: 'boolean' },
            possibleSpoof: { type: 'boolean' },
            summary: { type: 'string' },
            guidance: { type: 'string' },
          },
          required: ['faceDetected', 'faceCount', 'suitableForEnrollment', 'possibleSpoof', 'summary', 'guidance'],
        },
      },
      store: false,
    });

    const jsonStr = interaction.output_text?.trim();
    if (!jsonStr) {
      return res.status(502).json({ error: 'Unable to read verification response.' });
    }
    const result = JSON.parse(jsonStr);
    const fingerprintHash = crypto.createHash('sha256').update(parsed.data.slice(0, 4096)).digest('hex').slice(0, 32);
    return res.json({
      ...result,
      fingerprintHash,
    });
  } catch (error) {
    console.error('Face detect error:', error);
    const mapped = mapGeminiError(error);
    return res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post('/api/face/verify', async (req, res) => {
  try {
    const { referenceImageData, liveImageData } = req.body ?? {};
    const refParts = extractDataUrlParts(referenceImageData);
    const liveParts = extractDataUrlParts(liveImageData);
    if (!refParts || !liveParts) {
      return res.status(400).json({ error: 'Both registered reference image and live camera snapshot are required.' });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'Gemini API key is not configured. Please check Settings > Secrets or use the accessibility PIN fallback.',
      });
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a careful face verification assistant for a college canteen meal pass. Compare Image 1 (registered reference portrait) and Image 2 (live camera snapshot). Assess whether Image 2 clearly shows a live human face and whether it appears consistent with the same individual in Image 1. Be conservative against obvious mismatches or photos-of-screens.',
      input: [
        { type: 'text', text: 'Image 1: Registered reference portrait.' },
        { type: 'image', mime_type: refParts.mimeType, data: refParts.data },
        { type: 'text', text: 'Image 2: Live camera snapshot for daily barcode request.' },
        { type: 'image', mime_type: liveParts.mimeType, data: liveParts.data },
        {
          type: 'text',
          text: 'Compare the two images and return JSON indicating whether a live face is present, whether they match the same person, confidence level (high/medium/low), possible spoof flag, and a brief plain-language explanation.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            faceDetectedInLive: { type: 'boolean' },
            match: { type: 'boolean' },
            confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
            possibleSpoof: { type: 'boolean' },
            reason: { type: 'string' },
          },
          required: ['faceDetectedInLive', 'match', 'confidence', 'possibleSpoof', 'reason'],
        },
      },
      store: false,
    });

    const jsonStr = interaction.output_text?.trim();
    if (!jsonStr) {
      return res.status(502).json({ error: 'Unable to parse face comparison result.' });
    }
    const result = JSON.parse(jsonStr);
    const verified = Boolean(result.faceDetectedInLive && result.match && !result.possibleSpoof);
    return res.json({
      ...result,
      verified,
      verifiedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Face verify error:', error);
    const mapped = mapGeminiError(error);
    return res.status(mapped.status).json({ error: mapped.message });
  }
});

app.get('/api/exports/mysql-schema', (_req, res) => {
  const sql = `-- ATITC Smart Food Canteen Management System
-- Relational MySQL 8.0+ / XAMPP Schema Reference Export
-- Includes Primary Keys, Foreign Keys, Unique Constraints, and Indexes

CREATE DATABASE IF NOT EXISTS atitc_canteen CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE atitc_canteen;

CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  uid VARCHAR(128) NOT NULL UNIQUE,
  email VARCHAR(180) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(120) NOT NULL,
  role ENUM('super_admin', 'operator', 'staff', 'student') NOT NULL DEFAULT 'student',
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE departments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  code VARCHAR(20) NOT NULL UNIQUE,
  hod_name VARCHAR(100) NULL,
  trades VARCHAR(240) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE people (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  department_id BIGINT UNSIGNED NOT NULL,
  reg_number VARCHAR(40) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  category ENUM('student', 'staff') NOT NULL,
  trade VARCHAR(100) NULL,
  mobile VARCHAR(20) NULL,
  email VARCHAR(180) NULL,
  photo_url VARCHAR(600) NULL,
  face_registered TINYINT(1) NOT NULL DEFAULT 0,
  face_consent_given TINYINT(1) NOT NULL DEFAULT 0,
  accessibility_pin_hash VARCHAR(255) NULL,
  account_status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_people_dept FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_people_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_people_category_status (category, account_status)
);

CREATE TABLE face_records (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  person_id BIGINT UNSIGNED NOT NULL UNIQUE,
  consent_given TINYINT(1) NOT NULL,
  consent_timestamp DATETIME NOT NULL,
  encrypted_embedding BLOB NULL,
  fingerprint_hash CHAR(64) NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_face_person FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE CASCADE,
  UNIQUE KEY uq_face_fingerprint (fingerprint_hash)
);

CREATE TABLE operators (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  operator_code VARCHAR(40) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  counter_name VARCHAR(80) NOT NULL,
  mobile VARCHAR(20) NULL,
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_operator_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE meals (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name ENUM('Breakfast', 'Lunch', 'Evening Snacks', 'Dinner') NOT NULL UNIQUE,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  student_start TIME NOT NULL,
  student_end TIME NOT NULL,
  staff_start TIME NOT NULL,
  staff_end TIME NOT NULL,
  student_eligible TINYINT(1) NOT NULL DEFAULT 1,
  staff_eligible TINYINT(1) NOT NULL DEFAULT 1,
  daily_quota INT UNSIGNED NOT NULL DEFAULT 500,
  sort_order TINYINT UNSIGNED NOT NULL DEFAULT 1
);

CREATE TABLE tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  person_id BIGINT UNSIGNED NOT NULL,
  barcode_value VARCHAR(64) NOT NULL UNIQUE,
  token_date DATE NOT NULL,
  expires_at DATETIME NOT NULL,
  verification_method ENUM('face_ai', 'accessibility_pin', 'admin_reprint') NOT NULL,
  gps_distance_meters DECIMAL(8,2) NULL,
  gps_accuracy_meters DECIMAL(8,2) NULL,
  gps_verified TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM('active', 'expired', 'revoked') NOT NULL DEFAULT 'active',
  reprint_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tokens_person FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE CASCADE,
  UNIQUE KEY uq_daily_person_token (person_id, token_date)
);

CREATE TABLE transactions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  token_id BIGINT UNSIGNED NULL,
  person_id BIGINT UNSIGNED NULL,
  meal_id BIGINT UNSIGNED NULL,
  operator_id BIGINT UNSIGNED NULL,
  barcode_value VARCHAR(64) NOT NULL,
  tx_date DATE NOT NULL,
  status ENUM('served', 'rejected') NOT NULL,
  rejection_reason VARCHAR(200) NULL,
  scan_method ENUM('usb_hid', 'camera', 'manual') NOT NULL,
  served_unique_key VARCHAR(120) NULL UNIQUE,
  scanned_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tx_token FOREIGN KEY (token_id) REFERENCES tokens(id) ON DELETE SET NULL,
  CONSTRAINT fk_tx_person FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE SET NULL,
  CONSTRAINT fk_tx_meal FOREIGN KEY (meal_id) REFERENCES meals(id) ON DELETE SET NULL,
  CONSTRAINT fk_tx_operator FOREIGN KEY (operator_id) REFERENCES operators(id) ON DELETE SET NULL,
  INDEX idx_tx_date_status (tx_date, status)
);

CREATE TABLE settings (
  id TINYINT UNSIGNED PRIMARY KEY,
  college_name VARCHAR(160) NOT NULL,
  college_address VARCHAR(260) NULL,
  college_tagline VARCHAR(160) NULL,
  canteen_lat DECIMAL(10,7) NOT NULL,
  canteen_lng DECIMAL(10,7) NOT NULL,
  allowed_radius_meters INT UNSIGNED NOT NULL DEFAULT 100,
  barcode_prefix VARCHAR(12) NOT NULL DEFAULT 'ATITC',
  barcode_expiry_hour TINYINT UNSIGNED NOT NULL DEFAULT 22,
  sound_alerts_enabled TINYINT(1) NOT NULL DEFAULT 1,
  require_face_for_barcode TINYINT(1) NOT NULL DEFAULT 1,
  require_gps_for_barcode TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  target_user_id BIGINT UNSIGNED NULL,
  target_role ENUM('all', 'super_admin', 'operator', 'staff', 'student') NOT NULL DEFAULT 'all',
  title VARCHAR(120) NOT NULL,
  message VARCHAR(400) NOT NULL,
  severity ENUM('info', 'success', 'warning', 'error') NOT NULL DEFAULT 'info',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_uid VARCHAR(128) NOT NULL,
  actor_name VARCHAR(120) NOT NULL,
  actor_role VARCHAR(40) NOT NULL,
  action VARCHAR(80) NOT NULL,
  target_type VARCHAR(60) NULL,
  target_id VARCHAR(160) NULL,
  details VARCHAR(400) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
`;
  res.setHeader('Content-Type', 'application/sql; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="atitc_canteen_schema.sql"');
  res.send(sql);
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ATITC Smart Food Canteen server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
