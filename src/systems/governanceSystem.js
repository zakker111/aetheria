// Historical Governance Systems & 3-Slot Social Laws across all 10 Epochs
import { getAgeConfigById } from "./civilizationAgeSystem.js";

export const GOVERNMENT_CATALOG = {
  tribal_council: {
    id: "tribal_council",
    name: "Tribal Council",
    icon: "🔥",
    minEra: 1,
    regimeKind: "tribal",
    regimeLabel: "Tribal Council",
    councilName: "Council of Hearth Elders",
    councilIcon: "🔥",
    councilStyle: "Elder Consensus",
    tribuneTitle: "Clan Speaker & Hearth Keeper",
    description: "Elders and hearth-keepers coordinate foraging bands and shared shelter.",
    modifiers: {
      knowledgeMult: 1.0,
      foodMult: 1.1,
      craftMult: 1.0,
      tradeMult: 1.0,
      combatDamageMult: 1.04,
      wonderMult: 1.0,
      unrestDelta: -1,
      squadBonus: 0,
      airDefenseBonus: 0,
    },
  },
  autocratic_dictatorship: {
    id: "autocratic_dictatorship",
    name: "Autocratic Dictatorship",
    icon: "🦅",
    minEra: 1,
    regimeKind: "dictatorship",
    regimeLabel: "Dictatorship",
    councilName: "Supreme Military Junta",
    councilIcon: "🦅",
    councilStyle: "Command Directorate",
    tribuneTitle: "State Security Commissar",
    description: "A strongman supreme commander rules by emergency decree, martial discipline, and state purges.",
    modifiers: {
      knowledgeMult: 0.92,
      foodMult: 1.04,
      craftMult: 1.16,
      tradeMult: 0.95,
      combatDamageMult: 1.24,
      wonderMult: 1.1,
      unrestDelta: 2,
      squadBonus: 2,
      airDefenseBonus: 0.04,
    },
  },
  sacred_chiefdom: {
    id: "sacred_chiefdom",
    name: "Sacred Chiefdom",
    icon: "🗿",
    minEra: 2,
    regimeKind: "monarchy",
    regimeLabel: "Monarchy",
    councilName: "Sacred Monolith Conclave",
    councilIcon: "🗿",
    councilStyle: "Totemic Circle",
    tribuneTitle: "Monolith Rite Watcher",
    description: "Hereditary chieftains bind river villages around seasonal monolith rites.",
    modifiers: {
      knowledgeMult: 1.08,
      foodMult: 1.12,
      craftMult: 1.05,
      tradeMult: 1.05,
      combatDamageMult: 1.08,
      wonderMult: 1.15,
      unrestDelta: -1,
      squadBonus: 0,
      airDefenseBonus: 0,
    },
  },
  citizen_democracy: {
    id: "citizen_democracy",
    name: "Citizen Democracy",
    icon: "🗳️",
    minEra: 2,
    regimeKind: "democracy",
    regimeLabel: "Democracy",
    councilName: "People's Assembly Cabinet",
    councilIcon: "🗳️",
    councilStyle: "Citizen Assembly",
    tribuneTitle: "Civic Ombudsman",
    description: "Free citizen assemblies elect term-limited leaders by majority ballot and civic charter.",
    modifiers: {
      knowledgeMult: 1.2,
      foodMult: 1.12,
      craftMult: 1.12,
      tradeMult: 1.18,
      combatDamageMult: 1.08,
      wonderMult: 1.14,
      unrestDelta: -3,
      squadBonus: 1,
      airDefenseBonus: 0,
    },
  },
  priest_kingship: {
    id: "priest_kingship",
    name: "Priest-Kingship",
    icon: "🔺",
    minEra: 3,
    regimeKind: "monarchy",
    regimeLabel: "Monarchy",
    councilName: "Temple-Palace Privy Synod",
    councilIcon: "🔺",
    councilStyle: "Sacred Synod",
    tribuneTitle: "High Censor of Temples",
    description: "Temple-palace scribes oversee bronze granaries, corvee labor, and monumental tombs.",
    modifiers: {
      knowledgeMult: 1.12,
      foodMult: 1.1,
      craftMult: 1.1,
      tradeMult: 1.08,
      combatDamageMult: 1.1,
      wonderMult: 1.22,
      unrestDelta: -2,
      squadBonus: 1,
      airDefenseBonus: 0,
    },
  },
  civic_republic: {
    id: "civic_republic",
    name: "Civic Republic",
    icon: "🏛️",
    minEra: 4,
    regimeKind: "republic",
    regimeLabel: "Republic",
    councilName: "The Grand Senate",
    councilIcon: "🏛️",
    councilStyle: "Senatorial Chamber",
    tribuneTitle: "Tribune of the Plebs",
    description: "Elected magistrates, noble senators, and codified civic courts balance ambition.",
    modifiers: {
      knowledgeMult: 1.18,
      foodMult: 1.08,
      craftMult: 1.12,
      tradeMult: 1.18,
      combatDamageMult: 1.12,
      wonderMult: 1.12,
      unrestDelta: -2,
      squadBonus: 1,
      airDefenseBonus: 0,
    },
  },
  feudal_monarchy: {
    id: "feudal_monarchy",
    name: "Feudal Monarchy",
    icon: "🏰",
    minEra: 5,
    regimeKind: "monarchy",
    regimeLabel: "Monarchy",
    councilName: "Royal Privy Council",
    councilIcon: "👑",
    councilStyle: "Crown Council",
    tribuneTitle: "Warden of the Marches",
    description: "Sworn vassals muster armored knights and fortify stone keeps along marches.",
    modifiers: {
      knowledgeMult: 1.1,
      foodMult: 1.12,
      craftMult: 1.12,
      tradeMult: 1.1,
      combatDamageMult: 1.2,
      wonderMult: 1.14,
      unrestDelta: -1,
      squadBonus: 2,
      airDefenseBonus: 0,
    },
  },
  merchant_commonwealth: {
    id: "merchant_commonwealth",
    name: "Merchant Commonwealth",
    icon: "⛵",
    minEra: 6,
    regimeKind: "republic",
    regimeLabel: "Republic",
    councilName: "Admiralty & Guild Syndicate",
    councilIcon: "⛵",
    councilStyle: "Syndicate Board",
    tribuneTitle: "Syndic of Guild Charters",
    description: "Chartered guilds, academies, and maritime banks finance oceanic enterprise.",
    modifiers: {
      knowledgeMult: 1.22,
      foodMult: 1.1,
      craftMult: 1.18,
      tradeMult: 1.3,
      combatDamageMult: 1.14,
      wonderMult: 1.15,
      unrestDelta: -1,
      squadBonus: 1,
      airDefenseBonus: 0,
    },
  },
  parliamentary_state: {
    id: "parliamentary_state",
    name: "Parliamentary State",
    icon: "⚙️",
    minEra: 7,
    regimeKind: "democracy",
    regimeLabel: "Democracy",
    councilName: "Parliamentary Cabinet",
    councilIcon: "⚙️",
    councilStyle: "Cabinet Ministry",
    tribuneTitle: "Leader of the Opposition",
    description: "Industrial ministries, rail charters, and elected parliaments scale factory output.",
    modifiers: {
      knowledgeMult: 1.24,
      foodMult: 1.16,
      craftMult: 1.26,
      tradeMult: 1.24,
      combatDamageMult: 1.18,
      wonderMult: 1.18,
      unrestDelta: -2,
      squadBonus: 2,
      airDefenseBonus: 0.04,
    },
  },
  constitutional_federation: {
    id: "constitutional_federation",
    name: "Constitutional Federation",
    icon: "☢️",
    minEra: 8,
    regimeKind: "democracy",
    regimeLabel: "Democracy",
    councilName: "Federal Cabinet & Security Council",
    councilIcon: "☢️",
    councilStyle: "Federal Executive",
    tribuneTitle: "Constitutional Advocate",
    description: "National laboratories, civil defense bureaus, and motorized doctrines guard the homeland.",
    modifiers: {
      knowledgeMult: 1.3,
      foodMult: 1.18,
      craftMult: 1.25,
      tradeMult: 1.22,
      combatDamageMult: 1.22,
      wonderMult: 1.2,
      unrestDelta: -2,
      squadBonus: 2,
      airDefenseBonus: 0.12,
    },
  },
  digital_federation: {
    id: "digital_federation",
    name: "Digital Federation",
    icon: "🛰️",
    minEra: 9,
    regimeKind: "democracy",
    regimeLabel: "Democracy",
    councilName: "Cybernetic Directorate & Parliament",
    councilIcon: "🛰️",
    councilStyle: "Network Parliament",
    tribuneTitle: "Civic Protocol Auditor",
    description: "Automated logistics networks and distributed compute accelerate every civic pillar.",
    modifiers: {
      knowledgeMult: 1.4,
      foodMult: 1.22,
      craftMult: 1.3,
      tradeMult: 1.28,
      combatDamageMult: 1.24,
      wonderMult: 1.22,
      unrestDelta: -2,
      squadBonus: 2,
      airDefenseBonus: 0.18,
    },
  },
  planetary_commonwealth: {
    id: "planetary_commonwealth",
    name: "Planetary Commonwealth",
    icon: "🪐",
    minEra: 10,
    regimeKind: "democracy",
    regimeLabel: "Democracy",
    councilName: "Planetary High Council",
    councilIcon: "🪐",
    councilStyle: "Planetary Chamber",
    tribuneTitle: "Planetary Charter Guardian",
    description: "Orbital habitats, fusion grids, and planetary charters unify civilization beyond Earth.",
    modifiers: {
      knowledgeMult: 1.5,
      foodMult: 1.28,
      craftMult: 1.35,
      tradeMult: 1.32,
      combatDamageMult: 1.28,
      wonderMult: 1.28,
      unrestDelta: -3,
      squadBonus: 3,
      airDefenseBonus: 0.24,
    },
  },
};

