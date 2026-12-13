// Culture System - Emergent Society Traditions, Values & Cultural Diffusion
// Fulfills Phase 6 Requirements and Plan Audit specs

import { RNG } from "../core/rng.js";

const SEASONAL_FESTIVALS = {
  spring: { title: "Spring Blossom Festival", icon: "🌸" },
  autumn: { title: "Autumn Harvest Feast", icon: "🎃" },
  winter: { title: "Midwinter Hearth Solstice", icon: "🕯️" }
};

export function getCulturalPrestigeTier(renown = 10) {
  if (renown >= 55) return "Legendary";
  if (renown >= 35) return "Illustrious";
  if (renown >= 20) return "Flourishing";
  return "Nascent";
}

export class CultureSystem {
  constructor(simulation) {
    this.simulation = simulation;
    this._fallbackRng = null;
    
    // Archetypes for cultural founding
    this.culturalEthos = [
      {
        name: "Builders of the Earth",
        primaryValue: "industriousness",
        values: { industriousness: 0.85, belligerence: 0.2, spirituality: 0.5, cooperation: 0.75, traditionalism: 0.6 },
        color: "#f59e0b",
        symbol: "⚒️",
        favoredTradition: "craft_guilds"
      },
      {
        name: "Keepers of the Grove",
        primaryValue: "spirituality",
        values: { industriousness: 0.45, belligerence: 0.15, spirituality: 0.9, cooperation: 0.8, traditionalism: 0.85 },
        color: "#10b981",
        symbol: "🌿",
        favoredTradition: "sacred_rites"
      },
      {
        name: "Iron Vanguard",
        primaryValue: "belligerence",
        values: { industriousness: 0.7, belligerence: 0.85, spirituality: 0.35, cooperation: 0.65, traditionalism: 0.5 },
        color: "#ef4444",
        symbol: "⚔️",
        favoredTradition: "militia_drills"
      },
      {
        name: "Harvesters of the Plain",
        primaryValue: "cooperation",
        values: { industriousness: 0.6, belligerence: 0.2, spirituality: 0.6, cooperation: 0.9, traditionalism: 0.7 },
        color: "#38bdf8",
        symbol: "🌾",
        favoredTradition: "communal_hearth"
      },
      {
        name: "Scholars of the Horizon",
        primaryValue: "traditionalism",
        values: { industriousness: 0.75, belligerence: 0.25, spirituality: 0.7, cooperation: 0.7, traditionalism: 0.4 },
        color: "#a855f7",
        symbol: "📜",
        favoredTradition: "granary_tithe"
      }
    ];

    this.traditionCatalog = {
      communal_hearth: {
        id: "communal_hearth",
        name: "Communal Hearth",
        description: "Shared meals and fireside songs restore energy and social bonds 30% faster.",
        icon: "🔥"
      },
      granary_tithe: {
        id: "granary_tithe",
        name: "Granary Tithe",
        description: "Citizens deposit 25% of gathered bounties directly to the town stockpile.",
        icon: "🌾"
      },
      craft_guilds: {
        id: "craft_guilds",
        name: "Craft Guilds",
        description: "Master artisans accelerate workshop production and tool crafting.",
        icon: "🔨"
      },
      sacred_rites: {
        id: "sacred_rites",
        name: "Sacred Rites",
        description: "Daily rituals in the town center bless citizens with high morale and faith.",
        icon: "✨"
      },
      militia_drills: {
        id: "militia_drills",
        name: "Militia Drills",
        description: "Citizens train with spears and bows to protect their borders.",
        icon: "🛡️"
      }
    };
  }
  // Seeded RNG accessor. Falls back to a lazily-created fixed-seed stream
  // (never Math.random) so standalone usage stays deterministic.
  _rng() {
    if (this.simulation && typeof this.simulation._rng === 'function') {
      return this.simulation._rng();
    }
    if (!this._fallbackRng) this._fallbackRng = new RNG(0);
    return this._fallbackRng;
  }

