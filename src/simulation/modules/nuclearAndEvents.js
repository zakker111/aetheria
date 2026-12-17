import { WorldState } from "../../core/worldState.js";
import { Resource } from "../resource.js";
import { getSettlementBuildingBonus } from "./settlementEconomy.js";

export function updateEvents(sim) {
  if (sim.clock.tick % 50 === 0) {
    const newEvent = sim.eventSystem.checkForNewEvents(
      sim.clock.tick,
      sim.agents,
      Array.from(sim.settlementSystem.settlements.values()),
      sim.world
    );

    if (newEvent) {
      sim.eventSystem.applyEventEffects(newEvent, sim);
      sim.eventBus.emit("EVENT_OCCURRED", newEvent);
    }
  }

  sim.eventSystem.updateActiveEvents(sim.clock.tick, sim);
}

export function updateFactions(sim) {
  if (sim.clock.tick % 100 === 33 && sim.agents.length > 10) {
    sim.factionSystem.checkForNewFactions(sim.agents, sim.relationshipSystem);
  }

  if (sim.clock.tick % 30 === 0) {
    sim.factionSystem.recruitMembers(
      sim.agents,
      sim.settlementSystem.settlements,
      sim.relationshipSystem
    );
  }

  if (sim.clock.tick % 50 === 0) {
    sim.factionSystem.updateDiplomacy();
  }

  if (sim.clock.tick % 20 === 0) {
    sim.factionSystem.processConflicts(sim.agents, sim.settlementSystem);
  }

  if (sim.clock.tick % 100 === 67) {
    sim.factionSystem.evolveBeliefs(sim.agents);
  }
}

export function updateResources(sim) {
  const season = sim.clock.getSeason();
  const seasonFertility = WorldState.seasonFertility(season);
  const weatherType = sim.weatherSystem?.currentWeather?.type || sim.weatherSystem?.currentWeather || "clear";
  const isRaining = weatherType === "rain" || weatherType === "storm";
  const envBoost = (isRaining ? 1.6 : 1.0) * seasonFertility;

  const resList = sim.resources;
  const world = sim.world;
  for (let i = 0, len = resList.length; i < len; i++) {
    const resource = resList[i];
    if (resource.destroyed || resource.exhausted) continue;
    if (!resource.depleted && resource.amount >= resource.maxAmount &&
        (resource.resourceType !== "wood" || (resource.growthProgress >= 100 && resource.growthStage === "ancient"))) {
      continue;
    }
    resource.update(envBoost, world);
  }

  if (sim.groundItems.length > 0) {
    let writeIdx = 0;
    for (let i = 0; i < sim.groundItems.length; i++) {
      const it = sim.groundItems[i];
      it.update();
      if (!it.destroyed && it.total() > 0) {
        sim.groundItems[writeIdx++] = it;
      }
    }
    sim.groundItems.length = writeIdx;
  }

  if (sim.clock.tick % 30 === 0) {
    maintainWorldResources(sim);
  }
}

