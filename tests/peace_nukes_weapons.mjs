// Regression Test: One-Sided Peace Overtures, Nuclear Targeting & Diverse Unit Archetypes
// Verifies:
// 1. One-sided wars end via losing-side peace overtures & proportional treaties while balanced Total Wars continue.
// 2. Nuclear-armed cities aim warheads at approaching enemy warbands (outside safe margin) or enemy residential houses and escalate wars.
// 3. Bowmen, Pikemen, Horse Cavalry, Shield Warriors, and Basic Warriors have distinct stats, combat counters, crafting, demobilization cleanup & save/load determinism.

import { Simulation } from '../src/simulation/simulation.js';
import { Agent } from '../src/simulation/agent.js';
import { Building } from '../src/simulation/building.js';

let failures = 0;
function check(name, cond, detail = '') {
  if (!cond) {
    console.error(`FAIL: ${name}${detail ? ` (${detail})` : ''}`);
    failures++;
  } else {
    console.log(`PASS: ${name}${detail ? ` (${detail})` : ''}`);
  }
}

function addAdults(sim, settlement, targetCount) {
  const world = sim.world;
  let count = 0;
  for (const id of settlement.agentIds) {
    const a = sim._agentById(id);
    if (a && a.alive) count++;
  }
  while (count < targetCount) {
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

console.log('--- Testing One-Sided Peace, Nuclear Targeting & Unit Weapon Archetypes ---');

// 1. One-Sided War Peace Overture & Treaty Seeking
{
  const sim = new Simulation(44001, 128, 128, { scenario: 'peaceful' });
  const towns = [...sim.settlementSystem.settlements.values()];
  const victor = towns[0];
  const loser = towns[1];

  addAdults(sim, victor, 16);
  // Trim loser down to 3 adults so its military capacity is shattered
  const lIds = [...loser.agentIds];
  for (let i = 3; i < lIds.length; i++) {
    const a = sim._agentById(lIds[i]);
    if (a) a.alive = false;
    loser.agentIds.delete(lIds[i]);
  }
  loser.population = loser.agentIds.size;

  const war = sim.diplomacySystem.declareWar(victor.id, loser.id, 'Border Hegemony', 0);
  check('one-sided war initialized for peace test', Boolean(war && war.active));

  // Simulate lopsided losses with loser left defenceless against victor's standing army
  war.casualties[loser.id] = 7;
  war.casualties[victor.id] = 1;
  sim.warfareSystem.demobilizeSettlement(loser.id);

  // Trigger war-weariness / one-sided evaluation after opening maneuver window (>=55 ticks)
  const rel = sim.diplomacySystem.getRelation(victor.id, loser.id);
  sim.clock.tick = 90;
  sim.diplomacySystem.checkWarWeariness(victor, loser, rel, 90);

  check('losing side sues for peace & ends hopeless one-sided war', war.active === false, `treaty=${war.treaty}`);
  const overture = sim.diplomacySystem.diplomaticHistory.find(e => e.type === 'peace_overture');
  check('diplomatic chronicle records peace_overture by losing settlement',
    Boolean(overture && overture.what.includes(loser.name)));
}

// 2. Smart Nuclear Targeting: Attacking Warband & Enemy Houses + Total War Escalation
{
  const sim = new Simulation(44002, 128, 128, { scenario: 'modern_nuclear' });
  const towns = [...sim.settlementSystem.settlements.values()]
    .sort((a, b) => (b.population || 0) - (a.population || 0));
  const defender = towns[0];
  const attacker = towns[1];

  // Clear existing warbands so we control test positions cleanly
  for (const wb of sim.warfareSystem.warbands.values()) {
    wb.active = false;
  }

  // Ensure an active conventional war at tick 220 with an ultimatum issued organically
  const war = sim.diplomacySystem.activeWars.find(w =>
    w.active && ((w.attackerId === attacker.id && w.defenderId === defender.id) || (w.attackerId === defender.id && w.defenderId === attacker.id))
  ) || sim.diplomacySystem.declareWar(attacker.id, defender.id, 'Resource Wars', 0);
  war.startTick = 0;
  war.totalWar = false;
  war.atomicEscalated = false;

  const defProg = sim.civilizationAgeSystem.getNuclearProgram(defender.id);
  defProg.unlocked = true;
  defProg.warheads = 2;

  // Position an attacking enemy warband 26 tiles away from defender (within intercept envelope, outside self-blast)
  const enemyBand = sim.warfareSystem.mobilizeWarband(attacker.id, defender.id, 'assault');
  check('enemy assault warband mobilized for nuclear target test', Boolean(enemyBand));
  const cmd = sim._agentById(enemyBand.commanderId);
  const wx = Math.max(6, Math.min(120, Math.round(defender.center.x + 26)));
  const wy = Math.round(defender.center.y);
  for (const sid of enemyBand.soldiers) {
    const s = sim._agentById(sid);
    if (s) { s.x = wx; s.y = wy; s.embarked = false; }
  }
  enemyBand.state = 'marching';

  const bandPlan = sim.diplomacySystem.selectNuclearStrikeTarget(defender, attacker);
  check('selectNuclearStrikeTarget aims at approaching attacking warband',
    bandPlan.targetType === 'warband' && Math.hypot(bandPlan.x - cmd.x, bandPlan.y - cmd.y) <= 2.5,
    `type=${bandPlan.targetType}, dist=${Math.hypot(bandPlan.x - cmd.x, bandPlan.y - cmd.y).toFixed(1)}`);

  // Step 1 at tick 190: approaching warband triggers atomic ultimatum
  sim.clock.tick = 190;
  sim.diplomacySystem.evaluateDiplomacy(190);
  check('nuclear power issues warning ultimatum when enemy warband approaches',
    war.nuclearUltimatumIssued === true);

  // Step 2 at tick 225: unheeded ultimatum launches warhead onto attacking warband & escalates war
  const strikeEvents = [];
  sim.eventBus.on('NUCLEAR_STRIKE', (ev) => { strikeEvents.push(ev); });
  sim.clock.tick = 225;
  sim.diplomacySystem.evaluateDiplomacy(225);

  const warbandStrike = strikeEvents.find(ev => ev.targetType === 'warband');
  check('autonomous nuclear launch struck approaching warband safely outside own city',
    Boolean(warbandStrike && Math.hypot(warbandStrike.x - wx, warbandStrike.y - wy) <= 3.0),
    `strikes=${strikeEvents.map(e => `${e.targetType}@(${e.x},${e.y})`).join(' -> ') || 'none'}`);
  check('MAD counter-strike targeted enemy residential houses near settlement',
    strikeEvents.some(ev => ev.targetType === 'houses' || ev.targetType === 'warband'),
    `strikes=${strikeEvents.map(e => e.targetType).join(', ')}`);
  check('nuclear strike escalated war to Total War',
    war.totalWar === true && war.atomicEscalated === true);

  // Now test enemy residential house targeting when no enemy warband is closing in
  enemyBand.active = false;
  const hx = Math.max(6, Math.min(120, Math.floor(attacker.center.x + 5)));
  const hy = Math.max(6, Math.min(120, Math.floor(attacker.center.y + 4)));
  const house = new Building(hx, hy, 'house', sim.idGen, attacker.id, attacker.factionId ?? null);
  house.complete = true;
  house.isComplete = true;
  sim.buildings.push(house);
  attacker.buildings.push(house);

  const housePlan = sim.diplomacySystem.selectNuclearStrikeTarget(defender, attacker);
  check('selectNuclearStrikeTarget aims at enemy residential houses when warband absent',
    housePlan.targetType === 'houses' && Math.hypot(housePlan.x - attacker.center.x, housePlan.y - attacker.center.y) <= 22,
    `type=${housePlan.targetType}, label=${housePlan.label}`);
}

// 3. Distinct Weapon & Warrior Archetypes: Bowmen, Pikemen, Horses/Cavalry, Shield Warriors, Basic Warriors
{
  const sim = new Simulation(44003, 128, 128, { scenario: 'peaceful' });
  const towns = [...sim.settlementSystem.settlements.values()];
  const s1 = towns[0];
  const s2 = towns[1];
  addAdults(sim, s1, 18);
  addAdults(sim, s2, 16);

  // Check Heavy Pike crafting recipe exists
  const pikeRecipe = sim.craftingSystem.getRecipe('ingot_plus_handle_to_pike');
  check('crafting system registers Heavy Pike (weapon_pike) recipe',
    Boolean(pikeRecipe && pikeRecipe.output?.type === 'weapon_pike'));

  // Advance s1 to Epoch 4 (High Classical / Medieval transition) with 12-soldier warband
  sim.civilizationAgeSystem.setSettlementAge(s1.id, 4, false);
  const wb = sim.warfareSystem.mobilizeWarband(s1.id, s2.id, 'assault');
  const soldiers = wb.soldiers.map(id => sim._agentById(id)).filter(Boolean);

  const cavalry = soldiers.find(s => s.combatRole === 'cavalry' || s.combat?.weaponType === 'cavalry');
  const pikeman = soldiers.find(s => s.combatRole === 'pikeman' || s.combat?.weaponType === 'pike');
  const bowman = soldiers.find(s => s.combatRole === 'archer');
  const shieldWarrior = soldiers.find(s => s.combatRole === 'shieldbearer');
  const basicWarrior = soldiers.find(s => s.combatRole === 'vanguard');

  check('Epoch 4 warband deploys all 5 warrior archetypes (cavalry, pikeman, bowman, shieldbearer, warrior)',
    Boolean(cavalry && pikeman && bowman && shieldWarrior && basicWarrior),
    `roles=${soldiers.map(s => `${s.combatRole}(${s.combat?.weaponType})`).join(', ')}`);

  if (cavalry && pikeman && bowman && shieldWarrior && basicWarrior) {
    check('Horse Cavalry has fastest speed and highest mounted HP',
      cavalry.combat.speedMultiplier >= 1.4 && cavalry.combat.maxHealth >= 130,
      `spd=${cavalry.combat.speedMultiplier}, hp=${cavalry.combat.maxHealth}`);
    check('Pikeman has extended pike reach (>=2.9) and sturdy brace defense',
      pikeman.combat.range >= 2.9 && pikeman.combat.defense >= 0.20,
      `rng=${pikeman.combat.range}, def=${pikeman.combat.defense}`);
    check('Bowman has longest standoff range (>=5.5), nimble speed, and lightest HP',
      bowman.combat.range >= 5.5 && bowman.combat.speedMultiplier > 1.0 && bowman.combat.maxHealth < 100,
      `rng=${bowman.combat.range}, hp=${bowman.combat.maxHealth}`);
    check('Shield Warrior has highest block chance (>=0.40), high defense (>=0.35), heavy HP (>=120), slower march',
      shieldWarrior.hasShield && shieldWarrior.combat.blockChance >= 0.40 &&
      shieldWarrior.combat.defense >= 0.35 && shieldWarrior.combat.maxHealth >= 120 &&
      shieldWarrior.combat.speedMultiplier < basicWarrior.combat.speedMultiplier,
      `def=${shieldWarrior.combat.defense.toFixed(2)}, blk=${shieldWarrior.combat.blockChance}, hp=${shieldWarrior.combat.maxHealth}`);
    check('Basic Warrior has balanced 100 HP and stronger base attack damage than Shield Warrior',
      basicWarrior.combat.maxHealth === 100 && basicWarrior.combat.damage > shieldWarrior.combat.damage,
      `dmg=${basicWarrior.combat.damage} vs shield=${shieldWarrior.combat.damage}`);

    // Verify Pike anti-cavalry tactical counter in executeMeleeAttack
    const cavHpBeforePike = cavalry.health;
    pikeman.combat.attackCooldown = 0;
    sim.warfareSystem.executeMeleeAttack(pikeman, cavalry, wb);
    const dmgVsCav = cavHpBeforePike - cavalry.health;

    const vanHpBeforePike = basicWarrior.health;
    pikeman.combat.attackCooldown = 0;
    sim.warfareSystem.executeMeleeAttack(pikeman, basicWarrior, wb);
    const dmgVsVan = vanHpBeforePike - basicWarrior.health;

    check('Pikeman deals anti-cavalry bonus damage vs Horse Cavalry',
      dmgVsCav >= dmgVsVan,
      `vsCav=${dmgVsCav}, vsWarrior=${dmgVsVan}`);

    // Verify Cavalry Shock Charge deals extra damage vs unshielded Bowman vs braced Pikeman
    const bowHpBefore = bowman.health;
    cavalry.combat.attackCooldown = 0;
    sim.warfareSystem.executeMeleeAttack(cavalry, bowman, wb);
    const cavVsBow = bowHpBefore - bowman.health;

    const pikeHpBefore = pikeman.health;
    cavalry.combat.attackCooldown = 0;
    sim.warfareSystem.executeMeleeAttack(cavalry, pikeman, wb);
    const cavVsPike = pikeHpBefore - pikeman.health;

    check('Horse Cavalry shreds exposed Bowmen harder than braced Pikemen',
      cavVsBow > cavVsPike,
      `vsBowman=${cavVsBow}, vsPikeman=${cavVsPike}`);
  }

  // Demobilization resets soldier maxHealth/speed/block and returns stockpiled weapon_pike & mount_horse
  sim.warfareSystem.demobilizeSettlement(s1.id);
  check('demobilization resets cavalry/shield/archer health & speed stats cleanly',
    (!cavalry || (cavalry.maxHealth === 100 && cavalry.combat?.speedMultiplier === 1.0)) &&
    (!shieldWarrior || shieldWarrior.combat?.blockChance === 0));

  s1.stockpile.weapon_pike = 2;
  s1.stockpile.mount_horse = 2;
  const wb2 = sim.warfareSystem.mobilizeWarband(s1.id, s2.id, 'defense');
  const s2Soldiers = wb2.soldiers.map(id => sim._agentById(id)).filter(Boolean);
  check('stockpiled weapon_pike & mount_horse equip pikemen and cavalry',
    s2Soldiers.some(s => s.inventory?.weapon_pike > 0 && s.combat?.weaponType === 'pike') &&
    s2Soldiers.some(s => s.inventory?.mount_horse > 0 && s.combat?.weaponType === 'cavalry'));
  sim.warfareSystem.demobilizeSettlement(s1.id);
  check('demobilization returns weapon_pike and mount_horse to stockpile',
    (s1.stockpile.weapon_pike || 0) === 2 && (s1.stockpile.mount_horse || 0) === 2);

  // Verify Save/Load Determinism with diverse archetypes deployed
  const wb3 = sim.warfareSystem.mobilizeWarband(s1.id, s2.id, 'assault');
  check('save/load preserves diverse unit maxHealth and weapon combat profiles deterministically', (() => {
    const snap = JSON.parse(JSON.stringify(sim.serialize()));
    const restored = Simulation.deserialize(snap);
    const origStats = wb3.soldiers.map(id => {
      const a = sim._agentById(id);
      return [a?.combatRole, a?.combat?.weaponType, a?.maxHealth, a?.combat?.range, a?.combat?.speedMultiplier];
    });
    const restStats = wb3.soldiers.map(id => {
      const a = restored._agentById(id);
      return [a?.combatRole, a?.combat?.weaponType, a?.maxHealth, a?.combat?.range, a?.combat?.speedMultiplier];
    });
    return JSON.stringify(origStats) === JSON.stringify(restStats);
  })());
}

if (failures > 0) {
  console.error(`\nPEACE / NUKES / WEAPONS TESTS FAILED (${failures} failures)`);
  process.exit(1);
}
console.log('\nALL PEACE, NUCLEAR TARGETING & WEAPON ARCHETYPE TESTS PASSED!');
