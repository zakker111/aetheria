// Dedicated Web Worker Runtime for Aetheria Simulation Engine
// Runs Simulation.tick() completely off the main UI thread, transfers compact
// binary SoA ArrayBuffer frames with backpressure, and services typed RPCs.

import { Simulation } from '../simulation/simulation.js';
import { Building } from '../simulation/building.js';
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
} from '../simulation/worldSnapshot';
import {
  PaletteRegistry,
  packSimulationFrame,
} from './frameBuffer';

interface WorkerScopeLike {
  postMessage: (message: any, transfer?: Transferable[]) => void;
  onmessage: ((e: MessageEvent) => void) | null;
}
declare const self: WorkerScopeLike;

const SIM_EVENT_NAMES = [
  'AGENT_CREATED',
  'AGENT_DIED',
  'CONSTRUCTION_COMPLETED',
  'BLUEPRINT_PLACED',
  'DIPLOMATIC_EVENT',
  'WARBAND_MOBILIZED',
  'SETTLEMENT_PLUNDERED',
  'SETTLEMENT_ANNEXED',
  'CIVILIZATION_AGE_ADVANCED',
  'MONUMENT_SURVEYED',
  'WEATHER_CHANGED',
  'LIGHTNING_STRIKE',
  'SUCCESSION_CRISIS_STARTED',
  'CROWN_USURPED',
  'REBELLION_CRUSHED',
  'AMPHIBIOUS_RAID_LAUNCHED',
  'AMPHIBIOUS_LANDING',
  'BARGE_TRADE_COMPLETED',
  'WARSHIP_COMMISSIONED',
  'NAVAL_BATTLE',
  'VESSEL_SUNK',
  'SETTLEMENTS_MERGED',
  'NUCLEAR_STRIKE',
  'NUCLEAR_WARHEAD_BUILT',
  'URBAN_REBELLION',
  'SETTLEMENT_COLLAPSED',
  'SANCTIONS_IMPOSED',
  'ULTIMATUM_ISSUED',
  'ESPIONAGE_OPERATION',
  'GUILD_FOUNDED',
  'WONDER_STAGE_COMPLETED',
  'WONDER_COMPLETED',
  'FORTIFICATIONS_BUILT',
  'WALL_BREACHED',
  'BUILDING_UPGRADED',
  'DISASTER_STRUCK',
  'REFUGEE_ARRIVED',
  'FESTIVAL_CELEBRATED',
  'COALITION_RELIEF',
  'COALITION_RESOLVED',
  'DISASTER_RELIEF',
  'GOLDEN_AGE_STARTED',
  'FESTIVAL_TRADE_FAIR',
  'CRISIS_STARTED',
  'CRISIS_COUNTERMEASURE',
  'CRISIS_RESOLVED',
  'GOVERNMENT_CHANGED',
  'LAW_ENACTED',
  'DYNASTY_FOUNDED',
  'CORONATION',
  'GREAT_FIGURE_EMERGED',
  'COUNCIL_SESSION',
  'REGIME_COUP',
  'REVOLUTION_OCCURRED',
  'VASSAL_REBELLION',
] as const;

let sim: any = null;
let palette = new PaletteRegistry();
let isPlaying = false;
let loopTimer: ReturnType<typeof setTimeout> | null = null;
let awaitingFrameAck = false;
let lastFrameSentAt = 0;
let lastHudSentAt = 0;
let lastWorldSyncTick = -1;
let lastBuildingsCount = -1;
let lastResourcesCount = -1;
let lastFortSize = -1;
let lastVesselSig = '';
let lastWarbandSig = '';
let lastTrainSig = '';
let lastSpiritSig = '';
let lastSkullCount = -1;
let includeSocietiesHud = true;
let includeDiplomacyHud = true;
let selectedEntityForTick: { kind: string; id: number | string } | null = null;

// Shadow buffers for fast sparse terrain overlay deltas
let shadowRoad: Uint8Array | null = null;
let shadowTraffic: Uint16Array | null = null;
let shadowBridge: Uint8Array | null = null;
let shadowFire: Uint16Array | null = null;
let shadowScorched: Uint8Array | null = null;
let shadowCrater: Uint8Array | null = null;
let shadowRad: Uint8Array | null = null;
let shadowIce: Uint8Array | null = null;

const pendingEvents: Array<{ name: string; data: any }> = [];

function bindSimEvents(targetSim: any) {
  if (!targetSim?.eventBus) return;
  for (let i = 0; i < SIM_EVENT_NAMES.length; i++) {
    const evName = SIM_EVENT_NAMES[i];
    targetSim.eventBus.on(evName, (data: any) => {
      if (pendingEvents.length < 250) {
        pendingEvents.push({ name: evName, data });
      }
    });
  }
}

function initShadowBuffers(world: any) {
  const len = (world.width || 160) * (world.height || 160);
  shadowRoad = new Uint8Array(world.roadTiles || len);
  shadowTraffic = new Uint16Array(world.footTraffic || len);
  shadowBridge = new Uint8Array(world.bridgeTiles || len);
  shadowFire = new Uint16Array(world.fireTiles || len);
  shadowScorched = new Uint8Array(world.scorchedTiles || len);
  shadowCrater = new Uint8Array(world.craterTiles || len);
  shadowRad = new Uint8Array(world.radiationTiles || len);
  shadowIce = new Uint8Array(world.iceTiles || len);
}

function diffLayer(src: Uint8Array | Uint16Array | null, shadow: Uint8Array | Uint16Array | null) {
  if (!src || !shadow || src.length !== shadow.length) return null;
  const idxList: number[] = [];
  const valList: number[] = [];
  for (let i = 0; i < src.length; i++) {
    const v = src[i];
    if (v !== shadow[i]) {
      shadow[i] = v;
      idxList.push(i);
      valList.push(v);
    }
  }
  if (idxList.length === 0) return null;
  return {
    indices: new Uint32Array(idxList),
    values: src instanceof Uint16Array ? new Uint16Array(valList) : new Uint8Array(valList),
  };
}

function collectOverlayDiffs(world: any) {
  if (!world || !shadowRoad) return null;
  const diffs: Record<string, any> = {};
  let anyChanged = false;

  const fireDiff = world._fireActive || sim?._fireActive || anyNonZeroShadow(shadowFire)
    ? diffLayer(world.fireTiles, shadowFire)
    : null;
  if (fireDiff) { diffs.fireTiles = fireDiff; anyChanged = true; }

  const roadDiff = world._roadActive ? diffLayer(world.roadTiles, shadowRoad) : null;
  if (roadDiff) { diffs.roadTiles = roadDiff; anyChanged = true; }

  // Foot traffic updates slowly; diff every 6 ticks
  if ((sim?.clock?.tick ?? 0) % 6 === 0 && world._roadActive) {
    const trafficDiff = diffLayer(world.footTraffic, shadowTraffic);
    if (trafficDiff) { diffs.footTraffic = trafficDiff; anyChanged = true; }
  }

  const bridgeDiff = world._bridgeActive ? diffLayer(world.bridgeTiles, shadowBridge) : null;
  if (bridgeDiff) { diffs.bridgeTiles = bridgeDiff; anyChanged = true; }

  const scorchDiff = world._scorchedActive ? diffLayer(world.scorchedTiles, shadowScorched) : null;
  if (scorchDiff) { diffs.scorchedTiles = scorchDiff; anyChanged = true; }

  const craterDiff = world._craterActive ? diffLayer(world.craterTiles, shadowCrater) : null;
  if (craterDiff) { diffs.craterTiles = craterDiff; anyChanged = true; }

  const radDiff = world._radiationActive ? diffLayer(world.radiationTiles, shadowRad) : null;
  if (radDiff) { diffs.radiationTiles = radDiff; anyChanged = true; }

  const iceDiff = world._winterIceActive || anyNonZeroShadow(shadowIce)
    ? diffLayer(world.iceTiles, shadowIce)
    : null;
  if (iceDiff) { diffs.iceTiles = iceDiff; anyChanged = true; }

  const skullCount = Array.isArray(world.skullMonuments) ? world.skullMonuments.length : 0;
  if (skullCount !== lastSkullCount) {
    lastSkullCount = skullCount;
    diffs.skullMonuments = world.skullMonuments || [];
    anyChanged = true;
  }

  if (!anyChanged) return null;
  diffs.flags = {
    _bridgeActive: Boolean(world._bridgeActive),
    _roadActive: Boolean(world._roadActive),
    _scorchedActive: Boolean(world._scorchedActive),
    _craterActive: Boolean(world._craterActive),
    _radiationActive: Boolean(world._radiationActive),
    _winterIceActive: Boolean(world._winterIceActive),
    _fireActive: Boolean(world._fireActive || sim?._fireActive),
    burningTileCount: sim?.burningTileCount || 0,
  };
  return diffs;
}

function anyNonZeroShadow(arr: Uint8Array | Uint16Array | null): boolean {
  if (!arr) return false;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] > 0) return true;
  }
  return false;
}

