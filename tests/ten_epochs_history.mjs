import { Simulation } from '../src/simulation/simulation.js';
import { Building } from '../src/simulation/building.js';
import {
  CIVILIZATION_AGES,
  EPOCH_BOOKMARKS,
  EPOCH_LIST,
  EPOCH_MIN_DWELL_TICKS,
  SIMULATION_SCHEMA_VERSION,
  migrateLegacyAgeId,
} from '../src/systems/civilizationAgeSystem.js';
import { GOVERNMENT_CATALOG, LAW_SLOTS } from '../src/systems/governanceSystem.js';
import { CRISIS_CATALOG } from '../src/systems/crisisSystem.js';
import { updateSettlements } from '../src/simulation/modules/settlementEconomy.js';

function assertTrue(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`PASS: ${msg}`);
}

console.log('--- Testing 10-Epoch Human History, Scholar Knowledge, Governments/Laws, Crises & Legacy Migration ---');

// 1. Complete 10-Epoch Catalog, Bookmarks & Era-Gated Crafting Supply Chains
{
  assertTrue(EPOCH_LIST.length === 10 && EPOCH_BOOKMARKS.length === 10,
    'CIVILIZATION_AGES & EPOCH_BOOKMARKS define all 10 human history epochs');
  assertTrue(CIVILIZATION_AGES.STONE.id === 1 && CIVILIZATION_AGES.SPACE.id === 10,
    'Epochs span cleanly from Epoch 1 (Stone Age) to Epoch 10 (Orbital & Space Age)');

  const sim = new Simulation(1001, 128, 128, { scenario: 'default' });
  const expectedRecipes = [
    ['clay_pottery', 2],
    ['smelt_bronze', 3],
    ['forge_steel', 5],
    ['mill_gunpowder', 6],
    ['industrial_parts', 7],
    ['refine_fuel', 8],
    ['fab_microchips', 9],
    ['forge_fusion_core', 10],
  ];
  for (const [id, minEra] of expectedRecipes) {
    const rec = sim.craftingSystem.recipes.get(id);
    assertTrue(Boolean(rec && rec.minEra === minEra),
      `Crafting supply chain registers Epoch ${minEra} recipe ${id}`);
  }
}

// 2. Dual-Track Advancement: Civic Growth + Scholar Knowledge Points + scholarFocus
{
  const sim = new Simulation(1002, 128, 128, { scenario: 'peaceful' });
  const s = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id)[0];

  while (s.agentIds.size < 8) {
    const a = sim.spawnAgent(s.center.x, s.center.y);
    a.age = 24;
    a.lifeStage = 'adult';
    a.pioneer = false;
    a.settlementId = s.id;
    s.agentIds.add(a.id);
    sim.settlementSystem.agentSettlementMap.set(a.id, s.id);
  }
  s.population = s.agentIds.size;
  s.stockpile.food = 80;
  s.stockpile.wood = 80;
  s.stockpile.ore = 40;

  const ws = new Building(Math.floor(s.center.x + 1), Math.floor(s.center.y), 'workshop', sim.idGen, s.id, s.factionId ?? null);
  ws.complete = true;
  ws.isComplete = true;
  ws.constructionProgress = 100;
  sim.buildings.push(ws);
  s.buildings = s.buildings || [];
  s.buildings.push(ws);

  const ageData = sim.civilizationAgeSystem.getSettlementAge(s.id);
  ageData.knowledgePoints = 0;
  sim.civilizationAgeSystem.update(20);
  assertTrue(ageData.ageId === 1,
    'Settlement with civic readiness holds at Epoch 1 until Scholar Knowledge reaches Epoch 2 threshold (60)');

  // Assign Scholars + toggle Scholar Focus & verify accelerated knowledge rate
  const citizens = Array.from(s.agentIds).map((id) => sim._agentById(id)).filter(Boolean);
  citizens[0].job = 'scholar';
  citizens[1].job = 'scholar';
  sim.civilizationAgeSystem.update(40);
  const rateNormal = sim.civilizationAgeSystem.getSettlementAge(s.id).knowledgePerDay;

  const focusRes = sim.setScholarFocus(s.id, true);
  assertTrue(focusRes.ok && focusRes.scholarFocus === true, 'setScholarFocus enables scholarly focus');
  sim.civilizationAgeSystem.update(60);
  const rateFocused = sim.civilizationAgeSystem.getSettlementAge(s.id).knowledgePerDay;
  assertTrue(rateFocused > rateNormal,
    `Scholar Focus accelerates knowledge generation (${rateNormal} -> ${rateFocused}/day)`);

  // Cross Knowledge >= 60 threshold and verify automatic Epoch 2 (Neolithic Dawn) advancement
  sim.civilizationAgeSystem.getSettlementAge(s.id).knowledgePoints = 62;
  sim.civilizationAgeSystem.update(80);
  assertTrue(sim.civilizationAgeSystem.getSettlementAge(s.id).ageId === 2,
    'Dual-track Civic + Scholar Knowledge advances settlement into Epoch 2 (Neolithic Dawn)');
}

