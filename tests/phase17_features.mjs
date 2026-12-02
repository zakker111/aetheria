import { Simulation } from '../src/simulation/simulation.js';
import { Building } from '../src/simulation/building.js';
import { getCulturalPrestigeTier } from '../src/systems/cultureSystem.js';
import { processRefugeeMigration } from '../src/simulation/modules/settlementEconomy.js';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'silent' });
const { buildSettlementInspectPayload, buildWorldHudSnapshot } = await vite.ssrLoadModule('/src/simulation/worldSnapshot.ts');

function assertTrue(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`PASS: ${msg}`);
}

console.log('--- Testing Phase 17 Features (Cultural Golden Ages, Festival Trade Fairs & Refugee Integration) ---');

// 1. Cultural Prestige Tiers, Cultural Golden Age Activation & +15% Workshop Speed
{
  assertTrue(
    getCulturalPrestigeTier(10) === 'Nascent' &&
      getCulturalPrestigeTier(20) === 'Flourishing' &&
      getCulturalPrestigeTier(35) === 'Illustrious' &&
      getCulturalPrestigeTier(55) === 'Legendary',
    'getCulturalPrestigeTier maps renown thresholds accurately (Nascent -> Flourishing -> Illustrious -> Legendary)'
  );

  const sim = new Simulation(8701, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 3, disastersEnabled: false },
  });

  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  const town = settlements[0];
  assertTrue(Boolean(town), `Initialized settlement ${town?.name} for Golden Age test`);

  sim.cultureSystem.initSettlementCulture(town);
  town.culture.culturalRenown = 28;
  town.culture.festivalsHeld = 2;
  town.culture.goldenAgeUntil = 0;
  town.culture.goldenAgeCooldownUntil = 0;
  town.stockpile.food = 30;
  sim.clock.tick = 200; // Autumn

  let goldenEvent = null;
  sim.eventBus.on('GOLDEN_AGE_STARTED', (ev) => {
    if (ev.settlementId === town.id) goldenEvent = ev;
  });

  const hosted = sim.cultureSystem.tryHostSeasonalFestival(town, 'autumn', sim.clock.getYear(), sim.clock.tick);
  assertTrue(hosted === true, `${town.name} hosted Autumn festival while eligible for Golden Age`);
  assertTrue(
    Boolean(goldenEvent) &&
      town.culture.goldenAgeCount === 1 &&
      town.culture.goldenAgeUntil === sim.clock.tick + 240,
    `Cultural Golden Age activated (${goldenEvent?.prestigeTier}, until tick ${town.culture.goldenAgeUntil})`
  );

  const hasGoldenLifeEvent = Array.from(town.agentIds || []).some((aid) => {
    const ag = sim._agentById(aid);
    return Array.isArray(ag?.lifeHistory) && ag.lifeHistory.some((ev) => ev.kind === 'GOLDEN_AGE');
  });
  assertTrue(hasGoldenLifeEvent, 'Citizens recorded GOLDEN_AGE milestone in lifeHistory');

  // Verify +15% Golden Age crafting speed multiplier in CraftingSystem
  let ws = Array.from(sim.craftingSystem.workshops.values()).find((w) => w.settlementId === town.id);
  if (!ws) {
    const wb = new Building(Math.floor(town.center.x) + 2, Math.floor(town.center.y), 'workshop', sim.idGen, town.id, town.factionId);
    wb.complete = true;
    wb.constructionProgress = 100;
    sim.buildings.push(wb);
    sim.craftingSystem.syncFromBuildings(sim);
    ws = Array.from(sim.craftingSystem.workshops.values()).find((w) => w.settlementId === town.id);
  }
  const workerId = Array.from(town.agentIds || [])[0];
  const worker = sim._agentById(workerId);
  assertTrue(Boolean(ws && worker), 'Located workshop & worker for Golden Age crafting bonus check');

  worker.job = 'craftsman';
  worker.workplace = ws.id;
  sim.economySystem?.agentJobs?.set(worker.id, { job: 'craftsman', skillLevel: 1, experience: 0, assignedAt: sim.clock.tick });
  sim.craftingSystem.assignWorker(ws.id, worker.id);

  ws.activeTask = { recipeId: 'log_to_plank' };
  ws.progress = 0;
  const savedGoldenUntil = town.culture.goldenAgeUntil;
  town.culture.goldenAgeUntil = 0;
  sim.craftingSystem.update();
  const baseProgress = ws.progress;

  ws.activeTask = { recipeId: 'log_to_plank' };
  ws.progress = 0;
  town.culture.goldenAgeUntil = savedGoldenUntil;
  sim.craftingSystem.update();
  const goldenProgress = ws.progress;

  assertTrue(
    Math.abs(goldenProgress - baseProgress * 1.15) < 0.001 && goldenProgress > baseProgress,
    `Golden Age boosted workshop crafting rate by +15% (${baseProgress.toFixed(3)} -> ${goldenProgress.toFixed(3)}/tick)`
  );

  // Verify inspector payload & save/load persistence
  const inspectPayload = buildSettlementInspectPayload(sim, town);
  assertTrue(
    inspectPayload.entity.goldenAgeActive === true &&
      inspectPayload.entity.goldenAgeRemaining === 240 &&
      inspectPayload.entity.prestigeTier === getCulturalPrestigeTier(town.culture.culturalRenown),
    'buildSettlementInspectPayload exposes goldenAgeActive, goldenAgeRemaining, and prestigeTier'
  );
}