export function getRegimeKindForGovernment(governmentId) {
  return GOVERNMENT_CATALOG[governmentId]?.regimeKind || "tribal";
}

export const GOVERNMENT_LIST = Object.values(GOVERNMENT_CATALOG).sort((a, b) => a.minEra - b.minEra);

export const EPOCH_DEFAULT_GOVERNMENT = {
  1: "tribal_council",
  2: "sacred_chiefdom",
  3: "priest_kingship",
  4: "civic_republic",
  5: "feudal_monarchy",
  6: "merchant_commonwealth",
  7: "parliamentary_state",
  8: "constitutional_federation",
  9: "digital_federation",
  10: "planetary_commonwealth",
};

export const LAW_SLOTS = {
  civic: {
    key: "civic",
    label: "Civic & Learning",
    icon: "📜",
    seatKey: "chancellor",
    laws: {
      oral_tradition: {
        id: "oral_tradition",
        slot: "civic",
        name: "Oral Tradition",
        officeTitle: "Elder Keeper of Lore",
        minEra: 1,
        description: "Evening hearth stories preserve survival craft and calm clan rivalries.",
        modifiers: { knowledgeMult: 1.06, unrestDelta: -1 },
      },
      public_granaries: {
        id: "public_granaries",
        slot: "civic",
        name: "Public Granaries",
        officeTitle: "Minister of Public Granaries",
        minEra: 2,
        description: "Emergency grain rationing stabilizes harvests during flood or frost.",
        modifiers: { foodMult: 1.14, unrestDelta: -2 },
      },
      scribal_charters: {
        id: "scribal_charters",
        slot: "civic",
        name: "Scribal Charters",
        officeTitle: "Arch-Scribe & Censor",
        minEra: 3,
        description: "Standardized weights and temple archives multiply scholar output.",
        modifiers: { knowledgeMult: 1.18, wonderMult: 1.1 },
      },
      universal_literacy: {
        id: "universal_literacy",
        slot: "civic",
        name: "Universal Literacy",
        officeTitle: "Minister of Public Academies",
        minEra: 6,
        description: "Printed primers and civic academies elevate artisans and researchers alike.",
        modifiers: { knowledgeMult: 1.3, craftMult: 1.08, unrestDelta: -1 },
      },
      open_data_accord: {
        id: "open_data_accord",
        slot: "civic",
        name: "Open Data Accord",
        officeTitle: "Director of Open Telemetry",
        minEra: 9,
        description: "Shared telemetry and orbital relays maximize research and hazard warning.",
        modifiers: { knowledgeMult: 1.42, airDefenseBonus: 0.12, unrestDelta: -2 },
      },
    },
  },
  economic: {
    key: "economic",
    label: "Economy & Guilds",
    icon: "⚖️",
    seatKey: "steward",
    laws: {
      communal_foraging: {
        id: "communal_foraging",
        slot: "economic",
        name: "Communal Foraging",
        officeTitle: "Hearth & Harvest Reeve",
        minEra: 1,
        description: "Shared harvest quotas keep nascent bands fed year-round.",
        modifiers: { foodMult: 1.12 },
      },
      corvee_guilds: {
        id: "corvee_guilds",
        slot: "economic",
        name: "Guild Corvee",
        officeTitle: "Master of Works & Guilds",
        minEra: 3,
        description: "Organized mason and smith guilds speed workshops and monument stone-work.",
        modifiers: { craftMult: 1.18, wonderMult: 1.14 },
      },
      maritime_charters: {
        id: "maritime_charters",
        slot: "economic",
        name: "Maritime Charters",
        officeTitle: "Admiralty & Trade Commissioner",
        minEra: 5,
        description: "Licensed merchant convoys expand caravan profits and dockyard supply.",
        modifiers: { tradeMult: 1.25, craftMult: 1.1 },
      },
      industrial_patents: {
        id: "industrial_patents",
        slot: "economic",
        name: "Industrial Patents",
        officeTitle: "Minister of Industry & Patents",
        minEra: 7,
        description: "Protected engineering designs accelerate factories and rail logistics.",
        modifiers: { craftMult: 1.3, knowledgeMult: 1.15 },
      },
      orbital_logistics: {
        id: "orbital_logistics",
        slot: "economic",
        name: "Orbital Logistics",
        officeTitle: "Director of Orbital Logistics",
        minEra: 10,
        description: "Automated zero-g fabrication and orbital cargo rings multiply total output.",
        modifiers: { craftMult: 1.35, tradeMult: 1.3, foodMult: 1.15 },
      },
    },
  },
  military: {
    key: "military",
    label: "Defense & Doctrine",
    icon: "🛡️",
    seatKey: "marshal",
    laws: {
      hearth_militia: {
        id: "hearth_militia",
        slot: "military",
        name: "Hearth Militia",
        officeTitle: "Captain of the Hearth Watch",
        minEra: 1,
        description: "Able hunters rally rapidly with spears and slings when raiders appear.",
        modifiers: { combatDamageMult: 1.08 },
      },
      shield_levy: {
        id: "shield_levy",
        slot: "military",
        name: "Shield Levy",
        officeTitle: "Commander of the Phalanx",
        minEra: 3,
        description: "Drilled phalanx ranks expand settlement warband capacity.",
        modifiers: { combatDamageMult: 1.14, squadBonus: 1 },
      },
      standing_regiments: {
        id: "standing_regiments",
        slot: "military",
        name: "Standing Regiments",
        officeTitle: "Marshal of Standing Regiments",
        minEra: 6,
        description: "Salaried pike, shot, and artillery corps maintain constant readiness.",
        modifiers: { combatDamageMult: 1.2, squadBonus: 2 },
      },
      civil_defense_corps: {
        id: "civil_defense_corps",
        slot: "military",
        name: "Civil Defense Corps",
        officeTitle: "Chief of Civil Defense",
        minEra: 8,
        description: "Radar shelters, fallout drills, and air batteries harden cities against strikes.",
        modifiers: { combatDamageMult: 1.15, airDefenseBonus: 0.16, unrestDelta: -2 },
      },
      orbital_shield_command: {
        id: "orbital_shield_command",
        slot: "military",
        name: "Orbital Shield Command",
        officeTitle: "Commander of Orbital Defense",
        minEra: 10,
        description: "Point-defense satellites and exo-trooper wings dominate every theater.",
        modifiers: { combatDamageMult: 1.25, airDefenseBonus: 0.28, squadBonus: 3 },
      },
    },
  },
};

