// Main simulation orchestrator (doc 03: high-level tick order)
import { WorldState } from "../core/worldState.js";
import { RNG } from "../core/rng.js";
import { SimulationClock } from "./clock.js";
import { EventBus } from "../core/eventBus.js";
import { IDGenerator } from "../core/idGen.js";
import { Agent, assignDeterministicSurname, formatAgentFullName } from "./agent.js";
import { Resource } from "./resource.js";
import { Building } from "./building.js";
import { GroundItem } from "./groundItem.js";
import { RelationshipSystem } from "../systems/relationshipSystem.js";
import { SettlementSystem } from "../systems/settlementSystem.js";
import { EconomySystem } from "../systems/economySystem.js";
import { EventSystem } from "../systems/eventSystem.js";
import { FactionSystem } from "../systems/factionSystem.js";
import { CraftingSystem } from "../systems/craftingSystem.js";
import { CombatSystem } from "../systems/combatSystem.js";
import { ConstructionSystem } from "../systems/constructionSystem.js";
import { ReligionSystem, BELIEF_CREEDS } from "../systems/religionSystem.js";
import { TradeSystem } from "../systems/tradeSystem.js";
import { AgeSystem } from "../systems/ageSystem.js";
import { FormationSystem } from "../systems/formationSystem.js";
import { InfrastructureSystem } from "../systems/infrastructureSystem.js";
import { CultureSystem, getCulturalPrestigeTier } from "../systems/cultureSystem.js";
import { DiplomacySystem } from "../systems/diplomacySystem.js";
import { WarfareSystem } from "../systems/warfareSystem.js";
import { AnimalSystem } from "../systems/animalSystem.js";
import { ChronicleSystem } from "../systems/chronicleSystem.js";
import { CivilizationAgeSystem } from "../systems/civilizationAgeSystem.js";
import { WeatherSystem } from "../systems/weatherSystem.js";
import { DynastySystem } from "../systems/dynastySystem.js";
import { NavalSystem } from "../systems/navalSystem.js";
import { EspionageSystem } from "../systems/espionageSystem.js";
import { FortificationSystem } from "../systems/fortificationSystem.js";
import { GovernanceSystem } from "../systems/governanceSystem.js";
import { CrisisSystem } from "../systems/crisisSystem.js";
import { PoliticsSystem } from "../systems/politicsSystem.js";
import {
  recordDeadDossier,
  buildAgentBiography,
  getBuiltStructuresForAgent,
  buildAgentDossier,
  getAgentDossier,
  getHistoricalPeopleRoster,
  evaluateGreatFigures,
  getWorldHistoryAndRecords,
} from "./modules/historicalBiography.js";
import {
  applyWarringScenario,
  applyModernNuclearScenario,
  applyEpochBookmarkScenario,
  applyCuratedScenario,
} from "./modules/scenarios.js";
import {
  updateEnvironment as runUpdateEnvironment,
  updateSettlements as runUpdateSettlements,
  jobSettlementId,
  updateEconomy as runUpdateEconomy,
  soldierEnlistOffer,
  updateCareerChanges,
  updatePioneers as runUpdatePioneers,
  getSettlementBuildingBonus as computeSettlementBuildingBonus,
  getUpgradeRequirements as computeUpgradeRequirements,
  deductUpgradeCost,
  upgradeBuilding as runUpgradeBuilding,
  commissionSettlementBuilding as runCommissionSettlementBuilding,
} from "./modules/settlementEconomy.js";
import {
  updateEvents as runUpdateEvents,
  updateFactions as runUpdateFactions,
  updateResources as runUpdateResources,
  maintainWorldResources as runMaintainWorldResources,
  updateBuildings as runUpdateBuildings,
  detonateNuclearStrike as runDetonateNuclearStrike,
} from "./modules/nuclearAndEvents.js";
import { updateCityEvents } from "./modules/cityEvents.js";
import {
  serializeSimulation,
  deserializeSimulation,
} from "./modules/simulationSerialization.js";

export class Simulation {
  // Deterministic RNG helper: always routes through the seeded world RNG.
  // The fallback is a lazily-created fixed-seed stream (never Math.random)
  // so standalone/test usage stays reproducible.
  _rng() {
    // Determinism: every randomness consumer in a Simulation must share ONE
    // stream object. Agents hold a live reference to world.rng from birth and
    // mutate that object's state with each draw; if any code path ever swaps
    // world.rng for a new object, agents keep drawing on the orphan while the
    // sim draws on the replacement and the run forks. `_agentRng` caches the
    // canonical stream so _rng() always returns the very object the agents
    // were wired to — even after a deserialization replaced world.rng.
    if (this.world.rng && this._agentRng !== this.world.rng) {
      if (!this._agentRng) {
        this._agentRng = this.world.rng; // first use: adopt as canonical
      } else {
        this.world.rng = this._agentRng; // re-point the world at the shared stream
      }
    }
    if (this._agentRng) return this._agentRng;
    if (!this._fallbackRng) this._fallbackRng = new RNG(0);
    return this._fallbackRng;
  }

  // Central entity intake: registers agents in the O(1) id registry so
  // getEntityById works for every spawn path (init, god powers, births).
  addAgent(agent) {
    if (agent && !agent.surname) {
      assignDeterministicSurname(agent, this.seed ?? 0);
    }
    this.agents.push(agent);
    this._lastAgentsRef = this.agents;
    this.world.entityRegistry.set(agent.id, agent);
    // Perf: keep the id -> array-slot map in sync so _agentById() resolves
    // citizens in O(1) instead of scanning the whole roster per lookup.
    this._agentIdMap.set(agent.id, this.agents.length - 1);
    // Back-reference so memory recency reads the sim clock and remember()
    // can file dyadic memories into the shared RelationshipSystem.
    agent.sim = this;
    return agent;
  }

  // Perf: O(1) agent lookup by id via the slot map maintained by addAgent /
  // compactAgents / removeAgent. Falls back to a one-time linear rebuild if
  // an external code path ever swapped or mutated this.agents out-of-band.
  // Returns null in O(1) when the id is dead/unknown and the map is in sync.
  _agentById(id) {
    if (id == null) return null;
    const idx = this._agentIdMap.get(id);
    if (idx !== undefined) {
      const a = this.agents[idx];
      if (a && a.id === id) return a;
    } else if (this._lastAgentsRef === this.agents && this._agentIdMap.size === this.agents.length) {
      return null;
    }
    this._rebuildAgentIdMap();
    const idx2 = this._agentIdMap.get(id);
    if (idx2 === undefined) return null;
    const a2 = this.agents[idx2];
    return a2 && a2.id === id ? a2 : null;
  }

  _rebuildAgentIdMap() {
    this._lastAgentsRef = this.agents;
    this._agentIdMap.clear();
    for (let i = 0; i < this.agents.length; i++) {
      this._agentIdMap.set(this.agents[i].id, i);
    }
  }

  // Perf: replace `this.agents = this.agents.filter(...)` (allocates a new
  // array every tick) with in-place compaction that preserves element order,
  // then refresh the id -> slot map once. Behaviorally identical.
  compactAgents(predicate) {
    let w = 0;
    for (let r = 0; r < this.agents.length; r++) {
      const a = this.agents[r];
      if (predicate(a)) this.agents[w++] = a;
    }
    this.agents.length = w;
    this._rebuildAgentIdMap();
  }

  constructor(seed = Date.now(), width = 160, height = 160, options = {}) {
    this.seed = seed;
    const rawCfg = options.worldConfig || {};
    this.worldConfig = {
      seedInput: rawCfg.seedInput != null ? String(rawCfg.seedInput) : String(seed),
      terrainProfile: rawCfg.terrainProfile || 'continents',
      resourceRichness: rawCfg.resourceRichness || 'balanced',
      startingSettlements: Math.max(2, Math.min(6, Number(rawCfg.startingSettlements ?? 3) || 3)),
      startingEpoch: Math.max(1, Math.min(10, Number(rawCfg.startingEpoch ?? 1) || 1)),
      disastersEnabled: rawCfg.disastersEnabled !== false,
      maxAgents: Math.max(100, Math.min(4000, Number(rawCfg.maxAgents ?? options.maxAgents ?? 420) || 420)),
    };
    // Step H: Warring scenario is active by default and always on.
    this._scenario = (options.scenario !== undefined && options.scenario !== null) ? options.scenario : 'warring';
    this.idGen = new IDGenerator();
    // Isolated per-simulation bus: no shared listeners/history across sims (determinism fix)
    this.eventBus = new EventBus({ isolated: true });
    this.clock = new SimulationClock();
    this.world = new WorldState(width, height, seed, { skipTerrain: !!options.skipInit, worldConfig: this.worldConfig });
    
    this.agents = [];
    this.maxAgents = Math.max(100, Math.min(4000, Number(options.maxAgents ?? rawCfg.maxAgents ?? 420) || 420));
    // Perf: id -> array-slot index for this.agents (kept in sync by addAgent,
    // compactAgents and removeAgent). Backs the O(1) _agentById() lookups that
    // replace the hot-path `agents.find(a => a.id === ...)` linear scans.
    this._agentIdMap = new Map();
    this.resources = [];
    this.buildings = [];
    // Perf: cached shortlist of unfinished construction sites, rebuilt once
    // per tick at the start of updateAgents(). Agents scan this instead of
    // the full buildings + pendingBuildings lists (O(agents x buildings) ->
    // O(buildings) per tick). Pure data - no RNG involved, determinism-safe.
    this.incompleteBuildings = [];
    this._incompleteBuildingsTick = -1;
    // Perf: monotonic dirty sequence for per-tick building bonus/status indices.
    // Bumped once per tick start plus mid-tick when buildings complete, upgrade, or ruin.
    this._bldgDirtySeq = 0;
    // Ground loot piles (Phase 1 deep economy): dropped by the dead, scavenged
    // by the living. Kept out of the spatial index; scanned directly per tick.
    this.groundItems = [];
    // Career-change ("boredom") state: the 60-tick re-hire window below is a
    // determinism guard so released workers never churn every economy pass;
    // the demand snapshot is recomputed once per pass and read by the
    // boredom sweep (e.g. craftsmen only quit when benches are already full).
    this._jobDemand = { needsBuilders: new Set(), needsFood: new Set(), craftsmanSurplus: new Set() };
    // Anti-churn guard: counts forced re-hires per agent. After a few failed
    // job hunts an agent settles into their role permanently (see below).
    this._jobChangeCount = new Map();
    this.birthsThisSession = 0;
    this.deathsThisSession = 0;
    this.fallenHeroes = [];
    this.fallenSettlements = [];
    this.spectralSpirits = [];
    this._deadDossiers = [];
    this.mortalityStats = {
      totalDeaths: 0,
      totalAgeAtDeath: 0,
      averageAgeAtDeath: 0,
      minAgeAtDeath: 0,
      maxAgeAtDeath: 0,
      causes: {}
    };
    this.metricsHistory = [];
    this.metricsArchive = [];

    // High-agent performance scaling & Spatial LOD (1,000-2,500 agents)
    this._inSimTick = false;
    this.viewportBounds = null;
    this.lodEnabled = true;
    this.selectedEntityId = null;
    this.lodStats = {
      tier0: 0,
      tier1: 0,
      tier2: 0,
      total: 0,
      tickedThisFrame: 0,
      lastTickMs: 0,
      avgTickMs: 0
    };

    // Backward-compatibility and system cross-reference accessors
    this.entities = {
      agents: {
        get: (id) => this._agentById(id),
        getAll: () => this.agents
      },
      buildings: {
        get: (id) => this.buildings.find(b => b.id === id) || null,
        getAll: () => this.buildings
      },
      resources: {
        get: (id) => this.resources.find(r => r.id === id) || null,
        getAll: () => this.resources
      },
      push: (entity) => {
        if (entity?.type === 'building') {
          // Legacy plain-object workshop stubs are not Building instances;
          // the crafting system tracks them in its own workshops map, so we
          // must NOT push them into this.buildings (updateBuildings would
          // crash on building.update()). Only real Building entities belong.
          if (typeof entity.update === 'function' && typeof entity.serialize === 'function') {
            this.buildings.push(entity);
            this._bldgDirtySeq = (this._bldgDirtySeq + 1) | 0;
          }
        } else if (entity?.type === 'resource') {
          this.resources.push(entity);
        } else if (entity?.type === 'agent') {
          this.addAgent(entity);
        }
      }
    };

    Object.defineProperty(this, 'worldState', {
      get: () => this.world,
      configurable: true
    });

    Object.defineProperty(this, 'settlements', {
      get: () => this.settlementSystem ? this.settlementSystem.settlements : new Map(),
      configurable: true
    });

    Object.defineProperty(this, 'factions', {
      get: () => this.factionSystem ? this.factionSystem.factions : new Map(),
      configurable: true
    });
    
    // Phase 1 Systems (Complete with Trade)
    this.relationshipSystem = new RelationshipSystem(this);
    this.settlementSystem = new SettlementSystem(this);
    this.economySystem = new EconomySystem(this);
    this.craftingSystem = new CraftingSystem(this);
    this.tradeSystem = new TradeSystem(this); // Automated caravans
    this.cultureSystem = new CultureSystem(this); // Emergent Culture & Traditions
    this.diplomacySystem = new DiplomacySystem(this); // Inter-realm diplomacy, alliances & treaties
    this.warfareSystem = new WarfareSystem(this); // Organized warfare, formations, sieges & plundering
    
    // Phase 2 Systems (Complete with Age/Lifecycle)
    this.ageSystem = new AgeSystem(this); // NEW: Child/elder behaviors
    
    // Phase 3 Systems (Complete with Formations)
    this.eventSystem = new EventSystem(this);
    this.factionSystem = new FactionSystem(this);
    this.formationSystem = new FormationSystem(this); // NEW: Military formations
    
    // Phase 4-6: New Systems (Construction, Combat, Religion, Infrastructure)
    this.combatSystem = new CombatSystem(this.world);
    this.constructionSystem = new ConstructionSystem(this.world);
    this.constructionSystem.simulation = this;
    this.religionSystem = new ReligionSystem(this.world, this);
    this.infrastructureSystem = new InfrastructureSystem(this); // NEW: Roads/bridges

    // Ecology & History: wildlife roam the wild biomes; the chronicle records
    // the world's living history (wars, plagues, founding, burnings...).
    this.animalSystem = new AnimalSystem(this);
    this.chronicleSystem = new ChronicleSystem(this);
    this.civilizationAgeSystem = new CivilizationAgeSystem(this);
    this.weatherSystem = new WeatherSystem(this);
    this.dynastySystem = new DynastySystem(this);
    this.navalSystem = new NavalSystem(this);
    this.espionageSystem = new EspionageSystem(this);
    this.fortificationSystem = new FortificationSystem(this);
    this.governanceSystem = new GovernanceSystem(this);
    this.crisisSystem = new CrisisSystem(this);
    this.politicsSystem = new PoliticsSystem(this);
    
    // Session statistics
    this.birthsThisSession = 0;
    this.deathsThisSession = 0;
    
    this._skipInit = !!options.skipInit;
    if (!this._skipInit) {
      this.initializeWorld();
    } else {
      // deserialize() path: still wire cross-references without consuming RNG draws
      this.world.simulation = this;
      this.world.eventBus = this.eventBus;
    }
    this.setupEventListeners();
    if (!this._skipInit) {
      this.initializeNewSystems();
    }
  }
  
  initializeNewSystems() {
    // Initialize combat stats for existing agents
    for (const agent of this.agents) {
      this.combatSystem.initCombatEntity(agent);
      this.religionSystem.initReligionEntity(agent);
    }
  }

