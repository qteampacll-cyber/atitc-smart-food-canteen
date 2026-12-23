import { useState } from 'react';
import { Clock, Plus, Save, ShieldCheck, Building2 } from 'lucide-react';
import { saveDepartment, saveMealSchedule, saveOperator } from '../lib/dataService.ts';
import type { Department, MealSchedule, OperatorRecord } from '../types/canteen.ts';

interface MealsAndOperatorsProps {
  meals: MealSchedule[];
  operators: OperatorRecord[];
  departments: Department[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function MealsAndOperators({
  meals,
  operators,
  departments,
  onRefresh,
  onToast,
}: MealsAndOperatorsProps) {
  const [subTab, setSubTab] = useState<'meals' | 'operators' | 'departments'>('meals');
  const [savingMealId, setSavingMealId] = useState<string | null>(null);
  const [draftMeals, setDraftMeals] = useState<Record<string, MealSchedule>>({});

  const [newOp, setNewOp] = useState({
    operatorCode: '',
    fullName: '',
    counterName: '',
    email: '',
    mobile: '',
  });
  const [newDept, setNewDept] = useState({
    name: '',
    code: '',
    hodName: '',
    trades: '',
  });

  const getMeal = (m: MealSchedule) => draftMeals[m.id] ?? m;
  const updateDraft = (m: MealSchedule, patch: Partial<MealSchedule>) => {
    setDraftMeals((prev) => ({
      ...prev,
      [m.id]: { ...getMeal(m), ...patch },
    }));
  };

  const handleSaveMeal = async (m: MealSchedule) => {
    setSavingMealId(m.id);
    try {
      await saveMealSchedule(getMeal(m));
      await onRefresh();
      onToast(`Saved ${m.name} schedule.`, 'success');
    } catch {
      onToast(`Failed to update ${m.name}.`, 'error');
    } finally {
      setSavingMealId(null);
    }
  };

  const handleAddOperator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOp.operatorCode || !newOp.fullName || !newOp.counterName) return;
    try {
      await saveOperator({ ...newOp, status: 'active' });
      setNewOp({ operatorCode: '', fullName: '', counterName: '', email: '', mobile: '' });
      await onRefresh();
      onToast('Canteen operator added.', 'success');
    } catch {
      onToast('Could not save operator.', 'error');
    }
  };

  const handleToggleOp = async (op: OperatorRecord) => {
    try {
      await saveOperator({ ...op, status: op.status === 'active' ? 'inactive' : 'active' }, op.id);
      await onRefresh();
      onToast(`Operator ${op.fullName} updated.`, 'success');
    } catch {
      onToast('Could not update operator status.', 'error');
    }
  };

