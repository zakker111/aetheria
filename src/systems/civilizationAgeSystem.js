import { Building } from '../simulation/building.js';

/**
 * Civilization Age, Scholar Knowledge & Monument Wonder System
 * Manages the full 10-epoch human timeline (Stone Age -> Orbital & Space Age),
 * Scholar-driven Knowledge Points + Civic advancement, Heritage Landmarks,
 * Cultural Wonders, and Atomic Deterrence infrastructure.
 */

export const SIMULATION_SCHEMA_VERSION = 2;

export const CIVILIZATION_AGES = {
  STONE: {
    id: 1,
    key: 'STONE',
    name: 'Stone Age',
    eraBand: 'Ancient',
    icon: '🪨',
    color: '#b45309',
    doctrine: 'skirmish',
    governmentLabel: 'Tribal Council',
    description: 'Paleolithic hunters and gatherers clustered around ancestral hearthfires.',
    monumentType: 'monument_cairn',
    monumentName: 'Stonehenge Hearth Circle',
    requirements: { pop: 0, food: 0, wood: 0, ore: 0, knowledge: 0 },
  },
  NEOLITHIC: {
    id: 2,
    key: 'NEOLITHIC',
    name: 'Neolithic Dawn',
    eraBand: 'Ancient',
    icon: '🌾',
    color: '#d97706',
    doctrine: 'shield_band',
    governmentLabel: 'Sacred Chiefdom',
    description: 'Settled agriculture, pottery kilns, irrigation ditches, and palisade villages.',
    monumentType: 'monument_sun_monolith',
    monumentName: 'Megalithic Sun Monolith',
    requirements: { pop: 6, food: 22, wood: 20, ore: 4, workshops: 1, knowledge: 60 },
  },
  BRONZE: {
    id: 3,
    key: 'BRONZE',
    name: 'Bronze Age',
    eraBand: 'Ancient',
    icon: '🛡️',
    color: '#f59e0b',
    doctrine: 'phalanx_wall',
    governmentLabel: 'Priest-Kingship',
    description: 'Alloy metallurgy, river trade barges, bronze phalanxes, and monumental shrines.',
    monumentType: 'monument_pyramid',
    monumentName: 'Great Pyramidal Shrine',
    requirements: { pop: 9, food: 36, wood: 32, ore: 14, buildings: 3, knowledge: 150 },
  },
  CLASSICAL: {
    id: 4,
    key: 'CLASSICAL',
    name: 'Classical Antiquity',
    eraBand: 'Ancient',
    icon: '🏛️',
    color: '#38bdf8',
    doctrine: 'combined_arms',
    governmentLabel: 'Civic Republic',
    description: 'Philosopher academies, paved roads, torsion siege craft, and written law codes.',
    monumentType: 'monument_colosseum',
    monumentName: 'Colosseum of Champions',
    requirements: { pop: 13, food: 55, wood: 48, ore: 22, buildings: 4, knowledge: 280 },
  },
  MEDIEVAL: {
    id: 5,
    key: 'MEDIEVAL',
    name: 'Medieval & Feudal Age',
    eraBand: 'Post-Classical',
    icon: '🏰',
    color: '#eab308',
    doctrine: 'shock_charge',
    governmentLabel: 'Feudal Monarchy',
    description: 'Stone keeps, heavy knighthood, trebuchets, craft guilds, and feudal charters.',
    monumentType: 'monument_citadel',
    monumentName: 'Grand Gothic Citadel',
    requirements: { pop: 17, food: 72, wood: 62, ore: 32, buildings: 5, knowledge: 450 },
  },
  RENAISSANCE: {
    id: 6,
    key: 'RENAISSANCE',
    name: 'Renaissance & Age of Sail',
    eraBand: 'Post-Classical',
    icon: '🧭',
    color: '#ec4899',
    doctrine: 'pike_and_shot',
    governmentLabel: 'Merchant Commonwealth',
    description: 'Printing presses, oceanic exploration, pike-and-shot tactics, and black powder.',
    monumentType: 'monument_observatory',
    monumentName: 'Grand Observatory & Arsenal',
    requirements: { pop: 21, food: 90, wood: 74, ore: 44, buildings: 6, knowledge: 680 },
  },
  INDUSTRIAL: {
    id: 7,
    key: 'INDUSTRIAL',
    name: 'Industrial Revolution',
    eraBand: 'Industrial-Atomic',
    icon: '⚙️',
    color: '#f97316',
    doctrine: 'industrial_volley',
    governmentLabel: 'Parliamentary State',
    description: 'Coal-fired steel, steam rail logistics, riflemen, and heavy rifled artillery.',
    monumentType: 'monument_foundry',
    monumentName: 'Grand Iron Foundry Bastion',
    requirements: { pop: 25, food: 110, wood: 86, ore: 58, buildings: 7, knowledge: 980 },
  },
  MODERN: {
    id: 8,
    key: 'MODERN',
    name: 'Modern & Atomic Age',
    eraBand: 'Industrial-Atomic',
    icon: '☢️',
    color: '#84cc16',
    doctrine: 'combined_blitz',
    governmentLabel: 'Constitutional Federation',
    description: 'Armored tanks, supersonic aircraft, power grids, and strategic atomic deterrence.',
    monumentType: 'monument_atomic_dome',
    monumentName: 'Atomic Reactor & Deterrence Dome',
    requirements: { pop: 30, food: 128, wood: 96, ore: 72, buildings: 8, knowledge: 1380 },
  },
  INFORMATION: {
    id: 9,
    key: 'INFORMATION',
    name: 'Information & Digital Age',
    eraBand: 'Future',
    icon: '💻',
    color: '#06b6d4',
    doctrine: 'networked_strike',
    governmentLabel: 'Digital Federation',
    description: 'Silicon microchips, clean solar grids, autonomous drone swarms, and cyber networks.',
    monumentType: 'monument_quantum_nexus',
    monumentName: 'Global Quantum Nexus',
    requirements: { pop: 36, food: 148, wood: 108, ore: 86, buildings: 9, knowledge: 1860 },
  },
  SPACE: {
    id: 10,
    key: 'SPACE',
    name: 'Orbital & Space Age',
    eraBand: 'Future',
    icon: '🛰️',
    color: '#a855f7',
    doctrine: 'orbital_superiority',
    governmentLabel: 'Planetary Commonwealth',
    description: 'Fusion power, geodesic habitats, orbital launchports, and planetary defense arrays.',
    monumentType: 'monument_orbital_ring',
    monumentName: 'Orbital Ring & Starport',
    requirements: { pop: 42, food: 165, wood: 118, ore: 98, buildings: 10, knowledge: 2420 },
  },
};

export const EPOCH_LIST = Object.values(CIVILIZATION_AGES).sort((a, b) => a.id - b.id);

export const EPOCH_MIN_DWELL_TICKS = {
  1: 60,
  2: 180,
  3: 220,
  4: 240,
  5: 260,
  6: 270,
  7: 280,
  8: 300,
  9: 300,
};

const EPOCH_SHORT_LABELS = {
  1: 'Stone',
  2: 'Neolithic',
  3: 'Bronze',
  4: 'Classical',
  5: 'Medieval',
  6: 'Renaissance',
  7: 'Industrial',
  8: 'Atomic',
  9: 'Digital',
  10: 'Space',
};

export const EPOCH_BOOKMARKS = EPOCH_LIST.map((epoch) => ({
  id: epoch.id,
  key: epoch.key,
  name: epoch.name,
  shortLabel: EPOCH_SHORT_LABELS[epoch.id] || epoch.name.split(' ')[0],
  eraBand: epoch.eraBand,
  icon: epoch.icon,
  color: epoch.color,
  governmentLabel: epoch.governmentLabel,
  summary: epoch.description,
  description: epoch.description,
}));

export function getAgeConfigById(ageId) {
  return EPOCH_LIST.find((a) => a.id === ageId) || CIVILIZATION_AGES.STONE;
}

/**
 * Migrate legacy 7-era identifiers (schemaVersion < 2) to the 10-epoch index.
 * Legacy 1->1, 2->3, 3->4, 4->5, 5->7, 6->8, 7->8.
 */
export function migrateLegacyAgeId(legacyId) {
  const n = Number(legacyId) || 1;
  switch (n) {
    case 1: return 1;
    case 2: return 3;
    case 3: return 4;
    case 4: return 5;
    case 5: return 7;
    case 6: return 8;
    case 7: return 8;
    default: return Math.max(1, Math.min(10, n));
  }
}

