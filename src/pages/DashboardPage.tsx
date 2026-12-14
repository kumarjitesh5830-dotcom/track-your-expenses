import React, { useMemo, useState } from 'react';
import {
  format,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  subMonths,
  startOfYear,
  endOfYear,
  eachDayOfInterval,
  subDays,
} from 'date-fns';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  ArrowUpRight,
  ArrowDownRight,
  SlidersHorizontal,
  Sparkles,
  CalendarDays,
  ChevronUp,
  ChevronDown,
  Plus,
  Download,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useFinanceData } from '../providers/FinanceDataProvider';
import { useAuth } from '../providers/AuthProvider';
import { useBranding } from '../providers/BrandingProvider';
import { useToast } from '../components/ui/Toast';
import { DashboardSkeleton } from '../components/ui/Skeleton';
import { TransactionModal } from '../components/finance/TransactionModal';
import type { TimeRangePreset } from '../types/finance';
import { bpsToPercent, fromMinorUnits, ratioBps, safeSum } from '../utils/money';
import { computeFinancialHealthScore, detectQuietLeaks } from '../services/intelligenceEngine';
import { DEFAULT_DASHBOARD_WIDGETS } from '../utils/defaultData';
import { formatPdfMoney, generateFinancialReportPdf } from '../utils/pdfReport';

const CHART_COLORS = ['#7C3AED', '#10B981', '#3B82F6', '#F59E0B', '#EC4899', '#06B6D4'];