// 3. Era-Specific Armies across Epochs 2, 5, 8, 9, and 10 (Slingers, Knights, Tanks/Planes, Drones, Exo-Troopers/Orbital Strikers)
{
  const sim = new Simulation(1003, 96, 96, { skipInit: true });
  sim.world.simulation = sim;
  for (let i = 0; i < sim.world.biome.length; i++) {
    sim.world.biome[i] = 'grassland';
    sim.world.waterLevel[i] = 0;
    sim.world.elevation[i] = 45;
  }

  const makeCity = (cx, cy, name, count) => {
    const agents = Array.from({ length: count }, (_, k) => {
      const a = sim.spawnAgent(cx + (k % 3) - 1, cy + Math.floor(k / 3) - 1);
      a.age = 24;
      a.lifeStage = 'adult';
      return a;
    });
    return sim.settlementSystem.foundSettlement(cx, cy, agents, name);
  };

  const sLow = makeCity(20, 20, 'Stonehaven', 12);
  const sHigh = makeCity(60, 20, 'Starhaven', 12);
  sim.diplomacySystem.declareWar(sLow.id, sHigh.id, 'Epoch Arms Test', 5);

  const checkEraWeapons = (settlement, epochId, expectedWeapons, label) => {
    sim.warfareSystem.demobilizeSettlement(settlement.id);
    sim.civilizationAgeSystem.setSettlementAge(settlement.id, epochId, epochId >= 8);
    const oppId = settlement.id === sLow.id ? sHigh.id : sLow.id;
    const wb = sim.warfareSystem.mobilizeWarband(settlement.id, oppId, 'assault');
    const types = new Set(wb.soldiers.map((id) => sim._agentById(id)?.combat?.weaponType).filter(Boolean));
    for (const wt of expectedWeapons) {
      assertTrue(types.has(wt), `${label} deploys ${wt} units (saw: ${Array.from(types).join(', ')})`);
    }
  };

  checkEraWeapons(sLow, 2, ['sling'], 'Epoch 2 (Neolithic)');
  checkEraWeapons(sLow, 5, ['knight', 'trebuchet'], 'Epoch 5 (Medieval)');
  checkEraWeapons(sHigh, 9, ['drone', 'tank', 'artillery'], 'Epoch 9 (Information)');
  checkEraWeapons(sHigh, 10, ['exo_trooper', 'orbital_striker', 'tank', 'artillery'], 'Epoch 10 (Space Age)');
}

