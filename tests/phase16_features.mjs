import { Simulation } from '../src/simulation/simulation.js';
import { Building } from '../src/simulation/building.js';
import { executeAction } from '../src/simulation/agentModules/agentExecution.js';

function assertTrue(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`PASS: ${msg}`);
}

console.log('--- Testing Phase 16 Features (Seasonal Festivals, Coalition Relief & Seasonal Modifiers) ---');

// 1. Seasonal Festivals, Cultural Renown, Morale/Social Boost & Save/Load Parity
{
  const sim = new Simulation(8601, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 3, disastersEnabled: false },
  });

  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  assertTrue(settlements.length >= 2, `Initialized ${settlements.length} settlements for festival test`);

  const town = settlements[0];
  town.stockpile.food = 25;
  if (town.culture && !town.culture.traditions.includes('sacred_rites')) {
    town.culture.traditions.push('sacred_rites');
  }

  let festivalEv = null;
  sim.eventBus.on('FESTIVAL_CELEBRATED', (e) => {
    if (e.settlementId === town.id) festivalEv = e;
  });

  // Transition cleanly into Autumn (tick 199 -> 200 triggers seasonChanged() -> 'autumn')
  sim.clock.tick = 199;
  const renownBefore = town.culture?.culturalRenown || 10;
  const heldBefore = town.culture?.festivalsHeld || 0;
  sim.tick();

  assertTrue(
    sim.clock.getSeason() === 'autumn' &&
      Boolean(festivalEv) &&
      festivalEv.title === 'Autumn Harvest Feast' &&
      (town.culture?.festivalsHeld || 0) === heldBefore + 1 &&
      (town.culture?.culturalRenown || 0) >= renownBefore + 6,
    `${town.name} celebrated ${festivalEv?.title} in Autumn (Festivals: ${town.culture?.festivalsHeld}, Renown: ${town.culture?.culturalRenown})`
  );

  const celebrantHasLifeEvent = Array.from(town.agentIds || []).some((aid) => {
    const ag = sim._agentById(aid);
    return Array.isArray(ag?.lifeHistory) && ag.lifeHistory.some((ev) => ev.kind === 'FESTIVAL');
  });
  assertTrue(celebrantHasLifeEvent, 'Citizens recorded FESTIVAL milestone in lifeHistory');

  // Verify no duplicate festival in same Year+Season and verify serialization preserves culturalRenown
  const heldAfterFirst = town.culture.festivalsHeld;
  sim.clock.tick = 239;
  sim.tick();
  assertTrue(
    town.culture.festivalsHeld === heldAfterFirst,
    'Town does not double-celebrate within the same season'
  );

  const reloaded = Simulation.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
  const reloadedTown = reloaded.settlementSystem.settlements.get(town.id);
  assertTrue(
    reloadedTown?.culture?.festivalsHeld === heldAfterFirst &&
      reloadedTown?.culture?.culturalRenown === town.culture?.culturalRenown &&
      reloadedTown?.culture?.lastFestivalYearSeason === town.culture?.lastFestivalYearSeason,
    'Save/load preserves festivalsHeld, culturalRenown, and lastFestivalYearSeason'
  );
}

// 2. Small-Town Coalition Military Relief Intervention
{
  const sim = new Simulation(8602, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 4, disastersEnabled: false },
  });

  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  assertTrue(settlements.length >= 3, `Spawned ${settlements.length} kingdoms for Coalition Relief test`);

  const [allyA, allyB, aggressor] = settlements;
  // Ensure clean peaceful baseline then forge a Defensive Coalition between allyA & allyB against aggressor
  for (const s1 of [allyA, allyB, aggressor]) {
    for (const s2 of [allyA, allyB, aggressor]) {
      if (s1.id >= s2.id) continue;
      const r = sim.diplomacySystem.getRelation(s1.id, s2.id);
      if (r) {
        r.status = 'peace';
        r.score = 62;
        r.truceUntilTick = 0;
      }
    }
  }
  sim.diplomacySystem.activeWars = [];
  sim.diplomacySystem.formAlliance(allyA.id, allyB.id, 10, {
    coalitionReason: `Small-Town Mutual Defense Coalition against ${aggressor.name}`,
    commonEnemyId: aggressor.id,
    commonEnemyName: aggressor.name,
    threatType: 'hegemon',
  });

  // Aggressor attacks allyA directly (skip initial ally call so evaluateDefensiveCoalitions handles ongoing coalition relief)
  sim.diplomacySystem.declareWar(aggressor.id, allyA.id, 'Militarist Aggression — Conquest', 20, {
    skipAllyCall: true,
  });

  let reliefEvent = null;
  sim.eventBus.on('COALITION_RELIEF', (e) => {
    reliefEvent = e;
  });

  sim.diplomacySystem.evaluateDiplomacy(50);

  const bVsAggressor = sim.diplomacySystem.getRelation(allyB.id, aggressor.id);
  const bReliefBand = Array.from(sim.warfareSystem.warbands.values()).some(
    (wb) => wb.active && wb.settlementId === allyB.id && wb.targetSettlementId === aggressor.id
  );
  assertTrue(
    Boolean(reliefEvent) &&
      bVsAggressor?.status === 'war' &&
      bReliefBand,
    `Coalition partner ${allyB.name} marched to defend ${allyA.name} against ${aggressor.name}`
  );
}

