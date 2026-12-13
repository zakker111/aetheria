import React from 'react';
import type { CivilizationModalTab } from '../types';

export interface EpochCelebrationEvent {
  id: string;
  kind: 'epoch' | 'wonder';
  title: string;
  subtitle: string;
  kicker: string;
  icon: string;
  accentColor: string;
  settlementId?: number;
  settlementName: string;
  x?: number | null;
  y?: number | null;
  eraId?: number;
  year: number;
  buffLabel?: string;
  isSpaceAge?: boolean;
}

interface EpochCelebrationBannerProps {
  event: EpochCelebrationEvent | null;
  queueCount?: number;
  onLocate?: (x: number, y: number, settlementId?: number) => void;
  onOpenChancellery?: (tab: CivilizationModalTab) => void;
  onOpenWorldSummary?: () => void;
  onDismiss: () => void;
}

export const EpochCelebrationBanner: React.FC<EpochCelebrationBannerProps> = ({
  event,
  queueCount = 0,
  onLocate,
  onOpenChancellery,
  onOpenWorldSummary,
  onDismiss,
}) => {
  if (!event) return null;

  const isSpace = Boolean(event.isSpaceAge || (event.eraId && event.eraId >= 10));
  const targetTab: CivilizationModalTab = event.kind === 'wonder' ? 'wonders' : 'epochs';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-3 left-3 right-3 md:left-1/2 md:-translate-x-1/2 md:max-w-[560px] flex justify-center pointer-events-none z-[85]"
    >
      <div
        className="w-full bg-slate-900/95 backdrop-blur-md border rounded-xl px-4 py-3 shadow-2xl pointer-events-auto transition-all duration-200 flex flex-col gap-2"
        style={{
          borderColor: isSpace ? 'rgba(168, 85, 247, 0.55)' : `${event.accentColor || '#fbbf24'}55`,
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center text-lg shrink-0 border border-white/10"
              style={{
                backgroundColor: isSpace ? 'rgba(168, 85, 247, 0.16)' : `${event.accentColor || '#fbbf24'}1f`,
              }}
              aria-hidden="true"
            >
              {event.icon}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400 font-mono-tabular flex items-center gap-1.5 flex-wrap">
                <span style={{ color: event.accentColor || '#fbbf24' }} className="font-semibold">
                  {event.kicker}
                </span>
                <span aria-hidden="true">·</span>
                <span>Year {event.year}</span>
                {queueCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-300">+{queueCount} queued</span>
                  </>
                )}
              </div>
              <h2 className="m-0 text-sm md:text-[15px] font-bold text-slate-50 font-display leading-snug text-balance">
                {event.title}
              </h2>
              <p className="m-0 text-xs text-slate-300 leading-snug mt-0.5">
                {event.subtitle}
              </p>
              {event.buffLabel && (
                <div className="text-[11px] text-emerald-300 font-mono-tabular mt-1">
                  Mastery Bonus: {event.buffLabel}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss milestone banner"
            className="bg-slate-800/80 hover:bg-slate-700 border border-white/10 text-slate-300 hover:text-white rounded-md w-7 h-7 flex items-center justify-center text-xs cursor-pointer shrink-0 transition-colors duration-150"
          >
            ✕
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-white/8">
          {typeof event.x === 'number' && typeof event.y === 'number' && onLocate && (
            <button
              type="button"
              onClick={() => {
                onLocate(event.x as number, event.y as number, event.settlementId);
                onDismiss();
              }}
              className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600/70 text-slate-100 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors duration-150"
            >
              Locate Realm
            </button>
          )}
          {onOpenChancellery && (
            <button
              type="button"
              onClick={() => {
                onOpenChancellery(targetTab);
                onDismiss();
              }}
              className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-sky-400/40 text-sky-300 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors duration-150"
            >
              {event.kind === 'wonder' ? 'View Wonders' : 'View Epochs'}
            </button>
          )}
          {isSpace && onOpenWorldSummary && (
            <button
              type="button"
              onClick={() => {
                onOpenWorldSummary();
                onDismiss();
              }}
              className="px-3.5 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 border-0 text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors duration-150"
            >
              World Summary
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
