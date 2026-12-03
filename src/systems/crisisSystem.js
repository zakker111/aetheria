// World-Shaping Historical Era Crises & Player Counterplay across all 10 Epochs

export const CRISIS_CATALOG = {
  megafauna_winter: {
    id: "megafauna_winter",
    name: "Megafauna Winter",
    icon: "🦣",
    minEra: 1,
    maxEra: 2,
    duration: 240,
    description: "Deep glacial frost thins wild herds and strains hearth food stores.",
    counterplayCost: { food: 8, wood: 10 },
    counterplayLabel: "Light Hearth Bonfires & Ration Dried Meat",
    mitigationBuildings: ["granary", "windmill"],
    effects: { foodSpoil: 4, foodMult: 0.88, unrestDelta: 2 },
  },
  river_deluge: {
    id: "river_deluge",
    name: "River Blight & Deluge",
    icon: "🌊",
    minEra: 2,
    maxEra: 4,
    duration: 240,
    description: "Swollen riverbanks flood early granaries and rot field harvests.",
    counterplayCost: { wood: 14, food: 6 },
    counterplayLabel: "Build Timber Levees & Emergency Granaries",
    mitigationBuildings: ["granary", "windmill", "farm"],
    effects: { foodSpoil: 5, foodMult: 0.85, craftMult: 0.92, unrestDelta: 2 },
  },
  bronze_collapse: {
    id: "bronze_collapse",
    name: "Bronze Trade Collapse",
    icon: "⛓️",
    minEra: 3,
    maxEra: 5,
    duration: 260,
    description: "Disrupted tin & copper routes stall foundries and stir palace unrest.",
    counterplayCost: { ore: 12, wood: 10 },
    counterplayLabel: "Fund Guild Smelters & Caravan Escorts",
    mitigationBuildings: ["market", "workshop", "bank"],
    effects: { craftMult: 0.82, unrestDelta: 3, knowledgeMult: 0.94 },
  },
  imperial_plague: {
    id: "imperial_plague",
    name: "Antonine Fever Plague",
    icon: "🩺",
    minEra: 4,
    maxEra: 6,
    duration: 280,
    description: "Contagious fever sweeps dense urban quarters unless apothecaries quarantine wards.",
    counterplayCost: { food: 12, wood: 12 },
    counterplayLabel: "Dispatch Apothecaries & Quarantine Wards",
    mitigationBuildings: ["apothecary", "church", "granary"],
    effects: { illnessDamage: 3, foodMult: 0.9, unrestDelta: 3 },
  },
  black_pestilence: {
    id: "black_pestilence",
    name: "Black Pestilence & Chill",
    icon: "🕯️",
    minEra: 5,
    maxEra: 7,
    duration: 300,
    description: "Little Ice Age frosts and pestilence test feudal castles and trade fairs.",
    counterplayCost: { food: 15, ore: 8 },
    counterplayLabel: "Open Civic Lazarettos & Reserve Vaults",
    mitigationBuildings: ["apothecary", "castle", "granary"],
    effects: { illnessDamage: 4, foodSpoil: 4, craftMult: 0.88, unrestDelta: 4 },
  },
  reformation_schism: {
    id: "reformation_schism",
    name: "Reformation Schism",
    icon: "📜",
    minEra: 6,
    maxEra: 8,
    duration: 260,
    description: "Pamphlet debates and factional assemblies shake civic ministries and guilds.",
    counterplayCost: { wood: 12, food: 12 },
    counterplayLabel: "Convene Academy Concordat",
    mitigationBuildings: ["academy", "library", "church"],
    effects: { unrestDelta: 4, craftMult: 0.9, knowledgeMult: 1.05 },
  },
  industrial_smog: {
    id: "industrial_smog",
    name: "Industrial Smog & Strikes",
    icon: "🏭",
    minEra: 7,
    maxEra: 9,
    duration: 260,
    description: "Coal soot and factory walkouts choke rail depots until labor reforms pass.",
    counterplayCost: { ore: 14, food: 12 },
    counterplayLabel: "Enact Clean Air Filters & Guild Wages",
    mitigationBuildings: ["apothecary", "academy", "rail_depot"],
    effects: { craftMult: 0.84, illnessDamage: 2, unrestDelta: 4 },
  },
  atomic_brinkmanship: {
    id: "atomic_brinkmanship",
    name: "Atomic Brinkmanship Shock",
    icon: "☢️",
    minEra: 8,
    maxEra: 10,
    duration: 280,
    description: "Fuel shortages and missile alerts strain civil defense across industrial hubs.",
    counterplayCost: { ore: 16, wood: 14 },
    counterplayLabel: "Activate Civil Defense Shelters & Grid Reserves",
    mitigationBuildings: ["radar_station", "research_lab", "nuclear_plant"],
    effects: { unrestDelta: 5, craftMult: 0.88, knowledgeMult: 0.92 },
  },
  cyber_blackout: {
    id: "cyber_blackout",
    name: "Cyber Blackout & Heatwave",
    icon: "⚡",
    minEra: 9,
    maxEra: 10,
    duration: 240,
    description: "Grid intrusions and extreme heat disrupt automated manufacturing and water pumps.",
    counterplayCost: { ore: 18, food: 10 },
    counterplayLabel: "Isolate Core Networks & Deploy Microgrids",
    mitigationBuildings: ["data_hub", "radar_station", "research_lab"],
    effects: { craftMult: 0.82, knowledgeMult: 0.85, unrestDelta: 4 },
  },
  solar_superstorm: {
    id: "solar_superstorm",
    name: "Solar Superstorm Cascade",
    icon: "☀️",
    minEra: 10,
    maxEra: 10,
    duration: 260,
    description: "Severe coronal mass ejections threaten orbital rings and planetary relays.",
    counterplayCost: { ore: 22, food: 12 },
    counterplayLabel: "Raise Magnetic Shielding & Stabilize Fusion Grid",
    mitigationBuildings: ["fusion_lab", "data_hub", "radar_station"],
    effects: { craftMult: 0.84, knowledgeMult: 0.86, unrestDelta: 3 },
  },
};