// 2. Festival Trade Fairs (Peaceful Exchanges & War Exclusion)
{
  const sim = new Simulation(8702, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 3, disastersEnabled: false },
  });

  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  assertTrue(settlements.length >= 3, `Initialized ${settlements.length} towns for Festival Trade Fair test`);

  const [host, friend, enemy] = settlements;
  friend.center.x = host.center.x + 25;
  friend.center.y = host.center.y;
  enemy.center.x = host.center.x + 30;
  enemy.center.y = host.center.y + 5;

  const rFriend = sim.diplomacySystem.getRelation(host.id, friend.id);
  if (rFriend) {
    rFriend.status = 'peace';
    rFriend.score = 60;
    rFriend.commonEnemyId = enemy.id;
  }
  const rEnemy = sim.diplomacySystem.getRelation(host.id, enemy.id);
  if (rEnemy) {
    rEnemy.status = 'war';
    rEnemy.score = 10;
  }

  host.stockpile.food = 24;
  friend.stockpile.food = 8;
  enemy.stockpile.food = 6;
  const enemyFoodBefore = enemy.stockpile.food;

  const fairEvents = [];
  sim.eventBus.on('FESTIVAL_TRADE_FAIR', (ev) => fairEvents.push(ev));

  const exchanges = sim.tradeSystem.onFestivalHosted(host, 200);
  assertTrue(
    exchanges === 1 &&
      host.stats?.tradeFairsHosted === 1 &&
      friend.stockpile.food === 11 &&
      host.stockpile.food === 21 &&
      enemy.stockpile.food === enemyFoodBefore &&
      fairEvents.length === 1 &&
      fairEvents[0].partnerId === friend.id &&
      fairEvents[0].commodity === 'food' &&
      fairEvents[0].amount === 3,
    `Festival Trade Fair exchanged 3 food with peaceful ${friend.name} while excluding warring ${enemy.name}`
  );

  // Verify WorldHudSnapshot carries commonEnemyName cleanly
  const hud = buildWorldHudSnapshot(sim, false, true);
  const relSnap = hud.relations.find(
    (r) => (r.s1Id === host.id && r.s2Id === friend.id) || (r.s1Id === friend.id && r.s2Id === host.id)
  );
  assertTrue(
    relSnap?.commonEnemyName === enemy.name,
    `World HUD relation snapshot exposes commonEnemyName (${relSnap?.commonEnemyName})`
  );
}