export function maintainWorldResources(sim) {
  let foodCount = 0;
  let woodCount = 0;
  let oreCount = 0;

  if (sim.clock.tick % 300 === 0 && sim.resources.length > 0) {
    let rw = 0;
    for (let i = 0; i < sim.resources.length; i++) {
      const r = sim.resources[i];
      if (!r.destroyed) {
        sim.resources[rw++] = r;
        if (!r.depleted && r.amount > 0) {
          if (r.resourceType === "food") foodCount++;
          else if (r.resourceType === "wood") woodCount++;
          else if (r.resourceType === "ore") oreCount++;
        }
      } else {
        sim.world.entityRegistry?.delete(r.id);
      }
    }
    sim.resources.length = rw;
  } else {
    const resList = sim.resources;
    for (let i = 0, len = resList.length; i < len; i++) {
      const r = resList[i];
      if (r.destroyed || r.depleted || r.amount <= 0) continue;
      if (r.resourceType === "food") foodCount++;
      else if (r.resourceType === "wood") woodCount++;
      else if (r.resourceType === "ore") oreCount++;
    }
  }

  const season = sim.clock.getSeason();
  const fertility = WorldState.seasonFertility(season);
  const weatherType = sim.weatherSystem?.currentWeather?.type || sim.weatherSystem?.currentWeather || "clear";
  const isRaining = weatherType === "rain" || weatherType === "storm";

  const areaScale = (sim.world.width * sim.world.height) / (128 * 128);
  const targetWood = Math.max(80, Math.round(150 * areaScale));
  if (woodCount < targetWood) {
    const needed = Math.max(1, Math.min(12, Math.round((targetWood - woodCount) * (isRaining ? 1.4 : 1.0) * fertility)));
    for (let k = 0; k < needed; k++) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const x = Math.floor(sim._rng().next() * (sim.world.width - 4)) + 2;
        const y = Math.floor(sim._rng().next() * (sim.world.height - 4)) + 2;
        const terrain = sim.world.getTerrain(x, y);
        if (terrain && (terrain.biome === "forest" || terrain.biome === "jungle" || terrain.biome === "grassland") && sim.world.isWalkable(x, y)) {
          const entities = sim.world.getEntitiesAt(x, y);
          if (!entities.some((e) => e.type === "resource" || e.type === "building")) {
            const res = new Resource(x, y, "wood", 10, sim.idGen, { growthStage: "sapling", growthProgress: 12 });
            sim.resources.push(res);
            sim.world.addToSpatialIndex(x, y, res);
            woodCount++;
            break;
          }
        }
      }
    }
  }

  const targetFood = Math.max(70, Math.round(140 * areaScale));
  if (foodCount < targetFood) {
    const needed = Math.max(1, Math.min(12, Math.round((targetFood - foodCount) * (isRaining ? 1.4 : 1.0) * fertility)));
    for (let k = 0; k < needed; k++) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const x = Math.floor(sim._rng().next() * (sim.world.width - 4)) + 2;
        const y = Math.floor(sim._rng().next() * (sim.world.height - 4)) + 2;
        const terrain = sim.world.getTerrain(x, y);
        if (terrain && (terrain.biome === "grassland" || terrain.biome === "savanna" || terrain.biome === "beach" || terrain.biome === "forest") && sim.world.isWalkable(x, y)) {
          const entities = sim.world.getEntitiesAt(x, y);
          if (!entities.some((e) => e.type === "resource" || e.type === "building")) {
            const res = new Resource(x, y, "food", Math.floor(30 + sim._rng().next() * 25), sim.idGen);
            sim.resources.push(res);
            sim.world.addToSpatialIndex(x, y, res);
            foodCount++;
            break;
          }
        }
      }
    }
  }

  const targetOre = Math.max(30, Math.round(48 * areaScale));
  if (oreCount < targetOre && (sim.clock.tick % 90 === 0)) {
    const needed = Math.min(3, targetOre - oreCount);
    for (let k = 0; k < needed; k++) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const x = Math.floor(sim._rng().next() * (sim.world.width - 4)) + 2;
        const y = Math.floor(sim._rng().next() * (sim.world.height - 4)) + 2;
        const terrain = sim.world.getTerrain(x, y);
        if (terrain && (terrain.biome === "mountain" || terrain.biome === "highland" || terrain.biome === "tundra") && sim.world.isWalkable(x, y)) {
          const entities = sim.world.getEntitiesAt(x, y);
          if (!entities.some((e) => e.type === "resource" || e.type === "building")) {
            const res = new Resource(x, y, "ore", Math.floor(35 + sim._rng().next() * 25), sim.idGen, { exhaustionsRemaining: 1 });
            sim.resources.push(res);
            sim.world.addToSpatialIndex(x, y, res);
            oreCount++;
            break;
          }
        }
      }
    }
  }
}

