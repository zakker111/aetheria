import React, { useEffect, useMemo, useState } from 'react';
import { HistoricalTrendChart } from './HistoricalTrendChart';
import type {
  EconomicTelemetrySnapshot,
  HistoryChartSample,
  HistoryEventPin,
  TradeRouteTelemetry,
} from '../../types';

interface StatisticsTabProps {
  simulation: any;
  onRenameSettlement?: (settlementId: number, newName: string) => void;
  onSelectSettlement?: (settlementId: number) => void;
  onSelectAgent?: (agentId: number) => void;
  onOpenWar?: (settlementId?: number | null) => void;
  onPanTo?: (x: number, y: number) => void;
  onClose: () => void;
}

interface SliceItem {
  key: string;
  label: string;
  count: number;
  color: string;
  sublabel?: string;
}

interface DonutChartPanelProps {
  title: string;
  subtitle: string;
  centerLabel: string;
  centerValue: string;
  items: SliceItem[];
  emptyText: string;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArcSlice(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const DonutChartPanel: React.FC<DonutChartPanelProps> = ({
  title,
  subtitle,
  centerLabel,
  centerValue,
  items,
  emptyText,
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const total = useMemo(() => items.reduce((sum, item) => sum + item.count, 0), [items]);
  const activeSlice = items.find((item) => item.key === hoveredKey) || null;

  const segments = useMemo(() => {
    if (total <= 0) return [];
    let angle = 0;
    return items.map((item) => {
      const span = (item.count / total) * 360;
      const startAngle = angle;
      const endAngle = angle + span;
      angle = endAngle;
      return {
        ...item,
        startAngle,
        endAngle,
        pct: ((item.count / total) * 100).toFixed(1),
      };
    });
  }, [items, total]);

  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4 flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2 border-b border-white/8 pb-2">
        <div className="min-w-0">
          <h3 className="m-0 text-sm font-bold text-slate-100 truncate">{title}</h3>
          <div className="text-[11px] text-slate-400 truncate">{subtitle}</div>
        </div>
        <span className="text-[11px] text-slate-400 font-mono-tabular whitespace-nowrap shrink-0">
          n = {total}
        </span>
      </div>

      {total === 0 ? (
        <div className="min-h-[164px] flex items-center justify-center text-center px-4 text-xs text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="relative w-[156px] h-[156px] shrink-0">
            <svg viewBox="0 0 160 160" className="w-full h-full overflow-visible" role="img" aria-label={title}>
              <circle cx="80" cy="80" r="56" fill="none" stroke="#1e293b" strokeWidth="20" />
              {segments.length === 1 ? (
                <circle
                  cx="80"
                  cy="80"
                  r="56"
                  fill="none"
                  stroke={segments[0].color}
                  strokeWidth={hoveredKey === segments[0].key ? 24 : 20}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setHoveredKey(segments[0].key)}
                  onMouseLeave={() => setHoveredKey(null)}
                />
              ) : (
                segments.map((seg) => {
                  const isHovered = hoveredKey === seg.key;
                  const gap = seg.endAngle - seg.startAngle > 6 ? 1.5 : 0.2;
                  const pathD = describeArcSlice(80, 80, 56, seg.startAngle + gap / 2, seg.endAngle - gap / 2);
                  return (
                    <path
                      key={seg.key}
                      d={pathD}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isHovered ? 25 : 20}
                      strokeLinecap="butt"
                      opacity={hoveredKey && !isHovered ? 0.45 : 1}
                      className="cursor-pointer transition-all duration-150"
                      onMouseEnter={() => setHoveredKey(seg.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                    />
                  );
                })
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-5 text-center">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 truncate max-w-full">
                {activeSlice ? activeSlice.label : centerLabel}
              </div>
              <div className="text-base font-bold text-slate-50 font-mono-tabular">
                {activeSlice ? `${activeSlice.count} (${((activeSlice.count / total) * 100).toFixed(0)}%)` : centerValue}
              </div>
            </div>
          </div>

          <div className="flex-1 w-full flex flex-col gap-1 max-h-[164px] overflow-y-auto pr-1">
            {segments.map((seg) => {
              const isHovered = hoveredKey === seg.key;
              return (
                <div
                  key={seg.key}
                  onMouseEnter={() => setHoveredKey(seg.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  className={`flex items-center justify-between gap-2 px-2 py-1 rounded text-xs cursor-pointer transition-colors ${
                    isHovered ? 'bg-slate-800/90 text-white' : 'text-slate-300 hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: seg.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{seg.label}</span>
                  </div>
                  <div className="font-mono-tabular text-[11px] text-slate-300 shrink-0 whitespace-nowrap">
                    {seg.count} <span className="text-slate-500">({seg.pct}%)</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

type LedgerSortKey =
  | 'population'
  | 'wealth'
  | 'netFoodPerYear'
  | 'craftedStock'
  | 'tradeVolume'
  | 'buildingsCount'
  | 'soldiersCount'
  | 'renown'
  | 'activeWars';

function formatResourceLabel(res: string): string {
  return res.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export const StatisticsTab: React.FC<StatisticsTabProps> = ({
  simulation,
  onRenameSettlement,
  onSelectSettlement,
  onSelectAgent,
  onOpenWar,
  onPanTo,
  onClose,
}) => {
  const [selectedSettlementId, setSelectedSettlementId] = useState<string>('all');
  const [liveTick, setLiveTick] = useState<number>(() => simulation?.clock?.tick ?? 0);
  const [editingSid, setEditingSid] = useState<number | null>(null);
  const [draftRealmName, setDraftRealmName] = useState('');
  const [renameRev, setRenameRev] = useState(0);
  const [sortKey, setSortKey] = useState<LedgerSortKey>('population');
  const [sortDesc, setSortDesc] = useState(true);

  useEffect(() => {
    const id = window.setInterval(() => {
      const nextTick = simulation?.clock?.tick ?? 0;
      setLiveTick((prev) => (prev !== nextTick ? nextTick : prev));
    }, 650);
    return () => window.clearInterval(id);
  }, [simulation]);

  const stats = useMemo(() => {
    if (liveTick < 0 || renameRev < 0 || !simulation || typeof simulation.getStatisticsSnapshot !== 'function') {
      return null;
    }
    const filterId = selectedSettlementId === 'all' ? null : Number(selectedSettlementId);
    return simulation.getStatisticsSnapshot(filterId);
  }, [simulation, selectedSettlementId, liveTick, renameRev]);

  const settlements = useMemo(() => stats?.settlements ?? [], [stats]);

  const sortedSettlements = useMemo(() => {
    const list = [...settlements];
    list.sort((a: any, b: any) => {
      const va = Number(a?.[sortKey] ?? 0);
      const vb = Number(b?.[sortKey] ?? 0);
      if (va !== vb) return sortDesc ? vb - va : va - vb;
      return a.id - b.id;
    });
    return list;
  }, [settlements, sortKey, sortDesc]);

  if (!stats) {
    return (
      <div className="w-full h-full flex items-center justify-center text-sm text-slate-400 p-8">
        Statistics telemetry is unavailable for this simulation snapshot.
      </div>
    );
  }

  const {
    demographics,
    causesOfDeath,
    ageBrackets,
    religions,
    professions,
    history = [] as HistoryChartSample[],
    milestones = [] as HistoryEventPin[],
    economy = null as EconomicTelemetrySnapshot | null,
  } = stats;

  const totalWealth = settlements.reduce((s: number, r: any) => s + (r.wealth || 0), 0);
  const totalFood = settlements.reduce((s: number, r: any) => s + r.food, 0);
  const totalWood = settlements.reduce((s: number, r: any) => s + r.wood, 0);
  const totalOre = settlements.reduce((s: number, r: any) => s + r.ore, 0);
  const totalBuildings = settlements.reduce((s: number, r: any) => s + r.buildingsCount, 0);

  const religionSlices: SliceItem[] = religions.map((r: any) => ({
    key: r.id,
    label: `${r.icon} ${r.name}`,
    count: r.count,
    color: r.color,
  }));

  const handleSort = (key: LedgerSortKey) => {
    if (sortKey === key) {
      setSortDesc((d) => !d);
    } else {
      setSortKey(key);
      setSortDesc(true);
    }
  };

  const sortIndicator = (key: LedgerSortKey) =>
    sortKey === key ? (sortDesc ? ' ↓' : ' ↑') : '';

  const flows = economy?.flows;
  const stock = economy?.stockpileBreakdown;
  const workshops = economy?.workshops;
  const trade = economy?.trade;

  const balanceRows = flows
    ? [
        {
          label: 'Food & Rations',
          prod: flows.foodProducedPerYear,
          cons: flows.foodConsumedPerYear,
          net: flows.netFoodPerYear,
          color: '#34d399',
        },
        {
          label: 'Timber & Lumber',
          prod: flows.woodProducedPerYear,
          cons: flows.woodConsumedPerYear,
          net: flows.netWoodPerYear,
          color: '#84cc16',
        },
        {
          label: 'Ore & Minerals',
          prod: flows.oreProducedPerYear,
          cons: flows.oreConsumedPerYear,
          net: flows.netOrePerYear,
          color: '#a78bfa',
        },
      ]
    : [];

  return (
    <div className="w-full h-full overflow-y-auto p-4 md:p-6 flex flex-col gap-5 bg-slate-950/60">
      {/* Header & Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div>
          <h2 className="m-0 text-base font-bold text-slate-50 font-display">
            World Telemetry, Economy &amp; Historical Trends
          </h2>
          <div className="text-xs text-slate-400">
            Tick {liveTick} · Year {Math.floor(liveTick / 400) + 1} · Census, resource flows &amp; trade analytics
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <label htmlFor="stats-realm-filter" className="text-xs text-slate-400 whitespace-nowrap">
            Scope:
          </label>
          <select
            id="stats-realm-filter"
            value={selectedSettlementId}
            onChange={(e) => setSelectedSettlementId(e.target.value)}
            className="bg-slate-900 border border-white/15 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 cursor-pointer"
          >
            <option value="all">All Realms ({settlements.length})</option>
            {settlements.map((s: any) => (
              <option key={s.id} value={String(s.id)}>
                {s.tierIcon} {s.name} (Pop {s.population})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Single-Elevation KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border border-white/10 rounded-xl bg-slate-900/75 divide-y sm:divide-y-0 sm:divide-x divide-white/10 overflow-hidden">
        <div className="p-3">
          <div className="text-[11px] text-slate-400">Living Citizens</div>
          <div className="text-lg font-bold text-sky-300 font-mono-tabular mt-0.5">
            {demographics.totalLiving}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            {demographics.children}Y · {demographics.youngAdults + demographics.matureAdults}A · {demographics.elders}E
          </div>
        </div>

        <div className="p-3">
          <div className="text-[11px] text-slate-400">Avg Living Age</div>
          <div className="text-lg font-bold text-emerald-300 font-mono-tabular mt-0.5">
            {demographics.averageLivingAge.toFixed(1)}y
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            Avg Faith {demographics.avgFaith.toFixed(0)}%
          </div>
        </div>

        <div className="p-3">
          <div className="text-[11px] text-slate-400">Avg Age at Death</div>
          <div className="text-lg font-bold text-amber-300 font-mono-tabular mt-0.5">
            {demographics.totalDeaths > 0 ? `${demographics.averageDeathAge.toFixed(1)}y` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            {demographics.totalDeaths > 0 ? `Range ${demographics.minDeathAge}–${demographics.maxDeathAge}y` : 'No mortality yet'}
          </div>
        </div>

        <div className="p-3">
          <div className="text-[11px] text-slate-400">Vital Turnover</div>
          <div className="text-lg font-bold text-slate-100 font-mono-tabular mt-0.5">
            +{demographics.births} / -{demographics.deaths}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            Net {demographics.births - demographics.deaths >= 0 ? '+' : ''}{demographics.births - demographics.deaths}
            {(demographics.totalRefugeesMigrated || 0) > 0 ? ` · 🕊️ ${demographics.totalRefugeesMigrated} resettled` : ''}
          </div>
        </div>

        <div className="p-3">
          <div className="text-[11px] text-slate-400">Wealth &amp; Stockpiles</div>
          <div className="text-lg font-bold text-amber-300 font-mono-tabular mt-0.5">
            {totalWealth}
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            {totalFood}F · {totalWood}W · {totalOre}O
          </div>
        </div>

        <div className="p-3">
          <div className="text-[11px] text-slate-400">Civic &amp; Trade</div>
          <div className="text-lg font-bold text-slate-100 font-mono-tabular mt-0.5">
            {totalBuildings} built
          </div>
          <div className="text-[11px] text-slate-500 font-mono-tabular">
            {trade ? `${trade.totalRoutes} routes · ${trade.totalCargoMoved} cargo` : `${settlements.length} realms`}
          </div>
        </div>
      </div>

      {/* Interactive Historical Time-Series SVG Explorer */}
      <HistoricalTrendChart
        history={history}
        milestones={milestones}
        onSelectSettlement={onSelectSettlement}
        onOpenWar={onOpenWar}
        onPanTo={onPanTo}
        onClose={onClose}
      />

      {/* Deep Economic, Trade & Resource Flow Breakdown */}
      {economy && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {/* 1. Annual Production vs Consumption Balance Sheet */}
            <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4 flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-2 border-b border-white/8 pb-2">
                <div>
                  <h3 className="m-0 text-sm font-bold text-slate-100">Annual Resource Flow</h3>
                  <div className="text-[11px] text-slate-400">Estimated production vs. upkeep per year</div>
                </div>
                <span className="text-[11px] font-mono-tabular text-violet-300 whitespace-nowrap">
                  +{flows?.craftedPerYear || 0} crafted/yr
                </span>
              </div>

              <div className="flex flex-col gap-3">
                {balanceRows.map((row) => {
                  const maxBar = Math.max(10, row.prod, row.cons);
                  const prodPct = Math.min(100, (row.prod / maxBar) * 100);
                  const consPct = Math.min(100, (row.cons / maxBar) * 100);
                  return (
                    <div key={row.label} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-200 font-medium">{row.label}</span>
                        <span
                          className={`font-mono-tabular font-semibold ${
                            row.net > 0 ? 'text-emerald-400' : row.net < 0 ? 'text-rose-400' : 'text-slate-300'
                          }`}
                        >
                          {row.net >= 0 ? '+' : ''}
                          {row.net}/yr
                        </span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded"
                            style={{ width: `${prodPct}%`, backgroundColor: row.color }}
                          />
                        </div>
                        <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded bg-rose-400/70"
                            style={{ width: `${consPct}%` }}
                          />
                        </div>
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-400 font-mono-tabular">
                        <span>Produced: {row.prod}/yr</span>
                        <span>Upkeep: {row.cons}/yr</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. Raw vs Crafted Supply Chain & Workshops */}
            <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4 flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-2 border-b border-white/8 pb-2">
                <div>
                  <h3 className="m-0 text-sm font-bold text-slate-100">Supply Chain &amp; Workshops</h3>
                  <div className="text-[11px] text-slate-400">Raw harvests converted into finished goods</div>
                </div>
                <span className="text-[11px] font-mono-tabular text-sky-300 whitespace-nowrap">
                  {workshops?.activeWorkshops || 0}/{workshops?.totalWorkshops || 0} active
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg border border-white/8 bg-slate-950/60 p-2.5 flex flex-col gap-1">
                  <div className="text-[11px] font-semibold text-amber-300 uppercase tracking-wider">Raw Stockpiles</div>
                  <div className="flex justify-between text-slate-300 font-mono-tabular">
                    <span>Grain &amp; Food</span>
                    <strong>{stock?.raw.food ?? 0}</strong>
                  </div>
                  <div className="flex justify-between text-slate-300 font-mono-tabular">
                    <span>Timber</span>
                    <strong>{stock?.raw.wood ?? 0}</strong>
                  </div>
                  <div className="flex justify-between text-slate-300 font-mono-tabular">
                    <span>Raw Ore</span>
                    <strong>{stock?.raw.ore ?? 0}</strong>
                  </div>
                  <div className="flex justify-between text-slate-300 font-mono-tabular">
                    <span>Quarried Stone</span>
                    <strong>{stock?.raw.stone ?? 0}</strong>
                  </div>
                </div>

                <div className="rounded-lg border border-white/8 bg-slate-950/60 p-2.5 flex flex-col gap-1">
                  <div className="text-[11px] font-semibold text-violet-300 uppercase tracking-wider">Crafted Goods</div>
                  <div className="flex justify-between text-slate-300 font-mono-tabular">
                    <span>Baked Bread</span>
                    <strong>{stock?.crafted.bread ?? 0}</strong>
                  </div>
                  <div className="flex justify-between text-slate-300 font-mono-tabular">
                    <span>Sawmill Planks</span>
                    <strong>{stock?.crafted.plank ?? 0}</strong>
                  </div>
                  <div className="flex justify-between text-slate-300 font-mono-tabular">
                    <span>Ingots &amp; Tech</span>
                    <strong>{stock?.crafted.ingots ?? 0}</strong>
                  </div>
                  <div className="flex justify-between text-slate-300 font-mono-tabular">
                    <span>Arms &amp; Luxury</span>
                    <strong>{(stock?.crafted.gear ?? 0) + (stock?.crafted.luxury ?? 0) + (stock?.crafted.other ?? 0)}</strong>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-tabular border-t border-white/8 pt-2">
                <span>Workers Assigned: <strong className="text-slate-200">{workshops?.assignedWorkers ?? 0}</strong></span>
                <span>Queued: <strong className="text-slate-200">{workshops?.queuedTasks ?? 0}</strong></span>
                <span>Lifetime Crafted: <strong className="text-emerald-300">{workshops?.totalCrafted ?? 0}</strong></span>
              </div>
            </div>

            {/* 3. Trade Network Summary & Top Traded Commodities */}
            <div className="rounded-xl border border-white/10 bg-slate-900/75 p-4 flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-2 border-b border-white/8 pb-2">
                <div>
                  <h3 className="m-0 text-sm font-bold text-slate-100">Commerce &amp; Maritime Trade</h3>
                  <div className="text-[11px] text-slate-400">Overland caravans, river barges &amp; trade fairs</div>
                </div>
                <span className="text-[11px] font-mono-tabular text-emerald-300 whitespace-nowrap">
                  {trade?.totalCargoMoved ?? 0} units moved
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-mono-tabular">
                <div className="rounded-lg border border-white/8 bg-slate-950/60 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">Land Caravans</div>
                  <div className="text-sm font-bold text-slate-100 mt-0.5">
                    {trade?.activeCaravans ?? 0} active · {trade?.landRoutes ?? 0} routes
                  </div>
                </div>
                <div className="rounded-lg border border-white/8 bg-slate-950/60 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">Sea Barges</div>
                  <div className="text-sm font-bold text-sky-300 mt-0.5">
                    {trade?.activeBarges ?? 0} sailing · {trade?.bargeRoutes ?? 0} routes
                  </div>
                </div>
                <div className="rounded-lg border border-white/8 bg-slate-950/60 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">Trade Deliveries</div>
                  <div className="text-sm font-bold text-amber-300 mt-0.5">
                    {trade?.totalTrades ?? 0} trips ({trade?.fairExchanges ?? 0} fairs)
                  </div>
                </div>
                <div className="rounded-lg border border-white/8 bg-slate-950/60 px-2.5 py-2">
                  <div className="text-[10px] text-slate-400">Maritime Harvest</div>
                  <div className="text-sm font-bold text-teal-300 mt-0.5">
                    {trade?.fishCaught ?? 0} fish · {trade?.bargeDeliveries ?? 0} barge runs
                  </div>
                </div>
              </div>

              {trade && trade.goodsTraded.length > 0 ? (
                <div className="text-[11px] text-slate-300 border-t border-white/8 pt-2">
                  <span className="text-slate-400 mr-1.5">Top Exports:</span>
                  {trade.goodsTraded.slice(0, 4).map((g: { resource: string; amount: number }, idx: number) => (
                    <span key={g.resource} className="font-mono-tabular">
                      {idx > 0 ? ' · ' : ''}
                      {formatResourceLabel(g.resource)} ({g.amount})
                    </span>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-slate-500 border-t border-white/8 pt-2">
                  Caravans and sea barges exchange surpluses once friendly towns accumulate extra goods.
                </div>
              )}
            </div>
          </div>

          {/* Active Trade Routes Table */}
          {trade && trade.routes.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-slate-900/75 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between">
                <div>
                  <h3 className="m-0 text-sm font-bold text-slate-100">Active Trade Corridors</h3>
                  <div className="text-[11px] text-slate-400">
                    Click either partner settlement to center camera &amp; open its realm inspector
                  </div>
                </div>
                <span className="text-[11px] text-slate-400 font-mono-tabular">
                  {trade.routes.length} routes
                </span>
              </div>
              <div className="overflow-x-auto max-h-[220px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] text-slate-400 bg-slate-950/50">
                      <th className="py-2 px-3 font-semibold">Corridor</th>
                      <th className="py-2 px-3 font-semibold">Mode</th>
                      <th className="py-2 px-3 font-semibold text-right">Distance</th>
                      <th className="py-2 px-3 font-semibold text-right">Trips</th>
                      <th className="py-2 px-3 font-semibold text-right">Cargo Moved</th>
                      <th className="py-2 px-3 font-semibold">Last Cargo</th>
                      <th className="py-2 px-3 font-semibold text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {trade.routes.map((r: TradeRouteTelemetry) => (
                      <tr key={r.id} className="hover:bg-slate-800/60 h-9">
                        <td className="py-1.5 px-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectSettlement?.(r.fromId)}
                            className="bg-transparent border-0 p-0 text-sky-300 hover:text-sky-200 underline decoration-white/20 underline-offset-2 font-semibold cursor-pointer text-xs"
                          >
                            {r.fromName}
                          </button>
                          <span className="mx-1.5 text-slate-500">↔</span>
                          <button
                            type="button"
                            onClick={() => onSelectSettlement?.(r.toId)}
                            className="bg-transparent border-0 p-0 text-sky-300 hover:text-sky-200 underline decoration-white/20 underline-offset-2 font-semibold cursor-pointer text-xs"
                          >
                            {r.toName}
                          </button>
                        </td>
                        <td className="py-1.5 px-3 text-slate-300 whitespace-nowrap">
                          {r.transportMode === 'barge' ? '⛴️ Sea Barge' : '🐪 Caravan'}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono-tabular text-slate-300">
                          {r.distance} tiles
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono-tabular text-slate-200">
                          {r.tripsCompleted}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono-tabular text-emerald-300 font-semibold">
                          {r.cargoMoved}
                        </td>
                        <td className="py-1.5 px-3 text-slate-300 whitespace-nowrap">
                          {r.lastResource ? formatResourceLabel(r.lastResource) : '—'}
                        </td>
                        <td
                          className={`py-1.5 px-3 text-right font-semibold whitespace-nowrap ${
                            r.status === 'Active'
                              ? 'text-emerald-400'
                              : r.status === 'Disrupted'
                                ? 'text-rose-400'
                                : 'text-amber-300'
                          }`}
                        >
                          {r.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2x2 Interactive SVG Donut / Pie Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <DonutChartPanel
          title="Causes of Death"
          subtitle="Recorded fatalities across combat, famine, age, and disasters"
          centerLabel="Deaths"
          centerValue={String(demographics.totalDeaths)}
          items={causesOfDeath}
          emptyText="No recorded fatalities yet — causes of death populate once citizens perish."
        />

        <DonutChartPanel
          title="Age Brackets & Lifespan"
          subtitle="Current living cohort distribution by life stage"
          centerLabel="Avg Age"
          centerValue={`${demographics.averageLivingAge.toFixed(1)}y`}
          items={ageBrackets}
          emptyText="No living citizens in the selected scope."
        />

        <DonutChartPanel
          title="Religions & Creeds"
          subtitle="Adherents by creed across temples and households"
          centerLabel="Avg Faith"
          centerValue={`${demographics.avgFaith.toFixed(0)}%`}
          items={religionSlices}
          emptyText="No active religious creeds recorded in this scope."
        />

        <DonutChartPanel
          title="Professions & Labor"
          subtitle="Workforce allocation across production, military, and clergy"
          centerLabel="Workforce"
          centerValue={String(demographics.totalLiving)}
          items={professions}
          emptyText="No citizens in the selected scope."
        />
      </div>

      {/* Sortable & Clickable Realm Economy & Ledger Comparison Table */}
      <div className="rounded-xl border border-white/10 bg-slate-900/75 overflow-hidden">
        <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="m-0 text-sm font-bold text-slate-100">Realm Economy &amp; Ledger Comparison</h3>
            <div className="text-[11px] text-slate-400">
              Click column headers to sort · Click any Realm, Monarch, or War count to jump directly there
            </div>
          </div>
          <span className="text-[11px] text-slate-400 font-mono-tabular">{settlements.length} active</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[11px] text-slate-400 bg-slate-950/50">
                <th className="py-2 px-3 font-semibold">Realm</th>
                <th className="py-2 px-3 font-semibold">Monarch / Ruler</th>
                <th className="py-2 px-3 font-semibold">Era · Creed</th>
                <th
                  onClick={() => handleSort('population')}
                  className="py-2 px-3 font-semibold text-right cursor-pointer hover:text-slate-100 select-none whitespace-nowrap"
                >
                  Pop{sortIndicator('population')}
                </th>
                <th
                  onClick={() => handleSort('wealth')}
                  className="py-2 px-3 font-semibold text-right cursor-pointer hover:text-slate-100 select-none whitespace-nowrap"
                >
                  Wealth{sortIndicator('wealth')}
                </th>
                <th
                  onClick={() => handleSort('netFoodPerYear')}
                  className="py-2 px-3 font-semibold text-right cursor-pointer hover:text-slate-100 select-none whitespace-nowrap"
                >
                  Net Food/yr{sortIndicator('netFoodPerYear')}
                </th>
                <th
                  onClick={() => handleSort('craftedStock')}
                  className="py-2 px-3 font-semibold text-right cursor-pointer hover:text-slate-100 select-none whitespace-nowrap"
                >
                  Crafted{sortIndicator('craftedStock')}
                </th>
                <th
                  onClick={() => handleSort('tradeVolume')}
                  className="py-2 px-3 font-semibold text-right cursor-pointer hover:text-slate-100 select-none whitespace-nowrap"
                >
                  Trade Vol{sortIndicator('tradeVolume')}
                </th>
                <th
                  onClick={() => handleSort('buildingsCount')}
                  className="py-2 px-3 font-semibold text-right cursor-pointer hover:text-slate-100 select-none whitespace-nowrap"
                >
                  Built{sortIndicator('buildingsCount')}
                </th>
                <th
                  onClick={() => handleSort('soldiersCount')}
                  className="py-2 px-3 font-semibold text-right cursor-pointer hover:text-slate-100 select-none whitespace-nowrap"
                >
                  Troops{sortIndicator('soldiersCount')}
                </th>
                <th
                  onClick={() => handleSort('renown')}
                  className="py-2 px-3 font-semibold text-right cursor-pointer hover:text-slate-100 select-none whitespace-nowrap"
                >
                  Renown{sortIndicator('renown')}
                </th>
                <th
                  onClick={() => handleSort('activeWars')}
                  className="py-2 px-3 font-semibold text-right cursor-pointer hover:text-slate-100 select-none whitespace-nowrap"
                >
                  Wars{sortIndicator('activeWars')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {sortedSettlements.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-6 text-center text-slate-400">
                    No active settlements currently exist in the world.
                  </td>
                </tr>
              ) : (
                sortedSettlements.map((s: any) => (
                  <tr
                    key={s.id}
                    onClick={() => {
                      if (onSelectSettlement) {
                        onSelectSettlement(s.id);
                      } else if (onPanTo) {
                        onPanTo(s.x, s.y);
                        onClose();
                      }
                    }}
                    className="hover:bg-slate-800/70 cursor-pointer transition-colors h-10"
                  >
                    <td
                      className="py-2 px-3 font-semibold text-slate-100 whitespace-nowrap"
                      onClick={editingSid === s.id ? (ev) => ev.stopPropagation() : undefined}
                    >
                      {editingSid === s.id ? (
                        <div className="flex items-center gap-1" onClick={(ev) => ev.stopPropagation()}>
                          <input
                            type="text"
                            value={draftRealmName}
                            maxLength={40}
                            autoFocus
                            onChange={(ev) => setDraftRealmName(ev.target.value)}
                            onKeyDown={(ev) => {
                              if (ev.key === 'Enter' && draftRealmName.trim()) {
                                onRenameSettlement?.(s.id, draftRealmName.trim());
                                setEditingSid(null);
                                setRenameRev((r) => r + 1);
                              } else if (ev.key === 'Escape') {
                                setEditingSid(null);
                              }
                            }}
                            className="w-32 px-1.5 py-0.5 rounded bg-slate-900 border border-sky-400/60 text-slate-50 text-xs outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (draftRealmName.trim()) {
                                onRenameSettlement?.(s.id, draftRealmName.trim());
                                setRenameRev((r) => r + 1);
                              }
                              setEditingSid(null);
                            }}
                            className="px-1.5 py-0.5 rounded bg-sky-400 text-slate-950 text-[10px] font-bold border-0 cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-xs shrink-0"
                            style={{ backgroundColor: s.bannerColor || '#38bdf8' }}
                          />
                          <span className="text-sky-300 hover:text-sky-200 underline decoration-white/15 underline-offset-2">
                            {s.tierIcon} {s.name}
                          </span>
                          {onRenameSettlement && (
                            <button
                              type="button"
                              title="Rename settlement"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setDraftRealmName(s.name || '');
                                setEditingSid(s.id);
                              }}
                              className="px-1 py-0.5 rounded bg-slate-800/90 border border-white/15 text-slate-400 hover:text-white text-[10px] cursor-pointer"
                            >
                              ✏️
                            </button>
                          )}
                        </span>
                      )}
                    </td>

                    <td className="py-2 px-3 whitespace-nowrap" onClick={(ev) => ev.stopPropagation()}>
                      {s.monarchId != null && onSelectAgent ? (
                        <button
                          type="button"
                          onClick={() => onSelectAgent(s.monarchId)}
                          className="bg-transparent border-0 p-0 text-amber-300 hover:text-amber-200 underline decoration-amber-400/30 underline-offset-2 cursor-pointer text-xs font-medium"
                        >
                          👑 {s.monarchName || 'Ruler'}
                        </button>
                      ) : (
                        <span className="text-slate-400">{s.monarchName || '—'}</span>
                      )}
                    </td>

                    <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                      {s.eraIcon} {s.eraName} · {s.creedIcon} {s.creedName}
                    </td>

                    <td className="py-2 px-3 text-right font-mono-tabular text-sky-300 font-semibold">
                      {s.population}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-tabular text-amber-300 font-semibold">
                      {s.wealth ?? 0}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono-tabular font-semibold whitespace-nowrap ${
                        (s.netFoodPerYear ?? 0) > 0
                          ? 'text-emerald-400'
                          : (s.netFoodPerYear ?? 0) < 0
                            ? 'text-rose-400'
                            : 'text-slate-300'
                      }`}
                      title={`Produced ${s.foodProducedPerYear ?? 0}/yr · Consumed ${s.foodConsumedPerYear ?? 0}/yr`}
                    >
                      {(s.netFoodPerYear ?? 0) >= 0 ? '+' : ''}
                      {s.netFoodPerYear ?? 0}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-tabular text-violet-300">
                      {s.craftedStock ?? 0}
                    </td>
                    <td
                      className="py-2 px-3 text-right font-mono-tabular text-slate-200"
                      title={`Exports ${s.exports ?? 0} · Imports ${s.imports ?? 0} · ${s.tradeRoutesCount ?? 0} routes`}
                    >
                      {s.tradeVolume ?? 0}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-tabular text-emerald-300">{s.buildingsCount}</td>
                    <td className="py-2 px-3 text-right font-mono-tabular text-slate-200">{s.soldiersCount}</td>
                    <td
                      title={`${s.prestigeTier || 'Nascent'} · ${s.festivalsHeld || 0} festivals · ${s.economicStatus || 'Balanced'}`}
                      className={`py-2 px-3 text-right font-mono-tabular whitespace-nowrap ${
                        s.goldenAgeActive ? 'text-amber-300 font-semibold' : 'text-slate-200'
                      }`}
                    >
                      {s.goldenAgeActive ? '✨ ' : ''}
                      {s.renown ?? 10}
                    </td>
                    <td className="py-2 px-3 text-right font-mono-tabular" onClick={(ev) => ev.stopPropagation()}>
                      {s.activeWars > 0 && onOpenWar ? (
                        <button
                          type="button"
                          onClick={() => onOpenWar(s.id)}
                          className="bg-rose-500/15 border border-rose-500/35 rounded px-1.5 py-0.5 text-rose-300 hover:bg-rose-500/25 font-semibold cursor-pointer text-xs font-mono-tabular"
                        >
                          ⚔️ {s.activeWars}
                        </button>
                      ) : (
                        <span className="text-slate-500">{s.activeWars}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
