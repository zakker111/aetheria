import { Simulation } from '../src/simulation/simulation.js';
import { processRefugeeMigration } from '../src/simulation/modules/settlementEconomy.js';
import { createServer } from 'vite';

const vite = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom', logLevel: 'silent' });
const { buildSettlementInspectPayload } = await vite.ssrLoadModule('/src/simulation/worldSnapshot.ts');

function assertTrue(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exit(1);
  }
  console.log(`PASS: ${msg}`);
}

console.log('--- Testing Phase 18 Features (Coalition Resolution, Timber Aid & Resettlement Supply Packs) ---');

// 1. Coalition Threat Resolution (Enemy Ruined & Mutual Peace) + Inspector activeCoalitions
{
  const sim = new Simulation(8801, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 4, disastersEnabled: false },
  });

  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  assertTrue(settlements.length >= 3, `Initialized ${settlements.length} kingdoms for Coalition Resolution test`);

  const [allyA, allyB, enemy] = settlements;
  for (const s1 of [allyA, allyB, enemy]) {
    for (const s2 of [allyA, allyB, enemy]) {
      if (s1.id >= s2.id) continue;
      const r = sim.diplomacySystem.getRelation(s1.id, s2.id);
      if (r) {
        r.status = 'peace';
        r.score = 60;
        r.truceUntilTick = 0;
      }
    }
  }
  sim.diplomacySystem.activeWars = [];
  sim.diplomacySystem.formAlliance(allyA.id, allyB.id, 10, {
    coalitionReason: `Small-Town Mutual Defense Coalition against ${enemy.name}`,
    commonEnemyId: enemy.id,
    commonEnemyName: enemy.name,
    threatType: 'hegemon',
  });

  const inspectBefore = buildSettlementInspectPayload(sim, allyA);
  assertTrue(
    Array.isArray(inspectBefore.entity.activeCoalitions) &&
      inspectBefore.entity.activeCoalitions.some((c) => c.partnerId === allyB.id && c.commonEnemyName === enemy.name),
    `Settlement inspector shows active coalition with ${allyB.name} vs ${enemy.name}`
  );

  // Also check Coalition Emergency Timber Aid in winter when allyA is low on wood
  sim.clock.tick = 320; // winter
  allyA.stockpile.wood = 3;
  allyB.stockpile.wood = 26;
  const relAB = sim.diplomacySystem.getRelation(allyA.id, allyB.id);
  relAB.coalitionAidCooldownUntil = 0;

  let resolvedEvent = null;
  sim.eventBus.on('COALITION_RESOLVED', (ev) => {
    resolvedEvent = ev;
  });

  // Neutralize enemy into ruins -> evaluateDefensiveCoalitions should resolve coalition & preserve alliance
  enemy.ruined = true;
  sim.diplomacySystem.evaluateDefensiveCoalitions([allyA, allyB], new Map(), 325);

  const treatyAfter = sim.diplomacySystem.treaties.find(
    (t) => t.type === 'DEFENSIVE_ALLIANCE' && t.settlements.includes(allyA.id) && t.settlements.includes(allyB.id)
  );
  assertTrue(
    allyA.stockpile.wood > 3 && allyB.stockpile.wood < 26,
    `Coalition partner shipped emergency winter timber (${allyA.stockpile.wood} wood now in ${allyA.name})`
  );
  assertTrue(
    Boolean(resolvedEvent) &&
      resolvedEvent.enemyRuined === true &&
      relAB.status === 'alliance' &&
      relAB.commonEnemyId === null &&
      treatyAfter?.title === 'Coalition Victors Pact',
    `Coalition resolved upon ${enemy.name}'s collapse into enduring ${treatyAfter?.title}`
  );
}

// 2. Allied Refugee Resettlement Supply Pack & Winter Cold Crisis Eligibility
{
  const sim = new Simulation(8802, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 3, disastersEnabled: false },
  });

  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  const [donor, recipient] = settlements;
  assertTrue(Boolean(donor && recipient), 'Initialized donor and recipient realms for Refugee Supply Pack test');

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
    }
  }

  // Recipient has 6 citizens (normally above <= 5 cutoff) but cold crisis triggers eligibility
  const recIds = Array.from(recipient.agentIds || []).sort((a, b) => a - b);
  for (let i = 6; i < recIds.length; i++) {
    const rem = sim._agentById(recIds[i]);
    if (rem) {
      rem.alive = false;
      recipient.agentIds.delete(rem.id);
      sim.settlementSystem.agentSettlementMap.delete(rem.id);
    }
  }
  recipient.population = recipient.agentIds.size;
  recipient.peakPopulation = recipient.population;
  recipient.winterColdTicks = 3;
  recipient.refugeeCooldownUntil = 0;
  recipient.stockpile.food = 10;
  recipient.stockpile.wood = 4;

  donor.stockpile.food = 24;
  donor.stockpile.wood = 18;

  const rel = sim.diplomacySystem.getRelation(donor.id, recipient.id);
  if (rel) {
    rel.status = 'alliance';
    rel.score = 84;
  }

  let arrivalEv = null;
  sim.eventBus.on('REFUGEE_ARRIVED', (ev) => {
    if (ev.toSettlementId === recipient.id) arrivalEv = ev;
  });

  sim.clock.tick = 240;
  processRefugeeMigration(sim);

  assertTrue(
    Boolean(arrivalEv) &&
      arrivalEv.packFood === 3 &&
      arrivalEv.packWood === 2 &&
      recipient.stockpile.food === 13 &&
      recipient.stockpile.wood === 6 &&
      donor.stockpile.food === 21 &&
      donor.stockpile.wood === 16,
    `Allied donor delivered +3 food and +2 wood Resettlement Pack to cold-stressed ${recipient.name}`
  );

  // Verify save/load keeps updated treaty & stockpile state cleanly
  const reloaded = Simulation.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
  const relLoaded = reloaded.settlementSystem.settlements.get(recipient.id);
  assertTrue(
    relLoaded?.stockpile?.food === 13 && relLoaded?.stockpile?.wood === 6,
    'Save/load preserves refugee resettlement supply pack stockpiles'
  );
}

await vite.close();
console.log('--- Phase 18 Tests Passed! ---');