export const PILLAR_COUNCIL_SEAT = {
  civic: "chancellor",
  economic: "steward",
  military: "marshal",
};

export function getDefaultLawsForEpoch(epochId = 1) {
  const era = Math.max(1, Math.min(10, Number(epochId) || 1));
  const result = {};
  for (const [slotKey, slotCfg] of Object.entries(LAW_SLOTS)) {
    const candidates = Object.values(slotCfg.laws)
      .filter((l) => l.minEra <= era)
      .sort((a, b) => b.minEra - a.minEra);
    result[slotKey] = candidates[0]?.id || Object.keys(slotCfg.laws)[0];
  }
  return result;
}

export class GovernanceSystem {
  constructor(sim) {
    this.sim = sim;
    this.settlementPolicies = new Map();
    this.lastUpdateTick = -1;
    this._policyDirtySeq = 0;
    this._modsCache = new Map();
  }

  _ensurePolicy(settlementId) {
    if (!this.settlementPolicies.has(settlementId)) {
      const epochId = this.sim?.civilizationAgeSystem?.getSettlementAge?.(settlementId)?.ageId || 1;
      const defaultGov = EPOCH_DEFAULT_GOVERNMENT[epochId] || "tribal_council";
      this.settlementPolicies.set(settlementId, {
        governmentId: defaultGov,
        laws: getDefaultLawsForEpoch(epochId),
        adoptedAtTick: 0,
        playerLocked: false,
        organicRegime: false,
        regimeLockedUntil: 0,
        regimeChangeReason: null,
        reformCooldownUntil: 0,
        unrest: 0,
      });
      this._policyDirtySeq = (this._policyDirtySeq + 1) | 0;
    }
    return this.settlementPolicies.get(settlementId);
  }

