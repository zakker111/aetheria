import React from 'react';
import type { DramaHeadlineItem, DramaHeadlineTone } from '../types';

interface LivingHeadlinesTickerProps {
  headline: DramaHeadlineItem | null;
  queueCount?: number;
  suppressed?: boolean;
  onPauseChange?: (paused: boolean) => void;
  onLocate?: (headline: DramaHeadlineItem) => void;
  onInspect?: (headline: DramaHeadlineItem) => void;
  onDismiss: () => void;
}

const TONE_STYLES: Record<DramaHeadlineTone, { border: string; badge: string; accent: string }> = {
  crimson: {
    border: 'border-rose-500/45',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    accent: 'text-rose-300',
  },
  amber: {
    border: 'border-amber-400/45',
    badge: 'bg-amber-400/15 text-amber-300 border-amber-400/35',
    accent: 'text-amber-300',
  },
  sky: {
    border: 'border-sky-400/45',
    badge: 'bg-sky-400/15 text-sky-300 border-sky-400/35',
    accent: 'text-sky-300',
  },
  emerald: {
    border: 'border-emerald-400/45',
    badge: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/35',
    accent: 'text-emerald-300',
  },
};

export const LivingHeadlinesTicker: React.FC<LivingHeadlinesTickerProps> = ({
  headline,
  queueCount = 0,
  suppressed = false,
  onPauseChange,
  onLocate,
  onInspect,
  onDismiss,
}) => {
  if (!headline || suppressed) return null;

  const toneStyle = TONE_STYLES[headline.tone] ?? TONE_STYLES.amber;
  const canLocate = typeof headline.x === 'number' || headline.settlementId != null;
  const canInspect = headline.agentId != null || headline.settlementId != null;

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => onPauseChange?.(true)}
      onMouseLeave={() => onPauseChange?.(false)}
      onFocus={() => onPauseChange?.(true)}
      onBlur={() => onPauseChange?.(false)}
      className={`pointer-events-auto max-w-full md:max-w-[500px] bg-slate-900/92 backdrop-blur-md border ${toneStyle.border} rounded-xl px-2.5 py-1.5 shadow-xl flex items-center gap-2 transition-colors duration-150`}
    >
      <button
        type="button"
        disabled={!canLocate || !onLocate}
        onClick={() => onLocate?.(headline)}
        title={canLocate ? 'Jump camera to this event' : headline.title}
        className="flex items-center gap-2 min-w-0 flex-1 text-left bg-transparent border-0 p-0 cursor-pointer disabled:cursor-default group"
      >
        <span
          className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold uppercase tracking-wide ${toneStyle.badge}`}
        >
          <span aria-hidden="true">{headline.icon}</span>
          <span>{headline.categoryLabel}</span>
        </span>

        <span className="min-w-0 flex-1 truncate text-xs text-slate-100 font-medium group-hover:text-white">
          {headline.title}
        </span>

        <span className="shrink-0 text-[10px] font-mono-tabular text-slate-400">
          Y{headline.year}
        </span>
      </button>

      {queueCount > 0 && (
        <span
          title={`${queueCount} more queued headline${queueCount === 1 ? '' : 's'}`}
          className="shrink-0 text-[10px] font-mono-tabular text-slate-300 bg-slate-800 border border-slate-700 rounded px-1.5 py-0.5"
        >
          +{queueCount}
        </span>
      )}

      {canInspect && onInspect && (
        <button
          type="button"
          onClick={() => onInspect(headline)}
          title="Inspect subject"
          className="shrink-0 px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
        >
          Inspect
        </button>
      )}

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss headline"
        title="Dismiss headline"
        className="shrink-0 w-5 h-5 rounded flex items-center justify-center bg-slate-800/80 hover:bg-slate-700 border border-white/10 text-slate-400 hover:text-white text-[10px] cursor-pointer"
      >
        ✕
      </button>
    </div>
  );
};
