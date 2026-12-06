import React from 'react';
import { useHoverPreview } from '../state/worldUiStore';

const KIND_DOT_CLASS: Record<string, string> = {
  agent: 'bg-sky-400',
  warband: 'bg-red-400',
  building: 'bg-amber-400',
  settlement: 'bg-amber-300',
  resource: 'bg-emerald-400',
  vessel: 'bg-cyan-400',
};

export const MapHoverTooltip: React.FC = () => {
  const preview = useHoverPreview();
  if (!preview) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const widthEst = 250;
  const heightEst = 78;

  const left =
    preview.screenX + 16 + widthEst > vw
      ? Math.max(8, preview.screenX - widthEst - 12)
      : preview.screenX + 16;
  const top =
    preview.screenY + 16 + heightEst > vh
      ? Math.max(8, preview.screenY - heightEst - 10)
      : preview.screenY + 16;

  return (
    <div
      className="fixed z-40 pointer-events-none max-w-[252px] rounded-lg border border-white/15 bg-slate-950/92 px-2.5 py-1.5 shadow-2xl backdrop-blur-md"
      style={{ left: `${left}px`, top: `${top}px` }}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            preview.badgeColor ? '' : (KIND_DOT_CLASS[preview.kind] || 'bg-slate-400')
          }`}
          style={preview.badgeColor ? { backgroundColor: preview.badgeColor } : undefined}
        />
        <span className="text-[12px] font-semibold text-slate-100 truncate">
          {preview.title}
        </span>
      </div>
      {preview.subtitle && (
        <div className="text-[11px] text-slate-300 truncate mt-0.5">
          {preview.subtitle}
        </div>
      )}
      {preview.meta && (
        <div className="text-[10.5px] font-mono-tabular text-amber-300/90 truncate mt-0.5">
          {preview.meta}
        </div>
      )}
    </div>
  );
};
