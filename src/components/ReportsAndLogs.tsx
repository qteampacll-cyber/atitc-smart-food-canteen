import { useMemo, useState } from 'react';
import {
  FileDown,
  FileSpreadsheet,
  Printer,
  Database,
  Bell,
  History,
  Send,
} from 'lucide-react';
import { recordNotification } from '../lib/dataService.ts';
import { exportReportToPdf, exportRowsToCsv, exportRowsToExcel } from '../lib/exports.ts';
import {
  getTodayDateKey,
  type AuditLog,
  type BarcodeToken,
  type CollegeSettings,
  type MealTransaction,
  type UserRole,
} from '../types/canteen.ts';

interface ReportsAndLogsProps {
  transactions: MealTransaction[];
  tokens: BarcodeToken[];
  logs: AuditLog[];
  settings: CollegeSettings;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type ReportType =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'student'
  | 'staff'
  | 'operator'
  | 'rejected'
  | 'barcodes';

export function ReportsAndLogs({
  transactions,
  tokens,
  logs,
  settings,
  onRefresh,
  onToast,
}: ReportsAndLogsProps) {
  const [section, setSection] = useState<'reports' | 'logs' | 'notifications'>('reports');
  const [reportType, setReportType] = useState<ReportType>('daily');
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(getTodayDateKey());

  const [notifTitle, setNotifTitle] = useState('');
  const [notifMsg, setNotifMsg] = useState('');
  const [notifRole, setNotifRole] = useState<'all' | UserRole>('all');
  const [sendingNotif, setSendingNotif] = useState(false);

  const reportData = useMemo(() => {
    const inRange = (dateKey: string) => dateKey >= fromDate && dateKey <= toDate;

    if (reportType === 'barcodes') {
      const list = tokens.filter((t) => inRange(t.dateKey));
      return {
        title: 'Barcode Generation Report',
        headers: ['Date', 'Barcode', 'Reg Number', 'Name', 'Category', 'Department', 'Method', 'Reprints'],
        rows: list.map((t) => [
          t.dateKey,
          t.barcodeValue,
          t.regNumber,
          t.personName,
          t.category,
          t.departmentName,
          t.verificationMethod,
          t.reprintCount,
        ]),
      };
    }

    let list = transactions.filter((t) => inRange(t.dateKey));
    let title = 'Daily Meal Report';
    if (reportType === 'daily') {
      list = transactions.filter((t) => t.dateKey === toDate);
      title = `Daily Meal Report (${toDate})`;
    } else if (reportType === 'weekly') {
      title = 'Weekly Meal Consumption Report';
    } else if (reportType === 'monthly') {
      title = 'Monthly Meal Consumption Report';
    } else if (reportType === 'student') {
      list = list.filter((t) => t.category === 'student');
      title = 'Student Consumption Report';
    } else if (reportType === 'staff') {
      list = list.filter((t) => t.category === 'staff');
      title = 'Staff Consumption Report';
    } else if (reportType === 'rejected') {
      list = list.filter((t) => t.status === 'rejected');
      title = 'Rejected Barcode Report';
    } else if (reportType === 'operator') {
      title = 'Operator-wise Transaction Report';
      const byOp: Record<string, { served: number; rejected: number }> = {};
      list.forEach((t) => {
        if (!byOp[t.operatorName]) byOp[t.operatorName] = { served: 0, rejected: 0 };
        if (t.status === 'served') byOp[t.operatorName].served += 1;
        else byOp[t.operatorName].rejected += 1;
      });
      return {
        title,
        headers: ['Operator Name', 'Meals Served', 'Rejected Scans', 'Total Processed'],
        rows: Object.entries(byOp).map(([name, counts]) => [
          name,
          counts.served,
          counts.rejected,
          counts.served + counts.rejected,
        ]),
      };
    }

    return {
      title,
      headers: ['Date', 'Time', 'Member Name', 'ID / Barcode', 'Category', 'Meal', 'Operator', 'Status', 'Note'],
      rows: list.map((t) => [
        t.dateKey,
        t.timeLabel,
        t.personName,
        t.regNumber || t.barcodeValue,
        t.category,
        t.mealName,
        t.operatorName,
        t.status,
        t.rejectionReason || '',
      ]),
    };
  }, [reportType, transactions, tokens, fromDate, toDate]);

  const toObjectRows = () =>
    reportData.rows.map((r) => {
      const obj: Record<string, string | number> = {};
      reportData.headers.forEach((h, i) => {
        obj[h] = r[i];
      });
      return obj;
    });

  const handleExportPdf = async () => {
    await exportReportToPdf({
      title: reportData.title,
      subtitle: 'ATITC Smart Food Canteen Management System',
      dateRange: `${fromDate} to ${toDate}`,
      settings,
      headers: reportData.headers,
      rows: reportData.rows,
      summaryItems: [
        { label: 'Total Records', value: String(reportData.rows.length) },
        { label: 'Report Type', value: reportType.toUpperCase() },
        { label: 'Issued Date', value: getTodayDateKey() },
      ],
      fileName: `ATITC_${reportType}_report_${toDate}.pdf`,
    });
    onToast('PDF report downloaded with logo and signature block.', 'success');
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifMsg.trim()) return;
    setSendingNotif(true);
    try {
      await recordNotification({
        targetRole: notifRole,
        title: notifTitle,
        message: notifMsg,
        severity: 'info',
      });
      setNotifTitle('');
      setNotifMsg('');
      await onRefresh();
      onToast('Announcement sent.', 'success');
    } catch {
      onToast('Failed to send announcement.', 'error');
    } finally {
      setSendingNotif(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
          {(
            [
              { id: 'reports', label: 'Analytics Reports', icon: FileSpreadsheet },
              { id: 'logs', label: 'Activity Logs', icon: History },
              { id: 'notifications', label: 'Broadcast Alerts', icon: Bell },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  section === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <a
          href="/api/exports/mysql-schema"
          download="atitc_canteen_schema.sql"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap"
        >
          <Database className="w-3.5 h-3.5 text-violet-600" />
          Download MySQL Schema (.sql)
        </a>
      </div>

      {section === 'reports' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value as ReportType)}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50"
              >
                <option value="daily">Daily Meal Report</option>
                <option value="weekly">Weekly Meal Report</option>
                <option value="monthly">Monthly Meal Report</option>
                <option value="student">Student Consumption Report</option>
                <option value="staff">Staff Consumption Report</option>
                <option value="operator">Operator-wise Report</option>
                <option value="rejected">Rejected Barcode Report</option>
                <option value="barcodes">Barcode Generation Report</option>
              </select>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-3 py-2 text-xs font-mono rounded-lg border border-slate-200"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportPdf()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                Export PDF
              </button>
              <button
                type="button"
                onClick={() => exportRowsToExcel(toObjectRows(), `ATITC_${reportType}_${toDate}.xlsx`, 'Report')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                Excel
              </button>
              <button
                type="button"
                onClick={() => exportRowsToCsv(toObjectRows(), `ATITC_${reportType}_${toDate}.csv`)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
              >
                CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display font-semibold text-slate-900">{reportData.title}</h3>
              <span className="text-xs font-mono text-slate-500 tabular-nums">{reportData.rows.length} rows</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    {reportData.headers.map((h) => (
                      <th key={h} className="py-3 px-4 whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportData.rows.length === 0 ? (
                    <tr>
                      <td colSpan={reportData.headers.length} className="py-10 text-center text-slate-400">
                        No records match this report filter and date range.
                      </td>
                    </tr>
                  ) : (
                    reportData.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80">
                        {row.map((cell, ci) => (
                          <td key={ci} className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap tabular-nums">
                            {String(cell)}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {section === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-display font-semibold text-slate-900">Immutable System Activity Logs</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Target</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      No audit events logged yet.
                    </td>
                  </tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 px-4 font-mono text-xs font-medium text-blue-700">{l.action}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-800">{l.actorName}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-500 capitalize">{l.actorRole.replace('_', ' ')}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{l.targetId || '—'}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">{l.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'notifications' && (
        <form onSubmit={(e) => void handleSendNotification(e)} className="bg-white border border-slate-200 rounded-xl p-6 max-w-xl space-y-4">
          <h3 className="font-display font-semibold text-slate-900">Send Canteen Notification</h3>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Target Audience</label>
            <select
              value={notifRole}
              onChange={(e) => setNotifRole(e.target.value as 'all' | UserRole)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            >
              <option value="all">All Campus Users</option>
              <option value="student">Students Only</option>
              <option value="staff">Staff Only</option>
              <option value="operator">Operators Only</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
            <input
              required
              value={notifTitle}
              onChange={(e) => setNotifTitle(e.target.value)}
              placeholder="e.g. Extended Lunch Timing Today"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Message</label>
            <textarea
              required
              rows={3}
              value={notifMsg}
              onChange={(e) => setNotifMsg(e.target.value)}
              placeholder="Write a clear announcement for students and staff..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <button
            type="submit"
            disabled={sendingNotif}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            {sendingNotif ? 'Sending...' : 'Publish Notification'}
          </button>
        </form>
      )}
    </div>
  );
}
