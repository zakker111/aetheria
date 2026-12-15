import React, { useMemo, useState } from 'react';

interface CitiesHistoryTabProps {
  simulation: any;
  settlements: any[];
  focusSettlementId?: number | null;
  onRenameSettlement?: (settlementId: number, newName: string) => void;
  onSelectSettlement?: (settlementId: number) => void;
  onSelectAgent?: (agentId: number) => void;
  onPanTo?: (x: number, y: number) => void;
  onClose: () => void;
}

interface UnifiedCityItem {
  key: string;
  id: number;
  name: string;
  status: 'active' | 'merged' | 'collapsed';
  tier: string;
  tierIcon: string;
  population: number;
  peakPopulation: number;
  eraId: number;
  eraName: string;
  eraIcon: string;
  center: { x: number; y: number };
  foundedAt: number;
  endedAt?: number;
  endedYear?: number;
  reason?: string;
  absorbedByName?: string | null;
  conqueredByName?: string | null;
  leadership?: string | null;
  leadershipTitle?: string;
  bannerColor?: string;
  bannerSymbol?: string;
  stats: Record<string, number>;
  history: any[];
  liveRef?: any;
}

const CATEGORY_META: Record<string, { label: string; colorClass: string }> = {
  all: { label: 'All History', colorClass: 'bg-sky-400 text-slate-950' },
  civic: { label: 'Civic & Growth', colorClass: 'bg-emerald-400 text-slate-950' },
  era: { label: 'Epochs & Tech', colorClass: 'bg-amber-400 text-slate-950' },
  wonder: { label: 'Wonders', colorClass: 'bg-violet-400 text-slate-950' },
  war: { label: 'Wars & Rule', colorClass: 'bg-rose-400 text-slate-950' },
  culture: { label: 'Culture', colorClass: 'bg-teal-400 text-slate-950' },
  crisis: { label: 'Crises & Sabotage', colorClass: 'bg-red-500 text-white' },
};

