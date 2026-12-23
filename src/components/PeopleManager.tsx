import { useMemo, useRef, useState } from 'react';
import {
  Search,
  UserPlus,
  Upload,
  Download,
  Edit2,
  Trash2,
  QrCode,
  Power,
  X,
  Printer,
  FileDown,
} from 'lucide-react';
import { BarcodeView } from './BarcodeView.tsx';
import { deletePerson, issueDailyToken, savePerson } from '../lib/dataService.ts';
import {
  exportBarcodePassPdf,
  exportRowsToCsv,
  exportRowsToExcel,
  parsePeopleExcelFile,
} from '../lib/exports.ts';
import {
  type BarcodeToken,
  type CollegeSettings,
  type Department,
  type PersonCategory,
  type PersonRecord,
  type UserAccount,
} from '../types/canteen.ts';

interface PeopleManagerProps {
  people: PersonRecord[];
  departments: Department[];
  settings: CollegeSettings;
  actor: UserAccount;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function PeopleManager({
  people,
  departments,
  settings,
  actor,
  onRefresh,
  onToast,
}: PeopleManagerProps) {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | PersonCategory>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PersonRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [reprintToken, setReprintToken] = useState<BarcodeToken | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState({
    regNumber: '',
    fullName: '',
    category: 'student' as PersonCategory,
    departmentName: departments[0]?.name || 'Computer Science',
    trade: '',
    mobile: '',
    email: '',
    accountStatus: 'active' as 'active' | 'inactive',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (deptFilter !== 'all' && p.departmentName !== deptFilter) return false;
      if (!q) return true;
      return (
        p.regNumber.toLowerCase().includes(q) ||
        p.fullName.toLowerCase().includes(q) ||
        p.departmentName.toLowerCase().includes(q)
      );
    });
  }, [people, search, deptFilter, categoryFilter]);

  const deptNames = useMemo(() => {
    const set = new Set<string>(departments.map((d) => d.name));
    people.forEach((p) => set.add(p.departmentName));
    return Array.from(set);
  }, [departments, people]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      regNumber: '',
      fullName: '',
      category: 'student',
      departmentName: deptNames[0] || 'Computer Science',
      trade: '',
      mobile: '',
      email: '',
      accountStatus: 'active',
    });
    setModalOpen(true);
  };

  const openEdit = (p: PersonRecord) => {
    setEditing(p);
    setForm({
      regNumber: p.regNumber,
      fullName: p.fullName,
      category: p.category,
      departmentName: p.departmentName,
      trade: p.trade || '',
      mobile: p.mobile || '',
      email: p.email || '',
      accountStatus: p.accountStatus,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.regNumber.trim() || !form.fullName.trim()) {
      onToast('Registration number and full name are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      await savePerson(
        {
          regNumber: form.regNumber,
          fullName: form.fullName,
          category: form.category,
          departmentName: form.departmentName,
          trade: form.trade,
          mobile: form.mobile,
          email: form.email,
          accountStatus: form.accountStatus,
          photoUrl: editing?.photoUrl,
        },
        actor,
        editing?.id,
      );
      await onRefresh();
      setModalOpen(false);
      onToast(editing ? 'Profile updated.' : 'New member registered.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save record.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (p: PersonRecord) => {
    try {
      await savePerson(
        {
          ...p,
          accountStatus: p.accountStatus === 'active' ? 'inactive' : 'active',
        },
        actor,
        p.id,
      );
      await onRefresh();
      onToast(`${p.fullName} marked ${p.accountStatus === 'active' ? 'inactive' : 'active'}.`, 'success');
    } catch {
      onToast('Failed to update account status.', 'error');
    }
  };

  const handleDelete = async (p: PersonRecord) => {
    try {
      await deletePerson(p.id, actor, `${p.fullName} (${p.regNumber})`);
      await onRefresh();
      onToast(`Removed ${p.fullName}.`, 'info');
    } catch {
      onToast('Failed to delete record.', 'error');
    }
  };

  const handleReprint = async (p: PersonRecord) => {
    try {
      const { token } = await issueDailyToken({
        person: p,
        settings,
        ownerUid: p.ownerUid || actor.uid,
        verificationMethod: 'admin_reprint',
        gpsVerified: true,
        actor,
      });
      setReprintToken(token);
      await onRefresh();
      onToast(`Daily barcode ready for ${p.fullName}.`, 'success');
    } catch {
      onToast('Failed to generate/reprint barcode.', 'error');
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parsePeopleExcelFile(file);
      if (rows.length === 0) {
        onToast('No valid rows found in Excel file. Use columns: Registration Number, Full Name, Category, Department.', 'error');
        return;
      }
      let imported = 0;
      for (const r of rows.slice(0, 100)) {
        if (!r.regNumber || !r.fullName) continue;
        await savePerson(
          {
            regNumber: r.regNumber,
            fullName: r.fullName,
            category: r.category || 'student',
            departmentName: r.departmentName || 'Computer Science',
            trade: r.trade,
            mobile: r.mobile,
            email: r.email,
            accountStatus: 'active',
          },
          actor,
        );
        imported += 1;
      }
      await onRefresh();
      onToast(`Imported ${imported} records from Excel.`, 'success');
    } catch {
      onToast('Could not parse Excel file. Please verify the format.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const exportRows = () =>
    filtered.map((p) => ({
      'Registration Number': p.regNumber,
      'Full Name': p.fullName,
      Category: p.category,
      Department: p.departmentName,
      Trade: p.trade || '',
      'Mobile Number': p.mobile || '',
      Email: p.email || '',
      'Face Registered': p.faceRegistered ? 'Yes' : 'No',
      'Account Status': p.accountStatus,
    }));

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by ID, name, or department..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            {(['all', 'student', 'staff'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat === 'all' ? 'All Roles' : cat}
              </button>
            ))}
          </div>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter by department"
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700"
          >
            <option value="all">All Departments</option>
            {deptNames.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => void handleImportExcel(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Excel
          </button>
          <button
            type="button"
            onClick={() => exportRowsToExcel(exportRows(), 'ATITC_Students_Staff.xlsx', 'People')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportRowsToCsv(exportRows(), 'ATITC_Students_Staff.csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Member
          </button>
        </div>
      </div>

      {/* Directory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Member</th>
                <th className="py-3 px-4">Reg Number</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Department / Trade</th>
                <th className="py-3 px-4">Mobile</th>
                <th className="py-3 px-4">Face Status</th>
                <th className="py-3 px-4">Account</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-400">
                    No matching student or staff records found. Click Add Member or Import Excel to get started.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <img
                          src={p.photoUrl || ''}
                          alt={p.fullName}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover bg-slate-100 border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">{p.fullName}</p>
                          {p.email && <p className="text-xs text-slate-500 truncate">{p.email}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {p.regNumber}
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-700 whitespace-nowrap">{p.category}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="text-slate-800">{p.departmentName}</span>
                      {p.trade && <span className="text-xs text-slate-500"> · {p.trade}</span>}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {p.mobile || '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`text-xs font-medium ${p.faceRegistered ? 'text-teal-700' : 'text-amber-700'}`}>
                        {p.faceRegistered ? 'Registered' : 'Pending'}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`text-xs font-semibold ${p.accountStatus === 'active' ? 'text-emerald-700' : 'text-red-700'}`}>
                        {p.accountStatus === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleReprint(p)}
                          title="Generate / Reprint Daily Barcode"
                          className="p-1.5 rounded-md text-blue-600 hover:bg-blue-50 cursor-pointer"
                        >
                          <QrCode className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleStatus(p)}
                          title={p.accountStatus === 'active' ? 'Deactivate Account' : 'Activate Account'}
                          className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Power className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          title="Edit Profile"
                          className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(p)}
                          title="Delete Record"
                          className="p-1.5 rounded-md text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-lg w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display font-semibold text-slate-900">
                {editing ? 'Edit Member Profile' : 'Register Student or Staff'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSave(e)} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Registration Number *</label>
                  <input
                    required
                    disabled={Boolean(editing)}
                    value={form.regNumber}
                    onChange={(e) => setForm({ ...form, regNumber: e.target.value })}
                    placeholder="ATITC-ST-105"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 font-mono disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category *</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as PersonCategory })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  >
                    <option value="student">Student</option>
                    <option value="staff">Staff</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="Full name as per college ID"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Department *</label>
                  <input
                    required
                    value={form.departmentName}
                    onChange={(e) => setForm({ ...form, departmentName: e.target.value })}
                    list="dept-options"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                  <datalist id="dept-options">
                    {deptNames.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Trade / Designation</label>
                  <input
                    value={form.trade}
                    onChange={(e) => setForm({ ...form, trade: e.target.value })}
                    placeholder="Software Eng / Professor"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number</label>
                  <input
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                    placeholder="9876543210"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Account Status</label>
                  <select
                    value={form.accountStatus}
                    onChange={(e) => setForm({ ...form, accountStatus: e.target.value as 'active' | 'inactive' })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="student@atitc.edu"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editing ? 'Update Profile' : 'Save Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Barcode Reprint Modal */}
      {reprintToken && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-lg w-full max-w-md p-6 text-center">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display font-semibold text-slate-900">Daily Barcode Pass</h3>
              <button
                type="button"
                onClick={() => setReprintToken(null)}
                className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="font-semibold text-slate-900 text-lg">{reprintToken.personName}</p>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              {reprintToken.regNumber} · {reprintToken.category} · {reprintToken.departmentName} · Reprints: {reprintToken.reprintCount}
            </p>
            <BarcodeView value={reprintToken.barcodeValue} height={78} width={2} />
            <p className="text-xs text-slate-500 mt-3">
              Valid on {reprintToken.dateKey} · Expires {new Date(reprintToken.expiresAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void exportBarcodePassPdf(reprintToken, settings)}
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
          </div>
        </div>
      )}
    </div>
  );
}
