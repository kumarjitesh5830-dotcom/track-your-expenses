import { addMonths, differenceInCalendarDays, format, parseISO, subDays } from 'date-fns';
import type {
  Account,
  Budget,
  Category,
  RecurringPayment,
  SavingsGoal,
  Transaction,
} from '../types/finance';
import { computeNextRecurringDate } from './firestoreService';
import { ratioBps, safeSum } from '../utils/money';

export interface PurchaseShadowResult {
  amountMinor: number;
  currentLiquidMinor: number;
  postPurchaseLiquidMinor: number;
  monthlyBudgetImpactPct: number;
  goalDelayDays: number;
  opportunityCost5YrMinor: number;
  alternatives: Array<{ label: string; amountMinor: number; savedMinor: number }>;
  explanation: string;
}

export function simulatePurchaseShadow(
  purchaseAmountMinor: number,
  accounts: Account[],
  transactions: Transaction[],
  budgets: Budget[],
  goals: SavingsGoal[]
): PurchaseShadowResult {
  const liquidMinor = safeSum(
    accounts.filter((a) => !a.isArchived && a.type !== 'credit_card').map((a) => a.currentBalanceMinor)
  );
  const postPurchaseLiquidMinor = liquidMinor - purchaseAmountMinor;

  const currentMonth = format(new Date(), 'yyyy-MM');
  const monthIncome = safeSum(
    transactions.filter((t) => t.date.startsWith(currentMonth) && t.type === 'income').map((t) => t.amountMinor)
  );
  const monthExpense = safeSum(
    transactions.filter((t) => t.date.startsWith(currentMonth) && t.type === 'expense').map((t) => t.amountMinor)
  );

  const totalMonthlyLimit = safeSum(
    budgets.filter((b) => b.period === 'monthly').map((b) => b.limitMinor + (b.rolloverMinor || 0))
  );
  const monthlyBudgetImpactPct =
    totalMonthlyLimit > 0 ? Math.round((purchaseAmountMinor / totalMonthlyLimit) * 1000) / 10 : 0;

  const avgMonthlySurplus = Math.max(1, monthIncome - monthExpense);
  const activeGoals = goals.filter((g) => g.currentMinor < g.targetMinor);
  const goalDelayDays =
    activeGoals.length > 0 && avgMonthlySurplus > 0
      ? Math.round((purchaseAmountMinor / avgMonthlySurplus) * 30)
      : 0;

  // Compounded opportunity cost at 9% annual over 5 years
  const opportunityCost5YrMinor = Math.round(purchaseAmountMinor * 1.09 ** 5);

  const alternatives = [
    { label: '75% Value Alternative', amountMinor: Math.round(purchaseAmountMinor * 0.75), savedMinor: Math.round(purchaseAmountMinor * 0.25) },
    { label: '50% Budget Alternative', amountMinor: Math.round(purchaseAmountMinor * 0.5), savedMinor: Math.round(purchaseAmountMinor * 0.5) },
    { label: 'Deferred 30-Day Wait', amountMinor: 0, savedMinor: purchaseAmountMinor },
  ];

  const explanation =
    postPurchaseLiquidMinor < 0
      ? 'This purchase exceeds your current non-credit liquid balances and would require credit or borrowing.'
      : totalMonthlyLimit > 0 && monthlyBudgetImpactPct > 25
      ? `Absorbs ${monthlyBudgetImpactPct}% of your configured monthly budget capacity.`
      : 'Fits within current liquid reserves; verify against your active goal timeline below.';

  return {
    amountMinor: purchaseAmountMinor,
    currentLiquidMinor: liquidMinor,
    postPurchaseLiquidMinor,
    monthlyBudgetImpactPct,
    goalDelayDays,
    opportunityCost5YrMinor,
    alternatives,
    explanation,
  };
}

export interface MoneyDnaProfile {
  archetype: string;
  consistencyScore: number;
  savingsRatePct: number;
  weekendSpendSharePct: number;
  topCategories: Array<{ name: string; sharePct: number; totalMinor: number }>;
  monthOverMonthDeltaPct: number;
  narratives: string[];
}

