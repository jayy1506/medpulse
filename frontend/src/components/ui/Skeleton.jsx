import React from 'react';

export const Skeleton = ({ className = '', ...props }) => (
  <div
    aria-hidden="true"
    className={`animate-pulse bg-[#E8E4DA] dark:bg-neutral-800 rounded-lg ${className}`}
    {...props}
  />
);

export const SkeletonText = ({ lines = 3, className = '' }) => (
  <div className={`space-y-2 ${className}`} aria-busy="true">
    {Array.from({ length: lines }).map((_, i) => (
      <Skeleton
        key={i}
        className={`h-4 ${i === lines - 1 ? 'w-3/5' : 'w-full'}`}
      />
    ))}
  </div>
);

export const SkeletonAppShell = () => (
  <div className="min-h-screen bg-[#F5F3ED] flex flex-col" aria-busy="true" aria-label="Loading application shell">
    <div className="h-16 bg-white border-b border-[#E2DFD7] px-6 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <Skeleton className="w-9 h-9 rounded-xl" />
        <Skeleton className="h-5 w-40" />
      </div>
      <div className="flex items-center gap-3">
        <Skeleton className="h-8 w-24 rounded-lg hidden sm:block" />
        <Skeleton className="w-9 h-9 rounded-full" />
      </div>
    </div>
    <div className="adaptive-container py-6 space-y-6">
      <Skeleton className="h-32 w-full rounded-2xl" />
      <SkeletonStatsRow />
    </div>
  </div>
);

export const SkeletonStatsRow = ({ count = 4 }) => (
  <div className="adaptive-auto-grid" style={{ '--grid-min': '13rem' }} aria-busy="true">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="p-4 rounded-xl border border-[#E2DFD7] bg-white space-y-2.5">
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-7 w-1/3" />
        <Skeleton className="h-3 w-2/3" />
      </div>
    ))}
  </div>
);

export const SkeletonCard = ({ className = '' }) => (
  <div className={`p-5 border border-[#E2DFD7] rounded-2xl bg-white space-y-4 ${className}`} aria-busy="true">
    <div className="flex items-center gap-3">
      <Skeleton className="w-10 h-10 rounded-xl" />
      <div className="space-y-1.5 flex-1">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-3 w-1/4" />
      </div>
    </div>
    <Skeleton className="h-16 w-full rounded-xl" />
    <div className="flex justify-between items-center pt-2">
      <Skeleton className="h-4 w-1/4" />
      <Skeleton className="h-8 w-20 rounded-lg" />
    </div>
  </div>
);

export const SkeletonModuleCard = () => (
  <div className="p-4 rounded-xl border border-[#E2DFD7] bg-white space-y-3" aria-busy="true">
    <div className="flex justify-between items-center">
      <Skeleton className="h-4 w-20 rounded-full" />
      <Skeleton className="h-4 w-14" />
    </div>
    <Skeleton className="h-5 w-4/5" />
    <Skeleton className="h-3 w-full" />
    <Skeleton className="h-2 w-full rounded-full" />
  </div>
);

export const SkeletonLectureThumbnail = () => (
  <div className="rounded-xl border border-[#E2DFD7] bg-white overflow-hidden" aria-busy="true">
    <Skeleton className="aspect-video w-full rounded-none" />
    <div className="p-3 space-y-2">
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-3 w-1/2" />
    </div>
  </div>
);

export const SkeletonVideoPlayer = () => (
  <div className="rounded-xl border border-[#E2DFD7] bg-white overflow-hidden" aria-busy="true">
    <Skeleton className="aspect-video w-full rounded-none" />
    <div className="p-4 flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1.5 flex-1 min-w-[12rem]">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-3 w-1/3" />
      </div>
      <Skeleton className="h-9 w-36 rounded-lg" />
    </div>
  </div>
);