export function updateBuildings(sim) {
  const tick = sim.clock.tick;
  const season = sim.clock.getSeason();
  const fertility = WorldState.seasonFertility(season);
  const settlements = sim.settlementSystem?.settlements;

  const windmillPowerBySettlement = sim._windmillPowerCache || (sim._windmillPowerCache = new Map());
  windmillPowerBySettlement.clear();

  const bList = sim.buildings;
  for (let bi = 0, bLen = bList.length; bi < bLen; bi++) {
    const building = bList[bi];
    if (!building) continue;
    if (typeof building.update === "function") building.update();
    if (!building.complete || building.isRuined) continue;

    const lvl = building.level || 1;
    const lvlMult = typeof building.getLevelMultiplier === "function" ? building.getLevelMultiplier() : (1 + (lvl - 1) * 0.45);
    const settlement = building.settlementId != null ? settlements?.get(building.settlementId) : null;

    if (building.buildingType === "farm") {
      const farmInterval = season === "winter"
        ? (lvl >= 3 ? 110 : lvl === 2 ? 150 : 200)
        : (lvl >= 3 ? 30 : lvl === 2 ? 40 : 50);
      if (tick % farmInterval === 0) {
        let wmPower = 0;
        if (building.settlementId != null) {
          wmPower = windmillPowerBySettlement.get(building.settlementId);
          if (wmPower === undefined) {
            wmPower = getSettlementBuildingBonus(sim, building.settlementId, "windmill").power;
            windmillPowerBySettlement.set(building.settlementId, wmPower);
          }
        }
        const cropCap = (lvl >= 2 || wmPower > 0) ? 4 : 3;
        let nearFood = 0;
        const nearRes = sim.world._getScanBuckets
          ? sim.world._getScanBuckets(Math.floor(building.x), Math.floor(building.y), 7).resources
          : sim.resources;
        for (let r = 0; r < nearRes.length; r++) {
          const res = nearRes[r];
          if (!res.destroyed && !res.depleted && res.resourceType === "food" &&
              Math.abs(res.x - building.x) <= 4 && Math.abs(res.y - building.y) <= 4) {
            nearFood++;
            if (nearFood >= cropCap) break;
          }
        }
        const maxResCap = Math.max(700, Math.round(700 * ((sim.world.width * sim.world.height) / (128 * 128))));
        if (nearFood < cropCap && sim.resources.length < maxResCap) {
          const fx = Math.floor(building.x + (sim._rng().next() - 0.5) * 4);
          const fy = Math.floor(building.y + (sim._rng().next() - 0.5) * 4);
          if (fx >= 2 && fx < sim.world.width - 2 && fy >= 2 && fy < sim.world.height - 2 && sim.world.isWalkable(fx, fy)) {
            const entities = sim.world.getEntitiesAt(fx, fy);
            const hasFood = entities.some((e) => e.type === "resource" && e.resourceType === "food");
            if (!hasFood) {
              const wmMult = 1 + Math.min(0.9, wmPower * 0.3);
              const amount = Math.round(30 * fertility * lvlMult * wmMult);
              if (amount > 0) {
                const crop = new Resource(fx, fy, "food", amount, sim.idGen);
                sim.resources.push(crop);
                sim.world.addToSpatialIndex(fx, fy, crop);
              }
            }
          }
        }
      }
    }

    if (building.buildingType === "windmill" && tick % 60 === 0 && settlement && !settlement.ruined) {
      settlement.stockpile = settlement.stockpile || { food: 0, wood: 0, ore: 0 };
      settlement.stockpile.food = (settlement.stockpile.food || 0) + (3 + (lvl - 1) * 2);
    }

    if (building.buildingType === "granary" && lvl >= 2 && tick % 60 === 0 && settlement && !settlement.ruined) {
      settlement.stockpile = settlement.stockpile || { food: 0, wood: 0, ore: 0 };
      settlement.stockpile.food = (settlement.stockpile.food || 0) + (lvl - 1) * 2;
    }

    if (building.buildingType === "house" && tick % 40 === 0) {
      const restGain = 4 + (lvl - 1) * 2;
      const healGain = 2 + (lvl - 1);
      const nearAgents = sim.world.getNearbyAgents
        ? sim.world.getNearbyAgents(building.x, building.y, 6)
        : sim.agents;
      for (let j = 0; j < nearAgents.length; j++) {
        const a = nearAgents[j];
        if (!a || !a.alive) continue;
        if (building.settlementId != null && a.settlementId !== building.settlementId) continue;
        if (Math.abs(a.x - building.x) <= 3.5 && Math.abs(a.y - building.y) <= 3.5) {
          if (a.needs) {
            a.needs.rest = Math.min(100, (a.needs.rest ?? 60) + restGain);
          }
          if ((a.health ?? 100) < 100) {
            a.health = Math.min(100, (a.health ?? 100) + healGain);
            if (a.needs) a.needs.health = a.health;
            if (a.combat) a.combat.health = a.health;
          }
        }
      }
    }

    if (building.buildingType === "inn" && tick % 40 === 0 && building.settlementId != null) {
      const restBoost = 6 + (lvl - 1) * 3;
      const socialBoost = 10 + (lvl - 1) * 5;
      const ids = settlement?.agentIds;
      if (ids) {
        for (const aid of ids) {
          const a = sim._agentById(aid);
          if (!a || !a.alive || a.settlementId !== building.settlementId) continue;
          if (Math.hypot(a.x - building.x, a.y - building.y) <= 12) {
            if (a.needs) {
              a.needs.rest = Math.min(100, (a.needs.rest ?? 60) + restBoost);
              a.needs.social = Math.min(100, (a.needs.social ?? 60) + socialBoost);
            }
          }
        }
      }
    }

    if (building.buildingType === "apothecary" && tick % 30 === 0 && building.settlementId != null) {
      const healAmt = lvl >= 3 ? 18 : lvl === 2 ? 12 : 7;
      const ids = settlement?.agentIds;
      if (ids) {
        for (const aid of ids) {
          const a = sim._agentById(aid);
          if (!a || !a.alive || a.settlementId !== building.settlementId) continue;
          if ((a.health ?? 100) >= 100 && !a.wounded) continue;
          if (Math.hypot(a.x - building.x, a.y - building.y) <= 20) {
            a.health = Math.min(100, (a.health ?? 100) + healAmt);
            if (a.needs) a.needs.health = a.health;
            if (a.combat) a.combat.health = a.health;
            if (a.wounded && a.health >= 65) {
              a.wounded = false;
            }
          }
        }
      }
    }

    if (building.buildingType === "bank" && tick % 90 === 0 && settlement && !settlement.ruined) {
      const div = lvl >= 3 ? 5 : lvl === 2 ? 3 : 2;
      const keys = ["food", "wood", "ore"];
      const resKey = keys[(Math.floor(tick / 90) + (building.id || 0)) % keys.length];
      settlement.stockpile = settlement.stockpile || { food: 0, wood: 0, ore: 0 };
      settlement.stockpile[resKey] = (settlement.stockpile[resKey] || 0) + div;
    }

    if (building.buildingType === "academy" && tick % 60 === 0 && building.settlementId != null) {
      const ids = settlement?.agentIds;
      if (ids) {
        for (const aid of ids) {
          const a = sim._agentById(aid);
          if (!a || !a.alive || a.settlementId !== building.settlementId) continue;
          if (Math.hypot(a.x - building.x, a.y - building.y) <= 14) {
            if (a.needs) {
              a.needs.social = Math.min(100, (a.needs.social ?? 60) + 5 + lvl * 2);
            }
            if (a.skills && a.job === "scholar") {
              a.skills.crafting = Math.min(10, (a.skills.crafting ?? 1) + 0.05 * lvl);
            }
          }
        }
      }
    }

    if (building.buildingType === "rail_depot" && tick % 80 === 0 && settlement && !settlement.ruined) {
      const haul = 2 + lvl;
      settlement.stockpile = settlement.stockpile || { food: 0, wood: 0, ore: 0 };
      settlement.stockpile.ore = (settlement.stockpile.ore || 0) + haul;
      settlement.stockpile.wood = (settlement.stockpile.wood || 0) + Math.max(1, haul - 1);
    }

    if (building.buildingType === "data_hub" && tick % 70 === 0 && settlement && !settlement.ruined) {
      settlement.stockpile = settlement.stockpile || { food: 0, wood: 0, ore: 0 };
      settlement.stockpile.food = (settlement.stockpile.food || 0) + (1 + lvl);
      const ids = settlement.agentIds;
      if (ids) {
        for (const aid of ids) {
          const a = sim._agentById(aid);
          if (!a || !a.alive || a.settlementId !== building.settlementId) continue;
          if (a.needs && Math.hypot(a.x - building.x, a.y - building.y) <= 18) {
            a.needs.morale = Math.min(100, (a.needs.morale ?? 65) + 3 + lvl);
          }
        }
      }
    }

    if (building.buildingType === "fusion_lab" && tick % 60 === 0 && settlement && !settlement.ruined) {
      const yieldAmt = 2 + lvl * 2;
      settlement.stockpile = settlement.stockpile || { food: 0, wood: 0, ore: 0 };
      settlement.stockpile.food = (settlement.stockpile.food || 0) + yieldAmt;
      settlement.stockpile.ore = (settlement.stockpile.ore || 0) + yieldAmt;
      const ids = settlement.agentIds;
      if (ids) {
        for (const aid of ids) {
          const a = sim._agentById(aid);
          if (!a || !a.alive || a.settlementId !== building.settlementId) continue;
          if ((a.health ?? 100) < 100 && Math.hypot(a.x - building.x, a.y - building.y) <= 22) {
            a.health = Math.min(100, (a.health ?? 100) + 6 + lvl * 2);
            if (a.needs) a.needs.health = a.health;
          }
        }
      }
    }
  }
}

