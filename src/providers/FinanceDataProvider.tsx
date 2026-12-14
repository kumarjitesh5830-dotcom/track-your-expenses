import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { useAuth } from './AuthProvider';
import { useBranding } from './BrandingProvider';
import { useToast } from '../components/ui/Toast';
import type {
  Account,
  AppNotification,
  Asset,
  Budget,
  Category,
  CurrencyCode,
  GoalLog,
  Liability,
  RecurringPayment,
  SavingsGoal,
  Scenario,
  Transaction,
  UserPreference,
} from '../types/finance';
import {
  createAccountDoc,
  createAssetDoc,
  createBudgetDoc,
  createCategoryDoc,
  createGoalDoc,
  createLiabilityDoc,
  createNotificationDoc,
  createRecurringDoc,
  createScenarioDoc,
  createTransactionAtomic,
  deleteAccountDoc,
  deleteAssetDoc,
  deleteBudgetDoc,
  deleteCategoryDoc,
  deleteGoalDoc,
  deleteLiabilityDoc,
  deleteNotificationDoc,
  deleteRecurringDoc,
  deleteScenarioDoc,
  deleteTransactionAtomic,
  executeRecurringInstance,
  fetchUserSubcollection,
  getOrCreateUserPreferences,
  markAllNotificationsRead,
  markNotificationRead,
  recordGoalEventAtomic,
  saveUserPreferences,
  seedStarterWorkspace,
  updateAccountDoc,
  updateBudgetDoc,
  updateCategoryDoc,
  updateGoalDoc,
  updateRecurringDoc,
  updateTransactionAtomic,
} from '../services/firestoreService';
import { convertMinorUnits, formatMoney, safeSum } from '../utils/money';
import { createDefaultPreferences } from '../utils/defaultData';
import { loadOfflineSnapshot, saveOfflineSnapshot } from '../utils/idbCache';