export const CRISIS_LIST = Object.values(CRISIS_CATALOG).sort((a, b) => a.minEra - b.minEra);

export class CrisisSystem {
  constructor(sim) {
    this.sim = sim;
    this.activeCrises = [];
    this.crisisHistory = [];
    this.lastEvaluationTick = 0;
    this.nextCrisisTick = 420;
    this._nextInstanceId = 1;
  }

  getActiveCrises() {
    return this.activeCrises.map((c) => ({ ...c, effects: { ...(c.effects || {}) } }));
  }

  getSettlementCrisisEffects(settlementId) {
    if (!this.activeCrises.length) return null;
    let craftMult = 1.0;
    let foodMult = 1.0;
    let knowledgeMult = 1.0;
    let unrestDelta = 0;
    let hasMatch = false;

    for (const c of this.activeCrises) {
      if (c.resolved) continue;
      if (c.targetSettlementId != null && c.targetSettlementId !== settlementId) continue;
      hasMatch = true;
      const damp = 1 - Math.min(0.75, (c.mitigation || 0) * 0.65);
      const eff = c.effects || {};
      if (eff.craftMult && eff.craftMult < 1) craftMult *= 1 - (1 - eff.craftMult) * damp;
      if (eff.foodMult && eff.foodMult < 1) foodMult *= 1 - (1 - eff.foodMult) * damp;
      if (eff.knowledgeMult) {
        knowledgeMult *= eff.knowledgeMult < 1 ? 1 - (1 - eff.knowledgeMult) * damp : eff.knowledgeMult;
      }
      if (eff.unrestDelta) unrestDelta += eff.unrestDelta * damp;
    }

    if (!hasMatch) return null;
    return { craftMult, foodMult, knowledgeMult, unrestDelta };
  }

