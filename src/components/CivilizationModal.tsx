import React, { useState } from 'react';
import type { CivilizationFocusTarget, CivilizationModalTab } from '../types';
export type { CivilizationModalTab };
import { DynastiesTab } from './civilization/DynastiesTab';
import { DiplomacyTab } from './civilization/DiplomacyTab';
import { WarRoomTab } from './civilization/WarRoomTab';
import { WondersTab } from './civilization/WondersTab';
import { HeroesAndArchivesTab } from './civilization/HeroesAndArchivesTab';
import { StatisticsTab } from './civilization/StatisticsTab';
import { EpochsAndKnowledgeTab } from './civilization/EpochsAndKnowledgeTab';
import { GovernmentAndLawsTab } from './civilization/GovernmentAndLawsTab';
import { CitiesHistoryTab } from './civilization/CitiesHistoryTab';
import { TimelineAndRecordsTab } from './civilization/TimelineAndRecordsTab';

export interface CivilizationModalProps {
  isOpen: boolean;
  onClose: () => void;
  simulation: any;
  requestedTab?: CivilizationModalTab | null;
  focusTarget?: CivilizationFocusTarget | null;
  onSelectAgent?: (id: number) => void;
  onSelectSettlement?: (settlementId: number) => void;
  onSelectBuilding?: (buildingId: number) => void;
  onImposeSanctions?: (fromId: number, targetId: number) => void;
  onIssueUltimatum?: (fromId: number, targetId: number, demand?: string) => void;
  onLaunchNuke?: (attackerId: number, targetId: number) => void;
  onLaunchSpyOp?: (fromId: number, targetId: number, opType?: string) => void;
  onAdvanceWonder?: (settlementId: number) => void;
  onCommissionWonder?: (settlementId: number, wonderKey: string) => void;
  onToggleScholarFocus?: (settlementId: number, enabled: boolean) => void;
  onSetGovernment?: (settlementId: number, governmentId: string) => void;
  onSetLaw?: (settlementId: number, slotKey: string, lawId: string) => void;
  onEnactCountermeasure?: (instanceId: number, settlementId?: number) => void;
  onExportWorld?: () => void;
  onExportChronicle?: () => void;
  onImportWorld?: (file: File) => void;
  onRenameSettlement?: (settlementId: number, newName: string) => void;
  onRenameAgent?: (agentId: number, newName: string) => void;
  onPanTo?: (x: number, y: number) => void;
  onFollowAgent?: (id: number) => void;
}

type ModalTab = CivilizationModalTab;

const simInstanceIds = new WeakMap<object, number>();
let nextSimInstanceId = 1;

function getSimInstanceKey(sim: object): number {
  let id = simInstanceIds.get(sim);
  if (id === undefined) {
    id = nextSimInstanceId++;
    simInstanceIds.set(sim, id);
  }
  return id;
}