// 4. Historical Governments & 3-Slot Social Laws affect Knowledge, Combat & Squad Capacity
{
  const sim = new Simulation(1004, 128, 128, { scenario: 'peaceful' });
  const [s1, s2] = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);

  // Epoch gating blocks Era 10 Planetary Commonwealth at Epoch 1
  const blockedGov = sim.setSettlementGovernment(s1.id, 'planetary_commonwealth');
  assertTrue(blockedGov.ok === false, 'Epoch-gated government cannot be adopted before required Epoch 10');

  sim.civilizationAgeSystem.setSettlementAge(s1.id, 10, true);
  const okGov = sim.setSettlementGovernment(s1.id, 'planetary_commonwealth');
  assertTrue(okGov.ok === true, 'Epoch 10 settlement adopts Planetary Commonwealth');

  assertTrue(sim.setSettlementLaw(s1.id, 'civic', 'open_data_accord').ok === true, 'Enacts Epoch 9 Open Data Accord civic law');
  assertTrue(sim.setSettlementLaw(s1.id, 'economic', 'orbital_logistics').ok === true, 'Enacts Epoch 10 Orbital Logistics economic law');
  assertTrue(sim.setSettlementLaw(s1.id, 'military', 'orbital_shield_command').ok === true, 'Enacts Epoch 10 Orbital Shield Command military law');

  const mods = sim.governanceSystem.getSettlementModifiers(s1.id);
  assertTrue(mods.knowledgeMult >= 2.0 && mods.combatDamageMult >= 1.5 && mods.squadBonus >= 6 && mods.airDefenseBonus >= 0.5,
    `Government + 3 Law slots compound real civic modifiers (know ${mods.knowledgeMult}x, dmg ${mods.combatDamageMult}x, squad +${mods.squadBonus})`);
  assertTrue(Boolean(GOVERNMENT_CATALOG.planetary_commonwealth && LAW_SLOTS.civic.laws.open_data_accord),
    'Governance & Law catalogs exported cleanly');

  const summary = sim.governanceSystem.getSettlementGovernance(s1.id);
  assertTrue(summary.governmentId === 'planetary_commonwealth' && summary.laws.military.id === 'orbital_shield_command',
    'getSettlementGovernance exposes active charter and 3 enacted laws');
  assertTrue(s2 != null, 'Second settlement exists for multi-realm context');
}

// 5. Era Crises: Mitigation, Interactive Counterplay & Disasters Toggle Respect
{
  const sim = new Simulation(1005, 128, 128, {
    scenario: 'peaceful',
    worldConfig: { disastersEnabled: true },
  });
  const s = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id)[0];
  sim.civilizationAgeSystem.setSettlementAge(s.id, 8, true);
  s.stockpile.ore = 60;
  s.stockpile.wood = 60;
  s.stockpile.food = 60;

  // Add mitigation buildings (radar_station + nuclear_plant) to verify mitigation score scaling
  for (const bType of ['radar_station', 'nuclear_plant']) {
    const b = new Building(Math.floor(s.center.x + 1), Math.floor(s.center.y + 1), bType, sim.idGen, s.id, s.factionId ?? null);
    b.complete = true;
    b.isComplete = true;
    b.constructionProgress = 100;
    sim.buildings.push(b);
    s.buildings.push(b);
  }

  const trig = sim.crisisSystem.triggerCrisis('atomic_brinkmanship', { settlementId: s.id, tick: 40 });
  assertTrue(trig.ok && trig.crisis.mitigation > 0 && sim.crisisSystem.getActiveCrises().length === 1,
    `Triggered Era Crisis (${trig.crisis?.name}) with infrastructure mitigation (${Math.round((trig.crisis?.mitigation || 0) * 100)}%)`);

  const crisisEffects = sim.crisisSystem.getSettlementCrisisEffects(s.id);
  assertTrue(Boolean(crisisEffects && crisisEffects.craftMult < 1.0 && crisisEffects.unrestDelta > 0),
    'Active crisis applies dampened economic & unrest penalties');

  const oreBefore = s.stockpile.ore;
  const counterRes = sim.enactCrisisCountermeasure(trig.crisis.instanceId, s.id);
  assertTrue(counterRes.ok && counterRes.crisis.countermeasured && s.stockpile.ore < oreBefore,
    `enactCrisisCountermeasure spends settlement stockpiles (ore ${oreBefore} -> ${s.stockpile.ore}) and halves crisis duration`);

  // Verify crisis resolves after countermeasured endsAtTick
  sim.crisisSystem.update(counterRes.crisis.endsAtTick + 40);
  assertTrue(sim.crisisSystem.getActiveCrises().length === 0 && sim.crisisSystem.crisisHistory.length === 1,
    'Countermeasured crisis resolves cleanly into crisisHistory');

  // Verify disastersEnabled: false blocks crisis triggers
  const peacefulNoDisasterSim = new Simulation(1006, 128, 128, {
    scenario: 'peaceful',
    worldConfig: { disastersEnabled: false },
  });
  const blockedCrisis = peacefulNoDisasterSim.crisisSystem.triggerCrisis('megafauna_winter', { tick: 50 });
  assertTrue(blockedCrisis.ok === false,
    `Respects disastersEnabled: false setting (${Object.keys(CRISIS_CATALOG).length} crisis types guarded)`);
}

