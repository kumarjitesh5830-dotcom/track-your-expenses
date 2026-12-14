import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ArrowLeftRight,
  Wallet,
  Target,
  PiggyBank,
  Repeat,
  BarChart3,
  Cpu,
  FileSpreadsheet,
  Bell,
  Settings,
  Palette,
  Search,
  Plus,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  LogOut,
  CheckCheck,
} from 'lucide-react';
import { useAuth } from '../providers/AuthProvider';
import { useBranding } from '../providers/BrandingProvider';
import { useFinanceData } from '../providers/FinanceDataProvider';
import { BrandMark } from '../components/ui/BrandMark';
import { GENERATED_DEFAULT_AVATAR } from '../utils/defaultData';
import { TransactionModal } from '../components/finance/TransactionModal';
import { PWAInstallButton } from '../components/ui/PWAInstallButton';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/budgets', label: 'Budgets', icon: Target },
  { to: '/savings', label: 'Savings Goals', icon: PiggyBank },
  { to: '/recurring', label: 'Recurring', icon: Repeat },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/intelligence', label: 'Intelligence', icon: Cpu },
  { to: '/reports', label: 'Reports & Backup', icon: FileSpreadsheet },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile, firebaseUser, isAdmin, logout } = useAuth();
  const { branding } = useBranding();
  const {
    transactions,
    accounts,
    goals,
    notifications,
    unreadNotificationsCount,
    formatAmount,
    markNotification,
    markAllRead,
  } = useFinanceData();

  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(branding.layout.sidebarStyle === 'compact');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [quickTxOpen, setQuickTxOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const currentTitle = useMemo(() => {
    if (location.pathname === '/branding-studio') return 'Branding Studio';
    const match = NAV_ITEMS.find((item) => item.to === location.pathname);
    return match?.label || 'Workspace';
  }, [location.pathname]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { txs: transactions.slice(0, 5), accs: accounts.slice(0, 3), gls: goals.slice(0, 3) };
    return {
      txs: transactions
        .filter((t) => `${t.title} ${t.merchant || ''} ${t.notes || ''}`.toLowerCase().includes(q))
        .slice(0, 6),
      accs: accounts.filter((a) => `${a.name} ${a.institution || ''}`.toLowerCase().includes(q)).slice(0, 4),
      gls: goals.filter((g) => g.name.toLowerCase().includes(q)).slice(0, 4),
    };
  }, [searchQuery, transactions, accounts, goals]);

  const sidebarWidth = collapsed ? 'w-[74px]' : 'w-[256px]';
  const avatarSrc = profile?.photoURL || firebaseUser?.photoURL || GENERATED_DEFAULT_AVATAR;

  return (
    <div className="min-h-screen flex bg-[var(--brand-bg)] text-[var(--brand-text)]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex ${sidebarWidth} shrink-0 flex-col border-r border-black/10 dark:border-white/10 bg-[var(--brand-surface)] transition-all duration-150`}
      >
        <div className="flex h-16 items-center justify-between border-b border-black/10 dark:border-white/10 px-4">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-3 min-w-0 text-left"
          >
            <BrandMark size="sm" />
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-semibold tracking-tight">{branding.appName}</p>
                <p className="truncate text-[11px] text-[var(--brand-text-muted)]">{branding.shortName}</p>
              </div>
            )}
          </button>
          <button
            type="button"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:bg-white/5 hover:text-[var(--brand-text)]"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[var(--brand-primary)]/15 text-[var(--brand-accent)]'
                      : 'text-[var(--brand-text-muted)] hover:bg-white/5 hover:text-[var(--brand-text)]'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
                {!collapsed && item.to === '/notifications' && unreadNotificationsCount > 0 && (
                  <span className="ml-auto font-mono-num text-xs text-[var(--brand-accent)]">
                    {unreadNotificationsCount}
                  </span>
                )}
              </NavLink>
            );
          })}

          {isAdmin && (
            <NavLink
              to="/branding-studio"
              className={({ isActive }) =>
                `mt-2 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[var(--brand-primary)]/15 text-[var(--brand-accent)]'
                    : 'text-[var(--brand-text-muted)] hover:bg-white/5 hover:text-[var(--brand-text)]'
                }`
              }
            >
              <Palette className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">Branding Studio</span>}
            </NavLink>
          )}
        </nav>

        <div className="border-t border-black/10 dark:border-white/10 p-3">
          <div className="flex items-center gap-3 rounded-xl p-2">
            <img
              src={avatarSrc}
              alt={profile?.displayName || 'User'}
              referrerPolicy="no-referrer"
              className="h-8 w-8 shrink-0 rounded-full object-cover border border-white/10"
            />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold">{profile?.displayName || 'Account Owner'}</p>
                <p className="truncate text-[11px] text-[var(--brand-text-muted)]">{profile?.email}</p>
              </div>
            )}
            {!collapsed && (
              <button
                type="button"
                aria-label="Sign out"
                onClick={logout}
                className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:bg-white/5 hover:text-rose-400"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-72 flex-col bg-[var(--brand-surface)] border-r border-white/10">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-4">
              <div className="flex items-center gap-2.5">
                <BrandMark size="sm" />
                <span className="font-display text-sm font-semibold">{branding.appName}</span>
              </div>
              <button type="button" onClick={() => setMobileOpen(false)} className="p-2 text-[var(--brand-text-muted)]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium ${
                        isActive
                          ? 'bg-[var(--brand-primary)]/15 text-[var(--brand-accent)]'
                          : 'text-[var(--brand-text-muted)]'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
              {isAdmin && (
                <NavLink
                  to="/branding-studio"
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium ${
                      isActive ? 'bg-[var(--brand-primary)]/15 text-[var(--brand-accent)]' : 'text-[var(--brand-text-muted)]'
                    }`
                  }
                >
                  <Palette className="h-4 w-4" />
                  <span>Branding Studio</span>
                </NavLink>
              )}
            </nav>
            <div className="border-t border-white/10 p-4 space-y-2.5">
              <PWAInstallButton variant="drawer" alwaysShowTrigger />
              <button
                type="button"
                onClick={logout}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2.5 text-sm font-medium text-rose-400"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 sm:h-16 items-center justify-between gap-4 border-b border-black/10 dark:border-white/10 bg-[var(--brand-surface)]/95 px-4 sm:px-6 backdrop-blur-md no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-[var(--brand-text-muted)] hover:bg-white/5 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate font-display text-base sm:text-lg font-semibold tracking-tight">
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 rounded-xl border border-black/10 dark:border-white/10 bg-black/10 px-3 py-2 text-xs text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] whitespace-nowrap shrink-0"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search ledger</span>
              <kbd className="hidden md:inline text-[10px] opacity-60">Ctrl K</kbd>
            </button>

            <button
              type="button"
              aria-label="Open notifications"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-black/10 dark:border-white/10 bg-black/10 text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] shrink-0"
            >
              <Bell className="h-4 w-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--brand-primary)] px-1 text-[10px] font-bold text-white">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setQuickTxOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-3.5 py-2 text-xs font-medium text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Entry</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Notification Center Popover */}
      {notifOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute right-4 top-16 w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <p className="text-sm font-semibold">Notifications</p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => markAllRead()}
                  className="inline-flex items-center gap-1 text-xs text-[var(--brand-accent)] hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    navigate('/notifications');
                  }}
                  className="text-xs text-[var(--brand-text-muted)] hover:text-[var(--brand-text)]"
                >
                  View all
                </button>
              </div>
            </div>
            <div className="mt-3 max-h-80 space-y-2 overflow-y-auto">
              {notifications.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--brand-text-muted)]">No notifications yet.</p>
              ) : (
                notifications.slice(0, 6).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => markNotification(n.id, true)}
                    className={`w-full rounded-xl border p-3 text-left transition-colors ${
                      n.read
                        ? 'border-white/5 bg-transparent opacity-70'
                        : 'border-violet-500/30 bg-violet-500/5'
                    }`}
                  >
                    <p className="text-xs font-semibold">{n.title}</p>
                    <p className="mt-0.5 text-xs text-[var(--brand-text-muted)]">{n.message}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Global Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-20 backdrop-blur-sm"
          onClick={() => setSearchOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border border-white/10 bg-[var(--brand-surface)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
              <Search className="h-4 w-4 text-[var(--brand-text-muted)]" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search transactions, accounts, or savings goals..."
                className="w-full bg-transparent text-sm text-[var(--brand-text)] placeholder:text-[var(--brand-text-muted)] focus:outline-none"
              />
              <button type="button" onClick={() => setSearchOpen(false)} className="text-xs text-[var(--brand-text-muted)]">
                Esc
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-4 space-y-4">
              <div>
                <p className="text-xs font-medium text-[var(--brand-text-muted)] mb-2">Transactions</p>
                {searchResults.txs.length === 0 ? (
                  <p className="text-xs text-[var(--brand-text-muted)]">No matching transactions</p>
                ) : (
                  <div className="space-y-1">
                    {searchResults.txs.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigate('/transactions');
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left hover:bg-white/5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{t.title}</p>
                          <p className="text-xs text-[var(--brand-text-muted)]">
                            {t.date} · {t.merchant || t.type}
                          </p>
                        </div>
                        <span className="font-mono-num text-sm font-medium">
                          {formatAmount(t.amountMinor)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {searchResults.accs.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-[var(--brand-text-muted)] mb-2">Accounts</p>
                  <div className="space-y-1">
                    {searchResults.accs.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          navigate('/accounts');
                        }}
                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left hover:bg-white/5"
                      >
                        <span className="text-sm">{a.name}</span>
                        <span className="font-mono-num text-sm">{formatAmount(a.currentBalanceMinor, a.currency)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick New Entry Modal */}
      {quickTxOpen && (
        <TransactionModal
          open={quickTxOpen}
          onClose={() => setQuickTxOpen(false)}
        />
      )}
    </div>
  );
};