function snapshotBuildings(targetSim: any) {
  const list = targetSim.buildings || [];
  const out = new Array(list.length);
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    out[i] = {
      id: b.id,
      type: 'building',
      buildingType: b.buildingType,
      x: b.x,
      y: b.y,
      settlementId: b.settlementId ?? null,
      factionId: b.factionId ?? null,
      level: b.level || 1,
      levelTitle: b.levelTitle || null,
      constructionProgress: b.constructionProgress ?? 0,
      complete: Boolean(b.complete),
      isComplete: Boolean(b.isComplete),
      health: b.health ?? 100,
      maxHealth: b.maxHealth ?? 100,
      isRuined: Boolean(b.isRuined),
      ruinedAtTick: b.ruinedAtTick ?? null,
      styleEra: b.styleEra ?? null,
      storage: b.storage ? { ...b.storage } : null,
    };
  }
  return out;
}

function snapshotResources(targetSim: any) {
  const list = targetSim.resources || [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (!r || r.destroyed) continue;
    out.push({
      id: r.id,
      type: 'resource',
      resourceType: r.resourceType,
      x: r.x,
      y: r.y,
      amount: r.amount,
      maxAmount: r.maxAmount ?? r.amount,
      destroyed: false,
    });
  }
  return out;
}

function snapshotGroundItems(targetSim: any) {
  const list = targetSim.groundItems || [];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const g = list[i];
    if (!g || g.destroyed) continue;
    const tot = typeof g.total === 'function' ? g.total() : (g.totalAmount ?? 0);
    if (tot <= 0) continue;
    out.push({
      id: g.id,
      x: g.x,
      y: g.y,
      items: g.items ? { ...g.items } : {},
      destroyed: false,
      _totalVal: tot,
    });
  }
  return out;
}

function snapshotFortifications(targetSim: any) {
  const segs = targetSim.fortificationSystem?.segments;
  if (!segs || segs.size === 0) return [];
  const out = [];
  for (const seg of segs.values()) {
    out.push({
      id: seg.id,
      tileIdx: seg.tileIdx,
      x: seg.x,
      y: seg.y,
      kind: seg.kind,
      tierKey: seg.tierKey,
      hp: seg.hp,
      maxHp: seg.maxHp,
      state: seg.state,
      settlementId: seg.settlementId,
      isGate: Boolean(seg.isGate),
    });
  }
  return out;
}

function buildWorldSyncPayload(targetSim: any, forceFullStructures = false) {
  const tickNow = targetSim.clock?.tick ?? 0;
  const sMap = targetSim.settlementSystem?.settlements;
  const settlements: any[] = [];
  if (sMap) {
    for (const s of sMap.values()) {
      const sid = s.id;
      const ageInfo = targetSim.civilizationAgeSystem?.getSettlementAge?.(sid) || null;
      const ageSummary = targetSim.civilizationAgeSystem?.getSettlementAgeSummary?.(sid) || null;
      const nuclearProgram = targetSim.civilizationAgeSystem?.getNuclearProgram?.(sid) || null;
      const nuclearInfra = targetSim.civilizationAgeSystem?.getNuclearInfrastructureStatus?.(sid) || null;
      const wonderState = targetSim.civilizationAgeSystem?.getWonderState?.(sid) || null;
      const completedWonders = targetSim.civilizationAgeSystem?.getCompletedWonders?.(sid) || [];
      const politics = targetSim.politicsSystem?.getSettlementPolitics?.(sid) || null;
      const governance = targetSim.governanceSystem?.getSettlementGovernance?.(sid, { includeCatalog: true }) || null;
      const fortSummary = targetSim.fortificationSystem?.getSettlementFortificationSummary?.(sid) || null;
      const guilds = targetSim.espionageSystem?.getSettlementGuilds?.(sid) || null;
      const dominantCreed = targetSim.religionSystem?.getDominantSettlementCreed?.(sid) || null;

      settlements.push({
        id: s.id,
        name: s.name,
        tier: s.tier || 'Village',
        tierIcon: s.tierIcon || '🏡',
        center: s.center ? { x: s.center.x, y: s.center.y } : null,
        radius: s.radius || 8,
        territoryTiles: Array.isArray(s.territoryTiles) ? s.territoryTiles : [],
        population: s.population ?? (s.agentIds ? s.agentIds.size : 0),
        peakPopulation: s.peakPopulation ?? s.population ?? 0,
        stockpile: s.stockpile ? { ...s.stockpile } : { food: 0, wood: 0, ore: 0, stone: 0 },
        leadership: s.leadership || null,
        leadershipTitle: s.leadershipTitle || 'Chief',
        factionId: s.factionId ?? null,
        factionColor: s.factionColor || s.color || '#f59e0b',
        color: s.color || s.factionColor || '#f59e0b',
        bannerColor: s.bannerColor || s.factionColor || '#f59e0b',
        bannerSymbol: s.bannerSymbol || null,
        unrest: s.unrest || 0,
        culture: s.culture ? { ...s.culture } : null,
        growthTrend: s.growthTrend || 'stable',
        ruined: Boolean(s.ruined),
        ruinedAtTick: s.ruinedAtTick ?? null,
        foundedAt: s.foundedAt ?? 0,
        vassalOf: s.vassalOf ?? null,
        overlordId: s.overlordId ?? null,
        tributeTo: s.tributeTo ?? null,
        stats: s.stats ? { ...s.stats } : {},
        history: Array.isArray(s.history) ? s.history.slice(-120) : [],
        buildingsCount: s.buildings ? s.buildings.length : 0,
        // Attached precomputed subsystem summaries for O(1) mirror lookups
        _age: ageInfo,
        _ageSummary: ageSummary,
        _nuclearProgram: nuclearProgram,
        _nuclearInfra: nuclearInfra,
        _wonderState: wonderState,
        _completedWonders: completedWonders,
        _politics: politics,
        _governance: governance,
        _fortSummary: fortSummary,
        _guilds: guilds,
        _dominantCreed: dominantCreed,
      });
    }
  }

  // Relations matrix for settlements
  const relationsList: Array<{ key: string; rel: any }> = [];
  const dip = targetSim.diplomacySystem;
  if (dip?.relations) {
    for (const [k, v] of dip.relations.entries()) {
      relationsList.push({ key: k, rel: v ? { ...v } : v });
    }
  }

  // Creed registry lookup
  const creeds: Array<[string, any]> = [];
  if (targetSim.religionSystem?.getCreed && settlements.length > 0) {
    const seen = new Set<string>();
    for (const s of settlements) {
      const cid = s.culture?.beliefId || s._dominantCreed?.id;
      if (cid && !seen.has(cid)) {
        seen.add(cid);
        const cObj = targetSim.religionSystem.getCreed(cid);
        if (cObj) creeds.push([cid, cObj]);
      }
    }
  }

  const bLen = targetSim.buildings?.length ?? 0;
  const rLen = targetSim.resources?.length ?? 0;
  const fSize = targetSim.fortificationSystem?.segments?.size ?? 0;
  const includeStructures =
    forceFullStructures ||
    tickNow % 5 === 0 ||
    bLen !== lastBuildingsCount ||
    rLen !== lastResourcesCount ||
    fSize !== lastFortSize;

  let buildings: any[] | undefined;
  let resources: any[] | undefined;
  let groundItems: any[] | undefined;
  let fortifications: any[] | undefined;
  if (includeStructures) {
    lastBuildingsCount = bLen;
    lastResourcesCount = rLen;
    lastFortSize = fSize;
    buildings = snapshotBuildings(targetSim);
    resources = snapshotResources(targetSim);
    groundItems = snapshotGroundItems(targetSim);
    fortifications = snapshotFortifications(targetSim);
  }

  // Sidecar metadata only when changed
  const vessels = targetSim.navalSystem?.vessels || [];
  const vSig = `${vessels.length}:${vessels[0]?.id ?? 0}:${vessels[vessels.length - 1]?.id ?? 0}`;
  let vesselMeta: Record<number, any> | undefined;
  if (forceFullStructures || vSig !== lastVesselSig || tickNow % 10 === 0) {
    lastVesselSig = vSig;
    vesselMeta = {};
    for (let i = 0; i < vessels.length; i++) {
      const v = vessels[i];
      if (!v || v._sunk) continue;
      vesselMeta[v.id] = {
        name: v.name || null,
        vesselClass: v.vesselClass || null,
        bannerColor: v.bannerColor || null,
        cargoResource: v.cargo?.resource || null,
        cargoAmount: v.cargo?.amount || 0,
      };
    }
  }

  const wbMap = targetSim.warfareSystem?.warbands;
  const wbCount = wbMap ? wbMap.size : 0;
  const wbSig = `${wbCount}:${tickNow % 8 === 0 ? tickNow : 0}`;
  let warbandMeta: Record<number, any> | undefined;
  if (forceFullStructures || wbSig !== lastWarbandSig) {
    lastWarbandSig = wbSig;
    warbandMeta = {};
    if (wbMap) {
      for (const wb of wbMap.values()) {
        if (!wb || !wb.active || wb.state === 'destroyed') continue;
        warbandMeta[wb.id] = {
          settlementName: wb.settlementName || null,
          bannerColor: wb.bannerColor || '#ef4444',
          role: wb.role || 'army',
          soldiersCount: wb.soldiers?.length || wb.markerSize || 1,
          plunderCargo: wb.plunderCargo ? { ...wb.plunderCargo } : null,
        };
      }
    }
  }

  const trains = targetSim.infrastructureSystem?.railConvoys || [];
  const tSig = `${trains.length}:${trains[0]?.id ?? 0}`;
  let trainMeta: Record<number, any> | undefined;
  if (forceFullStructures || tSig !== lastTrainSig || tickNow % 12 === 0) {
    lastTrainSig = tSig;
    trainMeta = {};
    for (let i = 0; i < trains.length; i++) {
      const c = trains[i];
      if (!c || c.state === 'wrecked') continue;
      trainMeta[c.id] = {
        name: c.name || 'Freight Train',
        originName: c.originName || 'Origin',
        targetName: c.targetName || 'Destination',
        factionColor: c.factionColor || '#f59e0b',
        cargoType: c.cargoType || 'mixed',
        cargoAmount: c.cargoAmount || 0,
      };
    }
  }

  const spirits = targetSim.spectralSpirits || [];
  const spSig = `${spirits.length}:${spirits[0]?.id ?? 0}`;
  let spiritNames: Record<number, string> | undefined;
  if (forceFullStructures || spSig !== lastSpiritSig) {
    lastSpiritSig = spSig;
    spiritNames = {};
    for (let i = 0; i < spirits.length; i++) {
      if (spirits[i]) spiritNames[spirits[i].id] = spirits[i].name || 'Spirit';
    }
  }

  // Top living heroes summary for WorldSummaryModal
  const livingHeroes: any[] = [];
  const allAgents = targetSim.agents || [];
  for (let i = 0; i < allAgents.length; i++) {
    const a = allAgents[i];
    if (!a || !a.alive) continue;
    if (a.isMonarch || (a.kills || 0) >= 2 || (a.buildingsBuilt || 0) >= 3 || Boolean(a.legendaryWeapon)) {
      livingHeroes.push({
        id: a.id,
        name: a.name,
        surname: a.surname || null,
        epithet: a.epithet || null,
        isMonarch: Boolean(a.isMonarch),
        job: a.job,
        jobTitle: a.jobTitle || a.job || 'Citizen',
        kills: a.kills || 0,
        buildingsBuilt: a.buildingsBuilt || 0,
        legendaryWeapon: a.legendaryWeapon || null,
      });
    }
  }
  livingHeroes.sort((a, b) => ((b.kills || 0) + (b.buildingsBuilt || 0) * 2) - ((a.kills || 0) + (a.buildingsBuilt || 0) * 2));
  if (livingHeroes.length > 6) livingHeroes.length = 6;

  return {
    tick: tickNow,
    seed: targetSim.seed,
    maxAgents: targetSim.maxAgents ?? 420,
    worldConfig: targetSim.worldConfig ? { ...targetSim.worldConfig } : null,
    birthsThisSession: targetSim.birthsThisSession || 0,
    deathsThisSession: targetSim.deathsThisSession || 0,
    totalBirths: targetSim.totalBirths || 0,
    mortalityStats: targetSim.mortalityStats ? { ...targetSim.mortalityStats } : null,
    settlements,
    creeds,
    activeWars: Array.isArray(dip?.activeWars) ? dip.activeWars : [],
    warHistory: Array.isArray(dip?.warHistory) ? dip.warHistory.slice(0, 60) : [],
    treaties: Array.isArray(dip?.treaties) ? dip.treaties : [],
    diplomaticHistory: Array.isArray(dip?.diplomaticHistory) ? dip.diplomaticHistory.slice(0, 60) : [],
    nuclearStats: dip?.nuclearStats ? { ...dip.nuclearStats } : null,
    relations: relationsList,
    tradeRoutes: Array.isArray(targetSim.tradeSystem?.tradeRoutes) ? targetSim.tradeSystem.tradeRoutes : [],
    weather: targetSim.weatherSystem
      ? {
          currentWeather: targetSim.weatherSystem.currentWeather || 'clear',
          intensity: targetSim.weatherSystem.intensity ?? 0,
          info: targetSim.weatherSystem.getWeatherInfo?.() || null,
        }
      : null,
    dominantAge: targetSim.civilizationAgeSystem?.getDominantAge?.() || null,
    activeCrises: targetSim.crisisSystem?.getActiveCrises?.() || [],
    crisisHistory: Array.isArray(targetSim.crisisSystem?.crisisHistory) ? targetSim.crisisSystem.crisisHistory.slice(-40) : [],
    chronicleHighlights: targetSim.chronicleSystem?.getHighlights?.(90) || [],
    fallenSettlements: Array.isArray(targetSim.fallenSettlements) ? targetSim.fallenSettlements : [],
    fallenHeroes: Array.isArray(targetSim.fallenHeroes) ? targetSim.fallenHeroes.slice(0, 80) : [],
    livingHeroes,
    buildings,
    resources,
    groundItems,
    fortifications,
    vesselMeta,
    warbandMeta,
    trainMeta,
    spiritNames,
  };
}

