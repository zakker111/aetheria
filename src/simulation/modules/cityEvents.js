// Deterministic Urban Events & City Growth Engine
// Runs periodically per settlement without Math.random() to bring towns & cities alive
// with artisan booms, grand trade fairs, scholarly breakthroughs, settler influxes,
// architectural renaissances, harbor regattas, civic protests, and epoch milestones.

import { Agent } from "../agent.js";

function getPop(settlement) {
  return settlement.population || settlement.agentIds?.size || 0;
}

function findNearestWalkableTile(sim, cx, cy) {
  const w = sim.world?.width || 128;
  const h = sim.world?.height || 128;
  const bx = Math.floor(cx);
  const by = Math.floor(cy);
  const offsets = [
    [0, 0], [1, 0], [-1, 0], [0, 1], [0, -1],
    [2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, -1], [2, -1], [-2, 1],
  ];
  for (const [dx, dy] of offsets) {
    const tx = bx + dx;
    const ty = by + dy;
    if (tx >= 2 && ty >= 2 && tx < w - 2 && ty < h - 2 && sim.world?.isWalkable?.(tx, ty)) {
      return { x: tx + 0.5, y: ty + 0.5 };
    }
  }
  return null;
}

function hasIntactBuilding(sim, settlement, type) {
  const bonus = sim.getSettlementBuildingBonus?.(settlement.id, type);
  return Boolean(bonus && bonus.count > 0);
}

function adjustCitizens(sim, settlement, fn) {
  if (!settlement.agentIds || typeof sim._agentById !== "function") return;
  for (const aid of settlement.agentIds) {
    const a = sim._agentById(aid);
    if (a && a.alive) fn(a);
  }
}