export function analyzeMoneyDna(
  transactions: Transaction[],
  categories: Category[]
): MoneyDnaProfile {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const expenses = transactions.filter((t) => t.type === 'expense');
  const incomes = transactions.filter((t) => t.type === 'income');
  const refunds = transactions.filter((t) => t.type === 'refund');

  const totalIncome = safeSum(incomes.map((t) => t.amountMinor));
  const netExpense = Math.max(0, safeSum(expenses.map((t) => t.amountMinor)) - safeSum(refunds.map((t) => t.amountMinor)));
  const savingsRatePct = totalIncome > 0 ? Math.round(((totalIncome - netExpense) / totalIncome) * 100) : 0;

  // Weekend vs weekday spend
  let weekendMinor = 0;
  for (const tx of expenses) {
    const day = parseISO(tx.date).getDay();
    if (day === 0 || day === 6) weekendMinor += tx.amountMinor;
  }
  const totalGrossExp = safeSum(expenses.map((t) => t.amountMinor));
  const weekendSpendSharePct = totalGrossExp > 0 ? Math.round((weekendMinor / totalGrossExp) * 100) : 0;

  // Category distribution
  const catTotals = new Map<string, number>();
  for (const tx of expenses) {
    const name = (tx.categoryId && catMap.get(tx.categoryId)) || 'Uncategorized';
    catTotals.set(name, (catTotals.get(name) || 0) + tx.amountMinor);
  }
  const topCategories = Array.from(catTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, totalMinor]) => ({
      name,
      totalMinor,
      sharePct: totalGrossExp > 0 ? Math.round((totalMinor / totalGrossExp) * 100) : 0,
    }));

  // Month-over-month spend change
  const thisMonth = format(new Date(), 'yyyy-MM');
  const lastMonth = format(addMonths(new Date(), -1), 'yyyy-MM');
  const thisMoExp = safeSum(expenses.filter((t) => t.date.startsWith(thisMonth)).map((t) => t.amountMinor));
  const lastMoExp = safeSum(expenses.filter((t) => t.date.startsWith(lastMonth)).map((t) => t.amountMinor));
  const monthOverMonthDeltaPct = lastMoExp > 0 ? Math.round(((thisMoExp - lastMoExp) / lastMoExp) * 100) : 0;

  // Consistency score based on active days and variance
  const dayTotals = new Map<string, number>();
  for (const tx of expenses) {
    dayTotals.set(tx.date, (dayTotals.get(tx.date) || 0) + tx.amountMinor);
  }
  const vals = Array.from(dayTotals.values());
  let consistencyScore = 50;
  if (vals.length >= 3) {
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((a, b) => a + (b - avg) ** 2, 0) / vals.length;
    const cv = avg > 0 ? Math.sqrt(variance) / avg : 1;
    consistencyScore = Math.max(15, Math.min(98, Math.round(95 - cv * 30)));
  } else if (transactions.length === 0) {
    consistencyScore = 0;
  }

  let archetype = 'Balanced Allocator';
  if (transactions.length < 3) archetype = 'Establishing Baseline';
  else if (savingsRatePct >= 30) archetype = 'Disciplined Compounder';
  else if (weekendSpendSharePct >= 45) archetype = 'Weekend Lifestyle Spender';
  else if (consistencyScore >= 75) archetype = 'Steady Rhythm Manager';
  else if (savingsRatePct < 5 && totalIncome > 0) archetype = 'Cashflow Stretched';

  const narratives: string[] = [];
  if (transactions.length === 0) {
    narratives.push('Add transactions to unlock personalized Money DNA pattern diagnostics.');
  } else {
    narratives.push(
      totalIncome > 0
        ? `Across recorded history, you retain ${savingsRatePct}% of total income after expenses.`
        : 'Record income entries alongside expenses to calculate your exact net savings rate.'
    );
    if (topCategories[0]) {
      narratives.push(`${topCategories[0].name} represents ${topCategories[0].sharePct}% of total outflows.`);
    }
    if (weekendSpendSharePct > 35) {
      narratives.push(`${weekendSpendSharePct}% of your spending occurs on Saturdays and Sundays.`);
    }
    if (lastMoExp > 0) {
      narratives.push(
        monthOverMonthDeltaPct > 0
          ? `Current month spending is tracking ${monthOverMonthDeltaPct}% higher than last month.`
          : `Current month spending is ${Math.abs(monthOverMonthDeltaPct)}% lower than last month.`
      );
    }
  }

  return {
    archetype,
    consistencyScore,
    savingsRatePct,
    weekendSpendSharePct,
    topCategories,
    monthOverMonthDeltaPct,
    narratives,
  };
}

