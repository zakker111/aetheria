// Phase 25 Test Suite: Era Warships, Naval Fleet Warfare, Interceptions, Shore Bombardment & Save/Load Determinism
import { Simulation } from '../src/simulation/simulation.js';
import { BUILDING_TYPES } from '../src/core/constants.js';
import { Building } from '../src/simulation/building.js';
import { getWarshipBlueprint } from '../src/systems/navalSystem.js';

let failures = 0;
function check(name, cond) {
  if (!cond) {
    console.error(`FAIL: ${name}`);
    failures++;
  } else {
    console.log(`PASS: ${name}`);
  }
}

function carveWideChannel(world) {
  const W = world.width;
  const H = world.height;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      if (x >= 26 && x <= 37) {
        world.biome[idx] = 'water';
        world.waterLevel[idx] = 0.85;
        world.elevation[idx] = 12;
        world.riverFlow[idx] = 0.45;
        world.bridgeTiles[idx] = 0;
      } else {
        world.biome[idx] = 'grassland';
        world.waterLevel[idx] = 0.0;
        world.elevation[idx] = 45;
        world.riverFlow[idx] = 0.0;
      }
    }
  }
}

console.log('--- Testing Phase 25: Naval Fleet Warfare & Era Warships ---');

// 1. Era-scaled warship blueprints across all 5 tiers
{
  const bp1 = getWarshipBlueprint(1);
  const bp3 = getWarshipBlueprint(4);
  const bp6 = getWarshipBlueprint(6);
  const bp7 = getWarshipBlueprint(7);
  const bp9 = getWarshipBlueprint(9);

  check('Era 1 blueprint returns War Longship', bp1.tier === 'longship' && bp1.maxHp === 110);
  check('Era 4 blueprint returns Armored Galley', bp3.tier === 'galley' && bp3.damage > bp1.damage);
  check('Era 6 blueprint returns Broadside Frigate', bp6.tier === 'frigate' && bp6.range > bp3.range);
  check('Era 7 blueprint returns Steam Ironclad', bp7.tier === 'ironclad' && bp7.maxHp > bp6.maxHp);
  check('Era 9 blueprint returns Missile Destroyer', bp9.tier === 'destroyer' && bp9.damage > bp7.damage);
}

// 2. Wartime warship commissioning, Fleet-vs-Fleet Naval Battle, Vessel Sunk & Chronicle entries
{
  const sim = new Simulation(2501, 64, 64, { skipInit: true });
  sim.world.simulation = sim;
  carveWideChannel(sim.world);

  const westAgents = [];
  const eastAgents = [];
  for (let i = 0; i < 6; i++) {
    westAgents.push(sim.spawnAgent(22 + (i % 2), 24 + Math.floor(i / 2)));
    eastAgents.push(sim.spawnAgent(40 + (i % 2), 24 + Math.floor(i / 2)));
  }

  const sWest = sim.settlementSystem.foundSettlement(22.5, 25, westAgents, 'Ironport');
  const sEast = sim.settlementSystem.foundSettlement(40.5, 25, eastAgents, 'Coralcrest');
  sWest.stockpile.wood = 80;
  sWest.stockpile.ore = 40;
  sEast.stockpile.wood = 80;
  sEast.stockpile.ore = 40;

  // Give Ironport Epoch 7 superiority so its Ironclad outguns Coralcrest's Era 1 Longship
  if (sim.civilizationAgeSystem?.settlementAges) {
    sim.civilizationAgeSystem.settlementAges.set(sWest.id, { ageId: 7, progress: 0, milestones: [] });
    sim.civilizationAgeSystem.settlementAges.set(sEast.id, { ageId: 1, progress: 0, milestones: [] });
  }

  const dockW = new Building(25, 25, BUILDING_TYPES.DOCK, sim.idGen, sWest.id, sWest.factionId);
  dockW.complete = true;
  dockW.constructionProgress = 100;
  const dockE = new Building(38, 25, BUILDING_TYPES.DOCK, sim.idGen, sEast.id, sEast.factionId);
  dockE.complete = true;
  dockE.constructionProgress = 100;
  sim.buildings.push(dockW, dockE);

  sim.diplomacySystem.initRelation(sWest.id, sEast.id);
  sim.diplomacySystem.declareWar(sWest.id, sEast.id, 'Maritime Supremacy', false);

  let commissionedCount = 0;
  let battleEvents = 0;
  let sunkEvents = 0;
  sim.eventBus.on('WARSHIP_COMMISSIONED', () => { commissionedCount++; });
  sim.eventBus.on('NAVAL_BATTLE', () => { battleEvents++; });
  sim.eventBus.on('VESSEL_SUNK', () => { sunkEvents++; });

  let midBattleChecked = false;
  let midBattleDeterministic = false;

  for (let t = 0; t < 180; t++) {
    sim.clock.advance();
    sim.navalSystem.update(sim.clock.tick);

    const warships = sim.navalSystem.vessels.filter(v => v.kind === 'warship');
    if (!midBattleChecked && warships.length >= 2 && sim.navalSystem.stats.navalBattles >= 1) {
      midBattleChecked = true;
      const saved = JSON.parse(JSON.stringify(sim.serialize()));
      const resumed = Simulation.deserialize(saved);

      for (let k = 0; k < 25; k++) {
        sim.clock.advance();
        sim.navalSystem.update(sim.clock.tick);
        resumed.clock.advance();
        resumed.navalSystem.update(resumed.clock.tick);
      }

      const fp = (s) => ({
        stats: s.navalSystem.stats,
        vessels: s.navalSystem.vessels.map(v => `${v.id}:${v.kind}:${v.warshipTier || ''}:${v.state}:${v.hp}:${v.x.toFixed(4)},${v.y.toFixed(4)}`)
      });
      midBattleDeterministic = JSON.stringify(fp(sim)) === JSON.stringify(fp(resumed));
    }
  }

  const navalChronicle = (sim.chronicleSystem.entries || []).filter(
    e => /warship|naval|sunk|sank|launched|commissioned/i.test(e.text)
  );

  check('coastal settlements at war commission era-scaled warships', commissionedCount >= 2 && sim.navalSystem.stats.warshipsCommissioned >= 2);
  check('opposing warships engage in fleet battle and emit NAVAL_BATTLE', battleEvents >= 1 && sim.navalSystem.stats.navalBattles >= 1);
  check('stronger Ironclad sinks hostile Longship cleanly', sunkEvents >= 1 && sim.navalSystem.stats.vesselsSunk >= 1);
  check('chronicle records naval commissioning, battles, or sinkings', navalChronicle.length >= 1);
  check('mid-battle naval fleet state save/load remains bit-exact deterministic', midBattleChecked && midBattleDeterministic);
}