interface FinanceDataContextValue {
  loading: boolean;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: SavingsGoal[];
  goalLogs: GoalLog[];
  recurring: RecurringPayment[];
  assets: Asset[];
  liabilities: Liability[];
  notifications: AppNotification[];
  scenarios: Scenario[];
  preferences: UserPreference;
  unreadNotificationsCount: number;
  totalBalanceMinor: number;
  netWorthMinor: number;
  formatAmount: (minor: number, currencyOverride?: CurrencyCode, compact?: boolean) => string;
  reloadAll: () => Promise<void>;
  initializeStarter: () => Promise<void>;
  updatePreferences: (patch: Partial<UserPreference>) => Promise<void>;
  addAccount: (input: Omit<Account, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<Account>;
  editAccount: (id: string, patch: Partial<Omit<Account, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  removeAccount: (id: string) => Promise<void>;
  addCategory: (input: Omit<Category, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<Category>;
  editCategory: (id: string, patch: Partial<Omit<Category, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  removeCategory: (id: string) => Promise<void>;
  addTransaction: (input: Omit<Transaction, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<Transaction>;
  editTransaction: (id: string, input: Omit<Transaction, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  removeTransaction: (id: string) => Promise<void>;
  addBudget: (input: Omit<Budget, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<Budget>;
  editBudget: (id: string, patch: Partial<Omit<Budget, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  removeBudget: (id: string) => Promise<void>;
  addGoal: (input: Omit<SavingsGoal, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<SavingsGoal>;
  editGoal: (id: string, patch: Partial<Omit<SavingsGoal, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  removeGoal: (id: string) => Promise<void>;
  logGoalContribution: (goalId: string, kind: 'contribution' | 'withdrawal', amountMinor: number, note: string, date: string) => Promise<void>;
  addRecurring: (input: Omit<RecurringPayment, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<RecurringPayment>;
  editRecurring: (id: string, patch: Partial<Omit<RecurringPayment, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>) => Promise<void>;
  removeRecurring: (id: string) => Promise<void>;
  runDueRecurring: () => Promise<number>;
  addAsset: (input: Omit<Asset, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  removeAsset: (id: string) => Promise<void>;
  addLiability: (input: Omit<Liability, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  removeLiability: (id: string) => Promise<void>;
  markNotification: (id: string, read?: boolean) => Promise<void>;
  markAllRead: () => Promise<void>;
  removeNotification: (id: string) => Promise<void>;
  addScenario: (input: Omit<Scenario, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  removeScenario: (id: string) => Promise<void>;
}

const FinanceDataContext = createContext<FinanceDataContextValue | undefined>(undefined);

export const FinanceDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authReady, firebaseUser, profile, refreshProfile } = useAuth();
  const { setThemeMode } = useBranding();
  const { pushToast } = useToast();

  const uid = firebaseUser?.uid;
  const isVerified = Boolean(firebaseUser?.emailVerified);

  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const seedingUidRef = useRef<string | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [goalLogs, setGoalLogs] = useState<GoalLog[]>([]);
  const [recurring, setRecurring] = useState<RecurringPayment[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [liabilities, setLiabilities] = useState<Liability[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [preferences, setPreferences] = useState<UserPreference>(() => createDefaultPreferences('pending'));

  const reloadAll = useCallback(async () => {
    if (!uid || !isVerified) return;
    setLoading(true);
    try {
      const [
        accs,
        cats,
        txs,
        bgts,
        gls,
        glogs,
        recs,
        asts,
        lias,
        notifs,
        scns,
        prefs,
      ] = await Promise.all([
        fetchUserSubcollection<Account>(uid, 'accounts', 100),
        fetchUserSubcollection<Category>(uid, 'categories', 100),
        fetchUserSubcollection<Transaction>(uid, 'transactions', 400),
        fetchUserSubcollection<Budget>(uid, 'budgets', 100),
        fetchUserSubcollection<SavingsGoal>(uid, 'goals', 100),
        fetchUserSubcollection<GoalLog>(uid, 'goalLogs', 200),
        fetchUserSubcollection<RecurringPayment>(uid, 'recurring', 100),
        fetchUserSubcollection<Asset>(uid, 'assets', 100),
        fetchUserSubcollection<Liability>(uid, 'liabilities', 100),
        fetchUserSubcollection<AppNotification>(uid, 'notifications', 100),
        fetchUserSubcollection<Scenario>(uid, 'scenarios', 50),
        getOrCreateUserPreferences(uid),
      ]);

      txs.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
      notifs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      setAccounts(accs);
      setCategories(cats);
      setTransactions(txs);
      setBudgets(bgts);
      setGoals(gls);
      setGoalLogs(glogs);
      setRecurring(recs);
      setAssets(asts);
      setLiabilities(lias);
      setNotifications(notifs);
      setScenarios(scns);
      setPreferences(prefs);
      setThemeMode(prefs.themeMode || 'dark');

      if (prefs.offlinePersistence) {
        saveOfflineSnapshot(uid, 'workspace', {
          accounts: accs,
          categories: cats,
          transactions: txs,
          budgets: bgts,
          goals: gls,
          goalLogs: glogs,
          recurring: recs,
          assets: asts,
          liabilities: lias,
          notifications: notifs,
          scenarios: scns,
          preferences: prefs,
        });
      }
    } catch (err) {
      const cached = await loadOfflineSnapshot<{
        accounts: Account[];
        categories: Category[];
        transactions: Transaction[];
        budgets: Budget[];
        goals: SavingsGoal[];
        goalLogs: GoalLog[];
        recurring: RecurringPayment[];
        assets: Asset[];
        liabilities: Liability[];
        notifications: AppNotification[];
        scenarios: Scenario[];
        preferences: UserPreference;
      }>(uid, 'workspace');
      if (cached) {
        setAccounts(cached.accounts);
        setCategories(cached.categories);
        setTransactions(cached.transactions);
        setBudgets(cached.budgets);
        setGoals(cached.goals);
        setGoalLogs(cached.goalLogs);
        setRecurring(cached.recurring);
        setAssets(cached.assets);
        setLiabilities(cached.liabilities);
        setNotifications(cached.notifications);
        setScenarios(cached.scenarios);
        setPreferences(cached.preferences);
        pushToast({ kind: 'warning', title: 'Offline cache loaded', message: 'Showing locally cached financial data.' });
      } else {
        console.error('Failed to load workspace:', err);
        pushToast({ kind: 'error', title: 'Unable to load workspace', message: 'Please refresh or check your connection.' });
      }
    } finally {
      setLoading(false);
      setHasLoaded(true);
    }
  }, [uid, isVerified, setThemeMode, pushToast]);

  useEffect(() => {
    if (!authReady || !uid || !isVerified) {
      setAccounts([]);
      setTransactions([]);
      setHasLoaded(false);
      return;
    }
    reloadAll();
  }, [authReady, uid, isVerified, reloadAll]);

  // One-time starter setup when a newly verified user has not completed onboarding
  const initializeStarter = useCallback(async () => {
    if (!uid || !isVerified || seedingUidRef.current === uid) return;
    seedingUidRef.current = uid;
    try {
      await seedStarterWorkspace(uid, preferences.currency);
      await refreshProfile();
      await reloadAll();
    } catch (err) {
      console.error('Failed to initialize starter workspace:', err);
    } finally {
      seedingUidRef.current = null;
    }
  }, [uid, isVerified, preferences.currency, refreshProfile, reloadAll]);

  useEffect(() => {
    if (
      authReady &&
      uid &&
      isVerified &&
      hasLoaded &&
      profile &&
      profile.onboardingCompleted === false &&
      !loading &&
      accounts.length === 0 &&
      categories.length === 0 &&
      seedingUidRef.current !== uid
    ) {
      initializeStarter();
    }
  }, [authReady, uid, isVerified, hasLoaded, profile, loading, accounts.length, categories.length, initializeStarter]);

  const formatAmount = useCallback(
    (minor: number, currencyOverride?: CurrencyCode, compact = false) => {
      const targetCurrency = currencyOverride || preferences.currency || 'INR';
      return formatMoney(minor, targetCurrency, preferences.numberFormat || 'en-IN', { compact });
    },
    [preferences.currency, preferences.numberFormat]
  );

  const totalBalanceMinor = useMemo(() => {
    return safeSum(
      accounts
        .filter((a) => !a.isArchived)
        .map((a) => convertMinorUnits(a.currentBalanceMinor, a.currency, preferences.currency, preferences.exchangeRates))
    );
  }, [accounts, preferences.currency, preferences.exchangeRates]);

  const netWorthMinor = useMemo(() => {
    const assetsSum = safeSum(assets.map((a) => a.valueMinor));
    const liabSum = safeSum(liabilities.map((l) => l.balanceMinor));
    return totalBalanceMinor + assetsSum - liabSum;
  }, [totalBalanceMinor, assets, liabilities]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreference>) => {
      if (!uid) return;
      await saveUserPreferences(uid, patch);
      setPreferences((prev) => {
        const next = { ...prev, ...patch, updatedAt: new Date().toISOString() };
        if (patch.themeMode) setThemeMode(patch.themeMode);
        return next;
      });
    },
    [uid, setThemeMode]
  );

  // Evaluate budget thresholds when adding an expense
  const evaluateBudgetAlerts = useCallback(
    async (newTx: Transaction, allTxs: Transaction[]) => {
      if (!uid || newTx.type !== 'expense' || !preferences.notificationPrefs?.budgetAlerts) return;
      const monthKey = newTx.date.slice(0, 7);
      for (const b of budgets) {
        if (b.categoryId && b.categoryId !== newTx.categoryId) continue;
        const limitTotal = b.limitMinor + (b.rolloverMinor || 0);
        const spent = safeSum(
          allTxs
            .filter((t) => t.type === 'expense' && t.date.startsWith(monthKey) && (!b.categoryId || t.categoryId === b.categoryId))
            .map((t) => t.amountMinor)
        );
        const pct = Math.round((spent / Math.max(1, limitTotal)) * 100);
        if (pct >= 90) {
          const notif = await createNotificationDoc(uid, {
            kind: 'budget_alert',
            title: pct >= 100 ? `Budget exceeded: ${b.name}` : `Budget at ${pct}%: ${b.name}`,
            message: `Spent ${formatAmount(spent)} of ${formatAmount(limitTotal)} limit.`,
            read: false,
          });
          setNotifications((prev) => [notif, ...prev]);
        }
      }
    },
    [uid, budgets, preferences.notificationPrefs?.budgetAlerts, formatAmount]
  );

  // CRUD Wrappers
  const addAccount = useCallback(
    async (input: Omit<Account, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => {
      if (!uid) throw new Error('Not signed in');
      const created = await createAccountDoc(uid, input);
      setAccounts((prev) => [created, ...prev]);
      return created;
    },
    [uid]
  );

  const editAccount = useCallback(
    async (id: string, patch: Partial<Omit<Account, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>) => {
      if (!uid) return;
      await updateAccountDoc(uid, id, patch);
      setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch, updatedAt: new Date().toISOString() } : a)));
    },
    [uid]
  );

  const removeAccount = useCallback(
    async (id: string) => {
      if (!uid) return;
      await deleteAccountDoc(uid, id);
      setAccounts((prev) => prev.filter((a) => a.id !== id));
    },
    [uid]
  );

  const addCategory = useCallback(
    async (input: Omit<Category, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => {
      if (!uid) throw new Error('Not signed in');
      const created = await createCategoryDoc(uid, input);
      setCategories((prev) => [...prev, created]);
      return created;
    },
    [uid]
  );

  const editCategory = useCallback(
    async (id: string, patch: Partial<Omit<Category, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>) => {
      if (!uid) return;
      await updateCategoryDoc(uid, id, patch);
      setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    },
    [uid]
  );

  const removeCategory = useCallback(
    async (id: string) => {
      if (!uid) return;
      await deleteCategoryDoc(uid, id);
      setCategories((prev) => prev.filter((c) => c.id !== id));
    },
    [uid]
  );

  const addTransaction = useCallback(
    async (input: Omit<Transaction, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => {
      if (!uid) throw new Error('Not signed in');
      const created = await createTransactionAtomic(uid, input);
      await reloadAll();
      await evaluateBudgetAlerts(created, [created, ...transactions]);
      return created;
    },
    [uid, reloadAll, evaluateBudgetAlerts, transactions]
  );

  const editTransaction = useCallback(
    async (id: string, input: Omit<Transaction, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => {
      if (!uid) return;
      await updateTransactionAtomic(uid, id, input);
      await reloadAll();
    },
    [uid, reloadAll]
  );

  const removeTransaction = useCallback(
    async (id: string) => {
      if (!uid) return;
      await deleteTransactionAtomic(uid, id);
      await reloadAll();
    },
    [uid, reloadAll]
  );

  const addBudget = useCallback(
    async (input: Omit<Budget, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => {
      if (!uid) throw new Error('Not signed in');
      const created = await createBudgetDoc(uid, input);
      setBudgets((prev) => [created, ...prev]);
      return created;
    },
    [uid]
  );

  const editBudget = useCallback(
    async (id: string, patch: Partial<Omit<Budget, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>) => {
      if (!uid) return;
      await updateBudgetDoc(uid, id, patch);
      setBudgets((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    },
    [uid]
  );

  const removeBudget = useCallback(
    async (id: string) => {
      if (!uid) return;
      await deleteBudgetDoc(uid, id);
      setBudgets((prev) => prev.filter((b) => b.id !== id));
    },
    [uid]
  );

  const addGoal = useCallback(
    async (input: Omit<SavingsGoal, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => {
      if (!uid) throw new Error('Not signed in');
      const created = await createGoalDoc(uid, input);
      setGoals((prev) => [created, ...prev]);
      return created;
    },
    [uid]
  );

  const editGoal = useCallback(
    async (id: string, patch: Partial<Omit<SavingsGoal, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>) => {
      if (!uid) return;
      await updateGoalDoc(uid, id, patch);
      setGoals((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
    },
    [uid]
  );

  const removeGoal = useCallback(
    async (id: string) => {
      if (!uid) return;
      await deleteGoalDoc(uid, id);
      setGoals((prev) => prev.filter((g) => g.id !== id));
    },
    [uid]
  );

  const logGoalContribution = useCallback(
    async (goalId: string, kind: 'contribution' | 'withdrawal', amountMinor: number, note: string, date: string) => {
      if (!uid) return;
      await recordGoalEventAtomic(uid, goalId, kind, amountMinor, note, date);
      await reloadAll();
      const targetGoal = goals.find((g) => g.id === goalId);
      if (targetGoal && kind === 'contribution' && targetGoal.currentMinor + amountMinor >= targetGoal.targetMinor) {
        const n = await createNotificationDoc(uid, {
          kind: 'goal_milestone',
          title: `Goal achieved: ${targetGoal.name}`,
          message: `You reached 100% of your ${formatAmount(targetGoal.targetMinor)} savings target.`,
          read: false,
        });
        setNotifications((prev) => [n, ...prev]);
      }
    },
    [uid, reloadAll, goals, formatAmount]
  );

  const addRecurring = useCallback(
    async (input: Omit<RecurringPayment, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => {
      if (!uid) throw new Error('Not signed in');
      const created = await createRecurringDoc(uid, input);
      setRecurring((prev) => [created, ...prev]);
      return created;
    },
    [uid]
  );

  const editRecurring = useCallback(
    async (id: string, patch: Partial<Omit<RecurringPayment, 'id' | 'uid' | 'createdAt' | 'updatedAt'>>) => {
      if (!uid) return;
      await updateRecurringDoc(uid, id, patch);
      setRecurring((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    },
    [uid]
  );

  const removeRecurring = useCallback(
    async (id: string) => {
      if (!uid) return;
      await deleteRecurringDoc(uid, id);
      setRecurring((prev) => prev.filter((r) => r.id !== id));
    },
    [uid]
  );

  const runDueRecurring = useCallback(async () => {
    if (!uid) return 0;
    const today = format(new Date(), 'yyyy-MM-dd');
    const due = recurring.filter((r) => r.active && r.nextRunDate <= today);
    let count = 0;
    for (const item of due) {
      const ok = await executeRecurringInstance(uid, item);
      if (ok) count++;
    }
    if (count > 0) await reloadAll();
    return count;
  }, [uid, recurring, reloadAll]);

  const addAsset = useCallback(
    async (input: Omit<Asset, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => {
      if (!uid) return;
      const created = await createAssetDoc(uid, input);
      setAssets((prev) => [created, ...prev]);
    },
    [uid]
  );

  const removeAsset = useCallback(
    async (id: string) => {
      if (!uid) return;
      await deleteAssetDoc(uid, id);
      setAssets((prev) => prev.filter((a) => a.id !== id));
    },
    [uid]
  );

  const addLiability = useCallback(
    async (input: Omit<Liability, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => {
      if (!uid) return;
      const created = await createLiabilityDoc(uid, input);
      setLiabilities((prev) => [created, ...prev]);
    },
    [uid]
  );

  const removeLiability = useCallback(
    async (id: string) => {
      if (!uid) return;
      await deleteLiabilityDoc(uid, id);
      setLiabilities((prev) => prev.filter((l) => l.id !== id));
    },
    [uid]
  );

  const markNotification = useCallback(
    async (id: string, read = true) => {
      if (!uid) return;
      await markNotificationRead(uid, id, read);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read } : n)));
    },
    [uid]
  );

  const markAllRead = useCallback(async () => {
    if (!uid) return;
    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length === 0) return;
    await markAllNotificationsRead(uid, unreadIds);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, [uid, notifications]);

  const removeNotification = useCallback(
    async (id: string) => {
      if (!uid) return;
      await deleteNotificationDoc(uid, id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    },
    [uid]
  );

  const addScenario = useCallback(
    async (input: Omit<Scenario, 'id' | 'uid' | 'createdAt' | 'updatedAt'>) => {
      if (!uid) return;
      const created = await createScenarioDoc(uid, input);
      setScenarios((prev) => [created, ...prev]);
    },
    [uid]
  );

  const removeScenario = useCallback(
    async (id: string) => {
      if (!uid) return;
      await deleteScenarioDoc(uid, id);
      setScenarios((prev) => prev.filter((s) => s.id !== id));
    },
    [uid]
  );

  return (
    <FinanceDataContext.Provider
      value={{
        loading,
        accounts,
        categories,
        transactions,
        budgets,
        goals,
        goalLogs,
        recurring,
        assets,
        liabilities,
        notifications,
        scenarios,
        preferences,
        unreadNotificationsCount,
        totalBalanceMinor,
        netWorthMinor,
        formatAmount,
        reloadAll,
        initializeStarter,
        updatePreferences,
        addAccount,
        editAccount,
        removeAccount,
        addCategory,
        editCategory,
        removeCategory,
        addTransaction,
        editTransaction,
        removeTransaction,
        addBudget,
        editBudget,
        removeBudget,
        addGoal,
        editGoal,
        removeGoal,
        logGoalContribution,
        addRecurring,
        editRecurring,
        removeRecurring,
        runDueRecurring,
        addAsset,
        removeAsset,
        addLiability,
        removeLiability,
        markNotification,
        markAllRead,
        removeNotification,
        addScenario,
        removeScenario,
      }}
    >
      {children}
    </FinanceDataContext.Provider>
  );
};

export function useFinanceData() {
  const ctx = useContext(FinanceDataContext);
  if (!ctx) throw new Error('useFinanceData must be used inside FinanceDataProvider');
  return ctx;
}