export const WONDER_CATALOG = {
  ancestral_cairn: {
    key: 'ancestral_cairn',
    name: 'Stonehenge Hearth Circle',
    icon: '🪨',
    eraId: 1,
    buildingType: 'monument_cairn',
    buffKey: 'food_yield',
    buffLabel: '+15% harvest & civic resilience',
  },
  sun_monolith: {
    key: 'sun_monolith',
    name: 'Megalithic Sun Monolith',
    icon: '☀️',
    eraId: 2,
    buildingType: 'monument_sun_monolith',
    buffKey: 'seasonal_fertility',
    buffLabel: '+15% seasonal crop yield & hearth endurance',
  },
  great_lighthouse: {
    key: 'great_lighthouse',
    name: 'Great Pyramidal Shrine',
    icon: '🔺',
    eraId: 3,
    buildingType: 'monument_pyramid',
    buffKey: 'trade_yield',
    buffLabel: '+30% trade caravan & barge yield',
  },
  colosseum_champions: {
    key: 'colosseum_champions',
    name: 'Colosseum of Champions',
    icon: '🏟️',
    eraId: 4,
    buildingType: 'monument_colosseum',
    buffKey: 'combat_morale',
    buffLabel: '+15 warband morale & swift recovery',
  },
  grand_citadel: {
    key: 'grand_citadel',
    name: 'Grand Gothic Citadel',
    icon: '🏰',
    eraId: 5,
    buildingType: 'monument_citadel',
    buffKey: 'siege_defense',
    buffLabel: '+35% siege wall fortification',
  },
  grand_observatory: {
    key: 'grand_observatory',
    name: 'Grand Observatory & Arsenal',
    icon: '🔭',
    eraId: 6,
    buildingType: 'monument_observatory',
    buffKey: 'scholar_navigation',
    buffLabel: '+30% scholar knowledge & naval resilience',
  },
  grand_foundry: {
    key: 'grand_foundry',
    name: 'Grand Iron Foundry Bastion',
    icon: '⚒️',
    eraId: 7,
    buildingType: 'monument_foundry',
    buffKey: 'forge_output',
    buffLabel: '+35% armory output & metallurgy',
  },
  atomic_reactor: {
    key: 'atomic_reactor',
    name: 'Atomic Reactor & Deterrence Dome',
    icon: '⚛️',
    eraId: 8,
    buildingType: 'monument_atomic_dome',
    buffKey: 'nuclear_enrichment',
    buffLabel: '+60% enrichment, +2 max warheads & +20% air defense',
  },
  quantum_nexus: {
    key: 'quantum_nexus',
    name: 'Global Quantum Nexus',
    icon: '💠',
    eraId: 9,
    buildingType: 'monument_quantum_nexus',
    buffKey: 'quantum_compute',
    buffLabel: '+40% scholar knowledge & cyber-grid hardening',
  },
  orbital_ring: {
    key: 'orbital_ring',
    name: 'Orbital Ring & Starport',
    icon: '🛰️',
    eraId: 10,
    buildingType: 'monument_orbital_ring',
    buffKey: 'orbital_ascendancy',
    buffLabel: '+25% global production, +30% air/orbital shield',
  },
  // Legacy key kept for backward compatibility with imported v1 saves
  orbital_deterrence: {
    key: 'orbital_deterrence',
    name: 'Orbital & Atomic Deterrence Array',
    icon: '🛰️',
    eraId: 8,
    buildingType: 'monument_atomic_dome',
    buffKey: 'atomic_deterrence',
    buffLabel: '+2 max warheads, +20% air interception & fallout shielding',
  },
};

export const WONDER_BY_ERA = {
  1: WONDER_CATALOG.ancestral_cairn,
  2: WONDER_CATALOG.sun_monolith,
  3: WONDER_CATALOG.great_lighthouse,
  4: WONDER_CATALOG.colosseum_champions,
  5: WONDER_CATALOG.grand_citadel,
  6: WONDER_CATALOG.grand_observatory,
  7: WONDER_CATALOG.grand_foundry,
  8: WONDER_CATALOG.atomic_reactor,
  9: WONDER_CATALOG.quantum_nexus,
  10: WONDER_CATALOG.orbital_ring,
};

export class CivilizationAgeSystem {
  constructor(simulation) {
    this.sim = simulation;
    // Map of settlementId -> epoch + knowledge telemetry
    this.settlementAges = new Map();
    // Map of settlementId -> nuclear program state
    this.nuclearPrograms = new Map();
    // Map of settlementId -> active Cultural Wonder mega-project state
    this.wonders = new Map();
    // Map of settlementId -> Array of completed wonder keys
    this.completedWonders = new Map();
    // Map of settlementId -> Array of persistent heritage monument records across epochs
    this.heritageMonuments = new Map();
    this.lastEvaluationTick = 0;
    this._wonderDirtySeq = 0;
    this._wonderBuffCache = new Map();
    this._nuclearInfraCache = new Map();
    this._bldgMetaTick = -1;
    this._bldgMetaSeq = -1;
    this._bldgMetaLen = -1;
    this._typeStateBySid = new Map();
    this._infraCountBySid = new Map();
  }

  _invalidateCache() {
    this._wonderDirtySeq = (this._wonderDirtySeq + 1) | 0;
    this.sim?._invalidateBuildingCache?.();
  }

  _ensureBuildingMetaIndex() {
    const inTick = Boolean(this.sim?._inSimTick);
    const bSeq = this.sim?._bldgDirtySeq ?? 0;
    const allBuildings = Array.isArray(this.sim?.buildings) ? this.sim.buildings : [];
    const bLen = allBuildings.length;
    if (inTick && this._bldgMetaSeq === bSeq && this._bldgMetaLen === bLen) {
      return;
    }
    this._bldgMetaSeq = bSeq;
    this._bldgMetaLen = bLen;

    const typeStateBySid = this._typeStateBySid;
    const infraCountBySid = this._infraCountBySid;
    typeStateBySid.clear();
    infraCountBySid.clear();

    const seenBySid = new Map();
    const inspect = (b, sidHint = null) => {
      if (!b) return;
      const sid = b.settlementId != null ? b.settlementId : sidHint;
      if (sid == null) return;
      if (sidHint != null && b.settlementId != null && b.settlementId !== sidHint) return;
      let seen = seenBySid.get(sid);
      if (!seen) {
        seen = new Set();
        seenBySid.set(sid, seen);
      }
      if (b.id != null) {
        if (seen.has(b.id)) return;
        seen.add(b.id);
      }
      const bt = b.buildingType || b.type;
      if (!bt) return;

      let ts = typeStateBySid.get(sid);
      if (!ts) {
        ts = new Map();
        typeStateBySid.set(sid, ts);
      }
      let st = ts.get(bt);
      if (!st) {
        st = { any: false, intact: false };
        ts.set(bt, st);
      }
      st.any = true;
      const aliveB = !b.isRuined && (b.health === undefined || b.health > 0);
      if (aliveB) {
        st.intact = true;
        if (b.complete || (b.constructionProgress || 0) >= 100) {
          let ic = infraCountBySid.get(sid);
          if (!ic) {
            ic = { factory: 0, lab: 0, plant: 0, silo: 0, radar: 0, fusion: 0, dataHub: 0 };
            infraCountBySid.set(sid, ic);
          }
          if (bt === 'factory') ic.factory++;
          else if (bt === 'research_lab') ic.lab++;
          else if (bt === 'fusion_lab') { ic.lab++; ic.fusion++; }
          else if (bt === 'nuclear_plant') ic.plant++;
          else if (bt === 'missile_silo') ic.silo++;
          else if (bt === 'radar_station') ic.radar++;
          else if (bt === 'data_hub') ic.dataHub++;
        }
      }
    };

    const settlements = this.sim?.settlementSystem?.settlements;
    if (settlements) {
      for (const [sid, s] of settlements) {
        if (Array.isArray(s?.buildings)) {
          for (let i = 0; i < s.buildings.length; i++) inspect(s.buildings[i], sid);
        }
      }
    }
    for (let i = 0; i < bLen; i++) inspect(allBuildings[i], null);
  }

  getNuclearProgram(settlementId) {
    let prog = this.nuclearPrograms.get(settlementId);
    if (!prog) {
      prog = {
        unlocked: false,
        progress: 0,
        warheads: 0,
        maxWarheads: 3,
        totalStrikes: 0,
        lastStrikeTick: -999,
        doctrine: 'deterrence',
        deterrenceDisruptedUntil: 0,
        deterrenceDisruptedReason: null,
        sabotagedSilosCount: 0,
      };
      this.nuclearPrograms.set(settlementId, prog);
    }
    if (prog.deterrenceDisruptedUntil == null) prog.deterrenceDisruptedUntil = 0;
    if (prog.deterrenceDisruptedReason === undefined) prog.deterrenceDisruptedReason = null;
    if (prog.sabotagedSilosCount == null) prog.sabotagedSilosCount = 0;
    return prog;
  }

  getSettlementAge(settlementId) {
    let data = this.settlementAges.get(settlementId);
    if (!data) {
      data = {
        ageId: 1,
        ageName: CIVILIZATION_AGES.STONE.name,
        icon: CIVILIZATION_AGES.STONE.icon,
        color: CIVILIZATION_AGES.STONE.color,
        advancedAtTick: 0,
        monumentBuilt: false,
        monumentBuildingId: null,
        knowledgePoints: 0,
        knowledgePerDay: 0,
        scholarCount: 0,
        scholarFocus: false,
        knowledgeSources: { base: 0, scholars: 0, buildings: 0, multiplier: 1.0 },
      };
      this.settlementAges.set(settlementId, data);
    }
    if (typeof data.knowledgePoints !== 'number' || Number.isNaN(data.knowledgePoints)) {
      data.knowledgePoints = 0;
    }
    if (typeof data.knowledgePerDay !== 'number' || Number.isNaN(data.knowledgePerDay)) {
      data.knowledgePerDay = 0;
    }
    if (typeof data.scholarCount !== 'number') data.scholarCount = 0;
    if (typeof data.scholarFocus !== 'boolean') data.scholarFocus = false;
    if (!data.knowledgeSources) {
      data.knowledgeSources = { base: 0, scholars: 0, buildings: 0, multiplier: 1.0 };
    }
    return data;
  }

