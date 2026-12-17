// Main-Thread Proxy & Read-Only World Mirror for Worker-Offloaded Simulation.
// Presents the full Simulation / World API surface expected by CanvasRenderer,
// MapLensEngine, MiniMapRadar, HUD components, and Chancellery modals with O(1)
// subsystem mirrors and zero 4,000-agent GC pressure.

import {
  CARGO_ENUM,
  UnpackedFrameView,
  VESSEL_KIND_ENUM,
  VESSEL_STATE_ENUM,
  WARBAND_STATE_ENUM,
  WARSHIP_TIER_ENUM,
  EFFECT_ENUM,
  fillScratchAgentFromPacked,
  unpackSimulationFrame,
} from './frameBuffer';

const CREED_TENET_MATRIX: Record<string, Record<string, number>> = {
  zealous: { zealous: -0.85, pacifist: -0.65, mercantile: -0.4, ancestral: -0.35, nature: -0.55, scholarly: -0.3 },
  pacifist: { zealous: -0.65, pacifist: 0.9, mercantile: 0.55, ancestral: 0.45, nature: 0.7, scholarly: 0.65 },
  mercantile: { zealous: -0.4, pacifist: 0.55, mercantile: 0.6, ancestral: 0.35, nature: 0.3, scholarly: 0.45 },
  ancestral: { zealous: -0.35, pacifist: 0.45, mercantile: 0.35, ancestral: 0.8, nature: 0.5, scholarly: 0.55 },
  nature: { zealous: -0.55, pacifist: 0.7, mercantile: 0.3, ancestral: 0.5, nature: 0.85, scholarly: 0.4 },
  scholarly: { zealous: -0.3, pacifist: 0.65, mercantile: 0.45, ancestral: 0.55, nature: 0.4, scholarly: 0.85 },
};

const CORE_CREEDS: Record<string, any> = {
  solar_creed: { id: 'solar_creed', name: 'Solar Creed', icon: '☀️', tenet: 'Light & Prosperity', tenetType: 'mercantile', color: '#f59e0b' },
  grove_communion: { id: 'grove_communion', name: 'Grove Communion', icon: '🌿', tenet: 'Harmony with Nature', tenetType: 'nature', color: '#10b981' },
  forge_doctrine: { id: 'forge_doctrine', name: 'Forge Doctrine', icon: '⚒️', tenet: 'Iron & Resolve', tenetType: 'zealous', color: '#ef4444' },
  ancestral_pact: { id: 'ancestral_pact', name: 'Ancestral Pact', icon: '📜', tenet: 'Ancient Wisdom', tenetType: 'ancestral', color: '#a855f7' },
};

const SEASON_NAMES = ['spring', 'summer', 'autumn', 'winter'] as const;

class ProxyEventBus {
  private listeners = new Map<string, Set<(data: any) => void>>();

  on(event: string, cb: (data: any) => void) {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(cb);
  }

  off(event: string, cb: (data: any) => void) {
    this.listeners.get(event)?.delete(cb);
  }

  emit(event: string, data: any) {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    for (const cb of set) {
      try {
        cb(data);
      } catch (err) {
        console.error(`[WorkerEventBus] listener error for ${event}:`, err);
      }
    }
  }
}

export class WorkerWorldMirror {
  width: number;
  height: number;
  seed: number;
  elevation: Float32Array;
  moisture: Float32Array;
  temperature: Float32Array;
  waterLevel: Float32Array;
  biome: string[];
  riverFlow: Float32Array;
  isRiverSource: Uint8Array;
  lakeTiles: Uint8Array;
  roadTiles: Uint8Array;
  footTraffic: Uint16Array;
  bridgeTiles: Uint8Array;
  fireTiles: Uint16Array;
  scorchedTiles: Uint8Array;
  craterTiles: Uint8Array;
  radiationTiles: Uint8Array;
  iceTiles: Uint8Array;
  _bridgeActive = false;
  _roadActive = false;
  _scorchedActive = false;
  _craterActive = false;
  _radiationActive = false;
  _winterIceActive = false;
  _fireActive = false;
  skullMonuments: any[] = [];
  private _lastFireCount = 0;

  constructor(payload: any) {
    this.width = payload.width || 160;
    this.height = payload.height || 160;
    this.seed = payload.seed || 1;
    this.elevation = payload.elevation;
    this.moisture = payload.moisture;
    this.temperature = payload.temperature;
    this.waterLevel = payload.waterLevel;
    this.biome = payload.biome || [];
    this.riverFlow = payload.riverFlow;
    this.isRiverSource = payload.isRiverSource;
    this.lakeTiles = payload.lakeTiles;
    this.roadTiles = payload.roadTiles;
    this.footTraffic = payload.footTraffic;
    this.bridgeTiles = payload.bridgeTiles;
    this.fireTiles = payload.fireTiles;
    this.scorchedTiles = payload.scorchedTiles;
    this.craterTiles = payload.craterTiles;
    this.radiationTiles = payload.radiationTiles;
    this.iceTiles = payload.iceTiles;
    this._bridgeActive = Boolean(payload._bridgeActive);
    this._roadActive = Boolean(payload._roadActive);
    this._scorchedActive = Boolean(payload._scorchedActive);
    this._craterActive = Boolean(payload._craterActive);
    this._radiationActive = Boolean(payload._radiationActive);
    this._winterIceActive = Boolean(payload._winterIceActive);
    this._fireActive = Boolean(payload._fireActive);
    this.skullMonuments = Array.isArray(payload.skullMonuments) ? payload.skullMonuments : [];
  }

  isWater(x: number, y: number): boolean {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (tx < 0 || tx >= this.width || ty < 0 || ty >= this.height) return true;
    return this.biome[ty * this.width + tx] === 'water';
  }

  isBridge(x: number, y: number): boolean {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (tx < 0 || tx >= this.width || ty < 0 || ty >= this.height) return false;
    return this.bridgeTiles[ty * this.width + tx] > 0;
  }