function sendFrameAndSync(forceHud = false, forceWorldSync = false) {
  if (!sim) return;
  const tickNow = sim.clock?.tick ?? 0;
  const prevLen = palette.colors.length;
  const frameBuf = packSimulationFrame(sim, palette);
  const paletteUpdated = palette.colors.length !== prevLen ? [...palette.colors] : undefined;
  const overlayDiffs = collectOverlayDiffs(sim.world);

  let worldSync: any = undefined;
  if (forceWorldSync || lastWorldSyncTick < 0 || tickNow - lastWorldSyncTick >= 3) {
    lastWorldSyncTick = tickNow;
    worldSync = buildWorldSyncPayload(sim, forceWorldSync);
  }

  const now = Date.now();
  const hudInterval = (sim.clock?.speed ?? 1) >= 8 ? 360 : 240;
  let hudSnapshot: any = undefined;
  if (forceHud || now - lastHudSentAt >= hudInterval) {
    lastHudSentAt = now;
    hudSnapshot = buildWorldHudSnapshot(sim, includeSocietiesHud, includeDiplomacyHud);
  }

  const events = pendingEvents.length > 0 ? pendingEvents.splice(0, pendingEvents.length) : undefined;

  const transferables: Transferable[] = [frameBuf];
  if (overlayDiffs) {
    for (const k of Object.keys(overlayDiffs)) {
      const layer = overlayDiffs[k];
      if (layer && layer.indices instanceof Uint32Array) {
        transferables.push(layer.indices.buffer, layer.values.buffer);
      }
    }
  }

  awaitingFrameAck = true;
  lastFrameSentAt = now;

  self.postMessage(
    {
      type: 'FRAME',
      buffer: frameBuf,
      palette: paletteUpdated,
      overlayDiffs,
      worldSync,
      hudSnapshot,
      events,
    },
    transferables
  );
}

function sendFullWorldInit(targetSim: any, requestId?: number) {
  sim = targetSim;
  palette = new PaletteRegistry();
  lastWorldSyncTick = -1;
  lastBuildingsCount = -1;
  lastResourcesCount = -1;
  lastFortSize = -1;
  lastVesselSig = '';
  lastWarbandSig = '';
  lastTrainSig = '';
  lastSpiritSig = '';
  lastSkullCount = -1;
  pendingEvents.length = 0;

  bindSimEvents(sim);
  initShadowBuffers(sim.world);

  const w = sim.world;
  const worldPayload = {
    width: w.width,
    height: w.height,
    seed: w.seed,
    elevation: new Float32Array(w.elevation),
    moisture: new Float32Array(w.moisture),
    temperature: new Float32Array(w.temperature),
    waterLevel: new Float32Array(w.waterLevel),
    biome: [...w.biome],
    riverFlow: new Float32Array(w.riverFlow),
    isRiverSource: new Uint8Array(w.isRiverSource),
    lakeTiles: new Uint8Array(w.lakeTiles),
    roadTiles: new Uint8Array(w.roadTiles),
    footTraffic: new Uint16Array(w.footTraffic),
    bridgeTiles: new Uint8Array(w.bridgeTiles),
    fireTiles: new Uint16Array(w.fireTiles),
    scorchedTiles: new Uint8Array(w.scorchedTiles),
    craterTiles: new Uint8Array(w.craterTiles),
    radiationTiles: new Uint8Array(w.radiationTiles),
    iceTiles: new Uint8Array(w.iceTiles),
    _bridgeActive: Boolean(w._bridgeActive),
    _roadActive: Boolean(w._roadActive),
    _scorchedActive: Boolean(w._scorchedActive),
    _craterActive: Boolean(w._craterActive),
    _radiationActive: Boolean(w._radiationActive),
    _winterIceActive: Boolean(w._winterIceActive),
    _fireActive: Boolean(w._fireActive || sim._fireActive),
    skullMonuments: w.skullMonuments || [],
  };

  const frameBuf = packSimulationFrame(sim, palette);
  const worldSync = buildWorldSyncPayload(sim, true);
  const hudSnapshot = buildWorldHudSnapshot(sim, includeSocietiesHud, includeDiplomacyHud);
  lastHudSentAt = Date.now();
  lastWorldSyncTick = sim.clock?.tick ?? 0;

  self.postMessage(
    {
      type: 'WORLD_INIT_SYNC',
      requestId,
      world: worldPayload,
      palette: [...palette.colors],
      buffer: frameBuf,
      worldSync,
      hudSnapshot,
    },
    [
      frameBuf,
      worldPayload.elevation.buffer,
      worldPayload.moisture.buffer,
      worldPayload.temperature.buffer,
      worldPayload.waterLevel.buffer,
      worldPayload.riverFlow.buffer,
      worldPayload.isRiverSource.buffer,
      worldPayload.lakeTiles.buffer,
      worldPayload.roadTiles.buffer,
      worldPayload.footTraffic.buffer,
      worldPayload.bridgeTiles.buffer,
      worldPayload.fireTiles.buffer,
      worldPayload.scorchedTiles.buffer,
      worldPayload.craterTiles.buffer,
      worldPayload.radiationTiles.buffer,
      worldPayload.iceTiles.buffer,
    ]
  );

  scheduleNextTick();
}