  _computeMitigationForSettlement(settlementId, def) {
    let score = 0;
    for (const bType of def.mitigationBuildings || []) {
      const bonus = this.sim?.getSettlementBuildingBonus?.(settlementId, bType);
      if (bonus && bonus.count > 0) {
        score += 0.16 + Math.min(0.14, bonus.maxLevel * 0.05);
      }
    }
    const govMods = this.sim?.governanceSystem?.getSettlementModifiers?.(settlementId);
    if (govMods) {
      score += (govMods.airDefenseBonus || 0) * 0.5;
      if ((govMods.unrestDelta || 0) <= -3) score += 0.08;
    }
    return Math.min(0.85, Number(score.toFixed(2)));
  }

  triggerCrisis(crisisId, { settlementId = null, tick = null, force = false } = {}) {
    if (!force && this.sim?.worldConfig?.disastersEnabled === false) {
      return { ok: false, reason: "World disasters and crises are disabled" };
    }
    const def = CRISIS_CATALOG[crisisId];
    if (!def) return { ok: false, reason: "Unknown crisis" };
    const now = tick ?? (this.sim?.clock?.tick ?? 0);

    // Avoid duplicating the same crisis type concurrently
    const existing = this.activeCrises.find((c) => !c.resolved && c.crisisId === def.id);
    if (existing) return { ok: false, reason: "Crisis already active", crisis: existing };

    const target = settlementId != null ? this.sim?.settlementSystem?.settlements?.get(settlementId) : null;
    const avgMitigation = target
      ? this._computeMitigationForSettlement(target.id, def)
      : (() => {
          const all = [...(this.sim?.settlementSystem?.settlements?.values() || [])].filter((s) => s && !s.ruined);
          if (!all.length) return 0;
          let sum = 0;
          for (const s of all) sum += this._computeMitigationForSettlement(s.id, def);
          return Number((sum / all.length).toFixed(2));
        })();

    const instance = {
      instanceId: this._nextInstanceId++,
      crisisId: def.id,
      name: def.name,
      icon: def.icon,
      minEra: def.minEra,
      description: def.description,
      targetSettlementId: target ? target.id : null,
      targetSettlementName: target ? target.name : "All Realms",
      startedAtTick: now,
      endsAtTick: now + def.duration,
      mitigation: avgMitigation,
      counterplayCost: { ...(def.counterplayCost || {}) },
      counterplayLabel: def.counterplayLabel,
      countermeasured: false,
      resolved: false,
      effects: { ...(def.effects || {}) },
    };

    this.activeCrises.push(instance);

    this.sim?.eventBus?.emit("CRISIS_STARTED", {
      instanceId: instance.instanceId,
      crisisId: instance.crisisId,
      name: instance.name,
      icon: instance.icon,
      settlementId: instance.targetSettlementId,
      settlementName: instance.targetSettlementName,
      tick: now,
    });

    if (this.sim?.diplomacySystem?.recordDiplomaticEvent) {
      this.sim.diplomacySystem.recordDiplomaticEvent({
        tick: now,
        type: "crisis",
        outcome: "started",
        title: `${def.icon} Era Crisis: ${def.name}`,
        what: `${def.description}`,
        why: `Epoch ${def.minEra}+ world event affecting ${instance.targetSettlementName}.`,
        drivers: [`Mitigation Ready: ${Math.round(avgMitigation * 100)}%`, def.counterplayLabel],
        actors: instance.targetSettlementId != null ? [instance.targetSettlementId] : [],
        actorNames: [instance.targetSettlementName],
        x: target?.center?.x ?? null,
        y: target?.center?.y ?? null,
      });
    }

    return { ok: true, crisis: instance };
  }