// 6. Epoch 10 Bookmark Scenario Initialization, Legacy v1 -> v2 Save Migration & Determinism
{
  const simSpaceA = new Simulation(1007, 128, 128, {
    scenario: 'default',
    worldConfig: { startingEpoch: 10 },
  });
  const simSpaceB = new Simulation(1007, 128, 128, {
    scenario: 'default',
    worldConfig: { startingEpoch: 10 },
  });

  const s0 = Array.from(simSpaceA.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id)[0];
  const age0 = simSpaceA.civilizationAgeSystem.getSettlementAge(s0.id);
  const gov0 = simSpaceA.governanceSystem.getSettlementGovernance(s0.id);
  assertTrue(age0.ageId === 10 && gov0.governmentId === 'planetary_commonwealth',
    'Starting at Epoch 10 bookmark boots Space Age settlements with Planetary Commonwealth governance');
  assertTrue(
    simSpaceA.buildings.some((b) => b.complete && b.buildingType === 'fusion_lab') &&
    simSpaceA.buildings.some((b) => b.complete && b.buildingType === 'monument_orbital_ring'),
    'Epoch 10 bookmark seeds Fusion Research Labs and Orbital Ring Starport monuments'
  );

  // Bit-exact determinism across tick + save/load
  for (let i = 0; i < 45; i++) {
    simSpaceA.tick();
    simSpaceB.tick();
  }
  const simSpaceBReloaded = Simulation.deserialize(JSON.parse(JSON.stringify(simSpaceB.serialize())));
  for (let i = 0; i < 45; i++) {
    simSpaceA.tick();
    simSpaceBReloaded.tick();
  }

  const snap = (sim) => JSON.stringify({
    tick: sim.clock.tick,
    agents: sim.agents.length,
    ages: sim.civilizationAgeSystem.serialize(),
    gov: sim.governanceSystem.serialize(),
    crises: sim.crisisSystem.serialize(),
  });
  assertTrue(snap(simSpaceA) === snap(simSpaceBReloaded),
    'Epoch 10 Space Age + Governance + Crises maintain 100% deterministic save/load parity');

  // Legacy v1 (7-era) save migration test
  assertTrue(
    migrateLegacyAgeId(1) === 1 &&
    migrateLegacyAgeId(2) === 3 &&
    migrateLegacyAgeId(3) === 4 &&
    migrateLegacyAgeId(4) === 5 &&
    migrateLegacyAgeId(5) === 7 &&
    migrateLegacyAgeId(6) === 8 &&
    migrateLegacyAgeId(7) === 8,
    'migrateLegacyAgeId maps legacy 7-era ids cleanly into the 10-epoch timeline'
  );

  const legacySnap = JSON.parse(JSON.stringify(simSpaceA.serialize()));
  legacySnap.schemaVersion = 1;
  delete legacySnap.governance;
  delete legacySnap.crises;
  legacySnap.civilizationAges.schemaVersion = 1;
  legacySnap.civilizationAges.entries = legacySnap.civilizationAges.entries.map(([id, val]) => [
    id,
    { ageId: 7, ageName: 'Nuclear Age', icon: '☢️', color: '#84cc16' },
  ]);
  const migratedSim = Simulation.deserialize(legacySnap);
  assertTrue(migratedSim.serialize().schemaVersion === SIMULATION_SCHEMA_VERSION,
    'Migrated legacy save upgrades to schemaVersion 2');
  const migratedAge = migratedSim.civilizationAgeSystem.getSettlementAge(s0.id);
  const migratedGov = migratedSim.governanceSystem.getSettlementGovernance(s0.id);
  assertTrue(migratedAge.ageId === 8 && migratedAge.ageName === 'Modern & Atomic Age' && migratedGov.governmentId === 'constitutional_federation',
    `Legacy Era 7 save cleanly migrates to Epoch 8 (${migratedAge.ageName}) with backfilled ${migratedGov.governmentName} charter`);
}

