export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'JPY' | 'AUD' | 'CAD' | 'SGD';
export type NumberFormatLocale = 'en-IN' | 'en-US' | 'en-GB';

export type AccountType =
  | 'cash'
  | 'bank'
  | 'savings'
  | 'credit_card'
  | 'debit_card'
  | 'digital_wallet'
  | 'investment'
  | 'custom';

export type TransactionType = 'expense' | 'income' | 'transfer' | 'refund';
export type CategoryKind = 'expense' | 'income' | 'both';
export type BudgetPeriod = 'monthly' | 'weekly' | 'custom';
export type GoalPriority = 'high' | 'medium' | 'low';
export type RecurringKind = 'salary' | 'rent' | 'bill' | 'subscription' | 'loan' | 'other';
export type RecurringFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
export type NotificationKind =
  | 'budget_alert'
  | 'upcoming_bill'
  | 'recurring'
  | 'goal_milestone'
  | 'anomaly'
  | 'summary';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  currency: CurrencyCode;
  locale: NumberFormatLocale;
  role: 'user' | 'admin';
  onboardingCompleted?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Account {
  id: string;
  uid: string;
  name: string;
  type: AccountType;
  openingBalanceMinor: number;
  currentBalanceMinor: number;
  currency: CurrencyCode;
  institution?: string;
  lastFour?: string;
  color?: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  uid: string;
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string;
  isEssential: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  id: string;
  uid: string;
  type: TransactionType;
  title: string;
  amountMinor: number;
  categoryId?: string;
  accountId: string;
  toAccountId?: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  merchant?: string;
  paymentMethod?: string;
  notes?: string;
  tags?: string[];
  receiptUrl?: string;
  idempotencyKey?: string;
  recurringId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Budget {
  id: string;
  uid: string;
  name: string;
  period: BudgetPeriod;
  categoryId?: string;
  limitMinor: number;
  rolloverEnabled: boolean;
  rolloverMinor?: number;
  startDate?: string;
  endDate?: string;
  alertThresholds?: number[];
  createdAt: string;
  updatedAt: string;
}

export interface SavingsGoal {
  id: string;
  uid: string;
  name: string;
  targetMinor: number;
  currentMinor: number;
  targetDate: string;
  linkedAccountId?: string;
  priority: GoalPriority;
  color?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoalLog {
  id: string;
  uid: string;
  goalId: string;
  kind: 'contribution' | 'withdrawal';
  amountMinor: number;
  note?: string;
  date: string;
  createdAt: string;
}

export interface RecurringPayment {
  id: string;
  uid: string;
  title: string;
  type: 'expense' | 'income';
  kind: RecurringKind;
  amountMinor: number;
  frequency: RecurringFrequency;
  intervalDays?: number;
  categoryId?: string;
  accountId: string;
  nextRunDate: string;
  lastRunDate?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Asset {
  id: string;
  uid: string;
  name: string;
  category: string;
  valueMinor: number;
  createdAt: string;
  updatedAt: string;
}

export interface Liability {
  id: string;
  uid: string;
  name: string;
  category: string;
  balanceMinor: number;
  aprBps?: number;
  createdAt: string;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  uid: string;
  kind: NotificationKind;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface Scenario {
  id: string;
  uid: string;
  name: string;
  extraMonthlySaveMinor: number;
  expenseDeltaMinor: number;
  annualReturnBps: number;
  horizonMonths: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserPreference {
  uid: string;
  currency: CurrencyCode;
  numberFormat: NumberFormatLocale;
  dateFormat: string;
  themeMode: 'dark' | 'light';
  offlinePersistence: boolean;
  frictionThresholdMinor: number;
  frictionCoolingHours: number;
  essentialMonthlyMinor: number;
  dashboardWidgets: string[];
  notificationPrefs: {
    budgetAlerts: boolean;
    upcomingBills: boolean;
    recurringProcessed: boolean;
    goalMilestones: boolean;
    spendingAnomalies: boolean;
    monthlySummary: boolean;
  };
  exchangeRates: Record<string, number>;
  updatedAt: string;
}

export interface BrandingColors {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
  success: string;
  warning: string;
  danger: string;
}

export interface BrandingTypography {
  headingFont: 'Outfit' | 'Plus Jakarta Sans' | 'Manrope' | 'DM Sans' | 'Playfair Display';
  bodyFont: 'Plus Jakarta Sans' | 'DM Sans' | 'Manrope';
  headingWeight: '600' | '700';
  bodyWeight: '400' | '500';
}

export interface BrandingLayout {
  sidebarStyle: 'expanded' | 'compact' | 'glass';
  headerStyle: 'minimal' | 'elevated' | 'bordered';
  cardStyle: 'bordered' | 'elevated' | 'flat';
  borderRadius: 'sharp' | 'balanced' | 'soft';
  buttonStyle: 'solid' | 'outline' | 'soft';
  iconStyle: 'stroke' | 'duotone';
}

export interface BrandingAuthConfig {
  loginLogoUrl: string;
  loginBgUrl: string;
  loginHeadline: string;
  signupHeadline: string;
  forgotHeadline: string;
  loadingLabel: string;
}

export interface BrandingConfig {
  appName: string;
  shortName: string;
  tagline: string;
  logoUrl: string;
  lightLogoUrl: string;
  darkLogoUrl: string;
  faviconUrl: string;
  appIconUrl: string;
  colors: BrandingColors;
  typography: BrandingTypography;
  layout: BrandingLayout;
  authBranding: BrandingAuthConfig;
  updatedAt: string;
  updatedBy?: string;
}

export interface FeatureFlags {
  enableIntelligence: boolean;
  enableOfflineCache: boolean;
  enableMultiCurrency: boolean;
  updatedAt: string;
}

export type TimeRangePreset =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';