// 3. Refugee Shortage-Aware Job Assignment, Golden Age Priority & Sent/Received Stats + Persistence
{
  const sim = new Simulation(8703, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 3, disastersEnabled: false },
  });

  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  assertTrue(settlements.length >= 3, `Initialized ${settlements.length} settlements for Refugee Integration test`);

  const [donor, recipientGold, recipientPlain] = settlements;
  // Ensure donor has >= 12 adults and peaceful relations
  let safety = 0;
  while ((donor.agentIds?.size || 0) < 12 && safety++ < 20) {
    const newAg = sim.spawnAgent(donor.center.x, donor.center.y);
    if (!newAg) break;
    newAg.pioneer = false;
    newAg.settlementId = donor.id;
    newAg.factionId = donor.factionId ?? null;
    donor.agentIds.add(newAg.id);
    sim.settlementSystem.agentSettlementMap.set(newAg.id, donor.id);
    donor.population = donor.agentIds.size;
  }
  for (const aid of (donor.agentIds || [])) {
    const a = sim._agentById(aid);
    if (a && a.alive) {
      a.lifeStage = 'adult';
      a.isMonarch = false;
      a.militaryDuty = null;
      a.captive = false;
      a.isRebel = false;
      a.migrationCooldownUntil = 0;
      if (a.needs) a.needs.morale = 55;
    }
  }

  // Trim recipients to low population (3 each)
  for (const rec of [recipientGold, recipientPlain]) {
    const ids = Array.from(rec.agentIds || []).sort((a, b) => a - b);
    for (let i = 3; i < ids.length; i++) {
      const rem = sim._agentById(ids[i]);
      if (rem) {
        rem.alive = false;
        rec.agentIds.delete(rem.id);
        sim.settlementSystem.agentSettlementMap.delete(rem.id);
      }
    }
    rec.population = rec.agentIds.size;
    rec.refugeeCooldownUntil = 0;
    rec.stockpile.food = 12;
    rec.stockpile.wood = 2; // wood shortage -> first refugee should become lumberjack
  }

  sim.cultureSystem.initSettlementCulture(recipientGold);
  sim.cultureSystem.initSettlementCulture(recipientPlain);
  sim.clock.tick = 240; // divisible by 80 and >= 160
  recipientGold.culture.goldenAgeUntil = 400;
  recipientGold.culture.goldenAgeCount = 1;
  recipientPlain.culture.goldenAgeUntil = 0;

  for (const rec of [recipientGold, recipientPlain]) {
    const rel = sim.diplomacySystem.getRelation(donor.id, rec.id);
    if (rel) {
      rel.status = 'alliance';
      rel.score = 80;
    }
  }

  const receivedEvents = [];
  sim.eventBus.on('REFUGEE_ARRIVED', (ev) => receivedEvents.push(ev));

  processRefugeeMigration(sim);

  assertTrue(
    receivedEvents.length >= 1 && receivedEvents[0].toSettlementId === recipientGold.id,
    `Golden Age town ${recipientGold.name} received priority refugee resettlement before ${recipientPlain.name}`
  );
  assertTrue(
    (donor.stats?.refugeesSent || 0) >= 2 && (recipientGold.stats?.refugeesReceived || 0) >= 2,
    `Recorded refugeesSent (${donor.stats?.refugeesSent}) on donor and refugeesReceived (${recipientGold.stats?.refugeesReceived}) on recipient`
  );

  const arrivedMigrants = Array.from(recipientGold.agentIds || [])
    .map((id) => sim._agentById(id))
    .filter((a) => a && a.migratedFrom === donor.name);
  assertTrue(
    arrivedMigrants.some((m) => m.job === 'lumberjack') &&
      arrivedMigrants.every((m) => (m.needs?.morale ?? 0) >= 65),
    `Refugees filled wood-shortage lumberjack role and gained arrival morale (${arrivedMigrants.map((m) => `${m.job}:${m.needs?.morale}`).join(', ')})`
  );

  // Full save/load persistence check for Phase 17 stats & culture fields
  recipientGold.stats.tradeFairsHosted = 2;
  const reloaded = Simulation.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
  const reloadedGold = reloaded.settlementSystem.settlements.get(recipientGold.id);
  const reloadedDonor = reloaded.settlementSystem.settlements.get(donor.id);

  assertTrue(
    reloadedGold?.culture?.goldenAgeUntil === 400 &&
      reloadedGold?.culture?.goldenAgeCount === 1 &&
      reloadedGold?.stats?.tradeFairsHosted === 2 &&
      reloadedDonor?.stats?.refugeesSent === donor.stats.refugeesSent &&
      reloadedGold?.stats?.refugeesReceived === recipientGold.stats.refugeesReceived,
    'Save/load preserves Golden Age state, tradeFairsHosted, refugeesSent, and refugeesReceived'
  );
}

await vite.close();
console.log('--- Phase 17 Tests Passed! ---');
