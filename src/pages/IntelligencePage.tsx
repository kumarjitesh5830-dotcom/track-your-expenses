import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Trash2, Save } from 'lucide-react';
import { useFinanceData } from '../providers/FinanceDataProvider';
import { useToast } from '../components/ui/Toast';
import {
  analyzeMoneyDna,
  buildCashflowWeather,
  buildFinancialMemoryTimeline,
  computeLifeRunway,
  detectGoalCollisions,
  detectQuietLeaks,
  simulateFutureReplay,
  simulatePurchaseShadow,
} from '../services/intelligenceEngine';
import { fromMinorUnits, safeSum, toMinorUnits } from '../utils/money';

type IntelligenceTab =
  | 'purchase_shadow'
  | 'money_dna'
  | 'quiet_leaks'
  | 'future_replay'
  | 'spending_friction'
  | 'goal_collision'
  | 'cashflow_weather'
  | 'memory_timeline'
  | 'subscription_drift'
  | 'life_runway';

const TABS: Array<{ id: IntelligenceTab; label: string }> = [
  { id: 'purchase_shadow', label: 'Purchase Shadow' },
  { id: 'money_dna', label: 'Money DNA' },
  { id: 'quiet_leaks', label: 'Quiet Leak Radar' },
  { id: 'future_replay', label: 'Future Replay' },
  { id: 'spending_friction', label: 'Spending Friction' },
  { id: 'goal_collision', label: 'Goal Collision' },
  { id: 'cashflow_weather', label: 'Cashflow Weather' },
  { id: 'memory_timeline', label: 'Memory Timeline' },
  { id: 'subscription_drift', label: 'Subscription Drift' },
  { id: 'life_runway', label: 'Life Runway' },
];

