import { BUILDING_METADATA } from "../../core/constants.js";
import { Building } from "../building.js";
import { EconomySystem } from "../../systems/economySystem.js";
import { formatAgentFullName } from "../agent.js";

export function updateEnvironment(sim) {
  // Season transitions: log to chronicle + emit event (pure clock math —
  // deterministic and save-safe).
  if (sim.clock.seasonChanged()) {
    const season = sim.clock.getSeason();
    const year = sim.clock.getYear();
    sim.world?.updateSeasonalIce?.(season, sim.weatherSystem?.currentWeather || "clear");
    sim.eventBus.emit("SEASON_CHANGED", { season, year, tick: sim.clock.tick });

    // Phase 3b Step 5: seasonal tribute collection for tributary/vassal settlements
    if (sim.settlementSystem?.settlements) {
      for (const vassal of sim.settlementSystem.settlements.values()) {
        if (vassal.tributeTo && vassal.tributeUntil && sim.clock.tick >= vassal.tributeUntil) {
          vassal.tributeTo = null;
          vassal.overlordId = null;
          vassal.tributeUntil = 0;
          continue;
        }
        if (vassal.tributeTo) {
          const overlord = sim.settlementSystem.settlements.get(vassal.tributeTo);
          if (overlord && overlord.stockpile && vassal.stockpile) {
            const rate = vassal.tributeRate || 0.15;
            const tributeFood = Math.floor((vassal.stockpile.food || 0) * rate);
            const tributeOre = Math.floor((vassal.stockpile.ore || 0) * rate);
            if (tributeFood > 0 || tributeOre > 0) {
              vassal.stockpile.food = Math.max(0, (vassal.stockpile.food || 0) - tributeFood);
              vassal.stockpile.ore = Math.max(0, (vassal.stockpile.ore || 0) - tributeOre);
              overlord.stockpile.food = (overlord.stockpile.food || 0) + tributeFood;
              overlord.stockpile.ore = (overlord.stockpile.ore || 0) + tributeOre;
              sim.eventBus.emit("TRIBUTE_PAID", {
                vassalId: vassal.id,
                vassalName: vassal.name,
                overlordId: overlord.id,
                overlordName: overlord.name,
                food: tributeFood,
                ore: tributeOre,
                season
              });
            }
          }
        }
      }
    }

    sim.cultureSystem?.onSeasonChanged?.(season, year, sim.clock.tick);
  }

  // Dynamic Weather System (Rain, Storms, Lightning, Droughts, Snow, Blizzards, Disasters)
  if (sim.weatherSystem) {
    sim.weatherSystem.update(sim.clock.tick);
  }

  // Winter hearth firewood upkeep & cold exposure when timber runs dry
  const curSeason = sim.clock.getSeason();
  const curWeather = sim.weatherSystem?.currentWeather || "clear";
  if ((curSeason === "winter" || curWeather === "blizzard") && sim.clock.tick > 0 && sim.clock.tick % 25 === 0) {
    if (sim.settlementSystem?.settlements) {
      const blizzardBoost = curWeather === "blizzard" ? 1 : 0;
      for (const s of sim.settlementSystem.settlements.values()) {
        if (!s || s.ruined || !s.stockpile) continue;
        const pop = s.population || s.agentIds?.size || 0;
        if (pop <= 0) continue;
        const woodNeed = Math.max(1, Math.min(4, Math.ceil(pop / 8) + blizzardBoost));
        if ((s.stockpile.wood || 0) >= woodNeed) {
          s.stockpile.wood -= woodNeed;
          s.winterHeatedUntil = sim.clock.tick + 30;
        } else {
          s.stockpile.wood = 0;
          s.winterColdTicks = (s.winterColdTicks || 0) + 1;
          for (const aid of (s.agentIds || [])) {
            const a = sim._agentById(aid);
            if (!a || !a.alive) continue;
            if (a.needs) {
              a.needs.rest = Math.max(5, (a.needs.rest ?? 80) - (curWeather === "blizzard" ? 4 : 2));
            }
            if (curWeather === "blizzard" && (a.health ?? 100) > 25) {
              a.health = Math.max(25, (a.health ?? 100) - 1);
              if (a.needs) a.needs.health = a.health;
            }
          }
        }
      }
    }
  }

  // Persistent Nuclear Fallout & Radiation Sickness (must run independently of active fires)
  if (sim.world._radiationActive && sim.world.radiationTiles) {
    sim.world.updateRadiation(sim.clock.tick);
    if ((sim.clock.tick & 7) === 0) {
      const tick = sim.clock.tick;
      for (const a of sim.agents) {
        if (!a.alive) continue;
        const rad = sim.world.getRadiation(a.x, a.y);
        if (rad > 15) {
          const dmg = Math.max(1, Math.round(rad / 45));
          a.health = Math.max(0, (a.health ?? 100) - dmg);
          if (a.needs) a.needs.health = a.health;
          if (a.combat) a.combat.health = a.health;
          if (a.health <= 0) {
            a.alive = false;
            a.deathCause = "radiation";
            if (typeof a.addLifeEvent === "function") {
              a.addLifeEvent("DEATH", "Succumbed to lethal atomic radiation", tick, "☢️", true);
            }
          } else {
            const lastRad = a._lastRadEventTick ?? -999;
            if (tick - lastRad >= 60) {
              a._lastRadEventTick = tick;
              if (typeof a.remember === "function") {
                a.remember("SURVIVED_NUKE", tick, { x: a.x, y: a.y, rep: -1 });
              }
              if (typeof a.addLifeEvent === "function") {
                a.addLifeEvent("RADIATION", "Endured toxic nuclear fallout", tick, "☢️", false);
              }
            }
          }
        }
      }
      if (sim.resources) {
        for (const res of sim.resources) {
          if (res.destroyed || res.depleted) continue;
          if (res.resourceType === "food" || res.resourceType === "wood") {
            const rad = sim.world.getRadiation(res.x, res.y);
            if (rad > 90) {
              res.amount = Math.max(0, (res.amount || 10) - 3);
              if (res.amount <= 0) {
                res.destroyed = true;
                sim.world.scorchTile(Math.floor(res.x), Math.floor(res.y), 140);
              }
            }
          }
        }
      }
    }
  }

  // Natural terrain healing: scorched ash fades back to green after fires die out.
  if (sim.world._scorchedActive && sim.world.scorchedTiles) {
    sim.world.updateScorchRecovery?.(sim.clock.tick);
  }

  // Perf: fire layer only matters while something burns. Skip the full-map
  // scan entirely when there are no active fires (common case). Fires can
  // only be created via world.startFire(), which sets _fireActive.
  if (!sim.world.fireTiles) return;
  if (!sim._fireActive && sim.burningTileCount === 0) return;
  sim.burningTileCount = sim.world.updateFires(sim.clock.tick);
  if (sim.burningTileCount > 0) sim._fireActive = true;
  else sim._fireActive = false;
  // Fires destroy buildings on burning tiles, scorch the earth, and consume resources
  if (sim.burningTileCount > 0) {
    if (sim.buildings) {
      for (const b of sim.buildings) {
        if (!b.isRuined && b.health > 0 && sim.world.isBurning(Math.floor(b.x), Math.floor(b.y))) {
          const destroyed = typeof b.applyDamage === "function"
            ? b.applyDamage(2, { cause: "fire", tick: sim.clock.tick })
            : (() => { b.health -= 2; return b.health <= 0; })();
          if (destroyed || b.health <= 0) {
            b.health = 0;
            b.isRuined = true;
            b.ruinedAtTick = sim.clock.tick;
            sim._invalidateBuildingCache?.();
            sim.world.scorchTile(Math.floor(b.x), Math.floor(b.y), 255);
            sim.eventBus.emit("building_destroyed", { building: b, cause: "fire" });
            // Memory: agents whose home burns remember the loss (ghost-quarter bias later).
            for (const a of sim.agents) {
              if (a.alive && a.homeId === b.id && typeof a.remember === "function") {
                a.remember("SACKED_HOME", sim.clock.tick, { x: b.x, y: b.y, rep: -1 });
              }
            }
          }
        }
      }
    }

    // Fires incinerate combustible resources (forests, crops, lumber piles)
    if (sim.resources) {
      for (const res of sim.resources) {
        if (res.destroyed) continue;
        if (res.resourceType === "wood" || res.resourceType === "food") {
          const rx = Math.floor(res.x);
          const ry = Math.floor(res.y);
          if (sim.world.isBurning(rx, ry)) {
            res.amount = (res.amount || 10) - 2;
            if (res.amount <= 0) {
              res.destroyed = true;
              sim.world.scorchTile(rx, ry, 220);
              sim.eventBus.emit("resource_depleted", { resource: res, cause: "fire" });
            }
          }
        }
      }
    }

    // Burning settlement centers/warehouses consume stockpiled supplies
    if (sim.settlementSystem?.settlements) {
      for (const s of sim.settlementSystem.settlements.values()) {
        if (!s.center || !s.stockpile) continue;
        const cx = Math.floor(s.center.x);
        const cy = Math.floor(s.center.y);
        if (sim.world.isBurning(cx, cy)) {
          if (s.stockpile.food > 0) s.stockpile.food = Math.max(0, s.stockpile.food - 0.5);
          if (s.stockpile.wood > 0) s.stockpile.wood = Math.max(0, s.stockpile.wood - 0.5);
          sim.world.scorchTile(cx, cy, 180);
        }
      }
    }
  }
  // Memory: agents standing next to fire remember surviving it (once per burn spell).
  if (sim.burningTileCount > 0) {
    for (const a of sim.agents) {
      if (!a.alive || typeof a.remember !== "function") continue;
      const lastFire = a.memories?.length ? a.memories[a.memories.length - 1] : null;
      if (lastFire && lastFire.type === "SURVIVED_FIRE" && sim.clock.tick - lastFire.tick < 60) continue;
      if (sim.world.isBurning(Math.floor(a.x), Math.floor(a.y)) ||
          sim.world.isBurning(Math.floor(a.x) + 1, Math.floor(a.y)) ||
          sim.world.isBurning(Math.floor(a.x) - 1, Math.floor(a.y)) ||
          sim.world.isBurning(Math.floor(a.x), Math.floor(a.y) + 1) ||
          sim.world.isBurning(Math.floor(a.x), Math.floor(a.y) - 1)) {
        a.remember("SURVIVED_FIRE", sim.clock.tick, { x: a.x, y: a.y });
        if (typeof a.addLifeEvent === "function") {
          a.addLifeEvent("SURVIVED_FIRE", "Braved a raging settlement blaze", sim.clock.tick, "🔥", false);
        }
      }
    }
  }
}

