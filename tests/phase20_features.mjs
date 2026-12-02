import { Simulation } from '../src/simulation/simulation.js';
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

console.log('--- Testing Phase 20 Features (Disaster Relief Convoys, Post-Disaster Recovery & Frontline Telemetry) ---');

// 1. Disaster Impact Tracking, Relief Aid Convoy & Post-Disaster Refugee Resettlement
{
  const sim = new Simulation(9001, 160, 160, {
    scenario: 'warring',
    worldConfig: { startingSettlements: 3, disastersEnabled: true },
  });

  const settlements = Array.from(sim.settlementSystem.settlements.values()).sort((a, b) => a.id - b.id);
  assertTrue(settlements.length >= 3, `Initialized ${settlements.length} realms for Disaster Relief test`);

  const [victim, helper, rival] = settlements;
  trimSettlementPopulation(sim, victim, 6);
  ensureAdultCitizens(sim, helper, 12);
  ensureAdultCitizens(sim, rival, 12);

  // Neutralize unrelated wars; keep rival in open war with victim so only friendly helper responds
  sim.diplomacySystem.activeWars = [];
  const relHV = sim.diplomacySystem.getRelation(helper.id, victim.id);
  if (relHV) {
    relHV.status = 'peace';
    relHV.score = 65;
  }
  const relRV = sim.diplomacySystem.getRelation(rival.id, victim.id);
  if (relRV) {
    relRV.status = 'war';
    relRV.score = 5;
  }

  victim.refugeeCooldownUntil = 999;
  victim.disasterAidCooldownUntil = 0;
  victim.stockpile.food = 6;
  victim.stockpile.wood = 5;

  helper.stockpile.food = 24;
  helper.stockpile.wood = 22;
  rival.stockpile.food = 40;
  rival.stockpile.wood = 40;

  sim.clock.tick = 200;
  const strikeResult = sim.weatherSystem.triggerDisaster('flood', victim.center.x, victim.center.y, true);
  assertTrue(
    Array.isArray(strikeResult?.struckSettlementIds) &&
      strikeResult.struckSettlementIds.includes(victim.id) &&
      victim.lastDisasterKind === 'flood' &&
      victim.lastDisasterStruckTick === 200 &&
      victim.refugeeCooldownUntil <= 200,
    `Disaster trigger recorded impact on ${victim.name} and cleared refugee recovery cooldown`
  );

  // Verify disaster relief convoy from friendly neighbor
  let reliefEv = null;
  sim.eventBus.on('DISASTER_RELIEF', (ev) => {
    if (ev.victimId === victim.id) reliefEv = ev;
  });

  sim.clock.tick = 225;
  const sentCount = sim.diplomacySystem.evaluateDisasterRelief([victim, helper, rival], 225);
  assertTrue(
    sentCount === 1 &&
      Boolean(reliefEv) &&
      reliefEv.helperId === helper.id &&
      reliefEv.food === 4 &&
      reliefEv.wood === 4 &&
      victim.stockpile.food === 10 &&
      victim.stockpile.wood === 9 &&
      helper.stockpile.food === 20 &&
      helper.stockpile.wood === 18 &&
      relHV.score === 69,
    `Friendly neighbor ${helper.name} rushed +4 food & +4 wood relief to flood-struck ${victim.name}`
  );

  // Verify post-disaster refugee recovery qualifies pop=6 without coldCrisis
  victim.winterColdTicks = 0;
  let migrationEv = null;
  sim.eventBus.on('REFUGEE_ARRIVED', (ev) => {
    if (ev.toSettlementId === victim.id) migrationEv = ev;
  });

  sim.clock.tick = 240;
  processRefugeeMigration(sim);
  const recoveryMigrants = sim.agents.filter(
    (a) => a.alive && a.settlementId === victim.id && a.migratedReason === 'disaster_relief'
  );
  assertTrue(
    Boolean(migrationEv) &&
      migrationEv.disasterRecovery === true &&
      migrationEv.fromSettlementId === helper.id &&
      recoveryMigrants.length >= 1,
    `Post-disaster migration sent recovery settlers (${recoveryMigrants.length}) from ${helper.name} to ${victim.name}`
  );

  // Verify Settlement Inspector recentDisaster payload & War HUD frontLine exposure
  sim.clock.tick = 260;
  const inspectPayload = buildSettlementInspectPayload(sim, victim);
  assertTrue(
    inspectPayload.entity.recentDisaster?.kind === 'flood' &&
      inspectPayload.entity.recentDisaster?.ticksAgo === 60,
    `Settlement inspector exposes recentDisaster (${inspectPayload.entity.recentDisaster?.kind}, ${inspectPayload.entity.recentDisaster?.ticksAgo}t ago)`
  );

  sim.diplomacySystem.declareWar(rival.id, helper.id, 'Opportunistic Raid', 260, { skipAllyCall: true });
  const warRec = sim.diplomacySystem.activeWars.find((w) => w.attackerId === rival.id && w.defenderId === helper.id);
  if (warRec) warRec.frontLine = { x: 88, y: 77 };
  const hudSnap = buildWorldHudSnapshot(sim, false, true);
  const warHud = hudSnap.wars.find((w) => w.attackerId === rival.id && w.defenderId === helper.id);
  assertTrue(
    warHud?.frontLine?.x === 88 && warHud?.frontLine?.y === 77,
    'World HUD war snapshot exposes active frontLine coordinates for War Room camera pan'
  );

  // Verify save/load keeps disaster impact & aid cooldown state
  const reloaded = Simulation.deserialize(JSON.parse(JSON.stringify(sim.serialize())));
  const reloadedVictim = reloaded.settlementSystem.settlements.get(victim.id);
  assertTrue(
    reloadedVictim?.lastDisasterKind === 'flood' &&
      reloadedVictim?.lastDisasterStruckTick === 200 &&
      reloadedVictim?.disasterAidCooldownUntil === 385,
    'Save/load preserves disaster impact metadata and disasterAidCooldownUntil'
  );
}

await vite.close();
console.log('--- Phase 20 Tests Passed! ---');
