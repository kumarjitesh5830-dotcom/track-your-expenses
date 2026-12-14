import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { BrandingConfig } from '../types/finance';
import { DEFAULT_BRANDING_CONFIG } from '../utils/defaultData';
import { fetchGlobalBranding, saveGlobalBranding } from '../services/firestoreService';
import { isFirebaseConfigured } from '../firebase/config';

const LOCAL_BRAND_CACHE_KEY = 'app_branding_cache_v1';

interface BrandingContextValue {
  branding: BrandingConfig;
  draftBranding: BrandingConfig;
  setDraftBranding: (next: BrandingConfig) => void;
  updateDraft: (updater: (prev: BrandingConfig) => BrandingConfig) => void;
  previewOverride: BrandingConfig | null;
  setPreviewOverride: (cfg: BrandingConfig | null) => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  saveBranding: (uid: string) => Promise<void>;
  cancelDraft: () => void;
  resetToDefault: (uid?: string) => Promise<void>;
  exportBrandingJson: () => string;
  importBrandingJson: (raw: string) => { ok: boolean; error?: string };
  isSaving: boolean;
  themeMode: 'dark' | 'light';
  setThemeMode: (mode: 'dark' | 'light') => void;
}

const BrandingContext = createContext<BrandingContextValue | undefined>(undefined);

function applyCssBranding(cfg: BrandingConfig, themeMode: 'dark' | 'light') {
  const root = document.documentElement;
  const radiusMap = {
    sharp: '6px',
    balanced: '12px',
    soft: '18px',
  };

  if (themeMode === 'dark') {
    root.classList.add('dark');
    root.style.setProperty('--brand-bg', cfg.colors.background);
    root.style.setProperty('--brand-surface', cfg.colors.surface);
    root.style.setProperty('--brand-text', cfg.colors.text);
  } else {
    root.classList.remove('dark');
    root.style.setProperty('--brand-bg', '#F8FAFC');
    root.style.setProperty('--brand-surface', '#FFFFFF');
    root.style.setProperty('--brand-text', '#0F172A');
  }

  root.style.setProperty('--brand-primary', cfg.colors.primary);
  root.style.setProperty('--brand-secondary', cfg.colors.secondary);
  root.style.setProperty('--brand-accent', cfg.colors.accent);
  root.style.setProperty('--brand-success', cfg.colors.success);
  root.style.setProperty('--brand-warning', cfg.colors.warning);
  root.style.setProperty('--brand-danger', cfg.colors.danger);
  root.style.setProperty('--brand-font-heading', `'${cfg.typography.headingFont}', sans-serif`);
  root.style.setProperty('--brand-font-body', `'${cfg.typography.bodyFont}', sans-serif`);
  root.style.setProperty('--brand-radius', radiusMap[cfg.layout.borderRadius] || '12px');

  document.title = `${cfg.appName} — ${cfg.tagline}`;

  const iconHref = cfg.faviconUrl || cfg.logoUrl;
  if (iconHref) {
    let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = iconHref;
  }
}