export function updateSettlements(sim) {
  // Detect and update settlements every 10 ticks
  if (sim.clock.tick % 10 === 0) {
    const clusters = sim.settlementSystem.detectSettlements(sim.agents, sim.world);
    sim.settlementSystem.updateSettlements(clusters, sim.agents);

    // Try to assign homes to settled agents
    for (const cluster of clusters) {
      for (const agent of cluster) {
        const settlement = sim.settlementSystem.getAgentSettlement(agent.id);
        if (settlement && !sim.settlementSystem.getAgentHome(agent.id)) {
          // Agent claims a home near their position
          sim.settlementSystem.claimHome(agent.id, agent.x, agent.y, settlement.id);
        }
      }
    }

    // Assign completed homes across settled citizens and prune ruined/dead residencies
    if (sim.clock.tick % 20 === 0) {
      sim.settlementSystem.syncHousing?.(sim.agents);
    }

    // Close large peaceful cities periodically unite into a Metropolis
    if (sim.clock.tick % 100 === 0) {
      sim.settlementSystem.mergeCloseBigCities?.(sim.clock.tick);
    }

    // Autonomous demolition & salvage: clear ruined non-monument structures and spent central mine husks
    if (sim.clock.tick % 40 === 0 && sim.buildings.length > 0) {
      const pruneIds = new Set();
      let bw = 0;
      const tickNow = sim.clock.tick;
      for (let i = 0; i < sim.buildings.length; i++) {
        const b = sim.buildings[i];
        const isMonument = Boolean(b && (b.isHeritage || (typeof b.isMonument === "function" && b.isMonument()) || String(b.buildingType || "").startsWith("monument_")));
        let dismantle = false;
        if (b && !isMonument && b.isRuined) {
          const ruinedAge = tickNow - (b.ruinedAtTick ?? tickNow);
          const owner = b.settlementId != null ? sim.settlementSystem?.settlements?.get(b.settlementId) : null;
          const ownerPop = owner && !owner.ruined ? (owner.population || owner.agentIds?.size || 0) : 0;
          const nearCore = owner?.center ? Math.hypot(b.x - owner.center.x, b.y - owner.center.y) <= 6.5 : false;
          if (ruinedAge > 1200) {
            dismantle = true;
          } else if (ownerPop >= 4 && ruinedAge >= (nearCore ? 55 : 110)) {
            dismantle = true;
            if (owner.stockpile) {
              owner.stockpile.wood = (owner.stockpile.wood || 0) + 3;
              owner.stockpile.ore = (owner.stockpile.ore || 0) + 2;
            }
            if (sim.warfareSystem?.combatEffects && sim.warfareSystem.combatEffects.length < 44) {
              sim.warfareSystem.combatEffects.push({
                x: b.x,
                y: b.y,
                type: "loot",
                label: "🧹 Ruins Cleared",
                duration: 22
              });
            }
          }
        }
        if (dismantle) {
          pruneIds.add(b.id);
          sim.world.removeFromSpatialIndex(Math.floor(b.x), Math.floor(b.y), b);
          sim.world.entityRegistry?.delete(b.id);
        } else {
          sim.buildings[bw++] = b;
        }
      }
      if (pruneIds.size > 0) {
        sim.buildings.length = bw;
        sim._occStamp = -1;
        for (const st of sim.settlementSystem.settlements.values()) {
          if (Array.isArray(st.buildings) && st.buildings.length > 0) {
            st.buildings = st.buildings.filter((b) => b && !pruneIds.has(b.id));
          }
        }
      }
    }

    // Clear permanently exhausted mine husks inside active settlement cores to reclaim buildable land
    if (sim.clock.tick % 120 === 0 && Array.isArray(sim.resources) && sim.resources.length > 0) {
      let rw = 0;
      let removedAny = false;
      for (let i = 0; i < sim.resources.length; i++) {
        const r = sim.resources[i];
        let clearHusk = false;
        if (r && r.exhausted && !r.destroyed) {
          for (const st of sim.settlementSystem.settlements.values()) {
            if (!st || st.ruined || !st.center || (st.population || st.agentIds?.size || 0) < 4) continue;
            if (Math.hypot(r.x - st.center.x, r.y - st.center.y) <= 9.0) {
              clearHusk = true;
              break;
            }
          }
        }
        if (clearHusk) {
          r.destroyed = true;
          sim.world.removeFromSpatialIndex(Math.floor(r.x), Math.floor(r.y), r);
          sim.world.entityRegistry?.delete(r.id);
          removedAny = true;
        } else {
          sim.resources[rw++] = r;
        }
      }
      if (removedAny) sim.resources.length = rw;
    }

    // Perf: index buildings by owner once per pass so civic planning reads pre-bucketed lists
    const bBySettlement = new Map();
    for (const b of sim.buildings) {
      if (b.settlementId == null) continue;
      let bucket = bBySettlement.get(b.settlementId);
      if (!bucket) { bucket = []; bBySettlement.set(b.settlementId, bucket); }
      bucket.push(b);
    }
    if (sim._occStamp !== sim.buildings.length) {
      sim._occStamp = sim.buildings.length;
      sim._occGrid = new Uint8Array(sim.world.width * sim.world.height);
      const W = sim.world.width, H = sim.world.height;
      for (const b of sim.buildings) {
        const bx = Math.floor(b.x), by = Math.floor(b.y);
        for (let dy = -2; dy <= 2; dy++) {
          const gy = by + dy;
          if (gy < 0 || gy >= H) continue;
          for (let dx = -2; dx <= 2; dx++) {
            const gx = bx + dx;
            if (gx < 0 || gx >= W) continue;
            sim._occGrid[gy * W + gx] = 1;
          }
        }
      }
    }

    // Autonomous civic planning & expansion for societies
    for (const settlement of sim.settlementSystem.settlements.values()) {
      const pop = settlement.population || settlement.agentIds?.size || 0;

      // Elect elder / leader if none
      if (!settlement.leadership && settlement.agentIds && settlement.agentIds.size > 0) {
        let oldest = null;
        let maxAge = -Infinity;
        for (const aid of settlement.agentIds) {
          const a = sim._agentById(aid);
          if (a && a.alive && (a.age ?? 0) > maxAge) {
            maxAge = a.age ?? 0;
            oldest = a;
          }
        }
        if (oldest) {
          settlement.leadership = oldest.name;
        }
      }

      let houses = 0, workshops = 0, farms = 0, temples = 0, shrines = 0, churches = 0, cemeteries = 0, towers = 0;
      let granaries = 0, markets = 0, barracksCount = 0, warehouses = 0;
      let windmills = 0, inns = 0, libraries = 0, apothecaries = 0, banks = 0;
      let academies = 0, railDepots = 0, dataHubs = 0, fusionLabs = 0;
      let factories = 0, researchLabs = 0, radarStations = 0, nuclearPlants = 0, missileSilos = 0;
      let pending = 0, nonRuined = 0;
      const owned = bBySettlement.get(settlement.id);
      if (owned) {
        for (const b of owned) {
          if (!b || b.isRuined) continue;
          nonRuined++;
          if (!b.complete) pending++;
          switch (b.buildingType) {
            case "house": houses++; break;
            case "workshop": workshops++; break;
            case "farm": farms++; break;
            case "temple": temples++; break;
            case "shrine": shrines++; break;
            case "church": churches++; break;
            case "cemetery": cemeteries++; break;
            case "tower": case "castle": towers++; break;
            case "granary": granaries++; break;
            case "market": markets++; break;
            case "barracks": barracksCount++; break;
            case "warehouse": warehouses++; break;
            case "windmill": windmills++; break;
            case "inn": inns++; break;
            case "library": libraries++; break;
            case "apothecary": apothecaries++; break;
            case "bank": banks++; break;
            case "academy": academies++; break;
            case "rail_depot": railDepots++; break;
            case "data_hub": dataHubs++; break;
            case "fusion_lab": fusionLabs++; break;
            case "factory": factories++; break;
            case "research_lab": researchLabs++; break;
            case "radar_station": radarStations++; break;
            case "nuclear_plant": nuclearPlants++; break;
            case "missile_silo": missileSilos++; break;
          }
        }
      }

      // Periodic civic & hearth upkeep: populated settlements consume real wood, rations, and industrial ore from surplus
      if (sim.clock.tick % 100 === 0 && !settlement.ruined && settlement.stockpile && pop >= 6) {
        const stock = settlement.stockpile;
        const woodUpkeep = Math.min(Math.max(0, Math.floor((stock.wood || 0) - 10)), 1 + Math.floor(pop / 18));
        if (woodUpkeep > 0) {
          stock.wood -= woodUpkeep;
        }
        if (pop >= 12) {
          if ((stock.food || 0) > 12) {
            stock.food -= 1;
          } else if ((stock.bread || 0) > 12) {
            stock.bread -= 1;
          }
        }
        if (factories > 0 && (stock.ore || 0) > 6) {
          stock.ore -= Math.min(factories, Math.floor(stock.ore - 6));
        }
      }

      // Continuous urban civic planning & outward city expansion over time (Epochs 1..10)
      const ageId = sim.civilizationAgeSystem?.getSettlementAge?.(settlement.id)?.ageId || 1;
      const maxBuildings = Math.min(96, Math.max(12, Math.ceil(pop * 1.45) + ageId * 4 + 6));
      const maxPending = pop >= 16 ? 4 : 2;
      const stock = settlement.stockpile || {};
      const timberAvail = (stock.wood || 0) + (stock.plank || 0);

      const targetHouses = Math.max(2, Math.min(20, Math.ceil(pop * 0.44) + Math.floor(ageId / 2)));
      const targetFarms = pop >= 4 ? Math.max(1, Math.floor(pop / 7)) : 0;
      const targetWorkshops = pop >= 3 ? ((pop >= 12 || ageId >= 2) ? Math.max(2, Math.floor(pop / 8)) : 1) : 0;
      const targetGranaries = pop >= 18 ? 2 : (pop >= 6 ? 1 : 0);
      const targetMarkets = pop >= 20 ? 2 : (pop >= 7 ? 1 : 0);
      const targetBarracks = pop >= 22 ? 2 : (pop >= 9 ? 1 : 0);
      const targetWarehouses = pop >= 22 ? 2 : (pop >= 11 ? 1 : 0);
      const targetTowers = pop >= 8 ? Math.min(4, Math.max(1, Math.floor(pop / 9))) : 0;
      const targetWindmills = (ageId >= 2 && pop >= 7) ? (pop >= 19 ? 2 : 1) : 0;
      const targetInns = (ageId >= 2 && pop >= 8) ? (pop >= 21 ? 2 : 1) : 0;
      const targetLibraries = (ageId >= 3 && pop >= 9) ? (pop >= 24 ? 2 : 1) : 0;
      const targetApothecaries = (ageId >= 3 && pop >= 10) ? (pop >= 24 ? 2 : 1) : 0;
      const targetBanks = (ageId >= 5 && pop >= 11) ? (pop >= 26 ? 2 : 1) : 0;
      const targetAcademies = (ageId >= 6 && pop >= 12) ? (pop >= 26 ? 2 : 1) : 0;
      const targetFactories = (ageId >= 7 && pop >= 10) ? (pop >= 22 ? 2 : 1) : 0;
      const targetRailDepots = (ageId >= 7 && pop >= 12) ? (pop >= 26 ? 2 : 1) : 0;
      const targetLabs = (ageId >= 7 && pop >= 12) ? (pop >= 26 ? 2 : 1) : 0;
      const targetPlants = (ageId >= 8 && pop >= 12) ? (pop >= 28 ? 2 : 1) : 0;
      const targetRadars = (ageId >= 8 && pop >= 12) ? (pop >= 24 ? 2 : 1) : 0;
      const targetSilos = (ageId >= 8 && pop >= 13) ? (pop >= 28 ? 2 : 1) : 0;
      const targetDataHubs = (ageId >= 9 && pop >= 14) ? (pop >= 30 ? 2 : 1) : 0;
      const targetFusionLabs = (ageId >= 10 && pop >= 15) ? 1 : 0;

      let missingStrategicEra = null;
      if (factories < Math.min(1, targetFactories)) missingStrategicEra = "factory";
      else if (researchLabs < Math.min(1, targetLabs)) missingStrategicEra = "research_lab";
      else if (railDepots < Math.min(1, targetRailDepots)) missingStrategicEra = "rail_depot";
      else if (nuclearPlants < Math.min(1, targetPlants)) missingStrategicEra = "nuclear_plant";
      else if (radarStations < Math.min(1, targetRadars)) missingStrategicEra = "radar_station";
      else if (nuclearPlants >= 1 && missileSilos < Math.min(1, targetSilos)) missingStrategicEra = "missile_silo";
      else if (dataHubs < Math.min(1, targetDataHubs)) missingStrategicEra = "data_hub";
      else if (fusionLabs < Math.min(1, targetFusionLabs)) missingStrategicEra = "fusion_lab";

      const allowSlot = (pending < maxPending && nonRuined < maxBuildings) ||
        Boolean(missingStrategicEra && nonRuined < Math.max(maxBuildings + 20, pop + 35));

      if (allowSlot) {
        let neededType = null;
        const starterHouses = Math.max(2, Math.min(6, Math.ceil(pop / 6)));
        if (houses < Math.max(1, Math.min(3, Math.ceil(pop / 5)))) {
          neededType = "house";
        } else if (workshops < 1 && pop >= 3) {
          neededType = "workshop";
        } else if (farms < 1 && pop >= 4) {
          neededType = "farm";
        } else if (timberAvail < 8 && nonRuined >= 3) {
          // Preserve minimal timber reserve before queuing non-essential expansion
          neededType = null;
        } else if (missingStrategicEra) {
          neededType = missingStrategicEra;
        } else if (shrines === 0 && temples === 0 && churches === 0 && pop >= 4) {
          neededType = "shrine";
        } else if (temples === 0 && pop >= 6) {
          neededType = "temple";
        } else if (cemeteries === 0 && (pop >= 7 || ((sim._deadDossiers?.length || 0) >= 1 && pop >= 5))) {
          neededType = "cemetery";
        } else if (churches === 0 && ageId >= 3 && pop >= 9) {
          neededType = "church";
        } else if (houses < starterHouses) {
          neededType = "house";
        } else if (granaries < Math.min(1, targetGranaries)) {
          neededType = "granary";
        } else if (markets < Math.min(1, targetMarkets)) {
          neededType = "market";
        } else if (barracksCount < Math.min(1, targetBarracks)) {
          neededType = "barracks";
        } else if (warehouses < Math.min(1, targetWarehouses)) {
          neededType = "warehouse";
        } else if (windmills < Math.min(1, targetWindmills)) {
          neededType = "windmill";
        } else if (inns < Math.min(1, targetInns)) {
          neededType = "inn";
        } else if (libraries < Math.min(1, targetLibraries)) {
          neededType = "library";
        } else if (apothecaries < Math.min(1, targetApothecaries)) {
          neededType = "apothecary";
        } else if (banks < Math.min(1, targetBanks)) {
          neededType = "bank";
        } else if (academies < Math.min(1, targetAcademies)) {
          neededType = "academy";
        } else if (farms < targetFarms) {
          neededType = "farm";
        } else if (workshops < targetWorkshops) {
          neededType = "workshop";
        } else if (granaries < targetGranaries) {
          neededType = "granary";
        } else if (markets < targetMarkets) {
          neededType = "market";
        } else if (barracksCount < targetBarracks) {
          neededType = "barracks";
        } else if (warehouses < targetWarehouses) {
          neededType = "warehouse";
        } else if (windmills < targetWindmills) {
          neededType = "windmill";
        } else if (inns < targetInns) {
          neededType = "inn";
        } else if (libraries < targetLibraries) {
          neededType = "library";
        } else if (apothecaries < targetApothecaries) {
          neededType = "apothecary";
        } else if (houses < targetHouses) {
          neededType = "house";
        } else if (towers < targetTowers) {
          neededType = (ageId >= 5 && pop >= 15 && (towers === 0 || towers === 2)) ? "castle" : "tower";
        } else if (banks < targetBanks) {
          neededType = "bank";
        } else if (academies < targetAcademies) {
          neededType = "academy";
        } else if (factories < targetFactories) {
          neededType = "factory";
        } else if (railDepots < targetRailDepots) {
          neededType = "rail_depot";
        } else if (researchLabs < targetLabs) {
          neededType = "research_lab";
        } else if (factories >= 1 && nuclearPlants < targetPlants) {
          neededType = "nuclear_plant";
        } else if (radarStations < targetRadars) {
          neededType = "radar_station";
        } else if (nuclearPlants >= 1 && missileSilos < targetSilos) {
          neededType = "missile_silo";
        } else if (dataHubs < targetDataHubs) {
          neededType = "data_hub";
        } else if (fusionLabs < targetFusionLabs) {
          neededType = "fusion_lab";
        } else if (sim.clock.tick % 50 === 0) {
          const hasTimber = timberAvail >= 12;
          if (hasTimber) {
            const cycle = ["house", "farm", "house", "workshop", "house", ageId >= 7 ? "factory" : "tower"];
            neededType = cycle[(nonRuined + settlement.id) % cycle.length];
          }
        }

        if (neededType) {
          const tierRadius = sim.settlementSystem.getTierInfo(pop, nonRuined).radius || 16;
          const minR = nonRuined < 6 ? 2.5 : nonRuined < 14 ? 4 : 5.5;
          const maxR = Math.min(26, Math.max(10, 7 + Math.floor(nonRuined * 0.48) + Math.floor(pop * 0.14), Math.floor(tierRadius * 0.72)));
          const span = Math.max(4, maxR - minR);
          for (let a = 0; a < 36; a++) {
            const ang = sim._rng().next() * Math.PI * 2;
            const r = minR + sim._rng().next() * span;
            const bx = Math.floor(settlement.center.x + Math.cos(ang) * r);
            const by = Math.floor(settlement.center.y + Math.sin(ang) * r);
            const canBuild = typeof sim.world.isBuildableLand === "function"
              ? sim.world.isBuildableLand(bx, by)
              : sim.world.isWalkable(bx, by);
            if (bx >= 4 && bx < sim.world.width - 4 && by >= 4 && by < sim.world.height - 4 && canBuild) {
              const occupied = sim._occGrid[by * sim.world.width + bx] === 1 || Boolean(sim.fortificationSystem?.getSegmentAt?.(bx, by));
              if (!occupied) {
                const building = new Building(bx, by, neededType, sim.idGen, settlement.id, settlement.factionId ?? null);
                building.constructionProgress = 0;
                building.complete = false;
                sim.buildings.push(building);
                sim.world.addToSpatialIndex(bx, by, building);
                const W = sim.world.width, H = sim.world.height;
                for (let dy = -2; dy <= 2; dy++) {
                  const gy = by + dy;
                  if (gy < 0 || gy >= H) continue;
                  for (let dx = -2; dx <= 2; dx++) {
                    const gx = bx + dx;
                    if (gx < 0 || gx >= W) continue;
                    sim._occGrid[gy * W + gx] = 1;
                  }
                }
                if (!owned) {
                  bBySettlement.set(settlement.id, [building]);
                } else {
                  owned.push(building);
                }
                pending++;
                if (!settlement.buildings) settlement.buildings = [];
                settlement.buildings.push(building);
                sim._invalidateBuildingCache?.();
                sim.eventBus.emit("BLUEPRINT_PLACED", {
                  type: neededType,
                  settlementName: settlement.name,
                  x: bx,
                  y: by
                });
                break;
              }
            }
          }
        }
      }

      // Autonomous settlement building upgrades (deterministic, reserve-safe, every 40 ticks)
      if (sim.clock.tick % 40 === 0 && !settlement.ruined && owned && owned.length > 0) {
        const priority = [
          "farm", "granary", "windmill", "workshop", "house", "inn",
          "library", "academy", "apothecary", "market", "bank", "tower", "castle",
          "barracks", "factory", "rail_depot", "research_lab", "nuclear_plant",
          "radar_station", "missile_silo", "data_hub", "fusion_lab",
          "shrine", "temple", "church", "cemetery", "warehouse", "dock",
          "monument_cairn", "monument_sun_monolith", "monument_pyramid", "monument_colosseum",
          "monument_citadel", "monument_observatory", "monument_foundry", "monument_monolith",
          "monument_atomic_dome", "monument_quantum_nexus", "monument_orbital_ring"
        ];
        const sortedOwned = [...owned].filter((b) => b && b.complete && !b.isRuined).sort((a, b) => {
          const pa = priority.indexOf(a.buildingType);
          const pb = priority.indexOf(b.buildingType);
          const ra = pa === -1 ? 99 : pa;
          const rb = pb === -1 ? 99 : pb;
          if ((a.level || 1) !== (b.level || 1)) return (a.level || 1) - (b.level || 1);
          if (ra !== rb) return ra - rb;
          return (a.id || 0) - (b.id || 0);
        });
        const stock = settlement.stockpile || {};
        const woodAvail = (stock.wood || 0) + (stock.plank || 0);
        const oreAvail = (stock.ore || 0) + (stock.iron_ingot || 0);
        for (const candidate of sortedOwned) {
          const req = getUpgradeRequirements(sim, candidate);
          if (!req.eraMet || !req.nextLevel) continue;
          if (woodAvail >= (req.costs.wood || 0) + 10 && oreAvail >= (req.costs.ore || 0) + 6) {
            const res = upgradeBuilding(sim, candidate.id, { byPlayer: false, tick: sim.clock.tick });
            if (res?.ok) break;
          }
        }
      }
    }
  }
}

