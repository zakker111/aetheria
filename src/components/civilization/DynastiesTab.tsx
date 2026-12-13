import React, { useState } from 'react';

interface DynastiesTabProps {
  simulation: any;
  dynasties: any[];
  settlements: any[];
  focusDynastyId?: number | null;
  onRenameSettlement?: (settlementId: number, newName: string) => void;
  onRenameAgent?: (agentId: number, newName: string) => void;
  onSelectAgent?: (agentId: number) => void;
  onSelectSettlement?: (settlementId: number) => void;
  onPanTo?: (x: number, y: number) => void;
  onClose?: () => void;
  onRefresh: () => void;
}

export const DynastiesTab: React.FC<DynastiesTabProps> = ({
  simulation,
  dynasties,
  settlements,
  focusDynastyId = null,
  onRenameSettlement,
  onRenameAgent,
  onSelectAgent,
  onSelectSettlement,
  onPanTo,
  onClose,
  onRefresh,
}) => {
  const [selectedDynastyId, setSelectedDynastyId] = useState<number | null>(focusDynastyId);
  const [lastFocusDynastyId, setLastFocusDynastyId] = useState<number | null>(focusDynastyId);
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const [marriageTargetDynastyId, setMarriageTargetDynastyId] = useState<number | null>(null);
  const [editKind, setEditKind] = useState<'monarch' | 'settlement' | null>(null);
  const [draftName, setDraftName] = useState('');
  const [treeZoom, setTreeZoom] = useState<number>(1);

  if (lastFocusDynastyId !== focusDynastyId) {
    setLastFocusDynastyId(focusDynastyId);
    if (focusDynastyId != null) {
      setSelectedDynastyId(focusDynastyId);
      setSelectedNodeId(null);
    }
  }

  const currentDynasty = selectedDynastyId
    ? dynasties.find((d) => d.id === selectedDynastyId) || dynasties[0]
    : dynasties[0];

  const currentSettlement = settlements.find((s) => s.id === currentDynasty?.settlementId);
  const currentPolitics =
    currentSettlement && simulation?.politicsSystem
      ? simulation.politicsSystem.getSettlementPolitics(currentSettlement.id)
      : null;

  const handleArrangeMarriage = (dynAId: number, dynBId: number) => {
    if (!simulation.dynastySystem) return;
    const record = simulation.dynastySystem.arrangeRoyalMarriage(dynAId, dynBId);
    if (record) {
      setMarriageTargetDynastyId(null);
      onRefresh();
    }
  };

  const handleSetSuccessionLaw = (dynId: number, law: 'primogeniture' | 'elective') => {
    if (!simulation.dynastySystem?.setSuccessionLaw) return;
    if (simulation.dynastySystem.setSuccessionLaw(dynId, law)) {
      onRefresh();
    }
  };

  const handleSparkCrisis = (dynId: number) => {
    if (!simulation.dynastySystem?.sparkSuccessionCrisis) return;
    simulation.dynastySystem.sparkSuccessionCrisis(dynId, 'Imperial Chancellery Intervention');
    onRefresh();
  };

  const handleResolveCivilWar = (dyn: any, outcome: 'loyalist_victory' | 'usurpation') => {
    if (!simulation.dynastySystem?.resolveCivilWar) return;
    simulation.dynastySystem.resolveCivilWar(dyn, outcome);
    onRefresh();
  };

  // Multi-generation pedigree layout calculation
  const pedigree = (() => {
    const raw = Array.isArray(currentDynasty?.lineage) ? currentDynasty.lineage : [];
    const uniqueById = new Map<number, any>();
    for (const n of raw) {
      if (n && n.id != null) uniqueById.set(n.id, n);
    }
    const nodes = Array.from(uniqueById.values());
    if (nodes.length === 0) {
      return { nodes: [], posMap: new Map<number, any>(), svgWidth: 760, svgHeight: 380, maxGen: 1 };
    }

    const byGen = new Map<number, any[]>();
    let maxGen = 1;
    for (const n of nodes) {
      const g = Math.max(1, n.generation || 1);
      if (g > maxGen) maxGen = g;
      if (!byGen.has(g)) byGen.set(g, []);
      byGen.get(g)!.push(n);
    }

    const genKeys = Array.from(byGen.keys()).sort((a, b) => a - b);
    let maxRowLen = 1;
    for (const gk of genKeys) {
      const row = byGen.get(gk)!;
      row.sort((a, b) => {
        const aMon = a.id === currentDynasty.monarchId ? 0 : (a.reignStart != null ? 1 : 2);
        const bMon = b.id === currentDynasty.monarchId ? 0 : (b.reignStart != null ? 1 : 2);
        return (aMon - bMon) || ((a.birthTick || 0) - (b.birthTick || 0)) || (a.id - b.id);
      });
      if (row.length > maxRowLen) maxRowLen = row.length;
    }

    const cardW = 152;
    const cardH = 68;
    const gapX = 28;
    const rowStepY = 114;
    const padX = 40;
    const padY = 34;
    const svgWidth = Math.max(760, maxRowLen * (cardW + gapX) + padX * 2);
    const svgHeight = Math.max(380, genKeys.length * rowStepY + padY * 2);

    const posMap = new Map<number, { x: number; y: number; cx: number; cy: number; node: any }>();
    genKeys.forEach((gk, rowIdx) => {
      const row = byGen.get(gk)!;
      const rowTotalW = row.length * cardW + Math.max(0, row.length - 1) * gapX;
      const startX = (svgWidth - rowTotalW) / 2;
      const y = padY + rowIdx * rowStepY;
      row.forEach((node, colIdx) => {
        const x = startX + colIdx * (cardW + gapX);
        posMap.set(node.id, {
          x,
          y,
          cx: x + cardW / 2,
          cy: y + cardH / 2,
          node,
        });
      });
    });

    return { nodes, posMap, svgWidth, svgHeight, maxGen, cardW, cardH };
  })();

  const activeNode =
    (selectedNodeId != null ? pedigree.posMap.get(selectedNodeId)?.node : null) ||
    (currentDynasty?.monarchId != null ? pedigree.posMap.get(currentDynasty.monarchId)?.node : null) ||
    pedigree.nodes[0] ||
    null;

  return (
    <div className="flex flex-col lg:flex-row w-full h-full overflow-y-auto lg:overflow-hidden">
      {/* Left Sidebar: House Selector & Monarch Dossier */}
      <div className="w-full lg:w-[360px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/10 bg-slate-900/40 p-4 md:p-5 lg:overflow-y-auto flex flex-col gap-4">
        <div>
          <label className="text-[11px] uppercase tracking-wider text-slate-500 font-bold">
            Select Noble House
          </label>
          <div className="flex flex-col gap-1.5 mt-2">
            {dynasties.map((dyn) => {
              const isSelected = currentDynasty?.id === dyn.id;
              return (
                <button
                  key={dyn.id}
                  onClick={() => {
                    setSelectedDynastyId(dyn.id);
                    setSelectedNodeId(null);
                  }}
                  className={`text-left px-3 py-2.5 rounded-lg border cursor-pointer flex items-center justify-between transition-colors ${
                    isSelected
                      ? 'border-sky-400 bg-sky-400/12'
                      : 'border-white/8 bg-slate-800/40 hover:bg-slate-800/70'
                  } text-slate-50`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xl shrink-0">{dyn.coatOfArms?.symbol || '👑'}</span>
                    <div className="min-w-0">
                      <div className="font-semibold text-[13px] truncate">{dyn.name}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {dyn.settlementName} · {(dyn.lineage || []).length} Nobles
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] text-sky-400 font-semibold font-mono-tabular shrink-0 ml-2">
                    Legitimacy {Math.round(dyn.legitimacy)}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {currentDynasty && (
          <div className="p-4 rounded-xl bg-slate-800/60 border border-white/10 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <div
                className="w-12 h-12 rounded-[10px] flex items-center justify-center text-[26px] shadow-md shrink-0"
                style={{ background: currentDynasty.coatOfArms?.bannerColor || '#38bdf8' }}
              >
                {currentDynasty.coatOfArms?.symbol || '👑'}
              </div>
              <div className="min-w-0">
                <div className="text-base font-bold text-slate-50 truncate">{currentDynasty.name}</div>
                <div className="text-xs italic text-slate-300">"{currentDynasty.motto}"</div>
                {currentDynasty.settlementId != null && onSelectSettlement && (
                  <button
                    type="button"
                    onClick={() => onSelectSettlement(currentDynasty.settlementId)}
                    className="mt-1 bg-transparent border-0 p-0 text-[11px] font-semibold text-sky-300 hover:underline cursor-pointer"
                  >
                    Realm: {currentDynasty.settlementName} →
                  </button>
                )}
              </div>
            </div>

            {/* Succession Law Switcher */}
            <div className="border-t border-white/8 pt-2.5">
              <div className="text-[11px] text-slate-500 font-semibold">REIGNING MONARCH</div>
              {editKind === 'monarch' ? (
                <div className="flex items-center gap-1 mt-1">
                  <input
                    type="text"
                    value={draftName}
                    maxLength={40}
                    autoFocus
                    onChange={(ev) => setDraftName(ev.target.value)}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' && draftName.trim() && currentDynasty.monarchId != null) {
                        onRenameAgent?.(currentDynasty.monarchId, draftName.trim());
                        setEditKind(null);
                        onRefresh();
                      } else if (ev.key === 'Escape') {
                        setEditKind(null);
                      }
                    }}
                    className="flex-1 min-w-0 px-2 py-0.5 rounded bg-slate-900 border border-sky-400/60 text-slate-50 text-xs outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (draftName.trim() && currentDynasty.monarchId != null) {
                        onRenameAgent?.(currentDynasty.monarchId, draftName.trim());
                        onRefresh();
                      }
                      setEditKind(null);
                    }}
                    className="px-2 py-0.5 rounded bg-sky-400 text-slate-950 text-[10px] font-bold border-0 cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditKind(null)}
                    className="px-1.5 py-0.5 rounded bg-slate-700 text-slate-200 text-[10px] border-0 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  <div className="text-sm font-bold text-slate-50 truncate">
                    {onSelectAgent && currentDynasty.monarchId != null ? (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectAgent(currentDynasty.monarchId);
                          onClose?.();
                        }}
                        className="bg-transparent border-0 p-0 text-sm font-bold text-amber-200 hover:underline cursor-pointer text-left"
                      >
                        {currentDynasty.monarchTitle} {currentDynasty.monarchName}
                      </button>
                    ) : (
                      `${currentDynasty.monarchTitle} ${currentDynasty.monarchName}`
                    )}
                  </div>
                  {onRenameAgent && currentDynasty.monarchId != null && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftName(currentDynasty.monarchName || '');
                        setEditKind('monarch');
                      }}
                      title="Rename monarch"
                      className="px-1.5 py-0.5 rounded bg-slate-900/80 border border-white/15 text-slate-300 hover:text-white text-[10px] cursor-pointer shrink-0"
                    >
                      ✏️
                    </button>
                  )}
                </div>
              )}
              <div className="flex gap-1 mt-2 bg-slate-900 p-0.5 rounded-md">
                <button
                  onClick={() => handleSetSuccessionLaw(currentDynasty.id, 'primogeniture')}
                  className={`flex-1 py-1.5 px-2 rounded text-[11px] font-semibold cursor-pointer border-0 transition-colors ${
                    currentDynasty.successionLaw !== 'elective'
                      ? 'bg-slate-700 text-slate-50'
                      : 'bg-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Primogeniture
                </button>
                <button
                  onClick={() => handleSetSuccessionLaw(currentDynasty.id, 'elective')}
                  className={`flex-1 py-1.5 px-2 rounded text-[11px] font-semibold cursor-pointer border-0 transition-colors ${
                    currentDynasty.successionLaw === 'elective'
                      ? 'bg-slate-700 text-slate-50'
                      : 'bg-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Elective Council
                </button>
              </div>
            </div>

            {/* Consort & Designated Heir */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2 bg-slate-900/50 rounded-md">
                <div className="text-[10px] text-slate-500">ROYAL CONSORT</div>
                <div className="font-semibold text-slate-50 truncate">
                  {onSelectAgent && currentDynasty.consortId != null ? (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectAgent(currentDynasty.consortId);
                        onClose?.();
                      }}
                      className="bg-transparent border-0 p-0 text-slate-100 font-semibold hover:text-sky-300 hover:underline cursor-pointer truncate max-w-full"
                    >
                      {currentDynasty.consortName || 'Consort'}
                    </button>
                  ) : (
                    currentDynasty.consortName || 'Unmarried'
                  )}
                </div>
              </div>
              <div className="p-2 bg-slate-900/50 rounded-md">
                <div className="text-[10px] text-slate-500">DESIGNATED HEIR</div>
                <div className="font-semibold text-sky-400 truncate">
                  {onSelectAgent && currentDynasty.heirId != null ? (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectAgent(currentDynasty.heirId);
                        onClose?.();
                      }}
                      className="bg-transparent border-0 p-0 text-sky-400 font-semibold hover:underline cursor-pointer truncate max-w-full"
                    >
                      {currentDynasty.heirName || 'Heir'}
                    </button>
                  ) : (
                    currentDynasty.heirName || 'None'
                  )}
                </div>
              </div>
            </div>

            {/* Legitimacy Bar */}
            <div>
              <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                <span>Royal Legitimacy</span>
                <span className="font-bold text-slate-50 font-mono-tabular">
                  {Math.round(currentDynasty.legitimacy)}%
                </span>
              </div>
              <div className="h-1.5 w-full bg-slate-900 rounded-sm overflow-hidden">
                <div
                  className={`h-full rounded-sm ${
                    currentDynasty.legitimacy > 60
                      ? 'bg-emerald-500'
                      : currentDynasty.legitimacy > 35
                        ? 'bg-amber-500'
                        : 'bg-red-500'
                  }`}
                  style={{ width: `${Math.max(5, Math.min(100, currentDynasty.legitimacy))}%` }}
                />
              </div>
            </div>

            {/* Claimant & Civil War Crisis Status */}
            <div className="border-t border-white/8 pt-2.5">
              {currentDynasty.civilWar?.active ? (
                <div className="p-2.5 rounded-lg bg-red-600/15 border border-red-500/35">
                  <div className="text-xs font-bold text-red-300">Active Civil War</div>
                  <div className="text-[11px] text-slate-200 mt-0.5 font-mono-tabular">
                    Claimant {currentDynasty.civilWar.claimantName} · Fallen: Rebels{' '}
                    {currentDynasty.civilWar.rebelCasualties || 0} / Crown{' '}
                    {currentDynasty.civilWar.loyalistCasualties || 0}
                  </div>
                  <div className="flex gap-1.5 mt-2">
                    <button
                      onClick={() => handleResolveCivilWar(currentDynasty, 'loyalist_victory')}
                      className="flex-1 py-1.5 px-2 bg-slate-800 border border-sky-400/40 rounded-md text-sky-400 text-[11px] font-semibold cursor-pointer hover:bg-slate-700"
                    >
                      Back Loyalists
                    </button>
                    <button
                      onClick={() => handleResolveCivilWar(currentDynasty, 'usurpation')}
                      className="flex-1 py-1.5 px-2 bg-slate-800 border border-amber-500/40 rounded-md text-amber-400 text-[11px] font-semibold cursor-pointer hover:bg-slate-700"
                    >
                      Crown Claimant
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-between items-center gap-2">
                  <div className="text-[11px] text-slate-400">
                    <div>
                      Rival Claimant:{' '}
                      {onSelectAgent && currentDynasty.pretenderId != null ? (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectAgent(currentDynasty.pretenderId);
                            onClose?.();
                          }}
                          className="bg-transparent border-0 p-0 text-amber-300 font-semibold hover:underline cursor-pointer"
                        >
                          {currentDynasty.pretenderName || 'Claimant'}
                        </button>
                      ) : (
                        <span className="text-slate-200 font-semibold">
                          {currentDynasty.pretenderName || 'None'}
                        </span>
                      )}
                    </div>
                    <div className="font-mono-tabular">
                      Unrest: {Math.round(currentDynasty.crisisTension || 0)}%
                    </div>
                  </div>
                  {currentDynasty.pretenderId && (
                    <button
                      onClick={() => handleSparkCrisis(currentDynasty.id)}
                      className="py-1.5 px-2.5 bg-red-500/15 border border-red-500/35 rounded-md text-red-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap hover:bg-red-500/25"
                    >
                      Spark Crisis
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Action: Arrange Royal Marriage */}
            <div className="border-t border-white/8 pt-2.5">
              <div className="text-[11px] text-slate-400 mb-2">
                Forge non-aggression peace pact via royal marriage:
              </div>
              <div className="flex gap-1.5">
                <select
                  value={marriageTargetDynastyId || ''}
                  onChange={(e) => setMarriageTargetDynastyId(Number(e.target.value))}
                  className="flex-1 py-1.5 px-2 bg-slate-900 border border-slate-700 rounded-md text-slate-50 text-[11px]"
                >
                  <option value="">Select Rival House...</option>
                  {dynasties
                    .filter((d) => d.id !== currentDynasty.id)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.settlementName})
                      </option>
                    ))}
                </select>
                <button
                  disabled={!marriageTargetDynastyId}
                  onClick={() =>
                    marriageTargetDynastyId &&
                    handleArrangeMarriage(currentDynasty.id, marriageTargetDynastyId)
                  }
                  className={`py-1.5 px-3 rounded-md border-0 font-semibold text-[11px] whitespace-nowrap ${
                    marriageTargetDynastyId
                      ? 'bg-sky-400 text-slate-900 cursor-pointer hover:bg-sky-300'
                      : 'bg-slate-700 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  Seal Pact
                </button>
              </div>
            </div>

            {/* Inter-Dynastic Royal Unions */}
            {Array.isArray(currentDynasty.marriages) && currentDynasty.marriages.length > 0 && (
              <div className="border-t border-white/8 pt-2.5 flex flex-col gap-1">
                <div className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                  💍 Royal Unions ({currentDynasty.marriages.length})
                </div>
                {currentDynasty.marriages.slice(-4).map((m: any, i: number) => (
                  <div key={`rm_${i}`} className="text-[11px] text-slate-300 font-mono-tabular">
                    {m.agentAName} &amp; {m.agentBName} · Y{Math.floor((m.tick || 0) / 400) + 1}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Zone: Multi-Generation Interactive SVG Lineage Pedigree */}
      <div className="flex-1 p-4 md:p-6 lg:overflow-auto flex flex-col bg-slate-950/75 min-w-0">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-3">
          <div>
            <h2 className="m-0 text-base font-bold text-slate-50">
              Royal Lineage &amp; Family Tree — {currentDynasty?.name} ({pedigree.nodes.length}{' '}
              Nobles · {pedigree.maxGen} Gen)
            </h2>
            <div className="text-xs text-slate-400">
              Click any generation node to inspect reign span, bloodline links, or cause of passing.
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Zoom Controls */}
            <div className="flex items-center gap-1 bg-slate-900 border border-white/10 rounded-md p-0.5">
              <button
                type="button"
                onClick={() => setTreeZoom((z) => Math.max(0.65, Math.round((z - 0.15) * 100) / 100))}
                className="px-2 py-1 text-xs text-slate-300 hover:text-white bg-transparent border-0 cursor-pointer whitespace-nowrap shrink-0"
                title="Zoom Out"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => setTreeZoom(1)}
                className="px-2 py-1 text-[11px] font-mono-tabular text-slate-200 bg-transparent border-0 cursor-pointer whitespace-nowrap shrink-0"
                title="Reset Zoom"
              >
                {Math.round(treeZoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setTreeZoom((z) => Math.min(1.5, Math.round((z + 0.15) * 100) / 100))}
                className="px-2 py-1 text-xs text-slate-300 hover:text-white bg-transparent border-0 cursor-pointer whitespace-nowrap shrink-0"
                title="Zoom In"
              >
                +
              </button>
            </div>

            {currentSettlement && (
              <>
                {editKind === 'settlement' ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={draftName}
                      maxLength={40}
                      autoFocus
                      onChange={(ev) => setDraftName(ev.target.value)}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter' && draftName.trim()) {
                          onRenameSettlement?.(currentSettlement.id, draftName.trim());
                          setEditKind(null);
                          onRefresh();
                        } else if (ev.key === 'Escape') {
                          setEditKind(null);
                        }
                      }}
                      className="w-36 px-2 py-1 rounded bg-slate-900 border border-sky-400/60 text-slate-50 text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (draftName.trim()) {
                          onRenameSettlement?.(currentSettlement.id, draftName.trim());
                          onRefresh();
                        }
                        setEditKind(null);
                      }}
                      className="px-2 py-1 rounded bg-sky-400 text-slate-950 text-xs font-bold border-0 cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditKind(null)}
                      className="px-2 py-1 rounded bg-slate-700 text-slate-200 text-xs border-0 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  onRenameSettlement && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftName(currentSettlement.name || '');
                        setEditKind('settlement');
                      }}
                      className="py-1.5 px-2.5 bg-slate-800 border border-white/15 text-slate-200 rounded-md text-xs font-semibold cursor-pointer hover:bg-slate-700 whitespace-nowrap shrink-0"
                    >
                      ✏️ Rename {currentSettlement.name}
                    </button>
                  )
                )}
                {onSelectSettlement && (
                  <button
                    type="button"
                    onClick={() => onSelectSettlement(currentSettlement.id)}
                    className="py-1.5 px-3 bg-sky-400/15 border border-sky-400/40 text-sky-300 rounded-md text-xs font-semibold cursor-pointer hover:bg-sky-400/25 whitespace-nowrap shrink-0"
                  >
                    Inspect {currentSettlement.name}
                  </button>
                )}
                {onPanTo && (
                  <button
                    onClick={() => {
                      onPanTo(currentSettlement.center.x, currentSettlement.center.y);
                      onClose?.();
                    }}
                    className="py-1.5 px-3 bg-slate-800 border border-white/15 text-slate-200 rounded-md text-xs font-semibold cursor-pointer hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    📍 Pan to Capital
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Interactive Multi-Generation SVG Canvas */}
        <div className="flex-1 min-h-[340px] border border-white/8 rounded-xl bg-slate-900/60 relative overflow-auto p-3">
          {pedigree.nodes.length > 0 ? (
            <svg
              width={Math.round(pedigree.svgWidth * treeZoom)}
              height={Math.round(pedigree.svgHeight * treeZoom)}
              viewBox={`0 0 ${pedigree.svgWidth} ${pedigree.svgHeight}`}
              className="mx-auto block"
            >
              <defs>
                <linearGradient id="monarchNode" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#1e293b" />
                  <stop offset="100%" stopColor="#0f172a" />
                </linearGradient>
              </defs>

              {/* Generation Row Guides */}
              {Array.from(new Set(pedigree.nodes.map((n: any) => Math.max(1, n.generation || 1))))
                .sort((a, b) => a - b)
                .map((genNum, idx) => (
                  <text
                    key={`gen_lbl_${genNum}`}
                    x={14}
                    y={34 + idx * 114 + 38}
                    fill="#64748b"
                    fontSize="10"
                    fontWeight="700"
                  >
                    G{genNum}
                  </text>
                ))}

              {/* Parent -> Child Orthogonal Edges */}
              {pedigree.nodes.map((child: any) => {
                const cPos = pedigree.posMap.get(child.id);
                if (!cPos || !Array.isArray(child.parents)) return null;
                return child.parents.map((pid: number) => {
                  const pPos = pedigree.posMap.get(pid);
                  if (!pPos) return null;
                  const yStart = pPos.y + (pedigree.cardH || 68);
                  const yEnd = cPos.y;
                  const midY = (yStart + yEnd) / 2;
                  return (
                    <path
                      key={`edge_${pid}_${child.id}`}
                      d={`M ${pPos.cx} ${yStart} L ${pPos.cx} ${midY} L ${cPos.cx} ${midY} L ${cPos.cx} ${yEnd}`}
                      stroke="#475569"
                      strokeWidth="1.75"
                      fill="none"
                    />
                  );
                });
              })}

              {/* Spouse / Consort Dashed Gold Edges */}
              {pedigree.nodes.map((n: any) => {
                if (!n.spouseId || n.id > n.spouseId) return null;
                const posA = pedigree.posMap.get(n.id);
                const posB = pedigree.posMap.get(n.spouseId);
                if (!posA || !posB) return null;
                return (
                  <path
                    key={`sp_${n.id}_${n.spouseId}`}
                    d={`M ${posA.cx} ${posA.cy} L ${posB.cx} ${posB.cy}`}
                    stroke="#d97706"
                    strokeWidth="2"
                    strokeDasharray="4 4"
                    fill="none"
                  />
                );
              })}

              {/* Noble Nodes */}
              {pedigree.nodes.map((node: any) => {
                const pos = pedigree.posMap.get(node.id);
                if (!pos) return null;
                const isMonarch = node.id === currentDynasty.monarchId;
                const isHeir = node.id === currentDynasty.heirId;
                const isConsort = node.id === currentDynasty.consortId;
                const isSelected = activeNode?.id === node.id;
                const isUsurper = Boolean(node.isUsurper);
                const hadReign = node.reignStart != null;

                const strokeColor = isSelected
                  ? '#38bdf8'
                  : isMonarch
                    ? '#f59e0b'
                    : isHeir
                      ? '#38bdf8'
                      : isUsurper
                        ? '#f43f5e'
                        : hadReign
                          ? '#d97706'
                          : '#475569';

                const roleTag = isMonarch
                  ? '👑 MONARCH'
                  : isHeir
                    ? '★ HEIR'
                    : isConsort
                      ? '💍 CONSORT'
                      : isUsurper
                        ? '⚔️ USURPER'
                        : hadReign
                          ? '👑 FORMER RULER'
                          : `GEN ${node.generation || 1}`;

                const reignText =
                  node.reignStart != null
                    ? `Y${Math.floor(node.reignStart / 400) + 1}–${
                        node.reignEnd != null ? `Y${Math.floor(node.reignEnd / 400) + 1}` : 'Now'
                      }`
                    : node.alive
                      ? '● Living'
                      : '✝ Passed';

                return (
                  <g
                    key={`node_${node.id}`}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onClick={() => setSelectedNodeId(node.id)}
                    className="cursor-pointer"
                  >
                    <rect
                      width={pedigree.cardW || 152}
                      height={pedigree.cardH || 68}
                      rx="8"
                      fill={isMonarch || hadReign ? 'url(#monarchNode)' : '#1e293b'}
                      stroke={strokeColor}
                      strokeWidth={isSelected || isMonarch ? 2.2 : 1.25}
                      opacity={node.alive ? 1 : 0.85}
                    />
                    <text
                      x="10"
                      y="20"
                      fill={isMonarch || hadReign ? '#fbbf24' : isHeir ? '#38bdf8' : '#94a3b8'}
                      fontSize="9.5"
                      fontWeight="700"
                    >
                      {roleTag}
                    </text>
                    <text x="10" y="39" fill="#f8fafc" fontSize="12" fontWeight="600">
                      {String(node.name || 'Noble').slice(0, 17)}
                    </text>
                    <text
                      x="10"
                      y="55"
                      fill={node.alive ? '#34d399' : '#94a3b8'}
                      fontSize="9.5"
                    >
                      {reignText}
                    </text>
                  </g>
                );
              })}
            </svg>
          ) : (
            <div className="text-slate-500 text-[13px]">
              No lineage records yet for this dynasty.
            </div>
          )}
        </div>

        {/* Selected Noble Dossier Card */}
        {activeNode && (
          <div className="mt-3 p-3.5 rounded-xl bg-slate-900/75 border border-white/10 flex flex-wrap justify-between items-center gap-3">
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-50 truncate">
                {activeNode.title || activeNode.name}
              </div>
              <div className="text-xs text-slate-300 font-mono-tabular mt-0.5">
                Generation {activeNode.generation || 1}
                {' · '}Born Y{Math.floor((activeNode.birthTick || 0) / 400) + 1}
                {activeNode.reignStart != null
                  ? ` · Reigned Y${Math.floor(activeNode.reignStart / 400) + 1}–${
                      activeNode.reignEnd != null
                        ? `Y${Math.floor(activeNode.reignEnd / 400) + 1}`
                        : 'Present'
                    }`
                  : ''}
                {' · '}
                {activeNode.alive
                  ? 'Living'
                  : `Deceased Y${Math.floor((activeNode.deathTick || 0) / 400) + 1} (${String(
                      activeNode.causeOfDeath || 'natural causes'
                    ).replace(/_/g, ' ')})`}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onSelectAgent && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectAgent(activeNode.id);
                    onClose?.();
                  }}
                  className="py-1.5 px-3 bg-sky-400/15 border border-sky-400/40 rounded-md text-sky-300 text-xs font-semibold cursor-pointer hover:bg-sky-400/25 whitespace-nowrap"
                >
                  Inspect Dossier
                </button>
              )}
            </div>
          </div>
        )}

        {/* Royal Court, Lords & Vassal Towns */}
        {currentPolitics && (
          <div className="mt-3 p-4 rounded-xl bg-slate-900/75 border border-white/10 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="m-0 text-sm font-bold text-slate-50">
                  Royal Court, Lords &amp; Vassal Towns
                </h3>
                <div className="text-xs text-slate-400 mt-0.5 font-mono-tabular">
                  {currentPolitics.regimeLabel} · {currentPolitics.sovereignTitle} {currentPolitics.sovereignName}
                  {currentPolitics.sovereignAmbition
                    ? ` · ${currentPolitics.sovereignAmbition.icon} ${currentPolitics.sovereignAmbition.label} (${currentPolitics.sovereignAmbition.progress}%)`
                    : ''}
                </div>
              </div>
              {currentPolitics.overlord && (
                <div className="text-xs text-amber-300 font-mono-tabular">
                  {currentPolitics.overlord.vassalTitle} under{' '}
                  {onSelectSettlement ? (
                    <button
                      type="button"
                      onClick={() => onSelectSettlement(currentPolitics.overlord.overlordId)}
                      className="bg-transparent border-0 p-0 text-amber-200 underline cursor-pointer font-semibold"
                    >
                      {currentPolitics.overlord.overlordName}
                    </button>
                  ) : (
                    currentPolitics.overlord.overlordName
                  )}
                  {' · '}Fealty {currentPolitics.overlord.fealty}%
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 pt-2 border-t border-white/8">
              {/* Court Lords */}
              <div className="flex flex-col gap-1.5">
                <div className="text-xs font-semibold text-slate-300">
                  Court Lords &amp; Ministers ({currentPolitics.courtLords?.length || 0})
                </div>
                {Array.isArray(currentPolitics.courtLords) && currentPolitics.courtLords.length > 0 ? (
                  <div className="divide-y divide-white/6">
                    {currentPolitics.courtLords.map((lord: any) => (
                      <div
                        key={`cl_${lord.agentId}`}
                        className="py-1.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="text-slate-100 font-semibold truncate">
                            {lord.officeTitle}{' '}
                            {onSelectAgent ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectAgent(lord.agentId);
                                  onClose?.();
                                }}
                                className="bg-transparent border-0 p-0 text-sky-300 hover:underline cursor-pointer font-semibold"
                              >
                                {lord.agentName}
                              </button>
                            ) : (
                              lord.agentName
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {lord.ambitionIcon} {lord.ambitionLabel} ({lord.progress}%)
                          </div>
                        </div>
                        <div className="font-mono-tabular text-[11px] shrink-0 text-slate-300">
                          Loyalty{' '}
                          <span
                            className={
                              lord.loyalty >= 65
                                ? 'text-emerald-300 font-semibold'
                                : lord.loyalty >= 40
                                  ? 'text-amber-300 font-semibold'
                                  : 'text-rose-300 font-semibold'
                            }
                          >
                            {lord.loyalty}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">No titled court lords appointed yet.</div>
                )}
              </div>

              {/* Vassal Towns */}
              <div className="flex flex-col gap-1.5">
                <div className="text-xs font-semibold text-slate-300">
                  Sworn Vassal Towns ({currentPolitics.vassals?.length || 0})
                </div>
                {Array.isArray(currentPolitics.vassals) && currentPolitics.vassals.length > 0 ? (
                  <div className="divide-y divide-white/6">
                    {currentPolitics.vassals.map((v: any) => (
                      <div
                        key={`vt_${v.settlementId}`}
                        className="py-1.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="text-slate-100 font-semibold truncate">
                            {onSelectSettlement ? (
                              <button
                                type="button"
                                onClick={() => onSelectSettlement(v.settlementId)}
                                className="bg-transparent border-0 p-0 text-amber-300 hover:underline cursor-pointer font-semibold"
                              >
                                {v.settlementName}
                              </button>
                            ) : (
                              v.settlementName
                            )}
                            {v.vassalLordName ? (
                              <span className="text-slate-300 font-normal">
                                {' · '}
                                {v.vassalTitle} {v.vassalLordName}
                              </span>
                            ) : null}
                          </div>
                          {v.ambitionLabel && (
                            <div className="text-[11px] text-slate-400 truncate">
                              {v.ambitionIcon || '🎭'} {v.ambitionLabel}
                            </div>
                          )}
                        </div>
                        <div className="font-mono-tabular text-[11px] shrink-0">
                          Fealty{' '}
                          <span
                            className={
                              v.fealty >= 60
                                ? 'text-emerald-300 font-semibold'
                                : v.fealty >= 35
                                  ? 'text-amber-300 font-semibold'
                                  : 'text-rose-300 font-semibold'
                            }
                          >
                            {v.fealty}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">
                    No subject towns currently sworn to {currentSettlement?.name || 'this realm'}.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
