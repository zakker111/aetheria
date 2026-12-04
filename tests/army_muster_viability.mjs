// Regression Test: Formidable Army Muster, Strong Defense & Strategic War Viability
// Verifies:
// 1. Weak/outmatched towns do NOT launch suicidal offensive wars (or bluffs) against stronger/fortified realms or allied coalitions.
// 2. Peer sizable cities declare viable wars and muster formidable (>=4 fighter) assault and defender warbands (no 1-2 man trickles).
// 3. Approaching hostile armies automatically rally/reinforce the defender's home garrison even if its initial defenders fell.
// 4. Tiny surviving assault remnants (<=2 fighters far from target) retreat cleanly to regroup instead of charging to slaughter.
// 5. All army muster and strategic viability decisions remain 100% deterministic across save/load round-trips.

import { Simulation } from '../src/simulation/simulation.js';
import { Agent } from '../src/simulation/agent.js';

let failures = 0;
function check(name, cond, detail = '') {
  if (!cond) {
    console.error(`FAIL: ${name}${detail ? ` (${detail})` : ''}`);
    failures++;
  } else {
    console.log(`PASS: ${name}${detail ? ` (${detail})` : ''}`);
  }
}

function addAdultsToSettlement(sim, settlement, targetTotal) {
  const world = sim.world;
  let count = 0;
  for (const id of settlement.agentIds) {
    const a = sim._agentById(id);
    if (a && a.alive) count++;
  }
  while (count < targetTotal) {
    const ox = ((count % 5) - 2) * 1.1;
    const oy = ((Math.floor(count / 5) % 5) - 2) * 1.1;
    const x = Math.max(4, Math.min((world.width || 128) - 5, settlement.center.x + ox));
    const y = Math.max(4, Math.min((world.height || 128) - 5, settlement.center.y + oy));
    const a = new Agent(x, y, sim.idGen, 24, world.rng);
    a.age = 24;
    a.lifeStage = 'adult';
    a.health = 100;
    if (a.needs) a.needs.health = 100;
    a.settlementId = settlement.id;
    sim.addAgent(a);
    settlement.agentIds.add(a.id);
    sim.settlementSystem.agentSettlementMap.set(a.id, settlement.id);
    count++;
  }
  settlement.population = settlement.agentIds.size;
}

console.log('--- Testing Formidable Army Muster, Defense Readiness & War Viability ---');

// 1. Weak tiny village MUST NOT launch suicidal offensive war against strong fortified Epoch 5 fortress
{
  const sim = new Simulation(20261, 128, 128, { scenario: 'peaceful' });
  const towns = [...sim.settlementSystem.settlements.values()];
  const tiny = towns[0];
  const fortress = towns[1];

  // Reduce tiny to 4 living adults so it cannot field >=4 assault fighters + lacks strength
  const tinyIds = [...tiny.agentIds];
  for (let i = 4; i < tinyIds.length; i++) {
    const a = sim._agentById(tinyIds[i]);
    if (a) { a.alive = false; }
    tiny.agentIds.delete(tinyIds[i]);
  }
  for (const id of tiny.agentIds) {
    const a = sim._agentById(id);
    if (a) { a.age = 25; a.lifeStage = 'adult'; a.health = 100; }
  }
  tiny.population = tiny.agentIds.size;
  tiny.culture = tiny.culture || { values: {} };
  tiny.culture.values = { ...(tiny.culture.values || {}), belligerence: 0.92 };
  tiny.stockpile.food = 4; // starving casus belli bait

  // Build up fortress to 20 adults in Epoch 5 + non-belligerent so fortress won't initiate either
  addAdultsToSettlement(sim, fortress, 20);
  sim.civilizationAgeSystem.setSettlementAge(fortress.id, 5, false);
  fortress.culture = fortress.culture || { values: {} };
  fortress.culture.values = { ...(fortress.culture.values || {}), belligerence: 0.10 };
  sim.fortificationSystem.buildSettlementWalls?.(fortress, sim.world);

  // Set diplomatic score deep in TENSION with heavy grievances
  const rel = sim.diplomacySystem.getRelation(tiny.id, fortress.id);
  rel.score = 12;
  rel.status = 'tension';
  sim.diplomacySystem.addGrievance(tiny.id, fortress.id, 'Old Border Feud', 25);

  const viaTiny = sim.warfareSystem.evaluateWarViability(tiny.id, fortress.id);
  check('tiny village fails war viability against Epoch 5 fortress', !viaTiny.viable, viaTiny.reason);
  check('diplomacy blocks suicidal offensive war by tiny village',
    !sim.diplomacySystem.canDeclareViableOffensiveWar(tiny.id, fortress.id, sim.clock.tick).ok);

  // Advance 250 ticks (10 diplomacy cycles) — tiny village must NEVER suicidally attack fortress
  for (let i = 0; i < 250; i++) {
    const r = sim.diplomacySystem.getRelation(tiny.id, fortress.id);
    if (r.status !== 'war') r.score = Math.min(r.score, 12);
    sim.tick();
  }
  const suicidalWar = sim.diplomacySystem.activeWars.some(w => w.active && w.attackerId === tiny.id && w.defenderId === fortress.id);
  check('across 250 hostile ticks, tiny village never declares suicidal war on fortress', !suicidalWar);
}