  const handleAddDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDept.name || !newDept.code) return;
    try {
      await saveDepartment(newDept);
      setNewDept({ name: '', code: '', hodName: '', trades: '' });
      await onRefresh();
      onToast('Department saved.', 'success');
    } catch {
      onToast('Could not save department.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
        {(
          [
            { id: 'meals', label: 'Meal Schedules', icon: Clock },
            { id: 'operators', label: 'Counter Operators', icon: ShieldCheck },
            { id: 'departments', label: 'Departments', icon: Building2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {subTab === 'meals' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {meals
            .slice()
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((meal) => {
              const cur = getMeal(meal);
              return (
                <div key={meal.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-display font-semibold text-slate-900 text-base">{cur.name}</h3>
                      <p className="text-xs text-slate-500">
                        Daily quota: <span className="font-mono tabular-nums">{cur.dailyQuota}</span> servings
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cur.enabled}
                        onChange={(e) => updateDraft(meal, { enabled: e.target.checked })}
                        className="rounded border-slate-300 text-blue-600"
                      />
                      Enabled
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
                      <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cur.studentEligible}
                          onChange={(e) => updateDraft(meal, { studentEligible: e.target.checked })}
                        />
                        Students Eligible
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="time"
                          value={cur.studentStart}
                          onChange={(e) => updateDraft(meal, { studentStart: e.target.value })}
                          className="w-full px-2 py-1 rounded border border-slate-200 bg-white font-mono"
                        />
                        <span className="text-slate-400">to</span>
                        <input
                          type="time"
                          value={cur.studentEnd}
                          onChange={(e) => updateDraft(meal, { studentEnd: e.target.value })}
                          className="w-full px-2 py-1 rounded border border-slate-200 bg-white font-mono"
                        />
                      </div>
                    </div>

                    <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
                      <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cur.staffEligible}
                          onChange={(e) => updateDraft(meal, { staffEligible: e.target.checked })}
                        />
                        Staff Eligible
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="time"
                          value={cur.staffStart}
                          onChange={(e) => updateDraft(meal, { staffStart: e.target.value })}
                          className="w-full px-2 py-1 rounded border border-slate-200 bg-white font-mono"
                        />
                        <span className="text-slate-400">to</span>
                        <input
                          type="time"
                          value={cur.staffEnd}
                          onChange={(e) => updateDraft(meal, { staffEnd: e.target.value })}
                          className="w-full px-2 py-1 rounded border border-slate-200 bg-white font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-600">Quota:</span>
                      <input
                        type="number"
                        min={0}
                        max={50000}
                        value={cur.dailyQuota}
                        onChange={(e) => updateDraft(meal, { dailyQuota: Number(e.target.value) })}
                        className="w-24 px-2 py-1 rounded border border-slate-200 font-mono tabular-nums"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSaveMeal(meal)}
                      disabled={savingMealId === meal.id}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingMealId === meal.id ? 'Saving...' : 'Save Timing'}
                    </button>
                  </div>
                </div>
              );
            })}
          {meals.length === 0 && (
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-400">
              No meal schedules configured yet. Click Initialize Campus Data on the Dashboard to load defaults.
            </div>
          )}
        </div>
      )}

      {subTab === 'operators' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={(e) => void handleAddOperator(e)} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-display font-semibold text-slate-900">Add Canteen Operator</h3>
            <input
              required
              placeholder="Operator Code (e.g. OP-02)"
              value={newOp.operatorCode}
              onChange={(e) => setNewOp({ ...newOp, operatorCode: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 font-mono"
            />
            <input
              required
              placeholder="Full Name"
              value={newOp.fullName}
              onChange={(e) => setNewOp({ ...newOp, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              required
              placeholder="Counter Name (e.g. Counter 2)"
              value={newOp.counterName}
              onChange={(e) => setNewOp({ ...newOp, counterName: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              type="email"
              placeholder="Operator Email"
              value={newOp.email}
              onChange={(e) => setNewOp({ ...newOp, email: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              placeholder="Mobile Number"
              value={newOp.mobile}
              onChange={(e) => setNewOp({ ...newOp, mobile: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 font-mono"
            />
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Operator
            </button>
          </form>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Counter</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Toggle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {operators.map((op) => (
                  <tr key={op.id}>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">{op.operatorCode}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">{op.fullName}</td>
                    <td className="py-3 px-4 text-slate-600">{op.counterName}</td>
                    <td className="py-3 px-4">
                      <span className={`text-xs font-semibold ${op.status === 'active' ? 'text-emerald-700' : 'text-red-700'}`}>
                        {op.status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => void handleToggleOp(op)}
                        className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        {op.status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
                {operators.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      No operators configured yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'departments' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={(e) => void handleAddDept(e)} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-display font-semibold text-slate-900">Add Department</h3>
            <input
              required
              placeholder="Department Name"
              value={newDept.name}
              onChange={(e) => setNewDept({ ...newDept, name: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              required
              placeholder="Code (e.g. CIVIL)"
              value={newDept.code}
              onChange={(e) => setNewDept({ ...newDept, code: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 font-mono"
            />
            <input
              placeholder="HOD Name"
              value={newDept.hodName}
              onChange={(e) => setNewDept({ ...newDept, hodName: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <input
              placeholder="Trades (comma-separated)"
              value={newDept.trades}
              onChange={(e) => setNewDept({ ...newDept, trades: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Save Department
            </button>
          </form>

          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {departments.map((d) => (
              <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <h4 className="font-display font-semibold text-slate-900">{d.name}</h4>
                  <span className="font-mono text-xs text-blue-600 font-semibold">{d.code}</span>
                </div>
                <p className="text-xs text-slate-600">HOD: {d.hodName || 'Unassigned'}</p>
                <p className="text-xs text-slate-500 mt-1">{d.trades || 'General academic programs'}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
