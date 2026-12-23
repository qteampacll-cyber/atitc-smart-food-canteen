import { ShieldCheck, ScanBarcode, MapPin, Camera, ArrowRight, Loader2 } from 'lucide-react';
import { ASSETS } from '../types/canteen.ts';

interface LoginScreenProps {
  onSignIn: () => Promise<void>;
  loading: boolean;
  error: string | null;
}

export function LoginScreen({ onSignIn, loading, error }: LoginScreenProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left: Crisp Campus Architectural Showcase */}
      <div className="relative lg:w-1/2 min-h-[300px] lg:min-h-screen overflow-hidden bg-slate-900 flex flex-col justify-between p-8 lg:p-12">
        <img
          src={ASSETS.campusCanteen}
          alt="ATITC Campus Smart Food Canteen Pavilion"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/45 to-slate-900/25" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-white p-1.5 shadow-sm overflow-hidden shrink-0">
            <img
              src={ASSETS.collegeCrest}
              alt="ATITC College Crest"
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
          <span className="font-display font-bold text-lg text-white tracking-tight">
            ATITC Smart Canteen
          </span>
        </div>

        <div className="relative z-10 max-w-lg mt-12 lg:mt-0">
          <p className="text-xs font-medium tracking-wide text-teal-200 mb-3">
            Campus Dining & Verification Portal
          </p>
          <h1 className="font-display text-3xl lg:text-4xl font-bold text-white leading-tight [text-wrap:balance] mb-4">
            Verified meals, faster queues, complete accountability.
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed mb-8">
            Unified dining operations for ATITC students, faculty, counter operators, and administrators with AI face verification, GPS campus check-in, and unique daily barcodes.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm text-white/95">
            <div className="flex items-start gap-3">
              <Camera className="w-4 h-4 text-teal-300 mt-0.5 shrink-0" />
              <span>Live AI face check with accessibility PIN fallback</span>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-blue-300 mt-0.5 shrink-0" />
              <span>Server-validated 100m campus GPS geofencing</span>
            </div>
            <div className="flex items-start gap-3">
              <ScanBarcode className="w-4 h-4 text-indigo-300 mt-0.5 shrink-0" />
              <span>USB HID and mobile camera barcode scanning</span>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-teal-300 mt-0.5 shrink-0" />
              <span>Duplicate-proof daily tokens and meal audits</span>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-300 mt-8">
          ATITC Institute of Technology · Smart Food Canteen Management System
        </p>
      </div>

      {/* Right: Clean Corporate Sign-In Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16 bg-white">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <p className="text-xs font-medium text-blue-600 mb-2">Secure Portal Sign In</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mb-2">
              Access your canteen account
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Sign in with your institutional Google account to enter your role workspace — Super Admin, Canteen Operator, Staff, or Student.
            </p>
          </div>

          {error && (
            <div className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={() => void onSignIn()}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 px-5 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-medium text-sm transition-colors shadow-sm cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Signing in...
              </>
            ) : (
              <>
                Continue with Google
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <div className="mt-8 pt-6 border-t border-slate-200">
            <p className="text-xs font-medium text-slate-500 mb-3">Available Portal Roles</p>
            <div className="grid grid-cols-2 gap-3 text-xs text-slate-700">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                <p className="font-semibold text-slate-900 mb-0.5">Super Admin</p>
                <p className="text-slate-500">Analytics, rosters, schedules & settings</p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                <p className="font-semibold text-slate-900 mb-0.5">Canteen Operator</p>
                <p className="text-slate-500">USB & camera barcode verification</p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                <p className="font-semibold text-slate-900 mb-0.5">Student</p>
                <p className="text-slate-500">Face check, GPS & daily meal pass</p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                <p className="font-semibold text-slate-900 mb-0.5">Staff Member</p>
                <p className="text-slate-500">Department profile & meal history</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
