import type { BrandingConfig, FeatureFlags, UserPreference } from '../types/finance';

export const GENERATED_BRAND_EMBLEM = '/src/assets/images/brand_emblem_mark_1797260934898.jpg';
export const GENERATED_AUTH_BACKDROP = '/src/assets/images/auth_backdrop_visual_1797260935657.jpg';
export const GENERATED_DEFAULT_AVATAR = '/src/assets/images/avatar_default_owner_1797260936060.jpg';

export const DEFAULT_BRANDING_CONFIG: BrandingConfig = {
  appName: 'CUSTOM BRAND',
  shortName: 'BRAND',
  tagline: 'Your Money. Your Rules.',
  logoUrl: GENERATED_BRAND_EMBLEM,
  lightLogoUrl: GENERATED_BRAND_EMBLEM,
  darkLogoUrl: GENERATED_BRAND_EMBLEM,
  faviconUrl: GENERATED_BRAND_EMBLEM,
  appIconUrl: GENERATED_BRAND_EMBLEM,
  colors: {
    primary: '#7C3AED',
    secondary: '#5B21B6',
    accent: '#A78BFA',
    background: '#0B0C10',
    surface: '#12141B',
    text: '#F4F5F8',
    success: '#10B981',
    warning: '#F59E0B',
    danger: '#EF4444',
  },
  typography: {
    headingFont: 'Outfit',
    bodyFont: 'Plus Jakarta Sans',
    headingWeight: '600',
    bodyWeight: '400',
  },
  layout: {
    sidebarStyle: 'expanded',
    headerStyle: 'bordered',
    cardStyle: 'bordered',
    borderRadius: 'balanced',
    buttonStyle: 'solid',
    iconStyle: 'stroke',
  },
  authBranding: {
    loginLogoUrl: GENERATED_BRAND_EMBLEM,
    loginBgUrl: GENERATED_AUTH_BACKDROP,
    loginHeadline: 'Welcome back to your financial command center',
    signupHeadline: 'Build clarity across every rupee and account',
    forgotHeadline: 'Recover access securely to your ledger',
    loadingLabel: 'Securing your financial workspace',
  },
  updatedAt: new Date().toISOString(),
};

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  enableIntelligence: true,
  enableOfflineCache: true,
  enableMultiCurrency: true,
  updatedAt: new Date().toISOString(),
};

export const DEFAULT_DASHBOARD_WIDGETS = [
  'kpis',
  'income_vs_expense',
  'spending_trend',
  'category_breakdown',
  'budget_utilization',
  'recent_transactions',
  'upcoming_bills',
  'savings_goals',
  'quiet_leak_radar',
  'spending_heatmap',
  'financial_calendar',
];

export function createDefaultPreferences(uid: string): UserPreference {
  return {
    uid,
    currency: 'INR',
    numberFormat: 'en-IN',
    dateFormat: 'dd MMM yyyy',
    themeMode: 'dark',
    offlinePersistence: true,
    frictionThresholdMinor: 500000, // ₹5,000
    frictionCoolingHours: 24,
    essentialMonthlyMinor: 3500000, // ₹35,000
    dashboardWidgets: [...DEFAULT_DASHBOARD_WIDGETS],
    notificationPrefs: {
      budgetAlerts: true,
      upcomingBills: true,
      recurringProcessed: true,
      goalMilestones: true,
      spendingAnomalies: true,
      monthlySummary: true,
    },
    exchangeRates: {
      INR: 1,
      USD: 0.0119,
      EUR: 0.011,
      GBP: 0.0094,
      JPY: 1.82,
      AUD: 0.0184,
      CAD: 0.0167,
      SGD: 0.016,
    },
    updatedAt: new Date().toISOString(),
  };
}

export const DEFAULT_CATEGORIES_SEED = [
  { name: 'Salary & Bonus', kind: 'income' as const, color: '#10B981', icon: 'Briefcase', isEssential: true },
  { name: 'Freelance & Consulting', kind: 'income' as const, color: '#34D399', icon: 'Laptop', isEssential: false },
  { name: 'Housing & Rent', kind: 'expense' as const, color: '#7C3AED', icon: 'Home', isEssential: true },
  { name: 'Groceries & Essentials', kind: 'expense' as const, color: '#3B82F6', icon: 'ShoppingBag', isEssential: true },
  { name: 'Utilities & Internet', kind: 'expense' as const, color: '#06B6D4', icon: 'Zap', isEssential: true },
  { name: 'Dining & Coffee', kind: 'expense' as const, color: '#F59E0B', icon: 'Coffee', isEssential: false },
  { name: 'Transport & Fuel', kind: 'expense' as const, color: '#6366F1', icon: 'Car', isEssential: true },
  { name: 'Subscriptions & Cloud', kind: 'expense' as const, color: '#EC4899', icon: 'Repeat', isEssential: false },
  { name: 'Health & Wellness', kind: 'expense' as const, color: '#14B8A6', icon: 'HeartPulse', isEssential: true },
  { name: 'Shopping & Lifestyle', kind: 'expense' as const, color: '#A855F7', icon: 'Tag', isEssential: false },
];