export function detonateNuclearStrike(
  sim,
  { x, y, attackerSettlementId = null, targetSettlementId = null, targetType = null, targetLabel = null, reason = "Strategic Nuclear Strike", isGodPower = false, isRetaliation = false, bypassRadar = false } = {}
) {
  const tick = sim.clock?.tick ?? 0;
  const W = sim.world.width || 160;
  const H = sim.world.height || 160;
  const cx = Math.max(1, Math.min(W - 2, Math.floor(x ?? W / 2)));
  const cy = Math.max(1, Math.min(H - 2, Math.floor(y ?? H / 2)));

  const attacker = attackerSettlementId != null ? sim.settlementSystem?.settlements?.get(attackerSettlementId) : null;
  const target = targetSettlementId != null ? sim.settlementSystem?.settlements?.get(targetSettlementId) : null;

  if (!isGodPower && !bypassRadar && sim.fortificationSystem?.tryInterceptNuclearStrike) {
    const intercept = sim.fortificationSystem.tryInterceptNuclearStrike(
      cx,
      cy,
      attackerSettlementId,
      targetSettlementId,
      false
    );
    if (intercept?.intercepted) {
      return { x: cx, y: cy, casualties: 0, buildingsRuined: 0, intercepted: true };
    }
  }

  const attackerEraId = attackerSettlementId != null
    ? (sim.civilizationAgeSystem?.getSettlementAge?.(attackerSettlementId)?.ageId || 8)
    : 8;
  const isNuclearAgeYield = attackerEraId >= 8 || isGodPower;

  // Launch-on-Warning: evaluate target's nuclear deterrence & launch readiness BEFORE ground zero ruins its silos
  const preStrikeTargetProg = (!isGodPower && !isRetaliation && target && attacker && !target.ruined && !attacker.ruined && attacker.id !== target.id)
    ? sim.civilizationAgeSystem?.getNuclearProgram?.(target.id)
    : null;
  const preStrikeTargetInfra = preStrikeTargetProg
    ? sim.civilizationAgeSystem?.getNuclearInfrastructureStatus?.(target.id)
    : null;
  const preStrikeCanRetaliate = Boolean(
    preStrikeTargetProg &&
    preStrikeTargetProg.unlocked &&
    preStrikeTargetProg.warheads > 0 &&
    !((preStrikeTargetProg.deterrenceDisruptedUntil || 0) > tick || preStrikeTargetInfra?.deterrenceDisrupted) &&
    (preStrikeTargetInfra ? preStrikeTargetInfra.canLaunch : true) &&
    (preStrikeTargetProg.lastRetaliationTick ?? -999) <= tick - 30
  );

  const craterRadius = isNuclearAgeYield ? 6 : 5;
  const falloutRadius = isNuclearAgeYield ? 11 : 9;
  const fireBound = isNuclearAgeYield ? 5 : 4;
  const buildingRadius = isNuclearAgeYield ? 10.5 : 8.5;
  const coreRuinRadius = isNuclearAgeYield ? 5.5 : 4.5;
  const wallBreachRadius = isNuclearAgeYield ? 7.2 : 5.5;
  const vaporizeRadius = isNuclearAgeYield ? 6.0 : 4.5;
  const shockRadius = isNuclearAgeYield ? 13.5 : 10.5;

  sim.world.addCrater(cx, cy, craterRadius, 255);
  sim.world.addFallout(cx, cy, falloutRadius, 255);

  for (let dy = -fireBound; dy <= fireBound; dy++) {
    for (let dx = -fireBound; dx <= fireBound; dx++) {
      const d = Math.hypot(dx, dy);
      if (d >= 2 && d <= (fireBound + 0.4) && ((dx * dx + dy * dy + tick) % 3 === 0)) {
        const fx = cx + dx;
        const fy = cy + dy;
        if (fx >= 0 && fx < W && fy >= 0 && fy < H && sim.world.isWalkable(fx, fy)) {
          sim.world.startFire(fx, fy, 50);
        }
      }
    }
  }

  let buildingsRuined = 0;
  if (Array.isArray(sim.buildings)) {
    for (const b of sim.buildings) {
      if (!b || b.isRuined) continue;
      const d = Math.hypot(b.x - cx, b.y - cy);
      if (d <= buildingRadius) {
        const isMonument = Boolean(b.isHeritage || (typeof b.isMonument === "function" && b.isMonument()));
        if (isMonument && d > coreRuinRadius * 0.65 && typeof b.applyDamage === "function") {
          b.applyDamage(Math.round((b.maxHealth || 500) * 0.72), { cause: "nuclear_outer", tick, allowDestruction: false });
        } else {
          const dmg = d <= coreRuinRadius ? (b.maxHealth || 200) : Math.round((b.maxHealth || 200) * 0.7);
          b.health = Math.max(0, (b.health ?? 100) - dmg);
          if (b.health <= 0 || d <= coreRuinRadius) {
            b.health = 0;
            b.isRuined = true;
            b.ruinedAtTick = tick;
            buildingsRuined++;
            sim.eventBus.emit("building_destroyed", { building: b, cause: "nuclear_strike" });
          }
        }
      }
    }
    if (buildingsRuined > 0) sim._invalidateBuildingCache?.();
  }

  if (sim.fortificationSystem?.segments?.size > 0) {
    const attackerLabel = attacker?.name || "Nuclear Blast";
    for (const seg of sim.fortificationSystem.segments.values()) {
      if (!seg || seg.state === "breach" || seg.hp <= 0) continue;
      const d = Math.hypot(seg.x + 0.5 - cx, seg.y + 0.5 - cy);
      if (d <= wallBreachRadius) {
        sim.fortificationSystem.damageSegment(seg, seg.maxHp + 100, attackerLabel, null, { silent: true });
      } else if (d <= buildingRadius) {
        const dmg = Math.round((seg.maxHp || 200) * 0.65);
        sim.fortificationSystem.damageSegment(seg, dmg, attackerLabel, null, { silent: true });
      }
    }
  }

  let casualties = 0;
  const casualtiesBySettlement = new Map();
  for (const a of sim.agents) {
    if (!a || !a.alive) continue;
    const d = Math.hypot(a.x - cx, a.y - cy);
    if (d <= vaporizeRadius) {
      if (!a._heirloomBequeathed && sim.ageSystem?._bequeathHeirloomOnDeath) {
        sim.ageSystem._bequeathHeirloomOnDeath(a);
      }
      a.health = 0;
      if (a.needs) a.needs.health = 0;
      if (a.combat) a.combat.health = 0;
      a.alive = false;
      a.deathCause = "nuclear_blast";
      if (typeof a.addLifeEvent === "function") {
        a.addLifeEvent("DEATH", "Vaporized in a nuclear detonation", tick, "☢️", true);
      }
      sim._recordDeadDossier(a, "nuclear_blast");
      casualties++;
      if (a.settlementId != null) {
        casualtiesBySettlement.set(a.settlementId, (casualtiesBySettlement.get(a.settlementId) || 0) + 1);
      }
    } else if (d <= shockRadius) {
      const dmg = Math.round((isNuclearAgeYield ? 80 : 65) - (d - vaporizeRadius) * 5);
      a.health = Math.max(0, (a.health ?? 100) - dmg);
      if (a.needs) a.needs.health = a.health;
      if (a.combat) a.combat.health = a.health;
      if (a.health <= 0) {
        if (!a._heirloomBequeathed && sim.ageSystem?._bequeathHeirloomOnDeath) {
          sim.ageSystem._bequeathHeirloomOnDeath(a);
        }
        a.alive = false;
        a.deathCause = "nuclear_blast";
        if (typeof a.addLifeEvent === "function") {
          a.addLifeEvent("DEATH", "Perished in the nuclear shockwave", tick, "☢️", true);
        }
        sim._recordDeadDossier(a, "nuclear_blast");
        casualties++;
        if (a.settlementId != null) {
          casualtiesBySettlement.set(a.settlementId, (casualtiesBySettlement.get(a.settlementId) || 0) + 1);
        }
      } else {
        if (typeof a.remember === "function") {
          a.remember("SURVIVED_NUKE", tick, { x: a.x, y: a.y, rep: -1 });
        }
        if (typeof a.addLifeEvent === "function") {
          a.addLifeEvent("NUKE", "Survived a blinding nuclear flash", tick, "☢️", true);
        }
      }
    }
  }

  if (sim.diplomacySystem && attacker) {
    for (const war of sim.diplomacySystem.activeWars || []) {
      if (!war || !war.active) continue;
      if (war.attackerId !== attacker.id && war.defenderId !== attacker.id) continue;
      const oppId = war.attackerId === attacker.id ? war.defenderId : war.attackerId;
      const oppLosses = casualtiesBySettlement.get(oppId) || (target && target.id === oppId ? casualties : 0);
      if (!isGodPower && (target?.id === oppId || oppLosses > 0)) {
        war.totalWar = true;
        war.atomicEscalated = true;
        war.nuclearStrikesCount = (war.nuclearStrikesCount || 0) + 1;
        if (war.casusBelli && !war.casusBelli.includes("Total War")) {
          war.casusBelli = `${war.casusBelli} (Total War)`;
        }
      }
      if (oppLosses > 0) {
        war.casualties = war.casualties || {};
        war.casualties[oppId] = (war.casualties[oppId] || 0) + oppLosses;
        war.weariness = war.weariness || {};
        war.weariness[oppId] = (war.weariness[oppId] || 0) + Math.min(35, oppLosses * 3);
      }
    }
  }

  const blastTargetTag = targetType === "warband" && target
    ? `${target.name} Warband`
    : targetType === "houses" && target
      ? `${target.name} Houses`
      : target?.name || null;
  const blastTitle = blastTargetTag ? `Atomic Ground Zero: ${blastTargetTag}` : "Atomic Ground Zero";
  sim.world.addSkullMonument(blastTitle, cx, cy, Math.max(1, casualties), "nuke", tick);

  if (sim.warfareSystem && Array.isArray(sim.warfareSystem.combatEffects)) {
    sim.warfareSystem.combatEffects.push({
      type: "nuke",
      x: cx,
      y: cy,
      radius: isNuclearAgeYield ? 12 : 10,
      tick,
      duration: 55
    });
  }

  if (target) {
    let aliveTargetPop = 0;
    for (const a of sim.agents) {
      if (a && a.alive && a.settlementId === target.id) aliveTargetPop++;
    }
    if (aliveTargetPop === 0 && typeof sim.settlementSystem?.collapseSettlement === "function") {
      sim.settlementSystem.collapseSettlement(
        target.id,
        isGodPower ? "Obliterated by Divine Atomic Fire" : `Nuclear annihilation by ${attacker?.name || "a rival power"}`,
        attacker?.id ?? null,
        tick
      );
    } else if (buildingsRuined >= 3 && aliveTargetPop <= 2) {
      target.ruined = true;
      target.ruinsTicks = Math.max(target.ruinsTicks || 0, 20);
      target.collapseReason = `Devastated by atomic strike (${reason})`;
    }
  }

  if (sim.diplomacySystem) {
    if (attacker && sim.settlementSystem?.settlements) {
      for (const other of sim.settlementSystem.settlements.values()) {
        if (!other || other.id === attacker.id || other.ruined) continue;
        const rel = sim.diplomacySystem.getRelation(other.id, attacker.id);
        if (rel) {
          rel.score = Math.max(-100, (rel.score || 0) - 25);
        }
        sim.diplomacySystem.addGrievance(other.id, attacker.id, "Atomic Atrocity", 20);
      }
    }
    const actorIds = [];
    const actorNames = [];
    if (attacker) { actorIds.push(attacker.id); actorNames.push(attacker.name); }
    if (target) { actorIds.push(target.id); actorNames.push(target.name); }
    const strikeAreaLabel = targetLabel || (target?.name || `(${cx}, ${cy})`);
    sim.diplomacySystem.recordDiplomaticEvent({
      tick,
      type: "nuke",
      outcome: isRetaliation ? "retaliated" : "detonated",
      title: isRetaliation
        ? `☢️ MAD Nuclear Retaliation on ${blastTargetTag || `(${cx}, ${cy})`}`
        : blastTargetTag ? `Atomic Strike on ${blastTargetTag}` : `Nuclear Detonation (${cx}, ${cy})`,
      what: attacker
        ? `${attacker.name} detonated a nuclear warhead targeting ${strikeAreaLabel}, killing ${casualties} and ruining ${buildingsRuined} buildings.`
        : `A nuclear detonation struck ${strikeAreaLabel}, killing ${casualties} and ruining ${buildingsRuined} buildings.`,
      why: reason,
      drivers: [
        `${casualties} blast casualties · ${buildingsRuined} structures ruined`,
        `Persistent toxic fallout across radius ${falloutRadius}`,
        attacker ? `Global atomic outrage (-25 standing, +20 grievance)` : `Divine atomic reckoning`
      ],
      actors: actorIds,
      actorNames,
      x: cx,
      y: cy
    });
  }

  sim.eventBus.emit("NUCLEAR_STRIKE", {
    x: cx,
    y: cy,
    attackerId: attacker?.id ?? null,
    attackerName: attacker?.name || (isGodPower ? "Divine Wrath" : "Atomic Power"),
    targetId: target?.id ?? null,
    targetName: target?.name || "Frontier",
    targetType: targetType || "settlement_center",
    reason,
    casualties,
    buildingsRuined,
    isGodPower,
    isRetaliation,
    tick
  });

  if (preStrikeCanRetaliate && target && attacker && !target.ruined && !attacker.ruined && attacker.id !== target.id && attacker.center) {
    preStrikeTargetProg.warheads = Math.max(0, preStrikeTargetProg.warheads - 1);
    preStrikeTargetProg.totalStrikes = (preStrikeTargetProg.totalStrikes || 0) + 1;
    preStrikeTargetProg.lastStrikeTick = tick;
    preStrikeTargetProg.lastRetaliationTick = tick;
    const retPlan = sim.diplomacySystem?.selectNuclearStrikeTarget?.(target, attacker) || {
      x: attacker.center.x,
      y: attacker.center.y,
      targetType: "settlement_center",
      label: attacker.name
    };
    detonateNuclearStrike(sim, {
      x: retPlan.x,
      y: retPlan.y,
      attackerSettlementId: target.id,
      targetSettlementId: attacker.id,
      targetType: retPlan.targetType,
      targetLabel: retPlan.label,
      reason: `Mutual Assured Destruction (MAD) automatic nuclear counter-strike after ${attacker.name} hit ${target.name}`,
      isGodPower: false,
      isRetaliation: true,
    });
  }

  return { x: cx, y: cy, casualties, buildingsRuined };
}