  // Initialize or assign culture to a new settlement
  initSettlementCulture(settlement) {
    if (!settlement) return null;
    
    if (settlement.culture && settlement.culture.ethos) {
      return settlement.culture;
    }

    const ethosIndex = (settlement.id - 1) % this.culturalEthos.length;
    const ethos = this.culturalEthos[ethosIndex] || this.culturalEthos[0];

    const values = {
      industriousness: Math.min(1.0, Math.max(0.1, ethos.values.industriousness + (this._rng().next() - 0.5) * 0.2)),
      belligerence: Math.min(1.0, Math.max(0.1, ethos.values.belligerence + (this._rng().next() - 0.5) * 0.2)),
      spirituality: Math.min(1.0, Math.max(0.1, ethos.values.spirituality + (this._rng().next() - 0.5) * 0.2)),
      cooperation: Math.min(1.0, Math.max(0.1, ethos.values.cooperation + (this._rng().next() - 0.5) * 0.2)),
      traditionalism: Math.min(1.0, Math.max(0.1, ethos.values.traditionalism + (this._rng().next() - 0.5) * 0.2))
    };

    const traditions = [ethos.favoredTradition];

    settlement.culture = {
      ethos: ethos.name,
      symbol: ethos.symbol,
      bannerColor: ethos.color,
      values,
      traditions,
      festivalsHeld: 0,
      culturalRenown: 10,
      goldenAgeUntil: 0,
      goldenAgeCooldownUntil: 0,
      goldenAgeCount: 0,
      lastFestivalYearSeason: null,
      lastFestivalTick: -999
    };

    return settlement.culture;
  }

  onSeasonChanged(season, year, tick) {
    if (!this.simulation || !this.simulation.settlementSystem) return;
    if (!SEASONAL_FESTIVALS[season]) return;
    const settlements = Array.from(this.simulation.settlementSystem.settlements.values())
      .filter((s) => s && !s.ruined)
      .sort((a, b) => a.id - b.id);
    for (const s of settlements) {
      const lastTick = s.culture?.lastFestivalTick ?? -999;
      if ((tick ?? 0) - lastTick < 340) continue;
      if ((s.stockpile?.food ?? 0) < 22) continue;
      this.tryHostSeasonalFestival(s, season, year, tick);
    }
  }