export const CivilizationModal: React.FC<CivilizationModalProps> = ({
  isOpen,
  onClose,
  simulation,
  requestedTab = null,
  focusTarget = null,
  onSelectAgent,
  onSelectSettlement,
  onSelectBuilding,
  onImposeSanctions,
  onIssueUltimatum,
  onLaunchNuke,
  onLaunchSpyOp,
  onAdvanceWonder,
  onCommissionWonder,
  onToggleScholarFocus,
  onSetGovernment,
  onSetLaw,
  onEnactCountermeasure,
  onExportWorld,
  onExportChronicle,
  onImportWorld,
  onRenameSettlement,
  onRenameAgent,
  onPanTo,
  onFollowAgent,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>(focusTarget?.tab || requestedTab || 'dynasties');
  const [localFocus, setLocalFocus] = useState<CivilizationFocusTarget | null>(focusTarget);
  const [lastSync, setLastSync] = useState<{
    isOpen: boolean;
    requestedTab: ModalTab | null;
    focusTarget: CivilizationFocusTarget | null;
  }>({
    isOpen,
    requestedTab,
    focusTarget,
  });
  const [, setUiRevision] = useState(0);

  React.useEffect(() => {
    if (!isOpen || !simulation) return;
    simulation.refreshModalState?.();
    const unsub = simulation.onModalSync?.(() => setUiRevision((n) => n + 1));
    const timer = simulation.isWorkerProxy
      ? window.setInterval(() => {
          simulation.refreshModalState?.();
        }, 900)
      : null;
    return () => {
      if (typeof unsub === 'function') unsub();
      if (timer != null) window.clearInterval(timer);
    };
  }, [isOpen, activeTab, simulation]);

  if (
    lastSync.isOpen !== isOpen ||
    lastSync.requestedTab !== requestedTab ||
    lastSync.focusTarget !== focusTarget
  ) {
    setLastSync({ isOpen, requestedTab, focusTarget });
    if (isOpen) {
      if (focusTarget?.tab) {
        setActiveTab(focusTarget.tab);
        setLocalFocus(focusTarget);
      } else if (requestedTab) {
        setActiveTab(requestedTab);
        setLocalFocus(null);
      }
    } else {
      setLocalFocus(null);
    }
  }

  if (!isOpen || !simulation) return null;

  const sim = simulation;
  const simInstanceKey = getSimInstanceKey(sim);
  const dynasties: any[] = sim.dynastySystem ? Array.from(sim.dynastySystem.dynasties.values()) : [];
  const settlements: any[] = sim.settlementSystem
    ? Array.from(sim.settlementSystem.settlements.values())
    : [];
  const wars: any[] = sim.diplomacySystem ? sim.diplomacySystem.activeWars || [] : [];
  const warHistory: any[] = sim.diplomacySystem ? sim.diplomacySystem.warHistory || [] : [];
  const treaties: any[] = sim.diplomacySystem ? sim.diplomacySystem.treaties || [] : [];
  const activeCivilWars = dynasties.filter((d) => d.civilWar?.active);
  const activeCrisesCount = sim.crisisSystem ? (sim.crisisSystem.getActiveCrises() || []).length : 0;
  const bumpUi = () => setUiRevision((n) => n + 1);

  const handleOpenWarFromTab = (opts?: {
    settlementId?: number | null;
    warPair?: [number, number] | null;
    warId?: string | number | null;
  }) => {
    setLocalFocus({
      tab: 'warroom',
      settlementId: opts?.settlementId ?? null,
      warPair: opts?.warPair ?? null,
      warId: opts?.warId ?? null,
    });
    setActiveTab('warroom');
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/95 backdrop-blur-xl flex flex-col text-slate-50">
      {/* Top Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-7 md:py-4 border-b border-white/10 bg-slate-900/60">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-amber-600 to-amber-500 flex items-center justify-center text-xl shadow-md shadow-amber-500/30 shrink-0">
            👑
          </div>
          <div className="min-w-0">
            <h1 className="m-0 text-base md:text-lg font-bold tracking-wide text-slate-50 truncate font-display">
              Imperial Chancellery &amp; Realm Chronicles
            </h1>
            <div className="text-xs text-slate-400 flex gap-2 flex-wrap">
              <span>{settlements.length} Sovereign Settlements</span>
              <span aria-hidden="true">·</span>
              <span>{dynasties.length} Ruling Dynasties</span>
              <span aria-hidden="true">·</span>
              <span>{wars.length} Active Wars</span>
              {sim.mortalityStats && sim.mortalityStats.totalDeaths > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-300 font-mono-tabular">
                    💀 Avg Death Age:{' '}
                    <strong className="text-amber-400">
                      {sim.mortalityStats.averageAgeAtDeath.toFixed(1)}y
                    </strong>{' '}
                    ({sim.mortalityStats.totalDeaths} deaths)
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {/* Navigation Tabs */}
          <div className="flex items-center gap-1 bg-slate-800/70 p-1 rounded-[10px] border border-white/8 overflow-x-auto max-w-[calc(100vw-88px)]">
            <button
              onClick={() => setActiveTab('timeline')}
              className={`py-2 px-3 md:px-4 rounded-lg border-0 font-semibold text-xs md:text-[13px] cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'timeline'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-transparent text-slate-300 hover:text-white'
              }`}
            >
              <span>⏳</span>
              <span>Timeline &amp; Records</span>
            </button>

            <button
              onClick={() => setActiveTab('dynasties')}
              className={`py-2 px-3 md:px-4 rounded-lg border-0 font-semibold text-xs md:text-[13px] cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'dynasties'
                  ? 'bg-sky-400 text-slate-900'
                  : 'bg-transparent text-slate-300 hover:text-white'
              }`}
            >
              <span>👑</span>
              <span>Dynasties &amp; Lineages</span>
            </button>

            <button
              onClick={() => setActiveTab('cities')}
              className={`py-2 px-3 rounded-lg border-0 font-semibold text-xs md:text-[13px] cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'cities'
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-transparent text-slate-300 hover:text-white'
              }`}
            >
              <span>🏙️</span>
              <span>City Chronicles</span>
            </button>

            <button
              onClick={() => setActiveTab('epochs')}
              className={`py-2 px-3 rounded-lg border-0 font-semibold text-xs md:text-[13px] cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'epochs'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-transparent text-slate-300 hover:text-white'
              }`}
            >
              <span>📜</span>
              <span>Epochs &amp; Knowledge</span>
            </button>

            <button
              onClick={() => setActiveTab('governance')}
              className={`py-2 px-3 rounded-lg border-0 font-semibold text-xs md:text-[13px] cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'governance'
                  ? 'bg-sky-400 text-slate-900'
                  : activeCrisesCount > 0
                    ? 'bg-rose-500/20 text-rose-200 hover:text-white'
                    : 'bg-transparent text-slate-300 hover:text-white'
              }`}
            >
              <span>⚖️</span>
              <span>
                State &amp; Crises{activeCrisesCount > 0 ? ` (${activeCrisesCount})` : ''}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('diplomacy')}
              className={`py-2 px-3 md:px-4 rounded-lg border-0 font-semibold text-xs md:text-[13px] cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'diplomacy'
                  ? 'bg-sky-400 text-slate-900'
                  : 'bg-transparent text-slate-300 hover:text-white'
              }`}
            >
              <span>🌐</span>
              <span>Realpolitik Network</span>
            </button>

            <button
              onClick={() => setActiveTab('warroom')}
              className={`py-2 px-3 md:px-4 rounded-lg border-0 font-semibold text-xs md:text-[13px] cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'warroom'
                  ? 'bg-rose-500 text-white'
                  : 'bg-transparent text-slate-300 hover:text-white'
              }`}
            >
              <span>⚔️</span>
              <span>War Room ({wars.length + activeCivilWars.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('wonders')}
              className={`py-2 px-3 rounded-lg border-0 font-semibold text-xs md:text-[13px] cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'wonders'
                  ? 'bg-emerald-500 text-slate-900'
                  : 'bg-transparent text-slate-300 hover:text-white'
              }`}
            >
              <span>🏛️</span>
              <span>Wonders &amp; Guilds</span>
            </button>

            <button
              onClick={() => setActiveTab('heroes')}
              className={`py-2 px-3 rounded-lg border-0 font-semibold text-xs md:text-[13px] cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'heroes'
                  ? 'bg-amber-500 text-slate-900'
                  : 'bg-transparent text-slate-300 hover:text-white'
              }`}
            >
              <span>👑</span>
              <span>People &amp; Legends</span>
            </button>

            <button
              onClick={() => setActiveTab('statistics')}
              className={`py-2 px-3 rounded-lg border-0 font-semibold text-xs md:text-[13px] cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'statistics'
                  ? 'bg-violet-400 text-slate-950'
                  : 'bg-transparent text-slate-300 hover:text-white'
              }`}
            >
              <span>📊</span>
              <span>Statistics &amp; Charts</span>
            </button>
          </div>

          {/* Close Button */}
          <button
            onClick={onClose}
            className="bg-white/8 border border-white/12 text-slate-300 rounded-lg w-9 h-9 cursor-pointer flex items-center justify-center text-base hover:bg-white/16 shrink-0"
            title="Close (Esc)"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Main Content Body */}
      <div key={simInstanceKey} className="flex-1 overflow-hidden flex">
        {activeTab === 'timeline' && (
          <TimelineAndRecordsTab
            simulation={sim}
            settlements={settlements}
            onSelectAgent={onSelectAgent}
            onSelectSettlement={onSelectSettlement}
            onSelectBuilding={onSelectBuilding}
            onOpenWar={(opts) => handleOpenWarFromTab(opts)}
            onPanTo={onPanTo}
            onClose={onClose}
          />
        )}

        {activeTab === 'dynasties' && (
          <DynastiesTab
            simulation={sim}
            dynasties={dynasties}
            settlements={settlements}
            focusDynastyId={localFocus?.tab === 'dynasties' ? localFocus.dynastyId : null}
            onRenameSettlement={onRenameSettlement}
            onRenameAgent={onRenameAgent}
            onSelectAgent={onSelectAgent}
            onSelectSettlement={onSelectSettlement}
            onPanTo={onPanTo}
            onClose={onClose}
            onRefresh={bumpUi}
          />
        )}

        {activeTab === 'cities' && (
          <CitiesHistoryTab
            simulation={sim}
            settlements={settlements}
            focusSettlementId={localFocus?.tab === 'cities' ? localFocus.settlementId : null}
            onRenameSettlement={onRenameSettlement}
            onSelectSettlement={onSelectSettlement}
            onSelectAgent={onSelectAgent}
            onPanTo={onPanTo}
            onClose={onClose}
          />
        )}

        {activeTab === 'epochs' && (
          <EpochsAndKnowledgeTab
            simulation={sim}
            settlements={settlements}
            onToggleScholarFocus={onToggleScholarFocus}
            onPanTo={onPanTo}
            onClose={onClose}
            onRefresh={bumpUi}
          />
        )}

        {activeTab === 'governance' && (
          <GovernmentAndLawsTab
            simulation={sim}
            settlements={settlements}
            focusSettlementId={localFocus?.tab === 'governance' ? localFocus.settlementId : null}
            onSetGovernment={onSetGovernment}
            onSetLaw={onSetLaw}
            onEnactCountermeasure={onEnactCountermeasure}
            onPanTo={onPanTo}
            onClose={onClose}
            onRefresh={bumpUi}
          />
        )}

        {activeTab === 'diplomacy' && (
          <DiplomacyTab
            simulation={sim}
            settlements={settlements}
            treaties={treaties}
            onSelectSettlement={onSelectSettlement}
            onOpenWar={(warPair) => handleOpenWarFromTab({ warPair })}
            onImposeSanctions={onImposeSanctions}
            onIssueUltimatum={onIssueUltimatum}
            onLaunchNuke={onLaunchNuke}
            onPanTo={onPanTo}
            onClose={onClose}
            onRefresh={bumpUi}
          />
        )}

        {activeTab === 'warroom' && (
          <WarRoomTab
            simulation={sim}
            settlements={settlements}
            wars={wars}
            warHistory={warHistory}
            activeCivilWars={activeCivilWars}
            focusWarPair={localFocus?.tab === 'warroom' ? localFocus.warPair : null}
            focusSettlementId={localFocus?.tab === 'warroom' ? localFocus.settlementId : null}
            focusWarId={localFocus?.tab === 'warroom' ? localFocus.warId : null}
            onSelectSettlement={onSelectSettlement}
            onSelectAgent={onSelectAgent}
            onPanTo={onPanTo}
            onClose={onClose}
            onRefresh={bumpUi}
          />
        )}

        {activeTab === 'wonders' && (
          <WondersTab
            simulation={sim}
            settlements={settlements}
            onAdvanceWonder={onAdvanceWonder}
            onCommissionWonder={onCommissionWonder}
            onLaunchSpyOp={onLaunchSpyOp}
            onPanTo={onPanTo}
            onClose={onClose}
            onRefresh={bumpUi}
          />
        )}

        {activeTab === 'heroes' && (
          <HeroesAndArchivesTab
            simulation={sim}
            settlements={settlements}
            wars={wars}
            warHistory={warHistory}
            onSelectAgent={onSelectAgent}
            onSelectBuilding={onSelectBuilding}
            onExportWorld={onExportWorld}
            onExportChronicle={onExportChronicle}
            onImportWorld={onImportWorld}
            onRenameAgent={onRenameAgent}
            onPanTo={onPanTo}
            onFollowAgent={onFollowAgent}
            onRefresh={bumpUi}
            onClose={onClose}
          />
        )}

        {activeTab === 'statistics' && (
          <StatisticsTab
            simulation={sim}
            onRenameSettlement={onRenameSettlement}
            onSelectSettlement={onSelectSettlement}
            onSelectAgent={onSelectAgent}
            onOpenWar={(sid) => handleOpenWarFromTab({ settlementId: sid })}
            onPanTo={onPanTo}
            onClose={onClose}
          />
        )}
      </div>
    </div>
  );
};

export default CivilizationModal;
