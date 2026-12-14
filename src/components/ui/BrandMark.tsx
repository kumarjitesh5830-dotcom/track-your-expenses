import React, { useState } from 'react';
import { Shield } from 'lucide-react';
import { useBranding } from '../../providers/BrandingProvider';
import { GENERATED_BRAND_EMBLEM } from '../../utils/defaultData';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  overrideSrc?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 'md', overrideSrc }) => {
  const { branding, themeMode } = useBranding();
  const [imgFailed, setImgFailed] = useState(false);

  const src =
    overrideSrc ||
    (themeMode === 'light' ? branding.lightLogoUrl || branding.logoUrl : branding.darkLogoUrl || branding.logoUrl) ||
    GENERATED_BRAND_EMBLEM;

  const dim = size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-9 w-9';

  if (imgFailed || !src) {
    return (
      <div
        className={`${dim} flex shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[var(--brand-primary)]/15 text-[var(--brand-accent)]`}
      >
        <Shield className="h-4 w-4" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={branding.appName}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${dim} shrink-0 rounded-xl border border-white/10 object-cover`}
    />
  );
};
