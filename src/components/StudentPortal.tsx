import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileDown,
  KeyRound,
  Loader2,
  MapPin,
  Printer,
  QrCode,
  ShieldCheck,
  AlertTriangle,
  Clock,
  Utensils,
} from 'lucide-react';
import { BarcodeView } from './BarcodeView.tsx';
import {
  getFaceRecord,
  issueDailyToken,
  saveFaceRecord,
  savePerson,
} from '../lib/dataService.ts';
import { exportBarcodePassPdf } from '../lib/exports.ts';
import {
  getTodayDateKey,
  type BarcodeToken,
  type CollegeSettings,
  type MealSchedule,
  type MealTransaction,
  type PersonRecord,
  type UserAccount,
} from '../types/canteen.ts';

interface StudentPortalProps {
  roleMode: 'student' | 'staff';
  actor: UserAccount;
  people: PersonRecord[];
  meals: MealSchedule[];
  tokens: BarcodeToken[];
  transactions: MealTransaction[];
  settings: CollegeSettings;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function StudentPortal({
  roleMode,
  actor,
  people,
  meals,
  tokens,
  transactions,
  settings,
  onRefresh,
  onToast,
}: StudentPortalProps) {
  const todayKey = getTodayDateKey();

  const linkedPerson = useMemo(() => {
    return (
      people.find((p) => p.ownerUid === actor.uid && p.category === roleMode) ||
      people.find((p) => p.ownerUid === actor.uid) ||
      people.find((p) => p.category === roleMode) ||
      null
    );
  }, [people, actor.uid, roleMode]);

  const [consentChecked, setConsentChecked] = useState(Boolean(linkedPerson?.faceConsentGiven));
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraMode, setCameraMode] = useState<'register' | 'verify'>('register');
  const [busy, setBusy] = useState(false);
  const [faceVerifiedNow, setFaceVerifiedNow] = useState(false);
  const [faceMessage, setFaceMessage] = useState<string | null>(null);

