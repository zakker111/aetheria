import React, { useMemo, useRef, useState } from 'react';
import type { HistoryChartSample, HistoryEventPin } from '../../types';

export type TrendCategory = 'demographics' | 'wealth' | 'trade' | 'military';
export type TimeWindow = '20y' | '100y' | 'all';

interface HistorySeriesDef {
  key: keyof HistoryChartSample;
  label: string;
  color: string;
  unit?: string;
}

const TREND_SERIES: Record<TrendCategory, HistorySeriesDef[]> = {
  demographics: [
    { key: 'population', label: 'Living Pop', color: '#38bdf8' },
    { key: 'births', label: 'Cum. Births', color: '#22c55e' },
    { key: 'deaths', label: 'Cum. Deaths', color: '#ef4444' },
  ],
  wealth: [
    { key: 'wealth', label: 'Realm Wealth', color: '#fbbf24' },
    { key: 'food', label: 'Food Stock', color: '#34d399' },
    { key: 'craftedGoods', label: 'Crafted Goods', color: '#a78bfa' },
    { key: 'wood', label: 'Timber Stock', color: '#84cc16' },
  ],
  trade: [
    { key: 'tradeVolume', label: 'Cargo Traded', color: '#38bdf8' },
    { key: 'craftedGoods', label: 'Crafted Stock', color: '#c084fc' },
    { key: 'buildings', label: 'Structures', color: '#10b981' },
    { key: 'tradeRoutes', label: 'Active Routes', color: '#f59e0b' },
  ],
  military: [
    { key: 'soldiers', label: 'Soldiers', color: '#f43f5e' },
    { key: 'combatDeaths', label: 'War Casualties', color: '#ef4444' },
    { key: 'activeWars', label: 'Active Wars', color: '#fbbf24' },
  ],
};

const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

function pinVisual(kind: string): { icon: string; color: string } {
  switch (kind) {
    case 'war':
      return { icon: '⚔️', color: '#f43f5e' };
    case 'peace':
      return { icon: '🕊️', color: '#34d399' };
    case 'era':
      return { icon: '🌟', color: '#fbbf24' };
    case 'wonder':
      return { icon: '🏛️', color: '#c084fc' };
    case 'plague':
    case 'famine':
    case 'ruin':
      return { icon: '💀', color: '#f97316' };
    case 'dynasty':
    case 'figure':
      return { icon: '👑', color: '#fde047' };
    default:
      return { icon: '🏡', color: '#38bdf8' };
  }
}

interface HistoricalTrendChartProps {
  history: HistoryChartSample[];
  milestones?: HistoryEventPin[];
  onSelectSettlement?: (settlementId: number) => void;
  onOpenWar?: (settlementId?: number | null) => void;
  onPanTo?: (x: number, y: number) => void;
  onClose?: () => void;
}