  isWalkable(x: number, y: number): boolean {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (tx < 0 || tx >= this.width || ty < 0 || ty >= this.height) return false;
    const idx = ty * this.width + tx;
    return this.biome[idx] !== 'water' || this.bridgeTiles[idx] > 0;
  }

  countFires(): number {
    if (!this._fireActive && this._lastFireCount === 0) return 0;
    let c = 0;
    for (let i = 0; i < this.fireTiles.length; i++) {
      if (this.fireTiles[i] > 0) c++;
    }
    this._lastFireCount = c;
    return c;
  }

  getEntitiesNear(): any[] {
    return [];
  }

  applyOverlayDiffs(diffs: any) {
    if (!diffs) return;
    const applyLayer = (arr: Uint8Array | Uint16Array | undefined, diff: any) => {
      if (!arr || !diff?.indices) return;
      const idx = diff.indices as Uint32Array;
      const val = diff.values as Uint8Array | Uint16Array;
      for (let i = 0; i < idx.length; i++) {
        arr[idx[i]] = val[i];
      }
    };
    if (diffs.fireTiles) applyLayer(this.fireTiles, diffs.fireTiles);
    if (diffs.roadTiles) applyLayer(this.roadTiles, diffs.roadTiles);
    if (diffs.footTraffic) applyLayer(this.footTraffic, diffs.footTraffic);
    if (diffs.bridgeTiles) applyLayer(this.bridgeTiles, diffs.bridgeTiles);
    if (diffs.scorchedTiles) applyLayer(this.scorchedTiles, diffs.scorchedTiles);
    if (diffs.craterTiles) applyLayer(this.craterTiles, diffs.craterTiles);
    if (diffs.radiationTiles) applyLayer(this.radiationTiles, diffs.radiationTiles);
    if (diffs.iceTiles) applyLayer(this.iceTiles, diffs.iceTiles);
    if (Array.isArray(diffs.skullMonuments)) {
      this.skullMonuments = diffs.skullMonuments;
    }
    if (diffs.flags) {
      this._bridgeActive = Boolean(diffs.flags._bridgeActive);
      this._roadActive = Boolean(diffs.flags._roadActive);
      this._scorchedActive = Boolean(diffs.flags._scorchedActive);
      this._craterActive = Boolean(diffs.flags._craterActive);
      this._radiationActive = Boolean(diffs.flags._radiationActive);
      this._winterIceActive = Boolean(diffs.flags._winterIceActive);
      this._fireActive = Boolean(diffs.flags._fireActive);
      if (!this._fireActive) this._lastFireCount = 0;
    }
  }

  applyTerrainSculptPatch(patch: any[]) {
    if (!Array.isArray(patch)) return;
    for (let i = 0; i < patch.length; i++) {
      const cell = patch[i];
      if (!cell || cell.idx == null) continue;
      const idx = cell.idx;
      this.elevation[idx] = cell.elevation;
      this.waterLevel[idx] = cell.waterLevel;
      this.biome[idx] = cell.biome;
      this.lakeTiles[idx] = cell.lakeTile;
    }
  }
}

export class WorkerTerminatedError extends Error {
  readonly isWorkerTerminated = true;
  constructor() {
    super('Simulation worker terminated');
    this.name = 'WorkerTerminatedError';
  }
}

export class WorkerSimulationProxy {
  readonly isWorkerProxy = true;
  private worker: Worker;
  private nextReqId = 1;
  private pendingRpcs = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>();
  private frameListeners = new Set<(frame: UnpackedFrameView) => void>();
  private hudListeners = new Set<(hud: any) => void>();
  private modalListeners = new Set<() => void>();
  private hoverCache = new Map<number, { data: any; at: number }>();
  private hoverInflight = new Set<number>();
  private statsCache = new Map<string, { data: any; tick: number; fetching: boolean }>();
  private modalFetching = false;
  private modalFetchPromise: Promise<any> | null = null;
  private lastViewportSig = '';
  destroyed = false;

  world: WorkerWorldMirror | null = null;
  seed = 1;
  maxAgents = 500;
  worldConfig: any = null;
  selectedEntityId: number | string | null = null;
  _fireActive = false;
  burningTileCount = 0;
  birthsThisSession = 0;
  deathsThisSession = 0;
  totalBirths = 0;
  mortalityStats: any = null;
  fallenSettlements: any[] = [];
  fallenHeroes: any[] = [];
  private _livingHeroes: any[] = [];
  lodStats = { tier0: 0, tier1: 0, tier2: 0, avgTickMs: 0 };

  // Packed SoA frame buffers read directly by CanvasRenderer / TopDownPass / MiniMapRadar
  palette: string[] = ['#dc2626', '#38bdf8', '#f59e0b', '#10b981', '#a855f7', '#fbbf24'];
  lastFrame: UnpackedFrameView | null = null;
  agentsFrame: UnpackedFrameView['agents'] | null = null;
  animalsFrame: UnpackedFrameView['animals'] | null = null;
  vesselsFrame: UnpackedFrameView['vessels'] | null = null;
  trainsFrame: UnpackedFrameView['trains'] | null = null;
  warbandsFrame: UnpackedFrameView['warbands'] | null = null;
  effectsFrame: UnpackedFrameView['effects'] | null = null;
  spiritsFrame: UnpackedFrameView['spirits'] | null = null;
  lastFrameReceivedAt = 0;
  lastFrameIntervalMs = 350;

  // Lightweight structure mirrors
  agents: any[] = [];
  buildings: any[] = [];
  resources: any[] = [];
  groundItems: any[] = [];
  spectralSpirits: any[] = [];

  // Subsystem mirrors
  eventBus = new ProxyEventBus();
  clock: any;
  settlementSystem: any;
  civilizationAgeSystem: any;
  politicsSystem: any;
  governanceSystem: any;
  diplomacySystem: any;
  fortificationSystem: any;
  espionageSystem: any;
  dynastySystem: any;
  crisisSystem: any;
  tradeSystem: any;
  weatherSystem: any;
  religionSystem: any;
  chronicleSystem: any;
  warfareSystem: any;
  navalSystem: any;
  animalSystem: any;
  infrastructureSystem: any;