  getSettlementModifiers(settlementId) {
    const inTick = Boolean(this.sim?._inSimTick);
    const tick = this.sim?.clock?.tick ?? 0;
    const seq = this._policyDirtySeq;
    const crisisTick = this.sim?.crisisSystem?.lastUpdateTick ?? -1;
    const councilSeq = this.sim?.politicsSystem?._councilDirtySeq ?? 0;
    const rawDecree = this.sim?.politicsSystem?.settlementPolitics?.get(settlementId)?.activeDecree;
    const activeDecree = rawDecree && rawDecree.passed !== false && (rawDecree.expiresAtTick || 0) > tick ? rawDecree : null;
    const decreeKey = activeDecree ? `${activeDecree.id}:${activeDecree.issuedTick}` : null;
    const cached = this._modsCache.get(settlementId);
    if (
      inTick &&
      cached &&
      cached.tick === tick &&
      cached.seq === seq &&
      cached.crisisTick === crisisTick &&
      cached.councilSeq === councilSeq &&
      cached.decreeKey === decreeKey
    ) {
      return cached.value;
    }
    const policy = this._ensurePolicy(settlementId);
    const gov = GOVERNMENT_CATALOG[policy.governmentId] || GOVERNMENT_CATALOG.tribal_council;
    const mods = {
      knowledgeMult: gov.modifiers.knowledgeMult ?? 1.0,
      foodMult: gov.modifiers.foodMult ?? 1.0,
      craftMult: gov.modifiers.craftMult ?? 1.0,
      tradeMult: gov.modifiers.tradeMult ?? 1.0,
      combatDamageMult: gov.modifiers.combatDamageMult ?? 1.0,
      wonderMult: gov.modifiers.wonderMult ?? 1.0,
      unrestDelta: gov.modifiers.unrestDelta ?? 0,
      squadBonus: gov.modifiers.squadBonus ?? 0,
      airDefenseBonus: gov.modifiers.airDefenseBonus ?? 0,
    };

    for (const [slotKey, lawId] of Object.entries(policy.laws || {})) {
      const law = LAW_SLOTS[slotKey]?.laws?.[lawId];
      if (!law || !law.modifiers) continue;
      if (law.modifiers.knowledgeMult) mods.knowledgeMult *= law.modifiers.knowledgeMult;
      if (law.modifiers.foodMult) mods.foodMult *= law.modifiers.foodMult;
      if (law.modifiers.craftMult) mods.craftMult *= law.modifiers.craftMult;
      if (law.modifiers.tradeMult) mods.tradeMult *= law.modifiers.tradeMult;
      if (law.modifiers.combatDamageMult) mods.combatDamageMult *= law.modifiers.combatDamageMult;
      if (law.modifiers.wonderMult) mods.wonderMult *= law.modifiers.wonderMult;
      if (law.modifiers.unrestDelta) mods.unrestDelta += law.modifiers.unrestDelta;
      if (law.modifiers.squadBonus) mods.squadBonus += law.modifiers.squadBonus;
      if (law.modifiers.airDefenseBonus) mods.airDefenseBonus += law.modifiers.airDefenseBonus;
    }

    // Active council decrees temporarily steer policy outcomes
    if (activeDecree?.modifiers) {
      const dm = activeDecree.modifiers;
      if (dm.knowledgeMult) mods.knowledgeMult *= dm.knowledgeMult;
      if (dm.foodMult) mods.foodMult *= dm.foodMult;
      if (dm.craftMult) mods.craftMult *= dm.craftMult;
      if (dm.tradeMult) mods.tradeMult *= dm.tradeMult;
      if (dm.combatDamageMult) mods.combatDamageMult *= dm.combatDamageMult;
      if (dm.wonderMult) mods.wonderMult *= dm.wonderMult;
      if (dm.unrestDelta) mods.unrestDelta += dm.unrestDelta;
      if (dm.squadBonus) mods.squadBonus += dm.squadBonus;
      if (dm.airDefenseBonus) mods.airDefenseBonus += dm.airDefenseBonus;
    }

    // Active crises can temporarily reduce stability or tax modifiers
    const activeCrises = this.sim?.crisisSystem?.getSettlementCrisisEffects?.(settlementId);
    if (activeCrises) {
      if (activeCrises.craftMult) mods.craftMult *= activeCrises.craftMult;
      if (activeCrises.foodMult) mods.foodMult *= activeCrises.foodMult;
      if (activeCrises.knowledgeMult) mods.knowledgeMult *= activeCrises.knowledgeMult;
      if (activeCrises.unrestDelta) mods.unrestDelta += activeCrises.unrestDelta;
    }

    const value = {
      knowledgeMult: Number(mods.knowledgeMult.toFixed(2)),
      foodMult: Number(mods.foodMult.toFixed(2)),
      craftMult: Number(mods.craftMult.toFixed(2)),
      tradeMult: Number(mods.tradeMult.toFixed(2)),
      combatDamageMult: Number(mods.combatDamageMult.toFixed(2)),
      wonderMult: Number(mods.wonderMult.toFixed(2)),
      unrestDelta: Number(mods.unrestDelta.toFixed(1)),
      squadBonus: Math.max(0, Math.round(mods.squadBonus)),
      airDefenseBonus: Math.min(0.65, Number(mods.airDefenseBonus.toFixed(2))),
    };
    this._modsCache.set(settlementId, { tick, seq: this._policyDirtySeq, crisisTick, councilSeq, decreeKey, value });
    return value;
  }

