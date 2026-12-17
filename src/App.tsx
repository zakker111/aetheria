import React, { Suspense, lazy, useEffect, useRef, useState, useCallback } from 'react';
import { Simulation } from './simulation/simulation.js';
import { WorkerSimulationProxy } from './worker/workerSimProxy';
import { CanvasRenderer } from './presentation/renderer.js';
import { Interaction } from './interaction/godPowers.js';
import { TopBar } from './components/TopBar';
import { ControlsHeader } from './components/ControlsHeader';
import { Dock } from './components/Dock';
import { SocietiesPanel } from './components/SocietiesPanel';
import { DiplomacyPanel } from './components/DiplomacyPanel';
import { InspectorPanel } from './components/InspectorPanel';
import { ChroniclePanel } from './components/ChroniclePanel';
import { NotificationToast } from './components/NotificationToast';
import { MiniMapRadar } from './components/MiniMapRadar';
import { MapHoverTooltip } from './components/MapHoverTooltip';
import { MapLensBar } from './components/MapLensBar';
import { MapLensLegend } from './components/MapLensLegend';
import { StartScreen, SavedWorldMeta } from './components/StartScreen';
import { soundManager } from './systems/audio';
import {
  buildAgentInspectPayload,
  buildAnimalInspectPayload,
  buildBuildingInspectPayload,
  buildInspectedEntityPayload,
  buildSettlementInspectPayload,
  buildTrainInspectPayload,
  buildVesselInspectPayload,
  buildWarbandInspectPayload,
  buildWorldHudSnapshot,
} from './simulation/worldSnapshot';
import {
  emitGodEffect,
  publishWorldHudSnapshot,
  resetWorldHudSnapshot,
  subscribeEntityInspect,
  subscribeNotifications,
  useWorldHudSelector,
} from './state/worldUiStore';
import {
  loadWorldFromStorage,
  readLegacySavedWorldMetaSync,
  readSavedWorldMetaFromStorage,
  saveWorldToStorage,
} from './utils/saveStorage';
import packageJson from '../package.json';
import {
  ToolType,
  SettlementSummary,
  InspectedEntityData,
  WorldConfig,
  MapOverlayMode,
  CivilizationFocusTarget,
  ScenarioMode,
  DramaHeadlineItem,
} from './types';

import { LivingHeadlinesTicker } from './components/LivingHeadlinesTicker';

import type { CivilizationModalTab } from './components/CivilizationModal';
import { EpochCelebrationBanner, type EpochCelebrationEvent } from './components/EpochCelebrationBanner';
import { getAgeConfigById, WONDER_CATALOG } from './systems/civilizationAgeSystem.js';
import { CURATED_SCENARIOS } from './simulation/modules/scenarios.js';

const DEFAULT_WORLD_CONFIG: WorldConfig = {
  seedInput: '',
  width: 160,
  height: 160,
  terrainProfile: 'continents',
  resourceRichness: 'balanced',
  startingSettlements: 3,
  startingEpoch: 1,
  maxAgents: 500,
  disastersEnabled: true,
  scenarioPreset: 'warring',
};

function resolveNumericSeed(seedInput: string): number {
  const trimmed = String(seedInput || '').trim();
  if (!trimmed) {
    return Math.max(1, Date.now() % 2147483647);
  }
  if (/^\d+$/.test(trimmed)) {
    const parsed = Number(trimmed) >>> 0;
    return parsed > 0 ? parsed : 1;
  }
  let hash = 2166136261;
  for (let i = 0; i < trimmed.length; i++) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) || 1;
}