function scheduleNextTick() {
  if (loopTimer !== null) {
    clearTimeout(loopTimer);
    loopTimer = null;
  }
  if (!sim || !isPlaying) return;
  const speed = sim.clock?.speed ?? 0;
  if (speed <= 0) return;

  // Max speed (16x+): yield 0ms between adaptive slices so RPCs stay responsive
  // Normal speeds (0.5x..8x): honor calibrated god-game interval
  const delayMs = speed >= 16 ? 0 : Math.max(8, Math.round(350 / speed));
  loopTimer = setTimeout(runTickStep, delayMs);
}

function runTickStep() {
  loopTimer = null;
  if (!sim || !isPlaying) return;
  const speed = sim.clock?.speed ?? 0;
  if (speed <= 0) return;

  if (speed >= 16) {
    // Max Speed: push maximum simulation ticks within ~20ms slice while keeping
    // main-thread rendering pinned cleanly at 60 FPS via frame backpressure.
    const sliceStart = performance.now();
    let ran = 0;
    const maxBatch = 6;
    while (ran < maxBatch && (ran === 0 || performance.now() - sliceStart < 20)) {
      sim.tick();
      ran++;
      if ((sim.clock?.speed ?? 0) <= 0) break;
    }

    const now = Date.now();
    // Respect backpressure so we never queue stale frames on main thread,
    // with 120ms failsafe unlock in case tab was backgrounded.
    if (!awaitingFrameAck || now - lastFrameSentAt > 120) {
      sendFrameAndSync(false, false);
    }
  } else {
    sim.tick();
    sendFrameAndSync(false, false);
  }

  scheduleNextTick();
}

function inspectAtPoint(x: number, y: number) {
  if (!sim) return null;
  let closest: any = null;

  let minAgentDist = 2.6;
  for (const agent of sim.agents) {
    if (!agent.alive) continue;
    const d = Math.hypot(agent.x - x, agent.y - y);
    const isFlying =
      agent.combat?.isFlying ||
      agent.combatRole === 'plane' ||
      agent.combat?.weaponType === 'plane' ||
      agent.combat?.weaponType === 'drone' ||
      agent.combat?.weaponType === 'orbital_striker';
    const limit = isFlying ? 3.2 : minAgentDist;
    if (d < limit && (d < minAgentDist || isFlying)) {
      minAgentDist = d;
      closest = buildAgentInspectPayload(sim, agent.id, agent);
    }
  }

  if (!closest && sim.infrastructureSystem?.railConvoys?.length > 0) {
    let minTrainDist = 2.4;
    for (const c of sim.infrastructureSystem.railConvoys) {
      if (!c || c.state === 'wrecked') continue;
      const d = Math.hypot((c.x ?? 0) - x, (c.y ?? 0) - y);
      if (d < minTrainDist) {
        minTrainDist = d;
        closest = buildTrainInspectPayload(sim, c);
      }
    }
  }

  if (!closest && sim.navalSystem?.vessels?.length > 0) {
    let minVesselDist = 2.2;
    for (const v of sim.navalSystem.vessels) {
      if (!v || v._sunk) continue;
      const d = Math.hypot((v.x ?? 0) - x, (v.y ?? 0) - y);
      if (d < minVesselDist) {
        minVesselDist = d;
        closest = buildVesselInspectPayload(sim, v);
      }
    }
  }

  if (!closest && sim.warfareSystem?.warbands) {
    let minWbDist = 2.5;
    for (const wb of sim.warfareSystem.warbands.values()) {
      if (!wb || !wb.active || wb.state === 'destroyed') continue;
      let cx = wb.centroidX ?? wb.x;
      let cy = wb.centroidY ?? wb.y;
      if ((cx === undefined || cy === undefined) && Array.isArray(wb.soldiers) && wb.soldiers.length > 0) {
        let sx = 0, sy = 0, cnt = 0;
        for (let i = 0; i < wb.soldiers.length; i++) {
          const ag = sim._agentById?.(wb.soldiers[i]);
          if (ag && ag.alive) { sx += ag.x; sy += ag.y; cnt++; }
        }
        if (cnt > 0) { cx = sx / cnt; cy = sy / cnt; }
      }
      if (cx === undefined || cy === undefined) continue;
      const d = Math.hypot(cx - x, cy - y);
      if (d < minWbDist) {
        minWbDist = d;
        closest = buildWarbandInspectPayload(sim, wb);
      }
    }
  }

  if (!closest && sim.animalSystem?.animals?.length > 0) {
    let minAnimalDist = 1.8;
    for (const animal of sim.animalSystem.animals) {
      if (!animal || animal.alive === false) continue;
      const d = Math.hypot((animal.x ?? 0) - x, (animal.y ?? 0) - y);
      if (d < minAnimalDist) {
        minAnimalDist = d;
        closest = buildAnimalInspectPayload(sim, animal);
      }
    }
  }

  if (!closest) {
    let minBldDist = 2.2;
    for (const b of sim.buildings) {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < minBldDist) {
        minBldDist = d;
        closest = buildBuildingInspectPayload(sim, b);
      }
    }
  }

  if (!closest) {
    let minResDist = 1.8;
    for (const r of sim.resources) {
      if (!r || r.destroyed) continue;
      const d = Math.hypot(r.x - x, r.y - y);
      if (d < minResDist) {
        minResDist = d;
        closest = { kind: 'resource', entity: { ...r } };
      }
    }
  }

  if (!closest && sim.settlementSystem) {
    let minSetDist = 4.0;
    for (const s of sim.settlementSystem.settlements.values()) {
      if (!s.center) continue;
      const d = Math.hypot(s.center.x - x, s.center.y - y);
      const tierRadius = s.tier === 'City' ? 25 : s.tier === 'Town' ? 20 : s.tier === 'Village' ? 16 : 12;
      if (d < 6.0 || d < tierRadius * 0.6) {
        if (d < minSetDist || !closest) {
          minSetDist = d;
          closest = buildSettlementInspectPayload(sim, s);
        }
      }
    }
  }

  return closest;
}