export interface QuietLeakInsight {
  id: string;
  label: string;
  reason: string;
  totalMinor: number;
  count: number;
  annualizedMinor: number;
  supportingTransactions: Transaction[];
}

export function detectQuietLeaks(
  transactions: Transaction[],
  recurring: RecurringPayment[],
  categories: Category[]
): QuietLeakInsight[] {
  const insights: QuietLeakInsight[] = [];
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const cutoff = format(subDays(new Date(), 90), 'yyyy-MM-dd');
  const recentExpenses = transactions.filter((t) => t.type === 'expense' && t.date >= cutoff);

  // 1. Repeated merchant / title micro-clusters (3+ occurrences)
  const merchantGroups = new Map<string, Transaction[]>();
  for (const tx of recentExpenses) {
    const key = (tx.merchant || tx.title).trim().toLowerCase();
    if (!key) continue;
    const list = merchantGroups.get(key) || [];
    list.push(tx);
    merchantGroups.set(key, list);
  }

  for (const [key, txs] of merchantGroups.entries()) {
    if (txs.length >= 3) {
      const total = safeSum(txs.map((t) => t.amountMinor));
      insights.push({
        id: `leak_merchant_${key}`,
        label: `Repeated spend at ${txs[0].merchant || txs[0].title}`,
        reason: `${txs.length} transactions in the last 90 days averaging ${Math.round(total / txs.length / 100)} units each.`,
        totalMinor: total,
        count: txs.length,
        annualizedMinor: total * 4,
        supportingTransactions: txs,
      });
    }
  }

  // 2. Non-essential category cluster
  const discGroups = new Map<string, Transaction[]>();
  for (const tx of recentExpenses) {
    if (!tx.categoryId) continue;
    const cat = catMap.get(tx.categoryId);
    if (cat && !cat.isEssential) {
      const list = discGroups.get(cat.id) || [];
      list.push(tx);
      discGroups.set(cat.id, list);
    }
  }

  for (const [catId, txs] of discGroups.entries()) {
    if (txs.length >= 4) {
      const total = safeSum(txs.map((t) => t.amountMinor));
      const catName = catMap.get(catId)?.name || 'Discretionary';
      insights.push({
        id: `leak_cat_${catId}`,
        label: `Frequent discretionary cluster: ${catName}`,
        reason: `${txs.length} non-essential entries recorded over the past 90 days.`,
        totalMinor: total,
        count: txs.length,
        annualizedMinor: total * 4,
        supportingTransactions: txs,
      });
    }
  }

  // 3. Active subscription drift
  const activeSubs = recurring.filter((r) => r.active && r.kind === 'subscription' && r.type === 'expense');
  if (activeSubs.length > 0) {
    const monthlySubs = safeSum(
      activeSubs.map((s) => {
        if (s.frequency === 'yearly') return Math.round(s.amountMinor / 12);
        if (s.frequency === 'weekly') return s.amountMinor * 4;
        if (s.frequency === 'daily') return s.amountMinor * 30;
        return s.amountMinor;
      })
    );
    const linkedTxs = recentExpenses.filter((t) => t.recurringId && activeSubs.some((s) => s.id === t.recurringId));
    insights.push({
      id: 'leak_subscriptions',
      label: `Active subscription load (${activeSubs.length} plans)`,
      reason: `Recurring subscriptions consume an estimated monthly baseline across ${activeSubs.map((s) => s.title).join(', ')}.`,
      totalMinor: monthlySubs,
      count: activeSubs.length,
      annualizedMinor: monthlySubs * 12,
      supportingTransactions: linkedTxs,
    });
  }

  return insights.sort((a, b) => b.annualizedMinor - a.annualizedMinor);
}