  setupEventListeners() {
    // Track births and deaths for statistics
    this.eventBus.on("AGENT_CREATED", (data) => {
      if (data.reason === "birth") {
        this.birthsThisSession++;
        const sid = data.settlementId ?? this.settlementSystem?.agentSettlementMap?.get(data.agentId) ?? this._agentById(data.agentId)?.settlementId ?? null;
        if (sid != null) {
          const s = this.settlementSystem?.settlements?.get(sid);
          if (s) {
            if (!s.stats) s.stats = { births: 0, deaths: 0, buildingsBuilt: 0, warsFought: 0, battlesWon: 0, peakPopulation: s.population || 0 };
            s.stats.births = (s.stats.births || 0) + 1;
          }
        }
      }
    });
    
    this.eventBus.on("AGENT_DIED", (data) => {
      this.deathsThisSession++;
      const deadSid = data.settlementId ?? this.settlementSystem?.agentSettlementMap?.get(data.agentId) ?? this._agentById(data.agentId)?.settlementId ?? null;
      if (deadSid != null) {
        const s = this.settlementSystem?.settlements?.get(deadSid);
        if (s) {
          if (!s.stats) s.stats = { births: 0, deaths: 0, buildingsBuilt: 0, warsFought: 0, battlesWon: 0, peakPopulation: s.population || 0 };
          s.stats.deaths = (s.stats.deaths || 0) + 1;
        }
      }
      if (typeof data.age === 'number' && Number.isFinite(data.age)) {
        this.mortalityStats.totalDeaths++;
        this.mortalityStats.totalAgeAtDeath += data.age;
        this.mortalityStats.averageAgeAtDeath = this.mortalityStats.totalAgeAtDeath / this.mortalityStats.totalDeaths;
        if (this.mortalityStats.minAgeAtDeath === 0 || data.age < this.mortalityStats.minAgeAtDeath) {
          this.mortalityStats.minAgeAtDeath = data.age;
        }
        if (data.age > this.mortalityStats.maxAgeAtDeath) {
          this.mortalityStats.maxAgeAtDeath = data.age;
        }
        const cause = data.cause || 'natural';
        this.mortalityStats.causes[cause] = (this.mortalityStats.causes[cause] || 0) + 1;
      }
      const fallenAgent = this._agentById(data.agentId);
      if (fallenAgent && ((fallenAgent.kills || 0) >= 1 || fallenAgent.isMonarch || fallenAgent.politicalRole || fallenAgent.legendaryWeapon)) {
        const sName = fallenAgent.settlementId
          ? (this.settlementSystem?.settlements?.get(fallenAgent.settlementId)?.name || 'Wilds')
          : 'Wilds';
        if (!this.fallenHeroes.some(h => h.id === fallenAgent.id)) {
          const deathAge = Math.floor(fallenAgent.age || data.age || 0);
          const cause = data.cause || 'natural';
          const polInfo = this.politicsSystem?.getAgentPoliticalInfo?.(fallenAgent.id) || null;
          const politicalRole = polInfo?.officeTitle ?? fallenAgent.politicalRole ?? null;
          const ambition = polInfo
            ? { id: polInfo.ambitionId, label: polInfo.ambitionLabel, icon: polInfo.ambitionIcon }
            : (fallenAgent.ambition ? { ...fallenAgent.ambition } : null);
          this.fallenHeroes.push({
            id: fallenAgent.id,
            name: fallenAgent.name,
            surname: fallenAgent.surname || null,
            fullName: formatAgentFullName(fallenAgent),
            epithet: fallenAgent.epithet || (fallenAgent.isMonarch ? 'Sovereign' : null),
            legendaryWeapon: fallenAgent.legendaryWeapon || null,
            heirloom: fallenAgent.heirloom ? { ...fallenAgent.heirloom } : null,
            buildingsBuilt: fallenAgent.buildingsBuilt || 0,
            generation: fallenAgent.generation ?? 1,
            kills: fallenAgent.kills || 0,
            battlesFought: fallenAgent.battlesFought || 0,
            settlementName: sName,
            isMonarch: !!fallenAgent.isMonarch,
            politicalRole,
            ambition,
            age: deathAge,
            deathTick: this.clock?.tick ?? 0,
            cause,
            deathDetail: fallenAgent.deathDetail || null,
            biography: this.buildAgentBiography({ ...fallenAgent, politicalRole, ambition }, { alive: false, deathCause: cause, deathDetail: fallenAgent.deathDetail || null, age: deathAge, settlementName: sName }),
            x: fallenAgent.x,
            y: fallenAgent.y
          });
          this.fallenHeroes.sort((a, b) => (b.kills - a.kills) || ((b.isMonarch ? 1 : 0) - (a.isMonarch ? 1 : 0)) || ((b.politicalRole ? 1 : 0) - (a.politicalRole ? 1 : 0)) || (a.id - b.id));
          if (this.fallenHeroes.length > 24) this.fallenHeroes.length = 24;
        }
      }
      if (this.dynastySystem) {
        this.dynastySystem.onAgentDied({ id: data.agentId, name: data.name }, data.cause || "natural");
      }
      if (this.politicsSystem) {
        this.politicsSystem.onAgentDied({ id: data.agentId, name: data.name }, data.cause || "natural");
      }
      // Memory: nearby survivors witness the death and remember it (trauma).
      if (Number.isFinite(data.x) && Number.isFinite(data.y)) {
        const tick = this.clock?.tick ?? 0;
        // Determinism: ID-canonical shared scan — witness memory insertion order
        // must not depend on spatial-index insertion order (fresh vs resumed).
        const witnessNear = typeof this.world._getScan === "function"
          ? this.world._getScan(Math.floor(data.x), Math.floor(data.y), 6)
          : this.world.getEntitiesNear(Math.floor(data.x), Math.floor(data.y), 6);
        for (const other of witnessNear) {
          if (other.type === "agent" && other.alive && other.id !== data.agentId && typeof other.remember === "function") {
            other.remember("WITNESSED_DEATH", tick, { subjectId: data.agentId, cause: data.cause || "unknown", rep: -1 });
          }
        }
      }
    });
    
    // NOTE: birth relationship linking is handled synchronously in the
    // newborn-creation loop (see processAgents) — no setTimeout hack needed.

    
    // Track relationships from socializing
    this.eventBus.on("RELATIONSHIP_CHANGED", (data) => {
      this.relationshipSystem.modifyRelationship(data.agentId1, data.agentId2, {
        friendship: data.change
      });
    });

    // Record major treaties, alliances, and war declarations in reigning monarchs' life histories
    this.eventBus.on("DIPLOMATIC_EVENT", (data) => {
      if (!data || !this.dynastySystem) return;
      const tick = this.clock?.tick ?? 0;
      const title = data.title || "Diplomatic Accord";
      const sids = [data.settlementA_id, data.settlementB_id].filter((id) => id != null);
      for (const sid of sids) {
        const dyn = this.dynastySystem.getSettlementDynasty?.(sid);
        let monarch = dyn?.monarchId != null ? this._agentById(dyn.monarchId) : null;
        if (!monarch || !monarch.alive) {
          monarch = this.agents.find(a => a && a.alive && a.settlementId === sid && a.isMonarch) || null;
        }
        if (monarch && monarch.alive && typeof monarch.addLifeEvent === "function") {
          const otherName = sid === data.settlementA_id ? (data.settlementB || "a rival realm") : (data.settlementA || "a rival realm");
          const isWar = /war/i.test(title);
          const isPeace = /peace|treaty/i.test(title);
          const isAlliance = /alliance/i.test(title);
          const icon = isWar ? "⚔️" : isPeace ? "🕊️" : isAlliance ? "🤝" : "📜";
          const verb = isWar
            ? `Entered war with ${otherName}`
            : isPeace
              ? `Signed ${title} with ${otherName}`
              : isAlliance
                ? `Forged alliance with ${otherName}`
                : `${title} with ${otherName}`;
          monarch.addLifeEvent("TREATY", verb, tick, icon, true);
        }
      }
    });
  }

  initializeWorld() {
    this.world.simulation = this;
    this.world.eventBus = this.eventBus;
    if (this.settlementSystem?.setWorld) this.settlementSystem.setWorld(this.world);

    // Populate wildlife BEFORE agents so the agent spawn stream is unchanged.
    this.animalSystem.initialPopulate();
    
    // Cluster starting agents into habitable walkable centers across the map
    const margin = 14;
    const targetCenters = this.worldConfig?.startingSettlements ?? 3;
    const minCenterDist = this.world.width >= 160 ? (targetCenters > 4 ? 24 : 30) : (targetCenters > 4 ? 19 : 24);
    const centers = [];
    
    for (let attempt = 0; attempt < 360 && centers.length < targetCenters; attempt++) {
      const cx = margin + this._rng().next() * (this.world.width - margin * 2);
      const cy = margin + this._rng().next() * (this.world.height - margin * 2);
      const tx = Math.floor(cx);
      const ty = Math.floor(cy);
      if (this.world.isBuildableLand(tx, ty) && this.world.countDryNeighbors(tx, ty, 1) >= 6) {
        const terrain = this.world.getTerrain(tx, ty);
        if (terrain && terrain.type !== "water" && terrain.type !== "snow") {
          const farEnough = centers.every(c => Math.hypot(c.x - cx, c.y - cy) > minCenterDist);
          if (farEnough) {
            centers.push({ x: cx, y: cy });
          }
        }
      }
    }
    
    if (centers.length === 0) {
      const dryCenter = this.world.findNearestDryLand(this.world.width / 2, this.world.height / 2, 40, { minDryNeighbors: 4 })
        || this.world.findNearestDryLand(this.world.width / 2, this.world.height / 2, 60);
      centers.push(dryCenter
        ? { x: dryCenter.x, y: dryCenter.y }
        : { x: this.world.width / 2, y: this.world.height / 2 });
    }
    
    // Create initial agents in safe walkable tiles (default 20 for 3 centers; scaled when >3 centers)
    const targetAgents = targetCenters <= 3 ? 20 : Math.min(36, targetCenters * 6);
    let spawned = 0;
    let attempts = 0;
    while (spawned < targetAgents && attempts < 750) {
      attempts++;
      const center = centers[spawned % centers.length];
      const x = center.x + (this._rng().next() - 0.5) * 14;
      const y = center.y + (this._rng().next() - 0.5) * 14;
      const tx = Math.floor(x);
      const ty = Math.floor(y);
      if (tx >= 3 && tx < this.world.width - 3 && ty >= 3 && ty < this.world.height - 3 && this.world.isWalkable(tx, ty)) {
        const agent = new Agent(x, y, this.idGen, null, this.world.rng);
        this.addAgent(agent);
        this.world.addToSpatialIndex(tx, ty, agent);
        spawned++;
      }
    }
    
    // Found initial persistent societies at community centers
    for (let i = 0; i < centers.length; i++) {
      const center = centers[i];
      const group = this.agents.filter(a => Math.hypot(a.x - center.x, a.y - center.y) < 18);
      if (group.length > 0) {
        const s = this.settlementSystem.foundSettlement(center.x, center.y, group);
        if (this.cultureSystem) {
          this.cultureSystem.initSettlementCulture(s);
        }
      }
    }

    // Step H: "warring kingdoms" starter scenario — turn the founding towns
    // into hereditary rivals. Pure bookkeeping (no RNG draws), so default
    // worlds are byte-identical to before; only opted-in scenarios diverge.
    if (this._scenario === 'warring') {
      this.applyWarringScenario();
    }

    // Assign active initial jobs so agents immediately start working and moving
    const startingJobs = ['lumberjack', 'miner', 'farmer', 'builder', 'gatherer', 'soldier'];
    for (let i = 0; i < this.agents.length; i++) {
      const agent = this.agents[i];
      const assigned = startingJobs[i % startingJobs.length];
      agent.job = assigned;
      agent.jobTitle = assigned.charAt(0).toUpperCase() + assigned.slice(1);
      if (this.economySystem) {
        this.economySystem.agentJobs.set(agent.id, { job: assigned, salary: 12, satisfaction: 85, assignedAt: 0 });
      }
      const sName = agent.settlementId
        ? (this.settlementSystem?.settlements?.get(agent.settlementId)?.name || 'Aetheria')
        : 'the Wilds';
      if (typeof agent.addLifeEvent === 'function') {
        agent.addLifeEvent('ORIGIN', `Founding settler of ${sName}`, 0, '🏕️', true);
        agent.addLifeEvent('CAREER', `Began working as ${agent.jobTitle}`, 0, '🛠️', false);
      }
    }

    // Seed initial building projects in each community so builders immediately construct.
    // Each project is stamped with its owning settlement/faction (territorial building).
    const ownerForCenter = (cx, cy) => {
      let best = null;
      let bestD = Infinity;
      for (const s of this.settlementSystem.settlements.values()) {
        const d = Math.hypot(s.center.x - cx, s.center.y - cy);
        if (d < bestD) { bestD = d; best = s; }
      }
      return best ? { id: best.id, factionId: best.factionId ?? null } : null;
    };
    for (const center of centers) {
      const owner = ownerForCenter(center.x, center.y);
      const sid = owner ? owner.id : null;
      const fid = owner ? owner.factionId : null;
      const houseSpot = this.world.isBuildableLand(Math.floor(center.x + 2), Math.floor(center.y + 2))
        ? { tx: Math.floor(center.x + 2), ty: Math.floor(center.y + 2) }
        : this.world.findNearestDryLand(center.x + 2, center.y + 2, 5);
      if (houseSpot && this.world.isBuildableLand(houseSpot.tx, houseSpot.ty)) {
        const house = new Building(houseSpot.tx, houseSpot.ty, "house", this.idGen, sid, fid);
        house.constructionProgress = 15;
        house.complete = false;
        this.buildings.push(house);
        this.world.addToSpatialIndex(houseSpot.tx, houseSpot.ty, house);
      }
      const farmSpot = this.world.isBuildableLand(Math.floor(center.x - 3), Math.floor(center.y + 2))
        ? { tx: Math.floor(center.x - 3), ty: Math.floor(center.y + 2) }
        : this.world.findNearestDryLand(center.x - 3, center.y + 2, 5);
      if (farmSpot && this.world.isBuildableLand(farmSpot.tx, farmSpot.ty) && (!houseSpot || farmSpot.tx !== houseSpot.tx || farmSpot.ty !== houseSpot.ty)) {
        const farm = new Building(farmSpot.tx, farmSpot.ty, "farm", this.idGen, sid, fid);
        farm.constructionProgress = 10;
        farm.complete = false;
        this.buildings.push(farm);
        this.world.addToSpatialIndex(farmSpot.tx, farmSpot.ty, farm);
      }
    }

    // Initialize state creeds and procedural beliefs BEFORE founding diplomatic relations
    if (this.religionSystem) {
      this.religionSystem.initWorldBeliefs();
    }

    // Initialize diplomatic network between all founded realms
    if (this.diplomacySystem && this.settlementSystem) {
      const allSettlements = Array.from(this.settlementSystem.settlements.values());
      for (let a = 0; a < allSettlements.length; a++) {
        for (let b = a + 1; b < allSettlements.length; b++) {
          this.diplomacySystem.initRelation(allSettlements[a].id, allSettlements[b].id);
        }
      }
    }

    if (this._scenario === 'modern_nuclear') {
      this.applyModernNuclearScenario();
    } else if (
      this._scenario === 'island_armada' ||
      this._scenario === 'atomic_cold_war' ||
      this._scenario === 'golden_builders' ||
      this._scenario === 'shattered_tribes'
    ) {
      this.applyCuratedScenario(this._scenario);
    } else if ((this.worldConfig?.startingEpoch ?? 1) > 1) {
      this.applyEpochBookmarkScenario(this.worldConfig.startingEpoch);
    } else if (this.governanceSystem && this.settlementSystem) {
      for (const s of this.settlementSystem.settlements.values()) {
        if (s && !s.ruined) {
          this.governanceSystem.adoptDefaultForEpoch(s.id, 1, 0);
        }
      }
    }
    
    // Create resources: cluster abundant wood, water, ore, and food near communities
    for (const center of centers) {
      // 8 wood, 7 ore, 6 food right around each community
      for (const type of ["wood", "ore", "food"]) {
        const count = type === "wood" ? 8 : (type === "ore" ? 7 : 6);
        for (let k = 0; k < count; k++) {
          const rx = center.x + (this._rng().next() - 0.5) * 18;
          const ry = center.y + (this._rng().next() - 0.5) * 18;
          const tx = Math.floor(rx);
          const ty = Math.floor(ry);
          if (tx >= 2 && tx < this.world.width - 2 && ty >= 2 && ty < this.world.height - 2 && this.world.isWalkable(tx, ty)) {
            const amount = type === "ore" ? 70 : (type === "wood" ? 60 : 50);
            const res = new Resource(rx, ry, type, amount, this.idGen);
            this.resources.push(res);
            this.world.addToSpatialIndex(tx, ty, res);
          }
        }
      }
      // 5 freshwater springs near each community
      for (let k = 0; k < 5; k++) {
        const rx = center.x + (this._rng().next() - 0.5) * 14;
        const ry = center.y + (this._rng().next() - 0.5) * 14;
        const tx = Math.floor(rx);
        const ty = Math.floor(ry);
        if (tx >= 2 && tx < this.world.width - 2 && ty >= 2 && ty < this.world.height - 2 && this.world.isWalkable(tx, ty)) {
          const res = new Resource(rx, ry, "water", 100, this.idGen);
          this.resources.push(res);
          this.world.addToSpatialIndex(tx, ty, res);
        }
      }
    }
    
    // Distribute biome-specific resources scaled to map area and resourceRichness
    const richness = this.worldConfig?.resourceRichness || 'balanced';
    const richMult = richness === 'sparse' ? 0.6 : (richness === 'abundant' ? 1.55 : 1.0);
    const areaScale = ((this.world.width * this.world.height) / (128 * 128)) * richMult;
    // 1. Wood (Forests & Jungles)
    const woodTarget = Math.max(45, Math.round(220 * areaScale));
    let woodSpawned = 0;
    attempts = 0;
    while (woodSpawned < woodTarget && attempts < Math.round(2500 * Math.max(1, areaScale))) {
      attempts++;
      const x = Math.floor(this._rng().next() * (this.world.width - 4)) + 2;
      const y = Math.floor(this._rng().next() * (this.world.height - 4)) + 2;
      const terrain = this.world.getTerrain(x, y);
      if (terrain && (terrain.biome === "forest" || terrain.biome === "jungle" || terrain.type === "grass") && this.world.isWalkable(x, y)) {
        const entities = this.world.getEntitiesAt(x, y);
        if (!entities.some(e => e.type === "resource")) {
          const res = new Resource(x, y, "wood", 60, this.idGen);
          this.resources.push(res);
          this.world.addToSpatialIndex(x, y, res);
          woodSpawned++;
        }
      }
    }

    // 2. Food (Grasslands, Savannas, Plains & Riverbanks)
    const foodTarget = Math.max(35, Math.round(180 * areaScale));
    let foodSpawned = 0;
    attempts = 0;
    while (foodSpawned < foodTarget && attempts < Math.round(2000 * Math.max(1, areaScale))) {
      attempts++;
      const x = Math.floor(this._rng().next() * (this.world.width - 4)) + 2;
      const y = Math.floor(this._rng().next() * (this.world.height - 4)) + 2;
      const terrain = this.world.getTerrain(x, y);
      if (terrain && (terrain.biome === "grassland" || terrain.biome === "savanna" || terrain.biome === "beach") && this.world.isWalkable(x, y)) {
        const entities = this.world.getEntitiesAt(x, y);
        if (!entities.some(e => e.type === "resource")) {
          const res = new Resource(x, y, "food", 50, this.idGen);
          this.resources.push(res);
          this.world.addToSpatialIndex(x, y, res);
          foodSpawned++;
        }
      }
    }

    // 3. Ore (Mountains, Highlands & Caverns)
    const oreTarget = Math.max(30, Math.round(160 * areaScale));
    let oreSpawned = 0;
    attempts = 0;
    while (oreSpawned < oreTarget && attempts < Math.round(2000 * Math.max(1, areaScale))) {
      attempts++;
      const x = Math.floor(this._rng().next() * (this.world.width - 4)) + 2;
      const y = Math.floor(this._rng().next() * (this.world.height - 4)) + 2;
      const terrain = this.world.getTerrain(x, y);
      if (terrain && (terrain.biome === "mountain" || terrain.biome === "highland" || terrain.biome === "tundra" || terrain.type === "mountain") && this.world.isWalkable(x, y)) {
        const entities = this.world.getEntitiesAt(x, y);
        if (!entities.some(e => e.type === "resource")) {
          const res = new Resource(x, y, "ore", 70, this.idGen);
          this.resources.push(res);
          this.world.addToSpatialIndex(x, y, res);
          oreSpawned++;
        }
      }
    }

    // 4. Freshwater sources across world
    const waterTarget = Math.max(18, Math.round(60 * areaScale));
    for (let i = 0; i < waterTarget; i++) {
      const x = Math.floor(this._rng().next() * (this.world.width - 4)) + 2;
      const y = Math.floor(this._rng().next() * (this.world.height - 4)) + 2;
      if (this.world.isWalkable(x, y)) {
        const entities = this.world.getEntitiesAt(x, y);
        if (!entities.some(e => e.type === "resource")) {
          const resource = new Resource(x, y, "water", 100, this.idGen);
          this.resources.push(resource);
          this.world.addToSpatialIndex(x, y, resource);
        }
      }
    }

    // 5. Era-locked Massive Mountain Deposits (Iron Mountain unlocked at Era 2+, Uranium Mountain at Era 8+)
    const spawnMountainTier = (kind, targetCount) => {
      let placed = 0;
      let tries = 0;
      while (placed < targetCount && tries < 1400) {
        tries++;
        const x = Math.floor(this._rng().next() * (this.world.width - 6)) + 3;
        const y = Math.floor(this._rng().next() * (this.world.height - 6)) + 3;
        const terrain = this.world.getTerrain(x, y);
        const isHighland = terrain && (
          terrain.biome === "mountain" ||
          terrain.biome === "highland" ||
          terrain.biome === "tundra" ||
          terrain.type === "mountain"
        );
        if (isHighland && this.world.isWalkable(x, y)) {
          const entities = this.world.getEntitiesAt(x, y);
          if (!entities.some(e => e.type === "resource" || e.type === "building")) {
            this.createMountainDeposit(x, y, kind, { emitEvent: false });
            placed++;
          }
        }
      }
    };
    spawnMountainTier("iron_mountain", Math.max(5, Math.round(5 * areaScale)));
    spawnMountainTier("uranium_mountain", Math.max(3, Math.round(3 * areaScale)));

    this.recordMetricsSnapshot();
  }