  // Metadata caches keyed by ID
  private creedRegistry = new Map<string, any>();
  private settlementSubs = new Map<number, any>();
  private vesselMeta = new Map<number, any>();
  private warbandMeta = new Map<number, any>();
  private trainMeta = new Map<number, any>();
  private spiritNames = new Map<number, string>();
  private cachedHistoricalRoster: any = null;
  private cachedWorldRecords: any = null;
  private cachedChronicleTimeline: any[] = [];
  private cachedDominantAge: any = null;
  private cachedChronicleHighlights: any[] = [];

  constructor() {
    this.worker = new Worker(new URL('./simulationWorker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent) => this.handleMessage(e.data);
    this.worker.onerror = (err) => {
      console.error('[SimulationWorker] error:', err);
    };

    const clockObj = {
      tick: 0,
      speed: 1,
      days: 0,
      hours: 0,
      getTime: () => ({ tick: clockObj.tick, days: clockObj.days, hours: clockObj.hours }),
      getSeason: () => SEASON_NAMES[Math.floor((clockObj.tick % 400) / 100)] || 'spring',
      getYear: () => Math.floor(clockObj.tick / 400) + 1,
      setSpeed: (s: number) => {
        const clamped = Math.max(0, Math.min(32, Number(s) || 0));
        clockObj.speed = clamped;
        void this.dispatchAction('setSpeed', { speed: clamped });
      },
      pause: () => {
        clockObj.speed = 0;
        void this.dispatchAction('setSpeed', { speed: 0 });
      },
    };
    this.clock = clockObj;

    this.settlementSystem = {
      settlements: new Map<number, any>(),
      agentSettlementMap: new Map<number, number>(),
    };

    this.civilizationAgeSystem = {
      getSettlementAge: (sid: number) => this.settlementSubs.get(sid)?._age || null,
      getSettlementAgeSummary: (sid: number) => this.settlementSubs.get(sid)?._ageSummary || null,
      getNuclearProgram: (sid: number) => this.settlementSubs.get(sid)?._nuclearProgram || null,
      getNuclearInfrastructureStatus: (sid: number) => this.settlementSubs.get(sid)?._nuclearInfra || null,
      getWonderState: (sid: number) => this.settlementSubs.get(sid)?._wonderState || null,
      getCompletedWonders: (sid: number) => this.settlementSubs.get(sid)?._completedWonders || [],
      getDominantAge: () => this.cachedDominantAge,
      commissionWonder: (sid: number, wonderKey: string) => {
        void this.dispatchAction('commissionWonder', { settlementId: sid, wonderKey }).then(() => this.notifyModalListeners());
        return this.settlementSubs.get(sid)?._wonderState || { icon: '🏛️', name: wonderKey };
      },
      advanceWonderProgress: (sid: number, amount: number = 34) => {
        void this.dispatchAction('advanceWonder', { settlementId: sid, amount }).then(() => this.notifyModalListeners());
        return this.settlementSubs.get(sid)?._wonderState || null;
      },
    };

    this.politicsSystem = {
      getSettlementPolitics: (sid: number) => this.settlementSubs.get(sid)?._politics || null,
    };

    this.governanceSystem = {
      getSettlementGovernance: (sid: number) => this.settlementSubs.get(sid)?._governance || null,
    };

    const diplomacyObj = {
      activeWars: [],
      warHistory: [],
      treaties: [],
      diplomaticHistory: [],
      nuclearStats: null,
      relations: new Map<string, any>(),
      getRelationKey: (a: number, b: number) => `${Math.min(a, b)}_${Math.max(a, b)}`,
      getRelation: (a: number, b: number) => diplomacyObj.relations.get(diplomacyObj.getRelationKey(a, b)) || null,
      calculateWarScore: (w: any) => w?.warScore ?? 0,
      convenePeaceConference: (s1Id: number, s2Id: number, mediatorId: number | null = null, reason?: string) => {
        void this.dispatchAction('convenePeaceConference', { s1Id, s2Id, mediatorId, reason }).then(() => this.notifyModalListeners());
      },
      signPeace: (s1: number, s2: number) => {
        void this.dispatchAction('signPeace', { s1, s2 });
      },
      declareWar: (s1: number, s2: number, reason?: string) => {
        void this.dispatchAction('declareWar', { s1, s2, reason });
      },
      formAlliance: (s1: number, s2: number) => {
        void this.dispatchAction('formAlliance', { s1, s2 });
      },
    };
    this.diplomacySystem = diplomacyObj;

    this.fortificationSystem = {
      segments: new Map<number, any>(),
      getSettlementFortificationSummary: (sid: number) => this.settlementSubs.get(sid)?._fortSummary || null,
    };

    this.espionageSystem = {
      operationsLog: [],
      getSettlementGuilds: (sid: number) => this.settlementSubs.get(sid)?._guilds || null,
      launchOperation: (fromId: number, targetId: number, opType: string) => {
        void this.dispatchAction('launchSpyOp', { fromId, targetId, opType }).then(() => {
          void this.refreshModalState();
        });
        return null;
      },
    };

    this.dynastySystem = {
      dynasties: new Map<number, any>(),
      arrangeRoyalMarriage: (dynAId: number, dynBId: number) => {
        void this.dispatchAction('arrangeRoyalMarriage', { dynAId, dynBId }).then(() => this.refreshModalState());
        return { dynAId, dynBId };
      },
      setSuccessionLaw: (dynId: number, law: string) => {
        const d = this.dynastySystem.dynasties.get(dynId);
        if (d) d.successionLaw = law;
        void this.dispatchAction('setSuccessionLaw', { dynId, law }).then(() => this.refreshModalState());
        return true;
      },
      sparkSuccessionCrisis: (dynId: number, reason?: string) => {
        void this.dispatchAction('sparkSuccessionCrisis', { dynId, reason }).then(() => this.refreshModalState());
        return true;
      },
      resolveCivilWar: (dyn: any, outcome: string) => {
        const dynId = typeof dyn === 'number' ? dyn : dyn?.id;
        void this.dispatchAction('resolveCivilWar', { dynId, outcome }).then(() => this.refreshModalState());
        return true;
      },
    };

    this.crisisSystem = {
      activeCrises: [],
      crisisHistory: [],
      getActiveCrises() {
        return this.activeCrises;
      },
    };

    this.tradeSystem = {
      tradeRoutes: [],
    };

    this.weatherSystem = {
      currentWeather: 'clear',
      intensity: 0,
      _info: null as any,
      getWeatherInfo() {
        return this._info || { name: 'Clear', icon: '☀️', description: 'Fair skies' };
      },
    };

    const religionObj = {
      getCreed: (id: string) => {
        if (!id) return null;
        return this.creedRegistry.get(id) || CORE_CREEDS[id] || null;
      },
      getDominantSettlementCreed: (sOrId: any) => {
        const sid = typeof sOrId === 'number' ? sOrId : sOrId?.id;
        const dom = sid != null ? this.settlementSubs.get(sid)?._dominantCreed : null;
        if (dom?.id) return dom.id;
        return typeof sOrId === 'object' ? sOrId?.culture?.beliefId || 'solar_creed' : 'solar_creed';
      },
      getCreedCompatibility: (f1: string, f2: string) => {
        if (!f1 || !f2) return 0;
        if (f1 === f2) return 1.0;
        const c1 = religionObj.getCreed(f1);
        const c2 = religionObj.getCreed(f2);
        const t1 = c1?.tenetType || 'mercantile';
        const t2 = c2?.tenetType || 'mercantile';
        return CREED_TENET_MATRIX[t1]?.[t2] ?? -0.1;
      },
    };
    this.religionSystem = religionObj;

    this.chronicleSystem = {
      entries: [],
      getHighlights: (limit = 80, eraFilter?: number) => {
        const src = this.cachedChronicleHighlights;
        if (!eraFilter) return src.slice(0, limit);
        return src.filter((e: any) => e && e.eraId === eraFilter).slice(0, limit);
      },
      getTimeline: (opts: { kind?: string; eraId?: number; settlementId?: number; search?: string; limit?: number } = {}) => {
        let rows = this.cachedChronicleTimeline.length > 0
          ? this.cachedChronicleTimeline
          : this.cachedChronicleHighlights;
        if (opts.kind && opts.kind !== 'all') {
          rows = rows.filter((e: any) => e && e.kind === opts.kind);
        }
        if (opts.eraId && opts.eraId > 0) {
          rows = rows.filter((e: any) => e && e.eraId === opts.eraId);
        }
        if (opts.search && opts.search.trim()) {
          const q = opts.search.trim().toLowerCase();
          rows = rows.filter((e: any) => String(e?.text || '').toLowerCase().includes(q));
        }
        return rows.slice(0, opts.limit || 250);
      },
    };

    this.warfareSystem = {
      warbands: new Map<number, any>(),
      combatEffects: [],
    };

    this.navalSystem = {
      vessels: [],
    };

    this.animalSystem = {
      animals: [],
    };

    this.infrastructureSystem = {
      railConvoys: [],
    };
  }

  onFrame(cb: (frame: UnpackedFrameView) => void): () => void {
    this.frameListeners.add(cb);
    return () => this.frameListeners.delete(cb);
  }

  onHudSnapshot(cb: (hud: any) => void): () => void {
    this.hudListeners.add(cb);
    return () => this.hudListeners.delete(cb);
  }

  onModalSync(cb: () => void): () => void {
    this.modalListeners.add(cb);
    return () => this.modalListeners.delete(cb);
  }

  private notifyModalListeners() {
    for (const cb of this.modalListeners) {
      try {
        cb();
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  private callRpc<T = any>(msg: Record<string, any>): Promise<T> {
    if (this.destroyed) return Promise.reject(new WorkerTerminatedError());
    const requestId = this.nextReqId++;
    return new Promise<T>((resolve, reject) => {
      this.pendingRpcs.set(requestId, { resolve, reject });
      this.worker.postMessage({ ...msg, requestId });
    });
  }

  async initWorld(params: {
    seed: number;
    width: number;
    height: number;
    options: any;
    playing: boolean;
    speed: number;
  }): Promise<void> {
    this.statsCache.clear();
    this.hoverCache.clear();
    this.cachedHistoricalRoster = null;
    this.cachedWorldRecords = null;
    await this.callRpc({ type: 'INIT_WORLD', ...params });
  }

  async loadWorld(data: any, playing: boolean): Promise<void> {
    this.statsCache.clear();
    this.hoverCache.clear();
    this.cachedHistoricalRoster = null;
    this.cachedWorldRecords = null;
    await this.callRpc({ type: 'LOAD_WORLD', data, playing });
  }

  setPlaying(playing: boolean) {
    if (this.destroyed) return;
    this.worker.postMessage({ type: 'SET_PLAYING', playing });
  }

  setViewportBounds(bounds: { minX: number; maxX: number; minY: number; maxY: number; zoom: number } | null) {
    if (this.destroyed || !bounds) return;
    const sig = `${bounds.minX | 0}:${bounds.maxX | 0}:${bounds.minY | 0}:${bounds.maxY | 0}:${Math.round(bounds.zoom * 4)}:${this.selectedEntityId ?? ''}`;
    if (sig === this.lastViewportSig) return;
    this.lastViewportSig = sig;
    this.worker.postMessage({
      type: 'SET_VIEWPORT',
      bounds,
      selectedEntityId: this.selectedEntityId,
    });
  }

  setHudSubscriptions(includeSocieties: boolean, includeDiplomacy: boolean) {
    if (this.destroyed) return;
    this.worker.postMessage({
      type: 'SET_HUD_SUBSCRIPTIONS',
      includeSocieties,
      includeDiplomacy,
    });
  }

  async useToolAsync(tool: string, x: number, y: number) {
    if (this.destroyed) return { ok: false, cancelled: true };
    try {
      const res = await this.callRpc<any>({ type: 'USE_TOOL', tool, x, y });
      if (res?.terrainUpdated?.patch && this.world) {
        this.world.applyTerrainSculptPatch(res.terrainUpdated.patch);
      }
      return res;
    } catch (err: any) {
      if (this.destroyed || err?.isWorkerTerminated) return { ok: false, cancelled: true };
      throw err;
    }
  }

  async inspectEntityAsync(kind: string, id: number | string | null, entity?: any) {
    if (this.destroyed) return null;
    try {
      return await this.callRpc<any>({ type: 'INSPECT_ENTITY', kind, id, entity });
    } catch (err: any) {
      if (this.destroyed || err?.isWorkerTerminated) return null;
      throw err;
    }
  }

  async refreshInspectAsync(currentInspect: any) {
    if (!currentInspect || this.destroyed) return null;
    try {
      return await this.callRpc<any>({ type: 'REFRESH_INSPECT', currentInspect });
    } catch (err: any) {
      if (this.destroyed || err?.isWorkerTerminated) return null;
      throw err;
    }
  }

  async dispatchAction(action: string, args: Record<string, any> = {}) {
    if (this.destroyed) return { ok: false, cancelled: true };
    try {
      return await this.callRpc<any>({ type: 'RUN_ACTION', action, args });
    } catch (err: any) {
      if (this.destroyed || err?.isWorkerTerminated) return { ok: false, cancelled: true };
      throw err;
    }
  }

  async serializeAsync() {
    return this.callRpc<any>({ type: 'SERIALIZE_WORLD' });
  }

  async exportChronicleAsync() {
    return this.callRpc<any>({ type: 'EXPORT_CHRONICLE_DATA' });
  }

  getHoverHint(agentId: number): any | null {
    const now = Date.now();
    const cached = this.hoverCache.get(agentId);
    if (cached && now - cached.at < 2500) {
      return cached.data;
    }
    if (!this.hoverInflight.has(agentId) && !this.destroyed) {
      this.hoverInflight.add(agentId);
      void this.callRpc({ type: 'GET_HOVER_HINT', agentId })
        .then((res) => {
          if (this.hoverCache.size > 400) this.hoverCache.clear();
          this.hoverCache.set(agentId, { data: res, at: Date.now() });
        })
        .catch(() => {})
        .finally(() => {
          this.hoverInflight.delete(agentId);
        });
    }
    return cached?.data || null;
  }

  _agentById(id: number): any | null {
    const frame = this.agentsFrame;
    if (!frame) return null;
    const slot = frame.idToSlot.get(id);
    if (slot === undefined) return null;
    return fillScratchAgentFromPacked(frame, slot, this.palette, {});
  }

  getLivingHeroesSummary(): any[] {
    return this._livingHeroes;
  }

  refreshModalState(opts: { statsSettlementId?: number | null } = {}) {
    if (this.destroyed) return Promise.resolve(null);
    if (this.modalFetchPromise) return this.modalFetchPromise;
    this.modalFetching = true;
    const p = (async () => {
      try {
        const res = await this.callRpc<any>({ type: 'GET_MODAL_STATE', opts });
        if (res) {
          if (Array.isArray(res.dynasties)) {
            this.dynastySystem.dynasties.clear();
            for (const [k, v] of res.dynasties) {
              this.dynastySystem.dynasties.set(k, v);
            }
          }
          if (res.statisticsSnapshot) {
            const key = opts.statsSettlementId == null ? 'all' : String(opts.statsSettlementId);
            this.statsCache.set(key, {
              data: res.statisticsSnapshot,
              tick: this.clock.tick,
              fetching: false,
            });
          }
          if (res.historicalRoster) this.cachedHistoricalRoster = res.historicalRoster;
          if (res.worldRecords) this.cachedWorldRecords = res.worldRecords;
          if (Array.isArray(res.chronicleTimeline)) this.cachedChronicleTimeline = res.chronicleTimeline;
          if (Array.isArray(res.operationsLog)) this.espionageSystem.operationsLog = res.operationsLog;
          if (res.worldSync) this.applyWorldSync(res.worldSync);
          this.notifyModalListeners();
        }
        return res;
      } catch (err: any) {
        if (this.destroyed || err?.isWorkerTerminated) return null;
        throw err;
      } finally {
        this.modalFetching = false;
        this.modalFetchPromise = null;
      }
    })();
    this.modalFetchPromise = p;
    return p;
  }

  getStatisticsSnapshot(filterId: number | 'all' | null = 'all') {
    const normalized = filterId === 'all' || filterId == null ? 'all' : Number(filterId);
    const key = String(normalized);
    const entry = this.statsCache.get(key);
    const tickNow = this.clock.tick;
    if (!this.destroyed && (!entry || (!entry.fetching && Math.abs(tickNow - entry.tick) >= 18))) {
      const statsArg = normalized === 'all' ? null : normalized;
      this.statsCache.set(key, {
        data: entry?.data || null,
        tick: entry?.tick ?? -999,
        fetching: true,
      });
      void this.callRpc<any>({ type: 'GET_MODAL_STATE', opts: { statsSettlementId: statsArg } })
        .then((res) => {
          if (res?.statisticsSnapshot) {
            this.statsCache.set(key, {
              data: res.statisticsSnapshot,
              tick: this.clock.tick,
              fetching: false,
            });
          } else {
            const cur = this.statsCache.get(key);
            if (cur) cur.fetching = false;
          }
          if (res?.worldSync) this.applyWorldSync(res.worldSync);
          this.notifyModalListeners();
        })
        .catch(() => {
          const cur = this.statsCache.get(key);
          if (cur) cur.fetching = false;
        });
    }
    if (entry?.data) return entry.data;
    return (
      this.statsCache.get('all')?.data || {
        current: {
          population: this.agentsFrame?.count || 0,
          births: this.totalBirths,
          deaths: this.mortalityStats?.totalDeaths || 0,
          combatDeaths: 0,
          settlements: this.settlementSystem.settlements.size,
          food: 0,
          wood: 0,
          ore: 0,
          stone: 0,
          craftedGoods: 0,
          wealth: 0,
          tradeVolume: 0,
          tradeRoutes: 0,
          buildings: this.buildings.length,
          blueprints: 0,
          soldiers: 0,
          activeWars: this.diplomacySystem.activeWars.length,
          warbands: this.warfareSystem.warbands.size,
          avgFaith: 50,
          kingdoms: [],
        },
        history: [],
        eventPins: [],
        economy: null,
        demographics: null,
      }
    );
  }

  getHistoricalPeopleRoster() {
    if (!this.cachedHistoricalRoster && !this.modalFetching) {
      void this.refreshModalState();
    }
    return this.cachedHistoricalRoster;
  }

  getWorldHistoryAndRecords() {
    if (!this.cachedWorldRecords && !this.modalFetching) {
      void this.refreshModalState();
    }
    return this.cachedWorldRecords;
  }

  setSettlementGovernment(settlementId: number, governmentId: string) {
    void this.dispatchAction('setSettlementGovernment', { settlementId, governmentId }).then(() => this.refreshModalState());
    return { ok: true, governmentName: governmentId };
  }

  setSettlementLaw(settlementId: number, slotKey: string, lawId: string) {
    void this.dispatchAction('setSettlementLaw', { settlementId, slotKey, lawId }).then(() => this.refreshModalState());
    return { ok: true, lawName: lawId };
  }

  enactCrisisCountermeasure(instanceId: number, settlementId?: number | null) {
    void this.dispatchAction('enactCrisisCountermeasure', { instanceId, settlementId }).then(() => this.refreshModalState());
    return { ok: true, payerName: 'Realm' };
  }

  holdSettlementElection(settlementId: number) {
    void this.dispatchAction('holdSettlementElection', { settlementId }).then(() => this.refreshModalState());
    return { ok: true };
  }

  setScholarFocus(settlementId: number, enabled: boolean) {
    return this.dispatchAction('setScholarFocus', { settlementId, enabled }).then((res) => {
      void this.refreshModalState();
      return res;
    });
  }

  stageSettlementCoup(settlementId: number, actorId: number | null = null, reason?: string) {
    return this.dispatchAction('stageSettlementCoup', { settlementId, actorId, reason }).then((res) => {
      void this.refreshModalState();
      return res;
    });
  }

  sparkSettlementRevolution(
    settlementId: number,
    targetKind: string = 'democracy',
    actorId: number | null = null,
    reason?: string
  ) {
    return this.dispatchAction('sparkSettlementRevolution', { settlementId, targetKind, actorId, reason }).then((res) => {
      void this.refreshModalState();
      return res;
    });
  }

  conveneSettlementCouncil(settlementId: number, reason: string = 'Special Council Session') {
    return this.dispatchAction('conveneSettlementCouncil', { settlementId, reason }).then((res) => {
      void this.refreshModalState();
      return res;
    });
  }

  private handleMessage(msg: any) {
    if (!msg || !msg.type) return;

    switch (msg.type) {
      case 'WORLD_INIT_SYNC': {
        this.world = new WorkerWorldMirror(msg.world);
        this.seed = msg.world.seed;
        if (Array.isArray(msg.palette)) this.palette = msg.palette;
        if (msg.worldSync) this.applyWorldSync(msg.worldSync);
        if (msg.buffer) this.applyFrame(msg.buffer);
        if (msg.hudSnapshot) this.emitHudSnapshot(msg.hudSnapshot);
        const pending = this.pendingRpcs.get(msg.requestId);
        if (pending) {
          this.pendingRpcs.delete(msg.requestId);
          pending.resolve(true);
        }
        break;
      }

      case 'FRAME': {
        if (Array.isArray(msg.palette)) this.palette = msg.palette;
        if (msg.overlayDiffs && this.world) {
          this.world.applyOverlayDiffs(msg.overlayDiffs);
          if (msg.overlayDiffs.flags?.burningTileCount !== undefined) {
            this.burningTileCount = msg.overlayDiffs.flags.burningTileCount;
          }
        }
        if (msg.worldSync) this.applyWorldSync(msg.worldSync);
        if (msg.buffer) this.applyFrame(msg.buffer);
        if (Array.isArray(msg.events)) {
          for (let i = 0; i < msg.events.length; i++) {
            const ev = msg.events[i];
            if (ev?.name) this.eventBus.emit(ev.name, ev.data);
          }
        }
        if (msg.hudSnapshot) this.emitHudSnapshot(msg.hudSnapshot);
        if (!this.destroyed) {
          this.worker.postMessage({ type: 'FRAME_ACK' });
        }
        break;
      }

      case 'HUD_SNAPSHOT': {
        if (msg.hudSnapshot) this.emitHudSnapshot(msg.hudSnapshot);
        break;
      }

      case 'RPC_RESPONSE': {
        const pending = this.pendingRpcs.get(msg.requestId);
        if (pending) {
          this.pendingRpcs.delete(msg.requestId);
          pending.resolve(msg.result);
        }
        break;
      }

      case 'RPC_ERROR': {
        const pending = this.pendingRpcs.get(msg.requestId);
        if (pending) {
          this.pendingRpcs.delete(msg.requestId);
          pending.reject(new Error(msg.error || 'Worker RPC failed'));
        }
        break;
      }
    }
  }

  private emitHudSnapshot(hud: any) {
    for (const cb of this.hudListeners) {
      try {
        cb(hud);
      } catch {
        // Ignore HUD subscriber errors
      }
    }
  }

  private applyWorldSync(sync: any) {
    if (!sync) return;
    if (sync.seed !== undefined) this.seed = sync.seed;
    if (sync.maxAgents !== undefined) this.maxAgents = sync.maxAgents;
    if (sync.worldConfig !== undefined) this.worldConfig = sync.worldConfig;
    this.birthsThisSession = sync.birthsThisSession || 0;
    this.deathsThisSession = sync.deathsThisSession || 0;
    this.totalBirths = sync.totalBirths || 0;
    this.mortalityStats = sync.mortalityStats || this.mortalityStats;
    this.fallenSettlements = sync.fallenSettlements || [];
    this.fallenHeroes = sync.fallenHeroes || [];
    if (Array.isArray(sync.livingHeroes)) this._livingHeroes = sync.livingHeroes;
    if (sync.dominantAge) this.cachedDominantAge = sync.dominantAge;
    if (Array.isArray(sync.chronicleHighlights)) {
      this.cachedChronicleHighlights = sync.chronicleHighlights;
      this.chronicleSystem.entries = sync.chronicleHighlights;
    }

    if (Array.isArray(sync.creeds)) {
      for (const [cid, cObj] of sync.creeds) {
        if (cid && cObj) this.creedRegistry.set(cid, cObj);
      }
    }

    if (Array.isArray(sync.buildings)) {
      this.buildings = sync.buildings;
    }
    if (Array.isArray(sync.resources)) {
      this.resources = sync.resources;
    }
    if (Array.isArray(sync.groundItems)) {
      for (let i = 0; i < sync.groundItems.length; i++) {
        const g = sync.groundItems[i];
        const totalVal = g._totalVal ?? 0;
        g.total = () => totalVal;
      }
      this.groundItems = sync.groundItems;
    }
    if (Array.isArray(sync.fortifications)) {
      const segMap = this.fortificationSystem.segments;
      segMap.clear();
      for (let i = 0; i < sync.fortifications.length; i++) {
        const seg = sync.fortifications[i];
        segMap.set(seg.tileIdx, seg);
      }
    }

    if (Array.isArray(sync.settlements)) {
      const sMap = this.settlementSystem.settlements;
      sMap.clear();
      this.settlementSubs.clear();

      // Index buildings by settlementId so set.buildings works smoothly in renderer
      const bySid = new Map<number, any[]>();
      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i];
        if (b && b.settlementId != null) {
          let list = bySid.get(b.settlementId);
          if (!list) {
            list = [];
            bySid.set(b.settlementId, list);
          }
          list.push(b);
        }
      }

      for (let i = 0; i < sync.settlements.length; i++) {
        const raw = sync.settlements[i];
        this.settlementSubs.set(raw.id, {
          _age: raw._age,
          _ageSummary: raw._ageSummary,
          _nuclearProgram: raw._nuclearProgram,
          _nuclearInfra: raw._nuclearInfra,
          _wonderState: raw._wonderState,
          _completedWonders: raw._completedWonders,
          _politics: raw._politics,
          _governance: raw._governance,
          _fortSummary: raw._fortSummary,
          _guilds: raw._guilds,
          _dominantCreed: raw._dominantCreed,
        });
        raw.buildings = bySid.get(raw.id) || [];
        sMap.set(raw.id, raw);
      }
    }

    this.diplomacySystem.activeWars = sync.activeWars || [];
    this.diplomacySystem.warHistory = sync.warHistory || [];
    this.diplomacySystem.treaties = sync.treaties || [];
    this.diplomacySystem.diplomaticHistory = sync.diplomaticHistory || [];
    this.diplomacySystem.nuclearStats = sync.nuclearStats || null;
    if (Array.isArray(sync.relations)) {
      const rMap = this.diplomacySystem.relations;
      rMap.clear();
      for (let i = 0; i < sync.relations.length; i++) {
        const item = sync.relations[i];
        rMap.set(item.key, item.rel);
      }
    }

    if (Array.isArray(sync.tradeRoutes)) {
      this.tradeSystem.tradeRoutes = sync.tradeRoutes;
    }
    if (sync.weather) {
      this.weatherSystem.currentWeather = sync.weather.currentWeather;
      this.weatherSystem.intensity = sync.weather.intensity;
      this.weatherSystem._info = sync.weather.info;
    }
    this.crisisSystem.activeCrises = sync.activeCrises || [];
    this.crisisSystem.crisisHistory = sync.crisisHistory || [];

    if (sync.vesselMeta) {
      for (const k of Object.keys(sync.vesselMeta)) {
        this.vesselMeta.set(Number(k), sync.vesselMeta[Number(k)]);
      }
    }
    if (sync.warbandMeta) {
      for (const k of Object.keys(sync.warbandMeta)) {
        this.warbandMeta.set(Number(k), sync.warbandMeta[Number(k)]);
      }
    }
    if (sync.trainMeta) {
      for (const k of Object.keys(sync.trainMeta)) {
        this.trainMeta.set(Number(k), sync.trainMeta[Number(k)]);
      }
    }
    if (sync.spiritNames) {
      for (const k of Object.keys(sync.spiritNames)) {
        this.spiritNames.set(Number(k), sync.spiritNames[Number(k)]);
      }
    }
  }

  private applyFrame(buffer: ArrayBuffer) {
    const view = unpackSimulationFrame(buffer, this.palette);
    const now = performance.now();
    if (this.lastFrameReceivedAt > 0) {
      const delta = now - this.lastFrameReceivedAt;
      if (delta > 4 && delta < 1500) {
        this.lastFrameIntervalMs = this.lastFrameIntervalMs * 0.65 + delta * 0.35;
      }
    }
    this.lastFrameReceivedAt = now;

    this.lastFrame = view;
    this.agentsFrame = view.agents;
    this.animalsFrame = view.animals;
    this.vesselsFrame = view.vessels;
    this.trainsFrame = view.trains;
    this.warbandsFrame = view.warbands;
    this.effectsFrame = view.effects;
    this.spiritsFrame = view.spirits;

    const hdr = view.header;
    this.clock.tick = hdr.tick;
    this.clock.speed = hdr.speed;
    this.clock.days = hdr.days;
    this.clock.hours = hdr.hours;
    this.lodStats.tier0 = hdr.tier0;
    this.lodStats.tier1 = hdr.tier1;
    this.lodStats.tier2 = hdr.tier2;
    this.lodStats.avgTickMs = hdr.avgTickMs;
    this._fireActive = hdr.fireActive;
    if (this.world) this.world._fireActive = hdr.fireActive;

    // Hydrate small mirror arrays for naval/rail/warband/effect/spirit overlays (typically < 100 items total)
    const vesselsOut: any[] = this.navalSystem.vessels;
    vesselsOut.length = view.vessels.count;
    for (let i = 0; i < view.vessels.count; i++) {
      const id = view.vessels.id[i];
      const f = view.vessels.flags[i];
      const meta = this.vesselMeta.get(id);
      const colIdx = (f >>> 23) & 0xff;
      vesselsOut[i] = {
        id,
        settlementId: view.vessels.settlementId[i] >= 0 ? view.vessels.settlementId[i] : null,
        x: view.vessels.x[i],
        y: view.vessels.y[i],
        _fromX: view.vessels.prevX[i],
        _fromY: view.vessels.prevY[i],
        _rx: view.vessels.x[i],
        _ry: view.vessels.y[i],
        hp: view.vessels.hp[i],
        maxHp: view.vessels.maxHp[i],
        kind: VESSEL_KIND_ENUM[f & 0x3] || 'fishing',
        warshipTier: WARSHIP_TIER_ENUM[(f >>> 2) & 0x7] || 'longship',
        state: VESSEL_STATE_ENUM[(f >>> 5) & 0x7] || 'sailing',
        facing: (f & (1 << 8)) !== 0 ? -1 : 1,
        eraId: (f >>> 9) & 0xf,
        bannerColor: meta?.bannerColor || this.palette[colIdx] || '#38bdf8',
        name: meta?.name || null,
        vesselClass: meta?.vesselClass || null,
        cargo: {
          resource: meta?.cargoResource || 'fish',
          amount: (f >>> 13) & 0x3ff,
        },
      };
    }

    const trainsOut: any[] = this.infrastructureSystem.railConvoys;
    trainsOut.length = view.trains.count;
    for (let i = 0; i < view.trains.count; i++) {
      const id = view.trains.id[i];
      const f = view.trains.flags[i];
      const meta = this.trainMeta.get(id);
      const colIdx = (f >>> 7) & 0xff;
      trainsOut[i] = {
        id,
        x: view.trains.x[i],
        y: view.trains.y[i],
        _fromX: view.trains.prevX[i],
        _fromY: view.trains.prevY[i],
        _rx: view.trains.x[i],
        _ry: view.trains.y[i],
        vx: view.trains.vx[i],
        vy: view.trains.vy[i],
        hp: view.trains.hp[i],
        maxHp: view.trains.maxHp[i],
        eraId: f & 0xf,
        cargoType: meta?.cargoType || CARGO_ENUM[(f >>> 4) & 0x7] || 'mixed',
        cargoAmount: meta?.cargoAmount || 0,
        factionColor: meta?.factionColor || this.palette[colIdx] || '#f59e0b',
        name: meta?.name || 'Freight Train',
        originName: meta?.originName || 'Origin',
        targetName: meta?.targetName || 'Destination',
      };
    }

    const wbMap: Map<number, any> = this.warfareSystem.warbands;
    wbMap.clear();
    for (let i = 0; i < view.warbands.count; i++) {
      const id = view.warbands.id[i];
      const f = view.warbands.flags[i];
      const meta = this.warbandMeta.get(id);
      const colIdx = (f >>> 24) & 0xff;
      const sz = f & 0xff;
      wbMap.set(id, {
        id,
        active: true,
        settlementId: view.warbands.settlementId[i] >= 0 ? view.warbands.settlementId[i] : null,
        x: view.warbands.x[i],
        y: view.warbands.y[i],
        centroidX: view.warbands.x[i],
        centroidY: view.warbands.y[i],
        _fromX: view.warbands.prevX[i],
        _fromY: view.warbands.prevY[i],
        markerSize: sz,
        markerMorale: (f >>> 8) & 0x7f,
        morale: (f >>> 8) & 0x7f,
        state: WARBAND_STATE_ENUM[(f >>> 15) & 0xf] || 'marching',
        eraId: (f >>> 19) & 0xf,
        isExternalRaid: (f & (1 << 23)) !== 0,
        bannerColor: meta?.bannerColor || this.palette[colIdx] || '#ef4444',
        settlementName: meta?.settlementName || null,
        role: meta?.role || 'army',
        soldiers: new Array(sz),
        plunderCargo: meta?.plunderCargo || null,
      });
    }

    const effOut: any[] = this.warfareSystem.combatEffects;
    effOut.length = view.effects.count;
    for (let i = 0; i < view.effects.count; i++) {
      const f = view.effects.flags[i];
      effOut[i] = {
        type: EFFECT_ENUM[f & 0x1f] || 'explosion',
        duration: (f >>> 5) & 0xfff,
        x: view.effects.x[i],
        y: view.effects.y[i],
        fromX: view.effects.fromX[i],
        fromY: view.effects.fromY[i],
        toX: view.effects.toX[i],
        toY: view.effects.toY[i],
      };
    }

    const spOut: any[] = this.spectralSpirits;
    spOut.length = view.spirits.count;
    for (let i = 0; i < view.spirits.count; i++) {
      const id = view.spirits.id[i];
      spOut[i] = {
        id,
        x: view.spirits.x[i],
        y: view.spirits.y[i],
        name: this.spiritNames.get(id) || 'Spirit',
      };
    }

    for (const cb of this.frameListeners) {
      try {
        cb(view);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  destroy() {
    this.destroyed = true;
    const termErr = new WorkerTerminatedError();
    for (const [, pending] of this.pendingRpcs) {
      pending.reject(termErr);
    }
    this.pendingRpcs.clear();
    this.frameListeners.clear();
    this.hudListeners.clear();
    this.modalListeners.clear();
    this.worker.terminate();
  }
}