export interface FutureReplayPoint {
  monthIndex: number;
  label: string;
  baselineMinor: number;
  scenarioMinor: number;
}

export function simulateFutureReplay(
  startingBalanceMinor: number,
  monthlyBaselineNetMinor: number,
  extraMonthlySaveMinor: number,
  expenseDeltaMinor: number,
  annualReturnBps: number,
  horizonMonths: number
): FutureReplayPoint[] {
  const points: FutureReplayPoint[] = [];
  const monthlyRate = annualReturnBps / 10000 / 12;
  let baseline = startingBalanceMinor;
  let scenario = startingBalanceMinor;
  const now = new Date();

  for (let i = 0; i <= horizonMonths; i++) {
    points.push({
      monthIndex: i,
      label: format(addMonths(now, i), 'MMM yy'),
      baselineMinor: Math.round(baseline),
      scenarioMinor: Math.round(scenario),
    });
    baseline = baseline * (1 + monthlyRate) + monthlyBaselineNetMinor;
    scenario = scenario * (1 + monthlyRate) + (monthlyBaselineNetMinor + extraMonthlySaveMinor - expenseDeltaMinor);
  }
  return points;
}

export interface GoalCollision {
  goalId: string;
  goalName: string;
  requiredMonthlyMinor: number;
  availableMonthlyCapacityMinor: number;
  severity: 'conflict' | 'tight' | 'healthy';
  explanation: string;
}

export function detectGoalCollisions(
  goals: SavingsGoal[],
  recurring: RecurringPayment[],
  transactions: Transaction[]
): GoalCollision[] {
  const today = new Date();
  const currentMonth = format(today, 'yyyy-MM');
  const monthIncome = safeSum(
    transactions.filter((t) => t.date.startsWith(currentMonth) && t.type === 'income').map((t) => t.amountMinor)
  );
  const monthExpense = safeSum(
    transactions.filter((t) => t.date.startsWith(currentMonth) && t.type === 'expense').map((t) => t.amountMinor)
  );
  const upcomingBillsMinor = safeSum(
    recurring.filter((r) => r.active && r.type === 'expense').map((r) => r.amountMinor)
  );

  const estimatedCapacity = Math.max(0, monthIncome - Math.max(monthExpense, upcomingBillsMinor));
  const activeGoals = goals.filter((g) => g.currentMinor < g.targetMinor);
  const totalRequired = safeSum(
    activeGoals.map((g) => {
      const remaining = Math.max(0, g.targetMinor - g.currentMinor);
      const days = Math.max(1, differenceInCalendarDays(parseISO(g.targetDate), today));
      const months = Math.max(1, days / 30);
      return Math.round(remaining / months);
    })
  );

  return activeGoals.map((g) => {
    const remaining = Math.max(0, g.targetMinor - g.currentMinor);
    const days = Math.max(1, differenceInCalendarDays(parseISO(g.targetDate), today));
    const months = Math.max(1, days / 30);
    const requiredMonthlyMinor = Math.round(remaining / months);

    let severity: GoalCollision['severity'] = 'healthy';
    let explanation = 'Target pace aligns comfortably with current monthly cashflow capacity.';

    if (estimatedCapacity === 0 || totalRequired > estimatedCapacity * 1.15) {
      severity = 'conflict';
      explanation = `Combined active goals require ${Math.round(totalRequired / 100)}/mo against estimated surplus capacity of ${Math.round(estimatedCapacity / 100)}/mo.`;
    } else if (totalRequired > estimatedCapacity * 0.8) {
      severity = 'tight';
      explanation = 'Goals consume over 80% of projected monthly surplus alongside recurring obligations.';
    }

    return {
      goalId: g.id,
      goalName: g.name,
      requiredMonthlyMinor,
      availableMonthlyCapacityMinor: estimatedCapacity,
      severity,
      explanation,
    };
  });
}