// 2. Allied coalition deters outmatched solo attacker
{
  const sim = new Simulation(20262, 128, 128, { scenario: 'peaceful' });
  const towns = [...sim.settlementSystem.settlements.values()];
  check('at least 3 settlements available for coalition check', towns.length >= 3);
  const att = towns[0];
  const def = towns[1];
  const ally = towns[2];

  addAdultsToSettlement(sim, att, 12);
  addAdultsToSettlement(sim, def, 9);
  addAdultsToSettlement(sim, ally, 16);
  sim.civilizationAgeSystem.setSettlementAge(ally.id, 4, false);

  // Before alliance: att vs def is viable (~peer)
  const beforeAlly = sim.warfareSystem.evaluateWarViability(att.id, def.id);
  check('peer attacker is viable against solo target', beforeAlly.viable, beforeAlly.reason);

  // Form defensive alliance between def and strong ally
  sim.diplomacySystem.formAlliance(def.id, ally.id, sim.clock.tick);
  const afterAlly = sim.warfareSystem.evaluateWarViability(att.id, def.id);
  check('strong ally coalition deters outmatched solo attacker', !afterAlly.viable, afterAlly.reason);
}

// 3. Peer sizable settlements muster formidable assault (>=4) & defender (>=4) armies
{
  const sim = new Simulation(20263, 128, 128, { scenario: 'peaceful' });
  const towns = [...sim.settlementSystem.settlements.values()];
  const s1 = towns[0];
  const s2 = towns[1];

  addAdultsToSettlement(sim, s1, 14);
  addAdultsToSettlement(sim, s2, 14);
  s1.culture = s1.culture || { values: {} };
  s1.culture.values = { ...(s1.culture.values || {}), belligerence: 0.80 };
  s2.culture = s2.culture || { values: {} };
  s2.culture.values = { ...(s2.culture.values || {}), belligerence: 0.72 };

  const rel = sim.diplomacySystem.getRelation(s1.id, s2.id);
  rel.score = 14;
  rel.status = 'tension';

  for (let i = 0; i < 60 && sim.diplomacySystem.activeWars.length === 0; i++) {
    sim.tick();
  }
  const war = sim.diplomacySystem.activeWars.find(w =>
    w.active && ((w.attackerId === s1.id && w.defenderId === s2.id) || (w.attackerId === s2.id && w.defenderId === s1.id))
  );
  check('peer hostile towns with sizable populations declare viable war', Boolean(war));

  const attBand = [...sim.warfareSystem.warbands.values()].find(wb => wb.active && wb.settlementId === war?.attackerId && wb.role === 'assault');
  const defBand = [...sim.warfareSystem.warbands.values()].find(wb => wb.active && wb.settlementId === war?.defenderId && wb.role === 'defense');
  check('attacker mustered a formidable assault army (>=4 soldiers)',
    Boolean(attBand && attBand.soldiers.length >= 4), `size=${attBand?.soldiers?.length}`);
  check('defender mustered a formidable defense garrison (>=4 soldiers)',
    Boolean(defBand && defBand.soldiers.length >= 4), `size=${defBand?.soldiers?.length}`);

  // 4. Wipe out defender's first warband, move attacker within 20 tiles, ensure fresh emergency garrison rallies
  if (war && attBand && defBand) {
    defBand.active = false;
    defBand.state = 'destroyed';
    for (const sid of defBand.soldiers) {
      const a = sim._agentById(sid);
      if (a) { a.alive = false; a.militaryDuty = false; a.warbandId = null; }
      const st = sim.settlementSystem.settlements.get(war.defenderId);
      st?.agentIds?.delete(sid);
    }
    defBand.soldiers.length = 0;

    // Replenish defender reserve adults and move attacker near gates
    const defSettlement = sim.settlementSystem.settlements.get(war.defenderId);
    addAdultsToSettlement(sim, defSettlement, 10);
    const attCmd = sim._agentById(attBand.commanderId);
    if (attCmd && defSettlement) {
      attCmd.x = defSettlement.center.x + 14;
      attCmd.y = defSettlement.center.y;
    }
    for (let i = 0; i < 3; i++) sim.tick();

    const ralliedDef = [...sim.warfareSystem.warbands.values()].find(wb =>
      wb.active && wb.settlementId === war.defenderId && wb.role === 'defense'
    );
    check('attacked city automatically rallies fresh defense garrison when previous garrison fell',
      Boolean(ralliedDef && ralliedDef.soldiers.length >= 4), `rallied=${ralliedDef?.soldiers?.length}`);

    // 5. Deplete assault warband down to 2 soldiers far from target (> 10 tiles) -> must retreat, not suicide
    while (attBand.soldiers.length > 2) {
      const dropId = attBand.soldiers.pop();
      const a = sim._agentById(dropId);
      if (a) { a.militaryDuty = false; a.warbandId = null; }
    }
    if (attCmd && defSettlement) {
      const d = Math.hypot(attCmd.x - defSettlement.center.x, attCmd.y - defSettlement.center.y);
      if (d <= 12) {
        attCmd.x = defSettlement.center.x + 20;
        attCmd.y = defSettlement.center.y;
      }
    }
    attBand.state = 'marching';
    sim.tick();
    check('depleted assault remnant (<=2 fighters far from city) retreats instead of suiciding',
      attBand.state === 'retreating', `state=${attBand.state}`);
  }
}

