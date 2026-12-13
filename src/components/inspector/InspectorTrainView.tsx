import React from 'react';
import { NeedBar } from './InspectorShared';

interface InspectorTrainViewProps {
  entity: any;
  onSelectSettlement?: (settlementId: number) => void;
  onPanTo?: (x: number, y: number) => void;
}

export const InspectorTrainView: React.FC<InspectorTrainViewProps> = ({
  entity: e,
  onSelectSettlement,
  onPanTo,
}) => {
  const maxHp = Math.max(1, Math.round(e.maxHp ?? 100));
  const hp = Math.max(0, Math.round(e.hp ?? maxHp));
  const hpPct = (hp / maxHp) * 100;
  const isMaglev = (e.eraId || 7) >= 9;
  const stateLabel = String(e.state || 'en_route').replace(/_/g, ' ');

  return (
    <div className="space-y-2.5 text-[11px] text-slate-300">
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/8">
        <div className="min-w-0">
          <div className="text-slate-100 font-semibold truncate">
            {e.tierLabel || (isMaglev ? 'Electric Maglev' : 'Steam Freight')}
          </div>
          <div className="text-[10px] text-slate-400 font-mono-tabular">
            {isMaglev ? '🚄 Epoch 9+ High-Speed Rail' : '🚂 Epoch 7+ Iron Locomotive'}
          </div>
        </div>
        {onPanTo && typeof e.x === 'number' && typeof e.y === 'number' && (
          <button
            type="button"
            onClick={() => onPanTo(e.x, e.y)}
            className="px-2 py-1 rounded bg-slate-800/90 border border-white/15 text-sky-300 hover:border-sky-400/50 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Center Map
          </button>
        )}
      </div>

      <NeedBar label={`Locomotive Integrity (${hp} / ${maxHp})`} value={hpPct} />

      <div className="grid grid-cols-2 gap-1.5 font-mono-tabular">
        <div className="bg-slate-800/60 border border-white/8 rounded px-2 py-1.5">
          <div className="text-[10px] text-slate-400 uppercase">Schedule</div>
          <div className="text-slate-100 font-semibold capitalize truncate">{stateLabel}</div>
        </div>
        <div className="bg-slate-800/60 border border-white/8 rounded px-2 py-1.5">
          <div className="text-[10px] text-slate-400 uppercase">Freight Manifest</div>
          <div className="text-amber-300 font-semibold truncate">
            {e.cargoAmount > 0 ? `${Math.round(e.cargoAmount)} ${e.cargoType || 'goods'}` : 'Empty return'}
          </div>
        </div>
      </div>

      <div className="space-y-1.5 leading-relaxed">
        {e.originName && (
          <div className="flex items-center justify-between gap-2 bg-slate-800/45 border border-white/6 rounded px-2 py-1">
            <span className="text-slate-400 truncate">
              Origin Depot: <b className="text-slate-200">{e.originName}</b>
            </span>
            {onSelectSettlement && e.originSettlementId != null && (
              <button
                type="button"
                onClick={() => onSelectSettlement(e.originSettlementId)}
                className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 text-sky-300 hover:bg-sky-500/25 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Inspect
              </button>
            )}
          </div>
        )}

        {e.targetName && (
          <div className="flex items-center justify-between gap-2 bg-slate-800/45 border border-white/6 rounded px-2 py-1">
            <span className="text-slate-400 truncate">
              Destination Depot: <b className="text-amber-300">{e.targetName}</b>
            </span>
            {onSelectSettlement && e.targetSettlementId != null && (
              <button
                type="button"
                onClick={() => onSelectSettlement(e.targetSettlementId)}
                className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/35 text-amber-300 hover:bg-amber-500/25 text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Inspect
              </button>
            )}
          </div>
        )}
      </div>

      <div className="text-[10px] text-slate-400 font-mono-tabular flex justify-between pt-1 border-t border-white/8">
        <span>
          Position: ({Math.round(e.x ?? 0)}, {Math.round(e.y ?? 0)})
        </span>
        <span>Speed: {Number(e.speed ?? (isMaglev ? 0.95 : 0.65)).toFixed(2)} tiles/t</span>
      </div>
    </div>
  );
};