export const IntelligencePage: React.FC = () => {
  const {
    accounts,
    categories,
    transactions,
    budgets,
    goals,
    recurring,
    scenarios,
    preferences,
    totalBalanceMinor,
    formatAmount,
    updatePreferences,
    addScenario,
    removeScenario,
  } = useFinanceData();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<IntelligenceTab>('purchase_shadow');

  // Purchase Shadow state
  const [shadowInput, setShadowInput] = useState('15000');
  const shadowMinor = toMinorUnits(shadowInput || '0', preferences.currency);
  const shadowResult = useMemo(
    () => simulatePurchaseShadow(shadowMinor, accounts, transactions, budgets, goals),
    [shadowMinor, accounts, transactions, budgets, goals]
  );

  // Money DNA
  const dna = useMemo(() => analyzeMoneyDna(transactions, categories), [transactions, categories]);

  // Quiet Leaks
  const leaks = useMemo(() => detectQuietLeaks(transactions, recurring, categories), [transactions, recurring, categories]);

  // Future Replay state
  const [scnName, setScnName] = useState('Save ₹2,000 Extra / Month');
  const [extraSaveInput, setExtraSaveInput] = useState('2000');
  const [expenseDeltaInput, setExpenseDeltaInput] = useState('0');
  const [returnPct, setReturnPct] = useState('8');
  const [horizonMonths, setHorizonMonths] = useState('24');

  const avgMonthlyNetMinor = useMemo(() => {
    const inc = safeSum(transactions.filter((t) => t.type === 'income').map((t) => t.amountMinor));
    const exp = safeSum(transactions.filter((t) => t.type === 'expense').map((t) => t.amountMinor));
    return Math.round((inc - exp) / 3);
  }, [transactions]);

  const replaySeries = useMemo(() => {
    const pts = simulateFutureReplay(
      totalBalanceMinor,
      avgMonthlyNetMinor,
      toMinorUnits(extraSaveInput || '0', preferences.currency),
      toMinorUnits(expenseDeltaInput || '0', preferences.currency),
      Math.round((parseFloat(returnPct || '0') || 0) * 100),
      Math.max(3, Math.min(120, parseInt(horizonMonths || '24', 10) || 24))
    );
    return pts.map((p) => ({
      label: p.label,
      baseline: fromMinorUnits(p.baselineMinor, preferences.currency),
      scenario: fromMinorUnits(p.scenarioMinor, preferences.currency),
    }));
  }, [totalBalanceMinor, avgMonthlyNetMinor, extraSaveInput, expenseDeltaInput, returnPct, horizonMonths, preferences.currency]);

  // Spending Friction state
  const [frictionThreshInput, setFrictionThreshInput] = useState(
    String(fromMinorUnits(preferences.frictionThresholdMinor, preferences.currency))
  );
  const [frictionHours, setFrictionHours] = useState(String(preferences.frictionCoolingHours));

  // Goal Collision
  const collisions = useMemo(() => detectGoalCollisions(goals, recurring, transactions), [goals, recurring, transactions]);

  // Cashflow Weather
  const weatherSeries = useMemo(() => {
    const raw = buildCashflowWeather(totalBalanceMinor, transactions, recurring);
    return raw.map((d) => ({
      label: d.label,
      kind: d.kind,
      actualBalance: d.kind === 'actual' ? fromMinorUnits(d.projectedBalanceMinor, preferences.currency) : null,
      estimatedBalance: d.kind === 'estimate' ? fromMinorUnits(d.projectedBalanceMinor, preferences.currency) : null,
    }));
  }, [totalBalanceMinor, transactions, recurring, preferences.currency]);

  // Memory Timeline
  const timeline = useMemo(
    () => buildFinancialMemoryTimeline(transactions, goals, accounts),
    [transactions, goals, accounts]
  );

  // Subscription Drift
  const subscriptions = useMemo(
    () => recurring.filter((r) => r.kind === 'subscription'),
    [recurring]
  );
  const monthlySubCostMinor = useMemo(
    () =>
      safeSum(
        subscriptions
          .filter((s) => s.active)
          .map((s) => (s.frequency === 'yearly' ? Math.round(s.amountMinor / 12) : s.amountMinor))
      ),
    [subscriptions]
  );

  // Life Runway
  const [essentialInput, setEssentialInput] = useState(
    String(fromMinorUnits(preferences.essentialMonthlyMinor, preferences.currency))
  );
  const liquidMinor = useMemo(
    () => safeSum(accounts.filter((a) => !a.isArchived && a.type !== 'credit_card').map((a) => a.currentBalanceMinor)),
    [accounts]
  );
  const essentialMinor = toMinorUnits(essentialInput || '0', preferences.currency);
  const runway = useMemo(() => computeLifeRunway(liquidMinor, essentialMinor), [liquidMinor, essentialMinor]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold">Explainable Financial Intelligence</h2>
        <p className="text-xs text-[var(--brand-text-muted)]">
          Rule-based analytical models derived strictly from your real ledger, budgets, goals, and recurring rules.
        </p>
      </div>

      {/* Horizontal Module Selector */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id
                ? 'bg-[var(--brand-primary)] text-white'
                : 'text-[var(--brand-text-muted)] hover:bg-white/5 hover:text-[var(--brand-text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Module Workspace */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-6">
        {tab === 'purchase_shadow' && (
          <div className="space-y-6">
            <div className="max-w-sm">
              <h3 className="text-base font-semibold">Purchase Shadow Simulator</h3>
              <p className="mt-1 text-xs text-[var(--brand-text-muted)]">
                Preview the downstream balance, budget, goal delay, and 5-year opportunity cost before spending.
              </p>
              <label className="mt-4 block text-xs text-[var(--brand-text-muted)]">
                Simulated Purchase Amount ({preferences.currency})
              </label>
              <input
                type="number"
                min="0"
                step="100"
                value={shadowInput}
                onChange={(e) => setShadowInput(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 py-2.5 font-mono-num text-base"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 border-t border-white/10 pt-5">
              <div>
                <p className="text-xs text-[var(--brand-text-muted)]">Liquid Balance After</p>
                <p className={`mt-1 font-mono-num text-xl font-semibold ${shadowResult.postPurchaseLiquidMinor < 0 ? 'text-rose-400' : 'text-[var(--brand-text)]'}`}>
                  {formatAmount(shadowResult.postPurchaseLiquidMinor)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--brand-text-muted)]">Monthly Budget Impact</p>
                <p className="mt-1 font-mono-num text-xl font-semibold">{shadowResult.monthlyBudgetImpactPct}%</p>
              </div>
              <div>
                <p className="text-xs text-[var(--brand-text-muted)]">Estimated Goal Delay</p>
                <p className="mt-1 font-mono-num text-xl font-semibold">{shadowResult.goalDelayDays} days</p>
              </div>
              <div>
                <p className="text-xs text-[var(--brand-text-muted)]">5-Year Opportunity Cost (9% p.a.)</p>
                <p className="mt-1 font-mono-num text-xl font-semibold text-amber-400">
                  {formatAmount(shadowResult.opportunityCost5YrMinor)}
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--brand-text-muted)]">{shadowResult.explanation}</p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 border-t border-white/10 pt-5">
              {shadowResult.alternatives.map((alt) => (
                <div key={alt.label} className="rounded-xl border border-white/10 p-4 text-xs">
                  <p className="font-semibold">{alt.label}</p>
                  <p className="mt-1 font-mono-num text-sm">Spend: {formatAmount(alt.amountMinor)}</p>
                  <p className="mt-0.5 font-mono-num text-emerald-400">Preserves: {formatAmount(alt.savedMinor)}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'money_dna' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4 border-b border-white/10 pb-5">
              <div>
                <p className="text-xs text-[var(--brand-text-muted)]">Behavioral Archetype</p>
                <p className="mt-1 text-lg font-semibold text-[var(--brand-accent)]">{dna.archetype}</p>
              </div>
              <div>
                <p className="text-xs text-[var(--brand-text-muted)]">Consistency Score</p>
                <p className="mt-1 font-mono-num text-lg font-semibold">{dna.consistencyScore} / 100</p>
              </div>
              <div>
                <p className="text-xs text-[var(--brand-text-muted)]">Historical Savings Rate</p>
                <p className="mt-1 font-mono-num text-lg font-semibold">{dna.savingsRatePct}%</p>
              </div>
              <div>
                <p className="text-xs text-[var(--brand-text-muted)]">Weekend Spend Share</p>
                <p className="mt-1 font-mono-num text-lg font-semibold">{dna.weekendSpendSharePct}%</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="space-y-2.5">
                <h4 className="text-sm font-semibold">Explainable Findings</h4>
                {dna.narratives.map((n, i) => (
                  <p key={i} className="text-xs leading-relaxed text-[var(--brand-text-muted)]">
                    · {n}
                  </p>
                ))}
              </div>
              <div className="space-y-2.5">
                <h4 className="text-sm font-semibold">Dominant Category Allocation</h4>
                {dna.topCategories.map((c) => (
                  <div key={c.name} className="flex items-center justify-between text-xs">
                    <span>{c.name}</span>
                    <span className="font-mono-num text-[var(--brand-text-muted)]">
                      {formatAmount(c.totalMinor)} ({c.sharePct}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'quiet_leaks' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold">Quiet Leak Radar (90-Day Audit)</h3>
            {leaks.length === 0 ? (
              <p className="py-8 text-xs text-[var(--brand-text-muted)]">
                No repeated discretionary micro-leaks or subscription clusters detected yet.
              </p>
            ) : (
              <div className="divide-y divide-white/10">
                {leaks.map((l) => (
                  <div key={l.id} className="py-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold">{l.label}</p>
                        <p className="text-xs text-[var(--brand-text-muted)]">{l.reason}</p>
                      </div>
                      <div className="text-right font-mono-num text-xs">
                        <p className="font-semibold text-amber-400">{formatAmount(l.totalMinor)} recent</p>
                        <p className="text-[var(--brand-text-muted)]">~{formatAmount(l.annualizedMinor)} / yr</p>
                      </div>
                    </div>
                    {l.supportingTransactions.length > 0 && (
                      <div className="pt-1 text-[11px] text-[var(--brand-text-muted)]">
                        Supporting entries:{' '}
                        {l.supportingTransactions
                          .slice(0, 4)
                          .map((t) => `${t.date} ${t.title} (${formatAmount(t.amountMinor)})`)
                          .join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'future_replay' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Scenario Label</label>
                <input
                  type="text"
                  value={scnName}
                  onChange={(e) => setScnName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Extra Monthly Save</label>
                <input
                  type="number"
                  value={extraSaveInput}
                  onChange={(e) => setExtraSaveInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Monthly Expense Delta</label>
                <input
                  type="number"
                  value={expenseDeltaInput}
                  onChange={(e) => setExpenseDeltaInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Est. Annual Return (%)</label>
                <input
                  type="number"
                  value={returnPct}
                  onChange={(e) => setReturnPct(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-xs"
                />
              </div>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="block text-xs text-[var(--brand-text-muted)]">Months</label>
                  <input
                    type="number"
                    min="3"
                    max="120"
                    value={horizonMonths}
                    onChange={(e) => setHorizonMonths(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await addScenario({
                      name: scnName || 'Custom Simulation',
                      extraMonthlySaveMinor: toMinorUnits(extraSaveInput || '0', preferences.currency),
                      expenseDeltaMinor: toMinorUnits(expenseDeltaInput || '0', preferences.currency),
                      annualReturnBps: Math.round((parseFloat(returnPct || '0') || 0) * 100),
                      horizonMonths: parseInt(horizonMonths || '24', 10) || 24,
                    });
                    pushToast({ kind: 'success', title: 'Scenario saved to Firestore' });
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-[var(--brand-primary)] px-3 py-2 text-xs font-medium text-white shrink-0"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save
                </button>
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={replaySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="label" stroke="#9499AD" fontSize={11} />
                  <YAxis stroke="#9499AD" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#12141B', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', fontSize: '12px' }} />
                  <Line type="monotone" dataKey="baseline" name="Current Baseline" stroke="#64748B" strokeDasharray="4 4" dot={false} />
                  <Line type="monotone" dataKey="scenario" name="Simulated Path" stroke="#8B5CF6" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <p className="text-[11px] text-[var(--brand-text-muted)]">
              Projection assumes constant monthly contributions and compound rate; not a guaranteed market forecast.
            </p>

            {scenarios.length > 0 && (
              <div className="border-t border-white/10 pt-4 space-y-2">
                <p className="text-xs font-semibold">Saved Scenarios</p>
                {scenarios.map((s) => (
                  <div key={s.id} className="flex items-center justify-between text-xs py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setScnName(s.name);
                        setExtraSaveInput(String(fromMinorUnits(s.extraMonthlySaveMinor, preferences.currency)));
                        setExpenseDeltaInput(String(fromMinorUnits(s.expenseDeltaMinor, preferences.currency)));
                        setReturnPct(String(s.annualReturnBps / 100));
                        setHorizonMonths(String(s.horizonMonths));
                      }}
                      className="font-medium text-[var(--brand-accent)] hover:underline"
                    >
                      {s.name} ({s.horizonMonths} mo)
                    </button>
                    <button type="button" onClick={() => removeScenario(s.id)} className="text-[var(--brand-text-muted)] hover:text-rose-400">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'spending_friction' && (
          <div className="max-w-lg space-y-4">
            <h3 className="text-base font-semibold">Spending Friction Guardrails</h3>
            <p className="text-xs text-[var(--brand-text-muted)]">
              Optional mindfulness prompt triggered in the transaction form when an expense exceeds your threshold. Never blocks legitimate spending.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">
                  Threshold ({preferences.currency}, 0 to disable)
                </label>
                <input
                  type="number"
                  min="0"
                  value={frictionThreshInput}
                  onChange={(e) => setFrictionThreshInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Cooling-Off Reminder (Hours)</label>
                <input
                  type="number"
                  min="0"
                  max="720"
                  value={frictionHours}
                  onChange={(e) => setFrictionHours(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-sm"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await updatePreferences({
                  frictionThresholdMinor: toMinorUnits(frictionThreshInput || '0', preferences.currency),
                  frictionCoolingHours: Math.max(0, parseInt(frictionHours || '24', 10) || 24),
                });
                pushToast({ kind: 'success', title: 'Spending friction preferences updated' });
              }}
              className="rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
            >
              Save Friction Rules
            </button>
          </div>
        )}

        {tab === 'goal_collision' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold">Goal Collision Detector</h3>
            {collisions.length === 0 ? (
              <p className="py-6 text-xs text-[var(--brand-text-muted)]">
                Add active savings goals to test cashflow capacity against upcoming bills.
              </p>
            ) : (
              <div className="divide-y divide-white/10">
                {collisions.map((c) => (
                  <div key={c.goalId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                    <div>
                      <p className="font-semibold text-sm">{c.goalName}</p>
                      <p className="mt-0.5 text-[var(--brand-text-muted)]">{c.explanation}</p>
                    </div>
                    <div className="text-right font-mono-num">
                      <p className="font-semibold">{formatAmount(c.requiredMonthlyMinor)} / mo needed</p>
                      <p
                        className={
                          c.severity === 'conflict'
                            ? 'text-rose-400'
                            : c.severity === 'tight'
                            ? 'text-amber-400'
                            : 'text-emerald-400'
                        }
                      >
                        {c.severity === 'conflict' ? 'Capacity Conflict' : c.severity === 'tight' ? 'Tight Margin' : 'Healthy Pace'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'cashflow_weather' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">Cashflow Weather (14-Day Actual vs 30-Day Estimate)</h3>
                <p className="text-xs text-[var(--brand-text-muted)]">
                  Green line shows historical actual balance; dashed violet shows projected recurring schedule impact.
                </p>
              </div>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={weatherSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                  <XAxis dataKey="label" stroke="#9499AD" fontSize={11} />
                  <YAxis stroke="#9499AD" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#12141B', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', fontSize: '12px' }} />
                  <Area type="monotone" dataKey="actualBalance" name="Historical Actual" stroke="#10B981" fill="rgba(16,185,129,0.18)" connectNulls={false} />
                  <Area type="monotone" dataKey="estimatedBalance" name="Projected Estimate" stroke="#8B5CF6" strokeDasharray="5 5" fill="rgba(124,58,237,0.15)" connectNulls={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {tab === 'memory_timeline' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold">Financial Memory Timeline</h3>
            {timeline.length === 0 ? (
              <p className="py-6 text-xs text-[var(--brand-text-muted)]">Milestones will appear automatically as you record entries and achieve goals.</p>
            ) : (
              <div className="space-y-4 border-l border-white/15 pl-5 ml-2">
                {timeline.map((ev) => (
                  <div key={ev.id} className="relative">
                    <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--brand-primary)]" />
                    <p className="font-mono-num text-[11px] text-[var(--brand-text-muted)]">{ev.date}</p>
                    <p className="text-sm font-semibold">{ev.title}</p>
                    <p className="text-xs text-[var(--brand-text-muted)]">{ev.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'subscription_drift' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">Subscription Drift Monitor</h3>
                <p className="text-xs text-[var(--brand-text-muted)]">
                  Estimated monthly commitment: <span className="font-mono-num font-semibold">{formatAmount(monthlySubCostMinor)}</span> · Annualized:{' '}
                  <span className="font-mono-num font-semibold">{formatAmount(monthlySubCostMinor * 12)}</span>
                </p>
              </div>
            </div>
            {subscriptions.length === 0 ? (
              <p className="py-6 text-xs text-[var(--brand-text-muted)]">No recurring subscriptions tracked yet.</p>
            ) : (
              <div className="divide-y divide-white/10">
                {subscriptions.map((s) => (
                  <div key={s.id} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <p className="font-medium text-sm">{s.title}</p>
                      <p className="text-[var(--brand-text-muted)]">
                        Next renewal: {s.nextRunDate} · {s.frequency} · {s.active ? 'Active' : 'Paused'}
                      </p>
                    </div>
                    <span className="font-mono-num font-semibold">{formatAmount(s.amountMinor)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'life_runway' && (
          <div className="max-w-lg space-y-5">
            <div>
              <h3 className="text-base font-semibold">Life Runway Estimator</h3>
              <p className="mt-1 text-xs text-[var(--brand-text-muted)]">
                Calculates survival runway from your non-credit liquid balances ({formatAmount(liquidMinor)}) and essential monthly baseline.
              </p>
            </div>
            <div className="flex items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs text-[var(--brand-text-muted)]">
                  Essential Monthly Burn ({preferences.currency})
                </label>
                <input
                  type="number"
                  min="1"
                  value={essentialInput}
                  onChange={(e) => setEssentialInput(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-sm"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  await updatePreferences({ essentialMonthlyMinor: essentialMinor });
                  pushToast({ kind: 'success', title: 'Essential monthly baseline saved' });
                }}
                className="rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
              >
                Save Baseline
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/20 p-5">
              <p className="text-xs text-[var(--brand-text-muted)]">Estimated Financial Runway</p>
              <p className="mt-2 font-mono-num text-3xl font-semibold text-[var(--brand-accent)]">
                {runway.isInfinite ? 'Unbounded' : `${runway.months} months, ${runway.days} days`}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