// 6. Save/Load + Seed Determinism Parity
{
  const sA = new Simulation(31337, 128, 128, { scenario: 'warring' });
  const sB = new Simulation(31337, 128, 128, { scenario: 'warring' });
  for (let i = 0; i < 420; i++) { sA.tick(); sB.tick(); }

  const sig = (sim) => JSON.stringify({
    tick: sim.clock.tick,
    wars: sim.diplomacySystem.activeWars.map(w => [w.id, w.attackerId, w.defenderId, w.casualties]),
    bands: [...sim.warfareSystem.warbands.values()].map(wb => [wb.id, wb.settlementId, wb.role, wb.state, wb.soldiers.length]),
  });

  check('identical seeds produce bit-identical wars & army mobilization', sig(sA) === sig(sB));

  const saved = JSON.parse(JSON.stringify(sA.serialize()));
  const sLoaded = Simulation.deserialize(saved);
  for (let i = 0; i < 160; i++) { sA.tick(); sLoaded.tick(); }
  check('save/load resume keeps army mobilization & diplomacy 100% deterministic', sig(sA) === sig(sLoaded));
}

if (failures > 0) {
  console.error(`\nARMY MUSTER & VIABILITY TEST FAILED (${failures} failures)`);
  process.exit(1);
}
console.log('\nARMY MUSTER & VIABILITY TESTS ALL PASSED!');
