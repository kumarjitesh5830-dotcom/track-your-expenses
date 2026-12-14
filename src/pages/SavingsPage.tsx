import React, { useMemo, useState } from 'react';
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { Plus, ArrowUpCircle, ArrowDownCircle, Trophy, Trash2 } from 'lucide-react';
import { useFinanceData } from '../providers/FinanceDataProvider';
import { useToast } from '../components/ui/Toast';
import type { GoalPriority, SavingsGoal } from '../types/finance';
import { safeSum, toMinorUnits } from '../utils/money';

export const SavingsPage: React.FC = () => {
  const {
    goals,
    goalLogs,
    accounts,
    preferences,
    formatAmount,
    addGoal,
    removeGoal,
    logGoalContribution,
  } = useFinanceData();
  const { pushToast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [initialInput, setInitialInput] = useState('0');
  const [targetDate, setTargetDate] = useState(format(addDays(new Date(), 180), 'yyyy-MM-dd'));
  const [priority, setPriority] = useState<GoalPriority>('high');
  const [linkedAccountId, setLinkedAccountId] = useState('');

  const [eventModalGoal, setEventModalGoal] = useState<{ goal: SavingsGoal; kind: 'contribution' | 'withdrawal' } | null>(
    null
  );
  const [eventAmount, setEventAmount] = useState('');
  const [eventNote, setEventNote] = useState('');
  const [celebratingGoal, setCelebratingGoal] = useState<string | null>(null);

  const logsByGoal = useMemo(() => {
    const map = new Map<string, typeof goalLogs>();
    for (const log of goalLogs) {
      const arr = map.get(log.goalId) || [];
      arr.push(log);
      map.set(log.goalId, arr);
    }
    for (const [k, arr] of map.entries()) {
      map.set(
        k,
        [...arr].sort((a, b) => b.date.localeCompare(a.date))
      );
    }
    return map;
  }, [goalLogs]);

  const estimateCompletion = (goal: SavingsGoal) => {
    if (goal.currentMinor >= goal.targetMinor) return 'Completed';
    const logs = logsByGoal.get(goal.id) || [];
    const contributions = logs.filter((l) => l.kind === 'contribution');
    if (contributions.length === 0) return `Target: ${goal.targetDate}`;
    const totalAdded = safeSum(contributions.map((c) => c.amountMinor));
    const oldest = contributions[contributions.length - 1].date;
    const spanDays = Math.max(30, differenceInCalendarDays(new Date(), parseISO(oldest)));
    const dailyRate = totalAdded / spanDays;
    if (dailyRate <= 0) return `Target: ${goal.targetDate}`;
    const daysLeft = Math.ceil((goal.targetMinor - goal.currentMinor) / dailyRate);
    return `Est. ${format(addDays(new Date(), daysLeft), 'dd MMM yyyy')}`;
  };

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetMinor = toMinorUnits(targetInput, preferences.currency);
    const currentMinor = toMinorUnits(initialInput || '0', preferences.currency);
    if (!name.trim() || targetMinor <= 0) return;
    await addGoal({
      name: name.trim(),
      targetMinor,
      currentMinor,
      targetDate,
      priority,
      linkedAccountId: linkedAccountId || undefined,
      completedAt: currentMinor >= targetMinor ? new Date().toISOString() : undefined,
    });
    pushToast({ kind: 'success', title: 'Savings goal created' });
    setModalOpen(false);
    setName('');
    setTargetInput('');
    setInitialInput('0');
  };

  const handleLogEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventModalGoal) return;
    const minor = toMinorUnits(eventAmount, preferences.currency);
    if (minor <= 0) return;
    const { goal, kind } = eventModalGoal;
    await logGoalContribution(goal.id, kind, minor, eventNote, format(new Date(), 'yyyy-MM-dd'));
    if (kind === 'contribution' && goal.currentMinor + minor >= goal.targetMinor) {
      setCelebratingGoal(goal.name);
    }
    pushToast({
      kind: 'success',
      title: kind === 'contribution' ? 'Contribution logged' : 'Withdrawal logged',
      message: 'Savings goal updated without polluting your expense ledger.',
    });
    setEventModalGoal(null);
    setEventAmount('');
    setEventNote('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Savings Goals & Milestones</h2>
          <p className="text-xs text-[var(--brand-text-muted)]">
            Contributions are tracked separately from expenses unless you spend them.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          New Goal
        </button>
      </div>

      {celebratingGoal && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200 animate-bounce">
          <div className="flex items-center gap-3">
            <Trophy className="h-5 w-5 text-emerald-400" />
            <span>Congratulations! You reached 100% of your "{celebratingGoal}" goal.</span>
          </div>
          <button type="button" onClick={() => setCelebratingGoal(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {goals.length === 0 ? (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-12 text-center">
          <p className="text-sm font-medium">No savings goals yet</p>
          <p className="mt-1 text-xs text-[var(--brand-text-muted)]">
            Create an emergency fund, travel reserve, or down-payment target.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Create First Goal
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {goals.map((g) => {
            const pct = Math.min(100, Math.round((g.currentMinor / Math.max(1, g.targetMinor)) * 100));
            const logs = logsByGoal.get(g.id) || [];
            const isComplete = g.currentMinor >= g.targetMinor;

            return (
              <div
                key={g.id}
                className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-4"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold">{g.name}</h3>
                      {isComplete && <Trophy className="h-4 w-4 text-emerald-400" />}
                    </div>
                    <p className="text-xs text-[var(--brand-text-muted)] capitalize">
                      {g.priority} priority · {estimateCompletion(g)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeGoal(g.id)}
                    className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono-num text-xl font-semibold">
                      {formatAmount(g.currentMinor)}
                    </span>
                    <span className="font-mono-num text-xs text-[var(--brand-text-muted)]">
                      of {formatAmount(g.targetMinor)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full transition-all duration-300 ${isComplete ? 'bg-emerald-500' : 'bg-[var(--brand-primary)]'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex justify-between font-mono-num text-[10px] text-[var(--brand-text-muted)]">
                    <span>25% {pct >= 25 ? '✓' : ''}</span>
                    <span>50% {pct >= 50 ? '✓' : ''}</span>
                    <span>75% {pct >= 75 ? '✓' : ''}</span>
                    <span>100% {pct >= 100 ? '✓' : ''}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEventModalGoal({ goal: g, kind: 'contribution' })}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3.5 py-2 text-xs font-medium text-white"
                  >
                    <ArrowUpCircle className="h-3.5 w-3.5" />
                    Contribute
                  </button>
                  <button
                    type="button"
                    onClick={() => setEventModalGoal({ goal: g, kind: 'withdrawal' })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3.5 py-2 text-xs font-medium hover:bg-white/5"
                  >
                    <ArrowDownCircle className="h-3.5 w-3.5" />
                    Withdraw
                  </button>
                </div>

                {logs.length > 0 && (
                  <div className="border-t border-white/10 pt-3 space-y-1.5">
                    <p className="text-[11px] font-medium text-[var(--brand-text-muted)]">Recent Activity</p>
                    {logs.slice(0, 4).map((l) => (
                      <div key={l.id} className="flex items-center justify-between text-xs">
                        <span className="text-[var(--brand-text-muted)] truncate">
                          {l.date} · {l.note || l.kind}
                        </span>
                        <span className={`font-mono-num ${l.kind === 'contribution' ? 'text-emerald-400' : 'text-amber-400'}`}>
                          {l.kind === 'contribution' ? '+' : '-'}
                          {formatAmount(l.amountMinor)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create Goal Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6 shadow-2xl">
            <h3 className="font-display text-lg font-semibold">Create Savings Goal</h3>
            <form onSubmit={handleCreateGoal} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Goal Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Emergency Reserve, Home Down Payment..."
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">
                    Target ({preferences.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={targetInput}
                    onChange={(e) => setTargetInput(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Starting Saved</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={initialInput}
                    onChange={(e) => setInitialInput(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Target Date</label>
                  <input
                    type="date"
                    required
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as GoalPriority)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Linked Account (optional)</label>
                <select
                  value={linkedAccountId}
                  onChange={(e) => setLinkedAccountId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                >
                  <option value="">None</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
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
                  Create Goal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Contribution / Withdrawal Modal */}
      {eventModalGoal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-6 shadow-2xl">
            <h3 className="font-display text-lg font-semibold capitalize">
              Log {eventModalGoal.kind}: {eventModalGoal.goal.name}
            </h3>
            <form onSubmit={handleLogEvent} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">
                  Amount ({preferences.currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={eventAmount}
                  onChange={(e) => setEventAmount(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Note</label>
                <input
                  type="text"
                  value={eventNote}
                  onChange={(e) => setEventNote(e.target.value)}
                  placeholder="Monthly allocation..."
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEventModalGoal(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
