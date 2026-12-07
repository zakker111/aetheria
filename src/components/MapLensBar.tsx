import React from 'react';
import type { MapOverlayMode } from '../types';

interface MapLensBarProps {
  mode: MapOverlayMode;
  onChangeMode: (next: MapOverlayMode) => void;
}

const LENS_ITEMS: Array<{
  id: MapOverlayMode;
  label: string;
  icon: string;
  title: string;
  activeClass: string;
}> = [
  {
    id: 'standard',
    label: 'Standard',
    icon: '🗺️',
    title: 'Standard terrain & settlement borders (M to cycle)',
    activeClass: 'bg-sky-500/25 text-sky-200 border-sky-400/55',
  },
  {
    id: 'diplomacy',
    label: 'Diplomacy',
    icon: '⚔️',
    title: 'Diplomatic lens: wars, alliances, coalitions & influence zones (M)',
    activeClass: 'bg-rose-500/25 text-rose-200 border-rose-400/55',
  },
  {
    id: 'epochs',
    label: 'Epochs',
    icon: '⏳',
    title: 'Era & Knowledge lens: civilization technological parity across realms (M)',
    activeClass: 'bg-amber-500/25 text-amber-200 border-amber-400/55',
  },
  {
    id: 'trade_naval',
    label: 'Trade & Sea',
    icon: '⚓',
    title: 'Commerce & Fleet lens: trade routes, shipping lanes, docks & patrol vectors (M)',
    activeClass: 'bg-cyan-500/25 text-cyan-200 border-cyan-400/55',
  },
  {
    id: 'density',
    label: 'Density',
    icon: '👥',
    title: 'Population & Traffic heatmap: citizen hubs, road corridors & crowded zones (M)',
    activeClass: 'bg-orange-500/25 text-orange-200 border-orange-400/55',
  },
  {
    id: 'prosperity',
    label: 'Prosperity',
    icon: '🌾',
    title: 'Wealth, Granary & Crisis heatmap: thriving realms, shortages & famine alerts (M)',
    activeClass: 'bg-emerald-500/25 text-emerald-200 border-emerald-400/55',
  },
  {
    id: 'creed',
    label: 'Creed',
    icon: '🕯️',
    title: 'Faith & Influence lens: dominant creeds, shrines & doctrinal harmony/schism (M)',
    activeClass: 'bg-violet-500/25 text-violet-200 border-violet-400/55',
  },
];

export const MapLensBar: React.FC<MapLensBarProps> = ({ mode, onChangeMode }) => {
  return (
    <div
      className="bg-slate-900/86 backdrop-blur-md border border-white/12 px-2 py-1 rounded-xl inline-flex items-center gap-1 shadow-xl pointer-events-auto max-w-full overflow-x-auto"
      role="group"
      aria-label="Map overlay lenses"
    >
      <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1 whitespace-nowrap shrink-0">
        Lens
      </span>
      {LENS_ITEMS.map((item) => {
        const active = mode === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChangeMode(item.id)}
            title={item.title}
            className={`px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0 min-h-[24px] border ${
              active
                ? item.activeClass
                : 'border-transparent text-slate-300 hover:bg-slate-800/90 hover:text-slate-100'
            }`}
          >
            <span aria-hidden="true">{item.icon}</span>
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
};
