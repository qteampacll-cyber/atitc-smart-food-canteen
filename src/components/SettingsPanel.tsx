import { useState } from 'react';
import { Download, MapPin, Save } from 'lucide-react';
import { saveSettings } from '../lib/dataService.ts';
import type {
  BarcodeToken,
  CollegeSettings,
  Department,
  MealSchedule,
  MealTransaction,
  PersonRecord,
  UserAccount,
} from '../types/canteen.ts';

interface SettingsPanelProps {
  settings: CollegeSettings;
  actor: UserAccount;
  backupData: {
    people: PersonRecord[];
    departments: Department[];
    meals: MealSchedule[];
    tokens: BarcodeToken[];
    transactions: MealTransaction[];
  };
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SettingsPanel({
  settings,
  actor,
  backupData,
  onRefresh,
  onToast,
}: SettingsPanelProps) {
  const [form, setForm] = useState<CollegeSettings>(settings);
  const [saving, setSaving] = useState(false);

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      onToast('Geolocation not supported in this browser.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          canteenLat: Number(pos.coords.latitude.toFixed(6)),
          canteenLng: Number(pos.coords.longitude.toFixed(6)),
        }));
        onToast('Captured current coordinates as canteen location.', 'success');
      },
      () => onToast('Location permission denied.', 'error'),
      { enableHighAccuracy: true },
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSettings(form, actor);
      await onRefresh();
      onToast('Campus configuration saved.', 'success');
    } catch {
      onToast('Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings: form,
      ...backupData,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ATITC_Canteen_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('JSON database backup downloaded.', 'success');
  };

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6 max-w-4xl">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="font-display font-semibold text-slate-900 text-base">
          College Branding & Address
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">College Name</label>
            <input
              required
              value={form.collegeName}
              onChange={(e) => setForm({ ...form, collegeName: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Portal Tagline</label>
            <input
              value={form.collegeTagline}
              onChange={(e) => setForm({ ...form, collegeTagline: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">College Address</label>
            <input
              value={form.collegeAddress}
              onChange={(e) => setForm({ ...form, collegeAddress: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-semibold text-slate-900 text-base">
              GPS Geofence Configuration
            </h3>
            <p className="text-xs text-slate-500">
              Restrict daily barcode generation to users physically within the allowed radius.
            </p>
          </div>
          <button
            type="button"
            onClick={handleUseCurrentGps}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 text-teal-600" />
            Use My Location
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Latitude</label>
            <input
              type="number"
              step="0.000001"
              value={form.canteenLat}
              onChange={(e) => setForm({ ...form, canteenLat: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Longitude</label>
            <input
              type="number"
              step="0.000001"
              value={form.canteenLng}
              onChange={(e) => setForm({ ...form, canteenLng: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Allowed Radius (meters)</label>
            <input
              type="number"
              min={10}
              max={50000}
              value={form.allowedRadiusMeters}
              onChange={(e) => setForm({ ...form, allowedRadiusMeters: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="font-display font-semibold text-slate-900 text-base">
          Barcode, Verification & Scanner Policies
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Barcode Prefix</label>
            <input
              value={form.barcodePrefix}
              maxLength={12}
              onChange={(e) => setForm({ ...form, barcodePrefix: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Daily Expiry Hour (0–23)</label>
            <input
              type="number"
              min={0}
              max={23}
              value={form.barcodeExpiryHour}
              onChange={(e) => setForm({ ...form, barcodeExpiryHour: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200"
            />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-5 pt-2 text-sm text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.requireFaceForBarcode}
              onChange={(e) => setForm({ ...form, requireFaceForBarcode: e.target.checked })}
            />
            Require Face Verification / PIN for barcode
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.requireGpsForBarcode}
              onChange={(e) => setForm({ ...form, requireGpsForBarcode: e.target.checked })}
            />
            Require GPS geofence check for barcode
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.soundAlertsEnabled}
              onChange={(e) => setForm({ ...form, soundAlertsEnabled: e.target.checked })}
            />
            Scanner audio alerts enabled
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleDownloadBackup}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Download JSON Backup
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Configuration'}
        </button>
      </div>
    </form>
  );
}