export function jobSettlementId(agent) {
  const site = agent.constructionTarget || agent.workplace;
  if (site && site.settlementId != null) return site.settlementId;
  return null;
}

export function updateEconomy(sim) {
  if (sim.clock.tick % 10 === 0) {
    const availableJobs = ["gatherer", "farmer", "hunter", "lumberjack", "miner", "builder", "craftsman", "soldier"];

    const adultCountBySettlement = new Map();
    const soldierCountBySettlement = new Map();
    const scholarCountBySettlement = new Map();
    const intellectualCountBySettlement = new Map();
    for (const [sid, st] of sim.settlementSystem.settlements) {
      let adults = 0, soldiers = 0, scholars = 0;
      for (const aId of st.agentIds) {
        const a = sim._agentById(aId);
        if (a && a.alive && a.lifeStage === "adult") {
          adults++;
          if (a.job === "soldier" || a.militaryDuty) soldiers++;
          if (a.job === "scholar") scholars++;
        }
      }
      adultCountBySettlement.set(sid, adults);
      soldierCountBySettlement.set(sid, soldiers);
      scholarCountBySettlement.set(sid, scholars);
    }

    const pendingCountBySettlement = new Map();
    const wsCountBySettlement = new Map();
    for (const b of sim.buildings) {
      if (b.settlementId != null && !b.complete && !b.isRuined && (b.constructionProgress || 0) < 100) {
        pendingCountBySettlement.set(b.settlementId, (pendingCountBySettlement.get(b.settlementId) || 0) + 1);
      }
      if (b.settlementId != null && b.buildingType === "workshop" && b.complete && !b.isRuined) {
        wsCountBySettlement.set(b.settlementId, (wsCountBySettlement.get(b.settlementId) || 0) + 1);
      }
      if (b.settlementId != null && b.complete && !b.isRuined &&
          (b.buildingType === "library" || b.buildingType === "academy" ||
           b.buildingType === "research_lab" || b.buildingType === "data_hub" || b.buildingType === "fusion_lab")) {
        intellectualCountBySettlement.set(b.settlementId, (intellectualCountBySettlement.get(b.settlementId) || 0) + 1);
      }
    }

    const needsBuilders = new Set();
    const needsFood = new Set();
    const needsHunters = new Set();
    const needsWood = new Set();
    const needsMiners = new Set();
    const craftsmanSurplus = new Set();
    const builderCountBySettlement = new Map();
    const craftsmanCountBySettlement = new Map();
    const lumberjackCountBySettlement = new Map();
    const minerCountBySettlement = new Map();
    const foodCountBySettlement = new Map();
    const minerQuotaBySettlement = new Map();
    const foodQuotaBySettlement = new Map();
    const workshopCapBySettlement = new Map();
    for (const [sid, settlement] of sim.settlementSystem.settlements) {
      let builders = 0, foodWorkers = 0, craftsmen = 0, hunters = 0, lumberjacks = 0, miners = 0;
      for (const agentId of settlement.agentIds) {
        const a = sim._agentById(agentId);
        if (!a || !a.alive || a.lifeStage === "child") continue;
        if (a.job === "builder") builders++;
        else if (a.job === "craftsman") craftsmen++;
        else if (a.job === "lumberjack") lumberjacks++;
        else if (a.job === "miner") miners++;
        else if (a.job === "hunter") { hunters++; foodWorkers++; }
        else if (a.job === "farmer" || a.job === "gatherer") foodWorkers++;
      }
      const pop = settlement.agentIds.size;
      const pendingLocal = pendingCountBySettlement.get(sid) || 0;
      const builderQuota = pendingLocal > 0 ? (pop >= 22 ? 3 : (pop >= 10 ? 2 : 1)) : 0;
      const foodQuota = pop >= 3 ? Math.max(2, Math.floor(pop / 4)) : 1;
      builderCountBySettlement.set(sid, builders);
      craftsmanCountBySettlement.set(sid, craftsmen);
      lumberjackCountBySettlement.set(sid, lumberjacks);
      minerCountBySettlement.set(sid, miners);
      foodCountBySettlement.set(sid, foodWorkers);
      foodQuotaBySettlement.set(sid, foodQuota);
      if (pop >= 2 && pendingLocal > 0 && builders < builderQuota) needsBuilders.add(sid);
      if (pop >= 3 && foodWorkers < foodQuota) needsFood.add(sid);
      if (pop >= 5 && hunters === 0) needsHunters.add(sid);
      const woodStock = settlement.stockpile?.wood || 0;
      const lumberQuota = pop >= 12 ? 2 : 1;
      if (pop >= 3 && (woodStock < 16 || lumberjacks < lumberQuota)) needsWood.add(sid);
      const oreStock = settlement.stockpile?.ore || 0;
      const minerQuota = pop >= 5
        ? ((oreStock < 24 || miners === 0) ? (pop >= 16 ? 2 : 1) : 1)
        : 0;
      minerQuotaBySettlement.set(sid, minerQuota);
      if (minerQuota > 0 && miners < minerQuota) needsMiners.add(sid);
      const wsCount = wsCountBySettlement.get(sid) || 0;
      const wsCap = Math.min(Math.max(1, wsCount) * 2, Math.max(1, Math.floor(pop / 4)));
      workshopCapBySettlement.set(sid, wsCap);
      const target = Math.min(wsCap, Math.max(1, Math.floor(pop / 5)));
      if (craftsmen > target) craftsmanSurplus.add(sid);
    }
    sim._jobDemand = { needsBuilders, needsFood, needsHunters, needsWood, needsMiners, craftsmanSurplus };

    for (const settlement of sim.settlementSystem.settlements.values()) {
      const homeSid = settlement.id;
      const sPop = settlement.agentIds.size;
      const localPending = pendingCountBySettlement.get(homeSid) || 0;
      const builderQuota = localPending > 0 ? (sPop >= 22 ? 3 : (sPop >= 10 ? 2 : 1)) : 0;
      const wsCap = workshopCapBySettlement.get(homeSid) || 2;
      const minerQuota = minerQuotaBySettlement.get(homeSid) || 0;
      const foodQuota = foodQuotaBySettlement.get(homeSid) || 2;
      for (const agentId of settlement.agentIds) {
        const agent = sim._agentById(agentId);
        if (agent && agent.alive && agent.lifeStage !== "child") {
          const currentJob = sim.economySystem.getAgentJob(agentId);
          if (!currentJob || currentJob.job === "unemployed" || agent.job === "unemployed" || !agent.job) {
            if (agent._lastJobAssignedTick === Infinity) agent._lastJobAssignedTick = sim.clock.tick - 120;
            if (sim.clock.tick - (agent._lastJobAssignedTick ?? -9999) < 60) continue;
            const canEnlist = agent.lifeStage === "adult" &&
              agent.age >= 18 && agent.age <= 40 && (agent.personality?.brave ?? 0.5) > 0.6;
            const adultsHere = adultCountBySettlement.get(homeSid) || 0;
            const maxSoldiers = adultsHere >= 5 ? Math.max(1, Math.floor(adultsHere / 8)) : 0;
            const curSoldiers = soldierCountBySettlement.get(homeSid) || 0;
            const enlistOffered = canEnlist && curSoldiers < maxSoldiers;
            const attempts = (sim._jobChangeCount.get(agent.id) || 0) + 1;
            sim._jobChangeCount.set(agent.id, attempts);
            if (attempts > 3 && !enlistOffered) {
              // Back off temporarily instead of permanently locking citizen unemployed
              sim._jobChangeCount.set(agent.id, 0);
              agent._lastJobAssignedTick = sim.clock.tick + 60;
              continue;
            }
            let jobPool = availableJobs;
            const curBuilders = builderCountBySettlement.get(homeSid) || 0;
            const curCraftsmen = craftsmanCountBySettlement.get(homeSid) || 0;
            const curScholars = scholarCountBySettlement.get(homeSid) || 0;
            const curLumberjacks = lumberjackCountBySettlement.get(homeSid) || 0;
            const curMiners = minerCountBySettlement.get(homeSid) || 0;
            const curFood = foodCountBySettlement.get(homeSid) || 0;
            const intCount = intellectualCountBySettlement.get(homeSid) || 0;
            const ageState = sim.civilizationAgeSystem?.getSettlementAge?.(homeSid);
            const scholarFocusOn = Boolean(ageState?.scholarFocus);
            const scholarQuota = (intCount > 0 || scholarFocusOn) && sPop >= 5
              ? Math.min(3, Math.max(1, intCount + (scholarFocusOn ? 1 : 0)))
              : 0;
            if (enlistOffered) {
              soldierCountBySettlement.set(homeSid, curSoldiers + 1);
              jobPool = ["soldier"];
            } else if (localPending > 0 && curBuilders < builderQuota) {
              jobPool = ["builder"];
            } else if (needsFood.has(homeSid) && curFood < foodQuota) {
              jobPool = ["farmer", "gatherer", "hunter"];
            } else if (curScholars < scholarQuota && (agent.personality?.curious ?? 0.5) >= 0.45) {
              scholarCountBySettlement.set(homeSid, curScholars + 1);
              jobPool = ["scholar"];
            } else if (needsMiners.has(homeSid) && curMiners < minerQuota) {
              minerCountBySettlement.set(homeSid, curMiners + 1);
              jobPool = ["miner"];
            } else if (needsWood.has(homeSid) && curLumberjacks < (sPop >= 12 ? 2 : 1)) {
              lumberjackCountBySettlement.set(homeSid, curLumberjacks + 1);
              jobPool = ["lumberjack"];
            } else {
              jobPool = availableJobs.filter((j) =>
                j !== "soldier" &&
                (localPending > 0 || j !== "builder") &&
                (curCraftsmen < wsCap || j !== "craftsman")
              );
            }
            sim.economySystem.assignJob(agent, jobPool);
            if (agent.job === "builder") {
              builderCountBySettlement.set(homeSid, curBuilders + 1);
            } else if (agent.job === "craftsman") {
              craftsmanCountBySettlement.set(homeSid, curCraftsmen + 1);
            } else if (agent.job === "miner") {
              minerCountBySettlement.set(homeSid, curMiners + 1);
              if ((minerCountBySettlement.get(homeSid) || 0) >= minerQuota) needsMiners.delete(homeSid);
            } else if (agent.job === "farmer" || agent.job === "gatherer" || agent.job === "hunter") {
              foodCountBySettlement.set(homeSid, curFood + 1);
              if ((foodCountBySettlement.get(homeSid) || 0) >= foodQuota) needsFood.delete(homeSid);
            }
            if (agent.job && agent.job !== "unemployed") {
              sim._jobChangeCount.set(agent.id, Math.max(0, attempts - 1));
              agent._lastJobAssignedTick = sim.clock.tick;
            } else {
              if (enlistOffered) soldierCountBySettlement.set(homeSid, curSoldiers);
              sim._jobChangeCount.set(agent.id, Math.max(0, attempts - 1));
              agent._lastJobAssignedTick = sim.clock.tick;
            }
            agent._jobAssignedTick = sim.clock.tick;
          } else if (agent.lifeStage === "adult" && agent.job === "builder" &&
                     localPending === 0 && !agent.militaryDuty &&
                     agent.currentAction?.type !== "build" &&
                     (sim.clock.tick - (agent._jobAssignedTick || 0)) >= 40) {
            // Pivot idle builders when settlement has no pending construction
            const curFoodHere = foodCountBySettlement.get(homeSid) || 0;
            const pivotPool = needsFood.has(homeSid) || curFoodHere < foodQuota
              ? ["farmer", "gatherer", "hunter"]
              : (needsMiners.has(homeSid) ? ["miner"] : ["farmer", "gatherer", "lumberjack", "miner"]);
            sim.economySystem.assignJob(agent, pivotPool);
            if (agent.job === "miner") {
              minerCountBySettlement.set(homeSid, (minerCountBySettlement.get(homeSid) || 0) + 1);
              if ((minerCountBySettlement.get(homeSid) || 0) >= minerQuota) needsMiners.delete(homeSid);
            } else if (agent.job === "farmer" || agent.job === "gatherer" || agent.job === "hunter") {
              foodCountBySettlement.set(homeSid, curFoodHere + 1);
              if (curFoodHere + 1 >= foodQuota) needsFood.delete(homeSid);
            }
            builderCountBySettlement.set(homeSid, Math.max(0, (builderCountBySettlement.get(homeSid) || 1) - 1));
            agent._jobAssignedTick = sim.clock.tick;
            agent._lastJobAssignedTick = sim.clock.tick;
          } else if (agent.lifeStage === "adult" && sim.clock.tick % 40 === 0 &&
                     (agent.personality.curious > 0.4 ||
                      (agent.job === "craftsman" && craftsmanSurplus.has(homeSid)) ||
                      (needsFood.has(homeSid) && agent.job === "lumberjack"))) {
            const jobSid = jobSettlementId(agent);
            const sameSite = jobSid == null || jobSid === homeSid;
            if (sameSite) {
              const curLumber = lumberjackCountBySettlement.get(homeSid) || 0;
              const lumberQuotaHere = sPop >= 12 ? 2 : 1;
              const lumberSurplus = curLumber > lumberQuotaHere;
              const releaseCraftsman = () => {
                if (agent.job === "craftsman") {
                  if (agent.workplace && sim.craftingSystem?.workshops?.has(agent.workplace)) {
                    sim.craftingSystem.removeWorker(agent.workplace, agent.id);
                  }
                  agent.workplace = null;
                  const nextCraft = Math.max(0, (craftsmanCountBySettlement.get(homeSid) || 1) - 1);
                  craftsmanCountBySettlement.set(homeSid, nextCraft);
                  if (nextCraft <= Math.min(wsCap, Math.max(1, Math.floor(sPop / 5)))) {
                    craftsmanSurplus.delete(homeSid);
                  }
                }
              };
              if (needsBuilders.has(homeSid) && localPending > 0 && agent.job !== "builder" &&
                  agent.job !== "soldier" && !agent.militaryDuty &&
                  (agent.skills.build >= 1.0 || agent.job !== "craftsman" || craftsmanSurplus.has(homeSid))) {
                releaseCraftsman();
                sim.economySystem.assignJob(agent, ["builder"]);
                builderCountBySettlement.set(homeSid, (builderCountBySettlement.get(homeSid) || 0) + 1);
                if ((builderCountBySettlement.get(homeSid) || 0) >= builderQuota) {
                  needsBuilders.delete(homeSid);
                }
                agent._jobAssignedTick = sim.clock.tick;
                agent._lastJobAssignedTick = sim.clock.tick;
                sim._jobChangeCount.set(agent.id, (sim._jobChangeCount.get(agent.id) || 0) + 1);
              } else if (needsMiners.has(homeSid) && agent.job !== "miner" && agent.job !== "builder" &&
                         agent.job !== "soldier" && !agent.militaryDuty &&
                         (agent.job !== "craftsman" || craftsmanSurplus.has(homeSid))) {
                releaseCraftsman();
                sim.economySystem.assignJob(agent, ["miner"]);
                minerCountBySettlement.set(homeSid, (minerCountBySettlement.get(homeSid) || 0) + 1);
                if ((minerCountBySettlement.get(homeSid) || 0) >= minerQuota) {
                  needsMiners.delete(homeSid);
                }
                agent._jobAssignedTick = sim.clock.tick;
                agent._lastJobAssignedTick = sim.clock.tick;
                sim._jobChangeCount.set(agent.id, (sim._jobChangeCount.get(agent.id) || 0) + 1);
              } else if ((needsFood.has(homeSid) || (agent.job === "craftsman" && craftsmanSurplus.has(homeSid))) &&
                         agent.job !== "farmer" && agent.job !== "gatherer" &&
                         agent.job !== "hunter" && agent.job !== "miner" &&
                         agent.job !== "soldier" && agent.job !== "builder" &&
                         (agent.job !== "lumberjack" || lumberSurplus) &&
                         (agent.job !== "craftsman" || craftsmanSurplus.has(homeSid))) {
                if (agent.job === "lumberjack") {
                  lumberjackCountBySettlement.set(homeSid, Math.max(0, curLumber - 1));
                }
                releaseCraftsman();
                sim.economySystem.assignJob(agent, ["farmer", "hunter", "gatherer"]);
                const nextFood = (foodCountBySettlement.get(homeSid) || 0) + 1;
                foodCountBySettlement.set(homeSid, nextFood);
                if (nextFood >= foodQuota) needsFood.delete(homeSid);
                agent._jobAssignedTick = sim.clock.tick;
                agent._lastJobAssignedTick = sim.clock.tick;
                sim._jobChangeCount.set(agent.id, (sim._jobChangeCount.get(agent.id) || 0) + 1);
              } else if (needsHunters.has(homeSid) && agent.job !== "hunter" && agent.job !== "craftsman" &&
                         agent.job !== "builder" && agent.job !== "soldier" && agent.job !== "miner" &&
                         (sim.animalSystem?.animals?.length || 0) >= 6) {
                needsHunters.delete(homeSid);
                sim.economySystem.assignJob(agent, ["hunter"]);
                agent._jobAssignedTick = sim.clock.tick;
                agent._lastJobAssignedTick = sim.clock.tick;
                sim._jobChangeCount.set(agent.id, (sim._jobChangeCount.get(agent.id) || 0) + 1);
              } else if (needsWood.has(homeSid) && curLumber < lumberQuotaHere &&
                         agent.job !== "lumberjack" && agent.job !== "builder" &&
                         agent.job !== "soldier" && agent.job !== "miner" &&
                         (agent.job !== "craftsman" || craftsmanSurplus.has(homeSid))) {
                releaseCraftsman();
                needsWood.delete(homeSid);
                sim.economySystem.assignJob(agent, ["lumberjack"]);
                lumberjackCountBySettlement.set(homeSid, curLumber + 1);
                agent._jobAssignedTick = sim.clock.tick;
                agent._lastJobAssignedTick = sim.clock.tick;
                sim._jobChangeCount.set(agent.id, (sim._jobChangeCount.get(agent.id) || 0) + 1);
              }
            }
          }
        }
      }
    }

    for (const agent of sim.agents) {
      if (agent.alive && agent.lifeStage !== "child" && (!agent.job || agent.job === "unemployed")) {
        if (agent._lastJobAssignedTick === Infinity) agent._lastJobAssignedTick = sim.clock.tick - 120;
        if (sim.clock.tick - (agent._lastJobAssignedTick ?? -9999) < 60) continue;
        const attempts = (sim._jobChangeCount.get(agent.id) || 0) + 1;
        sim._jobChangeCount.set(agent.id, attempts);
        if (attempts > 3) {
          sim._jobChangeCount.set(agent.id, 0);
          agent._lastJobAssignedTick = sim.clock.tick + 60;
          continue;
        }
        const pool = availableJobs.filter(j => j !== "soldier" && j !== "builder");
        sim.economySystem.assignJob(agent, pool);
        agent._lastJobAssignedTick = sim.clock.tick;
        agent._jobAssignedTick = sim.clock.tick;
      }
    }
  }

  updateCareerChanges(sim);

  if (sim.clock.tick % 50 === 0) {
    const settlementResources = new Map();
    for (const id of sim.settlementSystem.settlements.keys()) {
      const stats = sim.settlementSystem.getSettlementStats(id);
      if (stats) {
        settlementResources.set(id, {
          food: stats.totalFood,
          wood: stats.totalWood,
          ore: stats.totalOre
        });
      }
    }
    sim.economySystem.updateMarketPrices(settlementResources);
  }
}