export const SkeletonLecturePlaylist = ({ items = 4 }) => (
  <div className="rounded-xl border border-[#E2DFD7] bg-white p-3 space-y-2.5" aria-busy="true">
    <Skeleton className="h-4 w-32 mb-2" />
    {Array.from({ length: items }).map((_, i) => (
      <div key={i} className="flex items-center gap-3 p-2 rounded-lg border border-[#E2DFD7]/60">
        <Skeleton className="w-24 aspect-video rounded-md shrink-0" />
        <div className="flex-1 space-y-1.5">
          <Skeleton className="h-3.5 w-4/5" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      </div>
    ))}
  </div>
);

export const SkeletonTable = ({ rows = 5, cols = 4 }) => (
  <div className="rounded-xl border border-[#E2DFD7] bg-white overflow-hidden" aria-busy="true">
    <div className="p-3 border-b border-[#E2DFD7] flex gap-3">
      {Array.from({ length: cols }).map((_, c) => (
        <Skeleton key={c} className="h-4 flex-1" />
      ))}
    </div>
    <div className="divide-y divide-[#E2DFD7]">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="p-3 flex gap-3">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className="h-4 flex-1" />
          ))}
        </div>
      ))}
    </div>
  </div>
);

export const SkeletonClinicalPortfolio = () => (
  <div className="space-y-4" aria-busy="true">
    <SkeletonStatsRow count={4} />
    <Skeleton className="h-24 w-full rounded-xl" />
    <SkeletonTable rows={4} cols={4} />
  </div>
);

export const SkeletonAssessment = () => (
  <div className="p-6 rounded-2xl border border-[#E2DFD7] bg-white space-y-5" aria-busy="true">
    <div className="flex justify-between items-center">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-6 w-20 rounded-full" />
    </div>
    <Skeleton className="h-6 w-5/6" />
    <div className="space-y-2.5">
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full rounded-xl" />
      ))}
    </div>
  </div>
);

export const SkeletonChart = () => (
  <div className="p-5 rounded-xl border border-[#E2DFD7] bg-white space-y-4" aria-busy="true">
    <Skeleton className="h-5 w-44" />
    <div className="h-44 flex items-end gap-3 pt-4">
      {[45, 70, 55, 85, 60, 75].map((h, i) => (
        <Skeleton key={i} className="flex-1 rounded-t-md" style={{ height: `${h}%` }} />
      ))}
    </div>
  </div>
);

export const SkeletonProfile = () => (
  <div className="p-5 rounded-xl border border-[#E2DFD7] bg-white flex items-center gap-4" aria-busy="true">
    <Skeleton className="w-14 h-14 rounded-full shrink-0" />
    <div className="space-y-2 flex-1">
      <Skeleton className="h-5 w-48" />
      <Skeleton className="h-3.5 w-64" />
    </div>
  </div>
);

export const SkeletonLexiHistory = ({ items = 4 }) => (
  <div className="space-y-2 p-2" aria-busy="true">
    {Array.from({ length: items }).map((_, i) => (
      <div key={i} className="p-2.5 rounded-lg border border-[#E2DFD7]/60 space-y-1.5">
        <Skeleton className="h-3.5 w-4/5" />
        <Skeleton className="h-3 w-1/3" />
      </div>
    ))}
  </div>
);

export const SkeletonInstitutionDashboard = () => (
  <div className="space-y-6" aria-busy="true">
    <Skeleton className="h-28 w-full rounded-2xl" />
    <SkeletonStatsRow count={4} />
    <SkeletonTable rows={6} cols={5} />
  </div>
);

export const SkeletonNotifications = ({ items = 3 }) => (
  <div className="space-y-2 p-3" aria-busy="true">
    {Array.from({ length: items }).map((_, i) => (
      <div key={i} className="flex items-start gap-2.5">
        <Skeleton className="w-2 h-2 rounded-full mt-1.5 shrink-0" />
        <div className="flex-1 space-y-1">
          <Skeleton className="h-3.5 w-5/6" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      </div>
    ))}
  </div>
);

export default Skeleton;