// 3. Seasonal Harvest Bonus (Autumn) vs Winter Frost + Heated Workshop Speed
{
  const sim = new Simulation(8603, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 2, disastersEnabled: false },
  });

  const town = Array.from(sim.settlementSystem.settlements.values())[0];
  const workerId = Array.from(town.agentIds || [])[0];
  const worker = sim._agentById(workerId);
  const foodNode = sim.resources.find((r) => r.resourceType === 'food' && !r.depleted && !r.destroyed);
  assertTrue(Boolean(worker && foodNode), 'Located test citizen and fertile food node');

  worker.x = foodNode.x;
  worker.y = foodNode.y;
  worker.needs.food = 80;
  worker.inventory.wheat = 0;

  // Autumn bountiful harvest (tick 200 -> season 'autumn', even sum with worker.id yields +2 wheat)
  sim.clock.tick = (worker.id % 2 === 0) ? 200 : 201;
  worker._harvestTicks = 1;
  executeAction(worker, worker.constructor, { type: 'gather_food', target: foodNode }, sim.world, sim.eventBus, sim.craftingSystem, sim);
  assertTrue(
    (worker.inventory.wheat || 0) >= 2,
    `Autumn bountiful harvest yielded ${worker.inventory.wheat} wheat from single harvest`
  );

  // Winter slows gather_food by +1 frost tick
  sim.clock.tick = 320; // tick 320 -> season 'winter'
  worker._harvestTicks = 1;
  const wheatBeforeWinter = worker.inventory.wheat;
  executeAction(worker, worker.constructor, { type: 'gather_food', target: foodNode }, sim.world, sim.eventBus, sim.craftingSystem, sim);
  assertTrue(
    worker.inventory.wheat === wheatBeforeWinter && worker._harvestTicks === 2,
    'Winter frost requires extra harvest tick before completing outdoor forage'
  );

  // Heated winter workshop + Craft Guilds boosts indoor crafting speed cleanly
  let ws = Array.from(sim.craftingSystem.workshops.values()).find((w) => w.settlementId === town.id) ||
    Array.from(sim.craftingSystem.workshops.values())[0];
  if (!ws) {
    const wb = new Building(Math.floor(town.center.x) + 2, Math.floor(town.center.y), 'workshop', sim.idGen, town.id, town.factionId);
    wb.complete = true;
    wb.constructionProgress = 100;
    sim.buildings.push(wb);
    sim.craftingSystem.syncFromBuildings(sim);
    ws = Array.from(sim.craftingSystem.workshops.values()).find((w) => w.settlementId === town.id) ||
      Array.from(sim.craftingSystem.workshops.values())[0];
  }
  assertTrue(Boolean(ws), 'Located active workshop for winter hearth crafting check');

  worker.job = 'craftsman';
  worker.workplace = ws.id;
  sim.economySystem?.agentJobs?.set(worker.id, { job: 'craftsman', skillLevel: 1, experience: 0, assignedAt: sim.clock.tick });
  sim.craftingSystem.assignWorker(ws.id, worker.id);

  ws.activeTask = { recipeId: 'log_to_plank' };
  ws.progress = 0;
  town.winterHeatedUntil = 0;
  if (town.culture) town.culture.traditions = [];
  sim.craftingSystem.update();
  const coldProgress = ws.progress;

  ws.activeTask = { recipeId: 'log_to_plank' };
  ws.progress = 0;
  town.winterHeatedUntil = sim.clock.tick + 50;
  if (town.culture) town.culture.traditions = ['craft_guilds'];
  sim.craftingSystem.update();
  const heatedGuildProgress = ws.progress;

  assertTrue(
    heatedGuildProgress > coldProgress,
    `Heated winter hearth + Craft Guilds boosted workshop speed (${coldProgress.toFixed(2)} -> ${heatedGuildProgress.toFixed(2)}/tick)`
  );
}

console.log('--- Phase 16 Tests Passed! ---');
