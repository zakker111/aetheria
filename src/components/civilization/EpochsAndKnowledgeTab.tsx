import React from 'react';
import { EPOCH_LIST } from '../../systems/civilizationAgeSystem.js';

interface EpochsAndKnowledgeTabProps {
  simulation: any;
  settlements: any[];
  onToggleScholarFocus?: (settlementId: number, enabled: boolean) => void;
  onPanTo?: (x: number, y: number) => void;
  onClose: () => void;
  onRefresh: () => void;
}

export const EpochsAndKnowledgeTab: React.FC<EpochsAndKnowledgeTabProps> = ({
  simulation,
  settlements: rawSettlements,
  onToggleScholarFocus,
  onPanTo,
  onClose,
  onRefresh,
}) => {
  const settlements = Array.isArray(rawSettlements) ? rawSettlements : [];
  const ageSys = simulation?.civilizationAgeSystem;
  const dominant = ageSys?.getDominantAge?.() || { id: 1, name: 'Stone Age', icon: '🪨', color: '#94a3b8' };
  const highestEpoch = settlements.reduce((max, s) => {
    const sidAge = ageSys?.getSettlementAgeSummary?.(s.id)?.id || 1;
    return Math.max(max, sidAge);
  }, dominant.id || 1);

  return (
    <div className="flex flex-col lg:flex-row w-full h-full overflow-y-auto lg:overflow-hidden">
      {/* Left: 10-Epoch Human History Timeline */}
      <div className="w-full lg:w-[390px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/10 bg-slate-900/50 p-4 md:p-5 lg:overflow-y-auto flex flex-col gap-3">
        <div>
          <h2 className="m-0 text-base font-bold text-slate-50 font-display">
            10 Epochs of Human History
          </h2>
          <div className="text-xs text-slate-400 mt-0.5">
            Civilizations advance when Civic Growth meets Scholar Knowledge.
          </div>
        </div>

        <div className="flex flex-col divide-y divide-white/8 border border-white/8 rounded-xl bg-slate-950/40 overflow-hidden">
          {EPOCH_LIST.map((ep: any) => {
            const unlocked = ep.id <= highestEpoch;
            const isDominant = ep.id === dominant.id;
            const req = ep.requirements || {};
            return (
              <div
                key={ep.id}
                className={`px-3.5 py-2.5 flex flex-col gap-1 transition-colors ${
                  isDominant ? 'bg-sky-400/10' : unlocked ? 'bg-slate-900/35' : 'bg-transparent opacity-70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-base shrink-0">{ep.icon}</span>
                    <span className="font-semibold text-[13px] text-slate-100 truncate">
                      {ep.id}. {ep.name}
                    </span>
                  </div>
                  <span
                    className="text-[11px] font-mono-tabular shrink-0"
                    style={{ color: isDominant ? '#38bdf8' : unlocked ? '#f59e0b' : '#64748b' }}
                  >
                    {isDominant ? 'Active Era' : unlocked ? 'Reached' : `Knowledge ${req.knowledge || 0}`}
                  </span>
                </div>
                <div className="text-[11.5px] text-slate-400 leading-snug">{ep.doctrine}</div>
                <div className="text-[11px] text-slate-500 font-mono-tabular">
                  {ep.eraBand} · {ep.monumentName}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Per-Settlement Knowledge & Dual-Track Epoch Progress */}
      <div className="flex-1 p-4 md:p-6 lg:overflow-y-auto flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="m-0 text-base font-bold text-slate-50 font-display">
              Scholar Knowledge &amp; Epoch Readiness ({settlements.length} Realms)
            </h2>
            <div className="text-xs text-slate-400 mt-0.5">
              Assigning Scholar Focus directs citizens toward research (+35% Knowledge rate).
            </div>
          </div>
        </div>

        <div className="grid grid-cols-[repeat(auto-fill,minmax(310px,1fr))] gap-3.5">
          {settlements.map((s) => {
            const summary = ageSys?.getSettlementAgeSummary?.(s.id);
            const nextReq = summary?.nextRequirements;
            const kCur = summary?.knowledgePoints || 0;
            const kTarget = nextReq?.knowledgeTarget || Math.max(1, kCur);
            const kPct = nextReq?.isMaxEpoch ? 100 : Math.min(100, Math.round((kCur / Math.max(1, kTarget)) * 100));
            const focusOn = Boolean(summary?.scholarFocus);
            const sources = summary?.knowledgeSources || { base: 0, scholars: 0, buildings: 0, multiplier: 1 };

            return (
              <div
                key={`ep_${s.id}`}
                className="p-4 rounded-xl bg-slate-800/65 border border-white/10 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-50 truncate">
                      {s.tierIcon || '🏡'} {s.name}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 font-mono-tabular">
                      <span style={{ color: summary?.color || '#38bdf8' }}>
                        {summary?.icon} Epoch {summary?.id || 1}: {summary?.name || 'Stone Age'}
                      </span>
                      {' · '}
                      <span>Pop {s.population || s.agentIds?.size || 0}</span>
                    </div>
                  </div>
                  {onPanTo && s.center && (
                    <button
                      type="button"
                      onClick={() => {
                        onPanTo(s.center.x, s.center.y);
                        onClose();
                      }}
                      className="min-h-[32px] px-2.5 py-1 bg-slate-700/70 hover:bg-slate-600/80 border border-white/10 rounded-md text-sky-300 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Locate
                    </button>
                  )}
                </div>

                {/* Knowledge Bar */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between items-center text-xs font-mono-tabular">
                    <span className="text-slate-300 font-semibold">
                      Scholar Knowledge ({summary?.scholarCount || 0} scholars)
                    </span>
                    <span className="text-sky-300">
                      {nextReq?.isMaxEpoch ? `${kCur} pts (Max Era)` : `${kCur} / ${kTarget} (+${summary?.knowledgePerDay || 0}/day)`}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-950/80 overflow-hidden border border-white/8">
                    <div
                      className="h-full bg-sky-400 transition-all"
                      style={{ width: `${kPct}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-tabular">
                    Base {sources.base} · Scholars {sources.scholars} · Buildings {sources.buildings} · Bonus ×{sources.multiplier}
                  </div>
                </div>

                {/* Civic Growth Checklist */}
                {nextReq && !nextReq.isMaxEpoch ? (
                  <div className="border-t border-white/8 pt-2.5 flex flex-col gap-1.5 text-xs font-mono-tabular">
                    <div className="flex justify-between text-slate-300">
                      <span>Next: {nextReq.nextAge?.icon} {nextReq.nextAge?.name}</span>
                      <span
                        className={
                          nextReq.civicReady && nextReq.knowledgeReady
                            ? (nextReq.dwellTicksRemaining || 0) > 0
                              ? 'text-sky-300'
                              : 'text-emerald-400'
                            : 'text-amber-400'
                        }
                      >
                        {nextReq.civicReady && nextReq.knowledgeReady && (nextReq.dwellTicksRemaining || 0) > 0
                          ? `Consolidating (${nextReq.dwellTicksRemaining}t)`
                          : nextReq.civicReady
                            ? 'Civic Ready'
                            : 'Growing Civic Base'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-x-2 gap-y-1 text-[11px] text-slate-400">
                      <span className={(nextReq.popCurrent || 0) >= (nextReq.popTarget || 0) ? 'text-emerald-300' : ''}>
                        Pop {nextReq.popCurrent}/{nextReq.popTarget}
                      </span>
                      <span className={(nextReq.foodCurrent || 0) >= (nextReq.foodTarget || 0) ? 'text-emerald-300' : ''}>
                        Food {nextReq.foodCurrent}/{nextReq.foodTarget}
                      </span>
                      <span className={(nextReq.woodCurrent || 0) >= (nextReq.woodTarget || 0) ? 'text-emerald-300' : ''}>
                        Wood {nextReq.woodCurrent}/{nextReq.woodTarget}
                      </span>
                      <span className={(nextReq.oreCurrent || 0) >= (nextReq.oreTarget || 0) ? 'text-emerald-300' : ''}>
                        Ore {nextReq.oreCurrent}/{nextReq.oreTarget}
                      </span>
                      <span className={(nextReq.buildingsCurrent || 0) >= (nextReq.buildingsTarget || 0) ? 'text-emerald-300' : ''}>
                        Built {nextReq.buildingsCurrent}/{nextReq.buildingsTarget}
                      </span>
                      <span className={(nextReq.workshopsCurrent || 0) >= (nextReq.workshopsTarget || 0) ? 'text-emerald-300' : ''}>
                        Work {nextReq.workshopsCurrent}/{nextReq.workshopsTarget}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="border-t border-white/8 pt-2.5 text-xs text-emerald-300 font-semibold">
                    Final Orbital &amp; Space Age Reached
                  </div>
                )}

                {/* Scholar Focus Control */}
                <button
                  type="button"
                  onClick={() => {
                    if (onToggleScholarFocus) onToggleScholarFocus(s.id, !focusOn);
                    else simulation?.setScholarFocus?.(s.id, !focusOn);
                    onRefresh();
                  }}
                  className={`min-h-[40px] w-full px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    focusOn
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200 hover:bg-sky-500/30'
                      : 'bg-slate-900/70 border-slate-600 text-slate-200 hover:border-sky-400/60'
                  }`}
                >
                  {focusOn ? 'Scholar Focus Active (+35% Knowledge)' : 'Enable Scholar Focus (+35% Knowledge)'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