  // Accessibility PIN fallback
  const [showPinFallback, setShowPinFallback] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinVerifiedNow, setPinVerifiedNow] = useState(false);

  // GPS state (server-validated)
  const [gpsState, setGpsState] = useState<{
    checked: boolean;
    verified: boolean;
    distanceMeters?: number;
    accuracyMeters?: number;
    message?: string;
    loading: boolean;
  }>({ checked: false, verified: false, loading: false });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const todayToken = useMemo(() => {
    if (!linkedPerson) return null;
    return tokens.find((t) => t.personId === linkedPerson.id && t.dateKey === todayKey) || null;
  }, [tokens, linkedPerson, todayKey]);

  const myHistory = useMemo(() => {
    if (!linkedPerson) return [];
    return transactions.filter((t) => t.personId === linkedPerson.id).slice(0, 15);
  }, [transactions, linkedPerson]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const openCamera = async (mode: 'register' | 'verify') => {
    setCameraMode(mode);
    setFaceMessage(null);
    if (!consentChecked && mode === 'register') {
      onToast('Please confirm the biometric consent checkbox first.', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      setFaceMessage('Camera permission denied or unavailable. You can use your accessibility PIN fallback below.');
      setShowPinFallback(true);
    }
  };

  const captureSnapshotDataUrl = (): string | null => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    const canvas = document.createElement('canvas');
    const maxW = 420;
    const scale = Math.min(1, maxW / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  };

  const handleCaptureAndRunAI = async () => {
    if (!linkedPerson) return;
    const snapshot = captureSnapshotDataUrl();
    if (!snapshot) {
      onToast('Camera frame not ready yet. Please try again.', 'error');
      return;
    }
    setBusy(true);
    setFaceMessage(null);
    try {
      if (cameraMode === 'register') {
        const res = await fetch('/api/face/detect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageData: snapshot }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Face enrollment check failed.');
        }
        if (!data.suitableForEnrollment || data.possibleSpoof) {
          setFaceMessage(data.guidance || data.summary || 'Please retry in brighter lighting looking directly at the camera.');
          onToast('Face snapshot did not meet quality checks.', 'error');
          return;
        }
        await saveFaceRecord({
          personId: linkedPerson.id,
          ownerUid: actor.uid,
          referenceImageData: snapshot,
          faceSummary: data.summary || 'Enrolled front-facing portrait.',
          fingerprintHash: data.fingerprintHash || `fp_${Date.now()}`,
        });
        await onRefresh();
        stopCamera();
        setFaceVerifiedNow(true);
        setFaceMessage(`Face registered successfully. ${data.summary || ''}`);
        onToast('Biometric face enrollment saved.', 'success');
      } else {
        const existingFace = await getFaceRecord(linkedPerson.id);
        if (!existingFace?.referenceImageData) {
          setFaceMessage('No registered reference portrait found. Please register your face first.');
          stopCamera();
          return;
        }
        const res = await fetch('/api/face/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            referenceImageData: existingFace.referenceImageData,
            liveImageData: snapshot,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Face verification failed.');
        }
        if (!data.verified) {
          setFaceMessage(`Verification unsuccessful: ${data.reason || 'Face did not match registered record.'}`);
          onToast('Face verification failed.', 'error');
          return;
        }
        stopCamera();
        setFaceVerifiedNow(true);
        setFaceMessage(`Face verified (${data.confidence} confidence). ${data.reason || ''}`);
        onToast('Face match confirmed!', 'success');
      }
    } catch (err) {
      setFaceMessage(err instanceof Error ? err.message : 'Unable to reach AI verification service.');
      setShowPinFallback(true);
    } finally {
      setBusy(false);
    }
  };

  const handleSetOrVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkedPerson || !/^[0-9]{4,8}$/.test(pinInput)) {
      onToast('Enter a valid 4 to 8 digit PIN.', 'error');
      return;
    }
    setBusy(true);
    try {
      if (!linkedPerson.accessibilityPinHash) {
        const res = await fetch('/api/pin/hash', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: pinInput }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to save PIN.');
        await savePerson(
          { ...linkedPerson, accessibilityPinHash: data.hash, ownerUid: actor.uid },
          actor,
          linkedPerson.id,
        );
        await onRefresh();
        setPinVerifiedNow(true);
        onToast('Accessibility PIN configured and verified for this session.', 'success');
      } else {
        const res = await fetch('/api/pin/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: pinInput, storedHash: linkedPerson.accessibilityPinHash }),
        });
        const data = await res.json();
        if (data.verified) {
          setPinVerifiedNow(true);
          onToast('Accessibility PIN verified.', 'success');
        } else {
          onToast('Incorrect PIN. Please try again.', 'error');
        }
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'PIN check failed.', 'error');
    } finally {
      setBusy(false);
      setPinInput('');
    }
  };

  const checkCampusGps = () => {
    if (!navigator.geolocation) {
      setGpsState({
        checked: true,
        verified: false,
        loading: false,
        message: 'GPS location is not supported on this device/browser.',
      });
      return;
    }
    setGpsState((prev) => ({ ...prev, loading: true, message: undefined }));
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await fetch('/api/gps/validate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userLat: pos.coords.latitude,
              userLng: pos.coords.longitude,
              accuracyMeters: pos.coords.accuracy,
              canteenLat: settings.canteenLat,
              canteenLng: settings.canteenLng,
              allowedRadiusMeters: settings.allowedRadiusMeters,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'GPS check failed.');
          setGpsState({
            checked: true,
            verified: Boolean(data.verified),
            distanceMeters: data.distanceMeters,
            accuracyMeters: data.accuracyMeters,
            message: data.reason,
            loading: false,
          });
        } catch (err) {
          setGpsState({
            checked: true,
            verified: false,
            loading: false,
            message: err instanceof Error ? err.message : 'Server GPS validation failed.',
          });
        }
      },
      () => {
        setGpsState({
          checked: true,
          verified: false,
          loading: false,
          message: 'Location permission denied. Enable GPS to verify you are within the college canteen zone.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  const handleGenerateBarcode = async () => {
    if (!linkedPerson) return;
    if (linkedPerson.accountStatus !== 'active') {
      onToast('Your account is inactive. Contact the canteen administration office.', 'error');
      return;
    }
    const idVerified = faceVerifiedNow || pinVerifiedNow;
    if (settings.requireFaceForBarcode && !idVerified) {
      onToast('Please complete Face Verification (or Accessibility PIN fallback) first.', 'error');
      return;
    }
    if (settings.requireGpsForBarcode && !gpsState.verified) {
      onToast(`Please verify your GPS location within ${settings.allowedRadiusMeters}m of the canteen first.`, 'error');
      return;
    }

    setBusy(true);
    try {
      const { token, alreadyExisted } = await issueDailyToken({
        person: linkedPerson,
        settings,
        ownerUid: actor.uid,
        verificationMethod: faceVerifiedNow ? 'face_ai' : 'accessibility_pin',
        gpsDistanceMeters: gpsState.distanceMeters,
        gpsAccuracyMeters: gpsState.accuracyMeters,
        gpsVerified: gpsState.verified,
        actor,
      });
      await onRefresh();
      onToast(
        alreadyExisted
          ? `Your daily pass ${token.barcodeValue} is already active.`
          : 'Unique daily barcode generated!',
        'success',
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not issue daily barcode.', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!linkedPerson) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-lg mx-auto">
        <Utensils className="w-8 h-8 text-slate-300 mx-auto mb-3" />
        <h3 className="font-display font-semibold text-slate-900">No {roleMode} profile linked yet</h3>
        <p className="text-sm text-slate-500 mt-1">
          Ask the Super Admin to initialize campus data or register your ID under Student & Staff Management.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Profile Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src={linkedPerson.photoUrl || ''}
            alt={linkedPerson.fullName}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-full object-cover border border-slate-200 shrink-0"
          />
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">{linkedPerson.fullName}</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              <span className="font-mono font-semibold">{linkedPerson.regNumber}</span>
              {' · '}
              <span className="capitalize">{linkedPerson.category}</span>
              {' · '}
              {linkedPerson.departmentName}
              {linkedPerson.trade ? ` · ${linkedPerson.trade}` : ''}
            </p>
            <p className="text-xs mt-1 font-medium text-emerald-700">
              Account {linkedPerson.accountStatus} · Face {linkedPerson.faceRegistered ? 'enrolled' : 'not enrolled'}
            </p>
          </div>
        </div>
        <div className="text-xs text-slate-500 sm:text-right">
          <p className="font-medium text-slate-700">Today's Date</p>
          <p className="font-mono tabular-nums mt-0.5">{todayKey}</p>
        </div>
      </div>

      {/* Verification & Daily Barcode Flow */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-5">
          {/* Step 1: Face Verification */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-semibold text-slate-900 text-base">
                1. Identity & Face Verification
              </h3>
              {(faceVerifiedNow || pinVerifiedNow) && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                  Verified
                </span>
              )}
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600"
              />
              <span>
                I consent to capturing a camera snapshot for AI face verification to generate my daily canteen barcode.
              </span>
            </label>

            {cameraOpen ? (
              <div className="space-y-3">
                <div className="relative rounded-xl overflow-hidden bg-slate-900 aspect-[4/3]">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCaptureAndRunAI()}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                    {cameraMode === 'register' ? 'Capture & Enroll Face' : 'Capture & Match Face'}
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void openCamera(linkedPerson.faceRegistered ? 'verify' : 'register')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  {linkedPerson.faceRegistered ? 'Verify Live Face' : 'Register Face'}
                </button>
                {linkedPerson.faceRegistered && (
                  <button
                    type="button"
                    onClick={() => void openCamera('register')}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
                  >
                    Re-enroll
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPinFallback((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Accessibility PIN
                </button>
              </div>
            )}

            {faceMessage && (
              <p className="text-xs rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700">
                {faceMessage}
              </p>
            )}

            {showPinFallback && (
              <form onSubmit={(e) => void handleSetOrVerifyPin(e)} className="pt-3 border-t border-slate-100 flex items-center gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                  placeholder={linkedPerson.accessibilityPinHash ? 'Enter your PIN' : 'Set 4-8 digit PIN'}
                  className="flex-1 px-3 py-2 text-sm font-mono rounded-lg border border-slate-200"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
                >
                  {linkedPerson.accessibilityPinHash ? 'Verify PIN' : 'Save & Verify'}
                </button>
              </form>
            )}
          </div>

          {/* Step 2: GPS Geofence Check */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-semibold text-slate-900 text-base">
                2. Campus GPS Verification
              </h3>
              {gpsState.verified && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <ShieldCheck className="w-4 h-4" />
                  Within {settings.allowedRadiusMeters}m
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Location is validated on the server against the campus canteen coordinates (allowed radius: <span className="font-mono tabular-nums">{settings.allowedRadiusMeters}m</span>).
            </p>
            <button
              type="button"
              onClick={checkCampusGps}
              disabled={gpsState.loading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-medium cursor-pointer"
            >
              {gpsState.loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4 text-teal-600" />}
              Verify Current GPS Location
            </button>
            {gpsState.checked && (
              <div
                className={`rounded-lg border p-3 text-xs flex items-start gap-2 ${
                  gpsState.verified
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                {gpsState.verified ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-medium">{gpsState.message}</p>
                  {typeof gpsState.distanceMeters === 'number' && (
                    <p className="font-mono tabular-nums mt-0.5">
                      Distance: {gpsState.distanceMeters}m · Accuracy: ±{gpsState.accuracyMeters}m
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Step 3: Daily Barcode Pass Display */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col items-center justify-center text-center">
          {todayToken ? (
            <>
              <p className="text-xs font-medium text-teal-700 mb-1">Active Daily Meal Pass</p>
              <h3 className="font-display text-lg font-bold text-slate-900 mb-1">
                {todayToken.personName}
              </h3>
              <p className="text-xs text-slate-500 mb-5">
                {todayToken.regNumber} · {todayToken.dateKey} · Expires {new Date(todayToken.expiresAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
              <BarcodeView value={todayToken.barcodeValue} height={88} width={2.1} />
              <p className="text-xs text-slate-500 mt-4">
                Method: <span className="capitalize">{todayToken.verificationMethod.replace('_', ' ')}</span>
                {typeof todayToken.gpsDistanceMeters === 'number' ? ` · GPS ${todayToken.gpsDistanceMeters}m` : ''}
              </p>
              <div className="mt-5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void exportBarcodePassPdf(todayToken, settings)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
                >
                  <FileDown className="w-4 h-4" />
                  Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Print
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                <QrCode className="w-8 h-8" />
              </div>
              <h3 className="font-display font-semibold text-slate-900 text-lg">
                Generate Daily Barcode
              </h3>
              <p className="text-sm text-slate-500 mt-1 max-w-xs mb-5">
                Complete identity verification{settings.requireGpsForBarcode ? ' and campus GPS check' : ''} to unlock your unique daily barcode pass.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerateBarcode()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <QrCode className="w-4 h-4" />}
                Generate My Barcode
              </button>
            </>
          )}
        </div>
      </div>

      {/* Available Meal Timings */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-4">
          <Clock className="w-4 h-4 text-blue-600" />
          <h3 className="font-display font-semibold text-slate-900 text-base">
            Available Meal Timings ({roleMode === 'staff' ? 'Staff' : 'Student'})
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {meals
            .slice()
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((m) => {
              const eligible = roleMode === 'staff' ? m.staffEligible : m.studentEligible;
              const start = roleMode === 'staff' ? m.staffStart : m.studentStart;
              const end = roleMode === 'staff' ? m.staffEnd : m.studentEnd;
              return (
                <div key={m.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="font-semibold text-slate-900 text-sm">{m.name}</p>
                  <p className="font-mono text-xs text-slate-600 tabular-nums mt-1">
                    {start} – {end}
                  </p>
                  <p className={`text-xs font-medium mt-2 ${m.enabled && eligible ? 'text-teal-700' : 'text-slate-400'}`}>
                    {!m.enabled ? 'Disabled today' : eligible ? 'Eligible' : 'Not eligible'}
                  </p>
                </div>
              );
            })}
        </div>
      </div>

      {/* Personal Meal History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="font-display font-semibold text-slate-900 text-base">My Meal History</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Time</th>
                <th className="py-3 px-4">Meal</th>
                <th className="py-3 px-4">Operator</th>
                <th className="py-3 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {myHistory.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No meal history recorded yet.
                  </td>
                </tr>
              ) : (
                myHistory.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-700">{tx.dateKey}</td>
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-600">{tx.timeLabel}</td>
                    <td className="py-2.5 px-4 text-slate-800">{tx.mealName}</td>
                    <td className="py-2.5 px-4 text-slate-600">{tx.operatorName}</td>
                    <td className="py-2.5 px-4 text-right">
                      <span className={`text-xs font-semibold ${tx.status === 'served' ? 'text-emerald-700' : 'text-red-700'}`}>
                        {tx.status === 'served' ? 'Served' : 'Rejected'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