export function updateCityEvents(sim) {
  const tick = sim?.clock?.tick ?? 0;
  if (!sim || tick < 90 || tick % 90 !== 0) return;
  if (!sim.settlementSystem?.settlements) return;

  const season = sim.clock?.getSeason?.() || "spring";
  const settlements = Array.from(sim.settlementSystem.settlements.values())
    .filter((s) => s && !s.ruined && s.center && getPop(s) >= 4)
    .sort((a, b) => a.id - b.id);

  if (settlements.length === 0) return;

  const slotIndex = Math.floor(tick / 90);

  for (let i = 0; i < settlements.length; i++) {
    const s = settlements[i];
    if ((tick - (s.lastCityEventTick ?? -999)) < 140) continue;

    // Stagger city events deterministically across towns
    if (((s.id * 17 + slotIndex * 11 + (sim.seed ?? 0)) % 2) !== 0) continue;

    const ageObj = sim.civilizationAgeSystem?.getSettlementAge?.(s.id);
    const eraId = ageObj?.ageId || 1;
    const eraName = ageObj?.ageName || "Stone Age";
    const pop = getPop(s);
    const stock = s.stockpile || (s.stockpile = { food: 0, wood: 0, ore: 0, stone: 0 });
    const houses = sim.getSettlementBuildingBonus?.(s.id, "house")?.count || 0;
    const hasWorkshop = hasIntactBuilding(sim, s, "workshop") || hasIntactBuilding(sim, s, "factory");
    const hasMarketOrBank = hasIntactBuilding(sim, s, "market") || hasIntactBuilding(sim, s, "bank");
    const hasFarmOrWindmill = hasIntactBuilding(sim, s, "farm") || hasIntactBuilding(sim, s, "windmill") || hasIntactBuilding(sim, s, "granary");
    const hasDock = hasIntactBuilding(sim, s, "dock");
    const hasApothecary = hasIntactBuilding(sim, s, "apothecary") || hasIntactBuilding(sim, s, "fusion_lab");
    const hasBarracksOrCastle = hasIntactBuilding(sim, s, "barracks") || hasIntactBuilding(sim, s, "castle");
    const activeWonder = sim.civilizationAgeSystem?.getWonderState?.(s.id);
    const govData = sim.governanceSystem?.getSettlementGovernance?.(s.id, { includeCatalog: false });
    const unrest = govData?.unrest || 0;
    const globalCap = sim.maxAgents ?? 420;

    // Build condition-aware pool of eligible civic events
    const candidates = [];

    if (hasWorkshop || pop >= 6) {
      candidates.push("craft_boom");
    }
    if (hasMarketOrBank || pop >= 7) {
      candidates.push("trade_fair");
    }
    candidates.push("scholar_discovery");
    if ((season !== "winter" && hasFarmOrWindmill) || (stock.food || 0) >= 12) {
      candidates.push("bumper_harvest");
    }
    if (sim.agents.length + 1 <= globalCap && ((stock.food || 0) + (stock.bread || 0) >= 18 || houses * 3 > pop)) {
      candidates.push("urban_baby_boom");
    }
    if ((activeWonder && !activeWonder.complete) || (s.buildings && s.buildings.some((b) => b && !b.isRuined && b.health < (b.maxHealth || 100)))) {
      candidates.push("architectural_renaissance");
    }
    if (hasBarracksOrCastle || pop >= 9) {
      candidates.push("militia_parade");
    }
    if (hasDock) {
      candidates.push("harbor_regatta");
    }
    candidates.push("ore_strike");
    if (sim.worldConfig?.disastersEnabled !== false && ((stock.wood || 0) >= 24 || (stock.food || 0) >= 28) && pop >= 8) {
      candidates.push("warehouse_fire");
    }
    if (unrest >= 16 || (pop >= 10 && (stock.food || 0) < pop)) {
      candidates.push("guild_protest");
    }
    if (hasApothecary || eraId >= 4) {
      candidates.push("apothecary_cure");
    }
    if (eraId >= 7) {
      candidates.push("tech_expo");
    }
    if (s.leadership) {
      candidates.push("civic_patronage");
    }

    if (candidates.length === 0) continue;

    const hash = Math.abs((s.id * 37) + (slotIndex * 23) + pop * 7 + eraId * 13);
    const eventKey = candidates[hash % candidates.length];

    let title = "";
    let detail = "";
    let icon = "🏛️";
    let category = "civic";

    if (eventKey === "craft_boom") {
      const bonusWood = 6 + Math.min(8, eraId);
      const bonusOre = 4 + Math.min(6, eraId);
      stock.wood = (stock.wood || 0) + bonusWood;
      stock.ore = (stock.ore || 0) + bonusOre;
      if (activeWonder && !activeWonder.complete) {
        sim.civilizationAgeSystem?.advanceWonderProgress?.(s.id, 12, tick);
      }
      icon = "⚒️";
      category = "civic";
      title = `Artisan Guild Boom in ${s.name}`;
      detail = `Master workshops surged output (+${bonusWood} wood, +${bonusOre} ore${activeWonder && !activeWonder.complete ? ', +12 Wonder progress' : ''}).`;
    } else if (eventKey === "trade_fair") {
      const foodGain = 8 + eraId;
      const woodGain = 5 + Math.floor(eraId / 2);
      stock.food = (stock.food || 0) + foodGain;
      stock.wood = (stock.wood || 0) + woodGain;
      if (!s.stats) s.stats = { births: 0, deaths: 0, buildingsBuilt: 0, warsFought: 0, battlesWon: 0, peakPopulation: pop };
      s.stats.tradeFairsHosted = (s.stats.tradeFairsHosted || 0) + 1;
      if (s.culture) s.culture.culturalRenown = (s.culture.culturalRenown || 10) + 3;
      if (sim.diplomacySystem) {
        for (const other of settlements) {
          if (other.id === s.id) continue;
          const rel = sim.diplomacySystem.getRelation?.(s.id, other.id);
          if (rel && rel.status !== "war") rel.score = Math.min(100, (rel.score || 50) + 2);
        }
      }
      icon = "🪙";
      category = "civic";
      title = `Grand Merchant Fair of ${s.name}`;
      detail = `Caravans packed the square (+${foodGain} food, +${woodGain} wood, +3 Renown).`;
    } else if (eventKey === "scholar_discovery") {
      const kpGain = 18 + eraId * 7;
      sim.civilizationAgeSystem?.grantKnowledge?.(s.id, kpGain);
      adjustCitizens(sim, s, (a) => {
        if (a.needs) a.needs.morale = Math.min(100, (a.needs.morale ?? 70) + 5);
      });
      icon = "📜";
      category = "era";
      title = `Scholarly Treatise Published`;
      detail = `${s.name}'s scholars unveiled new treatises (+${kpGain} Knowledge Points).`;
    } else if (eventKey === "bumper_harvest") {
      const harvest = 14 + eraId * 2;
      stock.food = (stock.food || 0) + harvest;
      icon = "🌾";
      category = "civic";
      title = `Bumper Harvest Celebrated`;
      detail = `Rich fields filled ${s.name}'s granaries (+${harvest} food).`;
    } else if (eventKey === "urban_baby_boom") {
      const tile = findNearestWalkableTile(sim, s.center.x, s.center.y);
      const countToSpawn = (sim.agents.length + 2 <= globalCap && houses * 3 > pop + 1) ? 2 : 1;
      let arrived = 0;
      if (tile) {
        const jobPool = ["farmer", "builder", "craftsman", "scholar", "lumberjack", "miner"];
        for (let k = 0; k < countToSpawn; k++) {
          if (sim.agents.length >= globalCap) break;
          const ox = tile.x + ((k === 0 ? 0.2 : -0.2));
          const oy = tile.y + ((k === 0 ? -0.15 : 0.15));
          const newcomer = new Agent(ox, oy, sim.idGen, 17 + k, sim.world.rng);
          newcomer.lifeStage = "adult";
          newcomer.settlementId = s.id;
          newcomer.factionId = s.factionId ?? null;
          const j = jobPool[(hash + k) % jobPool.length];
          newcomer.job = j;
          newcomer.jobTitle = j.charAt(0).toUpperCase() + j.slice(1);
          sim.addAgent(newcomer);
          sim.world.addToSpatialIndex?.(Math.floor(ox), Math.floor(oy), newcomer);
          s.agentIds.add(newcomer.id);
          sim.settlementSystem.agentSettlementMap.set(newcomer.id, s.id);
          sim.economySystem?.agentJobs?.set(newcomer.id, { job: j, salary: 12, satisfaction: 86, assignedAt: tick });
          newcomer.addLifeEvent?.("MIGRATION", `Settled in ${s.name} during an urban prosperity boom`, tick, "🏡", true);
          arrived++;
        }
        s.population = s.agentIds.size;
        s.peakPopulation = Math.max(s.peakPopulation || 0, s.population);
      }
      if (arrived === 0) {
        stock.food = (stock.food || 0) + 10;
        icon = "🌾";
        category = "civic";
        title = `Hearth Prosperity Feast`;
        detail = `Families gathered at the hearth (+10 food reserves).`;
      } else {
        icon = "🏡";
        category = "civic";
        title = `Settler Influx & Baby Boom (+${arrived})`;
        detail = `Thriving hearths drew ${arrived} new settler${arrived > 1 ? 's' : ''} into ${s.name} (Pop ${s.population}).`;
      }
    } else if (eventKey === "architectural_renaissance") {
      let repaired = 0;
      for (const b of s.buildings || []) {
        if (b && !b.isRuined && b.health < (b.maxHealth || 100)) {
          b.health = Math.min(b.maxHealth || 100, b.health + 30);
          repaired++;
        }
      }
      if (activeWonder && !activeWonder.complete) {
        sim.civilizationAgeSystem?.advanceWonderProgress?.(s.id, 18, tick);
      }
      if (s.culture) s.culture.culturalRenown = (s.culture.culturalRenown || 10) + 4;
      icon = "🏛️";
      category = "wonder";
      title = `Architectural Renaissance`;
      detail = `Master masons restored ${repaired} structures in ${s.name}${activeWonder && !activeWonder.complete ? ' & raised +18 Wonder stages' : ''} (+4 Renown).`;
    } else if (eventKey === "militia_parade") {
      stock.weapon_sword = (stock.weapon_sword || 0) + 2;
      stock.armor_shield = (stock.armor_shield || 0) + 1;
      adjustCitizens(sim, s, (a) => {
        if (a.needs) a.needs.morale = Math.min(100, (a.needs.morale ?? 70) + 8);
      });
      icon = "🛡️";
      category = "war";
      title = `Grand Civic Garrison Parade`;
      detail = `Citizens drilled in the plaza (+2 swords, +1 shield, +8 morale).`;
    } else if (eventKey === "harbor_regatta") {
      stock.food = (stock.food || 0) + 12;
      if (s.culture) s.culture.culturalRenown = (s.culture.culturalRenown || 10) + 4;
      icon = "⚓";
      category = "culture";
      title = `Harbor Regatta & Catch`;
      detail = `Sails crowded ${s.name}'s docks with coastal trade (+12 food, +4 Renown).`;
    } else if (eventKey === "ore_strike") {
      const oreGain = 10 + eraId * 2;
      stock.ore = (stock.ore || 0) + oreGain;
      icon = "⛏️";
      category = "civic";
      title = `Rich Ore Vein Uncovered`;
      detail = `Prospectors struck a fresh seam near ${s.name} (+${oreGain} ore).`;
    } else if (eventKey === "warehouse_fire") {
      const woodLost = Math.min(6, Math.floor((stock.wood || 0) * 0.15));
      const foodLost = Math.min(6, Math.floor((stock.food || 0) * 0.12));
      stock.wood = Math.max(0, (stock.wood || 0) - woodLost);
      stock.food = Math.max(0, (stock.food || 0) - foodLost);
      const emberTile = findNearestWalkableTile(sim, s.center.x + 1, s.center.y);
      if (emberTile && sim.world?.startFire) {
        sim.world.startFire(Math.floor(emberTile.x), Math.floor(emberTile.y), 14);
      }
      icon = "🔥";
      category = "crisis";
      title = `Warehouse Fire Scare Contained`;
      detail = `Bucket brigades doused a blaze in ${s.name}'s storehouses (-${woodLost} wood, -${foodLost} food).`;
    } else if (eventKey === "guild_protest") {
      const policy = sim.governanceSystem?._ensurePolicy?.(s.id);
      if (policy) policy.unrest = Math.min(100, (policy.unrest || 0) + 6);
      icon = "🪧";
      category = "war";
      title = `Artisan Guild Tax Protest`;
      detail = `Crowds petitioned ${s.leadership || 'city magistrates'} over grain & guild dues (+6 unrest).`;
    } else if (eventKey === "apothecary_cure") {
      let healed = 0;
      adjustCitizens(sim, s, (a) => {
        if ((a.health ?? 100) < 98 || a.wounded) {
          a.health = Math.min(100, (a.health ?? 80) + 20);
          if (a.needs) a.needs.health = a.health;
          a.wounded = false;
          healed++;
        }
      });
      const policy = sim.governanceSystem?._ensurePolicy?.(s.id);
      if (policy) policy.unrest = Math.max(0, (policy.unrest || 0) - 4);
      icon = "⚗️";
      category = "civic";
      title = `Apothecaries' Public Cure`;
      detail = `Civic physicians treated ${healed > 0 ? `${healed} citizens` : 'the city wards'} and calmed public anxiety.`;
    } else if (eventKey === "tech_expo") {
      const kp = 30 + eraId * 4;
      sim.civilizationAgeSystem?.grantKnowledge?.(s.id, kp);
      const prog = sim.civilizationAgeSystem?.getNuclearProgram?.(s.id);
      if (prog && prog.unlocked && !prog.deterrenceDisruptedUntil) {
        prog.progress = Math.min(99, (prog.progress || 0) + 12);
      }
      icon = "⚛️";
      category = "era";
      title = `${eraName} Engineering Expo`;
      detail = `Scientists demonstrated new breakthroughs in ${s.name} (+${kp} Knowledge).`;
    } else {
      // civic_patronage
      if (s.culture) s.culture.culturalRenown = (s.culture.culturalRenown || 10) + 5;
      const policy = sim.governanceSystem?._ensurePolicy?.(s.id);
      if (policy) policy.unrest = Math.max(0, (policy.unrest || 0) - 5);
      icon = "🎖️";
      category = "culture";
      title = `Civic Charter & Patronage`;
      detail = `${s.leadership || 'Magistrates'} endowed public works in ${s.name} (+5 Renown, -5 unrest).`;
    }

    s.lastCityEventTick = tick;
    if (!s.stats) {
      s.stats = { births: 0, deaths: 0, buildingsBuilt: 0, warsFought: 0, battlesWon: 0, peakPopulation: pop };
    }
    s.stats.cityEventsCount = (s.stats.cityEventsCount || 0) + 1;

    if (sim.warfareSystem?.combatEffects && sim.warfareSystem.combatEffects.length < 44) {
      sim.warfareSystem.combatEffects.push({
        x: s.center.x,
        y: s.center.y,
        type: "loot",
        label: `${icon} ${title.split(' in ')[0]}`,
        duration: 28,
      });
    }

    sim.eventBus?.emit("CITY_EVENT_OCCURRED", {
      settlementId: s.id,
      settlementName: s.name,
      eventKey,
      title,
      detail,
      icon,
      category,
      eraId,
      eraName,
      x: s.center.x,
      y: s.center.y,
      tick,
    });
  }
}
