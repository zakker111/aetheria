import React, { useState } from 'react';
import { AgentDossier, CivilizationFocusTarget, InspectedEntityData } from '../types';
import { BUILDING_META_MAP } from './inspector/InspectorShared';
import { InspectorAgentView } from './inspector/InspectorAgentView';
import { InspectorSettlementView } from './inspector/InspectorSettlementView';
import { InspectorBuildingView } from './inspector/InspectorBuildingView';
import { InspectorResourceView } from './inspector/InspectorResourceView';
import { InspectorVesselView } from './inspector/InspectorVesselView';
import { InspectorWarbandView } from './inspector/InspectorWarbandView';
import { InspectorAnimalView } from './inspector/InspectorAnimalView';
import { InspectorTrainView } from './inspector/InspectorTrainView';

interface InspectorPanelProps {
  data: InspectedEntityData | null;
  isFollowing?: boolean;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onBack?: () => void;
  onForward?: () => void;
  onFollowAgent?: (agentId: number | null) => void;
  onFollowEntity?: (kind: 'agent' | 'vessel' | 'warband' | 'animal' | 'train', id: string | number) => void;
  onSelectAgent?: (agentId: number) => void;
  onSelectSettlement?: (settlementId: number) => void;
  onSelectBuilding?: (buildingId: number) => void;
  onOpenCivilizationFocus?: (focus: CivilizationFocusTarget) => void;
  onPanTo?: (x: number, y: number) => void;
  onRallyWarband?: (settlementId: number) => void;
  onSpawnCitizens?: (settlementId: number, count: number) => void;
  onAdvanceWonder?: (settlementId: number) => void;
  onFortifySettlement?: (settlementId: number) => void;
  onUpgradeBuilding?: (buildingId: number) => void;
  onCommissionBuilding?: (settlementId: number, buildingType: string) => void;
  onRenameSettlement?: (settlementId: number, newName: string) => void;
  onRenameAgent?: (agentId: number, newName: string) => void;
  onClose: () => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  data,
  isFollowing = false,
  canGoBack = false,
  canGoForward = false,
  onBack,
  onForward,
  onFollowAgent,
  onFollowEntity,
  onSelectAgent,
  onSelectSettlement,
  onSelectBuilding,
  onOpenCivilizationFocus,
  onPanTo,
  onRallyWarband,
  onSpawnCitizens,
  onAdvanceWonder,
  onFortifySettlement,
  onUpgradeBuilding,
  onCommissionBuilding,
  onRenameSettlement,
  onRenameAgent,
  onClose,
}) => {
  const entityId = data?.entity?.id;
  const entityKind = data?.kind;
  const entityKey = entityId != null && entityKind ? `${entityKind}_${entityId}` : null;
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const editingName = editingKey !== null && editingKey === entityKey;

  if (!data || !data.entity) return null;

  const e = data.entity;
  const dossier: AgentDossier | null = data.dossier || null;
  const isAlive = e.alive !== false && dossier?.alive !== false;
  const isDeceasedAgent = !isAlive && data.kind === 'agent';

  const canRename =
    (data.kind === 'settlement' && Boolean(onRenameSettlement)) ||
    (data.kind === 'agent' && Boolean(onRenameAgent));

  const startEditing = () => {
    if (data.kind === 'settlement') {
      setDraftName(e.name || '');
    } else if (data.kind === 'agent') {
      const full =
        dossier?.fullName ||
        `${e.name || 'Citizen'}${e.surname && !String(e.name || '').includes(e.surname) ? ` ${e.surname}` : ''}`;
      setDraftName(full);
    }
    setEditingKey(entityKey);
  };

  const commitRename = () => {
    const clean = draftName.trim();
    if (clean) {
      if (data.kind === 'settlement' && onRenameSettlement) {
        onRenameSettlement(e.id, clean);
      } else if (data.kind === 'agent' && onRenameAgent) {
        onRenameAgent(e.id, clean);
      }
    }
    setEditingKey(null);
  };

  return (
    <div
      className={`bg-slate-900/92 backdrop-blur-md border ${
        isDeceasedAgent ? 'border-red-400/40' : 'border-white/12'
      } rounded-xl px-3.5 py-3 pointer-events-auto shadow-xl text-xs max-h-[420px] flex flex-col overflow-hidden`}
    >
      <div
        className={`flex items-center justify-between gap-2 font-semibold ${
          isDeceasedAgent ? 'text-red-300' : 'text-sky-400'
        } mb-2 border-b border-white/8 pb-1.5 text-[13px] shrink-0`}
      >
        {editingName ? (
          <div className="flex items-center gap-1 flex-1 min-w-0">
            <input
              type="text"
              value={draftName}
              maxLength={40}
              autoFocus
              aria-label="Rename entity"
              onChange={(ev) => setDraftName(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter') commitRename();
                else if (ev.key === 'Escape') setEditingKey(null);
              }}
              className="flex-1 min-w-0 px-2 py-0.5 rounded bg-slate-800 border border-sky-400/60 text-slate-50 text-xs outline-none"
            />
            <button
              type="button"
              onClick={commitRename}
              className="px-1.5 py-0.5 rounded bg-sky-500 text-slate-950 text-[10px] font-bold border-0 cursor-pointer shrink-0"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setEditingKey(null)}
              className="px-1.5 py-0.5 rounded bg-slate-700 text-slate-200 text-[10px] border-0 cursor-pointer shrink-0"
            >
              Cancel
            </button>
          </div>
        ) : (
          <span className="truncate">
            {data.kind === 'agent' && (() => {
              const full =
                dossier?.fullName ||
                `${e.name || 'Citizen'}${e.surname && !String(e.name || '').includes(e.surname) ? ` ${e.surname}` : ''}${e.epithet ? ` ${e.epithet}` : ''}`;
              return `${isAlive ? '👤' : '🕯️'} ${full}`;
            })()}
            {data.kind === 'settlement' &&
              `${e.tierIcon || '🏡'} ${e.name} (${e.ruined ? 'Collapsed Ruins' : e.tier || 'Village'})`}
            {data.kind === 'building' && (() => {
              const bType = e.buildingType || e.type;
              const bMeta = BUILDING_META_MAP[bType];
              const lvl = e.level || 1;
              const maxLvl = e.maxLevel || bMeta?.maxLevel || 3;
              return `${bMeta?.icon || '🏛️'} ${bMeta?.name || bType} · Lv ${lvl}/${maxLvl}`;
            })()}
            {data.kind === 'resource' &&
              `${e.resourceType === 'food' ? '🌾' : e.resourceType === 'wood' ? '🌲' : e.resourceType === 'uranium' ? '☢️' : e.depositTier === 'iron_mountain' ? '⛰️' : e.resourceType === 'ore' ? '⛏️' : e.resourceType === 'gem' ? '💎' : '💧'} ${e.label || e.resourceType?.toUpperCase()}`}
            {data.kind === 'vessel' &&
              `${e.kind === 'warship' ? '⚓' : e.kind === 'raid' ? '⛵' : e.kind === 'barge' ? '🚢' : '🎣'} ${e.name || e.vesselClass || 'Maritime Vessel'}`}
            {data.kind === 'warband' &&
              `⚔️ ${e.name || `${e.settlementName || 'Realm'} Warband`}`}
            {data.kind === 'animal' &&
              `${e.species === 'wolf' ? '🐺' : e.species === 'boar' ? '🐗' : '🦌'} ${e.name || 'Wildlife'}`}
            {data.kind === 'train' &&
              `${(e.eraId || 7) >= 9 ? '🚄' : '🚂'} ${e.name || 'Freight Train'}`}
          </span>
        )}
        <div className="flex items-center gap-1 shrink-0">
          {!editingName && (canGoBack || canGoForward) && (
            <div className="flex items-center gap-0.5 mr-0.5">
              <button
                type="button"
                disabled={!canGoBack}
                onClick={onBack}
                title="Previous inspected entity"
                aria-label="Back in inspector history"
                className={`rounded px-1.5 py-0.5 text-[11px] font-bold border transition-colors ${
                  canGoBack
                    ? 'border-white/15 bg-slate-800/80 text-slate-200 hover:border-sky-400/50 hover:text-sky-300 cursor-pointer'
                    : 'border-white/5 bg-slate-900/40 text-slate-600 cursor-not-allowed'
                }`}
              >
                ←
              </button>
              <button
                type="button"
                disabled={!canGoForward}
                onClick={onForward}
                title="Next inspected entity"
                aria-label="Forward in inspector history"
                className={`rounded px-1.5 py-0.5 text-[11px] font-bold border transition-colors ${
                  canGoForward
                    ? 'border-white/15 bg-slate-800/80 text-slate-200 hover:border-sky-400/50 hover:text-sky-300 cursor-pointer'
                    : 'border-white/5 bg-slate-900/40 text-slate-600 cursor-not-allowed'
                }`}
              >
                →
              </button>
            </div>
          )}
          {!editingName && canRename && (
            <button
              type="button"
              onClick={startEditing}
              title="Rename"
              aria-label="Rename"
              className="rounded px-1.5 py-0.5 text-[10px] font-bold cursor-pointer whitespace-nowrap shrink-0 border border-white/15 bg-slate-800/80 text-slate-300 hover:text-white hover:border-sky-400/50"
            >
              ✏️
            </button>
          )}
          {(data.kind === 'agent' || data.kind === 'vessel' || data.kind === 'warband' || data.kind === 'animal' || data.kind === 'train') &&
            isAlive &&
            (onFollowEntity || (data.kind === 'agent' && onFollowAgent)) && (
              <button
                type="button"
                onClick={() => {
                  if (onFollowEntity) {
                    onFollowEntity(data.kind as 'agent' | 'vessel' | 'warband' | 'animal' | 'train', e.id);
                  } else if (data.kind === 'agent' && onFollowAgent) {
                    onFollowAgent(e.id);
                  }
                }}
                className={`rounded px-2 py-0.5 text-[10px] font-bold cursor-pointer whitespace-nowrap shrink-0 border transition-colors ${
                  isFollowing
                    ? 'bg-sky-600 border-sky-400 text-white'
                    : 'bg-sky-400/15 border-sky-400/35 text-sky-400 hover:bg-sky-400/25'
                }`}
              >
                {isFollowing ? 'Following' : 'Follow'}
              </button>
            )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="bg-transparent border-0 text-slate-400 hover:text-slate-200 cursor-pointer text-sm leading-none px-1"
          >
            ✕
          </button>
        </div>
      </div>

      {data.kind === 'agent' ? (
        <InspectorAgentView
          entity={e}
          dossier={dossier}
          isAlive={isAlive}
          onSelectAgent={onSelectAgent}
          onSelectSettlement={onSelectSettlement}
          onSelectBuilding={onSelectBuilding}
          onPanTo={onPanTo}
        />
      ) : (
        <div className="overflow-y-auto flex-1 pr-1">
          {data.kind === 'settlement' && (
            <InspectorSettlementView
              entity={e}
              onSelectAgent={onSelectAgent}
              onSelectSettlement={onSelectSettlement}
              onOpenCivilizationFocus={onOpenCivilizationFocus}
              onPanTo={onPanTo}
              onRallyWarband={onRallyWarband}
              onSpawnCitizens={onSpawnCitizens}
              onAdvanceWonder={onAdvanceWonder}
              onFortifySettlement={onFortifySettlement}
              onCommissionBuilding={onCommissionBuilding}
            />
          )}
          {data.kind === 'building' && (
            <InspectorBuildingView
              entity={e}
              upgradeReq={data.upgradeReq}
              onSelectAgent={onSelectAgent}
              onSelectSettlement={onSelectSettlement}
              onUpgradeBuilding={onUpgradeBuilding}
            />
          )}
          {data.kind === 'resource' && <InspectorResourceView entity={e} />}
          {data.kind === 'vessel' && (
            <InspectorVesselView
              entity={e}
              onSelectSettlement={onSelectSettlement}
              onPanTo={onPanTo}
            />
          )}
          {data.kind === 'warband' && (
            <InspectorWarbandView
              entity={e}
              onSelectAgent={onSelectAgent}
              onSelectSettlement={onSelectSettlement}
              onPanTo={onPanTo}
            />
          )}
          {data.kind === 'animal' && (
            <InspectorAnimalView
              entity={e}
              onPanTo={onPanTo}
            />
          )}
          {data.kind === 'train' && (
            <InspectorTrainView
              entity={e}
              onSelectSettlement={onSelectSettlement}
              onPanTo={onPanTo}
            />
          )}
        </div>
      )}
    </div>
  );
};