export const HistoricalTrendChart: React.FC<HistoricalTrendChartProps> = ({
  history,
  milestones = [],
  onSelectSettlement,
  onOpenWar,
  onPanTo,
  onClose,
}) => {
  const [trendCategory, setTrendCategory] = useState<TrendCategory>('demographics');
  const [timeWindow, setTimeWindow] = useState<TimeWindow>('all');
  const [compareKingdoms, setCompareKingdoms] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoveredPinId, setHoveredPinId] = useState<string | number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const visibleHistory = useMemo(() => {
    if (!Array.isArray(history) || history.length === 0) return [];
    if (timeWindow === 'all') return history;
    const latestTick = history[history.length - 1].tick ?? 0;
    const span = timeWindow === '20y' ? 8000 : 40000;
    const minTick = Math.max(0, latestTick - span);
    const filtered = history.filter((pt) => (pt.tick ?? 0) >= minTick);
    return filtered.length >= 2 ? filtered : history;
  }, [history, timeWindow]);

  const minTick = visibleHistory[0]?.tick ?? 0;
  const maxTick = visibleHistory[visibleHistory.length - 1]?.tick ?? 0;
  const tickSpan = Math.max(1, maxTick - minTick);

  const visibleMilestones = useMemo(() => {
    if (!milestones.length || visibleHistory.length < 2) return [];
    const within = milestones.filter((m) => m.tick >= minTick && m.tick <= maxTick);
    // Avoid overlapping labels in the same horizontal cluster
    const spaced: HistoryEventPin[] = [];
    let lastX = -100;
    for (const m of within) {
      const pct = ((m.tick - minTick) / tickSpan) * 100;
      if (pct - lastX >= 4.2 || spaced.length === 0) {
        spaced.push(m);
        lastX = pct;
      }
    }
    return spaced.slice(0, 18);
  }, [milestones, visibleHistory.length, minTick, maxTick, tickSpan]);

  // Kingdom comparison series (top 5 distinct settlements present in latest visible point)
  const kingdomField: 'pop' | 'wealth' | 'food' | 'tradeCount' =
    trendCategory === 'wealth'
      ? 'wealth'
      : trendCategory === 'trade'
        ? 'tradeCount'
        : 'pop';

  const kingdomLines = useMemo(() => {
    if (!compareKingdoms || visibleHistory.length === 0) return [];
    const map = new Map<number, { id: number; name: string; color: string }>();
    for (let i = visibleHistory.length - 1; i >= 0; i--) {
      const ks = visibleHistory[i]?.kingdoms;
      if (!Array.isArray(ks)) continue;
      for (const k of ks) {
        if (!map.has(k.id)) {
          map.set(k.id, { id: k.id, name: k.name, color: k.color || '#38bdf8' });
        }
        if (map.size >= 6) break;
      }
      if (map.size >= 6) break;
    }
    return Array.from(map.values());
  }, [compareKingdoms, visibleHistory]);

  const activeSeries = TREND_SERIES[trendCategory];
  const hasKingdomData = kingdomLines.length > 0 && compareKingdoms;

  const maxTrendVal = useMemo(() => {
    let maxV = 10;
    if (hasKingdomData) {
      for (const pt of visibleHistory) {
        for (const k of pt.kingdoms || []) {
          const v = Number(k?.[kingdomField] ?? 0);
          if (v > maxV) maxV = v;
        }
      }
    } else {
      for (const pt of visibleHistory) {
        for (const s of activeSeries) {
          const v = Number(pt?.[s.key] ?? 0);
          if (v > maxV) maxV = v;
        }
      }
    }
    return Math.max(10, Math.ceil(maxV * 1.12));
  }, [visibleHistory, activeSeries, hasKingdomData, kingdomField]);

  const chartW = 760;
  const chartH = 222;
  const padL = 46;
  const padR = 18;
  const padT = 14;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const hoveredPoint =
    hoverIdx != null && visibleHistory[hoverIdx] ? visibleHistory[hoverIdx] : null;
  const hoveredPin =
    hoveredPinId != null ? visibleMilestones.find((m) => m.id === hoveredPinId) || null : null;

  const handlePointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current || visibleHistory.length < 2) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * chartW;
    const clamped = Math.max(padL, Math.min(chartW - padR, relX));
    const ratio = (clamped - padL) / plotW;
    const idx = Math.round(ratio * (visibleHistory.length - 1));
    setHoverIdx(Math.max(0, Math.min(visibleHistory.length - 1, idx)));
  };

  const getPointX = (idx: number) =>
    padL + (idx / Math.max(1, visibleHistory.length - 1)) * plotW;

  const getValueY = (val: number) =>
    padT + plotH - (Math.max(0, val) / maxTrendVal) * plotH;

  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4 flex flex-col gap-3">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/8 pb-2.5">
        <div>
          <h3 className="m-0 text-sm font-bold text-slate-100">Historical World Trajectory</h3>
          <div className="text-[11px] text-slate-400">
            Dual-tier archive ({visibleHistory.length} samples · {visibleMilestones.length} event pins)
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Time window */}
          <div className="flex items-center gap-0.5 bg-slate-950/80 p-0.5 rounded-lg border border-white/10">
            {(
              [
                ['20y', '20y'],
                ['100y', '100y'],
                ['all', 'All'],
              ] as Array<[TimeWindow, string]>
            ).map(([win, lbl]) => (
              <button
                key={win}
                type="button"
                onClick={() => {
                  setTimeWindow(win);
                  setHoverIdx(null);
                }}
                className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors border-0 ${
                  timeWindow === win
                    ? 'bg-slate-700 text-slate-50'
                    : 'bg-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Compare Kingdoms Toggle */}
          <button
            type="button"
            onClick={() => {
              setCompareKingdoms((v) => !v);
              setHoverIdx(null);
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 border transition-colors ${
              compareKingdoms
                ? 'bg-amber-400/20 border-amber-400/50 text-amber-200'
                : 'bg-slate-950/80 border-white/10 text-slate-300 hover:text-white'
            }`}
          >
            {compareKingdoms ? '✓ Comparing Kingdoms' : 'Compare Kingdoms'}
          </button>

          {/* Metric Category */}
          <div className="flex items-center gap-0.5 bg-slate-950/80 p-0.5 rounded-lg border border-white/10">
            {(
              [
                ['demographics', 'Population'],
                ['wealth', 'Wealth & Goods'],
                ['trade', 'Trade & Industry'],
                ['military', 'War & Forces'],
              ] as Array<[TrendCategory, string]>
            ).map(([cat, label]) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setTrendCategory(cat);
                  setHoverIdx(null);
                }}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors border-0 ${
                  trendCategory === cat
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-transparent text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Scrubbing Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs min-h-[24px]">
        <div className="flex items-center gap-4 flex-wrap">
          {hasKingdomData
            ? kingdomLines.map((k) => {
                const kPoint = hoveredPoint?.kingdoms?.find((row) => row.id === k.id);
                const latestPoint = visibleHistory[visibleHistory.length - 1]?.kingdoms?.find(
                  (row) => row.id === k.id
                );
                const shownVal = hoveredPoint ? kPoint?.[kingdomField] : latestPoint?.[kingdomField];
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => onSelectSettlement?.(k.id)}
                    className="flex items-center gap-1.5 text-slate-300 hover:text-sky-300 bg-transparent border-0 p-0 cursor-pointer text-xs"
                    title={`Inspect ${k.name}`}
                  >
                    <span className="w-2.5 h-2.5 rounded-xs inline-block" style={{ backgroundColor: k.color }} />
                    <span className="underline decoration-white/20 underline-offset-2">{k.name}</span>
                    {shownVal != null && (
                      <span className="font-mono-tabular text-slate-100 font-semibold">{shownVal}</span>
                    )}
                  </button>
                );
              })
            : activeSeries.map((s) => {
                const firstVal = Number(visibleHistory[0]?.[s.key] ?? 0);
                const curVal = Number((hoveredPoint || visibleHistory[visibleHistory.length - 1])?.[s.key] ?? 0);
                const delta = curVal - firstVal;
                return (
                  <div key={String(s.key)} className="flex items-center gap-1.5 text-slate-300">
                    <span className="w-3 h-0.5 inline-block" style={{ backgroundColor: s.color }} />
                    <span>{s.label}</span>
                    <span className="font-mono-tabular text-slate-100 font-semibold">{curVal}</span>
                    {visibleHistory.length >= 2 && (
                      <span
                        className={`font-mono-tabular text-[10px] ${
                          delta > 0 ? 'text-emerald-400' : delta < 0 ? 'text-rose-400' : 'text-slate-500'
                        }`}
                      >
                        ({delta >= 0 ? '+' : ''}
                        {delta})
                      </span>
                    )}
                  </div>
                );
              })}
        </div>

        <div className="text-[11px] text-slate-400 font-mono-tabular shrink-0">
          {hoveredPoint
            ? `Year ${hoveredPoint.year} · ${SEASONS[hoveredPoint.seasonIndex ?? 0] || 'Spring'} · Tick ${hoveredPoint.tick}`
            : visibleHistory.length > 0
              ? `Y${visibleHistory[0].year}–Y${visibleHistory[visibleHistory.length - 1].year}`
              : 'Awaiting samples'}
        </div>
      </div>

      {/* Main SVG Plot */}
      {visibleHistory.length < 2 ? (
        <div className="h-[170px] flex items-center justify-center text-xs text-slate-400 text-center px-4">
          Awaiting at least 2 simulation snapshots (unpause or advance 20 ticks to plot historical trends).
        </div>
      ) : (
        <div className="w-full overflow-hidden">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-[222px] select-none cursor-crosshair"
            onMouseMove={handlePointerMove}
            onMouseLeave={() => {
              setHoverIdx(null);
              setHoveredPinId(null);
            }}
          >
            {/* Horizontal gridlines */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = padT + plotH * (1 - frac);
              const val = Math.round(maxTrendVal * frac);
              return (
                <g key={frac}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={chartW - padR}
                    y2={y}
                    stroke="#1e293b"
                    strokeDasharray="3 3"
                  />
                  <text
                    x={padL - 6}
                    y={y + 3}
                    textAnchor="end"
                    fill="#64748b"
                    fontSize="10"
                    className="font-mono-tabular"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Lines */}
            {hasKingdomData
              ? kingdomLines.map((k) => {
                  const pts = visibleHistory.map((pt, idx) => {
                    const row = pt.kingdoms?.find((r) => r.id === k.id);
                    const val = Number(row?.[kingdomField] ?? 0);
                    return `${getPointX(idx).toFixed(1)},${getValueY(val).toFixed(1)}`;
                  });
                  return (
                    <polyline
                      key={k.id}
                      fill="none"
                      stroke={k.color}
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={pts.join(' ')}
                    />
                  );
                })
              : activeSeries.map((s) => {
                  const pts = visibleHistory.map((pt, idx) => {
                    const val = Number(pt[s.key] ?? 0);
                    return `${getPointX(idx).toFixed(1)},${getValueY(val).toFixed(1)}`;
                  });
                  return (
                    <polyline
                      key={String(s.key)}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={pts.join(' ')}
                    />
                  );
                })}

            {/* Event Milestone Pins along X-axis */}
            {visibleMilestones.map((m) => {
              const x = padL + ((m.tick - minTick) / tickSpan) * plotW;
              const vis = pinVisual(m.kind);
              const isPinHovered = hoveredPinId === m.id;
              return (
                <g
                  key={m.id}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredPinId(m.id)}
                  onMouseLeave={() => setHoveredPinId(null)}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    if ((m.kind === 'war' || m.kind === 'peace') && onOpenWar) {
                      onOpenWar(m.settlementId ?? null);
                    } else if (m.settlementId != null && onSelectSettlement) {
                      onSelectSettlement(m.settlementId);
                    } else if (typeof m.x === 'number' && typeof m.y === 'number' && onPanTo) {
                      onPanTo(m.x, m.y);
                      onClose?.();
                    }
                  }}
                >
                  <line
                    x1={x}
                    y1={padT}
                    x2={x}
                    y2={padT + plotH}
                    stroke={vis.color}
                    strokeOpacity={isPinHovered ? 0.65 : 0.18}
                    strokeDasharray={isPinHovered ? 'none' : '2 3'}
                    strokeWidth={isPinHovered ? 1.4 : 1}
                  />
                  <circle
                    cx={x}
                    cy={padT + plotH + 9}
                    r={isPinHovered ? 6 : 4.2}
                    fill="#0f172a"
                    stroke={vis.color}
                    strokeWidth="1.6"
                  />
                </g>
              );
            })}

            {/* Hover crosshair & nodes */}
            {hoverIdx != null && visibleHistory[hoverIdx] && (
              <>
                <line
                  x1={getPointX(hoverIdx)}
                  y1={padT}
                  x2={getPointX(hoverIdx)}
                  y2={padT + plotH}
                  stroke="#64748b"
                  strokeWidth="1"
                />
                {hasKingdomData
                  ? kingdomLines.map((k) => {
                      const row = visibleHistory[hoverIdx].kingdoms?.find((r) => r.id === k.id);
                      const val = Number(row?.[kingdomField] ?? 0);
                      return (
                        <circle
                          key={`kd-${k.id}`}
                          cx={getPointX(hoverIdx)}
                          cy={getValueY(val)}
                          r="3.5"
                          fill={k.color}
                          stroke="#0f172a"
                          strokeWidth="1.5"
                        />
                      );
                    })
                  : activeSeries.map((s) => {
                      const val = Number(visibleHistory[hoverIdx][s.key] ?? 0);
                      return (
                        <circle
                          key={`dot-${String(s.key)}`}
                          cx={getPointX(hoverIdx)}
                          cy={getValueY(val)}
                          r="3.5"
                          fill={s.color}
                          stroke="#0f172a"
                          strokeWidth="1.5"
                        />
                      );
                    })}
              </>
            )}

            {/* Axis Labels */}
            <text x={padL} y={chartH - 5} fill="#64748b" fontSize="10" className="font-mono-tabular">
              Y{visibleHistory[0].year} (t{visibleHistory[0].tick})
            </text>
            <text
              x={chartW - padR}
              y={chartH - 5}
              textAnchor="end"
              fill="#64748b"
              fontSize="10"
              className="font-mono-tabular"
            >
              Y{visibleHistory[visibleHistory.length - 1].year} (t{visibleHistory[visibleHistory.length - 1].tick})
            </text>
          </svg>
        </div>
      )}

      {/* Milestone Hover Strip */}
      {hoveredPin ? (
        <div className="px-3 py-1.5 rounded-lg bg-slate-950/85 border border-white/10 text-xs text-slate-200 flex items-center justify-between gap-2">
          <span className="truncate">
            <span className="mr-1.5">{pinVisual(hoveredPin.kind).icon}</span>
            <strong className="text-amber-300 font-mono-tabular">Y{hoveredPin.year}</strong> ·{' '}
            {hoveredPin.label}
          </span>
          <span className="text-[10px] text-sky-400 whitespace-nowrap shrink-0">Click marker to jump →</span>
        </div>
      ) : visibleMilestones.length > 0 ? (
        <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2">
          <span>Hover or click colored pins along the bottom axis to inspect wars, eras, and wonders.</span>
        </div>
      ) : null}
    </div>
  );
};