  tryHostSeasonalFestival(settlement, season, year, tick) {
    if ((tick ?? 0) < 100) return false;
    const fest = SEASONAL_FESTIVALS[season];
    if (!fest || !settlement || settlement.ruined || !settlement.center) return false;
    if (!settlement.culture || !settlement.culture.values) {
      this.initSettlementCulture(settlement);
    }
    const culture = settlement.culture;
    if (!culture) return false;

    const seasonKey = `${year}_${season}`;
    if (culture.lastFestivalYearSeason === seasonKey) return false;

    const pop = settlement.population || settlement.agentIds?.size || 0;
    if (pop < 5) return false;
    if ((settlement.stockpile?.food ?? 0) < 12) return false;

    const diplomacy = this.simulation?.diplomacySystem;
    const atWar = Boolean(
      diplomacy?.activeWars?.some(
        (w) => w.active && (w.attackerId === settlement.id || w.defenderId === settlement.id)
      )
    );
    const hasHearthOrRites = Array.isArray(culture.traditions) &&
      (culture.traditions.includes("sacred_rites") || culture.traditions.includes("communal_hearth"));
    if (atWar && !hasHearthOrRites) return false;

    const besieged = Boolean(
      Array.from(this.simulation?.warfareSystem?.warbands?.values() || []).some(
        (wb) => wb.active && wb.targetSettlementId === settlement.id && (wb.state === "sieging" || wb.state === "breaching")
      )
    );
    if (besieged) return false;

    // Spend modest feast provisions & record cultural renown
    settlement.stockpile.food = Math.max(0, (settlement.stockpile.food || 0) - 3);
    culture.lastFestivalYearSeason = seasonKey;
    culture.lastFestivalTick = tick ?? 0;
    culture.festivalsHeld = (culture.festivalsHeld || 0) + 1;
    const ritesBonus = Array.isArray(culture.traditions) && culture.traditions.includes("sacred_rites") ? 2 : 0;
    culture.culturalRenown = (culture.culturalRenown || 10) + 4 + ritesBonus;

    // Uplift citizens' morale & social bonds and record milestone on up to 4 celebrants
    const celebrants = [];
    for (const aid of (settlement.agentIds || [])) {
      const a = typeof this.simulation._agentById === "function"
        ? this.simulation._agentById(aid)
        : this.simulation.agents?.find((ag) => ag.id === aid);
      if (!a || !a.alive) continue;
      if (a.needs) {
        a.needs.morale = Math.min(100, (a.needs.morale ?? 70) + 12);
        a.needs.social = Math.min(100, (a.needs.social ?? 60) + 6);
      }
      celebrants.push(a);
    }
    celebrants.sort((a, b) => a.id - b.id);
    for (let i = 0; i < Math.min(4, celebrants.length); i++) {
      const c = celebrants[i];
      if (typeof c.addLifeEvent === "function") {
        c.addLifeEvent("FESTIVAL", `Celebrated the ${fest.title} in ${settlement.name}`, tick, fest.icon, false);
      }
    }
    if (celebrants.length >= 2 && typeof celebrants[0]._exchangeGossip === "function") {
      celebrants[0]._exchangeGossip(celebrants[1], tick);
    }

    // Warm peaceful relations with nearby neighboring realms
    if (diplomacy && this.simulation.settlementSystem?.settlements) {
      for (const other of this.simulation.settlementSystem.settlements.values()) {
        if (!other || other.id === settlement.id || other.ruined || !other.center) continue;
        const dist = Math.hypot(other.center.x - settlement.center.x, other.center.y - settlement.center.y);
        if (dist > 90) continue;
        const rel = diplomacy.getRelation?.(settlement.id, other.id);
        if (rel && (rel.status === "peace" || rel.status === "alliance")) {
          rel.score = Math.min(100, (rel.score || 50) + 2);
        }
      }
    }

    if (this.simulation.warfareSystem?.combatEffects && this.simulation.warfareSystem.combatEffects.length < 44) {
      this.simulation.warfareSystem.combatEffects.push({
        x: settlement.center.x,
        y: settlement.center.y,
        type: "loot",
        label: `${fest.icon} ${fest.title}!`,
        duration: 32
      });
    }

    this.simulation.chronicleSystem?.add?.(
      "culture",
      `${fest.icon} ${settlement.name} hosted the ${fest.title} (Renown ${culture.culturalRenown}).`,
      { icon: fest.icon, x: settlement.center.x, y: settlement.center.y }
    );

    if (this.simulation.eventBus) {
      this.simulation.eventBus.emit("FESTIVAL_CELEBRATED", {
        settlementId: settlement.id,
        settlementName: settlement.name,
        season,
        year,
        title: fest.title,
        icon: fest.icon,
        festivalsHeld: culture.festivalsHeld,
        culturalRenown: culture.culturalRenown,
        prestigeTier: getCulturalPrestigeTier(culture.culturalRenown),
        tick
      });
    }

    // Reciprocal Festival Trade Fair with nearby peaceful/allied towns
    this.simulation.tradeSystem?.onFestivalHosted?.(settlement, tick);

    // Cultural Golden Age: rare milestone with 3.5-year cooldown and scaling repeat thresholds
    const nowTick = tick ?? 0;
    const priorGoldenAges = culture.goldenAgeCount || 0;
    const eligibleGoldenAge =
      priorGoldenAges === 0
        ? (culture.culturalRenown || 0) >= 30 || (culture.festivalsHeld || 0) >= 3
        : (culture.culturalRenown || 0) >= 35 + priorGoldenAges * 24 &&
          (culture.festivalsHeld || 0) >= 3 + priorGoldenAges * 3;
    if (
      eligibleGoldenAge &&
      (culture.goldenAgeUntil || 0) <= nowTick &&
      (culture.goldenAgeCooldownUntil || 0) <= nowTick
    ) {
      culture.goldenAgeUntil = nowTick + 240;
      culture.goldenAgeCooldownUntil = nowTick + 1400;
      culture.goldenAgeCount = priorGoldenAges + 1;
      for (const c of celebrants) {
        if (c.needs) {
          c.needs.morale = Math.min(100, (c.needs.morale ?? 70) + 10);
        }
      }
      for (let i = 0; i < Math.min(3, celebrants.length); i++) {
        celebrants[i].addLifeEvent?.(
          "GOLDEN_AGE",
          `Witnessed the Cultural Golden Age of ${settlement.name}`,
          nowTick,
          "✨",
          true
        );
      }
      this.simulation.chronicleSystem?.add?.(
        "culture",
        `✨ Golden Age: ${settlement.name} entered a Cultural Golden Age (${getCulturalPrestigeTier(culture.culturalRenown)} Renown ${culture.culturalRenown})!`,
        { icon: "✨", x: settlement.center.x, y: settlement.center.y }
      );
      this.simulation.eventBus?.emit?.("GOLDEN_AGE_STARTED", {
        settlementId: settlement.id,
        settlementName: settlement.name,
        culturalRenown: culture.culturalRenown,
        prestigeTier: getCulturalPrestigeTier(culture.culturalRenown),
        goldenAgeCount: culture.goldenAgeCount,
        untilTick: culture.goldenAgeUntil,
        tick: nowTick
      });
    }

    return true;
  }