// 3. Amphibious Raid Interception & Commerce Raiding against Trade Barges
{
  const sim = new Simulation(2502, 64, 64, { skipInit: true });
  sim.world.simulation = sim;
  carveWideChannel(sim.world);

  const wAgents = [];
  const eAgents = [];
  for (let i = 0; i < 6; i++) {
    wAgents.push(sim.spawnAgent(22, 24 + (i % 3)));
    eAgents.push(sim.spawnAgent(40, 24 + (i % 3)));
  }
  const sWest = sim.settlementSystem.foundSettlement(22, 25, wAgents, 'DefenderBay');
  const sEast = sim.settlementSystem.foundSettlement(40, 25, eAgents, 'CorsairCove');
  sWest.stockpile.wood = 60;
  sWest.stockpile.food = 10;

  if (sim.civilizationAgeSystem?.settlementAges) {
    sim.civilizationAgeSystem.settlementAges.set(sWest.id, { ageId: 8, progress: 0, milestones: [] });
  }

  const dockW = new Building(25, 25, BUILDING_TYPES.DOCK, sim.idGen, sWest.id, sWest.factionId);
  dockW.complete = true;
  dockW.constructionProgress = 100;
  sim.buildings.push(dockW);

  sim.diplomacySystem.initRelation(sWest.id, sEast.id);
  sim.diplomacySystem.declareWar(sWest.id, sEast.id, 'Sea Lanes War', false);

  // Commission defender warship (Epoch 8 Destroyer) at tick 0
  sim.navalSystem.update(0);
  const defenderShip = sim.navalSystem.vessels.find(v => v.kind === 'warship' && v.settlementId === sWest.id);
  check('Epoch 8 docked defender launches Missile Destroyer', !!defenderShip && defenderShip.warshipTier === 'destroyer');

  // Spawn an enemy amphibious raid warband near the west coast and an enemy trade barge nearby
  const wb = sim.warfareSystem.mobilizeWarband(sEast.id, sWest.id, 'assault');
  if (wb) {
    wb.embarked = true;
    wb.isAmphibious = true;
    for (const sid of wb.soldiers) {
      const s = sim._agentById(sid);
      if (s) {
        s.x = 29.5;
        s.y = 25.5;
        s.embarked = true;
      }
    }
    sim.navalSystem.vessels.push({
      id: sim.navalSystem.nextVesselId++,
      kind: 'raid',
      name: 'CorsairCove Raid Longboat',
      settlementId: sEast.id,
      targetSettlementId: sWest.id,
      factionId: sEast.factionId,
      homeDockId: null,
      homeWaterX: 37.5,
      homeWaterY: 25.5,
      x: 29.5,
      y: 25.5,
      targetX: 26.5,
      targetY: 25.5,
      state: 'embarked',
      hp: 40,
      maxHp: 40,
      cargo: { resource: 'troops', amount: wb.soldiers.length, capacity: 12 },
      harvestTicks: 0,
      routeId: null,
      warbandId: wb.id,
      bannerColor: '#ef4444',
      facing: -1,
      ageTicks: 0
    });
  }

  sim.navalSystem.vessels.push({
    id: sim.navalSystem.nextVesselId++,
    kind: 'barge',
    name: 'CorsairCove Cargo Barge',
    settlementId: sEast.id,
    targetSettlementId: sEast.id,
    factionId: sEast.factionId,
    homeDockId: null,
    homeWaterX: 37.5,
    homeWaterY: 27.5,
    x: 30.5,
    y: 27.5,
    targetX: 37.5,
    targetY: 27.5,
    state: 'sailing_outbound',
    hp: 30,
    maxHp: 75,
    cargo: { resource: 'food', amount: 16, capacity: 30 },
    harvestTicks: 0,
    routeId: null,
    warbandId: null,
    bannerColor: '#f59e0b',
    facing: 1,
    ageTicks: 0
  });

  for (let t = 1; t <= 45; t++) {
    sim.clock.advance();
    sim.navalSystem.update(sim.clock.tick);
  }

  check('defender warship intercepts enemy raid boat and washes survivors safely ashore', sim.navalSystem.stats.raidsIntercepted >= 1 && (!wb || !wb.embarked));
  check('defender warship raids hostile barge cargo into defender stockpile', sim.navalSystem.stats.bargesIntercepted >= 1 && sWest.stockpile.food >= 18);
}