export const DashboardPage: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const { branding } = useBranding();
  const { pushToast } = useToast();
  const {
    loading,
    accounts,
    categories,
    transactions,
    budgets,
    goals,
    recurring,
    preferences,
    totalBalanceMinor,
    netWorthMinor,
    formatAmount,
    updatePreferences,
  } = useFinanceData();
  const navigate = useNavigate();

  const [rangePreset, setRangePreset] = useState<TimeRangePreset>('this_month');
  const [customStart, setCustomStart] = useState(format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [customEnd, setCustomEnd] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [txModalOpen, setTxModalOpen] = useState(false);

  const dateBounds = useMemo(() => {
    const now = new Date();
    if (rangePreset === 'today') {
      const d = format(now, 'yyyy-MM-dd');
      return { start: d, end: d };
    }
    if (rangePreset === 'this_week') {
      return {
        start: format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
        end: format(endOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
      };
    }
    if (rangePreset === 'last_month') {
      const prev = subMonths(now, 1);
      return {
        start: format(startOfMonth(prev), 'yyyy-MM-dd'),
        end: format(endOfMonth(prev), 'yyyy-MM-dd'),
      };
    }
    if (rangePreset === 'this_year') {
      return {
        start: format(startOfYear(now), 'yyyy-MM-dd'),
        end: format(endOfYear(now), 'yyyy-MM-dd'),
      };
    }
    if (rangePreset === 'custom') {
      return { start: customStart, end: customEnd };
    }
    return {
      start: format(startOfMonth(now), 'yyyy-MM-dd'),
      end: format(endOfMonth(now), 'yyyy-MM-dd'),
    };
  }, [rangePreset, customStart, customEnd]);

  const filteredTxs = useMemo(
    () => transactions.filter((t) => t.date >= dateBounds.start && t.date <= dateBounds.end),
    [transactions, dateBounds]
  );

  // Exclude transfers from income/expenses; refunds reduce net expenses
  const incomeMinor = useMemo(
    () => safeSum(filteredTxs.filter((t) => t.type === 'income').map((t) => t.amountMinor)),
    [filteredTxs]
  );
  const refundMinor = useMemo(
    () => safeSum(filteredTxs.filter((t) => t.type === 'refund').map((t) => t.amountMinor)),
    [filteredTxs]
  );
  const grossExpenseMinor = useMemo(
    () => safeSum(filteredTxs.filter((t) => t.type === 'expense').map((t) => t.amountMinor)),
    [filteredTxs]
  );
  const expenseMinor = Math.max(0, grossExpenseMinor - refundMinor);

  const savingsRatePct = useMemo(() => {
    if (incomeMinor <= 0) return 0;
    return bpsToPercent(ratioBps(incomeMinor - expenseMinor, incomeMinor));
  }, [incomeMinor, expenseMinor]);

  // Budget remaining
  const totalBudgetLimitMinor = useMemo(
    () => safeSum(budgets.map((b) => b.limitMinor + (b.rolloverMinor || 0))),
    [budgets]
  );
  const currentMonthKey = format(new Date(), 'yyyy-MM');
  const currentMonthSpendMinor = useMemo(
    () =>
      safeSum(
        transactions
          .filter((t) => t.type === 'expense' && t.date.startsWith(currentMonthKey))
          .map((t) => t.amountMinor)
      ),
    [transactions, currentMonthKey]
  );
  const remainingBudgetMinor = Math.max(0, totalBudgetLimitMinor - currentMonthSpendMinor);

  const liquidMinor = useMemo(
    () =>
      safeSum(
        accounts.filter((a) => !a.isArchived && a.type !== 'credit_card').map((a) => a.currentBalanceMinor)
      ),
    [accounts]
  );

  const health = useMemo(
    () =>
      computeFinancialHealthScore(
        transactions,
        budgets,
        goals,
        liquidMinor,
        preferences.essentialMonthlyMinor
      ),
    [transactions, budgets, goals, liquidMinor, preferences.essentialMonthlyMinor]
  );

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  // Monthly Comparison & Cashflow (last 6 months)
  const monthlySeries = useMemo(() => {
    const out: Array<{ month: string; income: number; expense: number; net: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const mDate = subMonths(new Date(), i);
      const mKey = format(mDate, 'yyyy-MM');
      const inc = safeSum(
        transactions.filter((t) => t.date.startsWith(mKey) && t.type === 'income').map((t) => t.amountMinor)
      );
      const exp = safeSum(
        transactions.filter((t) => t.date.startsWith(mKey) && t.type === 'expense').map((t) => t.amountMinor)
      );
      out.push({
        month: format(mDate, 'MMM'),
        income: fromMinorUnits(inc, preferences.currency),
        expense: fromMinorUnits(exp, preferences.currency),
        net: fromMinorUnits(inc - exp, preferences.currency),
      });
    }
    return out;
  }, [transactions, preferences.currency]);

  // Daily Spending Trend (last 14 days)
  const dailyTrend = useMemo(() => {
    const end = new Date();
    const start = subDays(end, 13);
    return eachDayOfInterval({ start, end }).map((d) => {
      const ymd = format(d, 'yyyy-MM-dd');
      const exp = safeSum(
        transactions.filter((t) => t.date === ymd && t.type === 'expense').map((t) => t.amountMinor)
      );
      return {
        day: format(d, 'dd MMM'),
        spend: fromMinorUnits(exp, preferences.currency),
      };
    });
  }, [transactions, preferences.currency]);

  // Category Breakdown
  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const tx of filteredTxs) {
      if (tx.type !== 'expense') continue;
      const label = (tx.categoryId && catMap.get(tx.categoryId)?.name) || 'Uncategorized';
      totals.set(label, (totals.get(label) || 0) + tx.amountMinor);
    }
    return Array.from(totals.entries())
      .map(([name, minor], idx) => ({
        name,
        minor,
        value: fromMinorUnits(minor, preferences.currency),
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }))
      .sort((a, b) => b.minor - a.minor);
  }, [filteredTxs, catMap, preferences.currency]);

  // Heatmap (last 28 days)
  const heatmapDays = useMemo(() => {
    const end = new Date();
    const start = subDays(end, 27);
    const days = eachDayOfInterval({ start, end }).map((d) => {
      const ymd = format(d, 'yyyy-MM-dd');
      const spent = safeSum(
        transactions.filter((t) => t.date === ymd && t.type === 'expense').map((t) => t.amountMinor)
      );
      return { ymd, label: format(d, 'dd MMM'), spent };
    });
    const maxSpent = Math.max(1, ...days.map((d) => d.spent));
    return days.map((d) => ({ ...d, intensity: d.spent === 0 ? 0 : Math.ceil((d.spent / maxSpent) * 4) }));
  }, [transactions]);

  const quietLeaks = useMemo(
    () => detectQuietLeaks(transactions, recurring, categories).slice(0, 3),
    [transactions, recurring, categories]
  );

  const upcomingBills = useMemo(
    () =>
      recurring
        .filter((r) => r.active && r.type === 'expense')
        .sort((a, b) => a.nextRunDate.localeCompare(b.nextRunDate))
        .slice(0, 5),
    [recurring]
  );

  const widgetOrder =
    preferences.dashboardWidgets && preferences.dashboardWidgets.length > 0
      ? preferences.dashboardWidgets
      : DEFAULT_DASHBOARD_WIDGETS;

  const moveWidget = async (id: string, dir: -1 | 1) => {
    const idx = widgetOrder.indexOf(id);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= widgetOrder.length) return;
    const copy = [...widgetOrder];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    await updatePreferences({ dashboardWidgets: copy });
  };

  const toggleWidget = async (id: string) => {
    const exists = widgetOrder.includes(id);
    const next = exists ? widgetOrder.filter((w) => w !== id) : [...widgetOrder, id];
    await updatePreferences({ dashboardWidgets: next });
  };

  if (loading && accounts.length === 0) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-6">
      {/* Workspace Filter & Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-1">
          {(
            [
              ['today', 'Today'],
              ['this_week', 'This Week'],
              ['this_month', 'This Month'],
              ['last_month', 'Last Month'],
              ['this_year', 'This Year'],
              ['custom', 'Custom'],
            ] as Array<[TimeRangePreset, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setRangePreset(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                rangePreset === key
                  ? 'bg-[var(--brand-primary)] text-white'
                  : 'text-[var(--brand-text-muted)] hover:text-[var(--brand-text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {rangePreset === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg border border-white/10 bg-[var(--brand-surface)] px-2.5 py-1.5 font-mono-num text-xs"
              />
              <span className="text-xs text-[var(--brand-text-muted)]">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg border border-white/10 bg-[var(--brand-surface)] px-2.5 py-1.5 font-mono-num text-xs"
              />
            </div>
          )}

          <button
            type="button"
            onClick={async () => {
              const expenseTxs = filteredTxs
                .filter((t) => t.type === 'expense')
                .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
              const accNameMap = new Map(accounts.map((a) => [a.id, a.name]));
              const totalExp = safeSum(expenseTxs.map((t) => t.amountMinor));
              const breakdownBars = categoryBreakdown.slice(0, 6).map((c) => ({
                label: c.name,
                amountMinor: c.minor,
                sharePct: totalExp > 0 ? (c.minor / totalExp) * 100 : 0,
              }));
              await generateFinancialReportPdf({
                appName: branding.appName,
                tagline: branding.tagline,
                logoUrl: branding.logoUrl,
                primaryColorHex: branding.colors.primary,
                ownerName: profile?.displayName || firebaseUser?.displayName || 'Account Owner',
                ownerEmail: profile?.email || firebaseUser?.email || '',
                reportTitle: 'Personal Expenses Statement',
                periodLabel: rangePreset.replace(/_/g, ' ').toUpperCase(),
                currency: preferences.currency,
                locale: preferences.numberFormat,
                columns: ['Date', 'Expense & Merchant', 'Account', 'Category', 'Amount'],
                rows: expenseTxs.map((t) => ({
                  col1: t.date,
                  col2: t.merchant ? `${t.title} (${t.merchant})` : t.title,
                  col3: accNameMap.get(t.accountId) || '-',
                  col4: (t.categoryId && catMap.get(t.categoryId)?.name) || 'Uncategorized',
                  amountMinor: t.amountMinor,
                })),
                totalMinor: totalExp,
                summaryMetrics: [
                  {
                    label: 'Period Expenses',
                    value: formatPdfMoney(totalExp, preferences.currency, preferences.numberFormat),
                    tone: 'danger',
                  },
                  {
                    label: 'Expense Entries',
                    value: String(expenseTxs.length),
                    tone: 'neutral',
                  },
                  {
                    label: 'Top Category',
                    value: breakdownBars[0]?.label || 'None',
                    tone: 'accent',
                  },
                  {
                    label: 'Period',
                    value: rangePreset.replace(/_/g, ' '),
                    tone: 'neutral',
                  },
                ],
                breakdownBars,
                filename: `expenses_${rangePreset}_${new Date().toISOString().slice(0, 10)}.pdf`,
              });
              pushToast({ kind: 'success', title: 'Expenses PDF downloaded' });
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Expenses PDF
          </button>

          <button
            type="button"
            onClick={() => setWrappedOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-xs font-medium hover:bg-white/5 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--brand-accent)]" />
            Monthly Wrapped
          </button>

          <button
            type="button"
            onClick={() => setCustomizeOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-xs font-medium hover:bg-white/5 whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Customize
          </button>
        </div>
      </div>

      {/* Widget Reorder & Visibility Panel */}
      {customizeOpen && (
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Dashboard Widgets & Order</h2>
            <button
              type="button"
              onClick={() => setCustomizeOpen(false)}
              className="text-xs text-[var(--brand-accent)] hover:underline"
            >
              Done
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {DEFAULT_DASHBOARD_WIDGETS.map((w) => {
              const active = widgetOrder.includes(w);
              return (
                <div
                  key={w}
                  className="flex items-center justify-between rounded-xl border border-white/10 px-3 py-2 text-xs"
                >
                  <label className="flex items-center gap-2 cursor-pointer capitalize">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleWidget(w)}
                      className="h-4 w-4 accent-[var(--brand-primary)]"
                    />
                    {w.replace(/_/g, ' ')}
                  </label>
                  {active && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveWidget(w, -1)}
                        className="rounded p-1 hover:bg-white/10"
                        aria-label="Move up"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveWidget(w, 1)}
                        className="rounded p-1 hover:bg-white/10"
                        aria-label="Move down"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Primary KPI Strip */}
      {widgetOrder.includes('kpis') && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <p className="text-xs text-[var(--brand-text-muted)]">Total Balance · Net Worth</p>
            <p className="mt-2 font-mono-num text-2xl font-semibold tracking-tight">
              {formatAmount(totalBalanceMinor)}
            </p>
            <p className="mt-1.5 font-mono-num text-xs text-[var(--brand-text-muted)]">
              Net Worth: {formatAmount(netWorthMinor)}
            </p>
          </div>

          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[var(--brand-text-muted)]">Period Income</p>
              <ArrowUpRight className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-2 font-mono-num text-2xl font-semibold text-emerald-400">
              {formatAmount(incomeMinor)}
            </p>
            <p className="mt-1.5 font-mono-num text-xs text-[var(--brand-text-muted)]">
              Savings Rate: {savingsRatePct}%
            </p>
          </div>

          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[var(--brand-text-muted)]">Period Expenses</p>
              <ArrowDownRight className="h-4 w-4 text-rose-400" />
            </div>
            <p className="mt-2 font-mono-num text-2xl font-semibold text-rose-400">
              {formatAmount(expenseMinor)}
            </p>
            <p className="mt-1.5 font-mono-num text-xs text-[var(--brand-text-muted)]">
              Remaining Budget: {totalBudgetLimitMinor > 0 ? formatAmount(remainingBudgetMinor) : 'Unset'}
            </p>
          </div>

          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <p className="text-xs text-[var(--brand-text-muted)]">Financial Health Score</p>
            <p className="mt-2 font-mono-num text-2xl font-semibold text-[var(--brand-accent)]">
              {health.score} / 100
            </p>
            <p className="mt-1.5 text-xs text-[var(--brand-text-muted)]">
              {health.score >= 75 ? 'Strong liquidity & discipline' : health.score >= 45 ? 'Balanced trajectory' : 'Build reserves & budgets'}
            </p>
          </div>
        </div>
      )}

      {/* Primary Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {widgetOrder.includes('income_vs_expense') && (
          <div className="lg:col-span-8 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold">Income vs Expenses & Cashflow</h2>
                <p className="text-xs text-[var(--brand-text-muted)]">6-month rolling comparison</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/analytics')}
                className="text-xs font-medium text-[var(--brand-accent)] hover:underline"
              >
                Full Analytics
              </button>
            </div>
            <div className="mt-4 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="month" stroke="#9499AD" fontSize={12} />
                  <YAxis stroke="#9499AD" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#12141B',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="income" name="Income" fill="#10B981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="expense" name="Expenses" fill="#7C3AED" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {widgetOrder.includes('category_breakdown') && (
          <div className="lg:col-span-4 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <h2 className="text-sm font-semibold">Category Breakdown</h2>
            <p className="text-xs text-[var(--brand-text-muted)]">Selected period outflows</p>
            {categoryBreakdown.length === 0 ? (
              <div className="flex h-64 flex-col items-center justify-center text-center">
                <p className="text-xs text-[var(--brand-text-muted)]">No expenses recorded in this period.</p>
                <button
                  type="button"
                  onClick={() => setTxModalOpen(true)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3.5 py-2 text-xs font-medium text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Log First Expense
                </button>
              </div>
            ) : (
              <>
                <div className="mt-3 h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryBreakdown}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={48}
                        outerRadius={74}
                        paddingAngle={3}
                      >
                        {categoryBreakdown.map((entry, idx) => (
                          <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#12141B',
                          border: '1px solid rgba(255,255,255,0.1)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 space-y-1.5">
                  {categoryBreakdown.slice(0, 4).map((c) => (
                    <div key={c.name} className="flex items-center justify-between text-xs">
                      <span className="truncate text-[var(--brand-text-muted)]">{c.name}</span>
                      <span className="font-mono-num font-medium">{formatAmount(c.minor)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Spending Trend + Budget Utilization */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {widgetOrder.includes('spending_trend') && (
          <div className="lg:col-span-7 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <h2 className="text-sm font-semibold">Daily Spending Velocity</h2>
            <p className="text-xs text-[var(--brand-text-muted)]">14-day outflow trend</p>
            <div className="mt-4 h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="day" stroke="#9499AD" fontSize={11} />
                  <YAxis stroke="#9499AD" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#12141B',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="spend"
                    stroke="#8B5CF6"
                    fill="rgba(124, 58, 237, 0.2)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {widgetOrder.includes('budget_utilization') && (
          <div className="lg:col-span-5 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Budget Utilization</h2>
              <button
                type="button"
                onClick={() => navigate('/budgets')}
                className="text-xs font-medium text-[var(--brand-accent)] hover:underline"
              >
                Manage
              </button>
            </div>
            <div className="mt-4 space-y-4">
              {budgets.length === 0 ? (
                <p className="py-10 text-center text-xs text-[var(--brand-text-muted)]">
                  No budgets configured yet. Set category limits to track progress.
                </p>
              ) : (
                budgets.slice(0, 4).map((b) => {
                  const spent = safeSum(
                    transactions
                      .filter(
                        (t) =>
                          t.type === 'expense' &&
                          t.date.startsWith(currentMonthKey) &&
                          (!b.categoryId || t.categoryId === b.categoryId)
                      )
                      .map((t) => t.amountMinor)
                  );
                  const cap = b.limitMinor + (b.rolloverMinor || 0);
                  const pct = Math.min(100, Math.round((spent / Math.max(1, cap)) * 100));
                  const barColor =
                    spent > cap ? 'bg-rose-500' : pct >= 75 ? 'bg-amber-500' : 'bg-emerald-500';
                  return (
                    <div key={b.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium truncate">{b.name}</span>
                        <span className="font-mono-num text-[var(--brand-text-muted)]">
                          {formatAmount(spent)} / {formatAmount(cap)}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                        <div className={`h-full ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Operational Row: Recent Transactions, Upcoming Bills, Savings Goals */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {widgetOrder.includes('recent_transactions') && (
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Recent Transactions</h2>
              <button
                type="button"
                onClick={() => navigate('/transactions')}
                className="text-xs font-medium text-[var(--brand-accent)] hover:underline"
              >
                All Entries
              </button>
            </div>
            <div className="mt-4 divide-y divide-white/5">
              {filteredTxs.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--brand-text-muted)]">No entries in selected range.</p>
              ) : (
                filteredTxs.slice(0, 6).map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="min-w-0 pr-3">
                      <p className="truncate font-medium text-[var(--brand-text)]">{tx.title}</p>
                      <p className="text-[11px] text-[var(--brand-text-muted)]">
                        {tx.date} · {tx.type}
                      </p>
                    </div>
                    <span
                      className={`font-mono-num font-medium whitespace-nowrap ${
                        tx.type === 'income' || tx.type === 'refund'
                          ? 'text-emerald-400'
                          : tx.type === 'transfer'
                          ? 'text-sky-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {tx.type === 'income' || tx.type === 'refund' ? '+' : tx.type === 'expense' ? '-' : ''}
                      {formatAmount(tx.amountMinor)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {widgetOrder.includes('upcoming_bills') && (
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Upcoming Bills & Schedules</h2>
              <button
                type="button"
                onClick={() => navigate('/recurring')}
                className="text-xs font-medium text-[var(--brand-accent)] hover:underline"
              >
                Schedules
              </button>
            </div>
            <div className="mt-4 divide-y divide-white/5">
              {upcomingBills.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--brand-text-muted)]">No upcoming bills scheduled.</p>
              ) : (
                upcomingBills.map((r) => (
                  <div key={r.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="min-w-0 pr-3">
                      <p className="truncate font-medium">{r.title}</p>
                      <p className="text-[11px] text-[var(--brand-text-muted)]">
                        Due {r.nextRunDate} · {r.frequency}
                      </p>
                    </div>
                    <span className="font-mono-num font-medium">{formatAmount(r.amountMinor)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {widgetOrder.includes('savings_goals') && (
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Savings Goals</h2>
              <button
                type="button"
                onClick={() => navigate('/savings')}
                className="text-xs font-medium text-[var(--brand-accent)] hover:underline"
              >
                Goals
              </button>
            </div>
            <div className="mt-4 space-y-4">
              {goals.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--brand-text-muted)]">No savings goals added yet.</p>
              ) : (
                goals.slice(0, 4).map((g) => {
                  const pct = Math.min(100, Math.round((g.currentMinor / Math.max(1, g.targetMinor)) * 100));
                  return (
                    <div key={g.id} className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium truncate">{g.name}</span>
                        <span className="font-mono-num text-[var(--brand-text-muted)]">{pct}%</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                        <div className="h-full bg-[var(--brand-primary)]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Spending Heatmap, Quiet Leak Radar & Financial Calendar */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {widgetOrder.includes('spending_heatmap') && (
          <div className="lg:col-span-5 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <h2 className="text-sm font-semibold">28-Day Spending Heatmap</h2>
            <p className="text-xs text-[var(--brand-text-muted)]">Daily expense intensity</p>
            <div className="mt-4 grid grid-cols-7 gap-2">
              {heatmapDays.map((d) => {
                const bg =
                  d.intensity === 0
                    ? 'bg-white/5'
                    : d.intensity === 1
                    ? 'bg-violet-900/50'
                    : d.intensity === 2
                    ? 'bg-violet-700/70'
                    : d.intensity === 3
                    ? 'bg-violet-600'
                    : 'bg-violet-400';
                return (
                  <div
                    key={d.ymd}
                    title={`${d.label}: ${formatAmount(d.spent)}`}
                    className={`flex h-9 items-center justify-center rounded-lg border border-white/5 font-mono-num text-[10px] ${bg}`}
                  >
                    {d.ymd.slice(8)}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {widgetOrder.includes('quiet_leak_radar') && (
          <div className="lg:col-span-4 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Quiet Leak Radar</h2>
              <button
                type="button"
                onClick={() => navigate('/intelligence')}
                className="text-xs font-medium text-[var(--brand-accent)] hover:underline"
              >
                Inspect
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {quietLeaks.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--brand-text-muted)]">
                  No recurring micro-leaks detected across recent history.
                </p>
              ) : (
                quietLeaks.map((leak) => (
                  <div key={leak.id} className="border-b border-white/5 pb-3 last:border-0">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium truncate">{leak.label}</span>
                      <span className="font-mono-num text-amber-400">{formatAmount(leak.totalMinor)}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--brand-text-muted)]">{leak.reason}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {widgetOrder.includes('financial_calendar') && (
          <div className="lg:col-span-3 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-[var(--brand-accent)]" />
              <h2 className="text-sm font-semibold">Financial Calendar</h2>
            </div>
            <div className="mt-4 space-y-2.5 text-xs">
              {upcomingBills.slice(0, 3).map((b) => (
                <div key={b.id} className="flex items-center justify-between">
                  <span className="font-mono-num text-[var(--brand-text-muted)]">{b.nextRunDate}</span>
                  <span className="truncate px-2">{b.title}</span>
                  <span className="font-mono-num">{formatAmount(b.amountMinor)}</span>
                </div>
              ))}
              {goals.slice(0, 2).map((g) => (
                <div key={g.id} className="flex items-center justify-between">
                  <span className="font-mono-num text-[var(--brand-text-muted)]">{g.targetDate}</span>
                  <span className="truncate px-2">Goal: {g.name}</span>
                  <span className="font-mono-num text-emerald-400">{formatAmount(g.targetMinor)}</span>
                </div>
              ))}
              {upcomingBills.length === 0 && goals.length === 0 && (
                <p className="py-6 text-center text-xs text-[var(--brand-text-muted)]">No upcoming dates scheduled.</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Monthly Wrapped Modal */}
      {wrappedOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setWrappedOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[var(--brand-surface)] p-6 shadow-2xl"
          >
            <h3 className="font-display text-xl font-semibold">
              {format(new Date(), 'MMMM yyyy')} Financial Wrapped
            </h3>
            <p className="mt-1 text-xs text-[var(--brand-text-muted)]">
              Summary computed directly from your verified Firestore ledger.
            </p>
            <div className="mt-5 space-y-3 divide-y divide-white/10 text-sm">
              <div className="flex justify-between pt-2">
                <span className="text-[var(--brand-text-muted)]">Total Income</span>
                <span className="font-mono-num font-semibold text-emerald-400">{formatAmount(incomeMinor)}</span>
              </div>
              <div className="flex justify-between pt-3">
                <span className="text-[var(--brand-text-muted)]">Net Expenses</span>
                <span className="font-mono-num font-semibold text-rose-400">{formatAmount(expenseMinor)}</span>
              </div>
              <div className="flex justify-between pt-3">
                <span className="text-[var(--brand-text-muted)]">Top Outflow Category</span>
                <span className="font-medium">{categoryBreakdown[0]?.name || 'None recorded'}</span>
              </div>
              <div className="flex justify-between pt-3">
                <span className="text-[var(--brand-text-muted)]">Savings Rate</span>
                <span className="font-mono-num font-semibold text-[var(--brand-accent)]">{savingsRatePct}%</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setWrappedOpen(false)}
              className="mt-6 w-full rounded-xl bg-[var(--brand-primary)] py-2.5 text-sm font-medium text-white"
            >
              Close Summary
            </button>
          </div>
        </div>
      )}

      {txModalOpen && <TransactionModal open={txModalOpen} onClose={() => setTxModalOpen(false)} />}
    </div>
  );
};
