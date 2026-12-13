import React from 'react';
import { NeedBar } from './InspectorShared';

interface InspectorWarbandViewProps {
  entity: any;
  onSelectAgent?: (agentId: number) => void;
  onSelectSettlement?: (settlementId: number) => void;
  onPanTo?: (x: number, y: number) => void;
}

export const InspectorWarbandView: React.FC<InspectorWarbandViewProps> = ({
  entity: e,
  onSelectAgent,
  onSelectSettlement,
  onPanTo,
}) => {
  const soldiersList: any[] = Array.isArray(e.soldiersList) ? e.soldiersList : [];
  const count = e.soldierCount ?? e.soldiers?.length ?? 0;
  const morale = Math.max(0, Math.min(100, Math.round(e.morale ?? 100)));
  const avgHp = Math.max(0, Math.min(100, Math.round(e.avgHpPct ?? 100)));
  const plunder = e.plunderCargo || {};
  const hasPlunder = (plunder.food || 0) + (plunder.wood || 0) + (plunder.ore || 0) > 0;

  return (
    <div className="space-y-2.5 text-[11px] text-slate-300">
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/8">
        <div className="min-w-0">
          <div className="text-slate-100 font-semibold capitalize truncate">
            {e.isHolyWar ? 'Holy Crusade · ' : ''}
            {String(e.role || 'assault')} Force · {String(e.formation || 'line')}
          </div>
          <div className="text-[10px] text-slate-400 capitalize">
            {count} troops · State: <span className="text-red-300 font-semibold">{String(e.state || 'marching')}</span>
          </div>
        </div>
        {onPanTo && typeof e.x === 'number' && typeof e.y === 'number' && (
          <button
            type="button"
            onClick={() => onPanTo(e.x, e.y)}
            className="px-2 py-1 rounded bg-slate-800/90 border border-white/15 text-sky-300 hover:border-sky-400/50 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Pan to Unit
          </button>
        )}
      </div>

      <NeedBar label="Company Morale" value={morale} />
      <NeedBar label="Average Squad Health" value={avgHp} />

      <div className="space-y-1.5">
        {e.settlementName && (
          <div className="flex items-center justify-between gap-2 bg-slate-800/45 border border-white/6 rounded px-2 py-1">
            <span className="text-slate-400 truncate">
              Banner Realm: <b className="text-slate-200">{e.settlementName}</b>
            </span>
            {onSelectSettlement && e.settlementId != null && (
              <button
                type="button"
                onClick={() => onSelectSettlement(e.settlementId)}
                className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 text-sky-300 hover:bg-sky-500/25 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Inspect
              </button>
            )}
          </div>
        )}

        {e.targetSettlementName && (
          <div className="flex items-center justify-between gap-2 bg-slate-800/45 border border-white/6 rounded px-2 py-1">
            <span className="text-slate-400 truncate">
              Objective: <b className="text-red-300">{e.targetSettlementName}</b>
            </span>
            {onSelectSettlement && e.targetSettlementId != null && (
              <button
                type="button"
                onClick={() => onSelectSettlement(e.targetSettlementId)}
                className="px-1.5 py-0.5 rounded bg-red-500/15 border border-red-400/35 text-red-300 hover:bg-red-500/25 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Inspect
              </button>
            )}
          </div>
        )}

        {e.commanderName && (
          <div className="bg-slate-800/45 border border-white/6 rounded px-2 py-1 text-slate-300">
            Commander: <b className="text-amber-300">{e.commanderName}</b>
          </div>
        )}

        {hasPlunder && (
          <div className="bg-amber-950/35 border border-amber-400/25 rounded px-2 py-1 font-mono-tabular text-amber-200">
            War Spoils: 🌾 {Math.round(plunder.food || 0)} · 🪵 {Math.round(plunder.wood || 0)} · ⛏️{' '}
            {Math.round(plunder.ore || 0)}
          </div>
        )}
      </div>

      {soldiersList.length > 0 && (
        <div>
          <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">
            Squad Roster ({soldiersList.length} shown)
          </div>
          <div className="flex flex-col gap-1 max-h-[148px] overflow-y-auto pr-0.5">
            {soldiersList.map((s) => (
              <button
                type="button"
                key={s.id}
                onClick={() => onSelectAgent && onSelectAgent(s.id)}
                className="flex items-center justify-between gap-2 w-full text-left px-2 py-1 rounded bg-slate-800/75 border border-white/8 hover:border-sky-400/45 text-slate-200 cursor-pointer"
              >
                <span className="truncate">
                  {s.isCommander ? '⭐ ' : ''}
                  {s.name}
                  <span className="text-slate-400 text-[10px]"> · {s.weaponType || s.combatRole}</span>
                </span>
                <span className="font-mono-tabular text-[10px] text-emerald-400 whitespace-nowrap shrink-0">
                  {s.hp}/{s.maxHp} HP{s.kills > 0 ? ` · ${s.kills}⚔️` : ''}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
