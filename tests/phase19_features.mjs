import { Simulation } from '../src/simulation/simulation.js';
import { processRefugeeMigration } from '../src/simulation/modules/settlementEconomy.js';

function assertTrue(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`PASS: ${msg}`);
}

function ensureAdultCitizens(sim, settlement, targetCount) {
  let safety = 0;
  while ((settlement.agentIds?.size || 0) < targetCount && safety++ < 25) {
    const newAg = sim.spawnAgent(settlement.center.x, settlement.center.y);
    if (!newAg) break;
    newAg.pioneer = false;
    newAg.settlementId = settlement.id;
    newAg.factionId = settlement.factionId ?? null;
    settlement.agentIds.add(newAg.id);
    sim.settlementSystem.agentSettlementMap.set(newAg.id, settlement.id);
    settlement.population = settlement.agentIds.size;
  }
  for (const aid of (settlement.agentIds || [])) {
    const a = sim._agentById(aid);
    if (a && a.alive) {
      a.lifeStage = 'adult';
      a.isMonarch = false;
      a.militaryDuty = null;
      a.captive = false;
      a.isRebel = false;
      a.migrationCooldownUntil = 0;
    }
  }
}

function trimSettlementPopulation(sim, settlement, targetCount) {
  const ids = Array.from(settlement.agentIds || []).sort((a, b) => a - b);
  for (let i = targetCount; i < ids.length; i++) {
    const rem = sim._agentById(ids[i]);
    if (rem) {
      rem.alive = false;
      settlement.agentIds.delete(rem.id);
      sim.settlementSystem.agentSettlementMap.delete(rem.id);
    }
  }
  settlement.population = settlement.agentIds.size;
}

console.log('--- Testing Phase 19 Features (Wartime Sanctuary, Recovery Cooldown Reset & Statistics Cultural Ledger) ---');

// 1. Alliance & Post-War Peace Clear Refugee Recovery Cooldown + Wartime Third-Party Sanctuary
{
  const sim = new Simulation(8901, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 3, disastersEnabled: false },
  });

  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  assertTrue(settlements.length >= 3, `Initialized ${settlements.length} realms for Phase 19 diplomacy & sanctuary test`);

  const [smallTown, bigAlly, aggressor] = settlements;
  ensureAdultCitizens(sim, bigAlly, 12);
  trimSettlementPopulation(sim, smallTown, 4);

  smallTown.refugeeCooldownUntil = 999;
  smallTown.stockpile.food = 12;
  bigAlly.stockpile.food = 24;
  bigAlly.stockpile.wood = 18;

  // Test formAlliance clears refugeeCooldownUntil for smallTown when allying bigAlly (>=12)
  const relAB = sim.diplomacySystem.getRelation(smallTown.id, bigAlly.id);
  if (relAB) {
    relAB.status = 'peace';
    relAB.score = 72;
  }
  sim.diplomacySystem.formAlliance(smallTown.id, bigAlly.id, 100);
  assertTrue(
    smallTown.refugeeCooldownUntil <= 100,
    `formAlliance cleared refugee recovery cooldown on small partner ${smallTown.name} (until=${smallTown.refugeeCooldownUntil})`
  );

  // Start an active war between aggressor and smallTown while keeping bigAlly peaceful/allied
  sim.diplomacySystem.activeWars = [];
  const relAgg = sim.diplomacySystem.getRelation(aggressor.id, smallTown.id);
  if (relAgg) {
    relAgg.status = 'peace';
    relAgg.truceUntilTick = 0;
  }
  sim.diplomacySystem.declareWar(aggressor.id, smallTown.id, 'Border Ambition', 120, { skipAllyCall: true });
  ensureAdultCitizens(sim, aggressor, 13);

  // Confirm bigAlly (not at war with smallTown) sends wartime sanctuary settlers, while aggressor is excluded
  let sanctuaryEv = null;
  sim.eventBus.on('REFUGEE_ARRIVED', (ev) => {
    if (ev.toSettlementId === smallTown.id) sanctuaryEv = ev;
  });

  sim.clock.tick = 160;
  processRefugeeMigration(sim);

  const sanctuaryMigrants = sim.agents.filter(
    (a) => a.alive && a.settlementId === smallTown.id && a.migratedReason === 'sanctuary'
  );
  assertTrue(
    Boolean(sanctuaryEv) &&
      sanctuaryEv.sanctuary === true &&
      sanctuaryEv.fromSettlementId === bigAlly.id &&
      sanctuaryMigrants.length >= 1,
    `Peaceful ally ${bigAlly.name} delivered wartime sanctuary settlers to besieged ${smallTown.name} while blocking enemy ${aggressor.name}`
  );

  // Set cooldown high again, re-trim to <= 5, and confirm signPeace resets cooldown on battered town
  trimSettlementPopulation(sim, smallTown, 5);
  smallTown.refugeeCooldownUntil = 950;
  sim.diplomacySystem.signPeace(aggressor.id, smallTown.id, aggressor.id, 200, 'White Peace Concordat');
  assertTrue(
    smallTown.refugeeCooldownUntil <= 200,
    `signPeace cleared refugee recovery cooldown on war-battered ${smallTown.name} (until=${smallTown.refugeeCooldownUntil})`
  );
}