// 7. Per-City History, Urban Growth, Deterministic City Events & Fallen/Merged Chronicle Preservation
{
  const sim = new Simulation(1008, 128, 128, {
    scenario: 'default',
    maxAgents: 80,
    worldConfig: { startingEpoch: 5 },
  });
  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  const [c1, c2] = settlements;
  assertTrue(Boolean(c1 && c2), 'initialized settlements for city chronicles & growth test');
  assertTrue(Array.isArray(c1.history) && c1.history.length >= 2 && c1.history.some((h) => h.title.includes('Founded')),
    'founding & epoch bookmark charter seeded into per-city settlement.history');

  // Run 270 ticks to verify deterministic city events fire & agents never exceed maxAgents
  for (let i = 0; i < 270; i++) {
    sim.tick();
  }
  assertTrue(sim.agents.length <= sim.maxAgents,
    `organic city growth & urban events stay within sim.maxAgents (${sim.agents.length}/${sim.maxAgents})`);

  const allCityEvents = settlements.reduce(
    (sum, s) => sum + ((s.history || []).filter((h) => h.tick >= 90).length),
    0
  );
  assertTrue(allCityEvents >= 1,
    `deterministic city events & civic milestones recorded into city history (${allCityEvents} events)`);

  const liveAfter = Array.from(sim.settlementSystem.settlements.values())
    .filter((s) => s && !s.ruined)
    .sort((a, b) => a.id - b.id);
  const [m1, m2] = liveAfter;
  assertTrue(Boolean(m1 && m2), 'at least two active settlements remain for tier-up and union test');

  // Promote m1 into Town/City tier and verify SETTLEMENT_TIER_UP lands in m1.history
  while (m1.agentIds.size < 22 && sim.agents.length < sim.maxAgents) {
    const a = sim.spawnAgent(m1.center.x, m1.center.y);
    a.age = 24;
    a.lifeStage = 'adult';
    a.pioneer = false;
    a.settlementId = m1.id;
    m1.agentIds.add(a.id);
    sim.settlementSystem.agentSettlementMap.set(a.id, m1.id);
  }
  sim.settlementSystem.updateSettlements([], sim.agents);
  assertTrue(m1.history.some((h) => /Elevated to (Town|City|Metropolis)/i.test(h.title)),
    `tier growth milestone logged inside ${m1.name}'s city history (${m1.tier})`);

  // Merge m2 into m1 and verify m2's archived fallenSettlement entry keeps full history across serialize/deserialize
  const m2HistoryCountBefore = m2.history.length;
  sim.settlementSystem.mergeSettlements(m1.id, m2.id, 'Dynastic Civic Union');
  assertTrue(m1.history.some((h) => h.title.includes(`Grand Civic Union with ${m2.name}`)),
    'merged primary city records union milestone in history');
  const archivedM2 = sim.fallenSettlements.find((f) => f.id === m2.id);
  assertTrue(Boolean(archivedM2 && Array.isArray(archivedM2.history) && archivedM2.history.length > m2HistoryCountBefore),
    'absorbed city preserves complete multi-epoch history inside fallenSettlements archive');

  const reloaded = Simulation.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
  const reloadedM1 = reloaded.settlementSystem.settlements.get(m1.id);
  const reloadedArchivedM2 = reloaded.fallenSettlements.find((f) => f.id === m2.id);
  assertTrue(Boolean(reloadedM1 && reloadedM1.history.length === m1.history.length),
    'save/load round-trip preserves living city history timeline');
  assertTrue(Boolean(reloadedArchivedM2 && reloadedArchivedM2.history.length === archivedM2.history.length),
    'save/load round-trip preserves fallen/merged city history timeline in Imperial Chancellery');
}

