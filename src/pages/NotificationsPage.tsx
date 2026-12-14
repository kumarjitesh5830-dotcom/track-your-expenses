import React, { useState } from 'react';
import { Bell, Check, CheckCheck, Trash2 } from 'lucide-react';
import { useFinanceData } from '../providers/FinanceDataProvider';

export const NotificationsPage: React.FC = () => {
  const { notifications, markNotification, markAllRead, removeNotification, preferences, updatePreferences } =
    useFinanceData();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const visible = notifications.filter((n) => (filter === 'unread' ? !n.read : true));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Notification Center</h2>
          <p className="text-xs text-[var(--brand-text-muted)]">
            Budget thresholds, recurring schedules, goal milestones, and spending anomalies.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[var(--brand-surface)] p-1">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                filter === 'all' ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--brand-text-muted)]'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                filter === 'unread' ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--brand-text-muted)]'
              }`}
            >
              Unread
            </button>
          </div>
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3.5 py-2 text-xs font-medium hover:bg-white/5"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark All Read
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] divide-y divide-white/5">
          {visible.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-12 text-center">
              <Bell className="h-8 w-8 text-[var(--brand-text-muted)] opacity-50" />
              <p className="mt-3 text-sm font-medium">All caught up</p>
              <p className="mt-1 text-xs text-[var(--brand-text-muted)]">No notifications in this view.</p>
            </div>
          ) : (
            visible.map((n) => (
              <div
                key={n.id}
                className={`flex items-start justify-between gap-4 p-4 ${n.read ? 'opacity-70' : 'bg-violet-500/[0.04]'}`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-[var(--brand-text)]">{n.title}</span>
                    <span className="text-[var(--brand-text-muted)]">· {n.kind.replace('_', ' ')}</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--brand-text-muted)]">{n.message}</p>
                  <p className="mt-1 font-mono-num text-[11px] text-[var(--brand-text-muted)]">
                    {n.createdAt.slice(0, 16).replace('T', ' ')}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => markNotification(n.id, true)}
                      title="Mark read"
                      className="rounded-lg p-1.5 text-emerald-400 hover:bg-white/10"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => removeNotification(n.id)}
                    title="Delete notification"
                    className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="lg:col-span-4 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-4 h-fit">
          <h3 className="text-sm font-semibold">Alert Preferences</h3>
          <div className="space-y-3 text-xs">
            {(
              [
                ['budgetAlerts', 'Budget threshold alerts (50/75/90/100%)'],
                ['upcomingBills', 'Upcoming bill reminders'],
                ['recurringProcessed', 'Scheduled recurring execution logs'],
                ['goalMilestones', 'Savings goal milestone completions'],
                ['spendingAnomalies', 'Spending anomaly detection'],
                ['monthlySummary', 'Monthly financial wrapped digest'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[var(--brand-text-muted)]">{label}</span>
                <input
                  type="checkbox"
                  checked={preferences.notificationPrefs?.[key] ?? true}
                  onChange={(e) =>
                    updatePreferences({
                      notificationPrefs: {
                        ...preferences.notificationPrefs,
                        [key]: e.target.checked,
                      },
                    })
                  }
                  className="h-4 w-4 accent-[var(--brand-primary)]"
                />
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