  setScholarFocus(settlementId, enabled) {
    const data = this.getSettlementAge(settlementId);
    data.scholarFocus = Boolean(enabled);
    return data;
  }

  grantKnowledge(settlementId, amount) {
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    const data = this.getSettlementAge(settlementId);
    data.knowledgePoints = (data.knowledgePoints || 0) + amount;
    return data.knowledgePoints;
  }

  setSettlementAge(settlementId, ageId, unlockNuclear = false) {
    const data = this.getSettlementAge(settlementId);
    const clampedId = Math.max(1, Math.min(10, Number(ageId) || 1));
    const ageConfig = getAgeConfigById(clampedId);
    data.ageId = ageConfig.id;
    data.ageName = ageConfig.name;
    data.icon = ageConfig.icon;
    data.color = ageConfig.color;
    data.advancedAtTick = this.sim?.clock?.tick ?? 0;
    data.knowledgePoints = Math.max(data.knowledgePoints || 0, ageConfig.requirements?.knowledge || 0);
    if (data.ageId >= 8 && unlockNuclear) {
      const prog = this.getNuclearProgram(settlementId);
      prog.unlocked = true;
      prog.maxWarheads = Math.max(prog.maxWarheads || 3, data.ageId >= 8 ? 5 : 3);
    }
    this.sim?.governanceSystem?.onSettlementEpochChanged?.(settlementId, ageConfig.id, { autoAdopt: true });
    return data;
  }

  inheritParentEpoch(colonyId, parentEpochId, { fraction = 0.5 } = {}) {
    const pEpoch = Math.max(1, Math.min(10, Number(parentEpochId) || 1));
    const inherited = Math.max(1, Math.min(10, Math.floor(pEpoch * fraction)));
    if (inherited <= 1) return this.getSettlementAge(colonyId);
    const data = this.setSettlementAge(colonyId, inherited, inherited >= 8);
    const ageCfg = getAgeConfigById(inherited);
    if (ageCfg?.requirements?.knowledge) {
      data.knowledgePoints = Math.max(data.knowledgePoints || 0, Math.round(ageCfg.requirements.knowledge));
    }
    return data;
  }

  getEraCombatDoctrine(settlementId) {
    const data = this.getSettlementAge(settlementId);
    const ageObj = getAgeConfigById(data.ageId);
    return {
      ageId: ageObj.id,
      ageName: ageObj.name,
      doctrine: ageObj.doctrine || 'skirmish',
    };
  }

  getDominantAge() {
    if (!this.sim || !this.sim.settlementSystem || this.settlementAges.size === 0) {
      return {
        id: CIVILIZATION_AGES.STONE.id,
        name: CIVILIZATION_AGES.STONE.name,
        icon: CIVILIZATION_AGES.STONE.icon,
        color: CIVILIZATION_AGES.STONE.color,
        eraBand: CIVILIZATION_AGES.STONE.eraBand,
      };
    }

    let highestAgeId = 1;
    let dominantAgeObj = CIVILIZATION_AGES.STONE;

    for (const data of this.settlementAges.values()) {
      if (data.ageId > highestAgeId) {
        highestAgeId = data.ageId;
        dominantAgeObj = getAgeConfigById(data.ageId);
      }
    }

    return {
      id: dominantAgeObj.id,
      name: dominantAgeObj.name,
      icon: dominantAgeObj.icon,
      color: dominantAgeObj.color,
      eraBand: dominantAgeObj.eraBand,
    };
  }

  getWonderState(settlementId) {
    return this.wonders.get(settlementId) || null;
  }

  getCompletedWonders(settlementId) {
    return this.completedWonders.get(settlementId) || [];
  }

  getWonderBuffs(settlementId) {
    const inTick = Boolean(this.sim?._inSimTick);
    const bSeq = this.sim?._bldgDirtySeq ?? 0;
    const bLen = Array.isArray(this.sim?.buildings) ? this.sim.buildings.length : 0;
    const wSeq = this._wonderDirtySeq;
    const cached = this._wonderBuffCache.get(settlementId);
    if (inTick && cached && cached.bSeq === bSeq && cached.bLen === bLen && cached.wSeq === wSeq) {
      return cached.value;
    }

    const completed = this.getCompletedWonders(settlementId);
    const active = this.getWonderState(settlementId);
    const candidateKeys = new Set(completed);
    if (active && active.complete) candidateKeys.add(active.key);

    this._ensureBuildingMetaIndex();
    const typeState = this._typeStateBySid.get(settlementId);

    const keys = new Set();
    for (const k of candidateKeys) {
      const def = WONDER_CATALOG[k];
      if (def?.buildingType && typeState) {
        const st = typeState.get(def.buildingType);
        if (st && st.any && !st.intact) continue;
      }
      keys.add(k);
    }

    const value = {
      tradeMultiplier: keys.has('great_lighthouse') ? 1.3 : 1.0,
      moraleBonus: keys.has('colosseum_champions') ? 15 : 0,
      defenseMultiplier: keys.has('grand_citadel') ? 1.35 : 1.0,
      forgeMultiplier: (keys.has('grand_foundry') ? 1.35 : 1.0) * (keys.has('orbital_ring') ? 1.25 : 1.0),
      nuclearEnrichMultiplier: keys.has('atomic_reactor') ? 1.6 : 1.0,
      foodMultiplier: (keys.has('ancestral_cairn') ? 1.15 : 1.0) * (keys.has('sun_monolith') ? 1.15 : 1.0),
      knowledgeMultiplier: (keys.has('grand_observatory') ? 1.3 : 1.0) * (keys.has('quantum_nexus') ? 1.4 : 1.0),
      maxWarheadsBonus: (keys.has('orbital_deterrence') || keys.has('atomic_reactor')) ? 2 : 0,
      airDefenseBonus: (keys.has('orbital_deterrence') || keys.has('atomic_reactor') ? 0.2 : 0) + (keys.has('orbital_ring') ? 0.3 : 0),
      cyberShieldBonus: keys.has('quantum_nexus') ? 0.45 : 0,
      orbitalShieldBonus: keys.has('orbital_ring') ? 0.5 : 0,
      completedKeys: Array.from(keys),
    };
    this._wonderBuffCache.set(settlementId, { bSeq, bLen, wSeq, value });
    return value;
  }