// 8. Epoch Minimum Dwell Pacing & Epoch 7-10 Strategic Infrastructure Priority
{
  const sim = new Simulation(1012, 128, 128, { scenario: 'peaceful' });
  const s = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id)[0];
  while (s.agentIds.size < 45 && sim.agents.length < sim.maxAgents) {
    const a = sim.spawnAgent(s.center.x, s.center.y);
    a.age = 24;
    a.lifeStage = 'adult';
    a.pioneer = false;
    a.settlementId = s.id;
    s.agentIds.add(a.id);
    sim.settlementSystem.agentSettlementMap.set(a.id, s.id);
  }
  s.population = s.agentIds.size;
  s.stockpile.food = 300;
  s.stockpile.wood = 300;
  s.stockpile.ore = 250;

  // Give abundant knowledge at Epoch 2 and verify minimum dwell blocks single-tick cascade to Epoch 3+
  sim.civilizationAgeSystem.setSettlementAge(s.id, 2, true);
  const ageRec = sim.civilizationAgeSystem.getSettlementAge(s.id);
  ageRec.advancedAtTick = 100;
  ageRec.knowledgePoints = 5000;
  for (let i = 0; i < 6; i++) {
    const b = new Building(Math.floor(s.center.x) + (i % 3) - 1, Math.floor(s.center.y) + Math.floor(i / 3) + 1, i === 0 ? 'workshop' : 'house', sim.idGen, s.id);
    b.complete = true;
    b.isComplete = true;
    sim.buildings.push(b);
    s.buildings.push(b);
  }

  sim.civilizationAgeSystem.update(150);
  const reqDuringDwell = sim.civilizationAgeSystem.getNextEpochRequirements(s.id);
  assertTrue(
    sim.civilizationAgeSystem.getSettlementAge(s.id).ageId === 2 &&
      reqDuringDwell.civicReady &&
      reqDuringDwell.knowledgeReady &&
      reqDuringDwell.dwellTicksRemaining > 0 &&
      !reqDuringDwell.dwellReady,
    `Epoch dwell guard prevents cascading instant jump from Epoch 2 at +50t and exposes dwellTicksRemaining=${reqDuringDwell.dwellTicksRemaining}t (min dwell ${EPOCH_MIN_DWELL_TICKS[2]}t)`
  );

  sim.civilizationAgeSystem.update(100 + EPOCH_MIN_DWELL_TICKS[2] + 20);
  assertTrue(sim.civilizationAgeSystem.getSettlementAge(s.id).ageId === 3,
    'Settlement advances cleanly to Epoch 3 once minimum dwell ticks elapse');

  // Verify Epoch 8 settlement schedules missing strategic buildings ahead of duplicate housing
  sim.civilizationAgeSystem.setSettlementAge(s.id, 8, true);
  for (let i = 0; i < 6; i++) {
    sim.clock.tick = 500 + i * 20;
    updateSettlements(sim);
  }
  const plannedStrategic = sim.buildings.filter(
    (b) => b.settlementId === s.id && ['factory', 'research_lab', 'rail_depot', 'nuclear_plant', 'radar_station', 'missile_silo'].includes(b.buildingType)
  );
  assertTrue(plannedStrategic.length >= 3,
    `Epoch 8 settlement schedules missing strategic infrastructure reliably (${plannedStrategic.map((b) => b.buildingType).join(', ')})`);
}

console.log('ALL 10-EPOCH HUMAN HISTORY TESTS PASSED!');