  setViewportBounds(bounds) {
    this.viewportBounds = bounds;
  }

  isNearAnySettlement(x, y, radius = 18) {
    if (!this.settlementSystem?.settlements) return false;
    const rSq = radius * radius;
    for (const set of this.settlementSystem.settlements.values()) {
      if (!set.center) continue;
      const dx = set.center.x - x;
      const dy = set.center.y - y;
      if (dx * dx + dy * dy <= rSq) return true;
    }
    return false;
  }

  getMortalitySummary() {
    let livingSum = 0;
    let children = 0, adults = 0, elders = 0;
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      livingSum += a.age;
      if (a.lifeStage === 'child') children++;
      else if (a.lifeStage === 'elder') elders++;
      else adults++;
    }
    const avgLivingAge = this.agents.length > 0 ? (livingSum / this.agents.length) : 0;
    return {
      totalDeaths: this.mortalityStats.totalDeaths,
      averageAgeAtDeath: this.mortalityStats.averageAgeAtDeath,
      minAgeAtDeath: this.mortalityStats.minAgeAtDeath,
      maxAgeAtDeath: this.mortalityStats.maxAgeAtDeath,
      causes: { ...this.mortalityStats.causes },
      livingPopulation: this.agents.length,
      averageLivingAge: avgLivingAge,
      demographics: { children, adults, elders }
    };
  }

  getAgentLodTier(agent) {
    // When population is small and no viewport is configured (e.g. headless test runs with <150 agents),
    // default to Tier 0 to preserve 100% test determinism.
    if (this.agents.length <= 150 && !this.viewportBounds) {
      return 0;
    }
    if (this.selectedEntityId != null && agent.id === this.selectedEntityId) {
      return 0;
    }
    // Check viewport bounds from camera
    if (this.viewportBounds) {
      const vb = this.viewportBounds;
      const pad0 = 4;
      const inPad0 = agent.x >= vb.minX - pad0 && agent.x <= vb.maxX + pad0 && agent.y >= vb.minY - pad0 && agent.y <= vb.maxY + pad0;
      if (inPad0) {
        // When zoomed far out (zoom < 7.5), viewport spans most of the world.
        // Keep central camera neighborhood, monarchs, and active combatants in Tier 0;
        // throttle surrounding peaceful citizens deterministically to Tier 1 / Tier 2.
        const zoom = vb.zoom;
        if (zoom != null && zoom < 7.5 && !agent.isMonarch && !agent.militaryDuty && !agent.fleeFrom && agent.state !== 'fighting') {
          const cx = (vb.minX + vb.maxX) * 0.5;
          const cy = (vb.minY + vb.maxY) * 0.5;
          const dx = agent.x - cx;
          const dy = agent.y - cy;
          const absDx = dx < 0 ? -dx : dx;
          const absDy = dy < 0 ? -dy : dy;
          const halfW = zoom < 5.5 ? 15 : 20;
          const halfH = zoom < 5.5 ? 11 : 15;
          if (absDx <= halfW && absDy <= halfH) {
            return 0;
          }
          const t2HalfW = zoom < 5.5 ? 24 : (this.agents.length > 2500 ? 28 : 38);
          const t2HalfH = zoom < 5.5 ? 18 : (this.agents.length > 2500 ? 21 : 28);
          if (absDx > t2HalfW || absDy > t2HalfH) {
            return 2;
          }
          return 1;
        }
        return 0; // Focus tier (on-camera)
      }
      const pad1 = 12;
      if (agent.x >= vb.minX - pad1 && agent.x <= vb.maxX + pad1 && agent.y >= vb.minY - pad1 && agent.y <= vb.maxY + pad1) {
        return 1; // Transition periphery buffer around viewport
      }
      // Off-camera agents in active combat or fleeing run in Tier 1 rather than forcing full Tier 0 on-camera focus
      if (agent.fleeFrom || (agent.militaryDuty && agent.warbandId != null)) {
        return 1;
      }
      return 2; // All off-camera and distant settlements run simplified macro simulation
    }
    // Headless with high population (> 150 agents):
    const tickNow = this.clock?.tick ?? 0;
    if (this._headlessFocalTick !== tickNow) {
      this._headlessFocalTick = tickNow;
      const firstSettlement = this.settlementSystem?.settlements?.values()?.next()?.value;
      const center = firstSettlement?.center;
      this._headlessFocalX = center ? center.x : this.world.width * 0.5;
      this._headlessFocalY = center ? center.y : this.world.height * 0.5;
    }
    const dx = agent.x - this._headlessFocalX, dy = agent.y - this._headlessFocalY;
    const distSq = dx * dx + dy * dy;
    if (distSq <= 400) return 0;   // radius 20
    if (distSq <= 1600) return 1;  // radius 40
    return 2;                      // outer world / hinterland macro tier
  }

  _invalidateBuildingCache() {
    this._bldgDirtySeq = (this._bldgDirtySeq + 1) | 0;
  }

  // Main simulation tick (doc 03: high-level tick order)
  tick() {
    const tStart = (typeof performance !== "undefined" && typeof performance.now === "function") ? performance.now() : 0;
    this._inSimTick = true;
    try {
      this.clock.advance();
      
      // Update environment
      this.updateEnvironment();
      
      // Update agents
      this.updateAgents();
      
      // Update resources
      this.updateResources();
      
      // Update buildings
      this.updateBuildings();
      
      // Phase 2: Update emergent systems
      this.updateRelationships();
      this.updateSettlements();
      this.updateDynasties();
      this.updatePioneers(); // god-spawned wanderers found new villages
      this.updateCulture(); // Societies & Culture
      this.updateGovernance(); // State governments & social laws
      this.updatePolitics(); // Kings, court lords, vassals, elections, coups & ambitions
      this.updateCrises(); // Historical era crises & mitigation
      this.updateEconomy();
      this.updateCrafting();
      this.updateTrade(); // NEW: Trade caravans
      this.updateAging(); // NEW: Age/lifecycle
      
      // Phase 3: Update advanced systems
      this.updateEvents();
      this.updateFactions();
      this.updateDiplomacy(); // NEW: Inter-settlement diplomacy, treaties, alliances & war declarations
      this.updateEspionage(); // Covert spy operations & guild factions
      this.updateWarfare(); // NEW: Warbands, tactical formations, sieges & battlefield clashes
      this.updateFormations(); // Military formations
      
      // Phase 4-6: Update new systems
      this.updateCombat();
      this.updateConstruction();
      this.updateReligion();
      this.updateInfrastructure(); // NEW: Roads/bridges
      this.updateFortifications(); // Perimeter walls, gates, watchtowers & breaches
      this.updateNaval(); // Coastal docks, fishing boats, river barges, amphibious raids

      // Sync spatial index for agents moved by post-decision systems (warfare,
      // formations, aging, naval) so wildlife scans and save/load stay parity-exact.
      this.world.updateMovedAgents(this.agents);

      // Ecology: wildlife roam/breed/hunt after agents move so prey flee logic
      // sees fresh positions. (Chronicle is event-driven — no per-tick update.)
      this.animalSystem.update(this.clock.tick);

      // Periodically reconcile/rebuild spatial index to correct drift from moving agents
      // and prune stale entries for dead/removed entities. For large populations (>500),
      // stagger reconciliation into 8 slices on tick%20===11 and full rebuild on tick%400===213
      // to keep %100 ticks smooth without hitches.
      if (this.agents.length > 500) {
        if (this.clock.tick % 20 === 11 && typeof this.world.reconcileSpatialEntitiesSlice === 'function') {
          const sliceIdx = Math.floor(this.clock.tick / 20) % 8;
          this.world.reconcileSpatialEntitiesSlice(this.agents, sliceIdx, 8);
        }
        if (this.clock.tick % 400 === 213) {
          this.world.rebuildSpatialIndex(this.agents, this.resources, this.buildings,
            this.animalSystem?.animals || []);
        }
      } else if (this.clock.tick % 100 === 0) {
        this.world.rebuildSpatialIndex(this.agents, this.resources, this.buildings,
          this.animalSystem?.animals || []);
      }

      if (this.clock.tick === 1 || this.clock.tick % 20 === 0) {
        this.recordMetricsSnapshot();
      }

      if (tStart > 0) {
        const elapsed = performance.now() - tStart;
        this.lodStats.lastTickMs = elapsed;
        this.lodStats.avgTickMs = this.lodStats.avgTickMs > 0 ? (this.lodStats.avgTickMs * 0.9 + elapsed * 0.1) : elapsed;
      }
    } finally {
      this._inSimTick = false;
    }
  }
  
  updateTrade() {
    // Update trade caravans and routes
    this.tradeSystem.update();
  }
  
  updateCulture() {
    // Update cultural traditions and diffusion
    if (this.cultureSystem) {
      this.cultureSystem.update(this.clock.tick);
    }
    // Update historical epochs & monuments
    if (this.civilizationAgeSystem) {
      this.civilizationAgeSystem.update(this.clock.tick);
    }
  }

  updateGovernance() {
    if (this.governanceSystem) {
      this.governanceSystem.update(this.clock.tick);
    }
  }

  updatePolitics() {
    if (this.politicsSystem) {
      this.politicsSystem.update(this.clock.tick);
    }
  }

  updateCrises() {
    if (this.crisisSystem) {
      this.crisisSystem.update(this.clock.tick);
    }
  }
  
  updateAging() {
    // Update agent aging and lifecycle events
    this.ageSystem.update();
  }
  
  updateFormations() {
    // Update military formations and territories
    this.formationSystem.update();
  }

  updateDiplomacy() {
    if (this.diplomacySystem) {
      this.diplomacySystem.update(this.clock.tick);
    }
  }

  updateEspionage() {
    if (this.espionageSystem) {
      this.espionageSystem.update(this.clock.tick);
    }
  }

  updateWarfare() {
    if (this.warfareSystem) {
      this.warfareSystem.update();
    }
  }

  updateDynasties() {
    if (this.dynastySystem) {
      this.dynastySystem.update(this.clock.tick);
    }
  }
  
  updateInfrastructure() {
    // Update roads, irrigation, bridges
    this.infrastructureSystem.update();
  }

  updateFortifications() {
    if (this.fortificationSystem) {
      this.fortificationSystem.update(this.clock.tick);
    }
  }

  updateNaval() {
    if (this.navalSystem) {
      this.navalSystem.update(this.clock.tick);
    }
  }
  
  updateCombat() {
    // Update combat AI and battles
    this.combatSystem.update();
  }
  
  updateConstruction() {
    // Update building construction progress
    this.constructionSystem.update();
  }
  
  updateReligion() {
    // Update faith, priests, and rituals
    this.religionSystem.update();
  }

  updateEnvironment() {
    return runUpdateEnvironment(this);
  }
  
  updateRelationships() {
    // Purge relationship/map entries for agents that no longer exist. Dead
    // agents are spliced out of this.agents (by ageSystem deaths or god-power
    // removal), but their relationship rows and settlement assignments linger.
    // On save/load the surviving agents compact into different array slots, so
    // stale entries make a resumed world process memory in different order and
    // diverge from an uninterrupted run. Pruning keeps both runs identical.
    if (this.clock.tick % 10 === 0) {
      // Perf: one pass builds the alive-id set (previously `map` allocated an
      // intermediate array of every id before feeding the Set).
      const alive = new Set();
      for (const a of this.agents) alive.add(a.id);
      this.relationshipSystem.pruneAgents(alive);
      this.settlementSystem.pruneAgents(alive);
    }

    // Decay relationships over time (deterministic 5-tick stride for performance)
    if (this.clock.tick % 5 === 0) {
      this.relationshipSystem.decayRelationships(5);
    }
  }
  
  updateSettlements() {
    return runUpdateSettlements(this);
  }

  _jobSettlementId(agent) {
    return jobSettlementId(agent);
  }

  updateEconomy() {
    return runUpdateEconomy(this);
  }

  _soldierEnlistOffer(agent, homeSid) {
    return soldierEnlistOffer(this, agent, homeSid);
  }

  _updateCareerChanges() {
    return updateCareerChanges(this);
  }

  updateCrafting() {
    // Update all workshops and crafting progress
    this.craftingSystem.update();
    
    // Auto-assign craftsmen to workshops every 30 ticks
    if (this.clock.tick % 30 === 0) {
      this.craftingSystem.workshops.forEach((workshop, workshopId) => {
        // Find unemployed agents with crafting skills in or near this settlement
        let settlement = workshop.settlementId != null
          ? this.settlementSystem.settlements.get(workshop.settlementId)
          : null;
        if (!settlement && workshop.assignedWorkers.length > 0) {
          settlement = this.settlementSystem.getAgentSettlement(workshop.assignedWorkers[0]);
        }
        if (!settlement) {
          for (const s of this.settlementSystem.settlements.values()) {
            const dx = s.center.x - workshop.x;
            const dy = s.center.y - workshop.y;
            if (dx * dx + dy * dy < 625) {
              settlement = s;
              break;
            }
          }
        }
        if (settlement) {
          for (const agentId of settlement.agentIds) {
            const agent = this._agentById(agentId);
            if (agent && agent.alive && !agent.workplace) {
              const jobInfo = this.economySystem.getAgentJob(agentId);
              if (jobInfo && jobInfo.job === 'craftsman') {
                this.craftingSystem.assignWorker(workshopId, agentId);
              }
            }
          }
        }
      });
    }
  }
  
  updateEvents() {
    runUpdateEvents(this);
    updateCityEvents(this);
  }

  updateFactions() {
    return runUpdateFactions(this);
  }

  updateAgents() {
    const births = this._birthsBuffer || (this._birthsBuffer = []);
    births.length = 0;
    // Agents whose position changed this tick; index repositioned
    // in one batched flush after the decision loop (see below).
    const moved = this._movedBuffer || (this._movedBuffer = []);
    moved.length = 0;

    // Rebuild the incomplete-construction shortlist once per tick.
    if (this._incompleteBuildingsTick !== this.clock.tick) {
      this._incompleteBuildingsTick = this.clock.tick;
      const list = this._incompleteBuildingsBuffer || (this._incompleteBuildingsBuffer = []);
      list.length = 0;
      const realList = this._incompleteRealBuildingsBuffer || (this._incompleteRealBuildingsBuffer = []);
      realList.length = 0;
      for (const b of this.buildings) {
        if (!b.complete && (b.constructionProgress || 0) < 100) {
          list.push(b);
          realList.push(b);
        }
      }
      if (this.constructionSystem && this.constructionSystem.pendingBuildings) {
        for (const b of this.constructionSystem.pendingBuildings) {
          if (!b.isComplete && (b.constructionProgress || 0) < 100) list.push(b);
        }
      }
      this.incompleteBuildings = list;
      this._incompleteRealBuildings = realList;
    }
    
    const currentTick = this.clock.tick;
    const totalAgents = this.agents.length;
    const zoomNow = this.viewportBounds?.zoom ?? 12;
    const enforceT0Budget = totalAgents > 550;
    const isColossalPop = totalAgents > 2500;
    const t0Cap = isColossalPop ? (zoomNow < 9 ? 90 : 135) : (zoomNow < 9 ? 110 : 180);
    const t1Stride = isColossalPop ? 5 : 3;
    let t0Count = 0, t1Count = 0, t2Count = 0;
    const activeAgentsThisTick = this._activeAgentsBuffer || (this._activeAgentsBuffer = []);
    activeAgentsThisTick.length = 0;

    // Pass 1: LOD classification and time-slice scheduling
    for (let i = 0; i < totalAgents; i++) {
      const agent = this.agents[i];
      if (!agent.alive) continue;

      let tier = this.getAgentLodTier(agent);
      if (tier === 0 && enforceT0Budget && t0Count >= t0Cap &&
          agent.id !== this.selectedEntityId && !agent.isMonarch &&
          !agent.fleeFrom && agent.state !== 'fighting' &&
          !(agent.militaryDuty && agent.warbandId != null)) {
        // Deterministically time-slice overflow dense viewport crowds into Tier 1/2
        tier = (isColossalPop ? (agent.id & 3) !== 0 : (totalAgents > 1800 && (agent.id & 1) === 1)) ? 2 : 1;
      }
      agent._lodTier = tier;

      const phase = Math.imul(agent.id, 2654435761) >>> 0;
      if (tier === 0) {
        t0Count++;
        agent.updateNeeds(1);
        activeAgentsThisTick.push(agent);
      } else if (tier === 1) {
        t1Count++;
        // Interleaved 1 in t1Stride ticks deterministically (hash-spread phase prevents batch aliasing)
        if ((phase + currentTick) % t1Stride === 0) {
          agent.updateNeeds(t1Stride);
          activeAgentsThisTick.push(agent);
        }
      } else {
        t2Count++;
        // Interleaved 1 in 12 ticks deterministically with simplified macro simulation
        if ((phase + currentTick) % 12 === 0) {
          agent.executeMacroTick(this, 12, moved, births);
        }
      }
    }

    this.lodStats.tier0 = t0Count;
    this.lodStats.tier1 = t1Count;
    this.lodStats.tier2 = t2Count;
    this.lodStats.total = this.agents.length;
    this.lodStats.tickedThisFrame = activeAgentsThisTick.length;

    // Pre-filter active non-empty ground items once per tick so Pass 2 skips
    // repeating destroyed/total() checks across hundreds of T0/T1 agents.
    const activeGroundItems = this._activeGroundItemsBuffer || (this._activeGroundItemsBuffer = []);
    activeGroundItems.length = 0;
    if (this.groundItems.length > 0) {
      for (let i = 0; i < this.groundItems.length; i++) {
        const it = this.groundItems[i];
        if (!it.destroyed && it.total() > 0) activeGroundItems.push(it);
      }
    }

    // Pass 2: prepare perception state for all active detailed agents
    const hasGroundItems = activeGroundItems.length > 0;
    for (let i = 0; i < activeAgentsThisTick.length; i++) {
      const agent = activeAgentsThisTick[i];
      if (!agent.alive) continue;

      const perception = agent._ensurePerception();
      agent.invalidatePerception();

      // Ground loot direct scan
      if (hasGroundItems) {
        const ax = agent.x, ay = agent.y;
        const nearbyItems = perception.nearbyItems;
        for (let j = 0; j < activeGroundItems.length; j++) {
          const it = activeGroundItems[j];
          const dx = it.x - ax, dy = it.y - ay;
          if (dx * dx + dy * dy <= 484 && nearbyItems.length < 4) {
            nearbyItems.push(it);
          }
        }
      }
    }

    // Pass 3: decide and act for active detailed agents
    for (let i = 0; i < activeAgentsThisTick.length; i++) {
      const agent = activeAgentsThisTick[i];
      if (!agent.alive) continue;
      const perception = agent._perception;

      // Generate goals
      agent.generateGoals(this, perception);
      
      // Generate and choose actions. Gossip influence: target's second-hand opinion
      const actions = agent.generateActions(perception, this.world, this);
      let targetGossip = null;
      for (const a of actions) {
        if (!Agent.SOCIAL_ACTION_TYPES.has(a.type)) continue;
        const t = a.target;
        if (t && typeof t === "object" && t.type === "agent" && t.gossipViews?.has(agent.id)) {
          if (!targetGossip) {
            targetGossip = this._targetGossipMap || (this._targetGossipMap = new Map());
            targetGossip.clear();
          }
          targetGossip.set(t.id, t.gossipViews.get(agent.id));
        }
      }
      const chosenAction = agent.chooseAction(actions, { targetGossip });
      
      // Execute action with crafting system and simulation references
      const px = agent.x, py = agent.y;
      const result = agent.executeAction(chosenAction, this.world, this.eventBus, this.craftingSystem, this);
      if (agent.x !== px || agent.y !== py) moved.push(agent);
      
      // Handle birth result
      if (result && result.type === "birth") {
        births.push({ x: result.x, y: result.y, parentId1: result.parentId1, parentId2: result.parentId2 });
      }
    }
    
    // Batched spatial-index repositioning for everything that moved this
    // tick (one Map remove/add pair per tile-crossing agent, replacing the
    // inline pair inside moveToward). Between rebuilds the index is
    // approximate by design; rebuildSpatialIndex() stays the authority.
    this.world.updateMovedAgents(moved);

    // Belt-and-suspenders: the scan cache is already invalidated by every
    // spatial-index mutation, but clearing it at the tick boundary also
    // bounds memory and guarantees no entry can ever be read after a later
    // mutation path that bypasses addToSpatialIndex/removeFromSpatialIndex.
    this.world.invalidateScanCache();

    // Create newborn agents within world carrying-capacity cap
    const cap = this.maxAgents ?? 420;
    for (const birth of births) {
      if (this.agents.length >= cap) break;
      if (this.world.isWalkable(Math.floor(birth.x), Math.floor(birth.y))) {
        const baby = new Agent(birth.x, birth.y, this.idGen, 0, this.world.rng); // Newborn baby with age 0 (seeded RNG)
        baby.lifeStage = 'child';
        baby.parents = [birth.parentId1, birth.parentId2];
        
        // Inherit some traits, surname & family generation from parents
        const parent1 = this._agentById(birth.parentId1);
        const parent2 = this._agentById(birth.parentId2);
        if (parent1 && parent2) {
          baby.personality.industrious = (parent1.personality.industrious + parent2.personality.industrious) / 2;
          baby.personality.social = (parent1.personality.social + parent2.personality.social) / 2;
          baby.personality.brave = (parent1.personality.brave + parent2.personality.brave) / 2;
          baby.skills.gather = (parent1.skills.gather + parent2.skills.gather) / 2;
          baby.settlementId = parent1.settlementId || parent2.settlementId;
        }
        if (parent1 || parent2) {
          baby.surname = parent1?.surname || parent2?.surname || assignDeterministicSurname(baby, this.seed ?? 0);
          baby.generation = Math.max(parent1?.generation || 1, parent2?.generation || 1) + 1;
        } else {
          assignDeterministicSurname(baby, this.seed ?? 0);
        }
        this.addAgent(baby);
        this.world.addToSpatialIndex(Math.floor(birth.x), Math.floor(birth.y), baby);
        this.eventBus.emit("AGENT_CREATED", { agentId: baby.id, name: baby.name, x: baby.x, y: baby.y, settlementId: baby.settlementId ?? null, reason: "birth" });
        // Synchronously link parent-child & family union records (zero RNG)
        this.relationshipSystem.initializeAgent(baby.id);
        if (parent1) this.relationshipSystem.addParentChild(parent1.id, baby.id);
        if (parent2) this.relationshipSystem.addParentChild(parent2.id, baby.id);
        if (parent1 && parent2 && parent1 !== parent2) {
          const relSys = this.relationshipSystem;
          const coupleKey = relSys.getCoupleKey(parent1.id, parent2.id);
          if (!relSys.marriages.has(coupleKey)) {
            relSys.marriages.set(coupleKey, {
              partners: [parent1.id, parent2.id],
              marriedAt: currentTick,
              children: [],
              status: 'married',
            });
            const f1 = relSys.familyTrees.get(parent1.id);
            const f2 = relSys.familyTrees.get(parent2.id);
            if (f1 && f1.spouse == null) f1.spouse = parent2.id;
            if (f2 && f2.spouse == null) f2.spouse = parent1.id;
            if (typeof parent1.addLifeEvent === 'function') {
              parent1.addLifeEvent('MARRIAGE', `United in family bond with ${formatAgentFullName(parent2)}`, currentTick, '💍', true);
            }
            if (typeof parent2.addLifeEvent === 'function') {
              parent2.addLifeEvent('MARRIAGE', `United in family bond with ${formatAgentFullName(parent1)}`, currentTick, '💍', true);
            }
          }
          relSys.addChildToMarriage(parent1.id, parent2.id, baby.id);
        }
        if (this.dynastySystem) {
          this.dynastySystem.onAgentBorn(baby, parent1, parent2);
        }
        if (typeof baby.addLifeEvent === 'function') {
          const pText = parent1 ? ` to ${formatAgentFullName(parent1)}${parent2 && parent2 !== parent1 ? ` & ${formatAgentFullName(parent2)}` : ''}` : '';
          baby.addLifeEvent('BIRTH', `Born into House ${baby.surname}${pText}`, currentTick, '👶', true);
        }
        if (parent1 && typeof parent1.addLifeEvent === 'function') {
          parent1.addLifeEvent('CHILD', `Welcomed newborn ${formatAgentFullName(baby)}`, currentTick, '👶', true);
        }
        if (parent2 && parent2 !== parent1 && typeof parent2.addLifeEvent === 'function') {
          parent2.addLifeEvent('CHILD', `Welcomed newborn ${formatAgentFullName(baby)}`, currentTick, '👶', true);
        }
      }
    }
    
    // Remove dead agents, transfer inheritance to settlement, and emit death
    // events. Perf: single pass collects the dead (previously a `filter` scan
    // allocated a new array every tick *and* re-scanned the roster); the
    // survivors then compact in place (no new array), keeping element order
    // identical to the old filter() result so processing order — and thus the
    // shared RNG stream — is unchanged.
    let anyDead = false;
    for (let i = 0; i < this.agents.length; i++) {
      if (!this.agents[i].alive) { anyDead = true; break; }
    }
    if (anyDead) {
      const deadAgents = [];
      for (const agent of this.agents) {
        if (!agent.alive) deadAgents.push(agent);
      }
      for (const dead of deadAgents) {
        if (dead._departedRaider) {
          this.economySystem?.agentJobs?.delete(dead.id);
          this.world.removeFromSpatialIndex(Math.floor(dead.x), Math.floor(dead.y), dead);
          this.world.entityRegistry?.delete(dead.id);
          if (dead._sx !== undefined) {
            this.world.removeFromSpatialIndex(dead._sx, dead._sy, dead);
          }
          continue;
        }
        const deathCause = dead.deathCause || "natural";
        if (!dead._heirloomBequeathed && this.ageSystem?._bequeathHeirloomOnDeath) {
          this.ageSystem._bequeathHeirloomOnDeath(dead);
        }
        if (typeof dead.addLifeEvent === 'function' && (!dead.lifeHistory || !dead.lifeHistory.some(e => e.kind === 'DEATH'))) {
          dead.addLifeEvent('DEATH', `Died of ${deathCause} at age ${Math.floor(dead.age || 0)}`, currentTick, '🕯️', true);
        }
        this._recordDeadDossier(dead, deathCause);
        // Bookkeeping: drop the economy job record so agentJobs never
        // accumulates ghost rows of the dead. Without this, stale ids get
        // re-issued to newborns and inherit a stranger's profession.
        this.economySystem?.agentJobs?.delete(dead.id);
        this.eventBus.emit("AGENT_DIED", {
          agentId: dead.id,
          name: dead.name,
          settlementId: dead.settlementId ?? null,
          x: dead.x,
          y: dead.y,
          age: Math.floor(dead.age),
          cause: deathCause
        });
        this.world.removeFromSpatialIndex(Math.floor(dead.x), Math.floor(dead.y), dead);
        this.world.entityRegistry?.delete(dead.id);
        // If the agent was registered at a drifted cell (updateMovedAgents
        // tracks that in _sx/_sy), prune that entry too. removeFromSpatialIndex
        // clears the tracking stamps itself.
        if (dead._sx !== undefined) {
          this.world.removeFromSpatialIndex(dead._sx, dead._sy, dead);
        }

        // Stockpile inheritance to community: half of each good goes to the
        // settlement; the other half drops as scavengable loot on the ground
        // (Phase 1 — Deep Economy).
        if (dead.settlementId && this.settlementSystem) {
          const set = this.settlementSystem.settlements.get(dead.settlementId);
          if (set && set.stockpile) {
            const inv = dead.inventory;
            set.stockpile.wood = (set.stockpile.wood || 0) + Math.floor((inv.wood_log || 0) / 2);
            set.stockpile.ore = (set.stockpile.ore || 0) + Math.floor((inv.ore_iron || 0) / 2);
            set.stockpile.food = (set.stockpile.food || 0) + Math.floor(((inv.wheat || 0) + (inv.bread || 0)) / 2);
          }
        }
        this.dropInventoryOnGround(dead);
      }
      this.compactAgents(a => a.alive);
    }
  }

  // Drop the remainder of a dead entity's inventory as a ground loot pile.
  // Deterministic: no RNG draws; odd units round down (floor halves unless forceWarSpoils).
  dropInventoryOnGround(entity, options = {}) {
    if (!entity || !entity.inventory) return null;
    const forceWarSpoils = Boolean(options && options.forceWarSpoils);
    const contents = {};
    let hasLoot = false;
    for (const key of Object.keys(entity.inventory)) {
      if (key === "capacity") continue;
      const val = entity.inventory[key] || 0;
      if (val <= 0) continue;
      const isGear = key.startsWith("weapon_") || key.startsWith("armor_") || key.startsWith("tool_");
      const dropCount = (isGear || forceWarSpoils) ? Math.max(1, Math.floor(val / 2)) : Math.floor(val / 2);
      if (dropCount > 0) {
        contents[key] = dropCount;
        hasLoot = true;
      }
    }
    if (!hasLoot && forceWarSpoils && entity.militaryDuty) {
      contents.bread = 1;
      if (entity.hasWeapon || entity.hasShield) contents.ore_iron = 1;
      hasLoot = true;
    }
    if (!hasLoot) return null;
    const item = new GroundItem(entity.x, entity.y, contents, 600, this.idGen.next());
    this.groundItems.push(item);
    this.eventBus.emit("GROUND_ITEM_DROPPED", {
      itemId: item.id,
      x: item.x,
      y: item.y,
      fromId: entity.id,
      total: item.total()
    });
    return item;
  }

  updateResources() {
    return runUpdateResources(this);
  }

  maintainWorldResources() {
    return runMaintainWorldResources(this);
  }

  updateBuildings() {
    return runUpdateBuildings(this);
  }

  removeAgent(agentId, cause = null) {
    // Perf: O(1) slot lookup via the id map instead of a linear findIndex scan.
    let idx = this._agentIdMap.get(agentId);
    if (idx === undefined || !this.agents[idx] || this.agents[idx].id !== agentId) {
      // Drifted/missing entry: heal the map once, then retry.
      this._rebuildAgentIdMap();
      idx = this._agentIdMap.get(agentId);
    }
    if (idx !== undefined && this.agents[idx] && this.agents[idx].id === agentId) {
      const agent = this.agents[idx];
      agent.alive = false;
      const finalCause = cause || agent.deathCause || "removed";
      if (cause && !agent.deathCause) agent.deathCause = cause;
      if (!agent._heirloomBequeathed && this.ageSystem?._bequeathHeirloomOnDeath) {
        this.ageSystem._bequeathHeirloomOnDeath(agent);
      }
      if (typeof agent.addLifeEvent === 'function' && (!agent.lifeHistory || !agent.lifeHistory.some(e => e.kind === 'DEATH'))) {
        agent.addLifeEvent('DEATH', `Died of ${finalCause} at age ${Math.floor(agent.age || 0)}`, this.clock?.tick ?? 0, '🕯️', true);
      }
      this._recordDeadDossier(agent, finalCause);
      if (Array.isArray(this.buildings) && this.buildings.length > 0) {
        let cemetery = null;
        let bestD = Infinity;
        for (const b of this.buildings) {
          if (!b || b.isRuined || !(b.complete || b.isComplete) || b.buildingType !== "cemetery") continue;
          const sameTown = agent.settlementId != null && b.settlementId === agent.settlementId;
          const d = Math.hypot(b.x - agent.x, b.y - agent.y);
          if (!sameTown && d > 28) continue;
          const rankD = sameTown ? d : d + 50;
          if (rankD < bestD) { bestD = rankD; cemetery = b; }
        }
        if (cemetery) {
          if (!Array.isArray(cemetery.interredAgentIds)) cemetery.interredAgentIds = [];
          if (!cemetery.interredAgentIds.includes(agent.id)) {
            cemetery.interredAgentIds.push(agent.id);
            if (cemetery.interredAgentIds.length > 64) cemetery.interredAgentIds.shift();
          }
        }
      }
      this.world.removeFromSpatialIndex(Math.floor(agent.x), Math.floor(agent.y), agent);
      this.world.entityRegistry?.delete(agentId);
      this.agents.splice(idx, 1);
      // Perf: splice shifts every later slot down by one — fix the id -> slot
      // map incrementally instead of leaving stale entries behind.
      this._agentIdMap.delete(agentId);
      // Bookkeeping: drop the economy job record so agentJobs never accumulates
      // ghosts of the dead (Phase 3b Step 2 audit found leaked 'soldier' rows).
      this.economySystem?.agentJobs?.delete(agentId);
      for (let i = idx; i < this.agents.length; i++) {
        this._agentIdMap.set(this.agents[i].id, i);
      }
      this.eventBus.emit("AGENT_DIED", { 
        agentId: agent.id, 
        name: agent.name, 
        settlementId: agent.settlementId ?? null,
        x: agent.x, 
        y: agent.y, 
        age: Math.floor(agent.age),
        cause: agent.deathCause || cause || "removed"
      });
      return true;
    }
    return false;
  }

  // God powers (doc 01: god as influence, not RTS cursor)
  createResource(x, y, resourceType, amount = 10) {
    const resource = new Resource(x, y, resourceType, amount, this.idGen);
    this.resources.push(resource);
    this.world.addToSpatialIndex(Math.floor(x), Math.floor(y), resource);
    this.eventBus.emit("GOD_POWER_USED", { power: "create_resource", x, y, resourceType });
    return resource;
  }

  createMountainDeposit(x, y, kind = "iron_mountain", { emitEvent = true } = {}) {
    const isUranium = kind === "uranium_mountain" || kind === "uranium";
    const res = new Resource(
      x,
      y,
      isUranium ? "uranium" : "ore",
      isUranium ? 280 : 420,
      this.idGen,
      {
        depositTier: isUranium ? "uranium_mountain" : "iron_mountain",
        requiredEraId: isUranium ? 8 : 2,
        exhaustionsRemaining: 0
      }
    );
    this.resources.push(res);
    this.world.addToSpatialIndex(Math.floor(x), Math.floor(y), res);
    if (emitEvent) {
      this.eventBus.emit("GOD_POWER_USED", { power: isUranium ? "create_uranium_mountain" : "create_iron_mountain", x, y });
    }
    return res;
  }

  // Spawns a rich multi-node cluster of resources around a target position
  spawnResourceCluster(cx, cy, resourceType, count = 4, radius = 3.2) {
    const spawned = [];
    for (let i = 0; i < count; i++) {
      const rx = i === 0 ? cx : cx + (this._rng().next() - 0.5) * radius * 2;
      const ry = i === 0 ? cy : cy + (this._rng().next() - 0.5) * radius * 2;
      const tx = Math.floor(rx);
      const ty = Math.floor(ry);
      if (tx >= 1 && tx < this.world.width - 1 && ty >= 1 && ty < this.world.height - 1 && this.world.isWalkable(tx, ty)) {
        const amount = resourceType === "water" ? 100 : (resourceType === "ore" ? 65 : 50);
        const res = new Resource(rx, ry, resourceType, amount, this.idGen);
        this.resources.push(res);
        this.world.addToSpatialIndex(tx, ty, res);
        spawned.push(res);
      }
    }
    this.eventBus.emit("GOD_POWER_USED", { power: "spawn_resource_cluster", x: cx, y: cy, resourceType, count: spawned.length });
    return spawned;
  }

  // Spawns a full nature bounty (wood, water, and ore together) around coordinates
  spawnAbundantBounty(cx, cy) {
    const w = this.spawnResourceCluster(cx - 2, cy - 1, "wood", 3, 2.5);
    const o = this.spawnResourceCluster(cx + 2, cy + 1, "ore", 3, 2.5);
    const s = this.spawnResourceCluster(cx, cy - 2, "water", 2, 2.0);
    const f = this.spawnResourceCluster(cx, cy + 2, "food", 3, 2.0);
    return [...w, ...o, ...s, ...f];
  }

  removeResource(x, y) {
    const entities = this.world.getEntitiesAt(Math.floor(x), Math.floor(y));
    const resource = entities.find(e => e.type === "resource");
    if (resource) {
      this.resources = this.resources.filter(r => r.id !== resource.id);
      this.world.removeFromSpatialIndex(Math.floor(x), Math.floor(y), resource);
      this.world.entityRegistry?.delete(resource.id);
      this.eventBus.emit("GOD_POWER_USED", { power: "remove_resource", x, y });
      return true;
    }
    return false;
  }

  spawnAgent(x, y) {
    const w = this.world?.width || 160;
    const h = this.world?.height || 160;
    const sx = Math.max(1, Math.min(w - 1.1, x));
    const sy = Math.max(1, Math.min(h - 1.1, y));
    const agent = new Agent(sx, sy, this.idGen, null, this.world.rng);
    // God-touched wanderer: while unaffiliated they roam locally and gather
    // supplies instead of trekking to the world center (fixes top-of-map bias).
    agent.pioneer = true;
    agent.spawnX = sx;
    agent.spawnY = sy;
    this.addAgent(agent);
    this.combatSystem?.initCombatEntity?.(agent);
    this.religionSystem?.initReligionEntity?.(agent);
    this.relationshipSystem?.initializeAgent?.(agent.id);
    if (typeof agent.addLifeEvent === 'function') {
      agent.addLifeEvent('ORIGIN', 'Arrived in the world as a pioneer', this.clock?.tick ?? 0, '✨', true);
    }
    this.world.addToSpatialIndex(Math.floor(sx), Math.floor(sy), agent);
    this.eventBus.emit("AGENT_CREATED", { agentId: agent.id, name: agent.name, x: sx, y: sy, reason: "divine" });
    this.eventBus.emit("GOD_POWER_USED", { power: "spawn_agent", x: sx, y: sy });
    return agent;
  }

  /**
   * Player-facing safe citizen spawn: nudges off impassable fortification walls
   * onto a clear neighboring tile and cleanly raises maxAgents when needed.
   */
  spawnCitizenAt(x, y) {
    const w = this.world?.width || 160;
    const h = this.world?.height || 160;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const isClearTile = (cx, cy) => {
      if (cx < 1 || cy < 1 || cx >= w - 1 || cy >= h - 1) return false;
      if (!this.world.isWalkable(cx, cy)) return false;
      if (this.fortificationSystem?.isBlockedForAgent?.(cx, cy, { settlementId: null })) return false;
      return true;
    };

    let spawnX = x;
    let spawnY = y;
    let foundClear = isClearTile(tx, ty);
    if (!foundClear) {
      for (let r = 1; r <= 2 && !foundClear; r++) {
        for (let dy = -r; dy <= r && !foundClear; dy++) {
          for (let dx = -r; dx <= r && !foundClear; dx++) {
            if (isClearTile(tx + dx, ty + dy)) {
              spawnX = tx + dx + 0.5;
              spawnY = ty + dy + 0.5;
              foundClear = true;
            }
          }
        }
      }
    }
    if (!foundClear) return null;

    if (this.agents.length >= (this.maxAgents ?? 420)) {
      this.maxAgents = Math.min(4000, this.agents.length + 25);
    }
    return this.spawnAgent(spawnX, spawnY);
  }

  updatePioneers() {
    return runUpdatePioneers(this);
  }

  getSettlementBuildingBonus(settlementId, buildingType) {
    return computeSettlementBuildingBonus(this, settlementId, buildingType);
  }

  getUpgradeRequirements(building) {
    return computeUpgradeRequirements(this, building);
  }

  _deductUpgradeCost(stockpile, primaryKey, fallbackKey, amount) {
    return deductUpgradeCost(stockpile, primaryKey, fallbackKey, amount);
  }

  upgradeBuilding(buildingId, options = {}) {
    return runUpgradeBuilding(this, buildingId, options);
  }

  commissionSettlementBuilding(settlementId, buildingType, options = {}) {
    return runCommissionSettlementBuilding(this, settlementId, buildingType, options);
  }

  detonateNuclearStrike(options = {}) {
    return runDetonateNuclearStrike(this, options);
  }

  renameSettlement(settlementId, newName) {
    const clean = String(newName ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    if (!clean) return { ok: false, reason: "Name cannot be empty" };
    const s = this.settlementSystem?.settlements?.get(Number(settlementId));
    if (!s) return { ok: false, reason: "Settlement not found" };
    const oldName = s.name;
    if (oldName === clean) return { ok: true, name: clean, settlement: s };
    s.name = clean;

    if (this.dynastySystem?.dynasties) {
      for (const dyn of this.dynastySystem.dynasties.values()) {
        if (dyn && dyn.settlementId === s.id) {
          dyn.settlementName = clean;
        }
      }
    }
    if (this.diplomacySystem) {
      for (const w of [...(this.diplomacySystem.activeWars || []), ...(this.diplomacySystem.warHistory || [])]) {
        if (!w) continue;
        if (w.attackerId === s.id) w.attackerName = clean;
        if (w.defenderId === s.id) w.defenderName = clean;
      }
      if (Array.isArray(this.diplomacySystem.diplomaticHistory)) {
        for (const ev of this.diplomacySystem.diplomaticHistory) {
          if (!ev || !Array.isArray(ev.actors) || !Array.isArray(ev.actorNames)) continue;
          ev.actors.forEach((aid, idx) => {
            if (aid === s.id) ev.actorNames[idx] = clean;
          });
        }
      }
    }
    if (this.warfareSystem?.warbands) {
      for (const wb of this.warfareSystem.warbands.values()) {
        if (!wb) continue;
        if (wb.settlementId === s.id) wb.settlementName = clean;
        if (wb.targetSettlementId === s.id) wb.targetSettlementName = clean;
      }
    }
    for (const fs of (this.fallenSettlements || [])) {
      if (!fs) continue;
      if (fs.id === s.id) fs.name = clean;
      if (fs.absorbedByName === oldName) fs.absorbedByName = clean;
      if (fs.conqueredByName === oldName) fs.conqueredByName = clean;
    }
    for (const fh of (this.fallenHeroes || [])) {
      if (fh && fh.settlementName === oldName) fh.settlementName = clean;
    }
    for (const d of (this._deadDossiers || [])) {
      if (d && (d.settlementId === s.id || d.settlementName === oldName)) {
        d.settlementName = clean;
        d.biography = this.buildAgentBiography(d, { settlementName: clean });
      }
    }
    return { ok: true, name: clean, oldName, settlement: s };
  }

  renameAgent(agentId, newName) {
    const clean = String(newName ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    if (!clean) return { ok: false, reason: "Name cannot be empty" };
    const id = Number(agentId);
    const live = this._agentById(id);
    const dossier = (this._deadDossiers || []).find((d) => d && d.id === id) || null;
    const hero = (this.fallenHeroes || []).find((h) => h && h.id === id) || null;
    if (!live && !dossier && !hero) {
      return { ok: false, reason: "Citizen not found" };
    }

    const applyNameSplit = (target, prevFull) => {
      const oldFirst = target.name;
      const oldSurname = target.surname || null;
      let nextFirst = clean;
      let nextSurname = oldSurname;
      if (oldSurname && clean.toLowerCase().endsWith(` ${oldSurname.toLowerCase()}`)) {
        nextFirst = clean.slice(0, clean.length - oldSurname.length).trim() || clean;
      } else if (clean.includes(" ")) {
        const parts = clean.split(" ");
        nextFirst = parts[0];
        nextSurname = parts.slice(1).join(" ");
      }
      target.name = nextFirst;
      if (nextSurname !== null) target.surname = nextSurname;
      return { oldFirst, prevFull };
    };

    let updatedFirst = clean;
    let updatedFull = clean;
    let oldFirst = null;
    let oldFull = null;

    if (live) {
      oldFull = formatAgentFullName(live);
      oldFirst = live.name;
      applyNameSplit(live, oldFull);
      updatedFirst = live.name;
      updatedFull = formatAgentFullName(live);
      if (live.settlementId != null) {
        const home = this.settlementSystem?.settlements?.get(live.settlementId);
        if (home && home.leadership === oldFirst) {
          home.leadership = updatedFirst;
        }
      }
    }

    if (dossier) {
      oldFull = oldFull || dossier.fullName || dossier.name;
      oldFirst = oldFirst || dossier.name;
      applyNameSplit(dossier, oldFull);
      dossier.fullName = formatAgentFullName(dossier);
      updatedFirst = dossier.name;
      updatedFull = dossier.fullName;
      dossier.biography = this.buildAgentBiography(dossier, { fullName: updatedFull });
    }

    if (hero) {
      oldFull = oldFull || hero.fullName || hero.name;
      oldFirst = oldFirst || hero.name;
      applyNameSplit(hero, oldFull);
      hero.fullName = formatAgentFullName(hero);
      updatedFirst = hero.name;
      updatedFull = hero.fullName;
      hero.biography = this.buildAgentBiography(hero, { alive: false, fullName: updatedFull, deathCause: hero.cause });
    }

    if (this.dynastySystem?.dynasties) {
      for (const dyn of this.dynastySystem.dynasties.values()) {
        if (!dyn) continue;
        if (dyn.monarchId === id) dyn.monarchName = updatedFirst;
        if (dyn.heirId === id) dyn.heirName = updatedFirst;
        if (dyn.consortId === id) dyn.consortName = updatedFirst;
        if (dyn.pretenderId === id) dyn.pretenderName = updatedFirst;
        if (dyn.civilWar && dyn.civilWar.claimantId === id) dyn.civilWar.claimantName = updatedFirst;
        if (Array.isArray(dyn.lineage)) {
          for (const node of dyn.lineage) {
            if (node && node.id === id) node.name = updatedFirst;
          }
        }
      }
    }

    if (Array.isArray(this.buildings)) {
      for (const b of this.buildings) {
        if (!b) continue;
        if (b.builtByAgentId === id) b.builtByName = updatedFull;
        if (b.upgradedByAgentId === id) b.upgradedByName = updatedFull;
        if (Array.isArray(b.contributors)) {
          for (const c of b.contributors) {
            if (c && c.id === id) c.name = updatedFull;
          }
        }
        if (Array.isArray(b.upgradeHistory)) {
          for (const u of b.upgradeHistory) {
            if (u && u.byAgentId === id) u.byName = updatedFull;
          }
        }
      }
    }

    if (Array.isArray(this.spectralSpirits)) {
      for (const sp of this.spectralSpirits) {
        if (sp && sp.agentId === id) sp.name = updatedFull;
      }
    }

    return { ok: true, id, name: updatedFirst, fullName: updatedFull };
  }

  _recordDeadDossier(agent, cause = "natural") {
    return recordDeadDossier(this, agent, cause);
  }

  buildAgentBiography(agentOrDossier, overrides = {}) {
    return buildAgentBiography(this, agentOrDossier, overrides);
  }

  _getBuiltStructuresForAgent(agentId) {
    return getBuiltStructuresForAgent(this, agentId);
  }

  buildAgentDossier(agent, overrides = {}) {
    return buildAgentDossier(this, agent, overrides);
  }

  getAgentDossier(agentOrId) {
    return getAgentDossier(this, agentOrId);
  }

  getHistoricalPeopleRoster() {
    return getHistoricalPeopleRoster(this);
  }

  getWorldHistoryAndRecords() {
    return getWorldHistoryAndRecords(this);
  }

  applyWarringScenario() {
    return applyWarringScenario(this);
  }

  applyModernNuclearScenario() {
    return applyModernNuclearScenario(this);
  }

  applyEpochBookmarkScenario(targetEpoch = 1) {
    return applyEpochBookmarkScenario(this, targetEpoch);
  }

  applyCuratedScenario(scenarioId) {
    return applyCuratedScenario(this, scenarioId);
  }

  setSettlementGovernment(settlementId, governmentId) {
    return this.governanceSystem
      ? this.governanceSystem.setSettlementGovernment(Number(settlementId), governmentId, { byPlayer: true, tick: this.clock?.tick ?? 0 })
      : { ok: false, reason: "Governance system unavailable" };
  }

  setSettlementLaw(settlementId, slotKey, lawId) {
    return this.governanceSystem
      ? this.governanceSystem.setSettlementLaw(Number(settlementId), slotKey, lawId, { byPlayer: true, tick: this.clock?.tick ?? 0 })
      : { ok: false, reason: "Governance system unavailable" };
  }

  setScholarFocus(settlementId, enabled) {
    if (!this.civilizationAgeSystem) return { ok: false, reason: "Epoch system unavailable" };
    const state = this.civilizationAgeSystem.setScholarFocus(Number(settlementId), Boolean(enabled));
    return { ok: true, scholarFocus: Boolean(state?.scholarFocus) };
  }

  enactCrisisCountermeasure(crisisOrInstanceId, settlementId = null) {
    return this.crisisSystem
      ? this.crisisSystem.enactCountermeasure(crisisOrInstanceId, settlementId != null ? Number(settlementId) : null)
      : { ok: false, reason: "Crisis system unavailable" };
  }

  holdSettlementElection(settlementId) {
    if (!this.politicsSystem) return { ok: false, reason: "Politics system unavailable" };
    const summary = this.politicsSystem.holdElection(Number(settlementId), "Snap Election");
    return summary
      ? { ok: true, summary }
      : { ok: false, reason: "Election requires an active republic or democracy" };
  }

  stageSettlementCoup(settlementId, actorId = null, reason = "Military Junta Coup") {
    if (!this.politicsSystem) return { ok: false, reason: "Politics system unavailable" };
    const state = this.politicsSystem.stageCoup(Number(settlementId), actorId != null ? Number(actorId) : null, reason);
    return state
      ? { ok: true, state }
      : { ok: false, reason: "Unable to stage coup in this settlement" };
  }

  sparkSettlementRevolution(settlementId, targetKind = "democracy", actorId = null, reason = "Popular Revolution") {
    if (!this.politicsSystem) return { ok: false, reason: "Politics system unavailable" };
    const state = this.politicsSystem.sparkRevolution(Number(settlementId), targetKind, actorId != null ? Number(actorId) : null, reason);
    return state
      ? { ok: true, state }
      : { ok: false, reason: "Unable to spark revolution in this settlement" };
  }

  conveneSettlementCouncil(settlementId, reason = "Special Council Session") {
    if (!this.politicsSystem) return { ok: false, reason: "Politics system unavailable" };
    const session = this.politicsSystem.conveneCouncil(Number(settlementId), reason);
    return session
      ? { ok: true, session }
      : { ok: false, reason: "Unable to convene council in this settlement" };
  }

  sculptTerrainAt(x, y, delta = 18) {
    const protectedCenters = [];
    if (this.settlementSystem?.settlements) {
      for (const s of this.settlementSystem.settlements.values()) {
        if (s && !s.ruined && s.center) {
          protectedCenters.push(s.center);
        }
      }
    }
    const result = this.world.sculptTerrain(x, y, delta, 2.5, protectedCenters);
    if (result?.changedTiles > 0) {
      this._occStamp = -1;
      this._bldgDirtySeq = (this._bldgDirtySeq + 1) | 0;
    }
    return result;
  }

  inspireWonderAt(x, y) {
    const tick = this.clock?.tick ?? 0;
    let nearest = null;
    let minDist = 30;
    if (this.settlementSystem?.settlements) {
      for (const s of this.settlementSystem.settlements.values()) {
        if (!s || s.ruined || !s.center) continue;
        const d = Math.hypot(s.center.x - x, s.center.y - y);
        if (d < minDist) {
          minDist = d;
          nearest = s;
        }
      }
    }
    if (!nearest) return { ok: false, reason: "No settlement within reach" };

    const ageSys = this.civilizationAgeSystem;
    let targetLabel = "Monument & Scholars";
    let wonderCompleted = false;
    let boostedBuilding = null;

    // 1. Boost unfinished Monument or Wonder in progress
    if (ageSys) {
      let activeWonder = ageSys.wonders?.get?.(nearest.id);
      if (!activeWonder) {
        activeWonder = ageSys.commissionWonder?.(nearest.id, null, tick);
      }
      if (activeWonder && !activeWonder.complete) {
        const beforeStage = activeWonder.stage || 1;
        ageSys.advanceWonderProgress(nearest.id, 48, tick);
        targetLabel = `${activeWonder.name} (Stage ${activeWonder.stage}/${activeWonder.maxStage || 3})`;
        wonderCompleted = Boolean(activeWonder.complete);
        if (activeWonder.stage > beforeStage || wonderCompleted) {
          targetLabel = `${activeWonder.name}${wonderCompleted ? " Completed!" : ` -> Stage ${activeWonder.stage}`}`;
        }
      } else {
        const state = ageSys.getSettlementAge?.(nearest.id);
        if (state) {
          state.knowledgePoints = (state.knowledgePoints || 0) + 45;
          targetLabel = `${nearest.name} (+45 Knowledge & Renown)`;
        }
      }
    }

    // Also accelerate nearest incomplete monument/landmark building if present
    for (const b of this.buildings || []) {
      if (!b || b.isRuined || b.settlementId !== nearest.id) continue;
      if (typeof b.isMonument === "function" && b.isMonument()) {
        if (!b.complete) {
          b.constructionProgress = Math.min(100, (b.constructionProgress || 0) + 50);
          if (b.constructionProgress >= 100) {
            b.complete = true;
            b.isComplete = true;
            this._invalidateBuildingCache();
          }
          boostedBuilding = b;
          break;
        }
      }
    }

    if (nearest.culture) {
      nearest.culture.culturalRenown = (nearest.culture.culturalRenown || 0) + 8;
    }

    // Uplift local citizens' morale
    for (const aId of nearest.agentIds || []) {
      const a = this._agentById(aId);
      if (a && a.alive && a.needs) {
        a.needs.morale = Math.min(100, (a.needs.morale ?? 65) + 12);
      }
    }

    this.chronicleSystem?.add?.("wonder", `🏛️ Divine Inspiration swept ${nearest.name}, accelerating ${targetLabel}!`, {
      icon: "🏛️",
      settlementId: nearest.id,
      x: nearest.center.x,
      y: nearest.center.y,
    });

    if (this.warfareSystem?.combatEffects) {
      this.warfareSystem.combatEffects.push({
        x: boostedBuilding?.x ?? nearest.center.x,
        y: boostedBuilding?.y ?? nearest.center.y,
        type: "loot",
        label: `🏛️ +48 Wonder Inspiration!`,
        duration: 28,
      });
    }

    return {
      ok: true,
      settlementId: nearest.id,
      settlementName: nearest.name,
      label: targetLabel,
      wonderCompleted,
    };
  }

  recordMetricsSnapshot() {
    const tick = this.clock?.tick ?? 0;
    if (tick > 0 && tick % 20 === 0) {
      evaluateGreatFigures(this);
    }
    if (!Array.isArray(this.metricsHistory)) this.metricsHistory = [];
    if (!Array.isArray(this.metricsArchive)) this.metricsArchive = [];
    const prev = this.metricsHistory[this.metricsHistory.length - 1];
    if (prev && prev.tick === tick) return prev;

    const RAW_STOCK_KEYS = new Set(["food", "wood", "ore", "stone", "water"]);
    const sBldgBonusMap = new Map();
    let completedBuildings = 0;
    let blueprints = 0;
    if (Array.isArray(this.buildings)) {
      for (const b of this.buildings) {
        if (!b || b.isRuined) continue;
        if (b.complete) {
          completedBuildings++;
          if (b.settlementId != null) {
            const cur = sBldgBonusMap.get(b.settlementId) || { count: 0, econ: 0 };
            cur.count += 1;
            const bt = b.buildingType || b.type;
            if (bt === "bank") cur.econ += 40;
            else if (bt === "factory") cur.econ += 35;
            else if (bt === "market" || bt === "dock" || bt === "warehouse") cur.econ += 22;
            else if (bt === "workshop" || bt === "granary" || bt === "windmill") cur.econ += 15;
            else cur.econ += 10;
            sBldgBonusMap.set(b.settlementId, cur);
          }
        } else {
          blueprints++;
        }
      }
    }

    const activeWarsArr = this.diplomacySystem?.activeWars || [];
    const atWarSet = new Set();
    for (const w of activeWarsArr) {
      if (!w) continue;
      if (w.attackerId != null) atWarSet.add(w.attackerId);
      if (w.defenderId != null) atWarSet.add(w.defenderId);
    }

    let activeSettlements = 0;
    let food = 0;
    let wood = 0;
    let ore = 0;
    let stone = 0;
    let craftedGoods = 0;
    let wealth = 0;
    const kingdomRows = [];

    if (this.settlementSystem?.settlements) {
      for (const s of this.settlementSystem.settlements.values()) {
        if (!s || s.ruined) continue;
        activeSettlements++;
        const st = s.stockpile || {};
        const sFood = Math.round((st.food || 0) + (st.bread || 0));
        const sWood = Math.round((st.wood || 0) + (st.plank || 0));
        const sOre = Math.round((st.ore || 0) + (st.iron_ingot || 0));
        const sStone = Math.round(st.stone || 0);
        let sCrafted = 0;
        for (const [k, val] of Object.entries(st)) {
          if (!RAW_STOCK_KEYS.has(k) && typeof val === "number" && Number.isFinite(val) && val > 0) {
            sCrafted += val;
          }
        }
        sCrafted = Math.round(sCrafted);
        const bMeta = sBldgBonusMap.get(s.id) || { count: 0, econ: 0 };
        const sWealth = Math.round(
          (st.food || 0) * 1 +
          (st.wood || 0) * 1.2 +
          (st.ore || 0) * 2 +
          (st.stone || 0) * 1.5 +
          sCrafted * 3 +
          bMeta.econ
        );
        food += sFood;
        wood += sWood;
        ore += sOre;
        stone += sStone;
        craftedGoods += sCrafted;
        wealth += sWealth;

        const ledger = this.tradeSystem?.settlementLedger?.get?.(s.id);
        kingdomRows.push({
          id: s.id,
          name: s.name,
          color: s.bannerColor || "#38bdf8",
          pop: s.population || s.agentIds?.size || 0,
          wealth: sWealth,
          food: sFood,
          tradeCount: (ledger?.exports || 0) + (ledger?.imports || 0),
          atWar: atWarSet.has(s.id),
        });
      }
    }

    kingdomRows.sort((a, b) => b.pop - a.pop || a.id - b.id);

    let soldiers = 0;
    let faithSum = 0;
    let living = 0;
    if (Array.isArray(this.agents)) {
      for (const a of this.agents) {
        if (!a || !a.alive) continue;
        living++;
        if (a.job === "soldier" || a.militaryDuty) soldiers++;
        faithSum += (a.religion?.faith ?? 50);
      }
    }

    const causes = this.mortalityStats?.causes || {};
    const combatDeaths =
      (causes.combat || 0) +
      (causes.war || 0) +
      (causes.naval || 0) +
      (causes["naval bombardment"] || 0);

    const tradeRoutesActive = Array.isArray(this.tradeSystem?.tradeRoutes)
      ? this.tradeSystem.tradeRoutes.filter((r) => r && r.active !== false).length
      : 0;
    const tradeVolume =
      (this.tradeSystem?.stats?.totalCargoMoved || 0) +
      (this.navalSystem?.stats?.bargeCargoMoved || 0);

    const snap = {
      tick,
      year: this.clock?.getYear ? this.clock.getYear() : Math.floor(tick / 400) + 1,
      seasonIndex: Math.floor((tick % 400) / 100),
      population: living,
      births: this.birthsThisSession || 0,
      deaths: this.deathsThisSession || 0,
      combatDeaths,
      settlements: activeSettlements,
      food,
      wood,
      ore,
      stone,
      craftedGoods,
      wealth,
      tradeVolume: Math.round(tradeVolume),
      tradeRoutes: tradeRoutesActive,
      buildings: completedBuildings,
      blueprints,
      soldiers,
      activeWars: activeWarsArr.length,
      warbands: this.warfareSystem?.warbands ? this.warfareSystem.warbands.size : 0,
      avgFaith: living > 0 ? Math.round((faithSum / living) * 10) / 10 : 0,
      kingdoms: kingdomRows.slice(0, 8),
    };

    this.metricsHistory.push(snap);
    if (this.metricsHistory.length > 160) {
      const shifted = this.metricsHistory.shift();
      if (shifted) {
        const lastArch = this.metricsArchive[this.metricsArchive.length - 1];
        if (!lastArch || shifted.tick - lastArch.tick >= 60) {
          this.metricsArchive.push(shifted);
          if (this.metricsArchive.length > 240) {
            const compacted = [];
            const len = this.metricsArchive.length;
            for (let i = 0; i < len; i++) {
              if (i === 0 || i % 2 === 0 || i >= len - 24) {
                compacted.push(this.metricsArchive[i]);
              }
            }
            this.metricsArchive = compacted;
          }
        }
      }
    }
    return snap;
  }

  getStatisticsSnapshot(settlementFilterId = null) {
    const filterSid = settlementFilterId != null ? Number(settlementFilterId) : null;
    const livingAgents = [];
    for (const a of (this.agents || [])) {
      if (!a || !a.alive) continue;
      if (filterSid != null && (a.settlementId ?? null) !== filterSid) continue;
      livingAgents.push(a);
    }

    let ageSum = 0;
    let faithSum = 0;
    let children = 0;
    let youngAdults = 0;
    let matureAdults = 0;
    let elders = 0;

    const jobCounts = new Map();
    const creedCounts = new Map();
    const creedFaithSums = new Map();

    for (const a of livingAgents) {
      const age = a.age || 0;
      ageSum += age;
      const faith = a.religion?.faith ?? 50;
      faithSum += faith;

      if (age < 18 || a.lifeStage === "child") children++;
      else if (age < 40) youngAdults++;
      else if (age < 58 && a.lifeStage !== "elder") matureAdults++;
      else elders++;

      const jobKey = a.lifeStage === "child" ? "child" : (a.job || "unemployed");
      jobCounts.set(jobKey, (jobCounts.get(jobKey) || 0) + 1);

      const creedKey = a.religion?.beliefId || "unaffiliated";
      creedCounts.set(creedKey, (creedCounts.get(creedKey) || 0) + 1);
      creedFaithSums.set(creedKey, (creedFaithSums.get(creedKey) || 0) + faith);
    }

    const totalLiving = livingAgents.length;
    const avgLivingAge = totalLiving > 0 ? ageSum / totalLiving : 0;
    const avgFaith = totalLiving > 0 ? faithSum / totalLiving : 0;

    const JOB_PALETTE = {
      farmer: { label: "Farmers", color: "#22c55e" },
      lumberjack: { label: "Lumberjacks", color: "#84cc16" },
      miner: { label: "Miners", color: "#f59e0b" },
      builder: { label: "Builders", color: "#fb923c" },
      craftsman: { label: "Craftsmen", color: "#38bdf8" },
      hunter: { label: "Hunters", color: "#a855f7" },
      gatherer: { label: "Gatherers", color: "#14b8a6" },
      soldier: { label: "Soldiers", color: "#ef4444" },
      priest: { label: "Priests", color: "#eab308" },
      scholar: { label: "Scholars", color: "#6366f1" },
      child: { label: "Youth & Apprentices", color: "#60a5fa" },
      unemployed: { label: "Idle / Settling", color: "#64748b" },
    };

    const professions = Array.from(jobCounts.entries())
      .map(([key, count]) => ({
        key,
        label: JOB_PALETTE[key]?.label || key.replace(/_/g, " "),
        count,
        color: JOB_PALETTE[key]?.color || "#94a3b8",
      }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

    const religions = Array.from(creedCounts.entries())
      .map(([id, count]) => {
        const meta = this.religionSystem?.getCreed?.(id) || BELIEF_CREEDS[id];
        return {
          id,
          name: meta?.name || (id === "unaffiliated" ? "Unaffiliated" : id.replace(/_/g, " ")),
          icon: meta?.icon || "✨",
          tenet: meta?.tenet || "Folk Customs",
          count,
          avgFaith: count > 0 ? (creedFaithSums.get(id) || 0) / count : 0,
          color: meta?.color || "#64748b",
        };
      })
      .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));

    const CAUSE_PALETTE = {
      combat: { label: "Combat & War", color: "#ef4444" },
      war: { label: "Battlefield Slain", color: "#dc2626" },
      starvation: { label: "Starvation", color: "#f59e0b" },
      dehydration: { label: "Dehydration", color: "#06b6d4" },
      old_age: { label: "Old Age", color: "#10b981" },
      natural: { label: "Natural Causes", color: "#34d399" },
      disease: { label: "Disease & Fever", color: "#84cc16" },
      plague: { label: "Plague Outbreak", color: "#65a30d" },
      illness: { label: "Sickness", color: "#a3e635" },
      accident: { label: "Work & Civic Accidents", color: "#fb923c" },
      misadventure: { label: "Misadventure", color: "#ec4899" },
      flood: { label: "Flooding", color: "#0ea5e9" },
      radiation: { label: "Radiation Fallout", color: "#bef264" },
      atomic: { label: "Atomic Blast", color: "#e11d48" },
      nuclear_blast: { label: "Nuclear Blast", color: "#e11d48" },
      nuke: { label: "Nuclear Strike", color: "#be123c" },
      fire: { label: "Fire & Blaze", color: "#f97316" },
      mauled: { label: "Wild Predators", color: "#a855f7" },
      "divine wrath": { label: "Divine Wrath", color: "#facc15" },
    };

    const rawCauses = this.mortalityStats?.causes || {};
    const causesOfDeath = Object.entries(rawCauses)
      .filter(([, count]) => count > 0)
      .map(([key, count]) => ({
        key,
        label: CAUSE_PALETTE[key]?.label || key.replace(/_/g, " "),
        count,
        color: CAUSE_PALETTE[key]?.color || "#94a3b8",
      }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));

    const ageBrackets = [
      { key: "children", label: "Children (0–17y)", count: children, color: "#60a5fa" },
      { key: "young", label: "Young Adults (18–39y)", count: youngAdults, color: "#34d399" },
      { key: "mature", label: "Mature (40–57y)", count: matureAdults, color: "#fbbf24" },
      { key: "elders", label: "Elders (58+y)", count: elders, color: "#c084fc" },
    ].filter((b) => b.count > 0);

    const RAW_STOCK_KEYS = new Set(["food", "wood", "ore", "stone", "water"]);
    const INGOT_STOCK_KEYS = new Set(["iron_ingot", "steel_ingot", "bronze_ingot", "rail_parts", "refined_fuel", "microchips", "fusion_core"]);
    const GEAR_STOCK_KEYS = new Set(["weapon_sword", "weapon_bow", "weapon_musket", "weapon_rifle", "armor_shield", "pickaxe", "axe", "hammer", "hoe", "saw", "gunpowder"]);
    const LUXURY_STOCK_KEYS = new Set(["jewel", "pottery"]);

    const settlements = [];
    let totalRefugeesMigrated = 0;
    let totalFestivalsHeld = 0;
    let activeGoldenAges = 0;

    // Economic flow accumulators for filtered scope
    const stockpileBreakdown = {
      raw: { food: 0, wood: 0, ore: 0, stone: 0 },
      crafted: { bread: 0, plank: 0, ingots: 0, gear: 0, luxury: 0, other: 0 },
    };
    const workshopBySettlement = new Map();
    if (this.craftingSystem?.workshops) {
      for (const w of this.craftingSystem.workshops.values()) {
        if (!w || w.settlementId == null) continue;
        const cur = workshopBySettlement.get(w.settlementId) || { count: 0, active: 0, workers: 0 };
        cur.count += 1;
        if (w.activeTask) cur.active += 1;
        cur.workers += Array.isArray(w.assignedWorkers) ? w.assignedWorkers.length : 0;
        workshopBySettlement.set(w.settlementId, cur);
      }
    }

    const activeWars = this.diplomacySystem?.activeWars || [];
    const routesList = this.tradeSystem?.tradeRoutes || [];
    const settlementRouteCounts = new Map();
    for (const r of routesList) {
      if (!r || r.active === false) continue;
      settlementRouteCounts.set(r.from, (settlementRouteCounts.get(r.from) || 0) + 1);
      settlementRouteCounts.set(r.to, (settlementRouteCounts.get(r.to) || 0) + 1);
    }

    // Per-settlement agent & building counts
    const agentJobBySettlement = new Map();
    for (const a of (this.agents || [])) {
      if (!a || !a.alive || a.settlementId == null) continue;
      let rec = agentJobBySettlement.get(a.settlementId);
      if (!rec) {
        rec = { soldiers: 0, farmers: 0, gatherers: 0, hunters: 0, lumberjacks: 0, miners: 0, craftsmen: 0 };
        agentJobBySettlement.set(a.settlementId, rec);
      }
      if (a.job === "soldier" || a.militaryDuty) rec.soldiers++;
      if (a.job === "farmer") rec.farmers++;
      else if (a.job === "gatherer") rec.gatherers++;
      else if (a.job === "hunter") rec.hunters++;
      else if (a.job === "lumberjack") rec.lumberjacks++;
      else if (a.job === "miner") rec.miners++;
      else if (a.job === "craftsman") rec.craftsmen++;
    }

    const bldgStatsBySettlement = new Map();
    let scopeBlueprints = 0;
    for (const b of (this.buildings || [])) {
      if (!b || b.isRuined || b.settlementId == null) continue;
      if (filterSid == null || b.settlementId === filterSid) {
        if (!b.complete) scopeBlueprints++;
      }
      if (!b.complete) continue;
      let rec = bldgStatsBySettlement.get(b.settlementId);
      if (!rec) {
        rec = { total: 0, farms: 0, windmills: 0, granaries: 0, factories: 0, markets: 0, banks: 0, econValue: 0 };
        bldgStatsBySettlement.set(b.settlementId, rec);
      }
      rec.total++;
      const bt = b.buildingType || b.type;
      if (bt === "farm") rec.farms++;
      else if (bt === "windmill") rec.windmills++;
      else if (bt === "granary") rec.granaries++;
      else if (bt === "factory") rec.factories++;
      else if (bt === "market") rec.markets++;
      else if (bt === "bank") rec.banks++;

      if (bt === "bank") rec.econValue += 40;
      else if (bt === "factory") rec.econValue += 35;
      else if (bt === "market" || bt === "dock" || bt === "warehouse") rec.econValue += 22;
      else if (bt === "workshop" || bt === "granary" || bt === "windmill") rec.econValue += 15;
      else rec.econValue += 10;
    }

    const fishingBoatsBySettlement = new Map();
    for (const v of (this.navalSystem?.vessels || [])) {
      if (v && v.kind === "fishing" && v.settlementId != null) {
        fishingBoatsBySettlement.set(v.settlementId, (fishingBoatsBySettlement.get(v.settlementId) || 0) + 1);
      }
    }

    let scopeFoodProd = 0;
    let scopeFoodCons = 0;
    let scopeWoodProd = 0;
    let scopeWoodCons = 0;
    let scopeOreProd = 0;
    let scopeOreCons = 0;
    let scopeCraftedProd = 0;

    if (this.settlementSystem?.settlements) {
      const nowTick = this.clock?.tick ?? 0;
      for (const s of this.settlementSystem.settlements.values()) {
        if (!s || s.ruined) continue;
        const pop = s.population || s.agentIds?.size || 0;
        const ageInfo = this.civilizationAgeSystem?.getSettlementAge?.(s.id);
        const fortInfo = this.fortificationSystem?.getSettlementFortificationSummary?.(s.id);
        const creedId = this.religionSystem?.getDominantFaith?.(s) || s.culture?.beliefId || "solar_creed";
        const creedMeta = this.religionSystem?.getCreed?.(creedId) || BELIEF_CREEDS[creedId];
        const warCount = activeWars.filter((w) => w.attackerId === s.id || w.defenderId === s.id).length;
        const st = s.stockpile || {};
        const renown = Math.round(s.culture?.culturalRenown ?? 10);
        const prestigeTier = getCulturalPrestigeTier(renown);
        const goldenAgeActive = (s.culture?.goldenAgeUntil ?? 0) >= nowTick;
        const festivalsHeld = s.culture?.festivalsHeld || 0;
        const refugeesReceived = s.stats?.refugeesReceived || 0;
        const refugeesSent = s.stats?.refugeesSent || 0;
        totalRefugeesMigrated += refugeesReceived;
        totalFestivalsHeld += festivalsHeld;
        if (goldenAgeActive) activeGoldenAges++;

        const jobs = agentJobBySettlement.get(s.id) || { soldiers: 0, farmers: 0, gatherers: 0, hunters: 0, lumberjacks: 0, miners: 0, craftsmen: 0 };
        const bRec = bldgStatsBySettlement.get(s.id) || { total: 0, farms: 0, windmills: 0, granaries: 0, factories: 0, markets: 0, banks: 0, econValue: 0 };
        const wsRec = workshopBySettlement.get(s.id) || { count: 0, active: 0, workers: 0 };
        const boats = fishingBoatsBySettlement.get(s.id) || 0;

        const foodProducedPerYear = Math.round(
          jobs.farmers * 18 +
          jobs.gatherers * 12 +
          jobs.hunters * 14 +
          boats * 16 +
          bRec.farms * 6 +
          bRec.windmills * 8
        );
        const foodConsumedPerYear = Math.max(
          1,
          Math.round(pop * 1.4 + (pop >= 12 ? 4 : 0) - Math.min(pop * 0.35, bRec.granaries * 4))
        );
        const netFoodPerYear = foodProducedPerYear - foodConsumedPerYear;
        const woodProducedPerYear = Math.round(jobs.lumberjacks * 16 + wsRec.count * 2);
        const woodConsumedPerYear = Math.round((pop >= 6 ? 4 + Math.floor(pop / 18) * 4 : 1) + wsRec.active * 3);
        const oreProducedPerYear = Math.round(jobs.miners * 12);
        const oreConsumedPerYear = Math.round(bRec.factories * 4 + wsRec.active * 2);
        const craftedPerYear = Math.round(wsRec.active * 14 + jobs.craftsmen * 6 + bRec.factories * 10);

        if (filterSid == null || filterSid === s.id) {
          scopeFoodProd += foodProducedPerYear;
          scopeFoodCons += foodConsumedPerYear;
          scopeWoodProd += woodProducedPerYear;
          scopeWoodCons += woodConsumedPerYear;
          scopeOreProd += oreProducedPerYear;
          scopeOreCons += oreConsumedPerYear;
          scopeCraftedProd += craftedPerYear;

          stockpileBreakdown.raw.food += Math.round(st.food || 0);
          stockpileBreakdown.raw.wood += Math.round(st.wood || 0);
          stockpileBreakdown.raw.ore += Math.round(st.ore || 0);
          stockpileBreakdown.raw.stone += Math.round(st.stone || 0);
          stockpileBreakdown.crafted.bread += Math.round(st.bread || 0);
          stockpileBreakdown.crafted.plank += Math.round(st.plank || 0);
          for (const [k, v] of Object.entries(st)) {
            if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) continue;
            if (RAW_STOCK_KEYS.has(k) || k === "bread" || k === "plank") continue;
            if (INGOT_STOCK_KEYS.has(k)) stockpileBreakdown.crafted.ingots += Math.round(v);
            else if (GEAR_STOCK_KEYS.has(k)) stockpileBreakdown.crafted.gear += Math.round(v);
            else if (LUXURY_STOCK_KEYS.has(k)) stockpileBreakdown.crafted.luxury += Math.round(v);
            else stockpileBreakdown.crafted.other += Math.round(v);
          }
        }

        let craftedStock = 0;
        for (const [k, v] of Object.entries(st)) {
          if (!RAW_STOCK_KEYS.has(k) && typeof v === "number" && Number.isFinite(v) && v > 0) {
            craftedStock += v;
          }
        }
        craftedStock = Math.round(craftedStock);
        const wealth = Math.round(
          (st.food || 0) * 1 +
          (st.wood || 0) * 1.2 +
          (st.ore || 0) * 2 +
          (st.stone || 0) * 1.5 +
          craftedStock * 3 +
          bRec.econValue
        );

        const ledger = this.tradeSystem?.settlementLedger?.get?.(s.id) || { exports: 0, imports: 0, tradeTrips: 0 };
        const tradeRoutesCount = settlementRouteCounts.get(s.id) || 0;
        const tradeVolume = Math.round((ledger.exports || 0) + (ledger.imports || 0));

        const dynId = this.dynastySystem?.settlementDynastyMap?.get?.(s.id) ?? null;
        const dyn = dynId != null ? this.dynastySystem?.dynasties?.get?.(dynId) : null;
        const monarchId = dyn?.monarchId ?? null;
        const monarchName = dyn?.monarchName || s.leadership || null;

        let economicStatus = "Balanced";
        if (warCount > 0 && tradeRoutesCount === 0 && netFoodPerYear < 0) economicStatus = "Blockaded";
        else if ((st.food || 0) + (st.bread || 0) < Math.max(6, pop * 0.5) || netFoodPerYear < -4) economicStatus = "Deficit";
        else if (netFoodPerYear >= 10 && wealth >= 120) economicStatus = "Surplus";

        settlements.push({
          id: s.id,
          name: s.name,
          bannerColor: s.bannerColor || "#38bdf8",
          tier: s.tier || "Village",
          tierIcon: s.tierIcon || "🏡",
          eraName: ageInfo?.ageName || ageInfo?.name || "Tribal",
          eraIcon: ageInfo?.icon || "🪨",
          population: pop,
          food: Math.round((st.food || 0) + (st.bread || 0)),
          wood: Math.round((st.wood || 0) + (st.plank || 0)),
          ore: Math.round((st.ore || 0) + (st.iron_ingot || 0)),
          stone: Math.round(st.stone || 0),
          craftedStock,
          wealth,
          foodProducedPerYear,
          foodConsumedPerYear,
          netFoodPerYear,
          woodPerYear: woodProducedPerYear - woodConsumedPerYear,
          workshopsCount: wsRec.count,
          tradeRoutesCount,
          exports: Math.round(ledger.exports || 0),
          imports: Math.round(ledger.imports || 0),
          tradeVolume,
          economicStatus,
          monarchId,
          monarchName,
          dynastyId: dyn?.id ?? null,
          dynastyName: dyn?.name ?? null,
          buildingsCount: bRec.total,
          soldiersCount: jobs.soldiers,
          defenseMultiplier: fortInfo?.defenseMultiplier || 1,
          creedId,
          creedName: creedMeta?.name || "Folk",
          creedIcon: creedMeta?.icon || "✨",
          renown,
          prestigeTier,
          goldenAgeActive,
          festivalsHeld,
          refugeesReceived,
          refugeesSent,
          activeWars: warCount,
          x: s.center?.x ?? 0,
          y: s.center?.y ?? 0,
        });
      }
      settlements.sort((a, b) => b.population - a.population || a.id - b.id);
    }

    // Combined dual-tier history
    const combinedMap = new Map();
    for (const pt of (this.metricsArchive || [])) {
      if (pt && pt.tick != null) combinedMap.set(pt.tick, pt);
    }
    for (const pt of (this.metricsHistory || [])) {
      if (pt && pt.tick != null) combinedMap.set(pt.tick, pt);
    }
    const combinedHistory = Array.from(combinedMap.values()).sort((a, b) => a.tick - b.tick);

    // Chart milestone markers from Chronicle
    const PIN_KINDS = new Set(["war", "peace", "era", "wonder", "plague", "famine", "founding", "dynasty", "politics", "ruin", "figure"]);
    const rawPins = [];
    const seenPinKey = new Set();
    const collectPins = (arr) => {
      if (!Array.isArray(arr)) return;
      for (const e of arr) {
        if (!e || !PIN_KINDS.has(e.kind)) continue;
        if (filterSid != null) {
          const matchSid = e.settlementId === filterSid || e.attackerId === filterSid || e.defenderId === filterSid;
          if (!matchSid) continue;
        }
        const dedup = `${e.tick}_${e.kind}_${e.text?.slice(0, 24) || ""}`;
        if (seenPinKey.has(dedup)) continue;
        seenPinKey.add(dedup);
        rawPins.push({
          id: e.id ?? dedup,
          tick: e.tick ?? 0,
          year: e.year ?? Math.floor((e.tick ?? 0) / 400) + 1,
          kind: e.kind,
          label: e.text || e.kind,
          settlementId: e.settlementId ?? e.attackerId ?? null,
          settlementName: e.settlementName ?? null,
          warId: e.warId ?? null,
          x: e.x ?? null,
          y: e.y ?? null,
        });
      }
    };
    collectPins(this.chronicleSystem?.milestones);
    collectPins(this.chronicleSystem?.entries);
    rawPins.sort((a, b) => a.tick - b.tick);
    const milestones = rawPins.length > 72
      ? rawPins.filter((_, idx) => idx === 0 || idx === rawPins.length - 1 || idx % Math.ceil(rawPins.length / 72) === 0)
      : rawPins;

    // Trade routes matrix & workshop summary
    const sMap = this.settlementSystem?.settlements;
    const routes = [];
    let landRoutes = 0;
    let bargeRoutes = 0;
    for (const r of routesList) {
      if (!r) continue;
      if (filterSid != null && r.from !== filterSid && r.to !== filterSid) continue;
      const sFrom = sMap?.get?.(r.from);
      const sTo = sMap?.get?.(r.to);
      if (!sFrom || !sTo || sFrom.ruined || sTo.ruined) continue;
      const mode = r.transportMode === "barge" ? "barge" : "land";
      if (r.active !== false) {
        if (mode === "barge") bargeRoutes++;
        else landRoutes++;
      }
      const rel = this.diplomacySystem?.getRelation?.(r.from, r.to);
      const sanctioned = (rel?.sanctionedUntil || 0) > (this.clock?.tick ?? 0);
      const atWar = rel?.status === "war";
      const status = !r.active ? "Paused" : atWar ? "Disrupted" : sanctioned ? "Sanctioned" : "Active";
      routes.push({
        id: r.id,
        fromId: sFrom.id,
        fromName: sFrom.name,
        fromColor: sFrom.bannerColor || "#38bdf8",
        toId: sTo.id,
        toName: sTo.name,
        toColor: sTo.bannerColor || "#38bdf8",
        transportMode: mode,
        distance: Math.round(r.distance || 0),
        tripsCompleted: r.tripsCompleted || 0,
        cargoMoved: Math.round(r.cargoMoved || 0),
        lastResource: r.lastResource || null,
        status,
        sanctioned,
        atWar,
      });
    }
    routes.sort((a, b) => b.cargoMoved - a.cargoMoved || b.tripsCompleted - a.tripsCompleted || a.distance - b.distance);

    const activeCaravans = (this.tradeSystem?.caravans || []).filter((c) => {
      if (!c) return false;
      if (filterSid == null) return true;
      const route = routesList.find((r) => r.id === c.routeId);
      return route && (route.from === filterSid || route.to === filterSid);
    }).length;
    const activeBarges = (this.navalSystem?.vessels || []).filter((v) => {
      if (!v || v.kind !== "barge") return false;
      if (filterSid == null) return true;
      return v.settlementId === filterSid || v.targetSettlementId === filterSid;
    }).length;

    const goodsTraded = Object.entries(this.tradeSystem?.stats?.goodsTraded || {})
      .map(([resource, amount]) => ({ resource, amount: Math.round(amount || 0) }))
      .filter((g) => g.amount > 0)
      .sort((a, b) => b.amount - a.amount || a.resource.localeCompare(b.resource));

    const workshopSummary = this.craftingSystem?.getWorkshopSummary?.(filterSid) || {
      totalWorkshops: 0,
      activeWorkshops: 0,
      assignedWorkers: 0,
      queuedTasks: 0,
      storedItems: 0,
      totalCrafted: 0,
      totalBatchesCompleted: 0,
      bySubtype: {},
      byItem: {},
    };

    return {
      demographics: {
        totalLiving,
        children,
        youngAdults,
        matureAdults,
        elders,
        averageLivingAge: Math.round(avgLivingAge * 10) / 10,
        avgFaith: Math.round(avgFaith * 10) / 10,
        births: this.birthsThisSession || 0,
        deaths: this.deathsThisSession || 0,
        totalDeaths: this.mortalityStats?.totalDeaths || 0,
        averageDeathAge: Math.round((this.mortalityStats?.averageAgeAtDeath || 0) * 10) / 10,
        minDeathAge: Math.round(this.mortalityStats?.minAgeAtDeath || 0),
        maxDeathAge: Math.round(this.mortalityStats?.maxAgeAtDeath || 0),
        totalRefugeesMigrated,
        totalFestivalsHeld,
        activeGoldenAges,
      },
      causesOfDeath,
      ageBrackets,
      religions,
      professions,
      settlements,
      history: combinedHistory,
      milestones,
      economy: {
        flows: {
          foodProducedPerYear: scopeFoodProd,
          foodConsumedPerYear: scopeFoodCons,
          netFoodPerYear: scopeFoodProd - scopeFoodCons,
          woodProducedPerYear: scopeWoodProd,
          woodConsumedPerYear: scopeWoodCons + scopeBlueprints * 3,
          netWoodPerYear: scopeWoodProd - (scopeWoodCons + scopeBlueprints * 3),
          oreProducedPerYear: scopeOreProd,
          oreConsumedPerYear: scopeOreCons,
          netOrePerYear: scopeOreProd - scopeOreCons,
          craftedPerYear: scopeCraftedProd,
        },
        stockpileBreakdown,
        workshops: workshopSummary,
        trade: {
          totalRoutes: routes.length,
          landRoutes,
          bargeRoutes,
          activeCaravans,
          activeBarges,
          totalTrades: this.tradeSystem?.stats?.totalTrades || 0,
          totalCargoMoved: Math.round((this.tradeSystem?.stats?.totalCargoMoved || 0)),
          fairExchanges: this.tradeSystem?.stats?.fairExchanges || 0,
          fishCaught: Math.round(this.navalSystem?.stats?.fishCaught || 0),
          bargeDeliveries: this.navalSystem?.stats?.bargeDeliveries || 0,
          goodsTraded,
          routes: routes.slice(0, 24),
        },
      },
    };
  }

  serialize() {
    return serializeSimulation(this);
  }

  static deserialize(data) {
    return deserializeSimulation(Simulation, data);
  }
}
