import React from 'react';
import type { CivilizationFocusTarget } from '../../types';
import { BUILDING_META_MAP, NeedBar } from './InspectorShared';

interface InspectorSettlementViewProps {
  entity: any;
  onSelectAgent?: (agentId: number) => void;
  onSelectSettlement?: (settlementId: number) => void;
  onOpenCivilizationFocus?: (focus: CivilizationFocusTarget) => void;
  onPanTo?: (x: number, y: number) => void;
  onRallyWarband?: (settlementId: number) => void;
  onSpawnCitizens?: (settlementId: number, count: number) => void;
  onAdvanceWonder?: (settlementId: number) => void;
  onFortifySettlement?: (settlementId: number) => void;
  onCommissionBuilding?: (settlementId: number, buildingType: string) => void;
}

export const InspectorSettlementView: React.FC<InspectorSettlementViewProps> = ({
  entity: e,
  onSelectAgent,
  onSelectSettlement,
  onOpenCivilizationFocus,
  onRallyWarband,
  onSpawnCitizens,
  onAdvanceWonder,
  onFortifySettlement,
  onCommissionBuilding,
}) => {
  return (
    <div>
      {e.ruined && (
        <div className="bg-red-900/30 border border-red-400/35 rounded-md px-2 py-1.5 mb-2 text-[11px] text-red-200">
          🏚️ Settlement Collapsed ({e.collapseReason || 'Total destruction'})
        </div>
      )}

      {e.recentDisaster && !e.ruined && (
        <div className="bg-amber-500/12 border border-amber-400/35 rounded-md px-2 py-1.5 mb-2 text-[10px] text-amber-200 font-mono-tabular">
          {e.recentDisaster.kind === 'flood'
            ? '🌊'
            : e.recentDisaster.kind === 'blizzard'
              ? '🌨️'
              : '🌋'}{' '}
          Recovering from {String(e.recentDisaster.kind).replace(/_/g, ' ')} ({e.recentDisaster.ticksAgo}t ago · relief open)
        </div>
      )}

      <div className="flex justify-between items-center mb-2 gap-1.5">
        <span
          className="px-1.5 py-0.5 rounded text-[10px] font-semibold border text-slate-50"
          style={{
            borderColor: e.bannerColor || '#38bdf8',
            background: `${e.bannerColor || '#38bdf8'}22`,
          }}
        >
          {e.culture?.symbol || '⭐'} {e.culture?.ethos || 'Emergent Clan'}
        </span>
        {e.monarchId != null && onSelectAgent ? (
          <button
            type="button"
            onClick={() => onSelectAgent(e.monarchId)}
            title="Inspect ruler"
            className="bg-transparent border-0 p-0 text-amber-400 hover:text-amber-200 underline decoration-amber-400/35 underline-offset-2 font-semibold text-[11px] truncate cursor-pointer"
          >
            👑 {e.leadershipTitle || 'Leader'}: {e.monarchName || e.leadership || 'Council'}
          </button>
        ) : (
          <span className="text-amber-400 font-semibold text-[11px] truncate">
            👑 {e.leadershipTitle || 'Leader'}: {e.leadership || 'Council'}
          </span>
        )}
      </div>

      {(e.dynastyName || e.heirName) && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2 text-[10px] text-slate-300 font-mono-tabular">
          {e.dynastyName && onOpenCivilizationFocus ? (
            <button
              type="button"
              onClick={() => onOpenCivilizationFocus({ tab: 'dynasties', dynastyId: e.dynastyId ?? null })}
              className="bg-transparent border-0 p-0 text-amber-300 hover:text-amber-200 underline decoration-amber-400/30 underline-offset-2 cursor-pointer text-[10px]"
            >
              🏰 {e.dynastyName}
            </button>
          ) : (
            <span>{e.dynastyName ? `🏰 ${e.dynastyName}` : ''}</span>
          )}
          {e.heirName && e.heirId != null && onSelectAgent && (
            <button
              type="button"
              onClick={() => onSelectAgent(e.heirId)}
              className="bg-transparent border-0 p-0 text-sky-300 hover:text-sky-200 underline decoration-sky-400/30 underline-offset-2 cursor-pointer text-[10px]"
            >
              Heir: {e.heirName}
            </button>
          )}
        </div>
      )}

      {e.politics && !e.ruined && (
        <div className="bg-white/3 border border-white/10 rounded-md p-2 mb-2.5 text-[10px]">
          <div className="flex items-center justify-between gap-1.5 font-semibold text-slate-200">
            <span>
              🏛️ {e.politics.regimeLabel} · {e.politics.rulingParty}
            </span>
            {onOpenCivilizationFocus && (
              <button
                type="button"
                onClick={() => onOpenCivilizationFocus({ tab: 'governance', settlementId: e.id })}
                className="bg-transparent border-0 p-0 text-[10px] text-sky-300 hover:text-sky-200 underline cursor-pointer font-normal"
              >
                Regime →
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-1.5 text-slate-300 font-mono-tabular mt-0.5">
            <span className="truncate">
              {e.politics.councilIcon || '⚖️'} {e.politics.councilName || 'Ruling Council'}
            </span>
            <span className="shrink-0">
              Unity {e.politics.councilUnity ?? 65}%
            </span>
          </div>

          {e.politics.activeDecree && (
            <div className="text-indigo-200 font-mono-tabular mt-0.5 truncate">
              {e.politics.activeDecree.icon} Decree: {e.politics.activeDecree.title} ({e.politics.activeDecree.ticksRemaining ?? 0}t)
            </div>
          )}

          {e.politics.sovereignAmbition && (
            <div className="text-amber-300 font-mono-tabular mt-1">
              {e.politics.sovereignAmbition.icon} Ruler Ambition: {e.politics.sovereignAmbition.label} ({e.politics.sovereignAmbition.progress}%)
            </div>
          )}

          {(e.politics.regimeKind === 'republic' || e.politics.regimeKind === 'democracy') && (
            <div className="text-slate-300 font-mono-tabular mt-0.5">
              🗳️ Term #{e.politics.termCount || 1} · Next ballot in {e.politics.ticksUntilElection}t
              {e.politics.lastElection
                ? ` · Last: ${e.politics.lastElection.winnerName} (${e.politics.lastElection.voteShare}%)`
                : ''}
            </div>
          )}

          {e.politics.regimeKind === 'dictatorship' && (
            <div className="text-slate-300 font-mono-tabular mt-0.5">
              🦅 Grip {e.politics.regimeGrip}% · Opposition {e.politics.undergroundOpposition}%
            </div>
          )}

          {Array.isArray(e.politics.courtLords) && e.politics.courtLords.length > 0 && (
            <div className="mt-1.5 pt-1.5 border-t border-white/8 flex flex-col gap-0.5">
              <div className="text-slate-400 font-semibold">
                {e.politics.councilName || 'Court Lords & Council'}
              </div>
              {e.politics.courtLords.slice(0, 4).map((lord: any) => (
                <div key={`insp_cl_${lord.agentId}_${lord.officeKey}`} className="flex items-center justify-between gap-1.5">
                  <span className="text-slate-300 truncate">
                    {lord.officeTitle}{' '}
                    {onSelectAgent ? (
                      <button
                        type="button"
                        onClick={() => onSelectAgent(lord.agentId)}
                        className="bg-transparent border-0 p-0 text-sky-300 hover:underline cursor-pointer font-semibold text-[10px]"
                      >
                        {lord.agentName}
                      </button>
                    ) : (
                      lord.agentName
                    )}
                    {lord.policyOffice ? (
                      <span className="text-sky-300/85"> · {lord.policyOffice}</span>
                    ) : null}
                    <span className="text-slate-400"> · {lord.ambitionIcon} {lord.ambitionLabel}</span>
                  </span>
                  <span className="font-mono-tabular text-slate-300 shrink-0">
                    {lord.loyalty}%{lord.lastVote ? ` · ${lord.lastVote}` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          {e.politics.overlord && (
            <div className="mt-1.5 pt-1.5 border-t border-white/8 text-amber-200 font-mono-tabular">
              {e.politics.overlord.vassalTitle} under{' '}
              {onSelectSettlement ? (
                <button
                  type="button"
                  onClick={() => onSelectSettlement(e.politics.overlord.overlordId)}
                  className="bg-transparent border-0 p-0 text-amber-100 underline cursor-pointer font-semibold text-[10px]"
                >
                  {e.politics.overlord.overlordName}
                </button>
              ) : (
                e.politics.overlord.overlordName
              )}
              {' · '}Fealty {e.politics.overlord.fealty}%
            </div>
          )}

          {Array.isArray(e.politics.vassals) && e.politics.vassals.length > 0 && (
            <div className="mt-1.5 pt-1.5 border-t border-white/8 flex flex-col gap-0.5">
              <div className="text-slate-400 font-semibold">Sworn Vassal Towns ({e.politics.vassals.length})</div>
              {e.politics.vassals.map((v: any) => (
                <div key={`insp_vt_${v.settlementId}`} className="flex items-center justify-between gap-1.5 font-mono-tabular">
                  <span className="truncate text-slate-200">
                    {onSelectSettlement ? (
                      <button
                        type="button"
                        onClick={() => onSelectSettlement(v.settlementId)}
                        className="bg-transparent border-0 p-0 text-amber-300 hover:underline cursor-pointer font-semibold text-[10px]"
                      >
                        {v.settlementName}
                      </button>
                    ) : (
                      v.settlementName
                    )}
                    {v.vassalLordName ? ` · ${v.vassalTitle} ${v.vassalLordName}` : ''}
                  </span>
                  <span className={v.fealty < 35 ? 'text-rose-300 shrink-0' : 'text-emerald-300 shrink-0'}>
                    {v.fealty}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="bg-white/3 border border-white/8 rounded-md p-2 mb-2.5">
        <div className="flex items-center justify-between text-[11px] font-semibold text-sky-400 mb-1">
          <span>COMMUNAL STOCKPILE &amp; FLOW</span>
          {onOpenCivilizationFocus && (
            <button
              type="button"
              onClick={() => onOpenCivilizationFocus({ tab: 'statistics', settlementId: e.id })}
              className="bg-transparent border-0 p-0 text-[10px] text-violet-300 hover:text-violet-200 underline decoration-violet-400/30 cursor-pointer font-normal"
            >
              Charts →
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono-tabular">
          <div>
            🌾 Food: <b className="text-emerald-500">{e.stockpile?.food || 0}</b>
            {e.economySummary && (
              <span
                className={`ml-1 text-[9.5px] ${
                  e.economySummary.foodNetPerYear >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                ({e.economySummary.foodNetPerYear >= 0 ? '+' : ''}
                {e.economySummary.foodNetPerYear}/y)
              </span>
            )}
          </div>
          <div>
            🌲 Wood: <b className="text-amber-500">{e.stockpile?.wood || 0}</b>
            {e.economySummary && (
              <span
                className={`ml-1 text-[9.5px] ${
                  e.economySummary.woodPerYear >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                ({e.economySummary.woodPerYear >= 0 ? '+' : ''}
                {e.economySummary.woodPerYear}/y)
              </span>
            )}
          </div>
          <div>
            ⛏️ Ore: <b className="text-slate-400">{e.stockpile?.ore || 0}</b>
          </div>
          <div>
            🪨 Stone: <b className="text-slate-300">{e.stockpile?.stone || 0}</b>
          </div>
        </div>
        {e.economySummary && (
          <div className="mt-1.5 pt-1 border-t border-white/6 flex flex-wrap justify-between gap-1 text-[9.5px] text-slate-400 font-mono-tabular">
            <span>
              ⚒️ {e.economySummary.activeWorkshops}/{e.economySummary.workshopsCount} workshops ({e.economySummary.craftedTotal} crafted)
            </span>
            <span>
              ⚖️ +{e.economySummary.exports}E / {e.economySummary.imports}I
            </span>
          </div>
        )}
      </div>

      {e.age && (
        <div
          className="bg-white/3 border rounded-md p-2 mb-2.5"
          style={{ borderColor: `${e.age.color || '#eab308'}44` }}
        >
          <div className="flex justify-between items-center mb-1 gap-2">
            <span className="font-semibold text-[11px]" style={{ color: e.age.color || '#eab308' }}>
              {e.age.icon} {e.age.name}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] text-slate-400 font-mono-tabular">
                Epoch {e.age.id}/10
              </span>
              {onOpenCivilizationFocus && (
                <button
                  type="button"
                  onClick={() => onOpenCivilizationFocus({ tab: 'epochs', settlementId: e.id })}
                  className="bg-transparent border-0 p-0 text-[10px] text-amber-300 hover:text-amber-200 underline decoration-amber-400/35 cursor-pointer font-normal"
                >
                  Epochs →
                </button>
              )}
            </div>
          </div>
          <div className="text-[10px] text-slate-300 mb-1.5">{e.age.description}</div>
          {e.age.nextRequirements && !e.age.nextRequirements.isMaxEpoch && (
            <>
              <div className="text-[10px] text-sky-300 font-mono-tabular mb-1">
                Knowledge: {e.age.knowledgePoints || 0} / {e.age.nextRequirements.knowledgeTarget || 0} (+
                {e.age.knowledgePerDay || 0}/day · {e.age.scholarCount || 0} scholars)
              </div>
              {e.age.nextRequirements.civicReady &&
                e.age.nextRequirements.knowledgeReady &&
                (e.age.nextRequirements.dwellTicksRemaining || 0) > 0 && (
                  <div className="text-[10px] text-amber-300 font-mono-tabular mb-1">
                    ⏳ Epoch consolidation: {e.age.nextRequirements.dwellTicksRemaining}t remaining
                  </div>
                )}
            </>
          )}
          {e.governance && (
            <div className="text-[10px] text-amber-200 font-mono-tabular mb-1">
              {e.governance.governmentIcon} {e.governance.governmentName} · Unrest {e.governance.unrest}%
            </div>
          )}
          {e.age.wonder ? (
            <div className="mt-1 pt-1.5 border-t border-white/8">
              <div className="text-[10px] text-sky-400 flex justify-between font-mono-tabular">
                <span>{e.age.wonder.icon} {e.age.wonder.name}</span>
                <span className="font-semibold">
                  {e.age.wonder.complete
                    ? 'Completed'
                    : `Stage ${e.age.wonder.stage}/${e.age.wonder.maxStage} (${Math.round(e.age.wonder.progress || 0)}%)`}
                </span>
              </div>
              <div className="text-[10px] text-emerald-300 mt-0.5">
                Buff: {e.age.wonder.buffLabel}
              </div>
              {!e.age.wonder.complete && onAdvanceWonder && (
                <button
                  type="button"
                  onClick={() => onAdvanceWonder(e.id)}
                  className="mt-1.5 bg-sky-400/15 border border-sky-400/35 hover:bg-sky-400/25 rounded text-sky-400 text-[10px] font-semibold px-2 py-1 cursor-pointer"
                >
                  Fund Wonder Construction
                </button>
              )}
            </div>
          ) : (
            e.age.monumentName && (
              <div className="text-[10px] text-sky-400 flex justify-between font-mono-tabular">
                <span>Wonder: {e.age.monumentName}</span>
                <span className="font-semibold">
                  {e.age.hasMonument ? 'Complete' : `${e.age.monumentProgress || 0}%`}
                </span>
              </div>
            )
          )}
          {Array.isArray(e.age.heritageMonuments) && e.age.heritageMonuments.length > 0 && (
            <div className="mt-1.5 pt-1.5 border-t border-white/8">
              <div className="text-[10px] font-bold text-yellow-300 mb-1">
                🏛️ Grand Landmarks &amp; Heritage ({e.age.heritageMonuments.filter((m: any) => m.intact).length}/
                {e.age.heritageMonuments.length})
              </div>
              <div className="flex flex-col gap-0.5 text-[10px] text-slate-300 font-mono-tabular">
                {e.age.heritageMonuments.map((m: any) => (
                  <div key={m.buildingId} className="flex justify-between items-center">
                    <span>
                      {m.icon} {m.name} <span className="text-slate-400">(Epoch {m.eraId})</span>
                    </span>
                    <span
                      className={`font-semibold ${
                        m.intact
                          ? m.survivedToModern
                            ? 'text-yellow-300'
                            : 'text-emerald-300'
                          : 'text-red-400'
                      }`}
                    >
                      {m.intact ? (m.survivedToModern ? 'Ancient Heritage' : 'Intact') : 'Ruined'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {e.guilds && (
        <div className="bg-slate-800/55 border border-white/8 rounded-md p-2 mb-2.5 font-mono-tabular">
          <div className="text-[11px] font-bold text-amber-400 mb-1">
            Guild Factions &amp; Intelligence
          </div>
          <div className="text-[10px] text-slate-300 flex flex-col gap-0.5">
            <div>⚖️ Merchant Guild: {e.guilds.unlocked?.merchant ? 'Active (+25% Trade)' : 'Locked'}</div>
            <div>📐 Masons Guild: {e.guilds.unlocked?.masons ? 'Active (+25% Wonders)' : 'Locked'}</div>
            <div>
              🗡️ Shadow Syndicate:{' '}
              {e.guilds.unlocked?.shadows ? `Active · ${e.guilds.opsSuccess || 0} Ops` : 'Locked'}
            </div>
          </div>
        </div>
      )}

      {e.fortifications && !e.ruined && (
        <div
          className={`bg-slate-800/60 border rounded-md p-2 mb-2.5 font-mono-tabular ${
            e.fortifications.breaches > 0 ? 'border-red-500/45' : 'border-slate-400/25'
          }`}
        >
          <div className="flex justify-between text-[11px] font-bold text-slate-200 mb-1">
            <span>🧱 {e.fortifications.hasWalls ? e.fortifications.tierName : 'Unfortified Perimeter'}</span>
            <span className={e.fortifications.breaches > 0 ? 'text-red-300' : 'text-slate-400'}>
              {e.fortifications.breaches > 0
                ? `${e.fortifications.breaches} Breached`
                : `${e.fortifications.intactWalls} Walls`}
            </span>
          </div>
          <div className="text-[10px] text-slate-300 flex justify-between mb-1.5">
            <span>🚪 {e.fortifications.intactGates} Gates · 🗼 {e.fortifications.towers} Watchtowers</span>
            {e.fortifications.defenseMultiplier > 1 && (
              <span className="text-amber-400 font-semibold">
                +{Math.round((e.fortifications.defenseMultiplier - 1) * 100)}% Citadel
              </span>
            )}
          </div>
          {onFortifySettlement && (
            <button
              type="button"
              onClick={() => onFortifySettlement(e.id)}
              className={`rounded px-2 py-1 text-[10px] font-bold cursor-pointer whitespace-nowrap shrink-0 border ${
                e.fortifications.breaches > 0
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                  : 'bg-slate-500/25 border-slate-400/40 text-slate-200'
              }`}
            >
              {e.fortifications.breaches > 0
                ? '🔧 Repair Breaches & Fortify'
                : e.fortifications.hasWalls
                  ? '🧱 Reinforce Perimeter'
                  : '🧱 Fortify Perimeter'}
            </button>
          )}
        </div>
      )}

      {e.status === 'annexed' && e.overlordId && (
        <div className="bg-indigo-500/15 border border-indigo-400/35 rounded-md px-2 py-1.5 mb-2.5 text-[10px] text-indigo-100 font-semibold">
          🏛️ Captured Territory · Ruled by{' '}
          {onSelectSettlement ? (
            <button
              type="button"
              onClick={() => onSelectSettlement(e.overlordId)}
              className="bg-transparent border-0 p-0 text-indigo-100 underline decoration-indigo-300/60 cursor-pointer font-bold text-[10px]"
            >
              {e.overlordName || `Realm #${e.overlordId}`}
            </button>
          ) : (
            e.overlordName || `Realm #${e.overlordId}`
          )}
          {e.governorName ? ` (Governor ${e.governorName})` : ''}
        </div>
      )}

      {e.tributeTo && (
        <div className="bg-amber-500/15 border border-amber-500/35 rounded-md px-2 py-1.5 mb-2.5 text-[10px] text-amber-200 font-semibold">
          👑 Tributary Vassal · Remitting {Math.round((e.tributeRate || 0.15) * 100)}% seasonal tribute to{' '}
          {onSelectSettlement ? (
            <button
              type="button"
              onClick={() => onSelectSettlement(e.tributeTo)}
              className="bg-transparent border-0 p-0 text-amber-100 underline decoration-amber-300/60 cursor-pointer font-bold text-[10px]"
            >
              {e.overlordName || `Overlord #${e.tributeTo}`}
            </button>
          ) : (
            e.overlordName || `Overlord #${e.tributeTo}`
          )}
        </div>
      )}

      {Array.isArray(e.activeWars) && e.activeWars.length > 0 && !e.ruined && (
        <div className="bg-rose-500/10 border border-rose-500/35 rounded-md px-2 py-1.5 mb-2.5 text-[10px] text-rose-200 font-mono-tabular flex flex-col gap-1">
          <div className="flex items-center justify-between font-bold text-rose-300">
            <span>⚔️ Active Wars ({e.activeWars.length})</span>
            {onOpenCivilizationFocus && (
              <button
                type="button"
                onClick={() => onOpenCivilizationFocus({ tab: 'warroom', settlementId: e.id })}
                className="bg-transparent border-0 p-0 text-[9.5px] text-rose-200 underline cursor-pointer font-normal"
              >
                War Room →
              </button>
            )}
          </div>
          {e.activeWars.map((w: any) => (
            <div key={w.id} className="flex items-center justify-between gap-1.5">
              <div className="truncate">
                vs{' '}
                {onSelectSettlement ? (
                  <button
                    type="button"
                    onClick={() => onSelectSettlement(w.enemyId)}
                    className="bg-transparent border-0 p-0 text-rose-100 hover:text-white underline decoration-rose-300/50 cursor-pointer font-semibold text-[10px]"
                  >
                    {w.enemyName}
                  </button>
                ) : (
                  w.enemyName
                )}
                <span className="text-slate-400"> · {w.role}</span>
              </div>
              {onOpenCivilizationFocus && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenCivilizationFocus({ tab: 'warroom', warPair: [w.attackerId, w.defenderId] })
                  }
                  className="bg-rose-500/20 border border-rose-400/40 rounded px-1.5 py-0.5 text-[9px] text-rose-100 hover:bg-rose-500/30 cursor-pointer shrink-0"
                >
                  Inspect War
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {Array.isArray(e.activeCoalitions) && e.activeCoalitions.length > 0 && !e.ruined && (
        <div className="bg-sky-500/10 border border-sky-400/25 rounded-md px-2 py-1.5 mb-2.5 text-[10px] text-sky-200 font-mono-tabular">
          <div className="font-bold text-sky-300 mb-0.5">🛡️ Alliances &amp; Coalitions</div>
          {e.activeCoalitions.map((c: any) => (
            <div key={c.partnerId} className="truncate">
              🤝{' '}
              {onSelectSettlement ? (
                <button
                  type="button"
                  onClick={() => onSelectSettlement(c.partnerId)}
                  className="bg-transparent border-0 p-0 text-sky-200 hover:text-white underline decoration-sky-300/40 cursor-pointer font-semibold text-[10px]"
                >
                  {c.partnerName}
                </button>
              ) : (
                c.partnerName
              )}
              {c.commonEnemyName ? (
                <span className="text-amber-300">
                  {' '}· vs{' '}
                  {c.commonEnemyId != null && onSelectSettlement ? (
                    <button
                      type="button"
                      onClick={() => onSelectSettlement(c.commonEnemyId)}
                      className="bg-transparent border-0 p-0 text-amber-300 hover:text-amber-100 underline decoration-amber-300/40 cursor-pointer text-[10px]"
                    >
                      {c.commonEnemyName}
                    </button>
                  ) : (
                    c.commonEnemyName
                  )}
                </span>
              ) : (
                <span className="text-slate-400"> · {c.title || 'Defensive Pact'}</span>
              )}
            </div>
          ))}
        </div>
      )}

      {Array.isArray(e.tradePartners) && e.tradePartners.length > 0 && !e.ruined && (
        <div className="bg-emerald-500/8 border border-emerald-400/25 rounded-md px-2 py-1.5 mb-2.5 text-[10px] text-emerald-200 font-mono-tabular">
          <div className="font-bold text-emerald-300 mb-0.5">
            ⚖️ Trade Partners ({e.tradePartners.length})
          </div>
          {e.tradePartners.slice(0, 4).map((tp: any) => (
            <div key={tp.routeId} className="flex items-center justify-between gap-1.5 truncate">
              <span className="truncate">
                {tp.transportMode === 'barge' ? '⛴️' : '🐪'}{' '}
                {onSelectSettlement ? (
                  <button
                    type="button"
                    onClick={() => onSelectSettlement(tp.partnerId)}
                    className="bg-transparent border-0 p-0 text-emerald-200 hover:text-white underline decoration-emerald-300/40 cursor-pointer font-semibold text-[10px]"
                  >
                    {tp.partnerName}
                  </button>
                ) : (
                  tp.partnerName
                )}
              </span>
              <span className="text-slate-400 shrink-0">
                {tp.cargoMoved} moved · {tp.status}
              </span>
            </div>
          ))}
        </div>
      )}

      {Array.isArray(e.notableAgents) && e.notableAgents.length > 0 && !e.ruined && (
        <div className="bg-slate-800/55 border border-white/8 rounded-md px-2 py-1.5 mb-2.5 text-[10px] font-mono-tabular">
          <div className="font-bold text-slate-200 mb-1">👑 Notable Figures</div>
          <div className="flex flex-col gap-1">
            {e.notableAgents.map((na: any) => (
              <div key={na.id} className="flex items-center justify-between gap-1.5">
                <span className="text-slate-300 truncate">
                  {na.name} <span className="text-slate-500">· {na.role}</span>
                </span>
                {onSelectAgent && (
                  <button
                    type="button"
                    onClick={() => onSelectAgent(na.id)}
                    className="bg-sky-400/15 border border-sky-400/35 hover:bg-sky-400/25 rounded text-sky-300 text-[9px] font-semibold px-1.5 py-0.5 cursor-pointer shrink-0"
                  >
                    Inspect
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {e.nuclearProgram &&
        (e.age?.id >= 5 || e.nuclearProgram.unlocked || e.nuclearProgram.warheads > 0) &&
        (() => {
          const infra = e.age?.nuclearInfra || e.nuclearProgram.infra;
          const checkItem = (ok: boolean | undefined, label: string) => (
            <span className={ok ? 'text-emerald-300' : 'text-amber-400'}>
              {ok ? '✓' : '○'} {label}
            </span>
          );
          return (
            <div className="bg-lime-500/8 border border-lime-500/35 rounded-md p-2 mb-2.5 font-mono-tabular">
              <div className="flex justify-between text-[11px] font-bold text-lime-300">
                <span>☢️ Atomic Program</span>
                <span>{e.nuclearProgram.warheads || 0} Warheads</span>
              </div>
              <div className="text-[10px] text-slate-300 mt-0.5">
                {infra?.deterrenceDisrupted
                  ? `⚠️ Nuclear Deterrence & MAD Offline until T${infra.deterrenceDisruptedUntil} (${infra.deterrenceDisruptedReason || 'Sabotaged'})`
                  : e.nuclearProgram.unlocked
                    ? infra && !infra.canEnrich
                      ? `Enrichment Stalled (Requires Factory + Nuclear Plant) · Strikes: ${e.nuclearProgram.totalStrikes || 0}`
                      : `Enrichment: ${Math.round(e.nuclearProgram.progress || 0)}% · Strikes Launched: ${e.nuclearProgram.totalStrikes || 0}`
                    : 'Unlocks in Epoch 8 (Modern & Atomic Age)'}
              </div>
              {infra && (
                <>
                  <div className="text-[10px] mt-1 flex justify-between items-center border-t border-lime-500/15 pt-1">
                    <span className="text-slate-400">MAD Deterrence:</span>
                    <span
                      className={`font-semibold ${
                        infra.deterrenceDisrupted
                          ? 'text-rose-300'
                          : (e.nuclearProgram.warheads || 0) > 0 && infra.canLaunch
                            ? 'text-emerald-300'
                            : !infra.hasMissileSilo
                              ? 'text-amber-300'
                              : 'text-sky-300'
                      }`}
                    >
                      {infra.deterrenceDisrupted
                        ? 'Offline / Sabotaged'
                        : (e.nuclearProgram.warheads || 0) > 0 && infra.canLaunch
                          ? 'Armed (Retaliation Ready)'
                          : !infra.hasMissileSilo
                            ? 'Needs Missile Silo'
                            : 'Standby (Needs Warhead)'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] mt-1 pt-1 border-t border-lime-500/20">
                    {checkItem(infra.hasFactory, '🏭 Factory')}
                    {checkItem(infra.hasNuclearPlant, '☢️ Nuclear Plant')}
                    {checkItem(infra.hasResearchLab, '🔬 Research Lab')}
                    {checkItem(infra.hasMissileSilo, '🚀 Missile Silo')}
                  </div>
                </>
              )}
            </div>
          );
        })()}

      <div className="mb-2">
        <div className="text-[11px] font-semibold text-slate-300 mb-1">
          CULTURAL DIMENSIONS
        </div>
        <NeedBar label="Industriousness" value={(e.culture?.values?.industriousness || 0.5) * 100} />
        <NeedBar label="Cooperation" value={(e.culture?.values?.cooperation || 0.5) * 100} />
        <NeedBar label="Spirituality" value={(e.culture?.values?.spirituality || 0.5) * 100} />
        <NeedBar label="Belligerence" value={(e.culture?.values?.belligerence || 0.5) * 100} />
      </div>

      <div className="mb-2 bg-white/3 border border-white/8 rounded-md px-2 py-1.5 font-mono-tabular">
        <div className="flex justify-between items-center text-[10px] text-slate-300 gap-1.5">
          <span>
            🎉 Festivals: <b className="text-amber-300">{e.culture?.festivalsHeld || 0}</b>
            {' · '}⭐ Renown: <b className="text-sky-300">{e.culture?.culturalRenown || 10}</b>
            {e.prestigeTier && (
              <span className="text-slate-400"> ({e.prestigeTier})</span>
            )}
          </span>
          {(e.stats?.tradeFairsHosted || 0) > 0 && (
            <span className="text-amber-200/90 shrink-0">
              ⚖️ {e.stats.tradeFairsHosted} Fairs
            </span>
          )}
        </div>
        {e.goldenAgeActive && (
          <div className="mt-1 text-[10px] font-semibold text-amber-300">
            ✨ Cultural Golden Age Active (+15% Craft Speed · {e.goldenAgeRemaining}t)
          </div>
        )}
        {((e.stats?.refugeesReceived || 0) > 0 || (e.stats?.refugeesSent || 0) > 0) && (
          <div className="mt-1 flex justify-between text-[10px] text-emerald-300 font-semibold">
            {(e.stats?.refugeesReceived || 0) > 0 && (
              <span>🕊️ +{e.stats.refugeesReceived} Refugees Settled</span>
            )}
            {(e.stats?.refugeesSent || 0) > 0 && (
              <span className="text-slate-400">Sent {e.stats.refugeesSent} Migrants</span>
            )}
          </div>
        )}
        {(e.currentSeason === 'winter' || e.currentWeather === 'blizzard') && (
          <div className="mt-1 text-[10px] font-semibold">
            {(e.winterHeatedUntil || 0) >= (e.currentTick || 0) ? (
              <span className="text-amber-300">🔥 Winter Hearths Heated (+20% Workshop Craft)</span>
            ) : (
              <span className="text-sky-300">❄️ Firewood Shortage — Citizens Braving Winter Cold</span>
            )}
          </div>
        )}
      </div>

      {e.culture?.traditions && e.culture.traditions.length > 0 && (
        <div className="mb-2">
          <div className="text-[11px] font-semibold text-slate-300 mb-1">
            ACTIVE TRADITIONS
          </div>
          <div className="flex flex-wrap gap-1">
            {e.culture.traditions.map((t: string, idx: number) => (
              <span
                key={idx}
                className="px-1.5 py-0.5 bg-green-700 text-green-200 rounded text-[10px]"
              >
                📜 {String(t).replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
              </span>
            ))}
          </div>
        </div>
      )}

      {(onRallyWarband || onSpawnCitizens) && !e.ruined && (
        <div className="mb-2 bg-white/2 border border-white/7 rounded-md px-2 py-1.5">
          <div className="text-[11px] font-semibold text-slate-300 mb-1">
            CIVIC &amp; MILITARY COMMAND
          </div>
          <div className="flex flex-wrap gap-1.5">
            {onRallyWarband && (
              <button
                type="button"
                onClick={() => onRallyWarband(e.id)}
                className="bg-red-600 hover:bg-red-500 text-white border-0 rounded text-[10px] px-2 py-1 cursor-pointer font-semibold whitespace-nowrap"
              >
                🛡️ Rally Warband
              </button>
            )}
            {onSpawnCitizens && (
              <>
                <button
                  type="button"
                  onClick={() => onSpawnCitizens(e.id, 1)}
                  className="bg-sky-600 hover:bg-sky-500 text-white border-0 rounded text-[10px] px-2 py-1 cursor-pointer font-semibold whitespace-nowrap"
                >
                  👤 +1 Citizen
                </button>
                <button
                  type="button"
                  onClick={() => onSpawnCitizens(e.id, 5)}
                  className="bg-teal-700 hover:bg-teal-600 text-white border-0 rounded text-[10px] px-2 py-1 cursor-pointer font-semibold whitespace-nowrap"
                >
                  👥 +5 Citizens
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {onCommissionBuilding && !e.ruined && (() => {
        const curEra = e.age?.id || 1;
        const catalogKeys = [
          'granary', 'windmill', 'inn', 'library',
          'apothecary', 'castle', 'bank', 'academy',
          'factory', 'rail_depot', 'research_lab', 'radar_station',
          'nuclear_plant', 'missile_silo', 'data_hub', 'fusion_lab',
        ];
        return (
          <div className="mb-2 bg-slate-800/50 border border-sky-400/20 rounded-md px-2 py-1.5">
            <div className="flex justify-between text-[11px] font-bold text-sky-400 mb-1">
              <span>🏗️ Commission Epoch Structures</span>
              <span className="text-[10px] text-slate-400 font-mono-tabular">Epoch {curEra}</span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {catalogKeys.map((bKey) => {
                const m = BUILDING_META_MAP[bKey];
                if (!m) return null;
                const unlocked = curEra >= (m.minEra || 1);
                return (
                  <button
                    type="button"
                    key={bKey}
                    disabled={!unlocked}
                    title={unlocked ? `${m.name}: ${m.roleSummary}` : `Unlocks in Epoch ${m.minEra}`}
                    onClick={() => unlocked && onCommissionBuilding(e.id, bKey)}
                    className={`flex justify-between items-center gap-1 px-1.5 py-1 rounded border text-[10px] font-semibold text-left ${
                      unlocked
                        ? 'border-sky-400/30 bg-slate-900/85 hover:border-sky-400/60 text-slate-200 cursor-pointer'
                        : 'border-slate-400/15 bg-slate-900/40 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <span className="truncate">
                      {m.icon} {m.name}
                    </span>
                    <span className={`text-[9px] shrink-0 font-mono-tabular ${unlocked ? 'text-sky-400' : 'text-slate-500'}`}>
                      {unlocked ? `E${m.minEra}` : `🔒E${m.minEra}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {Array.isArray(e.history) && e.history.length > 0 && (
        <div className="mb-2 bg-slate-900/65 border border-white/8 rounded-md px-2 py-1.5">
          <div className="flex justify-between items-center text-[11px] font-bold text-emerald-300 mb-1">
            <span>🏙️ Recent Town Chronicles</span>
            <span className="text-[10px] text-slate-400 font-mono-tabular">{e.history.length} logs</span>
          </div>
          <div className="flex flex-col gap-1 max-h-36 overflow-y-auto pr-0.5">
            {e.history.slice(-5).reverse().map((ev: any, idx: number) => (
              <div
                key={`sh_${ev.id || idx}_${ev.tick}`}
                className="text-[10px] bg-white/3 border border-white/6 rounded px-1.5 py-1 leading-snug"
              >
                <div className="font-semibold text-slate-100">
                  {ev.icon || '📜'} {ev.title}
                </div>
                {ev.detail && <div className="text-slate-400 text-[9.5px]">{ev.detail}</div>}
                <div className="text-sky-400/90 text-[9px] font-mono-tabular">
                  {ev.date || `T${ev.tick}`}{ev.eraId ? ` · Epoch ${ev.eraId}` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-2 text-[11px] text-slate-300 border-t border-white/8 pt-1.5 leading-relaxed font-mono-tabular">
        <div>
          👥 Population: <b>{e.population || (e.agentIds ? e.agentIds.size : 0)}</b> citizens ({e.growthTrend || 'stable'})
        </div>
        <div>
          🏛️ Buildings: <b>{e.buildings ? e.buildings.length : 0}</b> structures
          {e.urbanRadius ? ` · 🌆 Radius ${e.urbanRadius}t` : ''}
          {(() => {
            const docks =
              e.docksCount ??
              (Array.isArray(e.buildings)
                ? e.buildings.filter((b: any) => (b.buildingType || b.type) === 'dock' && !b.isRuined).length
                : 0);
            const fleet = e.vesselsCount ?? 0;
            if (docks === 0 && fleet === 0) return null;
            return (
              <span className="text-sky-400">
                {' '}· ⚓ {docks} docks · ⛵ {fleet} vessels
              </span>
            );
          })()}
        </div>
        <div>
          📍 Center: ({Math.floor(e.center?.x || 0)}, {Math.floor(e.center?.y || 0)})
        </div>
      </div>
    </div>
  );
};
