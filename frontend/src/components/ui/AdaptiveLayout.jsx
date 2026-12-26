import React from 'react';
import { AlertTriangle, RefreshCw, WifiOff, Inbox } from 'lucide-react';

export const AdaptivePageContainer = ({ children, className = '' }) => (
  <div className={`adaptive-container py-5 sm:py-7 space-y-6 ${className}`}>
    {children}
  </div>
);

export const AdaptiveAutoGrid = ({ children, minWidth = '16.5rem', className = '' }) => (
  <div
    className={`adaptive-auto-grid ${className}`}
    style={{ '--grid-min': minWidth }}
  >
    {children}
  </div>
);

export const AdaptiveWorkspaceSplit = ({ primary, secondary, className = '' }) => (
  <div className={`adaptive-workspace-split ${className}`}>
    <div className="min-w-0">{primary}</div>
    <aside className="min-w-0">{secondary}</aside>
  </div>
);

export const AdaptiveTableWrapper = ({ children, className = '' }) => (
  <div className={`w-full overflow-x-auto rounded-xl border border-[#E2DFD7] bg-white ${className}`}>
    {children}
  </div>
);

/**
 * Unified async UI boundary supporting distinct loading, offline, error+retry,
 * empty, and loaded states without layout shift.
 */
export const AsyncStateBoundary = ({
  loading = false,
  error = '',
  offline = typeof navigator !== 'undefined' ? !navigator.onLine : false,
  empty = false,
  onRetry = null,
  skeleton = null,
  emptyTitle = 'No items available',
  emptyDescription = 'Content will appear here once provisioned or published.',
  children
}) => {
  if (loading) {
    return skeleton || (
      <div className="p-6 rounded-xl border border-[#E2DFD7] bg-white animate-pulse text-xs text-[#525854]">
        Loading...
      </div>
    );
  }

  if (offline && empty) {
    return (
      <div className="p-6 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <WifiOff className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-bold">You appear to be offline</div>
            <p className="text-xs mt-0.5">Reconnect to the network to load fresh curriculum or lecture data.</p>
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#12352E] text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        )}
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-5 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3" role="alert">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-bold">Unable to load content</div>
            <p className="text-xs mt-0.5">{error}</p>
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#12352E] text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        )}
      </div>
    );
  }

  if (empty) {
    return (
      <div className="p-8 rounded-xl border border-dashed border-[#D5D0C5] bg-white text-center space-y-2">
        <div className="w-10 h-10 rounded-full bg-[#EBF2EF] text-[#12352E] flex items-center justify-center mx-auto">
          <Inbox className="w-5 h-5" />
        </div>
        <div className="text-sm font-bold text-[#12352E]">{emptyTitle}</div>
        <p className="text-xs text-[#525854] max-w-md mx-auto">{emptyDescription}</p>
      </div>
    );
  }

  return children;
};