  getSettlementGovernance(settlementId, { includeCatalog = true } = {}) {
    const policy = this._ensurePolicy(settlementId);
    const epochId = this.sim?.civilizationAgeSystem?.getSettlementAge?.(settlementId)?.ageId || 1;
    const gov = GOVERNMENT_CATALOG[policy.governmentId] || GOVERNMENT_CATALOG.tribal_council;
    const modifiers = this.getSettlementModifiers(settlementId);

    const activeLaws = {};
    for (const [slotKey, slotCfg] of Object.entries(LAW_SLOTS)) {
      const currentId = policy.laws?.[slotKey];
      const def = slotCfg.laws[currentId] || Object.values(slotCfg.laws)[0];
      activeLaws[slotKey] = {
        id: def.id,
        slot: slotKey,
        slotLabel: slotCfg.label,
        name: def.name,
        officeTitle: def.officeTitle || slotCfg.label,
        icon: slotCfg.icon,
        minEra: def.minEra,
        description: def.description,
      };
    }

    const result = {
      governmentId: gov.id,
      governmentName: gov.name,
      governmentIcon: gov.icon,
      governmentDescription: gov.description,
      regimeKind: gov.regimeKind || "republic",
      regimeLabel: gov.regimeLabel || "Republic",
      councilName: gov.councilName || "Ruling Council",
      councilIcon: gov.councilIcon || "⚖️",
      councilStyle: gov.councilStyle || "Advisory Council",
      tribuneTitle: gov.tribuneTitle || "Tribune of the Realm",
      regimeSinceTick: policy.adoptedAtTick || 0,
      regimeChangeReason: policy.regimeChangeReason || null,
      epochId,
      unrest: Math.max(0, Math.min(100, Math.round(policy.unrest || 0))),
      playerLocked: Boolean(policy.playerLocked),
      laws: activeLaws,
      modifiers,
    };

    if (includeCatalog) {
      result.availableGovernments = GOVERNMENT_LIST.map((g) => ({
        id: g.id,
        name: g.name,
        icon: g.icon,
        minEra: g.minEra,
        regimeKind: g.regimeKind || "republic",
        regimeLabel: g.regimeLabel || "Republic",
        councilName: g.councilName || "Ruling Council",
        councilIcon: g.councilIcon || "⚖️",
        unlocked: g.minEra <= epochId,
        description: g.description,
      }));
      result.availableLawSlots = Object.entries(LAW_SLOTS).map(([slotKey, slotCfg]) => ({
        key: slotKey,
        label: slotCfg.label,
        icon: slotCfg.icon,
        seatKey: slotCfg.seatKey,
        selectedId: activeLaws[slotKey]?.id,
        options: Object.values(slotCfg.laws).map((l) => ({
          id: l.id,
          name: l.name,
          officeTitle: l.officeTitle || l.name,
          minEra: l.minEra,
          unlocked: l.minEra <= epochId,
          description: l.description,
        })),
      }));
    }

    return result;
  }