export function soldierEnlistOffer(sim, agent, homeSid) {
  if (!agent || !agent.alive || agent.lifeStage !== "adult") return false;
  if (!(agent.age >= 18 && agent.age <= 40)) return false;
  if ((agent.personality?.brave ?? 0.5) <= 0.6) return false;
  const st = sim.settlementSystem.settlements.get(homeSid);
  if (!st) return false;
  let adults = 0, underArms = 0;
  for (const id of st.agentIds) {
    const a = sim._agentById(id);
    if (a && a.alive && a.lifeStage === "adult") {
      adults++;
      if (a.job === "soldier" || a.militaryDuty) underArms++;
    }
  }
  const maxSoldiers = adults >= 5 ? Math.max(1, Math.floor(adults / 8)) : 0;
  return underArms < maxSoldiers;
}

export function updateCareerChanges(sim) {
  if (sim.clock.tick % 20 !== 0) return;
  const demand = sim._jobDemand;
  const rng = sim._rng();

  for (const agent of sim.agents) {
    if (!agent.alive || agent.lifeStage !== "adult") continue;
    const rec = sim.economySystem.getAgentJob(agent.id);
    if (!rec || !rec.job || rec.job === "unemployed") continue;
    const assignedAt = Math.max(
      typeof agent._jobAssignedTick === "number" ? agent._jobAssignedTick : -1,
      typeof rec.assignedAt === "number" ? rec.assignedAt : -1);
    if (assignedAt < 0 || sim.clock.tick - assignedAt < 600) continue;

    if (agent.militaryDuty) continue;

    const p26 = agent.personality;
    const restlessness = (p26.curious ?? 0.5) * 0.5
      + (1 - (p26.industrious ?? 0.7)) * 0.35
      + (p26.social ?? 0.5) * 0.15;
    const staleness = Math.min(1, (sim.clock.tick - assignedAt) / 2000);
    const chance = restlessness * (0.04 + 0.10 * staleness);
    if (rng.next() >= chance) continue;

    const homeSid = sim.settlementSystem.getAgentSettlement(agent.id)?.id ?? null;
    const jobSid = jobSettlementId(agent);
    if (jobSid != null && homeSid != null && jobSid !== homeSid) continue;

    let pool = EconomySystem.CAREER_ALTERNATIVES.filter((j) => j !== rec.job);
    if (rec.job === "craftsman") {
      if (!demand.craftsmanSurplus.has(homeSid)) continue;
      if (demand.needsMiners?.has(homeSid)) pool = ["miner"];
      else if (demand.needsFood.has(homeSid)) pool = ["farmer", "gatherer", "lumberjack"];
      const enlistOffer = soldierEnlistOffer(sim, agent, homeSid);
      if (enlistOffer) pool = ["soldier"];
    } else if (rec.job === "miner") {
      if (demand.needsMiners?.has(homeSid)) continue;
    } else if (rec.job === "builder") {
      if (demand.needsBuilders.has(homeSid)) continue;
    } else if (rec.job === "farmer" || rec.job === "gatherer") {
      if (demand.needsFood.has(homeSid)) continue;
    } else if (rec.job === "lumberjack") {
      if (demand.needsWood?.has(homeSid) || demand.needsFood.has(homeSid)) continue;
    } else if (rec.job === "soldier") {
      const stt = sim.settlementSystem.getAgentSettlement(agent.id);
      let adultsHere = 0;
      let underArmsHere = 0;
      if (stt) {
        for (const id of stt.agentIds) {
          const x = sim._agentById(id);
          if (x && x.alive && x.lifeStage === "adult") {
            adultsHere++;
            if (x.job === "soldier" || x.militaryDuty) underArmsHere++;
          }
        }
      }
      const quotaHere = Math.floor(adultsHere / 8);
      if (underArmsHere <= Math.max(1, quotaHere)) continue;
    }
    if (pool.length === 0) continue;

    const newJob = sim.economySystem.switchCareer(agent, pool);
    if (!newJob) continue;
    agent._lastJobAssignedTick = sim.clock.tick;
    agent._jobAssignedTick = sim.clock.tick;
    sim._jobChangeCount.delete(agent.id);

    if (agent.workplace && sim.craftingSystem?.workshops?.has(agent.workplace)) {
      sim.craftingSystem.removeWorker(agent.workplace, agent.id);
    }

    if (typeof agent.addLifeEvent === "function") {
      agent.addLifeEvent("CAREER", `Retrained from ${rec.job} to ${newJob}`, sim.clock.tick, "🛠️", false);
    }

    sim.eventBus.emit("CAREER_CHANGED", {
      agentId: agent.id,
      name: agent.name,
      from: rec.job,
      to: newJob,
      reason: staleness > 0.6 ? "bored" : "wanderlust",
      settlementId: homeSid,
      tick: sim.clock.tick
    });
  }
}

