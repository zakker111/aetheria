import React from 'react';
import { NeedBar } from './InspectorShared';

interface InspectorAnimalViewProps {
  entity: any;
  onPanTo?: (x: number, y: number) => void;
}

export const InspectorAnimalView: React.FC<InspectorAnimalViewProps> = ({ entity: e, onPanTo }) => {
  const maxHp = e.species === 'boar' ? 55 : e.species === 'wolf' ? 50 : 35;
  const hp = Math.max(0, Math.round(e.health ?? maxHp));
  const hpPct = Math.min(100, (hp / maxHp) * 100);
  const age = Math.floor(e.age || 0);
  const maxAge = Math.floor(e.maxAge || 45);
  const temperament = e.hostile ? 'Apex Predator' : e.species === 'boar' ? 'Territorial Forager' : 'Docile Grazer';

  return (
    <div className="space-y-2.5 text-[11px] text-slate-300">
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/8">
        <div className="min-w-0">
          <div className={`font-semibold ${e.hostile ? 'text-orange-300' : 'text-emerald-300'}`}>
            {temperament}
          </div>
          <div className="text-[10px] text-slate-400 capitalize">
            Habitat: {String(e.biome || 'plains').replace(/_/g, ' ')}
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

      <NeedBar label={`Vitality (${hp} HP)`} value={hpPct} />

      <div className="grid grid-cols-2 gap-1.5 font-mono-tabular">
        <div className="bg-slate-800/60 border border-white/8 rounded px-2 py-1.5">
          <div className="text-[10px] text-slate-400 uppercase">Behavior</div>
          <div className="text-slate-100 font-semibold truncate">{e.stateLabel || 'Foraging Wilds'}</div>
        </div>
        <div className="bg-slate-800/60 border border-white/8 rounded px-2 py-1.5">
          <div className="text-[10px] text-slate-400 uppercase">Nearby Herd</div>
          <div className="text-slate-100 font-semibold">{e.nearbyHerd ?? 0} nearby</div>
        </div>
      </div>

      <div className="text-[10px] text-slate-400 font-mono-tabular flex justify-between pt-1 border-t border-white/8">
        <span>
          Age: {age} / {maxAge} yrs
        </span>
        <span>
          Location: ({Math.round(e.x ?? 0)}, {Math.round(e.y ?? 0)})
        </span>
      </div>
    </div>
  );
};
