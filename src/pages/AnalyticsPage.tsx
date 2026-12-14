import React, { useMemo, useState } from 'react';
import { format, subMonths } from 'date-fns';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useFinanceData } from '../providers/FinanceDataProvider';
import { bpsToPercent, fromMinorUnits, ratioBps, safeSum } from '../utils/money';
import { computeFinancialHealthScore } from '../services/intelligenceEngine';

export const AnalyticsPage: React.FC = () => {
  const { transactions, categories, budgets, goals, accounts, preferences, netWorthMinor, formatAmount } =
    useFinanceData();
  const [monthsWindow, setMonthsWindow] = useState<6 | 12>(12);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const monthlyAnalytics = useMemo(() => {
    const out: Array<{
      month: string;
      income: number;
      expense: number;
      savingsRate: number;
      netWorthEstimate: number;
    }> = [];

    let runningNetDelta = 0;
    const rows = [];
    for (let i = monthsWindow - 1; i >= 0; i--) {
      const mDate = subMonths(new Date(), i);
      const mKey = format(mDate, 'yyyy-MM');
      const incMinor = safeSum(
        transactions.filter((t) => t.date.startsWith(mKey) && t.type === 'income').map((t) => t.amountMinor)
      );
      const expMinor = safeSum(
        transactions.filter((t) => t.date.startsWith(mKey) && t.type === 'expense').map((t) => t.amountMinor)
      );
      const refMinor = safeSum(
        transactions.filter((t) => t.date.startsWith(mKey) && t.type === 'refund').map((t) => t.amountMinor)
      );
      const netExpMinor = Math.max(0, expMinor - refMinor);
      const sr = incMinor > 0 ? bpsToPercent(ratioBps(incMinor - netExpMinor, incMinor)) : 0;
      rows.push({ mDate, incMinor, netExpMinor, sr });
    }

    const totalPeriodDelta = safeSum(rows.map((r) => r.incMinor - r.netExpMinor));
    let cumulative = netWorthMinor - totalPeriodDelta;
    for (const r of rows) {
      runningNetDelta = r.incMinor - r.netExpMinor;
      cumulative += runningNetDelta;
      out.push({
        month: format(r.mDate, 'MMM yy'),
        income: fromMinorUnits(r.incMinor, preferences.currency),
        expense: fromMinorUnits(r.netExpMinor, preferences.currency),
        savingsRate: r.sr,
        netWorthEstimate: fromMinorUnits(cumulative, preferences.currency),
      });
    }
    return out;
  }, [transactions, monthsWindow, netWorthMinor, preferences.currency]);

  const categoryComparison = useMemo(() => {
    const thisMo = format(new Date(), 'yyyy-MM');
    const lastMo = format(subMonths(new Date(), 1), 'yyyy-MM');
    const names = new Set<string>();
    const mapThis = new Map<string, number>();
    const mapLast = new Map<string, number>();

    for (const t of transactions) {
      if (t.type !== 'expense') continue;
      const cat = (t.categoryId && catMap.get(t.categoryId)) || 'Uncategorized';
      if (t.date.startsWith(thisMo)) {
        names.add(cat);
        mapThis.set(cat, (mapThis.get(cat) || 0) + t.amountMinor);
      } else if (t.date.startsWith(lastMo)) {
        names.add(cat);
        mapLast.set(cat, (mapLast.get(cat) || 0) + t.amountMinor);
      }
    }

    return Array.from(names).map((name) => ({
      name,
      currentMonth: fromMinorUnits(mapThis.get(name) || 0, preferences.currency),
      lastMonth: fromMinorUnits(mapLast.get(name) || 0, preferences.currency),
    }));
  }, [transactions, catMap, preferences.currency]);

  const liquidMinor = useMemo(
    () => safeSum(accounts.filter((a) => !a.isArchived && a.type !== 'credit_card').map((a) => a.currentBalanceMinor)),
    [accounts]
  );

  const health = useMemo(
    () => computeFinancialHealthScore(transactions, budgets, goals, liquidMinor, preferences.essentialMonthlyMinor),
    [transactions, budgets, goals, liquidMinor, preferences.essentialMonthlyMinor]
  );

  const currentYear = format(new Date(), 'yyyy');
  const ytdIncome = safeSum(
    transactions.filter((t) => t.date.startsWith(currentYear) && t.type === 'income').map((t) => t.amountMinor)
  );
  const ytdExpense = safeSum(
    transactions.filter((t) => t.date.startsWith(currentYear) && t.type === 'expense').map((t) => t.amountMinor)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Analytics Center</h2>
          <p className="text-xs text-[var(--brand-text-muted)]">
            YTD Income: <span className="font-mono-num">{formatAmount(ytdIncome)}</span> · YTD Expenses:{' '}
            <span className="font-mono-num">{formatAmount(ytdExpense)}</span>
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[var(--brand-surface)] p-1">
          <button
            type="button"
            onClick={() => setMonthsWindow(6)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              monthsWindow === 6 ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--brand-text-muted)]'
            }`}
          >
            6 Months
          </button>
          <button
            type="button"
            onClick={() => setMonthsWindow(12)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              monthsWindow === 12 ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--brand-text-muted)]'
            }`}
          >
            12 Months
          </button>
        </div>
      </div>

      {/* Income & Expense Trend + Net Worth Trend */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
          <h3 className="text-sm font-semibold">Income vs Expense Trajectory</h3>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyAnalytics}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="month" stroke="#9499AD" fontSize={11} />
                <YAxis stroke="#9499AD" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#12141B', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', fontSize: '12px' }} />
                <Line type="monotone" dataKey="income" name="Income" stroke="#10B981" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="expense" name="Expense" stroke="#EF4444" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
          <h3 className="text-sm font-semibold">Net Worth Progression</h3>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyAnalytics}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="month" stroke="#9499AD" fontSize={11} />
                <YAxis stroke="#9499AD" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#12141B', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', fontSize: '12px' }} />
                <Area type="monotone" dataKey="netWorthEstimate" name="Net Worth" stroke="#8B5CF6" fill="rgba(124,58,237,0.22)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Category Comparison + Savings Rate & Health Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
          <h3 className="text-sm font-semibold">Category Comparison (This Month vs Last Month)</h3>
          <div className="mt-4 h-72 w-full">
            {categoryComparison.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[var(--brand-text-muted)]">
                Add expenses across categories to compare month-over-month spend.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryComparison}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="name" stroke="#9499AD" fontSize={11} />
                  <YAxis stroke="#9499AD" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#12141B', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', fontSize: '12px' }} />
                  <Bar dataKey="lastMonth" name="Last Month" fill="#475569" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="currentMonth" name="This Month" fill="#7C3AED" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold">Financial Health Score Breakdown</h3>
            <p className="mt-1 font-mono-num text-2xl font-semibold text-[var(--brand-accent)]">
              {health.score} / 100
            </p>
          </div>
          <div className="space-y-3">
            {health.breakdown.map((b) => {
              const pct = Math.round((b.score / b.max) * 100);
              return (
                <div key={b.label} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span>{b.label}</span>
                    <span className="font-mono-num text-[var(--brand-text-muted)]">
                      {b.score} / {b.max}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div className="h-full bg-[var(--brand-primary)]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