  setSettlementGovernment(settlementId, governmentId, { byPlayer = false, organicRegime = false, reason = null, lockTicks = 0, tick = null } = {}) {
    const s = this.sim?.settlementSystem?.settlements?.get(settlementId);
    const gov = GOVERNMENT_CATALOG[governmentId];
    if (!s || s.ruined || !gov) return { ok: false, reason: "Unknown settlement or government" };
    const epochId = this.sim?.civilizationAgeSystem?.getSettlementAge?.(settlementId)?.ageId || 1;
    if (!organicRegime && gov.minEra > epochId) {
      return { ok: false, reason: `${gov.name} requires Epoch ${gov.minEra}` };
    }
    const now = tick ?? (this.sim?.clock?.tick ?? 0);
    const policy = this._ensurePolicy(settlementId);
    const prevId = policy.governmentId;
    const prevGov = GOVERNMENT_CATALOG[prevId] || GOVERNMENT_CATALOG.tribal_council;
    policy.governmentId = gov.id;
    policy.adoptedAtTick = now;
    if (reason) policy.regimeChangeReason = reason;
    if (organicRegime) {
      policy.organicRegime = true;
      policy.regimeLockedUntil = Math.max(policy.regimeLockedUntil || 0, now + (lockTicks || 600));
    }
    this._policyDirtySeq = (this._policyDirtySeq + 1) | 0;
    if (byPlayer) {
      policy.playerLocked = true;
      policy.organicRegime = true;
      policy.reformCooldownUntil = now + 200;
    }

    if (prevId !== gov.id) {
      this.sim?.eventBus?.emit("GOVERNMENT_CHANGED", {
        settlementId,
        settlementName: s.name,
        governmentId: gov.id,
        governmentName: gov.name,
        prevGovernmentId: prevId,
        regimeKind: gov.regimeKind || "republic",
        prevRegimeKind: prevGov.regimeKind || "republic",
        regimeLabel: gov.regimeLabel || "Republic",
        reason: reason || null,
        icon: gov.icon,
        byPlayer,
        organicRegime,
        tick: now,
      });
      if (byPlayer && this.sim?.diplomacySystem?.recordDiplomaticEvent) {
        this.sim.diplomacySystem.recordDiplomaticEvent({
          tick: now,
          type: "governance",
          outcome: "reformed",
          title: `${gov.icon} Charter Adopted: ${gov.name}`,
          what: `${s.name} reorganized its state under a ${gov.name}.`,
          why: `State reform executed for ${getAgeConfigById(epochId).name} governance.`,
          drivers: [gov.description],
          actors: [settlementId],
          actorNames: [s.name],
          x: s.center?.x ?? null,
          y: s.center?.y ?? null,
        });
      }
      this.sim?.politicsSystem?.onGovernmentChanged?.(settlementId, gov.id, now, { byPlayer, organicRegime, reason });
    }
    return { ok: true, governmentId: gov.id, governmentName: gov.name, regimeKind: gov.regimeKind || "republic" };
  }

