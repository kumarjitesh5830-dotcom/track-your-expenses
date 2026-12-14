import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, Upload, Shield, Palette, CheckCircle2 } from 'lucide-react';
import { useAuth, formatAuthError } from '../providers/AuthProvider';
import { useFinanceData } from '../providers/FinanceDataProvider';
import { useBranding } from '../providers/BrandingProvider';
import { useToast } from '../components/ui/Toast';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { uploadValidatedStorageFile } from '../services/firestoreService';
import { clearOfflineUserCache } from '../utils/idbCache';
import { CURRENCY_META } from '../utils/money';
import type { CategoryKind, CurrencyCode, NumberFormatLocale } from '../types/finance';
import { firebaseConfigData } from '../firebase/config';
import { PWAInstallButton } from '../components/ui/PWAInstallButton';

type SettingsSection =
  | 'profile'
  | 'security'
  | 'appearance'
  | 'currency'
  | 'categories'
  | 'privacy'
  | 'app_info';

export const SettingsPage: React.FC = () => {
  const {
    firebaseUser,
    profile,
    isAdmin,
    updateDisplayProfile,
    changePassword,
    deleteAccountCompletely,
  } = useAuth();
  const {
    preferences,
    categories,
    updatePreferences,
    addCategory,
    removeCategory,
  } = useFinanceData();
  const { branding, themeMode, setThemeMode } = useBranding();
  const { pushToast } = useToast();

  const [section, setSection] = useState<SettingsSection>('profile');

  // Profile state
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Security state
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePw, setDeletePw] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Category creation state
  const [catName, setCatName] = useState('');
  const [catKind, setCatKind] = useState<CategoryKind>('expense');
  const [catColor, setCatColor] = useState('#7C3AED');
  const [catEssential, setCatEssential] = useState(false);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    setUploadingAvatar(true);
    try {
      const url = await uploadValidatedStorageFile(file, `users/${firebaseUser.uid}/avatar`, 'image');
      await updateDisplayProfile(displayName || profile?.displayName || 'Account Owner', url);
      pushToast({ kind: 'success', title: 'Profile picture updated' });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Avatar upload failed',
        message: err instanceof Error ? err.message : '',
      });
    } finally {
      setUploadingAvatar(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold">Settings Center</h2>
          <p className="text-xs text-[var(--brand-text-muted)]">
            Manage profile, security, localization, categories, offline cache, and Firebase diagnostics.
          </p>
        </div>
        {isAdmin && (
          <Link
            to="/branding-studio"
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white whitespace-nowrap"
          >
            <Palette className="h-3.5 w-3.5" />
            Open Branding Studio
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Settings Nav */}
        <div className="lg:col-span-3 space-y-1 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-3 h-fit">
          {(
            [
              ['profile', 'Profile'],
              ['security', 'Security & Account'],
              ['appearance', 'Appearance'],
              ['currency', 'Currency & Format'],
              ['categories', 'Categories'],
              ['privacy', 'Privacy & Offline'],
              ['app_info', 'Application & Firebase Info'],
            ] as Array<[SettingsSection, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`w-full rounded-xl px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                section === id
                  ? 'bg-[var(--brand-primary)]/15 text-[var(--brand-accent)]'
                  : 'text-[var(--brand-text-muted)] hover:bg-white/5 hover:text-[var(--brand-text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Settings Panel */}
        <div className="lg:col-span-9 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-6">
          {section === 'profile' && (
            <div className="max-w-lg space-y-5">
              <h3 className="text-base font-semibold">Account Profile</h3>
              <div className="flex items-center gap-4">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 px-3.5 py-2 text-xs font-medium hover:bg-white/5">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingAvatar ? 'Uploading...' : 'Upload Avatar'}
                  <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                </label>
                <span className="text-xs text-[var(--brand-text-muted)]">PNG, JPG, WebP up to 2MB</span>
              </div>

              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Display Name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-[var(--brand-text-muted)]">Email Address</p>
                  <p className="mt-1 font-medium">{profile?.email}</p>
                </div>
                <div>
                  <p className="text-[var(--brand-text-muted)]">Member Since</p>
                  <p className="mt-1 font-mono-num">{profile?.createdAt.slice(0, 10)}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  await updateDisplayProfile(displayName || 'Account Owner');
                  pushToast({ kind: 'success', title: 'Profile updated' });
                }}
                className="rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
              >
                Save Profile
              </button>
            </div>
          )}

          {section === 'security' && (
            <div className="max-w-lg space-y-6">
              <div className="space-y-4">
                <h3 className="text-base font-semibold">Change Password</h3>
                <p className="text-xs text-[var(--brand-text-muted)]">
                  Requires reauthentication for email/password accounts.
                </p>
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">Current Password</label>
                  <input
                    type="password"
                    value={currentPw}
                    onChange={(e) => setCurrentPw(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--brand-text-muted)]">New Password</label>
                  <input
                    type="password"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await changePassword(currentPw, newPw);
                      setCurrentPw('');
                      setNewPw('');
                      pushToast({ kind: 'success', title: 'Password updated' });
                    } catch (err) {
                      pushToast({ kind: 'error', title: 'Failed', message: formatAuthError(err) });
                    }
                  }}
                  className="rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white"
                >
                  Update Password
                </button>
              </div>

              <div className="border-t border-white/10 pt-5 space-y-3">
                <h4 className="text-sm font-semibold text-rose-400">Delete Account</h4>
                <p className="text-xs text-[var(--brand-text-muted)]">
                  Permanently deletes all your Firestore financial records and Firebase Auth account.
                </p>
                <input
                  type="password"
                  value={deletePw}
                  onChange={(e) => setDeletePw(e.target.value)}
                  placeholder="Current password (for email/password accounts)"
                  className="w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setDeleteOpen(true)}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-medium text-white hover:bg-rose-500"
                >
                  Delete Account Permanently
                </button>
              </div>
            </div>
          )}

          {section === 'appearance' && (
            <div className="max-w-lg space-y-4">
              <h3 className="text-base font-semibold">Theme & Appearance</h3>
              <div className="grid grid-cols-2 gap-3">
                {(['dark', 'light'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={async () => {
                      setThemeMode(mode);
                      await updatePreferences({ themeMode: mode });
                      pushToast({ kind: 'success', title: `Switched to ${mode} theme` });
                    }}
                    className={`rounded-xl border p-4 text-left text-xs capitalize ${
                      themeMode === mode
                        ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 font-semibold'
                        : 'border-white/10'
                    }`}
                  >
                    {mode} Mode
                  </button>
                ))}
              </div>
            </div>
          )}

          {section === 'currency' && (
            <div className="max-w-lg space-y-5">
              <h3 className="text-base font-semibold">Currency, Number & Date Format</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
                <div>
                  <label className="block text-[var(--brand-text-muted)]">Primary Currency</label>
                  <select
                    value={preferences.currency}
                    onChange={(e) => updatePreferences({ currency: e.target.value as CurrencyCode })}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                  >
                    {Object.entries(CURRENCY_META).map(([code, meta]) => (
                      <option key={code} value={code}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--brand-text-muted)]">Number Formatting</label>
                  <select
                    value={preferences.numberFormat}
                    onChange={(e) => updatePreferences({ numberFormat: e.target.value as NumberFormatLocale })}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2 text-sm"
                  >
                    <option value="en-IN">Indian (12,34,567.00)</option>
                    <option value="en-US">International (1,234,567.00)</option>
                    <option value="en-GB">UK (1,234,567.00)</option>
                  </select>
                </div>
              </div>
              <p className="text-xs text-[var(--brand-text-muted)]">
                All ledger values are computed in integer minor units (e.g., paise for INR).
              </p>
            </div>
          )}

          {section === 'categories' && (
            <div className="space-y-5">
              <h3 className="text-base font-semibold">Manage Categories</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!catName.trim()) return;
                  await addCategory({
                    name: catName.trim(),
                    kind: catKind,
                    color: catColor,
                    icon: 'Tag',
                    isEssential: catEssential,
                  });
                  setCatName('');
                  pushToast({ kind: 'success', title: 'Category created' });
                }}
                className="grid grid-cols-1 gap-2 sm:grid-cols-5 text-xs"
              >
                <input
                  type="text"
                  placeholder="Category name"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  className="sm:col-span-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2"
                />
                <select
                  value={catKind}
                  onChange={(e) => setCatKind(e.target.value as CategoryKind)}
                  className="rounded-xl border border-white/10 bg-[var(--brand-surface)] px-3 py-2"
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                  <option value="both">Both</option>
                </select>
                <label className="flex items-center gap-2 px-2">
                  <input
                    type="checkbox"
                    checked={catEssential}
                    onChange={(e) => setCatEssential(e.target.checked)}
                    className="h-4 w-4 accent-[var(--brand-primary)]"
                  />
                  Essential
                </label>
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--brand-primary)] px-3 py-2 font-medium text-white"
                >
                  Add
                </button>
              </form>

              <div className="divide-y divide-white/5">
                {categories.map((c) => (
                  <div key={c.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: c.color }} />
                      <span className="font-medium">{c.name}</span>
                      <span className="text-[var(--brand-text-muted)] capitalize">
                        · {c.kind} {c.isEssential ? '· Essential' : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeCategory(c.id)}
                      className="text-[var(--brand-text-muted)] hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'privacy' && (
            <div className="max-w-lg space-y-5 text-xs">
              <h3 className="text-base font-semibold">Privacy & Offline Persistence</h3>
              <label className="flex items-center justify-between gap-4 rounded-xl border border-white/10 p-4 cursor-pointer">
                <div>
                  <p className="font-medium text-sm">IndexedDB Local Offline Cache</p>
                  <p className="text-[var(--brand-text-muted)]">
                    Mirrors your isolated financial records locally for resilient offline reads.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.offlinePersistence}
                  onChange={(e) => updatePreferences({ offlinePersistence: e.target.checked })}
                  className="h-4 w-4 accent-[var(--brand-primary)]"
                />
              </label>

              <button
                type="button"
                onClick={async () => {
                  if (firebaseUser) await clearOfflineUserCache(firebaseUser.uid);
                  pushToast({ kind: 'success', title: 'Local offline cache cleared' });
                }}
                className="rounded-xl border border-white/10 px-4 py-2 font-medium hover:bg-white/5"
              >
                Clear Local IndexedDB Cache
              </button>
            </div>
          )}

          {section === 'app_info' && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[var(--brand-accent)]" />
                  <h3 className="text-base font-semibold">Application & Firebase Configuration</h3>
                </div>
                <PWAInstallButton variant="card" alwaysShowTrigger />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-white/10 bg-black/20 p-4">
                <div>
                  <p className="text-[var(--brand-text-muted)]">Active Brand Identity</p>
                  <p className="font-medium mt-0.5">{branding.appName} ({branding.shortName})</p>
                </div>
                <div>
                  <p className="text-[var(--brand-text-muted)]">Firebase Project ID</p>
                  <p className="font-mono-num mt-0.5">{firebaseConfigData?.projectId || 'Not configured'}</p>
                </div>
                <div>
                  <p className="text-[var(--brand-text-muted)]">Firestore Database ID</p>
                  <p className="font-mono-num mt-0.5">{firebaseConfigData?.firestoreDatabaseId || '(default)'}</p>
                </div>
                <div>
                  <p className="text-[var(--brand-text-muted)]">Admin Role Status</p>
                  <p className="mt-0.5 inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isAdmin ? 'Verified Brand Administrator' : 'Standard Isolated User'}
                  </p>
                </div>
              </div>
              <div className="space-y-1.5 text-[var(--brand-text-muted)] leading-relaxed">
                <p className="font-semibold text-[var(--brand-text)]">Firebase Console Enablement Checklist</p>
                <p>1. Authentication → Sign-in method: Enable Email/Password and Google providers.</p>
                <p>2. Authentication → Settings → Authorized domains: Add your hosting and preview domains.</p>
                <p>3. Storage: Enable Firebase Storage and deploy `storage.rules` for logo and receipt uploads.</p>
                <p>4. Cloud Functions & App Check: Deploy `functions/` for daily recurring execution and configure reCAPTCHA v3 site key for App Check enforcement.</p>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Permanently Delete Account"
        description="Enter your password (if using email/password) to reauthenticate and permanently erase all financial records."
        confirmLabel={deletingAccount ? 'Deleting...' : 'Delete Permanently'}
        destructive
        loading={deletingAccount}
        onConfirm={async () => {
          setDeletingAccount(true);
          try {
            await deleteAccountCompletely(deletePw || undefined);
            pushToast({ kind: 'info', title: 'Account permanently deleted' });
          } catch (err) {
            pushToast({ kind: 'error', title: 'Account deletion failed', message: formatAuthError(err) });
          } finally {
            setDeletingAccount(false);
          }
        }}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
};
