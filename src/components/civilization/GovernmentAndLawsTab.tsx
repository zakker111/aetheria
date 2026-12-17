import React, { useState } from 'react';
import { CRISIS_LIST } from '../../systems/crisisSystem.js';

interface GovernmentAndLawsTabProps {
  simulation: any;
  settlements: any[];
  focusSettlementId?: number | null;
  onSetGovernment?: (settlementId: number, governmentId: string) => void;
  onSetLaw?: (settlementId: number, slotKey: string, lawId: string) => void;
  onEnactCountermeasure?: (instanceId: number, settlementId?: number) => void;
  onPanTo?: (x: number, y: number) => void;
  onClose: () => void;
  onRefresh: () => void;
}

export const GovernmentAndLawsTab: React.FC<GovernmentAndLawsTabProps> = ({
  simulation,
  settlements: rawSettlements,
  focusSettlementId = null,
  onSetGovernment,
  onSetLaw,
  onEnactCountermeasure,
  onPanTo,
  onClose,
  onRefresh,
}) => {
  const settlements = Array.isArray(rawSettlements) ? rawSettlements : [];
  const [selectedSettlementId, setSelectedSettlementId] = useState<number | null>(
    focusSettlementId ?? settlements[0]?.id ?? null
  );
  const [lastFocusId, setLastFocusId] = useState<number | null>(focusSettlementId);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (lastFocusId !== focusSettlementId) {
    setLastFocusId(focusSettlementId);
    if (focusSettlementId != null) {
      setSelectedSettlementId(focusSettlementId);
      setStatusMessage(null);
    }
  }

  const activeSettlement =
    settlements.find((s) => s.id === selectedSettlementId) || settlements[0] || null;
  const govSys = simulation?.governanceSystem;
  const crisisSys = simulation?.crisisSystem;
  const polSys = simulation?.politicsSystem;
  const govState = activeSettlement && govSys ? govSys.getSettlementGovernance(activeSettlement.id) : null;
  const polState = activeSettlement && polSys ? polSys.getSettlementPolitics(activeSettlement.id) : null;
  const activeCrises: any[] = crisisSys ? crisisSys.getActiveCrises() : [];
  const crisisHistory: any[] = Array.isArray(crisisSys?.crisisHistory) ? crisisSys.crisisHistory : [];
  const tickNow = simulation?.clock?.tick ?? 0;

  const handleSelectGovernment = (govId: string) => {
    if (!activeSettlement) return;
    if (onSetGovernment) {
      onSetGovernment(activeSettlement.id, govId);
    } else {
      const res = simulation?.setSettlementGovernment?.(activeSettlement.id, govId);
      if (res && !res.ok && res.reason) setStatusMessage(res.reason);
      else setStatusMessage(null);
    }
    onRefresh();
  };

  const handleSelectLaw = (slotKey: string, lawId: string) => {
    if (!activeSettlement) return;
    if (onSetLaw) {
      onSetLaw(activeSettlement.id, slotKey, lawId);
    } else {
      const res = simulation?.setSettlementLaw?.(activeSettlement.id, slotKey, lawId);
      if (res && !res.ok && res.reason) setStatusMessage(res.reason);
      else setStatusMessage(null);
    }
    onRefresh();
  };

  const handleCountermeasure = (crisis: any) => {
    const sid = crisis.targetSettlementId ?? activeSettlement?.id ?? undefined;
    if (onEnactCountermeasure) {
      onEnactCountermeasure(crisis.instanceId, sid);
    } else {
      const res = simulation?.enactCrisisCountermeasure?.(crisis.instanceId, sid);
      if (res && !res.ok && res.reason) {
        setStatusMessage(res.reason);
      } else if (res?.ok) {
        setStatusMessage(`Mobilized ${res.payerName} to counter ${crisis.name}.`);
      }
    }
    onRefresh();
  };

  const handleHoldElection = () => {
    if (!activeSettlement) return;
    const res = simulation?.holdSettlementElection?.(activeSettlement.id);
    if (res?.ok && res.summary) {
      setStatusMessage(
        `Ballot certified: ${res.summary.winnerName} (${res.summary.winnerParty}) won ${res.summary.voteShare}% of votes.`
      );
    } else if (res?.reason) {
      setStatusMessage(res.reason);
    }
    onRefresh();
  };

  const handleSparkRevolution = async (targetKind: 'democracy' | 'republic' | 'monarchy') => {
    if (!activeSettlement) return;
    const reasonMap: Record<string, string> = {
      democracy: 'Civic Assembly Uprising',
      republic: 'Senatorial Charter Movement',
      monarchy: 'Monarchist Restoration Movement',
    };
    const res = await Promise.resolve(
      simulation?.sparkSettlementRevolution?.(
        activeSettlement.id,
        targetKind,
        null,
        reasonMap[targetKind] || 'Civic Revolution'
      )
    );
    if (res?.ok) {
      setStatusMessage(`${activeSettlement.name} proclaimed a ${targetKind} transition.`);
    } else if (res?.reason) {
      setStatusMessage(res.reason);
    }
    onRefresh();
  };

  const handleStageCoup = async () => {
    if (!activeSettlement) return;
    const res = await Promise.resolve(
      simulation?.stageSettlementCoup?.(activeSettlement.id, null, 'Military Directorate Coup')
    );
    if (res?.ok) {
      setStatusMessage(`${activeSettlement.name} placed under emergency dictatorial command.`);
    } else if (res?.reason) {
      setStatusMessage(res.reason);
    }
    onRefresh();
  };

  const handleConveneCouncil = async () => {
    if (!activeSettlement) return;
    const res = await Promise.resolve(
      simulation?.conveneSettlementCouncil?.(activeSettlement.id, 'Special Council Session')
    );
    const session = res?.session ?? (res?.councilName ? res : null);
    if ((res?.ok ?? Boolean(session)) && session) {
      setStatusMessage(
        `${session.icon || '⚖️'} ${session.councilName}: ${session.decreeTitle} ${session.passed ? 'Passed' : 'Rejected'} (${session.ayes}-${session.nays}). ${session.summary}`
      );
    } else {
      setStatusMessage(res?.reason || 'Unable to convene a ruling council right now.');
    }
    onRefresh();
  };

  return (
    <div className="flex flex-col lg:flex-row w-full h-full overflow-y-auto lg:overflow-hidden">
      {/* Left: Historical Governments & 3-Slot Social Laws */}
      <div className="flex-1 p-4 md:p-6 lg:overflow-y-auto flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="m-0 text-base font-bold text-slate-50 font-display">
              State Governance &amp; Social Laws
            </h2>
            <div className="text-xs text-slate-400 mt-0.5">
              Choose an unlocked government charter and enact policies across three civic pillars.
            </div>
          </div>

          {settlements.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {settlements.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedSettlementId(s.id);
                    setStatusMessage(null);
                  }}
                  className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    activeSettlement?.id === s.id
                      ? 'bg-sky-400/18 border-sky-400 text-sky-200'
                      : 'bg-slate-800/70 border-white/10 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {s.tierIcon || '🏡'} {s.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {statusMessage && (
          <div className="px-3.5 py-2.5 rounded-lg bg-amber-500/12 border border-amber-400/35 text-amber-200 text-xs">
            {statusMessage}
          </div>
        )}

        {govState && activeSettlement ? (
          <>
            {/* Active Modifiers Summary */}
            <div className="p-4 rounded-xl bg-slate-800/60 border border-white/10 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="text-sm font-bold text-slate-50">
                    {govState.governmentIcon} {govState.governmentName}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">{govState.governmentDescription}</div>
                </div>
                <div className="text-xs font-mono-tabular text-slate-300">
                  Epoch {govState.epochId} · Unrest {govState.unrest}%
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-white/8 text-xs font-mono-tabular">
                <div>
                  <span className="text-slate-400">Knowledge</span>
                  <div className="text-sky-300 font-semibold">×{govState.modifiers.knowledgeMult}</div>
                </div>
                <div>
                  <span className="text-slate-400">Craft Speed</span>
                  <div className="text-amber-300 font-semibold">×{govState.modifiers.craftMult}</div>
                </div>
                <div>
                  <span className="text-slate-400">Combat Power</span>
                  <div className="text-rose-300 font-semibold">
                    ×{govState.modifiers.combatDamageMult} (+{govState.modifiers.squadBonus} squad)
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Food &amp; Air Defense</span>
                  <div className="text-emerald-300 font-semibold">
                    ×{govState.modifiers.foodMult} · {Math.round(govState.modifiers.airDefenseBonus * 100)}%
                  </div>
                </div>
              </div>

              {polState && (
                <div className="pt-3 border-t border-white/8 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-slate-200 font-semibold">
                      {polState.regimeLabel} · {polState.sovereignTitle} {polState.sovereignName}
                      <span className="text-slate-400 font-normal"> · {polState.rulingParty}</span>
                    </div>
                    {polState.sovereignAmbition && (
                      <div className="text-[11px] text-amber-300 font-mono-tabular">
                        {polState.sovereignAmbition.icon} {polState.sovereignAmbition.label} ({polState.sovereignAmbition.progress}%)
                      </div>
                    )}
                  </div>

                  {(polState.regimeKind === 'republic' || polState.regimeKind === 'democracy') && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 font-mono-tabular">
                      <div>
                        Term #{polState.termCount || 1} · Next Election in{' '}
                        <span className="text-sky-300 font-semibold">{polState.ticksUntilElection}t</span>
                        {polState.lastElection
                          ? ` · Last Vote: ${polState.lastElection.winnerName} (${polState.lastElection.voteShare}%)`
                          : ''}
                      </div>
                      <button
                        type="button"
                        onClick={handleHoldElection}
                        className="min-h-[34px] px-3 py-1.5 rounded-md bg-sky-400/18 border border-sky-400/45 hover:bg-sky-400/28 text-sky-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                      >
                        🗳️ Hold Snap Election
                      </button>
                    </div>
                  )}

                  {polState.regimeKind === 'dictatorship' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 font-mono-tabular">
                      <div>
                        Regime Grip <span className="text-amber-300 font-semibold">{polState.regimeGrip}%</span>
                        {' · '}Underground Opposition{' '}
                        <span className="text-rose-300 font-semibold">{polState.undergroundOpposition}%</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSparkRevolution('democracy')}
                          className="min-h-[34px] px-3 py-1.5 rounded-md bg-emerald-500/18 border border-emerald-400/45 hover:bg-emerald-500/28 text-emerald-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                        >
                          🔥 Spark Civic Revolution
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSparkRevolution('monarchy')}
                          className="min-h-[34px] px-3 py-1.5 rounded-md bg-amber-500/18 border border-amber-400/45 hover:bg-amber-500/28 text-amber-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                        >
                          👑 Restore Monarchy
                        </button>
                      </div>
                    </div>
                  )}

                  {polState.regimeKind !== 'dictatorship' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>
                        Court Lords: <span className="text-slate-200 font-mono-tabular">{polState.courtLords?.length || 0}</span>
                        {polState.vassals?.length ? (
                          <span className="font-mono-tabular"> · Vassals: {polState.vassals.length}</span>
                        ) : null}
                        {polState.overlord ? (
                          <span className="font-mono-tabular">
                            {' '}· Vassal to {polState.overlord.overlordName} ({polState.overlord.fealty}% fealty)
                          </span>
                        ) : null}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {polState.regimeKind === 'monarchy' || polState.regimeKind === 'tribal' ? (
                          <button
                            type="button"
                            onClick={() => handleSparkRevolution('democracy')}
                            className="min-h-[32px] px-2.5 py-1 rounded-md bg-sky-400/15 border border-sky-400/40 hover:bg-sky-400/25 text-sky-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                          >
                            🗳️ Civic Charter
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={handleStageCoup}
                          className="min-h-[32px] px-2.5 py-1 rounded-md bg-rose-500/15 border border-rose-400/40 hover:bg-rose-500/25 text-rose-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                        >
                          🦅 Stage Junta Coup
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Ruling Council Chamber & Policy Commissions */}
                  <div className="mt-1 pt-3 border-t border-white/8 flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-100">
                          {polState.councilIcon || govState.councilIcon || '⚖️'} {polState.councilName || govState.councilName || 'Ruling Council'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {polState.councilStyle || govState.councilStyle} · Watchdog: {polState.tribuneTitle || govState.tribuneTitle}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono-tabular text-slate-300">
                          Unity <span className={
                            (polState.councilUnity ?? 65) >= 65
                              ? 'text-emerald-300 font-semibold'
                              : (polState.councilUnity ?? 65) >= 40
                                ? 'text-amber-300 font-semibold'
                                : 'text-rose-300 font-semibold'
                          }>{polState.councilUnity ?? 65}%</span>
                        </span>
                        <button
                          type="button"
                          onClick={handleConveneCouncil}
                          className="min-h-[32px] px-2.5 py-1 rounded-md bg-indigo-500/18 border border-indigo-400/45 hover:bg-indigo-500/28 text-indigo-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                        >
                          ⚖️ Convene Council Session
                        </button>
                      </div>
                    </div>

                    {polState.activeDecree ? (
                      <div className="px-3 py-2 rounded-lg bg-indigo-500/10 border border-indigo-400/30 text-[11px] flex flex-wrap items-center justify-between gap-2">
                        <span className="text-indigo-100 font-semibold">
                          {polState.activeDecree.icon} Active Decree: {polState.activeDecree.title}
                        </span>
                        <span className="text-slate-300 font-mono-tabular">
                          {polState.activeDecree.summary} · {polState.activeDecree.ticksRemaining ?? 0}t left
                        </span>
                      </div>
                    ) : polState.lastCouncilSession ? (
                      <div className="px-3 py-1.5 rounded-lg bg-slate-900/50 border border-white/6 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Last Motion: {polState.lastCouncilSession.icon} {polState.lastCouncilSession.decreeTitle} (
                          {polState.lastCouncilSession.passed ? 'Passed' : 'Rejected'} {polState.lastCouncilSession.ayes}-
                          {polState.lastCouncilSession.nays})
                        </span>
                        <span className="font-mono-tabular text-slate-400">T{polState.lastCouncilSession.tick}</span>
                      </div>
                    ) : null}

                    {Array.isArray(polState.courtLords) && polState.courtLords.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {polState.courtLords.map((lord: any) => (
                          <div
                            key={`gov_cl_${lord.agentId}_${lord.officeKey}`}
                            className="px-2.5 py-2 rounded-lg bg-slate-900/65 border border-white/8 flex items-start justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-100 truncate">
                                {lord.officeTitle}: {lord.agentName}
                              </div>
                              <div className="text-[10.5px] text-sky-300 truncate">
                                {lord.policyOffice || 'Realm Commission'}
                                {lord.lawName ? ` · ${lord.lawName}` : ''}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                {lord.ambitionIcon} {lord.ambitionLabel} ({lord.progress}%)
                              </div>
                            </div>
                            <div className="text-right font-mono-tabular shrink-0">
                              <div className={lord.loyalty < 40 ? 'text-rose-300 font-semibold' : 'text-emerald-300 font-semibold'}>
                                {lord.loyalty}%
                              </div>
                              {lord.lastVote && (
                                <div className={`text-[10px] ${lord.lastVote === 'Aye' ? 'text-emerald-400' : 'text-rose-400'}`}>
                                  {lord.lastVote}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Historical Government Charter Selector */}
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">
                Historical Government Charters
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2">
                {(govState.availableGovernments || []).map((g: any) => {
                  const selected = g.id === govState.governmentId;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      disabled={!g.unlocked}
                      onClick={() => handleSelectGovernment(g.id)}
                      className={`text-left min-h-[44px] px-3.5 py-2.5 rounded-lg border transition-colors flex flex-col gap-1 ${
                        selected
                          ? 'bg-sky-400/18 border-sky-400 text-slate-50 cursor-pointer'
                          : g.unlocked
                            ? 'bg-slate-800/60 border-white/10 text-slate-200 hover:border-slate-500 cursor-pointer'
                            : 'bg-slate-900/40 border-white/5 text-slate-500 cursor-not-allowed opacity-65'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-bold">
                        <span className="truncate">
                          {g.icon} {g.name}
                        </span>
                        <span className="font-mono-tabular text-[11px] shrink-0">
                          {g.unlocked ? (selected ? 'Active' : `Ep ${g.minEra}`) : `Locked Ep ${g.minEra}`}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 leading-snug">{g.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Three Law Pillars */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(govState.availableLawSlots || []).map((slot: any) => (
                <div
                  key={slot.key}
                  className="p-3.5 rounded-xl bg-slate-800/55 border border-white/8 flex flex-col gap-2"
                >
                  <div className="text-xs font-bold text-slate-100">
                    {slot.icon} {slot.label}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {(slot.options || []).map((law: any) => {
                      const active = law.id === slot.selectedId;
                      return (
                        <button
                          key={law.id}
                          type="button"
                          disabled={!law.unlocked}
                          onClick={() => handleSelectLaw(slot.key, law.id)}
                          className={`text-left min-h-[40px] px-3 py-2 rounded-lg border text-xs transition-colors ${
                            active
                              ? 'bg-amber-500/16 border-amber-400 text-amber-100 cursor-pointer'
                              : law.unlocked
                                ? 'bg-slate-900/60 border-white/8 text-slate-300 hover:border-slate-500 cursor-pointer'
                                : 'bg-slate-950/40 border-white/5 text-slate-500 cursor-not-allowed opacity-60'
                          }`}
                        >
                          <div className="flex justify-between items-center gap-1 font-semibold">
                            <span className="truncate">{law.name}</span>
                            <span className="font-mono-tabular text-[10px] shrink-0">
                              {law.unlocked ? `Ep ${law.minEra}` : `Ep ${law.minEra} 🔒`}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                            {law.description}
                          </div>
                          {law.officeTitle && (
                            <div className="text-[10px] text-sky-300/90 mt-1 font-mono-tabular">
                              Seat: {law.officeTitle}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="text-xs text-slate-400">No active settlements available to govern.</div>
        )}
      </div>

      {/* Right: World Era Crises & Countermeasures */}
      <div className="w-full lg:w-[410px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/10 bg-slate-900/45 p-4 md:p-5 lg:overflow-y-auto flex flex-col gap-4">
        <div>
          <h3 className="m-0 text-[15px] font-bold text-slate-50 font-display">
            World Era Crises &amp; Countermeasures
          </h3>
          <div className="text-xs text-slate-400 mt-0.5">
            {simulation?.worldConfig?.disastersEnabled === false
              ? 'Disasters & automatic era crises are disabled for this world.'
              : 'Apothecaries, Granaries, Radar Stations, and Data Hubs passively dampen crisis impact.'}
          </div>
        </div>

        {/* Active Crises */}
        {activeCrises.length > 0 ? (
          <div className="flex flex-col gap-3">
            {activeCrises.map((c) => {
              const ticksLeft = Math.max(0, (c.endsAtTick || tickNow) - tickNow);
              const costEntries = Object.entries(c.counterplayCost || {});
              const targetSettlement = c.targetSettlementId != null
                ? settlements.find((s) => s.id === c.targetSettlementId)
                : null;
              return (
                <div
                  key={c.instanceId}
                  className="p-3.5 rounded-xl bg-rose-950/35 border border-rose-400/40 flex flex-col gap-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-rose-200">
                        {c.icon} {c.name}
                      </div>
                      <div className="text-[11px] text-slate-300 font-mono-tabular mt-0.5">
                        Target: {c.targetSettlementName} · {ticksLeft} ticks left · Mitigation{' '}
                        {Math.round((c.mitigation || 0) * 100)}%
                      </div>
                    </div>
                    {onPanTo && targetSettlement?.center && (
                      <button
                        type="button"
                        onClick={() => {
                          onPanTo(targetSettlement.center.x, targetSettlement.center.y);
                          onClose();
                        }}
                        className="min-h-[32px] px-2.5 py-1 bg-slate-800 border border-white/10 rounded text-sky-300 text-xs font-semibold cursor-pointer shrink-0"
                      >
                        Locate
                      </button>
                    )}
                  </div>

                  <div className="text-xs text-slate-200 leading-relaxed">{c.description}</div>

                  {!c.countermeasured ? (
                    <button
                      type="button"
                      onClick={() => handleCountermeasure(c)}
                      className="min-h-[40px] w-full px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold border-0 cursor-pointer transition-colors"
                    >
                      {c.counterplayLabel} ({costEntries.map(([k, v]) => `${v} ${k}`).join(', ')})
                    </button>
                  ) : (
                    <div className="text-xs text-emerald-300 font-semibold">
                      Emergency countermeasure active — crisis abating rapidly.
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-slate-800/55 border border-white/8 text-xs text-slate-300">
            No active world crisis at present. Realms are currently weathering normal seasonal cycles.
          </div>
        )}

        {/* Historical Crisis Archive / Era Catalog */}
        <div className="border-t border-white/8 pt-3 flex flex-col gap-2">
          <div className="text-xs font-bold text-slate-300">
            {crisisHistory.length > 0 ? 'Resolved Era Crises' : 'Historical Era Crisis Registry'}
          </div>
          {crisisHistory.length > 0
            ? crisisHistory.slice(0, 6).map((h, i) => (
                <div
                  key={`${h.crisisId}_${i}`}
                  className="p-2.5 rounded-lg bg-slate-800/45 border border-white/6 text-xs"
                >
                  <div className="flex justify-between font-semibold text-slate-200">
                    <span>
                      {h.icon} {h.name}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      T{h.resolvedAtTick}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {h.targetSettlementName} · {h.countermeasured ? 'Countermeasure Enacted' : 'Weathered'}
                  </div>
                </div>
              ))
            : CRISIS_LIST.slice(0, 5).map((item: any) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-lg bg-slate-800/35 border border-white/6 text-xs"
                >
                  <div className="flex justify-between font-semibold text-slate-200">
                    <span>
                      {item.icon} {item.name}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      Epoch {item.minEra}–{item.maxEra}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{item.description}</div>
                </div>
              ))}
        </div>
      </div>
    </div>
  );
};