  enactCountermeasure(instanceIdOrCrisisId, settlementId = null) {
    const crisis = this.activeCrises.find(
      (c) => !c.resolved && (c.instanceId === instanceIdOrCrisisId || c.crisisId === instanceIdOrCrisisId)
    );
    if (!crisis) return { ok: false, reason: "No matching active crisis" };
    if (crisis.countermeasured) return { ok: false, reason: "Countermeasure already enacted" };

    const settlements = [...(this.sim?.settlementSystem?.settlements?.values() || [])]
      .filter((s) => s && !s.ruined)
      .sort((a, b) => (b.population || 0) - (a.population || 0) || a.id - b.id);
    const payer =
      (settlementId != null ? this.sim?.settlementSystem?.settlements?.get(settlementId) : null) ||
      (crisis.targetSettlementId != null ? this.sim?.settlementSystem?.settlements?.get(crisis.targetSettlementId) : null) ||
      settlements[0];
    if (!payer) return { ok: false, reason: "No active settlement to mobilize" };

    const cost = crisis.counterplayCost || {};
    const st = payer.stockpile || {};
    for (const [resKey, amt] of Object.entries(cost)) {
      if ((st[resKey] || 0) < amt) {
        return { ok: false, reason: `Need ${amt} ${resKey} in ${payer.name} (has ${Math.floor(st[resKey] || 0)})` };
      }
    }
    for (const [resKey, amt] of Object.entries(cost)) {
      st[resKey] = Math.max(0, (st[resKey] || 0) - amt);
    }

    const now = this.sim?.clock?.tick ?? 0;
    crisis.countermeasured = true;
    crisis.mitigation = Math.min(0.95, (crisis.mitigation || 0) + 0.45);
    const remaining = Math.max(20, (crisis.endsAtTick || now) - now);
    crisis.endsAtTick = now + Math.floor(remaining * 0.35);

    this.sim?.eventBus?.emit("CRISIS_COUNTERMEASURE", {
      instanceId: crisis.instanceId,
      crisisId: crisis.crisisId,
      name: crisis.name,
      settlementId: payer.id,
      settlementName: payer.name,
      tick: now,
    });

    return { ok: true, crisis: { ...crisis }, payerName: payer.name };
  }

  _applyCrisisPulse(crisis) {
    const settlements = [...(this.sim?.settlementSystem?.settlements?.values() || [])]
      .filter((s) => s && !s.ruined)
      .sort((a, b) => a.id - b.id);
    const eff = crisis.effects || {};

    for (const s of settlements) {
      if (crisis.targetSettlementId != null && crisis.targetSettlementId !== s.id) continue;
      const def = CRISIS_CATALOG[crisis.crisisId];
      const localMitigation = def ? this._computeMitigationForSettlement(s.id, def) : crisis.mitigation || 0;
      const effectiveMit = Math.min(0.95, Math.max(crisis.mitigation || 0, localMitigation));
      const severity = Math.max(0.1, 1 - effectiveMit);

      if (eff.foodSpoil && s.stockpile) {
        const pop = s.population || s.agentIds?.size || 0;
        const reserveFloor = Math.max(4, Math.floor(pop * 0.75));
        const availableSpoil = Math.max(0, (s.stockpile.food || 0) - reserveFloor);
        const loss = Math.min(availableSpoil, Math.max(1, Math.round(eff.foodSpoil * severity)));
        if (loss > 0) {
          s.stockpile.food = Math.max(0, (s.stockpile.food || 0) - loss);
        }
      }

      if (eff.illnessDamage && s.agentIds && typeof this.sim?._agentById === "function") {
        // Deterministically nudge up to 2 agents' health slightly during severe plagues
        let affected = 0;
        const ids = Array.from(s.agentIds).sort((a, b) => a - b);
        for (const aid of ids) {
          if (affected >= 2) break;
          const a = this.sim._agentById(aid);
          if (a && a.alive && (a.id + (this.sim.clock?.tick || 0)) % 5 === 0) {
            const dmg = Math.max(1, Math.round(eff.illnessDamage * severity));
            a.health = Math.max(8, (a.health || 100) - dmg);
            affected++;
          }
        }
      }
    }
  }

