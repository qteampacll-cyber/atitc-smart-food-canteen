import { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  ScanBarcode,
  XCircle,
  Loader2,
  Volume2,
} from 'lucide-react';
import { playRejectBuzz, playSuccessChime } from '../lib/audio.ts';
import { findTokenByBarcode, recordMealTransaction } from '../lib/dataService.ts';
import {
  currentMinutesSinceMidnight,
  formatTimeLabel,
  getTodayDateKey,
  parseHHMM,
  type BarcodeToken,
  type CollegeSettings,
  type MealSchedule,
  type MealTransaction,
  type PersonRecord,
  type ScanMethod,
  type UserAccount,
} from '../types/canteen.ts';

interface ScannerPanelProps {
  people: PersonRecord[];
  meals: MealSchedule[];
  tokens: BarcodeToken[];
  transactions: MealTransaction[];
  settings: CollegeSettings;
  actor: UserAccount;
  onRefresh: () => Promise<void>;
}

interface ScanOutcome {
  status: 'served' | 'rejected';
  title: string;
  reason?: string;
  personName: string;
  regNumber: string;
  category: string;
  departmentName?: string;
  photoUrl?: string;
  mealName: string;
  timeLabel: string;
  dateKey: string;
  operatorName: string;
  barcodeValue: string;
}

