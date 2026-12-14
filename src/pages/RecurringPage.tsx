import React, { useState } from 'react';
import { format } from 'date-fns';
import { Plus, Play, Pause, Trash2, RefreshCw } from 'lucide-react';
import { useFinanceData } from '../providers/FinanceDataProvider';
import { useToast } from '../components/ui/Toast';
import type { RecurringFrequency, RecurringKind } from '../types/finance';
import { toMinorUnits } from '../utils/money';

export const RecurringPage: React.FC = () => {
  const {
    recurring,
    accounts,
    categories,
    preferences,
    formatAmount,
    addRecurring,
    editRecurring,
    removeRecurring,
    runDueRecurring,
  } = useFinanceData();
  const { pushToast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [kind, setKind] = useState<RecurringKind>('subscription');
  const [amountInput, setAmountInput] = useState('');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [intervalDays, setIntervalDays] = useState('14');
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [categoryId, setCategoryId] = useState('');
  const [nextRunDate, setNextRunDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [runningDue, setRunningDue] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountMinor = toMinorUnits(amountInput, preferences.currency);
    const chosenAcc = accountId || accounts[0]?.id;
    if (!title.trim() || amountMinor <= 0 || !chosenAcc) {
      pushToast({ kind: 'error', title: 'Ensure title, amount, and account are selected' });
      return;
    }
    await addRecurring({
      title: title.trim(),
      type,
      kind,
      amountMinor,
      frequency,
      intervalDays: frequency === 'custom' ? Math.max(1, parseInt(intervalDays, 10) || 30) : undefined,
      accountId: chosenAcc,
      categoryId: categoryId || undefined,
      nextRunDate,
      active: true,
    });
    pushToast({ kind: 'success', title: 'Recurring schedule saved' });
    setModalOpen(false);
    setTitle('');
    setAmountInput('');
  };

  const handleRunDue = async () => {
    setRunningDue(true);
    try {
      const count = await runDueRecurring();
      pushToast({
        kind: count > 0 ? 'success' : 'info',
        title: count > 0 ? `Processed ${count} due recurring entries` : 'No due recurring entries today',
      });
    } finally {
      setRunningDue(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Recurring Payments & Subscriptions</h2>
          <p className="text-xs text-[var(--brand-text-muted)]">
            Server-side Cloud Function scheduler + idempotent catch-up execution with duplicate protection.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={runningDue}
            onClick={handleRunDue}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] px-3.5 py-2 text-xs font-medium hover:bg-white/5 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${runningDue ? 'animate-spin' : ''}`} />
            Run Due Schedules
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            New Schedule
          </button>
        </div>
      </div>

      {recurring.length === 0 ? (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-12 text-center">
          <p className="text-sm font-medium">No recurring rules yet</p>
          <p className="mt-1 text-xs text-[var(--brand-text-muted)]">
            Add salary deposits, rent, utility bills, subscriptions, or loan EMIs.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Add First Schedule
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[var(--brand-text-muted)]">
                <tr>
                  <th className="py-3 px-4 font-medium">Schedule</th>
                  <th className="py-3 px-4 font-medium">Kind</th>
                  <th className="py-3 px-4 font-medium">Frequency</th>
                  <th className="py-3 px-4 font-medium">Next Run</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {recurring.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-medium">{r.title}</td>
                    <td className="py-3 px-4 capitalize text-[var(--brand-text-muted)]">
                      {r.kind} · {r.type}
                    </td>
                    <td className="py-3 px-4 capitalize text-[var(--brand-text-muted)]">
                      {r.frequency === 'custom' ? `Every ${r.intervalDays}d` : r.frequency}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-[var(--brand-text-muted)]">{r.nextRunDate}</td>
                    <td className="py-3 px-4">
                      <span className={r.active ? 'text-emerald-400' : 'text-[var(--brand-text-muted)]'}>
                        {r.active ? 'Active' : 'Paused'}
                      </span>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono-num font-semibold ${
                        r.type === 'income' ? 'text-emerald-400' : 'text-[var(--brand-text)]'
                      }`}
                    >
                      {r.type === 'income' ? '+' : '-'}
                      {formatAmount(r.amountMinor)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => editRecurring(r.id, { active: !r.active })}
                        title={r.active ? 'Pause' : 'Resume'}
                        className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:bg-white/10"
                      >
                        {r.active ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeRecurring(r.id)}
                        title="Delete"
                        className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6 shadow-2xl">
            <h3 className="font-display text-lg font-semibold">Create Recurring Schedule</h3>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Monthly Salary, Rent, Internet..."
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Flow Type</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as 'expense' | 'income')}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                  >
                    <option value="expense">Expense</option>
                    <option value="income">Income</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Classification</label>
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as RecurringKind)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                  >
                    <option value="salary">Salary</option>
                    <option value="rent">Rent</option>
                    <option value="bill">Bill</option>
                    <option value="subscription">Subscription</option>
                    <option value="loan">Loan EMI</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">
                    Amount ({preferences.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Frequency</label>
                  <select
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                    <option value="custom">Custom Days</option>
                  </select>
                </div>
              </div>

              {frequency === 'custom' && (
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Interval (Days)</label>
                  <input
                    type="number"
                    min="1"
                    max="366"
                    value={intervalDays}
                    onChange={(e) => setIntervalDays(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-sm"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Account</label>
                  <select
                    value={accountId || accounts[0]?.id || ''}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Next Run Date</label>
                  <input
                    type="date"
                    required
                    value={nextRunDate}
                    onChange={(e) => setNextRunDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Category</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                >
                  <option value="">Uncategorized</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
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
                  Save Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
