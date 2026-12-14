import React from 'react';

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div className={`animate-pulse rounded-lg bg-white/5 dark:bg-white/5 bg-slate-200/70 ${className}`} />
);

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-6">
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5"
        >
          <SkeletonBlock className="h-3 w-24" />
          <SkeletonBlock className="mt-3 h-7 w-36" />
          <SkeletonBlock className="mt-2 h-3 w-20" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2 rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
        <SkeletonBlock className="h-5 w-44" />
        <SkeletonBlock className="mt-4 h-64 w-full" />
      </div>
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[var(--brand-surface)] p-5">
        <SkeletonBlock className="h-5 w-36" />
        <SkeletonBlock className="mt-4 h-64 w-full" />
      </div>
    </div>
  </div>
);