export function updatePioneers(sim) {
  if (!sim.settlementSystem || sim.clock.tick % 20 !== 0) return;
  const ssys = sim.settlementSystem;
  const pioneers = sim.agents.filter((a) =>
    a.alive && a.pioneer && !a.settlementId && !ssys.agentSettlementMap.get(a.id));
  if (pioneers.length > 0) {
    for (const seed of pioneers) {
      if (!seed.alive || !seed.pioneer || seed.settlementId || ssys.agentSettlementMap.get(seed.id)) continue;

      const band = [seed];
      for (const other of pioneers) {
        if (other === seed || !other.alive || !other.pioneer || other.settlementId || ssys.agentSettlementMap.get(other.id)) continue;
        if (Math.hypot(other.x - seed.x, other.y - seed.y) < 14) band.push(other);
      }
      const nearTown = [...ssys.settlements.values()].some((s) =>
        !s.ruined && s.center && Math.hypot(s.center.x - seed.x, s.center.y - seed.y) < 24);
      if (nearTown) continue;

      if (band.length >= 3) {
        let cx = 0, cy = 0;
        for (const b of band) { cx += b.x; cy += b.y; }
        cx /= band.length; cy /= band.length;
        if (typeof sim.world.isBuildableLand === "function" && !sim.world.isBuildableLand(cx, cy)) {
          const dry = sim.world.findNearestDryLand(cx, cy, 12, { minDryNeighbors: 3 })
            || sim.world.findNearestDryLand(cx, cy, 16);
          if (!dry) continue;
          cx = dry.x;
          cy = dry.y;
          for (const b of band) {
            if (!sim.world.isBuildableLand(b.x, b.y)) {
              b.x = dry.x;
              b.y = dry.y;
            }
          }
        }
        const settlement = ssys.foundSettlement(cx, cy, band);
        for (const b of band) {
          b.pioneer = false;
          if (typeof b.addLifeEvent === "function") {
            b.addLifeEvent("FOUNDING", `Co-founded frontier settlement ${settlement?.name || "New Camp"}`, sim.clock.tick, "🏕️", true);
          }
        }
        if (settlement) {
          if (sim.civilizationAgeSystem?.inheritParentEpoch) {
            let maxNearEpoch = 1;
            for (const other of ssys.settlements.values()) {
              if (!other || other.ruined || other.id === settlement.id) continue;
              const oe = sim.civilizationAgeSystem.getSettlementAge?.(other.id)?.ageId || 1;
              if (oe > maxNearEpoch) maxNearEpoch = oe;
            }
            if (maxNearEpoch > 1) {
              sim.civilizationAgeSystem.inheritParentEpoch(settlement.id, maxNearEpoch, { fraction: 0.5 });
            }
          }
          if (sim.religionSystem) {
            sim.religionSystem.initWorldBeliefs();
          }
          if (sim.diplomacySystem) {
            for (const other of ssys.settlements.values()) {
              if (other.id !== settlement.id && !other.ruined) {
                sim.diplomacySystem.initRelation(settlement.id, other.id);
              }
            }
          }
        }
        sim.eventBus.emit("SETTLEMENT_FOUNDED", {
          id: settlement?.id ?? null, name: settlement?.name ?? "New Camp",
          x: settlement?.center?.x ?? cx, y: settlement?.center?.y ?? cy, population: band.length, pioneer: true
        });
      } else {
        const angle = sim._rng().next() * Math.PI * 2;
        const dist = 3 + sim._rng().next() * 5;
        const tx = Math.max(8, Math.min(sim.world.width - 8, seed.x + Math.cos(angle) * dist));
        const ty = Math.max(8, Math.min(sim.world.height - 8, seed.y + Math.sin(angle) * dist));
        seed.goals = [{ type: "gather_supplies", priority: 60, target: { x: tx, y: ty } }];
      }
    }
  }

  // Autonomous organic frontier, elder-led, & disgruntled splintering after world init (keeps tick 0 at 3 cities)
  if (sim.clock.tick >= 120 && sim.clock.tick % 100 === 0 && ssys.settlements.size < 6) {
    const sortedCities = [...ssys.settlements.values()]
      .filter((s) => s && !s.ruined && (s.population || s.agentIds?.size || 0) >= 12)
      .sort((a, b) => a.id - b.id);
    for (const origin of sortedCities) {
      const originPop = origin.population || origin.agentIds?.size || 0;
      const candidates = [];
      for (const aid of origin.agentIds || []) {
        const a = sim._agentById(aid);
        if (a && a.alive && (a.lifeStage === "adult" || a.lifeStage === "elder") && !a.isMonarch && !a.militaryDuty && !a.captive && !a.isRebel) {
          candidates.push(a);
        }
      }
      candidates.sort((a, b) => a.id - b.id);
      if (candidates.length < 3) continue;

      const elderOrDisgruntled = candidates.filter(
        (a) => (a.age || 0) >= 58 || (a.needs?.morale ?? 100) < 48 || (a.needs?.social ?? 100) < 35
      );
      if (originPop < 16 && elderOrDisgruntled.length === 0) continue;

      let fx = null, fy = null;
      for (let attempt = 0; attempt < 24; attempt++) {
        const ang = sim._rng().next() * Math.PI * 2;
        const dist = 27 + sim._rng().next() * 14;
        const cx = Math.floor(origin.center.x + Math.cos(ang) * dist);
        const cy = Math.floor(origin.center.y + Math.sin(ang) * dist);
        if (cx < 10 || cy < 10 || cx >= sim.world.width - 10 || cy >= sim.world.height - 10) continue;
        if (typeof sim.world.isBuildableLand === "function"
          ? (!sim.world.isBuildableLand(cx, cy) || sim.world.countDryNeighbors(cx, cy, 1) < 5)
          : !sim.world.isWalkable(cx, cy)) continue;
        const terr = sim.world.getTerrain(cx, cy);
        if (!terr || terr.type === "water" || terr.type === "snow") continue;
        const farFromAll = [...ssys.settlements.values()].every((s) =>
          !s.center || Math.hypot(s.center.x - cx, s.center.y - cy) >= 25
        );
        if (farFromAll) { fx = cx; fy = cy; break; }
      }
      if (fx === null) continue;

      let colonists;
      let splinterReason = "frontier";
      if (elderOrDisgruntled.length > 0) {
        const leader = elderOrDisgruntled[0];
        if ((leader.age || 0) >= 58) splinterReason = "elder";
        else splinterReason = "disgruntled";
        colonists = [leader, ...candidates.filter((c) => c.id !== leader.id)].slice(0, 3);
      } else {
        colonists = candidates.slice(0, 3);
      }

      for (const col of colonists) {
        origin.agentIds.delete(col.id);
        ssys.agentSettlementMap.delete(col.id);
        if (col._sx !== undefined) sim.world.removeFromSpatialIndex(col._sx, col._sy, col);
        col.x = fx + (sim._rng().next() - 0.5) * 2;
        col.y = fy + (sim._rng().next() - 0.5) * 2;
        col.homeId = null;
        col.workplace = null;
        col.constructionTarget = null;
        col.path = null;
        col.goals = [];
        sim.world.addToSpatialIndex(Math.floor(col.x), Math.floor(col.y), col);
      }
      origin.population = origin.agentIds.size;

      const colony = ssys.foundSettlement(fx, fy, colonists);
      if (colony) {
        const originEpoch = sim.civilizationAgeSystem?.getSettlementAge?.(origin.id)?.ageId || 1;
        if (originEpoch > 1) {
          sim.civilizationAgeSystem?.inheritParentEpoch?.(colony.id, originEpoch, { fraction: 0.5 });
        }
        for (const col of colonists) {
          if (typeof col.addLifeEvent === "function") {
            const eventMsg = splinterReason === "elder"
              ? `Followed elder pioneers to found ${colony.name} away from ${origin.name}`
              : splinterReason === "disgruntled"
                ? `Departed ${origin.name} in discontent to settle ${colony.name}`
                : `Settled splinter kingdom ${colony.name} from ${origin.name}`;
            col.addLifeEvent("FOUNDING", eventMsg, sim.clock.tick, "🏕️", true);
          }
        }
        if (sim.diplomacySystem) {
          for (const other of ssys.settlements.values()) {
            if (other.id !== colony.id && !other.ruined) {
              sim.diplomacySystem.initRelation(colony.id, other.id);
            }
          }
          sim.diplomacySystem.seedFeud(colony.id, origin.id, 65);
        }
        if (sim.chronicleSystem?.add) {
          const leaderName = colonists[0]?.name || "Pioneers";
          const chronicleMsg = splinterReason === "elder"
            ? `👴 Elder ${leaderName} led pioneers from ${origin.name} to found ${colony.name}!`
            : splinterReason === "disgruntled"
              ? `🔥 Disgruntled citizens led by ${leaderName} broke away from ${origin.name} to establish ${colony.name}!`
              : `🚩 Frontier colonists from ${origin.name} broke away to establish ${colony.name}!`;
          sim.chronicleSystem.add("founding", chronicleMsg, {
            icon: splinterReason === "elder" ? "👴" : "🚩",
            x: fx,
            y: fy
          });
        }
        sim.eventBus.emit("SETTLEMENT_FOUNDED", {
          id: colony.id,
          name: colony.name,
          x: fx,
          y: fy,
          population: colonists.length,
          splinterFrom: origin.name,
          splinterReason
        });
      }
      break;
    }
  }

  // Low-population refugee recruitment & resettlement: struggling small towns attract
  // willing migrants from friendly/surplus neighbors without breaking maxAgents.
  processRefugeeMigration(sim);
}