export const BrandingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [branding, setBranding] = useState<BrandingConfig>(() => {
    try {
      const cached = localStorage.getItem(LOCAL_BRAND_CACHE_KEY);
      if (cached) return { ...DEFAULT_BRANDING_CONFIG, ...JSON.parse(cached) };
    } catch {
      // Ignore cache error
    }
    return DEFAULT_BRANDING_CONFIG;
  });

  const [draftBranding, setDraftState] = useState<BrandingConfig>(branding);
  const [previewOverride, setPreviewOverride] = useState<BrandingConfig | null>(null);
  const [history, setHistory] = useState<BrandingConfig[]>([]);
  const [future, setFuture] = useState<BrandingConfig[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('app_theme_mode');
    return saved === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    localStorage.setItem('app_theme_mode', themeMode);
    applyCssBranding(previewOverride || branding, themeMode);
  }, [branding, previewOverride, themeMode]);

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    let active = true;
    fetchGlobalBranding().then((remote) => {
      if (!active || !remote) return;
      const merged: BrandingConfig = {
        ...DEFAULT_BRANDING_CONFIG,
        ...remote,
        colors: { ...DEFAULT_BRANDING_CONFIG.colors, ...(remote.colors || {}) },
        typography: { ...DEFAULT_BRANDING_CONFIG.typography, ...(remote.typography || {}) },
        layout: { ...DEFAULT_BRANDING_CONFIG.layout, ...(remote.layout || {}) },
        authBranding: { ...DEFAULT_BRANDING_CONFIG.authBranding, ...(remote.authBranding || {}) },
      };
      setBranding(merged);
      setDraftState(merged);
      try {
        localStorage.setItem(LOCAL_BRAND_CACHE_KEY, JSON.stringify(merged));
      } catch {
        // Ignore storage quota errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const setDraftBranding = useCallback(
    (next: BrandingConfig) => {
      setHistory((h) => [...h.slice(-19), draftBranding]);
      setFuture([]);
      setDraftState(next);
    },
    [draftBranding]
  );

  const updateDraft = useCallback(
    (updater: (prev: BrandingConfig) => BrandingConfig) => {
      setHistory((h) => [...h.slice(-19), draftBranding]);
      setFuture([]);
      setDraftState((prev) => updater(prev));
    },
    [draftBranding]
  );

  const undo = useCallback(() => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setFuture((f) => [draftBranding, ...f]);
    setDraftState(prev);
  }, [history, draftBranding]);

  const redo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setHistory((h) => [...h, draftBranding]);
    setDraftState(next);
  }, [future, draftBranding]);

  const saveBranding = useCallback(
    async (uid: string) => {
      setIsSaving(true);
      try {
        await saveGlobalBranding(draftBranding, uid);
        const committed = { ...draftBranding, updatedAt: new Date().toISOString(), updatedBy: uid };
        setBranding(committed);
        setPreviewOverride(null);
        try {
          localStorage.setItem(LOCAL_BRAND_CACHE_KEY, JSON.stringify(committed));
        } catch {
          // Ignore storage quota errors
        }
      } finally {
        setIsSaving(false);
      }
    },
    [draftBranding]
  );

  const cancelDraft = useCallback(() => {
    setDraftState(branding);
    setPreviewOverride(null);
    setHistory([]);
    setFuture([]);
  }, [branding]);

  const resetToDefault = useCallback(async (uid?: string) => {
    setHistory((h) => [...h.slice(-19), draftBranding]);
    setDraftState(DEFAULT_BRANDING_CONFIG);
    if (uid) {
      setIsSaving(true);
      try {
        await saveGlobalBranding(DEFAULT_BRANDING_CONFIG, uid);
        setBranding(DEFAULT_BRANDING_CONFIG);
        setPreviewOverride(null);
        try {
          localStorage.setItem(LOCAL_BRAND_CACHE_KEY, JSON.stringify(DEFAULT_BRANDING_CONFIG));
        } catch {
          // Ignore storage quota errors
        }
      } finally {
        setIsSaving(false);
      }
    }
  }, [draftBranding]);

  const exportBrandingJson = useCallback(() => {
    return JSON.stringify(draftBranding, null, 2);
  }, [draftBranding]);

  const importBrandingJson = useCallback(
    (raw: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(raw) as Partial<BrandingConfig>;
        if (!parsed.appName || !parsed.shortName || !parsed.colors) {
          return { ok: false, error: 'Missing required appName, shortName, or colors fields.' };
        }
        const merged: BrandingConfig = {
          ...DEFAULT_BRANDING_CONFIG,
          ...parsed,
          colors: { ...DEFAULT_BRANDING_CONFIG.colors, ...(parsed.colors || {}) },
          typography: { ...DEFAULT_BRANDING_CONFIG.typography, ...(parsed.typography || {}) },
          layout: { ...DEFAULT_BRANDING_CONFIG.layout, ...(parsed.layout || {}) },
          authBranding: { ...DEFAULT_BRANDING_CONFIG.authBranding, ...(parsed.authBranding || {}) },
          updatedAt: new Date().toISOString(),
        };
        setDraftBranding(merged);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Invalid JSON syntax.' };
      }
    },
    [setDraftBranding]
  );

  return (
    <BrandingContext.Provider
      value={{
        branding,
        draftBranding,
        setDraftBranding,
        updateDraft,
        previewOverride,
        setPreviewOverride,
        canUndo: history.length > 0,
        canRedo: future.length > 0,
        undo,
        redo,
        saveBranding,
        cancelDraft,
        resetToDefault,
        exportBrandingJson,
        importBrandingJson,
        isSaving,
        themeMode,
        setThemeMode,
      }}
    >
      {children}
    </BrandingContext.Provider>
  );
};

export function useBranding() {
  const ctx = useContext(BrandingContext);
  if (!ctx) throw new Error('useBranding must be used inside BrandingProvider');
  return ctx;
}
