import React, { useState } from 'react';
import type { MapOverlayMode } from '../types';
import { useLensTelemetry } from '../state/worldUiStore';

interface MapLensLegendProps {
  mode: MapOverlayMode;
  onResetStandard: () => void;
}

interface SwatchItem {
  color: string;
  label: string;
}

export const MapLensLegend: React.FC<MapLensLegendProps> = ({ mode, onResetStandard }) => {
  const telemetry = useLensTelemetry();
  const [collapsed, setCollapsed] = useState(false);

  if (mode === 'standard') return null;

  let title = '';
  let summary = '';
  let statsLine = '';
  let swatches: SwatchItem[] = [];

  if (mode === 'density') {
    title = 'Population & Traffic Density';
    summary = 'Citizen clusters, paved corridors, and deployed warbands.';
    statsLine = `Pop ${telemetry.totalPop} · ${telemetry.denseClusters} dense hubs · ${telemetry.activeRealms} realms`;
    swatches = [
      { color: '#0ea5e9', label: 'Light trail' },
      { color: '#22c55e', label: 'Active street' },
      { color: '#f59e0b', label: 'Busy district' },
      { color: '#ef4444', label: 'Crowd hub' },
    ];
  } else if (mode === 'prosperity') {
    title = 'Prosperity, Granary & Crisis';
    summary = 'Per-capita food security, trade wealth, and active strain.';
    statsLine = `${telemetry.prosperousCount} thriving · ${telemetry.strainedCount} strained · ${telemetry.famineCount} famine · ${telemetry.goldenAgeCount} golden`;
    swatches = [
      { color: '#facc15', label: 'Golden / Booming' },
      { color: '#10b981', label: 'Healthy reserves' },
      { color: '#f59e0b', label: 'Tight / Unrest' },
      { color: '#ef4444', label: 'Famine / Crisis' },
    ];
  } else if (mode === 'creed') {
    title = 'Creed & Cultural Influence';
    summary = 'Dominant faiths, temple auras, and doctrinal relations.';
    statsLine = `${telemetry.creedCount} faiths · ${telemetry.schismCount} schisms · Top: ${telemetry.dominantCreedIcon} ${telemetry.dominantCreedName}`;
    swatches = [
      { color: telemetry.dominantCreedColor || '#f59e0b', label: telemetry.dominantCreedName },
      { color: '#f43f5e', label: 'Doctrinal schism' },
      { color: '#38bdf8', label: 'Ecumenical concord' },
    ];
  } else if (mode === 'diplomacy') {
    title = 'Diplomatic Spheres & Pacts';
    summary = 'Faction territory zones, alliances, tensions, and open wars.';
    statsLine = `${telemetry.activeWars} wars · ${telemetry.alliances} alliances · ${telemetry.activeRealms} realms`;
    swatches = [
      { color: '#ef4444', label: 'Open war' },
      { color: '#22c55e', label: 'Alliance' },
      { color: '#f59e0b', label: 'Border tension' },
    ];
  } else if (mode === 'epochs') {
    title = 'Civilization Epochs';
    summary = 'Technological age and scholarly focus across realms.';
    statsLine = `Leading: ${telemetry.topEpochIcon} ${telemetry.topEpochName} · ${telemetry.activeRealms} realms`;
    swatches = [
      { color: '#fbbf24', label: 'Active era ring' },
      { color: '#38bdf8', label: 'Wonder / Scholar' },
    ];
  } else if (mode === 'trade_naval') {
    title = 'Trade & Naval Routes';
    summary = 'Land caravans, coastal shipping lanes, docks, and fleets.';
    statsLine = `${telemetry.tradeRoutes} active routes · ${telemetry.vesselsCount} vessels`;
    swatches = [
      { color: '#fbbf24', label: 'Land caravan' },
      { color: '#22d3ee', label: 'Sea barge' },
      { color: '#ef4444', label: 'Naval combat' },
    ];
  }

  return (
    <aside
      aria-label="Active map lens legend"
      className="bg-slate-900/86 backdrop-blur-md border border-white/12 rounded-xl px-3 py-2 shadow-xl pointer-events-auto max-w-[320px] text-slate-100"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11.5px] font-semibold text-slate-100 truncate">
          {title}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="px-1.5 py-0.5 text-[10.5px] font-medium text-slate-300 hover:text-white rounded hover:bg-slate-800/90 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title={collapsed ? 'Expand legend details' : 'Collapse legend details'}
          >
            {collapsed ? 'Details' : 'Hide'}
          </button>
          <button
            type="button"
            onClick={onResetStandard}
            className="px-1.5 py-0.5 text-[10.5px] font-medium text-slate-300 hover:text-white rounded hover:bg-slate-800/90 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title="Return to Standard terrain view"
          >
            Reset
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="mt-1.5 flex flex-col gap-1.5">
          <p className="text-[11px] leading-snug text-slate-300">
            {summary}
          </p>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {swatches.map((sw) => (
              <div key={sw.label} className="inline-flex items-center gap-1.5 text-[10.5px] text-slate-200">
                <span
                  aria-hidden="true"
                  className="inline-block w-2.5 h-2.5 rounded-sm shrink-0 border border-white/20"
                  style={{ backgroundColor: sw.color }}
                />
                <span className="whitespace-nowrap">{sw.label}</span>
              </div>
            ))}
          </div>

          <div className="pt-1 border-t border-white/10 text-[10.5px] text-slate-300 font-mono-tabular tabular-nums flex flex-wrap items-center gap-x-1.5">
            <span>{statsLine}</span>
          </div>
        </div>
      )}
    </aside>
  );
};