  _collectSettlementBuildings(settlementId) {
    const settlement = this.sim?.settlementSystem?.settlements?.get(settlementId);
    const seen = new Set();
    const out = [];
    const pushList = (list) => {
      if (!Array.isArray(list)) return;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (!b || seen.has(b.id)) continue;
        if (b.settlementId != null && b.settlementId !== settlementId) continue;
        seen.add(b.id);
        out.push(b);
      }
    };
    pushList(settlement?.buildings);
    pushList(this.sim?.buildings);
    return out;
  }

  _destroyBuildingBySabotage(b, tick, attackerSettlementId = null) {
    if (!b || b.isRuined) return false;
    if (typeof b.applyDamage === 'function') {
      b.applyDamage(99999, { cause: 'sabotage', tick, allowDestruction: true, attackerSettlementId });
    } else {
      b.health = 0;
      b.isRuined = true;
      b.ruinedAtTick = tick;
      b.sabotagedAtTick = tick;
      b.destroyedByCause = 'sabotage';
      if (attackerSettlementId != null) b.sabotagedBy = attackerSettlementId;
    }
    this._invalidateCache();
    if (this.sim?.world?.scorchTile && b.x != null && b.y != null) {
      this.sim.world.scorchTile(Math.floor(b.x), Math.floor(b.y), 210);
    }
    this.sim?.eventBus?.emit('building_destroyed', {
      building: b,
      buildingId: b.id,
      buildingType: b.buildingType || b.type,
      settlementId: b.settlementId,
      attackerSettlementId,
      cause: 'sabotage',
      x: b.x,
      y: b.y,
      tick,
    });
    return true;
  }

  /**
   * Sabotage a settlement's nuclear silos, deterrence command, nuclear plants,
   * radar shields, or Atomic Deterrence Dome.
   */
  sabotageNuclearInfrastructure(settlementId, { tick = null, attackerSettlementId = null, mode = 'full' } = {}) {
    const now = tick ?? (this.sim?.clock?.tick ?? 0);
    const prog = this.getNuclearProgram(settlementId);
    const blds = this._collectSettlementBuildings(settlementId).filter(
      (b) => !b.isRuined && (b.health === undefined || b.health > 0)
    );

    const priority = mode === 'warhead_only'
      ? ['missile_silo', 'nuclear_plant', 'radar_station']
      : ['missile_silo', 'nuclear_plant', 'monument_atomic_dome', 'radar_station', 'fusion_lab', 'factory', 'research_lab'];

    let victim = null;
    for (const targetType of priority) {
      victim = blds.find((b) => (b.buildingType || b.type) === targetType);
      if (victim) break;
    }

    let destroyedStructure = null;
    let warheadsLost = 0;

    if (victim) {
      const vt = victim.buildingType || victim.type;
      if (mode === 'warhead_only') {
        // Damage silo or bunker without altering warhead exact-decrement contract
        if (typeof victim.applyDamage === 'function') {
          victim.applyDamage(Math.round((victim.maxHealth || 260) * 0.6), { cause: 'sabotage', tick: now, attackerSettlementId });
        } else {
          victim.health = Math.max(0, (victim.health ?? 260) - 150);
          if (victim.health === 0) {
            victim.isRuined = true;
            victim.ruinedAtTick = now;
            victim.destroyedByCause = 'sabotage';
          }
        }
        if (victim.isRuined) {
          destroyedStructure = victim;
          this._invalidateCache();
        }
      } else {
        this._destroyBuildingBySabotage(victim, now, attackerSettlementId);
        destroyedStructure = victim;
        prog.sabotagedSilosCount = (prog.sabotagedSilosCount || 0) + 1;
        if (vt === 'monument_atomic_dome') {
          this.revokeWonderByBuildingType(settlementId, vt, now);
        }
      }
    }
    this._wonderDirtySeq = (this._wonderDirtySeq + 1) | 0;

    if (mode !== 'warhead_only') {
      const before = prog.warheads || 0;
      const toDestroy = before >= 2 ? 2 : before;
      prog.warheads = Math.max(0, before - toDestroy);
      warheadsLost = before - prog.warheads;
      prog.progress = 0;
      prog.deterrenceDisruptedUntil = Math.max(prog.deterrenceDisruptedUntil || 0, now + 360);
      prog.deterrenceDisruptedReason = destroyedStructure
        ? `${(destroyedStructure.buildingType || 'silo').replace(/_/g, ' ')} sabotaged`
        : 'Nuclear launch grid & deterrence codes sabotaged';
    } else {
      prog.deterrenceDisruptedUntil = Math.max(prog.deterrenceDisruptedUntil || 0, now + 180);
      prog.deterrenceDisruptedReason = 'Warhead bunkers infiltrated & disarmed';
    }

    const settlement = this.sim?.settlementSystem?.settlements?.get(settlementId);
    if (this.sim?.warfareSystem?.combatEffects && settlement?.center && this.sim.warfareSystem.combatEffects.length < 44) {
      this.sim.warfareSystem.combatEffects.push({
        x: destroyedStructure?.x ?? settlement.center.x,
        y: destroyedStructure?.y ?? settlement.center.y,
        type: 'explosion',
        label: '☢️ Sabotaged!',
        duration: 34,
      });
    }

    this.sim?.eventBus?.emit('NUCLEAR_DETERRENCE_SABOTAGED', {
      settlementId,
      settlementName: settlement?.name || `Settlement #${settlementId}`,
      attackerSettlementId,
      destroyedBuildingId: destroyedStructure?.id ?? null,
      destroyedBuildingType: destroyedStructure?.buildingType ?? null,
      warheadsLost,
      deterrenceDisruptedUntil: prog.deterrenceDisruptedUntil,
      tick: now,
    });

    return {
      destroyedStructure,
      warheadsLost,
      deterrenceDisruptedUntil: prog.deterrenceDisruptedUntil,
      deterrenceDisruptedReason: prog.deterrenceDisruptedReason,
    };
  }

  revokeWonderByBuildingType(settlementId, buildingType, tick = null) {
    const now = tick ?? (this.sim?.clock?.tick ?? 0);
    const matchingKeys = Object.values(WONDER_CATALOG)
      .filter((w) => w.buildingType === buildingType)
      .map((w) => w.key);

    const completed = this.completedWonders.get(settlementId) || [];
    const revoked = [];
    if (completed.length > 0 && matchingKeys.length > 0) {
      const remaining = completed.filter((k) => {
        if (matchingKeys.includes(k)) {
          revoked.push(k);
          return false;
        }
        return true;
      });
      this.completedWonders.set(settlementId, remaining);
    }

    const active = this.wonders.get(settlementId);
    if (active && (matchingKeys.includes(active.key) || active.buildingType === buildingType)) {
      if (active.complete && !revoked.includes(active.key)) revoked.push(active.key);
      active.complete = false;
      active.stage = 1;
      active.progress = 0;
      active.sabotagedAtTick = now;
    }
    if (revoked.length > 0 || active) {
      this._wonderDirtySeq = (this._wonderDirtySeq + 1) | 0;
    }
    return revoked;
  }

  /**
   * Sabotage an enemy settlement's Great Wonders, Heritage Monuments, or flagship complexes
   * (Castle, Fusion Lab, Data Hub, Research Lab, Academy, Bank), stripping their power.
   */
  sabotageWonderOrMonument(settlementId, { tick = null, attackerSettlementId = null } = {}) {
    const now = tick ?? (this.sim?.clock?.tick ?? 0);
    const settlement = this.sim?.settlementSystem?.settlements?.get(settlementId);
    const blds = this._collectSettlementBuildings(settlementId).filter(
      (b) => !b.isRuined && (b.health === undefined || b.health > 0)
    );

    const monuments = blds
      .filter((b) => (typeof b.isMonument === 'function' && b.isMonument()) || String(b.buildingType || '').startsWith('monument_'))
      .sort((a, b) => ((b.builtInEra || 1) - (a.builtInEra || 1)) || (b.id - a.id));

    const greatComplexTypes = ['fusion_lab', 'data_hub', 'missile_silo', 'nuclear_plant', 'radar_station', 'castle', 'research_lab', 'academy', 'bank'];
    let victim = monuments[0] || null;
    if (!victim) {
      for (const gt of greatComplexTypes) {
        victim = blds.find((b) => (b.buildingType || b.type) === gt);
        if (victim) break;
      }
    }

    let victimName = null;
    let victimType = null;
    let revokedWonder = null;

    if (victim) {
      victimType = victim.buildingType || victim.type;
      victimName = victim.customName || getAgeConfigById(victim.builtInEra || 1)?.monumentName || victimType.replace(/_/g, ' ');
      this._destroyBuildingBySabotage(victim, now, attackerSettlementId);
      const revoked = this.revokeWonderByBuildingType(settlementId, victimType, now);
      if (revoked.length > 0) {
        revokedWonder = WONDER_CATALOG[revoked[0]] || null;
      }
      if (victimType === 'monument_atomic_dome' || victimType === 'missile_silo' || victimType === 'nuclear_plant') {
        const prog = this.getNuclearProgram(settlementId);
        prog.deterrenceDisruptedUntil = Math.max(prog.deterrenceDisruptedUntil || 0, now + 240);
        prog.deterrenceDisruptedReason = `${victimName} destroyed by saboteurs`;
      }
    }

    // Even if no physical monument existed yet, strike the active/completed Wonder state directly
    const activeWonder = this.wonders.get(settlementId);
    const completedList = this.completedWonders.get(settlementId) || [];
    if (!revokedWonder) {
      if (activeWonder) {
        revokedWonder = WONDER_CATALOG[activeWonder.key] || activeWonder;
        if (activeWonder.complete && completedList.includes(activeWonder.key)) {
          this.completedWonders.set(settlementId, completedList.filter((k) => k !== activeWonder.key));
        }
        activeWonder.complete = false;
        activeWonder.stage = 1;
        activeWonder.progress = 0;
        activeWonder.sabotagedAtTick = now;
      } else if (completedList.length > 0) {
        const removedKey = completedList.pop();
        this.completedWonders.set(settlementId, completedList);
        revokedWonder = WONDER_CATALOG[removedKey] || { key: removedKey, name: removedKey };
      }
    }

    this._wonderDirtySeq = (this._wonderDirtySeq + 1) | 0;
    if (settlement?.culture) {
      settlement.culture.culturalRenown = Math.max(0, (settlement.culture.culturalRenown || 10) - 8);
    }

    if (this.sim?.warfareSystem?.combatEffects && settlement?.center && this.sim.warfareSystem.combatEffects.length < 44) {
      this.sim.warfareSystem.combatEffects.push({
        x: victim?.x ?? settlement.center.x,
        y: victim?.y ?? settlement.center.y,
        type: 'explosion',
        label: '🏛️ Wonder Ruined!',
        duration: 36,
      });
    }

    const label = victimName || revokedWonder?.name || 'Grand Monument';
    this.sim?.eventBus?.emit('WONDER_SABOTAGED', {
      settlementId,
      settlementName: settlement?.name || `Settlement #${settlementId}`,
      attackerSettlementId,
      buildingId: victim?.id ?? null,
      buildingType: victimType,
      wonderKey: revokedWonder?.key ?? null,
      wonderName: label,
      x: victim?.x ?? settlement?.center?.x ?? null,
      y: victim?.y ?? settlement?.center?.y ?? null,
      tick: now,
    });

    return {
      destroyedStructure: victim,
      label,
      buildingType: victimType,
      revokedWonder,
    };
  }

  registerHeritageMonument(settlementId, building, eraId = null, eraName = null, tick = null) {
    if (settlementId == null || !building) return null;
    const resolvedEraId = eraId ?? building.builtInEra ?? this.getSettlementAge(settlementId)?.ageId ?? 1;
    const ageObj = getAgeConfigById(resolvedEraId);
    let list = this.heritageMonuments.get(settlementId);
    if (!list) {
      list = [];
      this.heritageMonuments.set(settlementId, list);
    }
    const existing = list.find((m) => m.buildingId === building.id);
    if (existing) {
      existing.name = building.customName || existing.name;
      return existing;
    }
    const entry = {
      buildingId: building.id,
      eraId: resolvedEraId,
      eraName: eraName || ageObj.name,
      icon: ageObj.icon,
      buildingType: building.buildingType,
      name: building.customName || ageObj.monumentName || 'Monument Landmark',
      builtTick: tick ?? (this.sim?.clock?.tick ?? 0),
    };
    list.push(entry);
    return entry;
  }

  getHeritageMonuments(settlementId) {
    const currentEra = this.getSettlementAge(settlementId)?.ageId || 1;
    const records = this.heritageMonuments.get(settlementId) || [];
    const seenIds = new Set();
    const result = [];
    const allBuildings = Array.isArray(this.sim?.buildings) ? this.sim.buildings : [];

    for (const rec of records) {
      if (!rec || seenIds.has(rec.buildingId)) continue;
      seenIds.add(rec.buildingId);
      const b = allBuildings.find((x) => x && x.id === rec.buildingId);
      const bEra = b?.builtInEra ?? rec.eraId ?? 1;
      const ageObj = getAgeConfigById(bEra);
      const intact = b ? !b.isRuined : false;
      result.push({
        buildingId: rec.buildingId,
        eraId: bEra,
        eraName: rec.eraName || ageObj?.name || `Epoch ${bEra}`,
        icon: rec.icon || ageObj?.icon || '🏛️',
        buildingType: b?.buildingType || rec.buildingType,
        name: b?.customName || rec.name,
        complete: b ? Boolean(b.complete) : false,
        intact,
        health: b ? Math.round(b.health ?? 0) : 0,
        maxHealth: b ? Math.round(b.maxHealth ?? 500) : 500,
        level: b?.level || 1,
        survivedEras: Math.max(0, currentEra - bEra),
        survivedToModern: currentEra >= 8 && bEra <= 5 && intact,
      });
    }

    for (const b of allBuildings) {
      if (!b || b.settlementId !== settlementId || seenIds.has(b.id)) continue;
      const isMon = (typeof b.isMonument === 'function' && b.isMonument()) || String(b.buildingType || '').startsWith('monument_');
      if (!isMon) continue;
      seenIds.add(b.id);
      const bEra = b.builtInEra ?? 1;
      const ageObj = getAgeConfigById(bEra);
      const intact = !b.isRuined;
      result.push({
        buildingId: b.id,
        eraId: bEra,
        eraName: ageObj?.name || `Epoch ${bEra}`,
        icon: ageObj?.icon || '🏛️',
        buildingType: b.buildingType,
        name: b.customName || ageObj?.monumentName || b.buildingType,
        complete: Boolean(b.complete),
        intact,
        health: Math.round(b.health ?? 0),
        maxHealth: Math.round(b.maxHealth ?? 500),
        level: b.level || 1,
        survivedEras: Math.max(0, currentEra - bEra),
        survivedToModern: currentEra >= 8 && bEra <= 5 && intact,
      });
    }

    result.sort((a, b) => (a.eraId - b.eraId) || (a.buildingId - b.buildingId));
    return result;
  }

  commissionWonder(settlementId, wonderKey = null, tick = null) {
    const s = this.sim?.settlementSystem?.settlements?.get(settlementId);
    if (!s || s.ruined) return null;
    const now = tick ?? (this.sim?.clock?.tick ?? 0);
    const ageId = this.getSettlementAge(settlementId).ageId || 1;
    const def = (wonderKey && WONDER_CATALOG[wonderKey]) ? WONDER_CATALOG[wonderKey] : (WONDER_BY_ERA[ageId] || WONDER_CATALOG.great_lighthouse);
    const existing = this.wonders.get(settlementId);
    if (existing && existing.key === def.key && !existing.complete) {
      return existing;
    }
    const wonder = {
      key: def.key,
      name: def.name,
      icon: def.icon,
      eraId: def.eraId,
      buildingType: def.buildingType,
      buffKey: def.buffKey,
      buffLabel: def.buffLabel,
      stage: 1,
      maxStage: 3,
      progress: 0,
      complete: false,
      startedAtTick: now,
      completedAtTick: null,
      buildingId: this.getSettlementAge(settlementId).monumentBuildingId || null,
    };
    this.wonders.set(settlementId, wonder);
    this.sim?.eventBus?.emit('WONDER_SURVEYED', {
      settlementId,
      settlementName: s.name,
      wonderKey: wonder.key,
      wonderName: wonder.name,
      buffLabel: wonder.buffLabel,
      stage: 1,
      tick: now,
    });
    return wonder;
  }

  advanceWonderProgress(settlementId, delta = 12, tick = null) {
    const s = this.sim?.settlementSystem?.settlements?.get(settlementId);
    if (!s || s.ruined) return null;
    const now = tick ?? (this.sim?.clock?.tick ?? 0);
    let wonder = this.wonders.get(settlementId);
    if (!wonder) {
      wonder = this.commissionWonder(settlementId, null, now);
    }
    if (!wonder || wonder.complete) return wonder;

    const masonsMult = this.sim?.espionageSystem?.getConstructionMultiplier?.(settlementId) || 1.0;
    const govMod = this.sim?.governanceSystem?.getSettlementModifiers?.(settlementId)?.wonderMult || 1.0;
    wonder.progress += Math.max(1, Math.round(delta * masonsMult * govMod));

    while (wonder.progress >= 100 && !wonder.complete) {
      wonder.progress -= 100;
      if (wonder.stage < wonder.maxStage) {
        wonder.stage += 1;
        this.sim?.eventBus?.emit('WONDER_STAGE_COMPLETED', {
          settlementId,
          settlementName: s.name,
          wonderKey: wonder.key,
          wonderName: wonder.name,
          stage: wonder.stage,
          maxStage: wonder.maxStage,
          tick: now,
        });
      } else {
        wonder.progress = 100;
        wonder.complete = true;
        wonder.completedAtTick = now;
        const list = this.completedWonders.get(settlementId) || [];
        if (!list.includes(wonder.key)) {
          list.push(wonder.key);
          this.completedWonders.set(settlementId, list);
        }
        if (wonder.buildingId && Array.isArray(this.sim?.buildings)) {
          const b = this.sim.buildings.find((x) => x && x.id === wonder.buildingId);
          if (b) {
            const wasComplete = b.complete === true;
            b.complete = true;
            b.isComplete = true;
            b.constructionProgress = 100;
            b.customName = wonder.name;
            if (!wasComplete) {
              if (!s.stats) s.stats = { births: 0, deaths: 0, buildingsBuilt: 0, warsFought: 0, battlesWon: 0, peakPopulation: s.population || 0 };
              s.stats.buildingsBuilt = (s.stats.buildingsBuilt || 0) + 1;
            }
          }
        }
        this._invalidateCache();
        this.sim?.eventBus?.emit('WONDER_COMPLETED', {
          settlementId,
          settlementName: s.name,
          wonderKey: wonder.key,
          wonderName: wonder.name,
          buffLabel: wonder.buffLabel,
          tick: now,
        });
        if (this.sim?.diplomacySystem?.recordDiplomaticEvent) {
          this.sim.diplomacySystem.recordDiplomaticEvent({
            tick: now,
            type: 'wonder',
            outcome: 'completed',
            title: `${wonder.icon} Wonder Completed: ${wonder.name}`,
            what: `${s.name} finished Stage 3 of ${wonder.name}, unlocking ${wonder.buffLabel}.`,
            why: 'Multi-stage civic labor and guild engineering reached completion.',
            drivers: [`Buff Active: ${wonder.buffLabel}`, `Settlement Pop ${s.population || 0}`],
            actors: [settlementId],
            actorNames: [s.name],
            x: s.center?.x ?? null,
            y: s.center?.y ?? null,
          });
        }
      }
    }
    return wonder;
  }

  getNextEpochRequirements(settlementId) {
    const data = this.getSettlementAge(settlementId);
    const settlement = this.sim?.settlementSystem?.settlements?.get(settlementId);
    if (data.ageId >= 10) {
      return {
        nextAge: null,
        isMaxEpoch: true,
        knowledgeCurrent: Math.round(data.knowledgePoints || 0),
        knowledgeTarget: CIVILIZATION_AGES.SPACE.requirements.knowledge,
        knowledgePerDay: data.knowledgePerDay || 0,
        civicReady: true,
        knowledgeReady: true,
      };
    }

    const nextAge = getAgeConfigById(data.ageId + 1);
    const req = nextAge.requirements;
    const pop = settlement?.population || settlement?.agentIds?.size || 0;
    const stock = settlement?.stockpile || { food: 0, wood: 0, ore: 0 };
    const totalFood = (stock.food || 0) + (stock.bread || 0);
    const totalWood = (stock.wood || 0) + (stock.plank || 0);
    const totalOre = (stock.ore || 0) + (stock.iron_ingot || 0);
    const buildingsCount = settlement?.buildings ? settlement.buildings.filter((b) => b.complete && !b.isRuined).length : 0;
    const workshopCount = settlement?.buildings ? settlement.buildings.filter((b) => b.complete && !b.isRuined && b.buildingType === 'workshop').length : 0;

    const libBonus = this.sim?.getSettlementBuildingBonus?.(settlementId, 'library') || { maxLevel: 0, power: 0 };
    const labBonus = this.sim?.getSettlementBuildingBonus?.(settlementId, 'research_lab') || { maxLevel: 0, power: 0 };
    const researchCostMult = Math.max(0.7, 1 - Math.min(0.2, libBonus.power * 0.08) - Math.min(0.1, labBonus.power * 0.05));
    const effectiveBuildings = buildingsCount + (libBonus.maxLevel >= 2 ? 1 : 0);

    const reqFood = Math.round((req.food || 0) * researchCostMult);
    const reqWood = Math.round((req.wood || 0) * researchCostMult);
    const reqOre = Math.round((req.ore || 0) * researchCostMult);
    const reqBuildings = req.buildings || 0;
    const reqWorkshops = req.workshops || 0;
    const reqKnowledge = req.knowledge || 0;

    const civicReady =
      pop >= (req.pop || 0) &&
      totalFood >= reqFood &&
      totalWood >= reqWood &&
      totalOre >= reqOre &&
      effectiveBuildings >= reqBuildings &&
      workshopCount >= reqWorkshops;

    const knowledgeCurrent = Math.round(data.knowledgePoints || 0);
    const knowledgeReady = knowledgeCurrent >= reqKnowledge;
    const minDwell = EPOCH_MIN_DWELL_TICKS[data.ageId] || 0;
    const tickNow = this.sim?.clock?.tick ?? 0;
    const elapsedInEpoch = Math.max(0, tickNow - (data.advancedAtTick || 0));
    const dwellTicksRemaining = Math.max(0, minDwell - elapsedInEpoch);
    const dwellReady = dwellTicksRemaining === 0;

    return {
      nextAge: { id: nextAge.id, name: nextAge.name, icon: nextAge.icon, color: nextAge.color },
      isMaxEpoch: false,
      popCurrent: pop,
      popTarget: req.pop || 0,
      foodCurrent: Math.round(totalFood),
      foodTarget: reqFood,
      woodCurrent: Math.round(totalWood),
      woodTarget: reqWood,
      oreCurrent: Math.round(totalOre),
      oreTarget: reqOre,
      buildingsCurrent: effectiveBuildings,
      buildingsTarget: reqBuildings,
      workshopsCurrent: workshopCount,
      workshopsTarget: reqWorkshops,
      knowledgeCurrent,
      knowledgeTarget: reqKnowledge,
      knowledgePerDay: data.knowledgePerDay || 0,
      civicReady,
      knowledgeReady,
      dwellTicksRemaining,
      dwellReady,
    };
  }

  getSettlementAgeSummary(settlementId) {
    const data = this.getSettlementAge(settlementId);
    const ageConfig = getAgeConfigById(data.ageId);

    let monumentName = ageConfig.monumentName;
    let monumentProgress = 0;
    let hasMonument = false;

    if (data.monumentBuildingId && this.sim.buildings) {
      const b = this.sim.buildings.find((x) => x.id === data.monumentBuildingId);
      if (b) {
        monumentName = b.customName || monumentName;
        monumentProgress = Math.round(b.constructionProgress || 0);
        hasMonument = !!b.complete;
      }
    }

    const nuclearProgram = this.getNuclearProgram(settlementId);
    const nuclearInfra = this.getNuclearInfrastructureStatus(settlementId);
    const wonder = this.getWonderState(settlementId);
    const wonderBuffs = this.getWonderBuffs(settlementId);
    const heritageMonuments = this.getHeritageMonuments(settlementId);
    const nextRequirements = this.getNextEpochRequirements(settlementId);

    return {
      id: ageConfig.id,
      key: ageConfig.key,
      name: ageConfig.name,
      eraBand: ageConfig.eraBand,
      icon: ageConfig.icon,
      color: ageConfig.color,
      doctrine: ageConfig.doctrine,
      description: ageConfig.description,
      monumentName,
      monumentProgress,
      hasMonument,
      heritageMonuments,
      nuclearProgram: { ...nuclearProgram, infra: nuclearInfra },
      nuclearInfra,
      wonder: wonder ? { ...wonder } : null,
      wonderBuffs,
      knowledgePoints: Math.round(data.knowledgePoints || 0),
      knowledgePerDay: data.knowledgePerDay || 0,
      scholarCount: data.scholarCount || 0,
      scholarFocus: Boolean(data.scholarFocus),
      knowledgeSources: data.knowledgeSources || { base: 0, scholars: 0, buildings: 0, multiplier: 1.0 },
      nextRequirements,
    };
  }

  getNuclearInfrastructureStatus(settlementId) {
    const inTick = Boolean(this.sim?._inSimTick);
    const tickNow = this.sim?.clock?.tick ?? 0;
    const bSeq = this.sim?._bldgDirtySeq ?? 0;
    const bLen = Array.isArray(this.sim?.buildings) ? this.sim.buildings.length : 0;
    const wSeq = this._wonderDirtySeq;
    const prog = this.getNuclearProgram(settlementId);
    const disruptedUntil = prog.deterrenceDisruptedUntil || 0;
    const isDisrupted = disruptedUntil > tickNow;
    const cached = this._nuclearInfraCache.get(settlementId);
    if (inTick && cached && cached.bSeq === bSeq && cached.bLen === bLen &&
        cached.wSeq === wSeq && cached.disruptedUntil === disruptedUntil && cached.isDisrupted === isDisrupted) {
      return cached.value;
    }

    this._ensureBuildingMetaIndex();
    const ic = this._infraCountBySid.get(settlementId);
    const factoryCount = ic ? ic.factory : 0;
    const labCount = ic ? ic.lab : 0;
    const plantCount = ic ? ic.plant : 0;
    const siloCount = ic ? ic.silo : 0;
    const radarCount = ic ? ic.radar : 0;
    const fusionCount = ic ? ic.fusion : 0;
    const dataHubCount = ic ? ic.dataHub : 0;

    const deterrenceDisrupted = disruptedUntil > tickNow;
    const hasReactorWonder = this.getWonderBuffs(settlementId).completedKeys.includes('atomic_reactor');
    const hasFactory = factoryCount > 0;
    const hasResearchLab = labCount > 0;
    const hasNuclearPlant = plantCount > 0 || hasReactorWonder;
    const hasMissileSilo = siloCount > 0;
    const hasRadar = radarCount > 0;
    const canEnrich = !deterrenceDisrupted && hasFactory && hasNuclearPlant;
    const canLaunch = !deterrenceDisrupted && hasNuclearPlant && (hasMissileSilo || hasFactory);

    const value = {
      hasFactory,
      hasResearchLab,
      hasNuclearPlant,
      hasMissileSilo,
      hasRadar,
      deterrenceDisrupted,
      deterrenceDisruptedUntil: disruptedUntil,
      deterrenceDisruptedReason: prog.deterrenceDisruptedReason || null,
      factoryCount,
      labCount,
      plantCount,
      siloCount,
      radarCount,
      fusionCount,
      dataHubCount,
      canEnrich,
      canLaunch,
    };
    this._nuclearInfraCache.set(settlementId, { bSeq, bLen, wSeq, disruptedUntil, isDisrupted: deterrenceDisrupted, value });
    return value;
  }

  _computeScholarStep(settlementId, settlement, current, dominantAgeId = 1) {
    const pop = settlement.population || settlement.agentIds?.size || 0;
    let scholarCount = 0;
    if (settlement.agentIds && typeof this.sim._agentById === 'function') {
      for (const aid of settlement.agentIds) {
        const a = this.sim._agentById(aid);
        if (a && a.alive && (a.job === 'scholar' || a.job === 'priest')) {
          scholarCount++;
        }
      }
    }

    const shrineBonus = this.sim.getSettlementBuildingBonus?.(settlementId, 'shrine') || { power: 0 };
    const templeBonus = this.sim.getSettlementBuildingBonus?.(settlementId, 'temple') || { power: 0 };
    const churchBonus = this.sim.getSettlementBuildingBonus?.(settlementId, 'church') || { power: 0 };
    const libBonus = this.sim.getSettlementBuildingBonus?.(settlementId, 'library') || { power: 0, maxLevel: 0 };
    const academyBonus = this.sim.getSettlementBuildingBonus?.(settlementId, 'academy') || { power: 0 };
    const labBonus = this.sim.getSettlementBuildingBonus?.(settlementId, 'research_lab') || { power: 0, maxLevel: 0 };
    const dataBonus = this.sim.getSettlementBuildingBonus?.(settlementId, 'data_hub') || { power: 0 };
    const fusionBonus = this.sim.getSettlementBuildingBonus?.(settlementId, 'fusion_lab') || { power: 0 };

    const baseStep = 0.8 + pop * 0.14;
    const scholarStep = scholarCount * 2.4;
    const buildingStep =
      shrineBonus.power * 0.5 +
      (templeBonus.power + churchBonus.power) * 0.9 +
      libBonus.power * 4.5 +
      academyBonus.power * 6.8 +
      labBonus.power * 10.0 +
      dataBonus.power * 14.0 +
      fusionBonus.power * 19.0;

    const wonderMult = this.getWonderBuffs(settlementId).knowledgeMultiplier || 1.0;
    const govMult = this.sim?.governanceSystem?.getSettlementModifiers?.(settlementId)?.knowledgeMult || 1.0;
    const focusMult = current.scholarFocus ? 1.35 : 1.0;
    const eraGap = Math.max(0, (dominantAgeId || 1) - (current.ageId || 1));
    const diffusionMult = eraGap > 0 ? (1 + Math.min(2.2, eraGap * 0.4)) : 1.0;
    const totalMult = wonderMult * govMult * focusMult * diffusionMult;

    const total20 = (baseStep + scholarStep + buildingStep) * totalMult;
    const perDay = Number(((total20 / 20) * 24).toFixed(1));

    current.scholarCount = scholarCount;
    current.knowledgePoints = (current.knowledgePoints || 0) + total20;
    current.knowledgePerDay = perDay;
    current.knowledgeSources = {
      base: Number((baseStep * totalMult).toFixed(1)),
      scholars: Number((scholarStep * totalMult).toFixed(1)),
      buildings: Number((buildingStep * totalMult).toFixed(1)),
      multiplier: Number(totalMult.toFixed(2)),
      diffusion: Number(diffusionMult.toFixed(2)),
    };

    return { libBonus, labBonus };
  }

  update(tick) {
    if (!this.sim || !this.sim.settlementSystem) return;

    // Evaluate epoch knowledge & milestones every 20 ticks
    if (tick - this.lastEvaluationTick < 20) return;
    this.lastEvaluationTick = tick;

    const settlements = this.sim.settlementSystem.settlements;
    if (!settlements) return;

    let dominantAgeId = 1;
    for (const [sId, settlement] of settlements) {
      if (!settlement || settlement.ruined) continue;
      const ageInfo = this.getSettlementAge(sId);
      if ((ageInfo?.ageId || 1) > dominantAgeId) {
        dominantAgeId = ageInfo.ageId;
      }
    }

    for (const [sId, settlement] of settlements) {
      if (!settlement || settlement.ruined) continue;
      const current = this.getSettlementAge(sId);
      const pop = settlement.population || settlement.agentIds?.size || 0;
      const stock = settlement.stockpile || { food: 0, wood: 0, ore: 0 };
      const totalFood = (stock.food || 0) + (stock.bread || 0);
      const totalWood = (stock.wood || 0) + (stock.plank || 0);
      const totalOre = (stock.ore || 0) + (stock.iron_ingot || 0);
      const buildingsCount = settlement.buildings ? settlement.buildings.filter((b) => b.complete && !b.isRuined).length : 0;
      const workshopCount = settlement.buildings ? settlement.buildings.filter((b) => b.complete && !b.isRuined && b.buildingType === 'workshop').length : 0;

      const { libBonus, labBonus } = this._computeScholarStep(sId, settlement, current, dominantAgeId);
      const plantBonus = this.sim.getSettlementBuildingBonus?.(sId, 'nuclear_plant') || { count: 0, maxLevel: 0, power: 0 };
      const siloBonus = this.sim.getSettlementBuildingBonus?.(sId, 'missile_silo') || { count: 0, maxLevel: 0, power: 0 };
      const researchCostMult = Math.max(0.7, 1 - Math.min(0.2, libBonus.power * 0.08) - Math.min(0.1, labBonus.power * 0.05));
      const effectiveBuildingsCount = buildingsCount + (libBonus.maxLevel >= 2 ? 1 : 0);

      // Check progression to next epoch (Civic Growth + Scholar Knowledge Points + Era Consolidation Gate)
      let nextAge = null;
      if (current.ageId < 10) {
        const candidate = getAgeConfigById(current.ageId + 1);
        const req = candidate.requirements;
        const reqFood = Math.round((req.food || 0) * researchCostMult);
        const reqWood = Math.round((req.wood || 0) * researchCostMult);
        const reqOre = Math.round((req.ore || 0) * researchCostMult);
        const civicOk =
          pop >= (req.pop || 0) &&
          totalFood >= reqFood &&
          totalWood >= reqWood &&
          totalOre >= reqOre &&
          effectiveBuildingsCount >= (req.buildings || 0) &&
          workshopCount >= (req.workshops || 0);
        const knowledgeOk = (current.knowledgePoints || 0) >= (req.knowledge || 0);
        const minDwell = EPOCH_MIN_DWELL_TICKS[current.ageId] ?? 240;
        const dwellOk = (tick - (current.advancedAtTick || 0)) >= minDwell;

        if (civicOk && knowledgeOk && dwellOk) {
          nextAge = candidate;
        } else if (candidate.id === 8) {
          // Atomic breakthrough shortcut when Reactor Wonder or 2 warheads exist alongside civic readiness
          const prog = this.getNuclearProgram(sId);
          const hasReactor = this.getWonderBuffs(sId).completedKeys.includes('atomic_reactor');
          if ((hasReactor && pop >= 24 && effectiveBuildingsCount >= 7) || (prog.warheads >= 2 && pop >= 24 && effectiveBuildingsCount >= 7)) {
            nextAge = candidate;
          }
        }
      }

      if (nextAge) {
        current.ageId = nextAge.id;
        current.ageName = nextAge.name;
        current.icon = nextAge.icon;
        current.color = nextAge.color;
        current.advancedAtTick = tick;

        // Cap banked knowledge overflow so delayed civic materials never trigger multi-era cascades
        const nextReqK = nextAge.requirements?.knowledge || 0;
        const followingAge = nextAge.id < 10 ? getAgeConfigById(nextAge.id + 1) : null;
        const followingReqK = followingAge?.requirements?.knowledge || (nextReqK + 1000);
        const maxCarryover = nextReqK + Math.round((followingReqK - nextReqK) * 0.35);
        if ((current.knowledgePoints || 0) > maxCarryover) {
          current.knowledgePoints = maxCarryover;
        }

        this.sim?.governanceSystem?.onSettlementEpochChanged?.(sId, nextAge.id, { autoAdopt: true, grantReform: true });

        this.sim.eventBus.emit('CIVILIZATION_AGE_ADVANCED', {
          settlementId: sId,
          settlementName: settlement.name,
          age: nextAge.name,
          ageId: nextAge.id,
          icon: nextAge.icon,
          tick,
        });

        if (settlement.agentIds && typeof this.sim._agentById === 'function') {
          const citizenIds = Array.from(settlement.agentIds).sort((a, b) => a - b);
          for (const cid of citizenIds) {
            const cit = this.sim._agentById(cid);
            if (cit && cit.alive && (cit.age >= 12 || cit.isMonarch) && typeof cit.addLifeEvent === 'function') {
              cit.addLifeEvent(
                'ERA_DAWN',
                `Witnessed ${settlement.name} enter the ${nextAge.name}`,
                tick,
                nextAge.icon || '🌟',
                true
              );
            }
          }
        }

        this.placeMonumentBlueprint(settlement, nextAge);
        const existingWonder = this.wonders.get(sId);
        const eraWonder = WONDER_BY_ERA[nextAge.id];
        if (eraWonder && (!existingWonder || existingWonder.complete || existingWonder.stage < 2)) {
          this.commissionWonder(sId, eraWonder.key, tick);
        }
      }

      // Ensure Epoch 1 Stone Age towns raise their Ancestral Hearth Circle once established
      if (current.ageId === 1 && pop >= 5) {
        const hasTribalMonument = (settlement.buildings || []).some(
          (b) => b && !b.isRuined && b.buildingType === CIVILIZATION_AGES.STONE.monumentType
        );
        if (!hasTribalMonument) {
          this.placeMonumentBlueprint(settlement, CIVILIZATION_AGES.STONE);
        }
      }

      // Heritage preservation & restoration
      if (tick % 40 === 0 && pop >= 4 && Array.isArray(settlement.buildings)) {
        for (const mb of settlement.buildings) {
          if (!mb) continue;
          const isMon = (typeof mb.isMonument === 'function' && mb.isMonument()) || String(mb.buildingType || '').startsWith('monument_');
          if (!isMon) continue;
          if (!mb.isRuined && mb.complete && mb.health < (mb.maxHealth || 500)) {
            mb.health = Math.min(mb.maxHealth || 500, (mb.health || 0) + 4);
          } else if (mb.isRuined && mb.ruinedAtTick != null && pop >= 8) {
            const restoreDelay = mb.destroyedByCause === 'sabotage' ? 960 : 240;
            if ((tick - mb.ruinedAtTick) >= restoreDelay) {
              if (mb.destroyedByCause === 'sabotage') {
                if ((settlement.stockpile?.wood || 0) < 15 || (settlement.stockpile?.ore || 0) < 15) continue;
                settlement.stockpile.wood -= 15;
                settlement.stockpile.ore -= 15;
              }
              mb.isRuined = false;
              mb.ruinedAtTick = null;
              mb.destroyedByCause = null;
              mb.health = Math.round((mb.maxHealth || 500) * 0.5);
              mb.complete = true;
              mb.isComplete = true;
              mb.constructionProgress = 100;
              this._invalidateCache();
            }
          }
        }
      }

      // Advance active Cultural Wonder construction deterministically
      const activeWonder = this.wonders.get(sId);
      if (activeWonder && !activeWonder.complete && pop >= 4) {
        const academicBonus = Math.min(4, libBonus.maxLevel) + Math.min(4, labBonus.maxLevel);
        const laborStep = Math.min(16, 3 + Math.floor(pop * 0.25) + (workshopCount * 2) + (totalWood >= 15 ? 1 : 0) + academicBonus);
        this.advanceWonderProgress(sId, laborStep, tick);
      } else if (!activeWonder && pop >= 5) {
        const eraWonder = WONDER_BY_ERA[current.ageId] || WONDER_CATALOG.great_lighthouse;
        this.commissionWonder(sId, eraWonder.key, tick);
      }

      // Modern, Information & Space Era Nuclear Deterrence & Warhead Enrichment (Epoch 8+)
      if (current.ageId >= 8) {
        const prog = this.getNuclearProgram(sId);
        const buffs = this.getWonderBuffs(sId);
        const infra = this.getNuclearInfrastructureStatus(sId);
        const bell = settlement.culture?.values?.belligerence ?? 0.5;
        prog.doctrine = bell >= 0.88 ? 'first_strike' : 'deterrence';
        const siloBonusCap = (siloBonus.maxLevel > 0 ? (1 + siloBonus.maxLevel) : 0) + (buffs.maxWarheadsBonus || 0);
        if (current.ageId >= 8) {
          const baseMax = Math.max(5, 5 + siloBonusCap);
          prog.maxWarheads = baseMax;
        }
        if (!prog.unlocked) {
          prog.unlocked = true;
          this.sim.eventBus.emit('NUCLEAR_PROGRAM_UNLOCKED', {
            settlementId: sId,
            settlementName: settlement.name,
            doctrine: prog.doctrine,
            tick,
          });
        }
        if (prog.warheads < prog.maxWarheads && infra.canEnrich && (totalOre >= 10 || (settlement.stockpile?.uranium || 0) > 0)) {
          const labStep = labBonus.maxLevel > 0 ? (3 + labBonus.maxLevel * 3) : 0;
          const plantStep = plantBonus.maxLevel > 1 ? ((plantBonus.maxLevel - 1) * 4) : 0;
          const siloStep = siloBonus.maxLevel > 0 ? (1 + siloBonus.maxLevel * 2) : 0;
          const hasUranium = (settlement.stockpile?.uranium || 0) > 0;
          const uraniumStep = hasUranium ? 7 : 0;
          const baseStep = 8 +
            labStep +
            plantStep +
            siloStep +
            uraniumStep +
            (totalOre >= 30 ? 4 : 0) +
            (current.ageId >= 8 ? 4 : 0);
          const step = Math.round(baseStep * (buffs.nuclearEnrichMultiplier || 1.0));
          prog.progress += step;
          if (hasUranium && settlement.stockpile) {
            settlement.stockpile.uranium = Math.max(0, (settlement.stockpile.uranium || 0) - 1);
          }
          if (prog.progress >= 100) {
            prog.progress -= 100;
            if (settlement.stockpile) {
              settlement.stockpile.ore = Math.max(0, (settlement.stockpile.ore || 0) - 10);
            }
            prog.warheads += 1;
            this.sim.eventBus.emit('NUCLEAR_WARHEAD_BUILT', {
              settlementId: sId,
              settlementName: settlement.name,
              warheads: prog.warheads,
              doctrine: prog.doctrine,
              tick,
            });
          }
        }
      }
    }
  }

  placeMonumentBlueprint(settlement, ageConfig) {
    if (!settlement || !settlement.center) return null;

    const monumentType = ageConfig.monumentType || 'monument_pyramid';
    const mName = ageConfig.monumentName || 'Monument Wonder';
    const eraId = ageConfig.id || this.getSettlementAge(settlement.id)?.ageId || 1;

    const existing = (this.sim?.buildings || []).find(
      (b) => b && !b.isRuined && b.settlementId === settlement.id && b.buildingType === monumentType && (b.builtInEra ?? eraId) === eraId
    );
    if (existing) {
      this.registerHeritageMonument(settlement.id, existing, eraId, ageConfig.name);
      const current = this.getSettlementAge(settlement.id);
      current.monumentBuildingId = existing.id;
      return existing;
    }

    const cx = Math.floor(settlement.center.x);
    const cy = Math.floor(settlement.center.y);
    const w = this.sim.world;

    let targetX = Math.max(3, Math.min(w.width - 4, cx + 2));
    let targetY = Math.max(3, Math.min(w.height - 4, cy + 2));
    let found = false;

    for (let r = 2; r <= 18 && !found; r++) {
      for (let dx = -r; dx <= r && !found; dx++) {
        for (let dy = -r; dy <= r && !found; dy++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const tx = cx + dx;
          const ty = cy + dy;
          if (tx >= 3 && tx < w.width - 3 && ty >= 3 && ty < w.height - 3 &&
              (typeof w.isBuildableLand === 'function' ? w.isBuildableLand(tx, ty) : w.isWalkable(tx, ty)) &&
              !w.getEntitiesAt(tx, ty).some((e) => e.type === 'building') &&
              !this.sim?.fortificationSystem?.getSegmentAt?.(tx, ty)) {
            targetX = tx;
            targetY = ty;
            found = true;
          }
        }
      }
    }

    if (!found) return null;

    const b = new Building(targetX, targetY, monumentType, this.sim.idGen, settlement.id, settlement.factionId ?? null);
    b.constructionProgress = 0;
    b.complete = false;
    b.builtInEra = eraId;
    b.isHeritage = true;
    b.customName = mName;
    this.sim.buildings.push(b);
    this.sim.world.addToSpatialIndex(targetX, targetY, b);
    this.sim.world.entityRegistry?.set?.(b.id, b);
    this._invalidateCache();
    if (!settlement.buildings) settlement.buildings = [];
    settlement.buildings.push(b);

    const current = this.getSettlementAge(settlement.id);
    current.monumentBuildingId = b.id;
    this.registerHeritageMonument(settlement.id, b, eraId, ageConfig.name);

    this.sim.eventBus.emit('MONUMENT_SURVEYED', {
      settlementId: settlement.id,
      settlementName: settlement.name,
      monumentName: mName,
      monumentType,
      eraId,
      x: targetX,
      y: targetY,
    });
    return b;
  }

  serialize() {
    return {
      schemaVersion: SIMULATION_SCHEMA_VERSION,
      lastEvaluationTick: this.lastEvaluationTick,
      entries: Array.from(this.settlementAges.entries()).map(([id, val]) => [id, {
        ...val,
        knowledgeSources: val.knowledgeSources ? { ...val.knowledgeSources } : undefined,
      }]),
      nuclearPrograms: Array.from(this.nuclearPrograms.entries()).map(([id, p]) => [id, { ...p }]),
      wonders: Array.from(this.wonders.entries()).map(([id, w]) => [id, { ...w }]),
      completedWonders: Array.from(this.completedWonders.entries()).map(([id, arr]) => [id, [...arr]]),
      heritageMonuments: Array.from(this.heritageMonuments.entries()).map(([id, arr]) => [id, arr.map((m) => ({ ...m }))]),
    };
  }

  static deserialize(data, sim, rootSchemaVersion = null) {
    const sys = new CivilizationAgeSystem(sim);
    const schemaVer = data?.schemaVersion ?? rootSchemaVersion ?? 1;
    const isLegacy = schemaVer < SIMULATION_SCHEMA_VERSION;

    if (Array.isArray(data)) {
      sys.settlementAges = new Map(data.map(([id, val]) => {
        const ageId = isLegacy ? migrateLegacyAgeId(val?.ageId) : (val?.ageId || 1);
        const cfg = getAgeConfigById(ageId);
        return [id, {
          ...val,
          ageId,
          ageName: cfg.name,
          icon: cfg.icon,
          color: cfg.color,
          knowledgePoints: val?.knowledgePoints ?? (cfg.requirements?.knowledge || 0),
          knowledgePerDay: val?.knowledgePerDay ?? 0,
          scholarCount: val?.scholarCount ?? 0,
          scholarFocus: Boolean(val?.scholarFocus),
        }];
      }));
    } else if (data && Array.isArray(data.entries)) {
      sys.lastEvaluationTick = data.lastEvaluationTick || 0;
      sys.settlementAges = new Map(data.entries.map(([id, val]) => {
        const ageId = isLegacy ? migrateLegacyAgeId(val?.ageId) : (val?.ageId || 1);
        const cfg = getAgeConfigById(ageId);
        return [id, {
          ...val,
          ageId,
          ageName: cfg.name,
          icon: cfg.icon,
          color: cfg.color,
          knowledgePoints: val?.knowledgePoints ?? (cfg.requirements?.knowledge || 0),
          knowledgePerDay: val?.knowledgePerDay ?? 0,
          scholarCount: val?.scholarCount ?? 0,
          scholarFocus: Boolean(val?.scholarFocus),
        }];
      }));
      if (Array.isArray(data.nuclearPrograms)) {
        sys.nuclearPrograms = new Map(data.nuclearPrograms.map(([id, p]) => [id, { ...p }]));
      }
      if (Array.isArray(data.wonders)) {
        sys.wonders = new Map(data.wonders.map(([id, w]) => {
          const eraId = isLegacy ? migrateLegacyAgeId(w?.eraId) : (w?.eraId || 1);
          return [id, { ...w, eraId }];
        }));
      }
      if (Array.isArray(data.completedWonders)) {
        sys.completedWonders = new Map(data.completedWonders.map(([id, arr]) => [id, [...arr]]));
      }
      if (Array.isArray(data.heritageMonuments)) {
        sys.heritageMonuments = new Map(data.heritageMonuments.map(([id, arr]) => [
          id,
          arr.map((m) => ({
            ...m,
            eraId: isLegacy ? migrateLegacyAgeId(m?.eraId) : (m?.eraId || 1),
          })),
        ]));
      }
    }

    // Migrate building builtInEra metadata when importing legacy v1 saves
    if (isLegacy && Array.isArray(sim?.buildings)) {
      for (const b of sim.buildings) {
        if (b && b.builtInEra != null) {
          b.builtInEra = migrateLegacyAgeId(b.builtInEra);
        }
      }
    }

    return sys;
  }
}