export function ScannerPanel({
  people,
  meals,
  tokens,
  transactions,
  settings,
  actor,
  onRefresh,
}: ScannerPanelProps) {
  const [inputCode, setInputCode] = useState('');
  const [processing, setProcessing] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [selectedMealOverride, setSelectedMealOverride] = useState<string>('auto');
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const todayKey = getTodayDateKey();

  const todayHistory = useMemo(
    () => transactions.filter((t) => t.dateKey === todayKey).slice(0, 25),
    [transactions, todayKey],
  );

  const activeTokensToday = useMemo(
    () => tokens.filter((t) => t.dateKey === todayKey && t.status === 'active').slice(0, 6),
    [tokens, todayKey],
  );

  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      if (scannerRef.current) {
        void scannerRef.current.stop().catch(() => {});
        scannerRef.current = null;
      }
    };
  }, []);

  const resolveMealForCategory = (category: 'student' | 'staff'): { meal: MealSchedule | null; error?: string } => {
    const enabledMeals = meals.filter((m) => m.enabled).sort((a, b) => a.sortOrder - b.sortOrder);
    if (selectedMealOverride !== 'auto') {
      const chosen = meals.find((m) => m.id === selectedMealOverride);
      if (!chosen || !chosen.enabled) return { meal: null, error: 'Selected meal category is disabled.' };
      if (category === 'student' && !chosen.studentEligible) {
        return { meal: null, error: `Students are not eligible for ${chosen.name}.` };
      }
      if (category === 'staff' && !chosen.staffEligible) {
        return { meal: null, error: `Staff members are not eligible for ${chosen.name}.` };
      }
      return { meal: chosen };
    }

    const nowMin = currentMinutesSinceMidnight();
    for (const m of enabledMeals) {
      const start = parseHHMM(category === 'staff' ? m.staffStart : m.studentStart);
      const end = parseHHMM(category === 'staff' ? m.staffEnd : m.studentEnd);
      const eligible = category === 'staff' ? m.staffEligible : m.studentEligible;
      if (eligible && nowMin >= start && nowMin <= end) {
        return { meal: m };
      }
    }
    return { meal: null, error: 'Incorrect meal timing — no active meal window right now.' };
  };

  const verifyBarcode = async (rawCode: string, method: ScanMethod) => {
    const code = rawCode.trim().toUpperCase();
    if (!code || processing) return;

    const now = Date.now();
    if (method === 'camera' && lastScanRef.current.code === code && now - lastScanRef.current.at < 3000) {
      return;
    }
    lastScanRef.current = { code, at: now };

    setProcessing(true);
    const timeLabel = formatTimeLabel();
    const dateKey = getTodayDateKey();

    try {
      const token = await findTokenByBarcode(code);

      const fail = async (
        reason: string,
        meta?: { person?: PersonRecord; token?: BarcodeToken; mealName?: string },
      ) => {
        playRejectBuzz(settings.soundAlertsEnabled);
        await recordMealTransaction({
          barcodeValue: code,
          tokenId: meta?.token?.id,
          personId: meta?.person?.id || meta?.token?.personId,
          regNumber: meta?.person?.regNumber || meta?.token?.regNumber,
          personName: meta?.person?.fullName || meta?.token?.personName || 'Unknown User',
          category: meta?.token?.category || meta?.person?.category || 'unknown',
          departmentName: meta?.token?.departmentName || meta?.person?.departmentName || '',
          mealName: meta?.mealName || 'Unassigned',
          dateKey,
          timeLabel,
          operatorUid: actor.uid,
          operatorName: actor.displayName,
          status: 'rejected',
          rejectionReason: reason,
          scanMethod: method,
        });
        setOutcome({
          status: 'rejected',
          title: 'SCAN REJECTED',
          reason,
          personName: meta?.person?.fullName || meta?.token?.personName || 'Unrecognized Barcode',
          regNumber: meta?.token?.regNumber || code,
          category: meta?.token?.category || 'unknown',
          departmentName: meta?.token?.departmentName,
          photoUrl: meta?.person?.photoUrl,
          mealName: meta?.mealName || 'Not eligible',
          timeLabel,
          dateKey,
          operatorName: actor.displayName,
          barcodeValue: code,
        });
        await onRefresh();
      };

      if (!token) {
        await fail('Invalid barcode — pass not found in database.');
        return;
      }

      const person = people.find((p) => p.id === token.personId);

      if (token.status === 'revoked') {
        await fail('Unauthorized barcode — revoked by administrator.', { person, token });
        return;
      }

      if (token.status === 'expired' || token.dateKey !== dateKey || new Date(token.expiresAtIso).getTime() < Date.now()) {
        await fail('Expired barcode — only valid on the issued date & hours.', { person, token });
        return;
      }

      if (person && person.accountStatus !== 'active') {
        await fail('Inactive account — contact administration office.', { person, token });
        return;
      }

      const { meal, error: mealError } = resolveMealForCategory(token.category);
      if (!meal) {
        await fail(mealError || 'Incorrect meal timing.', { person, token });
        return;
      }

      const duplicate = transactions.some(
        (t) =>
          t.status === 'served' &&
          t.personId === token.personId &&
          t.dateKey === dateKey &&
          t.mealId === meal.id,
      );
      if (duplicate) {
        await fail(`Meal already served — ${meal.name} was already claimed today.`, {
          person,
          token,
          mealName: meal.name,
        });
        return;
      }

      const writeRes = await recordMealTransaction({
        barcodeValue: token.barcodeValue,
        tokenId: token.id,
        personId: token.personId,
        regNumber: token.regNumber,
        personName: token.personName,
        category: token.category,
        departmentName: token.departmentName,
        mealId: meal.id,
        mealName: meal.name,
        dateKey,
        timeLabel,
        operatorUid: actor.uid,
        operatorName: actor.displayName,
        status: 'served',
        scanMethod: method,
      });

      if (!writeRes.saved) {
        await fail(`Meal already served — duplicate ${meal.name} blocked by database.`, {
          person,
          token,
          mealName: meal.name,
        });
        return;
      }

      playSuccessChime(settings.soundAlertsEnabled);
      setOutcome({
        status: 'served',
        title: 'SUCCESS: MEAL SERVED',
        personName: token.personName,
        regNumber: token.regNumber,
        category: token.category,
        departmentName: token.departmentName,
        photoUrl: person?.photoUrl,
        mealName: meal.name,
        timeLabel,
        dateKey,
        operatorName: actor.displayName,
        barcodeValue: token.barcodeValue,
      });
      await onRefresh();
    } catch (err) {
      playRejectBuzz(settings.soundAlertsEnabled);
      setOutcome({
        status: 'rejected',
        title: 'VERIFICATION ERROR',
        reason: err instanceof Error ? err.message : 'Unable to reach verification database.',
        personName: 'Error',
        regNumber: code,
        category: 'unknown',
        mealName: '—',
        timeLabel,
        dateKey,
        operatorName: actor.displayName,
        barcodeValue: code,
      });
    } finally {
      setProcessing(false);
      setInputCode('');
      inputRef.current?.focus();
    }
  };

  const toggleCamera = async () => {
    setCameraError(null);
    if (cameraActive) {
      if (scannerRef.current) {
        await scannerRef.current.stop().catch(() => {});
        scannerRef.current = null;
      }
      setCameraActive(false);
      return;
    }

    try {
      const html5Qr = new Html5Qrcode('atitc-camera-scanner');
      scannerRef.current = html5Qr;
      setCameraActive(true);
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 260, height: 120 } },
        (decodedText) => {
          void verifyBarcode(decodedText, 'camera');
        },
        () => {
          // Frame without barcode — ignore
        },
      );
    } catch {
      setCameraActive(false);
      setCameraError('Camera access denied or unavailable. Use a USB HID scanner or enter the barcode manually.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Scanner Input Console */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-display font-semibold text-slate-900 text-base">
                Smart Canteen Scanner
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                USB HID reader ready · Camera barcode scan supported
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-700">
              <Volume2 className="w-3.5 h-3.5" />
              {settings.soundAlertsEnabled ? 'Audio On' : 'Muted'}
            </span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Meal Window Mode
            </label>
            <select
              value={selectedMealOverride}
              onChange={(e) => setSelectedMealOverride(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-slate-50"
            >
              <option value="auto">Auto-detect from configured meal timings</option>
              {meals.filter((m) => m.enabled).map((m) => (
                <option key={m.id} value={m.id}>
                  Override Counter: {m.name} ({m.studentStart}–{m.studentEnd})
                </option>
              ))}
            </select>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verifyBarcode(inputCode, 'usb_hid');
            }}
            className="space-y-3"
          >
            <label className="block text-xs font-medium text-slate-700">
              Scan USB Barcode or Enter Code
            </label>
            <div className="relative">
              <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value)}
                placeholder="ATITC-261222-ST102-A1"
                className="w-full pl-9 pr-3 py-2.5 text-sm font-mono uppercase rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={processing || !inputCode.trim()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer disabled:opacity-60"
              >
                {processing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Keyboard className="w-4 h-4" />}
                Verify & Serve
              </button>
              <button
                type="button"
                onClick={() => void toggleCamera()}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium border cursor-pointer whitespace-nowrap ${
                  cameraActive
                    ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                    : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                }`}
              >
                {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
                {cameraActive ? 'Stop Cam' : 'Camera'}
              </button>
            </div>
          </form>

          <div
            id="atitc-camera-scanner"
            className={`rounded-lg overflow-hidden border border-slate-200 bg-slate-900 ${
              cameraActive ? 'min-h-[210px]' : 'hidden'
            }`}
          />
          {cameraError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
              {cameraError}
            </p>
          )}

          {activeTokensToday.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <p className="text-xs font-medium text-slate-500 mb-2">Quick-test active passes today</p>
              <div className="flex flex-wrap gap-1.5">
                {activeTokensToday.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => void verifyBarcode(t.barcodeValue, 'manual')}
                    className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-xs font-mono text-slate-700 transition-colors cursor-pointer"
                  >
                    {t.regNumber}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live Scan Verification Outcome Display */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-center min-h-[340px]">
          {!outcome ? (
            <div className="text-center max-w-sm mx-auto">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-4">
                <ScanBarcode className="w-8 h-8" />
              </div>
              <h3 className="font-display font-semibold text-slate-900 text-lg">Ready to scan</h3>
              <p className="text-sm text-slate-500 mt-1">
                Point a USB barcode reader or tap Camera to verify a student or staff daily meal pass in real time.
              </p>
            </div>
          ) : (
            <div
              className={`rounded-xl border p-6 ${
                outcome.status === 'served'
                  ? 'bg-emerald-50 border-emerald-200'
                  : 'bg-red-50 border-red-200'
              }`}
            >
              <div className="flex items-center gap-3 mb-5">
                {outcome.status === 'served' ? (
                  <CheckCircle2 className="w-9 h-9 text-emerald-600 shrink-0" />
                ) : (
                  <XCircle className="w-9 h-9 text-red-600 shrink-0" />
                )}
                <div>
                  <h2
                    className={`font-display text-2xl font-bold tracking-tight ${
                      outcome.status === 'served' ? 'text-emerald-800' : 'text-red-800'
                    }`}
                  >
                    {outcome.title}
                  </h2>
                  {outcome.reason && (
                    <p className="text-sm font-medium text-red-700 mt-0.5">{outcome.reason}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-4 bg-white rounded-lg border border-slate-200 p-4">
                {outcome.photoUrl && (
                  <img
                    src={outcome.photoUrl}
                    alt={outcome.personName}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-full object-cover border border-slate-200 shrink-0"
                  />
                )}
                <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs flex-1">
                  <div>
                    <p className="text-slate-500">Member Name</p>
                    <p className="font-semibold text-slate-900 text-sm">{outcome.personName}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">ID / Barcode</p>
                    <p className="font-mono font-semibold text-slate-900 tabular-nums">{outcome.regNumber}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Meal Category</p>
                    <p className="font-semibold text-slate-900">{outcome.mealName}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Date & Time</p>
                    <p className="font-mono text-slate-800 tabular-nums">
                      {outcome.dateKey} · {outcome.timeLabel}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Category</p>
                    <p className="capitalize text-slate-800">{outcome.category}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Operator</p>
                    <p className="text-slate-800">{outcome.operatorName}</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Daily Counter Transaction History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="font-display font-semibold text-slate-900 text-base">
            Today's Counter Activity ({todayKey})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Time</th>
                <th className="py-3 px-4">Member</th>
                <th className="py-3 px-4">Barcode</th>
                <th className="py-3 px-4">Meal</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4 text-right">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {todayHistory.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No scans recorded at this counter today.
                  </td>
                </tr>
              ) : (
                todayHistory.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-600">{tx.timeLabel}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{tx.personName}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{tx.barcodeValue}</td>
                    <td className="py-2.5 px-4 text-slate-700">{tx.mealName}</td>
                    <td className="py-2.5 px-4 uppercase text-xs text-slate-500">{tx.scanMethod.replace('_', ' ')}</td>
                    <td className="py-2.5 px-4 text-right">
                      <span className={`text-xs font-semibold ${tx.status === 'served' ? 'text-emerald-700' : 'text-red-700'}`}>
                        {tx.status === 'served' ? 'Served' : `Rejected · ${tx.rejectionReason || 'Invalid'}`}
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