// 2. World Statistics Cultural Prestige, Golden Age & Refugee Flow Telemetry + Save/Load Parity
{
  const sim = new Simulation(8902, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 3, disastersEnabled: false },
  });

  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  const [heroCity, donorCity] = settlements;
  sim.clock.tick = 240;

  heroCity.culture.culturalRenown = 42;
  heroCity.culture.festivalsHeld = 3;
  heroCity.culture.goldenAgeUntil = 440;
  if (!heroCity.stats) heroCity.stats = {};
  heroCity.stats.refugeesReceived = 2;
  heroCity.stats.refugeesSent = 0;

  donorCity.culture.culturalRenown = 18;
  donorCity.culture.festivalsHeld = 1;
  if (!donorCity.stats) donorCity.stats = {};
  donorCity.stats.refugeesSent = 2;
  donorCity.stats.refugeesReceived = 0;

  const snap = sim.getStatisticsSnapshot();
  const heroRow = snap.settlements.find((s) => s.id === heroCity.id);
  const donorRow = snap.settlements.find((s) => s.id === donorCity.id);

  assertTrue(
    Boolean(heroRow) &&
      heroRow.renown === 42 &&
      heroRow.prestigeTier === 'Illustrious' &&
      heroRow.goldenAgeActive === true &&
      heroRow.festivalsHeld === 3 &&
      heroRow.refugeesReceived === 2 &&
      donorRow?.refugeesSent === 2,
    `Statistics snapshot reports realm renown (${heroRow?.renown} ${heroRow?.prestigeTier}), Golden Age, festivals, and refugee flows`
  );

  assertTrue(
    snap.demographics.totalRefugeesMigrated === 2 &&
      snap.demographics.totalFestivalsHeld >= 4 &&
      snap.demographics.activeGoldenAges === 1,
    `Statistics demographics aggregate totalRefugeesMigrated (${snap.demographics.totalRefugeesMigrated}), feasts (${snap.demographics.totalFestivalsHeld}), and Golden Ages (${snap.demographics.activeGoldenAges})`
  );

  const reloaded = Simulation.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
  const reloadedSnap = reloaded.getStatisticsSnapshot();
  const reloadedHero = reloadedSnap.settlements.find((s) => s.id === heroCity.id);
  assertTrue(
    reloadedHero?.prestigeTier === 'Illustrious' &&
      reloadedHero?.goldenAgeActive === true &&
      reloadedSnap.demographics.totalRefugeesMigrated === 2,
    'Save/load preserves cultural prestige, Golden Age, and refugee telemetry in getStatisticsSnapshot'
  );
}

console.log('--- Phase 19 Tests Passed! ---');