  // Periodic culture update
  update(tick) {
    if (!this.simulation || !this.simulation.settlementSystem) return;

    if (tick % 60 === 0) {
      const settlements = Array.from(this.simulation.settlementSystem.settlements.values())
        .sort((a, b) => a.id - b.id);
      const season = this.simulation.clock?.getSeason?.() || "spring";
      const year = this.simulation.clock?.getYear?.() || 1;
      const midSeasonCheck = tick >= 120 && tick % 120 === 0 && Boolean(SEASONAL_FESTIVALS[season]);

      for (const settlement of settlements) {
        if (!settlement.culture || !settlement.culture.values) {
          this.initSettlementCulture(settlement);
        }

        const culture = settlement.culture;
        if (!culture || !culture.values) continue;

        // Culture unlocks traditions as population grows
        const pop = settlement.population || (settlement.agentIds ? settlement.agentIds.size : 0);
        
        if (pop >= 6 && !culture.traditions.includes("granary_tithe")) {
          culture.traditions.push("granary_tithe");
          this.emitCultureEvent(settlement, "Adopted Tradition: Granary Tithe");
        }
        if (pop >= 10 && !culture.traditions.includes("communal_hearth")) {
          culture.traditions.push("communal_hearth");
          this.emitCultureEvent(settlement, "Adopted Tradition: Communal Hearth");
        }
        if (pop >= 15 && !culture.traditions.includes("craft_guilds")) {
          culture.traditions.push("craft_guilds");
          this.emitCultureEvent(settlement, "Adopted Tradition: Craft Guilds");
        }
        if (pop >= 20 && !culture.traditions.includes("militia_drills")) {
          culture.traditions.push("militia_drills");
          this.emitCultureEvent(settlement, "Adopted Tradition: Militia Drills");
        }

        if (
          midSeasonCheck &&
          !settlement.ruined &&
          tick - (culture.lastFestivalTick ?? -999) >= 340 &&
          (settlement.stockpile?.food ?? 0) >= 22
        ) {
          this.tryHostSeasonalFestival(settlement, season, year, tick);
        }

        // Cultural diffusion: exchange values with close settlements
        for (const other of settlements) {
          if (other.id === settlement.id || !other.culture || !other.culture.values) continue;
          const dist = Math.hypot(other.center.x - settlement.center.x, other.center.y - settlement.center.y);
          if (dist < 40) {
            // Slight convergence between neighbors
            for (const key of Object.keys(culture.values)) {
              const otherVal = other.culture.values[key] ?? 0.5;
              const currentVal = culture.values[key] ?? 0.5;
              const diff = otherVal - currentVal;
              culture.values[key] = currentVal + diff * 0.005;
            }
          }
        }
      }
    }
  }

  emitCultureEvent(settlement, title) {
    if (this.simulation && this.simulation.eventBus) {
      this.simulation.eventBus.emit("CULTURE_EVOLVED", {
        settlementId: settlement.id,
        settlementName: settlement.name,
        title
      });
    }
  }

  serialize() {
    return {};
  }

  static deserialize(data, sim) {
    return new CultureSystem(sim);
  }
}