export interface CashflowWeatherDay {
  date: string;
  label: string;
  kind: 'actual' | 'estimate';
  projectedBalanceMinor: number;
  inflowMinor: number;
  outflowMinor: number;
}

export function buildCashflowWeather(
  currentBalanceMinor: number,
  transactions: Transaction[],
  recurring: RecurringPayment[]
): CashflowWeatherDay[] {
  const days: CashflowWeatherDay[] = [];
  const today = new Date();
  const todayStr = format(today, 'yyyy-MM-dd');

  // Past 14 days actuals (reconstructed backward from current balance)
  const pastDays: CashflowWeatherDay[] = [];
  let runningBack = currentBalanceMinor;
  for (let i = 0; i < 14; i++) {
    const dt = subDays(today, i);
    const ymd = format(dt, 'yyyy-MM-dd');
    const dayTxs = transactions.filter((t) => t.date === ymd);
    const inflow = safeSum(dayTxs.filter((t) => t.type === 'income' || t.type === 'refund').map((t) => t.amountMinor));
    const outflow = safeSum(dayTxs.filter((t) => t.type === 'expense').map((t) => t.amountMinor));
    pastDays.unshift({
      date: ymd,
      label: format(dt, 'dd MMM'),
      kind: 'actual',
      projectedBalanceMinor: runningBack,
      inflowMinor: inflow,
      outflowMinor: outflow,
    });
    runningBack = runningBack - inflow + outflow;
  }
  days.push(...pastDays);

  // Next 30 days estimates using scheduled recurring entries
  const recSchedule = recurring
    .filter((r) => r.active)
    .map((r) => ({ ...r, cursorDate: r.nextRunDate }));

  let runningForward = currentBalanceMinor;
  for (let i = 1; i <= 30; i++) {
    const dt = new Date(today);
    dt.setDate(today.getDate() + i);
    const ymd = format(dt, 'yyyy-MM-dd');
    let inflow = 0;
    let outflow = 0;

    for (const item of recSchedule) {
      let guard = 0;
      while (item.cursorDate <= ymd && guard < 31) {
        if (item.cursorDate > todayStr && item.cursorDate === ymd) {
          if (item.type === 'income') inflow += item.amountMinor;
          else outflow += item.amountMinor;
        }
        item.cursorDate = computeNextRecurringDate(item.cursorDate, item.frequency, item.intervalDays);
        guard++;
      }
    }

    runningForward = runningForward + inflow - outflow;
    days.push({
      date: ymd,
      label: format(dt, 'dd MMM'),
      kind: 'estimate',
      projectedBalanceMinor: runningForward,
      inflowMinor: inflow,
      outflowMinor: outflow,
    });
  }

  return days;
}

export interface TimelineMemoryEvent {
  id: string;
  date: string;
  title: string;
  detail: string;
  kind: 'milestone' | 'goal' | 'ledger';
}

export function buildFinancialMemoryTimeline(
  transactions: Transaction[],
  goals: SavingsGoal[],
  accounts: Account[]
): TimelineMemoryEvent[] {
  const events: TimelineMemoryEvent[] = [];
  if (accounts.length > 0) {
    const earliestAcc = [...accounts].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    events.push({
      id: `mem_acc_${earliestAcc.id}`,
      date: earliestAcc.createdAt.slice(0, 10),
      title: `Established ${earliestAcc.name}`,
      detail: 'Opened primary financial tracking container.',
      kind: 'milestone',
    });
  }
  if (transactions.length > 0) {
    const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
    const first = sorted[0];
    events.push({
      id: `mem_first_tx_${first.id}`,
      date: first.date,
      title: `First recorded ledger entry: ${first.title}`,
      detail: `Started tracking ${first.type} activity.`,
      kind: 'ledger',
    });
    const biggestIncome = [...transactions]
      .filter((t) => t.type === 'income')
      .sort((a, b) => b.amountMinor - a.amountMinor)[0];
    if (biggestIncome) {
      events.push({
        id: `mem_inc_${biggestIncome.id}`,
        date: biggestIncome.date,
        title: `Highest recorded inflow: ${biggestIncome.title}`,
        detail: 'Peak single-entry income milestone.',
        kind: 'milestone',
      });
    }
  }
  for (const g of goals) {
    if (g.currentMinor >= g.targetMinor) {
      events.push({
        id: `mem_goal_${g.id}`,
        date: (g.completedAt || g.updatedAt).slice(0, 10),
        title: `Achieved goal: ${g.name}`,
        detail: 'Reached 100% of savings target.',
        kind: 'goal',
      });
    }
  }
  return events.sort((a, b) => b.date.localeCompare(a.date));
}

