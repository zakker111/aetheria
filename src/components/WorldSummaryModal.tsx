import React from 'react';
import type { CivilizationModalTab } from '../types';
import { EPOCH_LIST, WONDER_CATALOG } from '../systems/civilizationAgeSystem.js';

interface WorldSummaryModalProps {
  isOpen: boolean;
  simulation: any;
  onClose: () => void;
  onOpenChancellery?: (tab: CivilizationModalTab) => void;
  onSelectSettlement?: (settlementId: number) => void;
  onSelectAgent?: (agentId: number) => void;
  onExportChronicle?: () => void;
  onReturnToMenu?: () => void;
}

export const WorldSummaryModal: React.FC<WorldSummaryModalProps> = ({
  isOpen,
  simulation,
  onClose,
  onOpenChancellery,
  onSelectSettlement,
  onSelectAgent,
  onExportChronicle,
  onReturnToMenu,
}) => {
  const [, setModalRev] = React.useState(0);

  React.useEffect(() => {
    if (!isOpen || !simulation) return;
    simulation.refreshModalState?.();
    const unsub = simulation.onModalSync?.(() => setModalRev((n: number) => n + 1));
    const timer = simulation.isWorkerProxy
      ? window.setInterval(() => {
          simulation.refreshModalState?.();
        }, 950)
      : null;
    return () => {
      if (typeof unsub === 'function') unsub();
      if (timer != null) window.clearInterval(timer);
    };
  }, [isOpen, simulation]);

  if (!isOpen || !simulation) return null;

  const tickNow = simulation.clock?.tick ?? 0;
  const currentYear = Math.floor(tickNow / 400) + 1;
  const ageSys = simulation.civilizationAgeSystem;
  const settlementsMap: Map<number, any> = simulation.settlementSystem?.settlements || new Map();
  const settlements = Array.from(settlementsMap.values()).filter(Boolean);
  const livingSettlements = settlements.filter((s) => !s.ruined);
  const fallenSettlements = Array.isArray(simulation.fallenSettlements) ? simulation.fallenSettlements : [];

  const livingAgents = Array.isArray(simulation.agents)
    ? simulation.agents.filter((a: any) => a && a.alive)
    : [];
  const livingAgentsCount = (() => {
    const af = simulation.agentsFrame;
    if (af) {
      let c = 0;
      for (let i = 0; i < af.count; i++) {
        if ((af.flags0[i] & 1) !== 0) c++;
      }
      return c;
    }
    return livingAgents.length;
  })();
  const totalBirths = simulation.totalBirths || 0;
  const totalDeaths = simulation.mortalityStats?.totalDeaths || 0;

  let highestEpochId = 1;
  for (const s of settlements) {
    const eraId = ageSys?.getSettlementAge?.(s.id)?.ageId || 1;
    if (eraId > highestEpochId) highestEpochId = eraId;
  }
  const highestEpoch = EPOCH_LIST.find((ep: any) => ep.id === highestEpochId) || EPOCH_LIST[0];

  // Reconstruct epoch milestones from settlement histories & chronicle entries
  const epochMilestones = new Map<number, { eraId: number; eraName: string; icon: string; year: number; settlementName: string }>();
  epochMilestones.set(1, {
    eraId: 1,
    eraName: 'Stone Age',
    icon: '🪨',
    year: 1,
    settlementName: livingSettlements[0]?.name || settlements[0]?.name || 'First Hearth',
  });

  for (const s of settlements) {
    const hist = Array.isArray(s.history) ? s.history : [];
    for (const h of hist) {
      if (h?.category === 'epoch' && h.eraId) {
        const yr = h.tick != null ? Math.floor(h.tick / 400) + 1 : currentYear;
        const existing = epochMilestones.get(h.eraId);
        if (!existing || yr < existing.year) {
          const epMeta = EPOCH_LIST.find((ep: any) => ep.id === h.eraId);
          epochMilestones.set(h.eraId, {
            eraId: h.eraId,
            eraName: epMeta?.name || h.eraName || `Epoch ${h.eraId}`,
            icon: epMeta?.icon || h.icon || '📜',
            year: yr,
            settlementName: s.name,
          });
        }
      }
    }
    const curAge = ageSys?.getSettlementAge?.(s.id);
    if (curAge && curAge.ageId && !epochMilestones.has(curAge.ageId)) {
      const epMeta = EPOCH_LIST.find((ep: any) => ep.id === curAge.ageId);
      const yr = curAge.advancedAtTick != null ? Math.floor(curAge.advancedAtTick / 400) + 1 : currentYear;
      epochMilestones.set(curAge.ageId, {
        eraId: curAge.ageId,
        eraName: epMeta?.name || curAge.ageName,
        icon: epMeta?.icon || curAge.icon || '📜',
        year: yr,
        settlementName: s.name,
      });
    }
  }
  const sortedMilestones = Array.from(epochMilestones.values()).sort((a, b) => a.eraId - b.eraId);

  // Completed & active wonders across all settlements
  const completedWondersList: Array<{ key: string; name: string; icon: string; buffLabel: string; settlementId: number; settlementName: string }> = [];
  const activeWondersList: Array<{ key: string; name: string; icon: string; stage: number; maxStage: number; progress: number; settlementName: string }> = [];
  let totalWarheads = 0;
  let totalStrikes = 0;
  let armedPowers = 0;
  let totalSilos = 0;

  for (const s of settlements) {
    const doneKeys: string[] = ageSys?.getCompletedWonders?.(s.id) || [];
    for (const k of doneKeys) {
      const def = (WONDER_CATALOG as any)[k];
      if (def) {
        completedWondersList.push({
          key: `${s.id}_${k}`,
          name: def.name,
          icon: def.icon,
          buffLabel: def.buffLabel,
          settlementId: s.id,
          settlementName: s.name,
        });
      }
    }
    const activeW = ageSys?.getWonderState?.(s.id);
    if (activeW && activeW.complete) {
      const already = completedWondersList.some((w) => w.key === `${s.id}_${activeW.key}`);
      if (!already) {
        completedWondersList.push({
          key: `${s.id}_${activeW.key}`,
          name: activeW.name,
          icon: activeW.icon,
          buffLabel: activeW.buffLabel,
          settlementId: s.id,
          settlementName: s.name,
        });
      }
    } else if (activeW && !s.ruined) {
      activeWondersList.push({
        key: `${s.id}_${activeW.key}`,
        name: activeW.name,
        icon: activeW.icon,
        stage: activeW.stage || 1,
        maxStage: activeW.maxStage || 3,
        progress: Math.round(activeW.progress || 0),
        settlementName: s.name,
      });
    }

    const prog = ageSys?.getNuclearProgram?.(s.id);
    const infra = ageSys?.getNuclearInfrastructureStatus?.(s.id);
    if (prog && !s.ruined) {
      totalWarheads += prog.warheads || 0;
      totalStrikes += prog.totalStrikes || 0;
      if ((prog.warheads || 0) > 0) armedPowers++;
      totalSilos += infra?.siloCount || 0;
    } else if (prog) {
      totalStrikes += prog.totalStrikes || 0;
    }
  }

  const activeWars = simulation.diplomacySystem?.activeWars || [];
  const concludedWars = simulation.diplomacySystem?.warHistory || [];
  const totalConflicts = activeWars.length + concludedWars.length;
  const globalNukes = (simulation.diplomacySystem?.nuclearStats?.totalStrikes ?? totalStrikes) || 0;

  // Top Realms ranked by Epoch, Population, Renown
  const rankedRealms = [...livingSettlements]
    .map((s) => {
      const sum = ageSys?.getSettlementAgeSummary?.(s.id);
      const pop = s.population ?? s.agentIds?.size ?? 0;
      const nukes = ageSys?.getNuclearProgram?.(s.id)?.warheads || 0;
      const pol = simulation.politicsSystem?.getSettlementPolitics?.(s.id) || null;
      return {
        id: s.id,
        name: s.name,
        tierIcon: s.tierIcon || '🏰',
        eraId: sum?.id || 1,
        eraName: sum?.name || 'Stone Age',
        eraIcon: sum?.icon || '🪨',
        eraColor: sum?.color || '#fbbf24',
        pop,
        renown: s.culture?.culturalRenown || 10,
        nukes,
        regimeLabel: pol?.regimeLabel || null,
        sovereignLabel: pol?.sovereignName ? `${pol.sovereignTitle || 'Leader'} ${pol.sovereignName}` : null,
        overlordName: pol?.overlord?.overlordName || null,
        vassalCount: pol?.vassals?.length || 0,
      };
    })
    .sort((a, b) => (b.eraId - a.eraId) || (b.pop - a.pop) || (b.renown - a.renown));

  // Notable legends (living + fallen heroes)
  const fallenHeroes = Array.isArray(simulation.fallenHeroes) ? simulation.fallenHeroes : [];
  const workerHeroes = typeof simulation.getLivingHeroesSummary === 'function' ? simulation.getLivingHeroesSummary() : null;
  const livingHeroes = (Array.isArray(workerHeroes) && workerHeroes.length > 0
    ? [...workerHeroes]
    : livingAgents.filter((a: any) => a.isMonarch || (a.kills || 0) >= 2 || (a.buildingsBuilt || 0) >= 3 || Boolean(a.legendaryWeapon))
  )
    .sort((a: any, b: any) => ((b.kills || 0) + (b.buildingsBuilt || 0) * 2) - ((a.kills || 0) + (a.buildingsBuilt || 0) * 2))
    .slice(0, 4);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="world-summary-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[110] bg-slate-950/92 backdrop-blur-xl flex items-center justify-center p-3 md:p-6 text-slate-50"
    >
      <div className="w-full max-w-5xl max-h-full bg-slate-900 border border-white/12 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 md:px-7 md:py-5 border-b border-white/10 flex flex-wrap items-center justify-between gap-4 bg-slate-900/80">
          <div className="min-w-0">
            <div className="text-xs text-amber-400 font-mono-tabular">
              Epoch {highestEpochId}/10 · {highestEpoch.name} · Year {currentYear}
            </div>
            <h1
              id="world-summary-title"
              className="m-0 text-xl md:text-2xl font-bold text-slate-50 font-display tracking-tight text-balance mt-0.5"
            >
              {highestEpochId >= 10
                ? 'Orbital Dawn & World Legacy'
                : 'Chronicle of the World'}
            </h1>
            <div className="text-xs text-slate-400 mt-1 font-mono-tabular flex flex-wrap gap-x-2 gap-y-0.5">
              <span>Seed {simulation.seed}</span>
              <span aria-hidden="true">·</span>
              <span>{tickNow.toLocaleString()} ticks elapsed</span>
              <span aria-hidden="true">·</span>
              <span>{livingSettlements.length} living realms</span>
              {fallenSettlements.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{fallenSettlements.length} fallen ruins</span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close world summary"
            className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/12 text-slate-300 hover:text-white flex items-center justify-center text-base cursor-pointer shrink-0 transition-colors duration-150"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 md:p-7 flex flex-col gap-6">
          {/* KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-tabular">
            <div className="p-3.5 rounded-xl bg-slate-800/55 border border-white/8">
              <div className="text-[11px] text-slate-400">Living Population</div>
              <div className="text-xl font-bold text-slate-50 mt-0.5">{livingAgentsCount}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {totalBirths} births · {totalDeaths} deaths
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-800/55 border border-white/8">
              <div className="text-[11px] text-slate-400">Great Wonders Built</div>
              <div className="text-xl font-bold text-amber-400 mt-0.5">{completedWondersList.length}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {activeWondersList.length} under construction
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-800/55 border border-white/8">
              <div className="text-[11px] text-slate-400">Conflicts Recorded</div>
              <div className="text-xl font-bold text-rose-400 mt-0.5">{totalConflicts}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {activeWars.length} active · {concludedWars.length} concluded
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-800/55 border border-white/8">
              <div className="text-[11px] text-slate-400">Nuclear Balance</div>
              <div className="text-xl font-bold text-lime-400 mt-0.5">{totalWarheads} Warheads</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {armedPowers} armed · {totalSilos} silos · {globalNukes} strikes
              </div>
            </div>
          </div>

          {/* Two-Column Body */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left: Epoch Timeline & Great Wonders */}
            <div className="flex flex-col gap-5">
              <section className="flex flex-col gap-2.5">
                <h2 className="m-0 text-sm font-bold text-slate-100 font-display">
                  Epoch Milestones Unlocked
                </h2>
                <div className="divide-y divide-white/8 border border-white/10 rounded-xl bg-slate-950/45 overflow-hidden">
                  {sortedMilestones.map((m) => (
                    <div key={m.eraId} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-base shrink-0">{m.icon}</span>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-slate-100 truncate">
                            Epoch {m.eraId}: {m.eraName}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            First pioneered by {m.settlementName}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs text-sky-300 font-mono-tabular shrink-0">
                        Year {m.year}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="flex flex-col gap-2.5">
                <h2 className="m-0 text-sm font-bold text-slate-100 font-display">
                  Great Wonders &amp; Heritage ({completedWondersList.length})
                </h2>
                {completedWondersList.length > 0 ? (
                  <div className="divide-y divide-white/8 border border-white/10 rounded-xl bg-slate-950/45 overflow-hidden">
                    {completedWondersList.slice(0, 8).map((w) => (
                      <div key={w.key} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-amber-300 truncate">
                            {w.icon} {w.name}
                          </div>
                          <div className="text-[11px] text-slate-300 mt-0.5">
                            {w.settlementName} · {w.buffLabel}
                          </div>
                        </div>
                        {onSelectSettlement && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSettlement(w.settlementId);
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-white/10 text-sky-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Locate
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl border border-white/8 bg-slate-950/35 text-xs text-slate-400">
                    {activeWondersList.length > 0
                      ? `${activeWondersList[0].icon} ${activeWondersList[0].name} in ${activeWondersList[0].settlementName} is at Stage ${activeWondersList[0].stage}/${activeWondersList[0].maxStage} (${activeWondersList[0].progress}%).`
                      : 'No Great Wonders have been completed yet.'}
                  </div>
                )}
              </section>
            </div>

            {/* Right: Sovereign Realms & Legends */}
            <div className="flex flex-col gap-5">
              <section className="flex flex-col gap-2.5">
                <h2 className="m-0 text-sm font-bold text-slate-100 font-display">
                  Sovereign Realms ({rankedRealms.length})
                </h2>
                <div className="divide-y divide-white/8 border border-white/10 rounded-xl bg-slate-950/45 overflow-hidden">
                  {rankedRealms.slice(0, 7).map((r) => (
                    <div key={r.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-slate-100 truncate">
                          {r.tierIcon} {r.name}
                          {r.overlordName && (
                            <span className="text-[11px] font-normal text-amber-300"> · Vassal of {r.overlordName}</span>
                          )}
                          {!r.overlordName && r.vassalCount > 0 && (
                            <span className="text-[11px] font-normal text-amber-300"> · {r.vassalCount} Vassal{r.vassalCount > 1 ? 's' : ''}</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5 flex flex-wrap gap-x-1.5">
                          <span style={{ color: r.eraColor }}>
                            {r.eraIcon} Epoch {r.eraId} · {r.eraName}
                          </span>
                          {r.regimeLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-300">{r.regimeLabel}</span>
                            </>
                          )}
                          {r.sovereignLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{r.sovereignLabel}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>Pop {r.pop}</span>
                          {r.nukes > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-lime-300">☢️ {r.nukes} warheads</span>
                            </>
                          )}
                        </div>
                      </div>
                      {onSelectSettlement && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSettlement(r.id);
                            onClose();
                          }}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-white/10 text-sky-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Inspect
                        </button>
                      )}
                    </div>
                  ))}
                  {rankedRealms.length === 0 && (
                    <div className="p-4 text-xs text-slate-400">
                      All ancient realms have fallen into ruins.
                    </div>
                  )}
                </div>
              </section>

              <section className="flex flex-col gap-2.5">
                <h2 className="m-0 text-sm font-bold text-slate-100 font-display">
                  Hall of Legends
                </h2>
                <div className="divide-y divide-white/8 border border-white/10 rounded-xl bg-slate-950/45 overflow-hidden">
                  {livingHeroes.map((a: any) => (
                    <div key={`lh_${a.id}`} className="px-3.5 py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-slate-100 truncate">
                          {a.isMonarch ? '👑 ' : ''}{a.name}{a.surname ? ` ${a.surname}` : ''}{a.epithet ? ` ${a.epithet}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-tabular">
                          {a.jobTitle || a.job} · {a.kills || 0} battles · {a.buildingsBuilt || 0} built
                        </div>
                      </div>
                      {onSelectAgent && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectAgent(a.id);
                            onClose();
                          }}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-white/10 text-sky-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Inspect
                        </button>
                      )}
                    </div>
                  ))}
                  {fallenHeroes.slice(0, 3).map((fh: any, idx: number) => (
                    <div key={`fh_${fh.id || idx}`} className="px-3.5 py-2 flex items-center justify-between gap-3 opacity-85">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-slate-300 truncate">
                          🕯️ {fh.fullName || fh.name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono-tabular truncate">
                          {fh.settlementName || 'Realm Legend'} · Fallen Hero
                        </div>
                      </div>
                    </div>
                  ))}
                  {livingHeroes.length === 0 && fallenHeroes.length === 0 && (
                    <div className="p-4 text-xs text-slate-400">
                      Legends emerge as champions, builders, and monarchs shape the realm.
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 md:px-7 border-t border-white/10 bg-slate-900/90 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {onOpenChancellery && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenChancellery('timeline');
                }}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors duration-150"
              >
                Open Chancellery
              </button>
            )}
            {onExportChronicle && (
              <button
                type="button"
                onClick={onExportChronicle}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-300 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors duration-150"
              >
                Export Chronicle
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {onReturnToMenu && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReturnToMenu();
                }}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors duration-150"
              >
                Return to Menu
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 border-0 text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors duration-150"
            >
              Continue Sandbox
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WorldSummaryModal;