function executeToolInWorker(tool: string, x: number, y: number) {
  if (!sim || !sim.world) return { ok: false };
  const w = sim.world.width || 160;
  const h = sim.world.height || 160;
  if (x < 0 || x >= w || y < 0 || y >= h) return { ok: false };

  const tx = Math.floor(x);
  const ty = Math.floor(y);
  let toast: string | null = null;
  let sfx: string | null = null;
  let effect: any = null;
  let inspected: any = undefined;
  let clearSelection = false;
  let terrainUpdated: any = null;

  switch (tool) {
    case 'inspect': {
      sfx = 'click';
      inspected = inspectAtPoint(x, y);
      sim.selectedEntityId = inspected?.entity?.id ?? null;
      break;
    }
    case 'spawn_agent': {
      const agent = sim.spawnCitizenAt
        ? sim.spawnCitizenAt(x, y)
        : (sim.world.isWalkable(tx, ty) ? sim.spawnAgent(x, y) : null);
      if (agent) {
        sfx = 'bless';
        effect = { type: 'bless', x: agent.x, y: agent.y, duration: 700 };
        toast = `👤 Spawned ${agent.name} (${sim.agents.length} citizens)!`;
      } else {
        toast = 'Cannot spawn on water, walls, or impassable terrain!';
      }
      break;
    }
    case 'create_food': {
      if (sim.world.isWalkable(tx, ty)) {
        const list = sim.spawnResourceCluster
          ? sim.spawnResourceCluster(x, y, 'food', 4, 2.5)
          : [sim.createResource(x, y, 'food', 45)];
        sfx = 'bless';
        toast = `🌾 Blessed with fertile crop cluster (${list.length} nodes)!`;
      }
      break;
    }
    case 'create_water': {
      if (sim.world.isWalkable(tx, ty)) {
        const list = sim.spawnResourceCluster
          ? sim.spawnResourceCluster(x, y, 'water', 3, 2.0)
          : [sim.createResource(x, y, 'water', 100)];
        sfx = 'rain';
        toast = `💧 Pure crystal springs emerged (${list.length} pools)!`;
      }
      break;
    }
    case 'create_wood': {
      if (sim.world.isWalkable(tx, ty)) {
        const list = sim.spawnResourceCluster
          ? sim.spawnResourceCluster(x, y, 'wood', 4, 2.5)
          : [sim.createResource(x, y, 'wood', 50)];
        sfx = 'bless';
        toast = `🌲 Lush timber grove sprouted (${list.length} trees)!`;
      }
      break;
    }
    case 'create_ore': {
      if (sim.world.isWalkable(tx, ty)) {
        const list = sim.spawnResourceCluster
          ? sim.spawnResourceCluster(x, y, 'ore', 4, 2.5)
          : [sim.createResource(x, y, 'ore', 60)];
        sfx = 'build';
        toast = `⛏️ Rich mineral outcrop formed (${list.length} veins)!`;
      }
      break;
    }
    case 'create_iron_mountain': {
      if (sim.world.isWalkable(tx, ty)) {
        sim.createMountainDeposit?.(x, y, 'iron_mountain');
        sfx = 'build';
        effect = { type: 'bounty', x, y };
        toast = '⛰️ Massive Iron Mountain Lode raised! (Unlocked for Epoch 2+ miners, 420 reserve)';
      } else {
        toast = 'Mountain deposits must be raised on walkable terrain!';
      }
      break;
    }
    case 'create_uranium_mountain': {
      if (sim.world.isWalkable(tx, ty)) {
        sim.createMountainDeposit?.(x, y, 'uranium_mountain');
        sfx = 'build';
        effect = { type: 'bounty', x, y };
        toast = '☢️ Glowing Uranium Mountain Vein surfaced! (Unlocked for Epoch 8+ miners, 280 reserve)';
      } else {
        toast = 'Uranium veins must be surfaced on walkable terrain!';
      }
      break;
    }
    case 'create_bounty': {
      if (sim.world.isWalkable(tx, ty)) {
        const list = sim.spawnAbundantBounty
          ? sim.spawnAbundantBounty(x, y)
          : [
              sim.createResource(x, y, 'wood', 50),
              sim.createResource(x, y, 'water', 100),
              sim.createResource(x, y, 'ore', 60),
            ];
        sfx = 'bless';
        effect = { type: 'bounty', x, y };
        toast = `✨ Divine Bounty! Spawned ${list.length} nodes of wood, water, ore & food!`;
      }
      break;
    }
    case 'build_dock': {
      const res = sim.navalSystem?.placeDockBlueprint(x, y);
      if (res?.success) {
        sfx = 'build';
        toast = `⚓ Planned harbor dock blueprint${res.settlement ? ` for ${res.settlement.name}` : ''} at (${res.dock.x}, ${res.dock.y})!`;
      } else {
        toast = res?.reason || 'Docks must be placed along a shoreline next to water!';
      }
      break;
    }
    case 'build_bridge': {
      const res = sim.infrastructureSystem?.placeBridgeAt(x, y, 10);
      if (res?.success) {
        sfx = 'build';
        toast = `🌉 Built ${res.span}-tile timber bridge across the waters!`;
      } else {
        toast = res?.message || res?.reason || 'Click on a river or narrow strait (1–10 tiles wide) to span a bridge!';
      }
      break;
    }
    case 'build_wall': {
      const res = sim.fortificationSystem?.placeWallAt(x, y);
      if (res?.success) {
        sfx = 'build';
        if (res.action === 'repaired') {
          toast = `🔧 Repaired breached ${res.segment?.kind || 'wall'} at (${res.segment?.x}, ${res.segment?.y})!`;
        } else if (res.action === 'toggled') {
          toast = `🚪 Converted segment at (${res.segment?.x}, ${res.segment?.y}) to a ${res.segment?.kind}!`;
        } else {
          toast = `🧱 Built ${res.segment?.kind || 'wall'}${res.settlement ? ` for ${res.settlement.name}` : ''} at (${tx}, ${ty})!`;
        }
      } else {
        toast = res?.reason || 'Click on walkable terrain to build a fortified wall or gate!';
      }
      break;
    }
    case 'build_tower': {
      const res = sim.fortificationSystem?.placeTowerAt(x, y);
      if (res?.success) {
        sfx = 'build';
        toast = `🗼 Raised defensive Watchtower${res.settlement ? ` for ${res.settlement.name}` : ''} at (${tx}, ${ty})!`;
      } else {
        toast = res?.reason || 'Click on clear walkable terrain to raise a Watchtower!';
      }
      break;
    }
    case 'build_house':
    case 'build_workshop':
    case 'build_farm':
    case 'build_temple':
    case 'build_church':
    case 'build_shrine':
    case 'build_cemetery': {
      const type = String(tool).replace('build_', '');
      const hasWall = Boolean(sim.fortificationSystem?.getSegmentAt?.(tx, ty));
      const hasBuilding =
        Array.isArray(sim.buildings) &&
        sim.buildings.some((ex: any) => ex && !ex.isRuined && Math.hypot(ex.x - tx, ex.y - ty) < 1.5);
      const canBuildOnLand = typeof sim.world.isBuildableLand === 'function'
        ? sim.world.isBuildableLand(tx, ty)
        : sim.world.isWalkable(tx, ty);
      if (canBuildOnLand && !hasWall && !hasBuilding) {
        let nearestS: any = null;
        let minSDist = 24.0;
        if (sim.settlementSystem) {
          for (const s of sim.settlementSystem.settlements.values()) {
            if (!s || s.ruined || !s.center) continue;
            const d = Math.hypot(s.center.x - tx, s.center.y - ty);
            if (d < minSDist) { minSDist = d; nearestS = s; }
          }
        }
        const b = new Building(tx, ty, type, sim.idGen, nearestS ? nearestS.id : null, nearestS ? nearestS.factionId : null);
        b.constructionProgress = 0;
        b.complete = false;
        b.isComplete = false;
        sim.buildings.push(b);
        sim.world.addToSpatialIndex(tx, ty, b);
        sim.world.entityRegistry?.set(b.id, b);
        sim._occStamp = -1;
        sim._invalidateBuildingCache?.();
        if (nearestS) {
          if (!nearestS.buildings) nearestS.buildings = [];
          nearestS.buildings.push(b);
        }
        sfx = 'build';
        toast = `Planned ${type} blueprint${nearestS ? ` for ${nearestS.name}` : ''} at (${tx}, ${ty})!`;
      } else {
        toast = 'Invalid or occupied terrain for building blueprint!';
      }
      break;
    }
    case 'bless': {
      let blessedCount = 0;
      for (const agent of sim.agents) {
        if (!agent.alive) continue;
        if (Math.hypot(agent.x - x, agent.y - y) <= 8) {
          agent.needs.food = 100;
          agent.needs.water = 100;
          agent.needs.rest = 100;
          agent.needs.social = 100;
          agent.needs.health = 100;
          agent.health = agent.maxHealth ?? 100;
          agent.wounded = false;
          agent.woundRecovery = 0;
          if (agent.combat) agent.combat.health = agent.health;
          if (agent.religion) agent.religion.faith = Math.min(100, (agent.religion.faith ?? 50) + 15);
          blessedCount++;
        }
      }
      sfx = 'bless';
      effect = { type: 'bless', x, y };
      toast = `Divine blessing healed & restored ${blessedCount} citizens!`;
      break;
    }
    case 'inspire_faith': {
      let nearestCreed: string | null = null;
      let minDist = 26;
      if (sim.settlementSystem?.settlements) {
        for (const s of sim.settlementSystem.settlements.values()) {
          if (!s || s.ruined || !s.center) continue;
          const d = Math.hypot(s.center.x - x, s.center.y - y);
          if (d < minDist) { minDist = d; nearestCreed = s.culture?.beliefId || null; }
        }
      }
      const res = sim.religionSystem?.inspireArea?.(x, y, 9, nearestCreed) || { inspired: 0, converted: 0 };
      sfx = 'bless';
      effect = { type: 'bless', x, y, duration: 1000 };
      toast = `🙏 Sacred revelation inspired ${res.inspired} citizens${res.converted > 0 ? ` (${res.converted} converted)` : ''}!`;
      break;
    }
    case 'inspire_wonder': {
      const res = sim.inspireWonderAt?.(x, y);
      if (res?.ok) {
        sfx = 'bless';
        effect = { type: 'inspire_wonder', x, y, duration: 1100 };
        toast = `🏛️ Inspired ${res.label} in ${res.settlementName}!`;
      } else {
        toast = res?.reason || 'Click closer to a living settlement to inspire a Wonder!';
      }
      break;
    }
    case 'raise_terrain':
    case 'lower_terrain': {
      const delta = tool === 'raise_terrain' ? 18 : -18;
      const res = sim.sculptTerrainAt?.(x, y, delta);
      if (res?.changedTiles > 0) {
        sfx = 'build';
        effect = { type: tool, x, y, duration: 900 };
        const patch: any[] = [];
        const pad = 4;
        const x0 = Math.max(0, tx - pad);
        const x1 = Math.min(w - 1, tx + pad);
        const y0 = Math.max(0, ty - pad);
        const y1 = Math.min(h - 1, ty + pad);
        for (let py = y0; py <= y1; py++) {
          for (let px = x0; px <= x1; px++) {
            const idx = py * w + px;
            patch.push({
              idx,
              elevation: sim.world.elevation[idx],
              waterLevel: sim.world.waterLevel[idx],
              biome: sim.world.biome[idx],
              lakeTile: sim.world.lakeTiles[idx],
            });
          }
        }
        terrainUpdated = { tx, ty, radius: 3, patch };
        toast =
          tool === 'raise_terrain'
            ? `🏔️ Elevated terrain at (${tx}, ${ty}) (${res.changedTiles} tiles${res.waterCrossings > 0 ? `, ${res.waterCrossings} raised from sea` : ''})!`
            : `🕳️ Excavated basin at (${tx}, ${ty}) (${res.changedTiles} tiles${res.waterCrossings > 0 ? `, ${res.waterCrossings} flooded` : ''})!`;
      } else {
        toast =
          tool === 'raise_terrain'
            ? 'Terrain already at maximum elevation or protected settlement core!'
            : 'Terrain already at ocean depth or protected settlement core!';
      }
      break;
    }
    case 'declare_war': {
      let closestS: any = null;
      let minDist = 30.0;
      for (const s of sim.settlementSystem.settlements.values()) {
        if (!s || s.ruined || !s.center) continue;
        const d = Math.hypot(s.center.x - x, s.center.y - y);
        if (d < minDist) { minDist = d; closestS = s; }
      }
      if (closestS) {
        let rival: any = null;
        let rivalDist = Infinity;
        for (const other of sim.settlementSystem.settlements.values()) {
          if (!other || other.ruined || !other.center || other.id === closestS.id) continue;
          const d = Math.hypot(other.center.x - closestS.center.x, other.center.y - closestS.center.y);
          if (d < rivalDist) { rivalDist = d; rival = other; }
        }
        if (rival && sim.diplomacySystem) {
          sim.diplomacySystem.declareWar(closestS.id, rival.id, 'Divine Incitement (God Power)');
          sfx = 'warHorn';
          toast = `⚔️ War ignited between ${closestS.name} and ${rival.name}!`;
        }
      } else {
        toast = 'Click closer to a settlement to declare war!';
      }
      break;
    }
    case 'enforce_peace': {
      if (sim.diplomacySystem) {
        const active = [...sim.diplomacySystem.activeWars];
        if (active.length > 0) {
          for (const war of active) {
            sim.diplomacySystem.signPeace(war.attackerId, war.defenderId, null);
          }
          sfx = 'peaceBell';
          toast = '🕊️ Divine Peace enforced! All wars quelled.';
        } else {
          sfx = 'peaceBell';
          toast = '🕊️ The world is already at peace.';
        }
      }
      break;
    }
    case 'rally_army': {
      let closestS: any = null;
      let minDist = 30.0;
      for (const s of sim.settlementSystem.settlements.values()) {
        if (!s || s.ruined || !s.center) continue;
        const d = Math.hypot(s.center.x - x, s.center.y - y);
        if (d < minDist) { minDist = d; closestS = s; }
      }
      if (closestS && sim.warfareSystem) {
        const enemies = sim.diplomacySystem ? sim.diplomacySystem.getEnemies(closestS.id) : [];
        const targetId = enemies.length > 0 ? enemies[0] : null;
        const wb = sim.warfareSystem.mobilizeWarband(closestS.id, targetId, targetId ? 'assault' : 'defense');
        if (wb) {
          sfx = 'warHorn';
          toast = `🛡️ ${closestS.name} mustered a warband of ${wb.soldiers.length} warriors!`;
        } else {
          toast = `Not enough healthy adults in ${closestS.name} to muster.`;
        }
      } else {
        toast = 'Click on a settlement to rally its army!';
      }
      break;
    }
    case 'rain': {
      if (sim.weatherSystem) {
        sim.weatherSystem.setWeather('rain', 600);
        const doused = sim.weatherSystem.douseFireArea(x, y, 12);
        sfx = 'rain';
        toast = `🌧️ Divine rains summoned over the realm! Extinguished ${doused} fires.`;
      }
      break;
    }
    case 'lightning': {
      sim.weatherSystem?.strikeLightning(x, y, true);
      sfx = 'thunder';
      effect = { type: 'smite', x, y };
      toast = `⚡ Lightning summoned at (${tx}, ${ty})!`;
      break;
    }
    case 'douse': {
      if (sim.weatherSystem) {
        const doused = sim.weatherSystem.douseFireArea(x, y, 14);
        sfx = 'rain';
        toast = `💧 Torrential downpour extinguished ${doused} burning tiles!`;
      }
      break;
    }
    case 'blizzard': {
      if (sim.weatherSystem?.triggerDisaster) {
        sim.weatherSystem.triggerDisaster('blizzard', x, y, true);
        sfx = 'rain';
        effect = { type: 'blizzard', x, y, duration: 1800 };
        toast = `🌨️ Divine Blizzard summoned at (${tx}, ${ty}) — lakes freeze solid!`;
      }
      break;
    }
    case 'flood': {
      if (sim.weatherSystem?.triggerDisaster) {
        const res = sim.weatherSystem.triggerDisaster('flood', x, y, true);
        sfx = 'rain';
        effect = { type: 'flood', x, y, duration: 1800 };
        toast = `🌊 Valley Flood unleashed at (${tx}, ${ty})! (${res?.damagedBuildings || 0} damaged)`;
      }
      break;
    }
    case 'quake': {
      if (sim.weatherSystem?.triggerDisaster) {
        const res = sim.weatherSystem.triggerDisaster('earthquake', x, y, true);
        sfx = 'thunder';
        effect = { type: 'earthquake', x, y, duration: 1800 };
        toast = `🌋 Earthquake shook (${tx}, ${ty})! (${res?.damagedBuildings || 0} structures rattled)`;
      }
      break;
    }
    case 'nuke': {
      const res = sim.detonateNuclearStrike?.({ x, y, isGodPower: true, reason: 'Divine Atomic Strike' });
      sfx = 'nuke';
      effect = { type: 'nuke', x, y, duration: 2400 };
      toast = `☢️ Atomic blast at (${tx}, ${ty})! ${res?.casualties ?? res?.deaths ?? 0} casualties, ${res?.buildingsRuined ?? 0} structures shattered.`;
      break;
    }
    case 'smite': {
      let smittenCount = 0;
      const toSmite: any[] = [];
      for (const agent of sim.agents) {
        if (!agent.alive) continue;
        if (Math.hypot(agent.x - x, agent.y - y) <= 4) toSmite.push(agent);
      }
      for (const agent of toSmite) {
        agent.deathCause = 'divine wrath';
        sim.removeAgent(agent.id);
        smittenCount++;
      }
      sfx = 'thunder';
      effect = { type: 'smite', x, y };
      toast = `⚡ Divine lightning struck (${tx}, ${ty})! ${smittenCount} fallen.`;
      break;
    }
    case 'remove': {
      const bIdx = sim.buildings.findIndex((b: any) => Math.hypot(b.x - x, b.y - y) < 1.5);
      if (bIdx !== -1) {
        const b = sim.buildings[bIdx];
        sim.world.removeFromSpatialIndex(Math.floor(b.x), Math.floor(b.y), b);
        sim.world.entityRegistry?.delete(b.id);
        sim.buildings.splice(bIdx, 1);
        if (b.settlementId != null) {
          const owner = sim.settlementSystem?.settlements?.get(b.settlementId);
          if (owner && Array.isArray(owner.buildings)) {
            owner.buildings = owner.buildings.filter((item: any) => item && item.id !== b.id);
          }
        }
        if (b.buildingType === 'workshop' && sim.craftingSystem?.workshops) {
          sim.craftingSystem.workshops.delete(b.id);
        }
        if (selectedEntityForTick?.kind === 'building' && selectedEntityForTick.id === b.id) {
          clearSelection = true;
        }
        sfx = 'build';
        toast = 'Building removed!';
        break;
      }
      if (sim.removeResource(x, y)) {
        sfx = 'click';
        toast = 'Resource removed!';
        break;
      }
      const fort = sim.fortificationSystem;
      const seg = fort?.getSegmentAt?.(tx, ty);
      if (seg && fort) {
        fort.segments.delete(seg.tileIdx);
        const sList = fort.segmentsBySettlement?.get(seg.settlementId);
        if (Array.isArray(sList)) {
          fort.segmentsBySettlement.set(seg.settlementId, sList.filter((item: any) => item.id !== seg.id));
        }
        if (fort._wallGrid && seg.tileIdx >= 0 && seg.tileIdx < fort._wallGrid.length) {
          fort._wallGrid[seg.tileIdx] = 0;
        }
        sfx = 'build';
        toast = 'Fortification segment removed!';
        break;
      }
      if (sim.world.isBridge?.(tx, ty)) {
        sim.world.setBridge(tx, ty, false);
        if (Array.isArray(sim.infrastructureSystem?.bridges)) {
          sim.infrastructureSystem.bridges = sim.infrastructureSystem.bridges.filter((br: any) => {
            if (!Array.isArray(br.tiles)) return true;
            br.tiles = br.tiles.filter((t: any) => !(t.x === tx && t.y === ty));
            return br.tiles.length > 0;
          });
        }
        sfx = 'build';
        toast = 'Bridge deck removed!';
        break;
      }
      toast = 'Nothing to remove here.';
      break;
    }
  }

  return { ok: true, toast, sfx, effect, inspected, clearSelection, terrainUpdated };
}