// 4. Era 3+ Shore Bombardment against coastal enemy warband
{
  const sim = new Simulation(2503, 64, 64, { skipInit: true });
  sim.world.simulation = sim;
  carveWideChannel(sim.world);

  const wAgents = [];
  const eAgents = [];
  for (let i = 0; i < 6; i++) {
    wAgents.push(sim.spawnAgent(22, 24 + (i % 3)));
    eAgents.push(sim.spawnAgent(38, 24 + (i % 3)));
  }
  const sWest = sim.settlementSystem.foundSettlement(22, 25, wAgents, 'WestBattery');
  const sEast = sim.settlementSystem.foundSettlement(40, 25, eAgents, 'EastMarch');
  sWest.stockpile.wood = 60;
  if (sim.civilizationAgeSystem?.settlementAges) {
    sim.civilizationAgeSystem.settlementAges.set(sWest.id, { ageId: 6, progress: 0, milestones: [] });
  }
  const dockW = new Building(25, 25, BUILDING_TYPES.DOCK, sim.idGen, sWest.id, sWest.factionId);
  dockW.complete = true;
  dockW.constructionProgress = 100;
  sim.buildings.push(dockW);

  sim.diplomacySystem.initRelation(sWest.id, sEast.id);
  sim.diplomacySystem.declareWar(sWest.id, sEast.id, 'Coastal Raid', false);

  sim.navalSystem.update(0);
  const frigate = sim.navalSystem.vessels.find(v => v.kind === 'warship' && v.settlementId === sWest.id);
  if (frigate) {
    frigate.x = 36.5;
    frigate.y = 25.5;
    frigate.fireCooldown = 0;
  }

  const shoreWb = sim.warfareSystem.mobilizeWarband(sEast.id, sWest.id, 'assault');
  if (shoreWb) {
    shoreWb.x = 38.5;
    shoreWb.y = 25.5;
    shoreWb.centroidX = 38.5;
    shoreWb.centroidY = 25.5;
  }

  const initialSumHp = (shoreWb?.soldiers || []).reduce((acc, id) => acc + (sim._agentById(id)?.needs?.health ?? 100), 0);
  sim.clock.advance();
  sim.navalSystem.update(sim.clock.tick);
  const afterSumHp = (shoreWb?.soldiers || []).reduce((acc, id) => acc + (sim._agentById(id)?.needs?.health ?? 0), 0);

  check('Era 6 frigate bombards hostile shore warband within naval range', !!frigate && !!shoreWb && afterSumHp < initialSumHp && frigate.state === 'bombarding');
}

if (failures > 0) {
  console.error(`\nFAILED: ${failures} assertion(s)`);
  process.exit(1);
}
console.log('\nALL PHASE 25 NAVAL WARFARE & OVERLAYS TESTS PASSED!');