const GuideModal = lazy(() => import('./components/GuideModal'));
const CivilizationModal = lazy(() => import('./components/CivilizationModal'));
const WorldSummaryModal = lazy(() => import('./components/WorldSummaryModal'));

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<any>(null);
  const rendererRef = useRef<any>(null);
  const interactionRef = useRef<any>(null);

  const [simInstance, setSimInstance] = useState<any>(null);
  const [rendererInstance, setRendererInstance] = useState<any>(null);
  const [isMuted, setIsMuted] = useState(() => soundManager.isMuted());
  const [ambientEnabled, setAmbientEnabled] = useState(() => soundManager.isAmbientEnabled());
  const [shakeEnabled, setShakeEnabled] = useState(() => {
    try {
      if (typeof window !== 'undefined') {
        const saved = window.localStorage?.getItem('aetheria_shake');
        if (saved === 'false') return false;
        if (saved === 'true') return true;
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return false;
      }
    } catch {
      return true;
    }
    return true;
  });

  // Title / Active play state
  const [gameScreen, setGameScreen] = useState<'title' | 'playing'>(() => {
    if (typeof document !== 'undefined') {
      document.body.dataset.screen = 'title';
    }
    return 'title';
  });
  const gameScreenRef = useRef(gameScreen);
  const [savedMeta, setSavedMeta] = useState<SavedWorldMeta | null>(() => readLegacySavedWorldMetaSync());

  // Scenario - default to Tribal Warring Kingdoms (switchable via StartScreen or ControlsHeader)
  const [scenario, setScenario] = useState<ScenarioMode>('warring');
  const pendingScenarioRef = useRef<ScenarioMode>(scenario);
  const [worldConfig, setWorldConfig] = useState<WorldConfig>(DEFAULT_WORLD_CONFIG);
  const pendingWorldConfigRef = useRef<WorldConfig>(DEFAULT_WORLD_CONFIG);
  const [worldNonce, setWorldNonce] = useState(0);

  // UI & control state
  const [currentTool, setCurrentTool] = useState<ToolType>('inspect');
  const [is25D, setIs25D] = useState(true);
  const [heightScaleLabel, setHeightScaleLabel] = useState('Heights: Normal');
  const [mapOverlayMode, setMapOverlayMode] = useState<MapOverlayMode>('standard');
  const [followAgentId, setFollowAgentId] = useState<number | null>(null);
  const [followTarget, setFollowTarget] = useState<{
    kind: 'agent' | 'vessel' | 'warband' | 'animal' | 'train';
    id: string | number;
  } | null>(null);

  const [societiesOpen, setSocietiesOpen] = useState(true);
  const [diplomacyOpen, setDiplomacyOpen] = useState(true);
  const [mobilePanelsOpen, setMobilePanelsOpen] = useState(false);
  const societiesOpenRef = useRef(societiesOpen);
  const diplomacyOpenRef = useRef(diplomacyOpen);
  const [civilizationOpen, setCivilizationOpen] = useState(false);
  const [civilizationRequestedTab, setCivilizationRequestedTab] = useState<CivilizationModalTab | null>(null);
  const [civilizationFocus, setCivilizationFocus] = useState<CivilizationFocusTarget | null>(null);
  const civilizationOpenRef = useRef(civilizationOpen);
  const [helpOpen, setHelpOpen] = useState(false);
  const helpOpenRef = useRef(helpOpen);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const summaryOpenRef = useRef(summaryOpen);
  const [celebrationQueue, setCelebrationQueue] = useState<EpochCelebrationEvent[]>([]);
  const highestBannerEraRef = useRef<number>(1);
  const spaceSummaryShownRef = useRef<boolean>(false);
  const [headlineQueue, setHeadlineQueue] = useState<DramaHeadlineItem[]>([]);
  const [headlinePaused, setHeadlinePaused] = useState(false);
  const lastSeenHeadlineIdRef = useRef<number>(0);
  const primedHeadlinesRef = useRef<boolean>(false);

  const [notification, setNotification] = useState<string | null>(null);
  const [chronicleEvents, setChronicleEvents] = useState<string[]>([
    'World awakened with 160×160 terrain and biomes.',
  ]);
  const [inspectedEntity, setInspectedEntity] = useState<InspectedEntityData | null>(null);
  const inspectedEntityRef = useRef(inspectedEntity);
  const [inspectorNav, setInspectorNav] = useState<{ past: InspectedEntityData[]; future: InspectedEntityData[] }>({
    past: [],
    future: [],
  });

  useEffect(() => {
    gameScreenRef.current = gameScreen;
    societiesOpenRef.current = societiesOpen;
    diplomacyOpenRef.current = diplomacyOpen;
    civilizationOpenRef.current = civilizationOpen;
    helpOpenRef.current = helpOpen;
    summaryOpenRef.current = summaryOpen;
    inspectedEntityRef.current = inspectedEntity;
  }, [gameScreen, societiesOpen, diplomacyOpen, civilizationOpen, helpOpen, summaryOpen, inspectedEntity]);

  useEffect(() => {
    simRef.current?.setPlaying?.(gameScreen === 'playing');
  }, [gameScreen]);

  useEffect(() => {
    simRef.current?.setHudSubscriptions?.(societiesOpen, diplomacyOpen);
  }, [societiesOpen, diplomacyOpen]);

  // Subscribed typed world telemetry slices (published via worldUiStore)
  const timeState = useWorldHudSelector(
    (s) => s.time,
    (a, b) => a.days === b.days && a.hours === b.hours && a.tick === b.tick
  );
  const season = useWorldHudSelector(
    (s) => s.season,
    (a, b) => a.id === b.id && a.year === b.year
  );
  const worldSeed = useWorldHudSelector((s) => s.worldSeed);
  const agentCount = useWorldHudSelector((s) => s.agentCount);
  const births = useWorldHudSelector((s) => s.births);
  const deaths = useWorldHudSelector((s) => s.deaths);
  const avgDeathAge = useWorldHudSelector((s) => s.avgDeathAge);
  const speed = useWorldHudSelector((s) => s.speed);
  const isPaused = useWorldHudSelector((s) => s.isPaused);
  const lodStats = useWorldHudSelector(
    (s) => s.lodStats,
    (a, b) =>
      a === b ||
      (Boolean(a && b) &&
        a!.tier0 === b!.tier0 &&
        a!.tier1 === b!.tier1 &&
        a!.tier2 === b!.tier2 &&
        Math.abs(a!.avgTickMs - b!.avgTickMs) < 0.2)
  );
  const currentWeather = useWorldHudSelector(
    (s) => s.weather,
    (a, b) => a === b || (Boolean(a && b) && a!.name === b!.name)
  );
  const dominantAge = useWorldHudSelector(
    (s) => s.dominantAge as ({ id?: number; name: string; icon: string; color: string } | null),
    (a, b) => a === b || (Boolean(a && b) && a!.name === b!.name && a!.id === b!.id)
  );
  const resources = useWorldHudSelector(
    (s) => s.resources,
    (a, b) =>
      a.food === b.food &&
      a.wood === b.wood &&
      a.ore === b.ore &&
      a.water === b.water &&
      a.total === b.total
  );
  const societiesCount = useWorldHudSelector((s) => s.societiesCount);
  const societies = useWorldHudSelector(
    (s) => s.societies,
    (a, b) => {
      if (a === b) return true;
      if (!a || !b || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) {
        const x = a[i], y = b[i];
        if (
          x.id !== y.id ||
          x.population !== y.population ||
          x.buildingsCount !== y.buildingsCount ||
          x.leadership !== y.leadership ||
          x.stockpile?.food !== y.stockpile?.food ||
          x.stockpile?.wood !== y.stockpile?.wood ||
          x.age?.id !== y.age?.id ||
          x.politics?.regimeKind !== y.politics?.regimeKind ||
          x.politics?.councilUnity !== y.politics?.councilUnity
        ) return false;
      }
      return true;
    }
  );
  const wars = useWorldHudSelector(
    (s) => s.wars,
    (a, b) => {
      if (a === b) return true;
      if (!a || !b || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) {
        if (
          a[i].attackerId !== b[i].attackerId ||
          a[i].defenderId !== b[i].defenderId ||
          a[i].warScore !== b[i].warScore ||
          a[i].totalWar !== b[i].totalWar
        ) return false;
      }
      return true;
    }
  );
  const treaties = useWorldHudSelector(
    (s) => s.treaties,
    (a, b) => a === b || (Boolean(a && b) && a.length === b.length && a[0]?.title === b[0]?.title)
  );
  const relations = useWorldHudSelector(
    (s) => s.relations,
    (a, b) => {
      if (a === b) return true;
      if (!a || !b || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) {
        if (
          a[i].s1Id !== b[i].s1Id ||
          a[i].s2Id !== b[i].s2Id ||
          a[i].status !== b[i].status ||
          a[i].score !== b[i].score ||
          a[i].sanctioned !== b[i].sanctioned ||
          a[i].s1Warheads !== b[i].s1Warheads ||
          a[i].s2Warheads !== b[i].s2Warheads
        ) return false;
      }
      return true;
    }
  );
  const diplomaticHistory = useWorldHudSelector(
    (s) => s.diplomaticHistory,
    (a, b) =>
      a === b ||
      (Boolean(a && b) &&
        a.length === b.length &&
        a[0]?.tick === b[0]?.tick &&
        a[0]?.title === b[0]?.title)
  );
  const chronicleEntries = useWorldHudSelector(
    (s) => s.chronicleEntries,
    (a, b) =>
      a === b ||
      (Boolean(a && b) &&
        a.length === b.length &&
        a[0]?.id === b[0]?.id &&
        a[0]?.tick === b[0]?.tick)
  );
  const activeCrises = useWorldHudSelector(
    (s) => s.activeCrises,
    (a, b) =>
      a === b ||
      (Boolean(a && b) &&
        a.length === b.length &&
        a[0]?.instanceId === b[0]?.instanceId &&
        a[0]?.countermeasured === b[0]?.countermeasured)
  );
  const dramaHeadlines = useWorldHudSelector(
    (s) => s.dramaHeadlines,
    (a, b) =>
      a === b ||
      (Boolean(a && b) &&
        a.length === b.length &&
        (a[a.length - 1]?.id ?? 0) === (b[b.length - 1]?.id ?? 0))
  );
  const activeClashCount = useWorldHudSelector((s) => s.activeClashCount);

  const notificationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scenarioToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const simEventCleanupRef = useRef<(() => void) | null>(null);

  const showNotification = useCallback((msg: string) => {
    setNotification(msg);
    if (notificationTimeoutRef.current) {
      clearTimeout(notificationTimeoutRef.current);
    }
    notificationTimeoutRef.current = setTimeout(() => {
      setNotification(null);
    }, 2500);
  }, []);

  const addChronicleEntry = useCallback((entry: string) => {
    setChronicleEvents((prev) => [entry, ...prev.slice(0, 24)]);
  }, []);

  const attachSimEventListeners = useCallback(
    (targetSim: any): (() => void) => {
      if (!targetSim?.eventBus) return () => {};

      const handleAgentCreated = (e: any) => {
        const name = e.name || `Citizen #${e.agentId}`;
        if (e.reason === 'divine') {
          addChronicleEntry(`✨ Pioneer: ${name} appeared in the realm.`);
        } else {
          addChronicleEntry(`👶 Newborn: ${name} entered the world.`);
        }
      };

      const handleAgentDied = (e: any) => {
        const name = e.name || `Citizen #${e.agentId}`;
        addChronicleEntry(
          `🕊️ Death: ${name} passed away at age ${e.age || 'natural'} (${e.cause || 'natural'}).`
        );
      };

      const handleConstruction = (e: any) => {
        addChronicleEntry(`🏛️ Building completed: ${e.buildingType} at (${e.x}, ${e.y})!`);
      };

      const handleBlueprint = (e: any) => {
        addChronicleEntry(`📐 New blueprint: ${e.type} planned in ${e.settlementName || 'society'}.`);
      };

      const handleDiplomatic = (e: any) => {
        addChronicleEntry(`${e.title}: ${e.description}`);
        showNotification(e.title);
        if (gameScreenRef.current === 'playing') {
          if (e.kind === 'war' || e.type === 'war') {
            soundManager.playWarHorn();
            rendererRef.current?.triggerScreenShake?.(0.32);
          } else if (e.kind === 'peace' || e.kind === 'alliance' || e.type === 'peace' || e.type === 'alliance') {
            soundManager.playPeaceBell();
          }
        }
      };

      const handleWarband = (e: any) => {
        addChronicleEntry(`🛡️ ${e.settlementName} mobilized a ${e.role} warband of ${e.size} warriors!`);
      };

      const handlePlundered = (e: any) => {
        if (e.mode === 'capture') return;
        addChronicleEntry(`🔥 ${e.attackerName} sacked ${e.defenderName} and plundered stockpiles!`);
        showNotification(`🔥 ${e.attackerName} sacked ${e.defenderName}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playSabotage();
          rendererRef.current?.triggerScreenShake?.(0.26);
        }
      };

      const handleSettlementAnnexed = (e: any) => {
        addChronicleEntry(`🏛️ ${e.victorName} captured ${e.defeatedName} intact!`);
        showNotification(`🏛️ ${e.victorName} captured ${e.defeatedName}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playPeaceBell();
        }
      };

      const handleAgeAdvanced = (e: any) => {
        addChronicleEntry(`🌟 Age Advancement: ${e.settlementName} stepped into the ${e.age}!`);
        showNotification(`🌟 ${e.settlementName} advanced to ${e.icon || ''} ${e.age}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playEraDawn();
        }
        const eraId = Number(e.ageId || 1);
        const isWorldFirst = eraId >= 2 && eraId > highestBannerEraRef.current;
        if (isWorldFirst || eraId >= 10) {
          if (eraId > highestBannerEraRef.current) {
            highestBannerEraRef.current = eraId;
          }
          const s = targetSim.settlementSystem?.settlements?.get?.(e.settlementId);
          const cfg = getAgeConfigById(eraId);
          const tickVal = Number(e.tick ?? targetSim.clock?.tick ?? 0);
          setCelebrationQueue((prev) => [
            ...prev.slice(-4),
            {
              id: `epoch_${eraId}_${e.settlementId}_${tickVal}`,
              kind: 'epoch',
              title: `${e.settlementName} entered ${e.age}`,
              subtitle:
                eraId >= 10
                  ? 'Orbital & Space Age reached across the realm. Humanity steps beyond the horizon.'
                  : cfg?.description || `A world-first breakthrough into Epoch ${eraId}.`,
              kicker: eraId >= 10 ? 'Final Epoch Reached' : `World-First Epoch ${eraId}`,
              icon: e.icon || cfg?.icon || '🌟',
              accentColor: cfg?.color || '#fbbf24',
              settlementId: e.settlementId,
              settlementName: e.settlementName,
              x: s?.center?.x ?? null,
              y: s?.center?.y ?? null,
              eraId,
              year: Math.floor(tickVal / 400) + 1,
              isSpaceAge: eraId >= 10,
            },
          ]);
          if (eraId >= 10 && !spaceSummaryShownRef.current && gameScreenRef.current === 'playing') {
            spaceSummaryShownRef.current = true;
            setSummaryOpen(true);
          }
        }
      };

      const handleMonumentSurveyed = (e: any) => {
        addChronicleEntry(`🏛️ Great Wonder: Foundation laid for ${e.monumentName} in ${e.settlementName}!`);
        showNotification(`🏛️ ${e.settlementName} began ${e.monumentName}!`);
      };

      const handleWeatherChanged = (e: any) => {
        addChronicleEntry(`🌤️ Weather Shift: ${e.icon || ''} ${e.name} has settled across the world.`);
      };

      const handleLightning = (e: any) => {
        if (!e.manual) {
          addChronicleEntry(`⚡ Thunderclap! Lightning struck at (${e.x}, ${e.y}).`);
        }
      };

      const handleSuccessionCrisis = (e: any) => {
        addChronicleEntry(
          `👑 Succession Crisis in ${e.settlementName || 'a realm'}: ${e.claimantName} challenges ${e.monarchName || 'the crown'}!`
        );
        showNotification(`👑 Civil War in ${e.settlementName || 'a realm'}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playSabotage();
        }
      };

      const handleCrownUsurped = (e: any) => {
        addChronicleEntry(`👑 Usurpation! ${e.usurperName} seized the throne of ${e.settlementName}!`);
        showNotification(`👑 ${e.usurperName} seized ${e.settlementName}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playCoronation();
          rendererRef.current?.triggerScreenShake?.(0.26);
        }
      };

      const handleRebellionCrushed = (e: any) => {
        addChronicleEntry(`🛡️ Loyalists crushed the claimant uprising in ${e.settlementName}.`);
        showNotification(`🛡️ Rebellion crushed in ${e.settlementName}`);
      };

      const handleAmphibiousLaunch = (e: any) => {
        addChronicleEntry(
          `⛵ ${e.settlementName} launched an amphibious raid of ${e.size} warriors toward ${e.targetSettlementName || 'enemy shores'}!`
        );
        showNotification(`⛵ ${e.settlementName} launched amphibious raid!`);
      };

      const handleAmphibiousLanding = (e: any) => {
        addChronicleEntry(
          `⚔️ ${e.settlementName} raiders stormed ashore at (${Math.round(e.x || 0)}, ${Math.round(e.y || 0)})!`
        );
      };

      const handleBargeTrade = (e: any) => {
        addChronicleEntry(`⛴️ River barge delivered ${e.amount} ${e.resource} from ${e.from} to ${e.to}.`);
      };

      const handleWarshipCommissioned = (e: any) => {
        addChronicleEntry(`⚓ ${e.settlementName || 'A harbor'} commissioned ${e.name || e.vesselClass || 'a warship'}!`);
      };

      const handleNavalBattle = (e: any) => {
        addChronicleEntry(`⛵ Naval clash: ${e.attackerName || 'Warship'} engaged ${e.defenderName || 'an enemy ship'}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playBroadside();
        }
      };

      const handleVesselSunk = (e: any) => {
        const lootNote = e.cargoLost > 0 ? ` (${e.cargoLost} cargo lost)` : '';
        addChronicleEntry(`💥 Naval Victory: ${e.killerName || 'Warship'} sank ${e.victimName || 'enemy vessel'}${lootNote}!`);
        showNotification(`💥 ${e.killerName || 'Warship'} sank ${e.victimName || 'enemy ship'}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playBroadside();
          rendererRef.current?.triggerScreenShake?.(0.24);
        }
      };

      const handleSettlementsMerged = (e: any) => {
        addChronicleEntry(
          `🌆 Grand Civic Union: ${e.secondaryName} united into ${e.primaryName} (${e.tier}, Pop ${e.population})!`
        );
        showNotification(`🌆 ${e.secondaryName} united into ${e.primaryName}!`);
      };

      const handleNuclearStrike = (e: any) => {
        addChronicleEntry(
          `☢️ NUCLEAR STRIKE! ${e.attackerName || 'Atomic Power'} hit ${e.targetName || 'frontier'} (${e.casualties || e.deaths || 0} dead, ${e.buildingsRuined || 0} ruined) — Why: ${e.reason || 'Escalation'}.`
        );
        showNotification(`☢️ Nuclear strike on ${e.targetName || 'target'}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playNuke();
          rendererRef.current?.triggerScreenShake?.(0.95);
        }
      };

      const handleNuclearWarheadBuilt = (e: any) => {
        addChronicleEntry(`☢️ ${e.settlementName || 'A power'} assembled Nuclear Warhead #${e.warheads || 1}.`);
        showNotification(`☢️ ${e.settlementName || 'A power'} armed a Nuclear Warhead!`);
      };

      const handleUrbanRebellion = (e: any) => {
        addChronicleEntry(`🔥 Urban Uprising in ${e.settlementName || 'a city'}${e.reason ? ` (${e.reason})` : ''}!`);
        showNotification(`🔥 Urban rebellion erupted in ${e.settlementName || 'a city'}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playSabotage();
        }
      };

      const handleSettlementCollapsed = (e: any) => {
        addChronicleEntry(`🏚️ TOTAL COLLAPSE: ${e.name || 'A city'} fell completely into ruins (${e.reason || 'devastation'}).`);
        showNotification(`🏚️ ${e.name || 'A city'} collapsed completely!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playWarHorn();
          rendererRef.current?.triggerScreenShake?.(0.55);
        }
      };

      const handleSanctionsImposed = (e: any) => {
        addChronicleEntry(
          `🚫 ${e.fromName || 'A realm'} imposed trade sanctions on ${e.targetName || 'a rival'} — ${e.reason || 'border friction'}.`
        );
      };

      const handleUltimatumIssued = (e: any) => {
        addChronicleEntry(
          `📜 Ultimatum: ${e.fromName || 'A power'} demanded ${String(e.demand || 'tribute').replace(/_/g, ' ')} from ${e.targetName || 'a neighbor'} (${e.outcome || 'rejected'}).`
        );
      };

      const handleEspionageOp = (e: any) => {
        addChronicleEntry(`🕵️ ${e.title || 'Covert Op'}: ${e.what || ''}`);
        if (e.detected || e.success) {
          showNotification(`🕵️ ${e.title || 'Covert Operation'}`);
          if (gameScreenRef.current === 'playing') {
            soundManager.playSabotage();
          }
        }
      };

      const handleGuildFounded = (e: any) => {
        addChronicleEntry(`🏛️ Guild Charter: ${e.guildName || 'Guild'} established in ${e.settlementName || 'a realm'}.`);
      };

      const handleWonderStage = (e: any) => {
        addChronicleEntry(`🏗️ Wonder Stage ${e.stage}/${e.maxStage}: ${e.settlementName} advanced ${e.wonderName}!`);
      };

      const handleWonderCompleted = (e: any) => {
        addChronicleEntry(`🏆 Great Wonder Completed: ${e.settlementName} finished ${e.wonderName} (${e.buffLabel})!`);
        showNotification(`🏆 ${e.settlementName} completed ${e.wonderName}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playEraDawn();
        }
        const s = targetSim.settlementSystem?.settlements?.get?.(e.settlementId);
        const wonderDef = e.wonderKey ? (WONDER_CATALOG as any)[e.wonderKey] : null;
        const tickVal = Number(e.tick ?? targetSim.clock?.tick ?? 0);
        setCelebrationQueue((prev) => [
          ...prev.slice(-4),
          {
            id: `wonder_${e.wonderKey || e.wonderName}_${e.settlementId}_${tickVal}`,
            kind: 'wonder',
            title: `${e.wonderName} Completed`,
            subtitle: `${e.settlementName} finished all construction stages of this Great Wonder.`,
            kicker: 'Great Wonder Completed',
            icon: wonderDef?.icon || '🏛️',
            accentColor: '#fbbf24',
            settlementId: e.settlementId,
            settlementName: e.settlementName,
            x: s?.center?.x ?? null,
            y: s?.center?.y ?? null,
            year: Math.floor(tickVal / 400) + 1,
            buffLabel: e.buffLabel,
          },
        ]);
      };

      const handleFortificationsBuilt = (e: any) => {
        addChronicleEntry(
          `🧱 ${e.settlementName || 'A city'} raised ${e.tierName || 'perimeter fortifications'} (${e.segmentsCount || 0} walls, ${e.towersCount || 0} watchtowers).`
        );
        if (gameScreenRef.current === 'playing') {
          soundManager.playUpgrade();
        }
      };

      const handleWallBreached = (e: any) => {
        addChronicleEntry(
          `💥 ${e.attackerName || 'Besiegers'} breached ${e.settlementName || 'a city'}'s ${e.wasGate ? 'gatehouse' : 'wall'} at (${e.x}, ${e.y})!`
        );
        showNotification(`💥 Wall breached at ${e.settlementName || 'the frontier'}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playSabotage();
          rendererRef.current?.triggerScreenShake?.(0.42);
        }
      };

      const handleBuildingUpgraded = (e: any) => {
        addChronicleEntry(`🏛️ ${e.settlementName || 'A realm'} upgraded ${e.levelTitle || e.buildingType} to Lv ${e.level}!`);
        if (e.byPlayer) {
          showNotification(`⬆️ Upgraded to ${e.levelTitle || `Lv ${e.level}`}!`);
        }
        if (gameScreenRef.current === 'playing') {
          soundManager.playUpgrade();
        }
      };

      const handleDisasterStruck = (e: any) => {
        const label = e.kind === 'flood' ? '🌊 Valley Flood' : e.kind === 'blizzard' ? '🌨️ Winter Blizzard' : '🌋 Earthquake';
        addChronicleEntry(`${label} struck at (${e.x}, ${e.y})!`);
        if (!e.manual) {
          showNotification(`${label} struck the realm!`);
          const tickVal = Number(e.tick ?? targetSim.clock?.tick ?? 0);
          const firstSid = Array.isArray(e.struckSettlementIds) ? e.struckSettlementIds[0] : null;
          const firstSt = firstSid != null ? targetSim.settlementSystem?.settlements?.get?.(firstSid) : null;
          setHeadlineQueue((prev) => [
            ...prev.slice(-7),
            {
              id: -(tickVal * 10 + 1),
              tick: tickVal,
              year: Math.floor(tickVal / 400) + 1,
              icon: e.kind === 'flood' ? '🌊' : e.kind === 'blizzard' ? '🌨️' : '🌋',
              categoryLabel: 'Natural Cataclysm',
              title: `${label} struck ${firstSt?.name ? `near ${firstSt.name}` : `(${e.x}, ${e.y})`}!`,
              tone: 'crimson',
              x: e.x ?? null,
              y: e.y ?? null,
              settlementId: firstSid ?? null,
              settlementName: firstSt?.name ?? null,
            },
          ]);
        }
        if (gameScreenRef.current === 'playing') {
          if (e.kind === 'flood' || e.kind === 'blizzard') {
            soundManager.playRain();
          } else {
            soundManager.playThunder();
          }
          rendererRef.current?.triggerScreenShake?.(e.kind === 'earthquake' ? 0.72 : 0.3);
        }
      };

      const handleRefugeeArrived = (e: any) => {
        const fromName = e.fromSettlementName || e.fromName || 'a neighbor';
        const toName = e.toSettlementName || e.toName || 'a shrinking town';
        const packParts = [];
        if (e.packFood > 0) packParts.push(`+${e.packFood} food`);
        if (e.packWood > 0) packParts.push(`+${e.packWood} wood`);
        const supplyText = packParts.length > 0 ? ` with ${packParts.join(', ')} relief supplies` : '';
        const modeText = e.sanctuary
          ? 'sought wartime sanctuary in'
          : e.disasterRecovery
            ? 'rallied to rebuild'
            : 'resettled';
        addChronicleEntry(
          `🧭 ${e.count || 1} settler${(e.count || 1) > 1 ? 's' : ''} departed ${fromName} and ${modeText} ${toName}${supplyText}.`
        );
      };

      const handleFestivalCelebrated = (e: any) => {
        addChronicleEntry(`${e.icon || '🎉'} ${e.settlementName || 'A town'} celebrated the ${e.title || 'Seasonal Festival'}!`);
      };

      const handleCoalitionRelief = (e: any) => {
        addChronicleEntry(
          `🛡️ Coalition Relief: ${e.helperName || 'An ally'} marched to defend ${e.allyName || 'its partner'} against ${e.enemyName || 'an invader'}!`
        );
        showNotification(`🛡️ ${e.helperName || 'Ally'} marched to relieve ${e.allyName || 'coalition partner'}!`);
      };

      const handleCoalitionResolved = (e: any) => {
        addChronicleEntry(
          `🕊️ Coalition Triumph: ${e.s1Name} & ${e.s2Name} affirmed an Enduring Alliance after outlasting ${e.enemyName}.`
        );
      };

      const handleDisasterRelief = (e: any) => {
        const cargoParts = [];
        if (e.food > 0) cargoParts.push(`${e.food} food`);
        if (e.wood > 0) cargoParts.push(`${e.wood} wood`);
        const cargo = cargoParts.length > 0 ? cargoParts.join(' & ') : 'aid';
        addChronicleEntry(
          `🚚 Disaster Relief: ${e.helperName} dispatched ${cargo} to ${e.victimName} after the ${e.disasterKind || 'cataclysm'}.`
        );
        showNotification(`🚚 ${e.helperName} sent ${cargo} relief to ${e.victimName}!`);
      };

      const handleGoldenAgeStarted = (e: any) => {
        addChronicleEntry(
          `✨ Cultural Golden Age: ${e.settlementName || 'A realm'} entered a ${e.prestigeTier || 'Flourishing'} Golden Age!`
        );
        showNotification(`✨ ${e.settlementName || 'A realm'} entered a Cultural Golden Age!`);
      };

      const handleFestivalTradeFair = (e: any) => {
        if (e.commodity && e.amount > 0) {
          addChronicleEntry(`⚖️ Festival Trade Fair: ${e.hostName} & ${e.partnerName} exchanged ${e.amount} ${e.commodity}.`);
        }
      };

      const handleCrisisStarted = (e: any) => {
        addChronicleEntry(`${e.icon || '⚠️'} Era Crisis: ${e.name} struck ${e.settlementName || 'the realm'}!`);
        showNotification(`${e.icon || '⚠️'} Era Crisis: ${e.name}!`);
      };

      const handleCrisisCountermeasure = (e: any) => {
        addChronicleEntry(`🛡️ Countermeasure: ${e.settlementName || 'A realm'} mobilized against ${e.name}.`);
        showNotification(`🛡️ Countermeasure active against ${e.name}!`);
      };

      const handleCrisisResolved = (e: any) => {
        addChronicleEntry(`🌤️ Crisis Resolved: ${e.name} has ended.`);
      };

      const handleGovernmentChanged = (e: any) => {
        if (e.byPlayer) {
          addChronicleEntry(`${e.icon || '⚖️'} Reform: ${e.settlementName} adopted ${e.governmentName}.`);
        }
      };

      const handleLawEnacted = (e: any) => {
        if (e.byPlayer) {
          addChronicleEntry(`📜 Decree: ${e.settlementName} enacted ${e.lawName}.`);
        }
      };

      const handleDynastyFounded = (e: any) => {
        addChronicleEntry(`🏰 House ${e.houseName} founded in ${e.settlementName} by ${e.monarchName}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playCoronation();
        }
      };

      const handleCoronation = (e: any) => {
        addChronicleEntry(`👑 Coronation: ${e.monarchName} of ${e.houseName || 'Royal House'} crowned in ${e.settlementName}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playCoronation();
        }
      };

      const handleGreatFigureEmerged = (e: any) => {
        addChronicleEntry(`⭐ Great Figure: ${e.name} hailed as ${e.title} (${e.discipline}) in ${e.settlementName}!`);
        showNotification(`⭐ ${e.name} hailed as ${e.title}!`);
        if (gameScreenRef.current === 'playing') {
          soundManager.playEraDawn();
        }
      };

      const handleCouncilSession = (e: any) => {
        const outcome = e.passed ? `${e.ayes}-${e.nays} Aye` : `${e.ayes}-${e.nays} Nay`;
        addChronicleEntry(
          `${e.icon || e.councilIcon || '⚖️'} ${e.settlementName}: ${e.councilName || 'Council'} voted on ${e.decreeTitle} (${outcome}).`
        );
        if (e.passed && e.kind === 'vote_of_no_confidence') {
          showNotification(`⚠️ Vote of No Confidence passed in ${e.settlementName}!`);
        }
      };

      const handleRegimeCoup = (e: any) => {
        addChronicleEntry(
          `🦅 Coup in ${e.settlementName}: ${e.title || 'Marshal'} ${e.coupLeaderName} seized power (${e.newGovernmentName || 'Dictatorship'}).`
        );
        showNotification(`🦅 Regime Coup in ${e.settlementName}!`);
      };

      const handleRevolutionOccurred = (e: any) => {
        addChronicleEntry(
          `🔥 Revolution in ${e.settlementName}: ${e.leaderName} proclaimed ${e.newGovernmentName || e.kind}!`
        );
        showNotification(`🔥 ${e.settlementName} proclaimed ${e.newGovernmentName || e.kind}!`);
      };

      const handleVassalRebellion = (e: any) => {
        addChronicleEntry(
          `🚩 Vassal Rebellion: ${e.vassalName} rose up against overlord ${e.overlordName}!`
        );
        showNotification(`🚩 ${e.vassalName} rebelled against ${e.overlordName}!`);
      };

      const bindings: Array<[string, (e: any) => void]> = [
        ['AGENT_CREATED', handleAgentCreated],
        ['AGENT_DIED', handleAgentDied],
        ['CONSTRUCTION_COMPLETED', handleConstruction],
        ['BLUEPRINT_PLACED', handleBlueprint],
        ['DIPLOMATIC_EVENT', handleDiplomatic],
        ['WARBAND_MOBILIZED', handleWarband],
        ['SETTLEMENT_PLUNDERED', handlePlundered],
        ['SETTLEMENT_ANNEXED', handleSettlementAnnexed],
        ['CIVILIZATION_AGE_ADVANCED', handleAgeAdvanced],
        ['MONUMENT_SURVEYED', handleMonumentSurveyed],
        ['WEATHER_CHANGED', handleWeatherChanged],
        ['LIGHTNING_STRIKE', handleLightning],
        ['SUCCESSION_CRISIS_STARTED', handleSuccessionCrisis],
        ['CROWN_USURPED', handleCrownUsurped],
        ['REBELLION_CRUSHED', handleRebellionCrushed],
        ['AMPHIBIOUS_RAID_LAUNCHED', handleAmphibiousLaunch],
        ['AMPHIBIOUS_LANDING', handleAmphibiousLanding],
        ['BARGE_TRADE_COMPLETED', handleBargeTrade],
        ['WARSHIP_COMMISSIONED', handleWarshipCommissioned],
        ['NAVAL_BATTLE', handleNavalBattle],
        ['VESSEL_SUNK', handleVesselSunk],
        ['SETTLEMENTS_MERGED', handleSettlementsMerged],
        ['NUCLEAR_STRIKE', handleNuclearStrike],
        ['NUCLEAR_WARHEAD_BUILT', handleNuclearWarheadBuilt],
        ['URBAN_REBELLION', handleUrbanRebellion],
        ['SETTLEMENT_COLLAPSED', handleSettlementCollapsed],
        ['SANCTIONS_IMPOSED', handleSanctionsImposed],
        ['ULTIMATUM_ISSUED', handleUltimatumIssued],
        ['ESPIONAGE_OPERATION', handleEspionageOp],
        ['GUILD_FOUNDED', handleGuildFounded],
        ['WONDER_STAGE_COMPLETED', handleWonderStage],
        ['WONDER_COMPLETED', handleWonderCompleted],
        ['FORTIFICATIONS_BUILT', handleFortificationsBuilt],
        ['WALL_BREACHED', handleWallBreached],
        ['BUILDING_UPGRADED', handleBuildingUpgraded],
        ['DISASTER_STRUCK', handleDisasterStruck],
        ['REFUGEE_ARRIVED', handleRefugeeArrived],
        ['FESTIVAL_CELEBRATED', handleFestivalCelebrated],
        ['COALITION_RELIEF', handleCoalitionRelief],
        ['COALITION_RESOLVED', handleCoalitionResolved],
        ['DISASTER_RELIEF', handleDisasterRelief],
        ['GOLDEN_AGE_STARTED', handleGoldenAgeStarted],
        ['FESTIVAL_TRADE_FAIR', handleFestivalTradeFair],
        ['CRISIS_STARTED', handleCrisisStarted],
        ['CRISIS_COUNTERMEASURE', handleCrisisCountermeasure],
        ['CRISIS_RESOLVED', handleCrisisResolved],
        ['GOVERNMENT_CHANGED', handleGovernmentChanged],
        ['LAW_ENACTED', handleLawEnacted],
        ['DYNASTY_FOUNDED', handleDynastyFounded],
        ['CORONATION', handleCoronation],
        ['GREAT_FIGURE_EMERGED', handleGreatFigureEmerged],
        ['COUNCIL_SESSION', handleCouncilSession],
        ['REGIME_COUP', handleRegimeCoup],
        ['REVOLUTION_OCCURRED', handleRevolutionOccurred],
        ['VASSAL_REBELLION', handleVassalRebellion],
      ];

      for (const [evName, fn] of bindings) {
        targetSim.eventBus.on(evName, fn);
      }

      return () => {
        for (const [evName, fn] of bindings) {
          targetSim.eventBus?.off?.(evName, fn);
        }
      };
    },
    [addChronicleEntry, showNotification]
  );

  useEffect(() => {
    document.body.dataset.screen = gameScreen;
  }, [gameScreen]);

  useEffect(() => {
    document.body.dataset.modalOpen = civilizationOpen || helpOpen || summaryOpen ? 'true' : 'false';
  }, [civilizationOpen, helpOpen, summaryOpen]);

  useEffect(() => {
    let active = true;
    void readSavedWorldMetaFromStorage().then((meta) => {
      if (active && meta) setSavedMeta(meta);
    });
    return () => {
      active = false;
    };
  }, []);

  const activeCelebration = celebrationQueue[0] ?? null;
  const activeCelebrationId = activeCelebration?.id ?? null;
  useEffect(() => {
    if (!activeCelebrationId) return;
    const timer = setTimeout(() => {
      setCelebrationQueue((prev) => prev.slice(1));
    }, 7000);
    return () => clearTimeout(timer);
  }, [activeCelebrationId]);

  useEffect(() => {
    if (!Array.isArray(dramaHeadlines) || dramaHeadlines.length === 0) return;
    const maxId = dramaHeadlines[dramaHeadlines.length - 1].id;
    if (!primedHeadlinesRef.current) {
      primedHeadlinesRef.current = true;
      lastSeenHeadlineIdRef.current = maxId;
      return;
    }
    const fresh = dramaHeadlines.filter((h) => h.id > lastSeenHeadlineIdRef.current);
    if (fresh.length === 0) return;
    lastSeenHeadlineIdRef.current = maxId;
    setHeadlineQueue((prev) => [...prev, ...fresh].slice(-8));
  }, [dramaHeadlines]);

  const activeHeadline = headlineQueue[0] ?? null;
  const activeHeadlineId = activeHeadline?.id ?? null;
  useEffect(() => {
    if (activeHeadlineId == null || headlinePaused || Boolean(activeCelebrationId)) return;
    const timer = setTimeout(() => {
      setHeadlineQueue((prev) => prev.slice(1));
    }, 5500);
    return () => clearTimeout(timer);
  }, [activeHeadlineId, headlinePaused, activeCelebrationId]);

  // Initialize simulation (offloaded to Web Worker when available) and 60 FPS renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    let cancelled = false;
    const activeScenario = pendingScenarioRef.current;
    const activeCfg = pendingWorldConfigRef.current;
    const numericSeed = resolveNumericSeed(activeCfg.seedInput);
    const resolvedSeedLabel = activeCfg.seedInput.trim() || String(numericSeed);
    const configuredMaxAgents = activeCfg.maxAgents ?? 500;

    const useWorker = typeof Worker !== 'undefined';
    const proxy = useWorker ? new WorkerSimulationProxy() : null;
    const sim: any =
      proxy ||
      new Simulation(numericSeed, activeCfg.width || 160, activeCfg.height || 160, {
        scenario: activeScenario,
        maxAgents: configuredMaxAgents,
        worldConfig: {
          seedInput: resolvedSeedLabel,
          terrainProfile: activeCfg.terrainProfile,
          resourceRichness: activeCfg.resourceRichness,
          startingSettlements: activeCfg.startingSettlements,
          startingEpoch: activeCfg.startingEpoch ?? 1,
          maxAgents: configuredMaxAgents,
          disastersEnabled: activeCfg.disastersEnabled,
        },
      });
    simRef.current = sim;

    if (scenarioToastTimerRef.current) {
      clearTimeout(scenarioToastTimerRef.current);
      scenarioToastTimerRef.current = null;
    }
    if (gameScreenRef.current === 'playing') {
      const epochNum = activeScenario === 'modern_nuclear' ? 8 : (activeCfg.startingEpoch ?? 1);
      const epochMeta = getAgeConfigById(epochNum);
      const curatedMeta = CURATED_SCENARIOS.find((s) => s.id === activeScenario);
      scenarioToastTimerRef.current = setTimeout(() => {
        scenarioToastTimerRef.current = null;
        showNotification(
          activeScenario === 'modern_nuclear'
            ? '☢️ Epoch 8: Atomic Total War — Armies & atomic arsenals mobilized!'
            : curatedMeta && curatedMeta.id !== 'warring'
              ? `${curatedMeta.icon} ${curatedMeta.name} (${epochMeta.name}) — Civilizations awakened!`
              : `${epochMeta.icon} Epoch ${epochMeta.id}: ${epochMeta.name} — Civilizations awakened!`
        );
      }, 350);
    }

    const renderer = new CanvasRenderer(canvas, sim.world, sim);
    renderer.hudTopOffset = window.innerWidth < 960 ? 96 : 12;
    renderer.setMapOverlayMode?.('standard');
    setMapOverlayMode('standard');
    rendererRef.current = renderer;

    const interaction = new Interaction(sim, renderer);
    interactionRef.current = interaction;

    setSimInstance(sim);
    setRendererInstance(renderer);

    const centerOnWorldTarget = (targetSim: any) => {
      const af = targetSim.agentsFrame;
      if (af && af.count > 0) {
        renderer.centerOn(af.x[0], af.y[0], 14, true);
        return;
      }
      if (targetSim.agents?.length > 0) {
        renderer.centerOn(targetSim.agents[0].x, targetSim.agents[0].y, 14, true);
        return;
      }
      const firstSet = targetSim.settlementSystem?.settlements?.values?.()?.next?.()?.value;
      if (firstSet?.center) {
        renderer.centerOn(firstSet.center.x, firstSet.center.y, 14, true);
      }
    };

    if (!proxy) {
      centerOnWorldTarget(sim);
    }

    // Reset React HUD state and store cleanly for fresh world initialization
    const initEpoch = activeScenario === 'modern_nuclear' ? 8 : (activeCfg.startingEpoch ?? 1);
    highestBannerEraRef.current = initEpoch;
    spaceSummaryShownRef.current = initEpoch >= 10;
    setCelebrationQueue([]);
    setHeadlineQueue([]);
    setHeadlinePaused(false);
    lastSeenHeadlineIdRef.current = 0;
    primedHeadlinesRef.current = false;
    setSummaryOpen(false);
    setCurrentTool('inspect');
    setChronicleEvents([
      `World awakened with ${activeCfg.width}×${activeCfg.height} ${activeCfg.terrainProfile} terrain (Seed: ${resolvedSeedLabel}).`,
    ]);
    resetWorldHudSnapshot();
    if (!proxy) {
      publishWorldHudSnapshot(buildWorldHudSnapshot(sim, societiesOpenRef.current, diplomacyOpenRef.current));
    }

    // Set initial tool
    interaction.setTool('inspect');

    // Attach simulation event bus listeners onto current simulation
    simEventCleanupRef.current?.();
    simEventCleanupRef.current = attachSimEventListeners(sim);

    let inspectRefreshInflight = false;
    const handleWorkerHudSnapshot = (snap: any) => {
      if (cancelled || !snap) return;
      publishWorldHudSnapshot(snap);

      if (rendererRef.current) {
        const rFollow =
          rendererRef.current.followTarget ??
          (rendererRef.current.followAgentId != null
            ? { kind: 'agent' as const, id: rendererRef.current.followAgentId }
            : null);
        const rFollowAgentId = rFollow?.kind === 'agent' ? (rFollow.id as number) : null;
        setFollowAgentId((prev) => (prev === rFollowAgentId ? prev : rFollowAgentId));
        setFollowTarget((prev) => {
          if (!prev && !rFollow) return prev;
          if (prev && rFollow && prev.kind === rFollow.kind && prev.id === rFollow.id) return prev;
          return rFollow;
        });
      }

      const curInspect = inspectedEntityRef.current;
      if (curInspect !== null && proxy && !inspectRefreshInflight && gameScreenRef.current === 'playing') {
        inspectRefreshInflight = true;
        void proxy
          .refreshInspectAsync(curInspect)
          .then((refreshed) => {
            if (!cancelled && refreshed && inspectedEntityRef.current?.entity?.id === curInspect.entity?.id) {
              setInspectedEntity(refreshed);
            }
          })
          .catch(() => {})
          .finally(() => {
            inspectRefreshInflight = false;
          });
      }

      const settlementsMap = sim.settlementSystem?.settlements;
      let eraSum = 0;
      let eraCnt = 0;
      if (settlementsMap && sim.civilizationAgeSystem) {
        for (const st of settlementsMap.values()) {
          const stEra = sim.civilizationAgeSystem.getSettlementAge?.(st.id)?.ageId;
          if (stEra) {
            eraSum += stEra;
            eraCnt++;
          }
        }
      }
      soundManager.updateAmbientState({
        isPlaying: gameScreenRef.current === 'playing',
        isPaused: (snap.speed ?? 0) <= 0,
        hasWar: (snap.wars?.length || 0) > 0,
        totalPop: snap.agentCount || 0,
        avgEra: eraCnt > 0 ? eraSum / eraCnt : 1,
        zoom: rendererRef.current?.camera?.zoom ?? 14,
      });
    };

    const unsubHud = proxy ? proxy.onHudSnapshot(handleWorkerHudSnapshot) : null;

    if (proxy) {
      proxy.setHudSubscriptions(societiesOpenRef.current, diplomacyOpenRef.current);
      void proxy
        .initWorld({
          seed: numericSeed,
          width: activeCfg.width || 160,
          height: activeCfg.height || 160,
          options: {
            scenario: activeScenario,
            maxAgents: configuredMaxAgents,
            worldConfig: {
              seedInput: resolvedSeedLabel,
              terrainProfile: activeCfg.terrainProfile,
              resourceRichness: activeCfg.resourceRichness,
              startingSettlements: activeCfg.startingSettlements,
              startingEpoch: activeCfg.startingEpoch ?? 1,
              maxAgents: configuredMaxAgents,
              disastersEnabled: activeCfg.disastersEnabled,
            },
          },
          playing: gameScreenRef.current === 'playing',
          speed: 1,
        })
        .then(() => {
          if (cancelled || simRef.current !== proxy) return;
          renderer.setWorldAndSimulation(proxy.world, proxy);
          centerOnWorldTarget(proxy);
          setSimInstance(proxy);
          setRendererInstance(renderer);
        })
        .catch((err) => {
          if (cancelled || proxy.destroyed || err?.isWorkerTerminated) return;
          console.error('[Worker] Failed to initialize world:', err);
        });
    }

    // Typed UI store subscriptions (replacing window.dispatchEvent channels)
    const unsubInspect = subscribeEntityInspect((detail) => {
      const activeSim = simRef.current || sim;
      if (activeSim.isWorkerProxy) {
        if (!detail) {
          setInspectedEntity(null);
          setInspectorNav({ past: [], future: [] });
          return;
        }
        const current = inspectedEntityRef.current;
        const sameTarget =
          current &&
          current.kind === detail.kind &&
          current.entity?.id != null &&
          current.entity.id === detail.entity?.id;
        if (current && !sameTarget) {
          setInspectorNav((nav) => ({
            past: [...nav.past.slice(-14), current],
            future: [],
          }));
        }
        setInspectedEntity(detail);
        setMobilePanelsOpen(true);
        return;
      }

      let resolved: InspectedEntityData | null = detail;
      if (detail?.kind === 'agent' && detail.entity?.id != null) {
        resolved = buildAgentInspectPayload(activeSim, detail.entity.id, detail.entity) || detail;
      } else if (detail?.kind === 'settlement' && detail.entity?.id != null) {
        const s = activeSim.settlementSystem?.settlements.get(detail.entity.id) || detail.entity;
        resolved = buildSettlementInspectPayload(activeSim, s);
      } else if (detail?.kind === 'building' && detail.entity) {
        resolved = buildBuildingInspectPayload(activeSim, detail.entity);
      } else if (detail?.kind === 'vessel' && detail.entity) {
        resolved = buildVesselInspectPayload(activeSim, detail.entity) || detail;
      } else if (detail?.kind === 'warband' && detail.entity) {
        resolved = buildWarbandInspectPayload(activeSim, detail.entity) || detail;
      } else if (detail?.kind === 'animal' && detail.entity) {
        resolved = buildAnimalInspectPayload(activeSim, detail.entity) || detail;
      } else if (detail?.kind === 'train' && detail.entity) {
        resolved = buildTrainInspectPayload(activeSim, detail.entity) || detail;
      }
      if (!resolved) {
        setInspectedEntity(null);
        setInspectorNav({ past: [], future: [] });
        return;
      }
      const current = inspectedEntityRef.current;
      const sameTarget =
        current &&
        current.kind === resolved.kind &&
        current.entity?.id != null &&
        current.entity.id === resolved.entity?.id;
      if (current && !sameTarget) {
        setInspectorNav((nav) => ({
          past: [...nav.past.slice(-14), current],
          future: [],
        }));
      }
      setInspectedEntity(resolved);
      setMobilePanelsOpen(true);
    });

    const unsubNotifications = subscribeNotifications((msg) => {
      if (msg) showNotification(msg);
    });

    // Game render loop: pure 60/120Hz smooth interpolation & drawing when Worker is active
    let lastTime = 0;
    let accumulator = 0;
    let lastUiUpdate = 0;
    let lastUiTick = -1;
    let lastUiSpeed = -1;
    let lastUiPanelsKey = '';
    let lastUiInspectKey = '';
    let animationFrameId: number;
    const TICK_RATE = 350; // ms per tick at 1x speed

    const gameLoop = (currentTime: number) => {
      if (!lastTime) lastTime = currentTime;
      const rawDelta = currentTime - lastTime;
      const frameDt = Math.min(250, Math.max(0, rawDelta));
      lastTime = currentTime;
      const activeSim = simRef.current || sim;
      const isPlaying = gameScreenRef.current === 'playing';
      const currentSpeed = isPlaying ? (activeSim.clock?.speed ?? 0) : 0;

      let tickAlpha = 1;
      if (activeSim.isWorkerProxy) {
        if (isPlaying && currentSpeed > 0 && activeSim.lastFrameReceivedAt > 0) {
          const expectedInterval =
            currentSpeed >= 16
              ? Math.max(16, activeSim.lastFrameIntervalMs || 24)
              : TICK_RATE / currentSpeed;
          const elapsed = Math.max(0, currentTime - activeSim.lastFrameReceivedAt);
          tickAlpha = Math.max(0, Math.min(1, elapsed / expectedInterval));
        }
        renderer.setFrameTiming(tickAlpha, isPlaying ? frameDt : 0, currentSpeed);
        renderer.render();
      } else {
        if (isPlaying && currentSpeed > 0) {
          const stepInterval = TICK_RATE / currentSpeed;
          accumulator += frameDt;
          const maxSteps = currentSpeed >= 8 ? 8 : currentSpeed >= 4 ? 5 : 4;
          const loopStart = performance.now();
          let steps = 0;
          while (accumulator >= stepInterval && steps < maxSteps) {
            if (steps > 0 && performance.now() - loopStart > 28) break;
            activeSim.tick();
            accumulator -= stepInterval;
            steps++;
          }
          if (accumulator >= stepInterval) {
            accumulator = stepInterval * 0.99;
          }
          tickAlpha = Math.max(0, Math.min(1, accumulator / stepInterval));
        } else {
          accumulator = 0;
        }

        renderer.setFrameTiming(tickAlpha, isPlaying ? frameDt : 0, currentSpeed);
        renderer.render();

        const tickNow = activeSim.clock?.tick ?? 0;
        const panelsKey = `${societiesOpenRef.current ? 1 : 0}_${diplomacyOpenRef.current ? 1 : 0}`;
        const curInspect = inspectedEntityRef.current;
        const inspectKey = curInspect ? `${curInspect.kind}:${curInspect.entity?.id ?? ''}` : '';
        const hudChangedWhilePaused =
          tickNow !== lastUiTick ||
          currentSpeed !== lastUiSpeed ||
          panelsKey !== lastUiPanelsKey ||
          inspectKey !== lastUiInspectKey;
        const uiIntervalMs =
          currentSpeed <= 0
            ? (hudChangedWhilePaused ? 60 : 900)
            : currentSpeed >= 8
              ? 420
              : currentSpeed >= 4
                ? 320
                : 250;

        if (isPlaying && currentTime - lastUiUpdate > uiIntervalMs) {
          lastUiTick = tickNow;
          lastUiSpeed = currentSpeed;
          lastUiPanelsKey = panelsKey;
          lastUiInspectKey = inspectKey;

          const snap = buildWorldHudSnapshot(
            activeSim,
            societiesOpenRef.current,
            diplomacyOpenRef.current
          );
          publishWorldHudSnapshot(snap);

          if (rendererRef.current) {
            const rFollow =
              rendererRef.current.followTarget ??
              (rendererRef.current.followAgentId != null
                ? { kind: 'agent' as const, id: rendererRef.current.followAgentId }
                : null);
            const rFollowAgentId = rFollow?.kind === 'agent' ? (rFollow.id as number) : null;
            setFollowAgentId((prev) => (prev === rFollowAgentId ? prev : rFollowAgentId));
            setFollowTarget((prev) => {
              if (!prev && !rFollow) return prev;
              if (prev && rFollow && prev.kind === rFollow.kind && prev.id === rFollow.id) return prev;
              return rFollow;
            });
          }

          if (curInspect !== null) {
            setInspectedEntity((currentInspect) =>
              currentInspect ? buildInspectedEntityPayload(activeSim, currentInspect) : currentInspect
            );
          }

          const settlementsMap = activeSim.settlementSystem?.settlements;
          let eraSum = 0;
          let eraCnt = 0;
          if (settlementsMap && activeSim.civilizationAgeSystem) {
            for (const st of settlementsMap.values()) {
              const stEra = activeSim.civilizationAgeSystem.getSettlementAge?.(st.id)?.ageId;
              if (stEra) {
                eraSum += stEra;
                eraCnt++;
              }
            }
          }
          soundManager.updateAmbientState({
            isPlaying: true,
            isPaused: currentSpeed <= 0,
            hasWar: (snap.wars?.length || 0) > 0,
            totalPop: snap.agentCount || 0,
            avgEra: eraCnt > 0 ? eraSum / eraCnt : 1,
            zoom: rendererRef.current?.camera?.zoom ?? 14,
          });

          lastUiUpdate = currentTime;
        }
      }

      animationFrameId = requestAnimationFrame(gameLoop);
    };

    animationFrameId = requestAnimationFrame(gameLoop);

    const handleResize = () => {
      if (canvasRef.current) {
        canvasRef.current.width = window.innerWidth;
        canvasRef.current.height = window.innerHeight;
      }
      if (rendererRef.current) {
        rendererRef.current.hudTopOffset = window.innerWidth < 960 ? 96 : 12;
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelled = true;
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
      unsubInspect();
      unsubNotifications();
      unsubHud?.();
      simEventCleanupRef.current?.();
      simEventCleanupRef.current = null;
      if (scenarioToastTimerRef.current) {
        clearTimeout(scenarioToastTimerRef.current);
        scenarioToastTimerRef.current = null;
      }
      if (notificationTimeoutRef.current) clearTimeout(notificationTimeoutRef.current);
      interaction.destroy?.();
      renderer.destroy?.();
      proxy?.destroy?.();
    };
  }, [attachSimEventListeners, showNotification, worldNonce]);

  // Action handlers
  const handleToggleView = () => {
    if (rendererRef.current) {
      const mode = rendererRef.current.toggle25D();
      setIs25D(mode);
    }
  };

  const handleCycleHeight = () => {
    if (rendererRef.current) {
      rendererRef.current.cycleHeightScale();
      const scale = rendererRef.current.camera.heightScale;
      const label =
        scale === 0.08
          ? 'Heights: Low'
          : scale === 0.22
            ? 'Heights: Gentle'
            : scale === 0.38
              ? 'Heights: Normal'
              : 'Heights: Peaks';
      setHeightScaleLabel(label);
    }
  };

  const handleSetSpeed = useCallback((nextSpeed: number) => {
    if (!simRef.current) return;
    soundManager.playClick();
    if (nextSpeed <= 0) {
      simRef.current.clock.pause();
    } else {
      simRef.current.clock.setSpeed(nextSpeed);
    }
    publishWorldHudSnapshot(buildWorldHudSnapshot(simRef.current, societiesOpenRef.current, diplomacyOpenRef.current));
  }, []);

  const handleTogglePause = () => {
    if (!simRef.current) return;
    handleSetSpeed(simRef.current.clock.speed > 0 ? 0 : 1);
  };

  const handleCycleSpeed = () => {
    if (!simRef.current) return;
    const speeds = [0.5, 1, 2, 4, 8, 16];
    const currIdx = speeds.indexOf(simRef.current.clock.speed);
    const nextIdx = (currIdx + 1) % speeds.length;
    const newSpeed = speeds[nextIdx];
    handleSetSpeed(newSpeed);
    showNotification(
      newSpeed >= 16
        ? 'Time speed set to Max (Max ticks · 60 FPS render)'
        : `Time speed set to ${newSpeed}x${
            newSpeed === 0.5 ? ' (Relaxed pace)' : newSpeed === 1 ? ' (Normal pace)' : ' (Fast forward)'
          }`
    );
  };

  const handleCenterCamera = () => {
    if (!simRef.current || !rendererRef.current) return;
    const af = simRef.current.agentsFrame;
    if (af && af.count > 0) {
      let ax = 0;
      let ay = 0;
      let aliveCnt = 0;
      for (let i = 0; i < af.count; i++) {
        if ((af.flags0[i] & 1) === 0) continue;
        ax += af.x[i];
        ay += af.y[i];
        aliveCnt++;
      }
      if (aliveCnt > 0) {
        rendererRef.current.camera.x = ax / aliveCnt;
        rendererRef.current.camera.y = ay / aliveCnt;
        rendererRef.current.camera.targetX = rendererRef.current.camera.x;
        rendererRef.current.camera.targetY = rendererRef.current.camera.y;
        rendererRef.current.camera.zoom = 18;
        rendererRef.current.camera.targetZoom = 18;
        showNotification('🎯 Camera centered on citizens!');
      }
      return;
    }
    const agents = simRef.current.agents;
    if (agents.length > 0) {
      let ax = 0,
        ay = 0;
      for (const a of agents) {
        ax += a.x;
        ay += a.y;
      }
      rendererRef.current.camera.x = ax / agents.length;
      rendererRef.current.camera.y = ay / agents.length;
      rendererRef.current.camera.zoom = 18;
      showNotification('🎯 Camera centered on citizens!');
    }
  };

  const handleSpawnResources = () => {
    if (!simRef.current || !rendererRef.current) return;
    const cx = rendererRef.current.camera.x;
    const cy = rendererRef.current.camera.y;
    if (simRef.current.isWorkerProxy) {
      void simRef.current.dispatchAction('spawnResources', { cx, cy });
      showNotification('🌱 Abundant Wood, Water & Ore sprouted across the realm!');
      return;
    }
    simRef.current.spawnAbundantBounty(cx, cy);

    for (const s of simRef.current.settlementSystem.settlements.values()) {
      if (s.center) {
        simRef.current.spawnResourceCluster(s.center.x - 3, s.center.y, 'wood', 4, 3.0);
        simRef.current.spawnResourceCluster(s.center.x + 3, s.center.y, 'ore', 4, 3.0);
        simRef.current.spawnResourceCluster(s.center.x, s.center.y + 3, 'water', 3, 2.5);
      }
    }
    showNotification('🌱 Abundant Wood, Water & Ore sprouted across the realm!');
  };

  const handleSelectTool = (tool: ToolType) => {
    setCurrentTool(tool);
    if (interactionRef.current) {
      interactionRef.current.setTool(tool);
    }
  };

  const handleNextBattle = useCallback(() => {
    if (!rendererRef.current) return;
    const res = rendererRef.current.focusNextBattle?.();
    if (res) {
      showNotification(`⚔️ Focusing: ${res.label}`);
    } else {
      showNotification('🕊️ No active battles or scars to focus on yet.');
    }
  }, [showNotification]);

  // Keyboard shortcut listener (stable single subscription)
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keyHandlerRef.current = (e: KeyboardEvent) => {
      if (gameScreenRef.current !== 'playing') {
        return;
      }
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) {
        return;
      }

      if (e.key === 'Escape') {
        setCivilizationOpen(false);
        setHelpOpen(false);
        setSummaryOpen(false);
        return;
      }
      if (e.key === 'c' || e.key === 'C') {
        if (!helpOpenRef.current && !summaryOpenRef.current) {
          setCivilizationOpen((prev) => !prev);
        }
        return;
      }
      if (civilizationOpenRef.current || helpOpenRef.current || summaryOpenRef.current) {
        if (
          e.code === 'Space' &&
          !(document.activeElement as HTMLElement | null)?.closest?.('[role="dialog"]')
        ) {
          e.preventDefault();
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePause();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
      } else if (e.key === '+' || e.key === '=') {
        rendererRef.current?.zoomBy?.(1.18);
      } else if (e.key === '-' || e.key === '_') {
        rendererRef.current?.zoomBy?.(0.85);
      } else if (e.key === '[') {
        const steps = [0, 0.5, 1, 2, 4, 8, 16];
        const curr = simRef.current?.clock?.speed ?? 1;
        const idx = Math.max(0, steps.findIndex((v) => Math.abs(v - curr) < 0.01));
        if (idx > 0) handleSetSpeed(steps[idx - 1]);
      } else if (e.key === ']') {
        const steps = [0, 0.5, 1, 2, 4, 8, 16];
        const curr = simRef.current?.clock?.speed ?? 1;
        const idx = steps.findIndex((v) => Math.abs(v - curr) < 0.01);
        if (idx >= 0 && idx < steps.length - 1) handleSetSpeed(steps[idx + 1]);
      } else if (e.key === 'w' || e.key === 'W') {
        setDiplomacyOpen((prev) => !prev);
      } else if (e.key === 'b' || e.key === 'B') {
        handleNextBattle();
      } else if (e.key === 'm' || e.key === 'M') {
        const nextLens = (rendererRef.current?.cycleMapOverlayMode?.() || 'standard') as MapOverlayMode;
        setMapOverlayMode(nextLens);
        soundManager.playClick();
      } else {
        const keyMap: { [k: string]: ToolType } = {
          '1': 'inspect',
          '2': 'spawn_agent',
          '3': 'create_food',
          '4': 'create_water',
          '5': 'create_wood',
          '6': 'create_ore',
          '7': 'build_house',
          '8': 'build_workshop',
          '9': 'build_farm',
          '0': 'bless',
        };
        if (keyMap[e.key]) {
          handleSelectTool(keyMap[e.key]);
        }
      }
    };
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handlePanTo = useCallback((x: number, y: number) => {
    if (rendererRef.current) {
      rendererRef.current.centerOn(x, y);
    }
  }, []);

  const focusInspectorTarget = useCallback((target: InspectedEntityData, pushHistory = true) => {
    const current = inspectedEntityRef.current;
    const sameTarget =
      current &&
      current.kind === target.kind &&
      current.entity?.id != null &&
      current.entity.id === target.entity?.id;
    if (pushHistory && current && !sameTarget) {
      setInspectorNav((nav) => ({
        past: [...nav.past.slice(-14), current],
        future: [],
      }));
    }
    setInspectedEntity(target);
    setMobilePanelsOpen(true);

    if (rendererRef.current) {
      const ent = target.entity;
      if (target.kind === 'agent') {
        const isLive = Boolean(ent && ent.alive && typeof ent.x === 'number' && typeof ent.y === 'number');
        rendererRef.current.selectedEntity = isLive ? target : null;
        if (isLive) {
          rendererRef.current.centerOn(ent.x, ent.y, Math.max(rendererRef.current.camera.zoom, 15));
        }
      } else if (target.kind === 'settlement') {
        rendererRef.current.selectedEntity = target;
        if (ent?.center) {
          rendererRef.current.centerOn(ent.center.x, ent.center.y, 14);
        }
      } else if (target.kind === 'building') {
        rendererRef.current.selectedEntity = target;
        if (typeof ent?.x === 'number' && typeof ent?.y === 'number') {
          rendererRef.current.centerOn(ent.x, ent.y, Math.max(rendererRef.current.camera.zoom, 16));
        }
      } else if (target.kind === 'vessel' || target.kind === 'warband' || target.kind === 'animal' || target.kind === 'train') {
        rendererRef.current.selectedEntity = target;
        const tx = ent?.x ?? ent?.centroidX;
        const ty = ent?.y ?? ent?.centroidY;
        if (typeof tx === 'number' && typeof ty === 'number') {
          rendererRef.current.centerOn(tx, ty, Math.max(rendererRef.current.camera.zoom, 15));
        }
      } else {
        rendererRef.current.selectedEntity = target;
      }
    }
  }, []);

  const handleInspectorBack = useCallback(() => {
    setInspectorNav((nav) => {
      if (nav.past.length === 0) return nav;
      const prevTarget = nav.past[nav.past.length - 1];
      const nextPast = nav.past.slice(0, -1);
      const current = inspectedEntityRef.current;
      const activeSim = simRef.current;
      if (activeSim?.isWorkerProxy) {
        focusInspectorTarget(prevTarget, false);
        void activeSim.refreshInspectAsync?.(prevTarget)?.then((fresh: any) => {
          if (fresh) focusInspectorTarget(fresh, false);
        });
      } else {
        const refreshed = activeSim ? buildInspectedEntityPayload(activeSim, prevTarget) || prevTarget : prevTarget;
        focusInspectorTarget(refreshed, false);
      }
      return {
        past: nextPast,
        future: current ? [current, ...nav.future.slice(0, 14)] : nav.future,
      };
    });
  }, [focusInspectorTarget]);

  const handleInspectorForward = useCallback(() => {
    setInspectorNav((nav) => {
      if (nav.future.length === 0) return nav;
      const nextTarget = nav.future[0];
      const nextFuture = nav.future.slice(1);
      const current = inspectedEntityRef.current;
      const activeSim = simRef.current;
      if (activeSim?.isWorkerProxy) {
        focusInspectorTarget(nextTarget, false);
        void activeSim.refreshInspectAsync?.(nextTarget)?.then((fresh: any) => {
          if (fresh) focusInspectorTarget(fresh, false);
        });
      } else {
        const refreshed = activeSim ? buildInspectedEntityPayload(activeSim, nextTarget) || nextTarget : nextTarget;
        focusInspectorTarget(refreshed, false);
      }
      return {
        past: current ? [...nav.past.slice(-14), current] : nav.past,
        future: nextFuture,
      };
    });
  }, [focusInspectorTarget]);

  const handleSelectSettlement = (s: SettlementSummary) => {
    if (!rendererRef.current || !simRef.current) return;
    const fullSettlement = simRef.current.settlementSystem?.settlements.get(s.id);
    if (fullSettlement) {
      const target = buildSettlementInspectPayload(simRef.current, fullSettlement);
      focusInspectorTarget(target, true);
    } else {
      rendererRef.current.centerOn(s.center.x, s.center.y, 14);
    }
    showNotification(`View centered on ${s.name}`);
  };

  const handleSelectSettlementById = useCallback((settlementId: number) => {
    const sim = simRef.current;
    if (!sim) return;
    const fullSettlement = sim.settlementSystem?.settlements?.get?.(settlementId);
    if (fullSettlement) {
      const target = buildSettlementInspectPayload(sim, fullSettlement);
      focusInspectorTarget(target, true);
      setCivilizationOpen(false);
      showNotification(`View centered on ${fullSettlement.name}`);
      return;
    }
    const fallen = Array.isArray(sim.fallenSettlements)
      ? sim.fallenSettlements.find((fs: any) => fs && fs.id === settlementId)
      : null;
    if (fallen && fallen.center && rendererRef.current) {
      rendererRef.current.centerOn(fallen.center.x, fallen.center.y, 14);
      setCivilizationOpen(false);
      showNotification(`Centered on ruins of ${fallen.name}`);
    }
  }, [focusInspectorTarget, showNotification]);

  const handleOpenCivilizationFocus = useCallback((focus: CivilizationFocusTarget) => {
    setCivilizationFocus(focus);
    setCivilizationRequestedTab(focus.tab);
    setCivilizationOpen(true);
  }, []);

  const handleFollowEntity = useCallback((
    kind: 'agent' | 'vessel' | 'warband' | 'animal' | 'train',
    id: string | number | null
  ) => {
    if (!rendererRef.current || id == null) return;
    const current = rendererRef.current.followTarget || (rendererRef.current.followAgentId != null ? { kind: 'agent', id: rendererRef.current.followAgentId } : null);
    const alreadyFollowing = Boolean(current && current.kind === kind && current.id === id);
    if (alreadyFollowing) {
      rendererRef.current.setFollowTarget?.(null);
      setFollowAgentId(null);
      setFollowTarget(null);
      return;
    }
    const nextTarget = { kind, id };
    rendererRef.current.setFollowTarget?.(nextTarget);
    setFollowTarget(nextTarget);
    setFollowAgentId(kind === 'agent' ? (id as number) : null);

    const sim = simRef.current;
    if (!sim) return;
    if (kind === 'agent') {
      const ag = sim._agentById?.(id) || sim.agents?.find((a: any) => a.id === id);
      if (ag && ag.alive) {
        rendererRef.current.centerOn(ag.x, ag.y, Math.max(rendererRef.current.camera.zoom, 16), false, true);
        showNotification(`Following ${ag.name}`);
      }
    } else if (kind === 'vessel') {
      const v = (sim.navalSystem?.vessels || []).find((item: any) => item && item.id === id && !item._sunk);
      if (v) {
        rendererRef.current.centerOn(v.x, v.y, Math.max(rendererRef.current.camera.zoom, 15), false, true);
        showNotification(`Following ${v.name || v.vesselClass || 'Vessel'}`);
      }
    } else if (kind === 'warband') {
      const wb = sim.warfareSystem?.warbands?.get?.(id);
      if (wb && wb.active) {
        const payload = buildWarbandInspectPayload(sim, wb);
        const wx = payload?.entity?.x ?? wb.x;
        const wy = payload?.entity?.y ?? wb.y;
        if (Number.isFinite(wx) && Number.isFinite(wy)) {
          rendererRef.current.centerOn(wx, wy, Math.max(rendererRef.current.camera.zoom, 15), false, true);
          showNotification(`Following ${payload?.entity?.name || 'Warband'}`);
        }
      }
    } else if (kind === 'animal') {
      const anf = sim.animalsFrame;
      if (anf && anf.count > 0) {
        for (let i = 0; i < anf.count; i++) {
          if (anf.id[i] === id) {
            const spBits = anf.flags[i] & 0x7;
            const spLabel = spBits === 2 ? 'Timber Wolf' : spBits === 1 ? 'Wild Boar' : 'Forest Deer';
            rendererRef.current.centerOn(anf.x[i], anf.y[i], Math.max(rendererRef.current.camera.zoom, 16), false, true);
            showNotification(`Following ${spLabel}`);
            break;
          }
        }
      } else {
        const an = (sim.animalSystem?.animals || []).find((item: any) => item && item.id === id && item.alive !== false);
        if (an) {
          rendererRef.current.centerOn(an.x, an.y, Math.max(rendererRef.current.camera.zoom, 16), false, true);
          showNotification(`Following ${an.species === 'wolf' ? 'Timber Wolf' : an.species === 'boar' ? 'Wild Boar' : 'Forest Deer'}`);
        }
      }
    } else if (kind === 'train') {
      const tr = (sim.infrastructureSystem?.railConvoys || []).find((item: any) => item && item.id === id && item.state !== 'wrecked');
      if (tr) {
        rendererRef.current.centerOn(tr.x, tr.y, Math.max(rendererRef.current.camera.zoom, 15), false, true);
        showNotification(`Following ${tr.name || 'Freight Train'}`);
      }
    }
  }, [showNotification]);

  const handleFollowAgent = useCallback((agentId: number | null) => {
    if (agentId == null) {
      rendererRef.current?.setFollowTarget?.(null);
      setFollowAgentId(null);
      setFollowTarget(null);
      return;
    }
    handleFollowEntity('agent', agentId);
  }, [handleFollowEntity]);

  const handleSelectAgentById = useCallback((agentId: number) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.inspectEntityAsync('agent', agentId).then((target: any) => {
        if (target) focusInspectorTarget(target, true);
      });
      return;
    }
    const target = buildAgentInspectPayload(sim, agentId);
    if (!target) return;
    focusInspectorTarget(target, true);
  }, [focusInspectorTarget]);

  const handleSelectBuildingById = useCallback((buildingId: number) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.inspectEntityAsync('building', buildingId).then((target: any) => {
        if (target) focusInspectorTarget(target, true);
      });
      return;
    }
    if (!Array.isArray(sim.buildings)) return;
    const b = sim.buildings.find((item: any) => item && item.id === buildingId);
    if (!b) return;
    const target = buildBuildingInspectPayload(sim, b);
    focusInspectorTarget(target, true);
  }, [focusInspectorTarget]);

  const handleSignPeace = (s1: number, s2: number) => {
    if (simRef.current?.diplomacySystem) {
      simRef.current.diplomacySystem.signPeace(s1, s2, null);
      showNotification('🕊️ Peace concordat established!');
    }
  };

  const handleEnforceAllPeace = () => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('enforceAllPeace').then(() => {
        showNotification('🕊️ Universal peace declared across all realms!');
      });
      return;
    }
    if (sim.diplomacySystem) {
      const activeWars = [...sim.diplomacySystem.activeWars];
      for (const w of activeWars) {
        sim.diplomacySystem.signPeace(w.attackerId, w.defenderId, null);
      }
      showNotification('🕊️ Universal peace declared across all realms!');
    }
  };

  const handleProvokeWar = (s1: number, s2: number) => {
    if (simRef.current?.diplomacySystem) {
      simRef.current.diplomacySystem.declareWar(s1, s2, 'Militarist Aggression — Territorial Expansion');
      showNotification('⚔️ War ignited between realms!');
    }
  };

  const handleFormAlliance = (s1: number, s2: number) => {
    if (simRef.current?.diplomacySystem) {
      simRef.current.diplomacySystem.formAlliance(s1, s2, simRef.current.clock.tick);
      showNotification('🤝 Grand Alliance pact sworn!');
    }
  };

  const handleImposeSanctions = (fromId: number, targetId: number, reason = 'Trade embargo over border hostility') => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('imposeSanctions', { fromId, targetId, reason }).then((res: any) => {
        if (res?.ok) showNotification('🚫 Trade sanctions enacted!');
      });
      return;
    }
    if (sim.diplomacySystem?.imposeSanctions) {
      const ok = sim.diplomacySystem.imposeSanctions(fromId, targetId, reason, sim.clock.tick);
      if (ok) showNotification('🚫 Trade sanctions enacted!');
    }
  };

  const handleIssueUltimatum = (fromId: number, targetId: number, demand = 'tribute') => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('issueUltimatum', { fromId, targetId, demand }).then((res: any) => {
        if (res?.result) {
          showNotification(`📜 Ultimatum ${res.result.outcome === 'accepted' ? 'accepted' : 'rejected — war ignited!'}`);
        }
      });
      return;
    }
    if (sim.diplomacySystem?.issueUltimatum) {
      const res = sim.diplomacySystem.issueUltimatum(fromId, targetId, demand, 'Diplomatic Brinkmanship', sim.clock.tick);
      if (res) showNotification(`📜 Ultimatum ${res.outcome === 'accepted' ? 'accepted' : 'rejected — war ignited!'}`);
    }
  };

  const handleLaunchNuke = (attackerId: number, targetId: number) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('launchNuke', { attackerId, targetId }).then((res: any) => {
        if (res?.ok && res.x != null && res.y != null) {
          emitGodEffect({ type: 'nuke', x: res.x, y: res.y, duration: 2400 });
        } else if (res?.reason) {
          showNotification(res.reason);
        }
      });
      return;
    }
    if (!sim.detonateNuclearStrike) return;
    const target = sim.settlementSystem?.settlements?.get(targetId);
    const attacker = sim.settlementSystem?.settlements?.get(attackerId);
    const prog = sim.civilizationAgeSystem?.getNuclearProgram?.(attackerId);
    const infra = sim.civilizationAgeSystem?.getNuclearInfrastructureStatus?.(attackerId);
    const tickNow = sim.clock?.tick ?? 0;
    if (!target?.center || !prog || prog.warheads <= 0) {
      showNotification('Requires an active Epoch 8+ target and an assembled nuclear warhead.');
      return;
    }
    if ((prog.deterrenceDisruptedUntil || 0) > tickNow || (infra && !infra.canLaunch)) {
      showNotification(`⚠️ Nuclear deterrence & silos in ${attacker?.name || 'this power'} are sabotaged or offline!`);
      return;
    }
    prog.warheads = Math.max(0, prog.warheads - 1);
    prog.totalStrikes = (prog.totalStrikes || 0) + 1;
    prog.lastStrikeTick = tickNow;
    sim.detonateNuclearStrike({
      x: target.center.x,
      y: target.center.y,
      attackerSettlementId: attackerId,
      targetSettlementId: targetId,
      reason: `${attacker?.name || 'Nuclear Power'} launched a strategic atomic strike against ${target.name}`,
      isGodPower: false,
    });
    emitGodEffect({ type: 'nuke', x: target.center.x, y: target.center.y, duration: 2400 });
  };

  const handleRallyWarband = (settlementId: number) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('rallyWarband', { settlementId }).then((res: any) => {
        if (res?.ok) {
          showNotification(`🛡️ Warband mobilized for ${res.settlementName} (${res.size} soldiers)!`);
          if (res.inspected) setInspectedEntity(res.inspected);
        } else {
          showNotification(`Not enough healthy adult citizens in ${res?.settlementName || 'Settlement'}.`);
        }
      });
      return;
    }
    if (!sim.warfareSystem) return;
    const enemies = sim.diplomacySystem ? sim.diplomacySystem.getEnemies(settlementId) : [];
    const targetId = enemies.length > 0 ? enemies[0] : null;
    const wb = sim.warfareSystem.mobilizeWarband(settlementId, targetId, targetId ? 'assault' : 'defense');
    const sName = sim.settlementSystem?.settlements.get(settlementId)?.name || 'Settlement';
    if (wb) {
      showNotification(`🛡️ Warband mobilized for ${sName} (${wb.soldiers.length} soldiers)!`);
      const updated = sim.settlementSystem?.settlements.get(settlementId);
      if (updated) {
        setInspectedEntity(buildSettlementInspectPayload(sim, updated));
      }
    } else {
      showNotification(`Not enough healthy adult citizens in ${sName}.`);
    }
  };

  const handleSpawnSettlementCitizens = (settlementId: number, count: number) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('spawnCitizens', { settlementId, count }).then((res: any) => {
        if (res?.ok) {
          soundManager.playBless();
          showNotification(`👤 Added ${res.spawned} citizen${res.spawned > 1 ? 's' : ''} to ${res.settlementName} (Pop ${res.population})!`);
          if (res.inspected) setInspectedEntity(res.inspected);
        }
      });
      return;
    }
    if (!sim.settlementSystem) return;
    const s = sim.settlementSystem.settlements.get(settlementId);
    if (!s || s.ruined || !s.center) return;

    if (sim.agents.length + count > (sim.maxAgents ?? 420)) {
      sim.maxAgents = Math.min(4000, sim.agents.length + count + 20);
    }

    const jobs = ['farmer', 'miner', 'lumberjack', 'builder', 'craftsman', 'soldier'];
    let spawned = 0;
    const w = sim.world?.width || 160;
    const h = sim.world?.height || 160;

    for (let i = 0; i < count; i++) {
      let sx = Math.floor(s.center.x);
      let sy = Math.floor(s.center.y);
      let placed = false;
      for (let attempt = 0; attempt < 24; attempt++) {
        const ang = ((i * 2.39996 + attempt * 0.7) % (Math.PI * 2));
        const rad = 1.5 + (attempt % 5);
        const cx = Math.max(2, Math.min(w - 3, Math.floor(s.center.x + Math.cos(ang) * rad)));
        const cy = Math.max(2, Math.min(h - 3, Math.floor(s.center.y + Math.sin(ang) * rad)));
        if (sim.world.isWalkable(cx, cy) && !sim.fortificationSystem?.isBlockedForAgent?.(cx, cy, { settlementId: s.id })) {
          sx = cx + 0.5;
          sy = cy + 0.5;
          placed = true;
          break;
        }
      }
      if (!placed && !sim.world.isWalkable(sx, sy)) continue;

      const agent = sim.spawnAgent(sx, sy);
      agent.pioneer = false;
      agent.settlementId = s.id;
      agent.factionId = s.factionId ?? null;
      const job = jobs[(s.agentIds.size + i) % jobs.length];
      agent.job = job;
      agent.jobTitle = job.charAt(0).toUpperCase() + job.slice(1);
      s.agentIds.add(agent.id);
      sim.settlementSystem.agentSettlementMap.set(agent.id, s.id);
      sim.economySystem?.agentJobs?.set(agent.id, { job, salary: 14, satisfaction: 85, assignedAt: sim.clock?.tick ?? 0 });
      sim.religionSystem?.initReligionEntity?.(agent);
      spawned++;
    }

    s.population = s.agentIds.size;
    if (spawned > 0) {
      soundManager.playBless();
      showNotification(`👤 Added ${spawned} citizen${spawned > 1 ? 's' : ''} to ${s.name} (Pop ${s.population})!`);
      setInspectedEntity(buildSettlementInspectPayload(sim, s));
    }
  };

  const handleToggleMute = () => {
    const next = soundManager.toggleMute();
    setIsMuted(next);
    showNotification(next ? '🔇 Sound muted' : '🔊 Sound enabled');
  };

  const handleToggleAmbient = () => {
    const next = soundManager.toggleAmbient();
    setAmbientEnabled(next);
    showNotification(next ? '🎧 Ambient world soundscape enabled' : '🔇 Ambient audio muted');
  };

  const handleToggleShake = () => {
    const next = !shakeEnabled;
    setShakeEnabled(next);
    rendererRef.current?.setShakeEnabled?.(next);
    soundManager.playClick();
    showNotification(next ? '📳 Camera impact shake enabled' : '📴 Camera impact shake disabled');
  };

  const handleLaunchSpyOp = (fromId: number, targetId: number, opType = 'sabotage_granary') => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('launchSpyOp', { fromId, targetId, opType }).then((res: any) => {
        if (res?.result) showNotification(`${res.result.success ? '🕵️' : '🚨'} ${res.result.title}`);
      });
      return;
    }
    if (!sim.espionageSystem) return;
    const res = sim.espionageSystem.launchOperation(fromId, targetId, opType, sim.clock?.tick ?? 0, {
      reason: 'Player-directed intelligence directive',
    });
    if (res) {
      showNotification(`${res.success ? '🕵️' : '🚨'} ${res.title}`);
    }
  };

  const handleCommissionWonder = (settlementId: number, wonderKey: string) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('commissionWonder', { settlementId, wonderKey }).then((res: any) => {
        if (res?.wonder) {
          showNotification(`${res.wonder.icon} Commissioned ${res.wonder.name}!`);
          if (res.inspected && inspectedEntityRef.current?.kind === 'settlement' && inspectedEntityRef.current.entity?.id === settlementId) {
            setInspectedEntity(res.inspected);
          }
        }
      });
      return;
    }
    if (!sim.civilizationAgeSystem?.commissionWonder) return;
    const w = sim.civilizationAgeSystem.commissionWonder(settlementId, wonderKey, sim.clock?.tick ?? 0);
    if (w) {
      showNotification(`${w.icon} Commissioned ${w.name}!`);
      const s = sim.settlementSystem?.settlements.get(settlementId);
      if (s && inspectedEntity?.kind === 'settlement' && inspectedEntity.entity?.id === settlementId) {
        setInspectedEntity(buildSettlementInspectPayload(sim, s));
      }
    }
  };

  const handleAdvanceWonder = (settlementId: number) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('advanceWonder', { settlementId, amount: 34 }).then((res: any) => {
        const w = res?.wonder;
        if (w) {
          showNotification(`${w.icon} ${w.name}: ${w.complete ? 'Completed!' : `Stage ${w.stage}/${w.maxStage} (${w.progress}%)`}`);
          if (res.inspected && inspectedEntityRef.current?.kind === 'settlement' && inspectedEntityRef.current.entity?.id === settlementId) {
            setInspectedEntity(res.inspected);
          }
        }
      });
      return;
    }
    if (!sim.civilizationAgeSystem?.advanceWonderProgress) return;
    const w = sim.civilizationAgeSystem.advanceWonderProgress(settlementId, 34, sim.clock?.tick ?? 0);
    if (w) {
      showNotification(`${w.icon} ${w.name}: ${w.complete ? 'Completed!' : `Stage ${w.stage}/${w.maxStage} (${w.progress}%)`}`);
      const s = sim.settlementSystem?.settlements.get(settlementId);
      if (s && inspectedEntity?.kind === 'settlement' && inspectedEntity.entity?.id === settlementId) {
        setInspectedEntity(buildSettlementInspectPayload(sim, s));
      }
    }
  };

  const handleFortifySettlement = (settlementId: number) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('fortifySettlement', { settlementId }).then((res: any) => {
        if (res?.ok && res.result?.summary) {
          soundManager.playBuild();
          const sum = res.result.summary;
          showNotification(`🧱 ${res.settlementName}: ${sum.intactWalls} walls, ${sum.intactGates} gates, ${sum.towers} watchtowers!`);
          if (res.inspected && inspectedEntityRef.current?.kind === 'settlement' && inspectedEntityRef.current.entity?.id === settlementId) {
            setInspectedEntity(res.inspected);
          }
        }
      });
      return;
    }
    if (!sim.fortificationSystem?.fortifySettlement) return;
    const res = sim.fortificationSystem.fortifySettlement(settlementId, {
      repairExisting: true,
      tick: sim.clock?.tick ?? 0,
    });
    if (res) {
      soundManager.playBuild();
      const s = sim.settlementSystem?.settlements.get(settlementId);
      const sName = s?.name || 'Settlement';
      showNotification(
        `🧱 ${sName}: ${res.summary.intactWalls} walls, ${res.summary.intactGates} gates, ${res.summary.towers} watchtowers!`
      );
      if (s && inspectedEntity?.kind === 'settlement' && inspectedEntity.entity?.id === settlementId) {
        setInspectedEntity(buildSettlementInspectPayload(sim, s, res.summary));
      }
    }
  };

  const handleUpgradeBuilding = (buildingId: number) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('upgradeBuilding', { buildingId }).then((res: any) => {
        if (res?.ok && res.inspected) {
          soundManager.playBuild();
          setInspectedEntity(res.inspected);
        } else if (res?.reason) {
          showNotification(`⚠️ ${res.reason}`);
        }
      });
      return;
    }
    if (typeof sim.upgradeBuilding !== 'function') return;
    const res = sim.upgradeBuilding(buildingId, { byPlayer: true, tick: sim.clock?.tick ?? 0 });
    if (res?.ok && res.building) {
      soundManager.playBuild();
      setInspectedEntity(buildBuildingInspectPayload(sim, res.building));
    } else if (res?.reason) {
      showNotification(`⚠️ ${res.reason}`);
    }
  };

  const handleCommissionBuilding = (settlementId: number, buildingType: string) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('commissionBuilding', { settlementId, buildingType }).then((res: any) => {
        if (res?.ok) {
          soundManager.playBuild();
          showNotification(`📐 Commissioned ${res.meta?.icon || '🏗️'} ${res.meta?.name || buildingType}!`);
          if (res.inspected && inspectedEntityRef.current?.kind === 'settlement' && inspectedEntityRef.current.entity?.id === settlementId) {
            setInspectedEntity(res.inspected);
          }
        } else if (res?.reason) {
          showNotification(`⚠️ ${res.reason}`);
        }
      });
      return;
    }
    if (typeof sim.commissionSettlementBuilding !== 'function') return;
    const res = sim.commissionSettlementBuilding(settlementId, buildingType, { byPlayer: true });
    if (res?.ok && res.building) {
      soundManager.playBuild();
      showNotification(`📐 Commissioned ${res.meta?.icon || '🏗️'} ${res.meta?.name || buildingType}!`);
      const s = sim.settlementSystem?.settlements.get(settlementId);
      if (s && inspectedEntity?.kind === 'settlement' && inspectedEntity.entity?.id === settlementId) {
        setInspectedEntity(buildSettlementInspectPayload(sim, s));
      }
    } else if (res?.reason) {
      showNotification(`⚠️ ${res.reason}`);
    }
  };

  const handleRenameSettlement = (settlementId: number, newName: string) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('renameSettlement', { settlementId, newName }).then((res: any) => {
        if (res?.ok) {
          soundManager.playClick();
          showNotification(`✏️ Renamed realm to ${res.name}`);
          if (res.inspected && inspectedEntityRef.current?.kind === 'settlement' && inspectedEntityRef.current.entity?.id === settlementId) {
            setInspectedEntity(res.inspected);
          }
        } else if (res?.reason) {
          showNotification(`⚠️ ${res.reason}`);
        }
      });
      return;
    }
    if (typeof sim.renameSettlement !== 'function') return;
    const res = sim.renameSettlement(settlementId, newName);
    if (res?.ok) {
      soundManager.playClick();
      showNotification(`✏️ Renamed realm to ${res.name}`);
      if (inspectedEntity?.kind === 'settlement' && inspectedEntity.entity?.id === settlementId && res.settlement) {
        setInspectedEntity(buildSettlementInspectPayload(sim, res.settlement));
      }
      publishWorldHudSnapshot(buildWorldHudSnapshot(sim, societiesOpenRef.current, diplomacyOpenRef.current));
    } else if (res?.reason) {
      showNotification(`⚠️ ${res.reason}`);
    }
  };

  const handleRenameAgent = (agentId: number, newName: string) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('renameAgent', { agentId, newName }).then((res: any) => {
        if (res?.ok) {
          soundManager.playClick();
          showNotification(`✏️ Renamed citizen to ${res.fullName || res.name}`);
          if (res.inspected && inspectedEntityRef.current?.kind === 'agent' && inspectedEntityRef.current.entity?.id === agentId) {
            setInspectedEntity(res.inspected);
          }
        } else if (res?.reason) {
          showNotification(`⚠️ ${res.reason}`);
        }
      });
      return;
    }
    if (typeof sim.renameAgent !== 'function') return;
    const res = sim.renameAgent(agentId, newName);
    if (res?.ok) {
      soundManager.playClick();
      showNotification(`✏️ Renamed citizen to ${res.fullName || res.name}`);
      if (inspectedEntity?.kind === 'agent' && inspectedEntity.entity?.id === agentId) {
        const refreshed = buildAgentInspectPayload(sim, agentId);
        if (refreshed) setInspectedEntity(refreshed);
      }
      publishWorldHudSnapshot(buildWorldHudSnapshot(sim, societiesOpenRef.current, diplomacyOpenRef.current));
    } else if (res?.reason) {
      showNotification(`⚠️ ${res.reason}`);
    }
  };

  const handleToggleScholarFocus = (settlementId: number, enabled: boolean) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('setScholarFocus', { settlementId, enabled }).then((res: any) => {
        if (res?.ok) {
          soundManager.playClick();
          showNotification(res.scholarFocus ? '📚 Scholar Focus enabled (+35% Knowledge)' : '📚 Scholar Focus disabled');
        }
      });
      return;
    }
    if (typeof sim.setScholarFocus !== 'function') return;
    const res = sim.setScholarFocus(settlementId, enabled);
    if (res?.ok) {
      soundManager.playClick();
      showNotification(res.scholarFocus ? '📚 Scholar Focus enabled (+35% Knowledge)' : '📚 Scholar Focus disabled');
      publishWorldHudSnapshot(buildWorldHudSnapshot(sim, societiesOpenRef.current, diplomacyOpenRef.current));
    }
  };

  const handleSetGovernment = (settlementId: number, governmentId: string) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('setSettlementGovernment', { settlementId, governmentId }).then((res: any) => {
        if (res?.ok) {
          soundManager.playClick();
          showNotification(`⚖️ Adopted ${res.governmentName}`);
          sim.refreshModalState?.();
        } else if (res?.reason) {
          showNotification(`⚠️ ${res.reason}`);
        }
      });
      return;
    }
    if (typeof sim.setSettlementGovernment !== 'function') return;
    const res = sim.setSettlementGovernment(settlementId, governmentId);
    if (res?.ok) {
      soundManager.playClick();
      showNotification(`⚖️ Adopted ${res.governmentName}`);
      publishWorldHudSnapshot(buildWorldHudSnapshot(sim, societiesOpenRef.current, diplomacyOpenRef.current));
    } else if (res?.reason) {
      showNotification(`⚠️ ${res.reason}`);
    }
  };

  const handleSetLaw = (settlementId: number, slotKey: string, lawId: string) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('setSettlementLaw', { settlementId, slotKey, lawId }).then((res: any) => {
        if (res?.ok) {
          soundManager.playClick();
          showNotification(`📜 Enacted ${res.lawName}`);
          sim.refreshModalState?.();
        } else if (res?.reason) {
          showNotification(`⚠️ ${res.reason}`);
        }
      });
      return;
    }
    if (typeof sim.setSettlementLaw !== 'function') return;
    const res = sim.setSettlementLaw(settlementId, slotKey, lawId);
    if (res?.ok) {
      soundManager.playClick();
      showNotification(`📜 Enacted ${res.lawName}`);
      publishWorldHudSnapshot(buildWorldHudSnapshot(sim, societiesOpenRef.current, diplomacyOpenRef.current));
    } else if (res?.reason) {
      showNotification(`⚠️ ${res.reason}`);
    }
  };

  const handleEnactCountermeasure = (instanceId: number, settlementId?: number) => {
    const sim = simRef.current;
    if (!sim) return;
    if (sim.isWorkerProxy) {
      void sim.dispatchAction('enactCrisisCountermeasure', { instanceId, settlementId: settlementId ?? null }).then((res: any) => {
        if (res?.ok) {
          soundManager.playBuild();
          showNotification(`🛡️ Mobilized ${res.payerName} against ${res.crisis?.name || 'crisis'}!`);
          sim.refreshModalState?.();
        } else if (res?.reason) {
          showNotification(`⚠️ ${res.reason}`);
        }
      });
      return;
    }
    if (typeof sim.enactCrisisCountermeasure !== 'function') return;
    const res = sim.enactCrisisCountermeasure(instanceId, settlementId ?? null);
    if (res?.ok) {
      soundManager.playBuild();
      showNotification(`🛡️ Mobilized ${res.payerName} against ${res.crisis?.name || 'crisis'}!`);
      publishWorldHudSnapshot(buildWorldHudSnapshot(sim, societiesOpenRef.current, diplomacyOpenRef.current));
    } else if (res?.reason) {
      showNotification(`⚠️ ${res.reason}`);
    }
  };

  const downloadJsonFile = (filename: string, payload: unknown) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSave = async () => {
    if (!simRef.current) return;
    try {
      const data = simRef.current.isWorkerProxy
        ? await simRef.current.serializeAsync()
        : simRef.current.serialize();
      const res = await saveWorldToStorage(data);
      if (res.ok) {
        setSavedMeta(res.meta);
        soundManager.playClick();
        const kb = Math.max(1, Math.round(res.bytes / 1024));
        showNotification(
          res.storage === 'indexeddb'
            ? `Game progress saved (${res.compressed ? 'gzip ' : ''}${kb} KB in IndexedDB)!`
            : 'Game progress saved to local storage!'
        );
      } else {
        console.error('Failed to save game:', res.error);
        showNotification('⚠️ Save failed: browser storage quota exceeded or unavailable. Use Export JSON instead.');
      }
    } catch (err) {
      console.error('Failed to save game:', err);
      showNotification('⚠️ Save failed: browser storage quota exceeded or unavailable. Use Export JSON instead.');
    }
  };

  const applyLoadedSimulation = (loaded: any, toastMsg: string) => {
    if (scenarioToastTimerRef.current) {
      clearTimeout(scenarioToastTimerRef.current);
      scenarioToastTimerRef.current = null;
    }

    const loadedScenario = (loaded._scenario || 'warring') as ScenarioMode;
    pendingScenarioRef.current = loadedScenario;
    setScenario(loadedScenario);

    simRef.current = loaded;
    if (!loaded.isWorkerProxy) {
      simEventCleanupRef.current?.();
      simEventCleanupRef.current = attachSimEventListeners(loaded);
    }

    if (rendererRef.current) {
      if (typeof rendererRef.current.setWorldAndSimulation === 'function') {
        rendererRef.current.setWorldAndSimulation(loaded.world, loaded);
      } else {
        rendererRef.current.world = loaded.world;
        rendererRef.current.simulation = loaded;
        rendererRef.current.selectedEntity = null;
        rendererRef.current.followAgentId = null;
      }
      if (loaded.agentsFrame && loaded.agentsFrame.count > 0) {
        rendererRef.current.centerOn(loaded.agentsFrame.x[0], loaded.agentsFrame.y[0], 14, true);
      } else if (loaded.agents && loaded.agents.length > 0) {
        rendererRef.current.centerOn(loaded.agents[0].x, loaded.agents[0].y, 14, true);
      } else {
        const firstSettlement = loaded.settlementSystem?.settlements?.values()?.next()?.value;
        if (firstSettlement?.center) {
          rendererRef.current.centerOn(firstSettlement.center.x, firstSettlement.center.y, 14, true);
        }
      }
      setRendererInstance(rendererRef.current);
    }
    if (interactionRef.current) {
      interactionRef.current.simulation = loaded;
      interactionRef.current.renderer = rendererRef.current;
      interactionRef.current.selectedEntity = null;
      interactionRef.current.setTool('inspect');
    }
    let loadedMaxEra = 1;
    for (const s of loaded.settlementSystem?.settlements?.values?.() || []) {
      const eId = loaded.civilizationAgeSystem?.getSettlementAge?.(s.id)?.ageId || 1;
      if (eId > loadedMaxEra) loadedMaxEra = eId;
    }
    highestBannerEraRef.current = loadedMaxEra;
    spaceSummaryShownRef.current = loadedMaxEra >= 10;
    setCelebrationQueue([]);
    setHeadlineQueue([]);
    setHeadlinePaused(false);
    lastSeenHeadlineIdRef.current = 0;
    primedHeadlinesRef.current = false;
    setSummaryOpen(false);
    setCurrentTool('inspect');
    setSimInstance(loaded);
    setInspectedEntity(null);
    setInspectorNav({ past: [], future: [] });
    setFollowAgentId(null);

    const restoredHighlights = loaded.chronicleSystem?.getHighlights?.(15) || [];
    setChronicleEvents(
      restoredHighlights.length > 0
        ? restoredHighlights.map((entry: any) => `${entry.date ? `[${entry.date}] ` : ''}${entry.text}`)
        : [`Restored realm at Tick ${loaded.clock?.tick ?? 0} (Seed: ${loaded.seed}).`]
    );
    publishWorldHudSnapshot(buildWorldHudSnapshot(loaded, societiesOpenRef.current, diplomacyOpenRef.current));
    if (typeof document !== 'undefined') {
      document.body.dataset.screen = 'playing';
    }
    gameScreenRef.current = 'playing';
    setGameScreen('playing');
    soundManager.playClick();
    showNotification(toastMsg);
  };

  const handleLoad = async (): Promise<boolean> => {
    if (!simRef.current || !rendererRef.current) return false;
    try {
      const res = await loadWorldFromStorage();
      if (res.data) {
        if (simRef.current.isWorkerProxy) {
          await simRef.current.loadWorld(res.data, true);
          applyLoadedSimulation(simRef.current, 'Saved world loaded successfully!');
          return true;
        }
        const loaded = Simulation.deserialize(res.data);
        applyLoadedSimulation(loaded, 'Saved world loaded successfully!');
        return true;
      }
      showNotification('No previous save file found!');
      return false;
    } catch (err: any) {
      if (err?.isWorkerTerminated) return false;
      console.error('Failed to load save file:', err);
      showNotification('Error loading save file.');
      return false;
    }
  };

  const handlePlayNewGame = (chosenScenario: ScenarioMode, chosenConfig?: WorldConfig) => {
    if (typeof document !== 'undefined') {
      document.body.dataset.screen = 'playing';
    }
    const nextCfg = chosenConfig || worldConfig;
    pendingWorldConfigRef.current = nextCfg;
    setWorldConfig(nextCfg);
    gameScreenRef.current = 'playing';
    setGameScreen('playing');
    soundManager.playClick();
    pendingScenarioRef.current = chosenScenario;
    setScenario(chosenScenario);
    setInspectedEntity(null);
    setInspectorNav({ past: [], future: [] });
    setFollowAgentId(null);
    setCivilizationOpen(false);
    setCivilizationFocus(null);
    setHelpOpen(false);
    setSummaryOpen(false);
    setCelebrationQueue([]);
    setWorldNonce((n) => n + 1);
  };

  const handleContinueSavedGame = () => {
    void handleLoad();
  };

  const handleReturnToMenu = () => {
    soundManager.stopAmbient();
    void readSavedWorldMetaFromStorage().then((meta) => {
      if (meta) setSavedMeta(meta);
    });
    setCivilizationOpen(false);
    setHelpOpen(false);
    setSummaryOpen(false);
    setCelebrationQueue([]);
    setGameScreen('title');
  };

  const handleExportWorld = async () => {
    const sim = simRef.current;
    if (!sim) return;
    const snapshot = sim.isWorkerProxy ? await sim.serializeAsync() : sim.serialize();
    downloadJsonFile(`aetheria-world-tick-${sim.clock?.tick ?? 0}.json`, snapshot);
    soundManager.playClick();
    showNotification('💾 World snapshot JSON downloaded!');
  };

  const handleExportChronicle = async () => {
    const sim = simRef.current;
    if (!sim) return;
    const payload = sim.isWorkerProxy
      ? await sim.exportChronicleAsync()
      : {
          exportedAt: new Date().toISOString(),
          seed: sim.seed,
          tick: sim.clock?.tick ?? 0,
          dominantAge: sim.civilizationAgeSystem?.getDominantAge?.() || null,
          entries: sim.chronicleSystem?.entries || [],
          diplomaticHistory: sim.diplomacySystem?.diplomaticHistory || [],
          warHistory: sim.diplomacySystem?.warHistory || [],
          fallenHeroes: sim.fallenHeroes || [],
          espionageOps: sim.espionageSystem?.operationsLog || [],
        };
    downloadJsonFile(`aetheria-chronicle-tick-${sim.clock?.tick ?? 0}.json`, payload);
    soundManager.playClick();
    showNotification('📜 Historical chronicle replay JSON downloaded!');
  };

  const handleImportWorld = async (file: File): Promise<boolean> => {
    if (!file || !simRef.current || !rendererRef.current) return false;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || (!parsed.world && !parsed.clock && !parsed.agents)) {
        showNotification('Invalid Aetheria world save JSON file.');
        return false;
      }
      if (simRef.current.isWorkerProxy) {
        await simRef.current.loadWorld(parsed, true);
        applyLoadedSimulation(simRef.current, `📂 Imported "${file.name}" successfully!`);
        return true;
      }
      const loaded = Simulation.deserialize(parsed);
      applyLoadedSimulation(loaded, `📂 Imported "${file.name}" successfully!`);
      return true;
    } catch (err: any) {
      if (err?.isWorkerTerminated) return false;
      console.error('Failed to import world file:', err);
      showNotification('Could not parse save file JSON.');
      return false;
    }
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden">
      {/* 2.5D / 2D Canvas */}
      <canvas ref={canvasRef} className="block w-screen h-screen cursor-crosshair" />

      {gameScreen === 'title' && (
        <StartScreen
          version={packageJson.version}
          worldConfig={worldConfig}
          onChangeWorldConfig={setWorldConfig}
          savedMeta={savedMeta}
          onPlayNewGame={handlePlayNewGame}
          onContinueSavedGame={handleContinueSavedGame}
          onImportWorldFile={handleImportWorld}
        />
      )}

      {gameScreen === 'playing' && (
        <>
          {/* Two-Row Responsive HUD Shell */}
          <div className="absolute top-3 left-3 right-3 bottom-[74px] flex flex-col gap-2.5 pointer-events-none z-20">
            {/* Row 1: Top-Left Telemetry & Top-Right Controls */}
            <div className="flex flex-col md:flex-row justify-between items-stretch md:items-start gap-2 md:gap-3 shrink-0">
              <div className="min-w-0 max-w-full flex flex-col items-start gap-1.5">
                <TopBar
                  time={timeState}
                  season={season}
                  worldSeed={worldSeed}
                  agentCount={agentCount}
                  births={births}
                  deaths={deaths}
                  avgDeathAge={avgDeathAge}
                  resources={resources}
                  societiesCount={societiesCount || (societies ? societies.length : 0)}
                  speed={speed}
                  is25D={is25D}
                  weather={currentWeather || undefined}
                  dominantAge={dominantAge || undefined}
                  activeCrises={activeCrises}
                  onOpenCrises={() => {
                    setCivilizationRequestedTab('governance');
                    setCivilizationOpen(true);
                  }}
                  lodStats={lodStats || undefined}
                />
                <MapLensBar
                  mode={mapOverlayMode}
                  onChangeMode={(nextLens) => {
                    soundManager.playClick();
                    setMapOverlayMode(nextLens);
                    rendererRef.current?.setMapOverlayMode?.(nextLens);
                  }}
                />
                <MapLensLegend
                  mode={mapOverlayMode}
                  onResetStandard={() => {
                    soundManager.playClick();
                    setMapOverlayMode('standard');
                    rendererRef.current?.setMapOverlayMode?.('standard');
                  }}
                />
              </div>

              <div className="flex-initial min-w-0 flex flex-col items-start md:items-end gap-1.5">
                <ControlsHeader
                  is25D={is25D}
                  heightScaleLabel={heightScaleLabel}
                  isPaused={isPaused}
                  speed={speed}
                  onToggleView={handleToggleView}
                  onCycleHeight={handleCycleHeight}
                  onTogglePause={handleTogglePause}
                  onCycleSpeed={handleCycleSpeed}
                  onSetSpeed={handleSetSpeed}
                  onCenterCamera={handleCenterCamera}
                  onNextBattle={handleNextBattle}
                  activeClashCount={activeClashCount}
                  onSpawnResources={handleSpawnResources}
                  onToggleSocieties={() => setSocietiesOpen((prev) => {
                    const next = !prev;
                    if (next && simRef.current) {
                      publishWorldHudSnapshot(buildWorldHudSnapshot(simRef.current, true, diplomacyOpenRef.current));
                    }
                    return next;
                  })}
                  onToggleDiplomacy={() => setDiplomacyOpen((prev) => {
                    const next = !prev;
                    if (next && simRef.current) {
                      publishWorldHudSnapshot(buildWorldHudSnapshot(simRef.current, societiesOpenRef.current, true));
                    }
                    return next;
                  })}
                  onToggleCivilization={() => {
                    setCivilizationRequestedTab(null);
                    setCivilizationOpen((prev) => !prev);
                  }}
                  onSave={() => { void handleSave(); }}
                  onLoad={() => { void handleLoad(); }}
                  onExportWorld={handleExportWorld}
                  onImportWorld={handleImportWorld}
                  onToggleHelp={() => setHelpOpen((prev) => !prev)}
                  societiesOpen={societiesOpen}
                  diplomacyOpen={diplomacyOpen}
                  civilizationOpen={civilizationOpen}
                  summaryOpen={summaryOpen}
                  onOpenSummary={() => setSummaryOpen((prev) => !prev)}
                  isMuted={isMuted}
                  onToggleMute={handleToggleMute}
                  ambientEnabled={ambientEnabled}
                  onToggleAmbient={handleToggleAmbient}
                  shakeEnabled={shakeEnabled}
                  onToggleShake={handleToggleShake}
                  warsCount={wars.length}
                  treatiesCount={treaties.length}
                  scenario={scenario}
                  onChangeScenario={(nextScenario) => {
                    const preset = CURATED_SCENARIOS.find((p: any) => p.id === nextScenario);
                    if (preset) {
                      const nextCfg: WorldConfig = {
                        ...worldConfig,
                        scenarioPreset: preset.id as any,
                        terrainProfile: preset.worldConfig.terrainProfile as WorldConfig['terrainProfile'],
                        resourceRichness: preset.worldConfig.resourceRichness as WorldConfig['resourceRichness'],
                        startingSettlements: preset.worldConfig.startingSettlements,
                        startingEpoch: preset.worldConfig.startingEpoch,
                        disastersEnabled: preset.worldConfig.disastersEnabled,
                      };
                      pendingWorldConfigRef.current = nextCfg;
                      setWorldConfig(nextCfg);
                    } else if (nextScenario === 'modern_nuclear') {
                      const nextCfg: WorldConfig = {
                        ...worldConfig,
                        startingEpoch: 8,
                      };
                      pendingWorldConfigRef.current = nextCfg;
                      setWorldConfig(nextCfg);
                    }
                    pendingScenarioRef.current = nextScenario;
                    setInspectedEntity(null);
                    setFollowAgentId(null);
                    setFollowTarget(null);
                    setScenario(nextScenario);
                    setWorldNonce((n) => n + 1);
                  }}
                  onReturnToMenu={handleReturnToMenu}
                />
                <LivingHeadlinesTicker
                  headline={activeHeadline}
                  queueCount={Math.max(0, headlineQueue.length - 1)}
                  suppressed={Boolean(activeCelebration)}
                  onPauseChange={setHeadlinePaused}
                  onLocate={(h: DramaHeadlineItem) => {
                    if (typeof h.x === 'number' && typeof h.y === 'number') {
                      handlePanTo(h.x, h.y);
                    } else if (h.settlementId != null) {
                      handleSelectSettlementById(h.settlementId);
                    }
                  }}
                  onInspect={(h: DramaHeadlineItem) => {
                    if (h.agentId != null) {
                      handleSelectAgentById(h.agentId);
                    } else if (h.settlementId != null) {
                      handleSelectSettlementById(h.settlementId);
                    }
                  }}
                  onDismiss={() => setHeadlineQueue((prev) => prev.slice(1))}
                />
              </div>
            </div>

            {/* Compact mobile drawer toggle (< 768px) */}
            <div className="flex md:hidden justify-end pointer-events-none">
              <button
                type="button"
                onClick={() => setMobilePanelsOpen((prev) => !prev)}
                className="pointer-events-auto bg-slate-900/90 border border-white/15 text-sky-400 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer shadow-lg"
              >
                {mobilePanelsOpen ? '✕ Hide Panels' : '📋 World Panels & Inspector'}
              </button>
            </div>

            {/* Row 2: Right Side Panels (always visible >= md, drawer toggle < md) */}
            <div
              className={`flex-1 min-h-0 justify-end items-stretch pointer-events-none ${
                mobilePanelsOpen ? 'flex' : 'hidden md:flex'
              }`}
            >
              <div className="w-[348px] max-w-full h-full overflow-y-auto pr-0.5 flex flex-col gap-2.5 pointer-events-none">
                {inspectedEntity && (
                  <div className="shrink-0">
                    <InspectorPanel
                      data={inspectedEntity}
                      isFollowing={Boolean(
                        (followTarget &&
                          followTarget.kind === inspectedEntity.kind &&
                          followTarget.id === inspectedEntity.entity?.id) ||
                          (inspectedEntity.kind === 'agent' &&
                            followAgentId != null &&
                            followAgentId === inspectedEntity.entity?.id)
                      )}
                      canGoBack={inspectorNav.past.length > 0}
                      canGoForward={inspectorNav.future.length > 0}
                      onBack={handleInspectorBack}
                      onForward={handleInspectorForward}
                      onFollowAgent={handleFollowAgent}
                      onFollowEntity={handleFollowEntity}
                      onSelectAgent={handleSelectAgentById}
                      onSelectSettlement={handleSelectSettlementById}
                      onSelectBuilding={handleSelectBuildingById}
                      onOpenCivilizationFocus={handleOpenCivilizationFocus}
                      onPanTo={handlePanTo}
                      onRallyWarband={handleRallyWarband}
                      onSpawnCitizens={handleSpawnSettlementCitizens}
                      onAdvanceWonder={handleAdvanceWonder}
                      onFortifySettlement={handleFortifySettlement}
                      onUpgradeBuilding={handleUpgradeBuilding}
                      onCommissionBuilding={handleCommissionBuilding}
                      onRenameSettlement={handleRenameSettlement}
                      onRenameAgent={handleRenameAgent}
                      onClose={() => {
                        setInspectedEntity(null);
                        setInspectorNav({ past: [], future: [] });
                        if (rendererRef.current) {
                          rendererRef.current.selectedEntity = null;
                          rendererRef.current.setFollowTarget?.(null);
                        }
                        setFollowAgentId(null);
                        setFollowTarget(null);
                      }}
                    />
                  </div>
                )}

                {societiesOpen && (
                  <div className="shrink-0">
                    <SocietiesPanel
                      settlements={societies || []}
                      onSelectSettlement={handleSelectSettlement}
                      onClose={() => setSocietiesOpen(false)}
                    />
                  </div>
                )}

                {diplomacyOpen && (
                  <div className="shrink-0">
                    <DiplomacyPanel
                      wars={wars}
                      treaties={treaties}
                      relations={relations}
                      diplomaticHistory={diplomaticHistory}
                      onSignPeace={handleSignPeace}
                      onEnforceAllPeace={handleEnforceAllPeace}
                      onProvokeWar={handleProvokeWar}
                      onFormAlliance={handleFormAlliance}
                      onImposeSanctions={handleImposeSanctions}
                      onIssueUltimatum={handleIssueUltimatum}
                      onLaunchNuke={handleLaunchNuke}
                      onLaunchSpyOp={handleLaunchSpyOp}
                      onPanTo={handlePanTo}
                      onClose={() => setDiplomacyOpen(false)}
                    />
                  </div>
                )}

                <div className="shrink-0">
                  <ChroniclePanel
                    events={chronicleEvents}
                    structuredEntries={chronicleEntries}
                    onOpenTimeline={() => {
                      setCivilizationRequestedTab('timeline');
                      setCivilizationOpen(true);
                    }}
                    onExportWorld={handleExportWorld}
                    onExportChronicle={handleExportChronicle}
                    onPanTo={handlePanTo}
                    onSelectAgent={handleSelectAgentById}
                    onSelectBuilding={handleSelectBuildingById}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Divine Powers Dock */}
          <Dock currentTool={currentTool} onSelectTool={handleSelectTool} />

          {/* Mini-Map Radar with Tactical Heatmaps */}
          <MiniMapRadar
            simulation={simInstance}
            renderer={rendererInstance}
            onPanTo={handlePanTo}
          />

          {/* Lazy-Loaded Heavy Modals */}
          <Suspense fallback={null}>
            {helpOpen && (
              <GuideModal isOpen={helpOpen} onClose={() => setHelpOpen(false)} />
            )}

            {civilizationOpen && (
              <CivilizationModal
                isOpen={civilizationOpen}
                onClose={() => {
                  setCivilizationOpen(false);
                  setCivilizationRequestedTab(null);
                  setCivilizationFocus(null);
                }}
                simulation={simInstance}
                requestedTab={civilizationRequestedTab}
                focusTarget={civilizationFocus}
                onSelectAgent={(id) => {
                  handleSelectAgentById(id);
                  setCivilizationOpen(false);
                }}
                onSelectSettlement={handleSelectSettlementById}
                onSelectBuilding={(buildingId) => {
                  handleSelectBuildingById(buildingId);
                  setCivilizationOpen(false);
                }}
                onFollowAgent={(id) => {
                  handleFollowAgent(id);
                  setCivilizationOpen(false);
                }}
                onImposeSanctions={handleImposeSanctions}
                onIssueUltimatum={handleIssueUltimatum}
                onLaunchNuke={handleLaunchNuke}
                onLaunchSpyOp={handleLaunchSpyOp}
                onAdvanceWonder={handleAdvanceWonder}
                onCommissionWonder={handleCommissionWonder}
                onToggleScholarFocus={handleToggleScholarFocus}
                onSetGovernment={handleSetGovernment}
                onSetLaw={handleSetLaw}
                onEnactCountermeasure={handleEnactCountermeasure}
                onExportWorld={handleExportWorld}
                onExportChronicle={handleExportChronicle}
                onImportWorld={handleImportWorld}
                onRenameSettlement={handleRenameSettlement}
                onRenameAgent={handleRenameAgent}
                onPanTo={handlePanTo}
              />
            )}
            {summaryOpen && (
              <WorldSummaryModal
                isOpen={summaryOpen}
                simulation={simInstance}
                onClose={() => setSummaryOpen(false)}
                onOpenChancellery={(tab) => {
                  setSummaryOpen(false);
                  setCivilizationRequestedTab(tab);
                  setCivilizationOpen(true);
                }}
                onSelectSettlement={handleSelectSettlementById}
                onSelectAgent={handleSelectAgentById}
                onExportChronicle={handleExportChronicle}
                onReturnToMenu={handleReturnToMenu}
              />
            )}
          </Suspense>

          <EpochCelebrationBanner
            event={activeCelebration}
            queueCount={Math.max(0, celebrationQueue.length - 1)}
            onLocate={(x, y, settlementId) => {
              if (settlementId != null) {
                handleSelectSettlementById(settlementId);
              } else {
                handlePanTo(x, y);
              }
            }}
            onOpenChancellery={(tab) => {
              setCivilizationRequestedTab(tab);
              setCivilizationOpen(true);
            }}
            onOpenWorldSummary={() => setSummaryOpen(true)}
            onDismiss={() => setCelebrationQueue((prev) => prev.slice(1))}
          />

          {/* Spatial Map Hover Tooltip */}
          <MapHoverTooltip />
        </>
      )}

      {/* Notification Toast */}
      <NotificationToast
        message={notification}
        placement={gameScreen === 'title' ? 'title' : 'hud'}
        onDismiss={() => {
          if (notificationTimeoutRef.current) clearTimeout(notificationTimeoutRef.current);
          setNotification(null);
        }}
      />
    </div>
  );
};

export default App;
