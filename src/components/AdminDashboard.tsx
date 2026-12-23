import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Users,
  UserCheck,
  Briefcase,
  QrCode,
  Utensils,
  ShieldAlert,
  Clock,
  Sparkles,
  ArrowUpRight,
} from 'lucide-react';
import {
  getTodayDateKey,
  type BarcodeToken,
  type MealSchedule,
  type MealTransaction,
  type PersonRecord,
} from '../types/canteen.ts';

interface AdminDashboardProps {
  people: PersonRecord[];
  tokens: BarcodeToken[];
  transactions: MealTransaction[];
  meals: MealSchedule[];
  canSeed: boolean;
  seeding: boolean;
  onSeedCampus: () => Promise<void>;
  onNavigate: (tab: string) => void;
}

const CHART_COLORS = ['#2563eb', '#6d28d9', '#0d9488', '#d97706'];

export function AdminDashboard({
  people,
  tokens,
  transactions,
  meals,
  canSeed,
  seeding,
  onSeedCampus,
  onNavigate,
}: AdminDashboardProps) {
  const todayKey = getTodayDateKey();

  const stats = useMemo(() => {
    const students = people.filter((p) => p.category === 'student');
    const activeStudents = students.filter((p) => p.accountStatus === 'active');
    const staff = people.filter((p) => p.category === 'staff');
    const activeStaff = staff.filter((p) => p.accountStatus === 'active');
    const todayTokens = tokens.filter((t) => t.dateKey === todayKey);
    const todayTx = transactions.filter((t) => t.dateKey === todayKey);
    const servedToday = todayTx.filter((t) => t.status === 'served');
    const rejectedToday = todayTx.filter((t) => t.status === 'rejected');
    const servedTokenIds = new Set(servedToday.map((t) => t.personId));
    const pendingServices = todayTokens.filter((t) => !servedTokenIds.has(t.personId)).length;

    return {
      totalStudents: students.length,
      activeStudents: activeStudents.length,
      totalStaff: staff.length,
      activeStaff: activeStaff.length,
      barcodesToday: todayTokens.length,
      mealsServedToday: servedToday.length,
      rejectedScans: rejectedToday.length,
      pendingServices,
    };
  }, [people, tokens, transactions, todayKey]);

  const todayMealDistribution = useMemo(() => {
    const categories = ['Breakfast', 'Lunch', 'Evening Snacks', 'Dinner'];
    return categories.map((name) => ({
      name,
      count: transactions.filter((t) => t.dateKey === todayKey && t.status === 'served' && t.mealName === name).length,
    }));
  }, [transactions, todayKey]);

  const last7DaysData = useMemo(() => {
    const days: { date: string; label: string; served: number; rejected: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric' });
      const dayTx = transactions.filter((t) => t.dateKey === key);
      days.push({
        date: key,
        label,
        served: dayTx.filter((t) => t.status === 'served').length,
        rejected: dayTx.filter((t) => t.status === 'rejected').length,
      });
    }
    return days;
  }, [transactions]);

  const studentVsStaffData = useMemo(() => {
    const served = transactions.filter((t) => t.status === 'served');
    return [
      { name: 'Students', value: served.filter((t) => t.category === 'student').length },
      { name: 'Staff', value: served.filter((t) => t.category === 'staff').length },
    ];
  }, [transactions]);

  const mealCategoryComparison = useMemo(() => {
    return ['Breakfast', 'Lunch', 'Evening Snacks', 'Dinner'].map((mealName) => {
      const matches = transactions.filter((t) => t.status === 'served' && t.mealName === mealName);
      return {
        meal: mealName.replace('Evening ', ''),
        students: matches.filter((t) => t.category === 'student').length,
        staff: matches.filter((t) => t.category === 'staff').length,
      };
    });
  }, [transactions]);

  const monthlyTrendData = useMemo(() => {
    const buckets: Record<string, { month: string; served: number; barcodes: number }> = {};
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      buckets[key] = {
        month: d.toLocaleDateString('en-US', { month: 'short' }),
        served: 0,
        barcodes: 0,
      };
    }
    for (const tx of transactions) {
      const key = tx.dateKey.slice(0, 7);
      if (buckets[key] && tx.status === 'served') buckets[key].served += 1;
    }
    for (const tok of tokens) {
      const key = tok.dateKey.slice(0, 7);
      if (buckets[key]) buckets[key].barcodes += 1;
    }
    return Object.values(buckets);
  }, [transactions, tokens]);

  const kpis = [
    { label: 'Total Students', value: stats.totalStudents, icon: Users, accent: 'text-blue-600 bg-blue-50' },
    { label: 'Active Students', value: stats.activeStudents, icon: UserCheck, accent: 'text-teal-600 bg-teal-50' },
    { label: 'Total Staff', value: stats.totalStaff, icon: Briefcase, accent: 'text-violet-600 bg-violet-50' },
    { label: 'Active Staff', value: stats.activeStaff, icon: UserCheck, accent: 'text-indigo-600 bg-indigo-50' },
    { label: 'Barcodes Today', value: stats.barcodesToday, icon: QrCode, accent: 'text-blue-600 bg-blue-50' },
    { label: 'Meals Served Today', value: stats.mealsServedToday, icon: Utensils, accent: 'text-emerald-600 bg-emerald-50' },
    { label: 'Rejected Scans', value: stats.rejectedScans, icon: ShieldAlert, accent: 'text-red-600 bg-red-50' },
    { label: 'Pending Services', value: stats.pendingServices, icon: Clock, accent: 'text-amber-600 bg-amber-50' },
  ];

  const recentTx = transactions.slice(0, 10);

  return (
    <div className="space-y-6">
      {canSeed && people.length === 0 && meals.length === 0 && (
        <div className="rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 via-white to-teal-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display font-semibold text-slate-900 text-base">
              Initialize ATITC Campus Database
            </h3>
            <p className="text-sm text-slate-600 mt-1">
              Populate departments, meal timings (Breakfast, Lunch, Evening Snacks, Dinner), default GPS geofence (100m), sample roster, and an active barcode for instant testing.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onSeedCampus()}
            disabled={seeding}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            {seeding ? 'Initializing...' : 'Initialize Campus Data'}
          </button>
        </div>
      )}

      {/* 8-card KPI Summary Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="bg-white border border-slate-200 rounded-xl p-4 flex items-start justify-between gap-3 transition-shadow hover:shadow-sm"
            >
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 truncate">{item.label}</p>
                <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1.5">
                  {item.value.toLocaleString()}
                </p>
              </div>
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${item.accent}`}>
                <Icon className="w-4.5 h-4.5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="font-display font-semibold text-slate-900 text-base">
                Last 7 Days Meal Statistics
              </h3>
              <p className="text-xs text-slate-500">Served meals vs rejected scan attempts</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Full reports
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={last7DaysData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="served" name="Meals Served" fill="#2563eb" radius={[6, 6, 0, 0]} />
                <Bar dataKey="rejected" name="Rejected Scans" fill="#dc2626" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="font-display font-semibold text-slate-900 text-base mb-1">
            Today's Meal Distribution
          </h3>
          <p className="text-xs text-slate-500 mb-4">By meal category ({todayKey})</p>
          <div className="h-[260px]">
            {todayMealDistribution.every((d) => d.count === 0) ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <Utensils className="w-8 h-8 text-slate-300 mb-2" />
                <p className="text-sm font-medium text-slate-600">No meals served yet today</p>
                <p className="text-xs text-slate-400 mt-1">Scan a daily barcode to see live distribution.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={todayMealDistribution}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={86}
                    paddingAngle={3}
                  >
                    {todayMealDistribution.map((entry, idx) => (
                      <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="font-display font-semibold text-slate-900 text-base mb-1">
            Student vs Staff Consumption
          </h3>
          <p className="text-xs text-slate-500 mb-4">All recorded served meals</p>
          <div className="h-[220px]">
            {studentVsStaffData.every((d) => d.value === 0) ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Waiting for meal scans
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={studentVsStaffData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={76}
                    paddingAngle={3}
                  >
                    <Cell fill="#2563eb" />
                    <Cell fill="#0d9488" />
                  </Pie>
                  <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="font-display font-semibold text-slate-900 text-base mb-1">
            Meal Category Breakdown
          </h3>
          <p className="text-xs text-slate-500 mb-4">Breakfast, Lunch, Snacks & Dinner</p>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={mealCategoryComparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="meal" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }} />
                <Bar dataKey="students" name="Students" fill="#6d28d9" radius={[4, 4, 0, 0]} />
                <Bar dataKey="staff" name="Staff" fill="#0d9488" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="font-display font-semibold text-slate-900 text-base mb-1">
            Monthly Consumption Trends
          </h3>
          <p className="text-xs text-slate-500 mb-4">Barcodes issued vs meals served</p>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyTrendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#e2e8f0', fontSize: 12 }} />
                <Line type="monotone" dataKey="barcodes" name="Barcodes" stroke="#6d28d9" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="served" name="Served" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Transactions Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display font-semibold text-slate-900 text-base">Recent Transactions</h3>
            <p className="text-xs text-slate-500">Latest counter scan confirmations and rejections</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('scanner')}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Scanner
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">User Name</th>
                <th className="py-3 px-4">ID Number</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Meal Type</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Time</th>
                <th className="py-3 px-4">Operator</th>
                <th className="py-3 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentTx.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-400">
                    No meal transactions recorded yet. Scan a barcode in the Smart Scanner tab to populate live data.
                  </td>
                </tr>
              ) : (
                recentTx.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">{tx.personName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {tx.regNumber || tx.barcodeValue}
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-600 whitespace-nowrap">{tx.category}</td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{tx.mealName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">{tx.dateKey}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">{tx.timeLabel}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{tx.operatorName}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          tx.status === 'served' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {tx.status === 'served' ? 'Served' : `Rejected${tx.rejectionReason ? ` · ${tx.rejectionReason}` : ''}`}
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