export const CitiesHistoryTab: React.FC<CitiesHistoryTabProps> = ({
  simulation,
  settlements: rawSettlements,
  focusSettlementId = null,
  onRenameSettlement,
  onSelectSettlement,
  onSelectAgent,
  onPanTo,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [oldestFirst, setOldestFirst] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(
    focusSettlementId != null ? `live_${focusSettlementId}` : null
  );
  const [lastFocusId, setLastFocusId] = useState<number | null>(focusSettlementId);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');

  if (lastFocusId !== focusSettlementId) {
    setLastFocusId(focusSettlementId);
    if (focusSettlementId != null) {
      setSelectedKey(`live_${focusSettlementId}`);
    }
  }

  const sim = simulation;
  const currentTick = sim?.clock?.tick ?? 0;
  const liveSettlements = useMemo(
    () => (Array.isArray(rawSettlements) ? rawSettlements : []),
    [rawSettlements]
  );
  const fallenList = sim?.fallenSettlements;
  const fallenLen = Array.isArray(fallenList) ? fallenList.length : 0;
  const fallenSettlements = useMemo<any[]>(
    () => (fallenLen > 0 && Array.isArray(fallenList) ? fallenList : []),
    [fallenList, fallenLen]
  );

  const unifiedCities = useMemo<UnifiedCityItem[]>(() => {
    const items: UnifiedCityItem[] = [];

    for (const s of liveSettlements) {
      if (!s) continue;
      const age = sim?.civilizationAgeSystem?.getSettlementAgeSummary?.(s.id);
      const pop = s.population || s.agentIds?.size || 0;
      items.push({
        key: `live_${s.id}`,
        id: s.id,
        name: s.name || `Settlement #${s.id}`,
        status: 'active',
        tier: s.tier || 'Village',
        tierIcon: s.tierIcon || '🏡',
        population: pop,
        peakPopulation: Math.max(pop, s.peakPopulation || 0, s.stats?.peakPopulation || 0),
        eraId: age?.id || 1,
        eraName: age?.name || 'Stone Age',
        eraIcon: age?.icon || '🪨',
        center: { x: Math.round(s.center?.x || 0), y: Math.round(s.center?.y || 0) },
        foundedAt: s.foundedAt ?? 0,
        leadership: s.leadership || null,
        leadershipTitle: s.leadershipTitle || 'Elder',
        bannerColor: s.bannerColor || '#38bdf8',
        bannerSymbol: s.bannerSymbol || s.culture?.symbol || '🏛️',
        stats: s.stats || {},
        history: Array.isArray(s.history) ? s.history : [],
        liveRef: s,
      });
    }

    for (const fs of fallenSettlements) {
      if (!fs) continue;
      const outcome = fs.outcome === 'merged' ? 'merged' : 'collapsed';
      items.push({
        key: `fallen_${fs.id}_${fs.endedAt || 0}`,
        id: fs.id,
        name: fs.name || `Lost Hold #${fs.id}`,
        status: outcome,
        tier: fs.tier || 'Settlement',
        tierIcon: fs.tierIcon || '🏚️',
        population: 0,
        peakPopulation: fs.stats?.peakPopulation || fs.peakPopulation || 0,
        eraId: fs.eraId || 1,
        eraName: fs.eraName || 'Stone Age',
        eraIcon: fs.eraIcon || '🪨',
        center: { x: Math.round(fs.center?.x || 0), y: Math.round(fs.center?.y || 0) },
        foundedAt: fs.foundedAt ?? 0,
        endedAt: fs.endedAt ?? 0,
        endedYear: fs.endedYear ?? 1,
        reason: fs.reason || 'Fell into ruin',
        absorbedByName: fs.absorbedByName || null,
        conqueredByName: fs.conqueredByName || null,
        leadership: fs.leadership || null,
        leadershipTitle: 'Last Ruler',
        bannerColor: outcome === 'merged' ? '#38bdf8' : '#ef4444',
        bannerSymbol: fs.tierIcon || '🏚️',
        stats: fs.stats || {},
        history: Array.isArray(fs.history) ? fs.history : [],
      });
    }

    return items.sort((a, b) => {
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (a.status !== 'active' && b.status === 'active') return 1;
      if (a.status === 'active' && b.status === 'active') {
        return (b.population - a.population) || (a.id - b.id);
      }
      return ((b.endedAt || 0) - (a.endedAt || 0)) || (a.id - b.id);
    });
  }, [liveSettlements, fallenSettlements, sim]);

  const filteredCities = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedCities.filter((c) => {
      if (statusFilter === 'active' && c.status !== 'active') return false;
      if (statusFilter === 'archived' && c.status === 'active') return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.eraName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [unifiedCities, search, statusFilter]);

  const selectedCity =
    filteredCities.find((c) => c.key === selectedKey) ||
    unifiedCities.find((c) => c.key === selectedKey) ||
    filteredCities[0] ||
    unifiedCities[0] ||
    null;

  const liveAgeSummary =
    selectedCity?.status === 'active' ? sim?.civilizationAgeSystem?.getSettlementAgeSummary?.(selectedCity.id) : null;
  const liveGov =
    selectedCity?.status === 'active'
      ? sim?.governanceSystem?.getSettlementGovernance?.(selectedCity.id, { includeCatalog: false })
      : null;
  const livePolitics =
    selectedCity?.status === 'active' ? sim?.politicsSystem?.getSettlementPolitics?.(selectedCity.id) : null;
  const liveNuclear = liveAgeSummary?.nuclearProgram || null;
  const heritage = liveAgeSummary?.heritageMonuments || [];
  const activeWonder = liveAgeSummary?.wonder || null;
  const completedWonderKeys: string[] = liveAgeSummary?.wonderBuffs?.completedKeys || [];
  const totalEventsCount = unifiedCities.reduce((acc, c) => acc + (c.history?.length || 0), 0);

  const visibleHistory = useMemo(() => {
    if (!selectedCity) return [];
    const base = Array.isArray(selectedCity.history) ? selectedCity.history : [];
    const filtered = categoryFilter === 'all'
      ? base
      : base.filter((ev) => (ev.category || 'civic') === categoryFilter);
    return oldestFirst ? filtered : filtered.slice().reverse();
  }, [selectedCity, categoryFilter, oldestFirst]);

  return (
    <div className="flex flex-col lg:flex-row w-full h-full overflow-y-auto lg:overflow-hidden">
      {/* Left Master List: All Living, Merged & Fallen Towns/Cities */}
      <div className="w-full lg:w-[340px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/10 bg-slate-900/50 p-4 flex flex-col gap-3 lg:overflow-hidden">
        <div>
          <h2 className="m-0 text-base font-bold text-slate-50 font-display">
            Towns &amp; City Chronicles
          </h2>
          <div className="text-xs text-slate-400 mt-0.5 font-mono-tabular">
            {liveSettlements.length} Active · {fallenSettlements.length} Fallen/Merged · {totalEventsCount} Events
          </div>
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter town or epoch..."
          className="w-full bg-slate-950/75 border border-white/12 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-400/60"
        />

        <div className="grid grid-cols-3 gap-1 bg-slate-950/60 p-1 rounded-lg border border-white/8 text-[11px] font-semibold">
          {([
            ['all', `All (${unifiedCities.length})`],
            ['active', `Active (${liveSettlements.length})`],
            ['archived', `Lost (${fallenSettlements.length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`py-1 px-1.5 rounded-md border-0 cursor-pointer transition-colors ${
                statusFilter === key
                  ? 'bg-sky-400 text-slate-950'
                  : 'bg-transparent text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto flex flex-col gap-2 pr-0.5">
          {filteredCities.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">
              No settlements match this filter.
            </div>
          ) : (
            filteredCities.map((c) => {
              const isSelected = selectedCity?.key === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => {
                    setSelectedKey(c.key);
                    setEditingName(false);
                  }}
                  className={`w-full text-left p-3 rounded-lg border cursor-pointer transition-colors flex flex-col gap-1 ${
                    isSelected
                      ? 'bg-sky-400/14 border-sky-400/60'
                      : 'bg-slate-950/50 border-white/8 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-[13px] text-slate-100 truncate flex items-center gap-1.5">
                      <span>{c.tierIcon}</span>
                      <span className="truncate">{c.name}</span>
                    </div>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                        c.status === 'active'
                          ? 'bg-emerald-500/18 text-emerald-300'
                          : c.status === 'merged'
                            ? 'bg-sky-500/18 text-sky-300'
                            : 'bg-rose-500/18 text-rose-300'
                      }`}
                    >
                      {c.status === 'active' ? c.tier : c.status === 'merged' ? 'Merged' : 'Fallen'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-tabular">
                    <span>
                      {c.eraIcon} E{c.eraId} ·{' '}
                      {c.status === 'active' ? `Pop ${c.population}` : `Peak ${c.peakPopulation}`}
                    </span>
                    <span className="text-amber-300/90">{c.history.length} logs</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Detail Pane: City Dossier + Chronological History */}
      <div className="flex-1 p-4 md:p-6 lg:overflow-y-auto flex flex-col gap-4">
        {!selectedCity ? (
          <div className="text-slate-400 text-sm py-12 text-center">
            Found or select a town to read its civic history across epochs.
          </div>
        ) : (
          <>
            {/* City Dossier Card */}
            <div className="p-4 rounded-xl bg-slate-900/75 border border-white/10 flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-11 h-11 rounded-lg flex items-center justify-center text-2xl shrink-0 border border-white/15"
                    style={{ background: `${selectedCity.bannerColor || '#38bdf8'}24` }}
                  >
                    {selectedCity.bannerSymbol || selectedCity.tierIcon}
                  </div>
                  <div className="min-w-0">
                    {editingName && selectedCity.status === 'active' && onRenameSettlement ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && draftName.trim()) {
                              onRenameSettlement(selectedCity.id, draftName.trim());
                              setEditingName(false);
                            } else if (e.key === 'Escape') {
                              setEditingName(false);
                            }
                          }}
                          autoFocus
                          className="bg-slate-950 border border-sky-400/60 rounded px-2 py-1 text-sm font-bold text-slate-50 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (draftName.trim()) onRenameSettlement(selectedCity.id, draftName.trim());
                            setEditingName(false);
                          }}
                          className="px-2 py-1 rounded bg-sky-400 text-slate-950 text-xs font-bold border-0 cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="m-0 text-lg font-bold text-slate-50 font-display">
                          {selectedCity.tierIcon} {selectedCity.name}
                        </h2>
                        {selectedCity.status === 'active' && onRenameSettlement && (
                          <button
                            type="button"
                            onClick={() => {
                              setDraftName(selectedCity.name);
                              setEditingName(true);
                            }}
                            className="px-1.5 py-0.5 rounded bg-white/8 border border-white/12 text-slate-300 text-[10px] cursor-pointer hover:bg-white/15"
                          >
                            Rename
                          </button>
                        )}
                      </div>
                    )}
                    <div className="text-xs text-slate-400 mt-0.5 flex flex-wrap gap-2 font-mono-tabular">
                      <span>
                        {selectedCity.eraIcon} Epoch {selectedCity.eraId}: {selectedCity.eraName}
                      </span>
                      <span>·</span>
                      <span>
                        Founded Year {Math.floor((selectedCity.foundedAt || 0) / 400) + 1}
                      </span>
                      {selectedCity.leadership && (() => {
                        const monarchId =
                          selectedCity.status === 'active'
                            ? sim?.dynastySystem?.getDynastyForSettlement?.(selectedCity.id)?.monarchId ??
                              livePolitics?.sovereignId ??
                              null
                            : null;
                        return (
                          <>
                            <span>·</span>
                            <span>
                              {livePolitics?.regimeKind === 'democracy'
                                ? '🗳️'
                                : livePolitics?.regimeKind === 'republic'
                                  ? '🏛️'
                                  : livePolitics?.regimeKind === 'dictatorship'
                                    ? '🦅'
                                    : '👑'}{' '}
                              {selectedCity.leadershipTitle || 'Leader'}:{' '}
                              {monarchId != null && onSelectAgent ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectAgent(monarchId)}
                                  className="bg-transparent border-0 p-0 text-amber-300 font-semibold hover:underline cursor-pointer"
                                >
                                  {selectedCity.leadership}
                                </button>
                              ) : (
                                selectedCity.leadership
                              )}
                            </span>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {selectedCity.status === 'active' && onSelectSettlement && (
                    <button
                      type="button"
                      onClick={() => onSelectSettlement(selectedCity.id)}
                      className="py-1.5 px-3 rounded-lg bg-sky-400/15 border border-sky-400/35 text-sky-300 text-xs font-semibold cursor-pointer hover:bg-sky-400/25 whitespace-nowrap shrink-0"
                    >
                      Inspect Realm
                    </button>
                  )}
                  {onPanTo && (
                    <button
                      type="button"
                      onClick={() => {
                        onPanTo(selectedCity.center.x, selectedCity.center.y);
                        onClose();
                      }}
                      className="py-1.5 px-3 rounded-lg bg-amber-500/18 border border-amber-500/40 text-amber-300 text-xs font-semibold cursor-pointer hover:bg-amber-500/28 whitespace-nowrap shrink-0"
                    >
                      Locate ({selectedCity.center.x}, {selectedCity.center.y})
                    </button>
                  )}
                </div>
              </div>

              {selectedCity.status !== 'active' && (
                <div
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold ${
                    selectedCity.status === 'merged'
                      ? 'bg-sky-500/12 border-sky-400/30 text-sky-200'
                      : 'bg-rose-500/12 border-rose-400/30 text-rose-200'
                  }`}
                >
                  {selectedCity.status === 'merged'
                    ? `🤝 United with ${selectedCity.absorbedByName || 'Neighboring Realm'} in Year ${selectedCity.endedYear || 1} (${selectedCity.reason || 'Civic Union'}).`
                    : `🏚️ Fell in Year ${selectedCity.endedYear || 1}: ${selectedCity.reason || 'Collapsed into ruins'}${selectedCity.conqueredByName ? ` — by ${selectedCity.conqueredByName}` : ''}.`}
                </div>
              )}

              {/* Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono-tabular">
                <div className="p-2.5 rounded-lg bg-slate-950/60 border border-white/8">
                  <div className="text-[10px] text-slate-400">Population / Peak</div>
                  <div className="text-sm font-bold text-slate-100 mt-0.5">
                    {selectedCity.status === 'active' ? selectedCity.population : '0'} / {selectedCity.peakPopulation}
                  </div>
                  <div className="text-[10px] text-emerald-300 mt-0.5">
                    👶 +{selectedCity.stats?.births || 0} · 🕯️ -{selectedCity.stats?.deaths || 0}
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-950/60 border border-white/8">
                  <div className="text-[10px] text-slate-400">Civic Works &amp; Trade</div>
                  <div className="text-sm font-bold text-slate-100 mt-0.5">
                    🏗️ {selectedCity.stats?.buildingsBuilt || selectedCity.liveRef?.buildings?.length || 0} Built
                  </div>
                  <div className="text-[10px] text-amber-300 mt-0.5">
                    ⚖️ {selectedCity.stats?.tradeFairsHosted || 0} Fairs · 🎪 {selectedCity.stats?.cityEventsCount || 0} Events
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-950/60 border border-white/8">
                  <div className="text-[10px] text-slate-400">State &amp; Campaigns</div>
                  <div className="text-sm font-bold text-slate-100 mt-0.5 truncate">
                    {liveGov ? `${liveGov.governmentIcon} ${liveGov.governmentName}` : selectedCity.tier}
                  </div>
                  <div className="text-[10px] text-slate-300 mt-0.5">
                    {livePolitics ? `${livePolitics.regimeLabel} · ` : ''}
                    ⚔️ {selectedCity.stats?.warsFought || 0} Wars ({selectedCity.stats?.battlesWon || 0} Won)
                    {liveGov ? ` · Unrest ${liveGov.unrest}%` : ''}
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-950/60 border border-white/8">
                  <div className="text-[10px] text-slate-400">Landmarks &amp; Strategic</div>
                  <div className="text-sm font-bold text-slate-100 mt-0.5">
                    🏛️ {heritage.filter((m: any) => m.intact).length} Intact ({completedWonderKeys.length} Buffs)
                  </div>
                  <div className="text-[10px] mt-0.5">
                    {liveNuclear?.unlocked ? (
                      (liveNuclear.deterrenceDisruptedUntil || 0) > currentTick ? (
                        <span className="text-rose-300">💣 Deterrence Sabotaged Offline</span>
                      ) : (
                        <span className="text-amber-300">☢️ {liveNuclear.warheads || 0} Armed Warheads</span>
                      )
                    ) : (
                      <span className="text-slate-400">
                        ⭐ Renown {selectedCity.liveRef?.culture?.culturalRenown || 10}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Political Court, Ambition & Vassalage Strip */}
              {livePolitics && (
                <div className="pt-2.5 border-t border-white/8 flex flex-col gap-1.5 text-[11px] font-mono-tabular">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-200">
                    <span className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                      Polity
                    </span>
                    <span className="text-slate-100 font-semibold">{livePolitics.regimeLabel}</span>
                    {livePolitics.rulingParty && (
                      <>
                        <span className="text-slate-600">·</span>
                        <span className="text-sky-300">{livePolitics.rulingParty}</span>
                      </>
                    )}
                    {livePolitics.sovereignAmbition && (
                      <>
                        <span className="text-slate-600">·</span>
                        <span className="text-amber-300">
                          {livePolitics.sovereignAmbition.icon} {livePolitics.sovereignAmbition.label} ({livePolitics.sovereignAmbition.progress}%)
                        </span>
                      </>
                    )}
                    {(livePolitics.regimeKind === 'republic' || livePolitics.regimeKind === 'democracy') && (
                      <>
                        <span className="text-slate-600">·</span>
                        <span className="text-slate-300">
                          Term #{livePolitics.termCount || 0} (Next Ballot {livePolitics.ticksUntilElection}t)
                        </span>
                      </>
                    )}
                    {livePolitics.regimeKind === 'dictatorship' && (
                      <>
                        <span className="text-slate-600">·</span>
                        <span className="text-rose-300">
                          Grip {livePolitics.regimeGrip}% · Opposition {livePolitics.undergroundOpposition}%
                        </span>
                      </>
                    )}
                  </div>

                  {Array.isArray(livePolitics.courtLords) && livePolitics.courtLords.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-300">
                      <span className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                        Court
                      </span>
                      {livePolitics.courtLords.map((lord: any, idx: number) => (
                        <React.Fragment key={`cl_${lord.officeKey}_${lord.agentId}`}>
                          {idx > 0 && <span className="text-slate-600">·</span>}
                          <span>
                            <span className="text-slate-400">{lord.officeTitle}:</span>{' '}
                            {onSelectAgent ? (
                              <button
                                type="button"
                                onClick={() => onSelectAgent(lord.agentId)}
                                className="bg-transparent border-0 p-0 text-slate-100 font-semibold hover:text-sky-300 hover:underline cursor-pointer"
                              >
                                {lord.agentName}
                              </button>
                            ) : (
                              <span className="text-slate-100 font-semibold">{lord.agentName}</span>
                            )}{' '}
                            <span className="text-slate-400">
                              ({lord.ambitionIcon} {lord.ambitionLabel})
                            </span>
                          </span>
                        </React.Fragment>
                      ))}
                    </div>
                  )}

                  {(livePolitics.overlord || (livePolitics.vassals && livePolitics.vassals.length > 0)) && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-amber-200">
                      <span className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                        Fealty
                      </span>
                      {livePolitics.overlord && (
                        <span>
                          Vassal of{' '}
                          {onSelectSettlement ? (
                            <button
                              type="button"
                              onClick={() => onSelectSettlement(livePolitics.overlord.overlordId)}
                              className="bg-transparent border-0 p-0 text-amber-300 font-semibold hover:underline cursor-pointer"
                            >
                              {livePolitics.overlord.overlordName}
                            </button>
                          ) : (
                            livePolitics.overlord.overlordName
                          )}{' '}
                          ({livePolitics.overlord.fealty}% fealty)
                        </span>
                      )}
                      {livePolitics.vassals?.map((v: any, idx: number) => (
                        <React.Fragment key={`vs_${v.settlementId}`}>
                          {(idx > 0 || livePolitics.overlord) && <span className="text-slate-600">·</span>}
                          <span>
                            {onSelectSettlement ? (
                              <button
                                type="button"
                                onClick={() => onSelectSettlement(v.settlementId)}
                                className="bg-transparent border-0 p-0 text-amber-300 font-semibold hover:underline cursor-pointer"
                              >
                                {v.settlementName}
                              </button>
                            ) : (
                              v.settlementName
                            )}{' '}
                            ({v.vassalTitle} {v.lordName} · {v.fealty}% fealty)
                          </span>
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Monuments / Wonders Status Strip */}
              {(heritage.length > 0 || activeWonder) && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {heritage.map((hm: any) => (
                    <span
                      key={`hm_${hm.buildingId}`}
                      className={`px-2 py-0.5 rounded border text-[11px] font-mono-tabular ${
                        hm.intact
                          ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-200'
                          : 'bg-rose-500/14 border-rose-400/35 text-rose-200'
                      }`}
                    >
                      {hm.icon} {hm.name} {hm.intact ? '(Intact)' : '(Sabotaged / Ruined)'}
                    </span>
                  ))}
                  {activeWonder && !activeWonder.complete && (
                    <span className="px-2 py-0.5 rounded border bg-amber-500/12 border-amber-400/30 text-amber-200 text-[11px] font-mono-tabular">
                      🏗️ {activeWonder.name} Stage {activeWonder.stage}/{activeWonder.maxStage} ({activeWonder.progress}%)
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Category Filters & Sort */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1">
                {Object.entries(CATEGORY_META).map(([catKey, meta]) => (
                  <button
                    key={catKey}
                    type="button"
                    onClick={() => setCategoryFilter(catKey)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-colors ${
                      categoryFilter === catKey
                        ? `${meta.colorClass} border-transparent`
                        : 'bg-slate-900/60 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {meta.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setOldestFirst((v) => !v)}
                className="px-2.5 py-1 rounded-md bg-slate-900/60 border border-white/12 text-slate-300 text-[11px] font-semibold cursor-pointer hover:text-white"
              >
                {oldestFirst ? '⬆️ Oldest First' : '⬇️ Newest First'}
              </button>
            </div>

            {/* Full City Historical Timeline */}
            <div className="flex flex-col gap-2">
              {visibleHistory.length === 0 ? (
                <div className="p-6 rounded-xl bg-slate-900/40 border border-white/8 text-center text-xs text-slate-400">
                  No recorded entries in this category for {selectedCity.name} yet.
                </div>
              ) : (
                visibleHistory.map((ev: any, idx: number) => {
                  const isCrisis = ev.category === 'crisis';
                  const isWonder = ev.category === 'wonder';
                  const isWar = ev.category === 'war';
                  const borderCls = isCrisis
                    ? 'border-rose-400/30 bg-rose-950/20'
                    : isWonder
                      ? 'border-violet-400/30 bg-violet-950/15'
                      : isWar
                        ? 'border-amber-400/25 bg-slate-900/75'
                        : 'border-white/8 bg-slate-900/65';
                  return (
                    <div
                      key={`${ev.id || idx}_${ev.tick}`}
                      className={`p-3 rounded-lg border flex items-start justify-between gap-3 ${borderCls}`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="text-lg leading-none mt-0.5 shrink-0">{ev.icon || '📜'}</span>
                        <div className="min-w-0">
                          <div className="font-bold text-[13px] text-slate-100">{ev.title}</div>
                          {ev.detail && (
                            <div className="text-xs text-slate-300 mt-0.5 leading-snug">{ev.detail}</div>
                          )}
                          <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-2 font-mono-tabular">
                            <span className="text-sky-300">{ev.date || `Tick ${ev.tick}`}</span>
                            {ev.eraId && (
                              <span>
                                · Epoch {ev.eraId}{ev.eraName ? ` (${ev.eraName})` : ''}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      {onPanTo && typeof ev.x === 'number' && typeof ev.y === 'number' && (
                        <button
                          type="button"
                          onClick={() => {
                            onPanTo(ev.x, ev.y);
                            onClose();
                          }}
                          className="py-1 px-2 rounded bg-white/6 border border-white/12 text-slate-300 text-[10px] font-semibold cursor-pointer hover:bg-white/14 shrink-0"
                        >
                          ({ev.x}, {ev.y})
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