export function processRefugeeMigration(sim) {
  const ssys = sim?.settlementSystem;
  if (!ssys || !ssys.settlements || ssys.settlements.size < 2) return;
  const tick = sim.clock?.tick ?? 0;
  if (tick < 160 || tick % 80 !== 0) return;

  const activeSettlements = [...ssys.settlements.values()]
    .filter((s) => s && !s.ruined && s.center)
    .sort((a, b) => a.id - b.id);
  if (activeSettlements.length < 2) return;

  const recipients = activeSettlements.filter((s) => {
    const pop = s.population || s.agentIds?.size || 0;
    const peak = s.peakPopulation || pop;
    const coldCrisis = (s.winterColdTicks || 0) >= 2 && pop <= 6;
    const disasterRecovery = s.lastDisasterStruckTick != null && (tick - s.lastDisasterStruckTick) <= 140 && pop <= 7;
    const isLowPop = pop >= 1 && (pop <= 5 || (pop <= 6 && peak >= 10) || coldCrisis || disasterRecovery);
    const hasBasicFood = (s.stockpile?.food ?? 0) >= 4;
    const cooldownOk = (s.refugeeCooldownUntil || 0) <= tick;
    return isLowPop && hasBasicFood && cooldownOk;
  }).sort((a, b) => {
    const ga = (a.culture?.goldenAgeUntil || 0) >= tick ? 1 : 0;
    const gb = (b.culture?.goldenAgeUntil || 0) >= tick ? 1 : 0;
    if (gb !== ga) return gb - ga;
    const ra = a.culture?.culturalRenown || 10;
    const rb = b.culture?.culturalRenown || 10;
    if (rb !== ra) return rb - ra;
    return a.id - b.id;
  });

  if (recipients.length === 0) return;

  const diplomacy = sim.diplomacySystem;

  for (const recipient of recipients) {
    const donors = activeSettlements
      .filter((d) => {
        if (d.id === recipient.id) return false;
        const dPop = d.population || d.agentIds?.size || 0;
        if (dPop < 10) return false;
        if (diplomacy) {
          const rel = diplomacy.getRelation?.(d.id, recipient.id);
          if (rel && (rel.status === "war" || rel.status === "tension")) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ra = diplomacy?.getRelation?.(a.id, recipient.id);
        const rb = diplomacy?.getRelation?.(b.id, recipient.id);
        const sa = (ra?.status === "alliance" ? 25 : 0) + (ra?.score ?? 50);
        const sb = (rb?.status === "alliance" ? 25 : 0) + (rb?.score ?? 50);
        if (sb !== sa) return sb - sa;
        const pa = a.population || a.agentIds?.size || 0;
        const pb = b.population || b.agentIds?.size || 0;
        return (pb - pa) || (a.id - b.id);
      });

    if (donors.length === 0) continue;
    const donor = donors[0];
    const donorPop = donor.population || donor.agentIds?.size || 0;
    const maxTransfer = Math.min(2, donorPop - 8);
    if (maxTransfer <= 0) continue;

    const candidates = [];
    for (const aid of (donor.agentIds || [])) {
      const a = sim._agentById(aid);
      if (
        a &&
        a.alive &&
        a.lifeStage === "adult" &&
        !a.isMonarch &&
        !a.militaryDuty &&
        !a.captive &&
        !a.isRebel &&
        (a.migrationCooldownUntil || 0) <= tick
      ) {
        candidates.push(a);
      }
    }
    if (candidates.length === 0) continue;

    // Deterministically prefer citizens with lower morale/comfort seeking fresh opportunity
    candidates.sort((a, b) => {
      const ma = (a.needs?.morale ?? 80) + (a.needs?.social ?? 80) * 0.25;
      const mb = (b.needs?.morale ?? 80) + (b.needs?.social ?? 80) * 0.25;
      if (Math.abs(ma - mb) > 0.01) return ma - mb;
      return a.id - b.id;
    });

    const chosen = candidates.slice(0, maxTransfer);
    const lowWood = (recipient.stockpile?.wood ?? 0) < 8;
    const lowFood = (recipient.stockpile?.food ?? 0) < 10;
    const destJobs = lowWood
      ? ["lumberjack", "farmer", "builder"]
      : lowFood
        ? ["farmer", "lumberjack", "builder"]
        : ["farmer", "builder", "lumberjack"];

    const recipientPop = recipient.population || recipient.agentIds?.size || 0;
    const isSanctuary = Boolean(
      diplomacy?.activeWars?.some(
        (w) => w && w.active && (w.attackerId === recipient.id || w.defenderId === recipient.id)
      )
    );
    const isDisasterRecovery = Boolean(
      !isSanctuary &&
      recipient.lastDisasterStruckTick != null &&
      (tick - recipient.lastDisasterStruckTick) <= 140 &&
      recipientPop <= 7
    );

    for (let idx = 0; idx < chosen.length; idx++) {
      const migrant = chosen[idx];
      donor.agentIds?.delete(migrant.id);
      ssys.agentSettlementMap?.delete(migrant.id);
      migrant.settlementId = recipient.id;
      migrant.factionId = recipient.factionId ?? null;
      migrant.homeId = null;
      migrant.workplace = null;
      migrant.constructionTarget = null;
      migrant.path = null;
      migrant.migratedFrom = donor.name;
      migrant.migratedReason = isSanctuary ? "sanctuary" : (isDisasterRecovery ? "disaster_relief" : "resettlement");
      migrant.migrationCooldownUntil = tick + 360;
      if (migrant.needs) {
        migrant.needs.morale = Math.min(100, (migrant.needs.morale ?? 70) + 12);
      }

      recipient.agentIds?.add(migrant.id);
      ssys.agentSettlementMap?.set(migrant.id, recipient.id);

      const dist = Math.hypot((migrant.x ?? 0) - recipient.center.x, (migrant.y ?? 0) - recipient.center.y);
      if (dist > 65) {
        // Long-distance / cross-sea convoy arrival near recipient town edge
        if (migrant._sx !== undefined) sim.world.removeFromSpatialIndex(migrant._sx, migrant._sy, migrant);
        let placedX = recipient.center.x;
        let placedY = recipient.center.y;
        for (let r = 2; r <= 6; r++) {
          const cx = Math.floor(recipient.center.x + (idx % 2 === 0 ? r : -r));
          const cy = Math.floor(recipient.center.y + (r % 2 === 0 ? 1 : -1));
          if (sim.world.isWalkable(cx, cy)) {
            placedX = cx + 0.5;
            placedY = cy + 0.5;
            break;
          }
        }
        migrant.x = placedX;
        migrant.y = placedY;
        sim.world.addToSpatialIndex(Math.floor(migrant.x), Math.floor(migrant.y), migrant);
      } else {
        migrant.goals = [
          {
            type: "wander_to_town",
            priority: 85,
            target: { x: recipient.center.x, y: recipient.center.y, settlementId: recipient.id }
          }
        ];
      }

      ssys.claimHome?.(migrant.id, recipient.center.x, recipient.center.y, recipient.id);

      const newJob = destJobs[idx % destJobs.length];
      migrant.job = newJob;
      migrant.jobTitle = newJob.charAt(0).toUpperCase() + newJob.slice(1);
      if (sim.economySystem?.agentJobs) {
        sim.economySystem.agentJobs.set(migrant.id, {
          job: newJob,
          salary: 12,
          satisfaction: 84,
          assignedAt: tick
        });
      }

      if (typeof migrant.addLifeEvent === "function") {
        migrant.addLifeEvent(
          "MIGRATION",
          isSanctuary
            ? `Found wartime sanctuary in ${recipient.name} via ${donor.name}`
            : isDisasterRecovery
              ? `Journeyed from ${donor.name} to help rebuild disaster-struck ${recipient.name}`
              : `Resettled from ${donor.name} to aid dwindling ${recipient.name}`,
          tick,
          "🕊️",
          true
        );
      }
    }

    // Allied & Coalition donors accompany migrants with a starter resettlement supply pack
    let packFood = 0;
    let packWood = 0;
    const rel = diplomacy?.getRelation?.(donor.id, recipient.id);
    if (rel && rel.status === "alliance" && donor.stockpile && recipient.stockpile) {
      if ((donor.stockpile.food ?? 0) >= 18) {
        packFood = 3;
        donor.stockpile.food -= packFood;
        recipient.stockpile.food = (recipient.stockpile.food || 0) + packFood;
      }
      if ((donor.stockpile.wood ?? 0) >= 12) {
        packWood = 2;
        donor.stockpile.wood -= packWood;
        recipient.stockpile.wood = (recipient.stockpile.wood || 0) + packWood;
      }
    }

    donor.population = donor.agentIds?.size || 0;
    recipient.population = recipient.agentIds?.size || 0;
    if (!donor.stats) {
      donor.stats = { births: 0, deaths: 0, buildingsBuilt: 0, warsFought: 0, battlesWon: 0, peakPopulation: donor.population };
    }
    donor.stats.refugeesSent = (donor.stats.refugeesSent || 0) + chosen.length;
    if (!recipient.stats) {
      recipient.stats = { births: 0, deaths: 0, buildingsBuilt: 0, warsFought: 0, battlesWon: 0, peakPopulation: recipient.population };
    }
    recipient.stats.refugeesReceived = (recipient.stats.refugeesReceived || 0) + chosen.length;
    recipient.stats.peakPopulation = Math.max(recipient.stats.peakPopulation || 0, recipient.population);
    recipient.refugeeCooldownUntil = tick + 160;

    if (rel) rel.score = Math.min(100, (rel.score || 50) + 3);

    const supplyNote = (packFood > 0 || packWood > 0)
      ? ` (+${packFood} food, +${packWood} wood relief pack)`
      : "";
    const migrantNoun = isSanctuary
      ? (chosen.length > 1 ? "sanctuary settlers" : "sanctuary settler")
      : isDisasterRecovery
        ? (chosen.length > 1 ? "recovery settlers" : "recovery settler")
        : (chosen.length > 1 ? "migrants" : "migrant");
    const townStateLabel = isSanctuary
      ? "war-battered"
      : isDisasterRecovery
        ? "disaster-struck"
        : "low-population";
    sim.chronicleSystem?.add?.(
      "migration",
      `🕊️ ${chosen.length} ${migrantNoun} from ${donor.name} resettled in ${townStateLabel} ${recipient.name}${supplyNote}.`,
      { icon: "🕊️", x: recipient.center.x, y: recipient.center.y }
    );

    sim.eventBus.emit("REFUGEE_ARRIVED", {
      fromSettlementId: donor.id,
      fromSettlementName: donor.name,
      toSettlementId: recipient.id,
      toSettlementName: recipient.name,
      count: chosen.length,
      packFood,
      packWood,
      sanctuary: isSanctuary,
      disasterRecovery: isDisasterRecovery,
      tick
    });
  }
}

const ZERO_BUILDING_BONUS = Object.freeze({ count: 0, maxLevel: 0, totalLevels: 0, power: 0 });

export function getSettlementBuildingBonus(sim, settlementId, buildingType) {
  if (settlementId == null || !Array.isArray(sim?.buildings)) {
    return ZERO_BUILDING_BONUS;
  }
  const inTick = Boolean(sim?._inSimTick);
  const seq = sim._bldgDirtySeq ?? 0;
  const len = sim.buildings.length;
  let index = sim._bldgBonusIndex;
  if (!inTick || !index || sim._bldgIdxSeq !== seq || sim._bldgIdxLen !== len) {
    if (!index) {
      index = new Map();
      sim._bldgBonusIndex = index;
    } else {
      index.clear();
    }
    const list = sim.buildings;
    for (let i = 0; i < len; i++) {
      const b = list[i];
      if (!b || b.isRuined || !b.complete || b.settlementId == null || !b.buildingType) continue;
      let byType = index.get(b.settlementId);
      if (!byType) {
        byType = new Map();
        index.set(b.settlementId, byType);
      }
      let entry = byType.get(b.buildingType);
      if (!entry) {
        entry = { count: 0, maxLevel: 0, totalLevels: 0, power: 0 };
        byType.set(b.buildingType, entry);
      }
      const lvl = b.level || 1;
      entry.count++;
      if (lvl > entry.maxLevel) entry.maxLevel = lvl;
      entry.totalLevels += lvl;
      entry.power += typeof b.getLevelMultiplier === "function"
        ? b.getLevelMultiplier()
        : (1 + Math.max(0, lvl - 1) * 0.45);
    }
    sim._bldgIdxSeq = seq;
    sim._bldgIdxLen = len;
  }
  return index.get(settlementId)?.get(buildingType) || ZERO_BUILDING_BONUS;
}

export function getUpgradeRequirements(sim, building) {
  if (!building || building.isRuined) {
    return { ok: false, eraMet: false, affordable: false, reason: "Building is ruined" };
  }
  if (!building.complete) {
    return { ok: false, eraMet: false, affordable: false, reason: "Under construction" };
  }
  const meta = BUILDING_METADATA[building.buildingType];
  const maxLevel = building.maxLevel || meta?.maxLevel || 3;
  const currentLevel = building.level || 1;
  if (currentLevel >= maxLevel) {
    return { ok: false, eraMet: false, affordable: false, maxLevel, currentLevel, reason: "Max tier reached" };
  }
  const nextLevel = currentLevel + 1;
  const requiredEra = meta?.upgradeEras?.[nextLevel] || (nextLevel === 2 ? 2 : 4);
  const settlement = building.settlementId != null ? sim.settlementSystem?.settlements?.get(building.settlementId) : null;
  const ageId = building.settlementId != null
    ? (sim.civilizationAgeSystem?.getSettlementAge?.(building.settlementId)?.ageId || 1)
    : 10;
  const costs = meta?.upgradeCosts?.[nextLevel] || { wood: 18 * currentLevel, ore: 8 * currentLevel };
  const stock = settlement?.stockpile || {};
  const woodAvail = (stock.wood || 0) + (stock.plank || 0);
  const oreAvail = (stock.ore || 0) + (stock.iron_ingot || 0);
  const eraMet = ageId >= requiredEra;
  const affordable = !settlement || (woodAvail >= (costs.wood || 0) && oreAvail >= (costs.ore || 0));
  return {
    ok: eraMet && affordable,
    eraMet,
    affordable,
    currentLevel,
    nextLevel,
    maxLevel,
    requiredEra,
    currentEra: ageId,
    costs,
    nextName: meta?.levelNames?.[nextLevel - 1] || `Level ${nextLevel}`,
    nextBonus: meta?.levelBonuses?.[nextLevel - 1] || "",
    reason: !eraMet
      ? `Requires Era ${requiredEra}`
      : (!affordable ? `Need ${costs.wood || 0} Wood & ${costs.ore || 0} Ore` : null),
  };
}

export function deductUpgradeCost(stockpile, primaryKey, fallbackKey, amount) {
  if (!stockpile || amount <= 0) return;
  let remaining = amount;
  const primaryHave = stockpile[primaryKey] || 0;
  const takePrimary = Math.min(primaryHave, remaining);
  stockpile[primaryKey] = primaryHave - takePrimary;
  remaining -= takePrimary;
  if (remaining > 0 && fallbackKey) {
    const fbHave = stockpile[fallbackKey] || 0;
    const takeFb = Math.min(fbHave, remaining);
    stockpile[fallbackKey] = fbHave - takeFb;
  }
}

export function upgradeBuilding(sim, buildingId, { byPlayer = false, tick = sim.clock?.tick ?? 0 } = {}) {
  const building = Array.isArray(sim.buildings) ? sim.buildings.find((b) => b && b.id === buildingId) : null;
  if (!building) return { ok: false, reason: "Building not found" };
  const req = getUpgradeRequirements(sim, building);
  if (!req.eraMet) return { ok: false, reason: req.reason || "Era requirement not met" };
  if (!byPlayer && !req.affordable) return { ok: false, reason: req.reason || "Insufficient stockpile" };

  const settlement = building.settlementId != null ? sim.settlementSystem?.settlements?.get(building.settlementId) : null;
  if (settlement?.stockpile) {
    deductUpgradeCost(settlement.stockpile, "wood", "plank", req.costs?.wood || 0);
    deductUpgradeCost(settlement.stockpile, "ore", "iron_ingot", req.costs?.ore || 0);
  }

  const upgraded = typeof building.applyUpgrade === "function" ? building.applyUpgrade(tick) : false;
  if (!upgraded) return { ok: false, reason: "Upgrade failed" };
  sim._invalidateBuildingCache?.();

  const dyn = building.settlementId != null ? sim.dynastySystem?.getSettlementDynasty?.(building.settlementId) : null;
  const monarch = dyn?.monarchId != null ? sim._agentById(dyn.monarchId) : null;
  let renovatorId = null;
  if (monarch && monarch.alive) {
    renovatorId = monarch.id;
    building.upgradedByName = formatAgentFullName(monarch);
  } else if (Array.isArray(building.contributors) && building.contributors.length > 0) {
    renovatorId = building.contributors[0].id ?? null;
    building.upgradedByName = building.contributors[0].name || "Civic Guilds";
  } else if (building.builtByName) {
    renovatorId = building.builtByAgentId ?? null;
    building.upgradedByName = building.builtByName;
  } else {
    building.upgradedByName = byPlayer ? "Royal Decree" : "Civic Guilds";
  }
  building.upgradedByAgentId = renovatorId;

  const ageSummary = building.settlementId != null
    ? sim.civilizationAgeSystem?.getSettlementAge?.(building.settlementId)
    : sim.civilizationAgeSystem?.getDominantAge?.();
  const eraId = ageSummary?.ageId ?? ageSummary?.id ?? 1;
  const eraName = ageSummary?.name || "Stone Age";
  const year = Math.floor(tick / 400) + 1;
  if (!Array.isArray(building.upgradeHistory)) building.upgradeHistory = [];
  building.upgradeHistory.push({
    level: building.level,
    byAgentId: renovatorId,
    byName: building.upgradedByName,
    year,
    eraId,
    eraName,
  });

  const meta = BUILDING_METADATA[building.buildingType];
  const levelTitle = meta?.levelNames?.[building.level - 1] || `${meta?.name || building.buildingType} Lv ${building.level}`;
  sim.eventBus.emit("BUILDING_UPGRADED", {
    buildingId: building.id,
    buildingType: building.buildingType,
    level: building.level,
    levelTitle,
    settlementId: building.settlementId,
    settlementName: settlement?.name || "Realm",
    x: building.x,
    y: building.y,
    byPlayer,
  });
  if (sim.chronicleSystem?.add && building.level >= 2) {
    sim.chronicleSystem.add("construction", `${meta?.icon || "🏛️"} ${settlement?.name || "A town"} upgraded ${levelTitle} (Lv ${building.level})!`, {
      icon: meta?.icon || "🏛️",
      buildingId: building.id,
      agentId: renovatorId,
      x: building.x,
      y: building.y,
    });
  }
  return { ok: true, building, level: building.level, levelTitle };
}

export function commissionSettlementBuilding(sim, settlementId, buildingType, { byPlayer = true } = {}) {
  const settlement = sim.settlementSystem?.settlements?.get(settlementId);
  if (!settlement || settlement.ruined || !settlement.center) {
    return { ok: false, reason: "Settlement not found" };
  }
  const meta = BUILDING_METADATA[buildingType];
  if (!meta) return { ok: false, reason: "Unknown building type" };
  const ageId = sim.civilizationAgeSystem?.getSettlementAge?.(settlementId)?.ageId || 1;
  if (ageId < meta.minEra) {
    return { ok: false, reason: `${meta.name} unlocks in Era ${meta.minEra}` };
  }

  const W = sim.world.width || 160;
  const H = sim.world.height || 160;
  let chosenX = null;
  let chosenY = null;
  for (let r = 2; r <= 12 && chosenX === null; r++) {
    const steps = Math.max(12, r * 8);
    for (let s = 0; s < steps; s++) {
      const ang = (s / steps) * Math.PI * 2;
      const bx = Math.floor(settlement.center.x + Math.cos(ang) * r);
      const by = Math.floor(settlement.center.y + Math.sin(ang) * r);
      if (bx < 4 || by < 4 || bx >= W - 4 || by >= H - 4) continue;
      const canBuild = typeof sim.world.isBuildableLand === "function"
        ? sim.world.isBuildableLand(bx, by)
        : sim.world.isWalkable(bx, by);
      if (!canBuild) continue;
      if (sim.fortificationSystem?.getSegmentAt?.(bx, by)) continue;
      const nearBld = sim.buildings.some((b) => b && !b.isRuined && Math.hypot(b.x - bx, b.y - by) < 1.6);
      if (nearBld) continue;
      chosenX = bx;
      chosenY = by;
      break;
    }
  }

  if (chosenX === null) {
    return { ok: false, reason: "No clear buildable ground nearby" };
  }

  const building = new Building(chosenX, chosenY, buildingType, sim.idGen, settlement.id, settlement.factionId ?? null);
  building.constructionProgress = 0;
  building.complete = false;
  sim.buildings.push(building);
  sim.world.addToSpatialIndex(chosenX, chosenY, building);
  sim.world.entityRegistry?.set(building.id, building);
  sim._occStamp = -1;
  sim._invalidateBuildingCache?.();
  if (!settlement.buildings) settlement.buildings = [];
  settlement.buildings.push(building);

  sim.eventBus.emit("BLUEPRINT_PLACED", {
    type: buildingType,
    settlementName: settlement.name,
    x: chosenX,
    y: chosenY,
    byPlayer,
  });
  return { ok: true, building, meta };
}
