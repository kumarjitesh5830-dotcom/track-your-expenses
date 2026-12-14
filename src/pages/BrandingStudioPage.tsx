import React, { useEffect, useState } from 'react';
import {
  Undo2,
  Redo2,
  RotateCcw,
  Save,
  Download,
  Upload,
  Monitor,
  Smartphone,
  ShieldAlert,
  X,
  Image as ImageIcon,
} from 'lucide-react';
import { useAuth } from '../providers/AuthProvider';
import { useBranding } from '../providers/BrandingProvider';
import { useToast } from '../components/ui/Toast';
import { BrandMark } from '../components/ui/BrandMark';
import { uploadBrandAssetWithFallback, type BrandAssetField } from '../services/firestoreService';
import type { BrandingConfig } from '../types/finance';

export const BrandingStudioPage: React.FC = () => {
  const { firebaseUser, isAdmin } = useAuth();
  const {
    draftBranding,
    updateDraft,
    setPreviewOverride,
    canUndo,
    canRedo,
    undo,
    redo,
    saveBranding,
    cancelDraft,
    resetToDefault,
    exportBrandingJson,
    importBrandingJson,
    isSaving,
  } = useBranding();
  const { pushToast } = useToast();

  const [previewMode, setPreviewMode] = useState<'dashboard' | 'login' | 'signup'>('dashboard');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  useEffect(() => {
    setPreviewOverride(draftBranding);
    return () => setPreviewOverride(null);
  }, [draftBranding, setPreviewOverride]);

  if (!isAdmin) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[var(--brand-surface)] p-10 text-center max-w-lg mx-auto mt-10">
        <ShieldAlert className="mx-auto h-10 w-10 text-amber-400" />
        <h2 className="mt-4 font-display text-lg font-semibold">Owner / Admin Access Required</h2>
        <p className="mt-2 text-xs text-[var(--brand-text-muted)]">
          Global Branding Studio changes apply to the entire application identity (`appConfig/branding`) and are restricted by Firestore Security Rules to verified administrators. You can still customize personal appearance and theme in Settings.
        </p>
      </div>
    );
  }

  const handleAssetUpload = async (field: BrandAssetField, file?: File) => {
    if (!file) return;
    setUploadingField(field);
    try {
      const { url, mode } = await uploadBrandAssetWithFallback(file, field);
      if (field === 'loginLogoUrl' || field === 'loginBgUrl') {
        updateDraft((prev) => ({
          ...prev,
          authBranding: { ...prev.authBranding, [field]: url },
        }));
      } else {
        updateDraft((prev) => ({ ...prev, [field]: url }));
      }
      pushToast({
        kind: 'success',
        title: 'Asset ready in draft',
        message:
          mode === 'storage'
            ? 'Uploaded to Firebase Storage. Click Save Global Brand to publish.'
            : 'Optimized for Firestore Brand Assets. Click Save Global Brand to publish.',
      });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Upload failed',
        message: err instanceof Error ? err.message : 'Unable to process the selected image.',
      });
    } finally {
      setUploadingField(null);
    }
  };

  const clearAsset = (field: BrandAssetField) => {
    if (field === 'loginLogoUrl' || field === 'loginBgUrl') {
      updateDraft((prev) => ({
        ...prev,
        authBranding: { ...prev.authBranding, [field]: '' },
      }));
    } else {
      updateDraft((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const handleSave = async () => {
    if (!firebaseUser) return;
    try {
      await saveBranding(firebaseUser.uid);
      pushToast({ kind: 'success', title: 'Global branding saved', message: 'Persisted to Firestore appConfig/branding.' });
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Failed to save branding',
        message: err instanceof Error ? err.message : '',
      });
    }
  };

  const handleExport = () => {
    const json = exportBrandingJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `branding_config_${draftBranding.shortName.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importBrandingJson(text);
    if (res.ok) {
      pushToast({ kind: 'success', title: 'Branding configuration imported to draft' });
    } else {
      pushToast({ kind: 'error', title: 'Import failed', message: res.error });
    }
  };

  return (
    <div className="space-y-6">
      {/* Studio Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-4">
        <div>
          <h2 className="font-display text-lg font-semibold">Custom Branding Studio</h2>
          <p className="text-xs text-[var(--brand-text-muted)]">
            Live global identity editor persisted in Firestore & Firebase Storage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canUndo}
            onClick={undo}
            title="Undo"
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-3 py-2 text-xs disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={redo}
            title="Redo"
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-3 py-2 text-xs disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" />
            Redo
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-3 py-2 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-white/10 px-3 py-2 text-xs">
            <Upload className="h-3.5 w-3.5" />
            Import
            <input type="file" accept=".json" onChange={handleImport} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() => resetToDefault(firebaseUser?.uid)}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-3 py-2 text-xs text-amber-400"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={cancelDraft}
            className="rounded-xl border border-white/10 px-3 py-2 text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {isSaving ? 'Saving...' : 'Save Global Brand'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Controls Column */}
        <div className="xl:col-span-7 space-y-6">
          {/* 1. Identity */}
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-4">
            <h3 className="text-sm font-semibold">Brand Identity & Assets</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Application Name</label>
                <input
                  type="text"
                  value={draftBranding.appName}
                  onChange={(e) => updateDraft((p) => ({ ...p, appName: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Short Name</label>
                <input
                  type="text"
                  value={draftBranding.shortName}
                  onChange={(e) => updateDraft((p) => ({ ...p, shortName: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--brand-text-muted)]">Tagline</label>
                <input
                  type="text"
                  value={draftBranding.tagline}
                  onChange={(e) => updateDraft((p) => ({ ...p, tagline: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-2">
              {(
                [
                  ['logoUrl', 'Primary Logo'],
                  ['lightLogoUrl', 'Light Mode Logo'],
                  ['darkLogoUrl', 'Dark Mode Logo'],
                  ['faviconUrl', 'Favicon'],
                  ['appIconUrl', 'Application Icon'],
                ] as const
              ).map(([field, label]) => {
                const currentVal = draftBranding[field] || '';
                const displayInputVal = currentVal.startsWith('data:image/') ? 'Uploaded inline asset' : currentVal;
                return (
                  <div key={field} className="flex items-center gap-2.5 rounded-xl border border-white/10 p-2.5 text-xs">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-black/25">
                      {currentVal ? (
                        <img src={currentVal} alt={label} className="h-full w-full object-cover" />
                      ) : (
                        <ImageIcon className="h-4 w-4 text-[var(--brand-text-muted)]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{label}</p>
                      <input
                        type="text"
                        value={displayInputVal}
                        readOnly={currentVal.startsWith('data:image/')}
                        onChange={(e) => updateDraft((p) => ({ ...p, [field]: e.target.value }))}
                        placeholder="https://... or upload"
                        className="mt-0.5 w-full bg-transparent text-[11px] text-[var(--brand-text-muted)] focus:outline-none truncate"
                      />
                    </div>
                    {currentVal && (
                      <button
                        type="button"
                        onClick={() => clearAsset(field)}
                        aria-label={`Clear ${label}`}
                        className="rounded-lg p-1 text-[var(--brand-text-muted)] hover:bg-white/10 hover:text-[var(--brand-text)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <label className="cursor-pointer rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] font-medium hover:bg-white/5 shrink-0">
                      {uploadingField === field ? 'Uploading...' : 'Upload'}
                      <input
                        type="file"
                        accept="image/*,.ico,.svg,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.currentTarget.value = '';
                          handleAssetUpload(field, f);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Colors */}
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-4">
            <h3 className="text-sm font-semibold">Color System</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {(
                [
                  ['primary', 'Primary'],
                  ['secondary', 'Secondary'],
                  ['accent', 'Accent'],
                  ['background', 'Background'],
                  ['surface', 'Surface'],
                  ['text', 'Text'],
                  ['success', 'Success'],
                  ['warning', 'Warning'],
                  ['danger', 'Danger'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="flex items-center justify-between rounded-xl border border-white/10 px-3 py-2 text-xs">
                  <span>{label}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-[11px] text-[var(--brand-text-muted)]">
                      {draftBranding.colors[key]}
                    </span>
                    <input
                      type="color"
                      value={draftBranding.colors[key]}
                      onChange={(e) =>
                        updateDraft((p) => ({ ...p, colors: { ...p.colors, [key]: e.target.value } }))
                      }
                      className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 3. Typography & Layout */}
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-4">
            <h3 className="text-sm font-semibold">Typography & Layout Tokens</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 text-xs">
              <div>
                <label className="block text-[var(--brand-text-muted)]">Heading Font</label>
                <select
                  value={draftBranding.typography.headingFont}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      typography: { ...p.typography, headingFont: e.target.value as BrandingConfig['typography']['headingFont'] },
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-2.5 py-2"
                >
                  <option value="Outfit">Outfit</option>
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                  <option value="Manrope">Manrope</option>
                  <option value="DM Sans">DM Sans</option>
                  <option value="Playfair Display">Playfair Display</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--brand-text-muted)]">Body Font</label>
                <select
                  value={draftBranding.typography.bodyFont}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      typography: { ...p.typography, bodyFont: e.target.value as BrandingConfig['typography']['bodyFont'] },
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-2.5 py-2"
                >
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                  <option value="DM Sans">DM Sans</option>
                  <option value="Manrope">Manrope</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--brand-text-muted)]">Border Radius</label>
                <select
                  value={draftBranding.layout.borderRadius}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      layout: { ...p.layout, borderRadius: e.target.value as BrandingConfig['layout']['borderRadius'] },
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-2.5 py-2"
                >
                  <option value="sharp">Sharp (6px)</option>
                  <option value="balanced">Balanced (12px)</option>
                  <option value="soft">Soft (18px)</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--brand-text-muted)]">Sidebar Mode</label>
                <select
                  value={draftBranding.layout.sidebarStyle}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      layout: { ...p.layout, sidebarStyle: e.target.value as BrandingConfig['layout']['sidebarStyle'] },
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-2.5 py-2"
                >
                  <option value="expanded">Expanded</option>
                  <option value="compact">Compact</option>
                  <option value="glass">Glass</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--brand-text-muted)]">Card Surface</label>
                <select
                  value={draftBranding.layout.cardStyle}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      layout: { ...p.layout, cardStyle: e.target.value as BrandingConfig['layout']['cardStyle'] },
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-2.5 py-2"
                >
                  <option value="bordered">Bordered</option>
                  <option value="elevated">Elevated</option>
                  <option value="flat">Flat</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--brand-text-muted)]">Button Style</label>
                <select
                  value={draftBranding.layout.buttonStyle}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      layout: { ...p.layout, buttonStyle: e.target.value as BrandingConfig['layout']['buttonStyle'] },
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[var(--brand-surface)] px-2.5 py-2"
                >
                  <option value="solid">Solid</option>
                  <option value="outline">Outline</option>
                  <option value="soft">Soft</option>
                </select>
              </div>
            </div>
          </div>

          {/* 4. Auth Branding */}
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-4">
            <h3 className="text-sm font-semibold">Authentication Screen Branding</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div>
                <label className="block text-[var(--brand-text-muted)]">Login Headline</label>
                <input
                  type="text"
                  value={draftBranding.authBranding.loginHeadline}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      authBranding: { ...p.authBranding, loginHeadline: e.target.value },
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[var(--brand-text-muted)]">Signup Headline</label>
                <input
                  type="text"
                  value={draftBranding.authBranding.signupHeadline}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      authBranding: { ...p.authBranding, signupHeadline: e.target.value },
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[var(--brand-text-muted)]">Forgot Password Headline</label>
                <input
                  type="text"
                  value={draftBranding.authBranding.forgotHeadline}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      authBranding: { ...p.authBranding, forgotHeadline: e.target.value },
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-[var(--brand-text-muted)]">Loading Screen Message</label>
                <input
                  type="text"
                  value={draftBranding.authBranding.loadingLabel}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      authBranding: { ...p.authBranding, loadingLabel: e.target.value },
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
              {(
                [
                  ['loginLogoUrl', 'Login Screen Logo'],
                  ['loginBgUrl', 'Auth Background Visual'],
                ] as const
              ).map(([field, label]) => {
                const currentVal = draftBranding.authBranding[field] || '';
                const displayInputVal = currentVal.startsWith('data:image/') ? 'Uploaded inline asset' : currentVal;
                return (
                  <div key={field} className="flex items-center gap-2.5 rounded-xl border border-white/10 p-2.5 text-xs">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-black/25">
                      {currentVal ? (
                        <img src={currentVal} alt={label} className="h-full w-full object-cover" />
                      ) : (
                        <ImageIcon className="h-4 w-4 text-[var(--brand-text-muted)]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{label}</p>
                      <input
                        type="text"
                        value={displayInputVal}
                        readOnly={currentVal.startsWith('data:image/')}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            authBranding: { ...p.authBranding, [field]: e.target.value },
                          }))
                        }
                        placeholder="https://... or upload"
                        className="mt-0.5 w-full bg-transparent text-[11px] text-[var(--brand-text-muted)] focus:outline-none truncate"
                      />
                    </div>
                    {currentVal && (
                      <button
                        type="button"
                        onClick={() => clearAsset(field)}
                        aria-label={`Clear ${label}`}
                        className="rounded-lg p-1 text-[var(--brand-text-muted)] hover:bg-white/10 hover:text-[var(--brand-text)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <label className="cursor-pointer rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] font-medium hover:bg-white/5 shrink-0">
                      {uploadingField === field ? 'Uploading...' : 'Upload'}
                      <input
                        type="file"
                        accept="image/*,.ico,.svg,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.currentTarget.value = '';
                          handleAssetUpload(field, f);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Preview Column */}
        <div className="xl:col-span-5">
          <div className="sticky top-20 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-xl bg-black/25 p-1 text-xs">
                {(['dashboard', 'login', 'signup'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPreviewMode(m)}
                    className={`rounded-lg px-2.5 py-1 capitalize ${
                      previewMode === m ? 'bg-[var(--brand-primary)] text-white' : 'text-[var(--brand-text-muted)]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 rounded-xl bg-black/25 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setViewportMode('desktop')}
                  className={`rounded-lg p-1.5 ${viewportMode === 'desktop' ? 'bg-white/15' : 'opacity-60'}`}
                  aria-label="Desktop preview"
                >
                  <Monitor className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewportMode('mobile')}
                  className={`rounded-lg p-1.5 ${viewportMode === 'mobile' ? 'bg-white/15' : 'opacity-60'}`}
                  aria-label="Mobile preview"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div
              className={`mx-auto overflow-hidden rounded-2xl border border-white/15 p-5 transition-all ${
                viewportMode === 'mobile' ? 'max-w-[300px]' : 'w-full'
              }`}
              style={{
                backgroundColor: draftBranding.colors.background,
                color: draftBranding.colors.text,
              }}
            >
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandMark
                    size="sm"
                    overrideSrc={
                      previewMode === 'dashboard'
                        ? draftBranding.logoUrl
                        : draftBranding.authBranding.loginLogoUrl || draftBranding.logoUrl
                    }
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{draftBranding.appName}</p>
                    <p className="truncate text-[10px] opacity-70">{draftBranding.tagline}</p>
                  </div>
                </div>
                {draftBranding.faviconUrl && (
                  <img
                    src={draftBranding.faviconUrl}
                    alt="Favicon preview"
                    title="Browser Favicon"
                    className="h-5 w-5 rounded border border-white/15 object-cover shrink-0"
                  />
                )}
              </div>

              {previewMode === 'dashboard' ? (
                <div className="mt-4 space-y-3">
                  <div
                    className="rounded-xl p-3.5 border border-white/10"
                    style={{ backgroundColor: draftBranding.colors.surface }}
                  >
                    <p className="text-[11px] opacity-70">Net Worth</p>
                    <p className="mt-1 font-mono-num text-lg font-semibold">₹12,48,500</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div
                      className="rounded-xl p-3 border border-white/10"
                      style={{ backgroundColor: draftBranding.colors.surface }}
                    >
                      <p className="text-[10px] opacity-70">Income</p>
                      <p className="font-mono-num text-sm font-semibold" style={{ color: draftBranding.colors.success }}>
                        +₹1,45,000
                      </p>
                    </div>
                    <div
                      className="rounded-xl p-3 border border-white/10"
                      style={{ backgroundColor: draftBranding.colors.surface }}
                    >
                      <p className="text-[10px] opacity-70">Expense</p>
                      <p className="font-mono-num text-sm font-semibold" style={{ color: draftBranding.colors.danger }}>
                        -₹52,400
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="w-full rounded-xl py-2 text-xs font-medium text-white"
                    style={{ backgroundColor: draftBranding.colors.primary }}
                  >
                    Primary Action
                  </button>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {draftBranding.authBranding.loginBgUrl && (
                    <div className="relative h-20 overflow-hidden rounded-xl border border-white/10">
                      <img
                        src={draftBranding.authBranding.loginBgUrl}
                        alt="Auth background preview"
                        className="h-full w-full object-cover opacity-75"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                      <p className="absolute bottom-2 left-3 right-3 text-xs font-semibold text-white line-clamp-2">
                        {previewMode === 'login'
                          ? draftBranding.authBranding.loginHeadline
                          : draftBranding.authBranding.signupHeadline}
                      </p>
                    </div>
                  )}
                  {!draftBranding.authBranding.loginBgUrl && (
                    <p className="text-sm font-semibold">
                      {previewMode === 'login'
                        ? draftBranding.authBranding.loginHeadline
                        : draftBranding.authBranding.signupHeadline}
                    </p>
                  )}
                  <div
                    className="rounded-xl p-3 border border-white/10 space-y-2"
                    style={{ backgroundColor: draftBranding.colors.surface }}
                  >
                    <div className="h-7 rounded-lg bg-white/10" />
                    <div className="h-7 rounded-lg bg-white/10" />
                    <div
                      className="h-8 rounded-lg flex items-center justify-center text-xs font-medium text-white"
                      style={{ backgroundColor: draftBranding.colors.primary }}
                    >
                      {previewMode === 'login' ? 'Sign In' : 'Create Account'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