  setSettlementLaw(settlementId, slotKey, lawId, { byPlayer = false, tick = null } = {}) {
    const s = this.sim?.settlementSystem?.settlements?.get(settlementId);
    const slotCfg = LAW_SLOTS[slotKey];
    const law = slotCfg?.laws?.[lawId];
    if (!s || s.ruined || !law) return { ok: false, reason: "Unknown law or slot" };
    const epochId = this.sim?.civilizationAgeSystem?.getSettlementAge?.(settlementId)?.ageId || 1;
    if (law.minEra > epochId) {
      return { ok: false, reason: `${law.name} requires Epoch ${law.minEra}` };
    }
    const now = tick ?? (this.sim?.clock?.tick ?? 0);
    const policy = this._ensurePolicy(settlementId);
    if (!policy.laws) policy.laws = getDefaultLawsForEpoch(epochId);
    const prevLaw = policy.laws[slotKey];
    policy.laws[slotKey] = law.id;
    this._policyDirtySeq = (this._policyDirtySeq + 1) | 0;
    if (byPlayer) {
      policy.playerLocked = true;
      policy.reformCooldownUntil = now + 160;
    }

    if (prevLaw !== law.id) {
      this.sim?.eventBus?.emit("LAW_ENACTED", {
        settlementId,
        settlementName: s.name,
        slotKey,
        lawId: law.id,
        lawName: law.name,
        officeTitle: law.officeTitle || law.name,
        byPlayer,
        tick: now,
      });
      this.sim?.politicsSystem?.onLawChanged?.(settlementId, slotKey, law.id, now);
    }
    return { ok: true, slotKey, lawId: law.id, lawName: law.name, officeTitle: law.officeTitle || law.name };
  }

  adoptDefaultForEpoch(settlementId, epochId, tick = 0) {
    const era = Math.max(1, Math.min(10, Number(epochId) || 1));
    const policy = this._ensurePolicy(settlementId);
    policy.governmentId = EPOCH_DEFAULT_GOVERNMENT[era] || "tribal_council";
    policy.laws = getDefaultLawsForEpoch(era);
    policy.adoptedAtTick = tick;
    policy.playerLocked = false;
    policy.organicRegime = false;
    policy.regimeLockedUntil = 0;
    policy.regimeChangeReason = null;
    this._policyDirtySeq = (this._policyDirtySeq + 1) | 0;
    return policy;
  }

