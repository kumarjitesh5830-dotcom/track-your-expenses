import React, { useMemo, useState } from 'react';
import { format, startOfWeek, endOfWeek } from 'date-fns';
import { Plus, AlertTriangle, CheckCircle2, Trash2, Pencil } from 'lucide-react';
import { useFinanceData } from '../providers/FinanceDataProvider';
import { useToast } from '../components/ui/Toast';
import type { Budget, BudgetPeriod } from '../types/finance';
import { fromMinorUnits, safeSum, toMinorUnits } from '../utils/money';

export const BudgetsPage: React.FC = () => {
  const { budgets, categories, transactions, preferences, formatAmount, addBudget, editBudget, removeBudget } =
    useFinanceData();
  const { pushToast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [name, setName] = useState('');
  const [period, setPeriod] = useState<BudgetPeriod>('monthly');
  const [categoryId, setCategoryId] = useState('');
  const [limitInput, setLimitInput] = useState('');
  const [rolloverEnabled, setRolloverEnabled] = useState(false);
  const [rolloverInput, setRolloverInput] = useState('0');
  const [startDate, setStartDate] = useState(format(new Date(), 'yyyy-MM-01'));
  const [endDate, setEndDate] = useState(format(new Date(), 'yyyy-MM-dd'));

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const computeBudgetSpend = (b: Budget) => {
    const now = new Date();
    const monthPrefix = format(now, 'yyyy-MM');
    const weekStart = format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');
    const weekEnd = format(endOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');

    return safeSum(
      transactions
        .filter((t) => {
          if (t.type !== 'expense') return false;
          if (b.categoryId && t.categoryId !== b.categoryId) return false;
          if (b.period === 'monthly') return t.date.startsWith(monthPrefix);
          if (b.period === 'weekly') return t.date >= weekStart && t.date <= weekEnd;
          return (!b.startDate || t.date >= b.startDate) && (!b.endDate || t.date <= b.endDate);
        })
        .map((t) => t.amountMinor)
    );
  };

  const openNew = () => {
    setEditing(null);
    setName('');
    setPeriod('monthly');
    setCategoryId('');
    setLimitInput('');
    setRolloverEnabled(false);
    setRolloverInput('0');
    setModalOpen(true);
  };

  const openEdit = (b: Budget) => {
    setEditing(b);
    setName(b.name);
    setPeriod(b.period);
    setCategoryId(b.categoryId || '');
    setLimitInput(String(fromMinorUnits(b.limitMinor, preferences.currency)));
    setRolloverEnabled(b.rolloverEnabled);
    setRolloverInput(String(fromMinorUnits(b.rolloverMinor || 0, preferences.currency)));
    setStartDate(b.startDate || format(new Date(), 'yyyy-MM-01'));
    setEndDate(b.endDate || format(new Date(), 'yyyy-MM-dd'));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const limitMinor = toMinorUnits(limitInput, preferences.currency);
    const rolloverMinor = rolloverEnabled ? toMinorUnits(rolloverInput || '0', preferences.currency) : 0;
    if (!name.trim() || limitMinor <= 0) return;

    const payload = {
      name: name.trim(),
      period,
      categoryId: categoryId || undefined,
      limitMinor,
      rolloverEnabled,
      rolloverMinor,
      startDate: period === 'custom' ? startDate : undefined,
      endDate: period === 'custom' ? endDate : undefined,
      alertThresholds: [50, 75, 90, 100],
    };

    if (editing) {
      await editBudget(editing.id, payload);
      pushToast({ kind: 'success', title: 'Budget updated' });
    } else {
      await addBudget(payload);
      pushToast({ kind: 'success', title: 'Budget created' });
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Budgets & Spending Limits</h2>
          <p className="text-xs text-[var(--brand-text-muted)]">
            Thresholds monitored at 50%, 75%, 90%, and 100% with optional rollover.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          New Budget
        </button>
      </div>

      {budgets.length === 0 ? (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-12 text-center">
          <p className="text-sm font-medium">No budgets created yet</p>
          <p className="mt-1 text-xs text-[var(--brand-text-muted)]">
            Set overall or category-specific spending limits to detect overspending early.
          </p>
          <button
            type="button"
            onClick={openNew}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Create First Budget
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {budgets.map((b) => {
            const spent = computeBudgetSpend(b);
            const available = b.limitMinor + (b.rolloverEnabled ? b.rolloverMinor || 0 : 0);
            const remaining = available - spent;
            const pct = Math.round((spent / Math.max(1, available)) * 100);
            const barPct = Math.min(100, pct);
            const overspent = spent > available;
            const statusLabel = overspent
              ? 'Overspent'
              : pct >= 90
              ? 'Critical (90%+)'
              : pct >= 75
              ? 'Warning (75%+)'
              : pct >= 50
              ? 'Halfway (50%+)'
              : 'On Track';
            const barColor = overspent
              ? 'bg-rose-500'
              : pct >= 90
              ? 'bg-rose-400'
              : pct >= 75
              ? 'bg-amber-500'
              : 'bg-emerald-500';

            return (
              <div
                key={b.id}
                className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-4"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-sm font-semibold">{b.name}</h3>
                    <p className="text-xs text-[var(--brand-text-muted)] capitalize">
                      {b.period} · {b.categoryId ? catMap.get(b.categoryId)?.name || 'Category' : 'Overall Limit'}
                      {b.rolloverEnabled ? ' · Rollover Active' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(b)}
                      className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:bg-white/10"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeBudget(b.id)}
                      className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar with 50/75/90/100 markers */}
                <div className="space-y-1.5">
                  <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div className={`h-full transition-all ${barColor}`} style={{ width: `${barPct}%` }} />
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={`inline-flex items-center gap-1 font-medium ${overspent ? 'text-rose-400' : pct >= 75 ? 'text-amber-400' : 'text-emerald-400'}`}>
                      {overspent || pct >= 75 ? <AlertTriangle className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                      {statusLabel} ({pct}%)
                    </span>
                    <span className="font-mono-num text-[var(--brand-text-muted)]">
                      50% · 75% · 90% · 100%
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-xs">
                  <div>
                    <p className="text-[11px] text-[var(--brand-text-muted)]">Spent</p>
                    <p className="font-mono-num font-semibold">{formatAmount(spent)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[var(--brand-text-muted)]">Available</p>
                    <p className="font-mono-num font-semibold">{formatAmount(available)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[var(--brand-text-muted)]">Remaining</p>
                    <p className={`font-mono-num font-semibold ${remaining < 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {formatAmount(remaining)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6 shadow-2xl">
            <h3 className="font-display text-lg font-semibold">{editing ? 'Edit Budget' : 'Create Budget'}</h3>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Budget Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Monthly Groceries, Overall Living..."
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Period</label>
                  <select
                    value={period}
                    onChange={(e) => setPeriod(e.target.value as BudgetPeriod)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="weekly">Weekly</option>
                    <option value="custom">Custom Range</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Category Scope</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                  >
                    <option value="">All Expenses (Overall)</option>
                    {categories
                      .filter((c) => c.kind !== 'income')
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {period === 'custom' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[var(--brand-text-muted)]">Start Date</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--brand-text-muted)]">End Date</label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">
                  Limit ({preferences.currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={limitInput}
                  onChange={(e) => setLimitInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rolloverEnabled}
                    onChange={(e) => setRolloverEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[var(--brand-primary)]"
                  />
                  Enable budget rollover from previous cycle
                </label>
                {rolloverEnabled && (
                  <input
                    type="number"
                    step="0.01"
                    value={rolloverInput}
                    onChange={(e) => setRolloverInput(e.target.value)}
                    placeholder="Rollover carry-in amount"
                    className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-xs"
                  />
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
                >
                  {editing ? 'Save Budget' : 'Create Budget'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