  update(tick) {
    if (!this.sim?.settlementSystem?.settlements) return;

    // Resolve or cleanly cancel crises if disasters toggle is disabled
    if (this.sim?.worldConfig?.disastersEnabled === false) {
      if (this.activeCrises.length > 0) {
        this.activeCrises = [];
      }
      return;
    }

    if (tick - this.lastEvaluationTick < 40) return;
    this.lastEvaluationTick = tick;

    // Process active crises & resolve expired ones
    const remaining = [];
    for (const c of this.activeCrises) {
      if (c.resolved) continue;
      if (tick >= c.endsAtTick) {
        c.resolved = true;
        c.resolvedAtTick = tick;
        this.crisisHistory.unshift({
          crisisId: c.crisisId,
          name: c.name,
          icon: c.icon,
          startedAtTick: c.startedAtTick,
          resolvedAtTick: tick,
          countermeasured: c.countermeasured,
          targetSettlementName: c.targetSettlementName,
        });
        if (this.crisisHistory.length > 20) this.crisisHistory.length = 20;
        this.sim?.eventBus?.emit("CRISIS_RESOLVED", {
          instanceId: c.instanceId,
          crisisId: c.crisisId,
          name: c.name,
          countermeasured: c.countermeasured,
          tick,
        });
      } else {
        this._applyCrisisPulse(c);
        remaining.push(c);
      }
    }
    this.activeCrises = remaining;

    // Trigger next deterministic era crisis once settlements are established
    if (this.activeCrises.length === 0 && tick >= this.nextCrisisTick) {
      const settlements = [...this.sim.settlementSystem.settlements.values()]
        .filter((s) => s && !s.ruined && (s.population || s.agentIds?.size || 0) >= 7)
        .sort((a, b) => (b.population || 0) - (a.population || 0) || a.id - b.id);
      if (settlements.length > 0) {
        const dominantAge = this.sim.civilizationAgeSystem?.getDominantAge?.()?.id || 1;
        const candidates = CRISIS_LIST.filter((c) => dominantAge >= c.minEra && dominantAge <= c.maxEra);
        const pool = candidates.length > 0 ? candidates : CRISIS_LIST;
        const hash = Math.abs(Math.floor(tick / 40) * 13 + dominantAge * 7 + settlements.length * 3);
        const picked = pool[hash % pool.length] || pool[0];
        const target = settlements[(hash + settlements[0].id) % settlements.length] || settlements[0];
        this.triggerCrisis(picked.id, { settlementId: target.id, tick });
        this.nextCrisisTick = tick + 840 + ((hash % 6) * 40);
      } else {
        this.nextCrisisTick = tick + 160;
      }
    }
  }

  serialize() {
    return {
      lastEvaluationTick: this.lastEvaluationTick,
      nextCrisisTick: this.nextCrisisTick,
      nextInstanceId: this._nextInstanceId,
      activeCrises: this.activeCrises.map((c) => ({
        ...c,
        counterplayCost: { ...(c.counterplayCost || {}) },
        effects: { ...(c.effects || {}) },
      })),
      crisisHistory: this.crisisHistory.map((h) => ({ ...h })),
    };
  }

  static deserialize(data, sim) {
    const sys = new CrisisSystem(sim);
    if (!data) return sys;
    sys.lastEvaluationTick = data.lastEvaluationTick ?? 0;
    sys.nextCrisisTick = data.nextCrisisTick ?? 420;
    sys._nextInstanceId = data.nextInstanceId ?? 1;
    sys.activeCrises = Array.isArray(data.activeCrises)
      ? data.activeCrises.map((c) => ({
          ...c,
          counterplayCost: { ...(c.counterplayCost || {}) },
          effects: { ...(c.effects || {}) },
        }))
      : [];
    sys.crisisHistory = Array.isArray(data.crisisHistory) ? data.crisisHistory.map((h) => ({ ...h })) : [];
    return sys;
  }
}