function executeActionInWorker(action: string, args: any) {
  if (!sim) return { ok: false };
  switch (action) {
    case 'setSpeed': {
      const nextSpeed = Number(args.speed ?? 0);
      if (nextSpeed <= 0) sim.clock.pause();
      else sim.clock.setSpeed(nextSpeed);
      scheduleNextTick();
      return { ok: true, speed: sim.clock.speed };
    }
    case 'spawnResources': {
      const { cx, cy } = args;
      sim.spawnAbundantBounty(cx, cy);
      for (const s of sim.settlementSystem.settlements.values()) {
        if (s.center) {
          sim.spawnResourceCluster(s.center.x - 3, s.center.y, 'wood', 4, 3.0);
          sim.spawnResourceCluster(s.center.x + 3, s.center.y, 'ore', 4, 3.0);
          sim.spawnResourceCluster(s.center.x, s.center.y + 3, 'water', 3, 2.5);
        }
      }
      return { ok: true };
    }
    case 'signPeace': {
      sim.diplomacySystem?.signPeace(args.s1, args.s2, null);
      return { ok: true };
    }
    case 'enforceAllPeace': {
      if (sim.diplomacySystem) {
        for (const w of [...sim.diplomacySystem.activeWars]) {
          sim.diplomacySystem.signPeace(w.attackerId, w.defenderId, null);
        }
      }
      return { ok: true };
    }
    case 'declareWar': {
      sim.diplomacySystem?.declareWar(args.s1, args.s2, args.reason || 'Militarist Aggression — Territorial Expansion');
      return { ok: true };
    }
    case 'formAlliance': {
      sim.diplomacySystem?.formAlliance(args.s1, args.s2, sim.clock.tick);
      return { ok: true };
    }
    case 'imposeSanctions': {
      const ok = Boolean(sim.diplomacySystem?.imposeSanctions?.(args.fromId, args.targetId, args.reason || 'Trade embargo over border hostility', sim.clock.tick));
      return { ok };
    }
    case 'issueUltimatum': {
      const res = sim.diplomacySystem?.issueUltimatum?.(args.fromId, args.targetId, args.demand || 'tribute', 'Diplomatic Brinkmanship', sim.clock.tick);
      return { ok: Boolean(res), result: res };
    }
    case 'convenePeaceConference': {
      sim.diplomacySystem?.convenePeaceConference?.(args.s1Id, args.s2Id, args.mediatorId ?? null, args.reason || 'Diplomatic Mediation');
      return { ok: true };
    }
    case 'launchNuke': {
      const { attackerId, targetId } = args;
      const target = sim.settlementSystem?.settlements?.get(targetId);
      const attacker = sim.settlementSystem?.settlements?.get(attackerId);
      const prog = sim.civilizationAgeSystem?.getNuclearProgram?.(attackerId);
      const infra = sim.civilizationAgeSystem?.getNuclearInfrastructureStatus?.(attackerId);
      const tickNow = sim.clock?.tick ?? 0;
      if (!target?.center || !prog || prog.warheads <= 0) {
        return { ok: false, reason: 'Requires an active Epoch 8+ target and an assembled nuclear warhead.' };
      }
      if ((prog.deterrenceDisruptedUntil || 0) > tickNow || (infra && !infra.canLaunch)) {
        return { ok: false, reason: `⚠️ Nuclear deterrence & silos in ${attacker?.name || 'this power'} are sabotaged or offline!` };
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
      return { ok: true, x: target.center.x, y: target.center.y };
    }
    case 'rallyWarband': {
      const { settlementId } = args;
      const enemies = sim.diplomacySystem ? sim.diplomacySystem.getEnemies(settlementId) : [];
      const targetId = enemies.length > 0 ? enemies[0] : null;
      const wb = sim.warfareSystem?.mobilizeWarband(settlementId, targetId, targetId ? 'assault' : 'defense');
      const s = sim.settlementSystem?.settlements?.get(settlementId);
      return {
        ok: Boolean(wb),
        settlementName: s?.name || 'Settlement',
        size: wb?.soldiers?.length || 0,
        inspected: s ? buildSettlementInspectPayload(sim, s) : null,
      };
    }
    case 'spawnCitizens': {
      const { settlementId, count } = args;
      const s = sim.settlementSystem?.settlements?.get(settlementId);
      if (!s || s.ruined || !s.center) return { ok: false };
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
          const ang = (i * 2.39996 + attempt * 0.7) % (Math.PI * 2);
          const rad = 1.5 + (attempt % 5);
          const cx = Math.max(2, Math.min(w - 3, Math.floor(s.center.x + Math.cos(ang) * rad)));
          const cy = Math.max(2, Math.min(h - 3, Math.floor(s.center.y + Math.sin(ang) * rad)));
          if (sim.world.isWalkable(cx, cy) && !sim.fortificationSystem?.isBlockedForAgent?.(cx, cy, { settlementId: s.id })) {
            sx = cx + 0.5; sy = cy + 0.5; placed = true; break;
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
      return {
        ok: spawned > 0,
        spawned,
        settlementName: s.name,
        population: s.population,
        inspected: buildSettlementInspectPayload(sim, s),
      };
    }
    case 'launchSpyOp': {
      const res = sim.espionageSystem?.launchOperation(
        args.fromId,
        args.targetId,
        args.opType || 'sabotage_granary',
        sim.clock?.tick ?? 0,
        { reason: 'Player-directed intelligence directive' }
      );
      return { ok: Boolean(res), result: res };
    }
    case 'commissionWonder': {
      const w = sim.civilizationAgeSystem?.commissionWonder?.(args.settlementId, args.wonderKey, sim.clock?.tick ?? 0);
      const s = sim.settlementSystem?.settlements?.get(args.settlementId);
      return { ok: Boolean(w), wonder: w, inspected: s ? buildSettlementInspectPayload(sim, s) : null };
    }
    case 'advanceWonder': {
      const w = sim.civilizationAgeSystem?.advanceWonderProgress?.(args.settlementId, args.amount ?? 34, sim.clock?.tick ?? 0);
      const s = sim.settlementSystem?.settlements?.get(args.settlementId);
      return { ok: Boolean(w), wonder: w, inspected: s ? buildSettlementInspectPayload(sim, s) : null };
    }
    case 'fortifySettlement': {
      const res = sim.fortificationSystem?.fortifySettlement?.(args.settlementId, {
        repairExisting: true,
        tick: sim.clock?.tick ?? 0,
      });
      const s = sim.settlementSystem?.settlements?.get(args.settlementId);
      return {
        ok: Boolean(res),
        result: res,
        settlementName: s?.name || 'Settlement',
        inspected: s && res ? buildSettlementInspectPayload(sim, s, res.summary) : null,
      };
    }
    case 'upgradeBuilding': {
      const res = sim.upgradeBuilding?.(args.buildingId, { byPlayer: true, tick: sim.clock?.tick ?? 0 });
      return {
        ok: Boolean(res?.ok),
        reason: res?.reason,
        inspected: res?.ok && res.building ? buildBuildingInspectPayload(sim, res.building) : null,
      };
    }
    case 'commissionBuilding': {
      const res = sim.commissionSettlementBuilding?.(args.settlementId, args.buildingType, { byPlayer: true });
      const s = sim.settlementSystem?.settlements?.get(args.settlementId);
      return {
        ok: Boolean(res?.ok),
        reason: res?.reason,
        meta: res?.meta,
        inspected: s ? buildSettlementInspectPayload(sim, s) : null,
      };
    }
    case 'renameSettlement': {
      const res = sim.renameSettlement?.(args.settlementId, args.newName);
      return {
        ok: Boolean(res?.ok),
        name: res?.name,
        reason: res?.reason,
        inspected: res?.settlement ? buildSettlementInspectPayload(sim, res.settlement) : null,
      };
    }
    case 'renameAgent': {
      const res = sim.renameAgent?.(args.agentId, args.newName);
      return {
        ok: Boolean(res?.ok),
        name: res?.name,
        fullName: res?.fullName,
        reason: res?.reason,
        inspected: res?.ok ? buildAgentInspectPayload(sim, args.agentId) : null,
      };
    }
    case 'setScholarFocus': {
      const res = sim.setScholarFocus?.(args.settlementId, args.enabled);
      return { ok: Boolean(res?.ok), scholarFocus: res?.scholarFocus };
    }
    case 'setSettlementGovernment': {
      return sim.setSettlementGovernment?.(args.settlementId, args.governmentId) || { ok: false };
    }
    case 'setSettlementLaw': {
      return sim.setSettlementLaw?.(args.settlementId, args.slotKey, args.lawId) || { ok: false };
    }
    case 'enactCrisisCountermeasure': {
      return sim.enactCrisisCountermeasure?.(args.instanceId, args.settlementId ?? null) || { ok: false };
    }
    case 'holdSettlementElection': {
      return sim.holdSettlementElection?.(args.settlementId) || { ok: false };
    }
    case 'stageSettlementCoup': {
      return sim.stageSettlementCoup?.(args.settlementId, args.actorId ?? null, args.reason) || { ok: false };
    }
    case 'sparkSettlementRevolution': {
      return sim.sparkSettlementRevolution?.(args.settlementId, args.targetKind || 'democracy', args.actorId ?? null, args.reason) || { ok: false };
    }
    case 'conveneSettlementCouncil': {
      return sim.conveneSettlementCouncil?.(args.settlementId, args.reason) || { ok: false };
    }
    case 'arrangeRoyalMarriage': {
      const record = sim.dynastySystem?.arrangeRoyalMarriage?.(args.dynAId, args.dynBId) || null;
      return { ok: Boolean(record), record };
    }
    case 'setSuccessionLaw': {
      const ok = Boolean(sim.dynastySystem?.setSuccessionLaw?.(args.dynId, args.law));
      return { ok };
    }
    case 'sparkSuccessionCrisis': {
      const ok = Boolean(sim.dynastySystem?.sparkSuccessionCrisis?.(args.dynId, args.reason || 'Imperial Chancellery Intervention'));
      return { ok };
    }
    case 'resolveCivilWar': {
      const dyn = sim.dynastySystem?.dynasties?.get?.(args.dynId);
      const ok = dyn ? Boolean(sim.dynastySystem?.resolveCivilWar?.(dyn, args.outcome)) : false;
      return { ok };
    }
    default:
      return { ok: false, reason: `Unknown action: ${action}` };
  }
}

function serializeModalState(opts: any = {}) {
  if (!sim) return null;
  const dynasties = sim.dynastySystem
    ? Array.from(sim.dynastySystem.dynasties.entries() as Iterable<[any, any]>).map(([k, v]) => [k, { ...v }])
    : [];
  const statisticsSnapshot = sim.getStatisticsSnapshot?.(opts.statsSettlementId ?? null) || null;
  const historicalRoster = sim.getHistoricalPeopleRoster?.() || null;
  const worldRecords = sim.getWorldHistoryAndRecords?.() || null;
  const chronicleTimeline = sim.chronicleSystem?.getTimeline?.({ limit: 300 }) || [];
  const operationsLog = Array.isArray(sim.espionageSystem?.operationsLog)
    ? sim.espionageSystem.operationsLog.slice(0, 80)
    : [];
  const worldSync = buildWorldSyncPayload(sim, false);

  return {
    dynasties,
    statisticsSnapshot,
    historicalRoster,
    worldRecords,
    chronicleTimeline,
    operationsLog,
    worldSync,
  };
}

self.onmessage = (e: MessageEvent) => {
  const msg = e.data;
  if (!msg || !msg.type) return;

  switch (msg.type) {
    case 'INIT_WORLD': {
      const { seed, width, height, options, playing, speed, requestId } = msg;
      isPlaying = Boolean(playing);
      const newSim = new Simulation(seed, width || 160, height || 160, options || {});
      if (speed !== undefined) {
        if (speed <= 0) newSim.clock.pause();
        else newSim.clock.setSpeed(speed);
      }
      sendFullWorldInit(newSim, requestId);
      break;
    }

    case 'LOAD_WORLD': {
      const { data, playing, requestId } = msg;
      isPlaying = Boolean(playing);
      try {
        const loaded = Simulation.deserialize(data);
        sendFullWorldInit(loaded, requestId);
      } catch (err: any) {
        self.postMessage({
          type: 'RPC_ERROR',
          requestId,
          error: err?.message || 'Failed to deserialize simulation',
        });
      }
      break;
    }

    case 'SET_PLAYING': {
      isPlaying = Boolean(msg.playing);
      if (isPlaying) scheduleNextTick();
      else if (loopTimer !== null) { clearTimeout(loopTimer); loopTimer = null; }
      break;
    }

    case 'SET_VIEWPORT': {
      if (sim) {
        sim.setViewportBounds(msg.bounds || null);
        if (msg.selectedEntityId !== undefined) {
          sim.selectedEntityId = msg.selectedEntityId;
        }
      }
      break;
    }

    case 'SET_HUD_SUBSCRIPTIONS': {
      includeSocietiesHud = Boolean(msg.includeSocieties);
      includeDiplomacyHud = Boolean(msg.includeDiplomacy);
      if (sim) {
        self.postMessage({
          type: 'HUD_SNAPSHOT',
          hudSnapshot: buildWorldHudSnapshot(sim, includeSocietiesHud, includeDiplomacyHud),
        });
      }
      break;
    }

    case 'FRAME_ACK': {
      awaitingFrameAck = false;
      break;
    }

    case 'USE_TOOL': {
      const { requestId, tool, x, y } = msg;
      const result = executeToolInWorker(tool, x, y);
      sendFrameAndSync(true, true);
      self.postMessage({ type: 'RPC_RESPONSE', requestId, result });
      break;
    }

    case 'RUN_ACTION': {
      const { requestId, action, args } = msg;
      const result = executeActionInWorker(action, args || {});
      sendFrameAndSync(true, true);
      self.postMessage({ type: 'RPC_RESPONSE', requestId, result });
      break;
    }

    case 'INSPECT_ENTITY': {
      const { requestId, kind, id, entity } = msg;
      let result: any = null;
      if (sim) {
        selectedEntityForTick = id != null ? { kind, id } : null;
        sim.selectedEntityId = kind === 'agent' && id != null ? id : null;
        if (kind === 'agent') result = buildAgentInspectPayload(sim, id, entity);
        else if (kind === 'settlement') {
          const s = sim.settlementSystem?.settlements?.get(id);
          result = s ? buildSettlementInspectPayload(sim, s) : null;
        } else if (kind === 'building') {
          const b = (sim.buildings || []).find((item: any) => item && item.id === id);
          result = b ? buildBuildingInspectPayload(sim, b) : null;
        } else if (kind === 'vessel') {
          const v = (sim.navalSystem?.vessels || []).find((item: any) => item && item.id === id && !item._sunk);
          result = v ? buildVesselInspectPayload(sim, v) : null;
        } else if (kind === 'warband') {
          const wb = sim.warfareSystem?.warbands?.get(id);
          result = wb ? buildWarbandInspectPayload(sim, wb) : null;
        } else if (kind === 'animal') {
          const an = (sim.animalSystem?.animals || []).find((item: any) => item && item.id === id && item.alive !== false);
          result = an ? buildAnimalInspectPayload(sim, an) : null;
        } else if (kind === 'train') {
          const tr = (sim.infrastructureSystem?.railConvoys || []).find((item: any) => item && item.id === id && item.state !== 'wrecked');
          result = tr ? buildTrainInspectPayload(sim, tr) : null;
        } else if (kind && id != null) {
          result = buildInspectedEntityPayload(sim, { kind, entity: { id } } as any);
        }
      }
      self.postMessage({ type: 'RPC_RESPONSE', requestId, result });
      break;
    }

    case 'REFRESH_INSPECT': {
      const { requestId, currentInspect } = msg;
      const result = sim && currentInspect ? buildInspectedEntityPayload(sim, currentInspect) : null;
      self.postMessage({ type: 'RPC_RESPONSE', requestId, result });
      break;
    }

    case 'GET_HOVER_HINT': {
      const { requestId, agentId } = msg;
      let result: any = null;
      if (sim && agentId != null) {
        const ag = sim._agentById?.(agentId);
        if (ag && ag.alive) {
          result = {
            id: ag.id,
            name: ag.name,
            fullName: ag.fullName || `${ag.name}${ag.surname ? ` ${ag.surname}` : ''}`,
            jobTitle: ag.jobTitle || ag.job || 'Citizen',
            kills: ag.kills || 0,
            age: Math.floor(ag.age || 0),
            greatFigureTitle: ag.greatFigure?.title || null,
          };
        }
      }
      self.postMessage({ type: 'RPC_RESPONSE', requestId, result });
      break;
    }

    case 'GET_MODAL_STATE': {
      const { requestId, opts } = msg;
      const result = serializeModalState(opts || {});
      self.postMessage({ type: 'RPC_RESPONSE', requestId, result });
      break;
    }

    case 'SERIALIZE_WORLD': {
      const { requestId } = msg;
      const result = sim ? sim.serialize() : null;
      self.postMessage({ type: 'RPC_RESPONSE', requestId, result });
      break;
    }

    case 'EXPORT_CHRONICLE_DATA': {
      const { requestId } = msg;
      const result = sim
        ? {
            exportedAt: new Date().toISOString(),
            seed: sim.seed,
            tick: sim.clock?.tick ?? 0,
            dominantAge: sim.civilizationAgeSystem?.getDominantAge?.() || null,
            entries: sim.chronicleSystem?.entries || [],
            diplomaticHistory: sim.diplomacySystem?.diplomaticHistory || [],
            warHistory: sim.diplomacySystem?.warHistory || [],
            fallenHeroes: sim.fallenHeroes || [],
            espionageOps: sim.espionageSystem?.operationsLog || [],
          }
        : null;
      self.postMessage({ type: 'RPC_RESPONSE', requestId, result });
      break;
    }
  }
};