export function computeLifeRunway(
  liquidFundsMinor: number,
  essentialMonthlyMinor: number
): { months: number; days: number; isInfinite: boolean } {
  if (essentialMonthlyMinor <= 0) return { months: 0, days: 0, isInfinite: liquidFundsMinor > 0 };
  if (liquidFundsMinor <= 0) return { months: 0, days: 0, isInfinite: false };
  const exactMonths = liquidFundsMinor / essentialMonthlyMinor;
  const months = Math.floor(exactMonths);
  const days = Math.round((exactMonths - months) * 30);
  return { months, days, isInfinite: false };
}

export function computeFinancialHealthScore(
  transactions: Transaction[],
  budgets: Budget[],
  goals: SavingsGoal[],
  liquidMinor: number,
  essentialMonthlyMinor: number
): { score: number; breakdown: Array<{ label: string; score: number; max: number }> } {
  const currentMonth = format(new Date(), 'yyyy-MM');
  const monthInc = safeSum(
    transactions.filter((t) => t.date.startsWith(currentMonth) && t.type === 'income').map((t) => t.amountMinor)
  );
  const monthExp = safeSum(
    transactions.filter((t) => t.date.startsWith(currentMonth) && t.type === 'expense').map((t) => t.amountMinor)
  );

  // 1. Savings Rate (max 30)
  const srBps = monthInc > 0 ? ratioBps(Math.max(0, monthInc - monthExp), monthInc) : 0;
  const savingsScore = Math.min(30, Math.round((srBps / 3000) * 30));

  // 2. Runway Cushion (max 30)
  const runway = computeLifeRunway(liquidMinor, essentialMonthlyMinor || 3000000);
  const runwayScore = Math.min(30, Math.round(((runway.months + runway.days / 30) / 6) * 30));

  // 3. Budget Discipline (max 20)
  let budgetScore = budgets.length === 0 ? 12 : 20;
  if (budgets.length > 0) {
    let overCount = 0;
    for (const b of budgets) {
      const spent = safeSum(
        transactions
          .filter((t) => t.type === 'expense' && t.date.startsWith(currentMonth) && (!b.categoryId || t.categoryId === b.categoryId))
          .map((t) => t.amountMinor)
      );
      if (spent > b.limitMinor + (b.rolloverMinor || 0)) overCount++;
    }
    budgetScore = Math.max(0, Math.round(((budgets.length - overCount) / budgets.length) * 20));
  }

  // 4. Goal Progress (max 20)
  let goalScore = goals.length === 0 ? 10 : 0;
  if (goals.length > 0) {
    const avgPct =
      goals.reduce((acc, g) => acc + Math.min(1, g.currentMinor / Math.max(1, g.targetMinor)), 0) / goals.length;
    goalScore = Math.round(avgPct * 20);
  }

  return {
    score: Math.min(100, savingsScore + runwayScore + budgetScore + goalScore),
    breakdown: [
      { label: 'Monthly Savings Rate', score: savingsScore, max: 30 },
      { label: 'Emergency Runway', score: runwayScore, max: 30 },
      { label: 'Budget Adherence', score: budgetScore, max: 20 },
      { label: 'Savings Goal Momentum', score: goalScore, max: 20 },
    ],
  };
}
