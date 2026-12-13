import React, { useState } from 'react';
import { EPOCH_BOOKMARKS } from '../../systems/civilizationAgeSystem.js';

interface TimelineAndRecordsTabProps {
  simulation: any;
  settlements: any[];
  onSelectAgent?: (id: number) => void;
  onSelectSettlement?: (settlementId: number) => void;
  onSelectBuilding?: (buildingId: number) => void;
  onOpenWar?: (opts: { settlementId?: number | null; warId?: string | number | null; warPair?: [number, number] | null }) => void;
  onPanTo?: (x: number, y: number) => void;
  onClose: () => void;
}

const KIND_LABELS: Record<string, string> = {
  founding: 'Founding',
  era: 'Epoch & Law',
  war: 'Warfare',
  peace: 'Diplomacy',
  dynasty: 'Dynasty',
  politics: 'Politics & Regimes',
  figure: 'Great Figure',
  wonder: 'Wonder',
  plague: 'Crisis',
  famine: 'Famine',
  ruin: 'Ruin',
  fire: 'Calamity',
};

const DISCIPLINE_ICONS: Record<string, string> = {
  General: '⚔️',
  Architect: '🏛️',
  Scholar: '📜',
  Prophet: '✨',
  Monarch: '👑',
};

export const TimelineAndRecordsTab: React.FC<TimelineAndRecordsTabProps> = ({
  simulation,
  settlements,
  onSelectAgent,
  onSelectSettlement,
  onSelectBuilding,
  onOpenWar,
  onPanTo,
  onClose,
}) => {
  const [eraFilter, setEraFilter] = useState<number | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [settlementFilter, setSettlementFilter] = useState<string>('all');
  const [disciplineFilter, setDisciplineFilter] = useState<string>('all');

  const sidFilter = settlementFilter === 'all' ? null : Number(settlementFilter);
  const timelineEntries: any[] =
    simulation.chronicleSystem?.getTimeline?.({
      eraId: eraFilter,
      category: categoryFilter,
      settlementId: sidFilter,
      limit: 240,
    }) || [];

  const historySummary = simulation.getWorldHistoryAndRecords?.() || {
    year: Math.floor((simulation.clock?.tick || 0) / 400) + 1,
    totalMilestones: timelineEntries.length,
    totalWars: 0,
    records: {},
    greatFigures: [],
  };

  const records = historySummary.records || {};
  const rawGreatFigures: any[] = Array.isArray(historySummary.greatFigures)
    ? historySummary.greatFigures
    : [];
  const greatFigures =
    disciplineFilter === 'all'
      ? rawGreatFigures
      : rawGreatFigures.filter((f) => f.discipline === disciplineFilter);

  const warArchive: any[] = [
    ...(simulation.diplomacySystem?.activeWars || []),
    ...(simulation.diplomacySystem?.warHistory || []),
  ];

  const jumpTo = (x?: number | null, y?: number | null) => {
    if (onPanTo && typeof x === 'number' && typeof y === 'number') {
      onPanTo(x, y);
      onClose();
    }
  };

  return (
    <div className="flex flex-col lg:flex-row w-full h-full overflow-y-auto lg:overflow-hidden">
      {/* Left / Main Pane: Interactive World Timeline */}
      <div className="flex-1 p-4 md:p-6 lg:overflow-y-auto flex flex-col gap-4 min-w-0">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h2 className="m-0 text-base font-bold text-slate-50">
              World Historical Timeline ({timelineEntries.length} Milestones · Year{' '}
              <span className="font-mono-tabular text-amber-300">{historySummary.year}</span>)
            </h2>
            <div className="text-xs text-slate-400">
              Permanent chronological record of foundings, named wars, coronations, wonders, crises, and Great Figures.
            </div>
          </div>

          <select
            aria-label="Filter timeline by settlement"
            value={settlementFilter}
            onChange={(e) => setSettlementFilter(e.target.value)}
            className="py-1.5 px-2.5 rounded-md border border-slate-500/35 bg-slate-900 text-slate-100 text-xs outline-none cursor-pointer whitespace-nowrap shrink-0"
          >
            <option value="all">All Realms &amp; Cities</option>
            {settlements.map((s) => (
              <option key={`tl_s_${s.id}`} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        {/* Category & Epoch Filters */}
        <div className="flex flex-col gap-2 p-3 rounded-xl bg-slate-900/65 border border-white/8">
          <div className="flex flex-wrap gap-1.5 items-center">
            {(
              [
                { id: 'all', label: 'All Chronicles' },
                { id: 'politics', label: '🏛️ Politics & Regimes' },
                { id: 'war', label: '⚔️ Wars & Treaties' },
                { id: 'dynasty', label: '👑 Dynasties & Crowns' },
                { id: 'culture', label: '🏛️ Wonders & Figures' },
                { id: 'era', label: '🌟 Epochs & Laws' },
                { id: 'crisis', label: '🔥 Crises & Ruins' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`py-1.5 px-2.5 rounded-md border-0 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  categoryFilter === cat.id
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800/85 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1 items-center border-t border-white/6 pt-2">
            {[
              { id: null, label: 'All Epochs' },
              ...EPOCH_BOOKMARKS.map((ep: any) => ({
                id: ep.id,
                label: `Ep ${ep.id} ${ep.shortLabel}`,
              })),
            ].map((ep) => (
              <button
                key={String(ep.id ?? 'all')}
                type="button"
                onClick={() => setEraFilter(ep.id)}
                className={`py-1 px-2 rounded border-0 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  eraFilter === ep.id
                    ? 'bg-sky-400 text-slate-950'
                    : 'bg-slate-800/60 text-slate-400 hover:text-slate-100 hover:bg-slate-800'
                }`}
              >
                {ep.label}
              </button>
            ))}
          </div>
        </div>

        {/* Timeline Stream */}
        <div className="relative pl-5 border-l border-slate-700/80 flex flex-col gap-2.5">
          {timelineEntries.length > 0 ? (
            timelineEntries.map((ev: any) => {
              const targetAgentId = ev.agentId ?? ev.killerId ?? ev.builderId ?? ev.victimId ?? null;
              const yearVal = ev.year ?? Math.floor((ev.tick || 0) / 400) + 1;
              const kindLabel = KIND_LABELS[ev.kind] || ev.kind || 'Chronicle';
              return (
                <div
                  key={`tl_${ev.id}`}
                  className="relative p-3 rounded-lg bg-slate-900/65 border border-white/8 hover:border-white/16 transition-colors flex flex-col gap-1"
                >
                  <span
                    aria-hidden="true"
                    className="absolute -left-[25px] top-4 w-2.5 h-2.5 rounded-full bg-amber-400 ring-4 ring-slate-950"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-slate-400 font-mono-tabular">
                      <span className="text-amber-300 font-semibold">Year {yearVal}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{ev.date}</span>
                      <span aria-hidden="true"> · </span>
                      <span>Ep {ev.eraId || 1} {ev.eraName || 'Stone Age'}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="text-sky-300">{kindLabel}</span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      {ev.kind === 'war' && onOpenWar && ev.settlementId != null && (
                        <button
                          type="button"
                          onClick={() => onOpenWar({ settlementId: ev.settlementId })}
                          className="bg-transparent border-0 text-rose-400 text-[11px] font-semibold cursor-pointer whitespace-nowrap hover:underline"
                        >
                          War Room
                        </button>
                      )}
                      {ev.settlementId != null && onSelectSettlement && (
                        <button
                          type="button"
                          onClick={() => onSelectSettlement(ev.settlementId)}
                          className="bg-transparent border-0 text-emerald-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap hover:underline"
                        >
                          Inspect Realm
                        </button>
                      )}
                      {ev.buildingId != null && onSelectBuilding && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectBuilding(ev.buildingId);
                            onClose();
                          }}
                          className="bg-transparent border-0 text-amber-400 text-[11px] font-semibold cursor-pointer whitespace-nowrap hover:underline"
                        >
                          Inspect Structure
                        </button>
                      )}
                      {targetAgentId != null && onSelectAgent && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectAgent(targetAgentId);
                            onClose();
                          }}
                          className="bg-transparent border-0 text-amber-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap hover:underline"
                        >
                          Inspect Person
                        </button>
                      )}
                      {onPanTo && typeof ev.x === 'number' && typeof ev.y === 'number' && (
                        <button
                          type="button"
                          onClick={() => jumpTo(ev.x, ev.y)}
                          className="bg-transparent border-0 text-sky-400 text-[11px] font-semibold cursor-pointer whitespace-nowrap hover:underline"
                        >
                          Locate
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="text-xs md:text-[13px] text-slate-100 leading-snug">
                    {ev.text}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-xs text-slate-500 py-4">
              No milestones recorded matching these filters yet.
            </div>
          )}
        </div>
      </div>

      {/* Right Pane: World Records & Great Historical Figures */}
      <div className="w-full lg:w-[410px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/10 bg-slate-900/45 p-4 md:p-5 lg:overflow-y-auto flex flex-col gap-5">
        {/* World Records Hall of Fame */}
        <section className="flex flex-col gap-2.5">
          <div>
            <h3 className="m-0 text-sm font-bold text-slate-50">
              🏆 World Records &amp; Superlatives
            </h3>
            <div className="text-[11px] text-slate-400">
              All-time superlatives across wars, reigns, wonders, and empires.
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {/* Deadliest War */}
            <div className="p-3 rounded-lg bg-slate-800/65 border border-white/8 flex justify-between items-start gap-2">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-rose-400 font-bold">
                  ⚔️ Deadliest War
                </div>
                {records.deadliestWar ? (
                  <>
                    <div className="text-[13px] font-bold text-slate-50 mt-0.5">
                      {records.deadliestWar.title}
                    </div>
                    <div className="text-[11px] text-slate-300 font-mono-tabular mt-0.5">
                      {records.deadliestWar.casualties} Fallen · Y{records.deadliestWar.startYear}–
                      {records.deadliestWar.active ? 'Ongoing' : `Y${records.deadliestWar.endYear}`} ·{' '}
                      {records.deadliestWar.eraName}
                      {records.deadliestWar.nuclearStrikesCount > 0
                        ? ` · ☢️ ${records.deadliestWar.nuclearStrikesCount} Strikes`
                        : ''}
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-500 mt-0.5">No wars waged yet.</div>
                )}
              </div>
              {records.deadliestWar && onOpenWar && (
                <button
                  type="button"
                  onClick={() => onOpenWar({ warId: records.deadliestWar.id })}
                  className="py-1 px-2 bg-rose-500/15 border border-rose-500/35 rounded text-rose-300 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  War Room
                </button>
              )}
            </div>

            {/* Bloodiest Battle */}
            <div className="p-3 rounded-lg bg-slate-800/65 border border-white/8 flex justify-between items-start gap-2">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-amber-400 font-bold">
                  🩸 Bloodiest Battle
                </div>
                {records.bloodiestBattle ? (
                  <>
                    <div className="text-[13px] font-bold text-slate-50 mt-0.5 truncate">
                      {records.bloodiestBattle.name}
                    </div>
                    <div className="text-[11px] text-slate-300 font-mono-tabular mt-0.5">
                      {records.bloodiestBattle.casualties} Fallen · Year {records.bloodiestBattle.year} ·{' '}
                      {records.bloodiestBattle.warTitle}
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-500 mt-0.5">No pitched battles recorded yet.</div>
                )}
              </div>
              {records.bloodiestBattle &&
                onPanTo &&
                typeof records.bloodiestBattle.x === 'number' && (
                  <button
                    type="button"
                    onClick={() => jumpTo(records.bloodiestBattle.x, records.bloodiestBattle.y)}
                    className="py-1 px-2 bg-amber-500/15 border border-amber-500/35 rounded text-amber-300 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Locate
                  </button>
                )}
            </div>

            {/* Longest Reigning Monarch */}
            <div className="p-3 rounded-lg bg-slate-800/65 border border-white/8 flex justify-between items-start gap-2">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">
                  👑 Longest Reigning Sovereign
                </div>
                {records.longestReigningMonarch ? (
                  <>
                    <div className="text-[13px] font-bold text-slate-50 mt-0.5 truncate">
                      {records.longestReigningMonarch.name}
                    </div>
                    <div className="text-[11px] text-slate-300 font-mono-tabular mt-0.5">
                      {records.longestReigningMonarch.reignYears} Years ({records.longestReigningMonarch.reignTicks} ticks) ·{' '}
                      {records.longestReigningMonarch.dynastyName}
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-500 mt-0.5">No royal reigns logged yet.</div>
                )}
              </div>
              {records.longestReigningMonarch && onSelectAgent && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectAgent(records.longestReigningMonarch.id);
                    onClose();
                  }}
                  className="py-1 px-2 bg-sky-400/15 border border-sky-400/35 rounded text-sky-300 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Inspect
                </button>
              )}
            </div>

            {/* Oldest Surviving Wonder & Largest Metropolis */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              <div className="p-3 rounded-lg bg-slate-800/65 border border-white/8 flex justify-between items-start gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-bold">
                    🏛️ Oldest Surviving Landmark
                  </div>
                  {records.oldestMonument ? (
                    <>
                      <div className="text-[13px] font-bold text-slate-50 mt-0.5 truncate">
                        {records.oldestMonument.name}
                      </div>
                      <div className="text-[11px] text-slate-300 font-mono-tabular mt-0.5">
                        {records.oldestMonument.settlementName} · Built Y{records.oldestMonument.builtYear}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-500 mt-0.5">No monuments completed yet.</div>
                  )}
                </div>
                {records.oldestMonument && onPanTo && typeof records.oldestMonument.x === 'number' && (
                  <button
                    type="button"
                    onClick={() => jumpTo(records.oldestMonument.x, records.oldestMonument.y)}
                    className="py-1 px-2 bg-emerald-500/15 border border-emerald-500/35 rounded text-emerald-300 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Locate
                  </button>
                )}
              </div>

              <div className="p-3 rounded-lg bg-slate-800/65 border border-white/8 flex justify-between items-start gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-sky-400 font-bold">
                    🌆 Peak Metropolis · 🛡️ Storied House
                  </div>
                  {records.largestMetropolis ? (
                    <div className="text-xs text-slate-100 mt-0.5 font-mono-tabular">
                      {onSelectSettlement && records.largestMetropolis.id != null ? (
                        <button
                          type="button"
                          onClick={() => onSelectSettlement(records.largestMetropolis.id)}
                          className="bg-transparent border-0 p-0 text-sky-300 font-bold hover:underline cursor-pointer"
                        >
                          {records.largestMetropolis.name}
                        </button>
                      ) : (
                        <b>{records.largestMetropolis.name}</b>
                      )}{' '}
                      ({records.largestMetropolis.tier} · {records.largestMetropolis.population} peak)
                      {records.mostStoriedHouse
                        ? ` · ${records.mostStoriedHouse.sigil} ${records.mostStoriedHouse.name} (${records.mostStoriedHouse.membersCount} nobles)`
                        : ''}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500 mt-0.5">No settlements founded yet.</div>
                  )}
                </div>
                {records.largestMetropolis &&
                  onPanTo &&
                  typeof records.largestMetropolis.x === 'number' && (
                    <button
                      type="button"
                      onClick={() => jumpTo(records.largestMetropolis.x, records.largestMetropolis.y)}
                      className="py-1 px-2 bg-sky-400/15 border border-sky-400/35 rounded text-sky-300 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Locate
                    </button>
                  )}
              </div>
            </div>
          </div>
        </section>

        {/* Great Historical Figures */}
        <section className="flex flex-col gap-2.5 border-t border-white/10 pt-4">
          <div className="flex justify-between items-center gap-2 flex-wrap">
            <div>
              <h3 className="m-0 text-sm font-bold text-slate-50">
                ⭐ Great Historical Figures ({rawGreatFigures.length})
              </h3>
              <div className="text-[11px] text-slate-400">
                Immortal generals, architects, scholars, prophets &amp; sovereigns.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1">
            {(['all', 'General', 'Architect', 'Scholar', 'Prophet', 'Monarch'] as const).map((disc) => (
              <button
                key={disc}
                type="button"
                onClick={() => setDisciplineFilter(disc)}
                className={`py-1 px-2 rounded border-0 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  disciplineFilter === disc
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {disc === 'all' ? 'All' : `${DISCIPLINE_ICONS[disc] || ''} ${disc}`}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2">
            {greatFigures.length > 0 ? (
              greatFigures.slice(0, 24).map((fig: any) => (
                <div
                  key={`gf_${fig.id}`}
                  className="p-2.5 rounded-lg bg-slate-800/60 border border-amber-400/20 flex justify-between items-start gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-amber-200 truncate">
                      {DISCIPLINE_ICONS[fig.discipline] || '⭐'} {fig.title || fig.fullName}
                    </div>
                    <div className="text-[11px] text-slate-300 truncate">{fig.greatWork}</div>
                    <div className="text-[10px] text-slate-400 font-mono-tabular mt-0.5">
                      {onSelectSettlement && fig.settlementId != null ? (
                        <button
                          type="button"
                          onClick={() => onSelectSettlement(fig.settlementId)}
                          className="bg-transparent border-0 p-0 text-slate-300 hover:text-sky-300 hover:underline cursor-pointer"
                        >
                          {fig.settlementName}
                        </button>
                      ) : (
                        fig.settlementName
                      )}{' '}
                      · Y{fig.earnedYear} · {fig.alive ? 'Living' : 'Immortalized'}
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    {onSelectAgent && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectAgent(fig.id);
                          onClose();
                        }}
                        className="py-1 px-2 bg-sky-400/15 border border-sky-400/35 rounded text-sky-300 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Inspect
                      </button>
                    )}
                    {onPanTo && typeof fig.x === 'number' && typeof fig.y === 'number' && (
                      <button
                        type="button"
                        onClick={() => jumpTo(fig.x, fig.y)}
                        className="py-1 px-2 bg-amber-500/15 border border-amber-500/35 rounded text-amber-300 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Locate
                      </button>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="text-xs text-slate-500">
                No Great Figures acclaimed in this category yet. Great deeds in war, architecture, scholarship, faith, or rule earn recognition.
              </div>
            )}
          </div>
        </section>

        {/* Named Wars Quick Ledger */}
        {warArchive.length > 0 && (
          <section className="flex flex-col gap-2 border-t border-white/10 pt-4">
            <h3 className="m-0 text-sm font-bold text-slate-50">
              📜 Named Wars Archive ({warArchive.length})
            </h3>
            <div className="flex flex-col gap-1.5">
              {warArchive.slice(0, 12).map((w: any, idx: number) => {
                const dead = (w.casualties?.[w.attackerId] || 0) + (w.casualties?.[w.defenderId] || 0);
                return (
                  <div
                    key={`nw_${w.id ?? idx}`}
                    className="py-2 px-2.5 rounded-lg bg-slate-800/50 border border-white/6 text-xs flex justify-between items-center gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-100 truncate">
                        {w.active ? '🔥 ' : '🕊️ '}
                        {w.title || `${w.attackerName}–${w.defenderName} War`}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono-tabular">
                        Y{w.startYear ?? Math.floor((w.startTick || 0) / 400) + 1}–
                        {w.active ? 'Ongoing' : `Y${w.endYear ?? Math.floor((w.endTick || 0) / 400) + 1}`}{' '}
                        · {dead} Dead · {w.terms || (w.active ? 'Active Conflict' : 'Peace Accord')}
                      </div>
                    </div>
                    {onOpenWar && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenWar({
                            warId: w.id,
                            warPair:
                              w.attackerId != null && w.defenderId != null
                                ? [w.attackerId, w.defenderId]
                                : null,
                          })
                        }
                        className="py-1 px-2 bg-rose-500/12 border border-rose-500/30 rounded text-rose-300 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        War Room
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