  onSettlementEpochChanged(settlementId, newEpochId, { autoAdopt = true, grantReform = true } = {}) {
    const policy = this._ensurePolicy(settlementId);
    const now = this.sim?.clock?.tick ?? 0;
    const preserveOrganic = Boolean(policy.organicRegime && (policy.regimeLockedUntil || 0) > now);
    if (autoAdopt && !policy.playerLocked && !preserveOrganic) {
      const targetGov = EPOCH_DEFAULT_GOVERNMENT[newEpochId];
      if (targetGov && GOVERNMENT_CATALOG[targetGov]) {
        this.setSettlementGovernment(settlementId, targetGov, { byPlayer: false, tick: now });
      }
      const nextLaws = getDefaultLawsForEpoch(newEpochId);
      for (const [slotKey, lawId] of Object.entries(nextLaws)) {
        this.setSettlementLaw(settlementId, slotKey, lawId, { byPlayer: false, tick: now });
      }
    } else if (grantReform) {
      policy.unrest = Math.max(0, (policy.unrest || 0) - 8);
    }
  }

  update(tick) {
    if (!this.sim?.settlementSystem?.settlements) return;
    if (tick - this.lastUpdateTick < 60) return;
    this.lastUpdateTick = tick;

    for (const [sid, s] of this.sim.settlementSystem.settlements) {
      if (!s || s.ruined) continue;
      const policy = this._ensurePolicy(sid);
      const mods = this.getSettlementModifiers(sid);
      const epochId = this.sim.civilizationAgeSystem?.getSettlementAge?.(sid)?.ageId || 1;

      // Update civic unrest deterministically from food, laws, and war strain
      const pop = s.population || s.agentIds?.size || 0;
      const totalFood = (s.stockpile?.food || 0) + (s.stockpile?.bread || 0);
      const atWar = (this.sim.diplomacySystem?.activeWars || []).some(
        (w) => w.attackerId === sid || w.defenderId === sid
      );
      let delta = mods.unrestDelta;
      if (pop >= 8 && totalFood < pop * 0.5) delta += 4;
      if (atWar) delta += 2;
      policy.unrest = Math.max(0, Math.min(100, (policy.unrest || 0) + delta));

      // AI settlements naturally modernize their government if significantly behind their epoch
      // unless player-locked or shaped by a recent organic coup / revolution / restoration
      const preserveOrganic = Boolean(policy.organicRegime && (policy.regimeLockedUntil || 0) > tick);
      if (!policy.playerLocked && !preserveOrganic && (policy.reformCooldownUntil || 0) <= tick) {
        const currentGov = GOVERNMENT_CATALOG[policy.governmentId] || GOVERNMENT_CATALOG.tribal_council;
        if (currentGov.minEra < epochId) {
          const targetGovId = EPOCH_DEFAULT_GOVERNMENT[epochId];
          if (targetGovId && targetGovId !== policy.governmentId) {
            this.setSettlementGovernment(sid, targetGovId, { byPlayer: false, tick });
          }
        }
        const bestLaws = getDefaultLawsForEpoch(epochId);
        for (const [slotKey, bestId] of Object.entries(bestLaws)) {
          const curLaw = LAW_SLOTS[slotKey]?.laws?.[policy.laws?.[slotKey]];
          const bestLaw = LAW_SLOTS[slotKey]?.laws?.[bestId];
          if (bestLaw && (!curLaw || curLaw.minEra < bestLaw.minEra)) {
            this.setSettlementLaw(sid, slotKey, bestId, { byPlayer: false, tick });
          }
        }
      }
    }
  }

  serialize() {
    return {
      lastUpdateTick: this.lastUpdateTick,
      policies: Array.from(this.settlementPolicies.entries()).map(([sid, p]) => [
        sid,
        {
          ...p,
          laws: { ...(p.laws || {}) },
        },
      ]),
    };
  }

  static deserialize(data, sim) {
    const sys = new GovernanceSystem(sim);
    if (!data) return sys;
    sys.lastUpdateTick = data.lastUpdateTick ?? -1;
    if (Array.isArray(data.policies)) {
      sys.settlementPolicies = new Map(
        data.policies.map(([sid, p]) => [
          sid,
          {
            governmentId: p?.governmentId || "tribal_council",
            laws: { ...(p?.laws || getDefaultLawsForEpoch(1)) },
            adoptedAtTick: p?.adoptedAtTick || 0,
            playerLocked: Boolean(p?.playerLocked),
            organicRegime: Boolean(p?.organicRegime),
            regimeLockedUntil: p?.regimeLockedUntil || 0,
            regimeChangeReason: p?.regimeChangeReason || null,
            reformCooldownUntil: p?.reformCooldownUntil || 0,
            unrest: p?.unrest || 0,
          },
        ])
      );
    }
    return sys;
  }
}
