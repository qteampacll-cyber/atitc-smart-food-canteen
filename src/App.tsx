import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import {
  Bell,
  Clock,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  RefreshCw,
  ScanBarcode,
  Settings,
  Users,
  X,
  CheckCircle2,
  AlertCircle,
  Info,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase.ts';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { LoginScreen } from './components/LoginScreen.tsx';
import { MealsAndOperators } from './components/MealsAndOperators.tsx';
import { PeopleManager } from './components/PeopleManager.tsx';
import { ReportsAndLogs } from './components/ReportsAndLogs.tsx';
import { ScannerPanel } from './components/ScannerPanel.tsx';
import { SettingsPanel } from './components/SettingsPanel.tsx';
import { StudentPortal } from './components/StudentPortal.tsx';
import {
  DEFAULT_SETTINGS,
  ensureUserAccount,
  markNotificationRead,
  seedInitialCampusData,
} from './lib/dataService.ts';
import {
  ASSETS,
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_SETTINGS_ID,
  type AuditLog,
  type BarcodeToken,
  type CollegeSettings,
  type Department,
  type MealSchedule,
  type MealTransaction,
  type NotificationItem,
  type OperatorRecord,
  type PersonRecord,
  type UserAccount,
  type UserRole,
} from './types/canteen.ts';

type TabId = 'dashboard' | 'people' | 'meals' | 'scanner' | 'portal' | 'reports' | 'settings';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeRoleView, setActiveRoleView] = useState<UserRole>('super_admin');
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const [settings, setSettings] = useState<CollegeSettings>(DEFAULT_SETTINGS);
  const [people, setPeople] = useState<PersonRecord[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [meals, setMeals] = useState<MealSchedule[]>([]);
  const [operators, setOperators] = useState<OperatorRecord[]>([]);
  const [tokens, setTokens] = useState<BarcodeToken[]>([]);
  const [transactions, setTransactions] = useState<MealTransaction[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);

  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' | 'info' } | null>(null);

  const showToast = useCallback((msg: string, tone: 'success' | 'error' | 'info' = 'info') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  }, []);

  const loadData = useCallback(async (userAcct: UserAccount) => {
    setLoadingData(true);
    const isAdmin = userAcct.role === 'super_admin';
    const isOp = userAcct.role === 'operator';
    try {
      const settingsSnap = await getDoc(doc(db, 'settings', DEFAULT_SETTINGS_ID));
      if (settingsSnap.exists()) {
        setSettings({ ...DEFAULT_SETTINGS, ...(settingsSnap.data() as CollegeSettings) });
      }

      const [deptSnap, mealSnap] = await Promise.all([
        getDocs(query(collection(db, 'departments'), limit(50))),
        getDocs(query(collection(db, 'meals'), limit(20))),
      ]);
      setDepartments(deptSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Department, 'id'>) })));
      setMeals(mealSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MealSchedule, 'id'>) })));

      if (isAdmin || isOp) {
        const [pSnap, tSnap, txSnap] = await Promise.all([
          getDocs(query(collection(db, 'people'), limit(300))),
          getDocs(query(collection(db, 'tokens'), limit(300))),
          getDocs(query(collection(db, 'transactions'), limit(400))),
        ]);
        setPeople(pSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PersonRecord, 'id'>) })));
        setTokens(tSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BarcodeToken, 'id'>) })));
        const txList = txSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MealTransaction, 'id'>) }));
        txList.sort((a, b) => (b.dateKey + b.timeLabel).localeCompare(a.dateKey + a.timeLabel));
        setTransactions(txList);
      } else {
        const [pSnap, tSnap] = await Promise.all([
          getDocs(query(collection(db, 'people'), where('ownerUid', '==', userAcct.uid), limit(10))),
          getDocs(query(collection(db, 'tokens'), where('ownerUid', '==', userAcct.uid), limit(60))),
        ]);
        setPeople(pSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PersonRecord, 'id'>) })));
        setTokens(tSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BarcodeToken, 'id'>) })));
        if (userAcct.personId) {
          const txSnap = await getDocs(
            query(collection(db, 'transactions'), where('personId', '==', userAcct.personId), limit(60)),
          );
          setTransactions(txSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MealTransaction, 'id'>) })));
        }
      }

      if (isAdmin) {
        const [opSnap, logSnap, notifSnap] = await Promise.all([
          getDocs(query(collection(db, 'operators'), limit(50))),
          getDocs(query(collection(db, 'logs'), limit(100))),
          getDocs(query(collection(db, 'notifications'), limit(50))),
        ]);
        setOperators(opSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OperatorRecord, 'id'>) })));
        setLogs(logSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) })).reverse());
        setNotifications(notifSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) })).reverse());
      } else {
        const notifSnap = await getDocs(
          query(collection(db, 'notifications'), where('targetRole', '==', 'all'), limit(30)),
        );
        setNotifications(notifSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) })).reverse());
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'app_load');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (user) {
        try {
          const isBootstrappedAdmin =
            Boolean(user.emailVerified) &&
            (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
          const acct = await ensureUserAccount({
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || user.email?.split('@')[0] || 'User',
            photoUrl: user.photoURL || '',
            isBootstrappedAdmin,
          });
          setAccount(acct);
          setActiveRoleView(acct.role);
          setActiveTab(
            acct.role === 'super_admin'
              ? 'dashboard'
              : acct.role === 'operator'
                ? 'scanner'
                : 'portal',
          );
          await loadData(acct);
        } catch (err) {
          console.error('Failed to initialize account:', err);
          setAuthError('Could not load your account profile. Please retry.');
        }
      } else {
        setAccount(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadData]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in cancelled or failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setAccount(null);
    setPeople([]);
    setTokens([]);
    setTransactions([]);
  };

  const handleSeedCampus = async () => {
    if (!account) return;
    setSeeding(true);
    try {
      await seedInitialCampusData(account);
      await loadData(account);
      showToast('Campus data initialized successfully.', 'success');
    } catch {
      showToast('Could not initialize campus data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleRoleSwitch = (nextRole: UserRole) => {
    setActiveRoleView(nextRole);
    if (nextRole === 'super_admin') setActiveTab('dashboard');
    else if (nextRole === 'operator') setActiveTab('scanner');
    else setActiveTab('portal');
    setMobileNavOpen(false);
  };

  const navItems = useMemo(() => {
    if (activeRoleView === 'super_admin') {
      return [
        { id: 'dashboard' as TabId, label: 'Overview', icon: LayoutDashboard },
        { id: 'people' as TabId, label: 'Students & Staff', icon: Users },
        { id: 'meals' as TabId, label: 'Meals & Operators', icon: Clock },
        { id: 'scanner' as TabId, label: 'Smart Scanner', icon: ScanBarcode },
        { id: 'reports' as TabId, label: 'Reports & Logs', icon: FileSpreadsheet },
        { id: 'settings' as TabId, label: 'Settings', icon: Settings },
      ];
    }
    if (activeRoleView === 'operator') {
      return [
        { id: 'scanner' as TabId, label: 'Barcode Scanner', icon: ScanBarcode },
        { id: 'people' as TabId, label: 'Member Lookup', icon: Users },
      ];
    }
    return [{ id: 'portal' as TabId, label: 'My Meal Pass', icon: QrCode }];
  }, [activeRoleView]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const pageTitle: Record<TabId, string> = {
    dashboard: 'Admin Dashboard',
    people: 'Students & Staff Management',
    meals: 'Meals, Operators & Departments',
    scanner: 'Smart Canteen Scanner',
    portal: activeRoleView === 'staff' ? 'Staff Meal Pass Portal' : 'Student Meal Pass Portal',
    reports: 'Reports, Exports & Activity Logs',
    settings: 'Campus Settings & Backup',
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 shadow-sm p-2 mb-4 animate-pulse">
          <img
            src={ASSETS.collegeCrest}
            alt="ATITC Crest"
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain"
          />
        </div>
        <p className="font-display font-semibold text-slate-900">ATITC Smart Food Canteen</p>
        <p className="text-xs text-slate-500 mt-1">Loading secure portal...</p>
      </div>
    );
  }

  if (!fbUser || !account) {
    return <LoginScreen onSignIn={handleGoogleSignIn} loading={authBusy} error={authError} />;
  }

  const refreshAll = async () => {
    await loadData(account);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Sidebar Overlay (Mobile) */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Responsive Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[256px] bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 no-print ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={ASSETS.collegeCrest}
              alt="ATITC Crest"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-contain shrink-0"
            />
            <span className="font-display font-bold text-slate-900 text-base truncate whitespace-nowrap">
              ATITC Canteen
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Admin Role Workspace Preview Switcher */}
        {account.role === 'super_admin' && (
          <div className="p-3 border-t border-slate-200">
            <p className="text-xs font-medium text-slate-500 px-2 mb-2">Role Workspace</p>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  { id: 'super_admin', label: 'Admin' },
                  { id: 'operator', label: 'Operator' },
                  { id: 'student', label: 'Student' },
                  { id: 'staff', label: 'Staff' },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleRoleSwitch(r.id)}
                  className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    activeRoleView === r.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* User Profile Footer */}
        <div className="p-3 border-t border-slate-200 flex items-center gap-3 shrink-0">
          <img
            src={account.photoUrl || ASSETS.avatarOperator}
            alt={account.displayName}
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 truncate">{account.displayName}</p>
            <p className="text-xs text-slate-500 capitalize truncate">{account.role.replace('_', ' ')}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            title="Sign Out"
            className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-slate-900 text-base sm:text-lg truncate">
                {pageTitle[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={loadingData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="font-display font-semibold text-sm text-slate-900">Notifications</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-700 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-400 text-center">No notifications right now.</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className={`p-3.5 text-xs ${n.read ? 'bg-white' : 'bg-blue-50/40'}`}>
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-slate-900">{n.title}</p>
                            {!n.read && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await markNotificationRead(n.id);
                                  await refreshAll();
                                }}
                                className="text-blue-600 hover:underline whitespace-nowrap cursor-pointer"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                          <p className="text-slate-600 mt-1">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <AdminDashboard
              people={people}
              tokens={tokens}
              transactions={transactions}
              meals={meals}
              canSeed={account.role === 'super_admin'}
              seeding={seeding}
              onSeedCampus={handleSeedCampus}
              onNavigate={(tab) => setActiveTab(tab as TabId)}
            />
          )}

          {activeTab === 'people' && (
            <PeopleManager
              people={people}
              departments={departments}
              settings={settings}
              actor={account}
              onRefresh={refreshAll}
              onToast={showToast}
            />
          )}

          {activeTab === 'meals' && (
            <MealsAndOperators
              meals={meals}
              operators={operators}
              departments={departments}
              onRefresh={refreshAll}
              onToast={showToast}
            />
          )}

          {activeTab === 'scanner' && (
            <ScannerPanel
              people={people}
              meals={meals}
              tokens={tokens}
              transactions={transactions}
              settings={settings}
              actor={account}
              onRefresh={refreshAll}
            />
          )}

          {activeTab === 'portal' && (
            <StudentPortal
              roleMode={activeRoleView === 'staff' ? 'staff' : 'student'}
              actor={account}
              people={people}
              meals={meals}
              tokens={tokens}
              transactions={transactions}
              settings={settings}
              onRefresh={refreshAll}
              onToast={showToast}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsAndLogs
              transactions={transactions}
              tokens={tokens}
              logs={logs}
              settings={settings}
              onRefresh={refreshAll}
              onToast={showToast}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPanel
              settings={settings}
              actor={account}
              backupData={{ people, departments, meals, tokens, transactions }}
              onRefresh={refreshAll}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-sm font-medium no-print ${
            toast.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : toast.tone === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-white border-slate-200 text-slate-800'
          }`}
        >
          {toast.tone === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
          {toast.tone === 'error' && <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />}
          {toast.tone === 'info' && <Info className="w-4 h-4 text-blue-600 shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
