import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useBranding } from '../../providers/BrandingProvider';

interface PWAInstallButtonProps {
  variant?: 'header' | 'drawer' | 'card';
  alwaysShowTrigger?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  alwaysShowTrigger = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { branding } = useBranding();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  if (!isInstallable && !isIOS && !alwaysShowTrigger) {
    return null;
  }

  const label = isInstallable ? 'Install App' : isIOS ? 'Install on iOS' : 'Install App';

  const triggerButton =
    variant === 'drawer' ? (
      <button
        type="button"
        onClick={handleClick}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-primary)]/15 border border-[var(--brand-primary)]/35 px-3 py-2.5 text-sm font-medium text-[var(--brand-accent)] hover:bg-[var(--brand-primary)]/25 transition-colors"
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>{label}</span>
      </button>
    ) : variant === 'card' ? (
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-primary)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 transition-opacity whitespace-nowrap"
      >
        <Smartphone className="h-3.5 w-3.5 shrink-0" />
        <span>{isInstallable ? 'Install App on Device' : 'How to Install on Phone'}</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/10 px-2.5 sm:px-3 py-2 text-xs font-medium text-[var(--brand-text)] hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 shrink-0 text-[var(--brand-accent)]" />
        <span className="hidden sm:inline">{label}</span>
      </button>
    );

  return (
    <>
      {triggerButton}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setShowGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-6 text-[var(--brand-text)] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--brand-primary)]/15 text-[var(--brand-accent)]">
                  <Smartphone className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold">
                    Install {branding.appName}
                  </h3>
                  <p className="text-xs text-[var(--brand-text-muted)]">
                    Home screen app — no APK file needed
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close install guide"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-[var(--brand-text-muted)] hover:bg-white/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs leading-relaxed text-[var(--brand-text-muted)]">
              {isIOS ? (
                <div className="rounded-xl border border-white/10 bg-black/20 p-3.5 space-y-1.5">
                  <p className="font-semibold text-[var(--brand-text)]">iPhone / iPad (Safari)</p>
                  <p>1. Tap the <strong>Share</strong> icon in Safari&apos;s bottom toolbar.</p>
                  <p>2. Scroll down and tap <strong>Add to Home Screen</strong>.</p>
                  <p>3. Tap <strong>Add</strong> in the top-right corner.</p>
                </div>
              ) : (
                <div className="rounded-xl border border-white/10 bg-black/20 p-3.5 space-y-1.5">
                  <p className="font-semibold text-[var(--brand-text)]">Android (Chrome / Edge)</p>
                  <p>1. Open the app URL directly in Chrome (not inside an in-app browser or preview frame).</p>
                  <p>2. Tap the <strong>⋮ Menu</strong> button in the top-right corner of Chrome.</p>
                  <p>3. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>, then confirm <strong>Install</strong>.</p>
                </div>
              )}

              <p className="text-[11px]">
                Once added, the app opens full-screen from your home screen with offline caching and automatic updates.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-xl bg-[var(--brand-primary)] py-2.5 text-xs font-semibold text-white hover:opacity-90 transition-opacity"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
